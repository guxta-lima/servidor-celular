#!/usr/bin/env bash
# Bateria de testes do servidor A5 — roda no PC (Git Bash). Uso: bash testar-servidor.sh [--completo]
# --completo também cria/exclui sites temporários, testa Java e git push (precisa dos sites de exemplo).
# Apelidos SSH (no ~/.ssh/config do PC; podem ser trocados no testes/.env)
[ -f "$(dirname "$0")/.env" ] && . "$(dirname "$0")/.env"
CEL=${CEL_SSH:-celular}; CEL_FORA=${CEL_FORA_SSH:-celular-fora}; VPS=${VPS_SSH:-vps}
# IP local atual do celular (muda quando ele troca de rede): pergunta a ele pela VPS. Ou: A5_IP=x.x.x.x bash testar-servidor.sh
IP=${A5_IP:-$(ssh -o BatchMode=yes -o ConnectTimeout=20 $CEL_FORA "ifconfig wlan0 2>/dev/null | awk '/inet /{print \$2; exit}'" 2>/dev/null)}; [ -n "$IP" ] || { echo "Não achei o IP do celular: defina A5_IP no testes/.env"; exit 1; }
# Configuração local (fora do Git): testes/.env  — copie de testes/.env.exemplo
[ -f "$(dirname "$0")/.env" ] && . "$(dirname "$0")/.env"
L=http://$IP:8090; X=https://${DOMINIO:?defina DOMINIO em testes/.env}
USER=${PAINEL_USUARIO:-root}; PASS=${PAINEL_SENHA:?defina PAINEL_SENHA em testes/.env}
COMPLETO=0; [ "${1:-}" = "--completo" ] && COMPLETO=1
OK=0; FALHA=0; FALHAS=()
t() { # t "descrição" comando...   (passa se o comando retornar 0)
  if eval "$2" >/dev/null 2>&1; then OK=$((OK+1)); printf '  \e[32m✔\e[0m %s\n' "$1"
  else FALHA=$((FALHA+1)); FALHAS+=("$1"); printf '  \e[31m✘\e[0m %s\n' "$1"; fi
}
cod() { curl -s --ssl-no-revoke -o /dev/null -w '%{http_code}' -m 20 "$@"; }
porta() { (exec 3<>/dev/tcp/$IP/$1) 2>/dev/null; }
J=$(mktemp); JX=$(mktemp)
login() { curl -s --ssl-no-revoke -c "$1" -b "$1" -H 'Content-Type: application/json' -d "{\"user\":\"$USER\",\"pass\":\"$PASS\"}" "$2/api?a=login" | sed -nE 's/.*"csrf":"([^"]+)".*/\1/p'; }
api() { curl -s --ssl-no-revoke -m 60 -b "$J" -H "X-CSRF: $CSRF" "$@"; }

echo "== 1. Rede e portas"
t "porta 8022 (SSH)" "porta 8022"
t "porta 8090 (painel)" "porta 8090"
t "tela VNC fechada para a rede (5900)" "! porta 5900"
t "tela VNC fechada para a rede (5800)" "! porta 5800"
t "SSH com chave (ssh a5)" "ssh -o BatchMode=yes -o ConnectTimeout=8 $CEL true"

echo "== 2. Serviços no celular"
ST=$(ssh -o BatchMode=yes $CEL 'servidor status; tunel-vps status' 2>/dev/null)
for s in sshd nginx php-fpm mariadb; do t "serviço $s ligado" "grep -q '\[ok\]  $s' <<<\"\$ST\""; done
t "túnel até a VPS ligado" "grep -q 'tunel: ligado' <<<\"\$ST\""
t "Java instalado" "ssh -o BatchMode=yes $CEL 'java -version' 2>&1 | grep -q 21"
t "boot: 4 scripts de início" "[ \$(ssh -o BatchMode=yes $CEL 'ls ~/.termux/boot | wc -l') -ge 3 ]"

