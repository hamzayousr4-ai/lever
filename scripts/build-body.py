"""Builds assets/replay/body.bin, the human body of the 3D replay, from MakeHuman's base mesh and default skeleton
(both CC0: released to the public domain by Data Collection AB, see https://github.com/makehumancommunity/makehuman).

    python3 scripts/build-body.py /path/to/makehuman/makehuman/data

Shape: a young athletic man (MakeHuman's macro targets, also CC0). What it keeps: the body surface and the eyeballs (no clothing/hair/teeth helpers), in metres, y up, facing +z.
Its 163 bones are folded into the 17 the camera can drive (pelvis, abdomen, chest, neck, head, upper arm, forearm,
hand, thigh, shin, foot), each vertex keeping its 4 strongest. Also stored: the rest-pose positions of the 22 joints
the replay tracks, and a small "cavity" value per vertex (creases darker) baked from the mesh's curvature.

File: 'LVB1', u32 json length, json (counts, joints, bones), padding to 4, then float32 positions,
int8x4 normals (+cavity), uint8x4 bone ids, uint8x4 weights, uint16 triangle indices."""
import json, struct, sys, math
from collections import defaultdict
import numpy as np

D = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/makehumancommunity/makehuman/makehuman/data'
OUT = 'assets/replay/body.bin'
KEEP = {'body', 'helper-l-eye', 'helper-r-eye'}

V, F, g = [], [], None
for line in open(f'{D}/3dobjs/base.obj'):
    if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('g '): g = line[2:].strip()
    elif line.startswith('f ') and g in KEEP: F.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
V = np.array(V)
# body shape: MakeHuman's own "macro" targets for a young, athletic man (muscle 0.7, body fat 0.4, mixed ethnicity),
# blended the way MakeHuman blends them
SHAPE = [('universal-male-young-averagemuscle-averageweight', 0.48), ('universal-male-young-maxmuscle-averageweight', 0.32),
         ('universal-male-young-averagemuscle-minweight', 0.12), ('universal-male-young-maxmuscle-minweight', 0.08),
         ('caucasian-male-young', 1 / 3), ('african-male-young', 1 / 3), ('asian-male-young', 1 / 3)]
for name, w in SHAPE:
    for line in open(f'{D}/targets/macrodetails/{name}.target'):
        if not line[:1].isdigit(): continue
        i, dx, dy, dz = line.split(); V[int(i)] += w * np.array([float(dx), float(dy), float(dz)])
V = V * 0.1                                               # decimetres → metres
sk = json.load(open(f'{D}/rigs/default.mhskel'))
JP = {k: V[idx].mean(0) for k, idx in sk['joints'].items()}
head = lambda b: JP[sk['bones'][b]['head']]
tail = lambda b: JP[sk['bones'][b]['tail']]

# 163 MakeHuman bones → the 17 driven ones
DRV = ['pelvis', 'abdomen', 'chest', 'neck', 'head', 'uarm.L', 'uarm.R', 'farm.L', 'farm.R', 'hand.L', 'hand.R', 'thigh.L', 'thigh.R', 'shin.L', 'shin.R', 'foot.L', 'foot.R']
def drv(b):
    s = '.L' if b.endswith('.L') else '.R' if b.endswith('.R') else ''
    if b in ('root',) or b.startswith('pelvis.'): return 'pelvis'
    if b in ('spine05', 'spine04', 'spine03'): return 'abdomen'
    if b in ('spine02', 'spine01') or b.startswith(('breast', 'clavicle', 'shoulder01')): return 'chest'
    if b.startswith('neck'): return 'neck'
    if b.startswith('upperarm'): return 'uarm' + s
    if b.startswith('lowerarm'): return 'farm' + s
    if b.startswith(('wrist', 'metacarpal', 'finger')): return 'hand' + s
    if b.startswith('upperleg'): return 'thigh' + s
    if b.startswith('lowerleg'): return 'shin' + s
    if b.startswith(('foot', 'toe')): return 'foot' + s
    return 'head'                                          # head, jaw, eyes, face muscles, tongue
W = defaultdict(lambda: defaultdict(float))
for b, lst in json.load(open(f'{D}/rigs/default_weights.mhw'))['weights'].items():
    for vi, w in lst: W[vi][DRV.index(drv(b))] += w

# keep only the vertices the kept faces use
used = sorted({i for f in F for i in f}); remap = {o: n for n, o in enumerate(used)}
P = V[used]; n = len(P)
tris = []
for f in F:
    f = [remap[i] for i in f]
    for k in range(1, len(f) - 1): tris.append([f[0], f[k], f[k + 1]])
