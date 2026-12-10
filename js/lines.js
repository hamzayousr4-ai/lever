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

export const MUSCLE_WORDS = { pectoralis_major: 'chest', triceps_brachii: 'triceps', anterior_deltoid: 'front shoulders', lateral_deltoid: 'side shoulders', posterior_deltoid: 'rear shoulders', quadriceps: 'quads', gluteus_maximus: 'glutes', gluteus_medius: 'side glutes', hamstrings: 'hamstrings', gastrocnemius: 'calves', soleus: 'calves', rectus_abdominis: 'abs', transverse_abdominis: 'deep core', obliques: 'obliques', erector_spinae: 'lower back', latissimus_dorsi: 'lats', trapezius: 'upper back', serratus_anterior: 'serratus', hip_flexors: 'hip flexors', adductors: 'inner thighs', abductors: 'outer hips', forearm_flexors: 'forearms' };
const listWords = xs => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
// Voice-control answers, built only from sentences in the recorded coach voice (all listed by vcSentences below), so
// an answer never switches to the phone's own voice halfway through.
const setsW = k => `${k} ${k === 1 ? 'set' : 'sets'}.`;
export const plan = (id, sets, t) => `${name(id)} ${setsW(sets)} ${unit(id, t)}`;
export const setOf = (k, n) => `Set ${k} of ${n}.`;
export const stopWith = n => `Stop with ${n} left.`;
export const soFar = n => `${n} so far.`;
export const setsDone = n => `${n} ${n === 1 ? 'set' : 'sets'} done.`;
export const num = n => `${n}.`;
export const eachSide = n => `${n} each side.`;
export const secs = n => `${n <= 120 ? n : Math.round(n / 5) * 5} seconds.`;        // past two minutes, to the nearest 5
export const explain = id => { const e = EX[id]; return e.steps?.length ? e.steps.slice(0, 3).join(' ') : e.cues.map(cue).join(' '); };
export const muscles = id => { const e = EX[id]; const m = [...new Set([...e.primary, ...e.secondary].map(x => MUSCLE_WORDS[x]).filter(Boolean))].slice(0, 4); return m.length ? `It works the ${listWords(m)}.` : 'No muscle details for this one.'; };
export const VC_FIXED = ['Start a workout first.', 'Sorry, I didn’t catch that.', 'First up.', 'Next up.', 'Each set.', 'Added.', 'Taken off.',
  'Then the finisher, and the cool-down.', 'That’s the last one. Then the cool-down.', 'Calibration set. As many clean reps as you can, with about two in reserve.',
  'No target right now.', 'No sets logged yet on this exercise.', 'You’re not resting right now.', 'There’s no rest running.', 'You’re resting.',
  'Log the set first. Say log, then how many you did.', 'Rest starts after each set.', 'Paused.', 'Already paused.', 'Paused. Say Lever, resume, when you’re ready.',
  'Resuming.', 'We’re still going.', 'End the workout here? Yes or no.', 'Okay, workout closed.', 'Done. Workout saved.', 'We’re already training.',
  'Skip the warm-up? Yes or no.', 'Skip this exercise? Yes or no.', 'There’s nothing to skip right now.', 'Rate the exercise first.', 'Nothing to move on to yet.', 'Already going.',
  'Lever can’t go back to a finished exercise mid-session.', 'No exercise right now.', 'Adjust reps during a set.', 'Say Lever, complete set, to use the camera’s count.',
  'Log reps during a set.', 'This one is counted in reps.', 'The camera is still starting.', 'There’s no set running.', 'Start the hold first. Say Lever, start.',
  'Repeat a set while you’re on one.', 'There’s no set to repeat yet.', 'Nothing to repeat yet.', 'The camera is already on.', 'The camera coach isn’t available for this exercise.',
  'The camera coach works during a set.', 'Camera off.', 'The camera isn’t on.', 'No muscle details for this one.', 'Okay.', 'Okay, carrying on.', 'Sorry, that didn’t work.'];
