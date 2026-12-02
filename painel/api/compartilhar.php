<?php
// Compartilhar sites com quem não tem login no painel + exportar os arquivos de um site (.zip, com banco).
//
// Link público:   https://SEU-DOMINIO/c/TOKEN/       (abre o site, sem login do painel)
// Página do link: https://SEU-DOMINIO/compartilhado.html?t=TOKEN  (abrir / baixar / senha)
// Cada link tem: validade (opcional), senha (opcional), "permitir baixar os arquivos" e contador de acessos.
// O nginx confere cada pedido em /_auth_comp (a=comp_check) antes de repassar ao site.
declare(strict_types=1);

const COMP_JSON = DATA . '/compartilhar.json';

function comps(): array { return ler_json(COMP_JSON); }
function salvar_comps(array $c): void { gravar_json(COMP_JSON, $c); @chmod(COMP_JSON, 0600); }
// Com trava: o nginx chama comp_check a CADA página vista de um site compartilhado, e cada chamada regravava o arquivo inteiro com uma cópia velha
// (perdia contadores, senhas erradas e até links recém-criados).
function atualizar_comps(callable $fn): array { $r = atualizar_json(COMP_JSON, $fn); @chmod(COMP_JSON, 0600); return $r; }
function comp_token_valido(string $t): bool { return (bool)preg_match('/^[A-Za-z0-9_-]{22}$/', $t); }
function comp_ativo(array $c): bool { return empty($c['expira']) || $c['expira'] > time(); }
// Cookie de quem já digitou a senha de um link protegido (vale 12 h; muda se a senha do link mudar).
function comp_cookie_nome(string $t): string { return 'comp_' . substr(hash('sha256', $t), 0, 12); }
function comp_cookie_valor(string $t, array $c): string { return hash_hmac('sha256', $t . '|' . ($c['senha'] ?? ''), comp_segredo()); }
function comp_segredo(): string {
    $f = DATA . '/comp_segredo'; $s = @file_get_contents($f);
    if (!$s) { $s = bin2hex(random_bytes(32)); file_put_contents($f, $s); @chmod($f, 0600); }
    return $s;
}
function comp_liberado(string $t, array $c): bool {
    if (empty($c['senha'])) return true;
    return hash_equals(comp_cookie_valor($t, $c), (string)($_COOKIE[comp_cookie_nome($t)] ?? ''));
}
function comp_url(string $t): string { return URL_EXTERNA . "/c/$t/"; }

// Um bloco do nginx que entrega um site sob um prefixo (/c/TOKEN ou /palavra), com ou sem checagem.
function bloco_site(string $prefixo, int $porta, bool $java, string $auth = ''): string {
    $reescrita = $java
        ? "        proxy_set_header X-Forwarded-Prefix $prefixo;\n"
        : "        proxy_set_header Accept-Encoding \"\";\n        sub_filter_types text/css;\n        sub_filter_once off;\n"
          . "        sub_filter 'href=\"/' 'href=\"$prefixo/';\n        sub_filter 'src=\"/' 'src=\"$prefixo/';\n"
          . "        sub_filter 'action=\"/' 'action=\"$prefixo/';\n        sub_filter 'url(/' 'url($prefixo/';\n";
    return "    location = $prefixo { return 301 $prefixo/; }\n"
         . "    location ^~ $prefixo/ {\n"
         . $auth
         . "        proxy_pass http://127.0.0.1:$porta/;\n"
         . "        proxy_set_header Host \$host;\n"
         . "        proxy_set_header X-Forwarded-Proto \$http_x_forwarded_proto;\n"
         . $reescrita
         // Java já devolve os redirecionamentos com o prefixo; nos outros, o painel acrescenta.
         . ($java ? "        proxy_redirect off;\n"
                  : "        proxy_redirect / $prefixo/;\n        proxy_redirect ~^https?://[^/]+/(.*)\$ $prefixo/\$1;\n")
         . "        proxy_hide_header X-Frame-Options;\n"
         . "        add_header X-Frame-Options SAMEORIGIN always;\n"
         . "    }\n";
}

