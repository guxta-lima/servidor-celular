<?php
// Envio inteligente de sites (docs/ENVIO-INTELIGENTE.md): recebe pastas/arquivos em partes, descobre o que é o
// projeto, publica trocando a pasta de uma vez (guarda a versão anterior) e, se precisar, monta no celular.
declare(strict_types=1);

const ENVIOS = DATA . '/envios';
const VERSOES = DATA . '/versoes';
const ENVIO_PARTE = 8 * 1024 * 1024;          // o navegador manda cada arquivo em pedaços deste tamanho
const ENVIO_FOLGA = 500 * 1024 * 1024;        // sempre deixa isto livre no celular
const ENVIO_MAX_ARQUIVOS = 20000;
// Pastas que nunca vão para o site (e que o navegador nem envia)
const ENVIO_IGNORAR = ['node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', '__MACOSX', '.gradle', '.mvn/wrapper/dists', '.next/cache', '.cache', '.parcel-cache', '.turbo'];
// Arquivos que não podem ficar na pasta pública (ficariam abertos para qualquer um)
const ENVIO_SEGREDO = '/^(\.env(\..+)?|.*\.pem|.*\.key|id_(rsa|ed25519|ecdsa)(\.pub)?|\.htpasswd|\.npmrc|\.git-credentials)$/i';

final class FalhaEnvio extends RuntimeException {}
function falha(string $m): never { throw new FalhaEnvio($m); }

function envio_dir(string $id): string {
    if (!preg_match('/^[a-f0-9]{16}$/', $id)) falha('Envio inválido.');
    $d = ENVIOS . "/$id";
    if (!is_dir($d)) falha('Esse envio não existe mais (passou de 24 h ou foi cancelado). Envie de novo.');
    return $d;
}
function envio_info(string $id): array { return ler_json(envio_dir($id) . '/envio.json'); }
/** Depois de publicar, apaga os arquivos recebidos (fica só o estado e o registro, para a tela acompanhar). */
function envio_liberar(string $id): void { $d = ENVIOS . "/$id"; rm_rf("$d/conteudo", "$d/arq"); }
function envio_estado_gravar(string $id, array $mudar): void {
    $f = ENVIOS . "/$id/estado.json"; gravar_json($f, array_merge(ler_json($f), $mudar, ['quando' => date('c')]));
}
function envio_limpar_velhos(): void {
    foreach (glob(ENVIOS . '/*', GLOB_ONLYDIR) ?: [] as $d) {
        $e = ler_json("$d/estado.json");
        if (($e['fase'] ?? '') === 'montando' && filemtime("$d/estado.json") > time() - 3600) continue;
        if (filemtime($d) < time() - 86400) rm_rf($d);
    }
}
function ignorado(string $rel): bool {
    $rel = '/' . trim(str_replace('\\', '/', $rel), '/') . '/';
    foreach (ENVIO_IGNORAR as $i) if (str_contains($rel, "/$i/")) return true;
    return (bool)preg_match('#/(\.DS_Store|Thumbs\.db|desktop\.ini)/$#i', $rel);
}

// ---------------------------------------------------------------- detecção

/** Lista os arquivos (relativos a $base) até $prof níveis, pulando as pastas ignoradas. */
function listar_arvore(string $base, int $prof = 8): array {
    $r = [];
    $it = new RecursiveIteratorIterator(new RecursiveCallbackFilterIterator(
        new RecursiveDirectoryIterator($base, FilesystemIterator::SKIP_DOTS),
        function ($f, $k, $it) use ($base) { $rel = substr($f->getPathname(), strlen($base) + 1); return !ignorado($rel) && !$f->isLink(); }),
        RecursiveIteratorIterator::SELF_FIRST);
    $it->setMaxDepth($prof);
    foreach ($it as $f) if ($f->isFile()) $r[substr($f->getPathname(), strlen($base) + 1)] = $f->getSize();
    return $r;
}
function jar_executavel(string $f): bool {
    $z = new ZipArchive(); if ($z->open($f) !== true) return false;
    $m = (string)$z->getFromName('META-INF/MANIFEST.MF'); $z->close();
    return (bool)preg_match('/^Main-Class:/mi', $m);
}
function tem_index(string $d): bool { return is_file("$d/index.html") || is_file("$d/index.php") || is_file("$d/index.htm"); }
function juntar_rel(string $a, string $b): string { return trim($a === '' ? $b : ($b === '' ? $a : "$a/$b"), '/'); }

/**
 * Descobre o que é o projeto em $base. Devolve: tipo (web|java), raiz (pasta a publicar, relativa a $base),
 * docroot (subpasta pública, ex.: public do Laravel), jar, montar (null ou ferramenta), rotulo, avisos, candidatos.
 */
