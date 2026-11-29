<?php
// Formas de publicar: importar do GitHub/GitLab (e atualizar), baixar de uma URL, webhook de deploy automático.
declare(strict_types=1);

const DEPLOYS = HOME_DIR . '/deploys';
// URL_EXTERNA vem de config.php (https:// + DOMINIO)

function deploys(): array { return ler_json(DATA . '/deploy.json'); }
function salvar_deploys(array $d): void { gravar_json(DATA . '/deploy.json', $d); @chmod(DATA . '/deploy.json', 0600); }

function auth_git(string $url, string $token): string {
    if ($token === '') return '';
    $user = str_contains($url, 'gitlab') ? 'oauth2' : 'x-access-token';
    return '-c http.extraHeader=' . escapeshellarg('Authorization: Basic ' . base64_encode("$user:$token")) . ' ';
}
function registrar_deploy(string $n, bool $ok, string $msg, string $commit = ''): void {
    $d = deploys(); $d[$n]['ultimo'] = ['t' => date('c'), 'ok' => $ok, 'msg' => mb_substr($msg, 0, 300), 'commit' => $commit];
    $d[$n]['historico'] = array_slice(array_merge([$d[$n]['ultimo']], $d[$n]['historico'] ?? []), 0, 15);
    salvar_deploys($d);
}

// Copia o conteúdo baixado do repositório para a pasta do site (ou o .jar, se for app Java).
function publicar_do_repo(string $n): array {
    $d = deploys()[$n] ?? null; if (!$d) return [false, 'Site sem repositório configurado.'];
    $clone = DEPLOYS . "/$n"; $raiz = HOME_DIR . "/sites/$n";
    $origem = juntar($clone, $d['pasta'] ?? '');
    [, $commit] = rodar('git -C ' . escapeshellarg($clone) . " log -1 --format='%h %s'", 10);
    if (is_file("$raiz/java.env")) {
        if (!is_file($origem) || !preg_match('/\.(jar|war)$/i', $origem)) return [false, 'App Java: informe em "pasta/arquivo" o caminho do .jar dentro do repositório (ex.: release/app.jar).'];
        copy($origem, "$raiz/app.jar.novo");
        rodar_solto('java-app stop ' . escapeshellarg($n) . ' && mv ' . escapeshellarg("$raiz/app.jar.novo") . ' ' . escapeshellarg("$raiz/app.jar") . ' && java-app start ' . escapeshellarg($n));
        return [true, "Jar publicado ($commit). O app está reiniciando.", $commit];
    }
    if (!is_dir($origem)) return [false, 'A pasta "' . ($d['pasta'] ?? '') . '" não existe no repositório.'];
    [$c, , $e] = rodar('rsync -a --delete --exclude=.git ' . escapeshellarg($origem . '/') . ' ' . escapeshellarg($raiz . '/'), 120);
    return $c === 0 ? [true, "Publicado: $commit", $commit] : [false, 'Falha ao copiar: ' . $e];
}
function git_atualizar(string $n): array {
    $d = deploys()[$n] ?? null; if (!$d) return [false, 'Site sem repositório configurado.'];
    $clone = DEPLOYS . "/$n"; $br = $d['branch'];
    [$c, $o, $e] = rodar('git ' . auth_git($d['url'], $d['token'] ?? '') . '-C ' . escapeshellarg($clone) . ' fetch --depth 1 origin ' . escapeshellarg($br)
        . ' && git -C ' . escapeshellarg($clone) . ' reset -q --hard FETCH_HEAD', 150);
    if ($c !== 0) { registrar_deploy($n, false, 'git: ' . ($e ?: $o)); return [false, 'Falha ao baixar do repositório: ' . ($e ?: $o)]; }
    $r = publicar_do_repo($n); registrar_deploy($n, $r[0], $r[1], $r[2] ?? '');
    return $r;
}
// Bloqueia downloads para endereços internos (localhost, rede de casa etc.).
function ip_publico(string $ip): bool { return (bool)filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE); }

