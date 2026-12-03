<?php
// Login mestre: um mesmo usuário/senha de administrador em todos os sistemas hospedados que têm banco de dados.
// O painel acha a tabela de usuários do sistema (colunas de login + senha), descobre como a senha é guardada
// (BCrypt, Argon2, MD5, SHA-256 ou texto) e cria/atualiza um usuário administrador com o login mestre.
// Nada aparece nas páginas dos sites; o usuário só existe no banco de cada sistema (e pode aparecer nas
// listas de usuários do próprio sistema, como qualquer outro).
declare(strict_types=1);

const MESTRE_JSON = DATA . '/mestre.json';
const MYSQL_SOCK = PREFIX . '/var/run/mysqld.sock';

function mestre(): array {
    $m = ler_json(MESTRE_JSON, []);
    if (empty($m['login'])) { // primeira vez: login padrão + senha forte gerada
        $m = ['login' => 'mestre@servidor.local', 'senha' => substr(strtr(base64_encode(random_bytes(12)), '+/', 'Kx'), 0, 14), 'sites' => []];
        gravar_json(MESTRE_JSON, $m); @chmod(MESTRE_JSON, 0600);
    }
    return $m + ['sites' => []];
}
function salvar_mestre(array $m): void { gravar_json(MESTRE_JSON, $m); @chmod(MESTRE_JSON, 0600); }
function db_root(string $banco): mysqli {
    mysqli_report(MYSQLI_REPORT_OFF);
    $db = @new mysqli('localhost', 'root', '', $banco, 0, MYSQL_SOCK);
    if ($db->connect_errno) throw new RuntimeException('MariaDB indisponível: ' . $db->connect_error);
    $db->set_charset('utf8mb4'); return $db;
}
function q(mysqli $db, string $v): string { return "'" . $db->real_escape_string($v) . "'"; }
function idt(string $n): string { return '`' . str_replace('`', '``', $n) . '`'; }

