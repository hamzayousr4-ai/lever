// Turns what was said after "Lever" into one workout intent, locally and instantly (no network, no AI model).
// The recogniser only knows the words in VOCAB, so the text is short and predictable; the rules below map many ways
// of saying the same thing onto one intent. Anything unclear returns { intent: 'unknown' } and does nothing.
// Intents that end or skip something are marked `confirm`: the app asks "yes or no" before doing them.

const ONES = { zero: 0, oh: 0, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, couple: 2 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// Words that sound like "lever": in the vocabulary so the recogniser can tell them apart when it checks a wake-up.
const DECOYS = 'never clever level eleven ever whatever leave her love believe lover liver leather letter later lower seven heaven even fever forever lemon';
// Words the recogniser listens for (everything else becomes "[unk]").
export const VOCAB = [...new Set(`lever what what's is next exercise my the a an of to for and on it this that me i do does have how many much more left long
  rest timer seconds second minute minutes half add give another extra plus remove take off minus less cut skip start go pause stop hold wait
  resume continue keep going carry back end finish finished quit workout session set exercise rep reps log complete completed done did
  target goal explain describe instructions instruction tell about muscles work works working repeat say again last previous move camera
  coach coaching enable disable turn open close held yes yeah yep no nope cancel never mind need should ready up comes after cue tip sure confirm
  ${Object.keys(ONES).join(' ')} ${Object.keys(TENS).join(' ')} hundred
  ${DECOYS}`.split(/\s+/).filter(Boolean))];

// "twenty five" → 25, "a minute" → handled by the caller; returns [number, index after it] or null
function number(w, i) {
  if (w[i] === 'half' && w[i + 1] === 'a' && /^minutes?$/.test(w[i + 2] || '')) return [30, i + 2, 'sec'];
  if (w[i] in TENS) { let n = TENS[w[i]], j = i + 1; if (w[j] in ONES && ONES[w[j]] < 10 && ONES[w[j]] > 0 && w[j] !== 'a' && w[j] !== 'an') { n += ONES[w[j]]; j++; } return [n, j]; }
  if (w[i] in ONES) { let n = ONES[w[i]], j = i + 1; if (w[j] === 'hundred') { n *= 100; j++; } if (w[i] === 'couple' && w[j] === 'of') j++; return [n, j]; }
  if (/^\d+$/.test(w[i] || '')) return [+w[i], i + 1];
  return null;
}
// first "<number> <unit>" in the words: { n, unit: 'sec' | 'rep' | null }
function amount(w) {
  for (let i = 0; i < w.length; i++) {
    const r = number(w, i); if (!r) continue;
    const [n, j, forced] = r;
    if (forced === 'sec') return { n, unit: 'sec' };
    const u = w[j] || '';
    if (/^seconds?$/.test(u)) return { n, unit: 'sec' };
    if (/^minutes?$/.test(u)) return { n: n * 60, unit: 'sec' };
    if (/^reps?$/.test(u)) return { n, unit: 'rep' };
    if (w[i] !== 'a' && w[i] !== 'an') return { n, unit: null };
  }
  return null;
}

export function parse(text) {
  const t = ` ${String(text || '').toLowerCase().replace(/whats/g, "what's").replace(/\[unk\]/g, ' ').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  let w = t.trim().split(' ').filter(Boolean);
  const at = w.lastIndexOf('lever'); if (at >= 0) w = w.slice(at + 1);       // only what was said after "Lever"
  const has = re => re.test(t), amt = amount(w);
  const R = (intent, extra = {}) => ({ intent, ...extra, text: w.join(' ') });
  if (!w.length) return R('none');

  // answers to "yes or no?"
  if (/^ (yes|yeah|yep|sure|confirm|do it)( please)? $/.test(t)) return R('yes');
  if (/^ (no|nope|cancel|never mind|don't)( thanks)? $/.test(t)) return R('no');

  // questions first, so "what's my next exercise" never becomes "next exercise"
  if (has(/ what('s| is)? (my )?next| what comes (next|after)| next (exercise|one) is what /)) return R('whatsNext');
  if (has(/ how (much|long)( rest)?( is| have i)? (left|got left)| rest left | time left /)) return R('restLeft');
  if (has(/ how many (reps )?(have i|did i) (done|do|did|got)| how many have i | how many reps( \w+){0,3} (done|did) /)) return R('repsDone');
  if (has(/ (what's|what is) (my |the )?(target|goal)| how many (more )?(do|should) i (need|do)| how many more | target /)) return R('target');
  if (has(/ muscles? | what does (this|it) work| what (it|this) works /)) return R('muscles');
  if (has(/ (repeat|say) (the )?(instructions?|cues?)| instructions? /)) return R('instructions');
  if (has(/ explain| describe| how do i do| tell me about /)) return R('explain');
  if (has(/ (repeat|say) (that|it)( again)?| say again| repeat (the )?(last )?(cue|tip|coaching|instruction)|^ repeat $| what did you say /)) return R('repeatLast');

  // camera coach
  if (has(/ (enable|turn on|start|open|use) (the )?camera| camera (coach )?on /)) return R('camOn');
  if (has(/ (disable|turn off|stop|close) (the )?camera| camera (coach )?off /)) return R('camOff');

  // rest clock: add / remove time (a bare "add a minute", "give me another thirty seconds")
  if (amt?.unit === 'sec' || has(/ (add|give me|another|extra) (a )?minute /)) {
    const sec = amt?.unit === 'sec' ? amt.n : 60;
    if (has(/ (log|held|hold|did|done|i did)/) && !has(/ (add|give|another|extra|plus|more|remove|take off|minus|less) /)) return R('logReps', { n: sec, secs: true });
    if (has(/ (remove|take off|minus|cut|less|shorten)/)) return R('restAdd', { sec: -sec });
    if (has(/ (add|give|another|extra|plus|more)/)) return R('restAdd', { sec });
  }
  // reps
  if (amt && amt.unit !== 'sec') {
    if (has(/ (add|plus|another|extra|more) /) && amt.unit === 'rep') return R('repsAdd', { n: amt.n });
    if (has(/ (remove|take off|minus|less) /) && amt.unit === 'rep') return R('repsAdd', { n: -amt.n });
    if (has(/ (log|did|done|got|i did|made)/) || amt.unit === 'rep') return R('logReps', { n: amt.n });
  }
  if (has(/ repeat (the )?last set /)) return R('repeatSet');
  if (has(/ (complete|completed|finish|finished|done with|log) (the |this |my )?set | set (done|complete|completed|finished) |^ (done|finished|log it) $/)) return R('completeSet');

  // whole workout
  if (has(/ (end|finish|quit|stop) (the |my |this )?(workout|session)/)) return R('endWorkout', { confirm: true });
  if (has(/ (start|begin) (the |my )?(workout|session)/)) return R('startWorkout');

  // rest
  if (has(/ skip (the |my |this )?rest| end (the |my )?rest| (start|go to) (the )?next set| i'm ready | ready /)) return R('skipRest');
  if (has(/ (start|begin) (the |my )?rest/)) return R('startRest');
  if (has(/ (pause|stop|hold on|wait)( the| my)?( rest| workout| session| timer)?( for a (second|minute))?|^ (hold|wait) /)) return R('pause');
  if (has(/ (resume|continue|unpause|carry on|keep going)| (go|let's go) back /) && !has(/ previous /)) return R('resume');

  // moving through exercises
  if (has(/ previous (exercise|one)| go back (to )?(the )?(last|previous)/)) return R('prev');
  if (has(/ repeat (the |this )?exercise/)) return R('repeatEx');
  if (has(/ skip (the |this )?(exercise|one)| next exercise | skip (it|this) /)) return R('skipEx', { confirm: true });
  if (has(/ move on | next | ^ go $| let's go /) || /^ (go|next|move on) $/.test(t)) return R('moveOn');
  if (has(/ (start|begin)( the| my)?( set| next)?/)) return R('start');
  return R('unknown');
}
