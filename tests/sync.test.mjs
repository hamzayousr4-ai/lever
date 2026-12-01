// Cloud backup function: create, update, conflict, restore, delete.
import assert from 'node:assert/strict';
const { default: sync, validCode } = await import('../netlify/functions/sync.mjs');
const R = (method, body, q = '') => new Request('http://x/.netlify/functions/sync' + q, { method, body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } });
const st = (n, t) => ({ v: 1, profile: { name: 'Hamza' }, sessions: Array(n).fill({}), updatedAt: t });
let r = await sync(R('POST', { state: st(1, 1000) })); assert.equal(r.status, 200);
const { code } = await r.json(); assert.ok(validCode(code), 'code format ' + code);
r = await sync(R('POST', { code, state: st(2, 2000) })); assert.equal(r.status, 200, 'newer copy saved');
r = await sync(R('POST', { code, state: st(1, 1500) })); assert.equal(r.status, 409, 'older copy refused');
r = await sync(R('POST', { code, state: st(1, 1500), force: true })); assert.equal(r.status, 200, 'forced');
r = await sync(R('GET', null, '?code=' + code.toLowerCase().replace('-', ' '))); assert.equal(r.status, 200, 'lowercase / spaced code accepted');
assert.equal((await r.json()).state.sessions.length, 1);
assert.equal((await sync(R('GET', null, '?code=AAAAA-AAAAA'))).status, 404);
assert.equal((await sync(R('GET', null, '?code=nope'))).status, 400);
assert.equal((await sync(R('POST', { state: { nope: 1 } }))).status, 400, 'rejects junk');
assert.equal((await sync(R('DELETE', null, '?code=' + code))).status, 204);
assert.equal((await sync(R('GET', null, '?code=' + code))).status, 404, 'deleted');
console.log('SYNC TESTS PASSED');
