<?php
// Controle do aparelho sem root: conversa com o droidVNC-NG (VNC em 127.0.0.1:5900) e "aperta" botões na tela.
// Usado para reiniciar o celular pelo painel: botão liga/desliga → "Reiniciar" → tocar de novo para confirmar.
declare(strict_types=1);

// VNC_SENHA vem de config.php (config.env)

// ---------- DES mínimo (só para a autenticação VNC; o OpenSSL do Termux não traz DES) ----------
function des_bloco(string $chave, string $bloco): string {
    static $PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4];
    static $PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
    static $IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
    static $FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
    static $E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
    static $P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
    static $ROT = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
    static $S = [
        [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
        [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
        [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
        [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
        [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
        [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
        [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
        [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11],
    ];
    $bits = function (string $s): array { $b = []; foreach (str_split($s) as $c) for ($i = 7; $i >= 0; $i--) $b[] = (ord($c) >> $i) & 1; return $b; };
    $perm = fn(array $b, array $t): array => array_map(fn($i) => $b[$i - 1], $t);
    $k = $perm($bits($chave), $PC1); $C = array_slice($k, 0, 28); $D = array_slice($k, 28);
    $sub = [];
    foreach ($ROT as $r) {
        $C = array_merge(array_slice($C, $r), array_slice($C, 0, $r)); $D = array_merge(array_slice($D, $r), array_slice($D, 0, $r));
        $sub[] = $perm(array_merge($C, $D), $PC2);
    }
    $m = $perm($bits($bloco), $IP); $L = array_slice($m, 0, 32); $R = array_slice($m, 32);
    foreach ($sub as $K) {
        $x = $perm($R, $E); foreach ($x as $i => $v) $x[$i] = $v ^ $K[$i];
        $f = [];
        for ($s = 0; $s < 8; $s++) {
            $g = array_slice($x, $s * 6, 6);
            $v = $S[$s][(($g[0] << 1) | $g[5]) * 16 + (($g[1] << 3) | ($g[2] << 2) | ($g[3] << 1) | $g[4])];
            for ($i = 3; $i >= 0; $i--) $f[] = ($v >> $i) & 1;
        }
        $f = $perm($f, $P);
        $novoR = []; foreach ($L as $i => $v) $novoR[] = $v ^ $f[$i];
        $L = $R; $R = $novoR;
    }
    $saida = $perm(array_merge($R, $L), $FP);
    $o = ''; foreach (array_chunk($saida, 8) as $byte) { $n = 0; foreach ($byte as $bit) $n = ($n << 1) | $bit; $o .= chr($n); }
    return $o;
}
function vnc_resposta(string $senha, string $desafio): string {
    $k = '';
    foreach (str_split(str_pad(substr($senha, 0, 8), 8, "\0")) as $c) { // o VNC inverte os bits de cada byte da senha
        $b = ord($c); $r = 0; for ($i = 0; $i < 8; $i++) { $r = ($r << 1) | ($b & 1); $b >>= 1; } $k .= chr($r);
    }
    return des_bloco($k, substr($desafio, 0, 8)) . des_bloco($k, substr($desafio, 8, 8));
}

// ---------- cliente VNC mínimo ----------
function vnc_ler($s, int $n): string { $d = ''; while (strlen($d) < $n) { $c = fread($s, $n - strlen($d)); if ($c === '' || $c === false) throw new RuntimeException('conexão VNC fechou'); $d .= $c; } return $d; }
function vnc_conectar(): array {
    $s = @fsockopen('127.0.0.1', 5900, $en, $em, 3);
    if (!$s) throw new RuntimeException('o droidVNC-NG não está rodando (porta 5900)');
    stream_set_timeout($s, 5);
    $ver = vnc_ler($s, 12); fwrite($s, "RFB 003.008\n");
    $n = ord(vnc_ler($s, 1)); if ($n === 0) throw new RuntimeException('VNC recusou a conexão');
    $tipos = array_map('ord', str_split(vnc_ler($s, $n)));
    if (in_array(2, $tipos, true)) {
        fwrite($s, chr(2)); $desafio = vnc_ler($s, 16); fwrite($s, vnc_resposta(VNC_SENHA, $desafio));
    } elseif (in_array(1, $tipos, true)) { fwrite($s, chr(1)); } else throw new RuntimeException('tipo de autenticação VNC não suportado');
    if (unpack('N', vnc_ler($s, 4))[1] !== 0) throw new RuntimeException('senha do VNC recusada');
    fwrite($s, chr(1)); // ClientInit (compartilhado)
    $w = unpack('n', vnc_ler($s, 2))[1]; $h = unpack('n', vnc_ler($s, 2))[1];
    vnc_ler($s, 16); $len = unpack('N', vnc_ler($s, 4))[1]; vnc_ler($s, $len);
    return [$s, $w, $h, trim($ver)];
}
function vnc_tecla($s, int $keysym): void { fwrite($s, pack('CCnN', 4, 1, 0, $keysym)); usleep(120000); fwrite($s, pack('CCnN', 4, 0, 0, $keysym)); }
// O droidVNC só registra o toque se o "mouse" chegar ao ponto antes de apertar.
function vnc_toque($s, int $x, int $y): void {
    fwrite($s, pack('CCnn', 5, 0, $x, $y)); usleep(150000);
    fwrite($s, pack('CCnn', 5, 1, $x, $y)); usleep(120000);
    fwrite($s, pack('CCnn', 5, 0, $x, $y));
}

// Reinicia o aparelho. Tela de referência: 1080x1920 (Galaxy A5 2016). O botão "Reiniciar" fica no centro da tela.
function reiniciar_celular(): void {
    [$s, $w, $h] = vnc_conectar();
    $x = (int)round($w * 0.5);
    vnc_tecla($s, 0xFF57);                       // End = botão liga/desliga → abre o menu Desligar / Reiniciar
    sleep(2);
    vnc_toque($s, $x, (int)round($h * 0.437));   // "Reiniciar"
    sleep(2);
    vnc_toque($s, $x, (int)round($h * 0.452));   // "Tocar novamente para reiniciar seu telefone"
    sleep(1);
    fclose($s);
}
