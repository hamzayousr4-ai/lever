// Reasons to come back: a week streak, three weekly challenges and the medals they earn.
// Pure functions over the saved state, so the app, the parent view and the tests all agree.
// Safety: nothing here rewards extra sessions, more volume or max effort. Every challenge is met by
// doing the planned sessions well (on time, clean form, finishing what was planned).
import { iso, parseIso, today, rank } from './engine.js';

const DAY = 864e5;
export const allSessions = S => (S.pastSessions || []).concat(S.sessions || []);
export const mondayOf = d => { const z = new Date(d); z.setHours(0, 0, 0, 0); z.setDate(z.getDate() - ((z.getDay() + 6) % 7)); return z; };
const nowOf = S => today(S._dayOffset || 0);
const firstDay = S => { const all = allSessions(S); const d = all.length ? all[0].date : S.startDate; return parseIso(d < S.startDate || !S.startDate ? d : S.startDate); };
const inWeek = (S, mon) => { const a = iso(mon), b = iso(new Date(mon.getTime() + 7 * DAY + 3600e3)); return allSessions(S).filter(s => s.date >= a && s.date < b); };

// Planned sessions in the week starting `mon`, counting only days on or after the program began.
export function plannedIn(S, mon) {
  const start = firstDay(S); let n = 0;
  for (let k = 0; k < 7; k++) { const d = new Date(mon.getTime() + k * DAY + 3600e3); d.setHours(0, 0, 0, 0); if (d >= start && S.profile.days.includes(d.getDay())) n++; }
  // a week with no planned days left (the program started on a weekend) still counts if you trained in it
  return n || Math.min(1, new Set(inWeek(S, mon).map(s => s.date)).size);
}
// Count distinct training days, so "Train again" on the same day never inflates a week.
const daysTrained = list => new Set(list.map(s => s.date)).size;

export function streak(S) {
  const now = nowOf(S), mon = mondayOf(now), start = mondayOf(firstDay(S));
  const full = m => { const p = plannedIn(S, m); return p > 0 && daysTrained(inWeek(S, m)) >= p; };
  let run = 0, best = 0, cur = 0;
  for (let m = new Date(start); m < mon; m = new Date(m.getTime() + 7 * DAY + 3600e3), m.setHours(0, 0, 0, 0)) {
    if (plannedIn(S, m) === 0) continue;
    run = full(m) ? run + 1 : 0; best = Math.max(best, run);
  }
  cur = run;
  const wk = inWeek(S, mon), planned = plannedIn(S, mon), done = Math.min(daysTrained(wk), planned);
  const doneNow = planned > 0 && done >= planned;
  // Days left this week that are still planned (today included if not trained yet).
  const left = [...Array(7)].map((_, k) => new Date(mon.getTime() + k * DAY + 3600e3)).map(d => (d.setHours(0, 0, 0, 0), d))
    .filter(d => d >= now && S.profile.days.includes(d.getDay()) && !wk.some(s => s.date === iso(d))).length;
  const alive = doneNow || done + left >= planned;
  const weeks = cur + (doneNow ? 1 : 0);
  best = Math.max(best, weeks);
  const days = [...Array(7)].map((_, k) => {
    const d = new Date(mon.getTime() + k * DAY + 3600e3); d.setHours(0, 0, 0, 0); const di = iso(d);
    return { date: di, dow: d.getDay(), planned: S.profile.days.includes(d.getDay()) && d >= firstDay(S), did: wk.some(s => s.date === di), today: di === iso(now), past: d < now };
  });
  return { weeks, best, prev: cur, done, planned, doneNow, alive, left, days };
}

// ---------- weekly challenges ----------
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const cleanSession = s => s.items.length > 0 && s.items.every(i => (i.tech ?? 0) >= 4);
const finisherDone = s => s.finisher && s.finisher.log && s.finisher.log.filter(Boolean).length >= s.finisher.rounds;

