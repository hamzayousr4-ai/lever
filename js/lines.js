// Everything the coach says. Every sentence the app can speak is listed here so a natural voice
// can be pre-recorded for it (scripts/build-voice.py). Unknown sentences fall back to the device voice.
import { EX } from './exercises.js';
import { PROFILES, VARIANTS, ANGLE_CUE, BODY_CUE } from './repcount.js';
import { NOTES } from './biomech.js';
import { SETUP_LINES } from './framing.js';
import { HOLDS } from './holds.js';
import { CAM_LINES } from './camera.js';
import { MOVES as WARM_MOVES } from './warmup.js';
import { MOBILITY } from './exercises.js';

// How names should sound (display spelling -> spoken spelling).
export const SAY_AS = { Hamza: 'Humza' };
export const pronounce = t => Object.entries(SAY_AS).reduce((x, [a, b]) => x.replace(new RegExp(`\\b${a}\\b`, 'g'), b), t);

export const spokenName = id => EX[id].name.replace(/\s*\(.*\)\s*/g, '').replace(/,.*$/, '').trim();
const end = s => /[.!?]$/.test(s) ? s : s + '.';
const unit = (id, n) => `${n} ${EX[id].type === 'hold' ? (EX[id].uni ? 'seconds each side' : 'seconds') : (EX[id].uni ? 'each side' : n === 1 ? 'rep' : 'reps')}.`;

export const ENCOURAGE = [
  'Strong set.', 'Nice, clean reps.', "That's the standard. Keep it up.", 'Good work. Breathe and recover.',
  "You're getting stronger every session.", 'Great control on that one.', 'Solid. Shake it out.',
  'That was a quality set.', 'Well done. Same focus on the next one.', 'Love the effort. Rest up.'
];
const LINES = {
  warm: "Six minutes of warm-up. Move smoothly and wake up those wrists.",
  calib: 'First set is a calibration set. Go until you have about two good reps left.',
  trialLead: "You're close to the next level. You can try a trial set.",
  trialStart: 'Trial set. Quality over quantity.',
  trialPass: 'Trial passed! You just earned the next level.',
  trialFail: 'Good attempt. Not yet. Back to your work sets.',
  count: 'Three, two, one.',
  ten: 'Ten seconds.',
  half: 'Halfway. Stay tight.',
  five: 'Five more seconds!',
  time: 'Time! Great hold.',
  switch: 'Switch sides.',
  right: 'Right side.',
  rate: 'Nice work. Quick rating.',
  superset: 'Superset.',
  target: 'Target reached!',
  last: 'Last set. Make it count!',
  finIntro: 'Finisher time! Every minute on the minute. Do the reps, then rest until the next minute starts.',
  go: 'Go!',
  lastRound: 'Last round!',
  finDone: 'Finisher done. Great effort.',
  done: "Session complete. That's another one in the bank. Recover well.",
  doneUp: 'Session complete, and you levelled up today. Great work!',
  hello: "I'm your Lever coach. Let's get to work."
};
export const line = k => LINES[k];
// Lines that use his name
export const hey = n => `Let's go, ${n}!`;
export const nice = n => `Great work today, ${n}.`;
export const greet = n => `Hey ${n}!`;
export const proud = n => `Nice one, ${n}.`;
export const setLine = n => `Set ${n}. Let's go!`;
export function intro(it, lead = '') {
  const e = EX[it.id];
  return [end(spokenName(it.id)), `${it.sets} ${it.sets === 1 ? 'set' : 'sets'}.`, unit(it.id, it.target), lead, end(e.cues[0])].filter(Boolean).join(' ');
}
export const target = (id, n) => unit(id, n);
export const cue = c => end(c);
export const name = id => end(spokenName(id));
let lastEnc = -1;
export function encourage(n) { if (n && Math.random() < 0.2) return proud(n); let i; do { i = Math.floor(Math.random() * ENCOURAGE.length); } while (i === lastEnc); lastEnc = i; return ENCOURAGE[i]; }

// The full script, for pre-recording.
export function allSentences(names = ['Hamza']) {
  const s = new Set();
  const add = t => t.split(/(?<=[.!?])\s+/).forEach(x => x.trim() && s.add(x.trim()));
  Object.values(LINES).forEach(add); ENCOURAGE.forEach(add);
  for (const id of Object.keys(EX)) { add(name(id)); EX[id].cues.forEach(c => add(cue(c))); }
  for (let k = 1; k <= 5; k++) add(`${k} ${k === 1 ? 'set' : 'sets'}.`);
  for (let k = 1; k <= 5; k++) add(setLine(k));
  for (let n = 1; n <= 90; n++) for (const u of [n === 1 ? 'rep' : 'reps', 'seconds', 'each side', 'seconds each side']) add(`${n} ${u}.`);
  for (const p of Object.values(PROFILES)) add(cue(p.cueShallow));
  add(cue('Hips are sagging — squeeze your glutes')); add(cue('Hips too high — flatten out'));
  add('Not counted.'); CAM_LINES.forEach(add); for (const h of Object.values(HOLDS)) { add(cue(h.cue)); }
  ['Calibrated. New working target.', 'Trial passed. Level-up confirmed at the end of the session.', 'Not yet. Stay at this level and keep building.', 'Last set removed. Log it again.', 'Round marked missed.'].forEach(add); add(cue(ANGLE_CUE)); for (const c of Object.values(BODY_CUE)) add(cue(c)); for (const n of Object.values(NOTES)) add(cue(n)); for (const n of Object.values(SETUP_LINES)) add(cue(n)); for (const v of Object.values(VARIANTS)) add(cue(v.cue));
  for (const n of names) [hey, nice, greet, proud].forEach(f => add(f(n)));
  // warm-up: each move's coaching line, and its name (said once it's recorded)
  for (const m of Object.values(WARM_MOVES)) add(m.cue);
  for (const w of Object.values(MOBILITY)) for (const [, n] of w.list) add(cue(n));
  add("Nice work. Let's get to work."); add('Move smoothly and wake up those wrists.');
  add('Level up.'); add('New rank.'); add('Rank up!');
  add('Proven!'); add('Target reached!');
  for (const r of ['Beginner two', 'Intermediate one', 'Intermediate two', 'Intermediate three', 'Advanced one', 'Advanced two', 'Advanced three', 'Elite']) add(`This one counts toward ${r}.`);
  for (const r of ['Beginner one', 'Beginner two', 'Intermediate one', 'Intermediate two', 'Intermediate three', 'Advanced one', 'Advanced two', 'Advanced three', 'Elite']) add(`${r}.`); for (let n = 2; n <= 49; n++) add(`You're now level ${n}.`);
  for (const r of ['Rookie', 'Prospect', 'Athlete', 'Contender', 'Challenger', 'Elite', 'Master', 'Grandmaster', 'Legend']) add(`${r}.`);
  return [...s];
}
