<?php
// Gerenciador de arquivos dos sites: listar, ler/editar, criar pasta, renomear, excluir, enviar e baixar.
declare(strict_types=1);

const EXT_TEXTO = ['html', 'htm', 'css', 'js', 'mjs', 'json', 'php', 'txt', 'md', 'xml', 'svg', 'ini', 'env', 'yml', 'yaml',
                   'conf', 'sql', 'csv', 'ts', 'tsx', 'jsx', 'vue', 'py', 'sh', 'properties', 'htaccess', 'log', 'map', 'webmanifest'];

function raiz_site(string $nome): string {
    if (!nome_valido($nome)) erro('Site inválido.');
    $r = HOME_DIR . "/sites/$nome";
    if (!is_dir($r)) erro('Site não encontrado.');
    return $r;
}
// Converte um caminho relativo em absoluto dentro da pasta do site, recusando qualquer saída dela.
function juntar(string $base, string $rel): string {
    $partes = [];
    foreach (explode('/', str_replace('\\', '/', $rel)) as $p) {
        if ($p === '' || $p === '.') continue;
        if ($p === '..' || str_contains($p, "\0")) erro('Caminho inválido.');
        $partes[] = $p;
    }
    return $base . ($partes ? '/' . implode('/', $partes) : '');
}
function caminho_seguro(string $raiz, string $rel, bool $deveExistir = true): string {
    $abs = juntar($raiz, $rel);
    $real = realpath($deveExistir ? $abs : dirname($abs));
    if ($real === false || !str_starts_with($real . '/', $raiz . '/')) erro($deveExistir ? 'Arquivo não encontrado.' : 'Pasta não encontrada.');
    return $abs;
}
function eh_texto(string $f): bool {
    $ext = strtolower(pathinfo($f, PATHINFO_EXTENSION) ?: ltrim(basename($f), '.'));
    return in_array($ext, EXT_TEXTO, true) || basename($f) === '.htaccess';
}
function rel_de(string $raiz, string $abs): string { return ltrim(substr($abs, strlen($raiz)), '/'); }

function rota_arquivos(string $acao, array $entrada, string $metodo): never {
    $nome = (string)($_GET['nome'] ?? $entrada['nome'] ?? $_POST['nome'] ?? '');
    $raiz = raiz_site($nome);

    switch ($acao) {
    case 'arq_listar': {
        $dir = caminho_seguro($raiz, (string)($_GET['dir'] ?? ''));
        if (!is_dir($dir)) erro('Não é uma pasta.');
        $itens = [];
        foreach (array_diff(scandir($dir) ?: [], ['.', '..']) as $a) {
            $p = "$dir/$a"; $isDir = is_dir($p);
            $itens[] = ['nome' => $a, 'dir' => $isDir, 'kb' => $isDir ? null : (int)ceil(filesize($p) / 1024),
                        'mod' => date('c', filemtime($p)), 'texto' => !$isDir && eh_texto($a) && filesize($p) < 1048576];
        }
        usort($itens, fn($a, $b) => [$b['dir'], strtolower($a['nome'])] <=> [$a['dir'], strtolower($b['nome'])]);
        resposta(['ok' => true, 'dir' => rel_de($raiz, $dir), 'itens' => $itens]);
    }
    case 'arq_ler': {
        $f = caminho_seguro($raiz, (string)($_GET['caminho'] ?? ''));
        if (!is_file($f) || !eh_texto($f)) erro('Esse arquivo não pode ser editado aqui.');
        if (filesize($f) > 1048576) erro('Arquivo grande demais para o editor (máx. 1 MB).');
        resposta(['ok' => true, 'conteudo' => file_get_contents($f), 'mod' => date('c', filemtime($f))]);
    }
    case 'arq_salvar': {
        $rel = (string)($entrada['caminho'] ?? '');
        $abs = juntar($raiz, $rel);
        if ($abs === $raiz) erro('Informe o nome do arquivo.');
        @mkdir(dirname($abs), 0755, true); // cria as pastas que faltarem (ex.: "css/novo.css")
        $f = caminho_seguro($raiz, $rel, false);
        if (is_dir($f)) erro('Já existe uma pasta com esse nome.');
        if (!eh_texto($f)) erro('Tipo de arquivo não editável. Use extensões de texto (.html, .css, .js, .php, .json…).');
        $c = (string)($entrada['conteudo'] ?? '');
        if (strlen($c) > 1048576) erro('Conteúdo grande demais (máx. 1 MB).');
        if (file_put_contents($f, $c) === false) erro('Não foi possível salvar.');
        resposta(['ok' => true, 'msg' => 'Salvo: ' . rel_de($raiz, $f)]);
    }
    case 'arq_pasta': {
        $d = caminho_seguro($raiz, (string)($entrada['caminho'] ?? ''), false);
        if (file_exists($d)) erro('Já existe.');
        mkdir($d, 0755); resposta(['ok' => true]);
    }
    case 'arq_renomear': {
        $de = caminho_seguro($raiz, (string)($entrada['de'] ?? ''));
        $para = caminho_seguro($raiz, (string)($entrada['para'] ?? ''), false);
        if ($de === $raiz) erro('Não dá para renomear a pasta raiz.');
        if (file_exists($para)) erro('Já existe um item com esse nome.');
        rename($de, $para); resposta(['ok' => true]);
    }
    case 'arq_excluir': {
        $alvo = caminho_seguro($raiz, (string)($entrada['caminho'] ?? ''));
        if ($alvo === $raiz) erro('Não dá para apagar a pasta raiz do site (exclua o site).');
        if (in_array(basename($alvo), ['java.env', 'app.pid'], true)) erro('Arquivo de controle do app Java: não apague.');
        rodar('rm -rf ' . escapeshellarg($alvo), 60); resposta(['ok' => true]);
    }
    case 'arq_enviar': {
        // Vários arquivos de uma vez, inclusive pastas inteiras (o navegador manda o caminho relativo em full_path).
        $destBase = caminho_seguro($raiz, (string)($_POST['dir'] ?? ''));
        $f = $_FILES['arquivos'] ?? null;
        if (!$f || !is_array($f['name'])) erro('Nenhum arquivo recebido.');
        $n = 0; $total = count($f['name']);
        for ($i = 0; $i < $total; $i++) {
            if ($f['error'][$i] !== UPLOAD_ERR_OK) continue;
            $rel = (string)($f['full_path'][$i] ?? $f['name'][$i]);
            $alvo = juntar($destBase, $rel);
            @mkdir(dirname($alvo), 0755, true);
            $real = realpath(dirname($alvo)); // confere depois de criar as pastas (protege contra links simbólicos)
            if ($real === false || !str_starts_with($real . '/', $raiz . '/') || is_dir($alvo)) continue;
            if (move_uploaded_file($f['tmp_name'][$i], $alvo)) $n++;
        }
        resposta(['ok' => true, 'msg' => "$n de $total arquivo(s) enviados."]);
    }
    case 'arq_baixar': {
        $f = caminho_seguro($raiz, (string)($_GET['caminho'] ?? ''));
        if (!is_file($f)) erro('Não é um arquivo.');
        header_remove('Content-Type');
        header('Content-Type: application/octet-stream');
        header('Content-Length: ' . filesize($f));
        header('Content-Disposition: attachment; filename="' . str_replace('"', '', basename($f)) . '"');
        readfile($f); exit;
    }
    }
    erro('ação desconhecida', 404);
}
