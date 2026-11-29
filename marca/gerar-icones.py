# Gera todos os ícones do sistema a partir de marca/icone.png (quadrado, fundo transparente, 512 px ou mais).
# Rodar depois de trocar o ícone:   python marca/gerar-icones.py
#   - app do Windows: windows/ServidorCelular/Recursos/icone.ico (exe, janela, bandeja, instalador) e icone.png (telas)
#   - painel web:     painel/public/favicon.ico, icone-*.png e manifest.webmanifest (instalar o painel como app)
#   - app Android:    app-android/res/mipmap-*/ (ícone comum e o adaptável do Android 8+)
#   - site e slides:  docs/img/icone*.png e docs/favicon.ico
import json, os
from PIL import Image, ImageDraw

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
def caminho(*p): return os.path.join(RAIZ, *p)

orig = Image.open(caminho('marca', 'icone.png')).convert('RGBA')
# corta a borda vazia, deixa quadrado
caixa = orig.split()[3].getbbox()
ic = orig.crop(caixa)
lado = max(ic.size)
quad = Image.new('RGBA', (lado, lado), (0, 0, 0, 0)); quad.paste(ic, ((lado - ic.width) // 2, (lado - ic.height) // 2))

def tam(n, img=quad):
    return img.resize((n, n), Image.LANCZOS)

def salvar(img, *p):
    os.makedirs(os.path.dirname(caminho(*p)), exist_ok=True)
    img.save(caminho(*p))

# ---------- Windows ----------
quad.save(caminho('windows', 'ServidorCelular', 'Recursos', 'icone.ico'),
          sizes=[(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (96, 96), (128, 128), (256, 256)])
salvar(tam(256), 'windows', 'ServidorCelular', 'Recursos', 'icone.png')

# ---------- painel web ----------
pub = ('painel', 'public')
quad.save(caminho(*pub, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
for n in (32, 64, 192, 512): salvar(tam(n), *pub, f'icone-{n}.png')
# iPhone não usa transparência: fundo da cor do ícone
fundo_cor = (14, 53, 82, 255)
ap = Image.new('RGBA', (180, 180), fundo_cor); ap.alpha_composite(tam(180)); salvar(ap.convert('RGB'), *pub, 'icone-180.png')
manifest = {
    "name": "Servidor no celular", "short_name": "Servidor", "start_url": "./", "scope": "./",
    "display": "standalone", "background_color": "#202020", "theme_color": "#202020",
    "icons": [
        {"src": "icone-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
        {"src": "icone-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
    ],
}
with open(caminho(*pub, 'manifest.webmanifest'), 'w', encoding='utf-8', newline='\n') as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2); f.write('\n')

# ---------- Android ----------
# ícone comum (até Android 7): o desenho inteiro, cantos transparentes
dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for d, k in dens.items():
    salvar(tam(round(48 * k)), 'app-android', 'res', f'mipmap-{d}', 'ic_launcher.png')
# adaptável (Android 8+): o fabricante recorta no formato dele (círculo, squircle…). A frente precisa ser "cheia":
# preenche os cantos transparentes com um degradê da cor do ícone e ocupa a área visível (72 de 108 dp) com sobra.
cheio = Image.new('RGBA', (lado, lado))
dr = ImageDraw.Draw(cheio)
a, b = (14, 41, 74), (12, 66, 96)   # cores do fundo do ícone (canto de cima e de baixo)
for y in range(lado):
    t = y / (lado - 1); dr.line([(0, y), (lado, y)], fill=tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (255,))
cheio.alpha_composite(quad)
for d, k in dens.items():
    n = round(108 * k)
    frente = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    m = round(72 * k)   # 72 dp: a área visível; o selo </> não é cortado nem no recorte redondo
    frente.paste(cheio.resize((m, m), Image.LANCZOS), ((n - m) // 2, (n - m) // 2))
    salvar(frente, 'app-android', 'res', f'mipmap-{d}', 'ic_launcher_foreground.png')
os.makedirs(caminho('app-android', 'res', 'mipmap-anydpi-v26'), exist_ok=True)
with open(caminho('app-android', 'res', 'mipmap-anydpi-v26', 'ic_launcher.xml'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n'
            '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@color/icone_fundo" />\n'
            '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
            '</adaptive-icon>\n')

# ---------- site, demo e slides ----------
salvar(tam(64), 'docs', 'img', 'icone-64.png')
salvar(tam(256), 'docs', 'img', 'icone.png')
quad.save(caminho('docs', 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
print('ícones gerados')
