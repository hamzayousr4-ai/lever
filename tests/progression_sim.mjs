// How fast does a consistent athlete climb? Simulates blocks of training with completeSession.
import * as E from '../js/engine.js';
import { EX, ladderFor } from '../js/exercises.js';
const prof = (focus) => ({ name: 'Hamza', age: 14, days: [1, 3, 5], minutes: 45, limits: {}, cap: { pushups: 28, pike: 'some', legs: 'bulgarian', hollow: 25, crow: false }, override: {}, focus });
export function simulate({ blocks = 3, tech = 4, effort = 2, focus = 'balanced' } = {}) {
  const S = E.initialState(prof(focus)); const out = [];
  const start = Object.fromEntries(Object.keys(S.paths).map(p => [p, S.paths[p].idx]));
  for (let b = 1; b <= blocks; b++) {
    let ups = 0;
    for (let day = 0; day < 42; day++) {
      S._dayOffset = day; if (![1, 3, 5].includes(day % 7)) continue;
      const sess = E.buildSession(S, 'full');
      for (const it of sess.items) {
        const [lo, hi] = E.range(S, it.id);
        for (let k = 0; k < it.sets; k++) it.log.push({ v: it.calib && k === 0 ? Math.min(hi + 2, it.target + 2) : it.target, calib: it.calib && k === 0 });
        it.effort = effort; it.tech = tech;
      }
      if (sess.finisher) sess.finisher.log = Array(sess.finisher.rounds).fill(true);
      const r = E.completeSession(S, sess, { score: 5 });
      ups += r.decisions.filter(x => x.kind === 'levelup').length;
    }
    out.push({ block: b, levelups: ups, levels: Object.fromEntries(Object.keys(S.paths).map(p => [p, `${S.paths[p].idx + 1}/${ladderFor(p).length}`])) });
    E.nextBlock(S, focus);
  }
  return { start, out };
}
if (process.argv[1].endsWith('progression_sim.mjs')) {
  for (const [label, o] of [['solid (form 4/5, 2 left)', {}], ['perfect (form 5/5, 4+ left)', { tech: 5, effort: 3 }], ['push focus, solid', { focus: 'push' }]]) {
    const r = simulate(o); console.log('\n' + label);
    for (const b of r.out) console.log(`  block ${b.block}: ${b.levelups} level-ups ->`, Object.entries(b.levels).map(([p, v]) => p + ' ' + v).join(', '));
  }
}
