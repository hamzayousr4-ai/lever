"""Builds assets/replay/body.bin, the human body of the 3D replay, from MakeHuman's base mesh and default skeleton
(both CC0: released to the public domain by Data Collection AB, see https://github.com/makehumancommunity/makehuman).

    python3 scripts/build-body.py /path/to/makehuman/makehuman/data

Shape: a young athletic man (MakeHuman's macro targets, also CC0). What it keeps: the body surface and the eyeballs (no clothing/hair/teeth helpers), in metres, y up, facing +z.
Its 163 bones are folded into the 17 the camera can drive (pelvis, abdomen, chest, neck, head, upper arm, forearm,
hand, thigh, shin, foot), each vertex keeping its 4 strongest. Also stored: the rest-pose positions of the 22 joints
the replay tracks, and a small "cavity" value per vertex (creases darker) baked from the mesh's curvature.

File: 'LVB1', u32 json length, json (counts, joints, bones), padding to 4, then uint16 positions (over meta.q's box, padded to 4),
int8x4 normals (+cavity), uint8x4 bone ids, uint8x4 weights, uint16 triangle indices; then the shorts the same way
(padded to 4) plus uint8x4 aux (t, side, hem) before their indices."""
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

# ---------- shorts: a real fabric layer cut from the body (waist to mid-thigh) ----------
# Cut with clean horizontal edges, subdivided for a smooth surface, lifted off the skin (looser toward the
# hem), smoothed so it drapes rather than following every muscle, with a hem strip folding back to the skin at
# the waist and leg openings so the edges have thickness. Each vertex is skinned like the skin underneath.
# aux per vertex: t (0 waistband → 1 hem), side (1 = outer side of the leg: the stripe), hem edge.
hipY = (J['lhip'][1] + J['rhip'][1]) / 2; kneeY = (J['lknee'][1] + J['rknee'][1]) / 2
LO, HI = kneeY + (hipY - kneeY) * 0.42, hipY + 0.11
ARM = {DRV.index(b) for b in DRV if b.startswith(('uarm', 'farm', 'hand'))}
def wdict(i): return {int(BI[i, k]): BW[i, k] / 255 for k in range(4) if BW[i, k]}
armw = np.array([sum(w for b, w in wdict(i).items() if b in ARM) for i in range(n)])
inside = (P[:, 1] >= LO) & (P[:, 1] <= HI) & (armw < 0.5)
st = [f for f in tris if inside[f].any() and (armw[f] < 0.5).all()]
sv = sorted({int(i) for f in st for i in f}); smap = {o: k for k, o in enumerate(sv)}
SKP = P[sv].copy(); SKN = N[sv].copy(); SW = [wdict(o) for o in sv]
# vertices past the cut: slide along an edge to exactly the cut height
for k, o in enumerate(sv):
    if inside[o]: continue
    bound = HI if P[o, 1] > HI else LO
    nbrs = [j for j in nb[o] if inside[j]]
    if not nbrs: continue
    j = min(nbrs, key=lambda j: abs(P[j, 1] - bound))
    t = (bound - P[j, 1]) / ((P[o, 1] - P[j, 1]) or 1e-9)
    SKP[k] = P[j] + t * (P[o] - P[j]); SKN[k] = N[j] + t * (N[o] - N[j]); SKN[k] /= np.linalg.norm(SKN[k])
    SW[k] = {b: SW[k].get(b, 0) * t + wdict(j).get(b, 0) * (1 - t) for b in set(SW[k]) | set(wdict(j))}
