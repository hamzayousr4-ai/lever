// Rep-counting benchmark on real videos (pose landmarks extracted with the app's own lite model).
// Reports per-condition accuracy: exact, within one rep (OBO), mean absolute error, and false reps on clips of other
// exercises. Conditions stress what goes wrong at home: speed, tracking dropouts, jitter, feet out of frame, a
// slow phone (low frame rate).
//   node tests/bench/repbench.mjs <poses.json.gz> [more.json.gz ...] [--detail]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { RepCounter, profileFor } from '../../js/repcount.js';

const files = process.argv.slice(2).filter(a => !a.startsWith('--')), detail = process.argv.includes('--detail');
const clips = [];
for (const f of files) {
  const F = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)));
  const K = F.keep || [...Array(33).keys()];
  for (const [name, c] of Object.entries(F.clips)) clips.push({ name, K, ...c });
}
// seeded random so every run is identical
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

function frames(clip) {
  const full = pts => { const a = Array(33).fill(null); clip.K.forEach((i, k) => { a[i] = pts[k]; }); return a; };
  return clip.frames.map(fr => fr.length === 1 ? { t: fr[0], lm: null, w: null } : {
    t: fr[0],
    lm: full(fr[1]).map(p => p ? { x: p[0], y: p[1], visibility: p[2] } : { x: 0, y: 0, visibility: 0 }),
    w: full(fr[2]).map(p => p ? { x: p[0], y: p[1], z: p[2] } : { x: 0, y: 0, z: 0 }),
  });
}
const FEET = [27, 28, 29, 30, 31, 32];
export const CONDITIONS = {
  clean: f => f,
  // half speed and double speed: same frames, stretched clock (double speed also halves the frames seen)
  slow: f => f.map(x => ({ ...x, t: x.t * 2 })),
  fast: f => f.filter((_, i) => i % 2 === 0).map(x => ({ ...x, t: x.t / 2 })),
  // the tracker loses the person for 0.6 s every 4 s
  dropout: f => f.map(x => (x.t % 4000) > 3400 ? { ...x, lm: null, w: null } : x),
  // landmark jitter: 1% of the frame in 2D, 2 cm in 3D
  jitter: f => f.map(x => x.lm ? { ...x, lm: x.lm.map(p => ({ ...p, x: p.x + 0.01 * gauss(), y: p.y + 0.01 * gauss() })), w: x.w.map(p => ({ x: p.x + 0.02 * gauss(), y: p.y + 0.02 * gauss(), z: p.z + 0.02 * gauss() })) } : x),
  // phone too close: feet cut off at the edge of the picture (low confidence, positions guessed)
  nofeet: f => f.map(x => x.lm ? { ...x, lm: x.lm.map((p, i) => FEET.includes(i) ? { ...p, visibility: 0.05 + 0.1 * rnd(), x: p.x + 0.05 * gauss(), y: p.y + 0.05 * gauss() } : p) } : x),
  // a slow phone: 8 frames a second
  lowfps: f => { let last = -1e9; return f.filter(x => { if (x.t - last < 120) return false; last = x.t; return true; }); },
};
export function count(clip, ex, cond = 'clean') {
  const rc = new RepCounter(profileFor(ex), { aspect: clip.aspect, exId: ex });
  for (const x of CONDITIONS[cond](frames(clip))) rc.update(x.lm, x.t, x.w);
  return rc.summary();
}
const target = c => c.ex.startsWith('NEG') || c.ex.startsWith('HOLD') ? null : c.ex;
const pos = clips.filter(target), neg = clips.filter(c => c.ex.startsWith('NEG'));
const rows = [];
for (const cond of Object.keys(CONDITIONS)) {
  const byEx = {};
  for (const c of pos) {
    const s = count(c, c.ex, cond), e = s.reps - c.truth, k = profileFor(c.ex);
    (byEx[k] = byEx[k] || []).push({ e, truth: c.truth, n: s.reps, name: c.name, why: s.why });
    if (detail && cond === 'clean') console.log(`${c.name.slice(0, 50).padEnd(50)} ${String(c.truth).padStart(3)} → ${String(s.reps).padStart(3)}  ${s.why.slice(0, 6).map(w => w.kind).join(',')}`);
  }
  // false reps: the push-up counter on sit-ups, bench press, jumping jacks; the squat counter on the same
  let fp = 0; for (const c of neg) fp += count(c, 'pushup', cond).reps + count(c, 'squat', cond).reps;
  for (const [k, r] of Object.entries(byEx)) {
    const tot = r.reduce((a, b) => a + b.truth, 0), absE = r.reduce((a, b) => a + Math.abs(b.e), 0);
    rows.push({ cond, ex: k, clips: r.length, exact: r.filter(x => x.e === 0).length, obo: r.filter(x => Math.abs(x.e) <= 1).length, mae: +(absE / r.length).toFixed(2), err: +(100 * absE / tot).toFixed(1), missed: r.reduce((a, b) => a + Math.max(0, -b.e), 0), extra: r.reduce((a, b) => a + Math.max(0, b.e), 0), fp: k === 'push' ? fp : '' });
  }
}
console.log('cond     ex      clips exact  OBO   MAE  err%  missed extra  falseReps(neg clips)');
for (const r of rows) console.log(`${r.cond.padEnd(8)} ${r.ex.padEnd(7)} ${String(r.clips).padStart(4)} ${String(r.exact).padStart(5)} ${String(r.obo).padStart(5)} ${String(r.mae).padStart(5)} ${String(r.err).padStart(5)} ${String(r.missed).padStart(6)} ${String(r.extra).padStart(5)}  ${r.fp}`);
if (process.env.BENCH_JSON) fs.writeFileSync(process.env.BENCH_JSON, JSON.stringify(rows));