echo "== 3. Painel (rede local)"
t "página do painel 200" "[ \$(cod $L/) = 200 ]"
t "página sem cache (no-cache)" "curl -sI $L/ | grep -qi 'cache-control: no-cache'"
t "API exige login" "curl -s $L/api?a=status | grep -q 'não autenticado'"
t "senha errada recusada" "curl -s -H 'Content-Type: application/json' -d '{\"user\":\"root\",\"pass\":\"errada\"}' $L/api?a=login | grep -q incorretos"
CSRF=$(login "$J" "$L")
t "login no painel" "[ -n \"$CSRF\" ]"
t "status com métricas" "api $L/api?a=status | grep -q '\"servicos\"'"
t "lista de sites" "api $L/api?a=sites | grep -q '\"sites\"'"
t "bancos de dados" "api $L/api?a=bancos | grep -q '\"ok\":true'"
for q in nginx acessos mariadb tunel; do t "log $q" "api '$L/api?a=logs&q=$q' | grep -q '\"ok\":true'"; done
t "informações do aparelho" "api $L/api?a=info | grep -q versoes"
t "POST sem token CSRF bloqueado" "curl -s -b $J -H 'Content-Type: application/json' -d '{\"id\":\"tunel\",\"op\":\"restart\"}' $L/api?a=servico | grep -q 'token inválido'"
PRIMEIRO=$(api $L/api?a=sites 2>/dev/null | grep -oE '"nome":"[a-z0-9-]+"' | head -1 | cut -d'"' -f4)
[ -n "$PRIMEIRO" ] && t "site via painel sem login redireciona ao login" "[ \$(cod $L/s/$PRIMEIRO/) = 302 ]"
t "site inexistente → 404" "[ \$(cod -b $J $L/s/nao-existe-xyz/) = 404 ]"
t "ação desconhecida → 404" "[ \$(cod -b $J $L/api?a=xyz) = 404 ]"

echo "== 4. Sites existentes"
SITES=$(api $L/api?a=sites | grep -oE '"nome":"[a-z0-9-]+","porta":[0-9]+')
while read -r l; do [ -z "$l" ] && continue
  n=$(sed -E 's/"nome":"([^"]+)".*/\1/' <<<"$l"); p=$(sed -E 's/.*"porta":([0-9]+)/\1/' <<<"$l")
  t "site $n pelo painel" "cod -b $J $L/s/$n/ | grep -qE '^(200|30[12])$'"
  t "site $n direto na porta $p" "cod http://$IP:$p/ | grep -qE '^(200|30[12])$'"
done <<<"$SITES"

if [ $COMPLETO = 1 ]; then
  echo "== 5. Criar / enviar / excluir (sites temporários)"
  t "criar site estático" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-teste-html\",\"modelo\":\"html\"}' $L/api?a=site_criar | grep -q '\"ok\":true'"
  T=$(mktemp -d); mkdir -p $T/dist/css; echo '<link rel="stylesheet" href="/css/s.css"><h1>ZIP-OK</h1>' > $T/dist/index.html; echo 'h1{color:red}' > $T/dist/css/s.css
  (cd $T && powershell.exe -NoProfile -Command "Compress-Archive -Path dist -DestinationPath s.zip" >/dev/null)
  t "enviar .zip (formato Windows)" "api -F nome=zz-teste-html -F arquivo=@$T/s.zip $L/api?a=site_upload | grep -q '\"ok\":true'"
  t "conteúdo do zip publicado" "curl -s -b $J $L/s/zz-teste-html/ | grep -q ZIP-OK"
  t "caminhos /css reescritos" "[ \$(cod -b $J $L/s/zz-teste-html/css/s.css) = 200 ]"
  t "criar site PHP" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-teste-php\",\"modelo\":\"php\"}' $L/api?a=site_criar | grep -q '\"ok\":true'"
  t "PHP executando" "curl -s -b $J $L/s/zz-teste-php/ | grep -q 'rodando no celular'"
  t "nome inválido recusado" "api -H 'Content-Type: application/json' -d '{\"nome\":\"../x\",\"modelo\":\"html\"}' $L/api?a=site_criar | grep -q 'inválido'"
  t "criar banco zz_teste" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz_teste\"}' $L/api?a=bancos | grep -q zz_teste"
  for n in zz-teste-html zz-teste-php; do
    t "excluir $n" "api -H 'Content-Type: application/json' -d '{\"nome\":\"$n\",\"confirmar\":\"$n\"}' $L/api?a=site_excluir | grep -q '\"ok\":true'"
  done
  t "exclusão sem confirmação recusada" "api -H 'Content-Type: application/json' -d '{\"nome\":\"inicio\",\"confirmar\":\"x\"}' $L/api?a=site_excluir | grep -q 'Confirmação'"
  ssh -o BatchMode=yes $CEL "mariadb -u root -e 'DROP DATABASE IF EXISTS zz_teste'" 2>/dev/null

  echo "== 6. Bloqueio contra força bruta (IP falso, só no celular)"
  R=$(ssh -o BatchMode=yes $CEL 'for i in 1 2 3 4 5 6; do curl -s -H "X-Forwarded-For: 203.0.113.77" -H "Content-Type: application/json" -d "{\"user\":\"root\",\"pass\":\"x$i\"}" http://127.0.0.1:8090/api?a=login; echo; done; php -r "\$f=getenv(\"HOME\").\"/painel/data/bloqueio.json\";\$b=json_decode(file_get_contents(\$f),true);unset(\$b[\"ips\"][\"203.0.113.77\"]);\$b[\"global\"]=[];file_put_contents(\$f,json_encode(\$b));"')
  t "6ª tentativa errada bloqueada (429)" "tail -1 <<<\"\$R\" | grep -q 'Muitas tentativas'"

  if api $L/api?a=sites | grep -q '"nome":"demo-spring"'; then
    echo "== 7. Java / Spring Boot"
    t "app Java no ar" "api $L/api?a=sites | grep -o '\"nome\":\"demo-spring\"[^]]*' | grep -q '\"pronto\":true'"
    t "Spring Boot responde /api/ping" "curl -s -b $J $L/s/demo-spring/api/ping | grep -q '\"ok\":true'"
    t "parar app Java" "api -H 'Content-Type: application/json' -d '{\"nome\":\"demo-spring\",\"op\":\"stop\"}' $L/api?a=java | grep -q ok"
    sleep 8
    t "app parado mostra página 'iniciando'" "curl -s -b $J $L/s/demo-spring/ | grep -q 'iniciando ou parado'"
    t "ligar app Java" "api -H 'Content-Type: application/json' -d '{\"nome\":\"demo-spring\",\"op\":\"start\"}' $L/api?a=java | grep -q ok"
    for i in $(seq 1 25); do sleep 6; curl -s -b $J $L/s/demo-spring/api/ping | grep -q '"ok":true' && break; done
    t "app Java voltou (${i}x6 s)" "curl -s -b $J $L/s/demo-spring/api/ping | grep -q '\"ok\":true'"
    t "log do app Java" "api '$L/api?a=logs&q=java:demo-spring' | grep -q Started"
  fi

  if api $L/api?a=sites | grep -q '"nome":"teste-git"'; then
    echo "== 8. Deploy com git push"
    G=$(mktemp -d); MARCA="git-$(date +%s)"
    ( cd $G && git init -q -b main && git config user.name t && git config user.email t@l && echo "<h1>$MARCA</h1>" > index.html && git add . && git commit -qm "teste $MARCA" && git remote add celular a5:~/repos/teste-git.git && git push -q -f celular main ) >/dev/null 2>&1
    t "git push publicou" "curl -s -b $J $L/s/teste-git/ | grep -q $MARCA"
  fi
