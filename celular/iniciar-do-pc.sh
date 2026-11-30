#!/data/data/com.termux/files/usr/bin/bash
# Chamado pelo instalador do PC (app do Windows ou instalador/instalar-no-celular.ps1), dentro do Termux:
#   bash /sdcard/Download/servidor-celular/iniciar.sh
# Precisa do bash (usa "exec > >(tee …)"). No Termux novo o "sh" é outro shell e dava "Syntax error: redirection
# unexpected" na linha do tee: se alguém rodar com sh, recomeça sozinho no bash.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# Extrai o projeto, grava as senhas geradas pelo PC, instala tudo e deixa um "pronto.txt" para o PC ler.
SRC=/sdcard/Download/servidor-celular
LOG=$SRC/instalacao.log
exec > >(tee -a "$LOG") 2>&1
echo "== $(date '+%F %T') início"
set -e
mkdir -p "$HOME/servidor-celular" "$HOME/painel" "$HOME/.config" "$HOME/.ssh"
tar xzf "$SRC/servidor-celular.tar.gz" -C "$HOME/servidor-celular"
chmod 700 "$HOME/.ssh"
if [ -f "$SRC/chave-pc.pub" ]; then
  tr -d '\r' < "$SRC/chave-pc.pub" >> "$HOME/.ssh/authorized_keys"; sort -u -o "$HOME/.ssh/authorized_keys" "$HOME/.ssh/authorized_keys"; chmod 600 "$HOME/.ssh/authorized_keys"
fi
# valores gerados no PC (senha inicial do painel e do VNC); o arquivo é apagado logo depois
SENHA_INICIAL=""; VNC_SENHA=""; VNC_CHAVE=""
[ -f "$SRC/valores.env" ] && . "$SRC/valores.env"
rm -f "$SRC/valores.env"
if [ ! -f "$HOME/painel/config.env" ]; then
  REDE=$(bash "$HOME/servidor-celular/celular/bin/ip-local" --rede 2>/dev/null || true)   # vazio no 1º uso: o instalar.sh corrige no fim
  cat > "$HOME/painel/config.env" <<EOF
; Configuração local do painel (NÃO vai para o Git). Ajuste pelo painel: Acesso.
DOMINIO=localhost
VNC_SENHA=$VNC_SENHA
VNC_CHAVE=$VNC_CHAVE
SENHA_INICIAL=$SENHA_INICIAL
REDE_CASA=${REDE:-192.168.0.0/24}
NOME_APARELHO=$(getprop ro.product.model | tr ' ' '-')
EOF
  chmod 600 "$HOME/painel/config.env"
fi
# instalou de novo por cima: o PC reconfigurou o droidVNC com senha e chave novas; o painel passa a usar as novas
for par in "VNC_SENHA:$VNC_SENHA" "VNC_CHAVE:$VNC_CHAVE"; do
  k=${par%%:*}; v=${par#*:}; [ -n "$v" ] || continue
  if grep -q "^$k=" "$HOME/painel/config.env"; then sed -i "s|^$k=.*|$k=$v|" "$HOME/painel/config.env"; else echo "$k=$v" >> "$HOME/painel/config.env"; fi
done
[ -f "$HOME/.config/servidor-celular.env" ] || printf '# Túnel e acesso de fora (painel → Acesso)\nMODO_ACESSO=local\n' > "$HOME/.config/servidor-celular.env"
chmod 600 "$HOME/.config/servidor-celular.env"
set +e
bash "$HOME/servidor-celular/celular/instalar.sh"
R=$?
# instalou de novo por cima ("Tentar de novo"): o PC gerou e vai mostrar uma senha inicial nova; se ninguém fez o
# primeiro acesso ainda, o root passa a usar ela (antes ficava a da primeira tentativa e a mostrada não entrava)
[ -n "$SENHA_INICIAL" ] && SENHA_NOVA="$SENHA_INICIAL" php "$HOME/painel/api/index.php" senha-inicial 2>/dev/null || true
IP=$(bash "$HOME/servidor-celular/celular/bin/ip-local" 2>/dev/null || true)
{
  echo "resultado=$R"
  echo "ip=$IP"
  echo "painel=http://$IP:8090"
  echo "usuario_ssh=$(whoami)"
  echo "senha_inicial=$SENHA_INICIAL"
  echo "ntfy_topico=$(grep -o '"ntfy_topico":"[^"]*"' "$HOME/painel/data/avisos.json" 2>/dev/null | cut -d'"' -f4)"
} > "$SRC/pronto.txt"
echo "== $(date '+%F %T') fim (código $R)"
