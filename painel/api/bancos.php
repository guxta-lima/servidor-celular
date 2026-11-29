<?php
// Gerenciador de bancos MariaDB: tabelas, ver/editar/excluir registros, console SQL, excluir, exportar e importar.
declare(strict_types=1);

const BANCOS_SISTEMA = ['mysql', 'information_schema', 'performance_schema', 'sys'];

function conexao(string $banco = ''): mysqli {
    $c = ler_db();
    $db = @new mysqli($c['DB_HOST'], $c['DB_USER'], $c['DB_PASS'], $banco, (int)$c['DB_PORT']);
    if ($db->connect_errno) erro('MariaDB indisponível: ' . $db->connect_error);
    $db->set_charset('utf8mb4');
    return $db;
}
function banco_ok(string $n): string {
    if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', $n) || in_array(strtolower($n), BANCOS_SISTEMA, true)) erro('Banco inválido.');
    return $n;
}
function ident(string $n): string { if ($n === '' || strlen($n) > 64 || str_contains($n, "\0")) erro('Nome inválido.'); return '`' . str_replace('`', '``', $n) . '`'; }
function chave_primaria(mysqli $db, string $tabela): array {
    $r = $db->query('SHOW KEYS FROM ' . ident($tabela) . " WHERE Key_name = 'PRIMARY'");
    $k = []; while ($r && $x = $r->fetch_assoc()) $k[] = $x['Column_name'];
    return $k;
}
function where_pk(mysqli $db, array $pkCols, array $pkVals): string {
    if (!$pkCols) erro('Essa tabela não tem chave primária: edite pelo console SQL.');
    $w = [];
    foreach ($pkCols as $c) { if (!array_key_exists($c, $pkVals)) erro('Chave primária incompleta.'); $w[] = ident($c) . ($pkVals[$c] === null ? ' IS NULL' : " = '" . $db->real_escape_string((string)$pkVals[$c]) . "'"); }
    return implode(' AND ', $w);
}

