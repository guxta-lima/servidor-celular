<?php
// Vigia: confere o servidor a cada minuto (script ~/painel/bin/vigia, ligado no boot), abre e fecha alertas
// e tenta consertar sozinho o que dá (serviço que caiu, app Java que morreu). O sininho do painel mostra tudo.
//
// Alerta = [chave, nivel (critico|aviso|info), titulo, detalhe]. Fica "aberto" enquanto o problema existe e
// vira "resolvido" quando some. Cada abertura entra no histórico (é o que conta como notificação nova).
declare(strict_types=1);

const ALERTAS_JSON = DATA . '/alertas.json';
const LIDOS_JSON = DATA . '/alertas_lidos.json';
const PARADOS_JSON = DATA . '/parados.json'; // serviços parados de propósito pelo painel (o vigia não religa)

function alertas_estado(): array { return ler_json(ALERTAS_JSON, []) + ['abertos' => [], 'historico' => [], 'tentativas' => [], 'contadores' => []]; }
function marcar_parado(string $id, bool $parado): void {
    atualizar_json(PARADOS_JSON, function (array $p) use ($id, $parado) { if ($parado) $p[$id] = time(); else unset($p[$id]); return $p; });
}
function alertas_nao_lidos(string $user): int {
    $lido = (int)(ler_json(LIDOS_JSON, [])[$user] ?? 0); $n = 0;
    foreach (alertas_estado()['historico'] as $a) if ($a['t'] > $lido && $a['nivel'] !== 'info') $n++;
    return $n;
}

// Tenta consertar no máximo 1 vez a cada 10 min por problema (não fica em loop religando).
function consertar(array &$e, string $chave, string $cmd): ?string {
    if (($e['tentativas'][$chave] ?? 0) > time() - 600) return null;
    $e['tentativas'][$chave] = time(); rodar_solto($cmd);
    return 'O vigia tentou religar sozinho às ' . date('H:i') . '.';
}

