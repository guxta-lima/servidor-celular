<?php
// Endereço próprio para cada site — https://NOME.SEUDOMINIO, na RAIZ —, criado sozinho pela API do Cloudflare:
// uma rota no túnel deste aparelho (NOME.dominio → nginx do site) e o registro de DNS que aponta para o túnel.
// Na raiz funciona qualquer tipo de projeto (Spring, React com rotas, Next…); numa subpasta do painel (/NOME/), os apps
// que usam caminhos fixos ("/login", "/api") quebram com 404.
// Precisa: o túnel do Cloudflare ligado (CF_TOKEN) e uma chave de API (CF_API_TOKEN) com
//   Conta · Cloudflare Tunnel · Editar   e   Zona · DNS · Editar  (ver docs/ACESSO.md).
declare(strict_types=1);

const CF_API = 'https://api.cloudflare.com/client/v4';

/** Chamada à API. Devolve [status HTTP, JSON]. $objetos: decodifica como objetos (preserva {} vazios ao reenviar). */
function cf_api(string $metodo, string $caminho, $corpo = null, ?string $chave = null, bool $objetos = false): array {
    $chave ??= (string)(env_ler(ENV_TUNEL)['CF_API_TOKEN'] ?? '');
    $ctx = stream_context_create(['http' => ['method' => $metodo, 'ignore_errors' => true, 'timeout' => 25,
        'header' => "Authorization: Bearer $chave\r\nContent-Type: application/json\r\nUser-Agent: servidor-celular\r\n",
        'content' => $corpo !== null ? json_encode($corpo, JSON_UNESCAPED_SLASHES) : '']]);
    $r = @file_get_contents((getenv('CF_API_BASE') ?: CF_API) . $caminho, false, $ctx);   // CF_API_BASE: só os testes trocam
    $st = preg_match('#^HTTP/\S+ (\d+)#', $http_response_header[0] ?? '', $m) ? (int)$m[1] : 0;
    return [$st, json_decode((string)$r, !$objetos) ?: ($objetos ? new stdClass() : [])];
}
function cf_erro($j): string {
    $j = (array)json_decode((string)json_encode($j), true);
    $e = $j['errors'][0] ?? [];
    return trim(($e['message'] ?? 'sem resposta do Cloudflare (sem internet?)') . (isset($e['code']) ? " (código {$e['code']})" : ''));
}

/** Conta e túnel saem do próprio token do túnel (base64 de {"a": conta, "t": túnel, "s": segredo}). */
function cf_tunel(): ?array {
    $tok = (string)(env_ler(ENV_TUNEL)['CF_TOKEN'] ?? ''); if ($tok === '') return null;
    $j = json_decode((string)base64_decode($tok, true), true);
    return is_array($j) && !empty($j['a']) && !empty($j['t']) ? ['conta' => (string)$j['a'], 'tunel' => (string)$j['t']] : null;
}
/** Endereço do painel deste aparelho pelo Cloudflare (ex.: tablet.guxtalabs.com.br). */
function cf_dominio_aparelho(): string { return (string)(env_ler(ENV_TUNEL)['CF_DOMINIO'] ?? '') ?: (DOMINIO !== 'localhost' ? DOMINIO : ''); }
/** Rótulo curto do aparelho para desempatar nomes (ex.: "tablet" de tablet.guxtalabs.com.br). */
function cf_rotulo(): string { return explode('.', cf_dominio_aparelho())[0] ?: 'celular'; }
function cf_ligado(): bool { return cf_tunel() !== null && (string)(env_ler(ENV_TUNEL)['CF_API_TOKEN'] ?? '') !== ''; }

/** Zona do Cloudflare que contém o domínio do aparelho (ex.: guxtalabs.com.br). Guardada em data/cloudflare.json. */
function cf_zona(?string $chave = null): ?array {
    $dom = cf_dominio_aparelho(); if ($dom === '') return null;
    $cache = ler_json(DATA . '/cloudflare.json', []);
    if ($chave === null && !empty($cache['zona_id']) && ($cache['dominio'] ?? '') === $dom) return $cache;
    $partes = explode('.', $dom);
    for ($i = 0; $i < count($partes) - 1; $i++) {
        $cand = implode('.', array_slice($partes, $i));
        [$st, $j] = cf_api('GET', '/zones?name=' . rawurlencode($cand), null, $chave);
        if ($st === 200 && !empty($j['result'][0]['id'])) {
            $z = ['dominio' => $dom, 'zona' => $cand, 'zona_id' => (string)$j['result'][0]['id']];
            if ($chave === null) gravar_json(DATA . '/cloudflare.json', $z);
            return $z;
        }
    }
    return null;
}

