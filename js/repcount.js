// Rep counting from pose landmarks (MediaPipe Pose, 33 points, normalised 0..1).
// Pure logic so it can be unit-tested without a camera.

const L = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28] };

// Movement profiles. Counting is adaptive (see Osc below): a rep is one full cycle of the joint angle (or hip
// height) through the person's own range, which must be at least `amin`. The fixed angles are only used for form
// feedback from a side-on view, where 2D angles are accurate: `ideal` is the depth a good rep reaches.
// Tuned on real videos (RepCount-A, PushUpBench): see tests/bench.
export const PROFILES = {
  // pose: body angle from the floor (shoulders to the planted foot) a rep must happen in. 'low' = under 60 degrees
  // (push-ups, bridges: on the floor), 'up' = over 60 (standing), 'both' = passes through both (burpees).
  push: { pose: 'low', joint: ['shoulder', 'elbow', 'wrist'], dir: 'flex', amin: 35, drop: 0.22, ideal: 95, line: true, cueShallow: 'Chest lower', name: 'elbow' },
  pike: { pose: 'low', joint: ['shoulder', 'elbow', 'wrist'], dir: 'flex', amin: 30, drop: 0.22, ideal: 95, cueShallow: 'Head closer to the floor', name: 'elbow' },
  squat: { pose: 'up', joint: ['hip', 'knee', 'ankle'], dir: 'flex', amin: 40, ideal: 100, cueShallow: 'Go lower', name: 'knee' },
  bridge: { pose: 'low', joint: ['shoulder', 'hip', 'knee'], dir: 'extend', amin: 20, ideal: 168, cueShallow: 'Squeeze hips higher', name: 'hip' },
  hinge: { pose: 'up', joint: ['shoulder', 'hip', 'knee'], dir: 'flex', amin: 30, ideal: 105, cueShallow: 'Hinge further', name: 'hip' },
  // jumps and burpees: one rep per rise and fall of the hips (knees and elbows bend more than once per rep)
  jump: { pose: 'up', signal: 'height', joint: ['shoulder', 'hip', 'ankle'], dir: 'flex', amin: 0.15, decay: 0.05, cueShallow: 'Drive up harder', name: 'hips' },
};

// Burpees go from standing to the floor and back, so they need both; jumps stay standing.
const POSE_OVERRIDE = { burpee: 'both' };
const MAP = {
  push: ['pushup', 'tempo_pu', 'close_pu', 'decline_pu', 'decline_tempo', 'diamond_pu', 'archer_pu', 'archer_tempo', 'pp_pu', 'wide_pu', 'spider_pu', 'incline_pu', 'plyo_pu'],
  pike: ['pike_pu', 'tempo_pike', 'pause_pike'],
  squat: ['squat', 'split_squat', 'bss', 'bss_tempo', 'cossack', 'shrimp', 'pistol', 'pistol_tempo', 'rev_lunge'],
  jump: ['jump_stick', 'broad_jump', 'jump_cont', 'split_jump', 'tuck_jump', 'burpee'],
  bridge: ['bridge', 'sl_bridge', 'sl_bridge_pause'],
  hinge: ['good_morning', 'gm_tempo', 'sl_rdl_reps']
};
export function profileFor(exId) {
  for (const [k, ids] of Object.entries(MAP)) if (ids.includes(exId)) return k;
  return null;
}

export function angle(a, b, c, aspect = 1) {
  const v1 = [(a.x - b.x) * aspect, a.y - b.y], v2 = [(c.x - b.x) * aspect, c.y - b.y];
  const d = Math.hypot(...v1) * Math.hypot(...v2) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180 / Math.PI;
}

// Pick the side of the body facing the camera (higher landmark visibility).
function side(lm, names) {
  const vis = s => names.reduce((t, n) => t + (lm[L[n][s]]?.visibility ?? 0), 0) / names.length;
  const l = vis(0), r = vis(1);
  return { s: l >= r ? 0 : 1, vis: Math.max(l, r) };
}

