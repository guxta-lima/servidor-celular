<?php
// Conta do GitHub conectada ao servidor (GitHub App "Servidor Celular", login por código = device flow).
//
// Fluxo: Conectar → o painel mostra um código → a pessoa abre github.com/login/device, digita e autoriza → o servidor
// recebe um token de usuário do app. Com ele o painel lista os repositórios liberados no app, clona, publica e cadastra
// o webhook (cada push publica na hora). O token vale 8 h e é renovado sozinho; o device flow não precisa de segredo
// do app, então nada sensível do app fica no celular. Só o token da própria pessoa, em data/github.json (0600).
declare(strict_types=1);

define('GITHUB_APP_CLIENT_ID', cfg('GITHUB_APP_CLIENT_ID', 'Iv23liy0A7TH3T9nF5Dc'));
define('GITHUB_APP_SLUG', cfg('GITHUB_APP_SLUG', 'servidor-celular-guxta'));
const GITHUB_JSON = DATA . '/github.json';

function github_conta(): array { return ler_json(GITHUB_JSON, []); }
function github_salvar(array $c): void { gravar_json(GITHUB_JSON, $c); @chmod(GITHUB_JSON, 0600); }

// POST em github.com/login/... (device flow e renovação): resposta em JSON
function github_oauth(string $caminho, array $campos): array {
    $ctx = stream_context_create(['http' => ['method' => 'POST', 'ignore_errors' => true, 'timeout' => 20,
        'header' => "Accept: application/json\r\nContent-Type: application/x-www-form-urlencoded\r\nUser-Agent: servidor-celular\r\n",
        'content' => http_build_query($campos)]]);
    return json_decode((string)@file_get_contents('https://github.com' . $caminho, false, $ctx), true) ?: ['error' => 'sem_resposta'];
}

function github_guardar_token(array $r, array $antes = []): array {
    $c = ['token' => $r['access_token'], 'refresh' => $r['refresh_token'] ?? null,
          'expira' => isset($r['expires_in']) ? time() + (int)$r['expires_in'] : null,
          'refresh_expira' => isset($r['refresh_token_expires_in']) ? time() + (int)$r['refresh_token_expires_in'] : null] + $antes;
    github_salvar($c);
    return $c;
}

// Token válido para usar agora ('' se não conectado). Renova sozinho faltando menos de 10 min (com trava: o vigia,
// o webhook e o painel podem pedir juntos, e o refresh token só vale uma vez).
function github_token(): string {
    $c = github_conta(); if (empty($c['token'])) return '';
    if (empty($c['expira']) || $c['expira'] > time() + 600) return $c['token'];
    $t = fopen(DATA . '/github.lock', 'c'); if ($t) flock($t, LOCK_EX);
    $c = github_conta(); // outro processo pode ter acabado de renovar
    if (!empty($c['expira']) && $c['expira'] > time() + 600) return $c['token'];
    if (empty($c['refresh'])) return '';
    $r = github_oauth('/login/oauth/access_token', ['client_id' => GITHUB_APP_CLIENT_ID, 'grant_type' => 'refresh_token', 'refresh_token' => $c['refresh']]);
    if (empty($r['access_token'])) { $c['erro'] = 'A conexão com o GitHub venceu (' . ($r['error'] ?? 'erro') . '). Conecte de novo.'; github_salvar($c); return ''; }
    return github_guardar_token($r, ['login' => $c['login'] ?? null, 'conectado' => $c['conectado'] ?? null])['token'];
}

// token a usar num site: o da conta conectada (sites publicados pelo GitHub conectado) ou o token colado à mão
function token_deploy(array $d): string { return !empty($d['app']) ? github_token() : (string)($d['token'] ?? ''); }

// Repositórios que a pessoa liberou para o app (em todas as contas onde instalou)
function github_repos(string $tok): array {
    [$st, $inst] = github_api('GET', '/user/installations?per_page=100', $tok);
    if ($st === 401) erro('A conexão com o GitHub não vale mais. Conecte de novo.', 409);
    $repos = [];
    foreach ($inst['installations'] ?? [] as $i) {
        for ($p = 1; $p <= 10; $p++) {
            [, $r] = github_api('GET', "/user/installations/{$i['id']}/repositories?per_page=100&page=$p", $tok);
            foreach ($r['repositories'] ?? [] as $x) $repos[] = ['nome' => $x['full_name'], 'privado' => (bool)$x['private'], 'branch' => $x['default_branch'] ?? 'main',
                'url' => 'https://github.com/' . $x['full_name'], 'descricao' => (string)($x['description'] ?? ''), 'atualizado' => $x['pushed_at'] ?? null];
            if (count($r['repositories'] ?? []) < 100) break;
        }
    }
    usort($repos, fn($a, $b) => strcmp((string)$b['atualizado'], (string)$a['atualizado']));
    return $repos;
}

