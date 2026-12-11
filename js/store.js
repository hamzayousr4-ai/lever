// Persistence: this device (localStorage) + the viewer's Claude account (artifact db) when available.
const KEY = 'lever.v1';
let state = null, db = null, docRef = null, saveTimer = 0, writing = false, pending = false;
export const sync = { status: 'device', listeners: new Set() };
const emit = () => sync.listeners.forEach(f => f(sync.status));

export function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) state = JSON.parse(raw); } catch { state = null; }
  return state;
}
export function get() { return state; }
// A save must never fail silently: if the browser's storage is full, drop this device's diagnostics caches (camera
// and voice logs, rebuilt as you go) and try again; if it still fails, say so once (onSaveError).
export const saveHealth = { ok: true, onError: null };
function writeSafe() {
  const json = JSON.stringify(state);
  try { localStorage.setItem(KEY, json); saveHealth.ok = true; return true; } catch {}
  try { for (const k of Object.keys(localStorage)) if (k !== KEY && /^lever\.(diag|trace|vcstats|replay)/.test(k)) localStorage.removeItem(k); localStorage.setItem(KEY, json); saveHealth.ok = true; return true; } catch {}
  if (saveHealth.ok) { saveHealth.ok = false; try { saveHealth.onError?.(); } catch {} }
  return false;
}
export function set(s) { state = s; save(); }
export function save() {
  if (!state) return;
  state.updatedAt = Date.now();
  writeSafe();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(pushRemote, 1200);
  if (state.cloudCode) { clearTimeout(cloudTimer); cloudTimer = setTimeout(() => cloudPush().catch(() => {}), 3000); }
}
async function pushRemote() {
  if (!docRef || !state) return;
  if (writing) { pending = true; return; }
  writing = true;
  try { await docRef.set({ json: JSON.stringify(state), updatedAt: state.updatedAt }); sync.status = 'account'; }
  catch { sync.status = 'device'; }
  writing = false; emit();
  if (pending) { pending = false; pushRemote(); }
}
// ---------- cloud backup (works on the hosted app; a backup code links devices) ----------
const API = '/api/sync';
let cloudTimer = 0, onRemoteCb = null;
export const cloud = { status: 'off', last: null, error: null };
const writeLocal = () => writeSafe();
const setCloud = (st, err = null) => { cloud.status = st; cloud.error = err; emit(); };
export const cloudAvailable = () => !(window.claude && window.claude.use) && (location.protocol === 'https:' || location.hostname === 'localhost');
async function call(method, body, code) {
  const r = await fetch(API + (code ? '?code=' + encodeURIComponent(code) : ''), { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}
export async function cloudEnable() {
  if (!state) throw new Error('nothing');
  const { ok, j } = await call('POST', { state });
  if (!ok || !j.code) throw new Error('server');
  state.cloudCode = j.code; state.cloudAt = Date.now(); writeLocal(); setCloud('on'); cloud.last = state.cloudAt;
  return j.code;
}
export async function cloudPush(force = false) {
  if (!state?.cloudCode) return;
  if (!navigator.onLine) return setCloud('offline');
  setCloud('saving');
  try {
    const { ok, status, j } = await call('POST', { code: state.cloudCode, state, force });
    if (status === 409) return cloudPull();
    if (!ok) throw new Error(j.error || 'server');
    state.cloudAt = Date.now(); cloud.last = state.cloudAt; writeLocal(); setCloud('on');
  } catch (e) { setCloud('error', e.message); }
}
// Pull a newer copy made on another device.
export async function cloudPull() {
  if (!state?.cloudCode || !navigator.onLine) return false;
  try {
    const { ok, j } = await call('GET', null, state.cloudCode);
    if (!ok) { if (j.error === 'not-found') return cloudPush(true).then(() => false); throw new Error(j.error); }
    cloud.last = Date.now(); setCloud('on');
    if (j.state && j.updatedAt > (state.updatedAt || 0) && !state.active) {
      const code = state.cloudCode; state = j.state; state.cloudCode = code; state.cloudAt = Date.now(); writeLocal();
      onRemoteCb && onRemoteCb(state); return true;
    }
    if ((state.updatedAt || 0) > j.updatedAt) cloudPush();
  } catch (e) { setCloud('error', e.message); }
  return false;
}
export async function cloudRestore(code) {
  const { ok, j } = await call('GET', null, code.trim());
  if (!ok) throw new Error(j.error === 'not-found' ? 'not-found' : j.error === 'bad-code' ? 'bad-code' : 'server');
  state = j.state; state.cloudCode = j.code; state.cloudAt = Date.now(); writeLocal(); cloud.last = state.cloudAt; setCloud('on');
  return state;
}
export async function cloudDisable(deleteCopy) {
  const code = state?.cloudCode; if (!code) return;
  if (state.watchCode) { fetch(API + '?watch=' + encodeURIComponent(state.watchCode), { method: 'DELETE' }).catch(() => {}); delete state.watchCode; }
  delete state.cloudCode; delete state.cloudAt; writeLocal(); setCloud('off');
  if (deleteCopy) await call('DELETE', null, code).catch(() => {});
}
export function cloudConnect(onRemote) {
  onRemoteCb = onRemote;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') cloudPull(); });
  addEventListener('online', () => cloudPull());
  if (!state?.cloudCode) return;
  cloud.status = 'on'; cloud.last = state.cloudAt || null;
  cloudPull();
}

// Parent view: a read-only link. The parent's device never stores or changes the athlete's data.
export async function watchCreate() {
  if (!state?.cloudCode) throw new Error('no-backup');
  if (state.watchCode) return state.watchCode;
  const { ok, j } = await call('POST', { code: state.cloudCode, watch: true });
  if (!ok || !j.watch) throw new Error(j.error || 'server');
  state.watchCode = j.watch; save(); return j.watch;
}
export async function watchRevoke() {
  const w = state?.watchCode; if (!w) return;
  delete state.watchCode; save();
  await fetch(API + '?watch=' + encodeURIComponent(w), { method: 'DELETE' }).catch(() => {});
}
export async function watchFetch(w) {
  const r = await fetch(API + '?watch=' + encodeURIComponent(w), { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'server');
  return j;
}

// "Wrong count?" reports: one set's movement record plus the true count, filed under the backup code (or a
// report code made on the first report) so the coach can tune counting to this person.
export async function sendTrace(t) {
  const code = state?.cloudCode || state?.reportCode || null;
  const r = await fetch('/api/trace', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, ...t, ua: navigator.userAgent.slice(0, 160) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'server');
  if (state && !state.cloudCode && j.code && state.reportCode !== j.code) { state.reportCode = j.code; save(); }
  if (state) { state.reportsSent = (state.reportsSent || 0) + 1; save(); }
  return j;
}

export function reset() { if (state?.cloudCode) cloudDisable(false); state = null; try { localStorage.removeItem(KEY); } catch {} if (docRef) docRef.delete().catch(() => {}); }

// Connect to the artifact database (per-person private doc). onRemote(newState) when remote is newer.
export async function connect(onRemote) {
  const use = window.claude && window.claude.use;
  if (!use) return;
  try {
    const [d, user] = await Promise.all([use('db'), use('user')]);
    if (!d || !user) return;
    const id = await user.id();
    if (!id) return;
    db = d; docRef = db.collection('data/users/' + id).doc('lever');
    const snap = await Promise.race([docRef.get(), new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 10000))]);
    const remote = snap && (snap.data ? snap.data() : snap);
    sync.status = 'account'; emit();
    if (remote && remote.json && (!state || remote.updatedAt > (state.updatedAt || 0))) {
      state = JSON.parse(remote.json);
      try { localStorage.setItem(KEY, remote.json); } catch {}
      onRemote(state);
    } else if (state) pushRemote();
  } catch { sync.status = 'device'; emit(); }
}
