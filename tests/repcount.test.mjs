import assert from 'node:assert/strict';
import { RepCounter, profileFor, angle } from '../js/repcount.js';
// Build a side-on push-up pose (left side visible) with a given elbow angle and hip offset.
function pushPose(elbowDeg, hipDrop = 0) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.1 }));
  const sh = { x: 0.3, y: 0.5 }, wr = { x: 0.3, y: 0.8 };
  // place elbow so the shoulder-elbow-wrist angle equals elbowDeg (isoceles: upper arm = forearm)
  const half = ((180 - elbowDeg) / 2) * Math.PI / 180;
  const el = { x: sh.x + 0.15 * Math.tan(half), y: (sh.y + wr.y) / 2 };
  const ank = { x: 0.9, y: 0.75 }, hip = { x: 0.6, y: (sh.y + ank.y) / 2 + hipDrop };
  const set = (i, p) => { lm[i] = { ...p, visibility: 0.95 }; };
  set(11, sh); set(13, el); set(15, wr); set(23, hip); set(25, { x: 0.75, y: (hip.y + ank.y) / 2 }); set(27, ank);
  return lm;
}
const run = (c, seq) => { let t = 0; const evs = []; for (const a of seq) { const o = c.update(pushPose(...(Array.isArray(a) ? a : [a])), t += 50); if (o.event) evs.push(o.event); } return evs; };
const cycle = (min, n = 30) => [...Array(n)].map((_, i) => 170 - (170 - min) * Math.sin(Math.PI * i / (n - 1)));
assert.ok(Math.abs(angle(...[11, 13, 15].map(i => pushPose(90)[i])) - 90) < 1, 'geometry helper');
assert.equal(profileFor('decline_pu'), 'push'); assert.equal(profileFor('bss'), 'squat'); assert.equal(profileFor('hollow'), null);
// 5 full reps
let c = new RepCounter('push');
run(c, [170, 170, ...cycle(80), ...cycle(80), ...cycle(80), ...cycle(80), ...cycle(80), 170]);
assert.equal(c.reps, 5); assert.equal(c.summary().shallow, 0); assert.equal(c.summary().tech, 5);
// 2 shallow reps (reach 105° — counted but flagged) + 2 half reps (125° — not counted)
c = new RepCounter('push');
run(c, [170, ...cycle(80), ...cycle(105), ...cycle(105), ...cycle(125), ...cycle(125), 170]);
assert.equal(c.reps, 3); assert.equal(c.shallow, 2); assert.equal(c.partials, 2);
console.log('shallow/partials summary', c.summary());
// sagging hips flagged
c = new RepCounter('push');
run(c, [170, ...cycle(80).map(a => [a, 0.12]), 170]);
assert.equal(c.reps, 1); assert.equal(c.lineFaults, 1);
// noise robustness: jitter around the top must not create reps
c = new RepCounter('push');
run(c, [...Array(40)].map(() => 165 + Math.random() * 10));
assert.equal(c.reps, 0);
// body not visible
c = new RepCounter('push'); const hidden = pushPose(90).map(p => ({ ...p, visibility: 0.1 }));
assert.equal(c.update(hidden).visible, false);
console.log('REPCOUNT TESTS PASSED');
