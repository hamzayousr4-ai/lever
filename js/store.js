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
export function set(s) { state = s; save(); }
export function save() {
  if (!state) return;
  state.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  clearTimeout(saveTimer);
  saveTimer = setTimeout(pushRemote, 1200);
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
export function reset() { state = null; try { localStorage.removeItem(KEY); } catch {} if (docRef) docRef.delete().catch(() => {}); }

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
