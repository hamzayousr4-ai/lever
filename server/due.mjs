// When is a reminder due? Pure function so it can be tested.
// sub: { days:[0-6], time:'HH:MM', tz, lastSent:'YYYY-MM-DD' }  — window: the 15 minutes from the chosen time.
export function localParts(now, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(now).map(x => [x.type, x.value]));
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { date: `${p.year}-${p.month}-${p.day}`, dow, minutes: (+p.hour) * 60 + (+p.minute) };
}
export function isDue(sub, now = new Date(), windowMin = 15) {
  let lp; try { lp = localParts(now, sub.tz || 'UTC'); } catch { lp = localParts(now, 'UTC'); }
  if (!sub.days?.includes(lp.dow)) return false;
  if (sub.lastSent === lp.date) return false;
  const [h, m] = String(sub.time || '16:30').split(':').map(Number);
  const t = h * 60 + m;
  return lp.minutes >= t && lp.minutes < t + windowMin;
}
// Picks the most motivating TRUE thing to say, from the rank snapshot the app sends after each session.
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export function message(sub, now = new Date()) {
  const n = sub.name || 'Hey', r = sub.rank, mins = sub.minutes || 45;
  const base = { tag: 'lever-train', url: './#train', icon: r ? `icons/rank-${r.tierIdx}.png` : 'icons/icon-192.png' };
  if (!r) return { ...base, title: 'Time to train', body: `${n}, today's ${mins}-minute session is ready. Open Lever and hit start.` };
  const today = localParts(now, sub.tz || 'UTC').date, idle = r.lastSession ? daysBetween(r.lastSession, today) : null;
  const toNext = 100 - r.pct;
  if (idle != null && idle >= 4)
    return { ...base, title: `Your bar hasn't moved in ${idle} days`, body: `${n}, you're ${r.tier}, level ${r.level} at ${r.pct}%. One ${mins}-minute session gets it moving again.` };
  if (r.next && r.met === r.of - 1 && r.needs?.[0])
    return { ...base, url: './#progress/rank', title: `One standard from ${r.next}`, body: `Only ${r.needs[0].area.toLowerCase()} is left: ${r.needs[0].ex}. Every session in that area brings it closer.` };
  if (toNext <= Math.max(8, r.gain * 1.1))
    return { ...base, title: `Level ${r.level + 1} is one session away`, body: `${n}, you're at ${r.pct}% of level ${r.level}. A good session today should tip it over.` };
  return { ...base, title: `Time to train, ${n}`, body: `${r.tier} · level ${r.level}, ${r.pct}%. A good session is worth about +${r.gain}%${r.next ? `, and ${r.met}/${r.of} standards are met for ${r.next}` : ''}.` };
}
// Weekly rank report: Sunday at the user's training time (or 6 pm), once a week.
export function isWeeklyDue(sub, now = new Date(), windowMin = 15) {
  if (!sub.rank) return false;
  let lp; try { lp = localParts(now, sub.tz || 'UTC'); } catch { lp = localParts(now, 'UTC'); }
  if (lp.dow !== 0 || sub.weeklySent === lp.date) return false;
  const [h, m] = String(sub.days?.includes(0) ? '18:00' : (sub.time || '18:00')).split(':').map(Number), t = h * 60 + m;
  return lp.minutes >= t && lp.minutes < t + windowMin;
}
export function weeklyMessage(sub) {
  const r = sub.rank, n = sub.name || 'Your';
  const icon = `icons/rank-${r.tierIdx}.png`;
  if (!r.weekSessions) return { tag: 'lever-week', url: './#train', icon, title: 'Your week in Lever', body: `No sessions this week, so the bar stayed at ${r.pct}% of level ${r.level}. Your next training day is a fresh start.` };
  const gain = r.weekGain > 0 ? `+${r.weekGain} level${r.weekGain === 1 ? '' : 's'}` : 'holding steady';
  return { tag: 'lever-week', url: './#progress/rank', icon, title: `Week done: ${gain}`, body: `${r.weekSessions} session${r.weekSessions > 1 ? 's' : ''} · ${r.tier}, level ${r.level} (${r.pct}%)${r.next ? ` · ${r.met}/${r.of} standards met for ${r.next}` : ''}.` };
}
