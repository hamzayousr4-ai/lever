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
  thank thanks cheers you you're your good great nice job awesome perfect cool help can could say commands command options
  been training trained exercising working out elapsed time total when we will be am are on which week rank level close closer far
  percent progress tired exhausted hard tough difficult can't cannot struggling dying hurts hurt hurting pain painful sore injury injured
  wrist wrists shoulder shoulders knee knees back neck elbow elbows quiet talking talk mute silent shut voice listening listen sleep
  calories burn burned water drink break breather easier harder easy too swap change switch different alternative form technique doing
  louder quieter volume loud today today's day plan whole entire remaining many sets exercises minutes motivate motivation me encourage
  still should rest long how much going far way through over almost nearly halfway count counting check watch
  coming until when's so show cues use how's i'm with that's enough begin let's ask in was think control it's make has longer current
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
    const u = /^(more|extra|additional)$/.test(w[j] || '') && /^(seconds?|minutes?|reps?)$/.test(w[j + 1] || '') ? w[j + 1] : w[j] || '';
    if (/^seconds?$/.test(u)) return { n, unit: 'sec' };
    if (/^minutes?$/.test(u)) return { n: n * 60, unit: 'sec' };
    if (/^reps?$/.test(u)) return { n, unit: 'rep' };
    if (w[i] !== 'a' && w[i] !== 'an') return { n, unit: null };
  }
  return null;
}

