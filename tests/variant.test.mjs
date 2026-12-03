// Variation checks: a regular push-up must not count as a diamond push-up, a squat not as a pistol, etc.
// Poses come from a simple 3D skeleton projected from different camera angles.
import assert from 'node:assert/strict';
import { RepCounter, VARIANTS, METRICS, judge } from '../js/repcount.js';
const U = 0.27; // upper arm = forearm length (m)
// 3D push-up: x along the body, y down, z sideways. depth 0 = top, 1 = bottom. Returns 33 world points.
function pushup3D(depth, { gap = 0.45, pike = false } = {}) {
  const P = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  const top = 2 * U * 0.99, h = top - depth * (top - 2 * U * Math.sin(42 * Math.PI / 180)); // shoulder height
  const sw = 0.36;
  for (const [s, sgn] of [[0, 1], [1, -1]]) {
    const sh = { x: 0, y: -h, z: sgn * sw / 2 }, wr = { x: 0, y: 0, z: sgn * gap / 2 };
    const dx = sh.x - wr.x, dy = sh.y - wr.y, dz = sh.z - wr.z, L = Math.hypot(dx, dy, dz);
    const off = Math.sqrt(Math.max(0, U * U - (L / 2) ** 2));
    const el = { x: (sh.x + wr.x) / 2 + off, y: (sh.y + wr.y) / 2, z: (sh.z + wr.z) / 2 + sgn * off * 0.3 };
    P[11 + s] = sh; P[13 + s] = el; P[15 + s] = wr;
    P[23 + s] = pike ? { x: 0.55, y: -h - 0.55, z: sgn * 0.12 } : { x: 0.5, y: -h * 0.62, z: sgn * 0.12 };
    P[27 + s] = pike ? { x: 1.0, y: -0.08, z: sgn * 0.12 } : { x: 1.45, y: -0.08, z: sgn * 0.12 };
    P[25 + s] = { x: (P[23 + s].x + P[27 + s].x) / 2, y: (P[23 + s].y + P[27 + s].y) / 2, z: sgn * 0.12 };
  }
  return P;
}
// camera yaw: 0 = exactly side-on (looking along z), 90 = head-on. Orthographic projection to a 4:3 frame.
function view(P3, yaw) {
  const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180), asp = 4 / 3;
  const W = P3.map(p => ({ x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c }));
  const lm = W.map(p => ({ x: 0.15 + p.x * 0.45 / asp, y: 0.75 + p.y * 0.45, visibility: 0.95 }));
  return { lm, W };
}
const reps = (n, f) => { const out = []; for (let r = 0; r < n; r++) for (let i = 0; i <= 24; i++) out.push(f(Math.sin(Math.PI * i / 24))); for (let i = 0; i < 10; i++) out.push(f(0)); return out; }; // ends with a short hold at the top, as a real set does
function runSet(ex, frames, { yaw = 40, strict = false, world = true } = {}) {
  const c = new RepCounter(ex === 'pike_pu' || ex === 'tempo_pike' ? 'pike' : 'push', { aspect: 4 / 3, exId: ex, strict }); let t = 0; const ev = [];
  for (const P of frames) { const { lm, W } = view(P, yaw); const o = c.update(lm, t += 50, world ? W : null); if (o.event) ev.push(o.event); }
  return { c, ev, s: c.summary() };
}
// sanity: plain push-ups still count from side-on and from a 40-degree angle
for (const yaw of [0, 40]) { const r = runSet('pushup', reps(5, d => pushup3D(d))); assert.equal(r.s.reps, 5, 'plain push-ups at yaw ' + yaw); }
// diamond push-ups with hands together count
for (const yaw of [25, 30, 40, 50]) { const r = runSet('diamond_pu', reps(5, d => pushup3D(d, { gap: 0.04 })), { yaw }); assert.equal(r.s.reps, 5, 'diamond counts at yaw ' + yaw + ' ' + JSON.stringify(r.s)); assert.equal(r.s.wrong, 0); }
// Regular push-ups in a diamond set (hands clearly wide). Training: the hand check is soft (unreliable on real video),
// so the rep counts and the coach says to bring the hands together. Placement proof (strict): not counted.
for (const yaw of [30, 40, 50]) { const r = runSet('diamond_pu', reps(5, d => pushup3D(d, { gap: 0.45 })), { yaw }); assert.equal(r.s.reps, 5, 'soft check counts at yaw ' + yaw); assert.equal(r.s.variant, 5, 'each one cued'); assert.ok(r.s.why.every(w => w.kind === 'soft-variation')); }
for (const yaw of [30, 40, 50]) { const r = runSet('diamond_pu', reps(5, d => pushup3D(d, { gap: 0.45 })), { yaw, strict: true }); assert.equal(r.s.reps, 0, 'strict rejects at yaw ' + yaw); assert.equal(r.s.wrong, 5); assert.ok(r.ev.every(e => e === 'wrong')); }
// side-on (or nearly) the hands line up behind each other, so the check can't see them. Training: real diamonds
// must count (that was the bug), with a one-time tip to angle the phone. Placement proof (strict): not counted.
for (const yaw of [0, 15]) for (const gap of [0.45, 0.04]) { const r = runSet('diamond_pu', reps(3, d => pushup3D(d, { gap })), { yaw }); assert.equal(r.s.reps, 3, `side-on yaw ${yaw} counts`); assert.equal(r.s.wrong, 0); assert.equal(r.s.unseen, 3); }
{ const c = new RepCounter('push', { exId: 'diamond_pu', aspect: 4 / 3 }); const cues = []; let t = 0; for (const P of reps(3, d => pushup3D(d, { gap: 0.04 }))) { const v = view(P, 0); const x = c.update(v.lm, t += 50, v.W); if (x.event === 'rep') cues.push(x.cue); } assert.match(cues[0], /Turn the phone/); assert.equal(cues[1], '', 'tip only once'); }
{ const r = runSet('diamond_pu', reps(3, d => pushup3D(d, { gap: 0.04 })), { yaw: 0, strict: true }); assert.equal(r.s.reps, 0, 'placement proof needs the hands in view'); assert.equal(r.s.wrong, 3); }
// wrong reps lower the technique rating
{ const r = runSet('diamond_pu', [...reps(3, d => pushup3D(d, { gap: 0.04 })), ...reps(2, d => pushup3D(d, { gap: 0.45 }))], { strict: true }); assert.equal(r.s.reps, 3); assert.equal(r.s.wrong, 2); assert.ok(r.s.tech <= 3); }
// training: the wide ones count but aren't clean reps, and the rating drops
{ const r = runSet('diamond_pu', [...reps(3, d => pushup3D(d, { gap: 0.04 })), ...reps(2, d => pushup3D(d, { gap: 0.45 }))]); assert.equal(r.s.reps, 5); assert.equal(r.s.variant, 2); assert.equal(r.s.clean, 3); assert.ok(r.s.tech <= 3); }
// pike push-ups: a flat push-up doesn't count, a real pike does
{ const r = runSet('pike_pu', reps(4, d => pushup3D(d))); assert.equal(r.s.reps, 0, 'flat push-up is not a pike'); }
{ const r = runSet('pike_pu', reps(4, d => pushup3D(d, { pike: true }))); assert.equal(r.s.reps, 4, 'pike counts ' + JSON.stringify(r.s)); }
// exercises without a reliable check are never judged
for (const id of ['wide_pu', 'close_pu', 'archer_pu', 'decline_pu', 'pushup']) assert.equal(VARIANTS[id], undefined, id);
// leg checks against simple standing poses
const legs = (ankL, ankR) => { const P = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 })); P[23] = { x: 0, y: -0.9, z: 0.1 }; P[24] = { x: 0, y: -0.9, z: -0.1 }; P[27] = ankL; P[28] = ankR; const m = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }); P[25] = m(P[23], ankL); P[26] = m(P[24], ankR); return P; };
assert.equal(judge(VARIANTS.pistol, METRICS.footLift(legs({ x: 0, y: 0, z: 0.1 }, { x: 0, y: 0, z: -0.1 }))), 'wrong', 'two feet down is not a pistol');
assert.equal(judge(VARIANTS.pistol, METRICS.footLift(legs({ x: 0, y: 0, z: 0.1 }, { x: 0.6, y: -0.4, z: -0.1 }))), 'ok', 'free leg up');
assert.equal(judge(VARIANTS.split_squat, METRICS.stagger(legs({ x: 0, y: 0, z: 0.15 }, { x: 0, y: 0, z: -0.15 }))), 'wrong', 'squat stance');
// feet wide to the sides is still a squat, not a split stance (the old foot-spread check passed this)
assert.equal(judge(VARIANTS.split_squat, METRICS.stagger(legs({ x: 0.05, y: 0, z: 0.5 }, { x: -0.05, y: 0, z: -0.5 }))), 'wrong', 'wide squat');
// a short split stance (front-to-back about 0.6 leg lengths) still passes
assert.equal(judge(VARIANTS.split_squat, METRICS.stagger(legs({ x: 0.3, y: 0, z: 0.1 }, { x: -0.3, y: 0, z: -0.1 }))), 'ok', 'short split');
assert.equal(judge(VARIANTS.split_squat, METRICS.stagger(legs({ x: 0.45, y: 0, z: 0.1 }, { x: -0.45, y: 0, z: -0.1 }))), 'ok', 'split stance');
assert.equal(judge(VARIANTS.bss, METRICS.footLift(legs({ x: 0.4, y: 0, z: 0.1 }, { x: -0.5, y: -0.45, z: -0.1 }))), 'ok', 'rear foot on chair');
assert.equal(judge(VARIANTS.bss, METRICS.footLift(legs({ x: 0.4, y: 0, z: 0.1 }, { x: -0.5, y: -0.08, z: -0.1 }))), 'wrong', 'rear foot on the floor');
console.log('VARIANT TESTS PASSED');
