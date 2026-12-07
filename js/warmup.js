// Guided warm-up: the week's mobility moves played one at a time. Each move has a short lead-in (what it is, how to
// do it, a 3-2-1), then runs as a timer, a rep pacer or a paced breath. The body on screen starts cold and warms up
// region by region as each move works it, until the whole body glows. Everything here is pure (time in, state out),
// so the screen can be rebuilt at any moment (reload, pause, background) and land in the same place.
import { mobilityFor } from './exercises.js';

// The body mesh's 17 bones: 0 pelvis, 1 abdomen, 2 chest, 3 neck, 4 head, 5/6 upper arms, 7/8 forearms, 9/10 hands,
// 11/12 thighs, 13/14 shins, 15/16 feet.
export const NB = 17;
const REG = {
  core: [0, 1], spine: [1, 2, 3], chest: [2], neck: [3, 4], shoulders: [2, 5, 6], arms: [5, 6, 7, 8], wrists: [7, 8, 9, 10],
  hips: [0, 11, 12], thighs: [11, 12], legs: [11, 12, 13, 14], calves: [13, 14, 15, 16],
};
// Per move: which regions it warms (the first ones most), a recorded coaching line, how it's paced.
// tempo: seconds per rep for rep moves. breath: a slow-breathing hold (4 s in, 4 s out). Lines must be recorded in
// the coach voice pack (tests/voicecues.test.mjs checks).
export const MOVES = {
  'jumping-jacks': { regions: ['legs', 'calves', 'shoulders', 'arms'], cue: 'Light on the balls of the feet.', works: 'Heart rate, legs, shoulders' },
  'inchworm': { tempo: 8, regions: ['thighs', 'shoulders', 'wrists', 'core'], cue: 'Keep legs straight.', works: 'Hamstrings, shoulders, core' },
  'worlds-greatest-stretch': { tempo: 10, regions: ['hips', 'spine', 'shoulders', 'thighs'], cue: 'Chest proud.', works: 'Hips, spine, shoulders' },
  'cat-cow': { breath: true, regions: ['spine', 'core', 'neck'], cue: 'Hands under shoulders, knees under hips.', works: 'Spine, one vertebra at a time' },
  'kneeling-wrist-stretch': { breath: true, regions: ['wrists'], cue: 'Stop if your wrists complain.', works: 'Wrists and forearms' },
  'leg-swing-front-to-back': { tempo: 2, regions: ['hips', 'thighs'], cue: 'Soft standing knee.', works: 'Hips and hamstrings' },
  'thread-the-needle': { tempo: 6, regions: ['spine', 'shoulders', 'neck'], cue: 'Hands under shoulders, knees under hips.', works: 'Upper back and shoulders' },
  'downward-dog-to-plank': { tempo: 4, regions: ['shoulders', 'wrists', 'calves', 'thighs'], cue: 'Legs straight, heels down, hips up.', works: 'Shoulders, calves, hamstrings' },
  'deep-squat-hold': { breath: true, regions: ['hips', 'legs', 'calves'], cue: 'Hips below knees if comfortable.', works: 'Hips, knees, ankles' },
  'thoracic-bridge': { tempo: 6, regions: ['spine', 'chest', 'shoulders', 'hips'], cue: 'Push your hips up high.', works: 'Upper back, chest, hips' },
  'low-lunge-to-half-split': { tempo: 6, regions: ['hips', 'thighs', 'legs'], cue: 'Front shin near vertical.', works: 'Hip flexors and hamstrings' },
  'frog-stretch': { breath: true, regions: ['hips', 'thighs'], cue: 'Breathe slowly.', works: 'Inner thighs and hips' },
};
const FALLBACK = { regions: ['core'], cue: 'Breathe.', works: 'Mobility' };

export const INTRO = 4.5, LEAD = 5, OUTRO = 3.2;

// '45 s' / '60 s' → timed; '5 reps' → reps; '3 per side' → reps on each side
export function parseTarget(t) {
  let m = /^(\d+)\s*s\b/.exec(t); if (m) return { kind: 'time', secs: +m[1] };
  m = /^(\d+)\s*per side/.exec(t); if (m) return { kind: 'reps', reps: +m[1], sides: 2 };
  m = /^(\d+)\s*reps?/.exec(t); if (m) return { kind: 'reps', reps: +m[1], sides: 1 };
  return { kind: 'time', secs: 30 };
}
// bone weights for a move: the first region counts fully, later ones a little less
function bonesFor(regions) {
  const w = new Float32Array(NB);
  regions.forEach((r, k) => { for (const b of REG[r] || []) w[b] = Math.max(w[b], 1 - k * 0.12); });
  return w;
}