// ---------- variation checks ----------
// The elbow or knee angle says a rep happened; these say it was the right exercise. Each metric reads the 3D
// "world" landmarks MediaPipe gives in metres (falling back to the 2D image), so they work from most camera
// angles. A rep that clearly matches the wrong variation is not counted. A borderline one counts with a cue.
const P3 = (w, i) => w[i] || { x: 0, y: 0, z: 0 };
const mid = (w, a, b) => { const p = P3(w, a), q = P3(w, b); return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: ((p.z || 0) + (q.z || 0)) / 2 }; };
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - (b.z || 0) });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const ang3 = (a, b, c) => { const u = sub(a, b), v = sub(c, b); return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / ((Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z)) || 1)))) * 180 / Math.PI; };
const legLen = w => (d3(P3(w, 23), P3(w, 25)) + d3(P3(w, 25), P3(w, 27)) + d3(P3(w, 24), P3(w, 26)) + d3(P3(w, 26), P3(w, 28))) / 2 || 1;
export const METRICS = {
  // wrist gap per shoulder width, in the image. Turning the camera shrinks both by the same amount, so the
  // ratio holds from any angle that shows the shoulders apart: diamond ~0.1-0.4, regular ~1.2-1.6. Exactly
  // side-on, the shoulders and hands line up behind each other, so that view returns null (can't tell).
  gap: (w, l2) => { if (!l2) return null; const d = (i, j) => Math.hypot(l2[i].x - l2[j].x, l2[i].y - l2[j].y);
    const fore = Math.max(d(13, 15), d(14, 16)) || 1, sh = d(11, 12); if (sh / fore < 0.5) return null; return d(15, 16) / sh; },
  // wrist gap as a multiple of shoulder width: diamond ~0.3, regular ~1.2, wide ~1.8
  hands: w => d3(P3(w, 15), P3(w, 16)) / (d3(P3(w, 11), P3(w, 12)) || 1),
  // the straighter arm's elbow angle while the other arm is bent (archer: one arm stays long)
  archer: w => { const a = ang3(P3(w, 11), P3(w, 13), P3(w, 15)), b = ang3(P3(w, 12), P3(w, 14), P3(w, 16)); return Math.min(a, b) < 125 ? Math.max(a, b) : null; },
  // how far the feet sit below the shoulders, per unit of body length (floor ~0.3+, feet raised ~0 or less)
  feetDrop: w => { const s = mid(w, 11, 12), a = mid(w, 27, 28); return (a.y - s.y) / (d3(s, a) || 1); },
  // where the hands sit along the shoulder-to-hip line (0 = under shoulders, 0.4 = by the waist)
  lean: w => { const s = mid(w, 11, 12), h = mid(w, 23, 24), wr = mid(w, 15, 16), ax = sub(h, s); return dot(sub(wr, s), ax) / (dot(ax, ax) || 1); },
  // hip angle: straight plank ~170, pike ~90-120
  hip: w => ang3(mid(w, 11, 12), mid(w, 23, 24), mid(w, 27, 28)),
  // one foot off the floor: height gap between the ankles per leg length
  footLift: w => Math.abs(P3(w, 27).y - P3(w, 28).y) / legLen(w),
  // feet front-to-back along the way the hips face (floor plane), per leg length. Split squats and lunges ~1.1,
  // squats under 0.35 even with feet wide (on real video). Wide sideways feet don't count, unlike 'stance'.
  stagger: w => { const a = P3(w, 23), b = P3(w, 24), hx = b.x - a.x, hz = (b.z || 0) - (a.z || 0), n = Math.hypot(hx, hz) || 1;
    const l = P3(w, 27), r = P3(w, 28); return Math.abs((l.x - r.x) * (-hz / n) + ((l.z || 0) - (r.z || 0)) * (hx / n)) / legLen(w); },
  // stance length: floor distance between the ankles per leg length (squat ~0.4, split ~1)
  stance: w => Math.hypot(P3(w, 27).x - P3(w, 28).x, (P3(w, 27).z || 0) - (P3(w, 28).z || 0)) / legLen(w),
};
// ok/bad: thresholds; hi=true means the value must be high enough. agg: how a rep's frames are combined.
const RULE = (metric, hi, ok, bad, cue, agg = 'median') => ({ metric, hi, ok, bad, cue, agg });
// Only checks that held up when calibrated against the pose model: wide, close-grip, archer and decline
// push-ups look too similar to a regular push-up on camera to judge fairly, so those are counted, not judged.
export const VARIANTS = {
  // soft: on real video the hand gap misjudged 84 of 221 regular push-up reps, and hands tucked under the chest are
  // easy for the tracker to misplace, so in training a "wide" diamond still counts, with the cue. The placement
  // test (strict) still requires it.
  diamond_pu: { ...RULE('gap', false, 0.55, 0.85, 'Hands together under your chest, in a diamond'), soft: true },
  pp_pu: RULE('lean', true, 0.42, 0.36, 'Hands lower, by your waist, and lean forward'),
  pike_pu: RULE('hip', false, 135, 155, 'Hips up high into a pike', 'min'),
  tempo_pike: RULE('hip', false, 135, 155, 'Hips up high into a pike', 'min'),
  pause_pike: RULE('hip', false, 135, 155, 'Hips up high into a pike', 'min'),
  pistol: RULE('footLift', true, 0.25, 0.12, 'One leg only, the other held out in front', 'p85'),
  pistol_tempo: RULE('footLift', true, 0.25, 0.12, 'One leg only, the other held out in front', 'p85'),
  shrimp: RULE('footLift', true, 0.25, 0.12, 'One leg only, hold the back foot up', 'p85'),
  bss: RULE('footLift', true, 0.3, 0.18, 'Back foot up on the chair'),
  bss_tempo: RULE('footLift', true, 0.3, 0.18, 'Back foot up on the chair'),
  split_squat: RULE('stagger', true, 0.55, 0.4, 'Staggered stance, one foot forward and one back', 'p85'),
  rev_lunge: RULE('stagger', true, 0.55, 0.4, 'Step back into a lunge', 'p85'),
  cossack: RULE('stance', true, 1.0, 0.8, 'Feet wide, then shift to one side', 'p85'),
  sl_bridge: RULE('footLift', true, 0.25, 0.12, 'One foot up, push through the other heel', 'p85'),
  sl_bridge_pause: RULE('footLift', true, 0.25, 0.12, 'One foot up, push through the other heel', 'p85'),
  sl_rdl_reps: RULE('footLift', true, 0.3, 0.15, 'Single leg: let the back leg rise as you hinge', 'p85'),
};
// Cue when the camera angle hides what a check needs (diamond push-ups filmed exactly side-on).
export const ANGLE_CUE = 'Turn the phone toward your front so it can see your hands';
const aggregate = (xs, how) => { const v = xs.filter(x => x != null && isFinite(x)).sort((a, b) => a - b); if (v.length < 3) return null;
  return how === 'max' ? v[Math.floor(v.length * 0.9)] : how === 'min' ? v[Math.floor(v.length * 0.1)] : how === 'p85' ? v[Math.floor(v.length * 0.85)] : v[Math.floor(v.length / 2)]; };