function detectar(string $base): array {
    $av = [];
    // uma pasta só por fora (ex.: "meu-site/…" ou o zip com a pasta dentro): olha dentro dela
    $prefixo = '';
    for ($i = 0; $i < 4; $i++) {
        $itens = array_values(array_filter(scandir("$base/$prefixo") ?: [], fn($x) => !in_array($x, ['.', '..', '__MACOSX', '.DS_Store', 'Thumbs.db'], true)));
        if (count($itens) === 1 && is_dir("$base/" . juntar_rel($prefixo, $itens[0])) && !ignorado($itens[0])) $prefixo = juntar_rel($prefixo, $itens[0]); else break;
    }
    $raizAbs = rtrim("$base/$prefixo", '/');
    $arvore = listar_arvore($raizAbs);
    $total = array_sum($arvore); $n = count($arvore);
    // monta a resposta com os avisos acumulados até o momento em que é chamada
    $res = function (array $x) use (&$av, $prefixo, $n, $total): array {
        return $x + ['tipo' => 'web', 'raiz' => $prefixo, 'docroot' => '', 'jar' => null, 'montar' => null, 'indice' => null,
                     'avisos' => $av, 'arquivos' => $n, 'bytes' => $total, 'candidatos' => []];
    };

    // 1. .jar/.war executável pronto
    $jars = [];
    foreach ($arvore as $rel => $tam) {
        if (!preg_match('/\.(jar|war)$/i', $rel) || substr_count($rel, '/') > 3) continue;
        $nome = basename($rel);
        if (preg_match('/(-plain|-sources|-javadoc|-tests)\.(jar|war)$|^original-/i', $nome)) continue;
        if (preg_match('#(^|/)(\.mvn|gradle/wrapper|lib|WEB-INF|node_modules)/#', $rel)) continue;   // bibliotecas, não o app
        if (jar_executavel("$raizAbs/$rel")) $jars[$rel] = $tam;
    }
    if ($jars) {
        uksort($jars, fn($a, $b) => [substr_count($a, '/'), -$jars[$a]] <=> [substr_count($b, '/'), -$jars[$b]]);
        $jar = array_key_first($jars);
        return $res(['tipo' => 'java', 'jar' => juntar_rel($prefixo, $jar), 'rotulo' => 'App Java / Spring Boot (' . basename($jar) . ')',
                     'candidatos' => array_map(fn($j) => juntar_rel($prefixo, $j), array_keys($jars)), 'bytes' => $jars[$jar], 'arquivos' => 1]);
    }
    // 2. código-fonte Java sem o .jar
    if (is_file("$raizAbs/pom.xml") || is_file("$raizAbs/build.gradle") || is_file("$raizAbs/build.gradle.kts")) {
        $mvn = is_file("$raizAbs/pom.xml");
        $wrapper = $mvn ? (is_file("$raizAbs/mvnw") ? 'mvnw' : null) : (is_file("$raizAbs/gradlew") ? 'gradlew' : null);
        if (!$wrapper) $av[] = 'Projeto Java sem o .jar pronto e sem ' . ($mvn ? 'o mvnw' : 'o gradlew') . ': gere o .jar no PC ('
            . ($mvn ? '"mvn package"' : '"gradle bootJar"') . ') e envie a pasta de novo (ou só o arquivo de target/ ou build/libs/).';
        return $res(['tipo' => 'java', 'montar' => $wrapper, 'rotulo' => 'Código-fonte Java (' . ($mvn ? 'Maven' : 'Gradle') . ')' . ($wrapper ? ' — precisa montar' : ''),
                     'sem_saida' => !$wrapper]);
    }
    // 3. projeto Node (React, Vue, Vite, Angular, Svelte…): usa a pasta pronta ou monta
    if (is_file("$raizAbs/package.json")) {
        $pkg = json_decode((string)file_get_contents("$raizAbs/package.json"), true) ?: [];
        $deps = array_keys(($pkg['dependencies'] ?? []) + ($pkg['devDependencies'] ?? []));
        $fw = 'Node';
        foreach (['next' => 'Next.js', '@angular/core' => 'Angular', 'nuxt' => 'Nuxt', '@sveltejs/kit' => 'SvelteKit', 'svelte' => 'Svelte',
                  'vue' => 'Vue', 'react' => 'React', 'astro' => 'Astro', 'vite' => 'Vite'] as $d => $nome) if (in_array($d, $deps, true)) { $fw = $nome; break; }
        $prontas = [];
        foreach (['dist', 'build', 'out', '.output/public', '_site', 'www'] as $p) {
            if (tem_index("$raizAbs/$p")) $prontas[] = $p;
            elseif (is_dir("$raizAbs/$p")) foreach (glob("$raizAbs/$p/*/index.html") ?: [] as $f) $prontas[] = substr(dirname($f), strlen($raizAbs) + 1); // Angular: dist/app/browser
        }
        if (!$prontas) foreach (glob("$raizAbs/dist/*/browser/index.html") ?: [] as $f) $prontas[] = substr(dirname($f), strlen($raizAbs) + 1);
        if ($prontas) return $res(['raiz' => juntar_rel($prefixo, $prontas[0]), 'rotulo' => "$fw — pasta pronta ({$prontas[0]})",
                                   'candidatos' => array_map(fn($p) => juntar_rel($prefixo, $p), $prontas),
                                   'arquivos' => count(listar_arvore("$raizAbs/{$prontas[0]}")), 'bytes' => array_sum(listar_arvore("$raizAbs/{$prontas[0]}"))]);
        if (!empty($pkg['scripts']['build'])) {
            if ($fw === 'Next.js') $av[] = 'Next.js só vira site estático com output: "export" no next.config (gera a pasta out/).';
            return $res(['montar' => 'npm', 'rotulo' => "$fw — código-fonte, precisa montar (npm run build)"]);
        }
        if (is_file("$raizAbs/public/index.html")) return $res(['raiz' => juntar_rel($prefixo, 'public'), 'rotulo' => "$fw — pasta public"]);
    }
    // 4. PHP com a pasta pública separada (Laravel, Symfony, Slim…)
    if (is_file("$raizAbs/public/index.php") && !is_file("$raizAbs/index.php")) {
        if (is_file("$raizAbs/composer.json") && !is_dir("$raizAbs/vendor"))
            $av[] = 'Falta a pasta vendor/: rode "composer install --no-dev" no PC e envie de novo (o celular não tem o composer).';
        $fw = is_file("$raizAbs/artisan") ? 'Laravel' : (is_file("$raizAbs/bin/console") ? 'Symfony' : 'PHP');
        return $res(['docroot' => 'public', 'rotulo' => "$fw — raiz do site em public/"]);
    }
    // 5. index na raiz
    if (tem_index($raizAbs)) {
        $php = is_file("$raizAbs/index.php") || (bool)array_filter(array_keys($arvore), fn($r) => str_ends_with($r, '.php'));
        if (is_file("$raizAbs/composer.json") && !is_dir("$raizAbs/vendor")) $av[] = 'Tem composer.json e falta a pasta vendor/: rode "composer install --no-dev" no PC.';
        return $res(['rotulo' => $php ? 'Site PHP' : 'Site estático (HTML, CSS, JS)']);
    }
    // 6. um .html só, com outro nome: vira a página inicial
    $htmls = array_values(array_filter(array_keys($arvore), fn($r) => !str_contains($r, '/') && preg_match('/\.html?$/i', $r)));
    $phps = array_values(array_filter(array_keys($arvore), fn($r) => !str_contains($r, '/') && preg_match('/\.php$/i', $r)));
    if (count($htmls) === 1 && !$phps) return $res(['indice' => $htmls[0], 'rotulo' => "Página {$htmls[0]} (vira a página inicial)"]);
    if (count($phps) === 1 && !$htmls) return $res(['indice' => $phps[0], 'rotulo' => "Script {$phps[0]} (vira a página inicial)"]);
    // 7. a pasta mais rasa com um index
    $cands = [];
    foreach ($arvore as $rel => $_) if (preg_match('#(^|/)index\.(html?|php)$#i', $rel) && substr_count($rel, '/') <= 3) $cands[dirname($rel)] = substr_count($rel, '/');
    if ($cands) {
        asort($cands); $d = array_key_first($cands);
        return $res(['raiz' => juntar_rel($prefixo, $d), 'rotulo' => "Site na pasta $d", 'candidatos' => array_map(fn($x) => juntar_rel($prefixo, $x), array_keys($cands))]);
    }
    $av[] = 'Não achei uma página inicial (index.html ou index.php). Os arquivos vão para o site mesmo assim; abra pelo nome (ex.: /arquivo.pdf).';
    return $res(['rotulo' => 'Arquivos soltos (sem página inicial)']);
}

