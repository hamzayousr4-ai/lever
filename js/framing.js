// Camera setup check: is the phone placed so the counter can do its job for this exercise? Looks at one pose
// and says the single most important thing to fix, in words the coach can say. It never decides what counts;
// the camera screen shows it before the first rep and the counter runs regardless.
import { profileFor } from './repcount.js';

// Which way the camera should see the body. 'side': side-on (depth, hip and body-line readings rely on it).
// 'angled': halfway between front and side (diamonds: the hands must be visible). 'any': front or side both work.
const VIEW = { push: 'side', pike: 'side', bridge: 'side', hinge: 'side', squat: 'any', jump: 'any' };
const VIEW_EX = { diamond_pu: 'angled', split_squat: 'side', rev_lunge: 'side', bss: 'side', bss_tempo: 'side' };
export const viewFor = exId => VIEW_EX[exId] || VIEW[profileFor(exId)] || 'any';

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
export function framing(lm, world, aspect, exId) {
  if (!lm) return { id: 'none', text: SETUP_LINES.none };
  const key = profileFor(exId), view = viewFor(exId);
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
    const v = { x: world[24].x - world[23].x, z: (world[24].z || 0) - (world[23].z || 0) };
    const yaw = Math.atan2(Math.abs(v.z), Math.abs(v.x) || 1e-6) * 180 / Math.PI;
    if (view === 'side' && yaw < 45) return { id: 'side', text: SETUP_LINES.side, yaw };
    if (view === 'angled' && (yaw < 20 || yaw > 75)) return { id: 'angled', text: SETUP_LINES.angled, yaw };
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