function vigiar(): array {
    $e = alertas_estado(); $achados = [];
    $add = function (string $k, string $nivel, string $titulo, string $det = '') use (&$achados) { $achados[$k] = compact('nivel', 'titulo', 'det'); };
    $parados = ler_json(PARADOS_JSON, []);
    parse_str(str_replace(' ', '&', trim((string)@file_get_contents(HOME_DIR . '/.modo-bateria'))), $bat);
    $economia = ($bat['economia'] ?? '0') === '1';
    // o monitor regrava a cada 30 s: estado com mais de 3 min é de um monitor parado (o laço do vigia religa).
    // Não usa a "fonte" velha para alertar (dava "fora da tomada" com o celular na tomada)
    if (isset($bat['t']) && (int)$bat['t'] < time() - 180) unset($bat['fonte']);
    $pausado = is_file(HOME_DIR . '/.servidor-pausado');   // desligado pelo painel ou pela notificação do aparelho

    // ---- serviços ----
    if ($pausado && !$economia) $add('pausado', 'info', 'Servidor desligado por você', 'Sites, apps Java e banco parados. O painel continua no ar: ligue em Servidor → ligar o servidor, ou pela notificação no aparelho.');
    if ($economia) $add('economia', 'aviso', 'Modo economia: servidor desligado pela bateria baixa', 'Sites, banco e túnel voltam sozinhos quando o celular for ligado na tomada.');
    else {
        $serv = ['nginx' => ['nginx: master', 'Nginx (sites e painel)', 'nginx'], 'php' => ['php-fpm: master', 'PHP-FPM', 'php-fpm'],
                 'mariadb' => ['bin/mariadbd( |$)', 'MariaDB (banco de dados)', 'nohup mariadbd-safe >/dev/null 2>&1 &'], 'ssh' => ['^sshd', 'SSH', 'sshd']];
        foreach ($serv as $id => [$pad, $nome, $cmd]) {
            if (rodando($pad)) continue;
            if ($pausado && $id === 'mariadb') continue;
            if (isset($parados[$id])) { $add("parado:$id", 'info', "$nome parado por você", 'Ligue de novo em Visão geral → serviços.'); continue; }
            $add("servico:$id", 'critico', "$nome caiu", consertar($e, "servico:$id", $cmd) ?? 'Já tentei religar há pouco; veja os logs.');
        }
        $t = tunel_estado(); $ac = acesso_estado();
        if ($ac['modo'] === 'rapido' && ($rap = dominio_rapido()))   // a chave leva o endereço: mudou, avisa de novo
            $add("rapido:$rap", 'aviso', "Endereço de fora agora: https://$rap", 'É temporário: muda quando o túnel ou o aparelho reinicia. Para um endereço fixo, use um domínio seu em Acesso.');
        if (in_array($ac['modo'], ['cloudflare', 'rapido'], true)) {
            if (!$ac['ligado']) {
                if (isset($parados['tunel'])) $add('parado:tunel', 'info', 'Túnel parado por você', 'Ninguém de fora acessa o painel nem os sites.');
                else $add('tunel', 'critico', 'Túnel do Cloudflare desligado', consertar($e, 'tunel', 'tunel-cf start') ?? 'Já tentei religar há pouco.');
            } elseif (!$ac['on'] && $ac['caiu'] && $ac['caiu'] < time() - 120)
                $add('tunel', 'critico', 'Acesso de fora caiu', 'Sem conexão com o Cloudflare desde ' . date('H:i', $ac['caiu']) . '. Sem internet, ou Wi-Fi com página de login?');
        } elseif ($ac['modo'] === 'local') {
            // modo só rede local: não há túnel para vigiar
        } elseif ($t['modo'] === 'parado') {
            if (isset($parados['tunel'])) $add('parado:tunel', 'info', 'Túnel parado por você', 'Ninguém de fora acessa o painel nem os sites.');
            else $add('tunel', 'critico', 'Túnel até a VPS desligado', consertar($e, 'tunel', 'tunel-vps start') ?? 'Já tentei religar há pouco.');
        } elseif (!$t['on'] && $t['caiu'] && $t['caiu'] < time() - 120) {
            $add('tunel', 'critico', 'Acesso de fora caiu', 'Sem conexão com a VPS desde ' . date('H:i', $t['caiu']) . '. Sem internet, ou Wi-Fi com página de login?');
        } elseif ($t['modo'] === 'reserva') $add('tunel-reserva', 'info', 'Túnel na rota reserva (443)', 'Esta rede bloqueia a porta 2222. Funciona normal.');
        // Cloudflare ligado junto com a VPS: vigia o segundo caminho também (aviso, a VPS continua atendendo)
        if (isset($ac['cf']) && !isset($parados['tunel'])) {
            if (!$ac['cf']['ligado']) $add('tunel-cf', 'aviso', 'Túnel do Cloudflare desligado', consertar($e, 'tunel-cf', 'tunel-cf start') ?? 'Já tentei religar há pouco. A VPS continua atendendo.');
            elseif (!$ac['cf']['on'] && $ac['cf']['caiu'] && $ac['cf']['caiu'] < time() - 120)
                $add('tunel-cf', 'aviso', 'Cloudflare sem conexão', 'Sem conexão com o Cloudflare desde ' . date('H:i', $ac['cf']['caiu']) . '. A VPS continua atendendo.');
        }
        // a tela remota no painel usa uma cópia do noVNC (o droidVNC manda as páginas sem tipo e o navegador mostra o código):
        // se a cópia falta (aparelho novo, droidVNC instalado depois), o vigia faz sozinho, no máximo 1 vez por hora
        if (!is_file(HOME_DIR . '/painel/tela/vnc.html') && porta_aberta(5800) && ($e['tentativas']['tela-espelho'] ?? 0) < time() - 3600) {
            $e['tentativas']['tela-espelho'] = time(); rodar_solto('php ' . escapeshellarg(HOME_DIR . '/painel/bin/tela-espelho.php') . ' >> ' . escapeshellarg(HOME_DIR . '/vigia.log') . ' 2>&1');
        }
        if (!porta_aberta(5900)) {
            // o Android às vezes mata o droidVNC (bateria, memória): com a chave dele, o próprio servidor liga de novo
            $det = 'Sem ela o painel não consegue mostrar a tela nem reiniciar o celular.';
            if (VNC_CHAVE !== '') {
                // o "am" do Android precisa das variáveis do sistema, que o PHP não tem: deixa o pedido e o laço do
                // vigia (script bash, com o ambiente do Termux) manda o droidVNC ligar logo em seguida
                if (($e['tentativas']['vnc'] ?? 0) <= time() - 600) {
                    $e['tentativas']['vnc'] = time(); @touch(DATA . '/religar-tela');
                    $det .= ' O vigia está religando sozinho (' . date('H:i') . ').';
                } else $det .= ' Já tentei religar há pouco.';
            } else $det .= ' No app do Windows, com o aparelho no cabo, o botão Diagnóstico configura a tela para o servidor conseguir religar sozinho.';
            $add('vnc', 'aviso', 'Tela remota (droidVNC) fora do ar', $det);
        }
        // apps Java: tem app.pid mas o processo morreu = caiu (parar pelo painel apaga o app.pid)
        foreach (glob(HOME_DIR . '/sites/*/java.env') ?: [] as $env) {
            $n = basename(dirname($env)); $pidf = dirname($env) . '/app.pid';
            if (!is_file($pidf)) continue;
            $pid = (int)@file_get_contents($pidf);
            if ($pid && !file_exists("/proc/$pid")) {
                // app que não consegue subir: depois de 3 tentativas em 40 min o vigia para de religar e explica o motivo
                $marca = dirname($env) . '/.nao-sobe';
                if (is_file($marca)) {
                    $add("java:$n", 'critico', "App Java $n não sobe", ler_json($marca)['msg'] . ' O vigia parou de religar: corrija e publique de novo, ou ligue pelo painel.');
                    continue;
                }
                $tent = array_values(array_filter($e['java_reinicios'][$n] ?? [], fn($t) => $t > time() - 2400));
                $diag = java_diagnostico($n);
                if (count($tent) >= 3) {
                    gravar_json($marca, $diag + ['quando' => date('c')]); unset($e['java_reinicios'][$n]);
                    $add("java:$n", 'critico', "App Java $n não sobe", $diag['msg'] . ' O vigia parou de religar depois de 3 tentativas.');
                    continue;
                }
                $r = consertar($e, "java:$n", 'java-app start ' . escapeshellarg($n));
                if ($r) $tent[] = time();
                $e['java_reinicios'][$n] = $tent;
                $add("java:$n", 'critico', "App Java $n caiu", ($r ?? 'Já tentei religar há pouco.') . ' Motivo provável: ' . $diag['msg']);
            }
            elseif ($pid && filemtime($pidf) < time() - 300) {
                $p = ler_ini_java($n); if ($p && !porta_aberta($p)) $add("java-lento:$n", 'aviso', "App Java $n não responde", 'Está rodando há mais de 5 min mas não abriu a porta. Veja os logs.');
            }
        }
        // erros 502/503/504 nos sites (desde a última conferida)
        $log = PREFIX . '/var/log/nginx/access.log'; $pos = (int)($e['contadores']['log_pos'] ?? 0); $tam = (int)@filesize($log);
        if ($tam < $pos) $pos = 0;
        if ($tam > $pos && ($f = @fopen($log, 'r'))) {
            fseek($f, max($pos, $tam - 400000)); $erros = 0;
            while (($l = fgets($f)) !== false) if (preg_match('/" 50[234] /', $l) && !str_contains($l, '/api?a=')) $erros++;
            fclose($f); $e['contadores']['log_pos'] = $tam;
            if ($erros >= 5) $add('erros-5xx', 'aviso', "$erros erros de servidor (502/503/504) no último minuto", 'Algum site ou app está caindo. Veja Logs → nginx.');
        }
        // deploy automático: confere o GitHub a cada ~10 min (com sorteio de até 2 min para os celulares não perguntarem juntos)
        if (!$pausado && time() >= (int)($e['contadores']['repos_prox'] ?? 0)) {
            $e['contadores']['repos_prox'] = time() + 540 + random_int(0, 120);
            if (array_filter(deploys(), fn($d) => !empty($d['webhook']))) rodar_solto('php ' . escapeshellarg(__DIR__ . '/index.php') . ' conferir-repos >/dev/null 2>&1');
        }
    }

    // ---- aparelho ----
    $livre = (float)disk_free_space(HOME_DIR);
    if ($livre < 300 * 1048576) $add('disco', 'critico', 'Armazenamento quase cheio', round($livre / 1048576) . ' MB livres. Use Servidor → limpar caches.');
    elseif ($livre < 1024 * 1048576) $add('disco', 'aviso', 'Pouco espaço livre', round($livre / 1048576) . ' MB livres.');
    $mi = []; foreach (@file('/proc/meminfo') ?: [] as $l) if (preg_match('/^(\w+):\s+(\d+)/', $l, $m)) $mi[$m[1]] = (int)$m[2];
    $swapUso = ($mi['SwapTotal'] ?? 0) ? 1 - ($mi['SwapFree'] ?? 0) / $mi['SwapTotal'] : 0;
    if (($mi['MemAvailable'] ?? 1e9) < 40 * 1024 && $swapUso > 0.85) $add('memoria', 'aviso', 'Memória esgotando', 'RAM e swap quase cheias: apps podem cair. Pare apps Java que não estiver usando.');
    // bateria: só alerta com leitura de verdade (Android 10+ sem o Termux:API não deixa ler: nada de alarme falso)
    $be = bateria_estado(); $nivel = $be['nivel']; $temp = (float)($be['temp'] ?? 0);
    if ($nivel !== null && ($bat['fonte'] ?? 'tomada') === 'bateria') $add('bateria-fora', $nivel < 20 ? 'critico' : 'aviso', "Fora da tomada ($nivel%)", 'Reiniciar pelo painel não funciona na bateria. Abaixo de ' . ($bat['limite'] ?? 15) . '% o servidor desliga sozinho.');
    if ($nivel === null && is_file(HOME_DIR . '/.modo-bateria')) $add('bateria-sem-leitura', 'info', 'Este Android não informa a bateria', 'Instale o app Termux:API (o Diagnóstico do app do Windows faz isso) para o servidor se proteger quando a bateria acabar.');
    if ($temp >= 50) $add('temperatura', 'critico', "Celular muito quente ($temp °C)", 'Tire da capinha / do sol. Acima de 55 °C o Android desliga.');
    elseif ($temp >= 45) $add('temperatura', 'aviso', "Celular esquentando ($temp °C)", '');

    $r = rede_atual();
    if (($r['sinal_dbm'] ?? 0) !== null && ($r['sinal_dbm'] ?? 0) <= -75)
        $add('wifi-fraco', 'aviso', "Wi-Fi fraco ({$r['sinal_dbm']} dBm)", 'Os sites ficam lentos e instáveis. Aproxime o celular do roteador ou use a rede de 5 GHz.');

    // ---- segurança ----
    $falhas = 0; $ips = [];
    $f = DATA . '/acessos.jsonl';
    if (is_file($f)) foreach (array_slice(file($f) ?: [], -200) as $l) {
        $a = json_decode($l, true); if (!$a || ($a['ok'] ?? true) || strtotime($a['t'] ?? '') < time() - 600) continue;
        if (str_contains($a['motivo'] ?? '', 'senha') || str_contains($a['motivo'] ?? '', 'login')) { $falhas++; $ips[$a['ip'] ?? '?'] = true; }
    }
    if ($falhas >= 5) $add('login-falhas', 'aviso', "$falhas tentativas de login erradas em 10 min", 'De: ' . implode(', ', array_slice(array_keys($ips), 0, 5)) . '. O bloqueio automático já age; se não foi você, bloqueie o IP em Segurança.');
    $u = usuarios();
    foreach ($u as $nome => $x) if (($x['ativo'] ?? true) && ($x['papel'] ?? '') === 'admin' && senha_inicial_em_uso($x['hash'] ?? '')) {
        $add("senha-padrao:$nome", 'aviso', "Admin \"$nome\" usa a senha inicial", 'O painel é público na internet. Troque em Segurança → trocar minha senha.'); }
    $rc = redes_config(); $rede = rede_atual();
    $confiavel = $rede['ip'] && array_filter($rc['redes'], fn($r) => ip_na_faixa($rede['ip'], $r['faixa']));
    if ($rc['modo'] === 'todas') $add('rede-aberta', 'aviso', 'Rede local liberada em qualquer Wi-Fi', 'Em Wi-Fi público, qualquer um na mesma rede vê o painel e os sites. Segurança → rede local.');
    if ($rede['ip'] && !$confiavel && vnc_exposto()) $add('vnc-exposto', 'critico', 'Tela remota exposta nesta rede Wi-Fi', 'O droidVNC aceita conexões de qualquer aparelho desta rede (senha fraca). Configure a interface "lo" no droidVNC-NG.');

    // ---- backup do dia ----
    backup_vigiar($e, $add);

    // ---- abre / fecha / histórico ----
    // Precisão: um problema só vira notificação quando aparece em duas conferidas seguidas (~1 min). O que o
    // vigia conserta sozinho na hora, ou uma oscilação de rede, não gera aviso nem "resolvido" no celular.
    // Exceções: o que já é uma contagem do último minuto ou uma decisão (erros 5xx, logins errados, app que não sobe).
    $imediato = fn(string $k) => in_array($k, ['erros-5xx', 'login-falhas', 'economia', 'pausado', 'disco'], true) || str_starts_with($k, 'parado:');
    $agora = time(); $novos = []; $resolvidos = [];
    foreach ($achados as $k => $a) {
        if (isset($e['abertos'][$k])) {
            $e['abertos'][$k] = array_merge($e['abertos'][$k], ['det' => $a['det'], 'nivel' => $a['nivel'], 'titulo' => $a['titulo'], 'visto' => $agora]);
            if (empty($e['abertos'][$k]['conf'])) { $e['abertos'][$k]['conf'] = true; $e['historico'][] = $e['abertos'][$k]; $novos[] = $e['abertos'][$k]; }
            continue;
        }
        $novo = $a + ['chave' => $k, 't' => $agora, 'visto' => $agora, 'id' => bin2hex(random_bytes(5)), 'conf' => $imediato($k) || str_contains($a['titulo'], 'não sobe')];
        $e['abertos'][$k] = $novo;
        if ($novo['conf']) { $e['historico'][] = $novo; $novos[] = $novo; }
    }
    foreach ($e['abertos'] as $k => $a) if (!isset($achados[$k])) {
        unset($e['abertos'][$k]);
        if (array_key_exists('conf', $a) && !$a['conf']) continue;   // sumiu antes de confirmar: ninguém foi avisado, nada a fechar
        foreach ($e['historico'] as &$h) if ($h['id'] === $a['id']) $h['resolvido'] = $agora; unset($h);
        if ($a['nivel'] === 'critico') $resolvidos[] = $a;
        if ($a['nivel'] === 'critico') $e['historico'][] = ['chave' => "ok:$k", 'nivel' => 'info', 'titulo' => 'Resolvido: ' . $a['titulo'], 'det' => '', 't' => $agora, 'id' => bin2hex(random_bytes(5)), 'resolvido' => $agora];
    }
    $e['historico'] = array_slice($e['historico'], -300); $e['ultima'] = $agora;
    gravar_json(ALERTAS_JSON, $e);
    avisos_enviar($novos, $resolvidos);   // Telegram / ntfy (se configurados)
    return ['abertos' => count($e['abertos']), 'novos' => $novos];
}
function ler_ini_java(string $n): ?int { $c = @parse_ini_file(HOME_DIR . "/sites/$n/java.env") ?: []; return !empty($c['PORTA_APP']) ? (int)$c['PORTA_APP'] : null; }
function vnc_exposto(): bool { // porta 5900 escutando em todas as interfaces (0.0.0.0 / ::)
    foreach (['/proc/net/tcp', '/proc/net/tcp6'] as $f) foreach (@file($f) ?: [] as $l)
        if (preg_match('/^\s*\d+: (0{8}|0{32}):170C \S+ 0A/', $l)) return true;
    return false;
}

