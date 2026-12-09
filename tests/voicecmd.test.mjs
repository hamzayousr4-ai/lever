// Voice control: what the recogniser hears → one intent. Many ways of saying the same thing; nothing unclear acts.
import assert from 'node:assert/strict';
import { parse, VOCAB } from '../js/voicecmd.js';
const T = (s, intent, extra = {}) => { const r = parse(s); assert.equal(r.intent, intent, `"${s}" → ${intent} (got ${r.intent})`); for (const [k, v] of Object.entries(extra)) assert.equal(r[k], v, `"${s}" ${k}`); };
// the examples from the brief, as the recogniser writes them
T("whats next", 'whatsNext'); T("whats my next exercise", 'whatsNext'); T('what comes next', 'whatsNext');
T('add thirty seconds', 'restAdd', { sec: 30 }); T('give me another thirty seconds', 'restAdd', { sec: 30 }); T('add a minute', 'restAdd', { sec: 60 }); T('add minute', 'restAdd', { sec: 60 });
T('remove ten seconds', 'restAdd', { sec: -10 }); T('take off twenty seconds', 'restAdd', { sec: -20 }); T('half a minute more', 'restAdd', { sec: 30 });
T('skip rest', 'skipRest'); T('start my rest', 'startRest'); T('how much rest is left', 'restLeft'); T('how long left', 'restLeft');
T('add two reps', 'repsAdd', { n: 2 }); T('remove one rep', 'repsAdd', { n: -1 }); T('log twelve reps', 'logReps', { n: 12 }); T('i did twenty five', 'logReps', { n: 25 });
T('log thirty seconds', 'logReps', { n: 30, secs: true }); T('complete set', 'completeSet'); T('done', 'completeSet'); T('repeat last set', 'repeatSet');
T('pause workout', 'pause'); T('pause for a second', 'pause'); T('hold on', 'pause'); T('resume', 'resume'); T('keep going', 'resume');
T('move on', 'moveOn'); T('next', 'moveOn'); T('repeat that', 'repeatLast'); T('say that again', 'repeatLast');
T('whats my target', 'target'); T('how many more do i need', 'target'); T('how many reps have i done', 'repsDone'); T('how many reps of i done', 'repsDone');
T('explain this exercise', 'explain'); T('what muscles does this work', 'muscles'); T('repeat the instructions', 'instructions');
T('enable camera coach', 'camOn'); T('turn off the camera', 'camOff'); T('previous exercise', 'prev'); T('start workout', 'startWorkout');
// anything that ends or skips asks first
T('end workout', 'endWorkout', { confirm: true }); T('finish the session', 'endWorkout', { confirm: true });
T('next exercise', 'skipEx', { confirm: true }); T('skip exercise', 'skipEx', { confirm: true }); T('skip this one', 'skipEx', { confirm: true });
T('yes', 'yes'); T('yeah', 'yes'); T('no', 'no'); T('cancel', 'no');
// unclear or empty does nothing
T('', 'none'); T('lever', 'none'); T('[unk] [unk]', 'none'); T('the of a', 'unknown'); T('two', 'unknown');      // a stray number never logs anything
assert.ok(!['endWorkout', 'skipEx'].includes(parse('end').intent), 'a bare "end" never ends the workout');
assert.ok(!['endWorkout', 'skipEx'].includes(parse('skip').intent) || parse('skip').confirm, 'a bare "skip" never skips without asking');
// every word the rules rely on is in the recogniser's vocabulary
for (const w of ['lever', 'next', 'thirty', 'seconds', 'reps', 'log', 'pause', 'resume', 'camera', 'skip', 'yes', 'no', 'twelve', 'minute', 'muscles', "what's"]) assert.ok(VOCAB.includes(w), w);
console.log('VOICE COMMAND TESTS PASSED');
