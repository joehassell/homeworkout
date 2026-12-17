#!/usr/bin/env python3
"""contact-sheet.py - tiles tmp/images/raw/*.jpg (or given files) into labelled sheets for review.
  python3 scripts/images/contact-sheet.py out.png [--cols=6] [--size=300] [glob or files...]"""
import glob, os, sys
from PIL import Image, ImageDraw, ImageFont
args = [a for a in sys.argv[1:] if not a.startswith('--')]
opts = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--'))
out, srcs = args[0], args[1:] or ['tmp/images/raw/*.jpg']
files = sorted(f for s in srcs for f in (glob.glob(s) or [s]))
cols, size = int(opts.get('cols', 6)), int(opts.get('size', 300))
rows = (len(files) + cols - 1) // cols
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 14)
sheet = Image.new('RGB', (cols * size, rows * (size + 22)), 'white'); d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    x, y = (i % cols) * size, (i // cols) * (size + 22)
    sheet.paste(Image.open(f).convert('RGB').resize((size, size)), (x, y))
    d.text((x + 4, y + size + 3), os.path.basename(f).rsplit('.', 1)[0][-40:], fill='#222', font=font)
sheet.save(out); print(out, len(files), 'images')
