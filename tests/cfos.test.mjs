// CrossFitOS demonstrations: every mapped picture/clip exists, only movements that match Lever's are mapped, and the
// unmatched ones keep their RepDB illustration.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CFOS } from '../js/cfos-map.js';
import { EX, MOBILITY, COOLDOWN } from '../js/exercises.js';
const root = new URL('../', import.meta.url).pathname;
const used = new Set([...Object.values(EX).map(e => e.img), ...Object.values(MOBILITY).flatMap(w => w.list.map(l => l[0])), ...COOLDOWN.map(c => c[0])]);
for (const [img, c] of Object.entries(CFOS)) {
  assert.ok(used.has(img), `${img}: a picture Lever shows`);
  for (const f of ['start.webp', ...(c.peak ? ['peak.webp'] : []), ...(c.clip ? ['clip.mp4'] : [])]) assert.ok(fs.existsSync(`${root}assets/cfos/${c.id}/${f}`), `${c.id}/${f} exists`);
}
// different movements under a similar name stay on the illustration (checked frame by frame)
for (const img of ['plank', 'side-plank', 'side-plank-leg-lift', 'side-plank-leg-lift-hold', 'crow-pose', 'handstand-hold', 'burpees', 'planche-lean-floor'])
  assert.equal(CFOS[img], undefined, `${img} is not mapped`);
assert.equal(CFOS['bench-bulgarian-split-stretch'].id, 'bulgarian-split-squat', 'Bulgarian split squat shows the squat, not the stretch');
const license = fs.readFileSync(`${root}assets/cfos/LICENSE.md`, 'utf8'); assert.match(license, /CC BY-SA 4\.0/);
const app = fs.readFileSync(`${root}js/app.js`, 'utf8'); assert.match(app, /CrossFitOS/, 'credited in the app');
console.log(`CROSSFITOS TESTS PASSED (${Object.keys(CFOS).length} pictures, ${Object.values(EX).filter(e => CFOS[e.img]).length} of ${Object.keys(EX).length} exercises)`);