/** Avisos sobre o que vai ser publicado: segredos (ficam de fora), arquivos grandes. */
function avisos_publicacao(string $origem): array {
    $av = []; $seg = []; $grandes = [];
    foreach (listar_arvore($origem, 12) as $rel => $tam) {
        if (preg_match(ENVIO_SEGREDO, basename($rel))) $seg[] = $rel;
        if ($tam > 100 * 1024 * 1024) $grandes[] = basename($rel) . ' (' . round($tam / 1048576) . ' MB)';
    }
    if ($seg) $av[] = 'Ficam de fora por segurança (abririam para qualquer um): ' . implode(', ', array_slice($seg, 0, 5)) . (count($seg) > 5 ? '…' : '') . '.';
    if ($grandes) $av[] = 'Arquivos grandes: ' . implode(', ', array_slice($grandes, 0, 3)) . '. Cada visita que baixar isso passa pelo celular.';
    return $av;
}

// ---------------------------------------------------------------- nginx e tipo do site

function porta_site(string $n): int { $c = listar_confs()[$n] ?? null; if (!$c) falha('Site não encontrado.'); return (int)$c['porta']; }
function site_java(string $n): bool { return is_file(HOME_DIR . "/sites/$n/java.env"); }
function docroot_site(string $n): string { return trim((string)@file_get_contents(HOME_DIR . "/sites/$n/.raiz-web")); }

/** Configuração de site web (estático + PHP), igual à do novo-site, com a raiz pública opcional (ex.: public/). */
function escrever_conf_web(string $n, int $porta, string $docroot = ''): void {
    if ($docroot !== '' && !preg_match('#^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$#', $docroot)) falha('Pasta pública inválida.');
    $root = HOME_DIR . "/sites/$n" . ($docroot !== '' ? "/$docroot" : '');
    $sock = trim((string)@file_get_contents(HOME_DIR . '/.php-fpm-sock')) ?: PHP_SOCK;
    $tentar = $docroot !== '' ? '$uri $uri/ /index.php?$query_string' : '$uri $uri/ =404';
    file_put_contents(SITES_CONF . "/$n.conf", <<<NGX
server {
    listen $porta;
    include {$GLOBALS['INC_SRV']};
    root $root;
    index index.php index.html index.htm;
    client_max_body_size 64m;
    location / { try_files $tentar; }
    location ~* \.(css|js|mjs|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|map)\$ { expires 1h; try_files \$uri =404; }
    location ~ \.php\$ {
        try_files \$uri =404;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME \$document_root\$fastcgi_script_name;
        fastcgi_pass unix:$sock;
    }
    location ~ /\.(?!well-known) { deny all; }
}

NGX);
}
function aplicar_nginx(): void { escrever_conf_painel(); [$ok, $log] = recarregar_nginx(); if (!$ok) falha('O nginx recusou a configuração: ' . $log); }

/** Deixa o site como app Java (java.env + configuração), sem mexer no app.jar. */
function tornar_java(string $n, string $xmx = '200m'): void {
    $d = HOME_DIR . "/sites/$n"; $porta = porta_site($n);
    if (!is_file(PREFIX . '/bin/java')) falha('O Java não está instalado no celular.');
    $xmx = in_array($xmx, ['128m', '200m', '256m', '384m'], true) ? $xmx : '200m';
    if (!is_file("$d/java.env")) file_put_contents("$d/java.env", 'PORTA_APP=' . ($porta + 1000) . "\nXMX=$xmx\nJAVA_OPTS_EXTRA=\"\"\n");
    $env = @parse_ini_file("$d/java.env") ?: [];
    escrever_conf_java($n, $porta, (int)($env['PORTA_APP'] ?? $porta + 1000));
}

// ---------------------------------------------------------------- versões (para voltar)

function versao_dir(string $n): string { @mkdir(VERSOES . "/$n", 0700, true); return VERSOES . "/$n"; }
function com_trava(string $n, callable $f) {
    @mkdir(VERSOES, 0700, true);
    $h = fopen(VERSOES . "/$n.lock", 'c'); if (!flock($h, LOCK_EX | LOCK_NB)) falha('Já tem uma publicação em andamento neste site. Espere terminar.');
    try { return $f(); } finally { flock($h, LOCK_UN); fclose($h); }
}

