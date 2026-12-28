#!/usr/bin/env bash
# Confere o acesso rápido (sem domínio) com um cloudflared de mentira. Roda no CI e em qualquer Linux, sem celular e sem rede.
set -u; RAIZ=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); export HOME=$T/home PREFIX=$T/usr
mkdir -p "$HOME/.config" "$PREFIX/var/run" "$T/bin"; ENVF=$HOME/.config/servidor-celular.env
for s in tunel-cf acesso; do { echo '#!/usr/bin/env bash'; tail -n +2 "$RAIZ/celular/bin/$s"; } > "$T/bin/$s"; done
printf '#!/bin/sh\nexit 0\n' > "$T/bin/tunel-vps"
cat > "$T/bin/cloudflared" <<'F'
#!/usr/bin/env bash
echo "$* token=${TUNNEL_TOKEN:-}" >> "$HOME/chamadas"
case "$*" in *--url*) echo "INF Requesting new quick Tunnel on trycloudflare.com... https://api.trycloudflare.com/tunnel"
  echo "INF |  https://nome-sorteado-$(wc -l < "$HOME/chamadas" | tr -d ' ').trycloudflare.com  |" ;; esac
echo "INF Registered tunnel connection connIndex=0"
while [ ! -f "$HOME/cair" ]; do sleep 0.2; done
F
chmod +x "$T/bin/"*; export PATH=$T/bin:$PATH
FALHAS=0; t() { if eval "$2"; then echo "  ✔ $1"; else echo "  ✘ $1"; FALHAS=$((FALHAS+1)); fi; }
espera() { for _ in $(seq 60); do eval "$1" && return 0; sleep 0.2; done; return 1; }
R=$HOME/.tunel-rapido; trap 'tunel-cf stop >/dev/null 2>&1; rm -rf "$T"' EXIT

echo resto-antigo.trycloudflare.com > "$R"; echo 'MODO_ACESSO=rapido' > "$ENVF"; acesso aplicar >/dev/null
t "sem token, guarda o endereço sorteado (e não o da API)" 'espera "grep -qx nome-sorteado-1.trycloudflare.com $R 2>/dev/null"'
t "fica marcado como conectado" 'espera "grep -q ^modo=cloudflare $HOME/.tunel-cf-estado"'
acesso aplicar >/dev/null; sleep 0.5
t "aplicar de novo não troca o endereço de quem já está ligado" '[ "$(wc -l < "$HOME/chamadas")" -eq 1 ]'
printf "MODO_ACESSO=cloudflare\nCF_TOKEN=eyJteste\n" > "$ENVF"; acesso aplicar >/dev/null
t "trocar para o túnel com domínio desliga o rápido e usa o token" 'espera "grep -q \"run token=eyJteste\" $HOME/chamadas"'
t "o endereço sorteado é esquecido" '[ ! -f "$R" ]'
echo 'MODO_ACESSO=rapido' > "$ENVF"; acesso aplicar >/dev/null
t "voltar para o rápido pega outro endereço" 'espera "grep -qx nome-sorteado-3.trycloudflare.com $R 2>/dev/null"'
touch "$HOME/cair"
t "o cloudflared caiu: o endereço morto não fica guardado" 'espera "[ ! -f $R ]"'
rm "$HOME/cair"; echo 'MODO_ACESSO=local' > "$ENVF"; acesso aplicar >/dev/null; sleep 0.5
t "só rede local: nenhum túnel ligado" '! pgrep -f "tunel-cf lac[o]" >/dev/null'
[ $FALHAS -eq 0 ] && echo "tudo certo" || { echo "$FALHAS falha(s)"; exit 1; }