fi

if [ $COMPLETO = 1 ]; then
  echo "== 12. Usuários, papéis e sessões"
  JD=$(mktemp)
  t "admin cria usuário dev temporário" "api -H 'Content-Type: application/json' -d '{\"user\":\"zz-teste\",\"papel\":\"dev\",\"senha\":\"zzteste1\"}' $L/api?a=usuario_salvar | grep -q criado"
  CD=$(curl -s -c $JD -b $JD -H 'Content-Type: application/json' -d '{"user":"zz-teste","pass":"zzteste1"}' "$L/api?a=login" | sed -nE 's/.*"csrf":"([^"]+)".*/\1/p')
  t "dev faz login" "[ -n \"$CD\" ]"
  t "dev NÃO cria usuário" "curl -s -b $JD -H 'X-CSRF: $CD' -H 'Content-Type: application/json' -d '{\"user\":\"x9\",\"papel\":\"admin\",\"senha\":\"1234\"}' $L/api?a=usuario_salvar | grep -q 'permissão'"
  t "dev NÃO para serviços" "curl -s -b $JD -H 'X-CSRF: $CD' -H 'Content-Type: application/json' -d '{\"id\":\"mariadb\",\"op\":\"stop\"}' $L/api?a=servico | grep -q 'permissão'"
  t "dev troca a própria senha" "curl -s -b $JD -H 'X-CSRF: $CD' -H 'Content-Type: application/json' -d '{\"atual\":\"zzteste1\",\"nova\":\"zzteste2\"}' $L/api?a=senha | grep -q alterada"
  t "sessão aparece para o admin" "api $L/api?a=sessoes | grep -q zz-teste"
  t "histórico registra os acessos" "api $L/api?a=acessos | grep -q 'senha alterada'"
  t "desativar derruba a sessão" "api -H 'Content-Type: application/json' -d '{\"user\":\"zz-teste\",\"papel\":\"dev\",\"ativo\":false}' $L/api?a=usuario_salvar >/dev/null; curl -s -b $JD $L/api?a=status | grep -q 'não autenticado'"
  t "excluir usuário temporário" "api -H 'Content-Type: application/json' -d '{\"user\":\"zz-teste\"}' $L/api?a=usuario_excluir | grep -q excluído"

  echo "== 13. Arquivos, GitHub, link e webhook"
  api -H 'Content-Type: application/json' -d '{"nome":"zz-pub","modelo":"html"}' $L/api?a=site_criar >/dev/null
  t "editor: criar arquivo em pasta nova" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-pub\",\"caminho\":\"css/a.css\",\"conteudo\":\"h1{}\"}' $L/api?a=arq_salvar | grep -q Salvo"
  t "arquivo novo servido na hora" "[ \$(cod -b $J $L/s/zz-pub/css/a.css) = 200 ]"
  t "listar pastas" "api '$L/api?a=arq_listar&nome=zz-pub&dir=css' | grep -q a.css"
  t "bloqueia escapar da pasta" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-pub\",\"caminho\":\"../../x.php\",\"conteudo\":\"x\"}' $L/api?a=arq_salvar | grep -q inválido"
  t "importar do GitHub" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-pub\",\"url\":\"https://github.com/octocat/Spoon-Knife\",\"branch\":\"main\"}' $L/api?a=git_importar | grep -q Publicado"
  t "atualizar do GitHub" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-pub\"}' $L/api?a=git_atualizar | grep -q Publicado"
  # deploy automático: link + segredo (assinatura X-Hub-Signature-256 do GitHub); o link antigo com &token= continua valendo
  WR=$(api -H 'Content-Type: application/json' -d '{"nome":"zz-pub"}' $L/api?a=webhook_gerar)
  W=$(sed -nE 's/.*"url":"([^"]+)".*/\1/p' <<<"$WR" | sed 's#\\/#/#g' | sed "s#$X#$L#"); SEG=$(sed -nE 's/.*"segredo":"([^"]+)".*/\1/p' <<<"$WR")
  hook() { local c=$1; shift; curl -s -X POST -H 'Content-Type: application/json' "$@" -d "$c" "$W"; }
  assin() { printf '%s' "$1" | openssl dgst -sha256 -hmac "$SEG" | awk '{print "sha256="$NF}'; }
  CP='{"ref":"refs/heads/main","after":"1111111111111111111111111111111111111111"}'; CO='{"ref":"refs/heads/outra","after":"2222222222222222222222222222222222222222"}'
  t "webhook assinado (GitHub) publica" "hook '$CP' -H 'X-GitHub-Event: push' -H \"X-Hub-Signature-256: \$(assin '$CP')\" | grep -q iniciado"
  t "webhook: ping responde" "hook '{}' -H 'X-GitHub-Event: ping' -H \"X-Hub-Signature-256: \$(assin '{}')\" | grep -q pong"
  t "webhook: push em outra branch ignorado" "hook '$CO' -H 'X-GitHub-Event: push' -H \"X-Hub-Signature-256: \$(assin '$CO')\" | grep -q ignorado"
  t "webhook: link antigo com token publica" "curl -s -X POST '$W&token=$SEG' | grep -q iniciado"
  t "webhook com assinatura errada recusado" "hook '$CP' -H 'X-GitHub-Event: push' -H 'X-Hub-Signature-256: sha256=00' | grep -q 'não autorizado'"
  t "webhook sem assinatura recusado" "curl -s -X POST '$W' | grep -q 'não autorizado'"
  sleep 8   # deixa o deploy disparado pelo webhook terminar antes dos próximos testes
  t "importar de link (zip)" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-pub\",\"url\":\"https://github.com/octocat/Spoon-Knife/archive/refs/heads/main.zip\"}' $L/api?a=url_importar | grep -q publicado"
  t "link interno bloqueado" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-pub\",\"url\":\"http://127.0.0.1:8090/\"}' $L/api?a=url_importar | grep -q públicos"
  sleep 3
  t "excluir site temporário" "api -H 'Content-Type: application/json' -d '{\"nome\":\"zz-pub\",\"confirmar\":\"zz-pub\"}' $L/api?a=site_excluir | grep -q '\"ok\":true'"
  t "gzip ativo" "curl -s -H 'Accept-Encoding: gzip' -D - -o /dev/null $L/app.js | grep -qi 'content-encoding: gzip'"

  echo "== 14. Servidor detalhado, bancos e segurança avançada"
  t "status detalhado (cpu, bateria, processos)" "api $L/api?a=servidor | grep -q '\"processos\"'"
  t "vnc aceita login local (necessário p/ reiniciar)" "ssh -o BatchMode=yes $CEL 'php -r \"require getenv(\\\"HOME\\\").\\\"/painel/api/config.php\\\"; require getenv(\\\"HOME\\\").\\\"/painel/api/celular.php\\\"; [\\\$s]=vnc_conectar(); fclose(\\\$s); echo 1;\"' | grep -q 1"
  t "reiniciar celular exige confirmação" "api -H 'Content-Type: application/json' -d '{\"confirmar\":\"nao\"}' $L/api?a=reiniciar_celular | grep -q Confirmação"
  api -H 'Content-Type: application/json' -d '{"nome":"zz_teste"}' $L/api?a=bancos >/dev/null
  t "SQL cria tabela e insere" "api -H 'Content-Type: application/json' -d '{\"db\":\"zz_teste\",\"sql\":\"CREATE TABLE t (id INT AUTO_INCREMENT PRIMARY KEY, nome VARCHAR(20)); INSERT INTO t (nome) VALUES (\\\"a\\\"),(\\\"b\\\")\"}' $L/api?a=db_sql | grep -q afetadas"
  t "listar tabelas" "api '$L/api?a=db_tabelas&db=zz_teste' | grep -q '\"nome\":\"t\"'"
  t "ver registros" "api '$L/api?a=db_dados&db=zz_teste&tabela=t' | grep -q '\"total\":2'"
  t "editar registro" "api -H 'Content-Type: application/json' -d '{\"db\":\"zz_teste\",\"tabela\":\"t\",\"pk\":{\"id\":\"1\"},\"valores\":{\"nome\":\"z\"}}' $L/api?a=db_linha_salvar | grep -q atualizado"
  t "excluir registro" "api -H 'Content-Type: application/json' -d '{\"db\":\"zz_teste\",\"tabela\":\"t\",\"pk\":{\"id\":\"2\"}}' $L/api?a=db_linha_excluir | grep -q excluído"
  t "exportar .sql" "api '$L/api?a=db_exportar&db=zz_teste' | grep -q 'CREATE TABLE'"
  t "SQL perigoso bloqueado" "api -H 'Content-Type: application/json' -d '{\"db\":\"zz_teste\",\"sql\":\"DROP DATABASE zz_teste\"}' $L/api?a=db_sql | grep -q 'não é permitido'"
  t "banco do sistema protegido" "api '$L/api?a=db_tabelas&db=mysql' | grep -q inválido"
  t "excluir banco" "api -H 'Content-Type: application/json' -d '{\"db\":\"zz_teste\",\"confirmar\":\"zz_teste\"}' $L/api?a=db_excluir | grep -q excluído"
  t "bloquear IP" "api -H 'Content-Type: application/json' -d '{\"ip\":\"203.0.113.88\",\"motivo\":\"teste\"}' $L/api?a=ip_bloquear | grep -q bloqueado"
  t "IP bloqueado recebe 403 no nginx" "ssh -o BatchMode=yes $CEL 'curl -s -o /dev/null -w %{http_code} -H \"X-Forwarded-For: 203.0.113.88\" http://127.0.0.1:8090/' | grep -q 403"
  t "não deixa bloquear o próprio IP" "api -H 'Content-Type: application/json' -d '{\"ip\":\"'\$(api $L/api?a=ips | sed -nE 's/.*\"meu_ip\":\"([^\"]+)\".*/\\1/p')'\"}' $L/api?a=ip_bloquear | grep -q 'próprio IP'"
  t "liberar IP" "api -H 'Content-Type: application/json' -d '{\"ip\":\"203.0.113.88\"}' $L/api?a=ip_desbloquear | grep -q liberado"
  POL=$(api $L/api?a=politica)
  t "política: senha proibida recusada" "api -H 'Content-Type: application/json' -d '{\"min\":4,\"proibidas\":[\"zzproibida\"]}' $L/api?a=politica >/dev/null; api -H 'Content-Type: application/json' -d '{\"user\":\"zz-pol\",\"papel\":\"leitura\",\"senha\":\"zzproibida\"}' $L/api?a=usuario_salvar | grep -q proibidas"
  api -H 'Content-Type: application/json' -d "$(echo "$POL" | sed -E 's/.*"min":([0-9]+),"proibidas":(\[[^]]*\]).*/{"min":\1,"proibidas":\2}/')" $L/api?a=politica >/dev/null

  echo "== 15. Manutenção: backup, atualizar, avisos e duas etapas"
  totp() { python -c "import hmac,hashlib,struct,time,base64,sys; k=base64.b32decode(sys.argv[1]); h=hmac.new(k,struct.pack('>Q',int(time.time())//30),hashlib.sha1).digest(); o=h[19]&15; print('%06d'%((struct.unpack('>I',h[o:o+4])[0]&0x7fffffff)%1000000))" "$1"; }
  t "TOTP do servidor bate com o padrão (RFC 6238)" "ssh -o BatchMode=yes $CEL 'cd ~/painel/api && php -r \"const HOME_DIR=\\\"/tmp\\\"; const DATA=\\\"/tmp\\\"; function ler_json(\\\$f,\\\$p=[]){return \\\$p;} function cfg(\\\$a,\\\$b=\\\"\\\"){return \\\$b;} require \\\"manutencao.php\\\"; echo totp_codigo(base32_codificar(\\\"12345678901234567890\\\"), 1);\"' | grep -qx 287082"
  t "backups: lista e agenda" "api $L/api?a=backup_info | grep -q '\"config\"'"
  N0=$(api $L/api?a=backup_info | grep -o '"nome":"backup-[^"]*"' | wc -l)
  t "fazer backup agora" "api -H 'Content-Type: application/json' -d '{}' $L/api?a=backup_agora | grep -q começou"
  sleep 40
  B=$(api $L/api?a=backup_info)
  t "backup terminou com sucesso" "echo '$B' | grep -q '\"resultado\":\"ok\"'"
  BN=$(echo "$B" | grep -o '"nome":"backup-[^"]*"' | head -1 | cut -d'"' -f4)
  t "baixar o backup pelo painel (tar válido com sites e bancos)" "api '$L/api?a=backup_baixar&nome=$BN' -o /tmp/zzbk.tgz && tar tzf /tmp/zzbk.tgz | grep -q bancos.sql && tar tzf /tmp/zzbk.tgz | grep -q '^sites/'"
  rm -f /tmp/zzbk.tgz
  t "baixar backup sem login é recusado" "[ \"\$(cod '$L/api?a=backup_baixar&nome=$BN')\" = 401 ]"
  t "nome de backup inválido é recusado" "api '$L/api?a=backup_baixar&nome=../../painel/config.env' | grep -q 'não encontrado'"
  t "atualizar: consulta a versão no GitHub" "api '$L/api?a=atualizar_info&forcar=1' | grep -q '\"tag\":\"v'"
  t "atualizar: versão inválida recusada" "api -H 'Content-Type: application/json' -d '{\"versao\":\"; rm -rf ~\"}' $L/api?a=atualizar_aplicar | grep -q inválida"
  TOP_REAL=$(api $L/api?a=avisos_info | sed -nE 's/.*"ntfy_topico":"([^"]*)".*/\1/p')   # o tópico de verdade volta no fim
  TOP="zz-teste-$(date +%s)$RANDOM"
  t "avisos: salvar ntfy" "api -H 'Content-Type: application/json' -d '{\"ntfy_topico\":\"$TOP\"}' $L/api?a=avisos_salvar | grep -q ligados"
  t "avisos: teste chega no ntfy (200)" "api -H 'Content-Type: application/json' -d '{}' $L/api?a=avisos_testar | grep -q '\"ok\":true,\"cod\":\"200\"'"
  t "avisos: token inválido do Telegram recusado" "api -H 'Content-Type: application/json' -d '{\"telegram_token\":\"abc\"}' $L/api?a=avisos_salvar | grep -q formato"
  api -H 'Content-Type: application/json' -d '{"ntfy_topico":""}' $L/api?a=avisos_salvar >/dev/null
  t "avisos: desligar" "api $L/api?a=avisos_info | grep -q '\"ntfy_topico\":\"\"'"
  api -H 'Content-Type: application/json' -d "{\"ntfy_topico\":\"$TOP_REAL\"}" $L/api?a=avisos_salvar >/dev/null
  t "avisos: tópico de verdade restaurado" "api $L/api?a=avisos_info | grep -q '\"ntfy_topico\":\"$TOP_REAL\"'"
  # duas etapas com um usuário temporário
  J2=$(mktemp)
  api -H 'Content-Type: application/json' -d '{"user":"zz-2fa","papel":"leitura","senha":"zz2fa-senha1"}' $L/api?a=usuario_salvar >/dev/null
  C2=$(curl -s -c $J2 -b $J2 -H 'Content-Type: application/json' -d '{"user":"zz-2fa","pass":"zz2fa-senha1"}' "$L/api?a=login" | sed -nE 's/.*"csrf":"([^"]+)".*/\1/p')
  SEG=$(curl -s -b $J2 -H "X-CSRF: $C2" -H 'Content-Type: application/json' -d '{}' "$L/api?a=totp_gerar" | sed -nE 's/.*"segredo":"([A-Z2-7]+)".*/\1/p')
  t "duas etapas: gera a chave" "[ -n \"$SEG\" ]"
  t "duas etapas: código errado não liga" "curl -s -b $J2 -H 'X-CSRF: $C2' -H 'Content-Type: application/json' -d '{\"codigo\":\"000000\"}' $L/api?a=totp_ativar | grep -q errado"
  t "duas etapas: código certo liga" "curl -s -b $J2 -H 'X-CSRF: $C2' -H 'Content-Type: application/json' -d '{\"codigo\":\"'\$(totp $SEG)'\"}' $L/api?a=totp_ativar | grep -q ligado"
  t "login sem o código pede o código" "curl -s -H 'Content-Type: application/json' -d '{\"user\":\"zz-2fa\",\"pass\":\"zz2fa-senha1\"}' $L/api?a=login | grep -q precisa_codigo"
  t "login com código errado é recusado" "curl -s -H 'Content-Type: application/json' -d '{\"user\":\"zz-2fa\",\"pass\":\"zz2fa-senha1\",\"codigo\":\"111111\"}' $L/api?a=login | grep -q 'Código errado'"
  sleep 31
  t "login com o código certo entra" "curl -s -H 'Content-Type: application/json' -d '{\"user\":\"zz-2fa\",\"pass\":\"zz2fa-senha1\",\"codigo\":\"'\$(totp $SEG)'\"}' $L/api?a=login | grep -q '\"csrf\"'"
  t "excluir usuário temporário (duas etapas)" "api -H 'Content-Type: application/json' -d '{\"user\":\"zz-2fa\"}' $L/api?a=usuario_excluir | grep -q excluído"
  # o vigia tem o gancho do backup e não quebrou
  t "vigia roda sem erro com os ganchos novos" "ssh -o BatchMode=yes $CEL 'php ~/painel/api/index.php vigiar; echo fim' | grep -q fim"