/** Troca a pasta do site pela nova (instantâneo) e guarda a atual como "anterior". */
function trocar_pasta(string $n, string $nova, string $por): void {
    $site = HOME_DIR . "/sites/$n"; $v = versao_dir($n);
    if (site_java($n)) rodar_args(['java-app', 'stop', $n], 40);
    rm_rf("$v/anterior");
    if (!@rename($site, "$v/anterior")) falha('Não consegui guardar a versão atual.');
    if (!@rename($nova, $site)) { @rename("$v/anterior", $site); falha('Não consegui colocar a versão nova no lugar.'); }
    gravar_json("$v/info.json", ['tipo' => 'pasta', 'quando' => date('c'), 'por' => $por]);
}

/** Depois de trocar a pasta (ou voltar), acerta o nginx e o app Java conforme o que ficou no site. */
function acertar_site(string $n): void {
    if (site_java($n)) { tornar_java($n); aplicar_nginx(); if (is_file(HOME_DIR . "/sites/$n/app.jar")) rodar_solto('java-app start ' . escapeshellarg($n)); }
    else { escrever_conf_web($n, porta_site($n), docroot_site($n)); aplicar_nginx(); }
}

// ---------------------------------------------------------------- publicar

function publicar_web(string $n, string $origem, array $an, bool $apagarResto, string $por): string {
    $site = HOME_DIR . "/sites/$n";
    $excluir = ['--exclude=.git', '--exclude=node_modules', '--exclude=.DS_Store', '--exclude=__MACOSX', '--exclude=Thumbs.db'];
    foreach (['.env', '.env.*', '*.pem', '*.key', 'id_rsa*', 'id_ed25519*', 'id_ecdsa*', '.htpasswd', '.npmrc', '.git-credentials'] as $s)
        if ($an['docroot'] === '') $excluir[] = '--exclude=' . $s;
    return com_trava($n, function () use ($n, $site, $origem, $an, $apagarResto, $por, $excluir) {
        if (!$apagarResto && !site_java($n)) {
            // juntar: acrescenta/substitui só o que veio, sem trocar a pasta (o resto do site fica como está)
            [$c, , $e] = rodar_args(['rsync', '-a', ...$excluir, "$origem/", "$site/"], 600);
            if ($c !== 0) falha('Falha ao copiar: ' . $e);
        } else {
            $nova = HOME_DIR . "/sites/.novo-$n";
            rm_rf($nova);
            [$c, , $e] = rodar_args(['rsync', '-a', ...$excluir, "$origem/", "$nova/"], 600);
            if ($c !== 0) { rm_rf($nova); falha('Falha ao copiar: ' . $e); }
            trocar_pasta($n, $nova, $por);
        }
        if ($an['indice'] && !tem_index($site)) copy("$site/{$an['indice']}", $site . '/index.' . (str_ends_with(strtolower($an['indice']), '.php') ? 'php' : 'html'));
        if ($an['docroot'] !== '') file_put_contents("$site/.raiz-web", $an['docroot']); else @unlink("$site/.raiz-web");
        acertar_site($n);
        return 'Site publicado.';
    });
}

function publicar_jar(string $n, string $jar, string $xmx, string $por, string $copiarBanco = ''): string {
    if (!jar_executavel($jar)) falha('Esse .jar não é executável (sem Main-Class). Gere com "mvn package" ou "gradle bootJar".');
    $proj = java_banco_projeto($jar);
    return com_trava($n, function () use ($n, $jar, $xmx, $por, $proj, $copiarBanco) {
        $site = HOME_DIR . "/sites/$n";
        if (!site_java($n)) {
            // era um site web: guarda o conteúdo como versão anterior e começa uma pasta de app Java
            $nova = HOME_DIR . "/sites/.novo-$n"; rm_rf($nova); mkdir($nova, 0755);
            trocar_pasta($n, $nova, $por);
            tornar_java($n, $xmx);
        }
        if (!copy($jar, "$site/app.jar.novo")) falha('Não consegui copiar o .jar.');
        // o app usa MySQL/MariaDB e o site ainda não tem banco: cria o banco do site e entrega ao app
        $banco = $proj['tipo'] === 'mysql' ? garantir_banco_java($n, $copiarBanco) : '';
        // banco do painel ainda vazio e o app espera as tabelas prontas (ddl-auto=validate): liga a criação automática
        $tab = $proj['tipo'] === 'mysql' ? java_tabelas_automaticas($n, $proj) : '';
        if ($tab) $banco = $banco ? "$banco; $tab" : $tab;
        // o app fica atrás do nginx, em /NOME/ ou /s/NOME/: sem isto o Spring ignora o prefixo e o domínio vindos do nginx e
        // redireciona para "http://127.0.0.1/login" (quebra o login e qualquer redirecionamento)
        if (!str_contains((string)(java_env_ler($n)['JAVA_OPTS_EXTRA'] ?? ''), 'forward-headers-strategy'))
            java_env_acrescentar($n, '-Dserver.forward-headers-strategy=framework');
        @unlink("$site/.nao-sobe");
        if (is_file("$site/app.jar")) gravar_json(versao_dir($n) . '/info.json', ['tipo' => 'jar', 'quando' => date('c'), 'por' => $por]);
        aplicar_nginx();
        rodar_solto('java-app stop ' . escapeshellarg($n) . ' ; [ -f ' . escapeshellarg("$site/app.jar") . ' ] && mv -f ' . escapeshellarg("$site/app.jar") . ' ' . escapeshellarg("$site/app.jar.anterior")
            . ' ; mv -f ' . escapeshellarg("$site/app.jar.novo") . ' ' . escapeshellarg("$site/app.jar") . ' && java-app start ' . escapeshellarg($n));
        return 'App Java publicado' . ($banco ? " ($banco)" : '') . '. Ele está iniciando: 1 a 2 minutos para ficar no ar.';
    });
}

