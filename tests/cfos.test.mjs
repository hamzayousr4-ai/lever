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
  for (const f of ['start.webp', ...(c.peak ? ['peak.webp'] : []), ...(c.clip ? ['clip.webp'] : [])]) assert.ok(fs.existsSync(`${root}assets/cfos/${c.id}/${f}`), `${c.id}/${f} exists`);
}
// different movements under a similar name stay on the illustration (checked frame by frame)
for (const img of ['plank', 'side-plank', 'side-plank-leg-lift', 'side-plank-leg-lift-hold', 'crow-pose', 'handstand-hold', 'burpees', 'planche-lean-floor'])
  assert.equal(CFOS[img], undefined, `${img} is not mapped`);
assert.equal(CFOS['bench-bulgarian-split-stretch'].id, 'bulgarian-split-squat', 'Bulgarian split squat shows the squat, not the stretch');
// the demos are transparent cut-outs, square, and the clip is an animated image that loops
const webp = f => fs.readFileSync(f), u32 = (b, o) => b.readUInt32LE(o), u24 = (b, o) => b[o] | b[o + 1] << 8 | b[o + 2] << 16;
for (const c of new Map(Object.values(CFOS).map(c => [c.id, c])).values()) {
  for (const f of ['start.webp', ...(c.peak ? ['peak.webp'] : []), ...(c.clip ? ['clip.webp'] : [])]) {
    const b = webp(`${root}assets/cfos/${c.id}/${f}`);
    assert.equal(b.toString('ascii', 0, 4) + b.toString('ascii', 8, 12), 'RIFFWEBP', `${c.id}/${f} is WebP`);
    assert.equal(b.toString('ascii', 12, 16), 'VP8X', `${c.id}/${f} has the extended header (transparency)`);
    assert.ok(b[20] & 0x10, `${c.id}/${f} has an alpha channel`);
    assert.equal(u24(b, 24) + 1, 600, `${c.id}/${f} is 600 wide`); assert.equal(u24(b, 27) + 1, 600, `${c.id}/${f} is 600 tall (square, never squashed)`);
    if (f === 'clip.webp') { assert.ok(b[20] & 0x02, `${c.id}/clip.webp is animated`); assert.ok(b.includes('ANMF'), `${c.id}/clip.webp has frames`); }
  }
  assert.ok(!fs.existsSync(`${root}assets/cfos/${c.id}/clip.mp4`), `${c.id}: the old opaque clip is gone`);
}
// tempo clips: rendered at 30 fps with the tempo built into the motion (scripts/cfos-smooth.py --tempo): the loop
// lasts down + pause + up seconds, and the figure slows into the pause and picks up out of it (checked by motion
// measurement when the clips are made), instead of one frame held for the pause
const { TEMPO_CLIPS } = await import('../js/cfos-tempo.js');
assert.ok(TEMPO_CLIPS.has('push-up 3-1-1'), 'tempo push-up has its paused clip');
for (const k of TEMPO_CLIPS) {
  const [id, t] = k.split(' '), b = fs.readFileSync(`${root}assets/cfos/${id}/clip-${t}.webp`), d = [];
  for (let i = 12; i < b.length; ) { const n = b.readUInt32LE(i + 4); if (b.toString('ascii', i, i + 4) === 'ANMF') d.push(b[i + 20] | b[i + 21] << 8 | b[i + 22] << 16); i += 8 + n + (n & 1); }
  const [, hold] = t.split('-').map(Number);
  const sum = t.split('-').map(Number).reduce((x, y) => x + y, 0) * 1000, tot = d.reduce((x, y) => x + y, 0);
  assert.ok(Math.abs(tot - sum) <= sum * 0.05, `${k}: the loop lasts the tempo (${tot} ms vs ${sum} ms)`);
  // 30 fps; identical frames at the stillest point of the pause are stored once with their combined time
  assert.ok(d.every(x => x % 33 === 0 && x <= Math.max(33, hold * 1000)), `${k}: plays at 30 frames a second`);
  assert.ok(d.length > 40 && tot / 33 >= 140, `${k}: rendered at 30 fps (${d.length} distinct frames), not the 40-frame source`);
}
const license = fs.readFileSync(`${root}assets/cfos/LICENSE.md`, 'utf8'); assert.match(license, /CC BY-SA 4\.0/);
const app = fs.readFileSync(`${root}js/app.js`, 'utf8'); assert.match(app, /CrossFitOS/, 'credited in the app');
console.log(`CROSSFITOS TESTS PASSED (${Object.keys(CFOS).length} pictures, ${Object.values(EX).filter(e => CFOS[e.img]).length} of ${Object.keys(EX).length} exercises)`);
