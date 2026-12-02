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

export class RepCounter {
  constructor(profileKey, opts = {}) {
    this.p = PROFILES[profileKey];
    this.key = profileKey;
    this.aspect = opts.aspect || 1;
    this.reps = 0; this.partials = 0; this.shallow = 0; this.lineFaults = 0;
    this.state = 'top'; this.extreme = null; this.dipped = false; this.ema = null;
    this.lineBad = false; this.lastCue = ''; this.events = [];
    this.visible = false;
  }
  // returns {angle, event?: 'rep'|'partial', cue?}
  update(lm, t = 0) {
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
    const flex = p.dir === 'flex';
    const deeper = v => flex ? v < this.extreme : v > this.extreme;
    if (this.state === 'top') {
      const started = flex ? x < p.partialAt : x > p.partialAt;
      if (started) { this.dipped = true; this.extreme = x; }
      if (this.dipped && deeper(x)) this.extreme = x;
      if (flex ? x < p.countAt : x > p.countAt) { this.state = 'bottom'; this.extreme = x; }
      else if (this.dipped && (flex ? x > p.top : x < p.top)) {
        // came back without reaching depth
        this.dipped = false; this.partials++; out.event = 'partial'; out.cue = p.cueShallow;
      }
    } else {
      if (deeper(x)) this.extreme = x;
      if (flex ? x > p.top : x < p.top) {
        this.reps++; this.state = 'top'; this.dipped = false;
        const shallow = flex ? this.extreme > p.ideal : this.extreme < p.ideal;
        if (shallow) this.shallow++;
        if (this.lineBad) this.lineFaults++;
        out.event = 'rep'; out.depth = Math.round(this.extreme);
        out.cue = shallow ? p.cueShallow : this.lineBad ? this.lineCue : '';
        this.lineBad = false;
        this.events.push({ t, depth: out.depth, shallow, line: !!out.cue && !shallow });
      }
    }
    return out;
  }
  summary() {
    const faults = this.shallow + this.lineFaults + this.partials;
    const clean = Math.max(0, this.reps - this.shallow - this.lineFaults);
    const tech = this.reps === 0 ? null : faults === 0 ? 5 : faults / Math.max(1, this.reps) <= 0.2 ? 4 : faults / Math.max(1, this.reps) <= 0.5 ? 3 : 2;
    return { reps: this.reps, clean, shallow: this.shallow, partials: this.partials, line: this.lineFaults, tech };
  }
}
