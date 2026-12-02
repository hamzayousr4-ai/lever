// Rep counting from pose landmarks (MediaPipe Pose, 33 points, normalised 0..1).
// Pure logic so it can be unit-tested without a camera.

const L = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28] };

// Movement profiles. countAt: angle that must be crossed for a rep to count.
// ideal: depth a good rep reaches. top: angle that completes the rep. partialAt: started a rep but did not reach countAt.
export const PROFILES = {
  push: { joint: ['shoulder', 'elbow', 'wrist'], dir: 'flex', countAt: 110, ideal: 95, top: 150, partialAt: 135, line: true, cueShallow: 'Chest lower', name: 'elbow' },
  pike: { joint: ['shoulder', 'elbow', 'wrist'], dir: 'flex', countAt: 110, ideal: 95, top: 150, partialAt: 135, cueShallow: 'Head closer to the floor', name: 'elbow' },
  squat: { joint: ['hip', 'knee', 'ankle'], dir: 'flex', countAt: 120, ideal: 100, top: 160, partialAt: 145, cueShallow: 'Go lower', name: 'knee' },
  bridge: { joint: ['shoulder', 'hip', 'knee'], dir: 'extend', countAt: 155, ideal: 168, top: 135, partialAt: 145, cueShallow: 'Squeeze hips higher', name: 'hip' },
  hinge: { joint: ['shoulder', 'hip', 'knee'], dir: 'flex', countAt: 125, ideal: 105, top: 160, partialAt: 145, cueShallow: 'Hinge further', name: 'hip' }
};

