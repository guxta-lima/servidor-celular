<?php
// Manutenção do servidor: backups automáticos, atualizar pelo painel, avisos fora do PC (Telegram / ntfy)
// e login em duas etapas (código de 6 dígitos de um app autenticador).
declare(strict_types=1);

const BACKUP_DIR = HOME_DIR . '/backups';
const BACKUP_CFG = DATA . '/backup.json';
const AVISOS_CFG = DATA . '/avisos.json';
// De onde vêm as versões do servidor ("dono/repositório" no GitHub). Quem usar uma cópia do projeto (fork) troca no
// config.env (REPO_GITHUB=...). Padrão: o projeto original.
define('REPO_GITHUB', preg_match('~^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$~', cfg('REPO_GITHUB', '')) ? cfg('REPO_GITHUB') : 'guxta-lima/servidor-celular');
// Versão deste código. Sobe junto com cada versão publicada (tag vX.Y.Z no GitHub).
const VERSAO_SERVIDOR = '2.8.6';

// =====================================================================================================
// Backups (o trabalho pesado é do script celular/bin/backup; aqui é agenda, lista e download)
// =====================================================================================================
function backup_config(): array { return ler_json(BACKUP_CFG, []) + ['ligado' => true, 'hora' => 3, 'manter' => 7]; }
function backup_estado(): array { return ler_json(BACKUP_DIR . '/estado.json', []); }
function backup_rodando(): bool { $p = (int)@file_get_contents(BACKUP_DIR . '/.rodando'); return $p > 0 && file_exists("/proc/$p"); }
function backup_lista(): array {
    $l = [];
    foreach (glob(BACKUP_DIR . '/backup-*.tar.gz') ?: [] as $f) $l[] = ['nome' => basename($f), 'tamanho' => filesize($f), 'quando' => date('c', filemtime($f))];
    usort($l, fn($a, $b) => strcmp($b['nome'], $a['nome']));
    return $l;
}
function backup_iniciar(): void { rodar_solto('BACKUP_MANTER=' . (int)backup_config()['manter'] . ' backup'); }

/** Chamado pelo vigia a cada minuto: faz o backup do dia (a partir da hora marcada) e alerta se falhou/atrasou. */
function backup_vigiar(array &$e, callable $add): void {
    $c = backup_config(); if (!$c['ligado']) return;
    $est = backup_estado(); $ultimo = isset($est['quando']) ? (int)strtotime($est['quando']) : 0;
    if ((int)date('G') >= (int)$c['hora'] && date('Y-m-d', $ultimo ?: 0) !== date('Y-m-d') && !backup_rodando()
        && ($e['contadores']['backup_tentado'] ?? 0) < time() - 3600) {
        $e['contadores']['backup_tentado'] = time(); backup_iniciar();
    }
    if (($est['resultado'] ?? '') === 'erro') $add('backup', 'aviso', 'O backup falhou', (string)($est['msg'] ?? ''));
    elseif ($ultimo && $ultimo < time() - 36 * 3600) $add('backup', 'aviso', 'Backup atrasado', 'O último é de ' . date('d/m H:i', $ultimo) . '. Veja Sistema → backups.');
}

// =====================================================================================================
// Atualizar o servidor (script celular/bin/atualizar-servidor)
// =====================================================================================================
function versao_atual(): array { return ['versao' => 'v' . VERSAO_SERVIDOR] + ler_json(DATA . '/versao.json', []); }
function versao_github(bool $forcar = false): array {
    $cache = DATA . '/versao-github.json'; $c = ler_json($cache, []);
    if (!$forcar && ($c['t'] ?? 0) > time() - 3600) return $c;
    [$cod, $out] = rodar('curl -fsS -m 15 -H "User-Agent: servidor-celular" https://api.github.com/repos/' . REPO_GITHUB . '/releases/latest', 20);
    $j = $cod === 0 ? json_decode($out, true) : null;
    if (!is_array($j) || empty($j['tag_name'])) return $c + ['erro' => 'não consegui consultar o GitHub agora'];
    $c = ['t' => time(), 'tag' => $j['tag_name'], 'nome' => $j['name'] ?? $j['tag_name'], 'url' => $j['html_url'] ?? '',
          'notas' => mb_substr((string)($j['body'] ?? ''), 0, 1500), 'publicada' => $j['published_at'] ?? null];
    gravar_json($cache, $c); return $c;
}
function versao_maior(string $a, ?string $b): bool { return $b === null || version_compare(ltrim($a, 'v'), ltrim($b, 'v'), '>'); }

