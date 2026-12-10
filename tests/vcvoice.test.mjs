// Every voice-control answer must be in the recorded coach voice (coach + coach-vc packs), sentence by sentence;
// otherwise the answer switches to the phone's own voice partway through.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as L from '../js/lines.js';
import { EX } from '../js/exercises.js';
const root = new URL('../', import.meta.url).pathname;
const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const map = { ...JSON.parse(fs.readFileSync(root + 'assets/voice/coach/index.json')).map, ...JSON.parse(fs.readFileSync(root + 'assets/voice/coach-vc/index.json')).map };
const split = t => t.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
const missing = new Set();
const check = t => { for (const s of split(t)) if (!map[norm(s)]) missing.add(s); };
// 1. every fixed answer written in the code (voiceCommand in app.js, voice control's own replies)
const src = fs.readFileSync(root + 'js/app.js', 'utf8'), vc = fs.readFileSync(root + 'js/voicectl.js', 'utf8');
const a = src.indexOf('async function voiceCommand'), b = src.indexOf('// ---------------- Player', a);
const body = src.slice(a, b);
for (const m of body.matchAll(/(?:say|ask): '([^']+)'/g)) check(m[1].replace(/\\'/g, "'"));
for (const m of body.matchAll(/\? '([^']+)' : '([^']+)'/g)) { check(m[1]); check(m[2]); }
for (const m of body.matchAll(/\[('[^\]]+')\]\[Math/g)) for (const x of m[1].matchAll(/'([^']+)'/g)) check(x[1]);   // random picks
for (const m of vc.matchAll(/say\('([^']+)'\)/g)) check(m[1]);
// 2. every generated answer, for every exercise and value
for (const id of Object.keys(EX)) {
  check(L.explain(id)); check(L.muscles(id)); check(L.name(id));
  for (let s = 1; s <= 6; s++) for (const t of [1, 5, 8, 10, 12, 15, 20, 30, 45, 60, 90]) check(L.plan(id, s, t));
  for (let n = 1; n <= 99; n++) check(L.target(id, n));
}
for (let k = 1; k <= 8; k++) { check(L.setsDone(k)); for (let n = k; n <= 8; n++) check(L.setOf(k, n)); }
for (let n = 0; n <= 99; n++) { check(L.num(n)); check(L.soFar(n)); check(L.eachSide(n)); check(L.stopWith(Math.min(n, 6))); }
for (let n = 0; n <= 600; n++) check(L.secs(n) + ' Added.');
for (let n = 0; n <= 150; n++) { check(L.aboutMins(n)); check(L.minsToGo(n)); }
for (let n = 0; n <= 15; n++) { check(L.exToGo(n)); check(L.setsToGo(n)); check(L.exToday(n)); }
for (let n = 0; n <= 100; n++) { check('Your rank. ' + L.pctTo(n)); check(L.pctThrough(n)); }
for (let n = 1; n <= 6; n++) check(L.weekOf(n) + ' ' + L.sessionName(L.PHASE_NAMES[n - 1]));
L.SESSION_NAMES.forEach(n => check('Today’s session. ' + L.sessionName(n))); L.RANK_SAY.forEach(n => check(n + '.'));
assert.deepEqual([...missing], [], 'answers not in the coach voice: ' + [...missing].slice(0, 12).join(' | '));
console.log('VOICE-CONTROL ANSWERS: ALL IN THE COACH VOICE');
