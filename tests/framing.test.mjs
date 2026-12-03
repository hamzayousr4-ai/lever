// Camera setup check: names the one thing to fix, accepts a good setup, and settles before speaking.
import assert from 'node:assert/strict';
import { framing, SetupWatch, viewFor } from '../js/framing.js';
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
console.log('FRAMING TESTS PASSED');
