#!/usr/bin/env bash
# Compila o APK do painel sem Android Studio/Gradle: aapt2 + javac + d8 + apksigner.
# Uso (Git Bash): KEYSTORE=/fora/do/repo/chave.jks URL_EXTERNA=https://painel.seudominio.com.br ./compilar.sh
#   -> gera saida/painel-servidor.apk
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_SDK:-/e/DEV/ferramentas/android-sdk}
BT=$(ls -d "$SDK"/build-tools/* | tail -1); JAR=$SDK/platforms/android-35/android.jar
KS=${KEYSTORE:?defina KEYSTORE=/caminho/fora/do/repo/chave.jks (senha em <mesmo-nome>-senha.txt)}; KSPASS_FILE=${KS%.jks}-senha.txt
rm -rf obj saida; mkdir -p obj/res obj/gen obj/classes obj/dex saida
# Endereço público e nome do app entram no APK na compilação (nada fixo no código):
# URL_EXTERNA é opcional: sem ela o app pergunta o endereço na primeira abertura (o mesmo APK serve para qualquer servidor)
URL_EXTERNA=${URL_EXTERNA:-}
mkdir -p res/values
cat > res/values/config.xml <<XML
<?xml version="1.0" encoding="utf-8"?>
<!-- Gerado pelo compilar.sh. Não versionar. -->
<resources>
    <string name="url_externa">${URL_EXTERNA}</string>
    <string name="app_nome">${NOME_APP:-Servidor}</string>
</resources>
XML
"$BT/aapt2.exe" compile --dir res -o obj/res/res.zip
"$BT/aapt2.exe" link -I "$JAR" --manifest AndroidManifest.xml -o obj/base.apk --java obj/gen obj/res/res.zip --auto-add-overlay
javac -encoding UTF-8 --release 11 -cp "$JAR" -d obj/classes $(find src obj/gen -name '*.java') 2>&1 | grep -v "^Note:" || true
[ -n "$(find obj/classes -name 'MainActivity.class')" ] || { echo "javac falhou"; exit 1; }
cmd //c "$(cygpath -w "$BT/d8.bat")" --release --min-api 24 --lib "$(cygpath -w "$JAR")" --output "$(cygpath -w obj/dex)" $(find obj/classes -name '*.class' -exec cygpath -w {} \;)
cp obj/base.apk obj/sem-assinatura.apk
python -c "import zipfile; zipfile.ZipFile('obj/sem-assinatura.apk','a',zipfile.ZIP_DEFLATED).write('obj/dex/classes.dex','classes.dex')"
"$BT/zipalign.exe" -f -p 4 obj/sem-assinatura.apk obj/alinhado.apk
cmd //c "$(cygpath -w "$BT/apksigner.bat")" sign --ks "$(cygpath -w "$KS")" --ks-pass "file:$(cygpath -w "$KSPASS_FILE")" --out "$(cygpath -w saida/painel-servidor.apk)" "$(cygpath -w obj/alinhado.apk)"
ls -la saida/painel-servidor.apk