fi

if [ $COMPLETO = 1 ]; then
  echo "== 16. Envio inteligente (testes/testar-envio.sh: pastas, zip, jar, dist, Laravel, montar, voltar versão)"
  t "envio inteligente: todos os casos passam" "A5_IP=$IP bash \"$(dirname "$0")/testar-envio.sh\""
fi

echo "== 9. Acesso de fora (VPS)"
CSRFX=$(login "$JX" "$X")
t "painel externo com HTTPS" "[ \$(cod $X/) = 200 ]"
t "login externo" "[ -n \"$CSRFX\" ]"
t "cookie seguro (Secure, HttpOnly, SameSite)" "curl -s --ssl-no-revoke -D - -o /dev/null -H 'Content-Type: application/json' -d '{\"user\":\"$USER\",\"pass\":\"$PASS\"}' $X/api?a=login | grep -i set-cookie | grep -qi 'secure; HttpOnly; SameSite=Strict'"
t "status externo" "curl -s --ssl-no-revoke -b $JX $X/api?a=status | grep -q servicos"
FIRST=$(curl -s --ssl-no-revoke -b $JX $X/api?a=sites | grep -oE '"nome":"[a-z0-9-]+"' | head -1 | cut -d'"' -f4)
[ -n "$FIRST" ] && t "site $FIRST de fora" "cod -b $JX $X/s/$FIRST/ | grep -qE '^(200|30[12])$'"

