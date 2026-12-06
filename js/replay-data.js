// Post-set 3D replay: the motion side. Pure logic (no DOM) so it can be tested on real pose data.
//
// ReplayRecorder keeps the set's 3D pose (MediaPipe "world" landmarks, metres) in memory while the camera counts.
// Nothing is saved or uploaded: the recording lives until the next camera set replaces it.
// buildReplay() turns that raw, jittery tracking into a clean, grounded skeleton that can be shown from any angle:
//   1. upright (picture rotation), y up        5. gravity: tilt the scene so the contact points sit on a level floor
//   2. gaps filled, outliers removed           6. grounding: the lowest point of the body touches the floor
//   3. zero-phase smoothing (no lag)           7. root motion: planted hands/feet stay put, the body moves over them
//   4. constant, symmetric bone lengths        8. reps: windows, bottom of each rep, joint angle, best rep
import { profileFor, PROFILES, uprightPose } from './repcount.js';

// ---------- skeleton ----------
// 22 joints the renderer draws. Index → meaning.
export const JN = ['head', 'neck', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhand', 'rhand', 'pelvis', 'lhip', 'rhip', 'lknee', 'rknee', 'lank', 'rank', 'lheel', 'rheel', 'ltoe', 'rtoe', 'nose'];
export const NJ = JN.length;
const I = Object.fromEntries(JN.map((n, i) => [n, i]));
// surface radius at each joint (metres): the lowest body surface is what touches the floor
const RAD = { head: 0.105, neck: 0.06, lsh: 0.07, rsh: 0.07, lel: 0.045, rel: 0.045, lwr: 0.032, rwr: 0.032, lhand: 0.026, rhand: 0.026, pelvis: 0.1, lhip: 0.085, rhip: 0.085, lknee: 0.055, rknee: 0.055, lank: 0.036, rank: 0.036, lheel: 0.012, rheel: 0.012, ltoe: 0.01, rtoe: 0.01, nose: 0.03 };
export const JRAD = JN.map(n => RAD[n]);
// bones, parent → child, in the order the skeleton is rebuilt from the pelvis outwards
const BONES = [['pelvis', 'lhip'], ['pelvis', 'rhip'], ['pelvis', 'neck'], ['neck', 'lsh'], ['neck', 'rsh'], ['neck', 'head'], ['head', 'nose'],
  ['lsh', 'lel'], ['lel', 'lwr'], ['lwr', 'lhand'], ['rsh', 'rel'], ['rel', 'rwr'], ['rwr', 'rhand'],
  ['lhip', 'lknee'], ['lknee', 'lank'], ['lank', 'lheel'], ['lank', 'ltoe'], ['rhip', 'rknee'], ['rknee', 'rank'], ['rank', 'rheel'], ['rank', 'rtoe']].map(([a, b]) => [I[a], I[b]]);
const PAIR = { lhip: 'rhip', lsh: 'rsh', lel: 'rel', lwr: 'rwr', lhand: 'rhand', lknee: 'rknee', lank: 'rank', lheel: 'rheel', ltoe: 'rtoe' };
// joints that can be planted on the floor and hold still (root motion)
const PLANT = ['lhand', 'rhand', 'lwr', 'rwr', 'lknee', 'rknee', 'lheel', 'rheel', 'ltoe', 'rtoe'].map(n => I[n]);

// ---------- recorder ----------
const MAXF = 9000;               // ~7 minutes at 20 frames a second (~8 MB, in memory only)
const STRIDE = 33 * 3 + 33 + 33 * 2;
const CH = 600;
export class ReplayRecorder {
  constructor({ exId, name = '' } = {}) {
    this.exId = exId; this.name = name; this.n = 0; this.t = new Float64Array(MAXF); this.rot = new Int16Array(MAXF); this.ok = new Uint8Array(MAXF);
    this.chunks = []; this.marks = []; this.full = true; this.aspect = 4 / 3;
  }
  _row(i) { const c = (i / CH) | 0; if (!this.chunks[c]) this.chunks[c] = new Float32Array(CH * STRIDE); return [this.chunks[c], (i % CH) * STRIDE]; }
  // one tracked frame: lm = 33 image points, wl = 33 world points (or null when nobody is in view)
  frame(ts, lm, wl, rot = 0, aspect) {
    if (this.n >= MAXF) return;
    if (aspect) this.aspect = aspect;
    const i = this.n++; this.t[i] = ts; this.rot[i] = rot;
    if (!lm || !wl || wl.length < 33) { this.ok[i] = 0; return; }
    this.ok[i] = 1;
    const [a, o] = this._row(i);
    for (let k = 0; k < 33; k++) {
      const w = wl[k], p = lm[k];
      a[o + k * 3] = w.x; a[o + k * 3 + 1] = w.y; a[o + k * 3 + 2] = w.z;
      a[o + 99 + k] = p.visibility ?? 1;
      a[o + 132 + k * 2] = p.x; a[o + 132 + k * 2 + 1] = p.y;
    }
  }
  // a counter event: 'rep' (ok = counted cleanly), 'partial', 'wrong', 'side'
  mark(ts, type, info = {}) { this.marks.push({ t: ts, type, ...info }); }
  get duration() { return this.n > 1 ? (this.t[this.n - 1] - this.t[0]) / 1000 : 0; }
  // the recording as plain arrays (what buildReplay reads)
  raw() {
    const frames = [];
    for (let i = 0; i < this.n; i++) {
      if (!this.ok[i]) { frames.push({ t: this.t[i], rot: this.rot[i], w: null }); continue; }
      const [a, o] = this._row(i), w = [], im = [];
      for (let k = 0; k < 33; k++) { w.push({ x: a[o + k * 3], y: a[o + k * 3 + 1], z: a[o + k * 3 + 2] }); im.push({ x: a[o + 132 + k * 2], y: a[o + 132 + k * 2 + 1], visibility: a[o + 99 + k] }); }
      frames.push({ t: this.t[i], rot: this.rot[i], w, im });
    }
    return { exId: this.exId, name: this.name, aspect: this.aspect, frames, marks: this.marks.slice(), hold: this.hold || null };
  }
}

// The last camera set's recording. Kept in memory, and on this device only (IndexedDB) so it survives the app
// being reloaded mid-rest (iPhone often does that when you switch apps). Never uploaded. Its id lets the set
// and rest screens check it's still this set's.
let last = null;
export const setLastReplay = r => { last = r; saveRecording(r); };
export const lastReplay = () => last;
const IDB = () => new Promise((res, rej) => { try { const q = indexedDB.open('lever-replay', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); } catch (e) { rej(e); } });
function saveRecording(r) {
  if (!r || typeof indexedDB === 'undefined' || !r.chunks) return;
  const n = r.n, data = { v: 1, exId: r.exId, name: r.name, aspect: r.aspect, n, t: r.t.slice(0, n), rot: r.rot.slice(0, n), ok: r.ok.slice(0, n),
    chunks: r.chunks.slice(0, Math.ceil(n / CH)), marks: r.marks, analysis: r.analysis || [], id: r.id, hold: r.hold || null };
  IDB().then(db => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(data, 'last'); tx.oncomplete = () => db.close(); }).catch(() => {});
}
// after a reload: bring back the recording with this id, if it's the one kept
export async function restoreReplay(id) {
  if (last && last.id === id) return last;
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await IDB();
    const d = await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get('last'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    db.close();
    if (!d || d.id !== id) return null;
    const r = new ReplayRecorder({ exId: d.exId, name: d.name });
    r.n = d.n; r.t.set(d.t); r.rot.set(d.rot); r.ok.set(d.ok); r.chunks = d.chunks; r.marks = d.marks; r.analysis = d.analysis; r.id = d.id; r.hold = d.hold; r.aspect = d.aspect;
    last = r; return r;
  } catch { return null; }
}