function rota_bancos(string $acao, array $entrada, string $metodo, string $EU): never {
    switch ($acao) {
    case 'db_tabelas': {
        $b = banco_ok((string)($_GET['db'] ?? '')); $db = conexao($b);
        $r = $db->query("SELECT table_name n, table_rows l, data_length + index_length t, engine e, table_comment c FROM information_schema.tables WHERE table_schema = '" . $db->real_escape_string($b) . "' ORDER BY table_name");
        $l = []; while ($r && $x = $r->fetch_assoc()) $l[] = ['nome' => $x['n'], 'linhas' => (int)$x['l'], 'kb' => (int)ceil($x['t'] / 1024), 'motor' => $x['e']];
        resposta(['ok' => true, 'tabelas' => $l]);
    }
    case 'db_dados': {
        $b = banco_ok((string)($_GET['db'] ?? '')); $t = (string)($_GET['tabela'] ?? ''); $db = conexao($b);
        $pag = max(0, (int)($_GET['pagina'] ?? 0)); $por = 50;
        $cols = []; $r = $db->query('SHOW COLUMNS FROM ' . ident($t)); if (!$r) erro('Tabela não encontrada.');
        while ($x = $r->fetch_assoc()) $cols[] = ['nome' => $x['Field'], 'tipo' => $x['Type'], 'nulo' => $x['Null'] === 'YES', 'chave' => $x['Key'], 'extra' => $x['Extra']];
        $total = (int)$db->query('SELECT COUNT(*) FROM ' . ident($t))->fetch_row()[0];
        $r = $db->query('SELECT * FROM ' . ident($t) . ' LIMIT ' . ($pag * $por) . ", $por");
        $linhas = []; while ($r && $x = $r->fetch_assoc()) $linhas[] = array_map(fn($v) => is_string($v) && strlen($v) > 500 ? mb_substr($v, 0, 500) . '…' : $v, $x);
        resposta(['ok' => true, 'colunas' => $cols, 'linhas' => $linhas, 'total' => $total, 'pagina' => $pag, 'por_pagina' => $por, 'pk' => chave_primaria($db, $t)]);
    }
    case 'db_linha_salvar': { // atualiza (pk informada) ou insere (sem pk)
        $b = banco_ok((string)($entrada['db'] ?? '')); $t = (string)($entrada['tabela'] ?? ''); $db = conexao($b);
        $vals = (array)($entrada['valores'] ?? []); if (!$vals) erro('Nada para salvar.');
        $sets = []; foreach ($vals as $c => $v) $sets[ident((string)$c)] = $v === null ? 'NULL' : "'" . $db->real_escape_string((string)$v) . "'";
        if (!empty($entrada['pk'])) {
            $sql = 'UPDATE ' . ident($t) . ' SET ' . implode(', ', array_map(fn($k, $v) => "$k = $v", array_keys($sets), $sets)) . ' WHERE ' . where_pk($db, chave_primaria($db, $t), (array)$entrada['pk']) . ' LIMIT 1';
        } else {
            $sql = 'INSERT INTO ' . ident($t) . ' (' . implode(', ', array_keys($sets)) . ') VALUES (' . implode(', ', $sets) . ')';
        }
        if (!$db->query($sql)) erro('Erro do MariaDB: ' . $db->error);
        resposta(['ok' => true, 'msg' => !empty($entrada['pk']) ? 'Registro atualizado.' : 'Registro inserido.']);
    }
    case 'db_linha_excluir': {
        $b = banco_ok((string)($entrada['db'] ?? '')); $t = (string)($entrada['tabela'] ?? ''); $db = conexao($b);
        if (!$db->query('DELETE FROM ' . ident($t) . ' WHERE ' . where_pk($db, chave_primaria($db, $t), (array)($entrada['pk'] ?? [])) . ' LIMIT 1')) erro('Erro do MariaDB: ' . $db->error);
        resposta(['ok' => true, 'msg' => 'Registro excluído.']);
    }
    case 'db_sql': {
        $b = banco_ok((string)($entrada['db'] ?? '')); $sql = trim((string)($entrada['sql'] ?? ''));
        if ($sql === '') erro('Escreva um comando SQL.');
        if (preg_match('/\b(DROP|CREATE)\s+DATABASE\b|\bUSE\s|\bGRANT\b|\bREVOKE\b|\b(CREATE|DROP|ALTER)\s+USER\b|\bINTO\s+OUTFILE\b|\bLOAD_FILE\s*\(/i', $sql))
            erro('Esse comando não é permitido no console (bancos, usuários e arquivos do servidor são gerenciados pelo painel).');
        $db = conexao($b); $ini = microtime(true);
        if (!$db->multi_query($sql)) erro('Erro do MariaDB: ' . $db->error);
        $res = [];
        do {
            if ($r = $db->store_result()) {
                $cols = array_map(fn($f) => $f->name, $r->fetch_fields()); $l = []; $n = 0;
                while ($x = $r->fetch_row()) { if ($n++ >= 500) break; $l[] = $x; }
                $res[] = ['colunas' => $cols, 'linhas' => $l, 'total' => $r->num_rows]; $r->free();
            } elseif ($db->errno === 0) { $res[] = ['afetadas' => $db->affected_rows]; }
            if ($db->errno) erro('Erro do MariaDB: ' . $db->error);
        } while ($db->more_results() && $db->next_result());
        if ($db->errno) erro('Erro do MariaDB: ' . $db->error);
        registrar_acesso($EU, true, "SQL em $b: " . mb_substr(preg_replace('/\s+/', ' ', $sql), 0, 120));
        resposta(['ok' => true, 'resultados' => $res, 'ms' => round((microtime(true) - $ini) * 1000)]);
    }
    case 'db_excluir': {
        $b = banco_ok((string)($entrada['db'] ?? ''));
        if (($entrada['confirmar'] ?? '') !== $b) erro('Confirmação inválida.');
        $db = conexao(); if (!$db->query('DROP DATABASE ' . ident($b))) erro('Erro do MariaDB: ' . $db->error);
        registrar_acesso($EU, true, "excluiu o banco $b");
        resposta(['ok' => true, 'msg' => "Banco $b excluído."]);
    }
    case 'db_tabela_excluir': {
        $b = banco_ok((string)($entrada['db'] ?? '')); $t = (string)($entrada['tabela'] ?? '');
        if (($entrada['confirmar'] ?? '') !== $t) erro('Confirmação inválida.');
        $db = conexao($b); if (!$db->query('DROP TABLE ' . ident($t))) erro('Erro do MariaDB: ' . $db->error);
        registrar_acesso($EU, true, "excluiu a tabela $b.$t");
        resposta(['ok' => true, 'msg' => "Tabela $t excluída."]);
    }
    case 'db_exportar': {
        $b = banco_ok((string)($_GET['db'] ?? '')); $c = ler_db();
        $tmp = DATA . '/tmp/dump-' . bin2hex(random_bytes(4)) . '.sql';
        [$code, , $e] = rodar('MYSQL_PWD=' . escapeshellarg($c['DB_PASS']) . ' mariadb-dump -h 127.0.0.1 -u ' . escapeshellarg($c['DB_USER']) . ' --single-transaction --routines '
            . escapeshellarg($b) . ' > ' . escapeshellarg($tmp), 170);
        if ($code !== 0) { @unlink($tmp); erro('Falha ao exportar: ' . $e); }
        header_remove('Content-Type'); header('Content-Type: application/sql');
        header('Content-Disposition: attachment; filename="' . $b . '-' . date('Ymd-His') . '.sql"'); header('Content-Length: ' . filesize($tmp));
        readfile($tmp); @unlink($tmp); exit;
    }
    case 'db_importar': {
        $b = banco_ok((string)($_POST['db'] ?? '')); $f = $_FILES['arquivo'] ?? null; $c = ler_db();
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) erro('Envie um arquivo .sql (até 64 MB).');
        [$code, , $e] = rodar('MYSQL_PWD=' . escapeshellarg($c['DB_PASS']) . ' mariadb -h 127.0.0.1 -u ' . escapeshellarg($c['DB_USER']) . ' ' . escapeshellarg($b) . ' < ' . escapeshellarg($f['tmp_name']), 170);
        if ($code !== 0) erro('Erro ao importar: ' . mb_substr($e, 0, 400));
        registrar_acesso($EU, true, "importou SQL em $b");
        resposta(['ok' => true, 'msg' => 'Importado com sucesso.']);
    }
    }
    erro('ação desconhecida', 404);
}