export const POOL = {
  full: { name: 'Full week', icon: 'cal', desc: n => n ? `Train on all ${n} planned day${n === 1 ? '' : 's'}.` : 'No planned days left this week. One session counts.' },
  early: { name: 'Strong start', icon: 'bolt', desc: () => 'Train on your first planned day of the week.' },
  clean: { name: 'Clean reps', icon: 'star', desc: () => 'Rate your form Solid or Perfect on every exercise, in 2 sessions.' },
  finish: { name: 'Finisher', icon: 'flame', desc: () => 'Complete every round of the finisher, twice.' },
  climb: { name: 'Climb', icon: 'up', desc: () => 'Fill 40% of your level bar this week.' },
  camera: { name: 'On camera', icon: 'cam', desc: () => 'Let the camera count 3 of your sets.' },
};
// Which three run this week: Full week always, plus two picked from the week's date so they rotate.
export function picks(S, mon, { camera = true } = {}) {
  const rest = ['early', 'clean', 'finish', 'climb', camera ? 'camera' : 'clean'].filter((v, i, a) => a.indexOf(v) === i);
  const h = hash(iso(mon) + (S.profile.name || '')), a = rest[h % rest.length];
  const r2 = rest.filter(x => x !== a), b = r2[(h >>> 8) % r2.length];
  return ['full', a, b];
}
function measure(S, id, mon, wk) {
  const planned = plannedIn(S, mon);
  switch (id) {
    case 'full': return [Math.min(daysTrained(wk), planned), Math.max(planned, 1)];
    case 'early': {
      const first = [...Array(7)].map((_, k) => new Date(mon.getTime() + k * DAY + 3600e3)).map(d => (d.setHours(0, 0, 0, 0), d)).find(d => d >= firstDay(S) && S.profile.days.includes(d.getDay()));
      return [first && wk.some(s => s.date <= iso(first)) ? 1 : 0, 1];
    }
    case 'clean': return [Math.min(wk.filter(cleanSession).length, 2), 2];
    case 'finish': return [Math.min(wk.filter(finisherDone).length, 2), 2];
    case 'climb': {
      if (!wk.length) return [0, 40];
      const all = allSessions(S), i0 = all.indexOf(wk[0]), base = wk[0].rankBefore ?? (i0 > 0 ? all[i0 - 1].rank : null) ?? wk[0].rank;
      const last = wk[wk.length - 1].rank ?? base;
      return [Math.max(0, Math.min(40, Math.round((last - base) * 100))), 40];
    }
    case 'camera': return [Math.min(wk.reduce((n, s) => n + s.items.reduce((m, i) => m + i.log.filter(l => l.cam).length, 0), 0), 3), 3];
  }
  return [0, 1];
}
export function challenges(S, opts = {}, date = nowOf(S)) {
  const mon = mondayOf(date), wk = inWeek(S, mon);
  return picks(S, mon, opts).map(id => { const [cur, target] = measure(S, id, mon, wk); const p = POOL[id]; return { id, name: p.name, icon: p.icon, desc: p.desc(plannedIn(S, mon)), cur, target, done: cur >= target }; });
}
// Called after each session: store medals so the collection never changes once earned.
export function award(S, before, after) {
  const key = iso(mondayOf(nowOf(S)));
  S.medals = S.medals || {};
  const got = after.filter(c => c.done).map(c => c.id);
  if (got.length) S.medals[key] = [...new Set([...(S.medals[key] || []), ...got])];
  const fresh = after.filter(c => c.done && !before.find(b => b.id === c.id)?.done);
  const perfect = after.every(c => c.done) && !before.every(c => c.done);
  return { fresh, perfect };
}
export function medalCount(S) {
  const m = S.medals || {}; const weeks = Object.values(m);
  return { total: weeks.reduce((n, w) => n + w.length, 0), perfect: weeks.filter(w => w.length >= 3).length };
}

// ---------- parent summary (read-only) ----------
export function parentSummary(S, { camera = !!S.camOk } = {}) {
  const st = streak(S), r = rank(S), all = allSessions(S), last = all[all.length - 1];
  const since = d => all.filter(s => s.date >= iso(new Date(nowOf(S).getTime() - d * DAY)));
  const recent = since(14);
  const techs = recent.flatMap(s => s.items.map(i => i.tech).filter(v => v != null));
  const pains = since(28).flatMap(s => s.items.filter(i => i.pain).map(i => ({ date: s.date, id: i.id })));
  const ups = since(28).flatMap(s => s.items.filter(i => i.decision?.kind === 'levelup').map(i => ({ date: s.date, id: i.id })));
  const daysSince = last ? Math.round((nowOf(S) - parseIso(last.date)) / DAY) : null;
  return { name: S.profile.name, st, r, last, daysSince, form: techs.length ? techs.reduce((a, b) => a + b) / techs.length : null, pains, ups,
    challenges: challenges(S, { camera }), medals: medalCount(S), sessions: all.length, minutes: recent.reduce((n, s) => n + (s.minutes || 0), 0), recent };
}
