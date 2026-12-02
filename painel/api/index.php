<?php
// Painel do servidor A5 — API única. Rotas por ?a=acao. Tudo em JSON.
declare(strict_types=1);

const HOME_DIR = '/data/data/com.termux/files/home';
const PREFIX   = '/data/data/com.termux/files/usr';
const DATA     = HOME_DIR . '/painel/data';
const SITES_CONF = PREFIX . '/etc/nginx/sites';
const PAINEL_PORTA = 8090;
const PHP_SOCK = PREFIX . '/var/run/php-fpm.sock';
const RESERVADOS = ['painel', 'api', 's', 'admin', 'root'];
$GLOBALS['INC_SRV'] = PREFIX . '/etc/nginx/so-rede-confiavel.inc'; // ver rede.php

require __DIR__ . '/config.php';

@mkdir(DATA . '/sess', 0700, true);
@mkdir(DATA . '/tmp', 0700, true);

require __DIR__ . '/usuarios.php';
require __DIR__ . '/arquivos.php';
require __DIR__ . '/deploy.php';
require __DIR__ . '/github.php';
require __DIR__ . '/servidor.php';
require __DIR__ . '/bancos.php';
require __DIR__ . '/compartilhar.php';
require __DIR__ . '/mestre.php';
require __DIR__ . '/rede.php';
require __DIR__ . '/vigia.php';
require __DIR__ . '/acesso.php';
require __DIR__ . '/manutencao.php';
require __DIR__ . '/envio.php';
require __DIR__ . '/java-banco.php';

