<?php
// Formas de publicar: importar do GitHub/GitLab (e atualizar), baixar de uma URL, webhook de deploy automático.
declare(strict_types=1);

const DEPLOYS = HOME_DIR . '/deploys';
// URL_EXTERNA vem de config.php (https:// + DOMINIO)

function deploys(): array { return ler_json(DATA . '/deploy.json'); }
function salvar_deploys(array $d): void { gravar_json(DATA . '/deploy.json', $d); @chmod(DATA . '/deploy.json', 0600); }
// Altera o deploy.json com trava: dois webhooks ou ações ao mesmo tempo não perdem o histórico um do outro.
function atualizar_deploys(callable $fn): array { $d = atualizar_json(DATA . '/deploy.json', $fn); @chmod(DATA . '/deploy.json', 0600); return $d; }

// Argumentos do git para autenticar com token ([] sem token). Vão como lista para rodar_args (nada passa por shell).
function auth_git(string $url, string $token): array {
    if ($token === '') return [];
    $user = str_contains($url, 'gitlab') ? 'oauth2' : 'x-access-token';
    return ['-c', 'http.extraHeader=Authorization: Basic ' . base64_encode("$user:$token")];
}
// Nome de branch aceito. Não pode começar com "-": virava OPÇÃO do git (ex.: --upload-pack=...), e escapar para o shell não impede isso.
function branch_valida(string $b): bool { return (bool)preg_match('#^[\w][\w./-]{0,99}$#', $b); }
function registrar_deploy(string $n, bool $ok, string $msg, string $commit = ''): void {
    $ultimo = ['t' => date('c'), 'ok' => $ok, 'msg' => mb_substr($msg, 0, 300), 'commit' => $commit]; $sha = null;
    // commit completo que está no ar (a conferência periódica compara com o GitHub). O git roda ANTES da trava: ela fica presa só o tempo de gravar.
    if ($ok && is_dir(DEPLOYS . "/$n/.git")) { [, $s] = rodar_args(['git', '-C', DEPLOYS . "/$n", 'rev-parse', 'HEAD'], 10); if (preg_match('/^[0-9a-f]{40}$/', trim($s))) $sha = trim($s); }
    atualizar_deploys(function (array $d) use ($n, $ultimo, $sha) {
        $d[$n]['ultimo'] = $ultimo; if ($sha) $d[$n]['sha'] = $sha;
        $d[$n]['historico'] = array_slice(array_merge([$ultimo], $d[$n]['historico'] ?? []), 0, 15);
        return $d;
    });
}

