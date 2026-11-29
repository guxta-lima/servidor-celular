# Gera docs/demo/ (painel de demonstração para o GitHub Pages) a partir de painel/public/.
# Os dados fictícios ficam em docs/demo/demo-dados.js, o servidor simulado (estado em memória) em docs/demo/demo-estado.js
# e a "API falsa" em docs/demo/demo-mock.js (não são sobrescritos).
# Rodar depois de mudar o painel:  python painel/bin/gerar-demo.py
import os, re, shutil
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(RAIZ, 'painel', 'public')
DST = os.path.join(RAIZ, 'docs', 'demo')
os.makedirs(DST, exist_ok=True)
for f in os.listdir(SRC):
    if f.endswith(('.js', '.css', '.png', '.ico', '.webmanifest')) or f == 'compartilhado.html':
        shutil.copy2(os.path.join(SRC, f), os.path.join(DST, f))
html = open(os.path.join(SRC, 'index.html'), encoding='utf-8').read()
html = html.replace('<title>', '<meta name="robots" content="noindex">\n<title>', 1)
# a API falsa entra antes do carregador dos scripts do painel
html = re.sub(r'(<script src="carregar\.js[^"]*"></script>)',
              '<script src="demo-dados.js"></script>\n<script src="demo-estado.js"></script>\n<script src="demo-mock.js"></script>\n\\1', html, count=1)
html = html.replace('</head>', '<style>.demo-faixa{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:90;'
                    'padding:8px 16px;border-radius:99px;background:#d29922;color:#0a0e14;font:600 13px system-ui;box-shadow:0 8px 24px #0006}'
                    '.demo-faixa a{color:#0a0e14;margin-left:6px}@media(max-width:820px){.demo-faixa{bottom:76px;font-size:12px}}</style>\n</head>', 1)
open(os.path.join(DST, 'index.html'), 'w', encoding='utf-8', newline='\n').write(html)
print('demo gerada em', DST)