// =====================================================================================================
// Avisos fora do PC: Telegram (bot) e ntfy (app de notificações, sem cadastro)
// =====================================================================================================
function avisos_config(): array {
    return ler_json(AVISOS_CFG, []) + ['telegram_token' => '', 'telegram_chat' => '', 'ntfy_topico' => '', 'ntfy_servidor' => 'https://ntfy.sh',
                                       'nivel' => 'aviso', 'resolvidos' => true];
}
function avisos_ligados(array $c): bool { return ($c['telegram_token'] !== '' && $c['telegram_chat'] !== '') || $c['ntfy_topico'] !== ''; }

/** Monta os comandos curl de envio. $prioridade: critico | aviso | info */
function avisos_comandos(array $c, string $titulo, string $texto, string $prioridade): array {
    $nome = NOME_APARELHO; $cmds = [];
    if ($c['telegram_token'] !== '' && $c['telegram_chat'] !== '') {
        $icone = ['critico' => '🔴', 'aviso' => '🟡', 'info' => '🟢'][$prioridade] ?? '🔔';
        $msg = "$icone $titulo\n$texto\n— $nome";
        $cmds[] = 'curl -s -m 15 -o /dev/null -w "%{http_code}" ' . escapeshellarg('https://api.telegram.org/bot' . $c['telegram_token'] . '/sendMessage')
            . ' --data-urlencode ' . escapeshellarg('chat_id=' . $c['telegram_chat']) . ' --data-urlencode ' . escapeshellarg('text=' . $msg);
    }
    if ($c['ntfy_topico'] !== '') {
        $pri = ['critico' => 'urgent', 'aviso' => 'high', 'info' => 'default'][$prioridade] ?? 'default';
        $tag = ['critico' => 'rotating_light', 'aviso' => 'warning', 'info' => 'white_check_mark'][$prioridade] ?? 'bell';
        $cmds[] = 'curl -s -m 15 -o /dev/null -w "%{http_code}" -H ' . escapeshellarg('Title: ' . $titulo . ' (' . $nome . ')')
            . ' -H ' . escapeshellarg('Priority: ' . $pri) . ' -H ' . escapeshellarg('Tags: ' . $tag)
            . ' -d ' . escapeshellarg($texto ?: $titulo) . ' ' . escapeshellarg(rtrim($c['ntfy_servidor'], '/') . '/' . $c['ntfy_topico']);
    }
    return $cmds;
}
/** Chamado pelo vigia com os alertas novos e os críticos que se resolveram. Não espera o envio (segundo plano). */
function avisos_enviar(array $novos, array $resolvidos): void {
    $c = avisos_config(); if (!avisos_ligados($c)) return;
    $min = $c['nivel'] === 'critico' ? ['critico'] : ['critico', 'aviso'];
    foreach ($novos as $a) if (in_array($a['nivel'], $min, true))
        foreach (avisos_comandos($c, $a['titulo'], (string)($a['det'] ?? ''), $a['nivel']) as $cmd) rodar_solto($cmd);
    if ($c['resolvidos']) foreach ($resolvidos as $a)
        foreach (avisos_comandos($c, 'Resolvido: ' . $a['titulo'], 'Voltou ao normal às ' . date('H:i') . '.', 'info') as $cmd) rodar_solto($cmd);
}

