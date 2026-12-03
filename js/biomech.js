// Movement analysis: reads the pose the camera coach already tracks and describes each rep and the set as a
// whole (range, depth, lowering/lifting time, body line, trunk lean, sway, left/right where both sides are
// clearly seen), then picks at most two coaching notes for the end of the set.
//
// Ground rules:
// - It never counts reps. The rep counter (repcount.js) decides what a rep is; this only measures them.
// - Every number says where it came from: 'seen' = measured from the 2D picture with the joints clearly visible
//   (a side-on view, where 2D angles are trustworthy); 'est' = MediaPipe's 3D estimate (the depth axis is
//   inferred by the model, so treat it as approximate). A body part that is hidden gives null plus a reason,
//   never a guess, and frames with nobody in view are gaps, not interpolated.
// - Notes need enough clean reps and a clear pattern; anything borderline stays silent.
// - Pure logic, no browser APIs, so it runs in tests and the benchmark.
import { PROFILES, profileFor, angle, uprightPose } from './repcount.js';

const J = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28] };
const SEEN = 0.85;                       // landmark visibility to call a joint clearly seen
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - (b.z || 0) });
const ang3 = (a, b, c) => { const u = sub(a, b), v = sub(c, b), d = Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z) || 1; return Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y + u.z * v.z) / d))) * 180 / Math.PI; };
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
const sd = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)) : 0; };
// uneven on purpose (one leg or arm works): no left/right reading within a rep
const ONE_SIDED = new Set(['sl_bridge', 'sl_bridge_pause', 'split_squat', 'bss', 'bss_tempo', 'pistol', 'pistol_tempo', 'shrimp', 'cossack', 'rev_lunge', 'sl_rdl_reps', 'archer_pu', 'archer_tempo']);
const r1 = v => v == null ? null : Math.round(v * 10) / 10;

// The end-of-set notes. Fixed sentences (the coach's voice is pre-recorded), most useful first.
export const NOTES = {
  shallower: 'Your last few reps got shallower. Keep full depth, or finish the set there.',
  lower_hips: 'Your hips stopped rising as high on the last reps. Squeeze to the top, or finish the set there.',
  sag_late: 'Your hips started to sag on the later reps. Brace your stomach and squeeze your glutes.',
  lean_late: 'Your chest tipped forward more on the later reps. Keep it tall.',
  rushed: 'You are dropping fast on the way down. Take about two seconds to lower.',
  sped_up: 'You sped up as the set went on. Keep the lowering slow and controlled.',
  uneven: 'Your depth changed a lot from rep to rep. Aim for the same depth every time.',
  sides: 'Your left and right sides moved differently. Slow down and keep them even.',
  side_gap: 'One side went noticeably less deep than the other. Slow down and match them.',
  steady: 'Steady depth and tempo on every rep. Nice work.',
};

