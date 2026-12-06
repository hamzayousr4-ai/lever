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
  assert.ok(sd(shin) < 0.02, `${name}: shin length steady (sd ${sd(shin).toFixed(4)})`);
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
    if (clip.ex === 'squat' && !name.includes('drop')) assert.ok(sd(xs) < 0.06, `${name}: planted feet stay put (${(sd(xs) * 100).toFixed(1)} cm)`);
  }
  console.log(`${name.slice(0, 40).padEnd(40)} reps ${String(counted.length).padStart(2)} best ${R.best} tilt ${R.tilt}° floor ${(lowM * 100).toFixed(1)} cm ${R.reps.slice(0, 3).map(r => `${r.deep ?? '-'}°/${r.rom ?? r.dip}`).join(' ')}`);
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

// Tracker glitches: left/right limb swaps (common side-on) and wild one-off poses. The replay must undo or drop
// them, so the figure doesn't jerk: compared with the clean recording, joints stay within a few centimetres and
// never jump more than the clean figure does.
{
  for (const key of ['87fe2aa4_0514_squat', '36f0d07e', '9d5ebd38']) {
    const clip = Object.entries(F.clips).find(([n]) => n.includes(key))[1];
    const build = glitch => {
      const rr = new ReplayRecorder({ exId: clip.ex }); let k = 0;
      for (const fr of clip.frames) {
        if (fr.length === 1) { rr.frame(fr[0], null, null); continue; }
        k++;
        let lm = full(fr[1]).map(p => p ? { x: p[0], y: p[1], visibility: p[2] } : { x: 0, y: 0, visibility: 0 }), w = full(fr[2]).map(p => p ? { x: p[0], y: p[1], z: p[2] } : { x: NaN, y: NaN, z: NaN });
        if (glitch && k % 37 < 3) for (const [a, b] of [[23, 24], [25, 26], [27, 28]]) { [w[a], w[b]] = [w[b], w[a]]; [lm[a], lm[b]] = [lm[b], lm[a]]; }   // legs swapped for 3 frames
        if (glitch && k % 37 < 3 && k % 74 >= 37) for (const [a, b] of [[11, 12], [13, 14], [15, 16]]) { [w[a], w[b]] = [w[b], w[a]]; [lm[a], lm[b]] = [lm[b], lm[a]]; } // arms too, sometimes
        if (glitch && k % 53 === 20) w = w.map(p => ({ x: p.x + (Math.random() - 0.5) * 0.8, y: p.y + (Math.random() - 0.5) * 0.8, z: p.z + (Math.random() - 0.5) * 0.8 })); // a wild pose
        rr.frame(fr[0], lm, w, 0, clip.aspect);
      }
      return buildReplay(rr.raw());
    };
    const A = build(false), B = build(true), a = new Float32Array(NJ * 3), b = new Float32Array(NJ * 3), pa = new Float32Array(NJ * 3), pb = new Float32Array(NJ * 3);
    let diff = 0, cnt = 0, jumpA = 0, jumpB = 0;
    for (let t = A.t0 + 500; t <= A.t1 - 500; t += 66) {
      poseAt(A, t, a); poseAt(B, t, b);
      const rel = (P, k) => [P[k * 3] - P[I.pelvis * 3], P[k * 3 + 1], P[k * 3 + 2] - P[I.pelvis * 3 + 2]];
      for (let k = 0; k < NJ; k++) { const u = rel(a, k), v = rel(b, k); diff += Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); cnt++; }
      if (t > A.t0 + 500) for (let k = 0; k < NJ; k++) { jumpA = Math.max(jumpA, Math.hypot(a[k * 3] - pa[k * 3], a[k * 3 + 1] - pa[k * 3 + 1], a[k * 3 + 2] - pa[k * 3 + 2])); jumpB = Math.max(jumpB, Math.hypot(b[k * 3] - pb[k * 3], b[k * 3 + 1] - pb[k * 3 + 1], b[k * 3 + 2] - pb[k * 3 + 2])); }
      pa.set(a); pb.set(b);
    }
    console.log(`glitches ${key.padEnd(20)} undone swaps ${B.swaps}, dropped ${B.dropped}; mean diff ${(diff / cnt * 100).toFixed(1)} cm; biggest frame-to-frame move clean ${(jumpA * 100).toFixed(0)} cm, glitched ${(jumpB * 100).toFixed(0)} cm`);
    assert.ok(diff / cnt < 0.04, `${key}: glitched recording replays like the clean one`);
    assert.ok(jumpB < jumpA * 1.5 + 0.03, `${key}: no jerks from glitches`);
  }
}

// Holds: replayed from getting into position to the end, with the body line as the angle shown
{
  const [name, clip] = Object.entries(F.clips).find(([, c]) => c.ex.startsWith('HOLD:'));
  const rr = new ReplayRecorder({ exId: clip.ex.slice(5) }), fs = [];
  for (const fr of clip.frames) {
    if (fr.length === 1) { rr.frame(fr[0], null, null); continue; }
    fs.push(fr[0]);
    rr.frame(fr[0], full(fr[1]).map(p => p ? { x: p[0], y: p[1], visibility: p[2] } : { x: 0, y: 0, visibility: 0 }), full(fr[2]).map(p => p ? { x: p[0], y: p[1], z: p[2] } : { x: NaN, y: NaN, z: NaN }), 0, clip.aspect);
  }
  rr.mark(fs[5], 'in'); rr.mark(fs[fs.length - 3], 'end'); rr.hold = { seconds: 30, breaks: 0 };
  const R = buildReplay(rr.raw());
  assert.ok(R && R.hold && R.span && R.reps.length === 0, 'hold replay built');
  assert.ok(R.J.every(Number.isFinite), 'hold: no NaN');
  assert.ok(R.hold.line > 120 && R.hold.line <= 180, `hold: body line ${R.hold.line}°`);
  console.log(`hold ${name.slice(0, 30)}: body line ${R.hold.line}°`);
}

// One side at a time (lunges, single-leg bridges): rep numbers start again on the second side, like the counter
{
  const [, clip] = Object.entries(F.clips).find(([n]) => n.includes('0514_squat'));
  const { rr } = recordClip(clip);
  const reps = rr.marks.filter(m => m.type === 'rep'), half = Math.floor(reps.length / 2), sw = (reps[half - 1].t + reps[half].t) / 2;
  rr.marks = rr.marks.map(m => ({ ...m, side: m.t < sw ? 'left' : 'right' })).concat([{ t: sw, type: 'side', side: 'right' }]).sort((a, b) => a.t - b.t);
  const R = buildReplay(rr.raw()), right = R.reps.filter(r => r.side === 'right' && r.type === 'rep');
  assert.equal(right[0].k, 1, 'second side starts at rep 1');
  assert.equal(R.reps.filter(r => r.side === 'left' && r.type === 'rep').at(-1).k, half, 'first side counts its own reps');
  console.log(`one side at a time: left ${half} reps, right ${right.length} reps, numbered per side`);
}