function voltar_versao(string $n, string $por): string {
    $v = VERSOES . "/$n"; $info = ler_json("$v/info.json"); $site = HOME_DIR . "/sites/$n";
    return com_trava($n, function () use ($n, $v, $info, $site, $por) {
        if (($info['tipo'] ?? '') === 'jar' && site_java($n) && is_file("$site/app.jar.anterior")) {
            rodar_args(['java-app', 'stop', $n], 40);
            rename("$site/app.jar", "$site/app.jar.troca"); rename("$site/app.jar.anterior", "$site/app.jar"); rename("$site/app.jar.troca", "$site/app.jar.anterior");
            rodar_solto('java-app start ' . escapeshellarg($n));
            gravar_json("$v/info.json", ['tipo' => 'jar', 'quando' => date('c'), 'por' => $por]);
            return 'Voltou para o .jar anterior. O app está reiniciando.';
        }
        if (!is_dir("$v/anterior")) falha('Não há versão anterior guardada deste site.');
        if (site_java($n)) rodar_args(['java-app', 'stop', $n], 40);
        $tmp = HOME_DIR . "/sites/.troca-$n";
        rm_rf($tmp);
        if (!rename($site, $tmp) || !rename("$v/anterior", $site) || !rename($tmp, "$v/anterior")) falha('Não consegui trocar as versões.');
        gravar_json("$v/info.json", ['tipo' => 'pasta', 'quando' => date('c'), 'por' => $por]);
        acertar_site($n);
        return 'Voltou para a versão anterior (e a que estava no ar ficou guardada: dá para voltar de novo).';
    });
}

/** Cria o site (mesmo caminho do "novo site" do painel) e devolve o nome. */
function criar_site_envio(string $n, string $desc, string $por): string {
    $n = strtolower(trim($n));
    if (!nome_valido($n)) falha('Nome inválido: use 2 a 30 letras minúsculas, números ou hífen.');
    if (isset(listar_confs()[$n])) falha('Já existe um site com esse nome.');
    $porta = proxima_porta();
    [$c, $o, $e] = rodar_args(['novo-site', $n, (string)$porta], 60);
    if ($c !== 0) falha('Falha ao criar o site: ' . ($e ?: $o));
    atualizar_json(DATA . '/sites.json', function (array $meta) use ($n, $desc) { $meta[$n] = ['desc' => $desc, 'criado' => date('c'), 'cor' => null]; return $meta; });
    registrar_acesso($por, true, "criou o site $n (envio)");
    return $n;
}

// ---------------------------------------------------------------- publicar uma pasta (GitHub) pelo mesmo caminho do envio
/** Copia uma pasta (ex.: o clone do GitHub, sem o .git) para um envio novo. Daí em diante é igual a um envio feito pelo navegador:
 *  detecta o tipo, monta no celular se for código-fonte (npm, Maven, Gradle), cria o banco do app Java e guarda a versão anterior. */
function envio_de_pasta(string $origem, string $por): string {
    if (!is_dir($origem)) falha('A pasta do projeto não existe no repositório.');
    $id = bin2hex(random_bytes(8)); $d = ENVIOS . "/$id"; @mkdir("$d/conteudo", 0700, true);
    [$c, , $e] = rodar_args(['rsync', '-a', '--exclude=.git', '--exclude=node_modules', "$origem/", "$d/conteudo/"], 600);
    if ($c !== 0) { rm_rf($d); falha('Falha ao copiar o projeto: ' . $e); }
    gravar_json("$d/envio.json", ['usuario' => $por, 'criado' => date('c'), 'arquivos' => [], 'bytes' => 0, 'origem' => 'pasta']);
    envio_estado_gravar($id, ['fase' => 'recebido']);
    return $id;
}
/** Site com uma montagem ainda rodando (a próxima espera, em vez de montar duas vezes ao mesmo tempo no celular). */
function montagem_em_andamento(string $n): ?string {
    foreach (glob(ENVIOS . '/*/decisao.json') ?: [] as $f) {
        $d = dirname($f); $est = ler_json("$d/estado.json");
        if (($est['fase'] ?? '') !== 'montando' || (ler_json($f)['site'] ?? '') !== $n) continue;
        if (strtotime((string)($est['inicio'] ?? '')) > time() - (int)($est['limite'] ?? 2700) - 60) return basename($d);
    }
    return null;
}
/** Detecta o tipo da pasta, monta no celular se precisar e publica no site $n.
 *  Devolve ['fase' => publicado|montando, 'msg', 'envio', 'rotulo']. Erros saem como FalhaEnvio. */
function publicar_inteligente(string $n, string $origem, string $por, array $extra = []): array {
    $id = envio_de_pasta($origem, $por);
    try {
        $an = analisar_envio($id);
        if (!empty($an['montar'])) {
            iniciar_montagem($id, ['site' => $n] + $extra, $por);
            return ['fase' => 'montando', 'envio' => $id, 'rotulo' => $an['rotulo'], 'msg' => $an['rotulo']];
        }
        $msg = publicar_envio($id, ['site' => $n] + $extra, $por);
        envio_estado_gravar($id, ['fase' => 'publicado', 'msg' => $msg]); envio_liberar($id);
        return ['fase' => 'publicado', 'envio' => $id, 'rotulo' => $an['rotulo'], 'msg' => $msg];
    } catch (Throwable $t) {
        envio_estado_gravar($id, ['fase' => 'erro', 'msg' => $t->getMessage()]); envio_liberar($id);
        throw $t;
    }
}