// 'ok' | 'warn' | 'wrong' | null (couldn't measure: give the benefit of the doubt)
export function judge(rule, value) {
  if (!rule || value == null) return null;
  const pass = rule.hi ? value >= rule.ok : value <= rule.ok, fail = rule.hi ? value < rule.bad : value > rule.bad;
  return pass ? 'ok' : fail ? 'wrong' : 'warn';
}
// world landmarks if the tracker gave them, else the 2D points scaled to the frame's shape
const toWorld = (lm, aspect) => lm.map(p => ({ x: p.x * aspect, y: p.y, z: 0 }));

// One candidate signal, counted adaptively. Tracks the person's own top and bottom (slowly forgetting old
// extremes), and counts a rep each time the signal goes from near the top to near the bottom and back.
// rest = top of the movement (arms straight, standing, hips down for bridges).
// Counting thresholds (fractions of the person's own range) and how fast old extremes are forgotten (degrees/s).
export const TUNE = { up: 0.35, dn: 0.3, decay: 2, amin: 0.8, tau: 0.07, medDt: 0.07, win: 6000, q: 0.08, lieDrop: 0.5, minGap: 300, gapFrac: 0.25, refMin: 0, winReps: 3 };
export class Osc {
  constructor(amin, flex, decay = TUNE.decay) { this.amin = amin * TUNE.amin; this.flex = flex; this.decay = decay; this.x = null; this.hi = null; this.lo = null; this.A = 0; this.state = 'rest'; this.reps = 0; this.lastT = 0; this.repT = -1e9; this.buf = []; this.started = false; this.ext = null; this.noise = 0; }
  feed(v, t) {
    if (v == null || !isFinite(v)) return null;
    this.fedT = t;
    const dt = this.lastT ? Math.min(0.5, (t - this.lastT) / 1000) : 0; this.lastT = t;
    // Smoothing is set in time, not frames, so a slow phone (8-10 frames a second) doesn't smooth away the bottom
    // of a fast rep. A single-frame spike is dropped with a 3-frame median only while frames come fast enough that
    // three of them span less than a fifth of a second.
    this.buf.push(v); if (this.buf.length > 3) this.buf.shift();
    const med = dt && dt < TUNE.medDt ? [...this.buf].sort((a, b) => a - b)[this.buf.length >> 1] : v;
    const k = dt ? 1 - Math.exp(-dt / TUNE.tau) : 1;
    this.x = this.x == null ? med : this.x + k * (med - this.x);
    const x = this.flex ? this.x : -this.x;
    // The person's own top and bottom: robust percentiles over the last few seconds. (Remembering the extremes and
    // forgetting them slowly let one bad tracking frame stretch the range for many seconds, and every real rep in
    // between then looked too shallow to count.)
    this.win = this.win || []; this.win.push([t, x]); while (this.win.length > 2 && t - this.win[0][0] > (this.winMs || TUNE.win)) this.win.shift();
    const q = this.win.map(w => w[1]).sort((a, b) => a - b), at = f => q[Math.min(q.length - 1, Math.max(0, Math.round(f * (q.length - 1))))];
    this.hi = Math.max(at(1 - TUNE.q), x > at(1 - TUNE.q) ? x : -Infinity); this.lo = Math.min(at(TUNE.q), x < at(TUNE.q) ? x : Infinity);
    const A = this.A = this.hi - this.lo;
    if (A < this.amin) { if (x > this.lo + A / 2) { this.state = 'rest'; this.started = false; } return null; }
    const raw = this.flex ? this.x : -this.x;
    if (this.state === 'rest') {
      if (x < this.hi - TUNE.up * A && !this.started) { this.started = true; this.ext = raw; }
      if (this.started) this.ext = this.flex ? Math.min(this.ext, this.x) : Math.max(this.ext, this.x);
      if (x < this.lo + TUNE.dn * A) { this.state = 'work'; return 'down'; }
      if (this.started && x > this.hi - 0.15 * A) { this.started = false; return 'partial'; }
    } else {
      this.ext = this.flex ? Math.min(this.ext ?? this.x, this.x) : Math.max(this.ext ?? this.x, this.x);
      if (x > this.hi - TUNE.up * A) {
        this.state = 'rest'; this.started = false;
        // depth of this rep (top to its deepest point) against this person's usual depth over their last few reps:
        // a stretch of half-reps can't pass as full ones just because the deep reps have scrolled out of view
        const d = this.hi - (this.flex ? this.ext : -this.ext), ds = this.depths || (this.depths = []);
        const usual = ds.length >= 3 ? [...ds].sort((a, b) => a - b)[ds.length >> 1] : null;
        if (usual != null && d < TUNE.refMin * usual) return 'partial';
        if (t - this.repT > 250) { this.reps++; this.repT = t; ds.push(d); if (ds.length > 5) ds.shift(); return 'rep'; }
      }
    }
    return null;
  }
}

