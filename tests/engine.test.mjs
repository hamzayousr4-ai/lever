import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { EX, ladderFor } from '../js/exercises.js';
const prof = () => ({ name: 'T', age: 14, days: [1, 3, 5], minutes: 45, limits: {}, cap: { pushups: 28, pike: 'some', legs: 'bulgarian', hollow: 25, crow: false }, override: {} });
// no exercise in the whole library needs equipment
for (const e of Object.values(EX)) assert.equal(e.eq.length, 0, e.id + ' needs equipment');
const S = E.initialState(prof());
// simulate 6 weeks: strong performer, good form
let levelups = 0;
for (let w = 0; w < 6; w++) {
  for (let d of [0, 2, 4]) {
    S._dayOffset = w * 7 + d;
    E.applyReports(S);
    const sess = E.buildSession(S, 'full');
    for (const it of sess.items) {
      for (let k = 0; k < it.sets; k++) it.log.push({ v: it.calib && k === 0 ? EX[it.id].r[1] : it.target, calib: it.calib && k === 0 });
      it.effort = 2; it.tech = 4;
    }
    if (sess.finisher) { sess.finisher.log = Array(sess.finisher.rounds).fill(true); sess.finisher.effort = 2; }
    const r = E.completeSession(S, sess);
    levelups += r.decisions.filter(x => x.kind === 'levelup').length;
  }
}
console.log('levelups over 6 weeks:', levelups);
console.log('final levels:', Object.keys(S.paths).map(p => `${p}:${E.currentEx(S, p)}(${S.ex[E.currentEx(S, p)].target})`).join(' '));
console.log('milestones:', Object.keys(S.milestones).join(','));
assert.ok(levelups >= 4, 'good performer should level up');
// reports influence programming
S.sessions.length = 0; const S2 = E.initialState(prof());
S2._dayOffset = 0; const s1 = E.buildSession(S2, 'full');
for (const it of s1.items) { it.log = [{ v: it.target }, { v: 2 }]; it.effort = 0; it.tech = 2; }
S2.sessions.push({ ...s1, week: 1, readiness: { score: 1 }, mode: 'full' });
S2.sessions.push({ ...s1, week: 1, readiness: { score: 1 }, mode: 'recovery' });
S2._dayOffset = 8; E.applyReports(S2);
console.log('week2 adjust:', JSON.stringify(S2.adjust[2]));
assert.equal(S2.adjust[2].volume, -1); assert.ok(S2.adjust[2].techFocus.length > 0);
const w2 = E.buildSession(S2, 'full');
assert.ok(w2.items.some(i => i.primer), 'technique primer applied');
// decisions
const S3 = E.initialState(prof()); S3._dayOffset = 8; S3.paths.push.calibrated = true;
const mk = (vals, effort, tech, extra = {}) => ({ id: E.currentEx(S3, 'push'), path: 'push', target: S3.ex[E.currentEx(S3, 'push')].target, log: vals.map(v => ({ v })), effort, tech, ...extra });
let t0 = S3.ex[E.currentEx(S3, 'push')].target;
let d = E.decide(S3, mk([t0, t0, t0], 2, 4)); assert.equal(d.kind, 'progress'); console.log(d.text);
d = E.decide(S3, mk([3, 2, 2], 1, 4)); assert.equal(d.kind, 'ease'); console.log(d.text);
d = E.decide(S3, mk([8, 8, 8], 2, 1)); assert.equal(d.kind, 'technique'); console.log(d.text);
d = E.decide(S3, mk([8], 2, 4, { pain: true })); assert.equal(d.kind, 'swap'); console.log(d.text);
const sw = E.buildSession(S3, 'full'); console.log('after pain, push slot is:', sw.items[0].id, '-', sw.items[0].swapNote);
assert.notEqual(sw.items[0].id, E.currentEx(S3, 'push'));
d = E.decide(S3, mk([5, 5], 2, 4), true); assert.equal(d.kind, 'maintain'); console.log('recovery:', d.text);
// modes
const S4 = E.initialState(prof());
const full = E.buildSession(S4, 'full'), short = E.buildSession(S4, 'time', { minutes: 20 }), rec = E.buildSession(S4, 'recovery');
console.log('full', full.est, 'min /', full.items.length, '| time20', short.est, 'min /', short.items.length, short.notes.join(' ') , '| recovery sets', rec.items.map(i => i.sets).join(','), 'vs', full.items.map(i => i.sets).join(','));
assert.ok(short.est <= 22 && short.items.some(i => i.role === 'main'));
assert.ok(rec.items.every((i, k) => i.sets <= full.items[k].sets) && !rec.finisher);
// readiness
assert.equal(E.readiness({ sleep: 5, soreness: 4, energy: 1, pain: false }).level, 'low');
assert.equal(E.readiness({ sleep: 9, soreness: 1, energy: 4, pain: false }).level, 'good');
console.log('ALL ENGINE TESTS PASSED');
// --- new features ---
{
  const S5 = E.initialState(prof());
  for (const p of ['power', 'hams', 'rotate']) assert.ok(S5.paths[p], 'new path ' + p);
  // migration of an older save without the new paths
  delete S5.paths.power; delete S5.paths.hams; E.migrate(S5); assert.ok(S5.paths.power && S5.paths.hams);
  // supersets are adjacent in time mode
  const t = E.buildSession(S5, 'time', { minutes: 30 });
  t.items.forEach((it, k) => { if (it.pair) { const j = t.items.findIndex(x => x.path === it.pair && x.pair === it.path); assert.ok(Math.abs(j - k) === 1, 'pair adjacent'); } });
  console.log('time30:', t.items.map(i => i.id + (i.pair ? '*' : '')).join(','), t.est + 'min');
  // recovery removes jumping
  const r = E.buildSession(S5, 'recovery'); assert.ok(!r.items.some(i => EX[i.id].impact));
  // L/R imbalance shows up in the weekly report
  const S6 = E.initialState(prof()); const s = E.buildSession(S6, 'full', { template: E.templates(S6.profile)[1] });
  const uni = s.items.find(i => EX[i.id].uni); assert.ok(uni, 'session has a unilateral exercise');
  for (let k = 0; k < 3; k++) uni.log.push({ v: 6, l: 6, r: 9 });
  S6.sessions.push({ ...s, week: 1, mode: 'full' });
  const rep = E.weekReport(S6, 1); assert.ok(rep.priorities.some(p => p.startsWith('Left/right gap')), 'imbalance flagged'); console.log(rep.priorities.find(p => p.startsWith('Left/right')));
  // next block keeps levels
  const S7 = E.initialState(prof()); S7.paths.push.idx = 3; S7.sessions.push({ ...s, week: 6, mode: 'full', items: [] }); E.migrate(S7);
  E.nextBlock(S7); assert.equal(S7.block, 2); assert.equal(S7.paths.push.idx, 3); assert.equal(S7.sessions.length, 0); assert.equal(S7.pastSessions.length, 1);
  console.log('NEW FEATURE TESTS PASSED');
}

