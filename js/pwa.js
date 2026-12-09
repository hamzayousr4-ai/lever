// Installable app: service worker (offline), install prompt, and push reminders via the Netlify functions.
let deferredPrompt = null;
const standalone = () => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { return false; } };
const framed = () => { try { return window.self !== window.top; } catch { return true; } };
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const API = '/api';

export function register() {
  if (framed() || !('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    // look for a new version whenever the app comes back to the front (an iPhone home-screen app is usually resumed,
    // not relaunched, so it would otherwise keep running the old version)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  // a new version took over: reload into it, but never in the middle of a workout or warm-up; wait until it's closed
  let reloading = false;
  const apply = () => {
    if (reloading) return;
    const busy = ['player', 'sheet'].some(id => { const el = document.getElementById(id); return el && !el.hidden; });
    if (busy) return void setTimeout(apply, 3000);
    reloading = true; location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) apply(); });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; document.dispatchEvent(new Event('lever-installable')); });
}

const b64ToBytes = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...b].map(c => c.charCodeAt(0))); };
const pushSupported = () => !framed() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// A small rank snapshot travels with the subscription so reminders can say something true and specific.
let rankSnap = null;
export function setRankSnapshot(fn) { rankSnap = fn; }
function payload(S, sub) {
  return { subscription: sub, days: S.profile.days, time: S.settings.time || '16:30', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, name: S.profile.name, minutes: S.profile.minutes, rank: rankSnap ? rankSnap(S) : null };
}

