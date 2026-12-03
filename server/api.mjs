// Lever's server: cloud backup/sync, read-only parent links, push subscriptions and the reminder job.
// Runs on Cloudflare Workers (worker/index.mjs) with KV storage; storage is passed in so tests can fake it.
import { store } from './kv.mjs';
import { generateVapidKeys, sendNotification } from './webpush.mjs';
import { isDue, isWeeklyDue, localParts, message, weeklyMessage } from './due.mjs';

const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const none = () => new Response(null, { status: 204 });
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => { let s = ''; for (const x of crypto.getRandomValues(new Uint8Array(10))) s += ALPH[x % 32]; return s.slice(0, 5) + '-' + s.slice(5); };
export const validCode = c => /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(c || '');
const clean = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(.{5})(.{5})$/, '$1-$2');
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);

// ---------- push keys: created once and kept in storage, so notifications need no setup ----------
let vapidCache = null;
export async function getVapid(kv) {
  if (vapidCache) return vapidCache;
  const cfg = store(kv, 'config');
  vapidCache = await cfg.get('vapid');
  if (!vapidCache?.publicKey) { vapidCache = await generateVapidKeys(); await cfg.set('vapid', vapidCache); }
  return vapidCache;
}
export const _resetVapidCache = () => { vapidCache = null; };
const subjectOf = env => env.VAPID_SUBJECT || env.SITE_URL || 'mailto:lever-app@users.noreply.github.com';

// ---------- sync + parent view ----------
export async function sync(req, kv) {
  const s = store(kv, 'sync'), url = new URL(req.url);
  const watch = clean(url.searchParams.get('watch'));
  if (watch && req.method === 'GET') {
    if (!validCode(watch)) return json({ error: 'bad-code' }, 400);
    const w = await s.get('w/' + watch), d = w && await s.get(w.code);
    if (!d) return json({ error: 'not-found' }, 404);
    const { cloudCode, watchCode, cloudAt, ...state } = d.state; // the parent never sees the backup code
    return json({ state, updatedAt: d.updatedAt });
  }
  if (watch && req.method === 'DELETE') { if (validCode(watch)) await s.delete('w/' + watch); return none(); }
  if (req.method === 'GET') {
    const code = clean(url.searchParams.get('code'));
    if (!validCode(code)) return json({ error: 'bad-code' }, 400);
    const d = await s.get(code);
    return d ? json({ code, ...d }) : json({ error: 'not-found' }, 404);
  }
  if (req.method === 'DELETE') { const code = clean(url.searchParams.get('code')); if (validCode(code)) await s.delete(code); return none(); }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const text = await req.text();
  if (text.length > 4e6) return json({ error: 'too-big' }, 413);
  let b; try { b = JSON.parse(text); } catch { return json({ error: 'bad-json' }, 400); }
  if (b?.watch) {
    const code = clean(b.code);
    if (!validCode(code) || !(await s.get(code))) return json({ error: 'not-found' }, 404);
    const w = newCode(); await s.set('w/' + w, { code, at: Date.now() });
    return json({ watch: w });
  }
  if (!b?.state?.profile || !b.state.v) return json({ error: 'bad-state' }, 400);
  const code = b.code ? clean(b.code) : newCode();
  if (!validCode(code)) return json({ error: 'bad-code' }, 400);
  const updatedAt = +b.state.updatedAt || Date.now();
  if (b.code) { const prev = await s.get(code); if (prev && prev.updatedAt > updatedAt && !b.force) return json({ code, conflict: true, updatedAt: prev.updatedAt }, 409); }
  await s.set(code, { state: b.state, updatedAt, savedAt: Date.now() });
  return json({ code, updatedAt });
}

// ---------- push subscriptions ----------
const cleanRank = r => r && typeof r === 'object' ? { level: +r.level || 1, pct: Math.max(0, Math.min(100, +r.pct || 0)), tier: String(r.tier || '').slice(0, 30), tierIdx: Math.max(0, Math.min(8, +r.tierIdx || 0)),
  next: r.next ? String(r.next).slice(0, 30) : null, met: +r.met || 0, of: +r.of || 5, needs: (Array.isArray(r.needs) ? r.needs : []).slice(0, 5).map(x => ({ area: String(x.area || '').slice(0, 20), ex: String(x.ex || '').slice(0, 60) })),
  gain: Math.max(0, Math.min(200, +r.gain || 0)), lastSession: /^\d{4}-\d{2}-\d{2}$/.test(r.lastSession || '') ? r.lastSession : null, weekSessions: +r.weekSessions || 0, weekGain: +r.weekGain || 0 } : null;