// ---- ladder v2, stricter levelling, block difficulty, focus ----
{
  // v1 save on decline push-up (old idx 2) and wall handstand (old idx 2) carries over by exercise
  const V = E.initialState(prof()); delete V.ladderV; V.paths.push.idx = 2; V.paths.vpush.idx = 2; V.paths.core.idx = 1;
  E.migrate(V);
  assert.equal(E.currentEx(V, 'push'), 'decline_pu'); assert.equal(E.currentEx(V, 'vpush'), 'wall_hs'); assert.equal(E.currentEx(V, 'core'), 'hollow'); assert.equal(V.ladderV, 3);
  E.migrate(V); assert.equal(E.currentEx(V, 'push'), 'decline_pu', 'migration runs once');
  // conservative placement: 28 push-ups starts on tempo push-ups, not decline
  assert.equal(E.currentEx(E.initialState(prof()), 'push'), 'tempo_pu');
  // wall handstand push-ups only at the very top of the overhead ladder, after the long wall handstand hold
  assert.deepEqual(ladderFor('vpush').slice(-2), ['wall_hs_long', 'wall_hspu']);
  for (const p of Object.keys(E.initialState(prof()).paths)) if (p !== 'vpush') assert.ok(!ladderFor(p).some(id => /hspu/.test(id)));
  // ladder v3: a saved v2 program keeps each person on the same exercise; one that left its ladder keeps its position
  { const W = E.initialState(prof()); W.ladderV = 2;
    W.paths.power.idx = 1; W.paths.rotate.idx = 1; W.paths.vpush.idx = 4;     // v2: jump_cont, bird_dog_hold, wall_hs_long
    E.migrate(W);
    assert.equal(E.currentEx(W, 'power'), 'jump_cont'); assert.equal(E.currentEx(W, 'rotate'), 'bear_hold'); assert.equal(E.currentEx(W, 'vpush'), 'wall_hs_long');
    assert.equal(W.ladderV, 3); assert.ok(W.ex.wall_hspu && W.ex.shoulder_tap && W.ex.tuck_jump, 'new levels get targets'); }
  // three sessions at the top of the range to level up
  const L = E.initialState(prof()); L._dayOffset = 8; L.paths.push.calibrated = true;
  const id = E.currentEx(L, 'push'), hi = E.range(L, id)[1]; L.ex[id].target = hi;
  const top = () => E.decide(L, { id, path: 'push', target: hi, log: [{ v: hi }, { v: hi }, { v: hi }], effort: 2, tech: 4 });
  assert.equal(top().kind, 'ready'); assert.equal(top().kind, 'ready'); assert.equal(top().kind, 'levelup');
  assert.equal(E.currentEx(L, 'push'), 'close_pu'); assert.equal(L.ex.close_pu.target, EX.close_pu.r[0], 'new level starts at the bottom');
  // a miss in between resets the count
  const M = E.initialState(prof()); M._dayOffset = 8; M.paths.push.calibrated = true; const mid = E.currentEx(M, 'push'), mhi = E.range(M, mid)[1];
  E.decide(M, { id: mid, path: 'push', target: mhi, log: [{ v: mhi }, { v: mhi }], effort: 2, tech: 4 });
  E.decide(M, { id: mid, path: 'push', target: mhi, log: [{ v: mhi }, { v: 2 }], effort: 1, tech: 4 });
  assert.equal(M.paths.push.ready, 0);
  // each block raises the bar
  const B = E.initialState(prof()); const r1 = E.range(B, 'pushup')[1]; B.block = 3; assert.equal(E.range(B, 'pushup')[1], r1 + 4); assert.equal(E.range(B, 'hollow')[1], EX.hollow.r[1] + 10);
  B.block = 9; assert.equal(E.range(B, 'pushup')[1], r1 + 6, 'capped');
  // review set never lowers a target you were already hitting
  const R = E.initialState(prof()); R._dayOffset = 36; const rid = E.currentEx(R, 'push'); R.ex[rid].target = 14;
  const dr = E.decide(R, { id: rid, path: 'push', target: 14, calib: true, calibKind: 'review', log: [{ v: 15, calib: true }], effort: 2, tech: 4 });
  assert.ok(R.ex[rid].target >= 14, dr.text);
  // focus adds a set to its movements
  const F = E.initialState({ ...prof(), focus: 'push' }); F._dayOffset = 8; const G = E.initialState(prof()); G._dayOffset = 8;
  const fs = E.buildSession(F, 'full').items.find(i => i.path === 'push'), gs = E.buildSession(G, 'full').items.find(i => i.path === 'push');
  assert.equal(fs.sets, gs.sets + 1); assert.ok(fs.focus);
  E.nextBlock(G, 'legs'); assert.equal(G.profile.focus, 'legs');
  console.log('LADDER V2 / STRICT PROGRESSION TESTS PASSED');
}