// Follow one person. With two people in view (a sibling walking past, someone on the couch), keep tracking the
// one already being followed (nearest to where they were); start with the biggest, most clearly seen body,
// which is normally whoever set the phone up to film themselves.
export class PersonLock {
  constructor() { this.c = null; this.lost = 0; }
  static box(lm) {
    const pts = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].map(i => lm[i]).filter(p => p && (p.visibility ?? 1) > 0.3);
    if (pts.length < 4) return null;
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0), vis: pts.length / 12 };
  }
  pick(poses) {
    const boxes = (poses || []).map(PersonLock.box);
    if (!boxes.some(Boolean)) { if (++this.lost > 30) this.c = null; return -1; }
    let best = -1;
    if (this.c) { let d0 = 0.3; boxes.forEach((b, i) => { if (!b) return; const d = Math.hypot(b.cx - this.c.cx, b.cy - this.c.cy); if (d < d0) { d0 = d; best = i; } }); }
    // locked person not seen this frame: wait ~1.5 s for them to reappear rather than jumping to a bystander
    if (best < 0 && this.c && ++this.lost <= 30) return -1;
    if (best < 0) { let s0 = 0; boxes.forEach((b, i) => { if (b && b.size * b.vis > s0) { s0 = b.size * b.vis; best = i; } }); this.c = null; }
    const b = boxes[best]; this.c = this.c ? { cx: this.c.cx + 0.5 * (b.cx - this.c.cx), cy: this.c.cy + 0.5 * (b.cy - this.c.cy) } : { cx: b.cx, cy: b.cy }; this.lost = 0;
    return best;
  }
}

// Turn the pose upright when the camera picture is rotated (phone held sideways with rotation lock on).
// deg: how far the picture must turn clockwise to put the floor at the bottom (0, 90, 180, 270).
export function uprightPose(lm, world, aspect, deg) {
  const d = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (!d) return { lm, world, aspect };
  const im = d === 90 ? p => ({ ...p, x: 1 - p.y, y: p.x }) : d === 180 ? p => ({ ...p, x: 1 - p.x, y: 1 - p.y }) : p => ({ ...p, x: p.y, y: 1 - p.x });
  const wm = d === 90 ? p => ({ ...p, x: -p.y, y: p.x }) : d === 180 ? p => ({ ...p, x: -p.x, y: -p.y }) : p => ({ ...p, x: p.y, y: -p.x });
  return { lm: lm.map(im), world: world ? world.map(wm) : world, aspect: d === 180 ? aspect : 1 / aspect };
}

// body-position thresholds (see bodyOk), set on the 379-video benchmark
export const BODY_CUE = { push: 'Hands under your shoulders, facing the floor', pike: 'Hands under your shoulders, facing the floor', bridge: 'Lie on your back, knees bent, feet flat' };
export const BODY = { arm: 0.6, lift: 0.2, quad: 0.5, knee: 140, armMin: -0.3, situpKnee: 100, sqKnee: 135 };