// =====================================================================================================
// Login em duas etapas (TOTP, RFC 6238: 6 dígitos a cada 30 s — Google Authenticator, Authy, Microsoft…)
// =====================================================================================================
function base32_codificar(string $b): string {
    $a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $o = '';
    foreach (str_split($b) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    foreach (str_split($bits, 5) as $p) $o .= $a[bindec(str_pad($p, 5, '0'))];
    return $o;
}
function base32_decodificar(string $s): string {
    $a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $o = '';
    foreach (str_split(strtoupper(preg_replace('/[^A-Za-z2-7]/', '', $s))) as $c) $bits .= str_pad(decbin(strpos($a, $c)), 5, '0', STR_PAD_LEFT);
    foreach (str_split($bits, 8) as $p) if (strlen($p) === 8) $o .= chr(bindec($p));
    return $o;
}
function totp_codigo(string $segredo, int $passo): string {
    $h = hash_hmac('sha1', pack('N*', 0, $passo), base32_decodificar($segredo), true);
    $o = ord($h[19]) & 0xf;
    $n = ((ord($h[$o]) & 0x7f) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
    return str_pad((string)($n % 1000000), 6, '0', STR_PAD_LEFT);
}
/** Aceita o código atual e o de 30 s antes/depois (relógio do celular um pouco fora). Não deixa reusar o mesmo código. */
function totp_conferir(string $user, string $segredo, string $codigo): bool {
    $codigo = preg_replace('/\D/', '', $codigo); if (strlen($codigo) !== 6) return false;
    $agora = intdiv(time(), 30);
    foreach ([0, -1, 1] as $d) {
        $p = $agora + $d;
        if (hash_equals(totp_codigo($segredo, $p), $codigo)) {
            // "já foi usado?" e "marcar como usado" numa tacada só, com trava: dois pedidos simultâneos com o mesmo código
            // liam os dois "ainda não usado" e os dois entravam (replay).
            $aceito = false;
            atualizar_json(DATA . '/totp-usados.json', function (array $usados) use ($user, $p, &$aceito) {
                if (($usados[$user] ?? 0) < $p) { $usados[$user] = $p; $aceito = true; }
                return $usados;
            });
            return $aceito;
        }
    }
    return false;
}
function totp_ativo(array $u): bool { return !empty($u['totp']) && !empty($u['totp_ativo']); }

// =====================================================================================================
// Rotas
// =====================================================================================================
function rota_manutencao(string $acao, array $entrada, string $EU, string $PAPEL, string $metodo): never {
    // duas etapas: cada um mexe na própria conta (qualquer papel)
    if (str_starts_with($acao, 'totp_')) {
        $us = usuarios(); $u = $us[$EU];
        switch ($acao) {
        case 'totp_info': resposta(['ok' => true, 'ativo' => totp_ativo($u)]);
        case 'totp_gerar': {
            if (totp_ativo($u)) erro('O login em duas etapas já está ligado. Desligue antes de gerar outro.');
            $s = base32_codificar(random_bytes(20));
            atualizar_usuarios(function (array $us) use ($EU, $s) { $us[$EU]['totp'] = $s; $us[$EU]['totp_ativo'] = false; return $us; });
            $rotulo = rawurlencode(NOME_APARELHO . ':' . $EU);
            resposta(['ok' => true, 'segredo' => $s, 'uri' => "otpauth://totp/$rotulo?secret=$s&issuer=" . rawurlencode('Servidor no celular') . '&digits=6&period=30']);
        }
        case 'totp_ativar': {
            if (empty($u['totp'])) erro('Gere o código QR primeiro.');
            if (!totp_conferir($EU, $u['totp'], (string)($entrada['codigo'] ?? ''))) erro('Código errado. Confira se o relógio do celular está certo e use o código que aparece agora.');
            atualizar_usuarios(function (array $us) use ($EU) { $us[$EU]['totp_ativo'] = true; return $us; });
            registrar_acesso($EU, true, 'ligou o login em duas etapas');
            resposta(['ok' => true, 'msg' => 'Login em duas etapas ligado. A partir de agora o painel pede o código no login.']);
        }
        case 'totp_desativar': {
            if (!totp_ativo($u)) resposta(['ok' => true, 'msg' => 'Já estava desligado.']);
            if (!totp_conferir($EU, $u['totp'], (string)($entrada['codigo'] ?? ''))) erro('Código errado.');
            atualizar_usuarios(function (array $us) use ($EU) { unset($us[$EU]['totp'], $us[$EU]['totp_ativo']); return $us; });
            registrar_acesso($EU, true, 'desligou o login em duas etapas');
            resposta(['ok' => true, 'msg' => 'Login em duas etapas desligado.']);
        }
        }
        erro('ação desconhecida', 404);
    }

    // app Android do painel (qualquer papel): o que o dono deixou no servidor ou o da última versão no GitHub
    if ($acao === 'app_android') {
        $local = is_file(__DIR__ . '/../public/app.apk');
        resposta(['ok' => true, 'url' => $local ? 'app.apk' : 'https://github.com/' . REPO_GITHUB . '/releases/latest/download/ServidorCelular-Painel.apk']);
    }

    if ($PAPEL !== 'admin') erro('Só administradores mexem nisso.', 403);
    switch ($acao) {
    // ---- backups ----
    case 'backup_info':
        resposta(['ok' => true, 'config' => backup_config(), 'estado' => backup_estado(), 'rodando' => backup_rodando(), 'lista' => backup_lista(),
                  'livre' => (int)disk_free_space(HOME_DIR)]);
    case 'backup_agora':
        if (backup_rodando()) erro('Já tem um backup rodando.');
        backup_iniciar(); registrar_acesso($EU, true, 'pediu um backup');
        resposta(['ok' => true, 'msg' => 'Backup começou. Leva menos de 1 minuto.']);
    case 'backup_config': {
        $c = backup_config();
        if (isset($entrada['ligado'])) $c['ligado'] = (bool)$entrada['ligado'];
        if (isset($entrada['hora'])) $c['hora'] = max(0, min(23, (int)$entrada['hora']));
        if (isset($entrada['manter'])) $c['manter'] = max(1, min(30, (int)$entrada['manter']));
        gravar_json(BACKUP_CFG, $c); registrar_acesso($EU, true, 'alterou a agenda de backup');
        resposta(['ok' => true, 'msg' => 'Agenda de backup salva.', 'config' => $c]);
    }
    case 'backup_baixar': {
        $n = basename((string)($_GET['nome'] ?? ''));
        if (!preg_match('/^backup-\d{4}-\d\d-\d\d-\d{4}\.tar\.gz$/', $n) || !is_file(BACKUP_DIR . "/$n")) erro('Backup não encontrado.', 404);
        registrar_acesso($EU, true, "baixou o backup $n");
        header('Content-Type: application/gzip'); header('Content-Disposition: attachment; filename="' . NOME_APARELHO . '-' . $n . '"');
        header('Content-Length: ' . filesize(BACKUP_DIR . "/$n")); header('X-Accel-Buffering: no');
        readfile(BACKUP_DIR . "/$n"); exit;
    }
    case 'backup_apagar': {
        $n = basename((string)($entrada['nome'] ?? ''));
        if (!preg_match('/^backup-\d{4}-\d\d-\d\d-\d{4}\.tar\.gz$/', $n) || !is_file(BACKUP_DIR . "/$n")) erro('Backup não encontrado.');
        unlink(BACKUP_DIR . "/$n");
        $lista = backup_lista(); if ($lista) @symlink($lista[0]['nome'], BACKUP_DIR . '/ultimo.tar.gz.novo') && rename(BACKUP_DIR . '/ultimo.tar.gz.novo', BACKUP_DIR . '/ultimo.tar.gz');
        registrar_acesso($EU, true, "apagou o backup $n");
        resposta(['ok' => true, 'msg' => 'Backup apagado.']);
    }

    // ---- atualizar ----
    case 'atualizar_info': {
        $g = versao_github(!empty($_GET['forcar'])); $v = versao_atual();
        resposta(['ok' => true, 'atual' => $v, 'github' => $g, 'tem_nova' => !empty($g['tag']) && versao_maior($g['tag'], $v['versao']),
                  'estado' => ler_json(DATA . '/atualizacao.json', [])]);
    }
    case 'atualizar_aplicar': {
        $tag = (string)($entrada['versao'] ?? '');
        if (!preg_match('/^v?\d+\.\d+(\.\d+)?$/', $tag)) erro('Versão inválida.');
        if (!versao_maior($tag, 'v' . VERSAO_SERVIDOR)) erro("A $tag não é mais nova que a instalada (v" . VERSAO_SERVIDOR . ').');
        @unlink(DATA . '/atualizacao.json');
        rodar_solto('REPO_GITHUB=' . escapeshellarg(REPO_GITHUB) . ' atualizar-servidor ' . escapeshellarg($tag));
        registrar_acesso($EU, true, "atualizou o servidor para $tag");
        resposta(['ok' => true, 'msg' => "Atualizando para {$tag}…"]);
    }
    case 'atualizar_estado': resposta(['ok' => true, 'estado' => ler_json(DATA . '/atualizacao.json', [])]);

    // ---- avisos ----
    case 'avisos_info': {
        $c = avisos_config();
        resposta(['ok' => true, 'telegram_tem_token' => $c['telegram_token'] !== '', 'telegram_chat' => $c['telegram_chat'],
                  'ntfy_topico' => $c['ntfy_topico'], 'ntfy_servidor' => $c['ntfy_servidor'], 'nivel' => $c['nivel'], 'resolvidos' => $c['resolvidos'],
                  'sugestao_topico' => 'servidor-' . bin2hex(random_bytes(6))]);
    }
    case 'avisos_salvar': {
        $c = avisos_config();
        if (array_key_exists('telegram_token', $entrada) && (string)$entrada['telegram_token'] !== '•••') {
            $t = trim((string)$entrada['telegram_token']);
            if ($t !== '' && !preg_match('/^\d+:[A-Za-z0-9_-]{30,}$/', $t)) erro('O token do Telegram tem o formato 123456789:ABC… (copie inteiro da mensagem do BotFather).');
            $c['telegram_token'] = $t;
        }
        if (array_key_exists('telegram_chat', $entrada)) $c['telegram_chat'] = preg_replace('/[^\d-]/', '', (string)$entrada['telegram_chat']);
        if (array_key_exists('ntfy_topico', $entrada)) {
            $t = trim((string)$entrada['ntfy_topico']);
            if ($t !== '' && !preg_match('/^[A-Za-z0-9_-]{6,64}$/', $t)) erro('O tópico do ntfy usa só letras, números, - e _ (6 a 64).');
            $c['ntfy_topico'] = $t;
        }
        if (!empty($entrada['ntfy_servidor'])) {
            $s = rtrim(trim((string)$entrada['ntfy_servidor']), '/');
            if (!preg_match('~^https://[a-z0-9.-]+(:\d+)?$~i', $s)) erro('Servidor do ntfy: use https://… (padrão https://ntfy.sh).');
            $c['ntfy_servidor'] = $s;
        }
        if (isset($entrada['nivel'])) $c['nivel'] = $entrada['nivel'] === 'critico' ? 'critico' : 'aviso';
        if (isset($entrada['resolvidos'])) $c['resolvidos'] = (bool)$entrada['resolvidos'];
        gravar_json(AVISOS_CFG, $c); @chmod(AVISOS_CFG, 0600);
        registrar_acesso($EU, true, 'alterou os avisos fora do PC');
        resposta(['ok' => true, 'msg' => avisos_ligados($c) ? 'Avisos salvos e ligados.' : 'Salvo. Os avisos ficam desligados até configurar Telegram ou ntfy.']);
    }
    case 'avisos_telegram_chat': {
        // depois de mandar "oi" para o bot, descobre o número do chat sozinho
        $c = avisos_config(); if ($c['telegram_token'] === '') erro('Salve o token do bot primeiro.');
        [$cod, $out] = rodar('curl -s -m 15 ' . escapeshellarg('https://api.telegram.org/bot' . $c['telegram_token'] . '/getUpdates'), 20);
        $j = json_decode($out, true);
        if (!($j['ok'] ?? false)) erro('O Telegram recusou o token. Confira se copiou inteiro.');
        $chat = null; foreach (array_reverse($j['result'] ?? []) as $u) { $chat = $u['message']['chat']['id'] ?? $u['my_chat_member']['chat']['id'] ?? null; if ($chat) break; }
        if (!$chat) erro('Ainda não recebi nenhuma mensagem. Abra o seu bot no Telegram, toque em Começar (ou mande "oi") e tente de novo.');
        $c['telegram_chat'] = (string)$chat; gravar_json(AVISOS_CFG, $c); @chmod(AVISOS_CFG, 0600);
        resposta(['ok' => true, 'chat' => (string)$chat, 'msg' => 'Chat encontrado e salvo.']);
    }
    case 'avisos_testar': {
        $c = avisos_config(); if (!avisos_ligados($c)) erro('Configure o Telegram ou o ntfy primeiro.');
        $res = [];
        foreach (avisos_comandos($c, 'Teste de aviso', 'Se você está lendo isto, os avisos do servidor chegam aqui. ✔', 'info') as $cmd) {
            [, $out] = rodar($cmd, 20); $res[] = str_contains($cmd, 'telegram') ? ['canal' => 'Telegram', 'ok' => $out === '200', 'cod' => $out]
                                                                                 : ['canal' => 'ntfy', 'ok' => $out === '200', 'cod' => $out];
        }
        resposta(['ok' => true, 'resultados' => $res]);
    }
    }
    erro('ação desconhecida', 404);
}