// Publica o que veio do repositório pelo mesmo caminho do envio inteligente: descobre o tipo (site estático, pasta dist/,
// código npm, PHP/Laravel, .jar ou código-fonte Java com Maven/Gradle), monta no celular se precisar e publica.
// Devolve [ok, mensagem, commit, envio (só quando ficou montando)].
function publicar_do_repo(string $n, string $por = 'github'): array {
    $d = deploys()[$n] ?? null; if (!$d) return [false, 'Site sem repositório configurado.'];
    $clone = DEPLOYS . "/$n"; $raiz = HOME_DIR . "/sites/$n";
    $origem = juntar($clone, $d['pasta'] ?? '');
    [, $commit] = rodar_args(['git', '-C', $clone, 'log', '-1', '--format=%h %s'], 10);
    [, $sha] = rodar_args(['git', '-C', $clone, 'rev-parse', 'HEAD'], 10);
    // jeito antigo, que continua valendo: "pasta" aponta para um .jar pronto dentro do repositório
    if (is_file($origem) && preg_match('/\.(jar|war)$/i', $origem) && is_file("$raiz/java.env")) {
        copy($origem, "$raiz/app.jar.novo");
        rodar_solto(sh_cmd(['java-app', 'stop', $n]) . ' && ' . sh_cmd(['mv', "$raiz/app.jar.novo", "$raiz/app.jar"]) . ' && ' . sh_cmd(['java-app', 'start', $n]));
        return [true, "Jar publicado ($commit). O app está reiniciando.", $commit];
    }
    if (!is_dir($origem)) return [false, 'A pasta "' . ($d['pasta'] ?? '') . '" não existe no repositório.'];
    if ($em = montagem_em_andamento($n))   // não monta duas vezes ao mesmo tempo: este commit entra na conferência seguinte
        return [false, 'Ainda está montando a versão anterior; esta entra na próxima conferência (até 10 min).', $commit];
    try { $r = publicar_inteligente($n, $origem, $por, ['deploy' => true, 'commit' => $commit, 'sha' => trim($sha)]); }
    catch (Throwable $t) { marcar_falha_sha($n, trim($sha)); return [false, $t->getMessage(), $commit]; }
    if ($r['fase'] === 'montando')
        return [true, "Montando no celular ($commit) — {$r['rotulo']}. Leva alguns minutos; o site é trocado quando terminar.", $commit, $r['envio']];
    return [true, "Publicado: $commit · {$r['msg']}", $commit];
}
// Este commit falhou ao publicar/montar: a conferência periódica não tenta de novo o MESMO commit (montar Java no celular é pesado);
// o próximo push ou o botão "atualizar agora" tentam.
function marcar_falha_sha(string $n, string $sha): void {
    if (preg_match('/^[0-9a-f]{40}$/', $sha)) atualizar_deploys(function (array $d) use ($n, $sha) { if (isset($d[$n])) $d[$n]['falhou_sha'] = $sha; return $d; });
}
function git_atualizar(string $n): array {
    $d = deploys()[$n] ?? null; if (!$d) return [false, 'Site sem repositório configurado.'];
    // um deploy por site de cada vez (webhook, conferência periódica e botão podem chegar juntos): o segundo espera o primeiro
    // terminar e então baixa o que for mais novo
    @mkdir(DATA . '/tmp', 0700, true);
    $trava = fopen(DATA . "/tmp/deploy-$n.lock", 'c');
    for ($i = 0; $trava && !flock($trava, LOCK_EX | LOCK_NB); $i++) { if ($i >= 180) return [false, 'Já tem um deploy deste site rodando há mais de 3 min.']; sleep(1); }
    $clone = DEPLOYS . "/$n"; $br = (string)$d['branch'];
    if (!branch_valida($br)) return [false, 'Branch inválida no cadastro do site: reimporte o repositório.'];
    [$c, $o, $e] = rodar_args(['git', ...auth_git($d['url'], token_deploy($d)), '-C', $clone, 'fetch', '--depth', '1', 'origin', $br], 150);
    if ($c === 0) [$c, $o, $e] = rodar_args(['git', '-C', $clone, 'reset', '-q', '--hard', 'FETCH_HEAD'], 60);
    if ($c !== 0) { registrar_deploy($n, false, 'git: ' . ($e ?: $o)); return [false, 'Falha ao baixar do repositório: ' . ($e ?: $o)]; }
    $r = publicar_do_repo($n); registrar_deploy($n, $r[0], $r[1], $r[2] ?? '');
    return $r;
}
// ---- webhook cadastrado sozinho no GitHub ----
// Com o token do repositório (precisa da permissão "Webhooks: leitura e escrita" no token fine-grained, ou do escopo
// "repo"/"admin:repo_hook" no clássico), o painel cria o webhook no GitHub: cada push chega ao servidor na hora, sem
// ninguém colar link nem segredo. Sem token ou sem permissão, o painel mostra os passos para fazer à mão.
function github_repo(string $url): ?array {
    return preg_match('#^https://github\.com/([\w.-]+)/([\w.-]+?)(?:\.git)?/?$#i', $url, $m) ? [$m[1], $m[2]] : null;
}
function github_api(string $metodo, string $caminho, string $token, ?array $corpo = null): array {
    $ctx = stream_context_create(['http' => ['method' => $metodo, 'ignore_errors' => true, 'timeout' => 20,
        'header' => "Authorization: Bearer $token\r\nAccept: application/vnd.github+json\r\nX-GitHub-Api-Version: 2022-11-28\r\nUser-Agent: servidor-celular\r\n"
            . ($corpo !== null ? "Content-Type: application/json\r\n" : ''),
        'content' => $corpo !== null ? json_encode($corpo) : '']]);
    $r = @file_get_contents('https://api.github.com' . $caminho, false, $ctx);
    $st = preg_match('#^HTTP/\S+ (\d+)#', $http_response_header[0] ?? '', $m) ? (int)$m[1] : 0;
    return [$st, json_decode((string)$r, true) ?: []];
}
// Cria (ou corrige) o webhook do site no GitHub. Devolve [id do webhook ou null, mensagem].
function github_criar_webhook(string $n, array $d, string $segredo): array {
    $repo = github_repo((string)($d['url'] ?? '')); $tok = token_deploy($d);
    if (!$repo) return [null, 'O repositório não é do GitHub: cadastre o webhook à mão.'];
    if ($tok === '') return [null, 'Sem token o painel não consegue cadastrar o webhook no GitHub: cadastre à mão, ou reimporte com um token que tenha a permissão "Webhooks".'];
    if (!str_starts_with(URL_EXTERNA, 'https://') || URL_EXTERNA === 'https://') return [null, 'O servidor não tem endereço público: o GitHub não consegue avisar. A conferência a cada 10 min continua publicando.'];
    [$o, $r] = $repo; $link = URL_EXTERNA . '/api?a=hook&site=' . $n;
    $cfg = ['config' => ['url' => $link, 'content_type' => 'json', 'secret' => $segredo, 'insecure_ssl' => '0'], 'events' => ['push'], 'active' => true];
    [$st, $lista] = github_api('GET', "/repos/$o/$r/hooks?per_page=100", $tok);
    if ($st === 403 || $st === 404) return [null, 'O token não tem permissão para criar webhooks neste repositório (precisa de "Webhooks: leitura e escrita"). Cadastre à mão.'];
    $id = null;
    foreach ($st === 200 ? $lista : [] as $h) if (str_starts_with((string)($h['config']['url'] ?? ''), $link)) { $id = (int)$h['id']; break; }
    [$st2, $h] = $id ? github_api('PATCH', "/repos/$o/$r/hooks/$id", $tok, $cfg) : github_api('POST', "/repos/$o/$r/hooks", $tok, ['name' => 'web'] + $cfg);
    if (!in_array($st2, [200, 201], true)) return [null, 'O GitHub recusou criar o webhook (' . $st2 . ': ' . ($h['message'] ?? 'erro') . '). Cadastre à mão.'];
    return [(int)$h['id'], 'Webhook cadastrado no GitHub: cada push publica na hora.'];
}
function github_apagar_webhook(array $d): void {
    $repo = github_repo((string)($d['url'] ?? ''));
    if ($repo && !empty($d['hook_id']) && ($tok = token_deploy($d)) !== '') github_api('DELETE', "/repos/{$repo[0]}/{$repo[1]}/hooks/" . (int)$d['hook_id'], $tok);
}

