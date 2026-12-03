<?php
// Usuários, papéis, sessões ativas e histórico de acessos do painel.
declare(strict_types=1);

const PAPEIS = ['admin' => 'Administrador', 'dev' => 'Desenvolvedor', 'leitura' => 'Somente leitura'];
// O que cada papel pode fazer. admin pode tudo.
const PERMISSOES = [
    'dev' => ['status', 'sites', 'info', 'logs', 'bancos', 'site_criar', 'site_excluir', 'site_upload', 'site_arquivos', 'java',
              'envio_iniciar', 'envio_parte', 'envio_analisar', 'envio_publicar', 'envio_estado', 'envio_cancelar', 'envio_voltar', 'envio_versoes', 'envio_remontar',
              'arq_listar', 'arq_ler', 'arq_salvar', 'arq_pasta', 'arq_renomear', 'arq_excluir', 'arq_enviar', 'arq_baixar',
              'deploy_info', 'git_importar', 'git_atualizar', 'url_importar', 'webhook_gerar', 'servidor', 'github_status', 'github_repos', 'github_publicar', 'cf_estado', 'cf_site_endereco', 'site_verificar',
              'db_tabelas', 'db_dados', 'db_linha_salvar', 'db_linha_excluir', 'db_sql', 'db_excluir', 'db_tabela_excluir', 'db_exportar', 'db_importar',
              'comp_listar', 'comp_criar', 'comp_revogar', 'site_exportar', 'pub_salvar', 'pub_remover', 'rede_info', 'acesso_info', 'alertas', 'alertas_lidos', 'alertas_vigiar',
              'senha', 'sessoes', 'sessao_encerrar', 'logout', 'totp_info', 'totp_gerar', 'totp_ativar', 'totp_desativar'],
    'leitura' => ['status', 'sites', 'info', 'logs', 'site_arquivos', 'arq_listar', 'arq_ler', 'arq_baixar', 'deploy_info', 'servidor', 'site_verificar',
                  'db_tabelas', 'db_dados', 'comp_listar', 'rede_info', 'alertas', 'alertas_lidos', 'senha', 'sessoes', 'sessao_encerrar', 'logout',
                  'totp_info', 'totp_gerar', 'totp_ativar', 'totp_desativar'],
];
// Ações que só leem (GET) — "leitura" não pode usar bancos via POST.
function pode(string $papel, string $acao, string $metodo): bool {
    if ($papel === 'admin') return true;
    if ($papel === 'leitura' && $acao === 'bancos') return $metodo === 'GET';
    return in_array($acao, PERMISSOES[$papel] ?? [], true);
}

// Primeiro acesso: usa SENHA_INICIAL do config.env ou gera uma aleatória e grava em data/senha-inicial.txt (só o dono lê).
function senha_inicial_gerar(): string {
    if (SENHA_INICIAL !== '') return SENHA_INICIAL;
    $s = rtrim(strtr(base64_encode(random_bytes(9)), '+/', 'Kx'), '=');
    file_put_contents(DATA . '/senha-inicial.txt', $s . "\n"); @chmod(DATA . '/senha-inicial.txt', 0600);
    return $s;
}
function usuarios(): array {
    $f = DATA . '/usuarios.json';
    $u = ler_json($f, null);
    if (!is_array($u)) { // migração do login antigo (auth.json) para o sistema de usuários
        $a = ler_json(DATA . '/auth.json');
        $u = ['root' => ['hash' => $a['hash'] ?? password_hash(senha_inicial_gerar(), PASSWORD_DEFAULT), 'papel' => 'admin', 'ativo' => true, 'criado' => date('c'), 'ultimo_login' => null]];
        gravar_json($f, $u); @chmod($f, 0600);
    }
    return $u;
}
function salvar_usuarios(array $u): void { gravar_json(DATA . '/usuarios.json', $u); @chmod(DATA . '/usuarios.json', 0600); }
// Altera os usuários com trava: um login (que só atualiza "ultimo_login") gravando uma cópia velha desfazia, por exemplo, uma troca de senha feita ao mesmo tempo.
function atualizar_usuarios(callable $fn): array { usuarios(); $r = atualizar_json(DATA . '/usuarios.json', $fn); @chmod(DATA . '/usuarios.json', 0600); return $r; }
function usuario_valido(string $n): bool { return (bool)preg_match('/^[a-z][a-z0-9._-]{1,23}$/', $n); }
// ---------- política de senhas (tamanho mínimo + lista de senhas proibidas) ----------
function politica(): array { return ler_json(DATA . '/politica.json', []) + ['min' => 4, 'proibidas' => []]; }
function senha_ok(string $s): ?string {
    $p = politica();
    if (mb_strlen($s) < (int)$p['min']) return "A senha precisa ter pelo menos {$p['min']} caracteres.";
    foreach ($p['proibidas'] as $x) if (mb_strtolower($s) === mb_strtolower((string)$x)) return 'Essa senha está na lista de senhas proibidas.';
    return null;
}