// Blocos do nginx (um por link ativo + um por endereço público), incluídos no painel.conf.
function comp_locations(): string {
    $out = ''; $confs = listar_confs();
    $javaDe = fn($s) => is_file(HOME_DIR . "/sites/$s/java.env");
    foreach (comps() as $t => $c) {
        if (!comp_token_valido($t) || !comp_ativo($c) || empty($confs[$c['site']]['porta'])) continue;
        $out .= bloco_site("/c/$t", (int)$confs[$c['site']]['porta'], $javaDe($c['site']),
            "        auth_request /_auth_comp;\n        error_page 401 403 = @comp_negado;\n        add_header X-Robots-Tag \"noindex, nofollow\" always;\n");
    }
    // endereços públicos fixos: seu-dominio/palavra → site, sem login do painel
    foreach (publicos() as $slug => $p) {
        if (!slug_valido($slug) || empty($confs[$p['site']]['porta'])) continue;
        $out .= bloco_site("/$slug", (int)$confs[$p['site']]['porta'], $javaDe($p['site']));
    }
    return $out . "    location ~ \"^/c/([A-Za-z0-9_-]{22})\" { return 302 /compartilhado.html?t=\$1; }\n";
}

// ---------- endereço público fixo (seu-dominio/palavra) ----------
const PUBLICOS_JSON = DATA . '/publicos.json';
const SLUGS_RESERVADOS = ['api', 's', 'c', 'tela', 'tela-ws', 'app', 'core', 'vendor', 'painel', 'admin', 'login', 'logout',
    'compartilhado', 'compartilhado.html', 'index', 'index.html', 'favicon.ico', 'robots.txt', 'static', 'assets', '_tunel'];
function publicos(): array { return ler_json(PUBLICOS_JSON); }
function slug_valido(string $s): bool {
    return (bool)preg_match('/^[a-z0-9][a-z0-9-]{1,29}$/', $s) && !in_array($s, SLUGS_RESERVADOS, true)
        && !str_starts_with($s, '_tunel') && !is_file(HOME_DIR . "/painel/public/$s");
}
function publico_url(string $slug): string { return URL_EXTERNA . "/$slug/"; }
// Abre o endereço público https://DOMINIO/$slug/ para o site $n. Devolve [ok, url ou mensagem de erro]. Usado pela aba do site e pelo GitHub.
function publico_abrir(string $n, string $slug, string $por): array {
    if (!isset(listar_confs()[$n])) return [false, 'Site não encontrado.'];
    if (!slug_valido($slug)) return [false, 'Endereço inválido ou reservado: use 2 a 30 letras minúsculas, números ou hífen (ex.: loja, sigebom).'];
    $pubs = publicos();
    if (isset($pubs[$slug]) && $pubs[$slug]['site'] !== $n) return [false, "O endereço /$slug já é do site {$pubs[$slug]['site']}."];
    if (isset($pubs[$slug])) return [true, publico_url($slug)];   // já estava aberto
    $novoPub = ['site' => $n, 'criado' => date('c'), 'por' => $por];
    atualizar_json(PUBLICOS_JSON, function (array $p) use ($slug, $novoPub) { $p[$slug] = $novoPub; return $p; }); escrever_conf_painel(); [$ok, $log] = recarregar_nginx();
    if (!$ok) { atualizar_json(PUBLICOS_JSON, function (array $p) use ($slug) { unset($p[$slug]); return $p; }); escrever_conf_painel(); recarregar_nginx(); return [false, 'O nginx recusou: ' . $log]; }
    registrar_acesso($por, true, "abriu o endereço público /$slug para o site $n");
    return [true, publico_url($slug)];
}
// Endereço público que o site já tem (o primeiro), ou null.
function publico_do_site(string $n): ?string { foreach (publicos() as $slug => $p) if (($p['site'] ?? '') === $n) return publico_url((string)$slug); return null; }

