<?php
// Aba "Servidor": status detalhado do aparelho + ações (reiniciar celular, reiniciar serviços, limpeza).
declare(strict_types=1);

function ler(string $f): string { return trim((string)@file_get_contents($f)); }
// Sem abrir processos: cada "df", "getprop" ou "netstat" custava ~150 ms no celular, e a aba Servidor (que atualiza a
// cada 4 s) abria 7 deles por vez (1 s inteiro só nisso).
function df_kb(string $p): array {
    $t = (int)(@disk_total_space($p) / 1024); $l = (int)(@disk_free_space($p) / 1024);
    return ['total' => $t, 'usado' => max(0, $t - $l), 'livre' => $l];
}
// Modelo, Android e kernel não mudam até reiniciar: lidos uma vez por boot
function aparelho_fixo(): array {
    $boot = ler('/proc/sys/kernel/random/boot_id') ?: (string)(time() - uptime_seg());
    $c = ler_json(DATA . '/aparelho-fixo.json');
    if (($c['boot'] ?? '') === $boot) return $c;
    [, $android] = rodar('getprop ro.build.version.release', 3); [, $marca] = rodar('getprop ro.product.manufacturer', 3); [, $modelo] = rodar('getprop ro.product.model', 3);
    $c = ['boot' => $boot, 'kernel' => php_uname('r'), 'android' => trim((string)$android), 'marca' => trim((string)$marca), 'modelo' => trim((string)$modelo)];
    gravar_json(DATA . '/aparelho-fixo.json', $c);
    return $c;
}
// Portas TCP escutando, direto de /proc/net (o Android 10+ esconde isso dos apps: aí a lista vem vazia, igual ao netstat)
function portas_escutando(): array {
    $p = [];
    foreach (['/proc/net/tcp', '/proc/net/tcp6'] as $f) foreach (@file($f) ?: [] as $l)
        if (preg_match('/^\s*\d+:\s+[0-9A-F]+:([0-9A-F]{4})\s+[0-9A-F]+:[0-9A-F]{4}\s+0A\s/i', $l, $m)) $p[hexdec($m[1])] = true;
    ksort($p);
    return array_keys($p);
}

