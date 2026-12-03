<?php
// Testes de unidade do painel. Rodam em qualquer PHP 8 (CI e PC), sem celular e sem rede:
//     php testes/unidade/executar.php
// Carregam as funções REAIS do painel (util.php, deploy.php, envio.php), não cópias. Para rodar no celular (PHP de 32 bits), use testes/testar-json.sh.
declare(strict_types=1);

if (($argv[1] ?? '') === 'trabalhar') {   // processo filho do teste de concorrência: soma 1 em $argv[3] por $argv[4] vezes
    define('HOME_DIR', sys_get_temp_dir()); define('PREFIX', sys_get_temp_dir() . '/sem-prefix');
    require __DIR__ . '/../../painel/api/util.php';
    for ($i = 0; $i < (int)$argv[4]; $i++) atualizar_json($argv[2], function (array $d) use ($argv) { $k = $argv[3]; $d[$k] = ($d[$k] ?? 0) + 1; return $d; });
    exit(0);
}

$RAIZ = sys_get_temp_dir() . '/sc-teste-' . getmypid(); @mkdir($RAIZ, 0700, true);
define('HOME_DIR', $RAIZ . '/home'); define('PREFIX', $RAIZ . '/usr'); define('DATA', HOME_DIR . '/painel/data');
@mkdir(DATA, 0700, true);
require __DIR__ . '/../../painel/api/util.php';
require __DIR__ . '/../../painel/api/deploy.php';   // ip_publico, branch_valida
require __DIR__ . '/../../painel/api/envio.php';    // extrair_zip (e falha())

$OK = 0; $FALHAS = [];
function t(string $nome, bool $ok): void { global $OK, $FALHAS; if ($ok) { $OK++; echo "  \e[32m✔\e[0m $nome\n"; } else { $FALHAS[] = $nome; echo "  \e[31m✘\e[0m $nome\n"; } }
function secao(string $n): void { echo "== $n\n"; }
function limpar(string $d): void { if (!is_dir($d)) return; foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($d, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $f) $f->isDir() && !$f->isLink() ? @rmdir($f->getPathname()) : @unlink($f->getPathname()); @rmdir($d); }

// ------------------------------------------------------------------------------------------------
secao('JSON: gravação atômica e trava');
$f = "$RAIZ/c.json"; $pids = [];
for ($i = 0; $i < 8; $i++) $pids[] = proc_open([PHP_BINARY, __FILE__, 'trabalhar', $f, 'n', '25'], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pp);
foreach ($pids as $p) proc_close($p);
t('8 processos x 25 incrementos com atualizar_json = 200 (nenhuma alteração perdida)', (ler_json($f)['n'] ?? 0) === 200);
t('nenhum arquivo .tmp esquecido', glob("$RAIZ/*.tmp") === []);
gravar_json("$RAIZ/g.json", ['a' => 'ç']); t('gravar_json grava e ler_json lê (UTF-8)', ler_json("$RAIZ/g.json") === ['a' => 'ç']);
file_put_contents("$RAIZ/ruim.json", '{quebrado'); t('ler_json com arquivo quebrado devolve o padrão', ler_json("$RAIZ/ruim.json", ['x' => 1]) === ['x' => 1]);
t('ler_json de arquivo que não existe devolve o padrão', ler_json("$RAIZ/nao-existe.json", ['y' => 2]) === ['y' => 2]);
$ret = atualizar_json("$RAIZ/u.json", fn($d) => $d + ['k' => 1]); t('atualizar_json devolve o conteúdo novo', $ret === ['k' => 1]);
$aceito = 0; for ($i = 0; $i < 3; $i++) atualizar_json("$RAIZ/totp.json", function (array $u) use (&$aceito) { if (($u['x'] ?? 0) < 5) { $u['x'] = 5; $aceito++; } return $u; });
t('check-and-set atômico (o mesmo código só vale uma vez): 3 tentativas, 1 aceita', $aceito === 1);