export class SetAnalyzer {
  constructor(exId, { aspect = 4 / 3, rot = 0 } = {}) {
    this.exId = exId; this.key = profileFor(exId); this.p = PROFILES[this.key]; this.aspect = aspect; this.rot = rot;
    this.win = []; this.reps = []; this.frames = 0; this.gaps = 0; this.lastT = null;
    this.flex = this.p?.dir === 'flex';
  }
  // One camera frame. lm: 33 image landmarks (or null when nobody is in view), world: 33 3D landmarks (metres).
  frame(t, lm, world) {
    if (!this.p || this.p.signal === 'height') return;   // jumps and burpees: the counter's hip-height reading is all there is
    this.frames++; this.lastT = t;
    if (!lm) { this.gaps++; this.win.push({ t, gap: true }); return; }
    let aspect = this.aspect;
    if (this.rot) { const u = uprightPose(lm, world, aspect, this.rot); lm = u.lm; world = u.world; aspect = u.aspect; }
    const W = world && world.length === 33 ? world : null, vis = i => (lm[i]?.visibility ?? 1) >= SEEN;
    const [a, b, c] = this.p.joint.map(n => J[n]);
    const f = { t };
    // the counted joint, each side: 2D when all three joints are clearly seen, 3D estimate always (if given)
    for (const s of [0, 1]) {
      f['a2' + s] = vis(a[s]) && vis(b[s]) && vis(c[s]) ? angle(lm[a[s]], lm[b[s]], lm[c[s]], aspect) : null;
      f['a3' + s] = W ? ang3(W[a[s]], W[b[s]], W[c[s]]) : null;
    }
    // which way the body faces: 0 = square to the camera (both sides comparable in 2D), 90 = side-on
    if (W) { const v = sub(W[12], W[11]); f.yaw = Math.atan2(Math.abs(v.z), Math.abs(v.x) || 1e-6) * 180 / Math.PI; }
    // the side facing the camera, for single-number readings
    const sv = s => [J.shoulder, J.hip, J.knee, J.ankle].reduce((t, q) => t + (lm[q[s]]?.visibility ?? 0), 0);
    const s = sv(0) >= sv(1) ? 0 : 1; f.s = s;
    const seenLine = vis(J.shoulder[s]) && vis(J.hip[s]) && vis(J.ankle[s]);
    // body line shoulder-hip-ankle (push-ups) and whether the hips are below it (sagging)
    if (this.key === 'push') {
      if (seenLine) {
        const sh = lm[J.shoulder[s]], hp = lm[J.hip[s]], an = lm[J.ankle[s]];
        f.line = angle(sh, hp, an, aspect); f.lineSrc = 'seen';
        const yOn = sh.y + (an.y - sh.y) * ((hp.x - sh.x) / ((an.x - sh.x) || 1e-6)); f.sag = hp.y > yOn;
      } else if (W) { f.line = ang3(W[J.shoulder[s]], W[J.hip[s]], W[J.ankle[s]]); f.lineSrc = 'est'; }
    }
    // trunk lean from vertical (squats): shoulder over hip
    if (this.key === 'squat' || this.key === 'hinge') {
      if (vis(J.shoulder[s]) && vis(J.hip[s])) { const sh = lm[J.shoulder[s]], hp = lm[J.hip[s]]; f.lean = Math.atan2(Math.abs((sh.x - hp.x) * aspect), Math.abs(hp.y - sh.y)) * 180 / Math.PI; f.leanSrc = 'seen'; }
      else if (W) { const v = sub(W[J.shoulder[s]], W[J.hip[s]]); f.lean = Math.atan2(Math.hypot(v.x, v.z), Math.abs(v.y)) * 180 / Math.PI; f.leanSrc = 'est'; }
    }
    // hips' sideways position, per body length, for sway (balance)
    if (vis(J.hip[0]) || vis(J.hip[1])) {
      const hp = { x: (lm[23].x + lm[24].x) / 2 * aspect, y: (lm[23].y + lm[24].y) / 2 }, sh = { x: (lm[11].x + lm[12].x) / 2 * aspect, y: (lm[11].y + lm[12].y) / 2 }, an = { x: (lm[27].x + lm[28].x) / 2 * aspect, y: (lm[27].y + lm[28].y) / 2 };
      f.hx = hp.x / ((Math.hypot(sh.x - hp.x, sh.y - hp.y) + Math.hypot(hp.x - an.x, hp.y - an.y)) || 1);
    }
    this.win.push(f);
    if (this.win.length > 2400) this.win.splice(0, 600);   // no rep for 2 minutes: keep memory bounded
  }
  // The counter just counted a rep at time t: measure it from the frames since the last one.
  rep(t, extra = {}) {
    const W = this.win; this.win = W.slice(-2);   // keep the last frames: the next rep starts from here
    const fr = W.filter(f => !f.gap), cover = W.length ? fr.length / W.length : 0;
    const r = { i: this.reps.length + 1, t: Math.round(t), dur: W.length > 1 ? (W[W.length - 1].t - W[0].t) / 1000 : null, cover: r1(cover), ...extra };
    if (!this.p || fr.length < 6 || cover < 0.6) { r.seen = false; r.why = !this.p ? 'not analysed' : 'body out of view for most of the rep'; this.reps.push(r); return r; }
    r.seen = true;
    // primary angle trace: 2D on the visible side when clearly seen for most frames, else the 3D estimate
    const s = med(fr.map(f => f.s)) ?? 0, k2 = 'a2' + s, n2 = fr.filter(f => f[k2] != null).length;
    const use2 = n2 >= 0.7 * fr.length, src = use2 ? 'seen' : fr.some(f => f.a30 != null) ? 'est' : null;
    if (!src) { r.seen = false; r.why = 'joint not visible'; this.reps.push(r); return r; }
    const tr = fr.map(f => ({ t: f.t, a: use2 ? f[k2] : (f.a30 + f.a31) / 2 })).filter(x => x.a != null && !Number.isNaN(x.a));
    const as = tr.map(x => x.a), lo = Math.min(...as), hi = Math.max(...as);
    const bottom = this.flex ? lo : hi, top = this.flex ? hi : lo, ib = as.indexOf(bottom), rom = hi - lo;
    Object.assign(r, { src, rom: r1(rom), bottom: r1(bottom), top: r1(top) });
    // timing: from leaving the top (15% of the range) to the bottom, and back
    const near = x => Math.abs(x.a - top) <= 0.15 * rom;
    let i0 = ib; while (i0 > 0 && !near(tr[i0 - 1])) i0--;
    let i1 = ib; while (i1 < tr.length - 1 && !near(tr[i1 + 1])) i1++;
    const down = i0 > 0 ? (tr[ib].t - tr[i0 - 1].t) / 1000 : null, up = i1 < tr.length - 1 ? (tr[i1 + 1].t - tr[ib].t) / 1000 : null;
    // bending joints (push-ups, squats) lower on the way down; bridges lift on the way "down" in angle terms.
    // Timing needs ~10+ frames a second; a slow phone gives none rather than a coarse guess.
    const dt = med(tr.slice(1).map((x, i) => x.t - tr[i].t));
    if (dt > 110) { r.lower = r.lift = null; r.timeWhy = `camera ran at ${Math.round(1000 / dt)} frames a second: too slow to time`; }
    else if (this.flex) { r.lower = r1(down); r.lift = r1(up); } else { r.lift = r1(down); r.lower = r1(up); }
    // left/right: only from frames where both sides are clearly seen AND the body squarely faces the camera (at an
    // angle, perspective alone makes the near and far limb look different); never from the 3D guess, and not for
    // one-sided exercises, which are uneven on purpose (their two sides are compared set against set instead)
    const both = fr.filter(f => f.a20 != null && f.a21 != null && f.yaw != null && f.yaw < 25);
    if (ONE_SIDED.has(this.exId)) { r.lr = null; r.lrWhy = 'one-sided exercise: sides compared set against set'; }
    else if (both.length >= 0.6 * fr.length && both.length >= 6) {
      const pk = this.flex ? both.reduce((m, f) => Math.min(m, (f.a20 + f.a21) / 2), 1e9) : both.reduce((m, f) => Math.max(m, (f.a20 + f.a21) / 2), -1e9);
      const atPk = both.filter(f => Math.abs((f.a20 + f.a21) / 2 - pk) <= 10);
      r.lr = r1(mean(atPk.map(f => f.a20 - f.a21))); r.lrSrc = 'seen';
      if (Math.abs(r.lr) > 40) { r.lr = null; r.lrWhy = 'sides disagree too much to be real: likely a tracking error'; }
    } else { r.lr = null; r.lrWhy = 'needs both sides clearly seen, facing the camera'; }
    // body line (worst point of the rep) and sag, push-ups
    const ln = fr.filter(f => f.line != null);
    if (ln.length >= 0.5 * fr.length) { r.line = r1(Math.min(...ln.map(f => f.line))); r.lineSrc = ln.filter(f => f.lineSrc === 'seen').length >= 0.5 * ln.length ? 'seen' : 'est'; r.sag = ln.filter(f => f.sag).length >= 0.3 * ln.length && r.line < 160; }
    // trunk lean at the bottom (squats)
    const le = fr.filter(f => f.lean != null);
    if (le.length >= 0.5 * fr.length) { const bt = tr[ib].t; const near5 = le.filter(f => Math.abs(f.t - bt) < 300); r.lean = r1(mean((near5.length ? near5 : le).map(f => f.lean))); r.leanSrc = le[0].leanSrc; }
    // sway: sideways travel of the hips during the rep, per body length
    const hx = fr.filter(f => f.hx != null).map(f => f.hx);
    if (hx.length >= 6) r.sway = Math.round((Math.max(...hx) - Math.min(...hx)) * 100) / 100;
    this.reps.push(r); return r;
  }
  // The whole set, plus up to two notes worth saying.
  summary() {
    const R = this.reps.filter(r => r.seen), n = R.length, out = { ex: this.exId, reps: this.reps.length, analysed: n, frames: this.frames, gaps: this.gaps };
    if (!this.p || this.p.signal === 'height') { out.why = 'this exercise is counted from hip height only'; out.notes = []; return out; }
    const vals = k => R.map(r => r[k]).filter(v => v != null);
    out.rom = r1(mean(vals('rom'))); out.romVar = n > 1 && out.rom ? r1(100 * sd(vals('rom')) / out.rom) : null;
    out.lower = r1(med(vals('lower'))); out.lift = r1(med(vals('lift')));
    out.src = R.filter(r => r.src === 'seen').length >= n / 2 ? 'seen' : 'est';
    out.lr = vals('lr').length ? r1(med(vals('lr'))) : null;
    out.notes = n >= 4 ? notes(this, R) : [];
    return out;
  }
}

