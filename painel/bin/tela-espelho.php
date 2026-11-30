<?php
// Copia os arquivos do noVNC do droidVNC-NG (porta 5800) para ~/painel/tela, seguindo imports/src/href.
$base = "http://127.0.0.1:5800/"; $dest = getenv("HOME") . "/painel/tela/";
$fila = ["vnc.html", "package.json"]; $feito = [];
function baixa($u) { for ($i = 0; $i < 5; $i++) { $r = @file_get_contents($u); if ($r !== false) return $r; usleep(300000); } return false; }
while ($fila) {
  $p = array_shift($fila); if (isset($feito[$p])) continue; $feito[$p] = 1;
  $c = baixa($base . $p); if ($c === false) { echo "falhou: $p\n"; continue; }
  @mkdir(dirname($dest . $p), 0755, true); file_put_contents($dest . $p, $c);
  if (!preg_match("/\.(html|js|css)$/", $p)) continue;
  preg_match_all("~(?:from\s*|import\s*\(?\s*|src=|href=|url\(\s*)[\"\x27]?([./a-zA-Z0-9_-]+\.(?:js|css|svg|png|woff2?|oga|mp3|ico|json|html))~", $c, $m);
  preg_match_all("~[\"\x27]((?:app|core|vendor)/[a-zA-Z0-9_./-]+\.(?:svg|png|oga|mp3|js|css|woff))~", $c, $m2);
  foreach (array_merge($m[1], $m2[1]) as $r) {
    if (preg_match("~^(https?:|//|data:)~", $r)) continue;
    $abs = str_starts_with($r, "/") ? ltrim($r, "/") : (preg_match("~^(app|core|vendor)/~", $r) ? $r : dirname($p) . "/" . $r);
    $parts = []; foreach (explode("/", $abs) as $s) { if ($s === "" || $s === ".") continue; if ($s === "..") array_pop($parts); else $parts[] = $s; }
    $fila[] = implode("/", $parts);
  }
}
// o droidVNC não serve o package.json que o noVNC pede: um mínimo basta (senão aparece "Couldn't fetch package.json")
if (!is_file($dest . "package.json")) file_put_contents($dest . "package.json", "{\"version\":\"droidVNC-NG\"}\n");
echo count($feito), " caminhos\n";
