// The voice cues people actually say mid-workout, each mapped to what Lever must do. Every word must also be one the
// speech recogniser can hear (VOCAB), or the phrase could never reach the parser.
import assert from 'node:assert/strict';
import { parse, VOCAB } from '../js/voicecmd.js';
const V = new Set(VOCAB);
const P = {
  whatsNext: ["what's next", 'what is next', "what's my next exercise", 'what comes next', 'what comes after this', 'what do i do next', "what's up next", "what's coming up next", "what's after this", 'what is the next exercise'],
  restLeft: ['how much rest is left', 'how much rest do i have left', 'how long left', 'how much time is left', 'how long until the next set', 'how many seconds left', 'how much time do i have', "when's the next set", 'rest left', 'time left'],
  restAdd: ['add thirty seconds', 'give me thirty more seconds', 'add a minute', 'another thirty seconds', 'add fifteen seconds', 'give me another minute', 'take off ten seconds', 'remove twenty seconds', 'add one minute', 'extra thirty seconds'],
  repsDone: ['how many have i done', 'how many reps have i done', 'how many did i do', 'how many reps did i do so far'],
  target: ["what's my target", 'what is the goal', 'how many reps should i do', 'how many more', 'how many should i do', 'how long should i hold', 'how many reps is this set', 'target'],
  muscles: ['what muscles does this work', 'what does this work', 'what muscles', 'which muscles is this working'],
  explain: ['explain this exercise', 'how do i do this', 'tell me about this exercise', 'describe it', 'show me how', "what's the technique", 'how should i do it'],
  instructions: ['repeat the instructions', 'instructions', 'say the cues again'],
  repeatLast: ['repeat that', 'say that again', 'what did you say', 'say again', 'repeat'],
  camOn: ['turn on the camera', 'camera on', 'open the camera', 'use the camera', 'check my form', 'watch my form', 'count my reps', 'count for me', 'start counting', "how's my form"],
  camOff: ['turn off the camera', 'camera off', 'close the camera', 'stop the camera'],
  logReps: ['log twelve', 'i did twelve', 'log twelve reps', 'twelve reps', 'i did twenty', 'log thirty seconds', 'i held thirty seconds', 'done twelve'],
  repsAdd: ['add two reps', 'plus one rep', 'take off one rep', 'add one more rep'],
  repeatSet: ['repeat the last set'],
  completeSet: ['complete set', 'set done', 'finished the set', "i'm done with this set", 'done', 'log it', 'set complete'],
  endWorkout: ['end workout', 'end the workout', 'finish the session', 'quit workout', 'stop the workout', "i'm done", "i'm finished for today", "that's it for today", "that's enough"],
  startWorkout: ['start the workout', 'begin the session'],
  skipRest: ['skip rest', 'skip the rest', 'end the rest', "i'm ready", 'ready', 'start the next set', 'next set', "let's go again", 'no more rest'],
  pause: ['pause', 'pause the workout', 'hold on', 'wait', 'stop the timer', 'wait a second', 'hold on a minute'],
  resume: ['resume', 'continue', 'keep going', 'carry on', "let's go back"],
  prev: ['previous exercise', 'go back to the last one'],
  repeatEx: ['repeat this exercise', 'repeat the exercise'],
  skipEx: ['skip this exercise', 'skip exercise', 'skip it', 'next exercise', 'skip this one'],
  moveOn: ['move on', 'next', 'go', "let's go"],
  start: ['start', 'begin', 'start the set'],
  thanks: ['thank you', 'thanks', 'cheers', 'good job', 'nice one', 'great'],
  help: ['help', 'what can i say', 'what can you do', 'what commands', 'what do i say', 'what can i ask'],
  pain: ['my knee hurts', 'it hurts', "i'm in pain", 'my wrist hurts', 'my shoulder is hurting', 'my back hurts', 'that was painful', 'i think i have an injury'],
  vcOff: ['stop listening', 'turn off voice control', 'go to sleep'],
  coachOff: ['be quiet', 'stop talking', 'mute', 'voice off', 'turn the coach off', 'shut up'],
  coachOn: ['voice on', 'turn the voice on', 'talk to me', 'turn the coach on'],
  volume: ['louder', 'quieter', 'volume up', "it's too quiet", 'too loud'],
  calories: ['how many calories', 'how many calories did i burn', 'calories burned'],
  breather: ['water break', 'i need a break', 'i need a drink', 'take a breather', 'i need water'],
  motivate: ["i'm tired", "i'm so tired", 'this is hard', "it's too hard", "i can't", 'motivate me', 'encourage me', "i'm struggling", "i'm dying", 'keep me going'],
  swap: ['make it easier', 'make it harder', 'this is too easy', 'swap this exercise', 'change the exercise', 'different exercise', 'switch it', 'easier', 'harder', 'alternative exercise'],
  elapsed: ['how long have i been training', 'how long has it been', 'how long have i been working out', 'time so far', 'how long am i going', 'how long have i been going'],
  workoutLeft: ['how much longer', 'how much time is left in the workout', 'when will i be done', 'when do we finish', 'how long left in the workout', 'how far through am i', 'am i nearly done', 'almost done'],
  exercisesLeft: ['how many exercises left', 'how many more exercises', 'how many exercises to go', 'exercises remaining'],
  setsLeft: ['what set am i on', 'which set is this', 'how many sets left', 'how many more sets', 'sets to go'],
  restLength: ['how long is my rest', 'how long should i rest', 'rest time', 'how long do i rest'],
  currentEx: ['what exercise is this', 'what am i doing', 'what is this exercise', 'which one is this', 'current exercise'],
  workoutName: ['what workout is this', "what's today's workout", 'what is the plan', 'what am i doing today', "today's session"],
  week: ['what week is it', 'which week am i on', 'week is it'],
  rank: ["what's my rank", 'what rank am i', 'what level am i', "what's my level", 'how close am i to the next rank', 'rank up'],
  progress: ['how am i doing', "how's it going", 'progress'],
};
let n = 0, bad = [];
for (const [intent, list] of Object.entries(P)) for (const p of list) {
  n++;
  const unheard = p.replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(x => x && !V.has(x));
  if (unheard.length) bad.push(`"${p}": the recogniser can't hear "${unheard.join(', ')}"`);
  const r = parse('lever ' + p);
  if (r.intent !== intent) bad.push(`"${p}" → ${r.intent}, expected ${intent}`);
}
assert.deepEqual(bad, [], '\n' + bad.join('\n'));
console.log(`VOICE PHRASES: ${n} phrasings across ${Object.keys(P).length} commands all understood`);