// Candidate notes, each with a confidence 0..1; keep those >= 0.6, best two. Thresholds are deliberately wide
// (they fire on a clear pattern, not on noise between reps) and say nothing about form the counter already
// cues rep by rep, except as a trend across the set.
function notes(A, R) {
  const n = R.length, third = Math.max(2, Math.floor(n / 3)), first = R.slice(0, third), last = R.slice(-third);
  const m = (rs, k) => mean(rs.map(r => r[k]).filter(v => v != null)), seenShare = R.filter(r => r.src === 'seen').length / n;
  const trust = 0.75 + 0.25 * seenShare;      // 2D side-on readings count for more than 3D estimates
  const out = [], add = (id, conf, data) => conf >= 0.6 && out.push({ id, text: NOTES[id], conf: Math.round(Math.min(1, conf) * 100) / 100, ...data });
  const romAll = m(R, 'rom');
  // depth fading: bending exercises reach less far at the bottom; bridges stop extending as far
  if (n >= 5 && romAll) {
    const d = A.flex ? m(last, 'bottom') - m(first, 'bottom') : m(first, 'bottom') - m(last, 'bottom');
    if (d >= 12 && d >= 0.2 * romAll) add(A.flex ? 'shallower' : 'lower_hips', trust * Math.min(1, 0.55 + d / 60), { by: r1(d) });
  }
  // hips sagging only later in the set (the counter cues each sagging rep; this is the fatigue pattern)
  if (A.key === 'push' && n >= 5) {
    const s1 = first.filter(r => r.sag).length / first.length, s2 = last.filter(r => r.sag).length / last.length;
    if (s2 >= 0.6 && s1 <= 0.2) add('sag_late', trust * (0.5 + s2 / 2));
  }
  // chest tipping forward later in the set (squats)
  if ((A.key === 'squat') && n >= 5) { const d = m(last, 'lean') - m(first, 'lean'); if (d >= 12) add('lean_late', trust * Math.min(1, 0.5 + d / 40), { by: r1(d) }); }
  // lowering time: dropping (median under half a second) or speeding up as the set goes on
  const lw = R.map(r => r.lower).filter(v => v != null);
  if (lw.length >= 4) {
    const ml = med(lw);
    if (ml < 0.5 && A.key !== 'bridge') add('rushed', trust * (0.6 + (0.5 - ml)), { lower: ml });
    else if (n >= 6) { const a = m(first, 'lower'), b = m(last, 'lower'); if (a && b && a >= 0.9 && b <= 0.6 * a) add('sped_up', trust * Math.min(1, 0.4 + (a - b) / a), { from: r1(a), to: r1(b) }); }
  }
  // depth all over the place
  const rv = R.map(r => r.rom).filter(v => v != null);
  if (rv.length >= 5 && romAll) { const cv = sd(rv) / romAll; if (cv >= 0.25) add('uneven', trust * Math.min(1, 0.4 + cv)); }
  // left/right (only measured from clearly seen 2D, both sides): consistent gap of 15+ degrees
  const lr = R.map(r => r.lr).filter(v => v != null);
  if (lr.length >= 4) { const g = med(lr), same = lr.filter(v => Math.sign(v) === Math.sign(g) && Math.abs(v) >= 10).length / lr.length; if (Math.abs(g) >= 15 && same >= 0.75) add('sides', 0.5 + same / 2, { by: r1(g) }); }
  out.sort((a, b) => b.conf - a.conf);
  // all clean: say so (only when depth and timing were both measured, both steady, and nothing above fired)
  if (!out.length && n >= 5 && rv.length >= 5 && lw.length >= 5 && sd(rv) / romAll < 0.12 && sd(lw) < 0.35) add('steady', trust * 0.8);   // it says "tempo": needs timing
  return out.slice(0, 2);
}

// One-sided exercises filmed side by side (left set then right set): compare the two sides' depth.
export function compareSides(a, b) {
  if (!a || !b || a.analysed < 3 || b.analysed < 3 || a.rom == null || b.rom == null) return null;
  const gap = Math.abs(a.rom - b.rom), big = Math.max(a.rom, b.rom);
  return gap >= 15 && gap >= 0.2 * big ? { id: 'side_gap', text: NOTES.side_gap, conf: Math.min(1, 0.55 + gap / 60), left: a.rom, right: b.rom } : null;
}
