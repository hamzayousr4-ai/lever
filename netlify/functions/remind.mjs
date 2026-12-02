// Runs every 15 minutes and sends "time to train" to anyone whose training time just started.
import { getStore } from '@netlify/blobs';
import * as webpush from 'web-push';
import { isDue, isWeeklyDue, localParts, message, weeklyMessage } from '../lib/due.mjs';
import { getVapid } from '../lib/vapid.mjs';

export default async () => {
  await getVapid();
  const store = getStore('lever-subscriptions');
  const { blobs } = await store.list();
  const now = new Date();
  let sent = 0;
  for (const { key } of blobs) {
    const sub = await store.get(key, { type: 'json' }).catch(() => null);
    if (!sub) continue;
    const daily = isDue(sub, now), weekly = isWeeklyDue(sub, now);
    if (!daily && !weekly) continue;
    try {
      if (daily) { await webpush.sendNotification(sub.subscription, JSON.stringify(message(sub, now))); sub.lastSent = localParts(now, sub.tz).date; sent++; }
      if (weekly) { await webpush.sendNotification(sub.subscription, JSON.stringify(weeklyMessage(sub))); sub.weeklySent = localParts(now, sub.tz).date; sent++; }
      await store.setJSON(key, sub);
    } catch (e) {
      console.error('push failed', e.statusCode || '', String(e.message).slice(0, 160));
      if (e.statusCode === 404 || e.statusCode === 410) await store.delete(key); // subscription expired
    }
  }
  console.log(`reminders sent: ${sent}`);
};
export const config = { schedule: '*/15 * * * *' };