function rota_alertas(string $acao, array $entrada, string $EU): never {
    if ($acao === 'alertas_lidos') { atualizar_json(LIDOS_JSON, function (array $l) use ($EU) { $l[$EU] = time(); return $l; }); resposta(['ok' => true]); }
    if ($acao === 'alertas_vigiar') { $r = vigiar(); resposta(['ok' => true] + $r); } // "conferir agora"
    if ($acao === 'alertas_seguranca') resposta(['ok' => true] + seguranca_checklist());
    $e = alertas_estado(); $lido = (int)(ler_json(LIDOS_JSON, [])[$EU] ?? 0);
    $ordem = ['critico' => 0, 'aviso' => 1, 'info' => 2];
    $abertos = array_values(array_filter($e['abertos'], fn($a) => $a['conf'] ?? true)); usort($abertos, fn($a, $b) => [$ordem[$a['nivel']], -$a['t']] <=> [$ordem[$b['nivel']], -$b['t']]);
    $hist = array_reverse(array_slice($e['historico'], -80));
    foreach ($hist as &$h) $h['novo'] = $h['t'] > $lido; unset($h);
    resposta(['ok' => true, 'abertos' => $abertos, 'historico' => $hist, 'nao_lidos' => alertas_nao_lidos($EU),
        'ultima' => $e['ultima'] ?? null, 'vigia' => rodando('bin/vigia laco')]);
}