// Onde está o site dentro do repositório: a raiz, ou a primeira pasta comum de "site pronto" que tenha página inicial
function github_pasta_site(string $clone): string {
    $tem = fn(string $d) => is_file("$d/index.html") || is_file("$d/index.php") || is_file("$d/index.htm");
    if ($tem($clone)) return '';
    // a raiz é um projeto (npm, Maven, Gradle, Composer): quem decide é a detecção do envio inteligente, olhando a raiz inteira
    // (em React, public/index.html é só o modelo antes de montar; num Spring, docs/ seria a documentação, não o app)
    foreach (['package.json', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'mvnw', 'gradlew', 'composer.json'] as $f) if (is_file("$clone/$f")) return '';
    foreach (['dist', 'build', 'public', 'docs', 'site', 'www', 'out'] as $p) if ($tem("$clone/$p")) return $p;
    return '';
}

function rota_github(string $acao, array $entrada, string $EU): never {
    switch ($acao) {
    case 'github_status': {
        $c = github_conta();
        resposta(['ok' => true, 'conectado' => !empty($c['token']), 'login' => $c['login'] ?? null, 'erro' => $c['erro'] ?? null,
                  'instalar' => 'https://github.com/apps/' . GITHUB_APP_SLUG . '/installations/new']);
    }
    case 'github_conectar': { // 1º passo: pede um código ao GitHub
        $r = github_oauth('/login/device/code', ['client_id' => GITHUB_APP_CLIENT_ID]);
        if (empty($r['device_code'])) erro('O GitHub não respondeu (' . ($r['error'] ?? 'sem internet?') . ').');
        gravar_json(DATA . '/github-codigo.json', ['device_code' => $r['device_code'], 'ate' => time() + (int)$r['expires_in']]); @chmod(DATA . '/github-codigo.json', 0600);
        resposta(['ok' => true, 'codigo' => $r['user_code'], 'link' => $r['verification_uri'], 'expira' => (int)$r['expires_in'], 'intervalo' => (int)($r['interval'] ?? 5)]);
    }
    case 'github_conferir': { // 2º passo: o painel pergunta de tempos em tempos se a pessoa já autorizou
        $p = ler_json(DATA . '/github-codigo.json', []);
        if (empty($p['device_code']) || ($p['ate'] ?? 0) < time()) erro('O código venceu. Clique em conectar de novo.');
        $r = github_oauth('/login/oauth/access_token', ['client_id' => GITHUB_APP_CLIENT_ID, 'device_code' => $p['device_code'], 'grant_type' => 'urn:ietf:params:oauth:grant-type:device_code']);
        if (in_array($r['error'] ?? '', ['authorization_pending', 'slow_down'], true)) resposta(['ok' => true, 'pronto' => false, 'intervalo' => (int)($r['interval'] ?? 0)]);
        if (empty($r['access_token'])) { @unlink(DATA . '/github-codigo.json'); erro(['access_denied' => 'A autorização foi recusada no GitHub.', 'expired_token' => 'O código venceu. Clique em conectar de novo.'][$r['error'] ?? ''] ?? 'O GitHub recusou: ' . ($r['error_description'] ?? $r['error'] ?? 'erro')); }
        @unlink(DATA . '/github-codigo.json');
        [, $u] = github_api('GET', '/user', $r['access_token']);
        github_guardar_token($r, ['login' => $u['login'] ?? null, 'conectado' => date('c')]);
        registrar_acesso($EU, true, 'conectou a conta do GitHub ' . ($u['login'] ?? ''));
        resposta(['ok' => true, 'pronto' => true, 'login' => $u['login'] ?? null]);
    }
    case 'github_desconectar': {
        @unlink(GITHUB_JSON); registrar_acesso($EU, true, 'desconectou a conta do GitHub');
        resposta(['ok' => true, 'msg' => 'GitHub desconectado deste servidor. Para revogar de vez: GitHub → Settings → Applications → Authorized GitHub Apps.']);
    }
    case 'github_repos': {
        $tok = github_token(); if ($tok === '') erro('Conecte a conta do GitHub primeiro.', 409);
        resposta(['ok' => true, 'repos' => github_repos($tok), 'login' => github_conta()['login'] ?? null, 'instalar' => 'https://github.com/apps/' . GITHUB_APP_SLUG . '/installations/new']);
    }
    case 'github_publicar': { // escolhe o repositório → cria o site (se preciso) → clona → publica → liga o deploy automático
        $tok = github_token(); if ($tok === '') erro('Conecte a conta do GitHub primeiro.', 409);
        $repo = (string)($entrada['repo'] ?? ''); $br = trim((string)($entrada['branch'] ?? '')) ?: 'main';
        if (!preg_match('#^[\w.-]+/[\w.-]+$#', $repo)) erro('Repositório inválido.');
        if (!branch_valida($br)) erro('Branch inválida.');
        $pasta = trim((string)($entrada['pasta'] ?? ''), " /"); if ($pasta !== '' && !preg_match('#^[\w./ -]{1,200}$#', $pasta)) erro('Pasta inválida.');
        $n = strtolower(trim((string)($entrada['nome'] ?? '')));
        if (!nome_valido($n)) erro('Nome de site inválido: use 2 a 30 letras minúsculas, números ou hífen.');
        $url = "https://github.com/$repo";
        $novo = !isset(listar_confs()[$n]);
        if ($novo) {
            try { criar_site_envio($n, 'do GitHub: ' . $repo, $EU); } catch (Throwable $e) { erro($e->getMessage()); }
            escrever_conf_painel(); [$okNg, $logNg] = recarregar_nginx();
            if (!$okNg) erro('O site foi criado, mas o nginx recusou a configuração, então ele não entraria no ar: ' . mb_substr(trim($logNg), 0, 300));
        }
        @mkdir(DEPLOYS, 0700, true); $clone = DEPLOYS . "/$n"; rm_rf($clone);
        [$c, $o, $e] = rodar_args(['git', ...auth_git($url, $tok), 'clone', '-q', '--depth', '1', '--branch', $br, '--', $url, $clone], 170);
        if ($c !== 0) erro('Não foi possível clonar: ' . trim(preg_replace('/Authorization: Basic \S+/', '***', $e ?: $o)));
        if ($pasta === '') $pasta = github_pasta_site($clone);
        $antigo = deploys()[$n] ?? [];
        if (!empty($antigo['hook_id']) && ($antigo['url'] ?? '') !== $url) github_apagar_webhook($antigo); // trocou de repositório
        $cfg = ['tipo' => 'git', 'app' => true, 'url' => $url, 'branch' => $br, 'pasta' => $pasta, 'token' => '', 'webhook' => $antigo['webhook'] ?? bin2hex(random_bytes(20)),
                'hook_id' => ($antigo['url'] ?? '') === $url ? ($antigo['hook_id'] ?? null) : null, 'historico' => $antigo['historico'] ?? []];
        [$cfg['hook_id'], $cfg['hook_msg']] = github_criar_webhook($n, $cfg, (string)$cfg['webhook']);   // rede: fora da trava
        atualizar_deploys(function (array $d) use ($n, $cfg) { $d[$n] = $cfg; return $d; });
        $r = publicar_do_repo($n, $EU); registrar_deploy($n, $r[0], $r[1], $r[2] ?? '');
        registrar_acesso($EU, $r[0], "publicou $repo no site $n");
        if (!$r[0]) erro($r[1]);
        // Endereço do site. Com a chave do Cloudflare: um endereço PRÓPRIO, na raiz (https://NOME.dominio/), que serve qualquer tipo
        // de projeto. Sem ela: o caminho do painel (https://dominio/NOME/), onde apps que usam "/login" ou "/api" fixos dão 404.
        $url = null; $avisoPub = null; $host = site_host($n);
        if (!$host && cf_ligado()) { [$host, $avisoPub] = cf_host_para_site($n, $n); if ($host) site_host_gravar($n, $host); }
        if ($host) $url = "https://$host/";
        else {
            $url = publico_do_site($n);
            if (!$url && !empty($entrada['publico'])) { [$okP, $u] = publico_abrir($n, $n, $EU); if ($okP) $url = $u; else $avisoPub = $u; }
        }
        if ($novo && !isset($r[3])) for ($i = 0; $i < 30 && !porta_aberta((int)(listar_confs()[$n]['porta'] ?? 0)); $i++) usleep(200000);
        resposta(['ok' => true, 'site' => $n, 'novo' => $novo, 'pasta' => $pasta, 'sincronizado' => $cfg['hook_id'] !== null,
                  'fase' => isset($r[3]) ? 'montando' : 'publicado', 'envio' => $r[3] ?? null, 'url' => $url, 'aviso_publico' => $avisoPub,
                  'msg' => $r[1] . ($cfg['hook_id'] ? ' · cada push publica na hora' : ' · ' . $cfg['hook_msg'])]);
    }
    }
    erro('ação desconhecida', 404);
}
