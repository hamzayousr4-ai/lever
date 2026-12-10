// The Train header's rank ring: progress toward the next rank, from the real rank standards (E.rank().toNext)
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
const prof = () => ({ name: 'T', age: 14, days: [1, 3, 5], minutes: 45, limits: {}, cap: { pushups: 28, pike: 'some', legs: 'bulgarian', hollow: 25, crow: false }, override: {} });
const S = E.initialState(prof());
const r0 = E.rank(S);
assert.ok(r0.toNext >= 0 && r0.toNext <= 1, 'between 0 and 1');
assert.ok(r0.nextTier, 'a new program has a next rank');
// stepping every area up raises progress, and meeting the next rank's standards moves the rank on (ring starts over)
const before = r0.toNext, tier0 = r0.tierIdx;
for (const p of Object.keys(S.paths)) S.paths[p].idx += 1;
const r1 = E.rank(S);
assert.ok(r1.tierIdx > tier0 || r1.toNext > before, `progress rises (${before} → ${r1.toNext}) or the rank moves on`);
// at the top rank there's nothing to fill toward: a full ring and no next rank
for (const p of Object.keys(S.paths)) S.paths[p].idx = 999;
const top = E.rank(S);
assert.equal(top.nextTier, null); assert.equal(top.toNext, 1); assert.equal(top.tier.name, 'Elite');
// it's derived from saved state only, so it survives a save and reload unchanged
const back = JSON.parse(JSON.stringify(S));
assert.deepEqual(E.rank(back).toNext, top.toNext);
console.log('RANK RING TESTS PASSED');