function rota_servidor(string $acao, array $entrada, string $EU): never {
    switch ($acao) {
    case 'servidor': {
        // CPU: uso por núcleo (diferença desde a última leitura) + frequência + temperatura
        // (amostra compartilhada: o painel aberto no celular e no PC ao mesmo tempo vê os mesmos números)
        $agora = []; foreach (@file('/proc/stat') ?: [] as $l) if (preg_match('/^(cpu\d*)\s+(.*)$/', $l, $m)) $agora[$m[1]] = true;
        $usoNucleos = amostra('cpu-nucleos-amostra', function () {
            $v2 = []; foreach (@file('/proc/stat') ?: [] as $l) if (preg_match('/^(cpu\d*)\s+(.*)$/', $l, $m)) {
                $v = array_map('intval', preg_split('/\s+/', trim($m[2]))); $v2[$m[1]] = [array_sum(array_slice($v, 0, 8)), $v[3] + ($v[4] ?? 0)];
            }
            return $v2;
        }, function ($a, $b) {
            $r = []; foreach ($b as $id => $x) if (isset($a[$id])) $r[$id] = max(0, min(100, round(100 * (1 - ($x[1] - $a[$id][1]) / max(1, $x[0] - $a[$id][0])))));
            return $r;
        }) ?? [];
        $nucleos = [];
        for ($i = 0; $i < 16; $i++) {
            if (!is_dir("/sys/devices/system/cpu/cpu$i")) break;
            $id = "cpu$i"; $on = $agora ? isset($agora[$id]) : ler("/sys/devices/system/cpu/cpu$i/online") !== '0';
            $uso = $on ? ($usoNucleos[$id] ?? null) : null;
            $nucleos[] = ['id' => $i, 'online' => $on, 'uso' => $uso, 'mhz' => $on ? (int)(((int)ler("/sys/devices/system/cpu/cpu$i/cpufreq/scaling_cur_freq")) / 1000) : null,
                          'max_mhz' => (int)(((int)ler("/sys/devices/system/cpu/cpu$i/cpufreq/cpuinfo_max_freq")) / 1000) ?: null];
        }
        $temps = [];
        foreach (glob('/sys/class/thermal/thermal_zone*') ?: [] as $z) { $t = ler("$z/temp"); if ($t !== '' && is_numeric($t)) $temps[] = ['nome' => ler("$z/type"), 'c' => round(((int)$t) / ($t > 1000 ? 1000 : 1), 1)]; }

        $mi = []; foreach (@file('/proc/meminfo') ?: [] as $l) if (preg_match('/^(\w+):\s+(\d+)/', $l, $m)) $mi[$m[1]] = (int)$m[2];
        $b = '/sys/class/power_supply/battery/';
        $rede = ['rx' => 0, 'tx' => 0];
        foreach (@file('/proc/net/dev') ?: [] as $l) if (preg_match('/^\s*wlan0:\s*(\d+)\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+(\d+)/', $l, $m)) $rede = ['rx' => (float)$m[1], 'tx' => (float)$m[2]];
        $taxa = amostra('rede-amostra', fn() => $rede, fn($a, $b, $dt) => $b['rx'] >= $a['rx'] && $b['tx'] >= $a['tx']
            ? ['rx' => ($b['rx'] - $a['rx']) / $dt, 'tx' => ($b['tx'] - $a['tx']) / $dt] : ['rx' => 0, 'tx' => 0]) ?? ['rx' => 0, 'tx' => 0];

        // processos do servidor (o Android só mostra os do próprio Termux)
        $procs = [];
        foreach (glob('/proc/[0-9]*/status') ?: [] as $f) {
            $st = @file_get_contents($f); if (!$st || !preg_match('/VmRSS:\s+(\d+)/', $st, $r)) continue;
            preg_match('/^Name:\s+(.*)$/m', $st, $nm); $pid = (int)basename(dirname($f));
            $cmd = trim(str_replace("\0", ' ', (string)@file_get_contents("/proc/$pid/cmdline")));
            $procs[] = ['pid' => $pid, 'nome' => $nm[1] ?? '?', 'mb' => round($r[1] / 1024, 1), 'cmd' => mb_substr($cmd, 0, 90)];
        }
        usort($procs, fn($a, $c) => $c['mb'] <=> $a['mb']);

        $portas = portas_escutando();
        $desc = [22 => 'ssh', 3306 => 'MariaDB (só local)', 5800 => 'tela no navegador', 5900 => 'tela VNC', 8022 => 'SSH', 8090 => 'painel'];
        foreach (listar_confs() as $n => $s) $desc[$s['porta']] = "site $n";
        foreach (glob(HOME_DIR . '/sites/*/java.env') ?: [] as $e) { $c = @parse_ini_file($e) ?: []; if (!empty($c['PORTA_APP'])) $desc[(int)$c['PORTA_APP']] = 'app java ' . basename(dirname($e)); }

        // armazenamento detalhado (pastas: recalcula no máximo a cada 10 min)
        $cache = ler_json(DATA . '/disco.json');
        if (($cache['t'] ?? 0) < time() - 600 || isset($_GET['recalcular'])) {
            $pastas = ['Programas (Termux)' => PREFIX, 'Sites' => HOME_DIR . '/sites', 'Bancos de dados' => PREFIX . '/var/lib/mysql',
                       'Logs' => PREFIX . '/var/log', 'Repositórios git' => HOME_DIR . '/repos', 'Deploys (GitHub)' => HOME_DIR . '/deploys', 'Painel' => HOME_DIR . '/painel'];
            $cache = ['t' => time(), 'pastas' => []];
            foreach ($pastas as $nome => $p) { [, $kb] = rodar('du -sk ' . escapeshellarg($p) . ' 2>/dev/null | cut -f1', 30); $cache['pastas'][] = ['nome' => $nome, 'kb' => (int)$kb]; }
            gravar_json(DATA . '/disco.json', $cache);
        }
        $fx = aparelho_fixo(); $kernel = $fx['kernel']; $android = $fx['android']; $marca = $fx['marca']; $modelo = $fx['modelo'];
        $bs = bateria_estado();
        $up = uptime_seg();
        resposta(['ok' => true,
            'aparelho' => ['modelo' => trim(ucfirst(trim((string)$marca)) . ' ' . trim((string)$modelo)) ?: 'Android', 'android' => $android, 'kernel' => $kernel, 'uptime' => $up, 'ligado_desde' => date('c', time() - $up),
                           'load' => carga_media()],
            'cpu' => ['nucleos' => $nucleos, 'temps' => $temps, 'por_nucleo' => (bool)$agora],   // Android 10+ esconde o uso por núcleo
            'memoria' => ['total' => $mi['MemTotal'] ?? 0, 'livre' => $mi['MemFree'] ?? 0, 'cache' => ($mi['Cached'] ?? 0) + ($mi['Buffers'] ?? 0),
                          'disponivel' => $mi['MemAvailable'] ?? (($mi['MemFree'] ?? 0) + ($mi['Cached'] ?? 0) + ($mi['Buffers'] ?? 0)),
                          'swap_total' => $mi['SwapTotal'] ?? 0, 'swap_livre' => $mi['SwapFree'] ?? 0],
            'disco' => ['dados' => df_kb(HOME_DIR), 'sistema' => df_kb('/system'), 'pastas' => $cache['pastas'], 'calculado' => date('c', $cache['t'])],
            'bateria' => ['nivel' => $bs['nivel'], 'temp' => $bs['temp'], 'estado' => $bs['estado'], 'saude' => ler($b . 'health') ?: ($bs['saude'] ?? ''),
                          'tensao' => ler($b . 'voltage_now') !== '' ? round(((int)ler($b . 'voltage_now')) / 1000000, 2) : (($bs['mv'] ?? 0) ? round($bs['mv'] / 1000, 2) : null),
                          'corrente_ma' => ler($b . 'current_now') !== '' ? (int)ler($b . 'current_now') : (($bs['ua'] ?? 0) ? (int)round($bs['ua'] / 1000) : null), 'tipo' => ler($b . 'technology'),
                          'carga' => ler($b . 'charge_type'), 'ciclos' => ler($b . 'battery_cycle') !== '' ? (int)ler($b . 'battery_cycle') : null],
            'rede' => ['ip' => rede_atual()['ip'], 'rx_total' => $rede['rx'], 'tx_total' => $rede['tx'],
                       'rx_s' => round($taxa['rx']), 'tx_s' => round($taxa['tx'])],
            'portas' => array_map(fn($p) => ['porta' => (int)$p, 'desc' => $desc[(int)$p] ?? ''], $portas),
            'processos' => array_slice($procs, 0, 20),
        ]);
    }
    case 'reiniciar_celular': {
        if (($entrada['confirmar'] ?? '') !== 'REINICIAR') erro('Confirmação inválida.');
        require_once __DIR__ . '/celular.php';
        // Confere ANTES se a tela remota responde (sem ela não há como "apertar" os botões).
        try { [$s] = vnc_conectar(); fclose($s); }
        catch (Throwable $e) { registrar_acesso($EU, false, 'reinício falhou: tela remota sem resposta'); erro('A tela remota (droidVNC-NG) não respondeu (' . $e->getMessage() . '). Sem ela o painel não consegue reiniciar o celular.'); }
        registrar_acesso($EU, true, 'reiniciou o celular pelo painel');
        rodar_solto('php ' . escapeshellarg(__DIR__ . '/index.php') . ' reiniciar-celular');
        resposta(['ok' => true, 'msg' => 'Reiniciando o celular. Ele volta sozinho em cerca de 1 minuto.']);
    }
    case 'limpar': {
        $antes = df_kb(HOME_DIR)['livre'];
        rodar('apt-get clean >/dev/null 2>&1; rm -rf ' . escapeshellarg(HOME_DIR . '/.cache') . '/* ' . escapeshellarg(DATA . '/tmp') . '/* ' . escapeshellarg(PREFIX . '/tmp') . '/* 2>/dev/null;'
            . ' for f in ' . PREFIX . '/var/log/nginx/*.log ' . PREFIX . '/var/log/php-fpm.log ' . HOME_DIR . '/tunel-vps.log; do [ -f "$f" ] && : > "$f"; done;'
            . ' find ' . escapeshellarg(DATA . '/sess') . ' -type f -mmin +720 -delete 2>/dev/null; nginx -s reopen 2>/dev/null', 120);
        registrar_acesso($EU, true, 'limpou caches e logs');
        @unlink(DATA . '/disco.json');
        $lib = max(0, df_kb(HOME_DIR)['livre'] - $antes);
        resposta(['ok' => true, 'msg' => 'Limpeza feita: ' . ($lib > 1024 ? round($lib / 1024) . ' MB' : $lib . ' KB') . ' liberados.']);
    }
    }
    erro('ação desconhecida', 404);
}
