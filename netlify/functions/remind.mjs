// Runs every 15 minutes and sends "time to train" to anyone whose training time just started.
import { getStore } from '@netlify/blobs';
import * as webpush from 'web-push';
import { isDue, localParts, message } from '../lib/due.mjs';

export default async () => {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  const store = getStore('lever-subscriptions');
  const { blobs } = await store.list();
  const now = new Date();
  let sent = 0;
  for (const { key } of blobs) {
    const sub = await store.get(key, { type: 'json' }).catch(() => null);
    if (!sub || !isDue(sub, now)) continue;
    try {
      await webpush.sendNotification(sub.subscription, JSON.stringify(message(sub)));
      sub.lastSent = localParts(now, sub.tz).date; await store.setJSON(key, sub); sent++;
    } catch (e) {
      console.error('push failed', e.statusCode || '', String(e.message).slice(0, 160));
      if (e.statusCode === 404 || e.statusCode === 410) await store.delete(key); // subscription expired
    }
  }
  console.log(`reminders sent: ${sent}`);
};
export const config = { schedule: '*/15 * * * *' };