export async function vapid(req, kv) { return json({ key: (await getVapid(kv)).publicKey }); }
export async function subscribe(req, kv, env = {}) {
  const s = store(kv, 'subs');
  const body = await req.json().catch(() => ({}));
  if (req.method === 'DELETE') { if (body.endpoint) await s.delete(await sha(body.endpoint)); return none(); }
  if (req.method !== 'POST' || !body.subscription?.endpoint || !/^https:\/\//.test(body.subscription.endpoint)) return new Response('bad request', { status: 400 });
  if (body.test) {
    const payload = body.rank ? { ...message({ ...body, rank: cleanRank(body.rank), tz: body.tz }), title: 'Notifications are on' } : { title: 'Lever', body: 'Notifications are working. See you on your next training day.' };
    await sendNotification(body.subscription, JSON.stringify(payload), await getVapid(kv), subjectOf(env));
    return none();
  }
  const days = (body.days || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
  const time = /^\d{2}:\d{2}$/.test(body.time || '') ? body.time : '16:30';
  const k = await sha(body.subscription.endpoint), prev = await s.get(k);
  await s.set(k, { subscription: body.subscription, days, time, tz: String(body.tz || 'UTC').slice(0, 60), name: String(body.name || '').slice(0, 30), minutes: +body.minutes || 45, lastSent: prev?.lastSent || null, weeklySent: prev?.weeklySent || null, rank: cleanRank(body.rank) });
  return none();
}

// ---------- reminders: every 15 minutes ----------
export async function remind(kv, env = {}, now = new Date()) {
  const s = store(kv, 'subs'), keys = await getVapid(kv); let sent = 0;
  for (const key of await s.keys()) {
    const sub = await s.get(key); if (!sub) continue;
    const daily = isDue(sub, now), weekly = isWeeklyDue(sub, now);
    if (!daily && !weekly) continue;
    try {
      if (daily) { await sendNotification(sub.subscription, JSON.stringify(message(sub, now)), keys, subjectOf(env)); sub.lastSent = localParts(now, sub.tz).date; sent++; }
      if (weekly) { await sendNotification(sub.subscription, JSON.stringify(weeklyMessage(sub)), keys, subjectOf(env)); sub.weeklySent = localParts(now, sub.tz).date; sent++; }
      await s.set(key, sub);
    } catch (e) {
      console.error('push failed', e.statusCode || '', String(e.message).slice(0, 160));
      if (e.statusCode === 404 || e.statusCode === 410) await s.delete(key); // subscription expired
    }
  }
  return sent;
}

// ---------- "Wrong count?" reports ----------
// POST: one set's movement record (joint positions only) + the true count, filed under a code. GET ?code lists a
// code's reports, GET ?code&id returns one. Kept 180 days.
export async function trace(req, kv) {
  const s = store(kv, 'trace'), url = new URL(req.url);
  if (req.method === 'GET') {
    const code = clean(url.searchParams.get('code')), id = url.searchParams.get('id');
    if (!validCode(code)) return json({ error: 'bad-code' }, 400);
    if (id) { const t = await s.get(code + '/' + id.replace(/[^a-z0-9]/gi, '')); return t ? json(t) : json({ error: 'not-found' }, 404); }
    const idx = await s.get(code + '/index') || [];
    return json({ code, reports: idx });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const text = await req.text();
  if (text.length > 3e6) return json({ error: 'too-big' }, 413);
  let b; try { b = JSON.parse(text); } catch { return json({ error: 'bad-json' }, 400); }
  if (!Array.isArray(b.frames) || !Number.isFinite(+b.actual) || !Number.isFinite(+b.counted)) return json({ error: 'bad-report' }, 400);
  const code = b.code && validCode(clean(b.code)) ? clean(b.code) : newCode();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const meta = { id, at: Date.now(), ex: String(b.ex || '').slice(0, 30), counted: +b.counted, actual: +b.actual, model: String(b.model || '').slice(0, 8), frames: b.frames.length };
  await kv.put('trace:' + code + '/' + id, JSON.stringify({ ...meta, rot: +b.rot || 0, aspect: +b.aspect || 0, why: Array.isArray(b.why) ? b.why.slice(0, 200) : [], ua: String(b.ua || '').slice(0, 160), frames: b.frames }), { expirationTtl: 180 * 86400 });
  const idx = (await s.get(code + '/index') || []).concat(meta).slice(-200);
  await kv.put('trace:' + code + '/index', JSON.stringify(idx), { expirationTtl: 180 * 86400 });
  return json({ code, id });
}

// ---------- router ----------
export async function handle(req, env) {
  const p = new URL(req.url).pathname.replace(/\/+$/, '');
  try {
    if (p === '/api/sync') return await sync(req, env.KV);
    if (p === '/api/vapid') return await vapid(req, env.KV);
    if (p === '/api/subscribe') return await subscribe(req, env.KV, env);
    if (p === '/api/trace') return await trace(req, env.KV);
  } catch (e) { console.error(e); return json({ error: 'server' }, 500); }
  return json({ error: 'not-found' }, 404);
}