// ---------- IPs bloqueados manualmente (valem no nginx: o IP não abre nem a tela de login) ----------
const IPS_INC = PREFIX . '/etc/nginx/painel-bloqueios.inc';
function ips_bloqueados(): array { return ler_json(DATA . '/ips_bloqueados.json'); }
function ip_ou_faixa_valida(string $ip): bool {
    if (filter_var($ip, FILTER_VALIDATE_IP)) return true;
    if (preg_match('#^([\d.]+)/(\d{1,2})$#', $ip, $m)) return (bool)filter_var($m[1], FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) && (int)$m[2] >= 8 && (int)$m[2] <= 32;
    return false;
}
function ip_na_faixa(string $ip, string $faixa): bool {
    if (!str_contains($faixa, '/')) return $ip === $faixa;
    [$rede, $bits] = explode('/', $faixa); if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) return false;
    $mask = -1 << (32 - (int)$bits);
    return (ip2long($ip) & $mask) === (ip2long($rede) & $mask);
}
function ip_esta_bloqueado(string $ip): bool { foreach (array_keys(ips_bloqueados()) as $f) if (ip_na_faixa($ip, (string)$f)) return true; return false; }
function aplicar_bloqueios_nginx(array $l): void {
    $c = "# Gerado pelo painel (Segurança → IPs bloqueados). Não edite à mão.\n";
    foreach (array_keys($l) as $ip) $c .= "deny $ip;\n";
    file_put_contents(IPS_INC, $c);
    rodar('nginx -t -q 2>/dev/null && nginx -s reload', 20);
}

// ---------- histórico de acessos (últimos ~1000) ----------
function registrar_acesso(string $user, bool $ok, string $motivo = ''): void {
    $f = DATA . '/acessos.jsonl';
    if (@filesize($f) > 262144) { $l = file($f); file_put_contents($f, implode('', array_slice($l, -600))); }
    file_put_contents($f, json_encode(['t' => date('c'), 'user' => mb_substr($user, 0, 40), 'ip' => ip_cliente(),
        'ua' => mb_substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 160), 'ok' => $ok, 'motivo' => $motivo], JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);
}
function ler_acessos(int $n = 200): array {
    $l = @file(DATA . '/acessos.jsonl', FILE_IGNORE_NEW_LINES) ?: [];
    return array_reverse(array_values(array_filter(array_map(fn($x) => json_decode($x, true), array_slice($l, -$n)))));
}

// ---------- sessões ----------
function sessoes(): array { return ler_json(DATA . '/sessoes.json'); }
function salvar_sessoes(array $s): void { gravar_json(DATA . '/sessoes.json', $s); @chmod(DATA . '/sessoes.json', 0600); }
// Toda alteração das sessões passa pela trava: gravar uma cópia velha do arquivo inteiro desfazia o que outro pedido tinha feito
// (inclusive RESSUSCITAR uma sessão que o admin acabou de encerrar).
function atualizar_sessoes(callable $fn): array { $r = atualizar_json(DATA . '/sessoes.json', $fn); @chmod(DATA . '/sessoes.json', 0600); return $r; }
function id_curto(string $sid): string { return substr(hash('sha256', $sid), 0, 16); }
function registrar_sessao(string $sid, string $user): void {
    $agora = time(); $nova = ['user' => $user, 'ip' => ip_cliente(), 'ua' => mb_substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 160), 'inicio' => $agora, 'visto' => $agora];
    atualizar_sessoes(function (array $s) use ($sid, $nova, $agora) {
        foreach ($s as $k => $v) if (($v['visto'] ?? 0) < $agora - 43200) unset($s[$k]); // expiradas
        $s[$sid] = $nova; return $s;
    });
}
function encerrar_sessao(string $sid): void {
    atualizar_sessoes(function (array $s) use ($sid) { unset($s[$sid]); return $s; });
    @unlink(DATA . '/sess/sess_' . preg_replace('/[^A-Za-z0-9,-]/', '', $sid));
}
function encerrar_sessoes_de(string $user, ?string $exceto = null): int {
    $n = 0; foreach (sessoes() as $sid => $v) if ($v['user'] === $user && $sid !== $exceto) { encerrar_sessao((string)$sid); $n++; }
    return $n;
}
// Confere se a sessão atual continua válida (não foi encerrada e o usuário segue ativo). Atualiza "visto" a cada 60 s.
function validar_sessao(string $sid, string $user): bool {
    $s = sessoes(); $u = usuarios();
    if (!isset($s[$sid]) || empty($u[$user]['ativo'])) return false;
    if (time() - ($s[$sid]['visto'] ?? 0) > 60) {   // só mexe se a sessão ainda existe: nunca recria uma que acabou de ser encerrada
        $ip = ip_cliente();
        atualizar_sessoes(function (array $s) use ($sid, $ip) { if (isset($s[$sid])) { $s[$sid]['visto'] = time(); $s[$sid]['ip'] = $ip; } return $s; });
    }
    return true;
}
function navegador(string $ua): string {
    $b = preg_match('/Edg\//', $ua) ? 'Edge' : (preg_match('/OPR\//', $ua) ? 'Opera' : (preg_match('/Firefox\//', $ua) ? 'Firefox' : (preg_match('/Chrome\//', $ua) ? 'Chrome' : (preg_match('/Safari\//', $ua) ? 'Safari' : (str_contains($ua, 'curl') ? 'curl' : 'outro')))));
    $o = preg_match('/Android/', $ua) ? 'Android' : (preg_match('/iPhone|iPad/', $ua) ? 'iOS' : (preg_match('/Windows/', $ua) ? 'Windows' : (preg_match('/Mac OS/', $ua) ? 'macOS' : (preg_match('/Linux/', $ua) ? 'Linux' : ''))));
    return trim("$b $o");
}
