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
export function message(sub) {
  const name = sub.name ? `${sub.name}, ` : '';
  return { title: 'Time to train', body: `${name}today's ${sub.minutes || 45}-minute session is ready. Open Lever and hit start.` };
}