/** Publica um envio já analisado, com a decisão da pessoa. Usado pela API e pela montagem em segundo plano. */
function publicar_envio(string $id, array $dec, string $por): string {
    $d = envio_dir($id); $an = ler_json("$d/analise.json");
    if (!$an) falha('Analise o envio antes de publicar.');
    $n = (string)$dec['site'];
    if (!isset(listar_confs()[$n])) falha('Site não encontrado.');
    $base = "$d/conteudo";
    if (($dec['modo'] ?? '') === 'juntar') {   // gerenciador de arquivos: põe tudo dentro de uma pasta do site
        $dest = caminho_seguro(HOME_DIR . "/sites/$n", (string)($dec['dir'] ?? ''));
        [$c, , $e] = rodar_args(['rsync', '-a', '--exclude=__MACOSX', '--exclude=.DS_Store', "$base/", "$dest/"], 600);
        if ($c !== 0) falha('Falha ao copiar: ' . $e);
        return $an['arquivos'] . ' arquivo(s) enviados.';
    }
    $tipo = in_array($dec['tipo'] ?? '', ['web', 'java'], true) ? $dec['tipo'] : $an['tipo'];
    if ($tipo === 'java') {
        $jar = (string)($dec['jar'] ?? $an['jar'] ?? '');
        if ($jar === '') falha('Não achei um .jar executável neste envio.');
        return publicar_jar($n, juntar($base, $jar), (string)($dec['xmx'] ?? '200m'), $por, (string)($dec['copiar_banco'] ?? ''));
    }
    $raiz = (string)($dec['raiz'] ?? $an['raiz']);
    $origem = juntar($base, $raiz);
    if (!is_dir($origem)) falha('A pasta escolhida não existe no envio.');
    $apagar = array_key_exists('apagar_resto', $dec) ? (bool)$dec['apagar_resto'] : !str_contains($an['rotulo'] ?? '', 'PHP');
    return publicar_web($n, $origem, $an + ['docroot' => '', 'indice' => null], $apagar, $por);
}

// ---------------------------------------------------------------- receber

/** Abre um zip enviado sozinho dentro de "conteudo", recusando caminhos que saiam da pasta e "bombas" (zip minúsculo que explode ao abrir). */
function extrair_zip(string $zipf, string $dest): void {
    try { extrair_zip_limitado($zipf, $dest); }
    catch (Throwable $t) { rm_rf($dest); throw $t; }   // não deixa pasta pela metade (o próximo passo acharia que já foi extraída)
}
function extrair_zip_limitado(string $zipf, string $dest): void {
    $z = new ZipArchive(); if ($z->open($zipf) !== true) falha('Esse .zip não abriu (arquivo corrompido?).');
    if ($m = zip_limites($z)) falha($m);
    $gravado = 0;   // o tamanho declarado no zip pode mentir: conta o que realmente sai
    for ($i = 0; $i < $z->numFiles; $i++) {
        $e = str_replace('\\', '/', (string)$z->getNameIndex($i));
        $partes = array_values(array_filter(explode('/', $e), fn($p) => $p !== '' && $p !== '.'));
        if (str_starts_with($e, '/') || preg_match('/^[a-z]:/i', $e) || in_array('..', $partes, true)) falha('ZIP com caminho inseguro: ' . $e);
        if (!$partes || ignorado(implode('/', $partes))) continue;
        $alvo = $dest . '/' . implode('/', $partes);
        if (str_ends_with($e, '/')) { @mkdir($alvo, 0755, true); continue; }
        @mkdir(dirname($alvo), 0755, true);
        $in = $z->getStream($z->getNameIndex($i));
        if ($in) {
            $out = fopen($alvo, 'w');
            $coube = zip_copiar($in, $out, $gravado);
            fclose($out); fclose($in);
            if (!$coube) { $z->close(); falha('O ZIP passou de ' . (ZIP_MAX_BYTES / 1048576) . ' MB depois de aberto; cancelei a extração.'); }
        }
    }
    $z->close();
}

function analisar_envio(string $id, bool $bruto = false): array {
    $d = envio_dir($id); $info = envio_info($id);
    foreach ($info['arquivos'] as $i => $a) if (!is_file("$d/arq/{$a['caminho']}") || filesize("$d/arq/{$a['caminho']}") !== (int)$a['tamanho'])
        falha("O arquivo {$a['caminho']} ainda não chegou inteiro. Envie de novo.");
    if (!is_dir("$d/conteudo")) {
        $arqs = $info['arquivos'];
        if (!$bruto && count($arqs) === 1 && preg_match('/\.zip$/i', $arqs[0]['caminho'])) {
            mkdir("$d/conteudo", 0700); extrair_zip("$d/arq/{$arqs[0]['caminho']}", "$d/conteudo"); rm_rf("$d/arq");
        } else rename("$d/arq", "$d/conteudo");
    }
    $an = $bruto ? ['tipo' => 'web', 'raiz' => '', 'docroot' => '', 'jar' => null, 'montar' => null, 'indice' => null, 'avisos' => [], 'candidatos' => [],
                    'rotulo' => 'Arquivos', 'arquivos' => count($info['arquivos']), 'bytes' => (int)$info['bytes']] : detectar("$d/conteudo");
    if ($an['tipo'] === 'java' && !empty($an['jar'])) {
        $an['banco'] = java_banco_projeto(juntar("$d/conteudo", $an['jar']));
        if ($an['banco']['tipo'] === 'postgres') $an['avisos'][] = 'Este app usa PostgreSQL, e o celular só tem MariaDB/MySQL: ele não vai conseguir subir. Troque o banco do projeto para MySQL/MariaDB.';
    }
    $origem = $an['tipo'] === 'web' && !$an['montar'] ? juntar("$d/conteudo", $an['raiz']) : null;
    if ($origem && is_dir($origem)) $an['avisos'] = array_merge($an['avisos'], avisos_publicacao($origem));
    gravar_json("$d/analise.json", $an);
    envio_estado_gravar($id, ['fase' => 'recebido']);
    return $an;
}

// ---------------------------------------------------------------- montar (segundo plano)

