<?php
// Acesso de fora: escolha do caminho (só rede local / VPS própria / Cloudflare Tunnel) e o assistente que ajuda a
// configurar cada um. Grava em ~/.config/servidor-celular.env (túnel) e ~/painel/config.env (domínio) e roda "acesso aplicar".
declare(strict_types=1);

const ENV_TUNEL = HOME_DIR . '/.config/servidor-celular.env';
const CHAVE_TUNEL_PUB = HOME_DIR . '/.ssh/tunel_vps.pub';

// ---- arquivos de configuração (KEY=VALOR) ----
function env_ler(string $f): array {
    $o = [];
    foreach (@file($f) ?: [] as $l) if (preg_match('/^\s*([A-Z_][A-Z0-9_]*)=(.*)$/', rtrim($l), $m)) $o[$m[1]] = trim(preg_replace('/\s+#.*$/', '', $m[2]), " \"'");
    return $o;
}
// Troca/acrescenta chaves sem mexer no resto (comentários e outras chaves ficam).
function env_gravar(string $f, array $novos, bool $ini = false): void {
    @mkdir(dirname($f), 0700, true);
    $linhas = @file($f, FILE_IGNORE_NEW_LINES) ?: [];
    foreach ($novos as $k => $v) {
        $v = (string)$v;
        $val = $ini ? $v : (preg_match('/^[A-Za-z0-9_.:\/@+=-]*$/', $v) ? $v : "'" . str_replace("'", '', $v) . "'");
        $achou = false;
        foreach ($linhas as $i => $l) if (preg_match('/^\s*' . $k . '=/', $l)) { $linhas[$i] = "$k=$val"; $achou = true; }
        if (!$achou) $linhas[] = "$k=$val";
    }
    file_put_contents($f, implode("\n", $linhas) . "\n"); @chmod($f, 0600);
}

function acesso_modo(): string {
    $e = env_ler(ENV_TUNEL); $m = $e['MODO_ACESSO'] ?? '';
    return in_array($m, ['local', 'rapido', 'vps', 'cloudflare'], true) ? $m : (!empty($e['VPS_HOST']) ? 'vps' : 'local');
}
// Estado do acesso de fora no modo atual (usado no status do painel e pelo vigia)
function acesso_estado(): array {
    $modo = acesso_modo();
    if ($modo === 'vps') {
        $t = tunel_estado(); $r = ['modo' => 'vps', 'on' => $t['on'], 'detalhe' => $t['modo'], 'caiu' => $t['caiu'], 'ligado' => $t['modo'] !== 'parado'];
        if (cf_junto()) $r['cf'] = cf_estado();   // Cloudflare ligado junto com a VPS (2 caminhos de fora)
        return $r;
    }
    if ($modo === 'cloudflare' || $modo === 'rapido') return ['modo' => $modo] + cf_estado();
    return ['modo' => 'local', 'on' => true, 'detalhe' => 'só rede local', 'caiu' => 0, 'ligado' => true];
}
function cf_estado(): array {
    parse_str(str_replace(' ', '&', trim((string)@file_get_contents(HOME_DIR . '/.tunel-cf-estado'))), $e);
    $vivo = rodando('tunel-cf laco');
    return ['on' => $vivo && ($e['modo'] ?? '') === 'cloudflare', 'detalhe' => $vivo ? ($e['modo'] ?? 'conectando') : 'parado',
            'caiu' => (int)($e['caiu'] ?? 0), 'ligado' => $vivo];
}
// "os dois juntos": modo VPS com o Cloudflare Tunnel ligado ao mesmo tempo (CF_JUNTO=1 + CF_TOKEN)
function cf_junto(): bool { $e = env_ler(ENV_TUNEL); return ($e['CF_JUNTO'] ?? '') === '1' && !empty($e['CF_TOKEN']); }

