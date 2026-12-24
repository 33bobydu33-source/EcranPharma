# Fabrique la version téléphone (docs/conseil/) à partir de l'appli (artefact « Conseil comptoir »). Elle ne contient aucun produit :
# la page lit dans Firebase (conseil/) la base publiée par le bouton « Publier sur les téléphones » (voir outils/publication/).
# sel.txt : la valeur QRTEL_SEL de docs/player.html (la TV et le téléphone doivent avoir la même).
# Usage : python3 -I construire_conseil.py appli.html bdpm.js qrcode.js dossier_dm-sans/ sel.txt sortie/ https://<base>.firebasedatabase.app
#   qrcode.js : npm qrcode-generator ; dossier_dm-sans : npm @fontsource/dm-sans (police hébergée avec la page, rien n'est demandé à Google)
import json, sys, os, re, shutil

appli, bdpm, qrjs, polices, self_, sortie, base = sys.argv[1:]

os.makedirs(sortie, exist_ok=True)
# Aucun produit dans ces fichiers : la page lit la base publiée par l'appli (bouton « Publier sur les téléphones »).
with open(os.path.join(sortie, 'config.js'), 'w', encoding='utf-8') as f:
    f.write('window.CC_WEB = ' + json.dumps({'sel': open(self_).read().strip(), 'base': base}, separators=(',', ':')) + ';\n')
shutil.copy(bdpm, os.path.join(sortie, 'bdpm.js'))
shutil.copy(qrjs, os.path.join(sortie, 'qr.js'))

html = open(appli, encoding='utf-8').read()
def rep(old, new):
    global html
    assert html.count(old) == 1, old
    html = html.replace(old, new)
html = re.sub(r'<meta name="claude:search"[^>]*>\n?', '', html)
# la page de l'artefact est emballée dans un squelette : pour un site normal on le retire en gardant ses styles de base
m = re.match(r'<!doctype html><html><head><meta charset=utf8>[^\n]*?(<style>.*?</style>)</head><body>\n', html)
if m:
    html = re.sub(r'\n?</body></html>\s*$', '\n', html[m.end():])
    rep('<meta name="viewport" content="width=device-width,initial-scale=1">',
        '<meta name="viewport" content="width=device-width,initial-scale=1">\n' + m.group(1))
rep('<title>Conseil comptoir</title>', '<title>Conseil · Pharmacie de la Benauge</title>\n<meta name="robots" content="noindex,nofollow">')
html = re.sub(r'<link rel="preconnect" href="https://fonts\.googleapis\.com">\n?', '', html)
faces = ''
for poids in ('400', '500', '700'):
    nom = f'dm-sans-latin-{poids}-normal.woff2'
    shutil.copy(os.path.join(polices, 'files', nom), os.path.join(sortie, nom))
    faces += f"@font-face{{font-family:'DM Sans';font-style:normal;font-weight:{poids};font-display:swap;src:url({nom}) format('woff2')}}"
shutil.copy(os.path.join(polices, 'LICENSE'), os.path.join(sortie, 'police-LICENCE.txt'))
html, n = re.subn(r'<link href="https://fonts\.googleapis\.com/css2\?family=DM\+Sans[^"]*" rel="stylesheet">', f'<style>{faces}</style>', html)
assert n == 1
rep('<script src="bdpm.js"></script>', '<script src="config.js"></script>\n<script src="qr.js"></script>\n<script src="bdpm.js"></script>')
open(os.path.join(sortie, 'index.html'), 'w', encoding='utf-8').write(html)
print('page téléphone prête dans', sortie, '| base', base)
