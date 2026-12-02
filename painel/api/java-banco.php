<?php
// Apps Java e banco de dados: descobre se o .jar usa MySQL/MariaDB (pelo application.properties/.yml e pelos drivers),
// cria o banco e o usuário próprios do site e entrega ao app (java.env), e explica por que um app não sobe.
// A maioria dos projetos Spring vem com o banco do PC do desenvolvedor (localhost, root, senha do PC): no celular isso
// dá "Access denied" e o app cai em loop. Ver docs/ENVIO-INTELIGENTE.md.
declare(strict_types=1);

/** Lê o .jar: tipo de banco (mysql|postgres|h2|null), nome do banco no projeto, ddl-auto. */
function java_banco_projeto(string $jar): array {
    $r = ['tipo' => null, 'banco_projeto' => null, 'ddl' => null];
    $z = new ZipArchive(); if ($z->open($jar) !== true) return $r;
    $texto = '';
    foreach (['BOOT-INF/classes/', 'WEB-INF/classes/', ''] as $p)
        foreach (['application.properties', 'application.yml', 'application.yaml', 'application-prod.properties', 'application-prod.yml'] as $a)
            if (($c = $z->getFromName($p . $a)) !== false) $texto .= "\n" . $c;
    $libs = '';
    for ($i = 0; $i < $z->numFiles; $i++) { $nm = (string)$z->getNameIndex($i); if (preg_match('#^(BOOT-INF|WEB-INF)/lib/[^/]+\.jar$#', $nm)) $libs .= basename($nm) . "\n"; }
    $z->close();
    if (preg_match('#jdbc:(mysql|mariadb|postgresql|h2)(?::[^/]*)?(?://[^/\s]+/([A-Za-z0-9_$-]+))?#i', $texto, $m)) {
        $t = strtolower($m[1]); $r['tipo'] = $t === 'mariadb' ? 'mysql' : ($t === 'postgresql' ? 'postgres' : $t);
        $r['banco_projeto'] = $m[2] ?? null;
    } elseif (preg_match('/^(mysql-connector|mariadb-java-client)/mi', $libs)) $r['tipo'] = 'mysql';
    elseif (preg_match('/^postgresql-/mi', $libs)) $r['tipo'] = 'postgres';
    if (preg_match('/ddl-auto\s*[=:]\s*([a-z-]+)/i', $texto, $m)) $r['ddl'] = strtolower($m[1]);
    $r['migracoes'] = (bool)preg_match('/^(flyway-core|liquibase-core)/mi', $libs);   // o próprio app cria/atualiza as tabelas
    return $r;
}

function java_env_ler(string $n): array { return @parse_ini_file(HOME_DIR . "/sites/$n/java.env") ?: []; }
function java_tem_banco(string $n): bool { return str_contains((string)(java_env_ler($n)['JAVA_OPTS_EXTRA'] ?? ''), 'spring.datasource.url'); }

/** Roda SQL como root do MariaDB (só pelo socket local do celular). */
function sql_root(string $sql, int $t = 120): array { return rodar_args(['mariadb', '-u', 'root', '-N', '-e', $sql], $t); }
function banco_existe(string $b): bool { [, $o] = sql_root("SHOW DATABASES LIKE '" . addslashes($b) . "'"); return trim($o) === $b; }

/** Copia um banco para outro, contornando o defeito deste MariaDB com nomes de chave estrangeira ("#sql-…"):
 *  cria as tabelas sem as chaves, carrega os dados e recria as chaves com nomes novos. */