/** Confere uma chave nova antes de guardar: enxerga a zona do domínio e consegue ler as rotas do túnel. Devolve [ok, zona ou erro]. */
function cf_chave_testar(string $chave): array {
    $t = cf_tunel(); if (!$t) return [false, 'Ligue o túnel do Cloudflare antes (o painel lê a conta e o túnel do token dele).'];
    if (cf_dominio_aparelho() === '') return [false, 'Informe antes o endereço do painel pelo Cloudflare.'];
    $z = cf_zona($chave);
    if (!$z) return [false, 'A chave não enxerga o domínio ' . cf_dominio_aparelho() . '. Confira a permissão "Zona · DNS · Editar" para esse domínio.'];
    [$st, $j] = cf_api('GET', "/accounts/{$t['conta']}/cfd_tunnel/{$t['tunel']}/configurations", null, $chave);
    if ($st !== 200) return [false, 'A chave não consegue ler as rotas do túnel: ' . cf_erro($j) . '. Confira a permissão "Conta · Cloudflare Tunnel · Editar".'];
    return [true, $z['zona']];
}

/** Lê a configuração de rotas do túnel (como objetos, para reenviar sem estragar os {} vazios). */
function cf_rotas_ler(array $t): array {
    [$st, $j] = cf_api('GET', "/accounts/{$t['conta']}/cfd_tunnel/{$t['tunel']}/configurations", null, null, true);
    if ($st !== 200) return [null, 'Cloudflare (rotas do túnel): ' . cf_erro($j)];
    $cfg = $j->result->config ?? new stdClass(); if (!isset($cfg->ingress) || !is_array($cfg->ingress)) $cfg->ingress = [];
    return [$cfg, ''];
}
/** Troca a rota de $host (ou só a tira, com $servico null), mantendo o "pega-tudo" sem hostname no fim. */
function cf_rotas_gravar(array $t, object $cfg, string $host, ?string $servico): string {
    $com = []; $sem = [];
    foreach ($cfg->ingress as $r) { $h = $r->hostname ?? ''; if ($h === $host) continue; if ($h === '') $sem[] = $r; else $com[] = $r; }
    if ($servico !== null) $com[] = (object)['hostname' => $host, 'service' => $servico];
    $cfg->ingress = array_merge($com, $sem ?: [(object)['service' => 'http_status:404']]);
    [$st, $j] = cf_api('PUT', "/accounts/{$t['conta']}/cfd_tunnel/{$t['tunel']}/configurations", ['config' => $cfg]);
    return $st === 200 ? '' : 'Cloudflare (gravar rota): ' . cf_erro($j);
}

/** Cria (ou corrige) https://$host → nginx do site na porta $porta. Devolve [ok, url ou mensagem de erro]. */
function cf_host_publicar(string $host, int $porta): array {
    $t = cf_tunel(); if (!$t) return [false, 'O túnel do Cloudflare não está ligado neste aparelho.'];
    $z = cf_zona(); if (!$z) return [false, 'A chave do Cloudflare não enxerga o domínio deste aparelho.'];
    $alvo = $t['tunel'] . '.cfargotunnel.com';
    // DNS: nunca toma um nome que já aponta para outro lugar (outro aparelho, site da empresa, e-mail…)
    [$st, $j] = cf_api('GET', "/zones/{$z['zona_id']}/dns_records?name=" . rawurlencode($host));
    if ($st !== 200) return [false, 'Cloudflare (DNS): ' . cf_erro($j)];
    $reg = $j['result'][0] ?? null;
    if ($reg && !(strtoupper((string)$reg['type']) === 'CNAME' && strtolower((string)$reg['content']) === $alvo)) return [false, "já usado: $host aponta para outra coisa no Cloudflare"];
    [$cfg, $err] = cf_rotas_ler($t); if (!$cfg) return [false, $err];
    if ($err = cf_rotas_gravar($t, $cfg, $host, "http://localhost:$porta")) return [false, $err];
    if (!$reg) {
        [$st, $j] = cf_api('POST', "/zones/{$z['zona_id']}/dns_records", ['type' => 'CNAME', 'name' => $host, 'content' => $alvo, 'proxied' => true, 'ttl' => 1,
                                                                        'comment' => 'servidor-celular: site publicado pelo painel']);
        if ($st !== 200) return [false, 'Cloudflare (criar DNS): ' . cf_erro($j)];
    }
    return [true, "https://$host/"];
}
/** Tira a rota de $host deste túnel e o DNS (só se o DNS aponta para este túnel). */
function cf_host_remover(string $host): void {
    $t = cf_tunel(); $z = cf_zona(); if (!$t || !$z || !cf_ligado()) return;
    [$cfg] = cf_rotas_ler($t); if ($cfg) cf_rotas_gravar($t, $cfg, $host, null);
    [$st, $j] = cf_api('GET', "/zones/{$z['zona_id']}/dns_records?name=" . rawurlencode($host));
    $reg = $st === 200 ? ($j['result'][0] ?? null) : null;
    if ($reg && strtolower((string)$reg['content']) === $t['tunel'] . '.cfargotunnel.com') cf_api('DELETE', "/zones/{$z['zona_id']}/dns_records/{$reg['id']}");
}

