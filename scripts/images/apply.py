#!/usr/bin/env python3
"""
apply.py - ships the reviewed images into the app.

Reads scripts/images/picks.json ({slug: variant number}), converts each pick
tmp/images/raw/<slug>-<n>.jpg to img/exercises/<slug>.webp (720x720, q80), and
adds `image:"<slug>.webp"` to any exercise in the js data files that has none.

  python3 scripts/images/apply.py
"""
import json, os, re, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SIZE, QUALITY = 720, 80
DATA = ['js/exercises.js', 'js/exercises-extended.js', 'js/exercises-groundflow.js', 'js/yoga-data.js']

picks = json.load(open(os.path.join(HERE, 'picks.json')))
moves = {m['slug']: m for m in json.load(open(os.path.join(HERE, 'moves.json')))}
missing = [s for s in moves if s not in picks]
if missing:
    print('No pick for', len(missing), 'moves:', ', '.join(missing[:20])); sys.exit(1)

for slug, n in picks.items():
    src = os.path.join(ROOT, 'tmp', 'images', 'raw', f'{slug}-{n}.jpg')
    im = Image.open(src).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS)
    im.save(os.path.join(ROOT, 'img', 'exercises', slug + '.webp'), 'WEBP', quality=QUALITY, method=6)

# Add image fields for moves that had none.
need = {m['name']: m['slug'] + '.webp' for m in moves.values() if not m['current_image']}
for f in DATA:
    p = os.path.join(ROOT, f); s = open(p).read()
    for name, img in need.items():
        pat = re.compile(r'(\{\s*name:\s*"' + re.escape(name) + r'",)(?!\s*image:)')
        s, k = pat.subn(r'\1image:"' + img + '",', s)
    open(p, 'w').write(s)
print(f'{len(picks)} images written, image field added where missing')
