<?php
// Parte do executar.php: conferência "como um visitante" e endereço próprio pelo Cloudflare (contra servidor-falso.php).
// Usa t(), secao() e $RAIZ do executar.php.
declare(strict_types=1);

define('DOMINIO', 'tablet.exemplo.com.br');
const PAINEL_PORTA = 1;
function listar_confs(): array { return ['meusite' => ['porta' => (int)getenv('FALSO_PORTA'), 'root' => '/x']]; }   // o painel de verdade lê o nginx; aqui basta a porta
function publicos(): array { return []; }
function rodando(string $padrao): bool { return false; }   // no aparelho, olha os processos (index.php)
require __DIR__ . '/../../painel/api/acesso.php';       // ENV_TUNEL, env_ler/env_gravar
require __DIR__ . '/../../painel/api/cloudflare.php';

secao('Conferir o site como um visitante (o "404 do nginx" que a tela antiga escondia)');
$PORTA = 18900 + getmypid() % 500; putenv("FALSO_PORTA=$PORTA"); putenv("FALSO_ESTADO=$RAIZ/falso.json");
$srv = proc_open([PHP_BINARY, '-S', "127.0.0.1:$PORTA", __DIR__ . '/servidor-falso.php'], [1 => ['file', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null', 'w'], 2 => ['file', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null', 'w']], $sp);
for ($i = 0; $i < 50; $i++) { if (@fsockopen('127.0.0.1', $PORTA)) break; usleep(100000); }
$cv = fn(string $ini, string $pref = '', string $host = 'site.exemplo.com.br') => conferir_visitante($PORTA, $host, $ini, $pref);
t('página que responde 200 está ok', ($r = $cv('/ok'))['ok'] === true && $r['codigo'] === 200);
t('a raiz de um endereço próprio abre', $cv('/')['ok'] === true);
t('app que foge do prefixo (/login.html fora de /app/) NÃO está ok: é o 404 do nginx', ($r = $cv('/app/raiz', '/app/'))['ok'] === false && $r['fora'] === true && $r['onde'] === '/login.html');
t('redirecionamento que fica dentro do prefixo segue até o fim e está ok', ($r = $cv('/app/dentro', '/app/'))['ok'] === true && $r['onde'] === '/app/entrar');
t('app que redireciona para "127.0.0.1" (não sabe o próprio endereço) é apontado', ($r = $cv('/outro-host'))['fora'] === true && !$r['ok']);
t('redirecionamento para outro site é apontado', $cv('/externo')['fora'] === true);
t('404 não está ok', ($r = $cv('/sem'))['ok'] === false && $r['codigo'] === 404);
t('erro 500 não está ok', ($r = $cv('/quebrado'))['ok'] === false && $r['codigo'] === 500);
t('laço de redirecionamento não trava', $cv('/loop')['ok'] === false);
t('página inicial que leva a uma tela de login (401) conta como abrindo', $cv('/pede-login')['ok'] === true);
$v = site_verificar('meusite'); t('site_verificar sem endereço próprio e sem caminho público: confere a porta do site', in_array($v['estado'], ['no_ar', 'erro', 'fora'], true) && $v['java'] === false);

secao('Acesso rápido (sem domínio)');
$end = "$RAIZ/tunel-rapido"; $lerRapido = fn(string $c) => file_put_contents($end, $c) === false ? null
    : rodar_args([PHP_BINARY, '-r', 'require $argv[1]; echo dominio_rapido($argv[2]);', __DIR__ . '/../../painel/api/config.php', $end])[1];
t('aceita o endereço sorteado', $lerRapido("nome-sorteado-1.trycloudflare.com\n") === 'nome-sorteado-1.trycloudflare.com');
t('recusa outro domínio e lixo no arquivo', $lerRapido('trycloudflare.com.outro.com') === '' && $lerRapido('a"b.trycloudflare.com') === '' && $lerRapido('') === '');
env_gravar(ENV_TUNEL, ['MODO_ACESSO' => 'rapido']); t('o modo rápido é reconhecido', acesso_modo() === 'rapido' && acesso_estado()['modo'] === 'rapido');