// workout questions (minutes, counts, rank, week, session)
export const aboutMins = n => n < 1 ? 'Under a minute.' : `About ${n} ${n === 1 ? 'minute' : 'minutes'}.`;
export const minsToGo = n => n < 1 ? 'Less than a minute to go.' : `About ${n} ${n === 1 ? 'minute' : 'minutes'} to go.`;
export const exToGo = n => n === 0 ? 'This is the last exercise.' : `${n} ${n === 1 ? 'exercise' : 'exercises'} to go after this one.`;
export const exToday = n => `${n} ${n === 1 ? 'exercise' : 'exercises'} today.`;
export const setsToGo = n => n === 0 ? 'This is the last set.' : `${n} ${n === 1 ? 'set' : 'sets'} to go after this one.`;
export const pctTo = n => `${n} percent of the way to the next rank.`;
export const pctThrough = n => `You're ${n} percent through today's session.`;
export const weekOf = n => `Week ${n} of 6.`;
export const sessionName = n => `${n.replace(/&/g, 'and')}.`;
export const PHASE_NAMES = ['Assessment & calibration', 'Foundation', 'Progressive development', 'Movement progression', 'Consolidation', 'Performance review'];
export const SESSION_NAMES = ['Full body A', 'Full body B', 'Power, push & legs', 'Skill, back & hamstrings', 'Full body strength', 'Skill & endurance'];
export const RANK_SAY = ['Beginner one', 'Beginner two', 'Intermediate one', 'Intermediate two', 'Intermediate three', 'Advanced one', 'Advanced two', 'Advanced three', 'Elite'];
VC_FIXED.push('You’re welcome.', 'Let’s keep going.',
  'You can ask: what’s next, how much rest is left, how many sets are left, or how long is left. Say: add thirty seconds, log twelve, pause, resume, skip rest, or end workout. Ask me to explain this exercise, or what muscles it works.',
  'Paused. If it’s a sharp pain, or in a joint, stop this exercise. Say Lever, skip exercise, to move on. Or say Lever, resume, if it settles.',
  'Voice control off. Tap the mic to turn it back on.', 'Coach voice off. I’ll still answer when you ask.', 'Coach voice on.',
  'Use your phone’s volume buttons.', 'Lever doesn’t count calories. Clean reps and steady progress are what count here.',
  'Paused. Grab some water, and take a breath. Say Lever, resume, when you’re ready.',
  'You can swap it now. Pick an easier or harder option.', 'You can swap an exercise on its intro screen, before the first set.',
  'Warm-up.', 'Your rank.', 'That’s the top rank.', 'Today’s session.', 'Rest.', 'Each rest.', 'Cool-down.', 'Finisher.', 'Check-in.',
  'You’ve got this. One rep at a time.', 'Breathe. Steady reps, good form.', 'Strong work. Keep it going.', 'Almost there. Finish strong.');
export function vcSentences() {
  const s = new Set(), add = t => t.split(/(?<=[.!?])\s+/).forEach(x => x.trim() && s.add(x.trim()));
  VC_FIXED.forEach(add);
  for (let k = 1; k <= 8; k++) { add(setsW(k)); add(setsDone(k)); for (let n = k; n <= 8; n++) add(setOf(k, n)); }
  for (let n = 0; n <= 6; n++) add(stopWith(n));
  for (let n = 0; n <= 150; n++) { add(num(n)); add(soFar(n)); add(eachSide(n)); }
  for (let n = 0; n <= 600; n++) add(secs(n));
  for (const id of Object.keys(EX)) { add(name(id)); add(explain(id)); add(muscles(id)); for (let n = 0; n <= 150; n++) add(unit(id, n)); }
  for (let n = 0; n <= 150; n++) { add(aboutMins(n)); add(minsToGo(n)); }
  for (let n = 0; n <= 15; n++) { add(exToGo(n)); add(setsToGo(n)); add(exToday(n)); }
  for (let n = 0; n <= 100; n++) { add(pctTo(n)); add(pctThrough(n)); }
  for (let n = 1; n <= 6; n++) add(weekOf(n));
  PHASE_NAMES.forEach(n => add(sessionName(n))); SESSION_NAMES.forEach(n => add(sessionName(n))); RANK_SAY.forEach(n => add(`${n}.`));
  return [...s];
}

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