/** Endereço próprio para o site $n: tenta NOME.dominio e, se já for de outra coisa, NOME-aparelho.dominio. Devolve [host|null, aviso]. */
function cf_host_para_site(string $n, string $nome): array {
    $z = cf_zona(); $porta = (int)(listar_confs()[$n]['porta'] ?? 0);
    if (!$z || !$porta) return [null, 'sem zona do Cloudflare ou sem porta do site'];
    $aviso = '';
    foreach (array_unique([$nome, $nome . '-' . cf_rotulo()]) as $cand) {
        $host = "$cand.{$z['zona']}";
        [$ok, $r] = cf_host_publicar($host, $porta);
        if ($ok) return [$host, $aviso];
        $aviso = $r; if (!str_starts_with($r, 'já usado')) break;
    }
    return [null, $aviso];
}

/** Endereço próprio (Cloudflare) do site, se já tem. Fica em data/sites.json. */
function site_host(string $n): ?string { return ler_json(DATA . '/sites.json')[$n]['host'] ?? null; }
function site_host_gravar(string $n, ?string $host): void {
    atualizar_json(DATA . '/sites.json', function (array $m) use ($n, $host) { if (isset($m[$n])) { if ($host) $m[$n]['host'] = $host; else unset($m[$n]['host']); } return $m; });
}

/**
 * Pede a página inicial como um visitante pediria (pelo nginx, na $porta, com o nome $host) e segue os redirecionamentos.
 * $prefixo: o caminho onde o site mora ('' = raiz de um endereço próprio; '/NOME/' = dentro do painel). Um redirecionamento
 * para OUTRO endereço, ou para fora do prefixo, é o que gera o "404 do nginx": aparece aqui como 'fora'.
 * Devolve ['codigo' => HTTP final, 'onde' => para onde o visitante vai parar, 'fora' => bool, 'ok' => bool].
 */
function conferir_visitante(int $porta, string $host, string $inicio = '/', string $prefixo = ''): array {
    $caminho = $inicio; $codigo = 0;
    for ($i = 0; $i < 8; $i++) {
        $ctx = stream_context_create(['http' => ['method' => 'GET', 'ignore_errors' => true, 'timeout' => 15, 'follow_location' => 0,
            'header' => "Host: $host\r\nX-Forwarded-Proto: https\r\nUser-Agent: servidor-celular (conferindo)\r\n"]]);
        @file_get_contents("http://127.0.0.1:$porta$caminho", false, $ctx);
        $codigo = preg_match('#^HTTP/\S+ (\d+)#', $http_response_header[0] ?? '', $m) ? (int)$m[1] : 0;
        if ($codigo < 300 || $codigo >= 400) break;
        $loc = ''; foreach ($http_response_header ?? [] as $h) if (stripos($h, 'Location:') === 0) $loc = trim(substr($h, 9));
        $u = parse_url($loc) ?: [];
        if (!empty($u['host']) && strcasecmp($u['host'], $host) !== 0 && !in_array($u['host'], ['127.0.0.1', 'localhost'], true))
            return ['codigo' => $codigo, 'onde' => $loc, 'fora' => true, 'ok' => false];
        if (!empty($u['host']) && in_array($u['host'], ['127.0.0.1', 'localhost'], true) && strcasecmp($host, $u['host']) !== 0)
            return ['codigo' => $codigo, 'onde' => $loc, 'fora' => true, 'ok' => false];   // app que redireciona para "127.0.0.1": não sabe o próprio endereço
        $novo = ($u['path'] ?? '/') . (isset($u['query']) ? '?' . $u['query'] : '');
        if (!str_starts_with($novo, '/')) $novo = rtrim(dirname($caminho), '/') . '/' . $novo;
        if ($prefixo !== '' && !str_starts_with($novo, $prefixo)) return ['codigo' => $codigo, 'onde' => $novo, 'fora' => true, 'ok' => false];
        $caminho = $novo;
    }
    return ['codigo' => $codigo, 'onde' => $caminho, 'fora' => false, 'ok' => $codigo >= 200 && $codigo < 300 || in_array($codigo, [401, 403], true) && $caminho !== $inicio];
}
/** O que o visitante vê no endereço do site (próprio, se tiver; senão, o do painel). Devolve o resultado de conferir_visitante + 'estado'. */
function site_verificar(string $n): array {
    $porta = (int)(listar_confs()[$n]['porta'] ?? 0); if (!$porta) return ['codigo' => 0, 'ok' => false, 'estado' => 'sem_site', 'msg' => 'Site não encontrado.'];
    $host = site_host($n);
    if ($host) $r = conferir_visitante($porta, $host);
    else {
        $slug = null; foreach (publicos() as $sl => $p) if (($p['site'] ?? '') === $n) { $slug = (string)$sl; break; }
        $dom = DOMINIO !== 'localhost' ? DOMINIO : 'localhost';
        $r = $slug ? conferir_visitante(PAINEL_PORTA, $dom, "/$slug/", "/$slug/") : conferir_visitante($porta, 'localhost');
    }
    $java = is_file(HOME_DIR . "/sites/$n/java.env");
    $r['java'] = $java; $r['host'] = $host;
    if ($r['ok']) { $r['estado'] = 'no_ar'; $r['msg'] = 'O site abre.'; return $r; }
    if ($r['fora']) {
        $r['estado'] = 'fora';
        $r['msg'] = 'O app redireciona para ' . $r['onde'] . ', fora do endereço onde está publicado. ' . ($host ? 'Veja o registro do app.' : 'Ele foi feito para abrir na raiz de um endereço próprio: configure a chave do Cloudflare em Acesso.');
        return $r;
    }
    if ($java && in_array($r['codigo'], [0, 502, 503, 504], true)) { $r['estado'] = 'iniciando'; $r['msg'] = 'O app Java ainda está iniciando (1 a 2 minutos).'; return $r; }
    $r['estado'] = 'erro';
    $r['msg'] = $r['codigo'] === 404 ? 'O site respondeu "404 Não encontrado" na página inicial: o projeto não tem uma página inicial (index.html) na pasta publicada, ou o app não conhece este caminho.'
        : ($r['codigo'] >= 500 ? "O app respondeu erro {$r['codigo']}. Veja o registro dele." : "O site respondeu {$r['codigo']}.");
    return $r;
}