// Procura a tabela de usuários: precisa de uma coluna de login e uma de senha.
function achar_tabela_usuarios(mysqli $db, string $banco): ?array {
    $cols = [];
    $r = $db->query('SELECT TABLE_NAME t, COLUMN_NAME c, DATA_TYPE d, IS_NULLABLE n, COLUMN_DEFAULT def, EXTRA x, CHARACTER_MAXIMUM_LENGTH l, COLUMN_KEY k, COLUMN_TYPE ct
                     FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ' . q($db, $banco) . ' ORDER BY ORDINAL_POSITION');
    while ($r && $x = $r->fetch_assoc()) $cols[$x['t']][] = $x;
    $melhor = null;
    foreach ($cols as $t => $cs) {
        $nomes = array_column($cs, 'c'); $achar = fn($re) => current(array_filter($nomes, fn($c) => preg_match($re, $c))) ?: null;
        $login = $achar('/^(e-?mail|login|usuario|username|user_?name|user|nome_usuario)$/i') ?? $achar('/(e-?mail|login|username)/i');
        $senha = $achar('/^(senha|password|pass|passwd|hash_senha|senha_hash|password_hash)$/i') ?? $achar('/(senha|password)/i');
        if (!$login || !$senha) continue;
        $pontos = (preg_match('/(usuario|user|conta|account|login|bombeiro|funcionario|cliente|membro|pessoa)/i', $t) ? 2 : 0) + count($cs) / 100;
        $papel = $achar('/^(perfil|role|roles|papel|tipo|tipo_usuario|nivel|nivel_acesso|cargo_acesso|permissao)$/i');
        $ativo = $achar('/^(ativo|active|enabled|habilitado|status_ativo)$/i');
        if (!$melhor || $pontos > $melhor['pontos']) $melhor = compact('t', 'cs', 'login', 'senha', 'papel', 'ativo', 'pontos');
    }
    return $melhor;
}
// Gera a senha no mesmo formato que o sistema já usa.
function hash_como(string $exemplo, string $senha): array {
    if (preg_match('/^\$2([aby])\$(\d\d)\$/', $exemplo, $m)) return ['$2' . $m[1] . substr(password_hash($senha, PASSWORD_BCRYPT, ['cost' => (int)$m[2]]), 3), 'BCrypt'];
    if (str_starts_with($exemplo, '$argon2id$')) return [password_hash($senha, PASSWORD_ARGON2ID), 'Argon2id'];
    if (str_starts_with($exemplo, '$argon2i$')) return [password_hash($senha, PASSWORD_ARGON2I), 'Argon2i'];
    if (preg_match('/^\{bcrypt\}\$2/', $exemplo)) return ['{bcrypt}' . str_replace('$2y$', '$2a$', password_hash($senha, PASSWORD_BCRYPT)), 'BCrypt (Spring)'];
    if (preg_match('/^[a-f0-9]{32}$/i', $exemplo)) return [md5($senha), 'MD5'];
    if (preg_match('/^[a-f0-9]{40}$/i', $exemplo)) return [sha1($senha), 'SHA-1'];
    if (preg_match('/^[a-f0-9]{64}$/i', $exemplo)) return [hash('sha256', $senha), 'SHA-256'];
    if ($exemplo === '') return [str_replace('$2y$', '$2a$', password_hash($senha, PASSWORD_BCRYPT)), 'BCrypt (padrão)'];
    return [$senha, 'texto puro (o sistema não criptografa as senhas)'];
}
// Mantém o formato de um valor (ex.: CPF 000.000.000-00) trocando dígitos/letras por aleatórios — para colunas únicas.
function valor_parecido(?string $v, int $max): string {
    $v = $v ?: 'mestre'; $o = '';
    foreach (str_split($v) as $ch) $o .= ctype_digit($ch) ? (string)random_int(0, 9) : (ctype_alpha($ch) ? chr(random_int(97, 122)) : $ch);
    return substr($o, 0, max(1, $max ?: strlen($o)));
}

// Procura no código do site (fonte do deploy e arquivos do site) o texto que marca o administrador: "ADMIN", "ROLE_ADMIN"...
// Vale para Java/Kotlin, PHP, JS/TS, Python, C#. Devolve o mais usado, ou null.
function papel_admin_no_codigo(string $n): ?string {
    $conta = []; $vistos = 0;
    foreach ([HOME_DIR . "/deploys/$n", HOME_DIR . "/sites/$n"] as $raiz) {
        if (!is_dir($raiz)) continue;
        $it = new RecursiveIteratorIterator(new RecursiveCallbackFilterIterator(new RecursiveDirectoryIterator($raiz, FilesystemIterator::SKIP_DOTS),
            fn($f) => !in_array($f->getFilename(), ['node_modules', '.git', 'target', 'build', 'vendor', 'logs', 'dist'], true)));
        foreach ($it as $f) {
            if (!$f->isFile() || $f->getSize() > 400000 || !preg_match('/\.(java|kt|php|js|ts|py|cs|rb|go)$/i', $f->getFilename())) continue;
            if (++$vistos > 600) break 2;
            if (preg_match_all('/["\']((?:ROLE_)?(?:ADMIN(?:ISTRADOR)?|MASTER|ROOT|SUPER_?ADMIN|GESTOR))["\']/i', (string)file_get_contents($f->getPathname()), $m))
                foreach ($m[1] as $v) $conta[$v] = ($conta[$v] ?? 0) + 1;
        }
    }
    if (!$conta) return null;
    arsort($conta); return (string)array_key_first($conta);
}

function aplicar_mestre(string $n, ?string $antigo = null): array {
    try { return aplicar_mestre_($n, $antigo); }
    catch (Throwable $e) { return ['ok' => false, 'msg' => 'Falhou: ' . $e->getMessage()]; }
}
function aplicar_mestre_(string $n, ?string $antigo): array {
    $m = mestre();
    $banco = banco_do_site($n);
    if (!$banco) return ['ok' => false, 'msg' => 'Este site não tem banco de dados: o login (se houver) é do próprio código do site.'];
    $db = db_root($banco);
    $u = achar_tabela_usuarios($db, $banco);
    if (!$u) return ['ok' => false, 'msg' => "Não achei uma tabela de usuários (colunas de login + senha) no banco $banco."];
    $T = idt($u['t']); $L = idt($u['login']); $S = idt($u['senha']);
    // linha modelo: de preferência um administrador
    $ordem = $u['papel'] ? 'ORDER BY (' . idt($u['papel']) . " REGEXP 'admin|adm|master|root|gestor|gerente|super') DESC" : '';
    $r = $db->query("SELECT * FROM $T $ordem LIMIT 1"); $modelo = $r ? $r->fetch_assoc() : null;
    [$hash, $tipoHash] = hash_como((string)($modelo[$u['senha']] ?? ''), $m['senha']);
    $papelValor = null;
    if ($u['papel']) {
        $vals = []; $r = $db->query('SELECT DISTINCT ' . idt($u['papel']) . " v FROM $T"); while ($r && $x = $r->fetch_assoc()) if ($x['v'] !== null) $vals[] = (string)$x['v'];
        $colP = current(array_filter($u['cs'], fn($c) => $c['c'] === $u['papel']));
        if (preg_match_all("/'([^']*)'/", (string)$colP['ct'], $en) && str_starts_with($colP['ct'], 'enum')) $vals = array_merge($en[1], $vals);
        $papelValor = current(array_filter($vals, fn($v) => preg_match('/admin|adm|master|root|super/i', $v))) ?: null;
        // tabela vazia (app novo): o valor de administrador vem do código do site; por último, "ADMIN" (coluna de texto)
        if ($papelValor === null) $papelValor = papel_admin_no_codigo($n);
        if ($papelValor === null && in_array($colP['d'], ['varchar', 'char', 'text', 'enum'], true)) $papelValor = 'ADMIN';
    }
    $r = $db->query("SELECT 1 FROM $T WHERE $L = " . q($db, $m['login']) . ' LIMIT 1'); $existe = $r ? $r->num_rows : 0;
    if (!$existe && $antigo && $antigo !== $m['login']) {
        $r = $db->query("SELECT 1 FROM $T WHERE $L = " . q($db, $antigo) . ' LIMIT 1');
        if ($r && $r->num_rows && $db->query("UPDATE $T SET $L = " . q($db, $m['login']) . " WHERE $L = " . q($db, $antigo))) $existe = 1;
    }
    $sets = ["$S = " . q($db, $hash)];
    if ($papelValor !== null) $sets[] = idt($u['papel']) . ' = ' . q($db, $papelValor);
    if ($u['ativo']) $sets[] = idt($u['ativo']) . ' = 1';
    if ($existe) {
        $ok = $db->query("UPDATE $T SET " . implode(', ', $sets) . " WHERE $L = " . q($db, $m['login']));
        $acao = 'atualizado';
    } else {
        // cria copiando a linha modelo (preenche colunas obrigatórias), com login/senha/papel do mestre
        $cols = []; $vals = [];
        $unicas = []; $r = $db->query("SHOW INDEX FROM $T WHERE Non_unique = 0"); while ($r && $x = $r->fetch_assoc()) $unicas[$x['Column_name']] = true;
        foreach ($u['cs'] as $c) {
            $nome = $c['c'];
            if (str_contains($c['x'], 'auto_increment') || str_contains(strtolower($c['x']), 'generated')) continue;
            if ($nome === $u['login']) $v = $m['login'];
            elseif ($nome === $u['senha']) $v = $hash;
            elseif ($nome === $u['papel'] && $papelValor !== null) $v = $papelValor;
            elseif ($nome === $u['ativo']) { $cols[] = idt($nome); $vals[] = '1'; continue; } // BIT/TINYINT: número, sem aspas
            elseif (preg_match('/^(nome|name|first_?name|primeiro_nome)$/i', $nome)) $v = 'Mestre';
            elseif (preg_match('/^(sobrenome|last_?name|ultimo_nome)$/i', $nome)) $v = 'Servidor';
            elseif (isset($unicas[$nome])) $v = valor_parecido($modelo[$nome] ?? null, (int)$c['l']);
            elseif (preg_match('/(criado|created|cadastro|data_)/i', $nome) && in_array($c['d'], ['datetime', 'timestamp', 'date'], true)) $v = date('Y-m-d H:i:s');
            elseif ($modelo && array_key_exists($nome, $modelo)) $v = $modelo[$nome];
            elseif ($c['n'] === 'YES' || $c['def'] !== null) continue;
            else $v = in_array($c['d'], ['int', 'bigint', 'tinyint', 'smallint', 'decimal', 'double', 'float', 'bit'], true) ? '0' : '';
            $cols[] = idt($nome); $vals[] = $v === null ? 'NULL' : q($db, (string)$v);
        }
        $ok = $db->query("INSERT INTO $T (" . implode(', ', $cols) . ') VALUES (' . implode(', ', $vals) . ')');
        $acao = 'criado';
    }
    if (!$ok) return ['ok' => false, 'msg' => 'O banco recusou: ' . $db->error];
    $info = ['tabela' => $u['t'], 'coluna_login' => $u['login'], 'senha' => $tipoHash, 'papel' => $papelValor, 'quando' => date('c'), 'banco' => $banco];
    $m['sites'][$n] = $info; salvar_mestre($m);
    return ['ok' => true, 'msg' => "Login mestre $acao no $n (tabela {$u['t']}, senha em $tipoHash" . ($papelValor ? ", perfil $papelValor" : '') . ').', 'info' => $info];
}

function rota_mestre(string $acao, array $entrada, string $EU, string $PAPEL): never {
    if ($PAPEL !== 'admin') erro('Só administradores mexem no login mestre.', 403);
    $m = mestre();
    switch ($acao) {
    case 'mestre_info':
        $sistemas = []; foreach (array_keys(listar_confs()) as $n) $sistemas[$n] = banco_do_site($n);
        resposta(['ok' => true, 'login' => $m['login'], 'senha' => $m['senha'], 'sites' => $m['sites'], 'sistemas' => $sistemas]);
    case 'mestre_salvar': {
        $login = trim((string)($entrada['login'] ?? '')); $senha = (string)($entrada['senha'] ?? '');
        if (!preg_match('/^[A-Za-z0-9._@+-]{3,60}$/', $login)) erro('Login inválido (3 a 60 letras, números, . _ @ + -).');
        if (strlen($senha) < 8) erro('A senha mestre precisa de pelo menos 8 caracteres.');
        $antigo = $m['login'];
        $m['login'] = $login; $m['senha'] = $senha; salvar_mestre($m);
        registrar_acesso($EU, true, 'alterou o login mestre dos sistemas');
        // "todos" = cada site com banco; senão, só os que já tinham o mestre
        $alvos = !empty($entrada['todos']) ? array_keys(array_filter(array_map('banco_do_site', array_combine(array_keys(listar_confs()), array_keys(listar_confs())))))
                                           : array_filter(array_keys($m['sites']), fn($n) => isset(listar_confs()[$n]));
        $res = []; foreach ($alvos as $n) $res[$n] = aplicar_mestre($n, $antigo);
        $ok = count(array_filter($res, fn($r) => $r['ok']));
        resposta(['ok' => true, 'msg' => 'Login mestre salvo' . ($res ? " e cadastrado em $ok de " . count($res) . ' sistema(s).' : '.'), 'resultados' => $res]);
    }
    case 'mestre_aplicar': {
        $alvos = ($entrada['nome'] ?? '') === '*' ? array_keys(listar_confs()) : [(string)($entrada['nome'] ?? '')];
        $res = [];
        foreach ($alvos as $n) { if (!isset(listar_confs()[$n])) erro('Site não encontrado.'); $res[$n] = aplicar_mestre($n); }
        registrar_acesso($EU, true, 'aplicou o login mestre em ' . implode(', ', array_keys($res)));
        resposta(['ok' => true, 'resultados' => $res]);
    }
    }
    erro('ação desconhecida', 404);
}
