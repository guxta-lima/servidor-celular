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

define('DOMINIO', cfg('DOMINIO', 'localhost'));            // ex.: celular.lab.seudominio.com.br (sem https://)
define('URL_EXTERNA', 'https://' . DOMINIO);
define('VNC_SENHA', cfg('VNC_SENHA'));                     // senha configurada no droidVNC-NG
define('SENHA_INICIAL', cfg('SENHA_INICIAL'));             // senha do primeiro admin; o painel avisa enquanto ela estiver em uso
define('REDE_CASA', cfg('REDE_CASA', '192.168.0.0/24'));   // rede local confiável padrão (firewall da rede local)
define('NOME_APARELHO', cfg('NOME_APARELHO', 'celular-servidor'));

// O admin ainda usa a senha inicial? (aviso amarelo no painel + vigia + checklist de segurança)
function senha_inicial_em_uso(string $hash): bool {
    $ini = SENHA_INICIAL !== '' ? SENHA_INICIAL : (string)@file_get_contents(DATA . '/senha-inicial.txt');
    return $ini !== '' && password_verify(trim($ini), $hash);
}
