import { getStore } from '@netlify/blobs';
import * as webpush from 'web-push';
import { createHash } from 'node:crypto';
import { getVapid } from '../lib/vapid.mjs';
import { message } from '../lib/due.mjs';
// Only the fields reminders use, size-limited.
const cleanRank = r => r && typeof r === 'object' ? { level: +r.level || 1, pct: Math.max(0, Math.min(100, +r.pct || 0)), tier: String(r.tier || '').slice(0, 30), tierIdx: Math.max(0, Math.min(8, +r.tierIdx || 0)),
  next: r.next ? String(r.next).slice(0, 30) : null, met: +r.met || 0, of: +r.of || 5, needs: (Array.isArray(r.needs) ? r.needs : []).slice(0, 5).map(x => ({ area: String(x.area || '').slice(0, 20), ex: String(x.ex || '').slice(0, 60) })),
  gain: Math.max(0, Math.min(200, +r.gain || 0)), lastSession: /^\d{4}-\d{2}-\d{2}$/.test(r.lastSession || '') ? r.lastSession : null, weekSessions: +r.weekSessions || 0, weekGain: +r.weekGain || 0 } : null;
const keyOf = endpoint => createHash('sha256').update(endpoint).digest('hex').slice(0, 40);

export default async req => {
  const store = getStore('lever-subscriptions');
  const body = await req.json().catch(() => ({}));
  if (req.method === 'DELETE') { if (body.endpoint) await store.delete(keyOf(body.endpoint)); return new Response(null, { status: 204 }); }
  if (req.method !== 'POST' || !body.subscription?.endpoint) return new Response('bad request', { status: 400 });
  if (body.test) {
    await getVapid();
    await webpush.sendNotification(body.subscription, JSON.stringify(body.rank ? { ...message({ ...body, rank: cleanRank(body.rank), tz: body.tz }), title: 'Notifications are on' } : { title: 'Lever', body: 'Notifications are working. See you on your next training day.' }));
    return new Response(null, { status: 204 });
  }
  const days = (body.days || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
  const time = /^\d{2}:\d{2}$/.test(body.time || '') ? body.time : '16:30';
  const k = keyOf(body.subscription.endpoint);
  const prev = await store.get(k, { type: 'json' }).catch(() => null);
  await store.setJSON(k, { subscription: body.subscription, days, time, tz: String(body.tz || 'UTC').slice(0, 60), name: String(body.name || '').slice(0, 30), minutes: +body.minutes || 45, lastSent: prev?.lastSent || null, weeklySent: prev?.weeklySent || null, rank: cleanRank(body.rank) });
  return new Response(null, { status: 204 });
};
export const config = { path: '/.netlify/functions/subscribe' };
