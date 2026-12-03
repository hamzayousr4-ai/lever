// Movement analysis: measures reps the counter counted, says what it can't see, and only speaks on a clear pattern.
import assert from 'node:assert/strict';
import { RepCounter } from '../js/repcount.js';
import { SetAnalyzer, compareSides, NOTES } from '../js/biomech.js';
const U = 0.27;
function pushup3D(depth) {   // side-on push-up skeleton (same as variant.test), depth 0 = top, 1 = bottom
  const P = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 })), top = 2 * U * 0.99, h = top - depth * (top - 2 * U * Math.sin(42 * Math.PI / 180));
  for (const [s, sgn] of [[0, 1], [1, -1]]) {
    const sh = { x: 0, y: -h, z: sgn * 0.18 }, wr = { x: 0, y: 0, z: sgn * 0.225 }, L = Math.hypot(sh.x - wr.x, sh.y - wr.y, sh.z - wr.z), off = Math.sqrt(Math.max(0, U * U - (L / 2) ** 2));
    P[11 + s] = sh; P[13 + s] = { x: off, y: (sh.y + wr.y) / 2, z: (sh.z + wr.z) / 2 + sgn * off * 0.3 }; P[15 + s] = wr;
    P[23 + s] = { x: 0.5, y: -h * 0.62, z: sgn * 0.12 }; P[27 + s] = { x: 1.45, y: -0.08, z: sgn * 0.12 }; P[25 + s] = { x: 0.97, y: (-h * 0.62 - 0.08) / 2, z: sgn * 0.12 };
  }
  return P;
}
function view(P3, yaw = 0, hideFar = false) {
  const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180);
  const W = P3.map(p => ({ x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c }));
  return { W, lm: W.map((p, i) => ({ x: 0.15 + p.x * 0.45 / (4 / 3), y: 0.75 + p.y * 0.45, visibility: hideFar && (i === 15 || i === 16) ? 0.3 : 0.97 })) };
}
// a set: each rep goes down over `down` frames and up over `up` frames (50 ms each), with a short pause at the top
function run(ex, plan, { yaw = 0, hideFar = false, gap = () => false } = {}) {
  const c = new RepCounter('push', { aspect: 4 / 3, exId: ex }), a = new SetAnalyzer(ex, { aspect: 4 / 3 }); let t = 0, k = 0;
  const feed = d => { t += 50; k++; if (gap(k)) { c.update(null, t); a.frame(t, null, null); return; } const { lm, W } = view(pushup3D(d), yaw, hideFar); const o = c.update(lm, t, W); a.frame(t, lm, W); if (o.event === 'rep') a.rep(t); };
  for (let i = 0; i < 10; i++) feed(0);
  for (const { depth = 1, down = 16, up = 12 } of plan) { for (let i = 1; i <= down; i++) feed(depth * i / down); for (let i = up - 1; i >= 0; i--) feed(depth * i / up); for (let i = 0; i < 8; i++) feed(0); }
  return { c, a, s: a.summary() };
}
const ids = s => s.notes.map(n => n.id);
// steady set, side-on: every rep measured from the clear 2D view, timings right, no left/right reading (far side hidden)
{ const { c, a, s } = run('pushup', Array(6).fill({}));
  assert.equal(c.reps, 6); assert.equal(s.analysed, 6); assert.equal(s.src, 'seen');
  const r = a.reps[2]; assert.ok(Math.abs(r.lower - 0.8) <= 0.2 && Math.abs(r.lift - 0.6) <= 0.2, 'lower ~0.8 s, lift ~0.6 s: ' + JSON.stringify(r));
  assert.equal(r.lr, null); assert.ok(/facing the camera/.test(r.lrWhy));
  assert.deepEqual(ids(s), ['steady']); }
// depth fading over the set -> "shallower", and the counter still counted every rep
{ const { c, s } = run('pushup', [1, 1, 1, 1, 0.75, 0.6, 0.55].map(depth => ({ depth })));
  assert.equal(c.reps, 7); assert.equal(ids(s)[0], 'shallower', JSON.stringify(s.notes)); }
// lowering speeds up as the set goes on
{ const { s } = run('pushup', [24, 24, 22, 20, 12, 10, 9].map(down => ({ down })));
  assert.ok(ids(s).includes('sped_up') || ids(s).includes('rushed'), JSON.stringify(s.notes)); }
// dropping fast from the start
{ const { s } = run('pushup', Array(6).fill({ down: 6, up: 8 })); assert.equal(ids(s)[0], 'rushed'); }
// wrists not clearly seen in 2D: measured from the 3D estimate, and labelled 'est', not 'seen'
{ const { s, a } = run('pushup', Array(5).fill({}), { hideFar: true }); assert.ok(a.reps.every(r => r.seen && r.src === 'est')); assert.equal(s.src, 'est'); }
// person out of view for most of a rep: that rep is not measured (no invented numbers)
{ const { a } = run('pushup', Array(4).fill({}), { gap: k => k > 50 && k < 70 });
  const hole = a.reps.find(r => !r.seen); if (hole) assert.ok(/out of view/.test(hole.why)); assert.ok(a.reps.filter(r => r.seen).every(r => r.cover >= 0.6)); }
// too few reps: say nothing
{ const { s } = run('pushup', Array(3).fill({ down: 4 })); assert.deepEqual(s.notes, []); }
// one-sided exercises never get a within-rep left/right reading
{ const a = new SetAnalyzer('sl_bridge'); a.frame(0, view(pushup3D(0)).lm, view(pushup3D(0)).W); for (let i = 1; i < 12; i++) { const v = view(pushup3D(i / 12), 90); a.frame(i * 50, v.lm, v.W); } const r = a.rep(600); assert.equal(r.lr, null); assert.ok(/one-sided/.test(r.lrWhy)); }
// left vs right sets of a one-sided exercise
assert.equal(compareSides({ analysed: 5, rom: 90 }, { analysed: 5, rom: 60 }).id, 'side_gap');
assert.equal(compareSides({ analysed: 5, rom: 90 }, { analysed: 5, rom: 84 }), null);
// jumps are counted by hip height only: nothing to analyse, said plainly
{ const a = new SetAnalyzer('burpee'); a.frame(0, view(pushup3D(0)).lm, null); assert.ok(/hip height/.test(a.summary().why)); }
// a slow phone (4 frames a second): reps are still measured, but no timing is reported
{ const a = new SetAnalyzer('pushup', { aspect: 4 / 3 }); let t = 0; for (let i = 0; i <= 16; i++) { const v = view(pushup3D(Math.sin(Math.PI * i / 16))); a.frame(t += 250, v.lm, v.W); }
  const r = a.rep(t); assert.ok(r.seen && r.rom > 40); assert.equal(r.lower, null); assert.ok(/too slow to time/.test(r.timeWhy)); }
// every note is a complete sentence the coach can say
for (const t of Object.values(NOTES)) assert.ok(/[.!]$/.test(t));
console.log('BIOMECH TESTS PASSED');
