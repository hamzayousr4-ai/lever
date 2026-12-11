#!/usr/bin/env python3
"""Smooths the CrossFitOS demo clips without changing the figures.

The source clips are 40 frames at 15 fps, and their motion speed jumps from frame to frame (the mocap has uneven
spacing), so movements look stepped and abrupt at direction changes. For each clip this:
  1. measures how far the figure moves between every pair of frames (dense optical flow on the figure only),
     including the seam from the last frame back to the first;
  2. re-times the movement: the per-frame speed is smoothed around the loop so the figure accelerates and
     decelerates gradually, with genuine stillness (holds, the pause at a turnaround) kept still. The loop length is
     unchanged, so nothing is slowed down;
  3. maps output time to source position with a monotone cubic curve (no corners in the velocity at the old frame
     boundaries) and renders every 30 fps output frame as a true in-between pose: both neighbouring frames are
     warped along the optical flow to the in-between position and blended, colour and transparency together;
  4. renders the loop seam the same way, so the last frame flows into the first.
The start/peak stills are untouched.

  python3 scripts/cfos-smooth.py [ids...]           (reads the original 15 fps clips from git, writes assets/cfos)
  python3 scripts/cfos-smooth.py --check <id>       (prints smoothness numbers before/after)
"""
import io, os, subprocess, sys, json
import numpy as np, cv2
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_REV = os.environ.get('CFOS_SRC_REV', '2ff9d6a')   # last commit with the original 15 fps clips
OUT_FPS = 30

def load_src(cid, name='clip.webp'):
    raw = subprocess.run(['git', '-C', ROOT, 'show', f'{SRC_REV}:assets/cfos/{cid}/{name}'], capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(raw)); fr = []; dur = []
    for i in range(im.n_frames):
        im.seek(i); fr.append(np.array(im.convert('RGBA'))); dur.append(im.info.get('duration') or 67)
    return fr, dur

DIS = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
def gray(f):  # the figure over mid grey: edges of the silhouette carry the motion
    a = f[..., 3:4] / 255.0
    return cv2.cvtColor((f[..., :3] * a + 128 * (1 - a)).astype(np.uint8), cv2.COLOR_RGB2GRAY)

def flows(fr):
    n = len(fr); g = [gray(f) for f in fr]; fw, bw = [], []
    for i in range(n):
        j = (i + 1) % n
        fw.append(DIS.calc(g[i], g[j], None)); bw.append(DIS.calc(g[j], g[i], None))
    return fw, bw

def motion(fr, fw):
    """Mean displacement (px) of the figure between frame i and i+1 (wrapping)."""
    m = []
    for i, f in enumerate(fw):
        a = np.maximum(fr[i][..., 3], fr[(i + 1) % len(fr)][..., 3]) > 40
        mag = np.hypot(f[..., 0], f[..., 1])
        m.append(float(mag[a].mean()) if a.any() else 0.0)
    return np.array(m)

def warp(img, flow, s):
    """Sample img at x + s*flow(x)."""
    h, w = flow.shape[:2]
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    s = np.float32(s)
    return cv2.remap(img, (gx + s * flow[..., 0]).astype(np.float32), (gy + s * flow[..., 1]).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)

def premul(f):
    a = f[..., 3:4].astype(np.float32) / 255.0
    return np.dstack([f[..., :3].astype(np.float32) * a, a * 255.0])

def unpremul(p):
    a = np.clip(p[..., 3:4], 0, 255)
    rgb = np.where(a > 0.5, p[..., :3] * 255.0 / np.maximum(a, 1e-3), 0)
    return np.dstack([np.clip(rgb, 0, 255), a]).astype(np.uint8)

def between(P, fw, bw, i, f):
    """In-between pose at fractional position i+f (0<=f<1), wrapping."""
    if f < 1e-3: return P[i]
    j = (i + 1) % len(P)
    # backward-warp each neighbour to the in-between position, using the flow that starts at the output pixel's
    # approximate source; blend by temporal distance
    a = warp(P[i], bw[i], f)            # frame i pulled toward i+1 by f of the way
    b = warp(P[j], fw[i], 1 - f)        # frame i+1 pulled back by (1-f)
    # Where the two warps disagree (a limb passing in front of the face, the flow can't follow both), averaging
    # them shows a double image. There the frame nearer in time takes over instead of a 50/50 mix.
    d = np.abs(a - b).max(axis=2) / 255.0
    d = cv2.GaussianBlur(np.clip((d - 0.10) / 0.20, 0, 1).astype(np.float32), (0, 0), 2.0)[..., None]
    near = 1.0 / (1.0 + np.exp(-(f - 0.5) * 14.0))
    w = f + (near - f) * d
    return (1 - w) * a + w * b

def smooth_loop(v, sigma):
    n = len(v); k = int(3 * sigma) + 1; x = np.arange(-k, k + 1); g = np.exp(-x * x / (2 * sigma * sigma)); g /= g.sum()
    vv = np.concatenate([v[-k:], v, v[:k]])
    return np.convolve(vv, g, mode='valid')

