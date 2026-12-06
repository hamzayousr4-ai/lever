// Camera setup check: names the one thing to fix, accepts a good setup, and settles before speaking.
import assert from 'node:assert/strict';
import { framing, SetupWatch, viewFor, AngleWatch, holdView } from '../js/framing.js';
import { HOLDS } from '../js/holds.js';
const U = 0.27;
function pushup3D() {   // side-on push-up top position (as in variant.test)
  const P = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 })), h = 2 * U * 0.99;
  for (const [s, sgn] of [[0, 1], [1, -1]]) {
    P[11 + s] = { x: 0, y: -h, z: sgn * 0.18 }; P[13 + s] = { x: 0.02, y: -h / 2, z: sgn * 0.2 }; P[15 + s] = { x: 0, y: 0, z: sgn * 0.22 };
    P[23 + s] = { x: 0.5, y: -h * 0.62, z: sgn * 0.12 }; P[25 + s] = { x: 0.97, y: -0.3, z: sgn * 0.12 }; P[27 + s] = { x: 1.45, y: -0.08, z: sgn * 0.12 };
  }
  P[0] = { x: -0.15, y: -h - 0.1, z: 0 }; return P;
}
// camera view: yaw 0 = side-on for this skeleton (body along x), 90 = facing the camera. scale/offset place it in the picture
function view(P3, { yaw = 0, scale = 0.5, ox = 0.2, oy = 0.8, aspect = 16 / 9 } = {}) {
  const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180), W = P3.map(p => ({ x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c }));
  return { W, lm: W.map(p => ({ x: ox + p.x * scale / aspect, y: oy + p.y * scale, visibility: 0.95 })), aspect };
}
const f = (ex, o) => { const v = view(pushup3D(), o); return framing(v.lm, v.W, v.aspect, ex).id; };
assert.equal(f('pushup'), 'good', 'side-on, whole body, close enough');
assert.equal(f('pushup', { yaw: 80 }), 'side', 'filmed from the front: turn side-on');
assert.equal(f('diamond_pu', { yaw: 45 }), 'good', 'diamonds: angled view is right');
assert.equal(f('diamond_pu', { yaw: 0 }), 'angled', 'diamonds: pure side-on hides the hands');
assert.equal(f('pushup', { ox: 0.68 }), 'feet', 'feet off the edge of the picture');
assert.equal(f('pushup', { scale: 0.2 }), 'far', 'too small in the picture');
assert.equal(framing(null, null, 1, 'pushup').id, 'none');
assert.equal(viewFor('squat'), 'any'); assert.equal(viewFor('split_squat'), 'side'); assert.equal(viewFor('bridge'), 'side');
// settles: a problem must last ~0.8 s before it's shown; a flicker doesn't change the verdict
{ const w = new SetupWatch(); let r;
  r = w.update(0, { id: 'feet' }); assert.equal(r.changed, false);
  r = w.update(500, { id: 'feet' }); assert.equal(r.changed, false);
  r = w.update(900, { id: 'feet' }); assert.ok(r.changed && r.id === 'feet');
  r = w.update(950, { id: 'good' }); r = w.update(1000, { id: 'feet' }); assert.equal(r.changed, false, 'one good frame is not enough');
  r = w.update(1100, { id: 'good' }); r = w.update(1800, { id: 'good' }); assert.ok(r.changed && r.id === 'good'); }
// angle reminders through the whole set: said again a few times if ignored, never when the angle is right
{ const run = (o, ms, w = new AngleWatch('side'), t0 = 0) => { const W = view(pushup3D(), o).W, said = []; for (let t = t0; t < t0 + ms; t += 50) if (w.update(t, W)) said.push(t); return said; };
  assert.deepEqual(run({ yaw: 0 }, 120000), [], 'side-on: never reminded');
  const wrong = run({ yaw: 80 }, 120000);
  assert.equal(wrong.length, 3, 'filmed from the front: reminded 3 times, then left alone');
  assert.ok(wrong[1] - wrong[0] >= 10000 && wrong[2] - wrong[1] >= 18000, 'reminders spread out');
  const w = new AngleWatch('side'); w.heard(0); const s1 = run({ yaw: 80 }, 60000, w);
  assert.equal(s1.length, 2, 'the setup check counts as the first time');
  const w2 = new AngleWatch('side'); run({ yaw: 80 }, 5000, w2); assert.deepEqual(run({ yaw: 0 }, 60000, w2, 5000), [], 'turned the phone: stops');
  assert.deepEqual(run({ yaw: 80 }, 120000, new AngleWatch('any')), [], 'exercises that work from any angle: never');
  assert.equal(run({ yaw: 0 }, 60000, new AngleWatch('angled')).length, 3, 'diamonds filmed side-on: reminded');
  assert.equal(holdView(HOLDS.plank), 'side'); assert.equal(holdView(HOLDS.side_plank), 'any'); }
console.log('FRAMING TESTS PASSED');