export class RepCounter {
  constructor(profileKey, opts = {}) {
    this.p = PROFILES[profileKey];
    this.key = profileKey;
    this.aspect = opts.aspect || 1;
    this.reps = 0; this.partials = 0; this.shallow = 0; this.lineFaults = 0;
    this.lineBad = false; this.events = []; this.visible = false; this.lens = [];
    this.live = { depth: null, deep: false, line: null, lineCue: '' };
    const p = this.p, flex = p?.dir === 'flex';
    // candidate signals: each side in 2D (only when clearly seen) and in 3D, plus the 3D average of both sides
    this.C = p?.signal === 'height' ? { ht: new Osc(p.amin, true, p.decay) }
      : { l2: new Osc(p.amin, flex), r2: new Osc(p.amin, flex), l3: new Osc(p.amin, flex), r3: new Osc(p.amin, flex), a3: new Osc(p.amin, flex),
        // push-ups and pike push-ups: the chest/head travelling down toward the hands, per arm length. The elbow angle
        // barely changes on camera when the phone faces the person's front; this height still moves a lot.
        ...(p.drop ? { sh: new Osc(p.drop, true, 0.05) } : {}) };
    this.cur = null;
    this.rule = VARIANTS[opts.exId] || null; this.strict = !!opts.strict; this.wrong = 0; this.warned = 0; this.unseen = 0; this.vx = [];
    this.pose = POSE_OVERRIDE[opts.exId] || p?.pose; this.tilts = []; this.offPose = 0;
    this.periods = []; this.countT = null;
    this.why = []; // why reps were not counted (diagnostics): { t, kind, detail }
  }
  // body angle from the floor: shoulders to the lower (planted) ankle. ~0 lying, ~90 standing. Uses the 3D
  // estimate when there is one, so a push-up filmed head-on (body pointing away from the camera) still reads as
  // lying down; falls back to the 2D picture.
  // Returns [2D, 3D] (3D null without world landmarks).
  tilt(lm, W) {
    const sh = { x: (lm[11].x + lm[12].x) / 2, y: (lm[11].y + lm[12].y) / 2 }, an = lm[27].y > lm[28].y ? lm[27] : lm[28];
    const t2 = Math.atan2(Math.abs(an.y - sh.y), Math.abs((an.x - sh.x) * this.aspect)) * 180 / Math.PI;
    if (!W) return [t2, null];
    const s3 = mid(W, 11, 12), a3 = W[27].y > W[28].y ? W[27] : W[28], v = sub(a3, s3), n = Math.hypot(v.x, v.y, v.z) || 1;
    return [t2, Math.asin(Math.min(1, Math.abs(v.y) / n)) * 180 / Math.PI];
  }
  // how far the hips travel down during the rep, per body length (2D). Squats ~0.3, high knees ~0.03.
  hipDrop() {
    const h = this.tilts.map(x => x.hy).filter(v => v != null); if (h.length < 3) return 1;
    const len = [...this.lens].sort((a, b) => a - b)[Math.floor(this.lens.length * 0.8)] || 1;
    return (Math.max(...h) - Math.min(...h)) / len;
  }
  // Where the body is, per torso length (2D, upright picture, y grows downward):
  //   arm:  how far the wrists are below the shoulders (push-up top ~1, lying with arms by the side ~0.2,
  //         hands behind the head or pressing a bar up < 0). Highest of the clearly seen sides.
  //   lift: how far the shoulders are above the hips (lying flat ~0, sitting up / crunching > 0.4).
  //   knee: the more bent knee, degrees (3D when available).
  body(lm, W) {
    const m = (a, b) => ({ x: (lm[a].x + lm[b].x) / 2 * this.aspect, y: (lm[a].y + lm[b].y) / 2 });
    const sh = m(11, 12), hp = m(23, 24), tor = Math.hypot(sh.x - hp.x, sh.y - hp.y) || 1, vis = i => (lm[i].visibility ?? 1) > 0.5;
    const arms = [[11, 15], [12, 16]].filter(([a, b]) => vis(a) && vis(b)).map(([a, b]) => (lm[b].y - lm[a].y) / tor);
    const knees = W ? [ang3(W[23], W[25], W[27]), ang3(W[24], W[26], W[28])] : [[23, 25, 27], [24, 26, 28]].filter(q => q.every(vis)).map(([a, b, c]) => angle(lm[a], lm[b], lm[c], this.aspect));
    return { arm: arms.length ? Math.max(...arms) : null, lift: (hp.y - sh.y) / tor, knee: knees.length ? Math.min(...knees) : null };
  }
  // the body position the exercise needs, judged over the rep:
  //   push-ups: up on the hands at some point (wrists well below the shoulders), so sit-ups, crunches and
  //             bench presses on the floor don't count;
  //   bridges:  shoulders down (not sitting or crunching up), not on hands and knees, and a knee bent (feet
  //             planted), so crunches, donkey kicks and straight-leg lifts don't count.
  // A check with nothing clearly seen passes; the pose gate above still applies.
  bodyOk() {
    const B = BODY;
    const T = this.tilts, val = k => T.map(x => x[k]).filter(v => v != null);
    if (this.key === 'push' || this.key === 'pike') {
      const a = val('arm'); if (a.length >= 3 && Math.max(...a) < B.arm) return false;
      // the hands stay under the shoulders for the whole rep; lying back in a sit-up puts them above the chest
      if (a.length >= 3 && [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.1)] < B.armMin) return false;
      // arms hidden the whole rep (nothing to check them by) and the knees bent hard: a sit-up or crunch, not a
      // push-up done from the toes
      const k = val('knee').sort((x, y) => x - y); if (a.length < 3 && k.length >= 3 && k[k.length >> 1] < B.situpKnee) return false;
      return true;
    }
    // squats and lunges bend the knee properly at the bottom; landing from a jumping jack doesn't
    if (this.key === 'squat') { const k = val('knee'); if (k.length >= 3 && Math.min(...k) > B.sqKnee) return false; }
    if (this.key === 'bridge') {
      const l = val('lift').sort((a, b) => a - b), a = val('arm').sort((x, y) => x - y), k = val('knee');
      if (l.length >= 3 && l[Math.floor(l.length * 0.8)] > B.lift) return false;
      if (a.length >= 3 && a[a.length >> 1] > B.quad) return false;
      if (k.length >= 3 && Math.min(...k) > B.knee) return false;
    }
    return true;
  }
  poseOk() {
    // burpees: down on the floor since the last rep, and standing at some point in the last few seconds
    if (this.pose === 'both') { const since = this.tilts.filter(x => x.t > (this.lastRepT || 0)); return since.some(x => x.v < 40) && this.tilts.some(x => x.up > 60); }
    if (this.tilts.length < 3) return true;
    const med = k => { const v = this.tilts.map(x => x[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
    return this.pose === 'low' ? med('v') < 60 || med('drop') < TUNE.lieDrop : this.pose === 'up' ? med('up') > 60 : true;
  }
  // typical time between counted reps (median of the last few), null until there are two
  period() { if (!this.periods?.length) return null; const p = [...this.periods].sort((a, b) => a - b); return p[p.length >> 1]; }
  get state() { return this.cur ? (this.C[this.cur].state === 'work' ? 'bottom' : 'top') : 'top'; }
  get dipped() { return !!(this.cur && this.C[this.cur].started); }
  // returns {visible, angle, event?: 'rep'|'partial'|'wrong', cue?}
  update(lm, t = 0, world = null) {
    const p = this.p; if (!p || !lm) return { visible: false };
    if (this.rot) { const u = uprightPose(lm, world, this.baseAspect || this.aspect, this.rot); lm = u.lm; world = u.world; this.baseAspect = this.baseAspect || this.aspect; this.aspect = u.aspect; }
    else if (this.baseAspect) { this.aspect = this.baseAspect; this.baseAspect = null; }
    const names = [...new Set([...p.joint, ...(p.line ? ['hip', 'ankle'] : [])])];
    const { s, vis } = side(lm, names);
    this.visible = vis >= 0.5;
    if (!this.visible) return { visible: false, cue: 'Step back so your whole body is in view' };
    const W = world && world.length === 33 ? world : null;
    const ev = {};
    if (p.signal === 'height') {
      const m = (a, b) => ({ x: (lm[a].x + lm[b].x) / 2 * this.aspect, y: (lm[a].y + lm[b].y) / 2 });
      const sh = m(11, 12), hp = m(23, 24), an = m(27, 28);
      this.lens.push(Math.hypot(sh.x - hp.x, sh.y - hp.y) + Math.hypot(hp.x - an.x, hp.y - an.y)); if (this.lens.length > 60) this.lens.shift();
      const len = [...this.lens].sort((a, b) => a - b)[Math.floor(this.lens.length * 0.8)] || 1;
      ev.ht = this.C.ht.feed(-hp.y / len, t);
    } else {
      const j = p.joint.map(n => L[n]);
      const seen = k => j.every(([l, r]) => (lm[k ? r : l].visibility ?? 1) > 0.85);
      const a2 = k => seen(k) ? angle(...j.map(q => lm[q[k]]), this.aspect) : null;
      const a3 = k => W ? ang3(...j.map(q => W[q[k]])) : null;
      const L3 = a3(0), R3 = a3(1);
      ev.l2 = this.C.l2.feed(a2(0), t); ev.r2 = this.C.r2.feed(a2(1), t);
      if (W) { ev.l3 = this.C.l3.feed(L3, t); ev.r3 = this.C.r3.feed(R3, t); ev.a3 = this.C.a3.feed((L3 + R3) / 2, t); }
      if (this.C.sh) {
        // shoulders above the wrists, in arm lengths (2D, upright picture); arm length is the steady 80th percentile
        const P = i => ({ x: lm[i].x * this.aspect, y: lm[i].y }), D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        const arms = [[11, 13, 15], [12, 14, 16]].filter(q => q.every(i => (lm[i].visibility ?? 1) > 0.5)).map(([a, b, c]) => D(P(a), P(b)) + D(P(b), P(c)));
        if (arms.length) { this.arms = this.arms || []; this.arms.push(Math.max(...arms)); if (this.arms.length > 90) this.arms.shift(); }
        const arm = this.arms?.length ? [...this.arms].sort((a, b) => a - b)[Math.floor(this.arms.length * 0.8)] : null;
        const shY = (lm[11].y + lm[12].y) / 2, wrY = (lm[15].y + lm[16].y) / 2, ok = [11, 12, 15, 16].some(i => (lm[i].visibility ?? 1) > 0.5);
        ev.sh = this.C.sh.feed(arm && ok ? (wrY - shY) / arm : null, t);
      }
    }
    // follow the signal moving the most; switch only at the top of a rep, and only to a clearly bigger one
    // signals are in different units (degrees, arm lengths), so compare each one's range against the least it needs
    const rel = k => this.C[k].A / (this.C[k].amin || 1);
    // only signals fed just now can lead: a silent one keeps its old range and would otherwise win every frame
    for (const k of Object.keys(this.C)) { const o = this.C[k]; if (o.fedT != null && t - o.fedT > 1500 && k !== this.cur) { o.state = 'rest'; o.started = false; o.hi = o.lo = null; o.x = null; o.buf = []; o.win = []; o.A = 0; o.fedT = null; } }
    const live = k => this.C[k].fedT != null && t - this.C[k].fedT <= 200;
    const dom = Object.keys(this.C).filter(live).reduce((b, k) => (rel(k) > (b ? rel(b) : 0) ? k : b), null);
    if (!this.cur) this.cur = dom || (this.C.ht ? 'ht' : W ? 'a3' : s ? 'r2' : 'l2');
    else if ((dom && dom !== this.cur && rel(dom) > 1.25 * rel(this.cur) && this.C[this.cur].state === 'rest' && !this.C[this.cur].started)) this.cur = dom;
    // the followed signal went silent (its joints dropped below the confidence it needs, e.g. a 2D elbow angle when the
    // elbow turns away): it would stay frozen mid-rep and every rep after would be lost, so hand over to the best
    // signal still being fed and clear the frozen one
    else if (t - (this.C[this.cur].fedT ?? t) > 500) {
      if (dom) { const o = this.C[this.cur]; o.state = 'rest'; o.started = false; o.hi = o.lo = null; o.x = null; o.buf = []; o.win = []; o.A = 0; o.fedT = null; this.cur = dom; }
    }
    // live form, for the on-screen coach: how deep the current rep is (0 at your top, 1 at your bottom, "deep" past
    // the point that counts), and whether the body line holds (push-ups)
    { const o = this.C[this.cur], A = o && o.hi != null ? o.hi - o.lo : 0;
      if (o && A >= o.amin && o.x != null) { const xs = o.flex ? o.x : -o.x, d = Math.max(0, Math.min(1, (o.hi - xs) / A)); this.live.depth = d; this.live.deep = d >= 1 - TUNE.dn; }
      else { this.live.depth = null; this.live.deep = false; } }
    const o = this.C[this.cur], e = ev[this.cur];
    const out = { visible: true, angle: o.x };
    // body position during the current rep (reset at the top of each rep)
    // new rep window: clear the record once the previous frame was resting at the top (not in the frame a rep ends)
    if (this.pose !== 'both' && this.idle && !o.started && o.state === 'rest') this.tilts = this.tilts.slice(-3);
    this.idle = !o.started && o.state === 'rest' && !e;
    if (p.signal !== 'height') { const m = (a, b) => ({ x: (lm[a].x + lm[b].x) / 2 * this.aspect, y: (lm[a].y + lm[b].y) / 2 }); const sh = m(11, 12), hp = m(23, 24), an = m(27, 28); this.lens.push(Math.hypot(sh.x - hp.x, sh.y - hp.y) + Math.hypot(hp.x - an.x, hp.y - an.y)); if (this.lens.length > 60) this.lens.shift(); }
    const [t2, t3] = this.tilt(lm, W);
    // lying down if either view says so (the 2D picture misreads a head-on push-up, the 3D estimate a low camera);
    // standing only if either says standing (both are high for a standing body)
    // how far the ankles hang below the shoulders, per body length along the limbs (2D): ~0.9 standing, ~0 lying
    // side-on, and ~0 or below lying head-on (feet behind the head sit high in the picture), so it tells lying from
    // standing from any camera angle, where the angle above misreads a push-up filmed from the front
    const P2 = i => ({ x: lm[i].x * this.aspect, y: lm[i].y }), D2 = (a, b) => Math.hypot(P2(a).x - P2(b).x, P2(a).y - P2(b).y);
    const segs = [[11, 23, 25, 27], [12, 24, 26, 28]].map(([a, b, c, d]) => D2(a, b) + D2(b, c) + D2(c, d)), body = Math.max(...segs) || 1;
    const drop = ((lm[27].y + lm[28].y) / 2 - (lm[11].y + lm[12].y) / 2) / body;
    const wv = [15, 16].filter(i => (lm[i].visibility ?? 1) > 0.5);
    this.tilts.push({ t, v: t3 == null ? t2 : Math.min(t2, t3), up: t3 == null ? t2 : Math.max(t2, t3), drop, hy: (lm[23].y + lm[24].y) / 2,
      sy: (lm[11].y + lm[12].y) / 2, wy: wv.length ? wv.reduce((a, i) => a + lm[i].y, 0) / wv.length : null, len: body, ...this.body(lm, W) }); while (this.tilts.length > 3 && t - this.tilts[0].t > 6000) this.tilts.shift();
    // body line (push-ups): shoulder-hip-ankle should be near straight
    if (p.line) {
      const sh = lm[L.shoulder[s]], hp = lm[L.hip[s]], an = lm[L.ankle[s]];
      const line = angle(sh, hp, an, this.aspect);
      this.live.line = line >= 155 ? 'ok' : 'off';
      if (line < 155) {
        const yOnLine = sh.y + (an.y - sh.y) * ((hp.x - sh.x) / ((an.x - sh.x) || 1e-6));
        this.lineCue = hp.y > yOnLine ? 'Hips are sagging — squeeze your glutes' : 'Hips too high — flatten out';
        if (o.state === 'work') this.lineBad = true;
      }
      this.live.lineCue = line < 155 ? (this.lineCue.startsWith('Hips are sagging') ? 'Hips sagging' : 'Hips high') : 'Body line';
    }
    // sample the variation metric while a rep is in progress
    if (this.rule && (o.started || o.state === 'work')) {
      const l2 = toWorld(lm, this.aspect);
      this.vx.push(METRICS[this.rule.metric](W || l2, l2));
    }
    if (e === 'partial') { this.partials++; this.vx = []; this.lineBad = false; out.event = 'partial'; out.cue = p.cueShallow; this.events.push({ t, partial: true }); }
    // squats, lunges and their variations lower the hips; a knee bending while the hips stay put (high knees,
    // butt kicks, walking about) is not a rep
    const note = (kind, detail) => { if (this.why.length < 200) this.why.push({ t: Math.round(t), kind, ...detail }); };
    if (e === 'partial') note('partial', {});
    if (e === 'rep' && this.key === 'squat' && this.hipDrop() < 0.14) { note('hips-still', { drop: Math.round(this.hipDrop() * 100) / 100 }); this.offPose++; this.vx = []; this.tilts = []; this.lastRepT = t; out.event = 'ignored'; return out; }
    if (e === 'rep' && (!this.poseOk() || !this.bodyOk())) {
      // a movement in the wrong body position (standing up during a push-up set, arms swinging in a squat set,
      // a crunch during a bridge set); after two in a row, say what position counts
      const body = this.poseOk(), T = this.tilts, top = k => { const v = T.map(x => x[k]).filter(x => x != null); return v.length ? Math.round(Math.max(...v) * 100) / 100 : null; };
      note(body ? 'body-position' : 'pose', body ? { arm: top('arm'), lift: top('lift') } : { tilt: Math.round(T.map(x => x.v).sort((a, b) => a - b)[T.length >> 1] ?? -1) }); this.offPose++; this.offRun = (this.offRun || 0) + 1;
      this.vx = []; this.lineBad = false; if (this.pose !== 'both') this.tilts = []; this.lastRepT = t; out.event = 'ignored';
      if (body && this.offRun >= 2) out.cue = BODY_CUE[this.key];
      return out;
    }
    // one rep, counted once: when the followed signal changes mid-rep, the new one can finish the same movement again
    if (e === 'rep' && this.countT != null && t - this.countT < Math.max(TUNE.minGap, TUNE.gapFrac * (this.period() || 0))) { note('duplicate', { gap: Math.round(t - this.countT) }); this.vx = []; this.lineBad = false; out.event = 'ignored'; return out; }
    if (e === 'rep') {
      const val = this.rule ? aggregate(this.vx, this.rule.agg) : null, v0 = judge(this.rule, val), verdict = v0 === 'wrong' && this.rule.soft && !this.strict ? 'warn' : v0; this.vx = [];
      if (v0 === 'wrong' && verdict === 'warn') note('soft-variation', { value: Math.round(val * 100) / 100 });
      const unseen = !!this.rule && val == null; if (unseen) this.unseen++;
      // the placement test proves a rank, so there a rep the camera can't check doesn't count; in training it does
      if (verdict === 'wrong' || (unseen && this.strict)) note(verdict === 'wrong' ? 'wrong-variation' : 'unseen-strict', { value: val == null ? null : Math.round(val * 100) / 100 });
      if (verdict === 'wrong' || (unseen && this.strict)) {
        this.wrong++; this.lineBad = false; out.event = 'wrong'; out.value = val;
        out.cue = 'Not counted. ' + (verdict === 'wrong' ? this.rule.cue : ANGLE_CUE); this.events.push({ t, wrong: true, value: val });
        return out;
      }
      this.reps++; this.lastRepT = t; this.offRun = 0;
      if (this.countT != null) { this.periods.push(t - this.countT); if (this.periods.length > 6) this.periods.shift(); }
      this.countT = t;
      // remember about three reps' worth of movement, so a slow tempo rep (3 s down, a pause) keeps its bottom in view
      const per = this.period(); if (per && TUNE.winReps) for (const o of Object.values(this.C)) o.winMs = Math.min(15000, Math.max(TUNE.win, TUNE.winReps * per));
      if (verdict === 'warn') this.warned++;
      // depth is only judged from a side-on 2D view, where the angle is trustworthy
      const depth = o.ext == null ? null : Math.round(o.ext);
      const flex = p.dir === 'flex';
      const shallow = p.signal !== 'height' && this.cur.endsWith('2') && depth != null && (flex ? depth > p.ideal + 10 : depth < p.ideal - 10);
      if (shallow) this.shallow++;
      if (this.lineBad) this.lineFaults++;
      out.event = 'rep'; out.depth = depth;
      out.cue = verdict === 'warn' ? this.rule.cue : unseen && this.unseen === 1 ? ANGLE_CUE : shallow ? p.cueShallow : this.lineBad ? this.lineCue : '';
      this.lineBad = false;
      this.events.push({ t, depth, shallow, line: !!out.cue && !shallow });
    }
    return out;
  }
  summary() {
    const faults = this.shallow + this.lineFaults + this.partials + this.warned + this.wrong;
    const clean = Math.max(0, this.reps - this.shallow - this.lineFaults);
    const tech = this.reps === 0 ? null : faults === 0 ? 5 : faults / Math.max(1, this.reps) <= 0.2 ? 4 : faults / Math.max(1, this.reps) <= 0.5 ? 3 : 2;
    return { why: this.why.slice(0, 60), reps: this.reps, clean: Math.max(0, clean - this.warned), shallow: this.shallow, partials: this.partials, line: this.lineFaults, wrong: this.wrong, variant: this.warned, unseen: this.unseen, offPose: this.offPose, tech };
  }
}
