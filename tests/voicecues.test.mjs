// Every cue the camera screens and the workout player can show is also spoken, from the recorded coach voice.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CAM_LINES } from '../js/camera.js';
import { HOLDS } from '../js/holds.js';
import { VARIANTS, PROFILES, ANGLE_CUE } from '../js/repcount.js';
import * as L from '../js/lines.js';
const idx = JSON.parse(fs.readFileSync(new URL('../assets/voice/coach/index.json', import.meta.url))).map;
const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const split = t => t.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
const missing = [];
const check = t => { for (const s of split(t)) if (!idx[norm(s)]) missing.push(s); };
CAM_LINES.forEach(check);
for (const h of Object.values(HOLDS)) { check(h.cue); check(`Clock paused. ${h.cue}`); }
for (const v of Object.values(VARIANTS)) { check(L.cue(v.cue)); check('Not counted. ' + v.cue); }
check('Not counted. ' + ANGLE_CUE); check(L.cue(ANGLE_CUE));
for (const p of Object.values(PROFILES)) check(L.cue(p.cueShallow));
check(L.cue('Hips are sagging — squeeze your glutes')); check(L.cue('Hips too high — flatten out'));
['Calibrated. New working target.', 'Trial passed. Level-up confirmed at the end of the session.', 'Not yet. Stay at this level and keep building.', 'Last set removed. Log it again.', 'Round marked missed.'].forEach(check);
for (let n = 1; n <= 60; n++) check(`Calibrated. New working target. ${L.target('pushup', n)}`);
assert.deepEqual([...new Set(missing)], [], 'every cue has a recording');
// and the camera code really speaks what it shows (no silent cue paths)
const cam = fs.readFileSync(new URL('../js/camera.js', import.meta.url), 'utf8');
assert.equal((cam.match(/cueEl\.textContent = /g) || []).length, 2, 'cue text is only set through the speaking cue() helpers');
console.log('VOICE CUE TESTS PASSED');
