# Gera public/legado-extra.css: troca o "gap" dos flexbox por margens, só em navegadores antigos
# (html.legado = Chrome < 84, ex.: WebView do Android 7). Chamado por gerar-legado.sh.
import os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public'))
css = open('app.css', encoding='utf-8').read()
out = ["/* Gerado por bin/gerar-legado-extra.py. Só para navegadores antigos (html.legado). */"]
for m in re.finditer(r'(?:^|\})\s*([.#a-z0-9 ,:>_-]+)\{([^{}]*display:(?:inline-)?flex[^{}]*)\}', css):
    sel, body = m.group(1).strip(), m.group(2)
    g = re.search(r'(?:^|;)gap:(\d+)px', body)
    if not g:
        continue
    n = g.group(1)
    alvos = [f'html.legado {s.strip()}' for s in sel.split(',')]
    if 'flex-direction:column' in body:
        out.append(','.join(a + '>*+*' for a in alvos) + f'{{margin-top:{n}px}}')
    elif 'flex-wrap:wrap' in body:   # quebra linha: margem à direita e embaixo em todos (fica alinhado)
        out.append(','.join(a + '>*' for a in alvos) + f'{{margin:0 {n}px {n}px 0}}')
    else:
        out.append(','.join(a + '>*+*' for a in alvos) + f'{{margin-left:{n}px}}')
# no celular estes também quebram linha (ver @media no app.css)
out.append('@media (max-width:820px){html.legado .card-h>*,html.legado .acts-row>*{margin:0 8px 8px 0}html.legado .card-h>*+*{margin-left:0}}')
out.append('html.legado .tabbar a>*+*{margin-top:3px}')
open('legado-extra.css', 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
print(len(out) - 1, 'regras')
