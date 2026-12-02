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

// ---- rank-aware messages ----
import { message, isWeeklyDue, weeklyMessage } from '../netlify/lib/due.mjs';
const R = { level: 12, pct: 40, tier: 'Beginner II', tierIdx: 1, next: 'Intermediate I', met: 2, of: 5, needs: [{ area: 'Core', ex: 'Hollow body hold' }, { area: 'Back', ex: 'Reverse tabletop hold' }], gain: 20, lastSession: '2026-11-30', weekSessions: 2, weekGain: 0.6 };
const base = { name: 'Hamza', minutes: 45, tz: 'Australia/Melbourne', days: [1, 3, 5], time: '16:30' };
const at = new Date('2026-12-02T05:30:00Z');
let m = message({ ...base, rank: R }, at);
assert.match(m.title, /Time to train, Hamza/); assert.match(m.body, /Beginner II · level 12, 40%/); assert.match(m.body, /2\/5 standards are met for Intermediate I/); assert.equal(m.icon, 'icons/rank-1.png');
m = message({ ...base, rank: { ...R, pct: 88 } }, at); assert.equal(m.title, 'Level 13 is one session away');
m = message({ ...base, rank: { ...R, met: 4, needs: [{ area: 'Core', ex: 'Hollow body hold' }] } }, at); assert.equal(m.title, 'One standard from Intermediate I'); assert.match(m.body, /core is left: Hollow body hold/); assert.equal(m.url, './#progress/rank');
m = message({ ...base, rank: { ...R, lastSession: '2026-11-26' } }, at); assert.equal(m.title, "Your bar hasn't moved in 6 days");
m = message(base, at); assert.equal(m.title, 'Time to train', 'no rank snapshot: plain reminder');
// weekly report: Sunday 2026-12-06 at 16:30 Melbourne = 05:30 UTC
assert.equal(isWeeklyDue({ ...base, rank: R }, new Date('2026-12-06T05:35:00Z')), true);
assert.equal(isWeeklyDue({ ...base, rank: R, weeklySent: '2026-12-06' }, new Date('2026-12-06T05:35:00Z')), false, 'once a week');
assert.equal(isWeeklyDue({ ...base, rank: R }, new Date('2026-12-05T05:35:00Z')), false, 'only Sunday');
assert.equal(isWeeklyDue({ ...base, days: [0, 3], rank: R }, new Date('2026-12-06T07:05:00Z')), true, 'trains Sunday: report at 6 pm instead');
let w = weeklyMessage({ ...base, rank: R }); assert.equal(w.title, 'Week done: +0.6 levels'); assert.match(w.body, /2 sessions · Beginner II, level 12 \(40%\) · 2\/5 standards met for Intermediate I/);
w = weeklyMessage({ ...base, rank: { ...R, weekSessions: 0 } }); assert.match(w.body, /No sessions this week/);
console.log('RANK NOTIFICATION TESTS PASSED');
