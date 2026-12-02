<?php
// Utilitários do painel que não dependem de mais nada: JSON com trava e execução de programas.
// Ficam fora do index.php para poderem ser testados (testes/unidade, rodados no CI e no celular).
// Precisam das constantes HOME_DIR e PREFIX (o index.php define; os testes também).
declare(strict_types=1);

// ---------------------------------------------------------------- JSON
function ler_json(string $f, $padrao = []) { $s = @file_get_contents($f); $j = $s ? json_decode($s, true) : null; return is_array($j) ? $j : $padrao; }
// Grava por arquivo temporário PRÓPRIO de cada processo (o nome fixo "$f.tmp" fazia dois gravadores pisarem um no outro) e renomeia (atômico).
function gravar_json(string $f, $d): void {
    $tmp = $f . '.' . getmypid() . '.' . bin2hex(random_bytes(3)) . '.tmp';
    if (file_put_contents($tmp, json_encode($d, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) === false) { @unlink($tmp); return; }
    if (!@rename($tmp, $f)) @unlink($tmp);
}
// Ler-alterar-gravar sem perder a alteração de outro processo: segura uma trava (flock) do arquivo durante a troca.
// A função $fn recebe o conteúdo atual e devolve o novo. Faça aqui só o que é rápido (nada de rede ou git).
function atualizar_json(string $f, callable $fn, $padrao = []): array {
    $h = @fopen($f . '.lock', 'c');
    if ($h) flock($h, LOCK_EX);   // sem a pasta gravável, segue sem trava (como antes) em vez de travar o painel
    try { $novo = $fn(ler_json($f, $padrao)); gravar_json($f, $novo); return $novo; }
    finally { if ($h) { flock($h, LOCK_UN); fclose($h); } }
}

// ---------------------------------------------------------------- ZIP
// Um .zip pequeno pode explodir ao abrir (700 KB → 700 MB) e encher o armazenamento do celular. Todo extrator passa por aqui.
const ZIP_MAX_BYTES = 512 * 1024 * 1024;   // tamanho total DEPOIS de descompactado
const ZIP_MAX_ARQUIVOS = 20000;
// Confere os limites de um ZIP aberto, ANTES de extrair. Devolve a mensagem de erro, ou null se está dentro dos limites.
function zip_limites(ZipArchive $z): ?string {
    if ($z->numFiles > ZIP_MAX_ARQUIVOS) return 'ZIP com arquivos demais (' . $z->numFiles . '; o máximo é ' . ZIP_MAX_ARQUIVOS . ').';
    $declarado = 0; for ($i = 0; $i < $z->numFiles; $i++) $declarado += (int)($z->statIndex($i)['size'] ?? 0);
    if ($declarado > ZIP_MAX_BYTES) return 'O ZIP ficaria com ' . round($declarado / 1048576) . ' MB depois de aberto; o máximo é ' . (ZIP_MAX_BYTES / 1048576) . ' MB.';
    return null;
}
// Copia uma entrada do ZIP contando o que realmente sai (o tamanho declarado no zip pode mentir). $total acumula entre as entradas.
// Devolve false se passou do teto (quem chamou apaga o que já extraiu).
function zip_copiar($entrada, $saida, int &$total): bool {
    while (!feof($entrada)) {
        $b = fread($entrada, 262144); if ($b === false || $b === '') break;
        $total += strlen($b); if ($total > ZIP_MAX_BYTES) return false;
        fwrite($saida, $b);
    }
    return true;
}

// ---------------------------------------------------------------- executar programas
function bash_caminho(): string {   // no celular é o do Termux; fora dele (CI, PC) o do sistema
    foreach ([PREFIX . '/bin/bash', '/bin/bash', '/usr/bin/bash', '/data/data/com.termux/files/usr/bin/bash'] as $b) if (is_file($b)) return $b;
    return 'bash';
}
function ambiente_exec(): array {
    $bin = PREFIX . '/bin';
    return ['PATH' => is_dir($bin) ? $bin : (getenv('PATH') ?: '/usr/bin:/bin'), 'HOME' => HOME_DIR, 'PREFIX' => PREFIX, 'TMPDIR' => PREFIX . '/tmp', 'LANG' => 'C.UTF-8',
            'ANDROID_DATA' => '/data', 'ANDROID_ROOT' => '/system', 'TZ' => 'America/Sao_Paulo'];
}
// Núcleo: $cmd é a lista [programa, arg1, ...] (proc_open em forma de lista: nenhum shell no meio).
// $opc: env (variáveis extras), saida (arquivo que recebe a saída padrão), stdin_arquivo (arquivo lido como entrada).
function executar(array $cmd, int $timeout, array $opc = []): array {
    $desc = [1 => isset($opc['saida']) ? ['file', $opc['saida'], 'w'] : ['pipe', 'w'], 2 => ['pipe', 'w']];
    if (isset($opc['stdin_arquivo'])) $desc[0] = ['file', $opc['stdin_arquivo'], 'r'];
    $p = @proc_open($cmd, $desc, $pipes, is_dir(HOME_DIR) ? HOME_DIR : null, ($opc['env'] ?? []) + ambiente_exec());
    if (!is_resource($p)) return [127, '', 'falha ao executar'];
    foreach ([1, 2] as $i) if (isset($pipes[$i])) stream_set_blocking($pipes[$i], false);
    $out = $err = ''; $ini = time();
    $ler = function () use (&$pipes, &$out, &$err) {
        if (isset($pipes[1])) $out .= stream_get_contents($pipes[1]);
        if (isset($pipes[2])) $err .= stream_get_contents($pipes[2]);
    };
    while (true) {
        $ler();
        $st = proc_get_status($p);
        if (!$st['running']) { $ler(); $code = $st['exitcode']; break; }
        if (time() - $ini > $timeout) { proc_terminate($p, 9); $code = 124; break; }
        usleep(20000);
    }
    foreach ([1, 2] as $i) if (isset($pipes[$i])) fclose($pipes[$i]);
    proc_close($p);
    return [$code, trim($out), trim($err)];
}
// Texto de comando para o shell (pipelines, redirecionamentos, &&). Quem monta o texto é responsável por escapar cada valor
// variável com escapeshellarg()/sh_cmd(); para programa + argumentos simples, prefira rodar_args().
function rodar(string $cmd, int $timeout = 60): array { return executar([bash_caminho(), '-c', $cmd], $timeout); }
// Programa + argumentos, SEM shell: cada argumento chega como está (espaço, aspas, $(), ; e `` não significam nada).
// Devolve [código, saída, erro] como rodar(). opc: env, saida, stdin_arquivo (ver executar) e ulimit_f (teto, em KB, de tamanho de arquivo gravado).
function rodar_args(array $argv, int $timeout = 60, array $opc = []): array {
    if (!$argv) return [127, '', 'comando vazio'];
    $argv = array_map('strval', array_values($argv));
    if (!str_contains($argv[0], '/') && is_file($c = PREFIX . '/bin/' . $argv[0])) $argv[0] = $c;
    if (isset($opc['ulimit_f'])) $argv = [bash_caminho(), '-c', 'ulimit -f "$1"; shift; exec "$@"', '_', (string)(int)$opc['ulimit_f'], ...$argv];   // os argumentos seguem como parâmetros do bash, não como texto
    return executar($argv, $timeout, $opc);
}
// Lista de argumentos -> texto seguro para o shell (todos escapados).
function sh_cmd(array $argv): string { return implode(' ', array_map(fn($a) => escapeshellarg((string)$a), $argv)); }
// Roda em segundo plano, sobrevivendo ao fim da requisição (ex.: reiniciar o próprio PHP).
function rodar_solto(string $cmd): void { rodar('nohup bash -c ' . escapeshellarg('sleep 1; ' . $cmd) . ' >/dev/null 2>&1 &', 5); }
// Apaga arquivos/pastas sem passar por shell. Recusa caminho vazio e a raiz.
function rm_rf(string ...$caminhos): void {
    $ok = array_values(array_filter($caminhos, fn($c) => $c !== '' && $c !== '/' && $c !== '.'));
    if ($ok) rodar_args(['rm', '-rf', '--', ...$ok], 120);
}
