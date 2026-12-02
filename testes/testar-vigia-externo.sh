#!/usr/bin/env bash
# Teste do vps/vigia-externo/vigia-externo sem VPS e sem celular: um servidor de mentira responde /api?a=identidade,
# e o teste troca quais endereços do aparelho estão "no ar" para percorrer cada transição de estado:
#   ok → parcial (um caminho cai) → sumiu (todos caem) → parcial (um volta) → ok (todos voltam), sem repetir aviso a cada rodada.
# Uso: bash testes/testar-vigia-externo.sh      (roda em Linux, macOS e Git Bash; precisa de python e curl)
set -u
AQUI="$(cd "$(dirname "$0")" && pwd)"; V="$AQUI/../vps/vigia-externo/vigia-externo"
PY=""; for c in python3 python; do "$c" -c 'import http.server' >/dev/null 2>&1 && { PY=$c; break; }; done   # (no Windows, "python3" pode ser só um atalho da loja)
[ -n "$PY" ] || { echo "precisa de python"; exit 1; }
T=$(mktemp -d); mkdir -p "$T/www"; echo '{"ok":true,"dominio":"teste"}' > "$T/www/api"
PORTA=${PORTA_TESTE:-18765}
( cd "$T/www" && exec "$PY" -m http.server "$PORTA" --bind 127.0.0.1 >/dev/null 2>&1 ) & SRV=$!
trap 'kill $SRV 2>/dev/null; wait $SRV 2>/dev/null; rm -rf "$T" 2>/dev/null' EXIT
for i in $(seq 1 40); do curl -fs -m 2 "http://127.0.0.1:$PORTA/api" >/dev/null 2>&1 && break; sleep 0.25; done
curl -fs -m 2 "http://127.0.0.1:$PORTA/api" >/dev/null 2>&1 || { echo "servidor de mentira não subiu"; exit 1; }

OK=0; FALHA=0; LISTA_FALHAS=()
t() { if eval "$2" >/dev/null 2>&1; then OK=$((OK+1)); printf '  \e[32m✔\e[0m %s\n' "$1"; else FALHA=$((FALHA+1)); LISTA_FALHAS+=("$1"); printf '  \e[31m✘\e[0m %s\n' "$1"; fi; }
export VIGIA_EXTERNO_ENV=/nao-existe VIGIA_EXTERNO_ESTADO="$T/estado" VIGIA_EXTERNO_SECO=1 FALHAS=2
NO="http://127.0.0.1:$PORTA"; NO2="http://localhost:$PORTA"          # vivos (dois nomes para o mesmo servidor)
MORTO1="http://127.0.0.1:1"; MORTO2="http://127.0.0.1:2"             # portas sem ninguém
rodar() { ALVOS="$1" bash "$V" 2>&1; }

echo "== ok → parcial"
S=$(rodar "a5 $NO $MORTO1"); t "1ª falha: ainda não avisa" "[ -z \"$S\" ]"
S=$(rodar "a5 $NO $MORTO1"); t "2ª falha seguida: avisa que UM caminho caiu (aviso, não crítico)" "echo \"$S\" | grep -q '\[aviso\] a5: um caminho caiu'"
S=$(rodar "a5 $NO $MORTO1"); t "mesma situação na rodada seguinte: não repete o aviso" "[ -z \"$S\" ]"
echo "== parcial → sumiu"
S=$(rodar "a5 $MORTO1 $MORTO2"); t "um caminho novo cai, o estado continua parcial: sem aviso" "[ -z \"$S\" ]"
S=$(rodar "a5 $MORTO1 $MORTO2"); t "todos os caminhos caídos: avisa que o aparelho SUMIU (crítico)" "echo \"$S\" | grep -q '\[critico\] a5 sumiu'"
S=$(rodar "a5 $MORTO1 $MORTO2"); t "continua fora: não repete o aviso" "[ -z \"$S\" ]"
echo "== sumiu → parcial → ok"
S=$(rodar "a5 $NO $MORTO1"); t "um caminho volta: avisa de novo (parcial)" "echo \"$S\" | grep -q '\[aviso\] a5: um caminho caiu'"
S=$(rodar "a5 $NO $NO2"); t "todos voltam: avisa que VOLTOU, com o tempo fora" "echo \"$S\" | grep -q '\[info\] a5 voltou.*ficou ruim por'"
S=$(rodar "a5 $NO $NO2"); t "tudo normal: silêncio" "[ -z \"$S\" ]"
echo "== vários aparelhos e comandos"
S=$(rodar "a5 $NO $NO2
tablet $MORTO1"); S=$(rodar "a5 $NO $NO2
tablet $MORTO1"); t "um aparelho some e o outro segue bem: só avisa do que sumiu" "echo \"$S\" | grep -q 'tablet sumiu' && ! echo \"$S\" | grep -q 'a5'"
S=$(ALVOS="a5 $NO" VIGIA_EXTERNO_ESTADO="$T/estado" bash "$V" status 2>&1); t "status mostra cada endereço" "echo \"$S\" | grep -q 'responde'"
S=$(ALVOS="" bash "$V" 2>&1); t "sem ALVOS: explica o que falta e não quebra" "echo \"$S\" | grep -q 'ALVOS vazio'"
S=$(bash "$V" comando-estranho 2>&1); t "comando desconhecido mostra o uso" "echo \"$S\" | grep -q '^uso:'"

echo; echo "RESULTADO: $OK ok, $FALHA falha(s)"; for f in "${LISTA_FALHAS[@]}"; do echo "  - $f"; done
[ "$FALHA" = 0 ]