def pchip(xk, yk, x):
    """Monotone cubic (Fritsch-Carlson) through increasing (xk, yk)."""
    xk = np.asarray(xk, float); yk = np.asarray(yk, float); h = np.diff(xk); d = np.diff(yk) / h; n = len(xk)
    m = np.zeros(n)
    for k in range(1, n - 1):
        if d[k - 1] * d[k] <= 0: m[k] = 0
        else:
            w1, w2 = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]
            m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k])
    m[0], m[-1] = d[0], d[-1]
    idx = np.clip(np.searchsorted(xk, x) - 1, 0, n - 2); t = (x - xk[idx]) / h[idx]
    h00, h10, h01, h11 = 2*t**3 - 3*t**2 + 1, t**3 - 2*t**2 + t, -2*t**3 + 3*t**2, t**3 - t**2
    return h00 * yk[idx] + h10 * h[idx] * m[idx] + h01 * yk[idx + 1] + h11 * h[idx] * m[idx + 1]

def retime(m, dur_ms, hold_frames=None):
    """Source-time per segment so speed changes gradually. Returns knot times (ms) for source positions 0..n."""
    n = len(m); still = np.median(m) * 0.12 + 0.15
    v = smooth_loop(np.maximum(m, 1e-3), sigma=1.6)
    dt = np.array(dur_ms, float)
    moving = m > still
    # time to cover each segment at the smoothed speed, scaled so moving segments keep their total time
    t_new = np.where(moving, m / v, dt / dt.mean())
    t_new = np.clip(t_new, 0.45, 2.2)
    if moving.any(): t_new[moving] *= dt[moving].sum() / (t_new[moving].sum() * dt.mean()) * dt.mean()
    t_new[~moving] = dt[~moving]
    t_new *= dt.sum() / t_new.sum()
    return np.concatenate([[0], np.cumsum(t_new)])

def timing(m, dur, n_out, sigma_ms=95.0):
    """Source position (frames, may exceed n) at each output frame time.
    The figure's travel is treated as arc length: frame k sits at S_k = m_0 + ... + m_(k-1) px along the movement.
    The source plays that at a speed that jumps every frame. Here the speed profile is smoothed in time (Gaussian,
    around the loop), integrated back to travel, and scaled so the whole loop covers the same distance in the same
    time; each output frame then shows the source position at that travel. Stillness stays still (its speed is ~0
    and the blur only softens its edges), so holds and turnarounds keep their length."""
    n = len(m); dt = np.asarray(dur, float); total = dt.sum()
    tk = np.concatenate([[0], np.cumsum(dt)])                       # source frame times (ms)
    S = np.concatenate([[0], np.cumsum(m)])                        # travel at each source frame
    grid = np.arange(0, total, 1.0)                                # 1 ms
    seg = np.clip(np.searchsorted(tk, grid, side='right') - 1, 0, n - 1)
    v = m[seg] / dt[seg]                                           # source speed, px/ms, piecewise constant
    k = int(3 * sigma_ms); x = np.arange(-k, k + 1); g = np.exp(-x * x / (2 * sigma_ms ** 2)); g /= g.sum()
    vs = np.convolve(np.concatenate([v[-k:], v, v[:k]]), g, mode='valid')
    s = np.concatenate([[0], np.cumsum(vs)]) ; s *= S[-1] / s[-1]  # same distance per loop
    T = np.arange(n_out) * total / n_out
    sv = np.interp(T, np.arange(len(s)), s)
    # travel -> source position (inverse of S, linear inside a segment); a still segment is passed in place
    i = np.clip(np.searchsorted(S, sv, side='right') - 1, 0, n - 1)
    pos = i + np.where(m[i] > 1e-6, (sv - S[i]) / np.maximum(m[i], 1e-6), 0.0)
    return pos, total / n_out, (np.interp(T, grid, vs) * 1000.0)

def render(fr, dur, check=False):
    fw, bw = flows(fr); m = motion(fr, fw); n = len(fr)
    nout = int(round(sum(dur) * OUT_FPS / 1000.0))
    pos, ms, speed = timing(m, dur, nout)
    pos = pos % n
    P = [premul(f) for f in fr]
    out = [unpremul(between(P, fw, bw, int(p) % n, p - int(p))) for p in pos]
    return out, ms, m, pos, speed

def tempo_peak(fr):
    """The bottom of the rep: the frame that differs most from the start (as scripts/cfos-tempo.py)."""
    first = fr[0][..., 3].astype(np.float32) / 255
    d = np.convolve([float(np.abs(f[..., 3] / 255.0 - first).mean()) for f in fr], np.ones(3) / 3, 'same')
    return int(np.argmax(d))