// ---------- exportar (.zip com os arquivos do site + dump do banco) ----------
function banco_do_site(string $n): ?string {
    $env = HOME_DIR . "/sites/$n/java.env";
    if (is_file($env) && preg_match('~jdbc:(?:mysql|mariadb)://[^/]+/([A-Za-z0-9_]+)~', (string)file_get_contents($env), $m)) return $m[1];
    [, $o] = rodar_args(['mariadb', '-u', 'root', '-N', '-e', "SHOW DATABASES LIKE '" . str_replace('-', '_', $n) . "'"], 10);
    return trim($o) !== '' ? trim($o) : null;
}
// $publico: tira configurações com senha (java.env, .env, db.env), logs e arquivos internos.
function exportar_site(string $n, bool $comBanco, bool $publico): never {
    $confs = listar_confs(); if (!isset($confs[$n])) erro('Site não encontrado.', 404);
    $root = $confs[$n]['root']; if (!str_starts_with($root, HOME_DIR . '/sites/') || !is_dir($root)) erro('Pasta do site não encontrada.', 404);
    @set_time_limit(600); session_write_close();
    $tmp = DATA . '/tmp/export-' . bin2hex(random_bytes(6)) . '.zip';
    $z = new ZipArchive(); if ($z->open($tmp, ZipArchive::CREATE) !== true) erro('Não deu para criar o .zip.', 500);
    $base = strlen($root) + 1; $n_arq = 0;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::LEAVES_ONLY);
    foreach ($it as $f) {
        if (!$f->isFile() || $f->isLink()) continue;
        $rel = str_replace('\\', '/', substr($f->getPathname(), $base));
        if (preg_match('~^(logs/|app\.pid$|app\.jar\.novo$)~', $rel)) continue;
        if ($publico && preg_match('~(^|/)(java\.env|\.env(\..*)?|db\.env|\.git/.*|\.htpasswd)$~', $rel)) continue;
        $z->addFile($f->getPathname(), "$n/$rel"); $n_arq++;
    }
    $db = $comBanco ? banco_do_site($n) : null;
    if ($db) {
        $sql = DATA . '/tmp/' . bin2hex(random_bytes(6)) . '.sql';
        [$c] = rodar_args(['mariadb-dump', '-u', 'root', '--single-transaction', '--routines', '--databases', $db], 300, ['saida' => $sql]);
        if ($c === 0 && filesize($sql) > 0) $z->addFile($sql, "$n/_banco/$db.sql");
    }
    $z->addFromString("$n/LEIA-ME.txt", "Exportado do servidor A5 em " . date('d/m/Y H:i') . "\nSite: $n · $n_arq arquivos"
        . ($db ? "\nBanco: _banco/$db.sql (importar com: mysql -u root < $db.sql)" : '')
        . ($publico ? "\nConfigurações com senha (java.env, .env) não vão neste pacote." : '') . "\n");
    $z->close(); if (!empty($sql)) @unlink($sql);
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="' . $n . '-' . date('Y-m-d') . '.zip"');
    header('Content-Length: ' . filesize($tmp));
    header('Cache-Control: no-store');
    readfile($tmp); @unlink($tmp); exit;
}

