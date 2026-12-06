// Camera setup check: is the phone placed so the counter can do its job for this exercise? Looks at one pose
// and says the single most important thing to fix, in words the coach can say. It never decides what counts;
// the camera screen shows it before the first rep and the counter runs regardless.
import { profileFor } from './repcount.js';

// Which way the camera should see the body. 'side': side-on (depth, hip and body-line readings rely on it).
// 'angled': halfway between front and side (diamonds: the hands must be visible). 'any': front or side both work.
const VIEW = { push: 'side', pike: 'side', bridge: 'side', hinge: 'side', squat: 'any', jump: 'any' };
const VIEW_EX = { diamond_pu: 'angled', split_squat: 'side', rev_lunge: 'side', bss: 'side', bss_tempo: 'side' };
export const viewFor = exId => VIEW_EX[exId] || VIEW[profileFor(exId)] || 'any';
// Holds: the ones whose tip says side-on are judged from the side.
export const holdView = H => /side-on/i.test(H?.tip || '') ? 'side' : 'any';
// 0° = facing the camera, 90° = side-on, from the 3D hips; null when the hips aren't known.
export function hipYaw(world) {
  const a = world?.[23], b = world?.[24]; if (!a || !b || !Number.isFinite(a.x + b.x)) return null;
  const v = { x: b.x - a.x, z: (b.z || 0) - (a.z || 0) };
  return Math.atan2(Math.abs(v.z), Math.abs(v.x) || 1e-6) * 180 / Math.PI;
}
const wrongYaw = (view, yaw) => view === 'side' ? yaw < 45 : view === 'angled' ? (yaw < 20 || yaw > 75) : false;

export const SETUP_LINES = {
  none: 'Step into the picture.',
  feet: "Move the phone back. I can't see your feet.",
  head: 'Move the phone back. Your head is cut off.',
  hands: "I can't see your hands. Move the phone back a little.",
  edge: 'Move to the middle of the picture.',
  far: 'Bring the phone a little closer.',
  side: 'Turn the phone so it sees you side-on.',
  angled: 'Angle the phone halfway between your front and your side.',
  good: "Good, you're all set.",
};

const IN = (p, m = 0.015) => p && (p.visibility ?? 1) > 0.5 && p.x > m && p.x < 1 - m && p.y > m && p.y < 1 - m;

// lm: 33 image landmarks (already upright), world: 33 3D landmarks or null, aspect: picture width / height.
// Returns { id, text } for the first problem found, or { id: 'good' }.
export function framing(lm, world, aspect, exId, viewOverride) {
  if (!lm) return { id: 'none', text: SETUP_LINES.none };
  const key = profileFor(exId), view = viewOverride || viewFor(exId);
  const pick = (a, b) => ((lm[a]?.visibility ?? 0) >= (lm[b]?.visibility ?? 0) ? lm[a] : lm[b]);
  const sh = pick(11, 12), hp = pick(23, 24), an = pick(27, 28);
  if (!IN(sh, 0) && !IN(hp, 0)) return { id: 'none', text: SETUP_LINES.none };
  // lying or upright: the body's long axis in the picture
  const dx = (an.x - sh.x) * aspect, dy = an.y - sh.y, lying = Math.abs(dx) > Math.abs(dy);
  // whole body in the picture (both feet hidden counts; one hidden foot is normal side-on)
  if (!IN(lm[27]) && !IN(lm[28])) return { id: 'feet', text: SETUP_LINES.feet };
  if (!lying && lm[0] && (lm[0].visibility ?? 1) > 0.5 && lm[0].y < 0.01) return { id: 'head', text: SETUP_LINES.head };
  if ((key === 'push' || key === 'pike') && !IN(lm[15]) && !IN(lm[16])) return { id: 'hands', text: SETUP_LINES.hands };
  // camera angle first (filmed from the front, a lying body looks short, but the fix is turning, not coming closer),
  // from the 3D hips: 0° = facing the camera, 90° = side-on
  if (world && view !== 'any') {
    const yaw = hipYaw(world);
    if (yaw != null && wrongYaw(view, yaw)) return { id: view, text: SETUP_LINES[view], yaw };
  }
  // close enough: shoulder-to-ankle covers at least 28% of the picture along the body (height when upright, width
  // when lying). On 51 real videos, counting was off by more than a rep on 8 of 11 below that, 9 of 40 above.
  let len = lying ? Math.abs(an.x - sh.x) : Math.abs(dy);
  // a body pointing partly toward the camera (diamonds' angled view) looks shorter than it is: correct for that
  if (world) { const a = world[11], b = world[27], v = { x: b.x - a.x, y: b.y - a.y, z: (b.z || 0) - (a.z || 0) }, full = Math.hypot(v.x, v.y, v.z);
    if (full > 0) len /= Math.max(0.5, Math.hypot(v.x, v.y) / full); }
  if (len < 0.28) return { id: 'far', text: SETUP_LINES.far };
  return { id: 'good', text: SETUP_LINES.good };
}

// Smooths the frame-by-frame verdicts: a problem must last ~0.8 s before it's shown, "good" ~0.6 s.
export class SetupWatch {
  constructor() { this.cur = null; this.cand = null; this.since = 0; }
  update(t, v) {
    if (!this.cand || this.cand.id !== v.id) { this.cand = v; this.since = t; }
    const hold = v.id === 'good' ? 600 : 800;
    if ((!this.cur || this.cur.id !== v.id) && t - this.since >= hold) { this.cur = v; return { changed: true, ...v }; }
    return { changed: false, ...(this.cur || { id: 'pending' }) };
  }
}

// Keeps an eye on the camera angle for the whole set, not just before the first rep. For exercises that are
// counted and judged better from one angle, if the person hasn't turned the phone, the same instruction is said
// again a few times (up to 3 in all, further apart each time), then left alone. Once they turn it, it stops.
// The angle is read from the median of the last ~2 s, so a noisy frame or a turn mid-rep doesn't trigger it.
export class AngleWatch {
  constructor(view, { max = 3, gaps = [4000, 10000, 18000] } = {}) {
    this.view = view; this.max = max; this.gaps = gaps; this.said = 0; this.buf = []; this.wrongSince = null; this.lastSaid = 0; this.fixed = false;
  }
  get active() { return this.view === 'side' || this.view === 'angled'; }
  // the setup check already said it once
  heard(t) { if (this.said === 0) { this.said = 1; this.lastSaid = t; } }
  // returns the line to say now, or null
  update(t, world) {
    if (!this.active || this.said >= this.max) return null;
    const y = hipYaw(world);
    if (y != null) this.buf.push([t, y]);
    while (this.buf.length && t - this.buf[0][0] > 2000) this.buf.shift();
    if (this.buf.length < 8) return null;
    const ys = this.buf.map(b => b[1]).sort((a, b) => a - b), med = ys[ys.length >> 1];
    if (!wrongYaw(this.view, med)) { this.wrongSince = null; if (this.said) this.fixed = true; return null; }
    if (this.wrongSince == null) this.wrongSince = t;
    const gap = this.gaps[Math.min(this.said, this.gaps.length - 1)];
    if (t - this.wrongSince >= gap && t - this.lastSaid >= gap) { this.said++; this.lastSaid = t; return SETUP_LINES[this.view]; }
    return null;
  }
}