def render_tempo(fr, tempo):
    """A tempo version ("3-1-1": 3 s down, 1 s pause, 1 s up). The pause is a still segment in the timing, so the
    speed curve slows into it and picks up out of it instead of stopping dead."""
    down, hold, up = (float(x) for x in tempo.split('-'))
    n = len(fr); p = tempo_peak(fr)
    fr2 = fr[:p + 1] + [fr[p]] + fr[p + 1:]               # a copy of the bottom frame carries the pause
    dur = [down * 1000 / p] * p + [max(hold * 1000, 1.0)] + [up * 1000 / (n - p)] * (n - p)
    fw, bw = flows(fr2); m = motion(fr2, fw); m[p] = 0.0
    nout = int(round(sum(dur) * OUT_FPS / 1000.0))
    pos, ms, _ = timing(m, dur, nout, sigma_ms=110.0)
    pos = pos % len(fr2); P = [premul(f) for f in fr2]
    return [unpremul(between(P, fw, bw, int(q) % len(fr2), q - int(q))) for q in pos], ms, p

def tempo_pairs():
    out = subprocess.run(['node', '-e', """Promise.all([import('./js/exercises.js'), import('./js/cfos-map.js')]).then(([e, c]) =>
      console.log(JSON.stringify([...new Set(Object.values(e.EX).filter(x => x.tempo && c.CFOS[x.img]?.clip).map(x => c.CFOS[x.img].id + ' ' + x.tempo))])))"""],
      capture_output=True, text=True, check=True, cwd=ROOT).stdout
    return sorted(json.loads(out))

def stats(frames):
    """Motion per output frame (px) and how much it changes from frame to frame (jerkiness)."""
    fw, _ = flows(frames); m = motion(frames, fw)
    acc = np.abs(np.diff(np.concatenate([m, m[:1]])))
    return {'frames': len(frames), 'step_px_max': round(float(m.max()), 2), 'step_px_mean': round(float(m.mean()), 2),
            'jerk_mean': round(float(acc.mean()), 2), 'jerk_max': round(float(acc.max()), 2), 'seam_px': round(float(m[-1]), 2)}

def save(frames, ms, path):
    ims = [Image.fromarray(f, 'RGBA') for f in frames]
    ims[0].save(path, save_all=True, append_images=ims[1:], duration=round(ms), loop=0, quality=58, alpha_quality=70, method=6, minimize_size=True, allow_mixed=False)

def ids():
    out = subprocess.run(['git', '-C', ROOT, 'ls-tree', f'{SRC_REV}:assets/cfos/'], capture_output=True, text=True, check=True).stdout.splitlines()
    return [l.split('\t')[1] for l in out if l.split()[1] == 'tree']   # exercise folders only

if __name__ == '__main__':
    args = sys.argv[1:]
    if args and args[0] == '--check':
        for cid in args[1:]:
            fr, dur = load_src(cid); out, ms, m, _, _ = render(fr, dur)
            print(cid, 'before', stats(fr), '\n', ' ' * len(cid), 'after ', stats(out))
        sys.exit()
    if args and args[0] == '--tempo':
        man = json.load(open(f'{ROOT}/assets/cfos/manifest.json')); made = []
        for pr in tempo_pairs():
            cid, tempo = pr.split(); down, hold, up = (float(x) for x in tempo.split('-'))
            if man[cid].get('motion') != 'rep' or (hold == 0 and down <= up): print(f'{cid} {tempo}: plays as it is'); continue
            fr, _ = load_src(cid); out, ms, pk = render_tempo(fr, tempo)
            save(out, ms, f'{ROOT}/assets/cfos/{cid}/clip-{tempo}.webp'); made.append(pr)
            print(f'{cid} {tempo}: bottom frame {pk}, {len(out)} frames, {os.path.getsize(f"{ROOT}/assets/cfos/{cid}/clip-{tempo}.webp") // 1024} KB', flush=True)
        open(f'{ROOT}/js/cfos-tempo.js', 'w').write("// generated by scripts/cfos-smooth.py --tempo: clips retimed to an exercise's tempo (assets/cfos/<id>/clip-<tempo>.webp)\n"
            'export const TEMPO_CLIPS = new Set(' + json.dumps(sorted(made)) + ');\n')
        sys.exit()
    report = {}
    def done(cid):  # already smoothed (more frames than the 40-frame source): skip, so an interrupted run resumes
        try: return Image.open(f'{ROOT}/assets/cfos/{cid}/clip.webp').n_frames > 40
        except Exception: return False
    for cid in (args or ids()):
        if not args and done(cid): continue
        fr, dur = load_src(cid); out, ms, m, _, _ = render(fr, dur)
        save(out, ms, f'{ROOT}/assets/cfos/{cid}/clip.webp')
        report[cid] = {'before': stats(fr), 'after': stats(out), 'kb': os.path.getsize(f'{ROOT}/assets/cfos/{cid}/clip.webp') // 1024}
        print(cid, report[cid], flush=True)
    json.dump(report, open('/tmp/cfos-smooth-report.json', 'w'), indent=1)