function iniciar_montagem(string $id, array $dec, string $por): void {
    $d = envio_dir($id); $an = ler_json("$d/analise.json");
    if (empty($an['montar'])) falha('Este envio não precisa montar.');
    if (!empty($an['sem_saida'])) falha('Este projeto Java não traz o mvnw/gradlew: gere o .jar no PC e envie de novo.');
    if ((float)disk_free_space(HOME_DIR) < 1.5 * 1024 ** 3) falha('Pouco espaço no celular para montar (precisa de 1,5 GB livres).');
    gravar_json("$d/decisao.json", $dec + ['por' => $por]);
    envio_estado_gravar($id, ['fase' => 'montando', 'msg' => 'Montando o projeto no celular…', 'inicio' => date('c')]);
    $pasta = juntar("$d/conteudo", $an['raiz']);
    $script = HOME_DIR . '/painel/bin/montar-site';
    $limite = $an['montar'] === 'npm' ? 1200 : 2700;   // Java: a primeira montagem baixa o Maven/Gradle e as dependências
    envio_estado_gravar($id, ['limite' => $limite]);
    rodar_solto("timeout $limite nice -n 19 bash " . escapeshellarg($script) . ' ' . escapeshellarg($an['montar']) . ' ' . escapeshellarg($pasta)
        . ' >> ' . escapeshellarg("$d/montagem.log") . ' 2>&1; php ' . escapeshellarg(__DIR__ . '/index.php') . ' envio-finalizar ' . escapeshellarg($id) . ' $?');
}

/** Chamado pela linha de comando quando a montagem termina: analisa de novo o que foi gerado e publica. */
function finalizar_montagem(string $id, int $codigo): void {
    $d = ENVIOS . "/$id"; $dec = ler_json("$d/decisao.json");
    try {
        $lim = (int)(ler_json("$d/estado.json")['limite'] ?? 1200);
        if ($codigo !== 0) falha($codigo === 124 ? 'A montagem passou de ' . intdiv($lim, 60) . ' minutos e foi parada.' : "A montagem falhou (código $codigo). Veja o registro.");
        $an = detectar("$d/conteudo");
        if ($an['montar']) falha('Montou, mas não achei o resultado (pasta dist/build/out com index.html, ou o .jar).');
        gravar_json("$d/analise.json", $an);
        $msg = publicar_envio($id, ['tipo' => $an['tipo'], 'raiz' => $an['raiz'], 'jar' => $an['jar']] + $dec, (string)($dec['por'] ?? 'montagem'));
        envio_estado_gravar($id, ['fase' => 'publicado', 'msg' => $msg]); envio_liberar($id);
        registrar_acesso((string)($dec['por'] ?? '?'), true, "publicou {$dec['site']} (montado no celular)");
        // veio do GitHub (importar ou push): o histórico de deploy do site mostra o resultado da montagem
        if (!empty($dec['deploy'])) registrar_deploy((string)$dec['site'], true, 'Publicado: ' . ($dec['commit'] ?? '') . ' · ' . $msg, (string)($dec['commit'] ?? ''));
    } catch (Throwable $e) {
        envio_estado_gravar($id, ['fase' => 'erro', 'msg' => $e->getMessage()]);
        if (!empty($dec['deploy'])) {
            registrar_deploy((string)($dec['site'] ?? ''), false, 'Falhou ao montar ' . ($dec['commit'] ?? '') . ': ' . $e->getMessage(), (string)($dec['commit'] ?? ''));
            marcar_falha_sha((string)($dec['site'] ?? ''), (string)($dec['sha'] ?? ''));
        }
    }
}

// ---------------------------------------------------------------- rotas