tris = np.array(tris, dtype=np.uint32)
# smooth normals
N = np.zeros((n, 3))
fn = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]])
for k in range(3): np.add.at(N, tris[:, k], fn)
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
# cavity: how far a vertex sits inside its neighbours' average, along its normal (creases, armpits, between toes)
nb = defaultdict(set)
for a, b, c in tris: nb[a] |= {b, c}; nb[b] |= {a, c}; nb[c] |= {a, b}
cav = np.array([np.dot(N[i], P[i] - P[list(nb[i])].mean(0)) for i in range(n)])
for _ in range(2): cav = np.array([(cav[i] + cav[list(nb[i])].mean()) / 2 for i in range(n)])
cav = np.clip(cav / (np.percentile(np.abs(cav), 95) + 1e-9), -1, 1)
# weights: 4 strongest driven bones, normalised to bytes summing to 255
BI = np.zeros((n, 4), np.uint8); BW = np.zeros((n, 4), np.uint8)
for o, i in remap.items():
    ws = sorted(W[o].items(), key=lambda x: -x[1])[:4] or [(DRV.index('pelvis'), 1.0)]
    tot = sum(w for _, w in ws); q = [round(255 * w / tot) for _, w in ws]; q[0] += 255 - sum(q)
    for k, (b, _) in enumerate(ws): BI[i, k] = b; BW[i, k] = q[k]

# rest positions of the replay's 22 tracked joints (see JN in js/replay-data.js)
hip = lambda s: head('upperleg01.' + s)
headv = [i for i in range(n) if BI[i, 0] == DRV.index('head') and BW[i, 0] > 200]
hy = head('head')[1] + 0.45 * (tail('head')[1] - head('head')[1])
band = [i for i in headv if abs(P[i, 1] - hy) < 0.02]
nose = P[max(headv, key=lambda i: P[i, 2] - 3 * abs(P[i, 1] - (hy - 0.03)))].copy()
def heel(s):
    fv = [i for i in range(n) if BI[i, 0] == DRV.index('foot.' + s)]
    lo = min(P[i, 1] for i in fv); low = [i for i in fv if P[i, 1] < lo + 0.03]
    return P[min(low, key=lambda i: P[i, 2])].copy()
J = {
    'head': np.array([0, hy, P[sorted(band, key=lambda i: -abs(P[i, 0]))[:16], 2].mean()]), 'nose': nose,   # between the ears, like the tracker's
    'lsh': head('upperarm01.L'), 'rsh': head('upperarm01.R'), 'lel': head('lowerarm01.L'), 'rel': head('lowerarm01.R'),
    'lwr': head('wrist.L'), 'rwr': head('wrist.R'),
    'lhand': (head('finger2-1.L') + head('finger5-1.L')) / 2, 'rhand': (head('finger2-1.R') + head('finger5-1.R')) / 2,
    'lhip': hip('L'), 'rhip': hip('R'), 'lknee': head('lowerleg01.L'), 'rknee': head('lowerleg01.R'),
    'lank': head('foot.L'), 'rank': head('foot.R'), 'lheel': heel('L'), 'rheel': heel('R'),
    'ltoe': tail('toe2-3.L'), 'rtoe': tail('toe2-3.R'),
}
J['neck'] = (J['lsh'] + J['rsh']) / 2; J['pelvis'] = (J['lhip'] + J['rhip']) / 2
# stand it on the floor
y0 = P[:, 1].min(); P[:, 1] -= y0
for k in J: J[k] = J[k] - np.array([0, y0, 0])

meta = {'n': n, 't': len(tris), 'bones': DRV, 'joints': {k: [round(float(x), 5) for x in v] for k, v in J.items()},
        'license': 'Body mesh and skeleton: MakeHuman base mesh, CC0 (public domain), makehumancommunity/makehuman'}
js = json.dumps(meta, separators=(',', ':')).encode()
js += b' ' * ((4 - (len(js) + 8) % 4) % 4)
NB = np.zeros((n, 4), np.int8); NB[:, :3] = np.round(N * 127); NB[:, 3] = np.round(cav * 127)
with open(OUT, 'wb') as f:
    f.write(b'LVB1'); f.write(struct.pack('<I', len(js))); f.write(js)
    f.write(P.astype('<f4').tobytes()); f.write(NB.tobytes()); f.write(BI.tobytes()); f.write(BW.tobytes()); f.write(tris.astype('<u2').tobytes())
print(f'{OUT}: {n} vertices, {len(tris)} triangles, height {P[:,1].max():.2f} m')
