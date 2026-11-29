<?php
// "Firewall" da rede local (o Android sem root não tem iptables): o nginx só atende pedidos vindos
// do próprio celular (túnel da VPS, app) e das redes marcadas como confiáveis. Em Wi-Fi de hotel,
// faculdade etc. ninguém da mesma rede enxerga o painel nem os sites — o acesso continua pelo domínio.
//
//   nginx.conf (http)          → include rede-local.conf     (geo: $rede_permitida)
//   cada server { listen N; }  → include so-rede-confiavel.inc (recusa se $rede_permitida = 0)
//   redes-confiaveis.inc       → gerado aqui a partir de data/redes.json
declare(strict_types=1);

const REDES_JSON = DATA . '/redes.json';
const NGINX_DIR = PREFIX . '/etc/nginx';
const INC_SERVIDOR = NGINX_DIR . '/so-rede-confiavel.inc';

function redes_config(): array {
    $c = ler_json(REDES_JSON, []);
    return ($c ?: []) + ['modo' => 'confiaveis', 'redes' => [['faixa' => REDE_CASA, 'nome' => 'Casa', 'criado' => date('c')]]];
}
function faixa_valida(string $f): bool {
    if (!preg_match('~^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})/(\d{1,2})$~', $f, $m)) return false;
    foreach (array_slice($m, 1, 4) as $o) if ((int)$o > 255) return false;
    return (int)$m[5] >= 8 && (int)$m[5] <= 32;
}
// Gera os arquivos do nginx. Chamado ao salvar e na instalação.
function aplicar_redes(array $c): array {
    $linhas = "# Gerado pelo painel (Segurança → rede local). Modo: {$c['modo']}\n";
    if ($c['modo'] === 'todas') $linhas .= "0.0.0.0/0 1;\n::/0 1;\n";
    elseif ($c['modo'] === 'confiaveis') foreach ($c['redes'] as $r) if (faixa_valida($r['faixa'])) $linhas .= "{$r['faixa']} 1;  # " . preg_replace('/[^\w .-]/u', '', $r['nome']) . "\n";
    file_put_contents(NGINX_DIR . '/redes-confiaveis.inc', $linhas);
    file_put_contents(NGINX_DIR . '/rede-local.conf', "# Gerado pelo painel. Quem pode falar com o nginx do celular.\n"
        . "geo \$realip_remote_addr \$rede_permitida {\n    default 0;\n    127.0.0.1 1;  # o próprio celular: túnel da VPS, app, Termux\n    ::1 1;\n"
        . "    include " . NGINX_DIR . "/redes-confiaveis.inc;\n}\n");
    file_put_contents(INC_SERVIDOR, "# Recusa (fecha a conexão sem resposta) quem não está numa rede confiável.\nif (\$rede_permitida = 0) { return 444; }\n");
    return recarregar_nginx();
}
function rede_atual_faixa(): ?string {
    $ip = rede_atual()['ip'] ?? ''; if (!$ip) return null;
    [, $o] = rodar("ifconfig 2>/dev/null | grep -A1 '" . preg_replace('/[^\d.]/', '', $ip) . "' | grep -oE 'netmask [0-9.]+' | head -1", 5);
    $mask = preg_match('/netmask ([\d.]+)/', $o, $m) ? $m[1] : '255.255.255.0';
    $bits = substr_count(decbin(ip2long($mask)), '1'); $rede = long2ip(ip2long($ip) & ip2long($mask));
    return "$rede/$bits";
}
// ip_na_faixa(ip, faixa) vem de usuarios.php

function rota_rede(string $acao, array $entrada, string $EU, string $PAPEL): never {
    $c = redes_config();
    if ($acao === 'rede_info') {
        $atual = rede_atual(); $faixa = rede_atual_faixa();
        $confiavel = $c['modo'] === 'todas' || ($c['modo'] === 'confiaveis' && $atual['ip'] && array_filter($c['redes'], fn($r) => ip_na_faixa($atual['ip'], $r['faixa'])));
        resposta(['ok' => true, 'modo' => $c['modo'], 'redes' => $c['redes'], 'atual' => $atual + ['faixa' => $faixa, 'confiavel' => (bool)$confiavel]]);
    }
    if ($PAPEL !== 'admin') erro('Só administradores mudam a rede local.', 403);
    if ($acao === 'rede_salvar') {
        $modo = (string)($entrada['modo'] ?? $c['modo']);
        if (!in_array($modo, ['confiaveis', 'todas', 'nenhuma'], true)) erro('Modo inválido.');
        $redes = [];
        foreach ((array)($entrada['redes'] ?? $c['redes']) as $r) {
            $f = trim((string)($r['faixa'] ?? '')); if (!faixa_valida($f)) erro("Faixa inválida: $f (ex.: 192.168.0.0/24)");
            $redes[] = ['faixa' => $f, 'nome' => mb_substr(trim((string)($r['nome'] ?? '')) ?: 'Rede', 0, 30), 'criado' => $r['criado'] ?? date('c')];
        }
        $c = ['modo' => $modo, 'redes' => $redes]; gravar_json(REDES_JSON, $c);
        [$ok, $log] = aplicar_redes($c); if (!$ok) erro('nginx recusou: ' . $log, 500);
        registrar_acesso($EU, true, "rede local: modo $modo, " . count($redes) . ' rede(s) confiável(is)');
        resposta(['ok' => true, 'msg' => ['confiaveis' => 'Rede local liberada só nas redes confiáveis.', 'todas' => 'Rede local liberada em qualquer Wi-Fi (menos seguro).', 'nenhuma' => 'Rede local fechada: só pelo domínio e pelo app.'][$modo]]);
    }
    erro('ação desconhecida', 404);
}
