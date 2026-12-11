// A calibration set that hits the planned target must not lower the target or the rank. The player lowers the
// session's remaining targets in place after the test set (item.target), so the engine has to judge the set
// against the target the session started with (log[0].target0).
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
const prof = () => ({ name: 'T', age: 14, days: [1, 3, 5], minutes: 45, limits: {}, cap: { pushups: 28, pike: 'some', legs: 'bulgarian', hollow: 25, crow: false }, override: {} });
const S = E.initialState(prof()); S._dayOffset = 0;
const before = E.rank(S), sess = E.buildSession(S, 'full');
const targets0 = Object.fromEntries(sess.items.map(i => [i.id, i.target]));
for (const it of sess.items) {
  if (!it.calib) continue;
  const T0 = it.target; it.log.push({ v: T0, calib: true, target0: T0 });
  // what the player does after the test set (app.js logSet): never below the plan when the plan was hit
  it.target = Math.round(T0 * 0.8); // the older player lowered it regardless; the engine must still judge against T0
  for (let k = 1; k < it.sets; k++) it.log.push({ v: it.target });
  it.effort = 2; it.tech = 4;
}
E.completeSession(S, sess);
for (const [id, t] of Object.entries(targets0)) if (S.ex[id]) assert.ok(S.ex[id].target >= t, `${id}: target ${t} → ${S.ex[id].target} after hitting it on the test set`);
const after = E.rank(S);
assert.ok(after.total >= before.total, `rank must not drop after hitting every target (${before.total} → ${after.total})`);
// a weaker test set still lowers the working target (that's what calibration is for)
const S2 = E.initialState(prof()); S2._dayOffset = 0; const s2 = E.buildSession(S2, 'full'); const it2 = s2.items.find(i => i.calib && i.id === 'pushup') || s2.items.find(i => i.calib);
const T = it2.target; it2.log.push({ v: Math.round(T * 0.7), calib: true, target0: T }); it2.target = Math.round(T * 0.7 * 0.8); it2.tech = 4; it2.effort = 2;
E.completeSession(S2, { ...s2, items: [it2] });
assert.ok(S2.ex[it2.id].target < T, 'a weaker calibration set lowers the working target');
console.log(`CALIBRATION TESTS PASSED (rank ${before.total} → ${after.total})`);
