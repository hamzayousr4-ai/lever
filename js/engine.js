// Lever training engine: placement, prescription, adaptation, reports, milestones.
// Every rule is transparent and produces a plain-English explanation.
import { EX, PATHS, ladderFor, activePaths, alternatives, LIMIT_STRESS, LADDERS_V1, LADDERS_V2 } from './exercises.js';

export const PHASES = [
  { w: 1, name: 'Assessment & calibration', short: 'Calibrate', note: 'First set of each main exercise is a calibration set — stop with two good reps left. Targets are set from what you actually do.' },
  { w: 2, name: 'Foundation', short: 'Foundation', note: 'Own the positions. Every rep clean, two reps left in the tank.' },
  { w: 3, name: 'Progressive development', short: 'Develop', note: 'Main lifts go to four sets. Finish sets with one or two hard reps left.' },
  { w: 4, name: 'Movement progression', short: 'Progress', note: 'Trial sets unlock: when you are close, you can earn the next level in a single set.' },
  { w: 5, name: 'Consolidation', short: 'Consolidate', note: 'Lock in the new levels. Same hard work, tighter technique.' },
  { w: 6, name: 'Performance review', short: 'Review', note: 'Re-test with calibration sets and see Then vs Now. Lighter volume so you show up fresh.' }
];
const SETS = { 1: [3, 3, 2], 2: [3, 3, 2], 3: [4, 3, 3], 4: [4, 3, 3], 5: [4, 3, 3], 6: [3, 2, 2] };
const RIR = { 1: '2', 2: '2', 3: '1–2', 4: '1–2', 5: '1–2', 6: '2' };
const REST = { main: 120, sec: 90, acc: 60, pow: 75 };

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------- dates ----------
export const today = (offset = 0) => { const d = new Date(Date.now() + offset * 864e5); d.setHours(0, 0, 0, 0); return d; };
export const iso = d => { const z = new Date(d); return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`; };
export const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export function weekOf(state, date = today(state._dayOffset || 0)) {
  const days = Math.floor((date - parseIso(state.startDate)) / 864e5);
  return Math.max(1, Math.min(6, Math.floor(days / 7) + 1));
}
export const programDay = (state, date = today(state._dayOffset || 0)) => Math.floor((date - parseIso(state.startDate)) / 864e5);

// ---------- templates ----------
export function templates(profile) {
  const A = { key: 'A', name: 'Power, push & legs', slots: [['power', 'pow'], ['push', 'main'], ['squat', 'main'], ['vpush', 'sec'], ['core', 'acc']], fin: 'push' };
  const B = { key: 'B', name: 'Skill, back & hamstrings', slots: [['skill', 'acc'], ['hinge', 'main'], ['hams', 'sec'], ['squat', 'sec'], ['row', 'sec'], ['rotate', 'acc']], fin: 'legs' };
  const C = { key: 'C', name: 'Full body strength', slots: [['power', 'pow'], ['push', 'main'], ['vpush', 'main'], ['squat', 'sec'], ['row', 'sec'], ['lateral', 'acc']], fin: 'mixed' };
  const D = { key: 'D', name: 'Skill & endurance', slots: [['skill', 'acc'], ['vpush', 'main'], ['row', 'sec'], ['hams', 'sec'], ['core', 'acc'], ['rotate', 'acc']], fin: 'mixed' };
  const n = profile.days.length;
  if (n <= 2) return [{ ...A, name: 'Full body A', slots: [['power', 'pow'], ['push', 'main'], ['squat', 'main'], ['row', 'sec'], ['core', 'acc'], ['lateral', 'acc']] }, { ...B, name: 'Full body B', slots: [['skill', 'acc'], ['vpush', 'main'], ['hinge', 'main'], ['hams', 'sec'], ['row', 'sec'], ['rotate', 'acc']] }];
  if (n === 3) return [A, B, C];
  return [A, B, C, D];
}

// ---------- placement ----------
export function initialState(profile) {
  profile.equipment = {}; const c = profile.cap;
  // Placement is deliberately conservative: start where every rep can be clean, then earn the rest.
  const at = {
    push: c.pushups >= 40 ? 'close_pu' : c.pushups >= 20 ? 'tempo_pu' : 'pushup',
    vpush: ({ solid: 'tempo_pike', handstand: 'pause_pike' })[c.pike] || 'pike_pu',
    row: 'back_ext',
    squat: ({ basic: 'squat', split: 'split_squat', bulgarian: 'rev_lunge', pistol: 'bss' })[c.legs] || 'split_squat',
    hinge: 'sl_bridge',
    core: c.hollow >= 40 ? 'hollow' : c.hollow >= 20 ? 'boat' : 'dead_bug',
    lateral: 'side_plank',
    power: 'jump_stick',
    hams: 'gm_tempo',
    rotate: 'bird_dog',
    skill: c.crow ? 'crow_long' : 'crow'
  };
  if (profile.place) { const st = placeSteps(profile.place); for (const a of RANK_AREAS) at[a.path] = ladderFor(a.path)[st[a.key] - 1]; }
  const paths = {}, ex = {};
  for (const p of activePaths()) {
    const ladder = ladderFor(p);
    const idx = Math.max(0, ladder.indexOf(at[p]));
    paths[p] = { idx, ready: 0, techStrikes: 0, easeStrikes: 0, calibrated: false, review: false };
    for (const id of ladder) ex[id] = ex[id] || { target: startTarget(id), best: 0 };
  }
  const start = today();
  return {
    v: 1, ladderV: 3, block: 1, blocks: [], pastSessions: [], profile, startDate: iso(start), paths, ex, sessions: [], rotation: 0, adjust: {}, reports: {},
    milestones: {}, settings: { voice: true, sounds: true, rate: 1, engine: 'auto', voiceName: '' }, active: null, updatedAt: Date.now()
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Each new block raises the bar to level up: 2 more reps (or 5 more seconds) at the top of every range, up to block 4.
export function range(state, id) {
  const [lo, hi] = EX[id].r, b = clamp((state?.block || 1) - 1, 0, 3);
  return [lo, hi + (EX[id].type === 'hold' ? 5 : 2) * b];
}
// A trial set for the next level needs more than the bare minimum.
export const trialNeed = id => EX[id].r[0] + (EX[id].type === 'hold' ? 5 : 1);
// Block focus: those movements get an extra set and full priority.
export const FOCI = {
  balanced: { name: 'Balanced', note: 'Everything trained evenly.', paths: [] },
  push: { name: 'Push strength', note: 'Push-ups and overhead pressing get an extra set.', paths: ['push', 'vpush'] },
  legs: { name: 'Legs & jumping', note: 'Single-leg strength, glutes, hamstrings and jumps get an extra set.', paths: ['squat', 'hinge', 'hams', 'power'] },
  handstand: { name: 'Handstand & balance', note: 'Overhead strength, balance skills and side core get an extra set.', paths: ['vpush', 'skill', 'lateral'] },
  core: { name: 'Core', note: 'All three core movements get an extra set.', paths: ['core', 'rotate', 'lateral'] },
  back: { name: 'Back & posture', note: 'Upper back, glutes and hamstrings get an extra set.', paths: ['row', 'hinge', 'hams'] }
};
// ---------- Rank: one level per ladder step earned across every movement; the bar is progress toward the next step ----------
// Ranks are skill standards (Beginner → Intermediate → Advanced → Elite, the split used across bodyweight
// coaching). You hold a rank only when every area meets it. std = ladder step required in each area, in RANK_AREAS order.
export const RANK_AREAS = [
  { key: 'push', path: 'push', name: 'Push' }, { key: 'legs', path: 'squat', name: 'Legs' }, { key: 'core', path: 'core', name: 'Core' },
  { key: 'back', path: 'row', name: 'Back' }, { key: 'overhead', path: 'vpush', name: 'Overhead' }
];
export const RANKS = [
  { name: 'Beginner I', say: 'Beginner one', metal: 'Iron', col: '#a3aebb', m: ['#e2e7ec', '#8a96a3', '#3b4550', '#b9c2cc'], std: [1, 1, 1, 1, 1] },
  { name: 'Beginner II', say: 'Beginner two', metal: 'Bronze', col: '#de9158', m: ['#ffd9b5', '#c97b3f', '#5e2f12', '#e9a56f'], std: [2, 2, 2, 2, 1] },
  { name: 'Intermediate I', say: 'Intermediate one', metal: 'Silver', col: '#cfd8e3', m: ['#ffffff', '#c5cfda', '#5f6c7b', '#e8edf2'], std: [3, 3, 3, 3, 2] },
  { name: 'Intermediate II', say: 'Intermediate two', metal: 'Gold', col: '#f5c542', m: ['#fff6cc', '#f2c14e', '#8a5a0c', '#ffdb7a'], std: [4, 4, 3, 3, 2] },
  { name: 'Intermediate III', say: 'Intermediate three', metal: 'Emerald', col: '#2fd39a', m: ['#d2fff0', '#2fd39a', '#0a5a3f', '#86f2cb'], std: [5, 5, 4, 4, 3] },
  { name: 'Advanced I', say: 'Advanced one', metal: 'Sapphire', col: '#4a95ff', m: ['#dcefff', '#4a95ff', '#0f3580', '#92c3ff'], std: [6, 6, 4, 4, 4] },
  { name: 'Advanced II', say: 'Advanced two', metal: 'Amethyst', col: '#ad72ff', m: ['#f3e3ff', '#a35bff', '#3f1280', '#d2a3ff'], std: [7, 7, 5, 5, 4] },
  { name: 'Advanced III', say: 'Advanced three', metal: 'Ruby', col: '#ff4d6a', m: ['#ffdce3', '#ff3b5c', '#6e0a1e', '#ff94a8'], std: [8, 8, 5, 5, 5] },
  { name: 'Elite', say: 'Elite', metal: 'Prismatic', col: '#ffd84a', m: ['#fff6b0', '#ff7ab6', '#3d4cff', '#7affd4'], std: [9, 9, 6, 6, 5] }
];
// ---------- Placement test ----------
// For each rank area, questions run hardest → easiest. 'Yes' must be proven on camera; the first proof places you.
// Starting rank can never exceed Intermediate I: proofs place you at most at its standard in every area.
export const PLACE_CAP = RANKS[2].std;
export const PLACEMENT = [
  { area: 'push', qs: [{ q: 'Can you do 20 diamond push-ups in a row?', ex: 'diamond_pu', n: 20, step: 3 }, { q: 'Can you do 20 push-ups in a row, chest to the floor?', ex: 'pushup', n: 20, step: 2 }] },
  { area: 'legs', qs: [{ q: 'Can you do 12 split squats on each leg, back knee almost touching the floor?', ex: 'split_squat', n: 12, uni: true, step: 3 }, { q: 'Can you do 30 squats in a row, thighs to parallel?', ex: 'squat', n: 30, step: 2 }] },
  { area: 'core', qs: [{ q: 'Can you hold a hollow body hold for 30 seconds?', ex: 'hollow', hold: 30, step: 3 }, { q: 'Can you hold a boat hold for 30 seconds?', ex: 'boat', hold: 30, step: 2 }] },
  { area: 'back', qs: [{ q: 'Can you hold a reverse tabletop for 30 seconds?', ex: 'rev_tabletop', hold: 30, step: 3 }, { q: 'Can you hold a superman for 30 seconds — chest and legs off the floor?', ex: 'superman', hold: 30, step: 2 }] },
  { area: 'overhead', qs: [{ q: 'Can you do 8 pike push-ups, 3 seconds on the way down?', ex: 'tempo_pike', n: 8, step: 2 }] }
];
// Steps proven in the test, capped (and never below 1).
export function placeSteps(results) {
  const out = {};
  RANK_AREAS.forEach((a, i) => { out[a.key] = Math.max(1, Math.min(PLACE_CAP[i], results?.[a.key] || 1)); });
  return out;
}

// Average rank gain per session over the last few sessions (for 'about N sessions away').
export function pace(state) {
  const log = state.rankLog || [], k = Math.min(8, log.length - 1);
  if (k < 2) return 0.2;
  const g = (log[log.length - 1].total - log[log.length - 1 - k].total) / k;
  return clamp(g, 0.05, 1.5);
}
export function rank(state) {
  let total = 0, max = 0; const parts = [];
  for (const p of activePaths()) {
    const ps = state.paths?.[p]; if (!ps) continue;
    const lad = ladderFor(p), i = clamp(ps.idx, 0, lad.length - 1), id = lad[i], [lo, hi] = EX[id].r;
    const T = state.ex?.[id]?.target ?? lo, top = i >= lad.length - 1;
    // within a step: 65% from your target climbing the range, 35% from mastery sessions banked (3 needed)
    const frac = top ? 0 : Math.min(0.99, 0.65 * clamp((T - lo) / Math.max(1, hi - lo), 0, 1) + 0.35 * clamp((ps.ready || 0) / 3, 0, 1));
    total += i + frac; max += lad.length - 1;
    parts.push({ path: p, id, step: i + 1, of: lad.length, frac, top, ready: ps.ready || 0, next: top ? null : lad[i + 1], target: T, hi: range(state, id)[1] });
  }
  const level = Math.floor(total) + 1, maxLevel = max + 1;
  const stepIn = path => parts.find(x => x.path === path) || { step: 1, frac: 0 };
  const meets = k => RANK_AREAS.every((a, i) => stepIn(a.path).step >= RANKS[k].std[i]);
  let ti = 0; for (let k = 1; k < RANKS.length; k++) { if (meets(k)) ti = k; else break; }
  const nt = RANKS[ti + 1] || null;
  const reqs = nt ? RANK_AREAS.map((a, i) => { const p = stepIn(a.path), need = nt.std[i], lad = ladderFor(a.path);
    return { area: a.name, path: a.path, need, needId: lad[need - 1], step: p.step, id: p.id, frac: p.frac, met: p.step >= need, left: Math.max(0, need - p.step - p.frac) }; }) : [];
  // how far from this rank's standards to the next rank's (0..1): each area from its current-rank step to its
  // next-rank step, partial progress within a step included, averaged; 1 at the top rank (there is no next one)
  const cur = RANKS[ti].std;
  const toNext = !nt ? 1 : RANK_AREAS.reduce((t, a, i) => { const p = stepIn(a.path), lo = cur[i], hi = nt.std[i];
    return t + (hi <= lo ? 1 : clamp((p.step + (p.frac || 0) - lo) / (hi - lo), 0, 1)); }, 0) / RANK_AREAS.length;
  return { total: +total.toFixed(3), level, frac: level >= maxLevel ? 1 : total - Math.floor(total), maxLevel, tier: RANKS[ti], tierIdx: ti, nextTier: nt, reqs, met: reqs.filter(r => r.met).length, parts, toNext: +toNext.toFixed(3) };
}

// The block focus that best targets the standards still missing for the next rank (null if none needed).
export function suggestFocus(state) {
  const r = rank(state); if (!r.nextTier) return null;
  const gaps = r.reqs.filter(q => !q.met); if (!gaps.length) return null;
  let best = null, bestScore = 0;
  for (const [k, f] of Object.entries(FOCI)) { if (k === 'balanced') continue; const sc = gaps.reduce((t, q) => t + (f.paths.includes(q.path) ? 1 + q.left : 0), 0); if (sc > bestScore) { best = k; bestScore = sc; } }
  return best ? { focus: best, areas: gaps.filter(q => FOCI[best].paths.includes(q.path)).map(q => q.area), next: r.nextTier.name } : null;
}
// Progress (0..1) toward each next-rank standard, used for the 'toward your next rank' coach notes.
export function rankProgress(state) {
  const r = rank(state); if (!r.nextTier) return { next: null, areas: [] };
  return { next: r.nextTier.name, tierIdx: r.tierIdx, areas: r.reqs.map(q => ({ area: q.area, path: q.path, needId: q.needId, met: q.met, p: q.met ? 1 : Math.min(1, (q.step - 1 + q.frac) / Math.max(1, q.need - 1)) })) };
}
export const focusOf = state => FOCI[state.profile.focus] ? state.profile.focus : 'balanced';
function startTarget(id) { const [lo, hi] = EX[id].r; return Math.round(lo + (hi - lo) * 0.3); }

// Bring older saved programs up to date (new pathways get a starting level).
export function migrate(state) {
  const fresh = initialState(state.profile);
  if ((state.ladderV || 1) < 2) {
    for (const [p, ps] of Object.entries(state.paths || {})) {
      const old = LADDERS_V1[p]; if (!old) continue;
      const id = old[clamp(ps.idx, 0, old.length - 1)], n = ladderFor(p).indexOf(id);
      if (n >= 0) ps.idx = n;
    }
    state.ladderV = 2;
  }
  if ((state.ladderV || 1) < 3) {
    for (const [p, ps] of Object.entries(state.paths || {})) {
      const old = LADDERS_V2[p]; if (!old) continue;
      const id = old[clamp(ps.idx, 0, old.length - 1)], n = ladderFor(p).indexOf(id);
      ps.idx = n >= 0 ? n : clamp(ps.idx, 0, ladderFor(p).length - 1);
      ensureEx(state, ladderFor(p)[ps.idx]);
    }
    state.ladderV = 3;
  }
  if (!state.rankLog) state.rankLog = [];
  for (const p of activePaths()) {
    if (!state.paths[p]) state.paths[p] = fresh.paths[p];
    for (const id of ladderFor(p)) if (!state.ex[id]) state.ex[id] = fresh.ex[id];
  }
  for (const p of Object.keys(state.paths)) if (!activePaths().includes(p)) delete state.paths[p];
  state.block = state.block || 1;
  state.pastSessions = state.pastSessions || [];
  state.blocks = state.blocks || [];
  return state;
}

export const blockDone = state => programDay(state) >= 42 || (weekOf(state) === 6 && state.sessions.filter(s => s.week === 6).length >= state.profile.days.length);

// Start the next six-week block from the levels just earned.
export function nextBlock(state, focus) {
  if (focus && FOCI[focus]) state.profile.focus = focus;
  const tn = thenNow(state);
  state.blocks.push({ n: state.block, start: state.startDate, end: iso(today(state._dayOffset || 0)), sessions: state.sessions.length, thenNow: tn.map(r => ({ path: r.path, then: r.then, now: r.now })) });
  state.pastSessions = state.pastSessions.concat(state.sessions.map(s => ({ ...s, block: state.block })));
  state.sessions = []; state.rotation = 0; state.adjust = {}; state.reports = {}; state.active = null;
  state.block += 1;
  delete state._dayOffset;
  state.startDate = iso(today());
  for (const p of Object.values(state.paths)) { p.calibrated = false; p.review = false; p.baseline = null; p.reviewResult = null; p.techStrikes = 0; p.easeStrikes = 0; } // earned 'ready' sessions carry over
  return state;
}

export function currentEx(state, path) {
  const ladder = ladderFor(path);
  const p = state.paths[path];
  if (!p) return null;
  const over = state.profile.override?.[path];
  if (over && EX[over]) return over;
  return ladder[clamp(p.idx, 0, ladder.length - 1)];
}
export function ensureEx(state, id) { if (!state.ex[id]) state.ex[id] = { target: startTarget(id), best: 0 }; return state.ex[id]; }

// ---------- readiness ----------
export function readiness(r) {
  const sleep = r.sleep >= 8 ? 2 : r.sleep >= 7 ? 1 : 0;
  const sore = ({ 1: 2, 2: 1, 3: 0, 4: -1 })[r.soreness];
  const energy = ({ 1: -1, 2: 0, 3: 1, 4: 2 })[r.energy];
  const score = sleep + sore + energy;
  const level = r.pain ? 'low' : score >= 4 ? 'good' : score >= 2 ? 'moderate' : 'low';
  const msg = {
    good: 'You are ready. Full session.',
    moderate: 'Decent. A full session is fine — if anything feels off mid-way, switch to recovery-aware.',
    low: r.pain ? 'You flagged pain. Recovery-aware mode keeps you moving without loading what hurts. If pain is sharp or lasts, tell a parent and see a physio.' : 'Low sleep or energy. Recovery-aware mode is recommended today — you still train, just smarter.'
  }[level];
  if (r.sleep < 8 && level !== 'low') return { score, level, msg: msg + ' At 14 you need 8–10 hours of sleep to recover well from hard training.' };
  return { score, level, msg };
}

// ---------- session building ----------
export function nextTemplate(state) {
  const t = templates(state.profile);
  return t[state.rotation % t.length];
}

export function buildSession(state, mode = 'full', opts = {}) {
  // movements whose current ladder step is holding back the next rank
  const rankBlock = {}; { const rr = rank(state); if (rr.nextTier) for (const q of rr.reqs) if (!q.met) rankBlock[q.path] = { rank: rr.nextTier.name, say: rr.nextTier.say, tierIdx: rr.tierIdx + 1, needId: q.needId, area: q.area }; }
  const week = weekOf(state), tpl = opts.template || nextTemplate(state);
  const [sm, ss, sa] = SETS[week];
  const adj = state.adjust[week] || {};
  const items = [], skipped = [];
  const avoid = (opts.painAreas || []).map(a => LIMIT_STRESS[a]).filter(Boolean);
  for (const [path, role] of tpl.slots) {
    if (!state.paths[path]) continue;
    let id = currentEx(state, path);
    let swapNote = '';
    const exState = ensureEx(state, id);
    // recently painful or limitation-conflicting exercises get swapped
    const painful = exState.painUntil && exState.painUntil > programDay(state);
    const conflict = avoid.some(s => (EX[id].stress[s] || 0) >= 1);
    if (painful || conflict) {
      const load = x => Object.values(EX[x].stress).reduce((a, b) => a + b, 0);
      const safe = x => avoid.every(s => !(EX[x].stress[s] >= 1));
      const alt = alternatives(id, state.profile, avoid).filter(a => EX[a.id].lv <= EX[id].lv && load(a.id) <= load(id) && (!conflict || safe(a.id))).sort((a, b) => load(a.id) - load(b.id) || b.score - a.score)[0];
      if (alt) { swapNote = `Swapped from ${EX[id].name} because ${painful ? 'you reported pain last time' : 'of today\'s check-in'} — ${alt.why}.`; id = alt.id; ensureEx(state, id); }
      else if (conflict) { skipped.push(`${PATHS[path].name} skipped today — every option loads the area you flagged.`); continue; }
    }
    let sets = role === 'pow' ? (week === 6 ? 2 : 3) : role === 'main' ? sm : role === 'sec' ? ss : sa;
    if (adj.volume) sets += adj.volume;
    if (adj.stall?.includes(path) && role !== 'acc' && role !== 'pow') sets += 1;
    const focused = FOCI[focusOf(state)].paths.includes(path) && role !== 'pow';
    if (focused) sets += role === 'acc' ? 2 : 1;
    sets = clamp(sets, 1, role === 'pow' ? 3 : focused ? 5 : 4);
    const ps = state.paths[path];
    const calib = (week === 1 && !ps.calibrated) || (week === 6 && !ps.review);
    const item = {
      id, path, role, sets, target: state.ex[id].target, rest: EX[id].type === 'hold' ? Math.min(REST[role], 90) : REST[role],
      calib, calibKind: week === 6 ? 'review' : 'calibration', log: [], swapNote, focus: focused || undefined, rankFor: rankBlock[path] || undefined,
      primer: adj.techFocus?.includes(path) && !calib, rir: RIR[week]
    };
    // movement-progression trial sets (week 4+, near ready, not in technique focus)
    const ladder = ladderFor(path);
    const nextId = ladder[ps.idx + 1];
    if (week >= 4 && week <= 5 && nextId && !item.primer && !calib && id === currentEx(state, path) && ps.ready >= (focused ? 1 : 2)) {
      item.trial = { id: nextId, target: trialNeed(nextId) };
    }
    items.push(item);
  }
  let finisher = buildFinisher(state, tpl.fin, week);
  let notes = [...skipped];
  if (mode === 'recovery') {
    const before = items.length;
    for (let k = items.length - 1; k >= 0; k--) if (EX[items[k].id].impact) items.splice(k, 1);
    if (items.length < before) notes.push('Jumping is skipped on recovery days.');
    for (const it of items) {
      it.sets = Math.max(it.role === 'main' ? 2 : 1, it.sets - 1);
      it.target = Math.max(EX[it.id].r[0] - (EX[it.id].type === 'hold' ? 5 : 2), Math.round(it.target * 0.8));
      it.trial = null; it.calib = false;
    }
    finisher = null;
    notes.push('Recovery-aware: one fewer set, targets at about 80%, no finisher, no calibration or trial sets. Your targets will not drop because of today.');
  }
  if (mode === 'time') {
    const budget = opts.minutes || 30;
    const r = fitToTime(items, finisher, budget);
    notes.push(...r.notes);
    finisher = r.finisher;
    return { week, template: tpl.key, templateName: tpl.name, mode, items: r.items, finisher, notes, minutes: budget, est: estimate(r.items, finisher) };
  }
  if (adj.note) notes.push(adj.note);
  return { week, template: tpl.key, templateName: tpl.name, mode, items, finisher, notes, est: estimate(items, finisher) };
}

function setSeconds(it) { const e = EX[it.id]; return (e.type === 'hold' ? it.target : it.target * (e.tempo ? 5 : 3)) * (e.uni ? 2 : 1); }
export function estimate(items, finisher) {
  let s = 6 * 60 + 4 * 60; // warm-up + cool-down
  for (const it of items) s += it.sets * setSeconds(it) + (it.sets - (it.pair ? 0.5 : 1)) * it.rest + 30;
  if (finisher) s += finisher.minutes * 60;
  return Math.round(s / 60);
}

function fitToTime(items, finisher, budget) {
  const notes = [];
  let its = items.map(i => ({ ...i }));
  let fin = finisher;
  const pairs = [['push', 'row'], ['push', 'vpull'], ['vpush', 'row'], ['squat', 'core'], ['hinge', 'lateral'], ['squat', 'lateral'], ['dip', 'core']];
  const pairUp = () => {
    for (const [a, b] of pairs) {
      const x = its.find(i => i.path === a && !i.pair), y = its.find(i => i.path === b && !i.pair);
      if (x && y) { x.pair = y.path; y.pair = x.path; x.rest = y.rest = 60; }
    }
  };
  if (estimate(its, fin) > budget && fin) { fin = { ...fin, minutes: Math.min(fin.minutes, 4), rounds: Math.min(fin.rounds, 4) }; notes.push('Finisher shortened to 4 minutes.'); }
  if (estimate(its, fin) > budget) {
    pairUp();
    const ordered = [];
    for (const i of its) { if (ordered.includes(i)) continue; ordered.push(i); if (i.pair) { const p = its.find(x => x.path === i.pair && x.pair === i.path); if (p && !ordered.includes(p)) ordered.push(p); } }
    its = ordered;
    notes.push('Supersets: opposing exercises alternate set for set with 60 s rest after each pair — same work, much less waiting.');
  }
  if (estimate(its, fin) > budget) { for (const i of its) if (i.role === 'acc') i.sets = Math.min(i.sets, 2); }
  if (estimate(its, fin) > budget && fin) { fin = null; notes.push('Finisher dropped.'); }
  const order = ['pow', 'acc', 'sec'];
  for (const role of order) {
    while (estimate(its, fin) > budget) {
      const drop = [...its].reverse().find(i => i.role === role);
      if (!drop) break;
      its = its.filter(i => i !== drop);
      notes.push(`Dropped ${EX[drop.id].name} (${role === 'acc' ? 'accessory' : role === 'pow' ? 'power' : 'secondary'}) — main lifts are protected so the program keeps its purpose.`);
    }
  }
  while (estimate(its, fin) > budget && its.some(i => i.sets > 2)) { const m = its.find(i => i.sets > 2); m.sets--; }
  for (const i of its) if (i.pair && !its.some(x => x.path === i.pair && x.pair === i.path)) { delete i.pair; i.rest = REST[i.role]; }
  return { items: its, finisher: fin, notes };
}

function buildFinisher(state, kind, week) {
  const f = state.finisher || (state.finisher = { level: 0 });
  const opts = { push: ['plyo_pu', 'climbers'], legs: ['skater_hop', 'climbers'], mixed: ['burpee', 'climbers'] }[kind] || ['burpee', 'climbers'];
  const minutes = week === 1 ? 4 : week === 6 ? 4 : 6;
  const a = EX[opts[0]], b = EX[opts[1]];
  const reps = id => EX[id].type === 'hold' ? clamp(20 + f.level * 5, 20, 40) : clamp(EX[id].r[0] + f.level, EX[id].r[0], EX[id].r[1]);
  return { kind: 'emom', minutes, rounds: minutes, moves: [{ id: a.id, n: reps(a.id) }, { id: b.id, n: reps(b.id) }], log: [] };
}

// ---------- adaptation ----------
const step = (id, t) => EX[id].type === 'hold' ? 5 : t >= 15 ? 2 : 1;
const ui = u => EX[u].uni ? ' per side' : '';
const unit = id => EX[id].type === 'hold' ? 's' : ' reps';

// effort: reps left in tank 0..4 (4 = 5+), tech 1..5
export function decide(state, item, recovery = false) {
  const e = EX[item.id], ps = state.paths[item.path], xs = ensureEx(state, item.id);
  const reps = item.log.map(s => s.v).filter(v => v != null);
  if (!reps.length) return { kind: 'skip', text: 'No sets logged — nothing changes.' };
  const [lo, hi] = range(state, item.id), T = item.target, best = Math.max(...reps);
  xs.best = Math.max(xs.best || 0, best);
  const ladder = ladderFor(item.path, state.profile.equipment);
  const onLadder = ladder.indexOf(item.id);
  const pday = programDay(state);
  const rec = (kind, text) => ({ kind, text });

  if (item.pain) {
    xs.painUntil = pday + 7;
    return rec('swap', `You reported pain, so ${e.name} is paused for a week and swapped for a gentler option. Pain is a stop sign, not a challenge — if it is sharp, in a joint, or still there in a few days, tell a parent and get it checked.`);
  }
  // calibration / review sets set targets directly from performance
  if (item.calib && item.log[0]?.calib) {
    // the player lowers the session's remaining targets after the test set; judge against the target it started with
    const c = item.log[0].v, T = item.log[0].target0 ?? item.target;
    if (item.calibKind === 'review') { ps.review = true; ps.reviewResult = { id: item.id, v: c, date: iso(today(state._dayOffset || 0)) }; }
    else { ps.calibrated = true; ps.baseline = { id: item.id, v: c, date: iso(today(state._dayOffset || 0)) }; }
    if (c >= hi + (e.type === 'hold' ? 20 : 8) && onLadder >= 0 && ladder[onLadder + 1] && item.calibKind !== 'review') {
      ps.idx = onLadder + 1; const n = ladder[ps.idx]; ensureEx(state, n).target = startTarget(n);
      return rec('levelup', `Calibration: ${c}${unit(item.id)}${ui(item.id)} with reps to spare is well above the ${hi} ceiling. You are placed up to ${EX[n].name} from next session.`);
    }
    if (c < lo * 0.6 && onLadder > 0 && item.calibKind !== 'review') {
      ps.idx = onLadder - 1; const n = ladder[ps.idx];
      return rec('regress', `Calibration: ${c}${unit(item.id)} is below the working range (${lo}–${hi}). You start one step back on ${EX[n].name} so every rep counts.`);
    }
    // A test set can raise the working target, but never drops it below what you were already hitting.
    xs.target = clamp(c >= T ? Math.max(T, Math.round(c * 0.8)) : Math.round(c * 0.8), lo, hi);
    if (c >= hi && (item.tech ?? 3) >= 4 && onLadder >= 0 && ladder[onLadder + 1]) {
      ps.ready = (ps.ready || 0) + 1;
      if (ps.ready >= 3) { ps.idx = onLadder + 1; ps.ready = 0; const n = ladder[ps.idx]; ensureEx(state, n).target = EX[n].r[0]; return rec('levelup', `${item.calibKind === 'review' ? 'Review' : 'Calibration'} set: ${c}${unit(item.id)}${ui(item.id)} at the top of the range with solid form — that completes your mastery. Next session you move up to ${EX[n].name}.`); }
      return rec('ready', `${item.calibKind === 'review' ? 'Review' : 'Calibration'} set: ${c}${unit(item.id)}${ui(item.id)}, at the top of the range with solid form — that counts toward the next level (${ps.ready} of 3). Working target ${xs.target}${unit(item.id)}.`);
    }
    return rec('calibrated', `${item.calibKind === 'review' ? 'Review' : 'Calibration'} set: ${c}${unit(item.id)}${ui(item.id)}. Working target ${xs.target === T ? 'stays at' : 'set to'} ${xs.target}${unit(item.id)}, so sets finish hard but clean.`);
  }
  if (item.trialResult) {
    const tr = item.trialResult;
    if (tr.v >= trialNeed(tr.id) && tr.tech >= 4) {
      ps.idx = ladder.indexOf(tr.id); ps.ready = 0; ensureEx(state, tr.id).target = EX[tr.id].r[0];
      return rec('levelup', `Trial passed: ${tr.v}${unit(tr.id)} of ${EX[tr.id].name} with solid form (needed ${trialNeed(tr.id)}). That is your new level.`);
    }
  }
  const sets = item.log.length;
  const shortfall = reps.reduce((a, v) => a + Math.max(0, T - v), 0);
  const effort = item.effort ?? 2, tech = item.tech ?? 3;

  if (recovery) {
    if (shortfall === 0 && tech >= 4) return rec('maintain', 'Recovery session: all targets hit. Targets stay where they are — no change from a lighter day.');
    return rec('maintain', 'Recovery session: performance from a lighter day never lowers your targets.');
  }
  if (tech <= 2) {
    ps.techStrikes = (ps.techStrikes || 0) + 1; ps.ready = 0;
    if (ps.techStrikes >= 2 && onLadder > 0) {
      ps.idx = onLadder - 1; ps.techStrikes = 0;
      return rec('regress', `Form broke down two sessions running, so you step back to ${EX[ladder[ps.idx]].name} to rebuild clean reps. You will move up again once form is solid.`);
    }
    xs.target = Math.max(lo, Math.round(T * 0.85));
    return rec('technique', `Form was shaky, so the target drops to ${xs.target}${unit(item.id)} next time. Fewer, cleaner reps build the skill faster.`);
  }
  ps.techStrikes = 0;
  if (shortfall > 0.2 * T * sets || effort === 0) {
    const atFloor = T <= lo;
    xs.target = Math.max(lo, T - step(item.id, T));
    ps.easeStrikes = (ps.easeStrikes || 0) + 1; ps.ready = 0;
    if (atFloor && ps.easeStrikes >= 2 && onLadder > 0) {
      ps.idx = onLadder - 1; ps.easeStrikes = 0;
      return rec('regress', `Missed the minimum twice, so you move back to ${EX[ladder[ps.idx]].name} for now. Build volume there and you will be back.`);
    }
    return rec('ease', effort === 0 ? `You went to failure — at 14 that is not the goal. Target eased to ${xs.target}${unit(item.id)}; stop with one or two reps in reserve.` : `Target missed by ${shortfall}${unit(item.id)} in total, so it eases to ${xs.target}${unit(item.id)}. Hit it cleanly, then it climbs again.`);
  }
  ps.easeStrikes = 0;
  if (shortfall === 0 && tech >= 4 && effort >= 1) {
    if (T >= hi) {
      ps.ready = (ps.ready || 0) + 1;
      // Mastery has to be repeated: three sessions at the top of the range (two if form was perfect with plenty left).
      const need = effort >= 3 && tech === 5 ? 2 : 3;
      if (ps.ready >= need && onLadder >= 0 && ladder[onLadder + 1]) {
        ps.idx = onLadder + 1; ps.ready = 0; const n = ladder[ps.idx]; ensureEx(state, n).target = EX[n].r[0];
        return rec('levelup', `Mastered: ${sets}×${T}${ui(item.id)} with solid form, ${need} sessions running. Next session you move up to ${EX[n].name}, starting at the bottom of its range.`);
      }
      const left = need - ps.ready;
      return rec('ready', `Top of the range with good form. ${ladder[onLadder + 1] ? `${left} more session${left > 1 ? 's' : ''} like that unlock${left > 1 ? '' : 's'} ${EX[ladder[onLadder + 1]].name}. A miss or shaky form resets the count.` : 'This is the top of the ladder — keep owning it.'}`);
    }
    xs.target = Math.min(hi, T + step(item.id, T));
    return rec('progress', `All sets hit with good form. Target goes ${T} → ${xs.target}${unit(item.id)}${ui(item.id)} — one notch at a time.`);
  }
  if (shortfall === 0 && tech === 3) return rec('maintain', 'Targets hit but form was only okay. Same target next time — own it before adding more.');
  return rec('maintain', 'Close to target. Same target next session.');
}

export function decideFinisher(state, fin) {
  const f = state.finisher || (state.finisher = { level: 0 });
  const done = fin.log.filter(Boolean).length;
  if (done >= fin.rounds && (fin.effort ?? 2) >= 1) { f.level = Math.min(10, f.level + 1); return 'All rounds completed — finisher reps go up next time.'; }
  if (done < fin.rounds - 1) { f.level = Math.max(0, f.level - 1); return 'Finisher was too much today — reps drop slightly next time.'; }
  return 'Finisher held where it is.';
}

// ---------- complete a session ----------
export function completeSession(state, sess) {
  const rankBefore = rank(state), progBefore = rankProgress(state);
  const recovery = sess.mode === 'recovery';
  const decisions = [];
  for (const it of sess.items) {
    it.decision = decide(state, it, recovery);
    decisions.push({ path: it.path, id: it.id, ...it.decision });
  }
  if (sess.finisher) sess.finisher.decision = decideFinisher(state, sess.finisher);
  const tk = templates(state.profile).findIndex(t => t.key === sess.template);
  state.rotation = tk >= 0 ? tk + 1 : state.rotation + 1;
  const record = { ...sess, date: iso(today(state._dayOffset || 0)), pday: programDay(state), done: true };
  delete record.cursor;
  const rankAfter = rank(state), progAfter = rankProgress(state);
  record.rank = rankAfter.total; record.rankBefore = rankBefore.total;
  // coach notes on the next rank: only areas trained today that are still short of the standard (or just met it)
  const trained = new Set(sess.items.map(i => i.path));
  record.rankNotes = progBefore.next ? progBefore.areas.filter(a => trained.has(a.path) && (!a.met)).map(a => { const b = progAfter.areas.find(x => x.path === a.path); return { area: a.area, needId: a.needId, before: a.p, after: b ? b.p : a.p, met: !!b?.met, next: progBefore.next }; }) : [];
  state.rankLog = state.rankLog || [];
  state.rankLog.push({ date: record.date, total: rankAfter.total, tier: rankAfter.tierIdx });
  state.sessions.push(record);
  const newly = checkMilestones(state);
  return { decisions, milestones: newly, rank: { before: { total: rankBefore.total, level: rankBefore.level, tierIdx: rankBefore.tierIdx }, after: { total: rankAfter.total, level: rankAfter.level, tierIdx: rankAfter.tierIdx } } };
}

// ---------- reports ----------
export function weekReport(state, w) {
  const ss = state.sessions.filter(s => s.week === w);
  const planned = state.profile.days.length;
  const byPath = {};
  for (const s of ss) for (const it of s.items) {
    const p = byPath[it.path] || (byPath[it.path] = { path: it.path, sessions: 0, reps: 0, techs: [], efforts: [], decisions: [], first: it.id, last: it.id, firstTarget: it.target, lastTarget: it.target, best: 0 });
    p.sessions++; p.last = it.id; p.lastTarget = it.target;
    for (const l of it.log) { if (l.v != null) { p.reps += EX[it.id].type === 'reps' ? l.v : 0; p.best = Math.max(p.best, l.v); } }
    if (it.tech) p.techs.push(it.tech);
    if (it.effort != null) p.efforts.push(it.effort);
    if (it.decision) p.decisions.push(it.decision.kind);
  }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const paths = Object.values(byPath).map(p => ({ ...p, tech: avg(p.techs), effort: avg(p.efforts), ups: p.decisions.filter(d => d === 'levelup').length, progress: p.decisions.filter(d => d === 'progress' || d === 'levelup' || d === 'ready').length }));
  const rd = ss.map(s => s.readiness?.score).filter(v => v != null);
  const readinessAvg = avg(rd);
  const recoveryCount = ss.filter(s => s.mode === 'recovery').length;
  const consistency = Math.min(1, ss.length / planned);
  const prios = [], adj = { volume: 0, techFocus: [], stall: [], notes: [] };
  if (ss.length === 0) return { week: w, sessions: 0, planned, paths: [], consistency: 0, readinessAvg: null, priorities: ['No sessions logged this week. Next week starts fresh at the same targets.'], adjust: { volume: 0, techFocus: [], stall: [], note: 'Last week had no sessions, so targets are unchanged — just get the first session done.' } };
  if (consistency < 0.67) { prios.push(`Consistency: ${ss.length} of ${planned} sessions. Next week keeps the same volume so you can rebuild the routine — pick fixed days and times.`); }
  if ((readinessAvg != null && readinessAvg <= 2) || recoveryCount >= 2) { adj.volume = -1; prios.push('Recovery was low most of the week, so next week runs one set lighter across the board. Prioritise sleep (8–10 hours) and eating enough.'); }
  const shaky = paths.filter(p => p.tech != null && p.tech < 3.5).sort((a, b) => a.tech - b.tech).slice(0, 2);
  for (const p of shaky) { adj.techFocus.push(p.path); prios.push(`Technique focus — ${PATHS[p.path].name}: average form ${p.tech.toFixed(1)}/5. Next week adds a slow primer set and holds progression until form is 4+.`); }
  const stalled = paths.filter(p => p.sessions >= 2 && p.progress === 0 && !shaky.includes(p) && (p.tech ?? 5) >= 3.5);
  if (adj.volume === 0) for (const p of stalled.slice(0, 2)) { adj.stall.push(p.path); prios.push(`Stalled — ${PATHS[p.path].name}: no progress in ${p.sessions} sessions with good form. Next week adds one extra set there for more stimulus.`); }
  const lr = {};
  for (const s of ss) for (const it of s.items) for (const l of it.log) if (l.l != null && l.r != null && Math.max(l.l, l.r) > 0) {
    const o = lr[it.path] || (lr[it.path] = { gap: 0, n: 0, weak: { l: 0, r: 0 }, id: it.id });
    o.gap += Math.abs(l.l - l.r) / Math.max(l.l, l.r); o.n++; if (l.l < l.r) o.weak.l++; else if (l.r < l.l) o.weak.r++;
  }
  for (const [path, o] of Object.entries(lr)) {
    const g = o.gap / o.n;
    if (g >= 0.15 && o.n >= 3) prios.push(`Left/right gap — ${PATHS[path].name}: your ${o.weak.l >= o.weak.r ? 'left' : 'right'} side averages ${Math.round(g * 100)}% less. Start every set with that side and match its reps on the other; targets already follow your weaker side.`);
  }
  const climbing = paths.filter(p => p.ups > 0);
  if (climbing.length) prios.push(`Level-ups: ${climbing.map(p => EX[p.last].name).join(', ')}. Own the new levels before chasing more.`);
  if (!prios.length) prios.push('Solid week. Keep the same plan — targets are already climbing on their own.');
  adj.note = prios[0];
  return { week: w, sessions: ss.length, planned, paths, consistency, readinessAvg, recoveryCount, priorities: prios, adjust: adj, lr };
}

// Reports for finished weeks shape the following week.
export function applyReports(state) {
  const w = weekOf(state);
  for (let k = 1; k < w; k++) {
    if (state.reports[k]) continue;
    const r = weekReport(state, k);
    state.reports[k] = { generated: Date.now(), priorities: r.priorities };
    state.adjust[k + 1] = r.adjust;
  }
}

// ---------- then vs now ----------
export function thenNow(state) {
  const out = [];
  for (const path of Object.keys(state.paths)) {
    const logs = [];
    const lad = ladderFor(path);
    for (const s of state.sessions) if (s.mode !== 'recovery') for (const it of s.items) if (it.path === path && lad.includes(it.id)) {
      const vals = it.log.map(l => l.v).filter(v => v != null);
      if (vals.length) logs.push({ id: it.id, best: Math.max(...vals), date: s.date });
    }
    if (!logs.length) continue;
    const ladder = ladderFor(path);
    const ps = state.paths[path];
    const first = ps.baseline ? { id: ps.baseline.id, best: ps.baseline.v } : logs[0];
    const lastSameLevel = [...logs].reverse().find(l => l.id === logs[logs.length - 1].id);
    const bestNow = Math.max(...logs.filter(l => l.id === lastSameLevel.id).map(l => l.best));
    const now = ps.reviewResult ? { id: ps.reviewResult.id, best: ps.reviewResult.v } : { id: lastSameLevel.id, best: bestNow };
    out.push({ path, ladder, then: first, now, sessions: logs.length, levelThen: Math.max(0, ladder.indexOf(first.id)), levelNow: Math.max(0, ladder.indexOf(now.id)), current: currentEx(state, path) });
  }
  return out;
}

// ---------- milestones ----------
export const MILESTONES = [
  ['first', 'First session done', 'You started. The hardest rep.'],
  ['calibrated', 'Calibrated', 'Every main pathway has a real, measured starting point.'],
  ['levelup', 'First level-up', 'Earned the next progression on performance and form.'],
  ['fullweek', 'Full week', 'Every planned session in a week completed.'],
  ['clean5', 'Clean five', 'Five sessions in a row with average form of 4/5 or better.'],
  ['archer', 'Archer unlocked', 'Reached archer push-ups — one-arm strength is coming.'],
  ['pistol', 'Pistol unlocked', 'Reached the pistol squat progression.'],
  ['crow10', 'Crow, 10 seconds', 'Held crow pose for 10 seconds.'],
  ['hs30', 'Handstand, 30 seconds', 'Held a wall handstand for 30 seconds.'],
  ['hundred', '100-rep push day', '100 quality push reps in a single week.'],
  ['three_ups', 'Three level-ups', 'Moved up in three different pathways.'],
  ['finished', 'Six weeks complete', 'Finished the performance review week.']
];
export function checkMilestones(state) {
  const got = state.milestones, newly = [];
  const mark = (k, cond) => { if (cond && !got[k]) { got[k] = iso(today(state._dayOffset || 0)); newly.push(k); } };
  const S = state.sessions;
  const allItems = S.flatMap(s => s.items);
  const ups = allItems.filter(i => i.decision?.kind === 'levelup');
  mark('first', S.length >= 1);
  mark('calibrated', ['push', 'squat', 'hinge', 'core'].filter(p => state.paths[p]).every(p => state.paths[p].calibrated));
  mark('levelup', ups.length >= 1);
  mark('three_ups', new Set(ups.map(u => u.path)).size >= 3);
  for (let w = 1; w <= 6; w++) mark('fullweek', S.filter(s => s.week === w).length >= state.profile.days.length);
  let run = 0; for (const s of S) { const t = s.items.map(i => i.tech).filter(Boolean); const a = t.length ? t.reduce((x, y) => x + y) / t.length : 0; run = a >= 4 ? run + 1 : 0; mark('clean5', run >= 5); }
  const cur = p => state.paths[p] ? currentEx(state, p) : null;
  mark('archer', ['archer_pu', 'pp_pu'].includes(cur('push')));
  mark('pistol', cur('squat') === 'pistol');
  mark('crow10', allItems.some(i => i.id === 'crow' && i.log.some(l => l.v >= 10)));
  mark('hs30', allItems.some(i => i.id === 'wall_hs' && i.log.some(l => l.v >= 30)));
  for (let w = 1; w <= 6; w++) {
    const reps = S.filter(s => s.week === w).flatMap(s => s.items).filter(i => i.path === 'push').reduce((a, i) => a + i.log.reduce((b, l) => b + (l.v || 0) * (EX[i.id].uni ? 2 : 1), 0), 0);
    mark('hundred', reps >= 100);
  }
  mark('finished', weekOf(state) === 6 && S.some(s => s.week === 6) && Object.values(state.paths).filter(p => p.review).length >= 3);
  return newly;
}

export function describeTarget(it) {
  const e = EX[it.id];
  return `${it.sets} × ${it.target}${e.type === 'hold' ? ' s' : ''}${e.uni ? ' / side' : ''}`;
}