function copiar_banco(string $de, string $para): string {
    [$c, $dump, $e] = rodar_args(['mariadb-dump', '-u', 'root', '--single-transaction', '--routines', '--triggers', $de], 300);
    if ($c !== 0) falha("Não consegui ler o banco $de: $e");
    $saida = ''; $alters = []; $tabela = ''; $bloco = null;
    foreach (explode("\n", $dump) as $l) {
        if (preg_match('/^CREATE TABLE `([^`]+)`/', $l, $m)) { $tabela = $m[1]; $bloco = [$l]; continue; }
        if ($bloco !== null) {
            if (str_starts_with($l, ')')) {
                $fica = [];
                foreach (array_slice($bloco, 1) as $x) {
                    if (preg_match('/^\s*CONSTRAINT `[^`]*` FOREIGN KEY \(`([^`]+)`\) (REFERENCES .*?),?\s*$/', $x, $f))
                        $alters[] = "ALTER TABLE `$tabela` ADD CONSTRAINT `fk_{$tabela}_{$f[1]}` FOREIGN KEY (`{$f[1]}`) {$f[2]};";
                    else $fica[] = $x;
                }
                if ($fica) $fica[count($fica) - 1] = rtrim(rtrim($fica[count($fica) - 1]), ',');
                $saida .= $bloco[0] . "\n" . implode("\n", $fica) . "\n" . $l . "\n"; $bloco = null; continue;
            }
            $bloco[] = $l; continue;
        }
        $saida .= $l . "\n";
    }
    $tmp = DATA . '/tmp/copia-' . bin2hex(random_bytes(4)) . '.sql'; file_put_contents($tmp, $saida); @chmod($tmp, 0600);
    [$c, , $e] = rodar_args(['mariadb', '-u', 'root', $para], 600, ['stdin_arquivo' => $tmp]); @unlink($tmp);
    if ($c !== 0) falha("A cópia de $de falhou: $e");
    $chaves = 0; foreach ($alters as $a) { [$c] = sql_root("USE `$para`; $a"); if ($c === 0) $chaves++; }
    return "dados copiados de $de" . ($alters ? " ($chaves de " . count($alters) . ' ligações entre tabelas)' : '');
}

/**
 * Garante o banco do site e entrega ao app (JAVA_OPTS_EXTRA do java.env). Não mexe se o app já tem banco configurado.
 * $copiar: nome de um banco existente para copiar os dados (ou '' para começar vazio). Devolve a frase para a pessoa.
 */
