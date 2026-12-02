// Cloud backup & sync. A random backup code is the key; the newest copy wins.
import { getStore } from '@netlify/blobs';
import { randomBytes } from 'node:crypto';
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => { let s = ''; for (const x of randomBytes(10)) s += ALPH[x % 32]; return s.slice(0, 5) + '-' + s.slice(5); };
export const validCode = c => /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(c || '');
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const clean = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(.{5})(.{5})$/, '$1-$2');

export default async req => {
  const store = getStore('lever-sync');
  const watch = clean(new URL(req.url).searchParams.get('watch'));
  // Parent view: a separate read-only code. It can read a summary copy, never write or reveal the backup code.
  if (watch && req.method === 'GET') {
    if (!validCode(watch)) return json({ error: 'bad-code' }, 400);
    const w = await store.get('w/' + watch, { type: 'json' }).catch(() => null);
    const d = w && await store.get(w.code, { type: 'json' }).catch(() => null);
    if (!d) return json({ error: 'not-found' }, 404);
    const { cloudCode, watchCode, cloudAt, ...state } = d.state;
    return json({ state, updatedAt: d.updatedAt });
  }
  if (watch && req.method === 'DELETE') { if (validCode(watch)) await store.delete('w/' + watch); return new Response(null, { status: 204 }); }
  if (req.method === 'GET') {
    const code = clean(new URL(req.url).searchParams.get('code'));
    if (!validCode(code)) return json({ error: 'bad-code' }, 400);
    const d = await store.get(code, { type: 'json' }).catch(() => null);
    return d ? json({ code, ...d }) : json({ error: 'not-found' }, 404);
  }
  if (req.method === 'DELETE') {
    const code = clean(new URL(req.url).searchParams.get('code'));
    if (validCode(code)) await store.delete(code);
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const text = await req.text();
  if (text.length > 4e6) return json({ error: 'too-big' }, 413);
  let b; try { b = JSON.parse(text); } catch { return json({ error: 'bad-json' }, 400); }
  if (b?.watch) {
    const code = clean(b.code);
    if (!validCode(code) || !(await store.get(code, { type: 'json' }).catch(() => null))) return json({ error: 'not-found' }, 404);
    const w = newCode(); await store.setJSON('w/' + w, { code, at: Date.now() });
    return json({ watch: w });
  }
  if (!b?.state?.profile || !b.state.v) return json({ error: 'bad-state' }, 400);
  let code = b.code ? clean(b.code) : newCode();
  if (!validCode(code)) return json({ error: 'bad-code' }, 400);
  const updatedAt = +b.state.updatedAt || Date.now();
  if (b.code) {
    const prev = await store.get(code, { type: 'json' }).catch(() => null);
    if (prev && prev.updatedAt > updatedAt && !b.force) return json({ code, conflict: true, updatedAt: prev.updatedAt }, 409);
  }
  await store.setJSON(code, { state: b.state, updatedAt, savedAt: Date.now() });
  return json({ code, updatedAt });
};
export const config = { path: '/.netlify/functions/sync' };