function rota_deploy(string $acao, array $entrada): never {
    $n = (string)($entrada['nome'] ?? $_GET['nome'] ?? '');
    if (!nome_valido($n) || !is_dir(HOME_DIR . "/sites/$n")) erro('Site não encontrado.');

    switch ($acao) {
    case 'deploy_info': {
        $d = deploys()[$n] ?? [];
        unset($d['token']);
        if (!empty($d['webhook'])) $d['webhook_url'] = URL_EXTERNA . '/api?a=hook&site=' . $n . '&token=' . $d['webhook'];
        unset($d['webhook']);
        resposta(['ok' => true, 'deploy' => $d ?: null, 'sftp' => ['host' => rede_atual()['ip'] ?: 'sem rede', 'fora_de_casa' => 'no PC: ssh a5-fora (passa pela VPS)', 'porta' => 8022, 'usuario' => (posix_getpwuid(posix_geteuid())['name'] ?? get_current_user()), 'pasta' => HOME_DIR . "/sites/$n"]]);
    }
    case 'git_importar': {
        $url = trim((string)($entrada['url'] ?? '')); $br = trim((string)($entrada['branch'] ?? '')) ?: 'main';
        $pasta = trim((string)($entrada['pasta'] ?? ''), " /"); $token = trim((string)($entrada['token'] ?? ''));
        if (!preg_match('#^https://[a-z0-9.-]+\.[a-z]{2,}/[\w.\-/]+?(\.git)?$#i', $url)) erro('Use o link HTTPS do repositório (ex.: https://github.com/usuario/projeto).');
        if (!preg_match('#^[\w./-]{1,100}$#', $br)) erro('Branch inválida.');
        if ($pasta !== '' && !preg_match('#^[\w./ -]{1,200}$#', $pasta)) erro('Pasta inválida.');
        $antigo = deploys()[$n] ?? [];
        if ($token === '' && ($antigo['url'] ?? '') === $url) $token = $antigo['token'] ?? '';
        @mkdir(DEPLOYS, 0700, true); $clone = DEPLOYS . "/$n";
        rodar('rm -rf ' . escapeshellarg($clone));
        [$c, $o, $e] = rodar('git ' . auth_git($url, $token) . 'clone -q --depth 1 --branch ' . escapeshellarg($br) . ' ' . escapeshellarg($url) . ' ' . escapeshellarg($clone), 170);
        if ($c !== 0) erro('Não foi possível clonar: ' . trim(preg_replace('/Authorization: Basic \S+/', '***', $e ?: $o)) . ($token === '' ? ' (repositório privado? informe um token)' : ''));
        $d = deploys(); $d[$n] = ['tipo' => 'git', 'url' => $url, 'branch' => $br, 'pasta' => $pasta, 'token' => $token, 'webhook' => $antigo['webhook'] ?? null, 'historico' => $antigo['historico'] ?? []];
        salvar_deploys($d);
        $r = publicar_do_repo($n); registrar_deploy($n, $r[0], $r[1], $r[2] ?? '');
        $r[0] ? resposta(['ok' => true, 'msg' => $r[1]]) : erro($r[1]);
    }
    case 'git_atualizar': {
        $r = git_atualizar($n);
        $r[0] ? resposta(['ok' => true, 'msg' => $r[1]]) : erro($r[1]);
    }
    case 'webhook_gerar': {
        $d = deploys(); if (empty($d[$n]['url'])) erro('Importe um repositório antes de ativar o deploy automático.');
        if (($entrada['desativar'] ?? false) === true) { $d[$n]['webhook'] = null; salvar_deploys($d); resposta(['ok' => true, 'msg' => 'Deploy automático desativado.']); }
        $d[$n]['webhook'] = bin2hex(random_bytes(20)); salvar_deploys($d);
        resposta(['ok' => true, 'url' => URL_EXTERNA . '/api?a=hook&site=' . $n . '&token=' . $d[$n]['webhook']]);
    }
    case 'url_importar': {
        $url = trim((string)($entrada['url'] ?? ''));
        $p = parse_url($url);
        if (!in_array($p['scheme'] ?? '', ['http', 'https'], true) || empty($p['host'])) erro('Informe um link http(s) válido.');
        $ips = @gethostbynamel($p['host']) ?: [];
        if (!$ips || array_filter($ips, fn($ip) => !ip_publico($ip))) erro('Só é permitido baixar de endereços públicos da internet.');
        $tmp = DATA . '/tmp/url-' . bin2hex(random_bytes(4));
        [$c, $o, $e] = rodar('curl -fsSL --proto =http,https --proto-redir =https --max-redirs 5 --max-filesize 67108864 -m 160 -w "%{remote_ip}" -o '
            . escapeshellarg($tmp) . ' ' . escapeshellarg($url), 170);
        if ($c !== 0 || !is_file($tmp)) { @unlink($tmp); erro('Download falhou: ' . ($e ?: "código $c")); }
        if (!ip_publico(trim($o))) { @unlink($tmp); erro('O link redirecionou para um endereço interno; bloqueado.'); }
        $arq = basename($p['path'] ?? '') ?: 'download';
        if (!preg_match('/\.(zip|html?|php|jar|war)$/i', $arq)) {
            $tipo = (string)@mime_content_type($tmp);
            $arq .= str_contains($tipo, 'zip') ? '.zip' : (str_contains($tipo, 'html') ? '.html' : '');
        }
        $r = publicar_arquivo($n, $tmp, $arq, false);
        @unlink($tmp);
        registrar_deploy($n, true, 'URL: ' . mb_substr($url, 0, 120));
        resposta(['ok' => true, 'msg' => $r]);
    }
    }
    erro('ação desconhecida', 404);
}

// Webhook (GitHub/GitLab "push"): sem login, protegido por um token longo e aleatório.
function rota_webhook(): never {
    $n = (string)($_GET['site'] ?? ''); $t = (string)($_GET['token'] ?? '');
    $d = deploys()[$n] ?? null;
    if (!nome_valido($n) || !$d || empty($d['webhook']) || !hash_equals((string)$d['webhook'], $t)) { usleep(500000); erro('não autorizado', 403); }
    rodar_solto('php ' . escapeshellarg(__DIR__ . '/index.php') . ' deploy ' . escapeshellarg($n));
    resposta(['ok' => true, 'msg' => "deploy de $n iniciado"]);
}
