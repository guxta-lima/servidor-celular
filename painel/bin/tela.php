<?php
// Ferramenta de linha de comando para ver/controlar a tela pelo droidVNC-NG (mesmo canal do reinício pelo painel).
//   php tela.php foto ARQUIVO.ppm     captura a tela (PPM)
//   php tela.php toque X Y            toca no ponto (coordenadas da tela)
//   php tela.php tecla home|voltar|power|recentes
//   php tela.php arrastar X1 Y1 X2 Y2
require_once __DIR__ . "/../api/config.php";
require_once __DIR__ . "/../api/celular.php";
[$s, $w, $h] = vnc_conectar();
$cmd = $argv[1] ?? "";
if ($cmd === "foto") {
    fwrite($s, pack("CxxxCCCCnnnCCCxxx", 0, 32, 24, 0, 1, 255, 255, 255, 16, 8, 0)); // SetPixelFormat BGRX
    fwrite($s, pack("CxnN", 2, 1, 0));                                              // SetEncodings: raw
    fwrite($s, pack("CCnnnn", 3, 0, 0, 0, $w, $h));                                 // pedido completo
    stream_set_timeout($s, 20);
    $img = str_repeat("\0", $w * $h * 3);
    while (true) {
        $t = ord(vnc_ler($s, 1));
        if ($t !== 0) { if ($t === 2) continue; if ($t === 3) { vnc_ler($s, 3); $l = unpack("N", vnc_ler($s, 4))[1]; vnc_ler($s, $l); continue; } die("msg $t\n"); }
        vnc_ler($s, 1); $n = unpack("n", vnc_ler($s, 2))[1];
        for ($r = 0; $r < $n; $r++) {
            $c = unpack("nx/ny/nw/nh/Ne", vnc_ler($s, 12));
            if ($c["e"] !== 0) die("encoding {$c["e"]}\n");
            for ($y = 0; $y < $c["h"]; $y++) {
                $linha = vnc_ler($s, $c["w"] * 4); $rgb = "";
                for ($i = 0; $i < $c["w"]; $i++) $rgb .= $linha[$i*4+2] . $linha[$i*4+1] . $linha[$i*4];
                $img = substr_replace($img, $rgb, (($c["y"] + $y) * $w + $c["x"]) * 3, strlen($rgb));
            }
        }
        break;
    }
    file_put_contents($argv[2], "P6\n$w $h\n255\n" . $img); echo "$w x $h\n";
} elseif ($cmd === "toque") { vnc_toque($s, (int)$argv[2], (int)$argv[3]); usleep(300000); }
elseif ($cmd === "tecla") { $k = ["home" => 0xFF50, "voltar" => 0xFF1B, "power" => 0xFF57, "recentes" => 0xFF55, "enter" => 0xFF0D, "apagar" => 0xFF08][$argv[2]] ?? 0; vnc_tecla($s, $k); usleep(300000); }
elseif ($cmd === "arrastar") {
    [$x1,$y1,$x2,$y2] = array_map("intval", array_slice($argv, 2, 4));
    fwrite($s, pack("CCnn", 5, 0, $x1, $y1)); usleep(100000); fwrite($s, pack("CCnn", 5, 1, $x1, $y1));
    for ($i = 1; $i <= 10; $i++) { usleep(30000); fwrite($s, pack("CCnn", 5, 1, (int)($x1 + ($x2-$x1)*$i/10), (int)($y1 + ($y2-$y1)*$i/10))); }
    usleep(100000); fwrite($s, pack("CCnn", 5, 0, $x2, $y2)); usleep(300000);
} elseif ($cmd === "texto") { foreach (str_split($argv[2]) as $ch) { vnc_tecla($s, ord($ch)); usleep(80000); } }
else echo "uso: texto TXT |  foto ARQ | toque X Y | tecla NOME | arrastar X1 Y1 X2 Y2\n";
fclose($s);