// ------------------------------------------------------------------------------------------------
secao('Executar programas SEM shell (rodar_args)');
[$c, $o] = rodar_args(['echo', '$(echo PWNED); echo `id` && rm -rf /']);
t('metacaracteres do shell chegam como texto, sem executar', $c === 0 && $o === '$(echo PWNED); echo `id` && rm -rf /');
[$c, $o] = rodar_args(['printf', '%s|%s', 'com espaço', "aspas ' \" fim"]);
t('argumentos com espaço e aspas chegam inteiros', $o === "com espaço|aspas ' \" fim");
[$c, $o] = rodar_args(['sh', '-c', 'echo "$XYZ"'], 5, ['env' => ['XYZ' => 'valor-extra']]);
t('variável de ambiente extra (ex.: MYSQL_PWD) chega ao programa', $o === 'valor-extra');
file_put_contents("$RAIZ/entrada.txt", "linha de entrada\n");
[$c, $o] = rodar_args(['cat'], 5, ['stdin_arquivo' => "$RAIZ/entrada.txt"]); t('stdin_arquivo alimenta a entrada padrão', $o === 'linha de entrada');
[$c] = rodar_args(['printf', 'dados'], 5, ['saida' => "$RAIZ/saida.txt"]); t('saida grava a saída padrão num arquivo', $c === 0 && file_get_contents("$RAIZ/saida.txt") === 'dados');
[$c] = rodar_args(['sleep', '5'], 1); t('passou do tempo: o programa é encerrado (código 124)', $c === 124);
[$c, , $e] = rodar_args(['programa-que-nao-existe-xyz']); t('programa inexistente falha sem derrubar o painel', $c !== 0);
[$c, $o] = rodar_args([]); t('lista vazia é recusada', $c === 127);
t('rodar() (texto de shell) continua funcionando para pipelines', rodar('echo um dois | tr a-z A-Z')[1] === 'UM DOIS');
$gr = "$RAIZ/grande.bin";
rodar_args(['sh', '-c', 'head -c 3000000 /dev/zero > "$1"', '_', $gr], 20, ['ulimit_f' => 1024]);
t('ulimit_f: o programa não consegue gravar mais que o teto (1 MB de 3 MB tentados)', is_file($gr) && filesize($gr) <= 1048576);
t('sh_cmd escapa todos os argumentos', sh_cmd(['a b', "c'd", '$x']) === "'a b' 'c'\\''d' '\$x'");
mkdir("$RAIZ/apagar/dentro", 0700, true); touch("$RAIZ/apagar/dentro/x"); rm_rf("$RAIZ/apagar"); t('rm_rf apaga pasta com conteúdo', !is_dir("$RAIZ/apagar"));
rm_rf('', '/', '.'); t('rm_rf recusa caminho vazio, "/" e "."', is_dir($RAIZ));
touch("$RAIZ/-estranho"); rm_rf("$RAIZ/-estranho"); t('rm_rf trata arquivo cujo nome começa com "-"', !file_exists("$RAIZ/-estranho"));

// ------------------------------------------------------------------------------------------------
secao('Endereços públicos (anti-SSRF) e nomes de branch (anti-injeção de opção do git)');
$casos = ['8.8.8.8' => 1, '1.1.1.1' => 1, '100.128.0.1' => 1, '::ffff:8.8.8.8' => 1, '2606:4700:4700::1111' => 1,
          '127.0.0.1' => 0, '10.0.0.5' => 0, '192.168.1.1' => 0, '172.16.0.1' => 0, '169.254.169.254' => 0, '0.0.0.0' => 0, '100.64.0.1' => 0, '100.127.255.255' => 0,
          '198.18.0.1' => 0, '198.19.255.1' => 0, '192.0.0.8' => 0, '::1' => 0, '::ffff:127.0.0.1' => 0, '::ffff:192.168.1.1' => 0, 'fe80::1' => 0, 'fc00::1' => 0, '[::1]' => 0, 'lixo' => 0, '' => 0];
foreach ($casos as $ip => $esp) t("ip_publico('$ip') = " . ($esp ? 'público' : 'bloqueado'), ip_publico((string)$ip) === (bool)$esp);
foreach (['main' => 1, 'master' => 1, 'feature/login' => 1, 'release-1.2.3' => 1, 'v2.0' => 1, '-x' => 0, '--upload-pack=touch /tmp/x' => 0, '' => 0, 'a b' => 0, 'a;b' => 0, 'a$(id)' => 0, str_repeat('a', 101) => 0] as $b => $esp)
    t("branch_valida('" . substr((string)$b, 0, 28) . "') = " . ($esp ? 'aceita' : 'recusa'), branch_valida((string)$b) === (bool)$esp);
t('auth_git sem token não acrescenta nada', auth_git('https://github.com/a/b', '') === []);
t('auth_git com token devolve argumentos separados (sem montar texto de shell)', auth_git('https://github.com/a/b', 'tok')[0] === '-c' && str_starts_with(auth_git('https://github.com/a/b', 'tok')[1], 'http.extraHeader=Authorization: Basic '));