STRI = [[smap[i] for i in f] for f in st]
# subdivide once (each triangle into four), new points midway, skinned like their edge's ends
for _ in range(1):
    mid = {}; out = []
    def mp(a, b):
        key = (min(a, b), max(a, b))
        if key not in mid:
            mid[key] = len(SKP_l)
            SKP_l.append((SKP_l[a] + SKP_l[b]) / 2); nn = SKN_l[a] + SKN_l[b]; SKN_l.append(nn / (np.linalg.norm(nn) or 1))
            SW_l.append({x: (SW_l[a].get(x, 0) + SW_l[b].get(x, 0)) / 2 for x in set(SW_l[a]) | set(SW_l[b])})
        return mid[key]
    SKP_l, SKN_l, SW_l = list(SKP), list(SKN), list(SW)
    for a, b, c in STRI:
        ab, bc, ca = mp(a, b), mp(b, c), mp(c, a)
        out += [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
    SKP, SKN, SW, STRI = np.array(SKP_l), np.array(SKN_l), SW_l, out
m = len(SKP)
snb = defaultdict(set); cnt = defaultdict(int)
for a, b, c in STRI:
    snb[a] |= {b, c}; snb[b] |= {a, c}; snb[c] |= {a, b}
    for e in ((a, b), (b, c), (c, a)): cnt[(min(e), max(e))] += 1
snb = [list(snb[k]) for k in range(m)]
bedges = [e for e, c in cnt.items() if c == 1]; bverts = {i for e in bedges for i in e}
SN = SKN.copy()
for _ in range(6): SN = np.array([SN[k] + SN[snb[k]].sum(0) for k in range(m)]); SN /= np.linalg.norm(SN, axis=1, keepdims=True) + 1e-12
tpar = np.clip((HI - SKP[:, 1]) / (HI - LO), 0, 1)
off = 0.009 + 0.009 * tpar ** 1.5
off[np.abs(SKP[:, 0]) < 0.06] *= 0.55                    # between the legs: stay close
SP = SKP + SN * off[:, None]
# drape: Taubin smoothing (keeps volume), the cut edges smoothed only along themselves
for it in range(30):
    lam = 0.5 if it % 2 == 0 else -0.53
    Lp = np.array([SP[snb[k]].mean(0) - SP[k] for k in range(m)])
    for k in bverts: Lp[k] = np.array([Lp[k][0], 0, Lp[k][2]])   # edges stay at their height (clean lines)
    SP = SP + lam * Lp
# the openings: smooth each edge loop along itself (no sawtooth between original and new points)
bn = defaultdict(list)
for a_, b_ in bedges: bn[a_].append(b_); bn[b_].append(a_)
for _ in range(12):
    NP = SP.copy()
    for k, nbk in bn.items():
        if len(nbk) == 2: NP[k] = 0.5 * SP[k] + 0.25 * (SP[nbk[0]] + SP[nbk[1]])
    SP = NP
for k in range(m):                                           # never inside the skin
    d = np.dot(SP[k] - SKP[k], SKN[k])
    if d < 0.007: SP[k] += SKN[k] * (0.007 - d)
SNo = np.zeros((m, 3)); Tn = np.array(STRI)
fnn = np.cross(SP[Tn[:, 1]] - SP[Tn[:, 0]], SP[Tn[:, 2]] - SP[Tn[:, 0]])
for k in range(3): np.add.at(SNo, Tn[:, k], fnn)
SNo /= np.linalg.norm(SNo, axis=1, keepdims=True) + 1e-12
if np.mean(np.sum(SNo * SKN, 1)) < 0: SNo = -SNo; STRI = [[a, c, b] for a, b, c in STRI]
for _ in range(4):                                           # and their normals: an even sheen along the edge
    NN = SNo.copy()
    for k, nbk in bn.items():
        if len(nbk) == 2: NN[k] = SNo[k] + 0.5 * (SNo[nbk[0]] + SNo[nbk[1]])
    for k in range(m):
        if k not in bn: NN[k] = SNo[k] + 0.25 * SNo[snb[k]].sum(0) / max(1, len(snb[k])) if any(j in bn for j in snb[k]) else SNo[k]
    SNo = NN / (np.linalg.norm(NN, axis=1, keepdims=True) + 1e-12)
# side seam: where the fabric faces straight out to the side (the outer side of each leg and hip)
side = np.clip(SNo[:, 0] * np.sign(SP[:, 0]), 0, 1)
def top4(d):
    ws = sorted(d.items(), key=lambda x: -x[1])[:4]; tot = sum(w for _, w in ws) or 1
    q = [round(255 * w / tot) for _, w in ws]; q[0] += 255 - sum(q)
    bi = [b for b, _ in ws] + [0] * (4 - len(ws)); bw = q + [0] * (4 - len(q)); return bi, bw
BIW = [top4(d) for d in SW]
SBI = np.array([x[0] for x in BIW], np.uint8); SBW = np.array([x[1] for x in BIW], np.uint8)
AUX = np.zeros((m, 4), np.uint8); AUX[:, 0] = np.round(tpar * 255); AUX[:, 1] = np.round(np.clip(side, 0, 1) * 255)
# hem strips: each open edge folds back to the skin
ins = {}
for e in bedges:
    for X in e:
        if X not in ins: ins[X] = m + len(ins)
order = sorted(ins, key=lambda X: ins[X])
IP = np.array([SKP[X] + SKN[X] * 0.004 for X in order]); IN = np.array([-SNo[X] for X in order])   # just above the skin (crossing it flickers)
IA = np.array([[AUX[X, 0], AUX[X, 1], 255, 0] for X in order], np.uint8)
STR = list(STRI)
for A, B in bedges: STR += [[A, B, ins[B]], [A, ins[B], ins[A]]]
SP2 = np.concatenate([SP, IP]); SN2 = np.concatenate([SNo, IN]); SBI2 = np.concatenate([SBI, SBI[order]]); SBW2 = np.concatenate([SBW, SBW[order]]); SAUX2 = np.concatenate([AUX, IA])
STR = np.array(STR, dtype=np.uint32)
SNB = np.zeros((len(SP2), 4), np.int8); SNB[:, :3] = np.round(SN2 * 127)

meta = {'n': n, 't': len(tris), 'shorts': {'n': len(SP2), 't': len(STR), 'lo': round(float(LO), 4), 'hi': round(float(HI), 4)}, 'bones': DRV, 'joints': {k: [round(float(x), 5) for x in v] for k, v in J.items()},
        'license': 'Body mesh and skeleton: MakeHuman base mesh, CC0 (public domain), makehumancommunity/makehuman'}
QMIN = np.minimum(P.min(0), SP2.min(0)) - 0.001; QMAX = np.maximum(P.max(0), SP2.max(0)) + 0.001
meta['q'] = [[round(float(x), 5) for x in QMIN], [round(float(x), 5) for x in QMAX]]
def qpos(A):
    q = np.round((A - QMIN) / (QMAX - QMIN) * 65535).astype('<u2'); b = q.tobytes()
    return b + b'\0' * ((4 - len(b) % 4) % 4)
js = json.dumps(meta, separators=(',', ':')).encode()
js += b' ' * ((4 - (len(js) + 8) % 4) % 4)
NB = np.zeros((n, 4), np.int8); NB[:, :3] = np.round(N * 127); NB[:, 3] = np.round(cav * 127)
with open(OUT, 'wb') as f:
    f.write(b'LVB1'); f.write(struct.pack('<I', len(js))); f.write(js)
    f.write(qpos(P)); f.write(NB.tobytes()); f.write(BI.tobytes()); f.write(BW.tobytes()); f.write(tris.astype('<u2').tobytes())
    f.write(b'\0' * ((4 - (len(tris) * 6) % 4) % 4))
    f.write(qpos(SP2)); f.write(SNB.tobytes()); f.write(SBI2.tobytes()); f.write(SBW2.tobytes()); f.write(SAUX2.tobytes()); f.write(STR.astype('<u2').tobytes())
print(f'{OUT}: {n} vertices, {len(tris)} triangles, height {P[:,1].max():.2f} m; shorts {len(SP2)} vertices, {len(STR)} triangles')
