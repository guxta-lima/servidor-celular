#!/data/data/com.termux/files/usr/bin/bash
# Instala o "servidor no celular" num Android com Termux (F-Droid/GitHub, NÃO o da Play Store).
#
# Uso (dentro do Termux, no celular):
#   pkg install -y git && git clone https://github.com/<voce>/servidor-celular && cd servidor-celular
#   bash celular/instalar.sh
#
# Pode rodar de novo quando quiser (atualiza scripts e painel sem apagar sites, bancos nem configurações).
# Senhas e domínio NÃO estão no repositório: o script cria os arquivos de configuração e diz o que preencher.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
ETC="$PREFIX/etc"
passo() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
aviso() { printf '\033[1;33m[!] %s\033[0m\n' "$*"; }
[ -d "$PREFIX" ] && command -v pkg >/dev/null || { echo "Rode este script dentro do Termux."; exit 1; }

passo "1/9 Pacotes (nginx, PHP, MariaDB, Java 21, Node, SSH, túnel)"
# sem perguntas: em conflito de arquivo de configuração fica a versão nova do pacote (o instalador reescreve as nossas depois)
export DEBIAN_FRONTEND=noninteractive
APT="-y -o Dpkg::Options::=--force-confnew -o Dpkg::Options::=--force-confdef"
apt-get update >/dev/null 2>&1 || pkg update -y
apt-get $APT upgrade >/dev/null
apt-get $APT install nginx php php-fpm mariadb nodejs-lts openjdk-21 git rsync openssh autossh websocat \
  cloudflared procps net-tools curl unzip termux-api >/dev/null
echo "ok"

passo "2/9 Pastas"
mkdir -p "$HOME/sites" "$HOME/repos" "$HOME/deploys" "$HOME/painel" "$HOME/.termux/boot" "$HOME/.config" "$PREFIX/var/run" "$ETC/nginx/sites"