// ---------- math ----------
const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
const add = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z), sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, s) => v(a.x * s, a.y * s, a.z * s), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const len = a => Math.hypot(a.x, a.y, a.z), norm = a => { const l = len(a) || 1; return mul(a, 1 / l); };
const mid = (a, b) => mul(add(a, b), 0.5);
const median = a => { if (!a.length) return null; const s = Float64Array.from(a).sort(); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function angle3(a, b, c) { const u = sub(a, b), w = sub(c, b); return Math.acos(clamp(dot(u, w) / ((len(u) * len(w)) || 1), -1, 1)) * 180 / Math.PI; }
// rotation matrix taking unit vector a onto unit vector b
function rotBetween(a, b) {
  const c = dot(a, b), k = cross(a, b), s = len(k);
  if (s < 1e-6) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const n = mul(k, 1 / s), C = 1 - c;
  return [c + n.x * n.x * C, n.x * n.y * C - n.z * s, n.x * n.z * C + n.y * s,
    n.y * n.x * C + n.z * s, c + n.y * n.y * C, n.y * n.z * C - n.x * s,
    n.z * n.x * C - n.y * s, n.z * n.y * C + n.x * s, c + n.z * n.z * C];
}
const rot = (M, p) => v(M[0] * p.x + M[1] * p.y + M[2] * p.z, M[3] * p.x + M[4] * p.y + M[5] * p.z, M[6] * p.x + M[7] * p.y + M[8] * p.z);

// zero-phase Gaussian smoothing of one series, weighted (weight 0 = ignore), sigma in samples
function gauss(x, wt, sigma) {
  const n = x.length, out = new Float64Array(n), R = Math.max(1, Math.ceil(sigma * 2.5)), K = [];
  for (let k = -R; k <= R; k++) K.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  for (let i = 0; i < n; i++) {
    let s = 0, ws = 0;
    for (let k = -R; k <= R; k++) { const j = i + k; if (j < 0 || j >= n) continue; const w = K[k + R] * wt[j]; s += w * x[j]; ws += w; }
    out[i] = ws > 1e-9 ? s / ws : x[i];
  }
  return out;
}
// Hampel filter: replace spikes (beyond 3 robust deviations + a floor) by the local median
function hampel(x, ok, R = 3, floor = 0.03) {
  const n = x.length, out = Float64Array.from(x);
  for (let i = 0; i < n; i++) {
    if (!ok[i]) continue;
    const win = []; for (let j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j++) if (ok[j]) win.push(x[j]);
    if (win.length < 4) continue;
    const m = median(win), mad = median(win.map(y => Math.abs(y - m)));
    if (Math.abs(x[i] - m) > 3 * 1.4826 * mad + floor) out[i] = m;
  }
  return out;
}

// ---------- build ----------
// raw: { exId, aspect, frames: [{ t, rot, w: 33 world points | null, im: 33 image points }], marks }
// (frames may also carry only the 12 counted joints, as the test fixtures and "Wrong count?" traces do:
//  hands, feet and head are then estimated from the rest of the body)
export function buildReplay(raw) {
  const fr = raw.frames, n = fr.length;
  // the part of the recording that is the set (walking up to the phone and away again is left out of every
  // measurement: framing, scale, proportions, the floor)
  const evT = (raw.marks || []).filter(m => m.type !== 'side').map(m => m.t), isHold = !!raw.hold;
  const coreA = evT.length ? Math.min(...evT) - 3500 : -Infinity, coreB = evT.length ? Math.max(...evT) + 1500 : Infinity;
  const inCore = i => fr[i].t >= coreA && fr[i].t <= coreB;
  if (n < 10) return null;
  const T = fr.map(f => f.t), present = fr.map(f => !!f.w);
  const first = present.indexOf(true), lastI = present.lastIndexOf(true);
  if (first < 0 || lastI - first < 8) return null;
  const dt = median(T.slice(1).map((t, i) => t - T[i]).filter(d => d > 0)) || 50;

  // 1. upright, y up, z toward the viewer (MediaPipe: x right, y down, z away from the camera)
  const has = k => fr.some(f => f.w && f.w[k] && Number.isFinite(f.w[k].x));
  const full = [0, 7, 8, 19, 29, 31].every(has);
  const MP = Array.from({ length: 33 }, () => ({ x: new Float64Array(n), y: new Float64Array(n), z: new Float64Array(n), w: new Float64Array(n) }));
  const img = Array.from({ length: 33 }, () => ({ x: new Float64Array(n), y: new Float64Array(n) })), aspU = new Float64Array(n), hasIm = fr.some(f => f.w && f.im);
  for (let i = 0; i < n; i++) {
    const f = fr[i]; if (!f.w) continue;
    const ok = f.w.map(p => p && Number.isFinite(p.x));
    const u = uprightPose(f.im || f.w.map(() => ({ x: 0.5, y: 0.5, visibility: 1 })), f.w.map(p => p || v()), raw.aspect || 4 / 3, f.rot || 0);
    aspU[i] = u.aspect;
    for (let k = 0; k < 33; k++) {
      if (!ok[k]) continue;
      const p = u.world[k], q = u.lm[k];
      MP[k].x[i] = p.x; MP[k].y[i] = -p.y; MP[k].z[i] = -p.z; MP[k].w[i] = Math.max(0.15, q?.visibility ?? 1);
      if (q) { img[k].x[i] = q.x; img[k].y[i] = q.y; }
    }
  }
  // 1b. tracking glitches. Side-on, the tracker sometimes swaps left and right arms or legs for a few frames, or
  // loses the person and guesses a wild pose. Swaps are undone (whichever labelling moves the limbs least from the
  // last good frame); frames where the whole body jumps faster than a person can move, or the body is barely
  // seen, are dropped and filled in from their neighbours.
  const GROUPS = [[[11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22]], [[23, 24], [25, 26], [27, 28], [29, 30], [31, 32]], [[7, 8], [1, 4], [2, 5], [3, 6], [9, 10]]];
  const okK = Array.from({ length: 33 }, (_, k) => has(k));
  const dist = (k, i, j, l = k) => Math.hypot(MP[k].x[i] - MP[l].x[j], MP[k].y[i] - MP[l].y[j], MP[k].z[i] - MP[l].z[j]);
  const swapAt = (i, pairs) => { for (const [a, b] of pairs) { for (const A of [MP, img]) for (const c of Object.keys(A[a])) { const t = A[a][c][i]; A[a][c][i] = A[b][c][i]; A[b][c][i] = t; } } };
  const CORE = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
  let swaps = 0, dropped = 0;
  for (let i = 0; i < n; i++) if (present[i] && CORE.reduce((t, k) => t + MP[k].w[i], 0) / CORE.length < 0.2) { present[i] = false; dropped++; }
  // swaps: over the whole set, per limb group, the labelling (as tracked / swapped) that moves least frame to
  // frame, where every swapped frame costs a little (the tracker is usually right). Solved exactly (Viterbi), so
  // one missed swap can't flip everything after it.
  const idx = []; for (let i = 0; i < n; i++) if (present[i]) idx.push(i);
  for (const G of GROUPS) {
    const pairs = G.filter(([a, b]) => okK[a] && okK[b]); if (!pairs.length || idx.length < 3) continue;
    const step = (i, si, j, sj) => { let c = 0; for (const [a, b] of pairs) { const [ai, bi] = si ? [b, a] : [a, b], [aj, bj] = sj ? [b, a] : [a, b]; c += dist(ai, i, j, aj) + dist(bi, i, j, bj); } return c; };
    const lam = 0.04 * pairs.length, m = idx.length, cost = [new Float64Array(m), new Float64Array(m)], from = [new Uint8Array(m), new Uint8Array(m)];
    cost[0][0] = 0; cost[1][0] = lam;
    for (let q = 1; q < m; q++) for (const st of [0, 1]) {
      const c0 = cost[0][q - 1] + step(idx[q], st, idx[q - 1], 0), c1 = cost[1][q - 1] + step(idx[q], st, idx[q - 1], 1);
      cost[st][q] = Math.min(c0, c1) + (st ? lam : 0); from[st][q] = c1 < c0 ? 1 : 0;
    }
    let st = cost[1][m - 1] < cost[0][m - 1] ? 1 : 0;
    const lab = new Uint8Array(m); for (let q = m - 1; q >= 0; q--) { lab[q] = st; st = from[st][q]; }
    // a whole set "swapped" just means the tracker named the sides the other way round from the start: keep it
    const flipped = lab.reduce((t, x) => t + x, 0) > m / 2;
    for (let q = 0; q < m; q++) if (lab[q] !== (flipped ? 1 : 0)) { swapAt(idx[q], pairs); swaps++; }
  }
  // a wild pose: the whole body jumps away for a frame or two and comes straight back (real movement, however
  // fast, doesn't come back to where it was)
  const md = (i, j) => median(CORE.filter(k => okK[k]).map(k => dist(k, i, j)));
  for (let q = 1; q < idx.length - 1; q++) {
    const a = idx[q - 1], i = idx[q], b = idx[Math.min(idx.length - 1, q + 2)];
    if (md(i, a) > 0.25 && md(b, a) < md(i, a) * 0.35) { present[i] = false; dropped++; }
  }
  // 1c. anchor the pose to the picture. The tracker's joint positions in the picture are precise; its depth is a
  // guess. So x and y come from the picture (scaled to metres by the person's own size, which also keeps real
  // jumps and sideways steps), and only depth comes from the 3D estimate.
  let MPw = null;
  if (hasIm) {
    const SEG = [[11, 23], [12, 24], [23, 25], [24, 26], [25, 27], [26, 28], [11, 13], [12, 14], [13, 15], [14, 16]].filter(([a, b]) => okK[a] && okK[b]);
    const rs = [], hx = [], hy = [];
    for (let i = 0; i < n; i++) {
      if (!present[i] || !inCore(i)) continue;
      let l3 = 0, l2 = 0;
      for (const [a, b] of SEG) { l3 += dist(a, i, i, b); l2 += Math.hypot((img[a].x[i] - img[b].x[i]) * aspU[i], img[a].y[i] - img[b].y[i]); }
      if (l2 > 0.05) rs.push(l3 / l2);
      hx.push((img[23].x[i] + img[24].x[i]) / 2 * aspU[i]); hy.push((img[23].y[i] + img[24].y[i]) / 2);
    }
    // the frames where the body lies flattest in the picture give the truest scale
    const sc = median(rs.sort((x, y) => x - y).slice(0, Math.max(3, Math.round(rs.length * 0.3)))), u0 = median(hx), v0 = median(hy);
    if (sc > 0 && Number.isFinite(sc)) MPw = MP.map(m => ({ x: m.x.slice(), y: m.y.slice(), z: m.z })); // the 3D estimate, kept for true bone lengths
    if (sc > 0 && Number.isFinite(sc)) for (let k = 0; k < 33; k++) {
      if (!okK[k]) continue;
      for (let i = 0; i < n; i++) if (present[i]) { MP[k].x[i] = (img[k].x[i] * aspU[i] - u0) * sc; MP[k].y[i] = -(img[k].y[i] - v0) * sc; }
    }
  }
  // 2. gaps: up to 2 s are bridged (the figure never blinks out mid-set), longer ones hide the figure
  const gapMax = Math.round(2000 / dt), shown = present.slice();
  for (let i = first; i <= lastI; i++) {
    if (present[i]) continue;
    let j = i; while (j <= lastI && !present[j]) j++;
    if (j - i <= gapMax) for (let k = i; k < j; k++) shown[k] = true;
    i = j - 1;
  }
  for (const s of MP) for (const c of ['x', 'y', 'z']) {
    const a = s[c];
    // hold the edges, interpolate inside gaps
    let prev = -1;
    for (let i = 0; i < n; i++) {
      if (!present[i]) continue;
      if (prev < 0) for (let k = 0; k < i; k++) a[k] = a[i];
      else if (i - prev > 1) for (let k = prev + 1; k < i; k++) a[k] = a[prev] + (a[i] - a[prev]) * (k - prev) / (i - prev);
      prev = i;
    }
    for (let k = prev + 1; k < n; k++) a[k] = a[prev];
  }
  // outliers, then zero-phase smoothing: depth (z) is the noisiest reading, so it's smoothed more
  const sig = { x: (hasIm ? 55 : 85) / dt, y: (hasIm ? 55 : 85) / dt, z: 150 / dt }, EXT = new Set([15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 0, 7, 8]);
  for (const [k, s] of MP.entries()) {
    const wt = s.w.map((w, i) => present[i] ? w : 0.02);
    for (const c of ['x', 'y', 'z']) s[c] = gauss(hampel(hampel(s[c], present, 3, c === 'z' ? 0.06 : 0.04), present, 6, c === 'z' ? 0.08 : 0.06), wt, Math.max(0.7, sig[c] * (EXT.has(k) ? 1.25 : 1)));
  }
  const P = (k, i) => v(MP[k].x[i], MP[k].y[i], MP[k].z[i]);

  // 3. skeleton per frame (estimating what the 12-joint data lacks)
  const skel = (i, src) => {
    const P = (k, j) => v(src[k].x[j], src[k].y[j], src[k].z[j]);
    const J = new Array(NJ);
    const lsh = P(11, i), rsh = P(12, i), lhp = P(23, i), rhp = P(24, i);
    const neck = mid(lsh, rsh), pelvis = mid(lhp, rhp), spine = norm(sub(neck, pelvis));
    const lat = norm(add(sub(rsh, lsh), sub(rhp, lhp)));          // toward the person's right
    const fwd = norm(cross(spine, lat));                          // the way the chest faces
    Object.assign(J, { [I.lsh]: lsh, [I.rsh]: rsh, [I.lhip]: lhp, [I.rhip]: rhp, [I.neck]: neck, [I.pelvis]: pelvis,
      [I.lel]: P(13, i), [I.rel]: P(14, i), [I.lwr]: P(15, i), [I.rwr]: P(16, i), [I.lknee]: P(25, i), [I.rknee]: P(26, i), [I.lank]: P(27, i), [I.rank]: P(28, i) });
    if (full) {
      J[I.head] = add(mid(P(7, i), P(8, i)), mul(spine, 0.02)); J[I.nose] = P(0, i);
      J[I.lhand] = mid(P(17, i), P(19, i)); J[I.rhand] = mid(P(18, i), P(20, i));
      J[I.lheel] = P(29, i); J[I.rheel] = P(30, i); J[I.ltoe] = P(31, i); J[I.rtoe] = P(32, i);
    } else {
      J[I.head] = add(neck, mul(spine, 0.2)); J[I.nose] = add(J[I.head], add(mul(fwd, 0.1), mul(spine, -0.02)));
      // feet are placed once the floor is known (step 5); until then they sit on the ankles
      for (const s of ['l', 'r']) {
        const w = J[I[s + 'wr']], e = J[I[s + 'el']];
        J[I[s + 'hand']] = add(w, mul(norm(sub(w, e)), 0.085));
        J[I[s + 'heel']] = J[I[s + 'toe']] = J[I[s + 'ank']];
      }
      J.fwd = fwd;
    }
    return J;
  };
  let S = Array.from({ length: n }, (_, i) => skel(i, MP));
  // 4. constant bone lengths (median over the set, left and right made equal), rebuilt from the pelvis outwards
  const LS = MPw ? Array.from({ length: n }, (_, i) => present[i] && inCore(i) ? skel(i, MPw) : null).filter(Boolean) : S.filter((_, i) => present[i] && inCore(i));
  const L = BONES.map(([a, b]) => median(LS.map(J => len(sub(J[b], J[a])))) || median(S.filter((_, i) => present[i]).map(J => len(sub(J[b], J[a])))));
  const bi = new Map(BONES.map(([a, b], k) => [a + ':' + b, k]));
  for (const [l, r] of Object.entries(PAIR)) for (const [a, b] of BONES) {
    if (JN[b] !== l) continue;
    const ra = I[JN[a].replace(/^l/, 'r')] ?? a, kr = bi.get(ra + ':' + I[r]), kl = bi.get(a + ':' + b);
    if (kr != null) { const m = (L[kl] + L[kr]) / 2; L[kl] = L[kr] = m; }
  }
  // anatomical limits, checked on the pose rebuilt so far (pelvis, hips, spine and shoulders come first)
  const frameOf = O => { const latH = norm(sub(O[I.rhip], O[I.lhip])), sp = norm(sub(O[I.neck], O[I.pelvis])); return { latH, latS: norm(sub(O[I.rsh], O[I.lsh])), fwd: norm(cross(sp, latH)) }; };
  const bend = (a, b, c) => { const u = sub(b, a), f = sub(c, b), h = cross(u, f), w = len(h) / ((len(u) * len(f)) || 1); return { h: norm(h), w }; };
  const kneeL = (hp, kn) => (O, an) => { const { latH } = frameOf(O), q = bend(O[hp], O[kn], an); return q.w > 0.25 && dot(q.h, latH) > 0.25; };
  const elbow = (sh, el) => (O, wr) => { const { latS } = frameOf(O), q = bend(O[sh], O[el], wr); return q.w > 0.25 && dot(q.h, latS) < -0.25; };
  const thigh = hp => (O, kn) => dot(norm(sub(kn, O[hp])), frameOf(O).fwd) < -0.45;
  const toe = an => (O, t) => { const d = sub(t, O[an]); return dot(norm(v(d.x, 0, d.z)), frameOf(O).fwd) < -0.3 && Math.hypot(d.x, d.z) > 0.05; };
  const heel = an => (O, h) => { const d = sub(h, O[an]); return dot(norm(v(d.x, 0, d.z)), frameOf(O).fwd) > 0.5 && Math.hypot(d.x, d.z) > 0.04; };
  const LIMIT = { [I.lknee]: thigh(I.lhip), [I.rknee]: thigh(I.rhip), [I.lank]: kneeL(I.lhip, I.lknee), [I.rank]: kneeL(I.rhip, I.rknee),
    [I.lwr]: elbow(I.lsh, I.lel), [I.rwr]: elbow(I.rsh, I.rel), [I.ltoe]: toe(I.lank), [I.rtoe]: toe(I.rank), [I.lheel]: heel(I.lank), [I.rheel]: heel(I.rank) };
  let flips = 0;
  // Which side of the picture plane each bone is on, chosen over the whole set (Viterbi): following the 3D
  // estimate costs nothing; going against it costs a little (capped, so a brief wrong reading can be outvoted);
  // switching sides costs in proportion to how far the bone points along the camera's line, because a limb can only
  // swing from in front to behind by passing through the side-on position. Brief flips are ignored, real ones kept.
  const SIDE = BONES.map(() => null);
  if (hasIm) BONES.forEach(([a, b], k) => {
    const Lk = L[k], zc = new Float64Array(n), mz = new Float64Array(n);
    for (let i = 0; i < n; i++) { const d = sub(S[i][b], S[i][a]); zc[i] = Math.sqrt(Math.max(0, Lk * Lk - Math.min(Lk * Lk * 0.99, d.x * d.x + d.y * d.y))); mz[i] = d.z; }
    const un = (i, st) => (Math.sign(mz[i]) || 1) === st ? 0 : Math.min(Math.abs(mz[i]), 0.06) / 0.05;
    const sw = i => 4 * Math.min(zc[i], zc[i - 1]) / 0.05;   // real swings pass through side-on (zc ≈ 0), where switching is free
    const cP = new Float64Array(n), cM = new Float64Array(n), fP = new Uint8Array(n), fM = new Uint8Array(n);
    cP[0] = un(0, 1); cM[0] = un(0, -1);
    for (let i = 1; i < n; i++) {
      const s1 = sw(i), pp = cP[i - 1], pm = cM[i - 1] + s1, mp = cP[i - 1] + s1, mm = cM[i - 1];
      cP[i] = Math.min(pp, pm) + un(i, 1); fP[i] = pm < pp ? 1 : 0;
      cM[i] = Math.min(mm, mp) + un(i, -1); fM[i] = mp < mm ? 1 : 0;
    }
    const side = new Int8Array(n); let st = cP[n - 1] <= cM[n - 1] ? 1 : -1;
    for (let i = n - 1; i >= 0; i--) { side[i] = st; const f = st === 1 ? fP[i] : fM[i]; if (f) st = -st; }
    SIDE[k] = side;
  });
  S = S.map((J, fi) => {
    const O = J.slice(); O.fwd = J.fwd;
    BONES.forEach(([a, b], k) => {
      const d = sub(J[b], J[a]), Lk = L[k];
      if (!hasIm) { O[b] = add(O[a], mul(norm(d), Lk)); return; }
      // as seen in the picture; depth makes up the rest of the bone's length, toward the side the 3D estimate says
      let x = d.x, y = d.y; const dxy = Math.hypot(x, y);
      if (dxy > Lk * 0.995) { x *= Lk * 0.995 / dxy; y *= Lk * 0.995 / dxy; }
      const zc = Math.sqrt(Math.max(0, Lk * Lk - x * x - y * y));
      let z = SIDE[k] ? SIDE[k][fi] * zc * Math.abs(Math.tanh(d.z / 0.05)) : zc * Math.tanh(d.z / 0.05);
      if (SIDE[k] && Math.sign(d.z) !== SIDE[k][fi]) z = SIDE[k][fi] * zc * Math.max(Math.abs(Math.tanh(d.z / 0.05)), 0.5);  // overruled: keep a real depth
      // the 3D estimate only says which side of the picture plane a limb is on, and it's least sure exactly where
      // that matters. If its side gives an impossible pose (knee bent forward, elbow bent backward, thigh far behind
      // the body, foot pointing back), take the other side.
      if (zc > 0.03) {
        const bad = LIMIT[b] && LIMIT[b](O, add(O[a], v(x, y, z)));
        if (bad) { const z2 = -Math.sign(z || 1) * Math.max(Math.abs(z), 0.6 * zc); if (!LIMIT[b](O, add(O[a], v(x, y, z2)))) { z = z2; flips++; } }
      }
      O[b] = add(O[a], v(x, y, z));
    });
    return O;
  });

  // 5. gravity: fit a level floor through the points touching it (several at once: two feet, hands and feet)
  const C = []; // [dx, dy, dz] contact offsets from the frame's contact centroid
  for (let i = 0; i < n; i++) {
    if (!present[i] || !inCore(i)) continue;
    const J = S[i], s = J.map((p, k) => p.y - JRAD[k]), lo = Math.min(...s);
    const c = J.map((p, k) => [p, s[k]]).filter(([, y]) => y < lo + 0.05);
    if (c.length < 2) continue;
    const mx = c.reduce((t, [p]) => t + p.x, 0) / c.length, my = c.reduce((t, [, y]) => t + y, 0) / c.length, mz = c.reduce((t, [p]) => t + p.z, 0) / c.length;
    const spread = Math.max(...c.map(([p]) => Math.hypot(p.x - mx, p.z - mz)));
    if (spread < 0.08) continue;
    for (const [p, y] of c) C.push([p.x - mx, y - my, p.z - mz]);
  }
  let G = [1, 0, 0, 0, 1, 0, 0, 0, 1], tilt = 0;
  if (C.length > 30) {
    let use = C, a = 0, b = 0;
    for (let it = 0; it < 3; it++) {
      let sxx = 0, sxz = 0, szz = 0, sxy = 0, szy = 0;
      for (const [x, y, z] of use) { sxx += x * x; sxz += x * z; szz += z * z; sxy += x * y; szy += z * y; }
      const det = sxx * szz - sxz * sxz; if (Math.abs(det) < 1e-9) break;
      a = (sxy * szz - szy * sxz) / det; b = (szy * sxx - sxy * sxz) / det;
      const res = use.map(([x, y, z]) => Math.abs(y - a * x - b * z)), m = median(res) * 2.5 + 0.01;
      use = use.filter((_, k) => res[k] <= m);
    }
    const nrm = norm(v(-a, 1, -b));
    tilt = Math.acos(clamp(nrm.y, -1, 1)) * 180 / Math.PI;
    if (tilt > 30) { const k = Math.tan(30 * Math.PI / 180) / Math.hypot(a, b); a *= k; b *= k; tilt = 30; }
    G = rotBetween(norm(v(-a, 1, -b)), v(0, 1, 0));
  }
  S = S.map(J => { const O = J.map(p => rot(G, p)); if (J.fwd) O.fwd = rot(G, J.fwd); return O; });
  // estimated feet (12-joint data): flat, pointing the way the body faces, under the ankle
  if (!full) {
    const fh = S.filter((_, i) => present[i]).map(J => J.fwd), fx = median(fh.map(f => f.x)), fz = median(fh.map(f => f.z));
    const fwdH = Math.hypot(fx, fz) > 0.05 ? norm(v(fx, 0, fz)) : v(0, 0, 1);
    S = S.map(J => {
      const O = J.slice();
      for (const s of ['l', 'r']) { const an = O[I[s + 'ank']]; O[I[s + 'toe']] = add(an, add(mul(fwdH, 0.15), v(0, -0.055, 0))); O[I[s + 'heel']] = add(an, add(mul(fwdH, -0.05), v(0, -0.045, 0))); }
      return O;
    });
  }

  // 6. grounding. The floor is where the lowest body surface usually is over the surrounding 3 s (so a jump
  // leaves it and lands back on it); without the picture, every frame's lowest point is put on the floor.
  const key = profileFor(raw.exId), prof = key ? PROFILES[key] : null;
  const lowY = Float64Array.from(S, J => Math.min(...J.map((p, k) => p.y - JRAD[k])));
  const lowS = gauss(hampel(lowY, present, 4, 0.02), present.map(p => p ? 1 : 0.02), Math.max(0.8, 60 / dt));
  const floor = new Float64Array(n), W = Math.round(1500 / dt);
  if (!hasIm) floor.set(lowS);
  else {
    // sampled every 4th frame, filled in between (long sets stay quick)
    const at = []; for (let i = 0; i < n; i += 4) at.push(i); if (at[at.length - 1] !== n - 1) at.push(n - 1);
    const val = at.map(i => { const w = []; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) if (present[j]) w.push(lowS[j]); w.sort((x, y) => x - y); return w.length ? w[Math.floor(w.length * 0.35)] : lowS[i]; });
    for (let q = 0; q < at.length - 1; q++) for (let i = at[q]; i <= at[q + 1]; i++) floor[i] = val[q] + (val[q + 1] - val[q]) * (i - at[q]) / ((at[q + 1] - at[q]) || 1);
    if (at.length === 1) floor[0] = val[0];
  }
  const floorS = gauss(floor, present.map(() => 1), Math.max(1, 400 / dt));
  const lift = Float64Array.from(lowS, (y, i) => Math.max(0, y - floorS[i]));
  S = S.map((J, i) => J.map(p => v(p.x, p.y - floorS[i] - (lift[i] < 0.025 ? lift[i] : 0), p.z)));

  // 7. root motion: whatever is planted (on the floor, nearly still) is pinned where it landed and the body moves
  // over it. The clearer-seen limb counts for more (the far side's depth is the shakiest reading).
  const VIS = { lhand: full ? 19 : 15, rhand: full ? 20 : 16, lwr: 15, rwr: 16, lknee: 25, rknee: 26, lheel: full ? 29 : 27, rheel: full ? 30 : 28, ltoe: full ? 31 : 27, rtoe: full ? 32 : 28 };
  if (hasIm) {
    // With the picture, sideways and up/down movement are real already; only movement along the camera's line of
    // sight (depth) is missing, because the 3D estimate is centred on the hips. That only matters when the phone
    // faces the body (hips going back in a squat filmed from the front); side-on it's just noise, so it's left out.
    // Each planted hand/foot is held at its usual depth for the whole set (no re-pinning, so nothing creeps).
    const camD = (() => { const c = rot(G, v(0, 0, 1)); return norm(v(c.x, 0, c.z)); })();
    const latS = S.filter((_, i) => present[i] && inCore(i)).reduce((t, J) => add(t, sub(add(J[I.rsh], J[I.rhip]), add(J[I.lsh], J[I.lhip]))), v());
    const fwdH = norm(cross(v(0, 1, 0), norm(v(latS.x, 0, latS.z)))), front = Math.abs(dot(fwdH, camD));
    const kF = Math.min(1, Math.max(0, (front - 0.35) / 0.4));
    const dep = (i, k) => dot(S[i][k], camD), planted = (i, k) => present[i] && lift[i] < 0.02 && S[i][k].y - JRAD[k] <= 0.035;
    const ref = new Map(PLANT.map(k => [k, median(Array.from({ length: n }, (_, i) => i).filter(i => planted(i, k) && inCore(i)).map(i => dep(i, k)))]));
    const oz = new Float64Array(n).fill(NaN);
    if (kF > 0) for (let i = 0; i < n; i++) {
      let s2 = 0, ws = 0;
      for (const k of PLANT) { const r = ref.get(k); if (r == null || !planted(i, k)) continue; const w = MP[VIS[JN[k]]].w[i] ** 2 + 0.02; s2 += (r - dep(i, k)) * w; ws += w; }
      if (ws > 0) oz[i] = Math.max(-0.35, Math.min(0.35, s2 / ws));
    }
    // between plants: carried over smoothly; then softened, scaled by how front-on the phone is
    let last = 0; for (let i = 0; i < n; i++) { if (Number.isNaN(oz[i])) oz[i] = last; else last = oz[i]; }
    const oS = gauss(oz, present.map(() => 1), Math.max(0.8, 120 / dt));
    S = S.map((J, i) => J.map(p => add(p, mul(camD, oS[i] * kF))));
  } else {
  const anchor = new Map(), off = [];
  let o = v();
  for (let i = 0; i < n; i++) {
    const low = present[i] && lift[i] < 0.02 ? PLANT.filter(k => S[i][k].y - JRAD[k] <= 0.035) : [];
    for (const k of [...anchor.keys()]) if (!low.includes(k)) anchor.delete(k);
    const solve = () => {
      let sx = 0, sz = 0, ws = 0;
      for (const [k, A] of anchor) { const p = S[i][k], w = MP[VIS[JN[k]]].w[i] ** 2 + 0.02; sx += (A.x - p.x) * w; sz += (A.z - p.z) * w; ws += w; }
      return ws > 0 ? v(sx / ws, 0, sz / ws) : o;
    };
    let c = solve();
    // a limb that slid well away from where it was planted has really moved (a lunge step): re-plant it
    let moved = false;
    for (const [k, A] of anchor) if (Math.hypot(S[i][k].x + c.x - A.x, S[i][k].z + c.z - A.z) > 0.12) { anchor.delete(k); moved = true; }
    if (moved) c = solve();
    o = c;
    for (const k of low) if (!anchor.has(k)) anchor.set(k, v(S[i][k].x + o.x, 0, S[i][k].z + o.z));
    off.push(o);
  }
  // tracking noise makes pinned contacts creep over a long set: keep the per-rep motion, drop the slow drift
  const one = present.map(() => 1), hp = a => { const sm = gauss(a, one, Math.max(0.7, 50 / dt)), slow = gauss(sm, one, 3500 / dt); return sm.map((x, i) => x - slow[i]); };
  const ox = hp(Float64Array.from(off, o => o.x)), oz = hp(Float64Array.from(off, o => o.z));
  S = S.map((J, i) => J.map(p => v(p.x + ox[i], p.y, p.z + oz[i])));
  }
  // centre the whole set on the origin
  const coreOk = S.some((_, i) => present[i] && inCore(i)), use = i => present[i] && (inCore(i) || !coreOk);
  const pel = S.filter((_, i) => use(i)).map(J => J[I.pelvis]);
  const cx = median(pel.map(p => p.x)), cz = median(pel.map(p => p.z));
  S = S.map(J => J.map(p => v(p.x - cx, p.y, p.z - cz)));

  // body axes over the set: lateral (left → right) and the side the phone saw it from
  const latA = norm(S.filter((_, i) => use(i)).reduce((t, J) => add(t, sub(add(J[I.rsh], J[I.rhip]), add(J[I.lsh], J[I.lhip]))), v()));
  const camDir = norm(rot(G, v(0, 0, 1)));           // where the phone was, seen from the body
  const sideYaw = (() => { const s = dot(latA, camDir) >= 0 ? 1 : -1, d = mul(latA, s); return Math.atan2(d.x, d.z); })();
  const fwdA = norm(cross(v(0, 1, 0), latA));
  // which way the head points, flat on the floor (for lying exercises the camera looks from the head end)
  const hv = S.filter((_, i) => use(i)).reduce((t, J) => add(t, v(J[I.head].x - J[I.pelvis].x, 0, J[I.head].z - J[I.pelvis].z)), v());
  const headYaw = Math.atan2(hv.x, hv.z);
  const camYaw = Math.atan2(camDir.x, camDir.z);

  // 8. primary joint angle per frame (both sides averaged) and the reps
  const ang = new Float32Array(n), height = new Float32Array(n), knee = new Float32Array(n);
  // holds: the body line (shoulder, hip, ankle) is the angle shown
  const jn = isHold ? ['sh', 'hip', 'ank'] : prof?.joint?.map(x => ({ shoulder: 'sh', elbow: 'el', wrist: 'wr', hip: 'hip', knee: 'knee', ankle: 'ank' })[x]);
  for (let i = 0; i < n; i++) {
    const J = S[i]; height[i] = J[I.pelvis].y; knee[i] = (angle3(J[I.lhip], J[I.lknee], J[I.lank]) + angle3(J[I.rhip], J[I.rknee], J[I.rank])) / 2;
    if (jn && (isHold || prof.signal !== 'height')) ang[i] = (angle3(J[I['l' + jn[0]]], J[I['l' + jn[1]]], J[I['l' + jn[2]]]) + angle3(J[I['r' + jn[0]]], J[I['r' + jn[1]]], J[I['r' + jn[2]]])) / 2;
  }
  const flex = isHold ? false : prof?.dir !== 'extend', useH = !jn || (!isHold && prof?.signal === 'height');
  const sig2 = useH ? height : ang;
  const ti = t => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < t) lo = m + 1; else hi = m; } return lo; };
  const marks = (raw.marks || []).slice().sort((a, b) => a.t - b.t);
  // events after the recording ran out (a very long set) can't be shown
  const ev = marks.filter(m => (m.type === 'rep' || m.type === 'partial' || m.type === 'wrong') && m.t <= T[lastI] + 250);
  const gaps = ev.slice(1).map((m, k) => m.t - ev[k].t).filter(d => d > 300 && d < 8000);
  const typ = median(gaps) || 2200;
  const reps = [];
  let prevT = T[first], sideOf = marks.find(m => m.type === 'rep')?.side || '';
  for (const m of marks) {
    if (m.type === 'side') { prevT = m.t; sideOf = m.side || 'right'; continue; }
    if (!ev.includes(m)) continue;
    const t1 = Math.min(m.t, T[lastI]), t0 = Math.max(prevT, t1 - Math.max(typ * 1.6, 1600));
    const a = ti(t0), b = Math.max(a + 1, ti(t1));
    // the bottom of the rep: deepest joint angle (or lowest hips; highest for jumps)
    let ib = a;
    for (let i = a; i <= b; i++) {
      const x = sig2[i], y = sig2[ib];
      if (useH ? (prof?.signal === 'height' ? x > y : x < y) : (flex ? x < y : x > y)) ib = i;
    }
    // trim the start back to where the rep left the top
    let top = sig2[a]; for (let i = a; i <= ib; i++) if (useH ? sig2[i] < top : flex ? sig2[i] > top : sig2[i] < top) top = sig2[i];
    const range = Math.abs(sig2[ib] - top);
    let i0 = ib; while (i0 > a && Math.abs(sig2[i0 - 1] - top) > range * 0.12) i0--;
    i0 = Math.max(a, i0 - Math.round(150 / dt));
    let lo = Infinity, hi = -Infinity; for (let i = i0; i <= b; i++) { lo = Math.min(lo, ang[i]); hi = Math.max(hi, ang[i]); }
    reps.push({ type: m.type, ok: m.type === 'rep' && !m.cue, cue: m.cue || '', side: m.side || sideOf || '', n: m.n ?? null,
      t0: T[i0], tb: T[ib], t1: T[b], deep: useH ? null : Math.round(ang[ib]), rom: useH ? null : Math.round(hi - lo),
      // jumps: the deepest knee bend of the dip, and how high the feet left the floor (only when clearly airborne)
      dip: useH ? Math.round(Math.min(...Array.from(knee.subarray(i0, b + 1)))) : null,
      air: useH ? (a2 => a2 >= 0.04 ? Math.round(a2 * 100) : null)(Math.max(...Array.from(lift.subarray(i0, b + 1)))) : null });
    prevT = m.t;
  }
  // numbered like the counter: counted reps 1, 2, 3… (starting again for the second side)
  let kc = 0, sd = null; reps.forEach((r, k) => { r.i = k + 1; if (r.side !== sd) { sd = r.side; kc = 0; } r.k = r.type === 'rep' ? ++kc : null; });
  // stats from the movement analysis (one entry per counted rep, in order)
  const an = raw.analysis || [];
  reps.filter(r => r.type === 'rep').forEach((r, k) => { const s = an[k]; if (s && s.seen) Object.assign(r, { lower: s.lower ?? null, lift: s.lift ?? null, line: s.line ?? null, sag: !!s.sag, lr: s.lr ?? null }); });
  // best rep: the cleanly counted one that went deepest (biggest range; highest for jumps)
  const good = reps.filter(r => r.ok);
  const score = r => r.rom ?? (r.air ?? 0) * 3 + (180 - (r.dip ?? 180));
  const best = (good.length ? good : reps.filter(r => r.type === 'rep')).reduce((m, r) => !m || score(r) > score(m) ? r : m, null);

  // pack: Float32Array [frame][joint][xyz]
  const J = new Float32Array(n * NJ * 3);
  S.forEach((F, i) => F.forEach((p, k) => { const o = (i * NJ + k) * 3; J[o] = p.x; J[o + 1] = p.y; J[o + 2] = p.z; }));
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  // framing: what's played (the reps, a moment either side), not the walk to and from the phone
  // a hold plays from getting into position to the end of the hold
  const ins = marks.filter(m => m.type === 'in'), outs = marks.filter(m => m.type === 'out' || m.type === 'end');
  const span = isHold && ins.length ? [Math.max(T[first], ins[0].t - 900), Math.min(T[lastI], (outs.length ? outs[outs.length - 1].t : T[lastI]) + 700)] : null;
  const pbA = reps.length ? reps[0].t0 - 700 : span ? span[0] : -Infinity, pbB = reps.length ? reps[reps.length - 1].t1 + 800 : span ? span[1] : Infinity;
  for (let i = 0; i < n; i++) if (shown[i] && T[i] >= pbA && T[i] <= pbB) for (const p of S[i]) { mn = [Math.min(mn[0], p.x), Math.min(mn[1], p.y), Math.min(mn[2], p.z)]; mx = [Math.max(mx[0], p.x), Math.max(mx[1], p.y), Math.max(mx[2], p.z)]; }
  if (mn[0] > 1e8) for (let i = 0; i < n; i++) if (shown[i]) for (const p of S[i]) { mn = [Math.min(mn[0], p.x), Math.min(mn[1], p.y), Math.min(mn[2], p.z)]; mx = [Math.max(mx[0], p.x), Math.max(mx[1], p.y), Math.max(mx[2], p.z)]; }
  return {
    exId: raw.exId, name: raw.name || '', key, flex, joint: jn, jointName: isHold ? 'body line' : prof?.name || '', useH, hold: isHold ? { ...raw.hold, line: span ? Math.round(median(Array.from(ang).filter((_, i) => T[i] >= span[0] + 900 && T[i] <= span[1] - 700 && present[i])) || 0) : null } : null, span,
    n, t: Float64Array.from(T), J, shown: Uint8Array.from(shown, b => b ? 1 : 0), ang, height,
    t0: T[first], t1: T[lastI], reps, swaps, dropped, flips, best: best ? best.i : null, bestK: best ? best.k : null, bones: L, full, tilt: Math.round(tilt),
    bounds: { min: mn, max: mx }, sideYaw, camYaw, headYaw, fwd: [fwdA.x, fwdA.y, fwdA.z], lat: [latA.x, latA.y, latA.z],
  };
}

