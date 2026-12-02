#!/usr/bin/env bash
# Testes de unidade que rodam NO celular (PHP de verdade), com as funções reais extraídas do código do painel:
#   - atualizar_json(): 8 processos gravando ao mesmo tempo não perdem nenhuma alteração
#   - gravar_json(): nunca deixa o arquivo pela metade
#   - ip_publico(): bloqueia endereços internos (loopback, rede de casa, link-local, CGNAT, IPv4 dentro de IPv6)
# Uso: bash testes/testar-json.sh        (CEL_SSH=a5 por padrão; lê testes/.env)
set -u
AQUI="$(cd "$(dirname "$0")" && pwd)"; CEL_PEDIDO=${CEL_SSH:-}; [ -f "$AQUI/.env" ] && . "$AQUI/.env"; CEL_SSH=${CEL_PEDIDO:-${CEL_SSH:-a5}}   # CEL_SSH=outro-host bash testes/testar-json.sh
SAIDA=$(ssh -o BatchMode=yes -o ConnectTimeout=15 ${CEL_SSH:-a5} 'bash -s' <<'REMOTO'
cd ~/painel/api || { echo "FALHA sem pasta ~/painel/api"; exit 0; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
echo "<?php define('HOME_DIR', '$T'); define('PREFIX', '$T/usr'); require '$PWD/util.php';" > "$T/json.php"   # as funções reais (util.php)
{ echo '<?php'; awk '/^function ip_publico/{p=1} p{print} p&&/^}/{exit}' deploy.php; } > "$T/ip.php"
[ -s "$T/json.php" ] && [ -s "$T/ip.php" ] && echo "OK funções extraídas do código" || echo "FALHA não achei as funções no código"

# 1) trava: 8 processos x 25 incrementos = 200
cat > "$T/com.php" <<PHP
<?php require '$T/json.php'; \$f = \$argv[1];
for (\$i = 0; \$i < 25; \$i++) atualizar_json(\$f, function (\$d) { \$d['n'] = (\$d['n'] ?? 0) + 1; return \$d; });
PHP
cat > "$T/sem.php" <<PHP
<?php require '$T/json.php'; \$f = \$argv[1];
for (\$i = 0; \$i < 25; \$i++) { \$d = ler_json(\$f); \$d['n'] = (\$d['n'] ?? 0) + 1; gravar_json(\$f, \$d); }
PHP
for i in 1 2 3 4 5 6 7 8; do php "$T/com.php" "$T/c.json" & done; wait
N=$(php -r "echo json_decode(file_get_contents('$T/c.json'), true)['n'] ?? 'inválido';")
[ "$N" = 200 ] && echo "OK atualizar_json: 8 processos em paralelo somaram 200 de 200" || echo "FALHA atualizar_json: somou $N de 200 (alterações perdidas)"
# controle: o jeito antigo (sem trava) perde alterações; mostra que o teste enxerga o problema
for i in 1 2 3 4 5 6 7 8; do php "$T/sem.php" "$T/s.json" 2>/dev/null & done; wait
echo "INFO sem trava, as mesmas 8 gravações somaram $(php -r "echo json_decode(@file_get_contents('$T/s.json'), true)['n'] ?? 'arquivo inválido';") de 200"
ls "$T"/*.tmp >/dev/null 2>&1 && echo "FALHA sobrou arquivo .tmp" || echo "OK nenhum .tmp esquecido"

# 2) ip_publico
cat > "$T/ip-teste.php" <<PHP
<?php require '$T/ip.php';
\$casos = ['8.8.8.8'=>1,'1.1.1.1'=>1,'100.128.0.1'=>1,'::ffff:8.8.8.8'=>1,'2606:4700:4700::1111'=>1,
  '127.0.0.1'=>0,'10.0.0.5'=>0,'192.168.1.1'=>0,'172.16.0.1'=>0,'169.254.169.254'=>0,'0.0.0.0'=>0,'100.64.0.1'=>0,'100.127.255.255'=>0,
  '198.18.0.1'=>0,'192.0.0.8'=>0,'::1'=>0,'::ffff:127.0.0.1'=>0,'::ffff:192.168.1.1'=>0,'fe80::1'=>0,'fc00::1'=>0,'[::1]'=>0,'lixo'=>0];
foreach (\$casos as \$ip => \$esp) echo (ip_publico((string)\$ip) === (bool)\$esp ? 'OK' : 'FALHA') . " ip_publico(\$ip) = " . (\$esp ? 'público' : 'bloqueado') . "\n";
PHP
php "$T/ip-teste.php"
REMOTO
)
OK=0; FALHA=0
while IFS= read -r l; do
  case "$l" in
    OK*)    OK=$((OK+1)); printf '  \e[32m✔\e[0m %s\n' "${l#OK }";;
    FALHA*) FALHA=$((FALHA+1)); printf '  \e[31m✘\e[0m %s\n' "${l#FALHA }";;
    INFO*)  printf '  · %s\n' "${l#INFO }";;
    "")     ;;
    *)      printf '    %s\n' "$l";;
  esac
done <<< "$SAIDA"
echo; echo "RESULTADO: $OK ok, $FALHA falha(s)"
[ "$FALHA" = 0 ] && [ "$OK" -gt 0 ]
