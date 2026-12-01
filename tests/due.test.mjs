import assert from 'node:assert/strict';
import { isDue, localParts } from '../netlify/lib/due.mjs';
// 2026-12-02 is a Wednesday. 16:30 in Melbourne (UTC+11) = 05:30 UTC
const sub = { days: [1, 3, 5], time: '16:30', tz: 'Australia/Melbourne' };
assert.equal(localParts(new Date('2026-12-02T05:30:00Z'), 'Australia/Melbourne').dow, 3);
assert.equal(isDue(sub, new Date('2026-12-02T05:30:00Z')), true, 'on time');
assert.equal(isDue(sub, new Date('2026-12-02T05:44:00Z')), true, 'within window');
assert.equal(isDue(sub, new Date('2026-12-02T05:46:00Z')), false, 'after window');
assert.equal(isDue(sub, new Date('2026-12-02T05:29:00Z')), false, 'before');
assert.equal(isDue({ ...sub, lastSent: '2026-12-02' }, new Date('2026-12-02T05:31:00Z')), false, 'already sent today');
assert.equal(isDue(sub, new Date('2026-12-03T05:30:00Z')), false, 'Thursday is a rest day');
console.log('DUE TESTS PASSED');