echo "== 10. Outros sites da mesma VPS (não podem ter quebrado)"
# EXTRA_URLS (no .env): endereços que devem responder 200, separados por espaço
for u in ${EXTRA_URLS:-}; do t "$u no ar" "[ \$(cod $u) = 200 ]"; done
# URLS_FECHADAS (no .env): endereços que NÃO podem abrir pela internet (ex.: Portainer)
for u in ${URLS_FECHADAS:-}; do t "$u fechado" "[ \$(cod $u) = 000 ]"; done

echo "== 11. Saúde do aparelho"
H=$(ssh -o BatchMode=yes $CEL 'echo "$(df -h /data | awk "NR==2{print \$4}") livre · RAM livre $(free -m | awk "NR==2{print \$7}") MB · bateria $(cat /sys/class/power_supply/battery/capacity)% $(($(cat /sys/class/power_supply/battery/temp)/10))°C"')
echo "  $H"
TEMP=$(ssh -o BatchMode=yes $CEL 'echo $(($(cat /sys/class/power_supply/battery/temp)/10))')
t "temperatura da bateria < 45 °C" "[ $TEMP -lt 45 ]"

echo "== 12. Portátil (funciona de qualquer rede)"
t "SSH pela VPS (ssh $CEL_FORA)" "ssh -o BatchMode=yes -o ConnectTimeout=25 $CEL_FORA true"
TUN=$(ssh -o BatchMode=yes $CEL_FORA 'tunel-vps status; modo-bateria status' 2>/dev/null)
t "túnel em rota principal ou reserva" "grep -qE 'modo=(direto|reserva)' <<<\"\$TUN\""
t "modo bateria vigiando" "grep -q 'modo-bateria: ligado' <<<\"\$TUN\""
t "rota reserva (443) responde na VPS" "curl -s --ssl-no-revoke -m 10 --http1.1 -o /dev/null -w '%{http_code}' -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \"$X/_tunel-$(ssh -o BatchMode=yes $CEL_FORA "grep -o '_tunel-[0-9a-f]*' ~/.config/servidor-celular.env | cut -d- -f2" 2>/dev/null)\" | grep -q 101"
t "tela remota exige login" "[ \$(cod $X/tela/vnc.html) = 302 ]"
t "websocket da tela exige login" "[ \$(cod --http1.1 -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' $X/tela-ws) = 401 ]"
JT=$(mktemp); login "$JT" "$X" >/dev/null
t "tela remota abre logado (de fora)" "[ \$(cod -b $JT $X/tela/vnc.html) = 200 ]"
t "tela remota conecta no celular (RFB)" "curl -s --ssl-no-revoke -m 6 --http1.1 -b $JT -o - -H 'Origin: $X' -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Sec-WebSocket-Protocol: binary' $X/tela-ws | grep -aq RFB"
t "status mostra rede e túnel" "curl -s --ssl-no-revoke -b $JT $X/api?a=status | grep -q '\"tunel\":{\"modo\"'"
t "página de link compartilhado" "[ \$(cod $X/compartilhado.html) = 200 ]"
t "link inexistente vai para a página de aviso" "curl -s --ssl-no-revoke -o /dev/null -w '%{redirect_url}' $X/c/AAAAAAAAAAAAAAAAAAAAAA/ | grep -q compartilhado.html"
t "API de link inválido responde 404" "[ \$(cod '$X/api?a=comp_info&t=AAAAAAAAAAAAAAAAAAAAAA') = 404 ]"
t "lista de links (logado)" "curl -s --ssl-no-revoke -b $JT '$X/api?a=comp_listar' | grep -q '\"ok\":true'"
t "exportar site exige login" "[ \$(cod '$X/api?a=site_exportar&nome=x') != 200 ]"
t "vigia ligado (monitor de falhas)" "ssh -o BatchMode=yes $CEL_FORA 'vigia status' | grep -q ligado"
t "notificações (sininho)" "curl -s --ssl-no-revoke -b $JT '$X/api?a=alertas' | grep -q '\"abertos\"'"
t "checklist de segurança" "curl -s --ssl-no-revoke -b $JT '$X/api?a=alertas_seguranca' | grep -q '\"resumo\"'"
t "firewall da rede local ativo" "curl -s --ssl-no-revoke -b $JT '$X/api?a=rede_info' | grep -q '\"modo\":\"confiaveis\"'"
t "chave do túnel não alcança outros containers" "ssh -o BatchMode=yes $VPS 'docker exec tunel-hub grep -c permitopen /config/.ssh/authorized_keys' | grep -qE '^[1-9]'"
t "hub: celular conectado na faixa dele" "ssh -o BatchMode=yes $VPS 'tunel-hub listar' | grep -q conectado"
t "hub: celular NÃO publica porta fora da faixa" "ssh -o BatchMode=yes $CEL_FORA '. ~/.config/servidor-celular.env; timeout 20 ssh -N -i ~/.ssh/tunel_vps -p \$VPS_PORTA -o BatchMode=yes -o ExitOnForwardFailure=yes -o UserKnownHostsFile=\$HOME/.ssh/known_hosts_vps -o HostKeyAlias=[\$VPS_HOST]:\$VPS_PORTA -R 0.0.0.0:59090:127.0.0.1:8090 tunel@\$VPS_HOST 2>&1' | grep -q 'forwarding failed'"
t "banco sem usuário anônimo nem root por rede" "ssh -o BatchMode=yes $CEL_FORA \"mariadb -u root -N -e \\\"select count(*) from mysql.user where user='' or (user='root' and host<>'localhost')\\\"\" | grep -qx 0"
rm -f "$JT"

echo; echo "RESULTADO: $OK ok, $FALHA falha(s)"
for f in "${FALHAS[@]}"; do echo "  falhou: $f"; done
rm -f "$J" "$JX"
[ $FALHA = 0 ]