export function buildFlow(week) {
  const mob = mobilityFor(week);
  let t = INTRO;
  const steps = mob.list.map(([img, name, target], i) => {
    const M = MOVES[img] || FALLBACK, p = parseTarget(target);
    const sides = p.sides || 1, tempo = M.tempo || 4;
    const dur = p.kind === 'time' ? p.secs : p.reps * sides * tempo;
    const s = { i, img, name, target, ...p, sides, tempo, breath: !!M.breath && p.kind === 'time', cue: M.cue, works: M.works, w: bonesFor(M.regions),
      lead0: t, t0: t + LEAD, dur };
    t = s.t0 + dur; s.t1 = t;
    return s;
  });
  return { focus: mob.focus, steps, total: t, end: t + OUTRO };
}

// where the warm-up is at time t (seconds since it started)
export function flowAt(F, t) {
  if (t < INTRO) return { phase: 'intro', i: 0, t };
  for (const s of F.steps) {
    if (t < s.t0) return { phase: 'lead', i: s.i, left: s.t0 - t, t };
    if (t < s.t1) {
      const e = t - s.t0, out = { phase: 'move', i: s.i, e, left: s.t1 - t, frac: e / s.dur, t };
      if (s.kind === 'reps') { const per = s.dur / s.sides; out.side = Math.min(s.sides - 1, Math.floor(e / per)); out.rep = Math.min(s.reps, Math.floor((e - out.side * per) / s.tempo) + 1); out.repFrac = ((e - out.side * per) % s.tempo) / s.tempo; }
      if (s.breath) { const c = e % 8; out.inhale = c < 4; out.breath = c < 4 ? c / 4 : 1 - (c - 4) / 4; }
      return out;
    }
  }
  if (t < F.end) return { phase: 'done', i: F.steps.length - 1, e: t - F.total, t };
  return { phase: 'over', i: F.steps.length - 1, t };
}
// the time to jump to for "next move" (the start of the next move's lead-in, or the finish)
export function nextStart(F, t) { const s = F.steps.find(s => s.lead0 > t + 0.01); return s ? s.lead0 : F.total; }

// heat per bone (0 cold … 1 warm) at time t: every move adds warmth to the parts it works as it goes, the whole
// body warms a little with the overall effort, and at the finish everything is warm
export function heatAt(F, t, out = new Float32Array(NB)) {
  const all = Math.min(1, Math.max(0, (t - INTRO) / (F.total - INTRO)));
  out.fill(0.28 * all);
  for (const s of F.steps) {
    const p = t >= s.t1 ? 1 : t <= s.t0 ? 0 : (t - s.t0) / s.dur;
    if (p > 0) for (let b = 0; b < NB; b++) out[b] += s.w[b] * 0.62 * p;
  }
  const fin = t >= F.total ? Math.min(1, (t - F.total) / 1.2) : 0;
  for (let b = 0; b < NB; b++) out[b] = Math.min(1, out[b] + (1 - out[b]) * fin);
  out[4] = Math.min(out[4], out[3]);          // the head follows the neck
  return out;
}
// one number for the screen: how warm the body is overall (head excluded)
export function readiness(h) { let s = 0; for (let b = 0; b < NB; b++) if (b !== 4) s += Math.min(1, h[b]); return Math.round(100 * s / (NB - 1)); }

// what the coach says, and when, for move s (times relative to the warm-up start). Only lines from the recorded voice
// pack: the move's name is said when the pack has it.
export function events(F, nameLine) {
  const ev = [];
  for (const s of F.steps) {
    const nm = nameLine(s.name);
    const tgt = s.kind === 'time' ? `${s.secs} seconds.` : s.sides > 1 ? `${s.reps} each side.` : `${s.reps} ${s.reps === 1 ? 'rep' : 'reps'}.`;
    ev.push({ t: s.lead0, k: `lead${s.i}`, say: [nm, s.cue, tgt].filter(Boolean).join(' '), sfx: 'swell' });
    for (const d of [3, 2, 1]) ev.push({ t: s.t0 - d, k: `tick${s.i}-${d}`, sfx: 'tick' });
    ev.push({ t: s.t0, k: `go${s.i}`, say: 'Go!', sfx: 'go' });
    if (s.kind === 'reps' && s.sides > 1) ev.push({ t: s.t0 + s.dur / 2, k: `sw${s.i}`, say: 'Switch sides.', sfx: 'go' });
    if (s.kind === 'reps' && s.tempo >= 4) for (let r = 1; r < s.reps * s.sides; r++) if (!(s.sides > 1 && r === s.reps)) ev.push({ t: s.t0 + r * s.tempo, k: `rep${s.i}-${r}`, sfx: 'rep' });
    if (s.kind === 'time' && s.secs >= 40) ev.push({ t: s.t0 + s.secs / 2, k: `half${s.i}`, say: 'Halfway.' });
    if (s.breath && s.cue !== 'Breathe slowly.') ev.push({ t: s.t0 + Math.min(8, s.secs / 3), k: `br${s.i}`, say: 'Breathe slowly.' });
    if (s.kind === 'time' && s.secs >= 20) ev.push({ t: s.t1 - 5, k: `five${s.i}`, say: 'Five more seconds!' });
  }
  ev.push({ t: F.total, k: 'done', say: "Nice work. Let's get to work.", sfx: 'ignite' });
  return ev.sort((a, b) => a.t - b.t);
}
