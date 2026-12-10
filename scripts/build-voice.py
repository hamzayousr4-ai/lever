"""Pre-records every coach sentence (js/lines.js) with the Kokoro open-source voice model (Apache-2.0).
Output: assets/voice/<id>/clips.mp3 (concatenated MP3 clips) + index.json {normalised sentence: [offset, length]}.
Usage: python3 scripts/build-voice.py /path/to/script.json /path/to/kokoro-v1.0.onnx /path/to/voices-v1.0.bin [pack id]"""
import json, re, sys, os, subprocess, tempfile, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
script, model, voices = sys.argv[1:4]
VOICE_ID = sys.argv[4] if len(sys.argv) > 4 else 'coach'   # 'coach-vc': the voice-control answers (vcSentences in js/lines.js), loaded with hands-free
data = json.load(open(script))
k = Kokoro(model, voices)
style = k.get_voice_style('am_puck') * 0.5 + k.get_voice_style('am_michael') * 0.5   # the "blend" coach voice
norm = lambda s: re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]+', ' ', s.lower())).strip()
def say_as(t):
    for a, b in data['sayAs'].items(): t = re.sub(rf'\b{a}\b', b, t)
    return t.replace('—', ',')
out = f'assets/voice/{VOICE_ID}'; os.makedirs(out, exist_ok=True)
idx, blob = {}, bytearray()
# reuse clips already recorded for unchanged sentences (same voice), so adding exercises only records the new lines
old_idx, old_blob = {}, b''
if os.path.exists(f'{out}/index.json'):
    old_idx = json.load(open(f'{out}/index.json'))['map']; old_blob = open(f'{out}/clips.mp3', 'rb').read()
new_count = 0
tmp = tempfile.mkdtemp()
for i, s in enumerate(data['sentences']):
    if norm(s) in old_idx:
        o, n = old_idx[norm(s)]; idx[norm(s)] = [len(blob), n]; blob += old_blob[o:o + n]; continue
    new_count += 1
    a, sr = k.create(say_as(s), voice=style, speed=1.08, lang='en-us')
    nz = np.where(np.abs(a) > 0.01)[0]                      # trim leading/trailing silence
    if len(nz): a = a[max(0, nz[0] - int(0.03 * sr)): nz[-1] + int(0.06 * sr)]
    sf.write(f'{tmp}/c.wav', a, sr)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f'{tmp}/c.wav', '-ac', '1', '-ar', '24000', '-b:a', '48k', f'{tmp}/c.mp3'], check=True)
    b = open(f'{tmp}/c.mp3', 'rb').read()
    idx[norm(s)] = [len(blob), len(b)]; blob += b
    if i % 50 == 0: print(i, s, flush=True)
open(f'{out}/clips.mp3', 'wb').write(blob)
json.dump({'voice': 'Kokoro am_puck + am_michael blend', 'map': idx}, open(f'{out}/index.json', 'w'))
print('done', len(idx), 'clips', new_count, 'newly recorded', len(blob) // 1024, 'KB')
