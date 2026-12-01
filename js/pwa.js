// Installable app: service worker (offline), install prompt, and push reminders via the Netlify functions.
let deferredPrompt = null;
const standalone = () => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { return false; } };
const framed = () => { try { return window.self !== window.top; } catch { return true; } };
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const API = '/.netlify/functions';

export function register() {
  if (framed() || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; document.dispatchEvent(new Event('lever-installable')); });
}

const b64ToBytes = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...b].map(c => c.charCodeAt(0))); };
const pushSupported = () => !framed() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function payload(S, sub) {
  return { subscription: sub, days: S.profile.days, time: S.settings.time || '16:30', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, name: S.profile.name, minutes: S.profile.minutes };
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
export async function testPush() {
  const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (!sub) throw new Error('none');
  const r = await fetch(`${API}/subscribe?test=1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subscription: sub, test: true }) });
  if (!r.ok) throw new Error('server');
}

export function renderPanel(el, S, { save, toast, rerender }) {
  if (!el) return;
  if (framed()) {
    el.innerHTML = `<p class="small mut">Install Lever as a real app to unlock camera rep counting, offline training and "time to train" notifications. This version runs inside Claude, which blocks the camera and notifications. See the setup guide that came with the app files.</p>`;
    return;
  }
  const inst = standalone();
  el.innerHTML = `
    <div class="row"><span class="pill ${inst ? 'good' : ''}">${inst ? 'Installed' : 'In the browser'}</span><span class="pill good">Works offline</span></div>
    ${inst ? '' : deferredPrompt ? `<button class="btn sm pri" id="pwa-install" style="justify-self:start">Install Lever on this device</button>` : isIOS() ? `<p class="small mut">To install on iPhone: tap the Share button in Safari, then <b>Add to Home Screen</b>. Notifications on iPhone only work from the installed app.</p>` : `<p class="small mut">Use your browser menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>`}
    ${pushSupported() ? `<div class="srow"><div><b>Training-day notifications</b><p class="small mut">"Time to train" at your training time</p></div><button class="tog" role="switch" id="pwa-push" aria-checked="${!!S.settings.push}" aria-label="Training-day notifications"></button></div>
      ${S.settings.push ? '<button class="btn sm" id="pwa-test" style="justify-self:start">Send a test</button>' : ''}` : `<p class="small mut">${isIOS() && !inst ? 'Install the app first to turn on notifications.' : 'Notifications are not supported in this browser.'}</p>`}`;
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
  el.querySelector('#pwa-test')?.addEventListener('click', async () => { try { await testPush(); toast('Test sent — it should arrive in a few seconds'); } catch { toast('Could not send a test'); } });
  document.addEventListener('lever-installable', () => rerender(), { once: true });
}
