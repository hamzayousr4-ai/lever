// "Lever" wake word in JS matches the trained model (Heed, Python) score for score, and runs fast.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WakeDetector } from '../js/wake.js';
const root = new URL('../', import.meta.url).pathname;
const M = JSON.parse(fs.readFileSync(root + 'assets/voicectl/wake-lever.json'));
const exp = JSON.parse(fs.readFileSync(root + 'tests/fixtures/wake/expected.json'));
const wav = f => { const b = fs.readFileSync(f); let o = 12; while (o < b.length) { const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4); if (id === 'data') { const n = sz / 2, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = b.readInt16LE(o + 8 + i * 2) / 32768; return x; } o += 8 + sz; } };
let steps = 0; const t0 = performance.now(), fired = {};
for (const [f, probs] of Object.entries(exp)) {
  const a = wav(root + 'tests/fixtures/wake/' + f), d = new WakeDetector(M); let k = 0; fired[f] = false;
  for (let s = 0; s + 1600 <= a.length; s += 1600, k++) { const r = d.push(a.slice(s, s + 1600), s / 16000); steps++; assert.ok(Math.abs(r.prob - probs[k]) < 1e-3, `${f} step ${k}: ${r.prob} vs ${probs[k]}`); fired[f] ||= r.triggered; }
}
assert.ok(fired['lever-command.wav'], '"Lever, …" wakes the first stage');
// "clever" may wake the first stage (by design it's permissive); the recogniser check is what rejects it
const ms = (performance.now() - t0) / steps;
assert.ok(ms < 40, `${ms.toFixed(1)} ms per 100 ms of audio`);
console.log(`WAKE TESTS PASSED (${ms.toFixed(1)} ms per 100 ms of audio)`);
