<?php
// Configuração local do painel. Os valores reais ficam em ~/painel/config.env (FORA do Git);
// o modelo comentado está em painel/config.exemplo.env. Nada de senha, domínio ou token no código.
declare(strict_types=1);

function cfg(string $chave, string $padrao = ''): string {
    static $c = null;
    if ($c === null) {
        $f = dirname(__DIR__) . '/config.env';
        $c = is_file($f) ? (parse_ini_file($f, false, INI_SCANNER_RAW) ?: []) : [];
    }
    $v = $c[$chave] ?? getenv($chave);
    return ($v === false || $v === null || $v === '') ? $padrao : trim((string)$v, " \"'");
}

// Acesso rápido (sem domínio): o endereço que o Cloudflare sorteou agora; o tunel-cf apaga o arquivo quando ele deixa de valer.
function dominio_rapido(?string $arquivo = null): string {
    $d = trim((string)@file_get_contents($arquivo ?? dirname(__DIR__, 2) . '/.tunel-rapido'));
    return preg_match('/^[a-z0-9-]+\.trycloudflare\.com$/D', $d) ? $d : '';
}
define('DOMINIO', dominio_rapido() ?: cfg('DOMINIO', 'localhost'));   // ex.: celular.lab.seudominio.com.br (sem https://)
define('URL_EXTERNA', 'https://' . DOMINIO);
define('VNC_SENHA', cfg('VNC_SENHA'));                     // senha configurada no droidVNC-NG
define('VNC_CHAVE', cfg('VNC_CHAVE'));                     // chave de acesso do droidVNC-NG: com ela o vigia religa a tela sozinho
define('SENHA_INICIAL', cfg('SENHA_INICIAL'));             // senha do primeiro admin; o painel avisa enquanto ela estiver em uso
define('REDE_CASA', cfg('REDE_CASA', '192.168.0.0/24'));   // rede local confiável padrão (firewall da rede local)
define('NOME_APARELHO', cfg('NOME_APARELHO', 'celular-servidor'));
// AVISO_SENHA_INICIAL=0 desliga os avisos de "senha inicial em uso" (faixa amarela, sininho e checklist).
define('AVISO_SENHA_INICIAL', cfg('AVISO_SENHA_INICIAL', '1') !== '0');

// O admin ainda usa a senha inicial? (aviso amarelo no painel + vigia + checklist de segurança)
function senha_inicial_em_uso(string $hash): bool {
    if (!AVISO_SENHA_INICIAL) return false;
    $ini = SENHA_INICIAL !== '' ? SENHA_INICIAL : (string)@file_get_contents(DATA . '/senha-inicial.txt');
    return $ini !== '' && password_verify(trim($ini), $hash);
}
