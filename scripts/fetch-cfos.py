#!/usr/bin/env python3
"""Download CrossFitOS exercise frames and clips through the CrossFitOS Exercise API (CC BY-SA 4.0) for the ids in
scripts/cfos-map.json, shrink them for phones and write them to assets/cfos/<id>/. Needs a key in CFOS_KEY (never
committed). Credit: 3D exercise animation by CrossFitOS (crossfitos.com), CC BY-SA 4.0; 3D anatomy Z-Anatomy
(CC BY-SA 4.0) based on BodyParts3D (CC BY 4.0); body MakeHuman (CC0). The resized copies are CC BY-SA 4.0 too.
Usage: CFOS_KEY=... python3 scripts/fetch-cfos.py [raw_dir]"""
import json, os, shutil, subprocess, sys, time, urllib.request, urllib.error, io
from PIL import Image
KEY = os.environ.get('CFOS_KEY', ''); API = 'https://crossfitos.com/api/v1/exercises/'
RAW = next((a for a in sys.argv[1:] if not a.startswith('--')), '/tmp/cfos_raw')
def get(url, auth=False):
    req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + KEY} if auth else {})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(int(e.headers.get('Retry-After', '20')) + 1); continue
            if e.code == 404: return None
            raise
    return None
# Lever's viewers are mostly square: pad the 3:2 originals to square by extending the backdrop's top and bottom
# edges (the backdrop is a vertical gradient, so the extension is seamless); wider viewers crop the padding back off.
# Only what the app shows is kept: a poster (start), a peak frame for reps, and the clip.
SIDE = 600
def fit(w, h):
    """size that fits w x h inside SIDE x SIDE without changing its shape, and the padding around it"""
    k = SIDE / max(w, h); W, H = round(w * k / 2) * 2, round(h * k / 2) * 2
    l, t = (SIDE - W) // 2, (SIDE - H) // 2
    return W, H, l, t, SIDE - W - l, SIDE - H - t
def square(im):
    im = im.convert('RGB'); W, H, l, t, r, b = fit(*im.size); im = im.resize((W, H), Image.LANCZOS)
    out = Image.new('RGB', (SIDE, SIDE)); out.paste(im, (l, t))
    # extend the backdrop's edges outward (rows up/down, then columns left/right) so the padding is seamless
    top, bot = im.crop((0, 0, W, 1)), im.crop((0, H - 1, W, H))
    for y in range(t): out.paste(top, (l, y))
    for y in range(t + H, SIDE): out.paste(bot, (l, y))
    lc, rc = out.crop((l, 0, l + 1, SIDE)), out.crop((l + W - 1, 0, l + W, SIDE))
    for x in range(l): out.paste(lc, (x, 0))
    for x in range(l + W, SIDE): out.paste(rc, (x, 0))
    return out
def process(cid, rec):
    rd, od = f'{RAW}/{cid}', f'{out}/{cid}'
    if os.path.isdir(od): shutil.rmtree(od)
    os.makedirs(od)
    keep = ['start'] + (['peak'] if rec.get('motion') == 'rep' and 'peak' in rec['frames'] else [])
    for n in keep: square(Image.open(f'{rd}/{n}.webp')).save(f'{od}/{n}.webp', 'WEBP', quality=80, method=6)
    rec['show'] = keep
    if rec.get('clip'):
        w, h = map(int, subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f'{rd}/clip.mp4'],
                                        capture_output=True, text=True, check=True).stdout.strip().split(','))
        W, H, l, t, r, b = fit(w, h)   # same shape as the source: scaled evenly, never squashed
        vf = f'scale={W}:{H},setsar=1,format=rgb24,pad={SIDE}:{SIDE}:{l}:{t},fillborders=left={l}:right={r}:top={t}:bottom={b}:mode=smear,format=yuv420p'
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', f'{rd}/clip.mp4', '-an', '-vf', vf, '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
                        '-preset', 'slow', '-crf', '26', '-movflags', '+faststart', f'{od}/clip.mp4'], check=True)
ids = sorted(set(json.load(open('scripts/cfos-map.json')).values()) - {None})
out = 'assets/cfos'; os.makedirs(out, exist_ok=True); os.makedirs(RAW, exist_ok=True)
man = json.load(open(f'{out}/manifest.json')) if os.path.exists(f'{out}/manifest.json') else {}
if '--reprocess' in sys.argv:          # rebuild the app copies from the downloaded originals, no network
    for cid, rec in man.items():
        if rec: process(cid, rec); print('processed', cid, flush=True)
    json.dump(man, open(f'{out}/manifest.json', 'w'), indent=1); sys.exit()
for cid in ids:
    if cid in man and os.path.exists(f'{out}/{cid}/clip.mp4'): continue
    b = get(API + cid, auth=True); time.sleep(1.05)
    if not b: print('missing', cid); man[cid] = None; continue
    d = json.loads(b)['data']; rd = f'{RAW}/{cid}'; os.makedirs(rd, exist_ok=True); od = f'{out}/{cid}'; os.makedirs(od, exist_ok=True)
    rec = {'name': d['name'], 'motion': d.get('motion'), 'aspect': d.get('aspect'), 'frames': [], 'page': d.get('page_url'), 'attribution': d['attribution']['text']}
    for f in d.get('frames', []):
        open(f"{rd}/{f['name']}.webp", 'wb').write(get(f['url'])); rec['frames'].append(f['name'])
    c = d.get('clip')
    if c:
        open(f'{rd}/clip.mp4', 'wb').write(get(c['url']))
        rec['clip'] = {'fps': c.get('fps'), 'frames': c.get('frame_count'), 'dur': c.get('duration_seconds')}
    process(cid, rec)
    man[cid] = rec; print(cid, len(rec['frames']), bool(c), flush=True)
    json.dump(man, open(f'{out}/manifest.json', 'w'), indent=1)
json.dump(man, open(f'{out}/manifest.json', 'w'), indent=1)
