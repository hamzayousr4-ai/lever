# Extract the RepDB records + images this app uses (in-app use per RepDB free licence, with attribution)
import json, shutil, os, sys
from PIL import Image, ImageFilter

def enhance(src, dst):
    # Permitted by the RepDB licence (term 4): resize + recolour only, no generative AI.
    im = Image.open(src).convert('RGB')
    px = im.load(); w, h = im.size
    corners = [px[2, 2], px[w - 3, 2], px[2, h - 3], px[w - 3, h - 3]]
    bg = max(set(corners), key=corners.count)
    flat = Image.new('RGB', im.size, bg)
    # pixels within a small distance of the background become exactly the background (removes compression blocks)
    diff = Image.eval(Image.merge('RGB', [Image.eval(c, lambda v: v) for c in im.split()]), lambda v: v)
    mask = Image.new('L', im.size, 0); mp = mask.load()
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if max(abs(p[0] - bg[0]), abs(p[1] - bg[1]), abs(p[2] - bg[2])) <= 7: mp[x, y] = 255
    im = Image.composite(flat, im, mask)
    big = im.resize((w * 2, h * 2), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.0, percent=75, threshold=3))
    big.save(dst, 'WEBP', quality=86, method=6)

SRC = sys.argv[1]
ids = [l.strip() for l in open('tests/repdb_ids.txt') if l.strip()]
d = {e['id']: e for e in json.load(open(os.path.join(SRC, 'exercises.json')))['exercises']}
out = {}
muscles = set()
for i in ids:
    e = d[i]
    fl = e['images']['flat']
    frames = []
    for k in ('start', 'peak', 'main'):
        if k in fl:
            dst = f'assets/ex/{i}-{k}.webp'
            if not os.path.exists(dst): enhance(os.path.join(SRC, fl[k]), dst)
            frames.append(k)
    for m in e.get('primary_muscles',[]) + e.get('secondary_muscles',[]):
        muscles.add(m)
    out[i] = {'frames': frames, 'steps': e['instructions_en'], 'tips': e.get('tips_en', []),
              'primary': e.get('primary_muscles',[]), 'secondary': e.get('secondary_muscles',[]), 'difficulty': e['difficulty'],
              'desc': e['description_en']}
for m in muscles:
    p = os.path.join(SRC, 'images/muscles', m.replace('_', '-') + '.webp')
    if os.path.exists(p): shutil.copy(p, f'assets/muscles/{m}.webp')
open('js/repdb-data.js', 'w').write('// Exercise text, muscles and illustrations: Exercise data by RepDB (repdb.co), free tier, in-app use with attribution.\nexport const REPDB = ' + json.dumps(out, indent=0) + ';\n')
print(len(out), 'exercises', len(muscles), 'muscles')