function rota_acesso(string $acao, array $entrada, string $EU, string $PAPEL): never {
    $e = env_ler(ENV_TUNEL);
    if ($acao === 'acesso_info') {
        $ws = $e['TUNEL_WS_URL'] ?? '';
        $caminho = preg_match('~/(_tunel-[a-f0-9]{8,})~', $ws, $m) ? $m[1] : '_tunel-' . bin2hex(random_bytes(8));
        $pub = trim((string)@file_get_contents(CHAVE_TUNEL_PUB));
        $rede = rede_atual();
        resposta(['ok' => true, 'modo' => acesso_modo(), 'estado' => acesso_estado(), 'dominio' => DOMINIO === 'localhost' ? '' : DOMINIO,
            'local' => ['ip' => $rede['ip'], 'porta' => PAINEL_PORTA],
            'vps' => ['host' => $e['VPS_HOST'] ?? '', 'porta' => $e['VPS_PORTA'] ?? '2222', 'usuario' => $e['TUNEL_USUARIO'] ?? 'tunel', 'base' => $e['TUNEL_BASE'] ?? '',
                      'caminho_ws' => $caminho, 'chave_publica' => $pub, 'repo' => REPO_GITHUB],
            'cf' => ['tem_token' => !empty($e['CF_TOKEN']), 'junto' => cf_junto(), 'dominio' => $e['CF_DOMINIO'] ?? '', 'versao' => trim((string)rodar('cloudflared --version 2>/dev/null | head -1', 10)[1])],
        ]);
    }
    if ($PAPEL !== 'admin') erro('Só administradores mudam o acesso de fora.', 403);
    if ($acao === 'acesso_testar') { // diagnóstico rápido antes/depois de salvar
        $r = [];
        $dom = trim((string)($entrada['dominio'] ?? DOMINIO));
        if ($dom && $dom !== 'localhost') { $ips = @gethostbynamel($dom) ?: []; $r['dns'] = $ips ? "$dom aponta para " . implode(', ', $ips) : "$dom ainda não aponta para lugar nenhum (DNS)"; }
        if (($entrada['modo'] ?? '') === 'vps' && ($h = trim((string)($entrada['host'] ?? '')))) {
            $p = (int)($entrada['porta'] ?? 2222); $s = @fsockopen($h, $p, $en, $em, 6);
            $r['vps'] = $s ? "a VPS $h responde na porta $p ✔" : "não consegui falar com $h:$p ($em) — o container tunel-hub está rodando e a porta liberada?";
            if ($s) fclose($s);
        }
        $r['estado'] = acesso_estado();
        resposta(['ok' => true] + $r);
    }
    if ($acao === 'acesso_salvar') {
        $modo = (string)($entrada['modo'] ?? '');
        if (!in_array($modo, ['local', 'rapido', 'vps', 'cloudflare'], true)) erro('Modo inválido.');
        $dom = strtolower(trim((string)($entrada['dominio'] ?? '')));
        $dom = preg_replace('~^https?://|/.*$~', '', $dom);
        if ($modo === 'rapido') $dom = '';   // o endereço é sorteado; o domínio salvo fica guardado para quem voltar
        elseif ($modo !== 'local' && !preg_match('/^([a-z0-9-]+\.)+[a-z]{2,}$/', $dom)) erro('Informe o domínio do painel (ex.: painel.seudominio.com.br).');
        $novo = ['MODO_ACESSO' => $modo];
        if ($modo === 'vps') {
            $host = trim((string)($entrada['host'] ?? ''));
            if (!preg_match('/^[A-Za-z0-9.:-]{3,100}$/', $host)) erro('Informe o IP (ou nome) da VPS.');
            $porta = (int)($entrada['porta'] ?? 2222); if ($porta < 1 || $porta > 65535) erro('Porta inválida.');
            $cam = (string)($entrada['caminho_ws'] ?? ''); if (!preg_match('/^_tunel-[a-f0-9]{8,}$/', $cam)) $cam = '_tunel-' . bin2hex(random_bytes(8));
            $novo += ['VPS_HOST' => $host, 'VPS_PORTA' => $porta, 'TUNEL_USUARIO' => preg_replace('/[^a-z0-9_-]/', '', (string)($entrada['usuario'] ?? 'tunel')) ?: 'tunel',
                      'TUNEL_WS_URL' => !empty($entrada['reserva']) ? "wss://$dom/$cam" : '',
                      'TUNEL_BASE' => (string)max(0, min(60000, (int)($entrada['base'] ?? 0)))];
        }
        if ($modo === 'cloudflare') {
            $tok = trim((string)($entrada['cf_token'] ?? ''));
            if ($tok !== '') {
                if (str_contains($tok, 'cloudflared')) $tok = preg_replace('/.*\s(eyJ[A-Za-z0-9_=-]+).*/s', '$1', $tok); // colou o comando inteiro
                if (!preg_match('/^eyJ[A-Za-z0-9_=-]{40,}$/', $tok)) erro('Token do Cloudflare inválido: copie o token (começa com "eyJ") da tela "Install connector".');
                $novo['CF_TOKEN'] = $tok;
            } elseif (empty($e['CF_TOKEN'])) erro('Cole o token do túnel do Cloudflare.');
            $novo['CF_DOMINIO'] = $dom;
            // os dois juntos: continua no modo VPS (domínio e SSH de fora pela VPS) e liga o Cloudflare ao lado
            $junto = !empty($entrada['junto']) && !empty($e['VPS_HOST']);
            $novo['CF_JUNTO'] = $junto ? '1' : '0';
            if ($junto) { $novo['MODO_ACESSO'] = 'vps'; $dom = ''; $modo = 'junto'; }
        } elseif ($modo === 'local' || $modo === 'rapido') $novo['CF_JUNTO'] = '0';
        env_gravar(ENV_TUNEL, $novo);
        if ($dom) { env_gravar(HOME_DIR . '/painel/config.env', ['DOMINIO' => $dom], true); }
        registrar_acesso($EU, true, "acesso de fora: modo $modo" . ($dom ? " ($dom)" : ''));
        rodar_solto('acesso aplicar'); // solto: trocar o túnel pode derrubar esta própria conexão
        resposta(['ok' => true, 'msg' => ['local' => 'Modo só rede local: túneis desligados.', 'rapido' => 'Pedindo um endereço ao Cloudflare…', 'vps' => 'Túnel da VPS ligando…', 'cloudflare' => 'Túnel do Cloudflare ligando…', 'junto' => 'Cloudflare ligando junto com a VPS…'][$modo]]);
    }
    erro('ação desconhecida', 404);
}
