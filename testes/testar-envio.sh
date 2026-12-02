#!/usr/bin/env bash
# Testes do envio inteligente (docs/ENVIO-INTELIGENTE.md) — roda no PC (Git Bash), contra o celular na rede local.
# Monta projetos de exemplo, envia em partes como o navegador faz, publica em sites temporários e confere cada um.
# Uso: bash testes/testar-envio.sh        (lê testes/.env: PAINEL_USUARIO, PAINEL_SENHA; A5_IP opcional)
set -u
AQUI="$(cd "$(dirname "$0")" && pwd)"; [ -f "$AQUI/.env" ] && . "$AQUI/.env"
IP=${A5_IP:-$(ssh -o BatchMode=yes -o ConnectTimeout=15 ${CEL_SSH:-a5} "ifconfig wlan0 2>/dev/null | awk '/inet /{print \$2; exit}'")}
L=http://$IP:8090; USER=${PAINEL_USUARIO:-root}; PASS=${PAINEL_SENHA:?defina PAINEL_SENHA em testes/.env}
OK=0; FALHA=0; FALHAS=()
t() { if eval "$2" >/dev/null 2>&1; then OK=$((OK+1)); printf '  \e[32m✔\e[0m %s\n' "$1"; else FALHA=$((FALHA+1)); FALHAS+=("$1"); printf '  \e[31m✘\e[0m %s\n' "$1"; fi; }
J=$(mktemp); W=$(mktemp -d)
CSRF=$(curl -s -c "$J" -b "$J" -H 'Content-Type: application/json' -d "{\"user\":\"$USER\",\"pass\":\"$PASS\"}" "$L/api?a=login" | sed -nE 's/.*"csrf":"([^"]+)".*/\1/p')
[ -n "$CSRF" ] || { echo "login falhou"; exit 1; }
api() { local a=$1; shift; curl -s -m 120 -b "$J" -H "X-CSRF: $CSRF" "$@" "$L/api?a=$a"; }
post() { api "$1" -H 'Content-Type: application/json' -d "$2"; }
campo() {   # campo estado.fase  → lê um campo do JSON (caminho com pontos), sem eval
  python -c "import json,sys
d=json.load(sys.stdin)
for k in sys.argv[1].split('.'): d=d[k]
print(d)" "$1" 2>/dev/null; }
PARTE=$((8*1024*1024))

# envia a pasta $1 (ou um arquivo) em partes; imprime o id do envio
enviar() {
  local origem=$1 lista
  lista=$(python - "$origem" <<'PY'
import json, os, sys
o = sys.argv[1]; r = []
if os.path.isfile(o): r.append({"caminho": os.path.basename(o), "tamanho": os.path.getsize(o), "_abs": o})
else:
    base = os.path.basename(o.rstrip('/\\'))
    for d, _, fs in os.walk(o):
        for f in fs:
            a = os.path.join(d, f); rel = os.path.relpath(a, os.path.dirname(o.rstrip('/\\'))).replace('\\', '/')
            r.append({"caminho": rel, "tamanho": os.path.getsize(a), "_abs": a})
print(json.dumps(r))
PY
)
  local corpo; corpo=$(printf '%s' "$lista" | python -c "import json,sys; l=json.load(sys.stdin); print(json.dumps({'arquivos':[{'caminho':x['caminho'],'tamanho':x['tamanho']} for x in l]}))")
  local id; id=$(post envio_iniciar "$corpo" | campo id)
  [ -n "$id" ] || { echo ""; return; }
  local i=0
  while IFS=$'\t' read -r abs tam; do
    local pos=0
    if [ "$tam" -eq 0 ]; then api envio_parte -F "id=$id" -F "i=$i" -F "pos=0" -F "parte=@/dev/null" >/dev/null; fi
    while [ "$pos" -lt "$tam" ]; do
      dd if="$abs" of="$W/parte" bs=1M skip=$((pos/1048576)) count=8 2>/dev/null
      api envio_parte -F "id=$id" -F "i=$i" -F "pos=$pos" -F "parte=@$W/parte" >/dev/null
      pos=$((pos+PARTE))
    done
    i=$((i+1))
  done < <(printf '%s' "$lista" | python -c "import json,sys; [print(x['_abs']+'\t'+str(x['tamanho'])) for x in json.load(sys.stdin)]")
  echo "$id"
}
porta() { api sites | python -c "import json,sys; print([s['porta'] for s in json.load(sys.stdin)['sites'] if s['nome']=='$1'][0])" 2>/dev/null; }
# abre a página do site pela rede local; se o celular estiver num Wi-Fi fora das redes confiáveis (o nginx recusa a
# rede local), confere pelo próprio celular via SSH
pagina() { local p; p=$(porta "$1"); curl -s -m 15 "http://$IP:$p/${2:-}" || ssh -o BatchMode=yes ${CEL_SSH:-a5} "curl -s -m 15 http://127.0.0.1:$p/${2:-}"; }
SITES=()

echo "== preparando projetos de exemplo"
mk() { mkdir -p "$(dirname "$W/$1")"; printf '%s' "$2" > "$W/$1"; }
mk estatico/index.html '<h1>estatico-ok</h1>'; mk estatico/css/a.css 'h1{}'; mk estatico/.env 'SEGREDO=1'
mk vite/package.json '{"scripts":{"build":"vite build"},"devDependencies":{"vite":"5","react":"18"}}'; mk vite/index.html 'fonte-nao-publicar'
mk vite/src/main.jsx 'x'; mk vite/dist/index.html 'vite-ok'; mk vite/dist/assets/a.js 'a'; mk vite/node_modules/lixo/x.js 'x'
mkdir -p "$W/spring/target" "$W/spring/src/main/java"; mk spring/pom.xml '<project/>'; mk spring/src/main/java/A.java 'class A{}'
cp "$AQUI/amostras/ola.jar" "$W/spring/target/loja-1.0.jar"; mk spring/target/loja-1.0.jar.original 'x'
mk zipado/meu-site/index.html 'zip-ok'; (cd "$W/zipado" && python -c "import shutil; shutil.make_archive('site','zip','.','meu-site')")
mk laravel/artisan 'x'; mk laravel/composer.json '{}'; mk laravel/vendor/autoload.php '<?php'; mk laravel/public/index.php '<?php echo "laravel-ok";'
mk laravel/.env 'APP_KEY=x'
mk pagina/promo.html 'pagina-ok'
mk npm/package.json '{"name":"t","version":"1.0.0","scripts":{"build":"node build.js"}}'
mk npm/build.js "require('fs').mkdirSync('dist',{recursive:true});require('fs').writeFileSync('dist/index.html','npm-montado-ok')"
mkdir -p "$W/maven/src/main/java" "$W/maven/.mvn/wrapper"; mk maven/pom.xml '<project/>'; mk maven/src/main/java/A.java 'class A{}'
printf '#!/bin/sh\r\n# mvnw de teste\r\nsh .mvn/wrapper/mvn-interno "$@"\r\n' > "$W/maven/mvnw"
printf '#!/bin/sh\nmkdir -p target && cp .mvn/wrapper/ola.jar target/app-1.0.jar && echo BUILD SUCCESS\n' > "$W/maven/.mvn/wrapper/mvn-interno"
cp "$AQUI/amostras/ola.jar" "$W/maven/.mvn/wrapper/ola.jar"
python - "$AQUI/amostras/ola.jar" "$W/comBanco.jar" <<'PY'
import shutil, sys, zipfile
shutil.copy(sys.argv[1], sys.argv[2])
with zipfile.ZipFile(sys.argv[2], 'a') as z:
    z.writestr('BOOT-INF/classes/application.properties',
               'spring.datasource.url=jdbc:mysql://localhost:3306/loja?createDatabaseIfNotExist=true\n'
               'spring.datasource.username=root\nspring.datasource.password=senha-do-pc\nspring.jpa.hibernate.ddl-auto=update\n')
PY
dd if=/dev/urandom of="$W/grande.bin" bs=1M count=20 2>/dev/null; mkdir -p "$W/grande"; mv "$W/grande.bin" "$W/grande/arquivo.bin"; mk grande/index.html 'grande-ok'

publica() {   # publica ID NOVO_SITE [json extra]
  post envio_publicar "{\"id\":\"$1\",\"novo_site\":\"$2\"${3:+,$3}}"
}

echo "== 1. estático com .env (o .env fica de fora)"
ID=$(enviar "$W/estatico"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "análise: site estático" "printf '%s' '$A' | grep -q 'Site est'"
t "análise avisa do .env" "printf '%s' '$A' | grep -q '.env'"
t "publica num site novo" "publica $ID teste-env-est | grep -q '\"ok\":true'"; SITES+=(teste-env-est)
t "página no ar" "pagina teste-env-est | grep -q estatico-ok"
t ".env não foi publicado" "! pagina teste-env-est .env | grep -q SEGREDO"

echo "== 2. projeto Vite/React com dist/ (publica só a dist, ignora node_modules e o fonte)"
ID=$(enviar "$W/vite"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "análise: pasta pronta dist" "printf '%s' '$A' | grep -q 'pasta pronta (dist)'"
t "publica" "publica $ID teste-env-vite | grep -q '\"ok\":true'"; SITES+=(teste-env-vite)
t "página é a da dist" "pagina teste-env-vite | grep -q vite-ok"
t "assets da dist no ar" "pagina teste-env-vite assets/a.js | grep -q a"

echo "== 3. pasta de projeto Spring (acha o .jar em target/)"
ID=$(enviar "$W/spring"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "análise: app Java com loja-1.0.jar" "printf '%s' '$A' | grep -q 'loja-1.0.jar'"
t "publica (vira app Java)" "publica $ID teste-env-java | grep -q '\"ok\":true'"; SITES+=(teste-env-java)
ok=0; for i in $(seq 1 30); do pagina teste-env-java | grep -q java-ok && { ok=1; break; }; sleep 4; done
t "app Java respondendo" "[ $ok = 1 ]"

echo "== 4. .zip com uma pasta dentro"
ID=$(enviar "$W/zipado/site.zip"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "publica o zip" "publica $ID teste-env-zip | grep -q '\"ok\":true'"; SITES+=(teste-env-zip)
t "conteúdo do zip no ar" "pagina teste-env-zip | grep -q zip-ok"

echo "== 5. PHP com public/ (Laravel): raiz do site em public/, .env fora do alcance"
ID=$(enviar "$W/laravel"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "análise: Laravel" "printf '%s' '$A' | grep -q 'Laravel'"
t "publica" "publica $ID teste-env-php | grep -q '\"ok\":true'"; SITES+=(teste-env-php)
t "PHP rodando pela public/" "pagina teste-env-php | grep -q laravel-ok"
t ".env inacessível" "! pagina teste-env-php .env | grep -q APP_KEY && ! pagina teste-env-php ../.env | grep -q APP_KEY"

echo "== 6. um .html com outro nome vira a página inicial"
ID=$(enviar "$W/pagina"); post envio_analisar "{\"id\":\"$ID\"}" >/dev/null
t "publica" "publica $ID teste-env-pag | grep -q '\"ok\":true'"; SITES+=(teste-env-pag)
t "abre na raiz" "pagina teste-env-pag | grep -q pagina-ok"

echo "== 7. arquivo de 20 MB (3 partes) + voltar versão"
ID=$(enviar "$W/grande"); post envio_analisar "{\"id\":\"$ID\"}" >/dev/null
t "publica por cima do estático" "post envio_publicar '{\"id\":\"$ID\",\"site\":\"teste-env-est\"}' | grep -q '\"ok\":true'"
t "arquivo grande chegou inteiro" "[ \"\$(pagina teste-env-est arquivo.bin | md5sum | cut -c1-32)\" = \"\$(md5sum $W/grande/arquivo.bin | cut -c1-32)\" ]"
t "voltar à versão anterior" "post envio_voltar '{\"site\":\"teste-env-est\"}' | grep -q '\"ok\":true'"
t "versão anterior no ar" "pagina teste-env-est | grep -q estatico-ok"

echo "== 8. trocar o tipo: .jar num site estático (pede e converte)"
ID=$(enviar "$W/spring/target/loja-1.0.jar"); post envio_analisar "{\"id\":\"$ID\"}" >/dev/null
t "publica o jar no site da página" "post envio_publicar '{\"id\":\"$ID\",\"site\":\"teste-env-pag\"}' | grep -q '\"ok\":true'"
ok=0; for i in $(seq 1 30); do pagina teste-env-pag | grep -q java-ok && { ok=1; break; }; sleep 4; done
t "virou app Java e responde" "[ $ok = 1 ]"
t "voltar desfaz (volta a ser página)" "post envio_voltar '{\"site\":\"teste-env-pag\"}' | grep -q '\"ok\":true'"
ok=0; for i in $(seq 1 10); do pagina teste-env-pag | grep -q pagina-ok && { ok=1; break; }; sleep 2; done
t "página de volta" "[ $ok = 1 ]"

echo "== 9. código-fonte npm: monta no celular e publica"
ID=$(enviar "$W/npm"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "análise: precisa montar" "printf '%s' '$A' | grep -q 'precisa montar'"
t "começa a montar" "publica $ID teste-env-npm | grep -q montando"; SITES+=(teste-env-npm)
fase=""; for i in $(seq 1 60); do fase=$(api envio_estado -G --data-urlencode "id=$ID" | campo estado.fase); [ "$fase" = publicado ] || [ "$fase" = erro ] && break; sleep 3; done
t "montagem terminou e publicou ($fase)" "[ '$fase' = publicado ]"
t "página gerada pela montagem" "pagina teste-env-npm | grep -q npm-montado-ok"

echo "== 9b. código-fonte Java com mvnw (#!/bin/sh + fim de linha do Windows): monta e publica"
ID=$(enviar "$W/maven"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "análise: Maven, precisa montar" "printf '%s' '$A' | grep -q 'Maven'"
t "começa a montar" "publica $ID teste-env-mvn | grep -q montando"; SITES+=(teste-env-mvn)
fase=""; for i in $(seq 1 60); do fase=$(api envio_estado -G --data-urlencode "id=$ID" | campo estado.fase); [ "$fase" = publicado ] || [ "$fase" = erro ] && break; sleep 3; done
t "mvnw rodou e publicou ($fase)" "[ '$fase' = publicado ]"
ok=0; for i in $(seq 1 30); do pagina teste-env-mvn | grep -q java-ok && { ok=1; break; }; sleep 4; done
t "app montado responde" "[ $ok = 1 ]"

echo "== 9c. app Java com banco do PC no application.properties: o painel cria o banco do site"
ID=$(enviar "$W/comBanco.jar"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "análise vê o MySQL do projeto" "printf '%s' '$A' | grep -q '\"tipo\":\"mysql\"' && printf '%s' '$A' | grep -q 'loja'"
R=$(publica $ID teste-env-db); SITES+=(teste-env-db)
t "publica e cria o banco teste_env_db" "printf '%s' '$R' | grep -q 'banco teste_env_db criado'"
t "app recebeu o banco (java.env)" "ssh -o BatchMode=yes ${CEL_SSH:-a5} 'grep -q \"datasource.url=jdbc:mysql://127.0.0.1:3306/teste_env_db\" ~/sites/teste-env-db/java.env'"
t "usuário do banco entra" "ssh -o BatchMode=yes ${CEL_SSH:-a5} 'P=\$(grep -o \"datasource.password=[A-Za-z0-9]*\" ~/sites/teste-env-db/java.env | cut -d= -f2); mariadb -u teste_env_db -p\$P -h 127.0.0.1 -N -e \"SELECT 1\" teste_env_db' | grep -q 1"
ok=0; for i in $(seq 1 30); do pagina teste-env-db | grep -q java-ok && { ok=1; break; }; sleep 4; done
t "app no ar" "[ $ok = 1 ]"
t "republicar não cria outro banco" "ID2=\$(enviar $W/comBanco.jar); post envio_analisar \"{\\\"id\\\":\\\"\$ID2\\\"}\" >/dev/null; post envio_publicar \"{\\\"id\\\":\\\"\$ID2\\\",\\\"site\\\":\\\"teste-env-db\\\"}\" | grep -v 'criado' | grep -q '\"ok\":true'"
echo "== 9d. diagnóstico de app que não sobe (o vigia explica o motivo)"
# o "republicar" acima reinicia o app em segundo plano (~1 s depois de responder): espera esse reinício e para o app,
# senão as linhas "iniciando/parado" caem no log por cima do que estes testes escrevem
sleep 6; ssh -o BatchMode=yes ${CEL_SSH:-a5} 'java-app stop teste-env-db' >/dev/null 2>&1
t "diagnóstico: banco recusou" "ssh -o BatchMode=yes ${CEL_SSH:-a5} 'cp ~/sites/teste-env-db/logs/app.log ~/sites/teste-env-db/logs/app.log.b; printf \"=== x ===\njava.sql.SQLException: Access denied for user root\n\" >> ~/sites/teste-env-db/logs/app.log; php -r \"const HOME_DIR=\\\"/data/data/com.termux/files/home\\\"; require HOME_DIR.\\\"/painel/api/java-banco.php\\\"; echo java_diagnostico(\\\"teste-env-db\\\")[\\\"tipo\\\"];\"' | grep -q banco"
t "diagnóstico: falta memória" "ssh -o BatchMode=yes ${CEL_SSH:-a5} 'printf \"=== x ===\njava.lang.OutOfMemoryError: Java heap space\n\" >> ~/sites/teste-env-db/logs/app.log; php -r \"const HOME_DIR=\\\"/data/data/com.termux/files/home\\\"; require HOME_DIR.\\\"/painel/api/java-banco.php\\\"; echo java_diagnostico(\\\"teste-env-db\\\")[\\\"tipo\\\"];\"' | grep -q memoria"

echo "== 10. gerenciador de arquivos (juntar numa pasta, sem abrir zip)"
ID=$(enviar "$W/zipado/site.zip"); post envio_analisar "{\"id\":\"$ID\",\"bruto\":true}" >/dev/null
t "junta na pasta docs" "post envio_publicar '{\"id\":\"$ID\",\"site\":\"teste-env-zip\",\"modo\":\"juntar\",\"dir\":\"\"}' | grep -q '\"ok\":true'"
t "zip ficou como arquivo e o site continua" "pagina teste-env-zip site.zip | head -c 2 | grep -q PK && pagina teste-env-zip | grep -q zip-ok"

echo "== 11. segurança: importar por link só de endereço público; ZIP que explode ao abrir"
for u in http://127.0.0.1:8090/ http://localhost/ http://192.168.1.1/ http://10.0.0.1/ http://169.254.169.254/latest/meta-data/ http://100.64.0.1/ 'http://[::1]/' http://0.0.0.0/ http://2130706433/ http://127.1/; do
  t "link interno recusado: $u" "post url_importar '{\"nome\":\"teste-env-zip\",\"url\":\"$u\"}' | grep -q 'endereços públicos'"
done
t "link com usuário e senha recusado" "post url_importar '{\"nome\":\"teste-env-zip\",\"url\":\"https://usuario:senha@example.com/\"}' | grep -q 'usuário e senha'"
t "file:// e gopher:// recusados" "post url_importar '{\"nome\":\"teste-env-zip\",\"url\":\"file:///etc/passwd\"}' | grep -q 'http(s) válido' && post url_importar '{\"nome\":\"teste-env-zip\",\"url\":\"gopher://127.0.0.1:6379/\"}' | grep -q 'http(s) válido'"
t "link público de verdade ainda funciona (example.com)" "post url_importar '{\"nome\":\"teste-env-zip\",\"url\":\"https://example.com/\"}' | grep -q '\"ok\":true'"
python - "$W/bomba.zip" "$W/muitos.zip" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:      # 700 MB de zeros viram ~700 KB
    with z.open('grande.bin', 'w', force_zip64=True) as f:
        bloco = bytes(1024 * 1024)
        for _ in range(700): f.write(bloco)
with zipfile.ZipFile(sys.argv[2], 'w', zipfile.ZIP_STORED) as z:                         # 20.001 arquivos vazios
    for i in range(20001): z.writestr('d/%d.txt' % i, '')
PY
ID=$(enviar "$W/bomba.zip"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "ZIP de ~700 KB que viraria 700 MB é recusado" "printf '%s' '$A' | grep -q 'depois de aberto'"
ID=$(enviar "$W/muitos.zip"); A=$(post envio_analisar "{\"id\":\"$ID\"}")
t "ZIP com 20.001 arquivos é recusado" "printf '%s' '$A' | grep -q 'arquivos demais'"
t "ZIP normal continua abrindo" "ID=\$(enviar \"$W/zipado/site.zip\"); post envio_analisar \"{\\\"id\\\":\\\"\$ID\\\"}\" | grep -q '\"ok\":true'"
# o upload clássico de .zip (site_upload) e o importar-por-link usam outro extrator: também precisam do teto
t "upload clássico (site_upload): ZIP bomba recusado" "api site_upload -F nome=teste-env-zip -F arquivo=@$W/bomba.zip | grep -q 'depois de aberto'"
t "upload clássico (site_upload): ZIP com 20.001 arquivos recusado" "api site_upload -F nome=teste-env-zip -F arquivo=@$W/muitos.zip | grep -q 'arquivos demais'"
t "upload clássico (site_upload): ZIP normal continua funcionando" "api site_upload -F nome=teste-env-zip -F arquivo=@$W/zipado/site.zip | grep -q '\"ok\":true'"

echo "== 12. força bruta: palpites de senha em paralelo continuam bloqueando"
post bloqueio_limpar '{"ip":"*"}' >/dev/null
for i in $(seq 1 12); do curl -s -m 30 -o /dev/null -H 'Content-Type: application/json' -d "{\"user\":\"$USER\",\"pass\":\"errada-$i-xyz\"}" "$L/api?a=login" & done; wait
# guarda contra regressão: com 12 palpites simultâneos o bloqueio precisa acontecer (o código sem trava também passava aqui: a janela da corrida é pequena)
t "12 palpites errados simultâneos bloqueiam o IP (o seguinte recebe 429)" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{\"user\":\"$USER\",\"pass\":\"errada-final\"}' $L/api?a=login)\" = 429 ]"
post bloqueio_limpar '{"ip":"*"}' >/dev/null
t "desbloqueio funciona e a senha certa entra de novo" "curl -s -H 'Content-Type: application/json' -d '{\"user\":\"$USER\",\"pass\":\"$PASS\"}' $L/api?a=login | grep -q '\"ok\":true'"

echo "== limpando"
for s in "${SITES[@]}"; do post site_excluir "{\"nome\":\"$s\",\"confirmar\":\"$s\"}" >/dev/null; done
t "sites de teste removidos" "! api sites | grep -q teste-env-"
ssh -o BatchMode=yes ${CEL_SSH:-a5} 'for b in $(mariadb -u root -N -e "SHOW DATABASES LIKE \"teste_env_%\""); do mariadb -u root -e "DROP DATABASE \`$b\`; DROP USER IF EXISTS \"$b\"@\"127.0.0.1\"; DROP USER IF EXISTS \"$b\"@\"localhost\";"; done' >/dev/null 2>&1
rm -rf "$W" "$J"
echo; echo "RESULTADO: $OK ok, $FALHA falha(s)"; for f in "${FALHAS[@]}"; do echo "  - $f"; done
[ "$FALHA" = 0 ]