// Bloqueia downloads para endereços internos: localhost, rede de casa, reservados, CGNAT (100.64/10, usado por Tailscale) e IPv4 escondido em IPv6.
function ip_publico(string $ip): bool {
    $ip = trim($ip, '[]'); if (stripos($ip, '::ffff:') === 0) $ip = substr($ip, 7);
    if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return false;
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {   // compara por octetos: o PHP de celular ARM é 32 bits e estoura com máscaras de 32 bits
        [$a, $b, $c] = array_map('intval', explode('.', $ip));
        if ($a === 100 && $b >= 64 && $b <= 127) return false;   // 100.64.0.0/10  CGNAT (Tailscale)
        if ($a === 192 && $b === 0 && $c === 0) return false;     // 192.0.0.0/24
        if ($a === 198 && ($b === 18 || $b === 19)) return false; // 198.18.0.0/15
    }
    return true;
}

// Baixa $url para $destino. Cada salto (o link e cada redirecionamento) é resolvido UMA vez, conferido e fixado no curl (--resolve):
// o DNS não consegue trocar para um endereço interno entre a conferência e a conexão (DNS rebinding), e nenhum pedido sai antes da conferência.
// Devolve [ok, mensagem de erro].
function baixar_url_segura(string $url, string $destino): array {
    $max = 64 * 1024 * 1024;
    for ($salto = 0; $salto <= 5; $salto++) {
        $p = parse_url($url);
        if (!in_array($p['scheme'] ?? '', ['http', 'https'], true) || empty($p['host'])) return [false, 'Informe um link http(s) válido.'];
        if (isset($p['user']) || isset($p['pass'])) return [false, 'Links com usuário e senha não são aceitos.'];
        $host = trim($p['host'], '[]'); $porta = (int)($p['port'] ?? ($p['scheme'] === 'https' ? 443 : 80));
        $ips = filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) ? [$host] : (filter_var($host, FILTER_VALIDATE_IP) ? [] : (@gethostbynamel($host) ?: []));
        if (!$ips || array_filter($ips, fn($ip) => !ip_publico($ip))) return [false, 'Só é permitido baixar de endereços públicos da internet.'];
        @unlink($destino);
        // ulimit -f: o curl não grava mais que 64 MB nem quando o servidor não informa o tamanho (--max-filesize só vale quando informa)
        [$c, $o, $e] = rodar_args(['curl', '-sS', '--max-redirs', '0', '--proto', '=http,https', '--max-filesize', (string)$max, '-m', '160', '--resolve', "$host:$porta:{$ips[0]}",
            '-w', '%{http_code} %{redirect_url}', '-o', $destino, $url], 170, ['ulimit_f' => $max / 1024]);
        [$cod, $prox] = array_pad(explode(' ', trim($o), 2), 2, '');
        if (in_array($cod, ['301', '302', '303', '307', '308'], true) && $prox !== '') {
            if (!str_starts_with(strtolower($prox), 'https://')) { @unlink($destino); return [false, 'O link redireciona para um endereço sem HTTPS; bloqueado.']; }
            $url = $prox; continue;
        }
        if (in_array($c, [23, 63, 153], true)) { @unlink($destino); return [false, 'Arquivo grande demais (máximo 64 MB).']; }
        if ($c !== 0) { @unlink($destino); return [false, 'Download falhou: ' . trim($e ?: "código $c")]; }
        if ($cod !== '200' || !is_file($destino)) { @unlink($destino); return [false, "O servidor do link respondeu HTTP $cod."]; }
        if (filesize($destino) > $max) { @unlink($destino); return [false, 'Arquivo grande demais (máximo 64 MB).']; }
        return [true, ''];
    }
    @unlink($destino); return [false, 'Redirecionamentos demais.'];
}

