// Person lock: start on the biggest, clearest body; then follow that person even when someone bigger walks in.
import assert from 'node:assert/strict';
import { PersonLock } from '../js/repcount.js';
const body = (cx, cy, size, vis = 1) => Array.from({ length: 33 }, (_, i) => ({ x: cx + (i % 2 ? 0.5 : -0.5) * size * 0.4, y: cy + ((i % 7) / 6 - 0.5) * size, visibility: vis }));
const L = new PersonLock();
assert.equal(L.pick([body(0.2, 0.5, 0.2), body(0.6, 0.5, 0.5)]), 1, 'starts on the bigger body');
// a bigger person walks in on the left; the lock stays on the exerciser (now listed first by the detector)
assert.equal(L.pick([body(0.62, 0.52, 0.5), body(0.15, 0.5, 0.8)]), 0, 'keeps following the exerciser');
for (let i = 0; i < 10; i++) assert.equal(L.pick([body(0.15, 0.5, 0.8), body(0.6 + i * 0.01, 0.5, 0.5)]), 1, 'follows slow movement');
// faint, half-seen bodies don't count
assert.equal(L.pick([body(0.6, 0.5, 0.5, 0.1)]), -1, 'nobody visible');
// exerciser leaves for good: after a while the lock lets go and picks whoever is there
for (let i = 0; i < 31; i++) L.pick([]);
assert.equal(L.pick([body(0.15, 0.5, 0.8)]), 0, 're-locks after the person is gone');
console.log('PERSON LOCK TESTS PASSED');
{ // the exerciser drops out for a few frames while a bystander stays in view: no jump to the bystander
  const L = new PersonLock(); L.pick([body(0.6, 0.5, 0.5)]);
  for (let i = 0; i < 10; i++) assert.equal(L.pick([body(0.15, 0.5, 0.8)]), -1, 'waits for the exerciser');
  assert.equal(L.pick([body(0.15, 0.5, 0.8), body(0.61, 0.5, 0.5)]), 1, 'exerciser back');
  console.log('PERSON LOCK DROPOUT TEST PASSED');
}
{ // body-position checks: what each counter accepts as its exercise
  const { RepCounter } = await import('../js/repcount.js');
  const rc = (key, rows) => { const r = new RepCounter(key); r.tilts = rows.map(([arm, lift, knee]) => ({ arm, lift, knee })); return r.bodyOk(); };
  const push = [[1.0, 0, 175], [0.3, 0, 175], [1.0, 0, 175]], situp = [[-0.2, 0, 70], [-0.1, 0.8, 60], [-0.2, 0, 70]], unseen = [[null, 0, null], [null, 0, null], [null, 0, null]];
  assert.ok(rc('push', push), 'push-up counts'); assert.ok(!rc('push', situp), 'sit-up is not a push-up'); assert.ok(rc('push', unseen), 'wrists unseen: not rejected');
  const bridge = [[0.2, 0, 90], [0.2, -0.3, 100], [0.2, 0, 90]], crunch = [[0.1, 0, 80], [0.1, 0.45, 80], [0.1, 0, 80]], donkey = [[1.0, 0, 90], [1.0, 0, 120], [1.0, 0, 90]], leglift = [[0.2, 0, 175], [0.2, 0, 172], [0.2, 0, 176]];
  assert.ok(rc('bridge', bridge), 'bridge counts'); assert.ok(!rc('bridge', crunch), 'crunch'); assert.ok(!rc('bridge', donkey), 'donkey kick'); assert.ok(!rc('bridge', leglift), 'straight-leg lift');
  console.log('BODY POSITION TESTS PASSED');
}