// ------------------------------------------------------------------------------------------------
secao('ZIP: bomba, excesso de arquivos e zip-slip');
function fazer_zip(string $dest, callable $encher): void { $z = new ZipArchive(); $z->open($dest, ZipArchive::CREATE | ZipArchive::OVERWRITE); $encher($z); $z->close(); }
$normal = "$RAIZ/normal.zip"; fazer_zip($normal, function ($z) { $z->addFromString('site/index.html', 'ola'); $z->addFromString('site/css/a.css', 'x'); });
$z = new ZipArchive(); $z->open($normal); t('zip_limites aceita um ZIP normal', zip_limites($z) === null); $z->close();
$muitos = "$RAIZ/muitos.zip"; fazer_zip($muitos, function ($z) { for ($i = 0; $i <= ZIP_MAX_ARQUIVOS; $i++) $z->addFromString("d/$i.txt", ''); });
$z = new ZipArchive(); $z->open($muitos); t('zip_limites recusa ZIP com mais de 20.000 arquivos', str_contains((string)zip_limites($z), 'arquivos demais')); $z->close();
$bomba = "$RAIZ/bomba.zip"; $esparso = "$RAIZ/esparso.bin"; $h = fopen($esparso, 'w'); ftruncate($h, ZIP_MAX_BYTES + 64 * 1048576); fclose($h);   // arquivo esparso: 576 MB de zeros sem ocupar disco
fazer_zip($bomba, fn($z) => $z->addFile($esparso, 'grande.bin')); unlink($esparso);
$z = new ZipArchive(); $z->open($bomba);
t('o ZIP bomba é pequeno (' . round(filesize($bomba) / 1024) . ' KB) e fica enorme depois de aberto', filesize($bomba) < 5 * 1048576);
t('zip_limites recusa o ZIP que passa de 512 MB depois de aberto', str_contains((string)zip_limites($z), 'depois de aberto')); $z->close();
$total = ZIP_MAX_BYTES - 5; $mem = fopen('php://memory', 'w+'); fwrite($mem, str_repeat('a', 10)); rewind($mem); $saida = fopen('php://memory', 'w+');
t('zip_copiar para no teto mesmo que o ZIP minta sobre o tamanho', zip_copiar($mem, $saida, $total) === false);
$total = 0; rewind($mem); t('zip_copiar copia normalmente abaixo do teto', zip_copiar($mem, $saida, $total) === true && $total === 10);
try { extrair_zip($bomba, "$RAIZ/dest-bomba"); t('extrair_zip recusa a bomba', false); } catch (FalhaEnvio $e) { t('extrair_zip recusa a bomba', str_contains($e->getMessage(), 'depois de aberto')); }
t('extrair_zip não deixa pasta pela metade depois de recusar', !is_dir("$RAIZ/dest-bomba"));
mkdir("$RAIZ/dest-ok"); extrair_zip($normal, "$RAIZ/dest-ok");
t('extrair_zip extrai um ZIP normal', is_file("$RAIZ/dest-ok/site/index.html") && file_get_contents("$RAIZ/dest-ok/site/css/a.css") === 'x');
$slip = "$RAIZ/slip.zip"; fazer_zip($slip, fn($z) => $z->addFromString('../fora.txt', 'x'));
$z = new ZipArchive(); $criou = $z->open($slip) === true && $z->numFiles > 0; $z->close();
if ($criou) { mkdir("$RAIZ/dest-slip"); try { extrair_zip($slip, "$RAIZ/dest-slip"); t('zip-slip (../) é recusado', false); } catch (FalhaEnvio $e) { t('zip-slip (../) é recusado', str_contains($e->getMessage(), 'inseguro') && !file_exists("$RAIZ/fora.txt")); } }
else t('zip-slip: a biblioteca nem deixa criar o ZIP malicioso (ok)', true);

// ------------------------------------------------------------------------------------------------
require __DIR__ . '/cloudflare-teste.php';   // conferir como visitante + endereço próprio pelo Cloudflare (servidor de mentira)

// ------------------------------------------------------------------------------------------------
limpar($RAIZ);
echo "\nRESULTADO: $OK ok, " . count($FALHAS) . " falha(s)\n"; foreach ($FALHAS as $f) echo "  - $f\n";
exit($FALHAS ? 1 : 0);