function rota_deploy(string $acao, array $entrada): never {
    $n = (string)($entrada['nome'] ?? $_GET['nome'] ?? '');
    if (!nome_valido($n) || !is_dir(HOME_DIR . "/sites/$n")) erro('Site não encontrado.');

    switch ($acao) {
    case 'deploy_info': {
        $d = deploys()[$n] ?? [];
        $d['tem_token'] = !empty($d['token']) || !empty($d['app']); unset($d['token']);
        if (!empty($d['webhook'])) {
            $d['webhook_url'] = URL_EXTERNA . '/api?a=hook&site=' . $n; $d['webhook_segredo'] = $d['webhook'];
            $cf = ler_json(DATA . '/repos-conferidos.json', []); if (isset($cf['sites'][$n])) $d['conferido'] = ['t' => $cf['t'], 'r' => $cf['sites'][$n]];
        }
        unset($d['webhook']);
        resposta(['ok' => true, 'deploy' => $d ?: null, 'sftp' => ['host' => rede_atual()['ip'] ?: 'sem rede', 'fora_de_casa' => 'no PC: ssh a5-fora (passa pela VPS)', 'porta' => 8022, 'usuario' => (posix_getpwuid(posix_geteuid())['name'] ?? get_current_user()), 'pasta' => HOME_DIR . "/sites/$n"]]);
    }
    case 'git_importar': {
        $url = trim((string)($entrada['url'] ?? '')); $br = trim((string)($entrada['branch'] ?? '')) ?: 'main';
        $pasta = trim((string)($entrada['pasta'] ?? ''), " /"); $token = trim((string)($entrada['token'] ?? ''));
        if (!preg_match('#^https://[a-z0-9.-]+\.[a-z]{2,}/[\w.\-/]+?(\.git)?$#i', $url)) erro('Use o link HTTPS do repositório (ex.: https://github.com/usuario/projeto).');
        if (!branch_valida($br)) erro('Branch inválida.');
        if ($pasta !== '' && !preg_match('#^[\w./ -]{1,200}$#', $pasta)) erro('Pasta inválida.');
        $antigo = deploys()[$n] ?? [];
        if ($token === '' && ($antigo['url'] ?? '') === $url) $token = $antigo['token'] ?? '';
        @mkdir(DEPLOYS, 0700, true); $clone = DEPLOYS . "/$n";
        rm_rf($clone);
        [$c, $o, $e] = rodar_args(['git', ...auth_git($url, $token), 'clone', '-q', '--depth', '1', '--branch', $br, '--', $url, $clone], 170);
        if ($c !== 0) erro('Não foi possível clonar: ' . trim(preg_replace('/Authorization: Basic \S+/', '***', $e ?: $o)) . ($token === '' ? ' (repositório privado? informe um token)' : ''));
        $novo = ['tipo' => 'git', 'url' => $url, 'branch' => $br, 'pasta' => $pasta, 'token' => $token, 'webhook' => $antigo['webhook'] ?? null,
            'hook_id' => ($antigo['url'] ?? '') === $url ? ($antigo['hook_id'] ?? null) : null, 'hook_msg' => $antigo['hook_msg'] ?? null, 'historico' => $antigo['historico'] ?? []];
        // deploy automático já ligado, mas o webhook ainda não está no GitHub (faltava token ou o repositório mudou): tenta de novo (rede: fora da trava)
        if (!empty($novo['webhook']) && empty($novo['hook_id'])) [$novo['hook_id'], $novo['hook_msg']] = github_criar_webhook($n, $novo, (string)$novo['webhook']);
        atualizar_deploys(function (array $d) use ($n, $novo) { $d[$n] = $novo; return $d; });
        $r = publicar_do_repo($n); registrar_deploy($n, $r[0], $r[1], $r[2] ?? '');
        $r[0] ? resposta(['ok' => true, 'msg' => $r[1]]) : erro($r[1]);
    }
    case 'git_atualizar': {
        $r = git_atualizar($n);
        $r[0] ? resposta(['ok' => true, 'msg' => $r[1]]) : erro($r[1]);
    }
    case 'webhook_gerar': {
        $d = deploys(); if (empty($d[$n]['url'])) erro('Importe um repositório antes de ativar o deploy automático.');
        if (($entrada['desativar'] ?? false) === true) {
            github_apagar_webhook($d[$n]);
            atualizar_deploys(function (array $d) use ($n) { if (isset($d[$n])) { $d[$n]['webhook'] = null; $d[$n]['hook_id'] = null; $d[$n]['hook_msg'] = null; } return $d; });
            resposta(['ok' => true, 'msg' => 'Deploy automático desativado.']);
        }
        $seg = bin2hex(random_bytes(20));
        [$id, $msg] = github_criar_webhook($n, $d[$n], $seg);
        atualizar_deploys(function (array $d) use ($n, $seg, $id, $msg) { if (isset($d[$n])) { $d[$n]['webhook'] = $seg; $d[$n]['hook_id'] = $id; $d[$n]['hook_msg'] = $msg; } return $d; });
        resposta(['ok' => true, 'url' => URL_EXTERNA . '/api?a=hook&site=' . $n, 'segredo' => $seg, 'github' => $id !== null, 'msg' => $msg]);
    }
    case 'url_importar': {
        $url = trim((string)($entrada['url'] ?? ''));
        $p = parse_url($url);
        $tmp = DATA . '/tmp/url-' . bin2hex(random_bytes(4));
        [$ok, $msgErro] = baixar_url_segura($url, $tmp);   // confere o endereço ANTES de conectar, em cada redirecionamento
        if (!$ok) erro($msgErro);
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

// Webhook (GitHub/GitLab "push"): sem login. Aceita, nesta ordem:
//  - GitHub: assinatura X-Hub-Signature-256 (HMAC-SHA256 do corpo com o segredo do site), o jeito recomendado;
//  - GitLab: cabeçalho X-Gitlab-Token igual ao segredo;
//  - link antigo com &token=SEGREDO (webhooks já cadastrados continuam funcionando).
// Responde na hora (o GitHub espera no máximo 10 s) e publica em segundo plano.
function rota_webhook(): never {
    $n = (string)($_GET['site'] ?? '');
    $d = nome_valido($n) ? (deploys()[$n] ?? null) : null;
    $seg = (string)($d['webhook'] ?? ''); $corpo = (string)file_get_contents('php://input');
    $assin = (string)($_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? ''); $glTok = (string)($_SERVER['HTTP_X_GITLAB_TOKEN'] ?? ''); $urlTok = (string)($_GET['token'] ?? '');
    $ok = $seg !== '' && (($assin !== '' && hash_equals('sha256=' . hash_hmac('sha256', $corpo, $seg), $assin))
        || ($glTok !== '' && hash_equals($seg, $glTok)) || ($urlTok !== '' && hash_equals($seg, $urlTok)));
    if (!$ok) { usleep(500000); erro('não autorizado', 403); }

    $evento = strtolower((string)($_SERVER['HTTP_X_GITHUB_EVENT'] ?? $_SERVER['HTTP_X_GITLAB_EVENT'] ?? ''));
    if ($evento === 'ping') resposta(['ok' => true, 'msg' => 'pong: webhook ligado ao site ' . $n]);
    if ($evento !== '' && !in_array($evento, ['push', 'push hook'], true)) resposta(['ok' => true, 'msg' => "ignorado: evento \"$evento\" (só push publica)"]);
    $j = json_decode($corpo, true);
    if (!is_array($j) && isset($_POST['payload'])) $j = json_decode((string)$_POST['payload'], true); // GitHub com tipo x-www-form-urlencoded
    $j = is_array($j) ? $j : [];
    $ref = (string)($j['ref'] ?? '');
    if ($ref !== '' && $ref !== 'refs/heads/' . $d['branch']) resposta(['ok' => true, 'msg' => "ignorado: push em $ref; este site publica a branch {$d['branch']}"]);
    $sha = (string)($j['after'] ?? $j['checkout_sha'] ?? '');
    if ($sha !== '' && $sha === ($d['sha'] ?? '')) resposta(['ok' => true, 'msg' => 'esse commit já está no ar']);
    if (preg_match('/^0{40}$/', $sha)) resposta(['ok' => true, 'msg' => 'ignorado: a branch foi apagada']);
    // a mesma entrega chegando duas vezes (reenvio, proxy repetindo) publica uma vez só
    $id = (string)($_SERVER['HTTP_X_GITHUB_DELIVERY'] ?? $_SERVER['HTTP_X_GITLAB_EVENT_UUID'] ?? '');
    if ($id !== '') {
        $repetida = false;   // "já vi?" e "anotar" numa tacada só, com trava: duas entregas simultâneas liam as duas "ainda não vi" e publicavam as duas
        atualizar_json(DATA . '/hook-entregas.json', function (array $vistos) use ($id, &$repetida) {
            if (in_array($id, $vistos, true)) { $repetida = true; return $vistos; }
            array_unshift($vistos, $id); return array_slice($vistos, 0, 200);
        });
        if ($repetida) resposta(['ok' => true, 'msg' => 'entrega repetida, ignorada']);
    }
    rodar_solto('php ' . escapeshellarg(__DIR__ . '/index.php') . ' deploy ' . escapeshellarg($n));
    resposta(['ok' => true, 'msg' => "deploy de $n iniciado" . ($sha !== '' ? ' (' . substr($sha, 0, 7) . ')' : '')]);
}

// Conferência periódica (o vigia chama a cada ~10 min): para cada site com deploy automático, pergunta ao GitHub qual é o
// último commit da branch (git ls-remote, poucos KB) e publica se for diferente do que está no ar. Garante que o site
// chega na versão certa mesmo quando o webhook se perdeu (celular desligado, túnel caído, rede bloqueando).
function conferir_repos(): array {
    $feitos = [];
    foreach (deploys() as $n => $d) {
        if (empty($d['webhook']) || empty($d['url']) || !nome_valido((string)$n) || !is_dir(DEPLOYS . "/$n/.git")) continue;
        if (empty($d['sha'])) { // site publicado antes desta versão: descobre o commit local
            [, $s] = rodar_args(['git', '-C', DEPLOYS . "/$n", 'rev-parse', 'HEAD'], 10);
            if (preg_match('/^[0-9a-f]{40}$/', trim($s))) { $sha = trim($s); atualizar_deploys(function (array $t) use ($n, $sha) { if (isset($t[$n])) $t[$n]['sha'] = $sha; return $t; }); $d['sha'] = $sha; }
        }
        [$c, $o] = rodar_args(['git', ...auth_git($d['url'], token_deploy($d)), 'ls-remote', $d['url'], 'refs/heads/' . $d['branch']], 40);
        if ($c !== 0 || !preg_match('/^([0-9a-f]{40})\s/', $o, $m)) { $feitos[$n] = 'sem resposta do repositório'; continue; }
        if ($m[1] === ($d['sha'] ?? '')) { $feitos[$n] = 'em dia'; continue; }
        if ($m[1] === ($d['falhou_sha'] ?? '')) { $feitos[$n] = 'último commit falhou ao publicar; esperando um push novo'; continue; }
        $r = git_atualizar((string)$n);
        $feitos[$n] = ($r[0] ? 'publicado: ' : 'falhou: ') . $r[1];
    }
    $e = ler_json(DATA . '/repos-conferidos.json', []); $e['t'] = date('c'); $e['sites'] = $feitos; gravar_json(DATA . '/repos-conferidos.json', $e);
    return $feitos;
}
