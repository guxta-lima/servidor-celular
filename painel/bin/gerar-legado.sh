#!/usr/bin/env bash
# Gera a cópia "legado" do painel (JS e CSS rebaixados para Chrome 64 = WebView do Android 7).
# Rodar no PC (Git Bash) depois de editar app.js / extras.js / extras2.js / app.css.
set -e; cd "$(dirname "$0")/../public"
ESB=${ESBUILD:-/e/DEV/ferramentas/esbuild/node_modules/.bin/esbuild}
for f in app extras extras2 extras3 extras4 extras5 extras6 extras7 extras8; do "$ESB" $f.js --target=chrome64 --log-level=warning --outfile=$f.legado.js; done
"$ESB" app.css --target=chrome64 --log-level=warning --outfile=app.legado.css
python -X utf8 ../bin/gerar-legado-extra.py && cat legado-extra.css >> app.legado.css
ls -la *.legado.*