// Uso pelo terminal:
//   php index.php gerar-conf        reescreve o painel.conf do nginx
//   php index.php deploy NOME       baixa a última versão do repositório e publica (usado pelo webhook)
//   php index.php senha USUARIO X   troca a senha de um usuário (recuperação)
if (PHP_SAPI === 'cli') {
    $cmd = $argv[1] ?? '';
    if ($cmd === 'gerar-conf') {
        escrever_conf_painel(); echo "painel.conf gerado\n";
        // apps Java também (regera com o modelo atual: cache de estáticos etc.)
        foreach (listar_confs() as $n => $s) {
            $env = @parse_ini_file(HOME_DIR . "/sites/$n/java.env") ?: [];
            if (!empty($env['PORTA_APP']) && $s['porta']) { escrever_conf_java($n, (int)$s['porta'], (int)$env['PORTA_APP']); echo "$n.conf (java) gerado\n"; }
        }
        // servidor desligado de propósito: os sites continuam fora do nginx até alguém ligar de novo
        if (is_file(HOME_DIR . '/.servidor-pausado')) {
            @mkdir(PREFIX . '/etc/nginx/sites-pausados', 0755, true);
            foreach (glob(SITES_CONF . '/*.conf') ?: [] as $f) if (basename($f) !== 'painel.conf') rename($f, PREFIX . '/etc/nginx/sites-pausados/' . basename($f));
            echo "servidor desligado: sites continuam pausados\n";
        }
    }
    elseif ($cmd === 'tela-senha') {   // a senha VNC do painel (config.env) abre o droidVNC? aceita | recusada | sem-senha | desligada
        require_once __DIR__ . '/celular.php';
        if (VNC_SENHA === '') { echo "sem-senha
"; exit; }
        $s = @fsockopen('127.0.0.1', 5900, $e, $m, 3); if (!$s) { echo "desligada
"; exit; }
        try {
            stream_set_timeout($s, 5); vnc_ler($s, 12); fwrite($s, "RFB 003.008
");
            $n = ord(vnc_ler($s, 1)); $tipos = array_map('ord', str_split(vnc_ler($s, max(1, $n))));
            if (in_array(1, $tipos, true) && !in_array(2, $tipos, true)) { echo "aceita
"; exit; }   // sem senha nenhuma
            fwrite($s, chr(2)); $d = vnc_ler($s, 16); fwrite($s, vnc_resposta(VNC_SENHA, $d));
            echo unpack('N', vnc_ler($s, 4))[1] === 0 ? "aceita
" : "recusada
";
        } catch (Throwable $x) { echo "desligada
"; }
    }
    elseif ($cmd === 'metricas') {   // o que o painel consegue ler deste Android (diagnóstico)
        $ci = (string)@file_get_contents('/proc/cpuinfo'); $n = max(1, substr_count($ci, "
processor") + (str_starts_with($ci, 'processor') ? 1 : 0));
        echo json_encode(['cpu' => cpu_uso($n), 'nucleos' => $n, 'load' => carga_media(), 'uptime' => uptime_seg(), 'bateria' => bateria_estado()], JSON_UNESCAPED_UNICODE), "
";
    }
    elseif ($cmd === 'vigiar') { $r = vigiar(); foreach ($r['novos'] as $a) echo date('Y-m-d H:i:s') . " [{$a['nivel']}] {$a['titulo']}\n"; }
    elseif ($cmd === 'aplicar-redes') { [$ok, $log] = aplicar_redes(redes_config()); echo $ok ? "redes aplicadas\n" : $log; }
    elseif ($cmd === 'senha-inicial') {
        // SENHA_NOVA=… php index.php senha-inicial — instalar de novo (ex.: "Tentar de novo" no app) gera uma senha inicial
        // nova, e é ela que o PC mostra. Enquanto ninguém fez o primeiro acesso (só existe o root, ainda com a senha
        // inicial antiga), o root passa a usar a nova. Depois do primeiro acesso, não mexe em nada.
        $nova = (string)getenv('SENHA_NOVA');
        $velha = SENHA_INICIAL !== '' ? SENHA_INICIAL : trim((string)@file_get_contents(DATA . '/senha-inicial.txt'));
        if ($nova === '' || $nova === $velha) { echo "senha inicial sem mudança\n"; exit; }
        $us = usuarios();
        if (array_keys($us) !== ['root'] || !password_verify($velha, (string)($us['root']['hash'] ?? ''))) { echo "primeiro acesso já feito: senha mantida\n"; exit(2); }
        $us['root']['hash'] = password_hash($nova, PASSWORD_DEFAULT); salvar_usuarios($us);
        $f = HOME_DIR . '/painel/config.env';
        file_put_contents($f, preg_replace_callback('/^SENHA_INICIAL=.*$/m', fn() => 'SENHA_INICIAL=' . $nova, (string)file_get_contents($f)));
        @unlink(DATA . '/senha-inicial.txt');
        echo "senha inicial atualizada (a que o PC mostrou)\n";
    }
    elseif ($cmd === 'java-banco' && nome_valido($argv[2] ?? '') && is_file(HOME_DIR . "/sites/{$argv[2]}/java.env")) {
        // php index.php java-banco SITE [BANCO_PARA_COPIAR]  — cria o banco do app (se ainda não tem) e religa
        try { $m = garantir_banco_java($argv[2], (string)($argv[3] ?? '')); @unlink(HOME_DIR . "/sites/{$argv[2]}/.nao-sobe");
              rodar('java-app restart ' . escapeshellarg($argv[2]), 60); echo ($m ?: 'o app já tinha banco configurado') . "; app reiniciado\n"; }
        catch (Throwable $e) { echo 'erro: ' . $e->getMessage() . "\n"; exit(1); }
    }
    elseif ($cmd === 'envio-finalizar' && isset($argv[2])) { finalizar_montagem((string)$argv[2], (int)($argv[3] ?? 1)); }
    elseif ($cmd === 'deploy' && nome_valido($argv[2] ?? '')) { $r = git_atualizar($argv[2]); echo ($r[0] ? 'ok: ' : 'erro: ') . $r[1] . "\n"; }
    elseif ($cmd === 'conferir-repos') { foreach (conferir_repos() as $n => $r) echo "$n: $r\n"; }
    elseif ($cmd === 'reiniciar-celular') {
        require_once __DIR__ . '/celular.php';
        $log = DATA . '/reinicio.log';
        try { reiniciar_celular(); file_put_contents($log, date('c') . " comandos enviados\n", FILE_APPEND); }
        catch (Throwable $e) { file_put_contents($log, date('c') . ' ERRO: ' . $e->getMessage() . "\n", FILE_APPEND); exit(1); }
    }
    elseif ($cmd === 'senha' && isset($argv[2], $argv[3])) {
        $u = usuarios(); if (!isset($u[$argv[2]])) { echo "usuário não existe\n"; exit(1); }
        $u[$argv[2]]['hash'] = password_hash($argv[3], PASSWORD_DEFAULT); $u[$argv[2]]['ativo'] = true; salvar_usuarios($u);
        echo "senha de {$argv[2]} alterada\n";
    }
    exit;
}

ini_set('display_errors', '0');
ini_set('log_errors', '1');
mysqli_report(MYSQLI_REPORT_OFF);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

// ---------- utilidades ----------
function resposta(array $d, int $code = 200): never { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
function erro(string $msg, int $code = 400): never { resposta(['ok' => false, 'erro' => $msg], $code); }
function ler_json(string $f, $padrao = []) { $s = @file_get_contents($f); $j = $s ? json_decode($s, true) : null; return is_array($j) ? $j : $padrao; }
// Grava por arquivo temporário PRÓPRIO de cada processo (o nome fixo "$f.tmp" fazia dois gravadores pisarem um no outro) e renomeia (atômico).
function gravar_json(string $f, $d): void {
    $tmp = $f . '.' . getmypid() . '.' . bin2hex(random_bytes(3)) . '.tmp';
    if (file_put_contents($tmp, json_encode($d, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) === false) { @unlink($tmp); return; }
    if (!@rename($tmp, $f)) @unlink($tmp);
}
// Ler-alterar-gravar sem perder a alteração de outro processo: segura uma trava (flock) do arquivo durante a troca.
// A função $fn recebe o conteúdo atual e devolve o novo. Faça aqui só o que é rápido (nada de rede ou git).
function atualizar_json(string $f, callable $fn, $padrao = []): array {
    $h = @fopen($f . '.lock', 'c');
    if ($h) flock($h, LOCK_EX);   // sem a pasta gravável, segue sem trava (como antes) em vez de travar o painel
    try { $novo = $fn(ler_json($f, $padrao)); gravar_json($f, $novo); return $novo; }
    finally { if ($h) { flock($h, LOCK_UN); fclose($h); } }
}

function rodar(string $cmd, int $timeout = 60): array {
    $env = ['PATH' => PREFIX . '/bin', 'HOME' => HOME_DIR, 'PREFIX' => PREFIX, 'TMPDIR' => PREFIX . '/tmp', 'LANG' => 'C.UTF-8',
            'ANDROID_DATA' => '/data', 'ANDROID_ROOT' => '/system', 'TZ' => 'America/Sao_Paulo'];
    $p = proc_open(['/data/data/com.termux/files/usr/bin/bash', '-c', $cmd], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, HOME_DIR, $env);
    if (!is_resource($p)) return [127, '', 'falha ao executar'];
    stream_set_blocking($pipes[1], false); stream_set_blocking($pipes[2], false);
    $out = $err = ''; $ini = time();
    while (true) {
        $out .= stream_get_contents($pipes[1]); $err .= stream_get_contents($pipes[2]);
        $st = proc_get_status($p);
        if (!$st['running']) { $out .= stream_get_contents($pipes[1]); $err .= stream_get_contents($pipes[2]); $code = $st['exitcode']; break; }
        if (time() - $ini > $timeout) { proc_terminate($p, 9); $code = 124; break; }
        usleep(20000);
    }
    fclose($pipes[1]); fclose($pipes[2]); proc_close($p);
    return [$code, trim($out), trim($err)];
}
// Roda em segundo plano, sobrevivendo ao fim da requisição (ex.: reiniciar o próprio PHP).
function rodar_solto(string $cmd): void { rodar('nohup bash -c ' . escapeshellarg('sleep 1; ' . $cmd) . ' >/dev/null 2>&1 &', 5); }
// Lista de processos lida UMA vez por pedido direto do /proc (antes era um "pgrep" por serviço: ~0,7 s por status no celular).
function processos(): array {
    static $lista = null;
    if ($lista === null) {
        $lista = [];
        foreach (glob('/proc/[0-9]*/cmdline') ?: [] as $f) {
            $c = @file_get_contents($f);
            if ($c !== false && $c !== '') $lista[] = rtrim(str_replace("\0", ' ', $c));
        }
    }
    return $lista;
}
// Mesmo comportamento do "pgrep -f PADRÃO" (regex estendida sobre a linha de comando inteira).
function rodando(string $padrao): bool {
    $re = '~' . str_replace('~', '\~', $padrao) . '~';
    foreach (processos() as $c) if (@preg_match($re, $c)) return true;
    return false;
}
function porta_aberta(int $p): bool { $s = @fsockopen('127.0.0.1', $p, $e, $m, 0.4); if ($s) { fclose($s); return true; } return false; }
function ip_cliente(): string { return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'; }
// Túnel até a VPS: o script tunel-vps grava a rota atual em ~/.tunel-estado (modo=direto|reserva|desligado desde=… caiu=…)
function tunel_estado(): array {
    parse_str(str_replace(' ', '&', trim((string)@file_get_contents(HOME_DIR . '/.tunel-estado'))), $e);
    $vivo = rodando('tunel-vps laco');
    $modo = $vivo ? ($e['modo'] ?? 'desligado') : 'parado';
    return ['modo' => $modo, 'on' => in_array($modo, ['direto', 'reserva'], true), 'desde' => (int)($e['desde'] ?? 0), 'caiu' => (int)($e['caiu'] ?? 0), 'ultimo' => $e['ultimo'] ?? null];
}
// Modo bateria (script modo-bateria): fonte=tomada|bateria, limite e se o servidor foi desligado para economizar
function energia_estado(): array {
    parse_str(str_replace(' ', '&', trim((string)@file_get_contents(HOME_DIR . '/.modo-bateria'))), $e);
    return ['fonte' => $e['fonte'] ?? 'tomada', 'limite' => (int)($e['limite'] ?? 15), 'economia' => ($e['economia'] ?? '0') === '1', 'monitor' => rodando('modo-bateria laco')];
}
// Android 10+ esconde dos apps /proc/stat, /proc/loadavg, /proc/uptime e a bateria em /sys: lê o que der, sem quebrar
function ler_sistema(string $f): ?string { $s = @file_get_contents($f); return $s === false || trim($s) === '' ? null : $s; }
function uptime_seg(): int { $u = ler_sistema('/proc/uptime'); return $u !== null ? (int)floatval($u) : (int)(hrtime(true) / 1e9); }
function carga_media(): ?array { $l = ler_sistema('/proc/loadavg'); return $l === null ? null : array_map('floatval', array_slice(explode(' ', $l), 0, 3)); }
// bateria: /sys quando o Android deixa; senão o que o modo-bateria leu pelo app Termux:API (fica em bateria-api.json)
function bateria_estado(): array {
    $b = '/sys/class/power_supply/battery/';
    if (($n = ler_sistema($b . 'capacity')) !== null)
        return ['nivel' => (int)$n, 'temp' => ((int)ler_sistema($b . 'temp')) / 10, 'estado' => trim((string)ler_sistema($b . 'status')), 'fonte' => 'sys'];
    $c = ler_json(DATA . '/bateria-api.json');   // o modo-bateria regrava a cada 30 s; mais velho que 3 min = parado
    return !empty($c['ok']) && ($c['t'] ?? 0) > time() - 180
        ? ['nivel' => (int)$c['nivel'], 'temp' => round((float)$c['temp'], 1), 'estado' => (string)($c['estado'] ?? ''), 'fonte' => 'termux-api',
           'saude' => ucfirst(strtolower((string)($c['saude'] ?? ''))), 'mv' => (int)($c['mv'] ?? 0), 'ua' => (int)($c['ua'] ?? 0)]
        : ['nivel' => null, 'temp' => null, 'estado' => '', 'fonte' => null];
}
// Medidas por diferença (CPU, rede) precisam de uma janela de tempo. A amostra é uma só para todas as telas: dentro
// da janela (2,5 s) todo mundo recebe o mesmo resultado. Antes, cada tela que pedia regravava a amostra, e com o
// painel aberto no celular e no PC ao mesmo tempo uma via 5% e a outra 20% (janela de frações de segundo).
function amostra(string $nome, callable $ler, callable $calcular, float $janela = 2.5) {
    $f = DATA . "/$nome.json"; $ant = ler_json($f); $agora = microtime(true);
    if (isset($ant['ts'], $ant['r']) && $agora - $ant['ts'] < $janela && $agora >= $ant['ts']) return $ant['r'];
    $v = $ler();
    $r = isset($ant['ts'], $ant['v']) && $agora > $ant['ts'] ? $calcular($ant['v'], $v, $agora - $ant['ts']) : null;
    gravar_json($f, ['ts' => $agora, 'v' => $v, 'r' => $r]);
    return $r;
}

// CPU: do aparelho todo (/proc/stat) ou, quando o Android esconde, só a dos programas do servidor (os processos do Termux)
function cpu_uso(int $nucleos): array {
    if (ler_sistema('/proc/stat') !== null) {
        $uso = amostra('cpu-amostra', function () {
            $l = explode(' ', preg_replace('/\s+/', ' ', trim((string)strtok((string)ler_sistema('/proc/stat'), "\n"))));
            $vals = array_map('intval', array_slice($l, 1, 8));
            return ['t' => array_sum($vals), 'o' => ($vals[3] ?? 0) + ($vals[4] ?? 0)];
        }, fn($a, $b) => max(0, min(100, round(100 * (1 - ($b['o'] - $a['o']) / max(1, $b['t'] - $a['t'])), 1))));
        return ['uso' => $uso ?? 0.0, 'escopo' => 'aparelho'];
    }
    $uso = amostra('cpu-proprio-amostra', function () {
        $ticks = 0;
        foreach (glob('/proc/[0-9]*/stat') ?: [] as $f) {
            $s = @file_get_contents($f); if (!$s || ($p = strrpos($s, ')')) === false) continue;
            $c = explode(' ', substr($s, $p + 2)); $ticks += (int)($c[11] ?? 0) + (int)($c[12] ?? 0);
        }
        return $ticks;
    }, fn($a, $b, $dt) => $b >= $a ? max(0, min(100, round(($b - $a) / 100 / $dt / max(1, $nucleos) * 100, 1))) : 0.0);
    return ['uso' => $uso ?? 0.0, 'escopo' => 'servidor'];
}

// Rede atual: Wi-Fi (wlan0) ou dados móveis (rmnet*/ccmni*) e o IP local
// Rede: o painel pergunta a cada 3 s e ler a rede custa ~90 ms (abre o ifconfig); a resposta vale 15 s
function rede_atual(): array {
    static $r = null; if ($r !== null) return $r;
    $c = ler_json(DATA . '/rede-cache.json');
    if (($c['t'] ?? 0) > time() - 15 && isset($c['r'])) return $r = $c['r'];
    $r = rede_atual_ler(); @gravar_json(DATA . '/rede-cache.json', ['t' => time(), 'r' => $r]);
    return $r;
}
function rede_atual_ler(): array {
    [, $o] = rodar('ifconfig 2>/dev/null', 5); $ifs = []; $atual = '';
    foreach (explode("\n", $o) as $l) {
        if (preg_match('/^(\S+?):? /', $l, $m)) $atual = $m[1];
        elseif (preg_match('/inet (?:addr:)?([\d.]+)/', $l, $m) && $atual !== 'lo') $ifs[$atual] = $m[1];
    }
    if (!$ifs) {   // Android 11+: o ifconfig não enxerga as placas; pergunta ao sistema por qual IP sairia um pacote
        $s = @stream_socket_client('udp://8.8.8.8:53', $en, $em, 2);
        if ($s) { $n = (string)stream_socket_get_name($s, false); fclose($s); $ip = substr($n, 0, (int)strrpos($n, ':'));
                  if ($ip && !str_starts_with($ip, '127.')) $ifs['wlan0'] = $ip; }
    }
    $nome = isset($ifs['wlan0']) ? 'wlan0' : (array_key_first($ifs) ?? '');
    // sinal do Wi-Fi (dBm) direto do kernel: abaixo de -70 a rede fica instável (lag, picos de 100 ms+)
    $dbm = null; foreach (@file('/proc/net/wireless') ?: [] as $l) if (preg_match('/^\s*wlan0:\s+\S+\s+([\d.]+)\s+(-?[\d.]+)/', $l, $w)) $dbm = (int)$w[2];
    $sinal = $dbm === null ? null : ($dbm >= -60 ? 'ótimo' : ($dbm >= -67 ? 'bom' : ($dbm >= -75 ? 'fraco' : 'muito fraco')));
    return ['ip' => $ifs[$nome] ?? '', 'interface' => $nome, 'tipo' => $nome === 'wlan0' ? 'Wi-Fi' : ($nome ? 'dados móveis' : 'sem rede'),
            'sinal_dbm' => $nome === 'wlan0' ? $dbm : null, 'sinal' => $nome === 'wlan0' ? $sinal : null];
}
function ip_local(string $ip): bool { return str_starts_with($ip, '192.168.') || str_starts_with($ip, '10.') || $ip === '127.0.0.1'; }
function nome_valido(string $n): bool { return (bool)preg_match('/^[a-z0-9][a-z0-9-]{1,29}$/', $n) && !in_array($n, RESERVADOS, true); }

// ---------- links compartilhados (públicos, sem login e sem sessão) ----------
// Quem abre um link privado /s/SITE/... sem estar logado no painel: se o site tem endereço público, vai direto para ele
// (links antigos enviados por engano continuam funcionando); senão, vai para a tela de login do painel.
if (($_GET['a'] ?? '') === 'sem_login') {
    $uri = (string)($_SERVER['REQUEST_URI'] ?? '/');
    if (preg_match('~^/s/([a-z0-9-]+)(/.*)?$~', $uri, $m)) {
        foreach (publicos() as $slug => $p) if ($p['site'] === $m[1]) { header('Location: /' . $slug . ($m[2] ?? '/'), true, 302); exit; }
    }
    header('Location: /?voltar=' . rawurlencode($uri), true, 302); exit;
}
if (in_array($_GET['a'] ?? '', ['comp_check', 'comp_info', 'comp_entrar', 'comp_baixar'], true)) {
    if (ip_esta_bloqueado(ip_cliente())) erro('Acesso bloqueado para este endereço.', 403);
    rota_comp_publica($_GET['a'], $_SERVER['REQUEST_METHOD'] ?? 'GET');
}

// Identidade (sem login e sem sessão, para não criar cookie em quem só pergunta): o app do Windows aprende o domínio
// público do servidor e continua achando o aparelho quando ele muda de rede ou de IP. Para quem pergunta de fora vai só
// o domínio (que já é público); nome do aparelho, versão e IP da rede local só para a própria rede (ou pelo cabo).
if (($_GET['a'] ?? '') === 'identidade') {
    $dom = DOMINIO !== 'localhost' ? DOMINIO : null;
    resposta(ip_local(ip_cliente())
        ? ['ok' => true, 'nome' => NOME_APARELHO, 'dominio' => $dom, 'versao' => VERSAO_SERVIDOR, 'ip' => rede_atual()['ip'] ?: null]
        : ['ok' => true, 'dominio' => $dom]);
}

// ---------- sessão ----------
$https = ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
session_save_path(DATA . '/sess');
session_name('painel_a5');
// No app A5 Servidor o login dura 12 h mesmo fechando o app (no navegador vale até fechar a janela).
$app = str_contains($_SERVER['HTTP_USER_AGENT'] ?? '', 'A5PainelApp/');
session_set_cookie_params(['lifetime' => $app ? 43200 : 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Strict', 'secure' => $https]);
ini_set('session.gc_maxlifetime', '43200');
ini_set('session.use_strict_mode', '1');
session_start();

$acao = $_GET['a'] ?? '';
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$logado = !empty($_SESSION['user']) && ($_SESSION['exp'] ?? 0) > time() && validar_sessao(session_id(), (string)$_SESSION['user']);
if ($logado) $_SESSION['exp'] = time() + 43200;
elseif (!empty($_SESSION['user'])) { $_SESSION = []; } // sessão encerrada pelo admin ou usuário desativado

// Usado pelo nginx (auth_request) para proteger /s/<site>/
// Primeiro acesso (entrou com a senha inicial do servidor): fica marcado na sessão até criar a própria conta de admin.
$primeiro = $logado && !empty($_SESSION['primeiro']);
if ($acao === 'check') { http_response_code($logado && !$primeiro ? 204 : 401); exit; }
// Tela remota (/tela/): só administradores
if ($acao === 'check_admin') { http_response_code($logado && !$primeiro && (usuarios()[(string)$_SESSION['user']]['papel'] ?? '') === 'admin' ? 204 : 401); exit; }
// IP bloqueado manualmente (o nginx já recusa; isto é uma segunda barreira)
if (ip_esta_bloqueado(ip_cliente())) erro('Acesso bloqueado para este endereço.', 403);
// Webhook de deploy automático (GitHub/GitLab): não usa login, usa token.
if ($acao === 'hook') { session_write_close(); rota_webhook(); }

// ---------- login com bloqueio contra tentativas repetidas ----------
function bloqueio_estado(): array { return ler_json(DATA . '/bloqueio.json', ['ips' => [], 'global' => []]); }
function bloqueado(string $ip): int {
    $b = bloqueio_estado(); $agora = time();
    $ate = $b['ips'][$ip]['ate'] ?? 0;
    if ($ate > $agora) return $ate - $agora;
    if (!ip_local($ip)) {
        $recentes = array_filter($b['global'], fn($t) => $t > $agora - 1800);
        if (count($recentes) >= 30) return 1800 - ($agora - min($recentes));
    }
    return 0;
}
function registrar_falha(string $ip): void {
    $b = bloqueio_estado(); $agora = time();
    $f = ($b['ips'][$ip]['falhas'] ?? 0) + 1;
    $b['ips'][$ip] = ['falhas' => $f, 'ate' => $f >= 5 ? $agora + 900 * (2 ** min($f - 5, 4)) : 0];
    if (!ip_local($ip)) $b['global'][] = $agora;
    $b['global'] = array_values(array_filter($b['global'], fn($t) => $t > $agora - 1800));
    gravar_json(DATA . '/bloqueio.json', $b);
}
function limpar_falhas(string $ip): void { $b = bloqueio_estado(); unset($b['ips'][$ip]); gravar_json(DATA . '/bloqueio.json', $b); }

if ($acao === 'login') {
    if ($metodo !== 'POST') erro('método inválido', 405);
    $ip = ip_cliente();
    if ($s = bloqueado($ip)) erro('Muitas tentativas. Tente de novo em ' . ceil($s / 60) . ' min.', 429);
    $in = json_decode(file_get_contents('php://input') ?: '{}', true) ?: [];
    $nomeIn = strtolower(trim((string)($in['user'] ?? '')));
    $us = usuarios(); $u = $us[$nomeIn] ?? null;
    $ok = $u && password_verify((string)($in['pass'] ?? ''), $u['hash']);
    if (!$ok) { registrar_falha($ip); registrar_acesso($nomeIn, false, 'senha incorreta'); usleep(800000); erro('Usuário ou senha incorretos.', 401); }
    if (empty($u['ativo'])) { registrar_acesso($nomeIn, false, 'usuário desativado'); erro('Este usuário está desativado. Fale com o administrador.', 403); }
    // login em duas etapas: senha certa + código de 6 dígitos do app autenticador
    if (totp_ativo($u)) {
        $codigo = (string)($in['codigo'] ?? '');
        if ($codigo === '') resposta(['ok' => false, 'precisa_codigo' => true, 'erro' => 'Digite o código de 6 dígitos do seu app autenticador.'], 401);
        if (!totp_conferir($nomeIn, $u['totp'], $codigo)) { registrar_falha($ip); registrar_acesso($nomeIn, false, 'login: código de duas etapas errado'); usleep(800000);
            resposta(['ok' => false, 'precisa_codigo' => true, 'erro' => 'Código errado ou vencido. Use o que aparece agora no app.'], 401); }
    }
    limpar_falhas($ip);
    session_regenerate_id(true);
    $_SESSION['user'] = $nomeIn;
    $_SESSION['exp'] = time() + 43200;
    $_SESSION['csrf'] = bin2hex(random_bytes(24));
    // senha inicial do servidor + admin = primeiro acesso: antes de tudo, a pessoa cria a conta dela
    $_SESSION['primeiro'] = $u['papel'] === 'admin' && senha_inicial_em_uso($u['hash'] ?? '');
    registrar_sessao(session_id(), $nomeIn);
    $us[$nomeIn]['ultimo_login'] = date('c'); salvar_usuarios($us);
    registrar_acesso($nomeIn, true, $_SESSION['primeiro'] ? 'primeiro acesso (senha inicial)' : '');
    resposta(['ok' => true, 'user' => $nomeIn, 'papel' => $u['papel'], 'csrf' => $_SESSION['csrf'], 'senha_fraca' => senha_inicial_em_uso($u['hash'] ?? ''),
              'primeiro_acesso' => $_SESSION['primeiro']]);
}
if ($acao === 'me') {
    if (!$logado) resposta(['ok' => false, 'logado' => false]);
    $u = usuarios()[$_SESSION['user']] ?? [];
    resposta(['ok' => true, 'logado' => true, 'user' => $_SESSION['user'], 'papel' => $u['papel'] ?? 'leitura', 'csrf' => $_SESSION['csrf'],
              'senha_fraca' => senha_inicial_em_uso($u['hash'] ?? ''), 'primeiro_acesso' => $primeiro]);
}

// A partir daqui, só logado. Ações de escrita exigem o token CSRF.
if (!$logado) erro('não autenticado', 401);
if ($metodo === 'POST' && !hash_equals($_SESSION['csrf'] ?? '', $_SERVER['HTTP_X_CSRF'] ?? '')) erro('token inválido', 403);
if ($primeiro) {
    // cria o administrador escolhido pela pessoa, desativa o usuário inicial e já entra com a conta nova
    if ($acao === 'primeiro_admin' && $metodo === 'POST') {
        $in = json_decode(file_get_contents('php://input') ?: '{}', true) ?: [];
        $nome = strtolower(trim((string)($in['user'] ?? ''))); $senha = (string)($in['senha'] ?? '');
        $velho = (string)$_SESSION['user']; $us = usuarios();
        if (!usuario_valido($nome)) erro('Usuário inválido: 2 a 24 letras minúsculas, números, ponto, hífen ou _ (começando com letra).');
        if ($nome === $velho) erro("Escolha um nome diferente de \"$velho\": esse usuário inicial vai ser desativado.");
        if (isset($us[$nome])) erro('Esse usuário já existe. Escolha outro nome.');
        if (strlen($senha) < 8) erro('Use uma senha de pelo menos 8 caracteres.');
        if ($m = senha_ok($senha)) erro($m);
        if (password_verify($senha, $us[$velho]['hash'])) erro('Use uma senha diferente da senha inicial.');
        $us[$nome] = ['hash' => password_hash($senha, PASSWORD_DEFAULT), 'papel' => 'admin', 'ativo' => true, 'criado' => date('c'), 'ultimo_login' => date('c')];
        $us[$velho]['ativo'] = false;
        salvar_usuarios($us);
        session_regenerate_id(true);
        $_SESSION['user'] = $nome; $_SESSION['primeiro'] = false; $_SESSION['csrf'] = bin2hex(random_bytes(24));
        registrar_sessao(session_id(), $nome);
        encerrar_sessoes_de($velho);
        registrar_acesso($nome, true, "primeiro acesso: criou o administrador $nome e desativou $velho");
        resposta(['ok' => true, 'user' => $nome, 'papel' => 'admin', 'csrf' => $_SESSION['csrf'], 'msg' => "Pronto! Você entrou como $nome."]);
    }
    if ($acao !== 'logout') erro('Primeiro acesso: crie sua conta de administrador antes de continuar.', 428);
}
$EU = (string)$_SESSION['user']; $SID = session_id();
$PAPEL = usuarios()[$EU]['papel'] ?? 'leitura';
session_write_close(); // libera a sessão para requisições paralelas
if (!pode($PAPEL, $acao, $metodo)) erro('Seu usuário (' . (PAPEIS[$PAPEL] ?? $PAPEL) . ') não tem permissão para isso.', 403);

$entrada = $metodo === 'POST' && str_contains($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')
    ? (json_decode(file_get_contents('php://input') ?: '{}', true) ?: []) : $_POST;

// ---------- sites ----------
function listar_confs(): array {
    $r = [];
    // com o servidor desligado (servidor-energia), as configurações dos sites ficam em sites-pausados: continuam na lista
    foreach (array_merge(glob(SITES_CONF . '/*.conf') ?: [], glob(PREFIX . '/etc/nginx/sites-pausados/*.conf') ?: []) as $f) {
        $nome = basename($f, '.conf');
        if ($nome === 'painel') continue;
        $c = file_get_contents($f);
        preg_match('/listen\s+(\d+)/', $c, $p); preg_match('/root\s+([^;]+);/', $c, $rt);
        // "root" é sempre a pasta do site; quando o nginx aponta para uma subpasta pública (ex.: public/ do Laravel),
        // ela vem em "docroot" (senão excluir o site apagaria só a subpasta)
        $root = trim($rt[1] ?? (HOME_DIR . "/sites/$nome")); $docroot = '';
        if (str_starts_with($root, HOME_DIR . "/sites/$nome/")) { $docroot = substr($root, strlen(HOME_DIR . "/sites/$nome/")); $root = HOME_DIR . "/sites/$nome"; }
        $r[$nome] = ['porta' => (int)($p[1] ?? 0), 'root' => $root, 'docroot' => $docroot];
    }
    ksort($r);
    return $r;
}
function escrever_conf_painel(): void {
    $map = '';
    foreach (listar_confs() as $n => $s) if ($s['porta']) $map .= "    $n {$s['porta']};\n";
    // Apps Java (Spring etc.) já montam os links com o prefixo /s/NOME (X-Forwarded-Prefix): rota própria, sem sub_filter
    // (com sub_filter os links saíam /s/NOME/s/NOME/...).
    $javaLocs = '';
    foreach (listar_confs() as $n => $s) if ($s['porta'] && is_file(HOME_DIR . "/sites/$n/java.env")) $javaLocs .= <<<JL
    location ^~ /s/$n/ {
        auth_request /_auth;
        error_page 401 = @login;
        proxy_pass http://127.0.0.1:{$s['porta']}/;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Prefix /s/$n;
        proxy_set_header X-Forwarded-Proto \$http_x_forwarded_proto;
        proxy_redirect / /s/$n/;
        proxy_hide_header X-Frame-Options;
        add_header X-Frame-Options SAMEORIGIN always;
    }

JL;
    $compLocs = comp_locations();
    $h = HOME_DIR; $sock = PHP_SOCK; $pp = PAINEL_PORTA; $inc = IPS_INC;
    if (!is_file($inc)) file_put_contents($inc, "# IPs bloqueados pelo painel\n");
    // Contra rastreamento, só nas rotas do painel (os sites em /s/NOME ficam como o dono quiser):
    // não manda o endereço do painel para outros sites (Referrer), desliga Topics/FLoC e sensores, não deixa outro
    // site embutir o painel ou ler seus arquivos (frame/COOP/CORP), nada de indexação nem cópia em cache de busca.
    $priv = <<<'HDR'
        add_header X-Content-Type-Options nosniff always;
        add_header Referrer-Policy no-referrer always;
        add_header Permissions-Policy "browsing-topics=(), interest-cohort=(), geolocation=(), camera=(), microphone=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=()" always;
        add_header X-Frame-Options SAMEORIGIN always;
        add_header Cross-Origin-Opener-Policy same-origin always;
        add_header Cross-Origin-Resource-Policy same-origin always;
        add_header X-Robots-Tag "noindex, nofollow, noarchive, nosnippet" always;
HDR;
    $conf = <<<NGX
# Gerado pelo painel. Não edite à mão: é reescrito ao criar/excluir sites.
map \$painel_site \$painel_porta {
    default "";
$map}

server {
    listen $pp;
    include {$GLOBALS['INC_SRV']};
    root $h/painel/public;
    index index.html;
    absolute_redirect off;
    client_max_body_size 64m;
    set_real_ip_from 127.0.0.1;
    real_ip_header X-Forwarded-For;
    real_ip_recursive on;
    include $inc;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy same-origin always;

    location = / {
        add_header Cache-Control "no-cache" always;
$priv
        try_files /index.html =404;
    }
    location = /robots.txt {   # pede aos buscadores para não indexar o painel
        default_type text/plain;
        return 200 "User-agent: *
Disallow: /
";
    }
    location ~* ^/[^/]+\.(css|js|png|svg|ico|woff2?)\$ {
        expires 30d;   # versionados com ?v=N no index.html: mudou a versão, o navegador baixa de novo
$priv
    }
    location = /manifest.webmanifest {   # instalar o painel como app (Chrome/Edge): precisa do tipo certo
        types { }
        default_type application/manifest+json;
        add_header Cache-Control "no-cache" always;
$priv
    }
    location = /api {
$priv
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $h/painel/api/index.php;
        fastcgi_read_timeout 180;
        fastcgi_pass unix:$sock;
    }
    location = /_auth {
        internal;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $h/painel/api/index.php;
        fastcgi_param QUERY_STRING a=check;
        fastcgi_param REQUEST_METHOD GET;
        fastcgi_param CONTENT_LENGTH "";
        fastcgi_pass_request_body off;
        fastcgi_pass unix:$sock;
    }
    location = /_auth_admin {
        internal;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $h/painel/api/index.php;
        fastcgi_param QUERY_STRING a=check_admin;
        fastcgi_param REQUEST_METHOD GET;
        fastcgi_param CONTENT_LENGTH "";
        fastcgi_pass_request_body off;
        fastcgi_pass unix:$sock;
    }
    # Tela remota pelo painel (funciona de qualquer rede). Os arquivos do noVNC ficam copiados em ~/painel/tela
    # (o servidorzinho web do droidVNC falha com muitos pedidos ao mesmo tempo); o que faltar vem dele.
    location /tela/ {
        auth_request /_auth_admin;
        error_page 401 = @login;
        root $h/painel;
        index vnc.html;
        try_files \$uri @tela;
    }
    location @tela {
        rewrite ^/tela/(.*)\$ /\$1 break;
        proxy_pass http://127.0.0.1:5800;
    }
    location = /tela-ws {
        auth_request /_auth_admin;
        proxy_pass http://127.0.0.1:5900/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 1h;
        proxy_send_timeout 1h;
    }
    location = /_auth_comp {
        internal;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $h/painel/api/index.php;
        fastcgi_param QUERY_STRING a=comp_check;
        fastcgi_param REQUEST_METHOD GET;
        fastcgi_param CONTENT_LENGTH "";
        fastcgi_pass_request_body off;
        fastcgi_pass unix:$sock;
    }
    location @comp_negado {
        if (\$request_uri ~ "^/c/([A-Za-z0-9_-]{22})") { return 302 /compartilhado.html?t=\$1; }
        return 404;
    }
{$compLocs}$javaLocs    location ~ ^/s/(?<painel_site>[a-z0-9-]+)\$ { return 301 /s/\$painel_site/; }
    location ~ ^/s/(?<painel_site>[a-z0-9-]+)/(?<painel_resto>.*)\$ {
        auth_request /_auth;
        error_page 401 = @login;
        if (\$painel_porta = "") { return 404; }
        proxy_pass http://127.0.0.1:\$painel_porta/\$painel_resto\$is_args\$args;
        proxy_set_header Host \$host;
        proxy_set_header Accept-Encoding "";
        proxy_set_header X-Forwarded-Prefix /s/\$painel_site;
        proxy_redirect / /s/\$painel_site/;
        proxy_hide_header X-Frame-Options;
        add_header X-Frame-Options SAMEORIGIN always;
        sub_filter_types text/css;
        sub_filter_once off;
        sub_filter 'href="/' 'href="/s/\$painel_site/';
        sub_filter 'src="/' 'src="/s/\$painel_site/';
        sub_filter 'action="/' 'action="/s/\$painel_site/';
        sub_filter 'url(/' 'url(/s/\$painel_site/';
    }
    location @login {
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $h/painel/api/index.php;
        fastcgi_param QUERY_STRING a=sem_login;
        fastcgi_param REQUEST_METHOD GET;
        fastcgi_param CONTENT_LENGTH "";
        fastcgi_pass_request_body off;
        fastcgi_pass unix:$sock;
    }
    location ~ /\. { deny all; }
}

NGX;
    file_put_contents(SITES_CONF . '/painel.conf', $conf);
}
// Site Java: o nginx escuta a porta do site e repassa ao app (127.0.0.1:porta+1000).
function escrever_conf_java(string $n, int $porta, int $portaApp): void {
    $root = HOME_DIR . "/sites/$n";
    $conf = <<<NGX
# Site Java ($n) — gerado pelo painel
server {
    listen $porta;
    include {$GLOBALS['INC_SRV']};
    root $root;
    client_max_body_size 64m;
    # arquivos estáticos do app: o navegador guarda por 1 h (o Spring Security manda "no-store" até no CSS/logo,
    # e cada arquivo baixado de novo custa uma ida e volta inteira pelo túnel)
    location ~* \.(css|js|mjs|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|map)\$ {
        proxy_pass http://127.0.0.1:$portaApp;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$http_x_forwarded_proto;
        proxy_set_header X-Forwarded-Prefix \$http_x_forwarded_prefix;
        proxy_hide_header Cache-Control;
        proxy_hide_header Expires;
        proxy_hide_header Pragma;
        expires 1h;
        error_page 502 503 504 = @java_fora;
    }
    location / {
        proxy_pass http://127.0.0.1:$portaApp;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$http_x_forwarded_proto;
        proxy_set_header X-Forwarded-Prefix \$http_x_forwarded_prefix;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$http_connection;
        proxy_read_timeout 180s;
        error_page 502 503 504 = @java_fora;
    }
    location @java_fora {
        default_type text/html;
        add_header Retry-After 15 always;
        return 503 '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="10"><title>$n</title><body style="font-family:system-ui;background:#0b0f14;color:#e6edf3;display:grid;place-items:center;min-height:100vh;margin:0"><div><h2>☕ $n está iniciando ou parado</h2><p>Apps Java levam 1 a 2 minutos para subir neste servidor. A página recarrega sozinha.</p></div>';
    }
}

NGX;
    file_put_contents(SITES_CONF . "/$n.conf", $conf);
}
function java_info(string $n): ?array {
    $d = HOME_DIR . "/sites/$n";
    if (!is_file("$d/java.env")) return null;
    $env = @parse_ini_file("$d/java.env") ?: [];
    $pid = (int)@file_get_contents("$d/app.pid");
    $vivo = $pid > 0 && is_dir("/proc/$pid");
    $mb = 0; if ($vivo && preg_match('/VmRSS:\s+(\d+)/', (string)@file_get_contents("/proc/$pid/status"), $m)) $mb = (int)round($m[1] / 1024);
    $portaApp = (int)($env['PORTA_APP'] ?? 0);
    return ['jar' => is_file("$d/app.jar"), 'rodando' => $vivo, 'pronto' => $vivo && porta_aberta($portaApp), 'mb' => $mb,
            'xmx' => $env['XMX'] ?? '200m', 'porta_app' => $portaApp,
            'jar_kb' => is_file("$d/app.jar") ? (int)ceil(filesize("$d/app.jar") / 1024) : 0,
            'jar_data' => is_file("$d/app.jar") ? date('c', filemtime("$d/app.jar")) : null];
}
function recarregar_nginx(): array { [$c, $o, $e] = rodar('nginx -t 2>&1 && nginx -s reload 2>&1'); return [$c === 0, $o . $e]; }
function proxima_porta(): int {
    $usadas = array_column(listar_confs(), 'porta'); $usadas[] = PAINEL_PORTA;
    for ($p = 8081; $p < 8190; $p++) if (!in_array($p, $usadas, true) && !porta_aberta($p)) return $p;
    erro('sem portas livres');
}
function meta_sites(): array { return ler_json(DATA . '/sites.json'); }

// ---------- rotas ----------
if (str_starts_with($acao, 'arq_')) rota_arquivos($acao, $entrada, $metodo);
if (in_array($acao, ['deploy_info', 'git_importar', 'git_atualizar', 'webhook_gerar', 'url_importar'], true)) rota_deploy($acao, $entrada);
if (str_starts_with($acao, 'github_')) rota_github($acao, $entrada, $EU);
if (in_array($acao, ['servidor', 'reiniciar_celular', 'limpar'], true)) rota_servidor($acao, $entrada, $EU);
if (str_starts_with($acao, 'db_')) rota_bancos($acao, $entrada, $metodo, $EU);
if (in_array($acao, ['comp_listar', 'comp_criar', 'comp_revogar', 'site_exportar', 'pub_salvar', 'pub_remover'], true)) rota_comp($acao, $entrada, $EU);
if (str_starts_with($acao, 'mestre_')) rota_mestre($acao, $entrada, $EU, $PAPEL);
if (str_starts_with($acao, 'rede_')) rota_rede($acao, $entrada, $EU, $PAPEL);
if (str_starts_with($acao, 'acesso_')) rota_acesso($acao, $entrada, $EU, $PAPEL);
if (preg_match('/^((backup|atualizar|avisos|totp)_|app_android$)/', $acao)) rota_manutencao($acao, $entrada, $EU, $PAPEL, $metodo);
if (str_starts_with($acao, 'envio_')) rota_envio($acao, $entrada, $EU);
if (in_array($acao, ['alertas', 'alertas_lidos', 'alertas_vigiar', 'alertas_seguranca'], true)) rota_alertas($acao, $entrada, $EU);

switch ($acao) {

case 'logout':
    encerrar_sessao($SID);
    session_start(); $_SESSION = []; session_destroy();
    resposta(['ok' => true]);

case 'status': {
    $ci = (string)@file_get_contents('/proc/cpuinfo');
    $nucleos = max(1, substr_count($ci, "\nprocessor") + (str_starts_with($ci, 'processor') ? 1 : 0));
    $cpuInfo = cpu_uso($nucleos); $cpu = $cpuInfo['uso'];

    $mi = []; foreach (@file('/proc/meminfo') ?: [] as $ln) if (preg_match('/^(\w+):\s+(\d+)/', $ln, $m)) $mi[$m[1]] = (int)$m[2];
    $memTotal = $mi['MemTotal'] ?? 1; $memLivre = ($mi['MemAvailable'] ?? (($mi['MemFree'] ?? 0) + ($mi['Buffers'] ?? 0) + ($mi['Cached'] ?? 0)));
    $rede = rede_atual(); $tunel = tunel_estado(); $acesso = acesso_estado();
    $servTunel = match ($acesso['modo']) {
        'vps' => ['id' => 'tunel', 'nome' => 'Túnel VPS', 'desc' => ['direto' => 'acesso externo · rota principal (2222)', 'reserva' => 'acesso externo · rota reserva (HTTPS 443)'][$tunel['modo']] ?? 'acesso externo · sem conexão', 'on' => $tunel['on']],
        'cloudflare' => ['id' => 'tunel', 'nome' => 'Túnel Cloudflare', 'desc' => $acesso['on'] ? 'acesso externo · conectado' : 'acesso externo · ' . $acesso['detalhe'], 'on' => $acesso['on']],
        default => ['id' => 'tunel', 'nome' => 'Acesso de fora', 'desc' => 'só rede local (sem túnel)', 'on' => true],
    };
    $vnc = porta_aberta(5800); // porta web do droidVNC: não incomoda o servidor VNC (5900) a cada 3 s
    resposta(['ok' => true,
        'cpu' => $cpu, 'cpu_escopo' => $cpuInfo['escopo'], 'nucleos' => $nucleos,
        'load' => carga_media(),
        'mem' => ['total' => $memTotal, 'livre' => $memLivre],
        'disco' => ['total' => (float)disk_total_space(HOME_DIR), 'livre' => (float)disk_free_space(HOME_DIR)],
        'bateria' => bateria_estado(),
        'uptime' => uptime_seg(), 'pausado' => is_file(HOME_DIR . '/.servidor-pausado'),
        'ip' => $rede['ip'],
        'rede' => $rede, 'tunel' => $tunel, 'acesso' => $acesso, 'energia' => energia_estado(), 'alertas' => alertas_nao_lidos($EU), 'dominio' => DOMINIO, 'nome' => NOME_APARELHO,
        'servicos' => [
            ['id' => 'nginx',   'nome' => 'Nginx',     'desc' => 'servidor web',        'on' => rodando('nginx: master')],
            ['id' => 'php',     'nome' => 'PHP-FPM',   'desc' => 'PHP ' . PHP_VERSION,  'on' => rodando('php-fpm: master')],
            ['id' => 'mariadb', 'nome' => 'MariaDB',   'desc' => 'banco de dados',      'on' => rodando('bin/mariadbd( |$)')],
            $servTunel,
            ['id' => 'ssh',     'nome' => 'SSH',       'desc' => 'porta 8022',          'on' => rodando('^sshd')],
            ['id' => 'vnc',     'nome' => 'Tela (VNC)','desc' => 'droidVNC-NG :5900',   'on' => $vnc],
        ],
        'hora' => date('c'),
    ]);
}

case 'servico': {
    $id = $entrada['id'] ?? ''; $op = $entrada['op'] ?? '';
    $cmds = [
        'nginx'   => ['restart' => 'nginx -t && nginx -s reload'],
        'php'     => ['restart' => "pkill -f 'php-fpm: master'; sleep 1; php-fpm"],
        'mariadb' => ['start' => 'nohup mariadbd-safe >/dev/null 2>&1 &', 'stop' => "pkill -f mariadbd-safe; pkill -f 'bin/mariadbd'", 'restart' => "pkill -f mariadbd-safe; pkill -f 'bin/mariadbd'; sleep 3; nohup mariadbd-safe >/dev/null 2>&1 &"],
        'tunel'   => ['start' => 'acesso aplicar', 'stop' => 'tunel-vps stop; tunel-cf stop', 'restart' => 'tunel-vps stop; tunel-cf stop; sleep 2; acesso aplicar'],
        'tudo'    => ['restart' => 'servidor restart; tunel-vps stop; tunel-cf stop; sleep 2; acesso aplicar'],
    ];
    if (!isset($cmds[$id][$op])) erro('ação não permitida');
    if ($id !== 'tudo') marcar_parado($id, $op === 'stop');
    rodar_solto($cmds[$id][$op]); // solto: algumas ações derrubam a própria conexão
    resposta(['ok' => true, 'msg' => "$id: $op enviado"]);
}

case 'tela_senha': {   // só administrador (papéis): a tela remota abre sem pedir a senha do droidVNC
    resposta(['ok' => true, 'senha' => VNC_SENHA]);
}

case 'energia': {   // ligar / desligar / reiniciar o servidor sem desligar o celular (script servidor-energia)
    $op = (string)($entrada['op'] ?? '');
    if (!in_array($op, ['ligar', 'desligar', 'reiniciar'], true)) erro('ação não permitida');
    rodar_solto('QUEM=' . escapeshellarg('painel:' . $EU) . ' servidor-energia ' . $op);   // solto: reiniciar derruba a própria conexão
    resposta(['ok' => true, 'msg' => ['ligar' => 'Ligando o servidor…', 'desligar' => 'Desligando o servidor…', 'reiniciar' => 'Reiniciando o servidor…'][$op]]);
}

case 'sites': {
    $meta = meta_sites(); $lista = []; $deps = deploys();
    $duCache = ler_json(DATA . '/du.json'); $mudou = false;
    foreach (listar_confs() as $n => $s) {
        if (($duCache[$n]['t'] ?? 0) < time() - 300 || isset($_GET['recalcular'])) { // tamanho da pasta: recalcula no máximo a cada 5 min
            [, $kb] = rodar('du -sk ' . escapeshellarg($s['root']) . ' 2>/dev/null | cut -f1', 10);
            $duCache[$n] = ['t' => time(), 'kb' => (int)$kb]; $mudou = true;
        }
        $du = $duCache[$n]['kb'];
        [, $git] = rodar('git --git-dir=' . escapeshellarg(HOME_DIR . "/repos/$n.git") . " log -1 --format='%h|%s|%cr' 2>/dev/null", 10);
        $g = $git ? explode('|', $git, 3) : null;
        $arqs = 0; foreach ((array)@scandir($s['root']) as $a) if ($a !== '.' && $a !== '..') $arqs++;
        $java = java_info($n);
        $tipo = $java ? 'java' : (is_file($s['root'] . '/index.php') || ($s['docroot'] !== '' && is_file($s['root'] . "/{$s['docroot']}/index.php")) ? 'php' : 'estatico');
        $pub = null; foreach (publicos() as $sl => $pp) if ($pp['site'] === $n) { $pub = URL_EXTERNA . "/$sl/"; break; }
        $lista[] = ['nome' => $n, 'publico' => $pub, 'porta' => $s['porta'], 'online' => $java ? $java['pronto'] : porta_aberta($s['porta']), 'kb' => (int)$du, 'arquivos' => $arqs,
            'tipo' => $tipo, 'php' => $tipo === 'php', 'java' => $java, 'git' => $g ? ['hash' => $g[0], 'msg' => $g[1] ?? '', 'quando' => $g[2] ?? ''] : null,
            'desc' => $meta[$n]['desc'] ?? '', 'criado' => $meta[$n]['criado'] ?? null, 'cor' => $meta[$n]['cor'] ?? null,
            'repo' => isset($deps[$n]['url']) ? ['url' => $deps[$n]['url'], 'branch' => $deps[$n]['branch'], 'auto' => !empty($deps[$n]['webhook']), 'ultimo' => $deps[$n]['ultimo'] ?? null] : null];
    }
    if ($mudou) gravar_json(DATA . '/du.json', $duCache);
    resposta(['ok' => true, 'sites' => $lista]);
}

case 'site_criar': {
    $n = strtolower(trim((string)($entrada['nome'] ?? ''))); $modelo = $entrada['modelo'] ?? 'html';
    if (!nome_valido($n)) erro('Nome inválido: use 2 a 30 letras minúsculas, números ou hífen.');
    if (isset(listar_confs()[$n])) erro('Já existe um site com esse nome.');
    $porta = proxima_porta();
    [$c, $o, $e] = rodar('novo-site ' . escapeshellarg($n) . ' ' . $porta, 60);
    if ($c !== 0) erro('Falha ao criar: ' . ($e ?: $o));
    $dir = HOME_DIR . "/sites/$n"; $titulo = htmlspecialchars(trim((string)($entrada['desc'] ?? '')) ?: $n, ENT_QUOTES);
    @unlink("$dir/index.html");
    if ($modelo === 'java') {
        if (!is_file(PREFIX . '/bin/java')) erro('Java não está instalado no celular.');
        $xmx = in_array($entrada['xmx'] ?? '', ['128m', '200m', '256m', '384m'], true) ? $entrada['xmx'] : '200m';
        $portaApp = $porta + 1000;
        file_put_contents("$dir/java.env", "PORTA_APP=$portaApp\nXMX=$xmx\nJAVA_OPTS_EXTRA=\"\"\n");
        escrever_conf_java($n, $porta, $portaApp);
    } elseif ($modelo === 'php') {
        file_put_contents("$dir/index.php", "<?php\n\$agora = date('d/m/Y H:i:s');\n?>\n<!doctype html><html lang=\"pt-br\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>$titulo</title>\n<style>body{font-family:system-ui;background:#0b0f14;color:#e6edf3;display:grid;place-items:center;min-height:100vh;margin:0}code{color:#7ee787}</style>\n<main><h1>$titulo</h1><p>PHP <code><?= PHP_VERSION ?></code> rodando no celular — <?= \$agora ?></p></main></html>\n");
    } else {
        file_put_contents("$dir/index.html", "<!doctype html><html lang=\"pt-br\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>$titulo</title>\n<style>body{font-family:system-ui;background:#0b0f14;color:#e6edf3;display:grid;place-items:center;min-height:100vh;margin:0}</style>\n<main><h1>$titulo</h1><p>Site novo no servidor do celular. Envie seus arquivos pelo painel ou com git push.</p></main></html>\n");
    }
    $meta = meta_sites(); $meta[$n] = ['desc' => (string)($entrada['desc'] ?? ''), 'criado' => date('c'), 'cor' => $entrada['cor'] ?? null];
    gravar_json(DATA . '/sites.json', $meta);
    escrever_conf_painel(); [$ok, $log] = recarregar_nginx();
    // O nginx recarrega em segundo plano: espera a porta nova abrir (até 6 s) antes de responder.
    for ($i = 0; $i < 30 && !porta_aberta($porta); $i++) usleep(200000);
    usleep(400000);
    resposta(['ok' => $ok, 'site' => $n, 'porta' => $porta, 'log' => $log]);
}

case 'site_excluir': {
    $n = (string)($entrada['nome'] ?? '');
    if (!isset(listar_confs()[$n]) || ($entrada['confirmar'] ?? '') !== $n) erro('Confirmação inválida.');
    $root = listar_confs()[$n]['root'];
    if (!str_starts_with($root, HOME_DIR . '/sites/')) erro('Pasta fora do local esperado; exclusão recusada.');
    if (is_file("$root/java.env")) rodar('java-app stop ' . escapeshellarg($n), 30);
    @unlink(SITES_CONF . "/$n.conf");
    rodar('rm -rf ' . escapeshellarg($root) . ' ' . escapeshellarg(HOME_DIR . "/repos/$n.git") . ' ' . escapeshellarg(DEPLOYS . "/$n") . ' ' . escapeshellarg(VERSOES . "/$n") . ' ' . escapeshellarg(VERSOES . "/$n.lock"));
    $meta = meta_sites(); unset($meta[$n]); gravar_json(DATA . '/sites.json', $meta);
    atualizar_deploys(function (array $d) use ($n) { unset($d[$n]); return $d; });
    $cs = comps(); foreach ($cs as $t => $c) if ($c['site'] === $n) unset($cs[$t]); salvar_comps($cs);
    $ps = publicos(); foreach ($ps as $sl => $p) if ($p['site'] === $n) unset($ps[$sl]); gravar_json(PUBLICOS_JSON, $ps);
    escrever_conf_painel(); [$ok, $log] = recarregar_nginx();
    resposta(['ok' => $ok, 'log' => $log]);
}

case 'site_upload': {
    $f = $_FILES['arquivo'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK) erro('Falha no envio (limite: 64 MB).');
    resposta(['ok' => true, 'msg' => publicar_arquivo((string)($_POST['nome'] ?? ''), $f['tmp_name'], $f['name'], true)]);
}

case 'senha': {
    $atual = (string)($entrada['atual'] ?? ''); $nova = (string)($entrada['nova'] ?? '');
    $us = usuarios();
    if (!password_verify($atual, $us[$EU]['hash'])) { registrar_acesso($EU, false, 'troca de senha: senha atual errada'); usleep(600000); erro('Senha atual incorreta.'); }
    if ($m = senha_ok($nova)) erro($m);
    if ($nova === $atual) erro('A nova senha é igual à atual.');
    $us[$EU]['hash'] = password_hash($nova, PASSWORD_DEFAULT); salvar_usuarios($us);
    $n = encerrar_sessoes_de($EU, $SID);
    registrar_acesso($EU, true, 'senha alterada');
    resposta(['ok' => true, 'msg' => 'Senha alterada.' . ($n ? " $n outra(s) sessão(ões) desse usuário foram encerradas." : '')]);
}

case 'usuarios': {
    $l = []; foreach (usuarios() as $nome => $u) $l[] = ['user' => $nome, 'papel' => $u['papel'], 'ativo' => !empty($u['ativo']),
        'criado' => $u['criado'] ?? null, 'ultimo_login' => $u['ultimo_login'] ?? null, 'eu' => $nome === $EU];
    resposta(['ok' => true, 'usuarios' => $l, 'papeis' => PAPEIS]);
}
case 'usuario_salvar': {
    $nome = strtolower(trim((string)($entrada['user'] ?? ''))); $papel = (string)($entrada['papel'] ?? 'dev');
    $senha = (string)($entrada['senha'] ?? ''); $ativo = (bool)($entrada['ativo'] ?? true);
    if (!usuario_valido($nome)) erro('Usuário inválido: 2 a 24 letras minúsculas, números, ponto, hífen ou _ (começando com letra).');
    if (!isset(PAPEIS[$papel])) erro('Papel inválido.');
    $us = usuarios(); $novo = !isset($us[$nome]);
    if ($novo && $senha === '') erro('Defina uma senha para o novo usuário.');
    if ($senha !== '' && ($m = senha_ok($senha))) erro($m);
    $admins = count(array_filter($us, fn($u, $k) => $u['papel'] === 'admin' && !empty($u['ativo']) && $k !== $nome, ARRAY_FILTER_USE_BOTH));
    if (($papel !== 'admin' || !$ativo) && $admins === 0) erro('É preciso manter pelo menos um administrador ativo.');
    $us[$nome] = ['hash' => $senha !== '' ? password_hash($senha, PASSWORD_DEFAULT) : $us[$nome]['hash'], 'papel' => $papel, 'ativo' => $ativo,
                  'criado' => $us[$nome]['criado'] ?? date('c'), 'ultimo_login' => $us[$nome]['ultimo_login'] ?? null];
    salvar_usuarios($us);
    if (!$ativo || ($senha !== '' && !$novo)) encerrar_sessoes_de($nome, $nome === $EU ? $SID : null);
    registrar_acesso($EU, true, ($novo ? 'criou' : 'alterou') . " usuário $nome ($papel" . ($ativo ? '' : ', desativado') . ')');
    resposta(['ok' => true, 'msg' => $novo ? "Usuário $nome criado." : "Usuário $nome atualizado."]);
}
case 'usuario_excluir': {
    $nome = (string)($entrada['user'] ?? ''); $us = usuarios();
    if (!isset($us[$nome])) erro('Usuário não encontrado.');
    if ($nome === $EU) erro('Você não pode excluir o próprio usuário.');
    if ($us[$nome]['papel'] === 'admin' && count(array_filter($us, fn($u) => $u['papel'] === 'admin' && !empty($u['ativo']))) <= 1) erro('É o último administrador.');
    unset($us[$nome]); salvar_usuarios($us); encerrar_sessoes_de($nome);
    registrar_acesso($EU, true, "excluiu usuário $nome");
    resposta(['ok' => true, 'msg' => "Usuário $nome excluído."]);
}
case 'sessoes': {
    $l = [];
    foreach (sessoes() as $sid => $s) {
        if ($PAPEL !== 'admin' && $s['user'] !== $EU) continue;
        $l[] = ['id' => id_curto((string)$sid), 'user' => $s['user'], 'ip' => $s['ip'], 'navegador' => navegador($s['ua'] ?? ''),
                'inicio' => date('c', $s['inicio']), 'visto' => date('c', $s['visto']), 'atual' => $sid === $SID];
    }
    usort($l, fn($a, $b) => strcmp($b['visto'], $a['visto']));
    resposta(['ok' => true, 'sessoes' => $l]);
}
case 'sessao_encerrar': {
    $id = (string)($entrada['id'] ?? '');
    foreach (sessoes() as $sid => $s) if (hash_equals(id_curto((string)$sid), $id)) {
        if ($PAPEL !== 'admin' && $s['user'] !== $EU) erro('Sem permissão.', 403);
        encerrar_sessao((string)$sid); registrar_acesso($EU, true, "encerrou sessão de {$s['user']} ({$s['ip']})");
        resposta(['ok' => true, 'msg' => 'Sessão encerrada.']);
    }
    erro('Sessão não encontrada.');
}
case 'acessos':
    resposta(['ok' => true, 'acessos' => array_map(fn($a) => $a + ['navegador' => navegador($a['ua'] ?? '')], ler_acessos(200))]);
case 'bloqueios': {
    $b = bloqueio_estado(); $l = [];
    foreach ($b['ips'] as $ip => $v) $l[] = ['ip' => $ip, 'falhas' => $v['falhas'], 'ate' => $v['ate'] > time() ? date('c', $v['ate']) : null];
    resposta(['ok' => true, 'ips' => $l, 'global_recentes' => count(array_filter($b['global'], fn($t) => $t > time() - 1800))]);
}
case 'ips':
    resposta(['ok' => true, 'ips' => array_map(fn($k, $v) => ['ip' => $k] + $v, array_keys(ips_bloqueados()), ips_bloqueados()), 'meu_ip' => ip_cliente()]);
case 'ip_bloquear': {
    $ip = trim((string)($entrada['ip'] ?? '')); $motivo = mb_substr(trim((string)($entrada['motivo'] ?? '')), 0, 120);
    if (!ip_ou_faixa_valida($ip)) erro('Informe um IP (ex.: 45.12.3.4) ou faixa (ex.: 45.12.3.0/24).');
    if (ip_na_faixa(ip_cliente(), $ip)) erro('Esse bloqueio incluiria o seu próprio IP (' . ip_cliente() . ') e você perderia o acesso.');
    if (ip_na_faixa('127.0.0.1', $ip)) erro('Esse endereço é usado internamente pelo servidor; não pode ser bloqueado.');
    $l = ips_bloqueados(); $l[$ip] = ['motivo' => $motivo, 'criado' => date('c'), 'por' => $EU];
    gravar_json(DATA . '/ips_bloqueados.json', $l); aplicar_bloqueios_nginx($l);
    registrar_acesso($EU, true, "bloqueou o IP $ip" . ($motivo ? " ($motivo)" : ''));
    resposta(['ok' => true, 'msg' => "IP $ip bloqueado."]);
}
case 'ip_desbloquear': {
    $ip = (string)($entrada['ip'] ?? ''); $l = ips_bloqueados();
    if (!isset($l[$ip])) erro('Esse IP não está na lista.');
    unset($l[$ip]); gravar_json(DATA . '/ips_bloqueados.json', $l); aplicar_bloqueios_nginx($l);
    registrar_acesso($EU, true, "desbloqueou o IP $ip");
    resposta(['ok' => true, 'msg' => "IP $ip liberado."]);
}
case 'politica': {
    if ($metodo === 'POST') {
        $min = max(4, min(64, (int)($entrada['min'] ?? 4)));
        $proib = array_values(array_unique(array_filter(array_map(fn($s) => mb_substr(trim((string)$s), 0, 64), (array)($entrada['proibidas'] ?? [])), 'strlen')));
        gravar_json(DATA . '/politica.json', ['min' => $min, 'proibidas' => array_slice($proib, 0, 200)]);
        registrar_acesso($EU, true, "alterou a política de senhas (mínimo $min, " . count($proib) . ' proibidas)');
    }
    $p = politica();
    $fracos = []; foreach (usuarios() as $n => $u) foreach ($p['proibidas'] as $x) if (password_verify((string)$x, $u['hash'])) $fracos[] = $n;
    resposta(['ok' => true, 'min' => $p['min'], 'proibidas' => $p['proibidas'], 'usuarios_com_senha_proibida' => array_values(array_unique($fracos))]);
}
case 'sessoes_encerrar_todas': {
    $n = 0; foreach (sessoes() as $sid => $s) if ($sid !== $SID) { encerrar_sessao((string)$sid); $n++; }
    registrar_acesso($EU, true, "encerrou todas as outras sessões ($n)");
    resposta(['ok' => true, 'msg' => "$n sessão(ões) encerrada(s)."]);
}
case 'bloqueio_limpar': {
    $ip = (string)($entrada['ip'] ?? ''); $b = bloqueio_estado();
    if ($ip === '*') { $b = ['ips' => [], 'global' => []]; } else { unset($b['ips'][$ip]); }
    gravar_json(DATA . '/bloqueio.json', $b); registrar_acesso($EU, true, "desbloqueou $ip");
    resposta(['ok' => true, 'msg' => 'Desbloqueado.']);
}
}
rotas_restantes($acao, $entrada, $metodo);

// Publica um arquivo recebido (upload, URL…) no site: .zip (substitui o conteúdo), .html/.php (vira a página inicial) ou .jar (app Java).
function publicar_arquivo(string $n, string $tmpFile, string $nomeOriginal, bool $upload): string {
    $confs = listar_confs();
    if (!isset($confs[$n])) erro('Site não encontrado.');
    $mover = fn(string $de, string $para) => $upload ? move_uploaded_file($de, $para) : copy($de, $para);
    $dest = $confs[$n]['root'];
    $nomeArq = strtolower($nomeOriginal);
    if (str_ends_with($nomeArq, '.jar') || str_ends_with($nomeArq, '.war')) {
        if (!is_file("$dest/java.env")) erro('Este site não é Java. Crie um site do tipo "Spring Boot / Java" para enviar um .jar.');
        $z = new ZipArchive();
        if ($z->open($tmpFile) !== true) erro('Arquivo .jar inválido.');
        $manifest = (string)$z->getFromName('META-INF/MANIFEST.MF'); $z->close();
        if (!preg_match('/^Main-Class:/mi', $manifest)) erro('Esse .jar não é executável (sem Main-Class). Gere com "mvn package" ou "gradle bootJar".');
        $mover($tmpFile, "$dest/app.jar.novo");
        rodar_solto('java-app stop ' . escapeshellarg($n) . ' && mv ' . escapeshellarg("$dest/app.jar.novo") . ' ' . escapeshellarg("$dest/app.jar") . ' && java-app start ' . escapeshellarg($n));
        return 'Jar recebido. O app está reiniciando (1 a 2 min para ficar no ar).';
    }
    if (is_file("$dest/java.env")) erro('Site Java: envie o arquivo .jar do seu projeto.');
    if (str_ends_with($nomeArq, '.html') || str_ends_with($nomeArq, '.htm') || str_ends_with($nomeArq, '.php')) {
        $alvo = $dest . '/' . (str_ends_with($nomeArq, '.php') ? 'index.php' : 'index.html');
        $mover($tmpFile, $alvo);
        return 'Arquivo publicado como ' . basename($alvo);
    }
    $zip = new ZipArchive();
    if ($zip->open($tmpFile) !== true) erro('Envie um .zip, .html, .php ou .jar.');
    // Extrai entrada por entrada: aceita zips do Windows (com "\") e recusa caminhos que saiam da pasta.
    $tmp = DATA . '/tmp/up-' . bin2hex(random_bytes(4)); mkdir($tmp, 0700);
    for ($i = 0; $i < $zip->numFiles; $i++) {
        $e = str_replace('\\', '/', (string)$zip->getNameIndex($i));
        $partes = array_filter(explode('/', $e), fn($p) => $p !== '' && $p !== '.');
        if (str_starts_with($e, '/') || preg_match('/^[a-z]:/i', $e) || in_array('..', $partes, true)) { rodar('rm -rf ' . escapeshellarg($tmp)); erro('ZIP com caminho inseguro: ' . $e); }
        if (!$partes) continue;
        $alvo = $tmp . '/' . implode('/', $partes);
        if (str_ends_with($e, '/')) { @mkdir($alvo, 0755, true); continue; }
        @mkdir(dirname($alvo), 0755, true);
        $in = $zip->getStream($zip->getNameIndex($i));
        if ($in) { $out = fopen($alvo, 'w'); stream_copy_to_stream($in, $out); fclose($out); fclose($in); }
    }
    $zip->close();
    // Se tudo veio dentro de uma pasta só, usa o conteúdo dela.
    $itens = array_values(array_diff(scandir($tmp), ['.', '..', '__MACOSX']));
    $base = (count($itens) === 1 && is_dir("$tmp/{$itens[0]}")) ? "$tmp/{$itens[0]}" : $tmp;
    [$c, , $e] = rodar('find ' . escapeshellarg($dest) . ' -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} + && cp -a ' . escapeshellarg($base) . '/. ' . escapeshellarg($dest) . '/ && rm -rf ' . escapeshellarg($tmp), 120);
    if ($c !== 0) erro('Falha ao publicar: ' . $e);
    return 'Site publicado a partir do ZIP.';
}

function rotas_restantes(string $acao, array $entrada, string $metodo): never {
switch ($acao) {
case 'site_arquivos': {
    $n = (string)($_GET['nome'] ?? ''); $confs = listar_confs();
    if (!isset($confs[$n])) erro('Site não encontrado.');
    $r = []; $root = $confs[$n]['root'];
    foreach (array_slice(array_diff((array)scandir($root), ['.', '..']), 0, 200) as $a) {
        $p = "$root/$a"; $r[] = ['nome' => $a, 'dir' => is_dir($p), 'kb' => is_file($p) ? (int)ceil(filesize($p) / 1024) : null];
    }
    resposta(['ok' => true, 'arquivos' => $r]);
}

case 'java': {
    $n = (string)($entrada['nome'] ?? ''); $op = (string)($entrada['op'] ?? '');
    if (!nome_valido($n) || !java_info($n)) erro('App Java não encontrado.');
    if ($op === 'xmx') {
        $x = (string)($entrada['xmx'] ?? '');
        if (!in_array($x, ['128m', '200m', '256m', '384m'], true)) erro('Memória inválida.');
        $f = HOME_DIR . "/sites/$n/java.env";
        file_put_contents($f, preg_replace('/^XMX=.*$/m', "XMX=$x", (string)file_get_contents($f)));
        $op = 'restart';
    }
    if (!in_array($op, ['start', 'stop', 'restart'], true)) erro('Ação inválida.');
    if ($op !== 'stop') @unlink(HOME_DIR . "/sites/$n/.nao-sobe");   // ligar pelo painel: o vigia volta a cuidar dele
    rodar_solto('java-app ' . $op . ' ' . escapeshellarg($n));
    resposta(['ok' => true, 'msg' => "$n: $op enviado"]);
}

case 'logs': {
    $q0 = (string)($_GET['q'] ?? '');
    if (str_starts_with($q0, 'java:')) {
        $n = substr($q0, 5);
        if (!nome_valido($n) || !java_info($n)) erro('App Java não encontrado.');
        $_GET['q'] = '__java'; $javaLog = HOME_DIR . "/sites/$n/logs/app.log";
    }
    $mapa = [
        '__java'  => $javaLog ?? '/dev/null',
        'nginx'   => PREFIX . '/var/log/nginx/error.log',
        'acessos' => PREFIX . '/var/log/nginx/access.log',
        'mariadb' => PREFIX . '/var/lib/mysql/localhost.err',
        'php'     => PREFIX . '/var/log/php-fpm.log',
        'tunel'   => HOME_DIR . '/tunel-vps.log',
    ];
    $q = $_GET['q'] ?? 'nginx'; if (!isset($mapa[$q])) erro('log desconhecido');
    $f = $mapa[$q]; $txt = '';
    if (is_file($f)) { $h = fopen($f, 'r'); $tam = filesize($f); fseek($h, max(0, $tam - 48000)); $txt = stream_get_contents($h); fclose($h); if ($tam > 48000) $txt = substr($txt, strpos($txt, "\n") + 1); }
    resposta(['ok' => true, 'texto' => $txt ?: '(vazio)', 'arquivo' => $f]);
}

case 'bancos': {
    $c = ler_db();
    $db = @new mysqli($c['DB_HOST'], $c['DB_USER'], $c['DB_PASS'], '', (int)$c['DB_PORT']);
    if ($db->connect_errno) erro('MariaDB indisponível.');
    if ($metodo === 'POST') {
        $n = (string)($entrada['nome'] ?? '');
        if (!preg_match('/^[a-z][a-z0-9_]{1,40}$/', $n)) erro('Nome inválido: letras minúsculas, números e _.');
        $db->query("CREATE DATABASE IF NOT EXISTS `$n` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    }
    $res = $db->query("SELECT s.schema_name n, COALESCE(SUM(t.data_length+t.index_length),0) b, COUNT(t.table_name) tabs FROM information_schema.schemata s LEFT JOIN information_schema.tables t ON t.table_schema=s.schema_name WHERE s.schema_name NOT IN ('mysql','information_schema','performance_schema','sys') GROUP BY s.schema_name ORDER BY s.schema_name");
    $l = []; while ($r = $res->fetch_assoc()) $l[] = ['nome' => $r['n'], 'kb' => (int)ceil($r['b'] / 1024), 'tabelas' => (int)$r['tabs']];
    resposta(['ok' => true, 'bancos' => $l, 'acesso' => ['host' => '127.0.0.1', 'porta' => 3306, 'usuario' => $c['DB_USER']], 'versao' => $db->server_info]);
}

case 'info': {
    $cache = ler_json(DATA . '/versoes.json');
    if (($cache['t'] ?? 0) < time() - 3600 || !isset($cache['aparelho'])) { // versões mudam raramente: guarda por 1 h
        [, $ng] = rodar('nginx -v 2>&1 | cut -d/ -f2', 5); [, $nd] = rodar('node -v 2>/dev/null', 5);
        [, $jv] = rodar("java -version 2>&1 | head -1 | cut -d'\"' -f2", 15); [, $db] = rodar("mariadb --version | grep -oE '[0-9]+\\.[0-9]+\\.[0-9]+' | head -1", 5);
        [, $marca] = rodar('getprop ro.product.manufacturer', 5); [, $modelo] = rodar('getprop ro.product.model', 5); [, $andr] = rodar('getprop ro.build.version.release', 5);
        $cache = ['t' => time(), 'v' => ['php' => PHP_VERSION, 'nginx' => $ng, 'node' => $nd, 'java' => $jv, 'mariadb' => $db],
                  'aparelho' => trim(ucfirst(trim((string)$marca)) . ' ' . trim((string)$modelo)) . ($andr !== '' ? ' · Android ' . trim((string)$andr) : '')];
        gravar_json(DATA . '/versoes.json', $cache);
    }
    resposta(['ok' => true, 'versoes' => $cache['v'], 'aparelho' => $cache['aparelho'] ?: 'Android']);
}

default:
    erro('ação desconhecida', 404);
}
}

function ler_db(): array { $c = @parse_ini_file(HOME_DIR . '/db.env') ?: []; return $c + ['DB_HOST' => '127.0.0.1', 'DB_PORT' => 3306, 'DB_USER' => 'dev', 'DB_PASS' => '']; }