const MAP = {
  push: ['pushup', 'tempo_pu', 'close_pu', 'decline_pu', 'decline_tempo', 'diamond_pu', 'archer_pu', 'archer_tempo', 'pp_pu', 'wide_pu', 'spider_pu', 'incline_pu', 'plyo_pu', 'burpee'],
  pike: ['pike_pu', 'tempo_pike', 'pause_pike'],
  squat: ['squat', 'split_squat', 'bss', 'bss_tempo', 'cossack', 'shrimp', 'pistol', 'pistol_tempo', 'rev_lunge', 'jump_stick', 'jump_cont', 'split_jump'],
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
  // stance length: floor distance between the ankles per leg length (squat ~0.4, split ~1)
  stance: w => Math.hypot(P3(w, 27).x - P3(w, 28).x, (P3(w, 27).z || 0) - (P3(w, 28).z || 0)) / legLen(w),
};
// ok/bad: thresholds; hi=true means the value must be high enough. agg: how a rep's frames are combined.
const RULE = (metric, hi, ok, bad, cue, agg = 'median') => ({ metric, hi, ok, bad, cue, agg });
// Only checks that held up when calibrated against the pose model: wide, close-grip, archer and decline
// push-ups look too similar to a regular push-up on camera to judge fairly, so those are counted, not judged.
export const VARIANTS = {
  diamond_pu: RULE('gap', false, 0.55, 0.85, 'Hands together under your chest, in a diamond'),
  pp_pu: RULE('lean', true, 0.42, 0.36, 'Hands lower, by your waist, and lean forward'),
  pike_pu: RULE('hip', false, 135, 155, 'Hips up high into a pike', 'min'),
  tempo_pike: RULE('hip', false, 135, 155, 'Hips up high into a pike', 'min'),
  pause_pike: RULE('hip', false, 135, 155, 'Hips up high into a pike', 'min'),
  pistol: RULE('footLift', true, 0.25, 0.12, 'One leg only, the other held out in front', 'p85'),
  pistol_tempo: RULE('footLift', true, 0.25, 0.12, 'One leg only, the other held out in front', 'p85'),
  shrimp: RULE('footLift', true, 0.25, 0.12, 'One leg only, hold the back foot up', 'p85'),
  bss: RULE('footLift', true, 0.3, 0.18, 'Back foot up on the chair'),
  bss_tempo: RULE('footLift', true, 0.3, 0.18, 'Back foot up on the chair'),
  split_squat: RULE('stance', true, 0.85, 0.7, 'Staggered stance, one foot forward and one back', 'p85'),
  rev_lunge: RULE('stance', true, 0.85, 0.7, 'Step back into a lunge', 'p85'),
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

export class RepCounter {
  constructor(profileKey, opts = {}) {
    this.p = PROFILES[profileKey];
    this.key = profileKey;
    this.aspect = opts.aspect || 1;
    this.reps = 0; this.partials = 0; this.shallow = 0; this.lineFaults = 0;
    this.state = 'top'; this.extreme = null; this.dipped = false; this.ema = null;
    this.lineBad = false; this.lastCue = ''; this.events = [];
    this.visible = false;
    this.rule = VARIANTS[opts.exId] || null; this.strict = !!opts.strict; this.wrong = 0; this.warned = 0; this.unseen = 0; this.vx = [];
  }
  // returns {angle, event?: 'rep'|'partial', cue?}
  update(lm, t = 0, world = null) {
    const p = this.p; if (!p || !lm) return { visible: false };
    const names = [...new Set([...p.joint, ...(p.line ? ['hip', 'ankle'] : [])])];
    const { s, vis } = side(lm, names);
    this.visible = vis >= 0.5;
    if (!this.visible) return { visible: false, cue: 'Step back so your whole body is in view' };
    const [a, b, c] = p.joint.map(n => lm[L[n][s]]);
    const raw = angle(a, b, c, this.aspect);
    this.ema = this.ema == null ? raw : this.ema * 0.45 + raw * 0.55;
    const x = this.ema;
    let out = { visible: true, angle: x };
    // body line (push-ups): shoulder-hip-ankle should be near straight
    if (p.line) {
      const sh = lm[L.shoulder[s]], hp = lm[L.hip[s]], an = lm[L.ankle[s]];
      const line = angle(sh, hp, an, this.aspect);
      if (line < 155) {
        const yOnLine = sh.y + (an.y - sh.y) * ((hp.x - sh.x) / ((an.x - sh.x) || 1e-6));
        this.lineCue = hp.y > yOnLine ? 'Hips are sagging — squeeze your glutes' : 'Hips too high — flatten out';
        if (this.state === 'bottom') this.lineBad = true;
      }
    }
    // sample the variation metric while a rep is in progress
    if (this.rule && (this.dipped || this.state === 'bottom')) {
      const l2 = toWorld(lm, this.aspect), w = world && world.length === 33 ? world : l2;
      const m = METRICS[this.rule.metric](w, l2);
      this.vx.push(m);
    }
    const flex = p.dir === 'flex';
    const deeper = v => flex ? v < this.extreme : v > this.extreme;
    if (this.state === 'top') {
      const started = flex ? x < p.partialAt : x > p.partialAt;
      if (started) { this.dipped = true; this.extreme = x; }
      if (this.dipped && deeper(x)) this.extreme = x;
      if (flex ? x < p.countAt : x > p.countAt) { this.state = 'bottom'; this.extreme = x; }
      else if (this.dipped && (flex ? x > p.top : x < p.top)) {
        // came back without reaching depth
        this.dipped = false; this.vx = []; this.partials++; out.event = 'partial'; out.cue = p.cueShallow;
      }
    } else {
      if (deeper(x)) this.extreme = x;
      if (flex ? x > p.top : x < p.top) {
        this.state = 'top'; this.dipped = false;
        const val = this.rule ? aggregate(this.vx, this.rule.agg) : null, verdict = judge(this.rule, val); this.vx = [];
        // a check that can't see what it needs doesn't count the rep: otherwise filming from the wrong angle is a loophole
        const unseen = !!this.rule && val == null; if (unseen) this.unseen++;
        if (verdict === 'wrong' || unseen) {
          this.wrong++; this.lineBad = false; out.event = 'wrong'; out.value = val;
          out.cue = 'Not counted. ' + (unseen ? ANGLE_CUE : this.rule.cue); this.events.push({ t, wrong: true, value: val });
          return out;
        }
        this.reps++;
        if (verdict === 'warn') this.warned++;
        const shallow = flex ? this.extreme > p.ideal : this.extreme < p.ideal;
        if (shallow) this.shallow++;
        if (this.lineBad) this.lineFaults++;
        out.event = 'rep'; out.depth = Math.round(this.extreme);
        out.cue = verdict === 'warn' ? this.rule.cue : shallow ? p.cueShallow : this.lineBad ? this.lineCue : '';
        this.lineBad = false;
        this.events.push({ t, depth: out.depth, shallow, line: !!out.cue && !shallow });
      }
    }
    return out;
  }
  summary() {
    const faults = this.shallow + this.lineFaults + this.partials + this.warned + this.wrong;
    const clean = Math.max(0, this.reps - this.shallow - this.lineFaults);
    const tech = this.reps === 0 ? null : faults === 0 ? 5 : faults / Math.max(1, this.reps) <= 0.2 ? 4 : faults / Math.max(1, this.reps) <= 0.5 ? 3 : 2;
    return { reps: this.reps, clean: Math.max(0, clean - this.warned), shallow: this.shallow, partials: this.partials, line: this.lineFaults, wrong: this.wrong, variant: this.warned, unseen: this.unseen, tech };
  }
}