/** Rotas: cf_estado, cf_chave (admin), cf_site_endereco, site_verificar. */
function rota_cf(string $acao, array $entrada, string $EU, string $PAPEL): never {
    switch ($acao) {
    case 'cf_estado': {
        $z = cf_ligado() ? cf_zona() : null;
        $hosts = []; foreach (ler_json(DATA . '/sites.json') as $n => $m) if (!empty($m['host'])) $hosts[$n] = $m['host'];
        resposta(['ok' => true, 'tunel' => cf_tunel() !== null, 'tem_chave' => (string)(env_ler(ENV_TUNEL)['CF_API_TOKEN'] ?? '') !== '',
                  'dominio' => cf_dominio_aparelho(), 'zona' => $z['zona'] ?? null, 'hosts' => $hosts]);
    }
    case 'cf_chave': {   // só admin (não está nas permissões dos outros papéis)
        $tok = trim((string)($entrada['chave'] ?? ''));
        if ($tok === '') { env_gravar(ENV_TUNEL, ['CF_API_TOKEN' => '']); @unlink(DATA . '/cloudflare.json'); registrar_acesso($EU, true, 'removeu a chave da API do Cloudflare'); resposta(['ok' => true, 'msg' => 'Chave removida.']); }
        if (!preg_match('/^[A-Za-z0-9_-]{30,80}$/', $tok)) erro('Isso não parece uma chave do Cloudflare (são só letras, números, "-" e "_"). Copie de novo.');
        [$ok, $r] = cf_chave_testar($tok); if (!$ok) erro($r);
        env_gravar(ENV_TUNEL, ['CF_API_TOKEN' => $tok]); @unlink(DATA . '/cloudflare.json');
        registrar_acesso($EU, true, 'configurou a chave da API do Cloudflare');
        resposta(['ok' => true, 'msg' => "Chave aceita: o painel agora cria o endereço de cada site em $r.", 'zona' => $r]);
    }
    case 'cf_site_endereco': {   // cria (ou corrige) o endereço próprio de um site que já existe
        $n = (string)($entrada['nome'] ?? ''); if (!isset(listar_confs()[$n])) erro('Site não encontrado.');
        if (!cf_ligado()) erro('Configure a chave do Cloudflare em Acesso primeiro.', 409);
        [$host, $aviso] = cf_host_para_site($n, $n); if (!$host) erro($aviso ?: 'Não consegui criar o endereço.');
        site_host_gravar($n, $host); registrar_acesso($EU, true, "criou o endereço $host para o site $n");
        resposta(['ok' => true, 'host' => $host, 'url' => "https://$host/"]);
    }
    case 'site_verificar': {
        $n = (string)($entrada['nome'] ?? $_GET['nome'] ?? ''); if (!nome_valido($n) || !isset(listar_confs()[$n])) erro('Site não encontrado.');
        resposta(['ok' => true] + site_verificar($n));
    }
    }
    erro('ação desconhecida', 404);
}
