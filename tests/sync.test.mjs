// Cloud backup function: create, update, conflict, restore, delete.
import assert from 'node:assert/strict';
import { sync as syncApi, validCode } from '../server/api.mjs';
import { memoryKV } from '../server/kv.mjs';
const kv = memoryKV(), sync = req => syncApi(req, kv);
const R = (method, body, q = '') => new Request('http://x/api/sync' + q, { method, body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } });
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
// parent view: read-only code, never reveals the backup code, can't be used to write or restore
await sync(R('POST', { code, state: { ...st(3, 3000), cloudCode: code } }));
r = await sync(R('POST', { code, watch: true })); assert.equal(r.status, 200); const { watch } = await r.json(); assert.ok(validCode(watch) && watch !== code);
r = await sync(R('GET', null, '?watch=' + watch)); assert.equal(r.status, 200); const wj = await r.json();
assert.equal(wj.state.sessions.length, 3); assert.equal(wj.state.cloudCode, undefined, 'backup code hidden'); assert.ok(!JSON.stringify(wj).includes(code), 'no backup code anywhere');
assert.equal((await sync(R('GET', null, '?code=' + watch))).status, 404, 'watch code cannot restore');
await sync(R('POST', { code: watch, state: st(9, 9e12) }));
assert.equal((await sync(R('GET', null, '?watch=' + watch)).then(x => x.json())).state.sessions.length, 3, 'watch code cannot overwrite');
assert.equal((await sync(R('GET', null, '?code=' + code)).then(x => x.json())).state.sessions.length, 3, 'backup untouched');
assert.equal((await sync(R('POST', { code: 'AAAAA-AAAAA', watch: true }))).status, 404, 'no watch code without a backup');
assert.equal((await sync(R('DELETE', null, '?watch=' + watch))).status, 204);
assert.equal((await sync(R('GET', null, '?watch=' + watch))).status, 404, 'watch code revoked');
assert.equal((await sync(R('DELETE', null, '?code=' + code))).status, 204);
assert.equal((await sync(R('GET', null, '?code=' + code))).status, 404, 'deleted');
console.log('SYNC TESTS PASSED');
// "Wrong count?" reports: filed under a code, listed and read back, junk refused
{
  const { trace } = await import('../server/api.mjs');
  const T = (method, body, q = '') => new Request('http://x/api/trace' + q, { method, body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } });
  let r = await trace(T('POST', { ex: 'diamond_pu', counted: 3, actual: 8, frames: [[0, [], null]] }), kv); assert.equal(r.status, 200);
  const { code, id } = await r.json(); assert.ok(validCode(code) && id, 'new report code');
  r = await trace(T('POST', { code, ex: 'squat', counted: 10, actual: 10, frames: [] }), kv); assert.equal(r.status, 200); assert.equal((await r.json()).code, code, 'same code reused');
  const list = await (await trace(T('GET', null, '?code=' + code), kv)).json(); assert.equal(list.reports.length, 2); assert.equal(list.reports[0].actual, 8);
  const one = await (await trace(T('GET', null, `?code=${code}&id=${id}`), kv)).json(); assert.equal(one.ex, 'diamond_pu'); assert.equal(one.frames.length, 1);
  assert.equal((await trace(T('POST', { ex: 'x', frames: 'nope' }), kv)).status, 400, 'junk refused');
  assert.equal((await trace(T('GET', null, '?code=bad'), kv)).status, 400);
  console.log('TRACE TESTS PASSED');
}