export function parse(text) {
  const t0 = ` ${String(text || '').toLowerCase().replace(/whats/g, "what's").replace(/\[unk\]/g, ' ').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  let w = t0.trim().split(' ').filter(Boolean);
  const at = w.lastIndexOf('lever'); if (at >= 0) w = w.slice(at + 1);       // only what was said after "Lever"
  const t = ` ${w.join(' ')} `;                                                  // …and every rule reads only that
  const has = re => re.test(t), amt = amount(w);
  const R = (intent, extra = {}) => ({ intent, ...extra, text: w.join(' ') });
  if (!w.length) return R('none');

  // answers to "yes or no?"
  if (/^ (yes|yeah|yep|sure|confirm|do it)( please)? $/.test(t)) return R('yes');
  if (/^ (no|nope|cancel|never mind|don't)( thanks)? $/.test(t)) return R('no');

  // social, help, safety and settings
  if (has(/ (thank you|thanks|cheers)/)) return R('thanks');
  if (has(/ (good|great|nice|awesome|perfect|cool) (job|one|work)? ?$/) && w.length <= 3) return R('thanks');
  if (has(/ (help|what can (i|you) (say|do|ask)|what (commands|options)|what do i say|commands )/)) return R('help');
  if (has(/ (hurts?|hurting|pain|painful|injur(y|ed))/)) return R('pain');
  if (has(/ (stop listening|turn off voice control|voice control off|go to sleep|stop the voice control) /)) return R('vcOff');
  if (has(/ (louder|quieter|volume|too (loud|quiet)) /)) return R('volume');
  if (has(/ (be quiet|stop talking|shut up|mute|silent|voice off|turn (the )?(voice|coach) off) /)) return R('coachOff');
  if (has(/ (unmute|voice on|turn (the )?(voice|coach) on|talk to me|start talking) /)) return R('coachOn');
  if (has(/ calories /)) return R('calories');
  if (has(/ (water|drink)( break)?| (take|need) a (break|breather)| breather /)) return R('breather');
  if (has(/ (i'm |so |really )?(tired|exhausted|dying|struggling)| (this is|it's) (too )?(hard|tough|difficult)| i can't | motivat| encourage me| keep me going /) && !has(/ (make|swap|change|switch) /)) return R('motivate');
  if (has(/ (make (it|this) )?(easier|harder)| too (easy|hard)| (swap|change|switch)( the| this)?( exercise| it| one)?| (different|alternative) (exercise|one) /)) return R('swap', { harder: has(/ (harder|too easy)/) });
  if (has(/ (check|watch) (my )?(form|technique)| how('s| is) my (form|technique)| count (my reps|for me)| (start )?counting /)) return R('camOn');

  // where am I: the workout as a whole
  if (has(/ how long (have i been|has it been|i've been|we've been)| (time|how long) (so far|elapsed)| how long (am|have) i (been )?(training|working|exercising|going)/)) return R('elapsed');
  if (has(/ how (much )?longer| how much time (is )?left (in|on) (the |this )?(workout|session)| when (will|do|are) (i|we) (be )?(done|finish)| how long (is )?left (in|of) (the |this )?(workout|session)| time left (in|on) (the )?(workout|session)| how far (through|along)| almost (done|there)| (are we|am i) nearly done/)) return R('workoutLeft');
  if (has(/ how many (more )?exercises| exercises (left|to go|remaining)/)) return R('exercisesLeft');
  if (has(/ (what|which) set (am i|is this|are we)( on)?| how many (more )?sets| sets (left|to go|remaining)/)) return R('setsLeft');
  if (has(/ how long (is|should) (my |the |i )?rest| rest (time|length)| how long do i rest/)) return R('restLength');
  if (has(/ (what|which) (workout|session) is (this|it)| what('s| is) (today's|the|this|my) (workout|session|plan)| what am i doing today| today's (workout|session|plan)/)) return R('workoutName');
  if (has(/ (what|which) (exercise|one) is this| what am i doing( now)?| what('s| is) this (exercise|one)| current exercise/)) return R('currentEx');
  if (has(/ (what|which) week| week (is it|am i on)/)) return R('week');
  if (has(/ rank | level am i| what('s| is) my level| how close (am i )?to (the next|ranking|leveling)| (rank|level) up /)) return R('rank');
  if (has(/ how am i doing| how('s| is) it going| progress /)) return R('progress');

  // questions first, so "what's my next exercise" never becomes "next exercise"
  if (has(/ what('s| is)? (my |the )?next| what comes (next|after)| next (exercise|one) is what | what (do|am) i (do|doing) next| what('s| is) (coming )?up next| (after|then) this what| what('s| is) after this/)) return R('whatsNext');
  if (has(/ how (much|long)( rest| time)?( is| have i| do i have)?( got)? (left|remaining)| rest left | time left | how long (until|till|before) (the )?next set| how many seconds| how much time do i have| when('s| is) (the )?next set/)) return R('restLeft');
  if (has(/ how many (reps )?(have i|did i) (done|do|did|got)| how many have i | how many reps( \w+){0,3} (done|did) /)) return R('repsDone');
  if (has(/ (what's|what is) (my |the )?(target|goal)| how many (more )?(do|should) i (need|do)| how many more | target | how many reps (should|do) i| how many (reps )?(is|for) (this|the) set| how long (should|do) i hold/)) return R('target');
  if (has(/ muscles? | what does (this|it) work| what (it|this) works /)) return R('muscles');
  if (has(/ (repeat|say) (the )?(instructions?|cues?)| instructions? /)) return R('instructions');
  if (has(/ explain| describe| how do i (do|perform)| tell me about | show me how| what('s| is) the (form|technique)| how should i do/)) return R('explain');
  if (has(/ (repeat|say) (that|it)( again)?| say again| repeat (the )?(last )?(cue|tip|coaching|instruction)|^ repeat $| what did you say /)) return R('repeatLast');

  // camera coach
  if (has(/ (enable|turn on|start|open|use) (the )?camera| camera (coach )?on /)) return R('camOn');
  if (has(/ (disable|turn off|stop|close) (the )?camera| camera (coach )?off /)) return R('camOff');

  // rest clock: add / remove time (a bare "add a minute", "give me another thirty seconds")
  if (amt?.unit === 'sec' || has(/ (add|give me|another|extra) (a )?minute /)) {
    const sec = amt?.unit === 'sec' ? amt.n : 60;
    if (has(/ (log|held|hold|did|done|i did)/) && !has(/ (add|give|another|extra|plus|more|remove|take off|minus|less) | hold on /)) return R('logReps', { n: sec, secs: true });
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
  if (has(/ (end|finish|quit|stop) (the |my |this )?(workout|session)| i'm (done|finished)( for today)? $| that's (it|enough)( for today)? $/) && !has(/ set /)) return R('endWorkout', { confirm: true });
  if (has(/ (start|begin) (the |my )?(workout|session)/)) return R('startWorkout');

  // rest
  if (has(/ skip (the |my |this )?rest| end (the |my )?rest| (start|go to) (the )?next set| i'm ready | ready | (no|don't need|done) (more )?rest| let's go again| next set /)) return R('skipRest');
  if (has(/ (start|begin) (the |my )?rest/)) return R('startRest');
  if (has(/ (pause|stop|hold on|wait)( the| my)?( rest| workout| session| timer)?( for a (second|minute))?|^ (hold|wait) /)) return R('pause');
  if (has(/ previous (exercise|one)| go back (to )?(the )?(last|previous)/)) return R('prev');
  if (has(/ (resume|continue|unpause|carry on|keep going)| (go|let's go) back /) && !has(/ previous /)) return R('resume');

  // moving through exercises
  if (has(/ repeat (the |this )?exercise/)) return R('repeatEx');
  if (has(/ skip (the |this )?(exercise|one)| next exercise | skip (it|this) /)) return R('skipEx', { confirm: true });
  if (has(/ move on | next | ^ go $| let's go /) || /^ (go|next|move on) $/.test(t)) return R('moveOn');
  if (has(/ (start|begin)( the| my)?( set| next)?/)) return R('start');
  return R('unknown');
}
