// Guided warm-up: the move-by-move timeline, the body's warmth, and what the coach says (all from recordings).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../js/warmup.js';
import { MOBILITY } from '../js/exercises.js';
const idx = JSON.parse(fs.readFileSync(new URL('../assets/voice/coach/index.json', import.meta.url))).map;
const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const split = t => t.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
assert.deepEqual(W.parseTarget('45 s'), { kind: 'time', secs: 45 });
assert.deepEqual(W.parseTarget('5 reps'), { kind: 'reps', reps: 5, sides: 1 });
assert.deepEqual(W.parseTarget('3 per side'), { kind: 'reps', reps: 3, sides: 2 });
for (const wk of [1, 3, 5]) {
  const F = W.buildFlow(wk);
  assert.equal(F.steps.length, MOBILITY[wk].list.length);
  for (const s of F.steps) assert.ok(W.MOVES[s.img], `${s.img}: has warm-up details`);
  assert.ok(F.total > 200 && F.total < 420, `week ${wk}: ${Math.round(F.total)} s, a 4-7 minute warm-up`);
  // timeline: intro, then lead-in and move for each, then done, then over
  assert.equal(W.flowAt(F, 1).phase, 'intro');
  for (const s of F.steps) {
    assert.equal(W.flowAt(F, s.lead0 + 0.1).phase, 'lead'); assert.equal(W.flowAt(F, s.lead0 + 0.1).i, s.i);
    const m = W.flowAt(F, s.t0 + 0.1); assert.equal(m.phase, 'move'); assert.equal(m.i, s.i);
    if (s.kind === 'reps') { assert.equal(m.rep, 1); const e = W.flowAt(F, s.t1 - 0.01); assert.equal(e.rep, s.reps); assert.equal(e.side, s.sides - 1); }
    assert.equal(W.nextStart(F, s.lead0 + 1), s.i + 1 < F.steps.length ? F.steps[s.i + 1].lead0 : F.total);
  }
  assert.equal(W.flowAt(F, F.total + 0.5).phase, 'done'); assert.equal(W.flowAt(F, F.end + 0.1).phase, 'over');
  // warmth: starts cold, never cools, every part warm at the finish; each move warms what it works
  let prev = -1, H = new Float32Array(W.NB);
  for (let t = 0; t <= F.end; t += 2) { const r = W.readiness(W.heatAt(F, t, H)); assert.ok(r >= prev, 'warmth only rises'); prev = r; }
  assert.equal(W.readiness(W.heatAt(F, 0)), 0); assert.equal(W.readiness(W.heatAt(F, F.end)), 100);
  for (const s of F.steps) {
    const a = W.heatAt(F, s.t0), b = W.heatAt(F, s.t1), top = s.w.indexOf(Math.max(...s.w));
    assert.ok(b[top] >= Math.min(1, a[top] + 0.3) - 1e-6, `${s.name}: warms what it works (or it's already fully warm)`);
  }
  // every line is in the recorded coach voice (move names are said only once they're recorded)
  const ev = W.events(F, () => '');
  for (const e of ev) if (e.say) for (const x of split(e.say)) assert.ok(idx[norm(x)], `recorded: "${x}"`);
  assert.ok(ev.every((e, k) => !k || e.t >= ev[k - 1].t), 'in time order');
}
console.log('WARM-UP TESTS PASSED');
