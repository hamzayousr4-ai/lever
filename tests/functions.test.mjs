// Reminders end to end on the Cloudflare server code: in-memory KV, real VAPID keys, encrypted push to a local
// HTTPS server. The receiver decrypts each push (RFC 8291) and checks the VAPID signature (RFC 8292).
import assert from 'node:assert/strict';
import https from 'node:https';
import { execSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { subscribe, remind, vapid, _resetVapidCache } from '../server/api.mjs';
import { memoryKV } from '../server/kv.mjs';
import { b64u, unb64u } from '../server/webpush.mjs';
const subtle = crypto.subtle, enc = new TextEncoder();
const dir = mkdtempSync(tmpdir() + '/lever-'); execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${dir}/k.pem -out ${dir}/c.pem -days 1 -subj /CN=localhost 2>/dev/null`);
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // test-only: trust the throwaway local certificate
const received = [];
const srv = https.createServer({ key: readFileSync(`${dir}/k.pem`), cert: readFileSync(`${dir}/c.pem`) }, (req, res) => { const b = []; req.on('data', d => b.push(d)); req.on('end', () => { received.push({ headers: req.headers, body: new Uint8Array(Buffer.concat(b)) }); res.writeHead(201); res.end(); }); });
await new Promise(r => srv.listen(0, r));
// the "browser": its own key pair + auth secret
const ua = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const uaPub = new Uint8Array(await subtle.exportKey('raw', ua.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
const subscription = { endpoint: `https://localhost:${srv.address().port}/push/abc`, keys: { p256dh: b64u(uaPub), auth: b64u(auth) } };
const hkdf = async (salt, ikm, info, len) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), len * 8));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function decrypt(body) {
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, ua.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const key = await subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
  const pt = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12) }, key, ct));
  assert.equal(pt[pt.length - 1], 2, 'last-record delimiter'); return JSON.parse(new TextDecoder().decode(pt.slice(0, -1)));
}
async function checkVapid(h, serverKey) {
  const m = h.match(/^vapid t=([^,]+), k=(.+)$/); assert.ok(m, 'vapid header'); assert.equal(m[2], serverKey);
  const [hd, pl, sig] = m[1].split('.'), pub = unb64u(m[2]);
  const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33)) }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64u(sig), enc.encode(hd + '.' + pl)), 'VAPID signature valid');
  const claims = JSON.parse(new TextDecoder().decode(unb64u(pl))); assert.equal(claims.aud, new URL(subscription.endpoint).origin); assert.ok(claims.exp > Date.now() / 1000);
}
const kv = memoryKV(), env = { SITE_URL: 'https://lever.example.workers.dev' };
const key1 = (await (await vapid(null, kv)).json()).key; assert.ok(key1.length > 60, 'key generated');
_resetVapidCache(); assert.equal((await (await vapid(null, kv)).json()).key, key1, 'same key after restart (stored)');
const req = (method, body) => new Request('http://x/api/subscribe', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
assert.equal((await subscribe(req('POST', { subscription, days: [0, 1, 2, 3, 4, 5, 6], time: '00:00', tz: 'UTC', name: 'Hamza', minutes: 45 }), kv, env)).status, 204);
const k = [...kv.m.keys()].find(x => x.startsWith('subs:'));
const now = new Date(), hhmm = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
kv.m.set(k, JSON.stringify({ ...JSON.parse(kv.m.get(k)), time: hhmm }));
assert.equal(await remind(kv, env), 1); assert.equal(received.length, 1, 'one push sent');
assert.equal(received[0].headers['content-encoding'], 'aes128gcm'); await checkVapid(received[0].headers.authorization, key1);
const msg = await decrypt(received[0].body); assert.ok(msg.title && msg.body, 'decrypts to a notification: ' + JSON.stringify(msg).slice(0, 80));
assert.equal(await remind(kv, env), 0, 'not sent twice the same day');
assert.equal((await subscribe(req('POST', { subscription, test: true }), kv, env)).status, 204); assert.equal(received.length, 2, 'test push');
assert.equal((await decrypt(received[1].body)).title, 'Lever');
assert.equal((await subscribe(req('POST', { subscription: { endpoint: 'http://evil/x', keys: subscription.keys } }), kv, env)).status, 400, 'https endpoints only');
assert.equal((await subscribe(req('DELETE', { endpoint: subscription.endpoint }), kv, env)).status, 204); assert.ok(![...kv.m.keys()].some(x => x.startsWith('subs:')), 'unsubscribed');
srv.close();
console.log('FUNCTION TESTS PASSED (push encrypted + decrypted, VAPID verified, deduplicated)');