secao('Cloudflare: endereço próprio de cada site (API de mentira)');
$env = HOME_DIR . '/.config/servidor-celular.env'; @mkdir(dirname($env), 0700, true);
file_put_contents($env, 'CF_TOKEN=' . base64_encode(json_encode(['a' => 'conta1', 't' => 'tunel-abc', 's' => 'x'])) . "\nCF_DOMINIO=tablet.exemplo.com.br\nCF_API_TOKEN=chave-boa\n");
putenv("CF_API_BASE=http://127.0.0.1:$PORTA/client/v4");
$ler = fn() => json_decode((string)file_get_contents("$RAIZ/falso.json"), true);
t('a conta e o túnel saem do token do túnel', cf_tunel() === ['conta' => 'conta1', 'tunel' => 'tunel-abc']);
t('a zona do domínio é achada (tablet.exemplo.com.br → exemplo.com.br)', (cf_zona()['zona'] ?? '') === 'exemplo.com.br');
t('o rótulo do aparelho vem do endereço (tablet)', cf_rotulo() === 'tablet');
[$ok, $r] = cf_chave_testar('chave-ruim'); t('chave sem permissão é recusada com explicação', $ok === false && str_contains((string)$r, 'não enxerga'));
[$ok, $r] = cf_chave_testar('chave-boa'); t('chave boa é aceita', $ok === true && $r === 'exemplo.com.br');
[$ok, $r] = cf_host_publicar('agenda.exemplo.com.br', 8081); $est = $ler();
t('cria o endereço e devolve a URL', $ok === true && $r === 'https://agenda.exemplo.com.br/');
t('a rota entra ANTES do "pega-tudo" 404 e aponta para a porta do site', ($est['ingress'][0]['hostname'] ?? '') === 'agenda.exemplo.com.br' && $est['ingress'][0]['service'] === 'http://localhost:8081' && !isset(end($est['ingress'])['hostname']) && end($est['ingress'])['service'] === 'http_status:404');
t('cria o CNAME para o túnel, com proxy ligado', ($est['dns'][0]['type'] ?? '') === 'CNAME' && $est['dns'][0]['content'] === 'tunel-abc.cfargotunnel.com' && $est['dns'][0]['proxied'] === true);
[$ok] = cf_host_publicar('agenda.exemplo.com.br', 8085); $est = $ler();
t('repetir é seguro: troca a porta da mesma rota, sem duplicar nem criar outro DNS', $ok === true && count($est['dns']) === 1 && count(array_filter($est['ingress'], fn($x) => ($x['hostname'] ?? '') === 'agenda.exemplo.com.br')) === 1 && $est['ingress'][0]['service'] === 'http://localhost:8085');
$est['dns'][] = ['id' => 'dnsX', 'name' => 'loja.exemplo.com.br', 'type' => 'A', 'content' => '1.2.3.4']; file_put_contents("$RAIZ/falso.json", json_encode($est));
[$ok, $r] = cf_host_publicar('loja.exemplo.com.br', 8082); $est = $ler();
t('NÃO toma um nome que já aponta para outra coisa (site da empresa, outro aparelho)', $ok === false && str_starts_with((string)$r, 'já usado') && !array_filter($est['ingress'], fn($x) => ($x['hostname'] ?? '') === 'loja.exemplo.com.br'));
[$h] = cf_host_para_site('meusite', 'loja'); t('com o nome tomado, usa NOME-aparelho (loja-tablet) em vez de falhar', $h === 'loja-tablet.exemplo.com.br');
cf_host_remover('agenda.exemplo.com.br'); $est = $ler();
t('remover tira a rota e o DNS do site e deixa o resto', !array_filter($est['ingress'], fn($x) => ($x['hostname'] ?? '') === 'agenda.exemplo.com.br') && !array_filter($est['dns'], fn($x) => $x['name'] === 'agenda.exemplo.com.br') && array_filter($est['dns'], fn($x) => $x['name'] === 'loja.exemplo.com.br') !== []);
t('o pega-tudo 404 continua no fim depois de remover', end($est['ingress'])['service'] === 'http_status:404');
proc_terminate($srv); proc_close($srv);