// ---------- rotas públicas (sem login do painel) ----------
function rota_comp_publica(string $acao, string $metodo): never {
    session_write_close();
    $todos = comps();
    if ($acao === 'comp_check') { // nginx auth_request: REQUEST_URI = /c/TOKEN/...
        $t = preg_match('~^/c/([A-Za-z0-9_-]{22})/~', $_SERVER['REQUEST_URI'] ?? '', $m) ? $m[1] : '';
        $c = $todos[$t] ?? null;
        if (!$c || !comp_ativo($c)) { http_response_code(403); exit; }
        if (!comp_liberado($t, $c)) { http_response_code(401); exit; }
        // conta só páginas (não cada imagem/css)
        $resto = (string)parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
        if (!preg_match('~\.(css|js|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|map)$~i', $resto)) {
            atualizar_comps(function (array $cs) use ($t) { if (isset($cs[$t])) { $cs[$t]['acessos'] = ($cs[$t]['acessos'] ?? 0) + 1; $cs[$t]['ultimo'] = date('c'); } return $cs; });
        }
        http_response_code(204); exit;
    }
    $t = (string)($_GET['t'] ?? $_POST['t'] ?? '');
    $c = comp_token_valido($t) ? ($todos[$t] ?? null) : null;
    if (!$c) erro('Link inválido ou removido.', 404);
    if (!comp_ativo($c)) erro('Este link expirou em ' . date('d/m/Y H:i', (int)$c['expira']) . '.', 410);
    if ($acao === 'comp_info') resposta(['ok' => true, 'site' => $c['site'], 'desc' => meta_sites()[$c['site']]['desc'] ?? '',
        'senha' => !empty($c['senha']), 'liberado' => comp_liberado($t, $c), 'baixar' => !empty($c['baixar']),
        'expira' => $c['expira'] ?: null, 'url' => comp_url($t)]);
    if ($acao === 'comp_entrar') {
        if ($metodo !== 'POST' || empty($c['senha'])) erro('Nada a fazer.');
        if (($c['falhas_ate'] ?? 0) > time()) erro('Muitas tentativas. Tente de novo em alguns minutos.', 429);
        $senha = (string)(json_decode(file_get_contents('php://input') ?: '{}', true)['senha'] ?? '');
        if (!password_verify($senha, $c['senha'])) {
            usleep(800000);
            // contador de senha errada do link público (o único ponto atacável sem login): atômico, para palpites simultâneos contarem todos
            atualizar_comps(function (array $cs) use ($t) {
                if (!isset($cs[$t])) return $cs;
                $f = ($cs[$t]['falhas'] ?? 0) + 1; $cs[$t]['falhas'] = $f >= 10 ? 0 : $f; if ($f >= 10) $cs[$t]['falhas_ate'] = time() + 900;
                return $cs;
            });
            erro('Senha incorreta.', 401);
        }
        atualizar_comps(function (array $cs) use ($t) { if (isset($cs[$t])) $cs[$t]['falhas'] = 0; return $cs; });
        setcookie(comp_cookie_nome($t), comp_cookie_valor($t, $c), ['expires' => time() + 43200, 'path' => "/", 'httponly' => true,
            'samesite' => 'Lax', 'secure' => ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https']);
        resposta(['ok' => true]);
    }
    if ($acao === 'comp_baixar') {
        if (empty($c['baixar'])) erro('Este link não permite baixar os arquivos.', 403);
        if (!comp_liberado($t, $c)) erro('Digite a senha do link primeiro.', 401);
        atualizar_comps(function (array $cs) use ($t) { if (isset($cs[$t])) $cs[$t]['downloads'] = ($cs[$t]['downloads'] ?? 0) + 1; return $cs; });
        exportar_site($c['site'], !empty($c['baixar_banco']), true);
    }
    erro('ação desconhecida', 404);
}

// ---------- rotas do painel (com login) ----------
function rota_comp(string $acao, array $entrada, string $EU): never {
    $todos = comps();
    switch ($acao) {
    case 'comp_listar': {
        $n = (string)($_GET['nome'] ?? '');
        $lista = [];
        foreach ($todos as $t => $c) if ($n === '' || $c['site'] === $n) $lista[] = ['token' => $t, 'site' => $c['site'], 'url' => comp_url($t),
            'pagina' => URL_EXTERNA . "/compartilhado.html?t=$t", 'criado' => $c['criado'], 'por' => $c['por'],
            'expira' => $c['expira'] ?: null, 'ativo' => comp_ativo($c), 'senha' => !empty($c['senha']), 'baixar' => !empty($c['baixar']),
            'baixar_banco' => !empty($c['baixar_banco']), 'acessos' => $c['acessos'] ?? 0, 'downloads' => $c['downloads'] ?? 0,
            'ultimo' => $c['ultimo'] ?? null, 'nota' => $c['nota'] ?? ''];
        usort($lista, fn($a, $b) => strcmp($b['criado'], $a['criado']));
        $pubs = [];
        foreach (publicos() as $slug => $p) if ($n === '' || $p['site'] === $n) $pubs[] = ['slug' => $slug, 'site' => $p['site'], 'url' => publico_url($slug), 'criado' => $p['criado'], 'por' => $p['por']];
        resposta(['ok' => true, 'links' => $lista, 'publicos' => $pubs]);
    }
    case 'comp_criar': {
        $n = (string)($entrada['nome'] ?? '');
        if (!isset(listar_confs()[$n])) erro('Site não encontrado.');
        $dias = (int)($entrada['dias'] ?? 0); if ($dias < 0 || $dias > 365) erro('Validade inválida.');
        $senha = trim((string)($entrada['senha'] ?? ''));
        if ($senha !== '' && strlen($senha) < 4) erro('Senha do link: no mínimo 4 caracteres.');
        $t = rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=');
        $novo = ['site' => $n, 'criado' => date('c'), 'por' => $EU, 'expira' => $dias ? time() + $dias * 86400 : null,
            'senha' => $senha !== '' ? password_hash($senha, PASSWORD_DEFAULT) : null, 'baixar' => !empty($entrada['baixar']),
            'baixar_banco' => !empty($entrada['baixar']) && !empty($entrada['baixar_banco']), 'nota' => mb_substr(trim((string)($entrada['nota'] ?? '')), 0, 60), 'acessos' => 0];
        atualizar_comps(function (array $cs) use ($t, $novo) { $cs[$t] = $novo; return $cs; }); escrever_conf_painel(); [$ok, $log] = recarregar_nginx();
        if (!$ok) { atualizar_comps(function (array $cs) use ($t) { unset($cs[$t]); return $cs; }); escrever_conf_painel(); recarregar_nginx(); erro('O nginx recusou a configuração: ' . $log, 500); }
        registrar_acesso($EU, true, "criou link de compartilhamento do site $n");
        resposta(['ok' => true, 'token' => $t, 'url' => comp_url($t), 'pagina' => URL_EXTERNA . "/compartilhado.html?t=$t"]);
    }
    case 'comp_revogar': {
        $t = (string)($entrada['token'] ?? ''); if (!isset($todos[$t])) erro('Link não encontrado.');
        $site = $todos[$t]['site']; atualizar_comps(function (array $cs) use ($t) { unset($cs[$t]); return $cs; }); escrever_conf_painel(); recarregar_nginx();
        registrar_acesso($EU, true, "removeu um link de compartilhamento do site $site");
        resposta(['ok' => true]);
    }
    case 'pub_salvar': {
        $n = (string)($entrada['nome'] ?? ''); $slug = strtolower(trim((string)($entrada['slug'] ?? '')));
        [$ok, $r] = publico_abrir($n, $slug, $EU);
        $ok ? resposta(['ok' => true, 'url' => $r]) : erro($r, str_starts_with($r, 'O nginx') ? 500 : 400);
    }
    case 'pub_remover': {
        $slug = (string)($entrada['slug'] ?? ''); $pubs = publicos();
        if (!isset($pubs[$slug])) erro('Endereço não encontrado.');
        atualizar_json(PUBLICOS_JSON, function (array $p) use ($slug) { unset($p[$slug]); return $p; }); escrever_conf_painel(); recarregar_nginx();
        registrar_acesso($EU, true, "fechou o endereço público /$slug");
        resposta(['ok' => true]);
    }
    case 'site_exportar': {
        $n = (string)($_GET['nome'] ?? '');
        registrar_acesso($EU, true, "exportou os arquivos do site $n");
        exportar_site($n, ($_GET['banco'] ?? '1') === '1', false);
    }
    }
    erro('ação desconhecida', 404);
}