// Pose at time t (ms, recording clock), interpolated, into out (Float32Array NJ*3). Returns the visibility 0..1.
export function poseAt(R, t, out) {
  const T = R.t, n = R.n;
  let lo = 0, hi = n - 1;
  if (t <= T[0]) hi = 0; else if (t >= T[n - 1]) lo = hi = n - 1;
  else { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } }
  const f = hi === lo ? 0 : (t - T[lo]) / ((T[hi] - T[lo]) || 1), a = lo * NJ * 3, b = hi * NJ * 3;
  for (let k = 0; k < NJ * 3; k++) out[k] = R.J[a + k] + (R.J[b + k] - R.J[a + k]) * f;
  return (R.shown[lo] ? 1 - f : 0) + (R.shown[hi] ? f : 0);
}
export const valueAt = (R, arr, t) => {
  const T = R.t; let lo = 0, hi = R.n - 1;
  if (t <= T[0]) return arr[0]; if (t >= T[hi]) return arr[hi];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
  return arr[lo] + (arr[hi] - arr[lo]) * (t - T[lo]) / ((T[hi] - T[lo]) || 1);
};
// map a time in rep a onto the matching moment of rep b (bottoms line up)
export function syncTime(a, b, t) {
  const p = t === a.tb ? 0.5 : t < a.tb ? 0.5 * (t - a.t0) / ((a.tb - a.t0) || 1) : 0.5 + 0.5 * (t - a.tb) / ((a.t1 - a.tb) || 1);
  const q = clamp(p, 0, 1);
  return q <= 0.5 ? b.t0 + (b.tb - b.t0) * q * 2 : b.tb + (b.t1 - b.tb) * (q - 0.5) * 2;
}
export const J_INDEX = I;
