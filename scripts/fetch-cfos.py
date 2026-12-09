#!/usr/bin/env python3
"""Step 1 of 3 for the CrossFitOS demos: download the exercise frames and clips through the CrossFitOS Exercise API
(CC BY-SA 4.0) for the ids in scripts/cfos-map.json into raw_dir, and record them in assets/cfos/manifest.json.
Step 2 is scripts/cfos-matte.py, step 3 scripts/cfos-alpha.py, which writes the transparent cut-outs the app shows. Needs a key in CFOS_KEY (never
committed). Credit: 3D exercise animation by CrossFitOS (crossfitos.com), CC BY-SA 4.0; 3D anatomy Z-Anatomy
(CC BY-SA 4.0) based on BodyParts3D (CC BY 4.0); body MakeHuman (CC0). The resized copies are CC BY-SA 4.0 too.
Usage: CFOS_KEY=... python3 scripts/fetch-cfos.py [raw_dir]"""
import json, os, sys, time, urllib.request, urllib.error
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
ids = sorted(set(json.load(open('scripts/cfos-map.json')).values()) - {None})
out = 'assets/cfos'; os.makedirs(out, exist_ok=True); os.makedirs(RAW, exist_ok=True)
man = json.load(open(f'{out}/manifest.json')) if os.path.exists(f'{out}/manifest.json') else {}
for cid in ids:
    if cid in man and os.path.exists(f'{RAW}/{cid}/clip.mp4'): continue
    b = get(API + cid, auth=True); time.sleep(1.05)
    if not b: print('missing', cid); man[cid] = None; continue
    d = json.loads(b)['data']; rd = f'{RAW}/{cid}'; os.makedirs(rd, exist_ok=True)
    rec = {'name': d['name'], 'motion': d.get('motion'), 'aspect': d.get('aspect'), 'frames': [], 'page': d.get('page_url'), 'attribution': d['attribution']['text']}
    for f in d.get('frames', []):
        open(f"{rd}/{f['name']}.webp", 'wb').write(get(f['url'])); rec['frames'].append(f['name'])
    c = d.get('clip')
    if c:
        open(f'{rd}/clip.mp4', 'wb').write(get(c['url']))
        rec['clip'] = {'fps': c.get('fps'), 'frames': c.get('frame_count'), 'dur': c.get('duration_seconds')}
    man[cid] = rec; print(cid, len(rec['frames']), bool(c), flush=True)
    json.dump(man, open(f'{out}/manifest.json', 'w'), indent=1)
json.dump(man, open(f'{out}/manifest.json', 'w'), indent=1)