passo "3/9 Scripts do servidor (servidor, novo-site, java-app, tunel-vps, modo-bateria, vigia)"
for f in "$REPO"/celular/bin/*; do install -m 755 "$f" "$PREFIX/bin/$(basename "$f")"; done
rm -f "$HOME/.termux/boot/20-tunel-vps"   # substituído por 20-acesso (versões antigas)
for f in "$REPO"/celular/boot/*; do install -m 755 "$f" "$HOME/.termux/boot/$(basename "$f")"; done
echo "ok — scripts de boot em ~/.termux/boot (precisa do app Termux:Boot aberto uma vez)"

passo "4/9 Configurações (nginx, PHP, MariaDB, Termux)"
[ -f "$ETC/nginx/nginx.conf.original" ] || cp "$ETC/nginx/nginx.conf" "$ETC/nginx/nginx.conf.original" 2>/dev/null || true
install -m 644 "$REPO/celular/config/nginx.conf" "$ETC/nginx/nginx.conf"
mkdir -p "$ETC/php/conf.d" "$ETC/my.cnf.d"
install -m 644 "$REPO/celular/config/php-painel.ini" "$ETC/php/conf.d/painel.ini"
install -m 644 "$REPO/celular/config/php-desempenho.ini" "$ETC/php/conf.d/desempenho.ini"
install -m 644 "$REPO/celular/config/mariadb-local.cnf" "$ETC/my.cnf.d/local.cnf"
W="$ETC/php-fpm.d/www.conf"
if [ -f "$W" ]; then  # PHP-FPM sob demanda: poucos processos, somem quando ninguém usa
  sed -i -E "s|^;?listen = .*|listen = $PREFIX/var/run/php-fpm.sock|; s|^;?pm = .*|pm = ondemand|; s|^;?pm.max_children = .*|pm.max_children = 4|; s|^;?pm.process_idle_timeout = .*|pm.process_idle_timeout = 20s|; s|^;?pm.max_requests = .*|pm.max_requests = 300|" "$W"
fi
install -m 644 "$REPO/celular/config/termux.properties" "$HOME/.termux/termux.properties"
if ! grep -q "TELA PRETA do servidor" "$HOME/.bashrc" 2>/dev/null; then cat >> "$HOME/.bashrc" <<'EOF'
pgrep -f "nginx: master" >/dev/null || servidor start >/dev/null 2>&1
# TELA PRETA do servidor: a sessão aberta no próprio celular fica 100% preta (pixel preto = apagado na tela AMOLED).
# Para usar o terminal no celular, toque na tela e aperte qualquer tecla. Pelo SSH nada disso acontece.
if [ -z "$SSH_CONNECTION" ] && [ -t 1 ] && [ "${TELA_PRETA:-1}" = 1 ]; then
  clear; printf '\033[?25l'; read -rs -n1; printf '\033[?25h'; clear
fi
EOF
fi
echo "ok"

passo "5/9 Banco de dados (MariaDB só local + usuário 'dev' para o painel)"
[ -d "$PREFIX/var/lib/mysql/mysql" ] || mariadb-install-db >/dev/null 2>&1 || true
pgrep -f "bin/mariadb[d]" >/dev/null || { nohup mariadbd-safe >/dev/null 2>&1 & sleep 6; }
if [ ! -f "$HOME/db.env" ]; then
  SENHA_DB=$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 20)
  mariadb -u root -e "CREATE USER IF NOT EXISTS 'dev'@'localhost' IDENTIFIED BY '$SENHA_DB'; CREATE USER IF NOT EXISTS 'dev'@'127.0.0.1' IDENTIFIED BY '$SENHA_DB';
    GRANT ALL PRIVILEGES ON *.* TO 'dev'@'localhost'; GRANT ALL PRIVILEGES ON *.* TO 'dev'@'127.0.0.1'; FLUSH PRIVILEGES;"
  printf 'DB_HOST=127.0.0.1\nDB_PORT=3306\nDB_USER=dev\nDB_PASS=%s\n' "$SENHA_DB" > "$HOME/db.env"; chmod 600 "$HOME/db.env"
  echo "usuário dev criado (senha em ~/db.env)"
fi
# endurecimento: sem usuário anônimo, root só pelo socket local
mariadb -u root -e "DROP USER IF EXISTS ''@'localhost'; DROP USER IF EXISTS 'root'@'127.0.0.1'; DROP USER IF EXISTS 'root'@'::1'; FLUSH PRIVILEGES;" 2>/dev/null || true

passo "6/9 SSH (porta 8022, só com chave)"
mkdir -p "$HOME/.ssh"; chmod 700 "$HOME/.ssh"; touch "$HOME/.ssh/authorized_keys"; chmod 600 "$HOME/.ssh/authorized_keys"
S="$ETC/ssh/sshd_config"
grep -q '^PasswordAuthentication no' "$S" || echo 'PasswordAuthentication no' >> "$S"
[ -s "$HOME/.ssh/authorized_keys" ] || aviso "Cole a chave pública do seu PC em ~/.ssh/authorized_keys (senão você fica sem SSH)."
[ -f "$HOME/.ssh/tunel_vps" ] || ssh-keygen -t ed25519 -N '' -C "tunel-$(whoami)" -f "$HOME/.ssh/tunel_vps" >/dev/null

passo "7/9 Painel web (~/painel, porta 8090)"
rsync -a --delete --exclude data --exclude tela --exclude config.env --exclude "*.apk" "$REPO/painel/api" "$REPO/painel/public" "$REPO/painel/bin" "$HOME/painel/"
mkdir -p "$HOME/painel/data"; chmod 700 "$HOME/painel/data"
if [ ! -f "$HOME/painel/config.env" ]; then
  cp "$REPO/painel/config.exemplo.env" "$HOME/painel/config.env"; chmod 600 "$HOME/painel/config.env"
  REDE=$(ip-local --rede 2>/dev/null || true)   # ifconfig não funciona no Android 11+
  [ -n "$REDE" ] && sed -i "s|^REDE_CASA=.*|REDE_CASA=$REDE|" "$HOME/painel/config.env"
  aviso "Edite ~/painel/config.env (DOMINIO, VNC_SENHA, SENHA_INICIAL)."
fi
[ -f "$HOME/.config/servidor-celular.env" ] || { install -m 600 "$REPO/celular/config/servidor-celular.exemplo.env" "$HOME/.config/servidor-celular.env"; aviso "Edite ~/.config/servidor-celular.env (VPS_HOST e TUNEL_WS_URL)."; }
# avisos no celular (ntfy): todo servidor nasce com um tópico aleatório próprio; é só assinar no app ntfy
if [ ! -f "$HOME/painel/data/avisos.json" ]; then
  TOPICO="servidor-$(head -c 6 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  printf '{"ntfy_topico":"%s","ntfy_servidor":"https://ntfy.sh","nivel":"aviso","resolvidos":true}\n' "$TOPICO" > "$HOME/painel/data/avisos.json"
  chmod 600 "$HOME/painel/data/avisos.json"
fi
php "$HOME/painel/api/index.php" aplicar-redes >/dev/null
php "$HOME/painel/api/index.php" gerar-conf
grep -q "rede-local.conf" "$ETC/nginx/nginx.conf" || aviso "nginx.conf sem o include do firewall da rede local (rede-local.conf)."

passo "8/9 Ligando tudo"
termux-wake-lock 2>/dev/null || true
servidor restart || servidor start
nginx -t
vigia start >/dev/null || true
modo-bateria start >/dev/null || true
acesso aplicar || true   # túnel do modo escolhido no painel (padrão: só rede local)

passo "9/9 Pronto"
IP=$(ip-local 2>/dev/null || true)   # no Android 11+ o ifconfig é bloqueado (antes isto parava a instalação com código 1)
# rede de casa gravada com o palpite padrão (o IP não pôde ser lido antes do PHP existir): corrige e reaplica a proteção
REDE=$(ip-local --rede 2>/dev/null || true)
if [ -n "$REDE" ] && grep -q '^REDE_CASA=192\.168\.0\.0/24$' "$HOME/painel/config.env" && [ "$REDE" != "192.168.0.0/24" ] && [ ! -f "$HOME/painel/data/redes.json" ]; then
  sed -i "s|^REDE_CASA=.*|REDE_CASA=$REDE|" "$HOME/painel/config.env"
  php "$HOME/painel/api/index.php" aplicar-redes >/dev/null 2>&1 || true
  echo "rede de casa: $REDE"
fi
cat <<EOF

  Painel na rede de casa:  http://${IP:-IP-DO-CELULAR}:8090   (usuário root; no primeiro acesso você cria a sua conta)
  Senha inicial:           a do SENHA_INICIAL em ~/painel/config.env
                           (ou, se vazio, gerada no primeiro acesso em ~/painel/data/senha-inicial.txt)
  SSH a partir do PC:      ssh -p 8022 $(whoami)@${IP:-IP-DO-CELULAR}
  Avisos no seu celular:   instale o app ntfy (Play Store) e assine o tópico
                           $(grep -o '"ntfy_topico":"[^"]*"' "$HOME/painel/data/avisos.json" 2>/dev/null | cut -d'"' -f4)

  Próximos passos (ver docs/INSTALAR.md):
   1. Abra o app Termux:Boot uma vez (é ele que liga tudo quando o celular reinicia).
   2. Acesso de fora: no painel, menu "Acesso" — escolha só rede local, Cloudflare Tunnel
      ou VPS própria; ele mostra o passo a passo e os arquivos prontos.
EOF