export async function enablePush(S) {
  if (!pushSupported()) throw new Error('unsupported');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('denied');
  const r = await fetch(`${API}/vapid`); if (!r.ok) throw new Error('server');
  const { key } = await r.json(); if (!key) throw new Error('server');
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  const s = await fetch(`${API}/subscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload(S, sub)) });
  if (!s.ok) throw new Error('server');
  S.settings.push = true;
}
export async function disablePush(S) {
  S.settings.push = false;
  try {
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
    if (sub) { await fetch(`${API}/subscribe`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {}); await sub.unsubscribe(); }
  } catch {}
}
// keep the server's copy of days/time in step with the app
export async function syncPush(S) {
  if (!S.settings.push || !pushSupported()) return;
  const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (!sub) return;
  await fetch(`${API}/subscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload(S, sub)) });
}
export async function testPush(S) {
  const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (!sub) throw new Error('none');
  const r = await fetch(`${API}/subscribe?test=1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(S ? payload(S, sub) : { subscription: sub }), test: true }) });
  if (!r.ok) throw new Error('server');
}

export function renderPanel(el, S, { save, toast, rerender, openSheet }) {
  if (!el) return;
  if (framed()) {
    el.innerHTML = `<p class="small mut">Install Lever as a real app to unlock camera rep counting, offline training and "time to train" notifications. This version runs inside Claude, which blocks the camera and notifications. See the setup guide that came with the app files.</p>`;
    return;
  }
  const inst = standalone();
  el.innerHTML = `
    <div class="row"><span class="pill ${inst ? 'good' : ''}">${inst ? 'Installed' : 'In the browser'}</span><span class="pill good">Works offline</span></div>
    ${inst ? '' : deferredPrompt ? `<button class="btn sm pri" id="pwa-install" style="justify-self:start">Install Lever on this device</button>` : `<button class="btn sm pri" id="pwa-guide" style="justify-self:start">How to install</button>${isIOS() ? '<p class="small mut">Notifications on iPhone only work from the installed app.</p>' : ''}`}
    ${pushSupported() ? `<div class="srow"><div><b>Training-day notifications</b><p class="small mut">"Time to train" at your training time</p></div><button class="tog" role="switch" id="pwa-push" aria-checked="${!!S.settings.push}" aria-label="Training-day notifications"></button></div>
      ${S.settings.push ? '<button class="btn sm" id="pwa-test" style="justify-self:start">Send a test</button>' : ''}` : `<p class="small mut">${isIOS() && !inst ? 'Install the app first to turn on notifications.' : 'Notifications are not supported in this browser.'}</p>`}`;
  el.querySelector('#pwa-guide')?.addEventListener('click', () => openSheet?.(guide()));
  el.querySelector('#pwa-install')?.addEventListener('click', async () => { deferredPrompt.prompt(); await deferredPrompt.userChoice.catch(() => {}); deferredPrompt = null; rerender(); });
  el.querySelector('#pwa-push')?.addEventListener('click', async () => {
    try {
      if (S.settings.push) { await disablePush(S); toast('Notifications off'); }
      else { await enablePush(S); toast('Notifications on for your training days'); }
    } catch (e) {
      S.settings.push = false;
      toast(e.message === 'denied' ? 'Notifications were blocked — allow them in your settings' : e.message === 'server' ? 'The reminder service isn’t set up on this host yet' : 'Notifications aren’t supported here');
    }
    save(); rerender();
  });
  el.querySelector('#pwa-test')?.addEventListener('click', async () => { try { await testPush(S); toast('Test sent — it should arrive in a few seconds'); } catch { toast('Could not send a test'); } });
  document.addEventListener('lever-installable', () => rerender(), { once: true });
}

// ---------- install banner (one tap where the browser allows it, a guide on iPhone) ----------
const DISMISS = 'lever.installDismissed';
const isAndroid = () => /android/i.test(navigator.userAgent);
export const installable = () => !framed() && !standalone() && (deferredPrompt || isIOS() || isAndroid());
const guide = () => isIOS() ? `<p class="eyebrow">Install on iPhone</p><h2 class="xtitle">Add Lever to your Home Screen</h2>
    <p class="mut" style="margin:6px 0 16px">Apple doesn't allow an install button, so it takes three taps — once.</p>
    <ol class="iguide">
      <li><span class="num">1</span><div><b>Tap Share</b><span>The square with an arrow ${svgShare}. In Safari it's in the bottom bar — if you only see <b>•••</b>, tap that first. Using Chrome? It's at the top right.</span></div></li>
      <li><span class="num">2</span><div><b>Tap “Add to Home Screen”</b><span>Scroll down the list if you don't see it. If there's an <b>Open as Web App</b> switch, leave it on.</span></div></li>
      <li><span class="num">3</span><div><b>Tap “Add”</b><span>Then open Lever from the new icon on your Home Screen — not from the browser.</span></div></li>
    </ol>
    <p class="small mut" style="margin-top:16px">The installed app runs full-screen, works offline and is the only way iPhone allows training-day notifications.</p>`
  : `<p class="eyebrow">Install Lever</p><h2 class="xtitle">Add Lever to your phone</h2>
    <ol class="iguide">
      <li><span class="num">1</span><div><b>Open the browser menu</b><span>The <b>⋮</b> button at the top right in Chrome, or <b>≡</b> at the bottom in Samsung Internet.</span></div></li>
      <li><span class="num">2</span><div><b>Tap “Install app” or “Add to Home screen”</b><span>Then confirm.</span></div></li>
    </ol>`;
const svgShare = '<svg viewBox="0 0 24 24" class="ishare" aria-label="Share icon"><path d="M12 3v12M8 7l4-4 4 4M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/></svg>';
export function installBanner(el, { toast, openSheet, force = false }) {
  if (!el) return;
  let off = 0; try { off = +localStorage.getItem(DISMISS) || 0; } catch {}
  if (!installable() || (!force && Date.now() - off < 5 * 864e5)) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="ibanner"><img src="icons/icon-192.png" alt="" width="48" height="48"><div class="grow"><b>Install the Lever app</b><span>Full screen, works offline, training reminders.</span></div><button class="btn sm pri" id="ib-go">${deferredPrompt ? 'Install' : 'How to install'}</button><button class="ib-x" id="ib-x" aria-label="Not now">✕</button></div>`;
  el.querySelector('#ib-go').onclick = async () => {
    if (deferredPrompt) {
      const p = deferredPrompt; deferredPrompt = null; p.prompt();
      const c = await p.userChoice.catch(() => ({}));
      if (c.outcome === 'accepted') { toast('Installing Lever — open it from your home screen'); el.innerHTML = ''; } else installBanner(el, { toast, openSheet, force });
    } else openSheet(guide());
  };
  el.querySelector('#ib-x').onclick = () => { try { localStorage.setItem(DISMISS, Date.now()); } catch {} el.innerHTML = ''; };
  document.addEventListener('lever-installable', () => installBanner(el, { toast, openSheet, force }), { once: true });
}
export const installGuide = guide;
addEventListener('appinstalled', () => { deferredPrompt = null; document.querySelectorAll('.ibanner').forEach(b => b.remove()); });
