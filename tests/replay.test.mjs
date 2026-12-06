// 3D replay motion pipeline on real people (PushUpBench / RepCount poses, CC BY 4.0): the recorded 3D pose is
// turned into a clean, grounded skeleton. Checks it stays whole, sits on the floor, keeps planted feet/hands
// still, and finds every counted rep with a sensible bottom.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { RepCounter, profileFor } from '../js/repcount.js';
import { ReplayRecorder, buildReplay, poseAt, syncTime, NJ, JRAD, J_INDEX as I } from '../js/replay-data.js';

const F = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/real/pushupbench-poses.json.gz', import.meta.url))));
const K = F.keep, full = pts => { const a = Array.from({ length: 33 }, () => null); K.forEach((i, k) => { a[i] = pts[k]; }); return a; };

// record a clip the way the camera screen does: frames into the recorder, counter events as marks
export function recordClip(clip) {
  const ex = clip.ex, rc = new RepCounter(profileFor(ex), { aspect: clip.aspect, exId: ex }), rr = new ReplayRecorder({ exId: ex, name: ex });
  for (const fr of clip.frames) {
    if (fr.length === 1) { rc.update(null, fr[0]); rr.frame(fr[0], null, null); continue; }
    const lm = full(fr[1]).map(p => p ? { x: p[0], y: p[1], visibility: p[2] } : null), w = full(fr[2]).map(p => p ? { x: p[0], y: p[1], z: p[2] } : null);
    const lmF = lm.map(p => p || { x: 0, y: 0, visibility: 0 }), wF = w.map(p => p || { x: 0, y: 0, z: 0 });
    const out = rc.update(lmF, fr[0], wF);
    // the recorder gets the real 33-slot arrays; joints the fixture lacks are NaN (like a sparse trace)
    rr.frame(fr[0], lmF, w.map(p => p || { x: NaN, y: NaN, z: NaN }), 0, clip.aspect);
    if (out.event === 'rep') rr.mark(fr[0], 'rep', { cue: out.cue || '', n: rc.reps });
    else if (out.event === 'partial' || out.event === 'wrong') rr.mark(fr[0], out.event, { cue: out.cue || '' });
  }
  return { rr, reps: rc.reps };
}

const sd = a => { const m = a.reduce((t, x) => t + x, 0) / a.length; return Math.sqrt(a.reduce((t, x) => t + (x - m) ** 2, 0) / a.length); };
let clips = 0;
for (const [name, clip] of Object.entries(F.clips)) {
  if (clip.ex.startsWith('HOLD:')) continue;
  const { rr, reps } = recordClip(clip), R = buildReplay(rr.raw());
  assert.ok(R, `${name}: builds`);
  clips++;
  // whole: no NaN anywhere
  assert.ok(R.J.every(Number.isFinite), `${name}: no NaN joints`);
  // bones keep their length through the set
  const out = new Float32Array(NJ * 3), P = k => [out[k * 3], out[k * 3 + 1], out[k * 3 + 2]], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const shin = [], low = [], toeX = [];
  for (let t = R.t0; t <= R.t1; t += 100) {
    poseAt(R, t, out);
    shin.push(d(P(I.lknee), P(I.lank)));
    let m = 1e9; for (let k = 0; k < NJ; k++) m = Math.min(m, out[k * 3 + 1] - JRAD[k]); low.push(m);
    toeX.push(P(I.ltoe));
  }
  assert.ok(sd(shin) < 0.005, `${name}: shin length constant (sd ${sd(shin).toFixed(4)})`);
  // on the floor: the lowest joint centre sits a few centimetres above it, never far below or floating
  const lowM = low.slice().sort((a, b) => a - b)[low.length >> 1];
  assert.ok(Math.abs(lowM) < 0.02, `${name}: grounded (median lowest body surface ${lowM.toFixed(3)} m)`);
  // reps: every counted rep is in the replay, in order, bottom inside its window
  const counted = R.reps.filter(r => r.type === 'rep');
  assert.equal(counted.length, reps, `${name}: all ${reps} counted reps in the replay`);
  for (const r of R.reps) assert.ok(r.t0 <= r.tb && r.tb <= r.t1 && r.t1 - r.t0 < 9000, `${name}: rep ${r.i} window`);
  if (reps) assert.ok(R.best, `${name}: has a best rep`);
  // syncing a rep onto the best one keeps the bottoms together
  if (R.best && counted.length > 1) { const a = counted[0], b = R.reps[R.best - 1]; assert.ok(Math.abs(syncTime(a, b, a.tb) - b.tb) < 1, 'bottoms line up'); }
  // standing exercises: planted feet stay put (root motion), within a few centimetres
  if (['squat', 'rev_lunge'].includes(clip.ex)) {
    const xs = toeX.map(p => Math.hypot(p[0], p[2]));
    console.log(`  ${name.slice(0, 34).padEnd(34)} toe drift sd ${(sd(xs) * 100).toFixed(1)} cm`);
    if (clip.ex === 'squat') assert.ok(sd(xs) < 0.06, `${name}: planted feet stay put (${(sd(xs) * 100).toFixed(1)} cm)`);
  }
  console.log(`${name.slice(0, 40).padEnd(40)} reps ${String(counted.length).padStart(2)} best ${R.best} tilt ${R.tilt}° floor ${(lowM * 100).toFixed(1)} cm ${R.reps.slice(0, 3).map(r => `${r.deep ?? '-'}°/${r.rom ?? r.rise}`).join(' ')}`);
}
assert.ok(clips >= 10, 'ran the real clips');
console.log('replay: ok');

// Live recordings carry all 33 points (head, hands, heels and toes): that path too, on a clip with the extra
// points filled in around the tracked ones, plus timing on the longest set.
{
  const [name, clip] = Object.entries(F.clips).find(([n]) => n.includes('9d5ebd38'));
  const rr = new ReplayRecorder({ exId: clip.ex });
  for (const fr of clip.frames) {
    if (fr.length === 1) { rr.frame(fr[0], null, null); continue; }
    const lm = full(fr[1]).map(p => p ? { x: p[0], y: p[1], visibility: p[2] } : null), w = full(fr[2]).map(p => p ? { x: p[0], y: p[1], z: p[2] } : null);
    const near = (i, dx, dy) => ({ x: w[i].x + dx, y: w[i].y + dy, z: w[i].z });
    for (const [k, i, dx, dy] of [[0, 11, 0.05, -0.2], [7, 11, 0, -0.18], [8, 12, 0, -0.18], [17, 15, 0.05, 0.03], [19, 15, 0.08, 0.02], [18, 16, 0.05, 0.03], [20, 16, 0.08, 0.02], [29, 27, -0.04, 0.05], [30, 28, -0.04, 0.05], [31, 27, 0.13, 0.06], [32, 28, 0.13, 0.06]]) w[k] = near(i, dx, dy);
    rr.frame(fr[0], lm.map(p => p || { x: 0.5, y: 0.5, visibility: 0.5 }), w.map(p => p || { x: 0, y: 0, z: 0 }), 0, clip.aspect);
  }
  const t0 = performance.now(), R = buildReplay(rr.raw()), ms = performance.now() - t0;
  assert.ok(R && R.full, 'full 33-point path used');
  assert.ok(R.J.every(Number.isFinite), 'full path: no NaN');
  console.log(`full 33-point build: ${R.n} frames in ${Math.round(ms)} ms`);
  assert.ok(ms < 3000, 'builds quickly');
}