function garantir_banco_java(string $n, string $copiar = ''): string {
    if (java_tem_banco($n)) return '';
    $base = substr(str_replace('-', '_', $n), 0, 28);
    $banco = $base; for ($i = 2; banco_existe($banco); $i++) $banco = substr($base, 0, 25) . "_$i";   // nunca usa um banco de outro sistema
    $usuario = substr($banco, 0, 32);
    $senha = substr(preg_replace('/[^A-Za-z0-9]/', '', base64_encode(random_bytes(30))), 0, 24);
    [$c, , $e] = sql_root("CREATE DATABASE `$banco` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    if ($c !== 0) falha('Não consegui criar o banco do app: ' . $e);
    $msg = "banco $banco criado" . ($copiar === '' ? ' (vazio: o app cria as tabelas se usar ddl-auto=update)' : '');
    if ($copiar !== '') {
        if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', $copiar) || !banco_existe($copiar)) falha("O banco $copiar não existe.");
        $msg = "banco $banco criado, " . copiar_banco($copiar, $banco);
    }
    foreach (['127.0.0.1', 'localhost'] as $h)
        sql_root("CREATE USER IF NOT EXISTS '$usuario'@'$h' IDENTIFIED BY '$senha'; ALTER USER '$usuario'@'$h' IDENTIFIED BY '$senha'; GRANT ALL PRIVILEGES ON `$banco`.* TO '$usuario'@'$h'; FLUSH PRIVILEGES;");
    // mesmas opções do app que já funciona no celular (dialeto fixo: não depende de ler metadados na subida)
    $opts = "-Dspring.datasource.url=jdbc:mysql://127.0.0.1:3306/$banco?serverTimezone=America/Sao_Paulo -Dspring.datasource.username=$usuario"
        . " -Dspring.datasource.password=$senha -Dspring.jpa.show-sql=false -Dspring.jpa.database-platform=org.hibernate.dialect.MariaDBDialect"
        . ' -Dspring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access=false -Dspring.devtools.restart.enabled=false';
    java_env_acrescentar($n, $opts);
    return $msg;
}
/** Acrescenta opções do Java (-Dchave=valor) ao JAVA_OPTS_EXTRA do java.env do site. */
function java_env_acrescentar(string $n, string $opts): void {
    $f = HOME_DIR . "/sites/$n/java.env"; $env = (string)@file_get_contents($f);
    $antes = trim((string)(java_env_ler($n)['JAVA_OPTS_EXTRA'] ?? ''));
    $linha = 'JAVA_OPTS_EXTRA="' . trim($antes . ' ' . $opts) . '"';
    $env = preg_match('/^JAVA_OPTS_EXTRA=.*$/m', $env) ? preg_replace('/^JAVA_OPTS_EXTRA=.*$/m', str_replace('$', '\\$', $linha), $env) : rtrim($env) . "\n$linha\n";
    file_put_contents($f, $env); @chmod($f, 0600);
}
/**
 * O banco do app foi criado pelo painel e ainda não tem nenhuma tabela, e o app espera as tabelas prontas (ddl-auto=validate,
 * none ou sem dizer — o padrão do Spring com MySQL) sem trazer migrações (Flyway/Liquibase): sem ajuda ele para em
 * "Schema validation: missing table" e nunca sobe. Liga a criação das tabelas pelo próprio Hibernate (ddl-auto=update),
 * que monta o banco a partir das classes do app. Devolve a frase para a pessoa ('' quando não precisou mexer).
 */
function java_tabelas_automaticas(string $n, array $proj): string {
    if (!empty($proj['migracoes']) || in_array($proj['ddl'] ?? '', ['update', 'create', 'create-drop'], true)) return '';
    $opts = (string)(java_env_ler($n)['JAVA_OPTS_EXTRA'] ?? '');
    if (str_contains($opts, 'hibernate.ddl-auto')) return '';
    if (!preg_match('#jdbc:mysql://127\.0\.0\.1:3306/([A-Za-z0-9_]+)#', $opts, $m)) return '';   // banco que não é do painel: não mexe
    [$c, $qt] = sql_root("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='{$m[1]}'");
    if ($c !== 0 || trim($qt) !== '0') return '';
    java_env_acrescentar($n, '-Dspring.jpa.hibernate.ddl-auto=update');
    return 'o banco estava vazio: o próprio app cria as tabelas na primeira subida';
}

/** Lê o fim do log do app (desde a última subida) e diz em português por que ele não sobe. */
function java_diagnostico(string $n): array {
    $log = HOME_DIR . "/sites/$n/logs/app.log";
    $t = (string)@shell_exec('tail -c 60000 ' . escapeshellarg($log) . ' 2>/dev/null');
    $p = strrpos($t, '=== '); if ($p !== false) $t = substr($t, $p);
    $casos = [
        '/Access denied for user/i' => ['banco', 'O banco de dados recusou o usuário do app (o projeto veio com o usuário e a senha do PC). Publique o .jar de novo: o painel cria o banco do site e entrega ao app.'],
        '/Unknown database/i' => ['banco', 'O banco que o app procura não existe no celular. Publique o .jar de novo para o painel criar o banco do site.'],
        '/Communications link failure|Connection refused.*3306|Could not create connection to database/i' => ['banco', 'O app não conseguiu falar com o MariaDB. Veja se o banco está ligado em Visão geral → serviços.'],
        '/org\.postgresql|jdbc:postgresql/i' => ['postgres', 'Este app usa PostgreSQL, e o celular só tem MariaDB/MySQL. Troque o banco do projeto para MySQL/MariaDB.'],
        '/OutOfMemoryError|Java heap space|GC overhead limit/i' => ['memoria', 'Faltou memória para o app. Aumente a memória do app em Configurações do site ou pare outros apps Java.'],
        '/UnsupportedClassVersionError|has been compiled by a more recent version/i' => ['java', 'O .jar foi gerado para um Java mais novo que o do celular (21). Gere com Java 17 ou 21.'],
        '/Address already in use|Port \d+ (was )?already in use|BindException/i' => ['porta', 'A porta interna do app já está em uso. Reinicie o app; se continuar, reinicie o celular.'],
        '/no main manifest attribute|Could not find or load main class/i' => ['jar', 'O .jar não é executável. Gere com "mvn package" (Spring Boot) ou "gradle bootJar".'],
    ];
    foreach ($casos as $re => [$tipo, $msg]) if (preg_match($re, $t)) return ['tipo' => $tipo, 'msg' => $msg];
    if (preg_match_all('/^Caused by: (.{0,180})/m', $t, $m)) return ['tipo' => 'outro', 'msg' => 'Erro do app: ' . end($m[1])];
    if (preg_match('/(Killed|Terminated)/', $t)) return ['tipo' => 'memoria', 'msg' => 'O Android encerrou o app (provavelmente por falta de memória). Pare outros apps Java ou diminua a memória deste.'];
    return ['tipo' => 'desconhecido', 'msg' => 'O app parou sem deixar o motivo no log. Veja a aba logs do site.'];
}