// ---------- checklist de segurança (Segurança → "proteções do servidor") ----------
function seguranca_checklist(): array {
    $i = [];
    $item = function (string $grupo, string $nome, string $estado, string $det) use (&$i) { $i[] = compact('grupo', 'nome', 'estado', 'det'); };
    // acesso ao painel
    $fraco = array_keys(array_filter(usuarios(), fn($x) => ($x['ativo'] ?? true) && senha_inicial_em_uso($x['hash'] ?? '')));
    $item('painel', 'Senha dos usuários do painel', $fraco ? 'ruim' : 'ok', $fraco ? 'Ainda usam a senha inicial: ' . implode(', ', $fraco) . '. Qualquer um que souber entra (o painel é público).' : (AVISO_SENHA_INICIAL ? 'Ninguém usa a senha inicial.' : 'Aviso de senha inicial desligado (AVISO_SENHA_INICIAL=0 no config.env).'));
    $item('painel', 'Bloqueio de tentativas de login', 'ok', '5 erros seguidos bloqueiam o IP por 15 min (dobra a cada vez); bloqueio geral contra ataques de vários IPs.');
    $item('painel', 'Sessão e cookies', 'ok', 'Cookie HttpOnly + Secure + SameSite=Strict, token CSRF em toda alteração, sessões encerráveis.');
    $item('painel', 'Tela remota pelo painel', 'ok', 'Só administradores, e ainda pede a senha da tela.');
    // caminho até o celular
    $item('caminho', 'HTTPS no domínio', 'ok', 'Certificado automático (Caddy) + HSTS; ninguém no Wi-Fi consegue ler o que trafega.');
    $item('caminho', 'Túnel celular → VPS', 'ok', 'SSH com chave (rota 2222) ou SSH dentro de HTTPS (rota 443). A chave só publica portas: não alcança os outros sistemas da VPS.');
    $item('caminho', 'Firewall da VPS', 'ok', 'UFW nega tudo que entra, menos 22/80/443 (+2222 do túnel); fail2ban ativo; SSH da VPS só com chave.');
    // rede local
    $rc = redes_config(); $rede = rede_atual();
    $conf = $rede['ip'] && array_filter($rc['redes'], fn($r) => ip_na_faixa($rede['ip'], $r['faixa']));
    $item('rede', 'Firewall da rede local', ['confiaveis' => 'ok', 'nenhuma' => 'ok', 'todas' => 'ruim'][$rc['modo']],
        ['confiaveis' => 'Painel e sites só respondem nas redes confiáveis (' . implode(', ', array_column($rc['redes'], 'nome')) . ') e pelo domínio.',
         'nenhuma' => 'Rede local fechada: só pelo domínio e pelo app.', 'todas' => 'Qualquer aparelho de qualquer Wi-Fi enxerga o painel e os sites.'][$rc['modo']]
        . ($rede['ip'] ? ' Rede atual: ' . ($conf ? 'confiável' : 'NÃO confiável (bloqueada)') . '.' : ''));
    $exp = vnc_exposto();
    $item('rede', 'Tela remota (droidVNC) na rede', $exp ? ($conf ? 'atencao' : 'ruim') : 'ok', $exp
        ? 'O droidVNC aceita conexão de qualquer aparelho da mesma rede, só com a senha do VNC. Mudar no app droidVNC-NG: Parar → Interface de rede "lo" → Iniciar.'
        : 'Só aceita conexão de dentro do celular (o painel usa por dentro).');
    $sshd = (string)@file_get_contents(PREFIX . '/etc/ssh/sshd_config');
    $item('rede', 'SSH do celular', preg_match('/^PasswordAuthentication no/m', $sshd) ? 'ok' : 'ruim', 'Só aceita a chave do PC (senha desligada).');
    // dados
    [, $anon] = rodar("mariadb -u root -N -e \"SELECT COUNT(*) FROM mysql.user WHERE user='' OR (user='root' AND host<>'localhost')\"", 10);
    $item('dados', 'Banco de dados', trim($anon) === '0' ? 'ok' : 'ruim', trim($anon) === '0' ? 'Só escuta dentro do celular; sem usuário anônimo; root só pelo socket local; cada sistema com usuário próprio.' : 'Existe usuário anônimo ou root por rede.');
    $item('dados', 'Erros do PHP', ini_get('display_errors') && ini_get('display_errors') !== 'Off' ? 'atencao' : 'ok', 'Erros vão para o log, não aparecem na página (não vazam caminhos).');
    $links = array_filter(comps(), 'comp_ativo');
    $item('dados', 'Links compartilhados', count($links) ? 'atencao' : 'ok', count($links) ? count($links) . ' link(s) ativo(s) abrem sites sem login. Remova os que não usa (gerenciar → compartilhar).' : 'Nenhum link público ativo.');
    // aparelho
    $item('aparelho', 'Sistema do celular', 'atencao', 'Android ' . trim((string)shell_exec('getprop ro.build.version.release')) . ', atualização de segurança de ' . trim((string)shell_exec('getprop ro.build.version.security_patch')) . ' (sem atualizações da Samsung). Por isso nada do celular fica aberto direto: tudo passa pelo túnel e pelo nginx.');
    $usb = trim((string)shell_exec('getprop persist.sys.usb.config'));
    $item('aparelho', 'Depuração USB', str_contains($usb, 'adb') ? 'atencao' : 'ok', str_contains($usb, 'adb') ? 'Ligada (usamos para manutenção pelo cabo). Só é risco se alguém plugar o celular num computador estranho.' : 'Desligada.');
    $resumo = ['ok' => 0, 'atencao' => 0, 'ruim' => 0]; foreach ($i as $x) $resumo[$x['estado']]++;
    return ['itens' => $i, 'resumo' => $resumo];
}