function rota_envio(string $acao, array $entrada, string $EU): never {
    try {
        switch ($acao) {
        case 'envio_iniciar': {
            @mkdir(ENVIOS, 0700, true); envio_limpar_velhos();
            $arqs = $entrada['arquivos'] ?? [];
            if (!is_array($arqs) || !$arqs) falha('Nenhum arquivo para enviar.');
            if (count($arqs) > ENVIO_MAX_ARQUIVOS) falha('São arquivos demais (' . count($arqs) . '). Compacte num .zip e envie o zip.');
            $lista = []; $total = 0; $vistos = [];
            foreach ($arqs as $a) {
                $c = trim(str_replace('\\', '/', (string)($a['caminho'] ?? '')), '/'); $t = (int)($a['tamanho'] ?? -1);
                if ($c === '' || $t < 0 || strlen($c) > 400) falha('Arquivo inválido na lista.');
                juntar('/x', $c);   // recusa ".." e afins
                if (isset($vistos[$c])) continue; $vistos[$c] = 1;
                $lista[] = ['caminho' => $c, 'tamanho' => $t]; $total += $t;
            }
            $livre = (float)disk_free_space(HOME_DIR);
            if ($total > $livre - ENVIO_FOLGA) falha('Não cabe no celular: o envio tem ' . round($total / 1048576) . ' MB e há ' . max(0, round(($livre - ENVIO_FOLGA) / 1048576)) . ' MB livres.');
            $id = bin2hex(random_bytes(8)); $d = ENVIOS . "/$id"; mkdir("$d/arq", 0700, true);
            gravar_json("$d/envio.json", ['usuario' => $EU, 'criado' => date('c'), 'arquivos' => $lista, 'bytes' => $total]);
            envio_estado_gravar($id, ['fase' => 'enviando']);
            resposta(['ok' => true, 'id' => $id, 'parte' => ENVIO_PARTE]);
        }
        case 'envio_parte': {
            $id = (string)($_POST['id'] ?? ''); $d = envio_dir($id); $info = envio_info($id);
            if (($info['usuario'] ?? '') !== $EU) falha('Este envio é de outro usuário.');
            $i = (int)($_POST['i'] ?? -1); $pos = (int)($_POST['pos'] ?? -1);
            $a = $info['arquivos'][$i] ?? null; if (!$a || $pos < 0) falha('Parte inválida.');
            $f = $_FILES['parte'] ?? null;
            if (!$f || $f['error'] !== UPLOAD_ERR_OK) falha('A parte não chegou (conexão caiu?).');
            $tam = (int)$f['size'];
            if ($pos + $tam > (int)$a['tamanho']) falha('Parte maior que o arquivo.');
            $alvo = juntar("$d/arq", $a['caminho']); @mkdir(dirname($alvo), 0700, true);
            clearstatcache(true, $alvo); $atual = is_file($alvo) ? filesize($alvo) : 0;
            if ($pos + $tam <= $atual) resposta(['ok' => true, 'recebido' => $atual]);   // já tinha (reenvio)
            if ($pos !== $atual) falha("Parte fora de ordem (esperava a posição $atual).");
            $out = fopen($alvo, 'c'); fseek($out, $pos); $in = fopen($f['tmp_name'], 'r'); stream_copy_to_stream($in, $out); fclose($in); fclose($out);
            clearstatcache(true, $alvo);
            resposta(['ok' => true, 'recebido' => filesize($alvo)]);
        }
        case 'envio_analisar': {
            $id = (string)($entrada['id'] ?? ''); $info = envio_info($id);
            if (($info['usuario'] ?? '') !== $EU) falha('Este envio é de outro usuário.');
            resposta(['ok' => true, 'analise' => analisar_envio($id, !empty($entrada['bruto']))]);
        }
        case 'envio_publicar': {
            $id = (string)($entrada['id'] ?? ''); $info = envio_info($id);
            if (($info['usuario'] ?? '') !== $EU) falha('Este envio é de outro usuário.');
            $dec = ['tipo' => $entrada['tipo'] ?? null, 'raiz' => $entrada['raiz'] ?? null, 'jar' => $entrada['jar'] ?? null,
                    'xmx' => (string)($entrada['xmx'] ?? '200m'), 'modo' => (string)($entrada['modo'] ?? ''), 'dir' => (string)($entrada['dir'] ?? '')];
            $dec = array_filter($dec, fn($v) => $v !== null);
            if (array_key_exists('apagar_resto', $entrada)) $dec['apagar_resto'] = (bool)$entrada['apagar_resto'];
            if (!empty($entrada['copiar_banco'])) $dec['copiar_banco'] = (string)$entrada['copiar_banco'];
            if (!empty($entrada['novo_site'])) $dec['site'] = criar_site_envio((string)$entrada['novo_site'], (string)($entrada['desc'] ?? ''), $EU);
            else $dec['site'] = (string)($entrada['site'] ?? '');
            $an = ler_json(ENVIOS . "/$id/analise.json");
            if (($dec['modo'] ?? '') !== 'juntar' && !empty($an['montar']) && empty($entrada['raiz'])) {
                iniciar_montagem($id, $dec, $EU);
                resposta(['ok' => true, 'montando' => true, 'site' => $dec['site'], 'msg' => 'Montando no celular. Pode acompanhar aqui.']);
            }
            $msg = publicar_envio($id, $dec, $EU);
            envio_estado_gravar($id, ['fase' => 'publicado', 'msg' => $msg]); envio_liberar($id);
            registrar_acesso($EU, true, "publicou {$dec['site']} ({$an['rotulo']})");
            resposta(['ok' => true, 'site' => $dec['site'], 'msg' => $msg]);
        }
        case 'envio_remontar': {   // montagem falhou: tenta de novo com os mesmos arquivos e o mesmo destino
            $id = (string)($entrada['id'] ?? ''); $d = envio_dir($id); $info = envio_info($id);
            if (($info['usuario'] ?? '') !== $EU) falha('Este envio é de outro usuário.');
            if ((ler_json("$d/estado.json")['fase'] ?? '') !== 'erro') falha('Só dá para tentar de novo uma montagem que falhou.');
            $dec = ler_json("$d/decisao.json"); if (!$dec) falha('Não achei a escolha do destino; envie de novo.');
            file_put_contents("$d/montagem.log", "\n--- tentando de novo ---\n", FILE_APPEND);
            iniciar_montagem($id, $dec, $EU);
            resposta(['ok' => true, 'montando' => true, 'site' => $dec['site']]);
        }
        case 'envio_estado': {
            $id = (string)($_GET['id'] ?? $entrada['id'] ?? ''); $d = envio_dir($id);
            $log = is_file("$d/montagem.log") ? (string)shell_exec('tail -c 6000 ' . escapeshellarg("$d/montagem.log")) : '';
            resposta(['ok' => true, 'estado' => ler_json("$d/estado.json"), 'log' => $log]);
        }
        case 'envio_cancelar': {
            $id = (string)($entrada['id'] ?? ''); $d = envio_dir($id);
            if ((ler_json("$d/estado.json")['fase'] ?? '') === 'montando') falha('Está montando agora; espere terminar.');
            rm_rf($d);
            resposta(['ok' => true]);
        }
        case 'envio_voltar': {
            $n = (string)($entrada['site'] ?? ''); if (!isset(listar_confs()[$n])) falha('Site não encontrado.');
            $msg = voltar_versao($n, $EU); registrar_acesso($EU, true, "voltou $n para a versão anterior");
            resposta(['ok' => true, 'msg' => $msg]);
        }
        case 'envio_versoes': {
            $n = (string)($_GET['site'] ?? $entrada['site'] ?? ''); $v = VERSOES . "/$n"; $info = ler_json("$v/info.json");
            $tem = (($info['tipo'] ?? '') === 'jar' && is_file(HOME_DIR . "/sites/$n/app.jar.anterior")) || is_dir("$v/anterior");
            resposta(['ok' => true, 'anterior' => $tem ? $info : null]);
        }
        }
    } catch (FalhaEnvio $e) { erro($e->getMessage()); }
    erro('ação desconhecida', 404);
}
