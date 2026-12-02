// Week streak, weekly challenges, medals and the parent summary.
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import * as H from '../js/hooks.js';
const prof = { name: 'Hamza', age: 14, days: [1, 3, 5], minutes: 45, limits: {}, cap: { pushups: 28, pike: 'some', legs: 'bulgarian', hollow: 25, crow: false }, override: {}, focus: 'balanced' };
const S = E.initialState(prof);
// Start the program on a Monday so the weeks line up.
const mon = H.mondayOf(E.today()); const off0 = Math.round((mon - E.today()) / 864e5); S.startDate = E.iso(mon);
const train = (day, tech = 4) => {
  S._dayOffset = off0 + day; const before = H.challenges(S, { camera: true });
  const sess = E.buildSession(S, 'full');
  for (const it of sess.items) { for (let k = 0; k < it.sets; k++) it.log.push({ v: it.target }); it.effort = 2; it.tech = tech; }
  if (sess.finisher) sess.finisher.log = Array(sess.finisher.rounds).fill(true);
  E.completeSession(S, sess); return H.award(S, before, H.challenges(S, { camera: true }));
};
S._dayOffset = off0; assert.equal(H.streak(S).weeks, 0); assert.equal(H.streak(S).planned, 3);
train(0); train(2);
let st = H.streak(S); assert.equal(st.weeks, 0, 'no streak until the week is complete'); assert.ok(st.alive); assert.equal(st.done, 2);
const aw = train(4); st = H.streak(S);
assert.equal(st.weeks, 1, 'full week starts the streak'); assert.ok(st.doneNow); assert.ok(aw.fresh.some(c => c.id === 'full'));
assert.equal(S.sessions.at(-1).rankBefore != null, true, 'sessions keep rank before');
// training again the same day never counts twice
train(4); assert.equal(H.streak(S).done, 3);
// week 2 complete, week 3 misses Friday
for (const d of [7, 9, 11]) train(d);
assert.equal(H.streak(S).weeks, 2);
for (const d of [14, 16]) train(d);
S._dayOffset = off0 + 19; st = H.streak(S); assert.equal(st.weeks, 2, 'Saturday: week not done, earlier run still shown'); assert.ok(!st.alive, 'no planned days left');
S._dayOffset = off0 + 21; st = H.streak(S); assert.equal(st.weeks, 0, 'missed week resets'); assert.equal(st.best, 2);
// challenges: three a week, Full week always first, same picks for the same week
const c1 = H.challenges(S, { camera: true }); assert.equal(c1.length, 3); assert.equal(c1[0].id, 'full'); assert.deepEqual(H.challenges(S, { camera: true }).map(c => c.id), c1.map(c => c.id));
assert.ok(!H.challenges(S, { camera: false }).some(c => c.id === 'camera'), 'no camera challenge without a camera');
const seen = new Set(); for (let w = 0; w < 30; w++) H.picks(S, new Date(mon.getTime() + w * 7 * 864e5)).forEach(i => seen.add(i));
assert.ok(seen.size >= 5, 'challenges rotate: ' + [...seen]);
// medals stick once earned
const mc = H.medalCount(S); assert.ok(mc.total >= 3, 'medals ' + mc.total);
// no challenge rewards volume: every target is met by planned sessions done well
for (const id of Object.keys(H.POOL)) assert.ok(!/max|extra|more reps/i.test(H.POOL[id].desc(3)), id);
// parent summary
const ps = H.parentSummary(S); assert.equal(ps.name, 'Hamza'); assert.equal(ps.sessions, S.sessions.length); assert.ok(ps.form >= 3.9 && ps.form <= 4.1); assert.deepEqual(ps.pains, []);
console.log('HOOKS TESTS PASSED');
