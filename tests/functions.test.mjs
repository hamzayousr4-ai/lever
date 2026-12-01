// End-to-end check of the reminder functions: stubbed storage, real VAPID keys + encrypted push to a local server.
import assert from 'node:assert/strict';
import https from 'node:https';
import { execSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import crypto from 'node:crypto';
import * as webpush from 'web-push';
const keys = webpush.generateVAPIDKeys();
Object.assign(process.env, { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: 'mailto:test@example.com' });
const received = [];
const dir = mkdtempSync(tmpdir() + '/lever-'); execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${dir}/k.pem -out ${dir}/c.pem -days 1 -subj /CN=localhost 2>/dev/null`);
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // test-only: trust the throwaway local certificate
const srv = https.createServer({ key: readFileSync(`${dir}/k.pem`), cert: readFileSync(`${dir}/c.pem`) }, (req, res) => { let b = []; req.on('data', d => b.push(d)); req.on('end', () => { received.push({ headers: req.headers, len: Buffer.concat(b).length }); res.writeHead(201); res.end(); }); });
await new Promise(r => srv.listen(0, r));
const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
const subscription = { endpoint: `https://localhost:${srv.address().port}/push/abc`, keys: { p256dh: ecdh.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
const { default: vapid } = await import('../netlify/functions/vapid.mjs');
assert.equal((await (await vapid()).json()).key, keys.publicKey);
const { default: subscribe } = await import('../netlify/functions/subscribe.mjs');
const req = (method, body, q = '') => new Request('http://x/.netlify/functions/subscribe' + q, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
// training every day so the test does not depend on today's weekday
assert.equal((await subscribe(req('POST', { subscription, days: [0, 1, 2, 3, 4, 5, 6], time: '00:00', tz: 'UTC', name: 'Hamza', minutes: 45 }))).status, 204);
const { default: remind } = await import('../netlify/functions/remind.mjs');
const store = globalThis.__stores['lever-subscriptions'];
const k = [...store.keys()][0];
// force "now" into the window by setting time to the current UTC minute
const nowUtc = new Date(); const hhmm = `${String(nowUtc.getUTCHours()).padStart(2, '0')}:${String(nowUtc.getUTCMinutes()).padStart(2, '0')}`;
store.set(k, JSON.stringify({ ...JSON.parse(store.get(k)), time: hhmm }));
await remind();
assert.equal(received.length, 1, 'one push sent'); assert.equal(received[0].headers['content-encoding'], 'aes128gcm'); assert.ok(received[0].headers.authorization.startsWith('vapid '));
await remind(); assert.equal(received.length, 1, 'not sent twice the same day');
assert.equal((await subscribe(req('POST', { subscription, test: true }, '?test=1'))).status, 204); assert.equal(received.length, 2, 'test push');
assert.equal((await subscribe(req('DELETE', { endpoint: subscription.endpoint }))).status, 204); assert.equal(store.size, 0, 'unsubscribed');
srv.close();
console.log('FUNCTION TESTS PASSED (push encrypted, VAPID-signed, deduplicated)');
