import { VARIANTS } from './repcount.js';
import { NOTES } from './biomech.js';
import { EX, PATHS, COOLDOWN, mobilityFor, ladderFor, alternatives, imgSrc } from './exercises.js';
import { REPDB } from './repdb-data.js';
import { CFOS } from './cfos-map.js';
import { TEMPO_CLIPS } from './cfos-tempo.js';
import { initDemoVideos } from './demo-video.js';
import { createVoiceControl, prepareVoiceControl, VC_READY_KEY } from './voicectl.js';
import * as E from './engine.js';
import * as store from './store.js';
import * as voice from './voice.js';
import * as L from './lines.js';
import { cameraSupported, canCount, canHold, openCounter, openHold } from './camera.js';
import { restoreReplay } from './replay-data.js';
import * as pwa from './pwa.js';
import * as H from './hooks.js';
import * as WU from './warmup.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app'), tabs = $('#tabs'), sheet = $('#sheet'), player = $('#player');
let S = null;
const wideMQ = matchMedia('(min-width:1000px)');
const save = () => { store.set(S); };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
// Display digits sit in fixed-width slots so live timers don't jiggle (the display face has proportional figures).
const dg = v => String(v).replace(/\d/g, d => `<i class="d">${d}</i>`);
// Where an exercise sits on its movement's ladder (null for alternatives and conditioning).
const stepOf = id => { const e = EX[id], l = e && PATHS[e.path] ? ladderFor(e.path) : []; const i = l.indexOf(id); return i < 0 ? null : { n: i + 1, of: l.length }; };
const unitOf = id => EX[id].type === 'hold' ? 's' : '';
const tgt = (id, n) => `${n}${EX[id].type === 'hold' ? ' s' : ' reps'}${EX[id].uni ? ' per side' : ''}`;
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2026-12-04" -> "4 Dec" (or "Fri 4 Dec")
const fmtD = (d, wd) => { if (!d) return ''; const z = E.parseIso(d); return `${wd ? DOW[z.getDay()] + ' ' : ''}${z.getDate()} ${MON[z.getMonth()]}`; };
// ---------- streak, weekly challenges, medals ----------
const HICO = {
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6l1-7z"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.1 0-3.6 2.7-5.6 3.9-8.9.4 2 1.6 3.2 2.6 3.7.3-2.6 1.7-5 3.6-6.7-.2 2.9 2.9 5.4 2.9 9.9 0 4.6-2.6 8.1-6.5 8.1z"/>',
  up: '<path d="M5 19 19 5M9 5h10v10"/>',
  cam: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  check: '<path d="m6 12.5 4 4 8-9"/>',
};
const hsvg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${HICO[k]}</svg>`;
const camOn = () => { try { return cameraSupported(); } catch { return false; } };
// Post-set 3D replay: a looping preview of the best rep (tap for the full player). The recording is kept on this
// device only (memory, plus IndexedDB so a reload mid-rest doesn't lose it); it's offered for the set it came
// from until the next camera set replaces it.
const replaySlot = (rid, label = 'Watch your set in 3D') => rid && camOn() ? `<button class="rp-tz" id="rp-tz" data-rid="${rid}" aria-label="${label}"></button>` : '';
function mountReplay(title) {
  const host = document.getElementById('rp-tz'); if (!host) return;
  const rid = +host.dataset.rid;
  Promise.all([import('./replay.js'), restoreReplay(rid)]).then(([m, rec]) => {
    if (!host.isConnected) return;
    if (!rec || !m.replaySupported()) { host.remove(); return; }
    return m.mountTeaser(host, m.currentReplay(), { title, beforeOpen: () => voice.stop() }).then(t => { if (!t) host.remove(); });
  }).catch(() => host.remove());
}
// Challenges must match on every device (the parent view included), so the athlete's phone records whether it has a camera.
const camFlag = () => { if (S && camOn() && !S.camOk) { S.camOk = true; save(); } return !!S?.camOk; };
function flameBadge(n, lit) {
  return `<span class="flame${lit ? '' : ' out'}"><svg viewBox="0 0 48 56" aria-hidden="true"><defs><linearGradient id="flg" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#e8361a"/><stop offset=".55" stop-color="#ff6b2c"/><stop offset="1" stop-color="#ffb03a"/></linearGradient></defs>
    <path class="fo" d="M24 54C12.5 54 5 46.4 5 36.2 5 25.6 13 19.8 16.5 10c1.2 5.8 4.6 9.4 7.7 10.9C25 13.2 29.3 6.2 34.8 1.3c-.6 8.5 8.2 15.8 8.2 29C43 43.8 35.5 54 24 54z"/><path class="fi" d="M24 51c-5.8 0-9.6-3.8-9.6-9 0-5.6 4.4-8.6 6-13.4.9 3 2.7 4.7 4.3 5.3.5-3.6 2.7-7.2 5.2-9.3-.3 4.3 3.7 7.9 3.7 14.2C33.6 45.9 29.8 51 24 51z"/></svg><b class="num">${n}</b></span>`;
}
function dayStrip(st) {
  const L1 = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return `<ol class="dstrip">${st.days.map(d => `<li class="${d.did ? 'd-did' : d.planned ? (d.past && !d.today ? 'd-miss' : 'd-plan') : 'd-rest'}${d.today ? ' d-today' : ''}"><span>${L1[d.dow]}</span><i>${d.did ? hsvg('check') : ''}</i></li>`).join('')}</ol>`;
}
function chalRow(c, fresh) {
  const C = 2 * Math.PI * 17, f = Math.min(1, c.cur / c.target);
  return `<li class="chal${c.done ? ' done' : ''}${fresh ? ' fresh' : ''}" data-c="${c.id}"><span class="cring"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" class="tr"/><circle cx="20" cy="20" r="17" class="fg" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - f)).toFixed(1)}"/></svg>${hsvg(c.done ? 'check' : c.icon, 'ci')}</span>
    <span class="chbody"><b>${esc(c.name)}</b><span>${esc(c.desc)}</span></span><span class="cnum num">${c.done ? 'Done' : `${c.cur}<small>/${c.target}</small>`}</span></li>`;
}
function streakLine(st) {
  const more = Math.max(0, st.planned - st.done), s = n => n === 1 ? '' : 's';
  if (!st.planned) return 'No training days left this week. Your streak carries on Monday.';
  if (st.doneNow) return `Week done. Your streak is safe until Monday.`;
  if (!st.alive) return st.prev ? `This week can't be completed now. A new streak starts Monday.` : 'A new streak starts Monday.';
  return st.weeks ? `${more} more session${s(more)} this week keeps it alive.` : `Train all ${st.planned} planned day${s(st.planned)} this week to start one.`;
}
// Session summary: the week's challenges, with anything just completed lit up.
function sumHooks(h) {
  if (!h) return '';
  const head = h.perfect ? 'Perfect week. All three challenges done.' : h.weekDone ? `Week complete. ${h.weeks}-week streak.` : h.fresh.length ? `Challenge complete: ${h.fresh.map(id => H.POOL[id].name).join(' and ')}.` : 'This week';
  return `<div class="sumhooks${h.fresh.length || h.weekDone ? ' win' : ''}" id="sh"><p class="sh-h">${esc(head)}</p>${weekCard({ fresh: h.fresh, readOnly: true })}</div>`;
}
function celebrateHooks(h) {
  if (!h || !(h.fresh.length || h.weekDone)) return;
  const el = $('#sh'); if (!el) return;
  el.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
  setTimeout(() => { el.classList.add('pop'); fanfare(h.perfect); el.querySelectorAll('.chal.fresh .cring').forEach(r => burst(r, 16, .7)); if (h.weekDone) burst(el.querySelector('.flame'), 20, .8); }, 500);
}
// Weekly medals, newest first: three slots per week, one per challenge.
function medalShelf() {
  const m = S.medals || {}, keys = Object.keys(m).sort().reverse(), mc = H.medalCount(S), cur = H.challenges(S, { camera: camFlag() });
  const wkKey = E.iso(H.mondayOf(E.today(S._dayOffset || 0)));
  const all = keys.includes(wkKey) ? keys : [wkKey, ...keys];
  return `<div class="shelf"><div class="shelf-h"><div><b class="num">${mc.total}</b><span>challenge medals</span></div><div><b class="num">${mc.perfect}</b><span>perfect weeks</span></div></div>
    <ol class="mweeks">${all.slice(0, 8).map(k => { const got = m[k] || [], ids = k === wkKey ? cur.map(c => c.id) : got.concat(Array(Math.max(0, 3 - got.length)).fill(null));
      return `<li class="${got.length >= 3 ? 'perfect' : ''}"><span>${k === wkKey ? 'This week' : 'Week of ' + fmtD(k)}</span><span class="wkmed">${ids.slice(0, 3).map(id => `<i class="${id && got.includes(id) ? 'on' : ''}" title="${id ? H.POOL[id].name : ''}">${id ? hsvg(H.POOL[id].icon) : ''}</i>`).join('')}</span></li>`; }).join('')}</ol></div>`;
}
// One line on Train: streak, this week's days, challenges done. The full card lives in My Progress, Awards.
function weekStrip() {
  const st = H.streak(S), ch = H.challenges(S, { camera: camFlag() }), lit = st.weeks > 0 && st.alive, done = ch.filter(c => c.done).length;
  return `<a class="wkstrip${lit ? ' lit' : ''}" href="#progress/milestones" aria-label="Streak and challenges">${flameBadge(st.weeks, lit)}<span class="ws-t"><b>${st.weeks ? `${st.weeks}-week streak` : 'No streak yet'}</b><span>${done} of ${ch.length} challenges</span></span>${dayStrip(st)}</a>`;
}
function weekCard({ fresh = [], readOnly = false, st = H.streak(S), ch = H.challenges(S, { camera: camFlag() }), medals = H.medalCount(S) } = {}) {
  const lit = st.weeks > 0 && st.alive;
  return `<section class="wkcard${lit ? ' lit' : ''}">
    <div class="wk-top">${flameBadge(st.weeks, lit)}<div class="wk-t"><b>${st.weeks ? `${st.weeks}-week streak` : 'Week streak'}</b><span>${streakLine(st)}</span></div>
      <span class="medal" title="Challenge medals earned"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="rb" d="M8 2h3l2 6H10zM13 2h3l-2 6h-3z"/><circle cx="12" cy="15" r="6.5"/><path class="st" d="m12 11.6 1.1 2.2 2.4.3-1.8 1.7.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.7 2.4-.3z"/></svg><b class="num">${medals.total}</b></span></div>
    ${dayStrip(st)}
    <div class="wk-ch"><div class="wk-h"><b>This week's challenges</b><span>${ch.filter(c => c.done).length} of 3${ch.every(c => c.done) ? ' · perfect week' : ''}</span></div>
    <ol class="chals">${ch.map(c => chalRow(c, fresh.includes(c.id))).join('')}</ol></div>
    ${readOnly || !st.best ? '' : `<p class="wk-foot">Best streak: ${st.best} week${st.best === 1 ? '' : 's'}</p>`}
  </section>`;
}

// An exercise demonstration: the CrossFitOS 3D animation where one matches the movement (its clip plays in viewers
// big enough to watch, see demo-video.js; small ones flip between the start and peak frames), otherwise the RepDB
// illustration.
function demo(imgOrEx, opts = {}) {
  const img = EX[imgOrEx] ? EX[imgOrEx].img : imgOrEx;
  const cf = CFOS[img], alt = esc(opts.alt || (EX[imgOrEx]?.name || img) + ' demonstration'), tag = opts.tag ? `<span class="tag">${esc(opts.tag)}</span>` : '';
  const cyc = EX[imgOrEx]?.tempo ? 4.6 : 3.2;
  // start and peak sit in one .pose wrapper whose single animation decides which shows, so the two can never drift apart
  const pose = (a, b) => `<span class="pose${b ? ' two' : ''}"><img class="st" src="${a}" alt="${alt}" decoding="async">${b ? `<img class="pk" src="${b}" alt="" decoding="async">` : ''}</span>`;
  if (cf) {
    const b = `assets/cfos/${cf.id}/`, t = EX[imgOrEx]?.tempo;
    // a tempo exercise plays its clip retimed to the tempo: slow lowering, the pause held at the bottom
    const clip = t && TEMPO_CLIPS.has(cf.id + ' ' + t) ? `clip-${t}.webp` : 'clip.webp';
    return `<div class="demo cf"${cf.clip ? ` data-clip="${b}${clip}"` : ''} style="--cyc:${cyc}s">${pose(b + 'start.webp', cf.peak && b + 'peak.webp')}${tag}</div>`;
  }
  const frames = REPDB[img]?.frames || ['main'];
  return `<div class="demo" style="--cyc:${cyc}s">${pose(imgSrc(img, frames.includes('start') ? 'start' : 'main'), frames.includes('peak') && imgSrc(img, 'peak'))}${tag}</div>`;
}

// ---------------- boot & routing ----------------
// Appearance: dark by default (the workout player, rank emblems and 3D figures are designed on dark); light, or
// following the phone, from Training setup.
function applyTheme() {
  const t = S?.settings?.theme || 'dark', root = document.documentElement;
  if (t === 'system') delete root.dataset.theme; else root.dataset.theme = t;
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#101216' : '#ffffff');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme());
async function boot() {
  S = store.load();
  if (S && !S.v) S = null;
  applyTheme();
  store.saveHealth.onError = () => toast("This phone's storage is full, so your last change couldn't be saved. Free some space, then Lever saves again.");
  if (S) E.migrate(S);
  voice.init();
  initDemoVideos();
  voice.setOptional(Object.keys(EX).flatMap(id => [L.name(id), ...EX[id].cues.map(c => L.cue(c))]));
  if (S) voice.configure(S.settings);
  if (S?.settings.handsFree) voice.loadExtra('coach-vc').catch(() => {});
  else voice.loadPack('coach').catch(() => {}); // setup and the placement test speak in the Lever voice too
  route();
  window.addEventListener('hashchange', route);
  const sp = $('#splash'); if (sp) { sp.classList.add('out'); setTimeout(() => sp.remove(), 450); }
  store.connect(remote => { S = E.migrate(remote); voice.configure(S.settings); toast('Synced from your account'); route(); });
  store.cloudConnect(remote => { S = E.migrate(remote); voice.configure(S.settings); toast('Updated from your other device'); if (player.hidden) route(); });
}
// Screen changes animate like a native app: drill-downs slide, tab switches fade, section tabs swap in place.
let lastHash = null;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function route() {
  const to = location.hash.slice(1) || 'train', from = lastHash; lastHash = to;
  const [ft, fs] = (from || '').split('/'), [tt, ts] = to.split('/');
  const sameTab = from != null && ft === tt;
  const keep = sameTab && (tt === 'train' || tt === 'progress');
  const dir = !sameTab ? 'fade' : ts && !fs ? 'fwd' : !ts && fs ? 'back' : (tt === 'explore' || tt === 'program') && ts !== fs ? 'fwd' : 'none';
  const y = scrollY;
  const run = () => { render(keep); if (keep) scrollTo(0, y); };
  if (from == null || !S || dir === 'none' || reduceMotion.matches || !document.startViewTransition || !player.hidden || (wideMQ.matches && dir !== 'fade')) return run();
  document.documentElement.dataset.nav = dir;
  const vt = document.startViewTransition(run); vt.ready.catch(() => {}); vt.finished.catch(() => {}).finally(() => delete document.documentElement.dataset.nav);
}
// Swipe from the left edge to go back (the installed app has no browser back gesture).
const standaloneApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let swX = null, swY = 0;
addEventListener('touchstart', e => { const t = e.touches[0]; swX = t.clientX < 30 && standaloneApp() && sheet.hidden && player.hidden && document.querySelector('.pback') ? t.clientX : null; swY = t.clientY; }, { passive: true });
addEventListener('touchend', e => { if (swX == null) return; const t = e.changedTouches[0], dx = t.clientX - swX, dy = Math.abs(t.clientY - swY); swX = null; const b = document.querySelector('.pback'); if (dx > 70 && dy < 70 && b && getComputedStyle(b).display !== 'none') b.click(); }, { passive: true });
function render(keepScroll) {
  const ph = location.hash.match(/^#parent\/([A-Za-z0-9-]+)/);
  if (ph) { tabs.hidden = true; if (!sheet.hidden) closeSheet(); return viewParent(ph[1].toUpperCase()); }
  if (location.hash === '#diag') { tabs.hidden = true; if (!sheet.hidden) closeSheet(); return viewDiag(); }
  if (!S) { tabs.hidden = true; return onboarding(0); }
  tabs.hidden = false;
  if (!sheet.hidden) closeSheet();
  E.applyReports(S);
  const [tab, sub = ''] = (location.hash.slice(1) || 'train').split('/');
  for (const a of tabs.querySelectorAll('a')) a.toggleAttribute('aria-current', a.dataset.tab === tab), a.dataset.tab === tab && a.setAttribute('aria-current', 'page');
  ({ train: viewTrain, progress: viewProgress, explore: viewExplore, program: viewProgram }[tab] || viewTrain)(sub);
  const st = app.querySelector('.stabs'), cur = st?.querySelector('[aria-current]'); if (cur) st.scrollLeft = cur.offsetLeft - (st.clientWidth - cur.offsetWidth) / 2;
  if (S.active && player.hidden) resumePrompt();
  if (!keepScroll) window.scrollTo(0, 0);
}

// ---------------- onboarding ----------------
const ob = { place: null, placeLog: [], name: 'Hamza', age: 14, exp: 'intermediate', cap: { pushups: 28, pike: 'some', legs: 'bulgarian', hollow: 25, crow: false }, days: [1, 3, 5], minutes: 45, limits: {} };
function chipGroup(name, opts, val, multi = false) {
  return `<div class="chips" data-group="${name}">${opts.map(([v, l]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${multi ? !!val[v] : String(val) === String(v)}">${l}</button>`).join('')}</div>`;
}
function onboarding(step) {
  lastHash = null;
  const steps = [
    () => `<h1 class="ob-h">Bodyweight training that levels up with you.</h1>
      <p class="mut ob-lede">The floor, a wall and a chair. Lever finds your level, coaches every set out loud, and moves you up when your reps and form are ready.</p>
      <div class="grid" style="margin:24px 0;grid-template-columns:repeat(3,minmax(0,1fr))">${['archer-push-ups', 'pistol-squat', 'crow-pose'].map(i => demo(i)).join('')}</div>
`,
    () => `<p class="eyebrow">Step 1 of 5</p><h2 style="margin:8px 0 18px">About you</h2>
      <div class="stack"><label class="field">First name <input type="text" id="o-name" value="${esc(ob.name)}" autocomplete="given-name" maxlength="30"></label>
      <label class="field">Age <input type="number" id="o-age" value="${ob.age}" min="10" max="80" inputmode="numeric"></label>
      <div class="field">Calisthenics experience ${chipGroup('exp', [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']], ob.exp)}</div></div>`,
    () => `<p class="eyebrow">Step 2 of 5 · Placement test</p><div id="pt"></div>`,
    () => `<p class="eyebrow">Step 3 of 5</p><h2 style="margin:8px 0 18px">When will you train?</h2>
      <div class="stack"><div class="field">Training days (pick 2–4) ${chipGroup('days', [1, 2, 3, 4, 5, 6, 0].map(d => [d, DOW[d]]), Object.fromEntries(ob.days.map(d => [d, true])), true)}</div>
      <p class="small mut" id="o-days-msg"></p>
      <div class="field">Time per session ${chipGroup('minutes', [[30, '30 min'], [45, '45 min'], [60, '60 min']], ob.minutes)}</div>
      <p class="small mut">Short on time one day? Every session can switch to a time-constrained version.</p></div>`,
    () => `<p class="eyebrow">Step 4 of 5</p><h2 style="margin:8px 0 6px">Anything to be careful with?</h2><p class="mut small" style="margin-bottom:18px">Lever avoids exercises that load these areas heavily and offers gentler swaps. Leave blank if nothing bothers you.</p>
      ${chipGroup('limits', [['wrists', 'Wrists'], ['shoulders', 'Shoulders'], ['knees', 'Knees'], ['back', 'Lower back']], ob.limits, true)}
      <div class="card soft small" style="margin-top:20px"><b>Space check:</b> room to lie down, a clear wall, and a sturdy chair that can't roll, pushed against a wall first, before you put weight on it.</div>`,
    () => {
      const prof = profileFromOb();
      const st = E.initialState(prof);
      ob._preview = st;
      const rr = E.rank(st);
      return `<p class="eyebrow">Step 5 of 5</p><section class="startrank" style="--tc:${rr.tier.col}"><span class="sr-crest">${badge(rr.tierIdx, rr.level, 150, { shine: true })}</span><div><p class="sr-k">Your starting rank</p><h2>${rr.tier.name}</h2><p class="small">Level ${rr.level} of ${rr.maxLevel}${rr.nextTier ? ` · ${rr.met} of ${E.RANK_AREAS.length} standards met for ${rr.nextTier.name}` : ''}</p></div></section>
      <p class="mut small" style="margin:4px 0 14px">${ob.place ? 'From what you proved on camera.' : 'Nothing proven yet, so you start at the beginning.'} Starting ranks top out at Intermediate I; the rest is earned in training. Week 1 calibration sets fine-tune every target.</p>
      <h3 style="margin:6px 0 10px">Your starting levels</h3>
      ${Object.keys(st.paths).map(p => { const id = E.currentEx(st, p), lad = ladderFor(p); return `<div class="exrow">${demo(id)}<div><b>${esc(EX[id].name)}</b><span class="small mut">${PATHS[p].name} · level ${lad.indexOf(id) + 1} of ${lad.length}</span></div><span class="pill">${tgt(id, st.ex[id].target)}</span></div>`; }).join('')}
      ${prof.age < 18 ? `<div class="card soft small" style="margin-top:18px"><b>Built for ${prof.age}.</b> Hard sets and real progressions, but never to failure, no max tests, rest days between sessions, and pain always means stop. Sleep 8–10 hours and eat enough; that is when the strength actually gets built.</div>` : ''}`;
    }
  ];
  const last = steps.length - 1;
  app.innerHTML = `<div class="wrap" style="max-width:640px">${step === 0 ? '<div id="ib"></div>' : ''}${steps[step]()}
    <div class="row" style="margin-top:28px">${step ? `<button class="btn" id="o-back">Back</button>` : ''}<span class="grow"></span><button class="btn pri" id="o-next">${step === 0 ? 'Set up my program' : step === last ? 'Start week 1' : 'Continue'}</button></div>
    ${step === 0 && store.cloudAvailable() ? `<div class="panel stack" style="margin-top:28px"><b>Already training with Lever?</b><p class="small mut">Enter your backup code to bring your progress to this device.</p><div class="row"><input type="text" id="c-code" placeholder="ABCDE-12345" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="11" style="flex:1;min-width:160px"><button class="btn sm" id="c-get">Restore</button></div><div id="c-getc"></div></div>` : ''}</div>`;
  $('#c-get')?.addEventListener('click', () => restoreFlow($('#c-code').value, $('#c-getc')));
  if (step === 0) pwa.installBanner($('#ib'), { toast, openSheet, force: true });
  app.querySelectorAll('[data-group]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const k = g.dataset.group, v = b.dataset.v;
    if (k === 'days') { const d = +v; ob.days = ob.days.includes(d) ? ob.days.filter(x => x !== d) : [...ob.days, d].sort(); }
    else if (k === 'limits') ob.limits[v] = !ob.limits[v];
    else if (k === 'exp') ob.exp = v;
    else if (k === 'minutes') ob.minutes = +v;
    else if (k === 'crow') ob.cap.crow = v === 'true';
    else ob.cap[k] = v;
    onboarding(step);
  }));
  const pu = $('#o-pu'); if (pu) pu.oninput = () => { ob.cap.pushups = +pu.value; $('#o-pu-v').textContent = pu.value; };
  const ho = $('#o-ho'); if (ho) ho.oninput = () => { ob.cap.hollow = +ho.value; $('#o-ho-v').textContent = ho.value; };
  const nm = $('#o-name'); if (nm) nm.oninput = () => ob.name = nm.value.trim();
  const ag = $('#o-age'); if (ag) ag.oninput = () => ob.age = +ag.value || 14;
  const dm = $('#o-days-msg');
  if (dm) { const s = [...ob.days].sort(); const consec = s.some((d, i) => s.includes((d + 1) % 7)); dm.textContent = ob.days.length < 2 || ob.days.length > 4 ? 'Choose between 2 and 4 days.' : consec ? 'Heads-up: back-to-back days. Lever alternates session types, but a rest day between hard sessions recovers best.' : `${ob.days.length} sessions a week, with rest days between.`; }
  if (step === 2) {
    const nx = $('#o-next');
    if (!ob.place) { nx.disabled = true; nx.textContent = 'Finish the test to continue'; }
    placementTest($('#pt'), (res, log) => { ob.place = res; ob.placeLog = log; nx.disabled = false; nx.textContent = 'See my rank'; }, { intro: !ob.place });
    if (ob.place) { $('#pt').innerHTML = `<div class="ptest"><h2>Test done</h2><p class="mut">You can retake it now or any time later from My Program.</p><button class="btn" id="pt-redo">Retake the test</button></div>`; $('#pt-redo').onclick = () => { ob.place = null; onboarding(2); }; }
  }
  if (step === steps.length - 1 && !ob._revealed) { ob._revealed = true; setTimeout(() => { burst($('.sr-crest'), 30, 1.4); fanfare(true); }, 450); }
  $('#o-back')?.addEventListener('click', () => onboarding(step - 1));
  $('#o-next').onclick = () => {
    if (step === 3 && (ob.days.length < 2 || ob.days.length > 4)) return toast('Pick 2 to 4 training days');
    if (step < last) return onboarding(step + 1);
    S = ob._preview; S.profile = profileFromOb(); save(); voice.configure(S.settings);
    location.hash = '#train'; route(); toast('Program ready. Week 1 starts today.');
  };
}
function profileFromOb() { return { name: ob.name || 'Hamza', age: ob.age, exp: ob.exp, cap: { ...ob.cap }, place: ob.place ? { ...ob.place } : {}, days: [...ob.days], minutes: ob.minutes, limits: { ...ob.limits }, equipment: {}, override: {} }; }

// ---------------- Train ----------------
let trainMode = 'full', trainMinutes = 30, trainTpl = null;
const tplOf = k => k ? E.templates(S.profile).find(t => t.key === k) || null : null;
const ICON = {
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 3 5 14h6l-1 7 8-11h-6l1-7z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>'
};
// the bottom tab bar's real height (safe area included), so the pinned Start bar sits exactly on top of it
{ const t = document.getElementById('tabs'); if (t && 'ResizeObserver' in window) new ResizeObserver(() => document.documentElement.style.setProperty('--tabbar', t.getBoundingClientRect().height + 'px')).observe(t); }
// The rank emblem beside the week ring: the rank's own badge (the one on the rank screen), inside a thin ring that
// fills toward the next rank (E.rank().toNext, from the real rank standards). A full ring at the highest rank.
function rankEmblem(r) {
  const C = 2 * Math.PI * 28.5, f = r.nextTier ? r.toNext : 1;
  const label = r.nextTier ? `Rank ${r.tier.name}, ${Math.round(f * 100)}% of the way to ${r.nextTier.name}` : `Rank ${r.tier.name}, the top rank`;
  return `<a class="rkemb${r.nextTier ? '' : ' top'}" href="#progress/rank" aria-label="${label}" title="${label}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28.5" class="tr"/><circle cx="32" cy="32" r="28.5" class="fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}"/></svg><span class="rkb">${badge(r.tierIdx, r.level, 56)}</span></a>`;
}
function weekRing(week) {
  const C = 2 * Math.PI * 26, f = week / 6;
  return `<div class="wkring" aria-label="Week ${week} of 6"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" class="tr"/><circle cx="32" cy="32" r="26" class="fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}"/></svg><div><b class="num">${week}</b><span>of 6</span></div></div>`;
}
let trainSub = 'plan';
function subnav(base, items, cur) {
  return `<nav class="subnav" aria-label="Sections"><div class="stabs">${items.map(([k, l, n]) => `<a href="#${base}/${k}"${k === cur ? ' aria-current="page"' : ''}>${l}${n != null && n !== '' ? `<span class="cnt">${n}</span>` : ''}</a>`).join('')}</div></nav>`;
}
function viewTrain(sub = trainSub) {
  trainSub = ['plan', 'week', 'notes'].includes(sub) ? sub : 'plan';
  const week = E.weekOf(S), phase = E.PHASES[week - 1];
  const dow = E.today(S._dayOffset || 0).getDay();
  const isDay = S.profile.days.includes(dow);
  const nextDay = [1, 2, 3, 4, 5, 6, 7].map(k => (dow + k) % 7).find(d => S.profile.days.includes(d));
  const trainedYesterday = S.sessions.some(s => s.pday === E.programDay(S) - 1);
  const doneToday = S.sessions.some(s => s.pday === E.programDay(S));
  const sess = S.active?.sess || E.buildSession(S, trainMode, { minutes: trainMinutes, template: tplOf(trainTpl) });
  const first = sess.items[0];
  const progDay = E.programDay(S), weekStart = progDay - (progDay % 7);
  const lastS = S.sessions[S.sessions.length - 1];
  const kicker = S.active ? 'Session in progress' : !S.sessions.length ? 'Your first session' : doneToday ? 'Done today · next up' : isDay ? 'Today' : `Next session · ${DOW[nextDay]}`;
  const flags = it => [it.rankFor && `Rank: ${it.rankFor.rank}`, it.focus && 'Focus', it.calib && 'Calibration set', it.trial && 'Trial set', it.primer && 'Technique primer', it.swapNote && 'Swapped'].filter(Boolean);
  const notes = lastS ? lastS.items.filter(i => i.decision && i.decision.kind !== 'skip') : [];
  const doneWeek = S.sessions.filter(s => s.week === week).length;
  let body = '';
  if (trainSub === 'plan') body = `<div class="plan">${sess.items.map((it, k) => `<button class="pcard" data-ex="${it.id}">${demo(it.id)}<span class="pnum num">${String(k + 1).padStart(2, '0')}</span><div class="pbody"><span class="ppath">${PATHS[it.path].name}</span><b>${esc(EX[it.id].name)}</b><div class="row tight"><span class="pill ink">${E.describeTarget(it)}</span>${flags(it).map(f => `<span class="pill acc">${f}</span>`).join('')}</div></div></button>`).join('')}
    ${sess.finisher ? `<div class="pcard fin">${demo(sess.finisher.moves[0].id)}<span class="pnum num">${ICON.bolt}</span><div class="pbody"><span class="ppath">Finisher · every minute on the minute</span><b>${sess.finisher.minutes}-minute EMOM</b><span class="small mut">${sess.finisher.moves.map(m => `${tgt(m.id, m.n)} ${EX[m.id].name.toLowerCase()}`).join(' / ')}</span></div></div>` : ''}</div>`;
  if (trainSub === 'week') {
    const tpls = E.templates(S.profile);
    const rows = [0, 1, 2, 3, 4, 5, 6].map(k => { const pd = weekStart + k; const dt = new Date(E.parseIso(S.startDate).getTime() + pd * 864e5); const d = dt.getDay(); const did = S.sessions.find(s => s.pday === pd); const ix = S.profile.days.indexOf(d); return { pd, d, dt, did, plan: ix >= 0, name: did ? did.templateName : ix >= 0 ? tpls[ix % tpls.length]?.name : 'Rest' }; });
    body = `<div class="panel"><div class="days">${rows.map(r => `<div class="day ${r.plan ? 'sched' : ''} ${r.did ? 'did' : ''} ${r.pd === progDay ? 'today' : ''}"><span>${DOW[r.d][0]}</span><i></i></div>`).join('')}</div>
      <p class="small mut">${doneWeek} of ${S.profile.days.length} sessions done this week</p></div>
      <div class="plist wlist">${rows.map(r => `<div class="wrow ${r.pd === progDay ? 'today' : ''}"><span class="num hd">${r.dt.getDate()}<small>${DOW[r.d]}</small></span><span class="grow"><b>${esc(r.name)}</b><span class="small mut">${r.did ? `Done · ${r.did.minutes || '–'} min` : r.plan ? (r.pd < progDay ? 'Missed' : r.pd === progDay ? 'Today' : 'Planned') : 'Recovery day'}</span></span>${r.did ? '<span class="pill good">Done</span>' : r.pd === progDay && r.plan ? '<span class="pill acc">Today</span>' : ''}</div>`).join('')}</div>`;
  }
  if (trainSub === 'notes') body = (lastS?.rankNotes?.length ? rankNotesHtml(lastS.rankNotes) : '') + (notes.length ? `<p class="small mut tabnote">From your last session, ${fmtD(lastS.date, true)}.</p><div class="panel">${notes.map(i => `<div class="cnote k-${i.decision.kind}"><b>${esc(EX[i.id].name)}</b><p>${esc(i.decision.text)}</p></div>`).join('')}</div>` : '<div class="empty">After each session, this is where Lever explains every change it makes to your plan.</div>');
  app.innerHTML = `<div class="wrap wide"><div id="ib"></div>
    ${E.blockDone(S) && !S.active ? `<section class="blockdone"><div><span class="kicker">Six weeks complete</span><h2>Block ${S.block} done. Ready for the next one?</h2><p>The next block starts from the levels you've earned, not from scratch. Week 1 re-calibrates, then the targets climb again. Check Then vs Now in My Progress first.</p></div><div class="row"><button class="btn pri lg" id="nextblock">Start block ${S.block + 1}</button><a class="btn" href="#progress/compare">See my progress</a></div></section>` : ''}
    <header class="pagehead"><div><p class="eyebrow">${S.block > 1 ? `Block ${S.block}, week ${week}` : `Week ${week}`}: ${phase.name}${E.focusOf(S) !== 'balanced' ? `, ${E.FOCI[E.focusOf(S)].name.toLowerCase()} focus` : ''}</p><h1>${S.active ? 'In progress' : doneToday ? 'Done today' : isDay || !S.sessions.length ? 'Today' : 'Rest day'}</h1></div><div class="hdmarks">${rankEmblem(E.rank(S))}${weekRing(week)}</div></header>
    <section class="session">
      <div class="session-txt">
        <div class="row" style="justify-content:space-between;gap:10px"><span class="kicker">${kicker}</span>${S.active ? '' : `<button class="chgbtn" id="chg">${trainTpl ? 'Your pick · change' : 'Change session'}</button>`}</div>
        <h2>${esc(sess.templateName)}</h2>
        <div class="meta"><span>${ICON.clock}${sess.est} min</span><span>${ICON.list}${sess.items.length} exercises</span>${sess.finisher ? `<span>${ICON.bolt}${sess.finisher.minutes}-min finisher</span>` : ''}</div>
        <div class="seg" role="group" aria-label="Session mode">${[['full', 'Full'], ['time', 'Short on time'], ['recovery', 'Recovery']].map(([m, l]) => `<button data-mode="${m}" aria-pressed="${trainMode === m}">${l}</button>`).join('')}</div>
        ${trainMode === 'time' ? `<div class="seg sm" role="group" aria-label="Minutes available">${[20, 30, 40].map(m => `<button data-min="${m}" aria-pressed="${trainMinutes === m}">${m} min</button>`).join('')}</div>` : ''}
        ${sess.notes.length ? `<p class="session-note">${esc(sess.notes[0])}${sess.notes.length > 1 ? ` <span>+${sess.notes.length - 1} more change${sess.notes.length > 2 ? 's' : ''}</span>` : ''}</p>` : ''}
        <div class="cta-dock" aria-hidden="true"></div><button class="btn pri lg" id="start">${ICON.play}${S.active ? 'Resume session' : doneToday ? 'Train again' : 'Start session'}</button>
        ${!isDay && trainedYesterday && S.profile.age < 18 && !S.active && S.sessions.length ? `<p class="session-warn">You trained yesterday. Resting today makes the next session better.</p>` : ''}
      </div>
      ${first ? `<div class="session-art">${demo(first.id)}<div class="art-cap"><span>First up</span><b>${esc(EX[first.id].name)}</b>${EX[first.id].cues?.[0] ? `<em>${esc(EX[first.id].cues[0])}</em>` : ''}</div></div>` : ''}
    </section>
    ${weekStrip()}
    ${subnav('train', [['plan', 'Exercises', sess.items.length + (sess.finisher ? 1 : 0)], ['week', 'This week', `${doneWeek}/${S.profile.days.length}`], ['notes', 'Coach notes', notes.length || '']], trainSub)}
    <div class="tabbody">${body}</div>
  </div>`;
  app.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { trainMode = b.dataset.mode; viewTrain(); });
  app.querySelectorAll('[data-min]').forEach(b => b.onclick = () => { trainMinutes = +b.dataset.min; viewTrain(); });
  app.querySelectorAll('.pcard[data-ex]').forEach(r => r.onclick = () => openExercise(r.dataset.ex));
  $('#start').onclick = () => { voice.unlock(); if (S.settings.handsFree) voiceControl().start(); if (S.active) openPlayer(); else startCheck(); };
  pwa.installBanner($('#ib'), { toast, openSheet });
  $('#chg')?.addEventListener('click', () => {
    const up = E.nextTemplate(S).key, tpls = E.templates(S.profile);
    openSheet(`<p class="eyebrow">Today's session</p><h2 class="xtitle">Pick a session</h2><p class="mut" style="margin-bottom:14px">Lever rotates these so every movement gets trained each week. Picking a different one is fine; the rotation carries on from it.</p>
      <div class="stack">${tpls.map(t => `<button class="tplpick" data-t="${t.key}" aria-pressed="${(trainTpl || up) === t.key}"><span class="grow"><b>${esc(t.name)}</b><span class="small mut">${t.slots.map(([p]) => PATHS[p].name).join(' · ')}</span></span>${t.key === up ? '<span class="pill acc">Up next</span>' : ''}</button>`).join('')}</div>`);
    sheet.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { trainTpl = b.dataset.t === up ? null : b.dataset.t; closeSheet(); viewTrain(); });
  });
  $('#nextblock')?.addEventListener('click', () => {
    const sug = E.suggestFocus(S), cur = sug ? sug.focus : E.focusOf(S);
    openSheet(`<p class="eyebrow">Block ${S.block + 1}</p><h2 class="xtitle">Pick a focus</h2><p class="mut" style="margin-bottom:14px">Focus movements get an extra set every session and can earn trial sets sooner. Everything else keeps its level. The bar to level up rises a notch this block.</p>
      <div class="stack">${Object.entries(E.FOCI).map(([k, f]) => `<button class="tplpick" data-f="${k}" aria-pressed="${k === cur}"><span class="grow"><b>${f.name}</b><span class="small mut">${f.note}</span></span>${sug && k === sug.focus ? `<span class="pill acc">Suggested</span>` : k === E.focusOf(S) ? '<span class="pill">Last block</span>' : ''}</button>`).join('')}</div>${sug ? `<p class="small mut" style="margin-top:12px">Suggested because ${sug.areas.join(' and ').toLowerCase()} ${sug.areas.length > 1 ? 'are' : 'is'} what's missing for ${esc(sug.next)}.</p>` : ''}`);
    sheet.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { E.nextBlock(S, b.dataset.f); save(); closeSheet(); toast(`Block ${S.block} started: ${E.FOCI[b.dataset.f].name} focus`); route(); });
  });
}

// ---------------- Hands-free voice control ("Lever, …") ----------------
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
// the voice files: downloaded when hands-free is switched on, with progress shown under the switch
const vcReady = () => { try { return localStorage.getItem(VC_READY_KEY) === '1'; } catch { return false; } };
const vcReadyLine = () => vcReady() ? '✓ Ready. Works offline.' : vcPrep ? vcPrep : '';
let vcPrep = '', vcPrepping = null;
function prepVC() {
  voice.loadExtra('coach-vc').catch(() => {});   // the answers, in the coach voice
  const show = t => { vcPrep = t; const el = document.getElementById('s-hands-st'); if (el) { el.textContent = t; el.classList.toggle('ok', t.startsWith('✓')); } };
  if (vcReady()) return show('✓ Ready. Works offline.');
  if (vcPrepping) return vcPrepping;
  return vcPrepping = prepareVoiceControl(p => show(p.phase === 'download' ? `Downloading voice commands… ${Math.round(p.pct)}%` : 'Setting up…'))
    .then(() => { show('✓ Ready. Works offline.'); toast('Voice control downloaded. Say “Lever” during a workout.'); })
    .catch(() => show('Download didn’t finish. Check your connection, then switch it off and on again.'))
    .finally(() => { vcPrepping = null; });
}
const VC_LABEL = { off: 'Voice control off. Tap to start listening', loading: 'Voice control starting', dormant: 'Listening for “Lever”', listening: 'Listening', confirm: 'Yes or no?', processing: 'Working on it', responding: 'Answering', done: 'Done', paused: 'Voice control paused. Tap to listen', error: 'Voice control unavailable', denied: 'Microphone blocked', unsupported: 'Voice control not supported here' };
const VC_CAP = { listening: 'Listening…', confirm: 'Yes or no?', processing: '' };
let vc = null, vcCapT = 0;
function voiceControl() {
  return vc ||= createVoiceControl({
    speaking: voice.speaking, chime: voice.chime, stopSpeech: () => voice.stop(), onState: paintVC, audioSession: voice.setRecording,
    handle: { say: t => { showCap(t, Math.max(3500, t.length * 70)); return voice.say(t, true); }, command: voiceCommand }
  });
}
function paintVC() {
  const b = player.querySelector('#pl-vc'), cap = player.querySelector('#pl-vcap'); if (!b) return;
  const st = vc?.state || 'off'; b.dataset.s = st; b.setAttribute('aria-label', VC_LABEL[st] || 'Voice control'); b.title = VC_LABEL[st] || '';
  b.onclick = () => {
    const c = voiceControl();
    if (['off', 'paused', 'error'].includes(c.state)) { voice.unlock(); c.start(); }
    else if (c.state === 'dormant') showCap('Say “Lever”, then a command, like “what’s next?”, “add thirty seconds” or “log twelve”.', 4500);
    else if (c.detail) showCap(c.detail, 4500);
  };
  if (cap) {
    const t = st === 'processing' || st === 'done' ? (vc.detail ? `“${vc.detail}”` : '') : ['denied', 'error', 'unsupported', 'paused'].includes(st) ? vc.detail : VC_CAP[st];
    if (t != null && t !== '') showCap(t, st === 'listening' || st === 'confirm' ? 9000 : 3000); else if (st === 'dormant' && !vcCapT) cap.textContent = '';
  }
}
// What to say right now, built only from sentences in the recorded coach pack (so the answer stays in one voice).
let vcMissAt = 0;
function vcHint(ph, paused, full = false) {
  const ASK = 'Ask me to explain this exercise, or what muscles it works.';
  if (paused) return 'Say Lever, resume, when you’re ready.';
  if (ph === 'set') return full ? `Say log, then how many you did. ${ASK}` : 'Say log, then how many you did.';
  if (ph === 'rest') return full ? 'You can ask: what’s next, how much rest is left, how many sets are left, or how long is left. Say: add thirty seconds, log twelve, pause, resume, skip rest, or end workout.' : 'You can ask: what’s next, how much rest is left, how many sets are left, or how long is left.';
  if (ph === 'intro') return full ? `Say Lever, start. ${ASK}` : 'Say Lever, start.';
  return 'You can ask: what’s next, how much rest is left, how many sets are left, or how long is left. Say: add thirty seconds, log twelve, pause, resume, skip rest, or end workout. Ask me to explain this exercise, or what muscles it works.';
}
function showCap(t, ms) {
  const cap = player.querySelector('#pl-vcap'); if (!cap) return;
  cap.textContent = t; cap.classList.add('on'); clearTimeout(vcCapT);
  vcCapT = setTimeout(() => { vcCapT = 0; const c = player.querySelector('#pl-vcap'); c?.classList.remove('on'); }, ms);
}
// Runs a recognised intent through the player's own buttons and state. Returns what to say (or a yes/no question).
async function voiceCommand(cmd) {
  const a = A(); if (!a || player.hidden) return { say: 'Start a workout first.' };
  const click = sel => { const b = document.querySelector(sel); if (b && !b.disabled && b.offsetParent !== null) { b.click(); return true; } return false; };
  const cam = document.querySelector('.cam'), paused = pausedAt != null && a.phase !== 'warm';
  const it = a.sess && a.i < a.sess.items.length ? curItem() : null, ph = a.phase;
  const upcoming = () => a.sess?.items.filter(x => !x.done && x !== it) || [];
  const tick = () => voice.beep(990, 40, 0.05);
  switch (cmd.intent) {
    case 'none': case 'yes': case 'no': return null;
    case 'unknown': { const again = Date.now() - (vcMissAt || 0) < 25000; vcMissAt = Date.now();
      return { say: again ? `Sorry, I didn’t catch that. ${vcHint(ph, paused)}` : 'Sorry, I didn’t catch that.', show: `Didn’t catch that${cmd.text ? `: “${cmd.text}”` : ''}` }; }
    case 'whatsNext': {
      if (['check', 'warm'].includes(ph)) { const f = (a.sess || E.buildSession(S, a.mode || trainMode, { minutes: a.minutes || trainMinutes, template: tplOf(a.tpl) })).items[0]; return { say: `First up. ${L.plan(f.id, f.sets, f.target)}` }; }
      if (ph === 'intro' && it) return { say: L.plan(it.id, it.sets, it.target) };
      if ((ph === 'set' || ph === 'rest') && it && it.log.length < it.sets) { const n = upcoming()[0]; return { say: `${L.setOf(it.log.length + 1, it.sets)} ${L.name(it.id)}${n ? ` Next up. ${L.name(n.id)}` : ''}` }; }
      const n = upcoming()[0];
      if (n) return { say: `Next up. ${L.plan(n.id, n.sets, n.target)}` };
      return { say: a.sess?.finisher && !['fin', 'cool', 'sum'].includes(ph) ? 'Then the finisher, and the cool-down.' : 'That’s the last one. Then the cool-down.' };
    }
    case 'target': {
      if (ph === 'set' && it) { const info = curSetInfo(); return { say: info.kind === 'calib' ? 'Calibration set. As many clean reps as you can, with about two in reserve.' : `${L.target(info.id, info.target)} ${L.stopWith(it.rir)}` }; }
      if (it) return { say: `${L.target(it.id, it.target)} Each set.` };
      return { say: 'No target right now.' };
    }
    case 'repsDone': {
      if (cam) return { say: L.soFar(+(cam.querySelector('.cam-count b')?.textContent || 0)) };
      if (!it || !it.log.length) return { say: 'No sets logged yet on this exercise.' };
      return { say: `${L.setsDone(it.log.length)} ${it.log.map(l => L.num(l.v)).join(' ')}` };
    }
    case 'restLeft': if (ph !== 'rest') return { say: 'You’re not resting right now.' }; return { say: L.secs(Math.max(0, Math.ceil((a.restEnd - (pausedAt ?? Date.now())) / 1000))) };
    case 'restAdd': {
      if (ph !== 'rest') return { say: 'There’s no rest running.' };
      a.restEnd = Math.max((pausedAt ?? Date.now()) + 3000, a.restEnd + cmd.sec * 1000); save(); if (!paused) renderPlayer();
      return { say: `${L.secs(Math.abs(cmd.sec))} ${cmd.sec > 0 ? 'Added.' : 'Taken off.'}` };
    }
    case 'skipRest': if (ph !== 'rest') return { say: 'There’s no rest running.' }; if (paused) resumePlayer(); endRest(); return null;
    case 'startRest': return ph === 'rest' ? { say: 'You’re resting.' } : ph === 'set' ? { say: 'Log the set first. Say log, then how many you did.' } : { say: 'Rest starts after each set.' };
    case 'pause':
      if (ph === 'warm') { if (!player.querySelector('.wu.paused')) click('#wu-pp'); return { say: 'Paused.' }; }
      if (paused) return { say: 'Already paused.' };
      exitPrompt(); return { say: 'Paused. Say Lever, resume, when you’re ready.' };
    case 'resume':
      if (ph === 'warm') { if (player.querySelector('.wu.paused')) click('#wu-pp'); return { say: 'Resuming.' }; }
      if (!paused) return { say: 'We’re still going.' };
      resumePlayer(); return { say: 'Resuming.' };
    case 'endWorkout':
      return { confirm: { ask: 'End the workout here? Yes or no.', yes: () => { if (!a.sess || ph === 'check') { S.active = null; save(); closePlayer(); return { say: 'Okay, workout closed.' }; } finishHere(); return { say: 'Done. Workout saved.' }; } } };
    case 'startWorkout': if (ph === 'check') { click('#go'); return null; } return { say: 'We’re already training.' };
    case 'skipEx':
      if (ph === 'warm') return { confirm: { ask: 'Skip the warm-up? Yes or no.', yes: () => { endWarm(); return null; } } };
      if (!it || !['intro', 'set', 'rest', 'swap'].includes(ph)) return { say: 'There’s nothing to skip right now.' };
      return { confirm: { ask: 'Skip this exercise? Yes or no.', yes: () => { if (pausedAt != null) unpause(); nextItem(); return null; } } };
    case 'moveOn':
      if (paused) { resumePlayer(); return { say: 'Resuming.' }; }
      if (ph === 'rest') { endRest(); return null; }
      if (ph === 'warm') { click('#wu-nx'); return null; }
      if (ph === 'check' || ph === 'intro') { click('#go'); return null; }
      if (ph === 'fin' && click('#fgo')) return null;
      if (ph === 'set') return { say: 'Log the set first. Say log, then how many you did.' };
      if (ph === 'rate') return { say: 'Rate the exercise first.' };
      return { say: 'Nothing to move on to yet.' };
    case 'start':
      if (ph === 'set' && it && EX[curSetInfo().id].type === 'hold' && click('#hgo')) return null;
      if (ph === 'rest') { endRest(); return null; }
      if (ph === 'check' || ph === 'intro') { click('#go'); return null; }
      if (ph === 'fin' && click('#fgo')) return null;
      return { say: 'Already going.' };
    case 'prev': return { say: 'Lever can’t go back to a finished exercise mid-session.' };
    case 'repeatEx': if (it) { announce(); return null; } return { say: 'No exercise right now.' };
    case 'repsAdd': {
      if (ph !== 'set' || !it || EX[curSetInfo().id].type === 'hold') return { say: 'Adjust reps during a set.' };
      const e = EX[curSetInfo().id];
      if (e.uni && curSetInfo().kind !== 'trial') { a.vl = Math.max(0, Math.min(99, a.vl + cmd.n)); a.vr = Math.max(0, Math.min(99, a.vr + cmd.n)); save(); pSet(); return { say: L.eachSide(a.vl) }; }
      a.val = Math.max(0, Math.min(99, a.val + cmd.n)); save(); pSet(); return { say: L.num(a.val) };
    }
    case 'logReps': {
      if (cam) return { say: 'Say Lever, complete set, to use the camera’s count.' };
      if (ph !== 'set' || !it) return { say: 'Log reps during a set.' };
      const info = curSetInfo(), e = EX[info.id];
      if (e.type !== 'hold' && cmd.secs) return { say: 'This one is counted in reps.' };
      tick();
      if (e.type === 'hold') { if (a.holdStart != null) { a.holdStart = null; } logSet(cmd.n); return { show: `Logged ${cmd.n} s` }; }
      if (e.uni && info.kind !== 'trial') { logSet(cmd.n, cmd.n, cmd.n); return { show: `Logged ${cmd.n} each side` }; }
      logSet(cmd.n); return { show: `Logged ${cmd.n}` };
    }
    case 'completeSet': {
      if (cam) { if (click('.cam [data-act="done"]')) { tick(); return null; } return { say: 'The camera is still starting.' }; }
      if (ph !== 'set') return { say: 'There’s no set running.' };
      if (click('#stop')) return null;                                     // hold running: stop the clock
      if (player.querySelector('#hgo')) return { say: 'Start the hold first. Say Lever, start.' };
      if (click('#done')) { tick(); return null; }
      return { say: 'There’s no set running.' };
    }
    case 'repeatSet': {
      if (ph !== 'set' || !it) return { say: 'Repeat a set while you’re on one.' };
      const l = it.log[it.log.length - 1]; if (!l) return { say: 'There’s no set to repeat yet.' };
      tick(); logSet(l.v, l.l, l.r); return { show: `Logged ${l.v} again` };
    }
    case 'explain': { const e = it ? EX[(ph === 'set' ? curSetInfo() : it).id] : null; if (!e) return { say: 'No exercise right now.' }; return { say: L.explain(e.id) }; }
    case 'muscles': { const e = it ? EX[it.id] : null; if (!e) return { say: 'No exercise right now.' }; return { say: L.muscles(e.id) }; }
    case 'instructions': { const e = it ? EX[it.id] : null; if (!e) return { say: 'No exercise right now.' }; return { say: e.cues.map(c => L.cue(c)).join(' ') }; }
    case 'repeatLast': { const l = voice.last(); return l ? { say: l } : { say: 'Nothing to repeat yet.' }; }
    case 'camOn': if (cam) return { say: 'The camera is already on.' }; if (click('#cam') || click('#hcam')) return null; return { say: ph === 'set' ? 'The camera coach isn’t available for this exercise.' : 'The camera coach works during a set.' };
    case 'camOff': if (cam && click('.cam [data-act="cancel"]')) return { say: 'Camera off.' }; return { say: 'The camera isn’t on.' };
    // conversation, help and safety
    case 'thanks': return { say: Math.random() < 0.5 ? 'You’re welcome.' : 'Let’s keep going.' };
    case 'help': return { say: vcHint(ph, paused, true) };
    case 'pain': if (!paused && ph !== 'warm') exitPrompt(); else if (ph === 'warm' && !player.querySelector('.wu.paused')) click('#wu-pp');
      return { say: 'Paused. If it’s a sharp pain, or in a joint, stop this exercise. Say Lever, skip exercise, to move on. Or say Lever, resume, if it settles.' };
    case 'breather': if (!paused && ph !== 'warm') exitPrompt(); else if (ph === 'warm' && !player.querySelector('.wu.paused')) click('#wu-pp');
      return { say: 'Paused. Grab some water, and take a breath. Say Lever, resume, when you’re ready.' };
    case 'motivate': return { say: ['You’ve got this. One rep at a time.', 'Breathe. Steady reps, good form.', 'Strong work. Keep it going.', 'Almost there. Finish strong.'][Math.floor(Math.random() * 4)] };
    case 'vcOff': setTimeout(() => vc?.stop(), 4500); return { say: 'Voice control off. Tap the mic to turn it back on.' };
    case 'coachOff': S.settings.voice = false; voice.configure(S.settings); save(); { const b = $('#pl-v'); if (b) b.textContent = 'Voice off'; } return { say: 'Coach voice off. I’ll still answer when you ask.' };
    case 'coachOn': S.settings.voice = true; voice.configure(S.settings); save(); { const b = $('#pl-v'); if (b) b.textContent = 'Voice on'; } return { say: 'Coach voice on.' };
    case 'volume': return { say: 'Use your phone’s volume buttons.' };
    case 'calories': return { say: 'Lever doesn’t count calories. Clean reps and steady progress are what count here.' };
    case 'swap': if (ph === 'intro' && click('#swap')) return { say: 'You can swap it now. Pick an easier or harder option.' }; return { say: 'You can swap an exercise on its intro screen, before the first set.' };
    // where am I
    case 'elapsed': return { say: L.aboutMins(Math.round(((pausedAt ?? Date.now()) - (a.started || Date.now())) / 60000)) };
    case 'workoutLeft': {
      const est = (a.sess || E.buildSession(S, a.mode || trainMode, { minutes: a.minutes || trainMinutes, template: tplOf(a.tpl) })).est || 30;
      const left = a.sess ? Math.round(est * (1 - progressPct() / 100)) : est;
      return { say: L.minsToGo(Math.max(0, left)) };
    }
    case 'exercisesLeft': if (!a.sess) return { say: L.exToday(E.buildSession(S, a.mode || trainMode, { minutes: a.minutes || trainMinutes, template: tplOf(a.tpl) }).items.length) };
      return { say: L.exToGo(upcoming().length) };
    case 'setsLeft': { if (!it) return { say: 'No exercise right now.' }; const k = Math.min(it.sets, it.log.length + 1); return { say: `${L.setOf(k, it.sets)} ${L.setsToGo(Math.max(0, it.sets - k))}` }; }
    case 'restLength': return it ? { say: `${L.secs(it.rest)} Each rest.` } : { say: 'No exercise right now.' };
    case 'currentEx': return ph === 'warm' ? { say: 'Warm-up.' } : ph === 'check' ? { say: 'Check-in.' } : ph === 'fin' ? { say: 'Finisher.' } : ph === 'cool' ? { say: 'Cool-down.' } : it ? { say: L.name(it.id) } : { say: 'No exercise right now.' };
    case 'workoutName': { const sess = a.sess || E.buildSession(S, a.mode || trainMode, { minutes: a.minutes || trainMinutes, template: tplOf(a.tpl) }); return { say: `Today’s session. ${L.sessionName(sess.templateName)}` }; }
    case 'week': { const wk = E.weekOf(S); return { say: `${L.weekOf(wk)} ${L.sessionName(E.PHASES[wk - 1].name)}` }; }
    case 'rank': { const r = E.rank(S); return { say: `Your rank. ${r.tier.say}. ${r.nextTier ? L.pctTo(Math.round(r.toNext * 100)) : 'That’s the top rank.'}` }; }
    case 'progress': return { say: `${L.pctThrough(Math.round(progressPct()))} ${['Strong work. Keep it going.', 'You’ve got this. One rep at a time.'][Math.floor(Math.random() * 2)]}` };
  }
  return null;
}

// ---------------- Player ----------------
let tick = 0, wake = null;
function sessionLines(sess) {
  const t = [L.hey(S.profile.name), L.line('warm'), L.line('rate'), L.line('ten'), L.line('last'), L.line('done'), L.line('doneUp'), L.nice(S.profile.name), ...L.ENCOURAGE];
  for (const it of sess.items) { t.push(L.intro(it, it.calib ? L.line('calib') : '')); if (it.rankFor) t.push(`This one counts toward ${it.rankFor.say}.`); for (let k = 1; k <= it.sets; k++) t.push(L.setLine(k)); EX[it.id].cues.forEach(c => t.push(L.cue(c))); }
  return t;
}
function startCheck() {
  S.active = { phase: 'check', mode: trainMode, minutes: trainMinutes, tpl: trainTpl, r: { sleep: 8, soreness: 1, energy: 3, pain: false, areas: {} }, started: Date.now() };
  save(); openPlayer();
}
function resumePrompt() { if (location.hash !== '#train' && location.hash) return; }
async function openPlayer() {
  player.hidden = false; document.body.style.overflow = 'hidden';
  try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; }
  clearInterval(tick); tick = setInterval(onTick, 250);
  renderPlayer();
}
function closePlayer() { vc?.stop(); pausedAt = null; player.hidden = true; document.body.style.overflow = ''; clearInterval(tick); voice.stop(); try { wake?.release(); } catch {} route(); }
const A = () => S.active;
const curItem = () => A().sess?.items[A().i];

function progressPct() {
  const a = A(); if (!a.sess) return 0;
  const total = a.sess.items.reduce((x, i) => x + i.sets, 0) + 2;
  const done = a.sess.items.reduce((x, i) => x + i.log.length, 0) + (['fin', 'cool', 'sum'].includes(a.phase) ? 2 : a.phase !== 'warm' ? 1 : 0);
  return Math.min(100, Math.round(done / total * 100));
}
// a new screen in the player starts at the top (taps within the same screen, like the rep stepper, keep their place)
let lastScreen = '';
function shell(main, foot = '', { fit = false } = {}) {
  const a = A(), key = a ? `${a.phase}|${a.i ?? ''}|${a.sess?.items?.[a.i]?.log?.length ?? ''}|${pausedAt != null}` : '';
  const top = key !== lastScreen; lastScreen = key;
  player.innerHTML = `<div class="pl${fit ? ' fit' : ''}"><div class="pl-top"><button class="btn ghost sm" id="pl-x" aria-label="Pause and exit">✕</button><div class="pl-prog"><i style="width:${progressPct()}%"></i></div>${S.settings.handsFree ? `<button class="vcb" id="pl-vc" aria-label="Voice control">${MIC}</button>` : ''}<button class="btn ghost sm" id="pl-v" aria-label="Toggle voice coach">${S.settings.voice ? 'Voice on' : 'Voice off'}</button></div><p class="vcap" id="pl-vcap" aria-live="polite"></p><div class="pl-main">${main}</div><div class="stack pl-foot">${foot}</div></div>`;
  paintVC();
  $('#pl-x').onclick = exitPrompt;
  if (top) player.scrollTop = 0;
  $('#pl-v').onclick = () => { S.settings.voice = !S.settings.voice; voice.configure(S.settings); if (!S.settings.voice) voice.stop(); save(); $('#pl-v').textContent = S.settings.voice ? 'Voice on' : 'Voice off'; };
}
// Pause screen: a real stop. Rest and hold clocks freeze while it's open and pick up where they left off.
let pausedAt = null;
const IC = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4m0 1h10.5l-2 4 2 4H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4.8h4V7m-7.5 0 .9 12.2h9.2L17.5 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
// leaving the pause screen any way at all shifts the clocks by the time spent paused
function unpause() { const a = A(); if (pausedAt != null && a) { const d = Date.now() - pausedAt; for (const k of ['restEnd', 'warmEnd', 'holdStart', 'wuT0']) if (a[k] != null) a[k] += d; save(); } pausedAt = null; }
const resumePlayer = () => renderPlayer();
function exitPrompt() {
  const a = A();
  if (!a.sess || a.phase === 'check') { S.active = null; save(); return closePlayer(); }
  if (pausedAt == null) pausedAt = Date.now();
  voice.stop();
  const done = a.sess.items.filter(i => i.log.length).length, sets = a.sess.items.reduce((x, i) => x + i.log.length, 0), total = a.sess.items.reduce((x, i) => x + i.sets, 0);
  const mins = a.started ? Math.max(1, Math.round((Date.now() - a.started) / 60000)) : null;
  const opt = (id, icon, title, sub, cls = '') => `<button class="qopt ${cls}" id="${id}"><span class="qi">${IC[icon]}</span><span class="qt"><b>${title}</b><span>${sub}</span></span></button>`;
  shell(`<p class="eyebrow">Paused</p><h2 style="margin:6px 0 16px">Take a breather</h2>
    <div class="qstat"><div><b class="num">${sets}</b><span>of ${total} sets done</span></div><div><b class="num">${done}</b><span>exercise${done === 1 ? '' : 's'} started</span></div>${mins ? `<div><b class="num">${mins}</b><span>min so far</span></div>` : ''}</div>
    <p class="small mut" style="margin:14px 0 4px">Every set you've logged is saved.</p>`,
    `<button class="btn pri wide" id="q-res" style="min-height:56px">${IC.play} Keep training</button>
    <div class="qopts">${opt('q-pause', 'pause', 'Pause and close', 'Pick up from Train whenever you’re ready')}${opt('q-end', 'flag', 'Finish here', sets ? 'Wrap up with the sets you’ve done. Lever learns from them' : 'Nothing logged yet, so nothing will be saved')}${opt('q-discard', 'bin', 'Discard session', 'Delete this session’s sets', 'danger')}</div>`);
  const x = $('#pl-x'); x.onclick = resumePlayer; x.setAttribute('aria-label', 'Back to the session');
  $('#q-res').onclick = resumePlayer;
  $('#q-pause').onclick = () => { pausedAt = null; save(); closePlayer(); };
  $('#q-end').onclick = finishHere;
  $('#q-discard').onclick = () => {
    const b = $('#q-discard');
    if (!b.classList.contains('arm')) { b.classList.add('arm'); b.querySelector('b').textContent = 'Tap again to delete'; b.querySelector('.qt span').textContent = sets ? `${sets} logged set${sets === 1 ? '' : 's'} will be lost` : 'Nothing logged yet'; return; }
    pausedAt = null; S.active = null; save(); closePlayer();
  };
}

// end the workout now, keeping the sets done so far (the pause screen's "Finish here", and voice control)
function finishHere() { const a = A(); pausedAt = null; a.sess.items = a.sess.items.filter(i => i.log.length); if (!a.sess.items.length) { S.active = null; save(); toast('No sets logged, so nothing was saved'); return closePlayer(); } finishSession(); }
function renderPlayer() {
  unpause();
  const a = A(); if (!a) return closePlayer();
  if (a.phase !== 'warm' && warmCtl) { warmCtl.destroy(); warmCtl = null; }
  ({ check: pCheck, warm: pWarm, intro: pIntro, set: pSet, rest: pRest, rate: pRate, fin: pFin, cool: pCool, sum: pSum, swap: pSwap, trialrate: pTrialRate }[a.phase] || pIntro)();
}

// Check-in: a live readiness gauge on top, answered by touch: a sleep dial, two tap-to-fill meters and a body to tap
// where it hurts. Every answer updates the gauge and the plan in place (no redraw, no jump to the top).
const CK_SORE = ['None', 'A little', 'Sore', 'Very sore'], CK_ENERGY = ['Flat', 'Okay', 'Good', 'Great'];
const CK_PAIN = [['shoulders', 'Shoulders', [[40, 50], [80, 50]]], ['wrists', 'Wrists', [[22, 118], [98, 118]]], ['back', 'Lower back', [[60, 96]]], ['knees', 'Knees', [[47, 150], [73, 150]]]];
function ckVerdict(r, rd) {
  if (r.pain) return ['Protect it', 'low'];
  return rd.level === 'good' ? ['Ready', 'good'] : rd.level === 'moderate' ? ['Steady', 'mid'] : ['Go easier', 'low'];
}
function ckSleepHint(h) { return h >= 9 ? 'Fully charged' : h >= 8 ? 'Enough to recover' : h >= 7 ? 'A little short' : 'Running on empty'; }
let figPain = null;
function pCheck() {
  const a = A(), r = a.r; figPain = null;
  const ticks = []; for (let h = 4; h <= 11; h += 0.5) ticks.push(h);
  const meter = (k, labels, kind) => `<div class="ck-row ck-${kind}"><div class="ck-rh"><span>${kind === 'sore' ? 'Muscle soreness' : 'Energy'}</span><b class="ck-val" id="ck-${k}-v"></b></div>
      <div class="ck-meter" role="radiogroup" aria-label="${kind === 'sore' ? 'Muscle soreness' : 'Energy'}" data-k="${k}">${labels.map((l, i) => `<button role="radio" data-v="${i + 1}" aria-label="${l}"><i></i><span>${l}</span></button>`).join('')}</div></div>`;
  const body = `<svg class="ck-body" viewBox="0 0 120 200" aria-hidden="true">
      <g class="ck-limb"><path d="M40 50 L29 86 L22 118"/><path d="M80 50 L91 86 L98 118"/><path d="M51 108 L47 150 L45 188"/><path d="M69 108 L73 150 L75 188"/></g>
      <path class="ck-torso" d="M39 44 Q60 38 81 44 L77 104 Q60 112 43 104 Z"/><circle class="ck-head" cx="60" cy="20" r="12"/>
      ${CK_PAIN.map(([k, , pts]) => pts.map(([x, y]) => `<g class="ck-spot" data-a="${k}"><circle class="ck-pulse" cx="${x}" cy="${y}" r="12"/><circle class="ck-dot" cx="${x}" cy="${y}" r="5"/></g>`).join('')).join('')}
    </svg>`;
  shell(`<p class="eyebrow">Check-in</p><h2 class="ck-h">How's the body today?</h2>
    <section class="ck-panel"><div class="ck-gauge" id="ck-g" aria-live="polite">
      <svg viewBox="0 0 100 100" class="ck-ring" aria-hidden="true"><circle class="tr" cx="50" cy="50" r="42"/><circle class="fg" id="ck-arc" cx="50" cy="50" r="42" pathLength="100"/></svg>
      <div class="ck-gt"><b id="ck-word"></b><span id="ck-plan"></span></div>
      <p class="ck-msg" id="ck-msg"></p>
    </div>
    <div class="ck-row ck-sleep"><div class="ck-rh"><span>Sleep last night</span><b class="ck-val"><span id="ck-sl-v"></span><small id="ck-sl-h"></small></b></div>
      <div class="ck-dial"><div class="ck-ticks">${ticks.map(h => `<i data-h="${h}" class="${h % 1 ? 'half' : ''}"></i>`).join('')}</div>
        <input type="range" id="sl" min="4" max="11" step="0.5" value="${r.sleep}" aria-label="Hours of sleep"></div>
      <div class="ck-scale"><span>4 h</span><span>8 h</span><span>11 h</span></div></div>
    ${meter('soreness', CK_SORE, 'sore')}
    ${meter('energy', CK_ENERGY, 'energy')}</section>
    <div class="ck-row ck-pain"><div class="ck-figure" id="painc" role="group" aria-label="Where it hurts">${body}<canvas class="ck-3d" hidden></canvas><div class="ck-hot"></div></div>
      <div class="ck-ptext"><span>Anything hurting?</span><p class="small">Tap where. Sharp pain, or in a joint.</p>
        <div class="ck-areas">${CK_PAIN.map(([k, l]) => `<button class="ck-area" data-a="${k}" aria-pressed="false">${l}</button>`).join('')}</div>${(() => { const k = recurringArea(); return k ? `<p class="ck-recur">${CK_PAIN.find(p => p[0] === k)[1]} came up in ${recurringArea.n} of your last 3 check-ins. Tap it if it still hurts.</p>` : ''; })()}</div></div>
    <div class="ck-modes" role="radiogroup" aria-label="Session">${[['full', 'Full', 'Everything planned'], ['time', 'Short on time', 'The essentials'], ['recovery', 'Recovery-aware', 'Lighter, joint-friendly']].map(([m, l, d]) => `<button class="ck-mode" role="radio" data-mode="${m}"><b>${l}</b><span>${d}</span><em>Suggested</em></button>`).join('')}</div>
    <div class="ck-mins" id="ck-mins">${[20, 30, 40].map(m => `<button class="chip" data-min="${m}">${m} min</button>`).join('')}</div>`,
    `<button class="btn pri wide" id="go" style="min-height:56px">Start warm-up</button>`);
  const paint = () => {
    const g = $('#ck-g'); if (!g) return;   // the check-in has been left
    const rd = E.readiness(r), [word, tone] = ckVerdict(r, rd);
    g.dataset.tone = tone;
    $('#ck-arc').style.strokeDashoffset = 100 - Math.max(6, r.pain ? 12 : (rd.score + 2) / 8 * 100);
    $('#ck-word').textContent = word;
    $('#ck-plan').textContent = a.mode === 'recovery' ? 'Recovery-aware session' : a.mode === 'time' ? `${a.minutes || 30}-minute session` : 'Full session';
    $('#ck-msg').textContent = rd.msg;
    $('#ck-sl-v').textContent = `${r.sleep} h`; $('#ck-sl-h').textContent = ckSleepHint(r.sleep);
    player.querySelectorAll('.ck-ticks i').forEach(t => t.classList.toggle('on', +t.dataset.h <= r.sleep));
    for (const [k, labels] of [['soreness', CK_SORE], ['energy', CK_ENERGY]]) {
      $(`#ck-${k}-v`).textContent = labels[r[k] - 1] || '';
      player.querySelectorAll(`.ck-meter[data-k=${k}] button`).forEach(b => { b.classList.toggle('on', +b.dataset.v <= r[k]); b.setAttribute('aria-checked', +b.dataset.v === r[k]); });
    }
    player.querySelectorAll('[data-a]').forEach(el => { const on = !!r.areas[el.dataset.a]; el.classList.toggle('on', on); if (el.tagName === 'BUTTON') el.setAttribute('aria-pressed', on); });
    $('.ck-pain').classList.toggle('hurt', !!r.pain); figPain?.set(r.areas);
    player.querySelectorAll('.ck-mode').forEach(b => { b.setAttribute('aria-checked', a.mode === b.dataset.mode); b.classList.toggle('sug', b.dataset.mode === 'recovery' && rd.level === 'low'); });
    $('#ck-mins').hidden = a.mode !== 'time';
    player.querySelectorAll('[data-min]').forEach(b => b.setAttribute('aria-pressed', (a.minutes || 30) === +b.dataset.min));
  };
  paint();
  $('#sl').oninput = e => { r.sleep = +e.target.value; paint(); };
  $('#sl').onchange = () => save();
  player.querySelectorAll('.ck-meter').forEach(g => g.onclick = e => { const b = e.target.closest('button'); if (!b) return; r[g.dataset.k] = +b.dataset.v; save(); paint(); });
  const togglePain = k => { r.areas[k] = !r.areas[k]; r.pain = Object.values(r.areas).some(Boolean); if (r.pain) a.mode = 'recovery'; save(); paint(); };
  player.querySelectorAll('.ck-spot, .ck-area').forEach(el => el.onclick = () => togglePain(el.dataset.a));
  // the replay's 3D figure replaces the drawing when WebGL is there: tap targets sit on its joints, sore areas glow
  const cv = player.querySelector('.ck-3d');
  import('./warm3d.js').then(m => m.mountPainFigure(cv)).then(fig => {
    if (!fig || !cv.isConnected) return;
    cv.hidden = false; player.querySelector('.ck-figure').classList.add('gl');
    const hot = player.querySelector('.ck-hot'), ro = new ResizeObserver(() => place()), place = () => {
      if (!cv.isConnected) return ro.disconnect();
      hot.innerHTML = '';
      for (const [k, pts] of Object.entries(fig.spots())) for (const [x, y] of pts) {
        const b = document.createElement('button'); b.className = 'ck-tap'; b.dataset.a = k; b.style.left = x + 'px'; b.style.top = y + 'px';
        b.setAttribute('aria-label', CK_PAIN.find(p => p[0] === k)[1]); b.onclick = () => togglePain(k); hot.append(b);
      }
      paint();
    };
    figPain = fig; place(); requestAnimationFrame(place); ro.observe(cv);
  }).catch(() => {});
  player.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { a.mode = b.dataset.mode; if (a.mode === 'time' && !a.minutes) a.minutes = 30; save(); paint(); });
  player.querySelectorAll('[data-min]').forEach(b => b.onclick = () => { a.minutes = +b.dataset.min; save(); paint(); });
  $('#go').onclick = () => {
    voice.unlock();
    const a = A();
    a.readiness = { ...E.readiness(r), ...r };
    a.sess = E.buildSession(S, a.mode, { minutes: a.minutes, template: tplOf(a.tpl), painAreas: Object.keys(r.areas).filter(k => r.areas[k]) });
    a.sess.readiness = { score: a.readiness.score, level: a.readiness.level, sleep: r.sleep, soreness: r.soreness, energy: r.energy, areas: Object.keys(r.areas).filter(k => r.areas[k]) };
    a.i = 0; a.set = 0; a.phase = 'warm'; a.wuT0 = Date.now(); save();
    voice.preload(sessionLines(a.sess));
    voice.say(`${L.hey(S.profile.name)} Move smoothly and wake up those wrists.`);
    renderPlayer();
  };
}
// Warm-up: one move at a time. A lead-in names the move and how to do it (3-2-1), then it runs as a timer, a rep
// pacer or a paced breath. Above it, a body that starts cold warms up part by part as each move works it.
let warmCtl = null;
function pWarm() {
  const a = A();
  if (a.wuT0 == null) a.wuT0 = Date.now();
  warmCtl?.destroy();
  const F = WU.buildFlow(a.sess.week), mins = Math.round(F.total / 60);
  const seg = F.steps.map(s => `<i style="flex:${s.t1 - s.lead0}"><b></b></i>`).join('');
  shell(`<div class="wu">
    <div class="wu-stage"><canvas class="wu-cv" aria-hidden="true"></canvas><div class="wu-paused">Paused</div>
      <div class="wu-heat"><b class="num" id="wu-pct">0</b><span>% warm</span></div>
      <div class="wu-ttl" id="wu-ttl"><p class="eyebrow">Warm-up · about ${mins} min</p><h2>${esc(F.focus)}</h2></div>
      <div class="wu-works" id="wu-works"></div></div>
    <div class="wu-side"><div class="wu-segs" id="wu-segs">${seg}</div>
    <div class="wu-card" id="wu-card"></div>
    <div class="wu-fuse"><div class="wu-track" id="wu-track"><i class="wu-fill" id="wu-fill"></i><i class="wu-ticks" id="wu-ticks"></i></div><div class="wu-clock"><b class="num" id="wu-clk"></b><span id="wu-sub"></span></div></div>
    <p class="wu-next" id="wu-next"></p></div></div>`,
    `<div class="row"><button class="btn wu-pp" id="wu-pp" aria-label="Pause">${IC.pause}</button><button class="btn pri grow" id="wu-nx" style="min-height:56px">Next move</button></div><button class="btn ghost wide" id="go">Skip warm-up</button>`);
  warmCtl = warmController(F);
}
function endWarm() { const a = A(); warmCtl?.destroy(); warmCtl = null; a.phase = 'intro'; a.wuT0 = null; save(); renderPlayer(); announce(); }
function warmController(F) {
  const a = A(), $w = id => player.querySelector('#' + id), cv = player.querySelector('.wu-cv');
  const ev = WU.events(F, n => { const l = L.cue(n); return voice.covers(l) ? l : ''; });
  const elapsed = () => ((pausedAt ?? Date.now()) - a.wuT0) / 1000;
  // lines already behind us (reload, back from pause) aren't said again
  const done = new Set(ev.filter(e => e.t < elapsed() - 0.3).map(e => e.k));
  let fig = null, shown = '', raf = 0, alive = true;
  const H = new Float32Array(WU.NB);
  import('./warm3d.js').then(m => alive && m.mountWarmFigure(cv, { onFail: () => { cv.hidden = true; player.querySelector('.wu-stage')?.classList.add('nogl'); } }))
    .then(f => { if (!alive) f?.destroy(); else fig = f; }).catch(() => {});
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
  const tgtText = s => s.kind === 'time' ? `${s.secs} s` : s.sides > 1 ? `${s.reps} per side` : `${s.reps} reps`;
  function card(st, ph) {
    const s = F.steps[st.i], up = ph === 'lead' || ph === 'intro';
    player.querySelector('.wu').dataset.ph = ph;
    if (ph === 'done') {
      $w('wu-card').innerHTML = `<div class="wu-txt wu-ready"><p class="eyebrow">Warm-up complete</p><h2>Body ready</h2><p class="wu-cue">Every part is warm. First exercise next.</p></div>`;
      $w('wu-works').innerHTML = ''; $w('wu-next').textContent = ''; $w('wu-ticks').innerHTML = '';
      const nx = $w('wu-nx'); nx.textContent = 'First exercise'; nx.onclick = endWarm; return;
    }
    $w('wu-card').innerHTML = `${demo(s.img)}<div class="wu-txt"><p class="eyebrow">${up ? 'Up next' : `Move ${s.i + 1} of ${F.steps.length}`} · ${esc(tgtText(s))}</p><h2>${esc(s.name)}</h2><p class="wu-cue">${esc(s.cue.replace(/\.$/, ''))}</p></div>`;
    $w('wu-works').innerHTML = `<span>Warming</span> ${esc(s.works)}`;
    const n = F.steps[s.i + 1]; $w('wu-next').textContent = n ? `Then · ${n.name} · ${tgtText(n)}` : 'Then · your first exercise';
    // rep ticks on the track
    const tk = $w('wu-ticks'); tk.innerHTML = '';
    if (s.kind === 'reps' && !up) { const n = s.reps * s.sides; for (let r = 1; r < n; r++) { const i = document.createElement('i'); i.style.left = (r / n * 100) + '%'; if (s.sides > 1 && r === s.reps) i.className = 'mid'; tk.append(i); } }
  }
  function sfx(k) {
    if (k === 'tick') voice.beep(520, 70, 0.08); else if (k === 'go') voice.beep(880, 160, 0.12); else if (k === 'rep') voice.beep(700, 45, 0.05);
    else if (k === 'swell') voice.swell(); else if (k === 'ignite') { voice.charge(1.0); setTimeout(() => alive && voice.clank(true), 1000); }
  }
  function frame() {
    if (!alive) return;
    if (!cv.isConnected) return destroy();
    raf = requestAnimationFrame(frame);
    const t = elapsed(), st = WU.flowAt(F, t), ph = st.phase;
    if (ph === 'over') { if (pausedAt == null) endWarm(); return; }
    if (pausedAt == null) for (const e of ev) if (e.t <= t && !done.has(e.k)) { done.add(e.k); if (t - e.t < 1.5) { if (e.say) voice.say(e.say); if (e.sfx) sfx(e.sfx); if (e.k === 'done') fig?.ignite(); } }
    const key = `${st.i}|${ph}`; if (key !== shown) { shown = key; card(st, ph); }
    const s = F.steps[st.i];
    WU.heatAt(F, t, H);
    const pct = WU.readiness(H); $w('wu-pct').textContent = pct;
    // the fuse: lead-in counts down, a move burns along; the clock shows what's left (or the rep)
    let fill = 0, clk = '', sub = '';
    if (ph === 'intro') { fill = 0; clk = ''; sub = ''; }
    else if (ph === 'lead') { fill = 0; clk = String(Math.ceil(st.left)); sub = 'get ready'; }
    else if (ph === 'move') {
      fill = st.frac;
      if (s.kind === 'reps') { clk = `${st.rep}<small>/${s.reps}</small>`; sub = s.sides > 1 ? (st.side ? 'right side' : 'left side') : 'reps'; }
      else if (s.breath) { clk = mmss(Math.ceil(st.left)); sub = st.inhale ? 'breathe in' : 'breathe out'; }
      else { clk = mmss(Math.ceil(st.left)); sub = 'left'; }
    } else { fill = 1; clk = '✓'; sub = 'ready'; }
    $w('wu-fill').style.width = (fill * 100).toFixed(2) + '%';
    const ce = $w('wu-clk'); if (ce.dataset.v !== clk) { ce.innerHTML = clk; ce.dataset.v = clk; }
    const se = $w('wu-sub'); if (se.textContent !== sub) se.textContent = sub;
    player.querySelector('.wu').style.setProperty('--br', ph === 'move' && s.breath ? st.breath.toFixed(3) : '0');
    $w('wu-segs').querySelectorAll('i').forEach((el, k) => { const S2 = F.steps[k]; el.firstChild.style.transform = `scaleX(${Math.max(0, Math.min(1, (t - S2.lead0) / (S2.t1 - S2.lead0)))})`; });
    if (fig) fig.set(H, ph === 'move' || ph === 'lead' ? s.w : null, ph === 'done' || ph === 'intro' ? 'full' : focusOf(s), ph === 'move' && s.breath ? st.breath : null);
  }
  const focusCache = new Map(); let focusFn = null;
  import('./warm3d.js').then(m => { focusFn = m.focusFor; }).catch(() => {});
  const focusOf = s => { if (!focusFn) return 'full'; if (!focusCache.has(s.i)) focusCache.set(s.i, focusFn(s.w)); return focusCache.get(s.i); };
  raf = requestAnimationFrame(frame);
  const pp = $w('wu-pp');
  const setPP = () => { pp.innerHTML = pausedAt != null ? IC.play : IC.pause; pp.setAttribute('aria-label', pausedAt != null ? 'Resume' : 'Pause'); player.querySelector('.wu').classList.toggle('paused', pausedAt != null); };
  pp.onclick = () => { if (pausedAt == null) { pausedAt = Date.now(); voice.stop(); } else unpause(); setPP(); };
  $w('wu-nx').onclick = () => {
    if (pausedAt != null) unpause(); setPP();
    const t = elapsed(), to = WU.nextStart(F, t);
    a.wuT0 -= (to - t) * 1000; save(); voice.stop();
    for (const e of ev) if (e.t < to - 0.05) done.add(e.k);
  };
  $('#go').onclick = endWarm;
  setPP();
  function destroy() { if (!alive) return; alive = false; cancelAnimationFrame(raf); fig?.destroy(); if (warmCtl?.destroy === destroy) warmCtl = null; }
  return { destroy };
}
function announce() {
  const it = curItem(); if (!it) return;
  const e = EX[it.id];
  const lead = it.calib ? L.line('calib') : it.trial ? L.line('trialLead') : '';
  voice.say(L.intro(it, lead) + (it.rankFor ? ` This one counts toward ${it.rankFor.say}.` : ''));
}
function pIntro() {
  const it = curItem(), e = EX[it.id], a = A();
  shell(`<p class="eyebrow">Exercise ${a.i + 1} of ${a.sess.items.length}${it.pair ? ', superset with ' + PATHS[it.pair].name.toLowerCase() : ''}</p>
    <h2>${esc(e.name)}</h2>${demo(it.id)}
    <div class="row"><span class="pill acc">${E.describeTarget(it)}</span>${e.tempo ? `<span class="pill">Tempo ${e.tempo}</span>` : ''}<span class="pill">Rest ${it.rest}s</span><span class="pill">Stop with ${it.rir} left</span></div>
    ${it.calib ? `<div class="dec"><b>${it.calibKind === 'review' ? 'Review set' : 'Calibration set'}</b><span class="small">Set 1: do as many clean ${e.type === 'hold' ? 'seconds' : 'reps'} as you can while keeping about two in reserve. Lever sets your targets from it. Not a max test.</span></div>` : ''}
    ${it.primer ? `<div class="dec"><b>Technique focus</b><span class="small">Last week's report flagged form here. One slow primer set at 60% first, then work sets.</span></div>` : ''}
    ${it.rankFor ? `<div class="dec rankdec" style="--tc:${E.RANKS[it.rankFor.tierIdx].col}">${badge(it.rankFor.tierIdx, it.rankFor.tierIdx + 1, 44)}<span><b>Counts toward ${esc(it.rankFor.rank)}</b><span class="small">${esc(it.rankFor.area)} is one of your missing standards. You need: ${esc(EX[it.rankFor.needId].name)}. Clean, full reps here are what move it.</span></span></div>` : ''}
    ${it.swapNote ? `<div class="dec"><b>Swapped</b><span class="small">${esc(it.swapNote)}</span></div>` : ''}
    ${it.trial && !it.trialResult ? `<div class="dec"><b>Trial set available</b><span class="small">You're near the top of this level. Try one set of ${esc(EX[it.trial.id].name)}: ${tgt(it.trial.id, it.trial.target)} with solid form earns it now.</span><div class="row" style="margin-top:10px"><button class="btn sm pri" id="trial">Try it</button><button class="btn sm" id="notrial">Not today</button></div></div>` : ''}
    <ul class="clean">${e.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`,
    `<button class="btn pri wide" id="go" style="min-height:56px">${it.primer && !it.primerDone ? 'Start primer set' : 'Start set 1'}</button><div class="row"><button class="btn grow" id="swap">Swap exercise</button><button class="btn ghost grow" id="skip">Skip</button></div>`);
  $('#go').onclick = () => { a.phase = 'set'; a.holdStart = null; save(); renderPlayer(); };
  $('#swap').onclick = () => { a.phase = 'swap'; renderPlayer(); };
  $('#skip').onclick = () => nextItem();
  $('#trial')?.addEventListener('click', () => { a.trialMode = true; a.phase = 'set'; a.holdStart = null; save(); renderPlayer(); voice.say(L.line('trialStart')); });
  $('#notrial')?.addEventListener('click', () => { it.trial = null; save(); renderPlayer(); });
}
function pSwap() {
  const it = curItem(), a = A();
  const alts = alternatives(it.id, S.profile);
  shell(`<p class="eyebrow">Swap ${esc(EX[it.id].name)}</p><h2>Suitable alternatives</h2><p class="small mut">Same training purpose, so the program stays intact.</p>
    ${alts.map(o => `<div class="exrow">${demo(o.id)}<div><b>${esc(EX[o.id].name)}</b><span class="small mut">${esc(o.why[0].toUpperCase() + o.why.slice(1))}.</span></div><div class="stack" style="gap:6px"><button class="btn sm pri" data-swap="${o.id}">Use today</button><button class="btn sm" data-keep="${o.id}">Always</button></div></div>`).join('')}`,
    `<button class="btn wide" id="back">Back</button>`);
  const use = (id, always) => {
    const why = alts.find(x => x.id === id).why;
    E.ensureEx(S, id);
    it.id = id; it.target = S.ex[id].target; it.trial = null; it.calib = it.calib && false;
    it.swapNote = `You chose this: ${why}.`;
    if (always) { S.profile.override = S.profile.override || {}; S.profile.override[it.path] = id; }
    a.phase = 'intro'; save(); renderPlayer(); announce();
  };
  player.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => use(b.dataset.swap, false));
  player.querySelectorAll('[data-keep]').forEach(b => b.onclick = () => use(b.dataset.keep, true));
  $('#back').onclick = () => { a.phase = 'intro'; renderPlayer(); };
}
const idxOf = it => A().sess.items.indexOf(it);
function partner(it) { const P = it.pair && A().sess.items.find(x => x.path === it.pair && x.pair === it.path); return P && !P.done ? P : null; }
function curSetInfo() {
  const it = curItem(), a = A();
  if (a.trialMode) return { id: it.trial.id, target: it.trial.target, label: 'Trial set', kind: 'trial' };
  if (it.primer && !it.primerDone) return { id: it.id, target: Math.max(1, Math.round(it.target * 0.6)), label: 'Primer set: slow and perfect', kind: 'primer' };
  const isCal = it.calib && it.log.length === 0;
  return { id: it.id, target: it.target, label: isCal ? (it.calibKind === 'review' ? 'Review set' : 'Calibration set') : `Set ${it.log.length + 1} of ${it.sets}${it.log.length + 1 === it.sets ? ' · last set' : ''}`, kind: isCal ? 'calib' : 'work' };
}
function pSet() {
  const it = curItem(), a = A(), info = curSetInfo(), e = EX[info.id];
  const cue = e.cues[(it.log.length) % e.cues.length];
  if (a.val == null) a.val = info.target;
  if (a.vl == null) { a.vl = info.target; a.vr = info.target; }
  const dots = `<div class="setdots">${Array.from({ length: it.sets }, (_, k) => `<i class="${k < it.log.length ? 'on' : k === it.log.length && info.kind === 'work' ? 'cur' : ''}"></i>`).join('')}</div>`;
  if (e.type === 'hold') {
    const running = a.holdStart != null;
    shell(`<p class="eyebrow">${esc(info.label)}</p><h2>${esc(e.name)}</h2><div class="fitbox">${demo(info.id)}</div>${dots}
      ${e.uni && info.kind !== 'trial' ? `<div class="sides"><span class="${a.side1 == null ? 'on' : 'done'}">Left${a.side1 != null ? ' · ' + a.side1 + ' s' : ''}</span><span class="${a.side1 != null ? 'on' : ''}">Right</span></div>` : ''}
      <div style="text-align:center"><div class="big num" id="hv">${dg(running ? Math.floor((Date.now() - a.holdStart) / 1000) : 0)}</div><p class="mut">${info.kind === 'calib' ? 'Hold until about 2 seconds of good form are left' : `Target ${tgt(info.id, info.target)}`}</p></div>
      <p class="cue" style="text-align:center">${esc(cue)}</p>`,
      running ? `<button class="btn pri wide" id="stop" style="min-height:64px;font-size:20px">Stop</button>` : `${cameraSupported() && canHold(info.id) && info.kind !== 'trial' ? `<button class="btn wide" id="hcam" style="min-height:52px">Time it with camera</button>` : ''}<button class="btn pri wide" id="hgo" style="min-height:64px;font-size:20px">Start ${e.uni ? (a.side1 == null ? 'left side' : 'right side') : 'hold'}</button><button class="btn ghost wide" id="manual">Log seconds manually</button>`, { fit: true });
    if (!running) {
      $('#hgo').onclick = () => { a.countdown = Date.now() + 3000; a.holdStart = Date.now() + 3000; a.spoke = {}; save(); voice.say(L.line('count')); renderPlayer(); };
      $('#manual').onclick = () => { a.manual = true; e.type = e.type; pManual(info); };
      $('#hcam')?.addEventListener('click', async () => {
        voice.unlock();
        const res = await openHold({ exId: info.id, name: e.name + (e.uni ? (a.side1 == null ? ' · left side' : ' · right side') : ''), seconds: info.target, beep: voice.beep, say: t => voice.say(t), train: true, calib: info.kind === 'calib' });
        if (!res) return;
        // only seconds spent in position count; every break in the shape costs a point of form
        a.cam = { hold: true, reps: res.seconds, breaks: res.breaks, shallow: 0, line: 0, partials: 0, wrong: 0, tech: res.breaks === 0 ? 5 : res.breaks === 1 ? 4 : 3, rid: res.rid || null };
        logSet(res.seconds);
      });
    } else $('#stop').onclick = () => logSet(Math.max(0, Math.round((Date.now() - a.holdStart) / 1000)));
    return;
  }
  const lrUi = e.uni && info.kind !== 'trial';
  shell(`<p class="eyebrow">${esc(info.label)}${it.pair ? ' · superset' : ''}</p><h2>${esc(e.name)}</h2><div class="fitbox">${demo(info.id)}</div>${dots}
    <p class="setline">${info.kind === 'calib' ? 'Test set: stop with two reps left' : `Target ${tgt(info.id, info.target)}, stop with ${it.rir} left`}</p>
    ${lrUi ? `<div class="lr">${['l', 'r'].map(s => `<div><span>${s === 'l' ? 'Left' : 'Right'}</span><div class="stepper sm"><button id="m${s}" aria-label="One fewer, ${s === 'l' ? 'left' : 'right'}">−</button><div class="num" id="v${s}">${dg(a['v' + s])}</div><button id="p${s}" aria-label="One more, ${s === 'l' ? 'left' : 'right'}">+</button></div></div>`).join('')}</div><p class="tiny mut" style="text-align:center">Start with your weaker side. Targets follow the weaker side.</p>`
    : `<div class="stepper"><button id="m" aria-label="One fewer">−</button><div class="big num" id="rv">${dg(a.val)}</div><button id="p" aria-label="One more">+</button></div>`}
    <p class="cue" style="text-align:center">${esc(cue)}</p>
    ${a.cam ? `<div class="dec camres"><b>Camera count: ${a.cam.reps} rep${a.cam.reps === 1 ? '' : 's'}${a.cam.l != null && a.cam.r != null ? ` (left ${a.cam.l}, right ${a.cam.r})` : ''}</b><span class="small">${a.cam.shallow ? `${a.cam.shallow} not deep enough · ` : ''}${a.cam.line ? `${a.cam.line} with hips out of line · ` : ''}${a.cam.partials ? `${a.cam.partials} half rep${a.cam.partials > 1 ? 's' : ''} not counted · ` : ''}${a.cam.wrong ? `${a.cam.wrong} not counted, wrong variation · ` : ''}${a.cam.variant ? `${a.cam.variant} counted with a form reminder${VARIANTS[info.id]?.cue ? ` (${esc(VARIANTS[info.id].cue.toLowerCase())})` : ''} · ` : ''}${!a.cam.shallow && !a.cam.line && !a.cam.partials && !a.cam.wrong && !a.cam.variant ? 'Every rep hit full depth. ' : ''}Adjust the numbers above if it missed anything.</span>${(a.cam.bio?.notes || []).filter(n => NOTES[n.id]).map(n => `<span class="small camnote">${esc(NOTES[n.id])}</span>`).join('')}</div>${replaySlot(a.cam.bio?.rid ?? a.cam.rid)}` : ''}`,
    `${cameraSupported() && canCount(info.id) && info.kind !== 'trial' ? `<button class="btn wide" id="cam" style="min-height:52px">${a.cam ? 'Recount with camera' : 'Count reps with camera'}</button>` : ''}<button class="btn pri wide" id="done" style="min-height:64px;font-size:20px">Log set</button>`, { fit: true });
  mountReplay(e.name);
  $('#cam')?.addEventListener('click', async () => {
    const { openCounter } = await import('./camera.js');
    voice.unlock();
    const res = await openCounter({ exId: info.id, name: e.name, target: info.target, uni: e.uni, beep: voice.beep, say: t => voice.say(L.cue(t)), report: store.cloudAvailable() ? store.sendTrace : null });
    if (!res) return;
    a.cam = { ...res.summary, why: undefined, l: res.l, r: res.r };
    // the movement analysis's best note for this set, said once after the set (at most one, only when confident)
    const top = res.summary.bio?.notes?.[0]; if (top && NOTES[top.id]) setTimeout(() => voice.say(L.cue(NOTES[top.id])), 700);
    if (lrUi) { a.vl = res.l ?? res.reps; a.vr = res.r ?? res.l ?? res.reps; } else a.val = res.reps;
    save(); pSet();
  });
  if (lrUi) {
    for (const s of ['l', 'r']) {
      $('#m' + s).onclick = () => { a['v' + s] = Math.max(0, a['v' + s] - 1); $('#v' + s).innerHTML = dg(a['v' + s]); };
      $('#p' + s).onclick = () => { a['v' + s] = Math.min(99, a['v' + s] + 1); $('#v' + s).innerHTML = dg(a['v' + s]); };
    }
    $('#done').onclick = () => logSet(Math.min(a.vl, a.vr), a.vl, a.vr);
  } else {
    $('#m').onclick = () => { a.val = Math.max(0, a.val - 1); $('#rv').innerHTML = dg(a.val); };
    $('#p').onclick = () => { a.val = Math.min(99, a.val + 1); $('#rv').innerHTML = dg(a.val); };
    $('#done').onclick = () => logSet(a.val);
  }
}
function pManual(info) {
  const a = A(); a.val = info.target;
  shell(`<p class="eyebrow">Log seconds</p><h2>${esc(EX[info.id].name)}</h2><div class="stepper"><button id="m">−</button><div class="big num" id="rv">${dg(a.val)}</div><button id="p">+</button></div>`, `<button class="btn pri wide" id="done" style="min-height:64px">Log ${a.val} s</button>`);
  $('#m').onclick = () => { a.val = Math.max(0, a.val - 5); $('#rv').innerHTML = dg(a.val); $('#done').textContent = `Log ${a.val} s`; };
  $('#p').onclick = () => { a.val += 5; $('#rv').innerHTML = dg(a.val); $('#done').textContent = `Log ${a.val} s`; };
  $('#done').onclick = () => logSet(a.val);
}
function logSet(v, l, r) {
  const it = curItem(), a = A(), info = curSetInfo();
  a.holdStart = null; a.countdown = null; voice.beep(660, 120);
  if (EX[info.id].uni && EX[info.id].type === 'hold' && info.kind !== 'trial' && l == null) {
    if (a.side1 == null) { a.side1 = v; a.spoke = {}; save(); voice.say(L.line('switch')); return renderPlayer(); }
    l = a.side1; r = v; v = Math.min(l, r);
  }
  a.side1 = null; a.val = null; a.vl = null; a.vr = null;
  if (info.kind === 'trial') {
    it.trialResult = { id: info.id, v, tech: null }; a.trialMode = false; a.phase = 'trialrate'; save();
    return pTrialRate();
  }
  const cam = a.cam; a.cam = null;
  if (info.kind === 'primer') { it.primerDone = true; } else it.log.push({ v, l, r, calib: info.kind === 'calib', t: Date.now(), ...(cam ? { cam } : {}) });
  // calibration adjusts remaining targets in-session
  if (info.kind === 'calib') { const T0 = it.target, [lo, hi] = E.range(S, it.id); it.log[it.log.length - 1].target0 = T0; it.target = Math.max(lo, Math.min(hi, v >= T0 ? Math.max(T0, Math.round(v * 0.8)) : Math.round(v * 0.8))); toast(`Calibrated: working target ${tgt(it.id, it.target)}`); voice.say(`Calibrated. New working target. ${L.target(it.id, it.target)}`); }
  const doneSets = it.log.length >= it.sets;
  const P = info.kind === 'primer' ? null : partner(it);
  if (P && P.log.length < P.sets && (P.log.length < it.log.length || doneSets)) {
    a.i = idxOf(P); a.phase = 'set'; save(); renderPlayer(); voice.say(`${L.line('superset')} ${L.name(P.id)} ${L.setLine(P.log.length + 1)}`); return;
  }
  if (doneSets) {
    const first = P && P.log.length >= P.sets && idxOf(P) < idxOf(it) ? P : it;
    a.i = idxOf(first); a.phase = 'rate'; save(); voice.say(L.line('rate')); return renderPlayer();
  }
  a.phase = 'rest'; a.restEnd = Date.now() + it.rest * 1000; a.spoke = {}; save(); renderPlayer();
  if (info.kind === 'work' && it.rest >= 45) voice.say(L.encourage(S.profile.name));
}
function pTrialRate() {
  const it = curItem(), a = A();
  shell(`<p class="eyebrow">Trial set · ${esc(EX[it.trialResult.id].name)}</p><h2>${it.trialResult.v}${unitOf(it.trialResult.id) || ' reps'}. How was your form?</h2>
    <div class="scale" id="tq">${['Fell apart', 'Shaky', 'Mostly', 'Solid', 'Perfect'].map((l, k) => `<button data-v="${k + 1}">${l}</button>`).join('')}</div>`, '');
  $('#tq').onclick = ev => {
    const b = ev.target.closest('button'); if (!b) return;
    it.trialResult.tech = +b.dataset.v;
    const pass = it.trialResult.v >= E.trialNeed(it.trialResult.id) && it.trialResult.tech >= 4;
    toast(pass ? 'Trial passed. The level-up is confirmed when you finish.' : 'Not yet. Stay here and keep building.'); voice.say(pass ? 'Trial passed. Level-up confirmed at the end of the session.' : 'Not yet. Stay at this level and keep building.');
    voice.say(L.line(pass ? 'trialPass' : 'trialFail'));
    it.trial = null; a.phase = 'set'; save(); renderPlayer();
  };
}
function pRest() {
  const it = curItem(), a = A();
  const left = Math.max(0, Math.ceil((a.restEnd - Date.now()) / 1000));
  const C = 2 * Math.PI * 100;
  const P = partner(it), nx = P && P.log.length < P.sets && (P.log.length < it.log.length || it.log.length >= it.sets) ? P : it;
  shell(`<p class="eyebrow">Rest · next: ${nx !== it ? esc(EX[nx.id].name) + ', ' : ''}set ${nx.log.length + 1} of ${nx.sets}</p>
    <div class="ring"><svg viewBox="0 0 220 220"><circle class="tr" cx="110" cy="110" r="100"/><circle class="fg" id="rg" cx="110" cy="110" r="100" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - left / it.rest)}"/></svg><div class="c"><div class="big num" id="rt" class="tbig">${dg(left)}</div><span class="mut">seconds</span></div></div>
    <p class="cue" style="text-align:center">${esc(EX[it.id].cues[(it.log.length + 1) % EX[it.id].cues.length])}</p>
    <p class="small mut" style="text-align:center">Last set: ${it.log[it.log.length - 1].v}${EX[it.id].type === 'hold' ? ' s' : ' reps'} · target ${it.target}</p>${replaySlot(it.log[it.log.length - 1].cam?.bio?.rid ?? it.log[it.log.length - 1].cam?.rid, 'Watch your last set in 3D')}`,
    `<div class="row"><button class="btn grow" id="plus">+15 s</button><button class="btn pri grow" id="skip">Start next set</button></div><button class="btn ghost wide" id="undo">Fix last set (${it.log[it.log.length - 1].v}${EX[it.id].type === 'hold' ? ' s' : ' reps'})</button>`);
  $('#plus').onclick = () => { a.restEnd += 15000; save(); };
  $('#undo').onclick = () => { const l = it.log.pop(); a.val = l.v; a.vl = l.l ?? l.v; a.vr = l.r ?? l.v; a.side1 = null; if (l.calib) it.target = l.target0 ?? it.target; a.phase = 'set'; a.holdStart = null; save(); voice.stop(); renderPlayer(); toast('Last set removed. Log it again.'); voice.say('Last set removed. Log it again.'); };
  $('#skip').onclick = endRest;
  mountReplay(EX[it.id].name);
}
function endRest() {
  const a = A(), cur = curItem(), P = partner(cur);
  if (P && P.log.length < P.sets && (P.log.length < cur.log.length || (P.log.length === cur.log.length && idxOf(P) < a.i) || cur.log.length >= cur.sets)) a.i = idxOf(P);
  a.phase = 'set'; save(); renderPlayer(); const it = curItem(); voice.say(`${it.log.length + 1 === it.sets ? L.line('last') : L.setLine(it.log.length + 1)} ${L.cue(EX[it.id].cues[it.log.length % EX[it.id].cues.length])}`); }
function pRate() {
  const it = curItem(), a = A();
  const cams = it.log.map(l => l.cam).filter(Boolean);
  const camTech = cams.length ? Math.min(...cams.map(c => c.tech ?? 5)) : null;
  if (it.tech == null && camTech != null) it.tech = camTech;
  const effort = it.effort, tech = it.tech;
  const camNote = cams.length ? (cams[0].hold ? `Camera timed ${cams.length} set${cams.length > 1 ? 's' : ''}: the shape broke ${cams.reduce((t, c) => t + (c.breaks || 0), 0)} time${cams.reduce((t, c) => t + (c.breaks || 0), 0) === 1 ? '' : 's'}.` : `Camera checked ${cams.length} set${cams.length > 1 ? 's' : ''}: ${cams.reduce((t, c) => t + c.shallow, 0)} shallow, ${cams.reduce((t, c) => t + c.line, 0)} hips out of line, ${cams.reduce((t, c) => t + c.partials, 0)} half reps${cams.some(c => c.wrong) ? `, ${cams.reduce((t, c) => t + (c.wrong || 0), 0)} wrong variation` : ''}.`) + ` Suggested rating selected. Change it if it's wrong.` : '';
  shell(`<p class="eyebrow">${esc(EX[it.id].name)} · ${it.log.map(l => l.v).join(' / ')}${EX[it.id].type === 'hold' ? ' s' : ''}</p><h2>How did that go?</h2>
    <div class="field">On your last set, how many more good reps could you have done?<div class="scale" id="ef">${[['0', '0<small class="sc-sub">failed</small>'], ['1', '1'], ['2', '2'], ['3', '3–4'], ['4', '5+']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${effort === +v}">${l}</button>`).join('')}</div></div>
    <div class="field">Technique check-in: did your form hold on every rep?<div class="scale" id="tq">${['Fell apart', 'Shaky', 'Mostly', 'Solid', 'Perfect'].map((l, k) => `<button data-v="${k + 1}" aria-pressed="${tech === k + 1}">${l}</button>`).join('')}</div><span class="tiny mut">${camNote ? esc(camNote) : cameraSupported() ? 'Your honest rating. Use the camera counter on rep exercises and Lever measures depth and body line for you.' : 'Your honest self-rating. In the installed app, the camera can measure depth and body line for you.'}</span></div>
    <button class="chip" id="pain" aria-pressed="${!!it.pain}" style="justify-self:start">Something hurt (sharp or joint pain)</button>`,
    `<button class="btn pri wide" id="save" style="min-height:56px" ${effort == null || tech == null ? 'disabled' : ''}>Save & continue</button>`);
  $('#ef').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; it.effort = +b.dataset.v; save(); pRate(); };
  $('#tq').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; it.tech = +b.dataset.v; save(); pRate(); };
  $('#pain').onclick = () => { it.pain = !it.pain; save(); pRate(); };
  $('#save').onclick = () => {
    it.done = true;
    const P = partner(it);
    if (P && P.log.length >= P.sets) { a.i = idxOf(P); a.phase = 'rate'; save(); return renderPlayer(); }
    nextItem();
  };
}
function nextItem() {
  const a = A();
  if (curItem()) curItem().done = true;
  a.trialMode = false; a.side1 = null; a.val = null; a.vl = null; a.vr = null;
  const n = a.sess.items.findIndex(x => !x.done);
  if (n >= 0) { a.i = n; a.phase = 'intro'; save(); renderPlayer(); announce(); return; }
  a.i = a.sess.items.length;
  if (a.sess.finisher) { a.phase = 'fin'; a.finStart = null; save(); renderPlayer(); voice.say(L.line('finIntro')); return; }
  a.phase = 'cool'; save(); renderPlayer();
}
function pFin() {
  const a = A(), f = a.sess.finisher;
  const running = a.finStart != null;
  const el = running ? (Date.now() - a.finStart) / 1000 : 0;
  const round = Math.min(f.rounds, Math.floor(el / 60) + 1);
  const mv = f.moves[(round - 1) % 2];
  const done = running && el >= f.rounds * 60;
  shell(`<p class="eyebrow">Finisher · EMOM ${f.minutes} min</p><h2>${running ? `Round ${round} of ${f.rounds}` : 'Every minute on the minute'}</h2>
    <div class="fitbox">${demo(mv.id)}</div>
    <div style="text-align:center"><div class="big num">${tgt(mv.id, mv.n).replace(' reps', '')}</div><p class="mut">${esc(EX[mv.id].name)}${EX[mv.id].type === 'reps' ? ' reps' : ''}, then rest until the minute is up</p>
    <div class="num fin-clock" id="ft">${running ? Math.max(0, 60 - Math.floor(el % 60)) : 60}s</div></div>
    ${done ? `<div class="field">Effort on the finisher?<div class="scale" id="fe">${[['0', 'Couldn’t finish'], ['1', 'Very hard'], ['2', 'Hard'], ['3', 'Moderate'], ['4', 'Easy']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${f.effort === +v}">${l}</button>`).join('')}</div></div>` : ''}`,
    done ? `<button class="btn pri wide" id="fdone" style="min-height:56px" ${f.effort == null ? 'disabled' : ''}>Cool-down</button>`
      : running ? `<button class="btn wide" id="miss">I missed this round</button>` : `<button class="btn pri wide" id="fgo" style="min-height:56px">Start the clock</button><button class="btn ghost wide" id="fskip">Skip finisher</button>`, { fit: !done });
  $('#fgo')?.addEventListener('click', () => { a.finStart = Date.now(); f.log = Array(f.rounds).fill(true); a.spoke = {}; save(); voice.say(`${L.line('go')} ${L.target(f.moves[0].id, f.moves[0].n)} ${L.name(f.moves[0].id)}`); renderPlayer(); });
  $('#fskip')?.addEventListener('click', () => { a.sess.finisher = null; a.phase = 'cool'; save(); renderPlayer(); });
  $('#miss')?.addEventListener('click', () => { f.log[round - 1] = false; save(); toast(`Round ${round} marked missed`); voice.say('Round marked missed.'); });
  $('#fe')?.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; f.effort = +b.dataset.v; save(); pFin(); });
  $('#fdone')?.addEventListener('click', () => { a.phase = 'cool'; save(); renderPlayer(); });
}
function pCool() {
  shell(`<p class="eyebrow">Cool-down · 4 min</p><h2>Breathe slowly and stretch</h2>
    <div class="grid" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">${COOLDOWN.map(([img, n, d]) => `<div>${demo(img)}<p class="small" style="margin-top:6px"><b>${n}</b><br><span class="mut">${d}</span></p></div>`).join('')}</div>`,
    `<button class="btn pri wide" id="fin" style="min-height:56px">Finish session</button>`);
  $('#fin').onclick = finishSession;
}
function finishSession() {
  const a = A();
  a.sess.items = a.sess.items.filter(i => i.log.length);
  a.sess.minutes = Math.round((Date.now() - a.started) / 60000);
  a.sess.mode = a.mode;
  const chBefore = H.challenges(S, { camera: camFlag() }), stBefore = H.streak(S);
  const res = E.completeSession(S, a.sess);
  const chAfter = H.challenges(S, { camera: camFlag() }), stAfter = H.streak(S), aw = H.award(S, chBefore, chAfter);
  res.hooks = { fresh: aw.fresh.map(c => c.id), perfect: aw.perfect, weekDone: stAfter.doneNow && !stBefore.doneNow, weeks: stAfter.weeks };
  pwa.syncPush(S).catch(() => {});
  a.result = res; a.phase = 'sum'; save(); renderPlayer();
  const lv = res.decisions.find(d => d.kind === 'levelup'), rk = res.rank;
  const rankLine = rk.after.level > rk.before.level ? ` Level up. You're now level ${rk.after.level}.` : '';
  voice.say(`${L.line(lv ? 'doneUp' : 'done')} ${L.nice(S.profile.name)}${rankLine}`);
}
function pSum() {
  const a = A(), last = S.sessions[S.sessions.length - 1];
  const reps = last.items.reduce((x, i) => x + (EX[i.id].type === 'reps' ? i.log.reduce((y, l) => y + l.v * (EX[i.id].uni ? 2 : 1), 0) : 0), 0);
  const secs = last.items.reduce((x, i) => x + (EX[i.id].type === 'hold' ? i.log.reduce((y, l) => y + l.v, 0) : 0), 0);
  const label = { levelup: 'Level up', progress: 'Progress', calibrated: 'Calibrated', ready: 'Almost there', maintain: 'Hold steady', ease: 'Eased', technique: 'Technique first', regress: 'Step back', swap: 'Swapped', skip: 'Skipped' };
  const rk = a.result.rank, rb = rk && (a.rankShown ? rk.after : rk.before), tb = rb && E.RANKS[rb.tierIdx];
  const stage = rk ? `<div class="rstage" id="rs" style="--tc:${tb.col}"><span class="rs-badge">${badge(rb.tierIdx, rb.level, 96, { shine: true })}</span>
    <span class="rs-body"><span class="rs-top"><b class="rs-name">${tb.name}</b><span class="rs-lvtag">Level <b class="rs-lv num">${rb.level}</b></span></span>
    <span class="rbar lg"><i class="rfill rs-fill" style="width:${Math.max(3, (rb.total % 1) * 100)}%"><b class="rspark"></b></i></span>
    <span class="rs-foot"><span class="rs-sub">Level ${rb.level} → ${rb.level + 1}</span><span class="rs-delta"></span><span class="rs-pct num">${Math.round((rb.total % 1) * 100)}%</span></span></span></div>` : '';
  // personal bests set today: each exercise's best set against every earlier session
  const prevBest = {}; for (const ss of S.sessions.slice(0, -1)) for (const i of ss.items || []) for (const l of i.log || []) prevBest[i.id] = Math.max(prevBest[i.id] || 0, l.v || 0);
  const pbsToday = last.items.map(i => ({ id: i.id, v: Math.max(0, ...(i.log || []).map(l => l.v || 0)), was: prevBest[i.id] })).filter(p => p.v > 0 && p.was != null && p.v > p.was);
  const avgTech = (() => { const t = last.items.map(i => i.tech).filter(Boolean); return t.length ? (t.reduce((x, y) => x + y, 0) / t.length) : null; })();
  const camReps = last.items.reduce((x, i) => x + (i.log || []).filter(l => l.cam).reduce((y, l) => y + (l.v || 0), 0), 0);
  const board = `<div class="finale"><p class="eyebrow">${fmtD(last.date)} · ${last.minutes} min</p><h1 class="fin-h">Session done.</h1>
    <div class="scoreboard"><div><b class="num">${reps}</b><span>reps</span></div>${secs ? `<div><b class="num">${secs}<small>s</small></b><span>held</span></div>` : ''}<div><b class="num">${last.items.length}</b><span>exercises</span></div>${avgTech ? `<div><b class="num">${avgTech.toFixed(1)}</b><span>form, out of 5</span></div>` : ''}</div>
    ${camReps ? `<p class="small mut">${camReps} of those reps were counted by the camera coach.</p>` : ''}
    ${pbsToday.length ? `<div class="pbt"><h3>New personal best${pbsToday.length > 1 ? 's' : ''}</h3>${pbsToday.map(p => `<div class="pbt-row">${demo(p.id)}<span><b>${esc(EX[p.id].name)}</b><span class="small mut">was ${p.was}${EX[p.id].type === 'hold' ? ' s' : ''}</span></span><b class="num">${p.v}<small>${EX[p.id].type === 'hold' ? 's' : ''}</small></b></div>`).join('')}</div>` : ''}</div>`;
  shell(`${board}${stage}${rankNotesHtml(last.rankNotes, !a.rankShown)}<h2>What changes next time</h2>
    ${sumHooks(a.result.hooks)}
    ${a.result.milestones.map(m => { const d = E.MILESTONES.find(x => x[0] === m); return `<div class="dec k-levelup"><b>Milestone: ${d[1]}</b><span class="small">${d[2]}</span></div>`; }).join('')}
    ${last.items.map(i => `<div class="dec k-${i.decision.kind}"><b>${label[i.decision.kind]} · ${esc(EX[i.id].name)}</b><span class="small">${esc(i.decision.text)}</span></div>`).join('')}
    ${last.finisher?.decision ? `<div class="dec"><b>Finisher</b><span class="small">${esc(last.finisher.decision)}</span></div>` : ''}`,
    `<button class="btn pri wide" id="ok" style="min-height:56px">Done</button>`);
  $('#ok').onclick = () => { S.active = null; trainTpl = null; save(); closePlayer(); location.hash = '#train'; };
  if (rk && !a.rankShown) {
    a.rankShown = true; save();
    setTimeout(() => player.querySelectorAll('.rnotes .rfill.grow').forEach(f => { f.style.width = f.dataset.to + '%'; }), 900);
    const root = $('#rs');
    animateRank(root, rk.before.total, rk.after.total, rk.before.tierIdx, rk.after.tierIdx).then(() => { if (rk.after.tierIdx > rk.before.tierIdx) setTimeout(() => rankUp(rk.after.tierIdx, rk.after.level), 400); else celebrateHooks(a.result.hooks); });
  }
}
function onTick() {
  const a = A(); if (!a || player.hidden || pausedAt != null) return;
  if (a.phase === 'rest') {
    const it = curItem(); const left = Math.max(0, Math.ceil((a.restEnd - Date.now()) / 1000));
    const rt = $('#rt'), rg = $('#rg'); if (rt) rt.innerHTML = dg(left); if (rg) { const C = 2 * Math.PI * 100; rg.setAttribute('stroke-dashoffset', C * (1 - left / it.rest)); }
    a.spoke = a.spoke || {};
    if (left === 10 && !a.spoke.t10) { a.spoke.t10 = 1; voice.say(L.line('ten')); }
    if (left <= 3 && left > 0 && !a.spoke['b' + left]) { a.spoke['b' + left] = 1; voice.beep(520, 90); }
    if (left === 0) { voice.beep(880, 220); endRest(); }
  }
  if (a.phase === 'set' && a.holdStart != null) {
    const it = curItem(), info = curSetInfo(), now = Date.now();
    a.spoke = a.spoke || {};
    if (now < a.holdStart) { const c = Math.ceil((a.holdStart - now) / 1000); const hv = $('#hv'); if (hv) hv.innerHTML = dg(c); if (!a.spoke['c' + c]) { a.spoke['c' + c] = 1; voice.beep(520, 90); } return; }
    const el = Math.floor((now - a.holdStart) / 1000); const hv = $('#hv'); if (hv) hv.innerHTML = dg(el);
    if (!a.spoke.go) { a.spoke.go = 1; voice.beep(880, 160); }
    if (info.kind !== 'calib') {
      if (el === Math.floor(info.target / 2) && info.target >= 20 && !a.spoke.half) { a.spoke.half = 1; voice.say(L.line('half')); }
      if (el === info.target - 5 && info.target >= 15 && !a.spoke.f5) { a.spoke.f5 = 1; voice.say(L.line('five')); }
      if (el >= info.target && !a.spoke.end) { a.spoke.end = 1; voice.beep(990, 260); voice.say(L.line('time')); logSet(info.target); }
    } else if (el >= EX[info.id].r[1] + 30) logSet(el);
  }
  if (a.phase === 'fin' && a.finStart != null) {
    const f = a.sess.finisher, el = (Date.now() - a.finStart) / 1000, ft = $('#ft');
    const sec = Math.max(0, 60 - Math.floor(el % 60)); if (ft) ft.innerHTML = dg(sec) + 's';
    const round = Math.floor(el / 60) + 1;
    a.spoke = a.spoke || {};
    if (round <= f.rounds && !a.spoke['r' + round]) { a.spoke['r' + round] = 1; if (round > 1) { voice.beep(880, 200); const mv = f.moves[(round - 1) % 2]; voice.say(`${round === f.rounds ? L.line('lastRound') + ' ' : ''}${L.target(mv.id, mv.n)} ${L.name(mv.id)}`); pFin(); } }
    if (el >= f.rounds * 60 && !a.spoke.done) { a.spoke.done = 1; voice.beep(990, 300); voice.say(L.line('finDone')); pFin(); }
  }
}

// ---------------- Explore ----------------
const ex = { q: '', lvl: 'all' };
let exSub = '';
function viewExplore(sub = exSub) {
  const cats = [...Object.keys(PATHS).filter(k => Object.values(EX).some(e => e.path === k)), 'fin'];
  exSub = cats.includes(sub) || sub === 'all' ? sub : '';
  const catName = k => k === 'fin' ? 'Conditioning' : PATHS[k].name;
  const lvOk = e => ex.lvl === 'all' || (ex.lvl === 'f' ? e.lv <= 1 : ex.lvl === 'i' ? e.lv >= 2 && e.lv <= 3 : e.lv >= 4);
  const qOk = e => !ex.q || (e.name + ' ' + (PATHS[e.path]?.name || 'conditioning') + ' ' + e.primary.join(' ')).toLowerCase().includes(ex.q.toLowerCase());
  const tile = e => { const cur = S.paths[e.path] && E.currentEx(S, e.path) === e.id; return `<button class="tile" data-ex="${e.id}">${demo(e.id)}${stepOf(e.id) ? `<span class="lvl num">${stepOf(e.id).n}/${stepOf(e.id).of}</span>` : '<span class="lvl">Alt</span>'}${cur ? '<span class="you">Your level</span>' : ''}<div class="tbody"><b>${esc(e.name)}</b><span>${PATHS[e.path]?.name || 'Conditioning'}${e.type === 'hold' ? ' · hold' : ''}</span></div></button>`; };
  const search = `<div class="search">${'<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>'}<input type="search" id="q" placeholder="Search push-up, glutes, pistol…" value="${esc(ex.q)}" aria-label="Search exercises">${ex.q ? '<button class="qx" id="qx" aria-label="Clear search">✕</button>' : ''}</div>`;
  const levels = `<div class="seg sm" role="group" aria-label="Level">${[['all', 'Any level'], ['f', 'Foundational'], ['i', 'Intermediate'], ['a', 'Advanced']].map(([k, l]) => `<button data-l="${k}" aria-pressed="${ex.lvl === k}">${l}</button>`).join('')}</div>`;
  let html;
  if (!exSub && !ex.q) {
    html = `<header class="pagehead"><div><p class="eyebrow">Movement explorer</p><h1>${Object.keys(EX).length} movements. Zero equipment.</h1></div></header>
      ${search}
      <div class="sechead" style="margin-top:28px"><h2>Browse by movement</h2><a class="small linky" href="#explore/all">See all ${Object.keys(EX).length} →</a></div>
      <div class="cats">${cats.map(k => { const list = Object.values(EX).filter(e => e.path === k); const curId = S.paths[k] ? E.currentEx(S, k) : null; const lad = k !== 'fin' ? ladderFor(k) : []; const show = curId || lad[0] || list[0].id; return `<a class="cat" href="#explore/${k}">${demo(show)}<div class="cbody"><b>${catName(k)}</b><span>${list.length} movement${list.length > 1 ? 's' : ''}${curId ? ` · you're on level ${lad.indexOf(curId) + 1}` : ''}</span></div></a>`; }).join('')}</div>`;
  } else {
    const inCat = exSub && exSub !== 'all' && !ex.q;
    const list = Object.values(EX).filter(e => (inCat ? e.path === exSub : true) && lvOk(e) && qOk(e));
    const title = ex.q ? 'Search results' : exSub === 'all' ? 'All movements' : catName(exSub);
    const lad = inCat && exSub !== 'fin' ? ladderFor(exSub) : null;
    html = `<a class="pback" href="#explore" id="exback">${'<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>'}Explore</a>
      <header class="dhead"><h1 class="h1s">${esc(title)}</h1><p class="mut">${ex.q ? `Matching “${esc(ex.q)}”` : lad ? `${list.length} movements, easiest to hardest. The highlighted one is your current level.` : `${list.length} movements`}</p></header>
      <div class="filters">${search}${levels}</div>
      <p class="small mut" style="margin:10px 0 14px">${list.length} shown</p>
      <div class="grid">${(lad ? [...list].sort((a, b) => (lad.indexOf(a.id) + 1 || 99) - (lad.indexOf(b.id) + 1 || 99)) : list).map(tile).join('') || '<p class="mut">No exercises match. Try fewer filters.</p>'}</div>`;
  }
  app.innerHTML = `<div class="wrap wide">${html}<p class="credit">Illustrations and exercise data: <a href="https://repdb.co" target="_blank" rel="noopener">Exercise data by RepDB (repdb.co)</a>. 3D exercise animations by <a href="https://crossfitos.com/exercises" target="_blank" rel="noopener">CrossFitOS</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> (3D anatomy: Z-Anatomy, CC BY-SA 4.0, based on BodyParts3D, CC BY 4.0; body: MakeHuman, CC0).</p></div>`;
  const q = $('#q'); q.oninput = () => { ex.q = q.value; const pos = q.selectionStart; viewExplore(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  $('#qx')?.addEventListener('click', () => { ex.q = ''; viewExplore(); $('#q').focus(); });
  $('#exback')?.addEventListener('click', () => { ex.q = ''; ex.lvl = 'all'; });
  app.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { ex.lvl = b.dataset.l; viewExplore(); });
  app.querySelectorAll('.tile[data-ex]').forEach(b => b.onclick = () => openExercise(b.dataset.ex));
}
function openSheet(html) {
  sheet.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><button class="sheet-x" id="sx" aria-label="Close">✕</button>${html}</div>`;
  sheet.hidden = false; $('#sx').onclick = closeSheet; sheet.onclick = e => { if (e.target === sheet) closeSheet(); };
  // drag down to dismiss on phones
  const el = sheet.firstElementChild; let y0 = null, dy = 0;
  el.addEventListener('touchstart', e => { y0 = el.scrollTop <= 0 && innerWidth < 800 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  el.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); el.style.transition = 'none'; el.style.transform = `translateY(${dy}px)`; }, { passive: true });
  el.addEventListener('touchend', () => { if (y0 == null) return; y0 = null; el.style.transition = 'transform .2s'; if (dy > 120) { el.style.transform = 'translateY(100%)'; setTimeout(closeSheet, 180); } else el.style.transform = ''; });
  document.addEventListener('keydown', escClose);
}
const escClose = e => { if (e.key === 'Escape') closeSheet(); };
function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; document.removeEventListener('keydown', escClose); }
function openExercise(id) {
  const e = EX[id], lad = e.path !== 'fin' ? ladderFor(e.path) : [];
  const cur = S.paths[e.path] ? E.currentEx(S, e.path) : null;
  const base = S.paths[e.path]?.baseline?.id;
  const xs = S.ex[id];
  const alts = e.path !== 'fin' ? alternatives(id, S.profile).slice(0, 3) : [];
  const muscles = [...e.primary, ...e.secondary].slice(0, 5);
  openSheet(`<div class="xhead">${demo(id)}<div><p class="eyebrow">${PATHS[e.path]?.pattern || 'Conditioning'}${stepOf(id) ? ` · level ${stepOf(id).n} of ${stepOf(id).of}` : PATHS[e.path] ? ' · alternative' : ''}${e.uni ? ' · per side' : ''}</p><h2 class="xtitle">${esc(e.name)}</h2>
      <p class="mut">${esc(e.desc)}</p>
      <div class="stats">${[[e.type === 'hold' ? `${e.r[0]}–${e.r[1]} s` : `${e.r[0]}–${e.r[1]}`, e.type === 'hold' ? 'hold range' : 'rep range'], [e.tempo || '—', 'tempo'], [xs ? `${xs.target}${unitOf(id)}` : '—', 'your target'], [xs?.best ? `${xs.best}${unitOf(id)}` : '—', 'your best']].map(([v, l]) => `<div><b class="num">${v}</b><span>${l}</span></div>`).join('')}</div></div></div>
    <div class="xcols"><div>
      <h3>How to do it</h3><ol class="steps">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <h3>Coaching cues</h3><ul class="clean">${e.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
      <h3>Common mistakes</h3><ul class="clean x">${e.mistakes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    </div><div>
      ${muscles.length ? `<h3>Muscles worked</h3><div class="muscles">${muscles.map((m, k) => `<figure><img src="assets/muscles/${m}.webp" alt=""><figcaption>${m.replace(/_/g, ' ')}${k < e.primary.length ? '' : ' · support'}</figcaption></figure>`).join('')}</div>` : ''}
      ${lad.length ? `<h3>Mastery pathway</h3><p class="small mut">Move up only after every set hits the top of the range with form rated 4+/5, three sessions running (two if form was perfect with plenty left). A miss or shaky form resets the count, and each new block raises the bar.</p>
        <div class="ladder">${lad.map((l, k) => `<button class="${l === cur ? 'cur' : ''} ${l === base && l !== cur ? 'base' : ''} ${l === id ? 'this' : ''}" data-alt="${l}"><span class="num">${k + 1}</span><span class="grow">${esc(EX[l].name)}</span>${l === cur ? '<em>You</em>' : l === base ? '<em>Start</em>' : ''}</button>`).join('')}</div>` : ''}
      ${alts.length ? `<h3>Alternatives</h3>${alts.map(o => `<button class="altrow" data-alt="${o.id}">${demo(o.id)}<div><b>${esc(EX[o.id].name)}</b><span>${esc(o.why[0].toUpperCase() + o.why.slice(1))}</span></div></button>`).join('')}` : ''}
    </div></div>
    <p class="credit">${CFOS[e.img] ? `3D animation: <a href="https://crossfitos.com/exercises/${CFOS[e.img].id}" target="_blank" rel="noopener">${esc(e.name)}</a> by <a href="https://crossfitos.com" target="_blank" rel="noopener">CrossFitOS</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Steps` : 'Illustration and steps'}: Exercise data by <a href="https://repdb.co" target="_blank" rel="noopener">RepDB (repdb.co)</a>.</p>`);
  sheet.querySelectorAll('[data-alt]').forEach(r => r.onclick = () => openExercise(r.dataset.alt));
}

// ---------------- Progress ----------------
let progTab = 'rank';
function viewProgress(sub = progTab) {
  progTab = ['rank', 'overview', 'compare', 'reports', 'milestones', 'history'].includes(sub) ? sub : 'rank';
  const tn = E.thenNow(S), week = E.weekOf(S);
  const weeks = [1, 2, 3, 4, 5, 6].filter(w => w <= week);
  const reports = weeks.map(w => E.weekReport(S, w));
  const sessTech = S.sessions.map(s => { const t = s.items.map(i => i.tech).filter(Boolean); return t.length ? t.reduce((a, b) => a + b) / t.length : null; });
  const weekReps = reports.map(r => r.paths.reduce((a, p) => a + p.reps, 0));
  const maxReps = Math.max(1, ...weekReps);
  const ups = S.sessions.flatMap(s => s.items).filter(i => i.decision?.kind === 'levelup').length;
  const techAll = sessTech.filter(Boolean);
  const planned = Math.min(6, week) * S.profile.days.length;
  const got = E.MILESTONES.filter(m => S.milestones[m[0]]).length;
  const pbMap = {};
  for (const s of [...(S.pastSessions || []), ...S.sessions]) for (const it of s.items) for (const l of it.log || []) if (l.v != null && (!pbMap[it.id] || l.v > pbMap[it.id].v)) pbMap[it.id] = { id: it.id, v: l.v, date: s.date };
  const order = Object.keys(PATHS);
  const pbs = Object.values(pbMap).filter(p => EX[p.id] && p.v > 0).sort((a, b) => order.indexOf(EX[a.id].path) - order.indexOf(EX[b.id].path) || EX[b.id].lv - EX[a.id].lv);
  const report = (r, open) => `<details class="report" ${open ? 'open' : ''}><summary><span class="num rw">W${r.week}</span><span class="grow"><b>${E.PHASES[r.week - 1].name}</b><span class="small mut">${r.sessions}/${r.planned} sessions${r.week === week ? ' · in progress' : ''}</span></span><span class="pill ${r.consistency >= 1 ? 'good' : r.consistency >= 0.67 || r.week >= week ? '' : 'warn'}">${Math.round(r.consistency * 100)}%</span></summary>
      ${r.paths.length ? `<div class="rtable">${r.paths.map(p => `<div><span>${PATHS[p.path].name}</span><span class="mut">${esc(EX[p.first].name)}${p.first !== p.last ? ' → ' + esc(EX[p.last].name) : ''}</span><span class="num">${p.best}${unitOf(p.last) || ''}</span><span class="mut">form ${p.tech ? p.tech.toFixed(1) : '–'}</span></div>`).join('')}</div>` : ''}
      <div class="prios">${r.priorities.map(p => `<p>${esc(p)}</p>`).join('')}</div>
      <p class="tiny mut">${r.week < week ? `Applied to week ${r.week + 1}: ${S.adjust[r.week + 1]?.volume ? 'one set lighter' : 'volume unchanged'}${S.adjust[r.week + 1]?.techFocus?.length ? ', technique primer on ' + S.adjust[r.week + 1].techFocus.map(p => PATHS[p].name.toLowerCase()).join(', ') : ''}${S.adjust[r.week + 1]?.stall?.length ? ', extra set on ' + S.adjust[r.week + 1].stall.map(p => PATHS[p].name.toLowerCase()).join(', ') : ''}.` : ''}</p></details>`;
  let body = '';
  if (progTab === 'rank') {
    const r = E.rank(S), log = S.rankLog || [];
    const close = r.parts.filter(p => !p.top).sort((a, b) => b.frac - a.frac);
    const spark = log.length >= 2 ? (() => { const W = 600, H = 120, v = log.map(x => x.total + 1), lo = Math.floor(Math.min(...v)), hi = Math.ceil(Math.max(...v)) + 0.001; const x = i => 8 + (W - 16) * i / (v.length - 1), y = t => H - 12 - (H - 24) * (t - lo) / (hi - lo); const pts = v.map((t, i) => `${x(i).toFixed(1)},${y(t).toFixed(1)}`).join(' ');
      return `<svg viewBox="0 0 ${W} ${H}" class="rspark-line" preserveAspectRatio="none"><polygon points="8,${H - 12} ${pts} ${x(v.length - 1)},${H - 12}" fill="color-mix(in srgb, ${r.tier.col} 18%, transparent)"/><polyline points="${pts}" fill="none" stroke="${r.tier.col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg><div class="row" style="justify-content:space-between"><span class="tiny mut">${fmtD(log[0].date)}</span><span class="tiny mut">Level ${Math.floor(v[0])} → ${Math.floor(v[v.length - 1])}</span><span class="tiny mut">${fmtD(log[log.length - 1].date)}</span></div>`; })() : '<p class="small mut">Your level history draws itself after your next two sessions.</p>';
    const nx = r.nextTier, lvlSess = Math.max(1, Math.ceil((1 - r.frac) / E.pace(S)));
    body = `<section class="rhero" style="--tc:${r.tier.col}"><div class="rh-glow"></div>
      <div class="rh-badge">${badge(r.tierIdx, r.level, 190, { shine: true, cls: 'hero' })}</div>
      <div class="rh-info"><p class="rh-k">${r.tier.metal} crest · rank ${r.tierIdx + 1} of ${E.RANKS.length}</p><h2 class="rh-name">${r.tier.name}</h2>
        
        <div class="rh-lvrow"><span class="rh-lv">Level <b class="num">${r.level}</b> of ${r.maxLevel}</span><span class="rh-lv">Level ${r.level + 1} in about <b class="num">${lvlSess}</b> session${lvlSess > 1 ? 's' : ''}</span></div>
        ${rankBar(r.frac, r.tier.col, true)}
        <div class="rh-row"><span><b class="num">${r.level >= r.maxLevel ? 'Max' : Math.round(r.frac * 100) + '%'}</b> ${r.level >= r.maxLevel ? '' : `to level ${r.level + 1}`}</span><span>A good session ≈ <b class="num">+${Math.round(E.pace(S) * 100)}%</b></span></div></div></section>
      ${nx ? `<section class="rnext" style="--tc:${nx.col}"><div class="rn-head"><div class="rn-badge">${badge(r.tierIdx + 1, r.tierIdx + 2, 96, { locked: true })}<span class="rn-lock"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span></div>
        <div class="rn-body"><p class="rn-k">Next rank</p><h3>${nx.name}</h3><p class="rn-when">${pips(r)}<span><b class="num">${r.met}</b> of ${E.RANK_AREAS.length} standards met</span></p></div></div>
        <ul class="reqs">${r.reqs.map(q => `<li class="${q.met ? 'met' : ''}"><span class="rq-ic">${q.met ? '✓' : ''}</span><span class="rq-body"><span class="rq-top"><b>${q.area}</b><span>${esc(EX[q.needId].name)}</span></span>${q.met ? '' : `<span class="tiny">${nextStepText(r, q)}</span>${rankBar(Math.min(1, (q.step - 1 + q.frac) / Math.max(1, q.need - 1)), nx.col)}`}</span></li>`).join('')}</ul></section>
` : ''}
      <div class="sechead" style="margin-top:28px"><h2>All ranks</h2><span class="small mut">${r.tierIdx + 1} of ${E.RANKS.length} reached</span></div>
      <div class="road">${E.RANKS.map((t, k) => `<div class="rstep ${k < r.tierIdx ? 'got' : k === r.tierIdx ? 'cur' : 'lock'}" style="--tc:${t.col}">${badge(k, k + 1, 78, { locked: k > r.tierIdx })}<b>${t.name}</b><span class="tiny">${t.metal}</span><span class="rs-std">${E.RANK_AREAS.map((a, i) => `<i>${a.name}</i>${esc(EX[ladderFor(a.path)[t.std[i] - 1]].name).replace(/\s*\(.*?\)/g, '')}`).join('<br>')}</span></div>`).join('')}</div>
      <div class="sechead" style="margin-top:28px"><h2>Every movement</h2></div>
      <div class="plist mlist">${r.parts.slice().sort((a, b) => (b.top ? -1 : b.frac) - (a.top ? -1 : a.frac)).map(p => p.top ? `<div class="mrow done"><span class="mthumb">${demo(p.id)}</span><span class="mbody"><span class="mtop"><b>${PATHS[p.path].name}</b><span class="pill good">Top step</span></span><span class="tiny mut">${esc(EX[p.id].name)}</span></span></div>` : `<button class="mrow" data-ex="${p.id}"><span class="mthumb">${demo(p.id)}</span><span class="mbody"><span class="mtop"><b>${PATHS[p.path].name}</b><span class="num mpct">${Math.round(p.frac * 100)}%</span></span>${rankBar(p.frac, r.tier.col)}<span class="tiny mut">Step ${p.step} of ${p.of} · next: ${esc(EX[p.next].name)}</span></span></button>`).join('')}</div>
      <div class="sechead" style="margin-top:28px"><h2>Level history</h2></div><div class="panel">${spark}</div>`;
  }
  if (progTab === 'overview') body = `${(() => { const ins = insights(); return ins.length ? `<section class="insights"><h3>What your training says</h3><ul>${ins.map(x => `<li class="in-${x.k}">${x.ex ? `<button class="in-ex" data-ex="${x.ex}">${demo(x.ex)}</button>` : `<span class="in-ic">${ICON[{ up: 'bolt', form: 'list', days: 'clock', rec: 'heart' }[x.k]] || ''}</span>`}<div><p>${x.t}</p>${x.act ? `<button class="chip in-act" data-protect="${x.act}">Protect ${CK_PAIN.find(p => p[0] === x.act)[1].toLowerCase()}</button>` : ''}</div></li>`).join('')}</ul></section>` : ''; })()}<div class="kpis">${[[S.sessions.length, `sessions of ${planned} planned so far`], [ups, 'level-ups earned'], [weekReps.reduce((a, b) => a + b, 0), 'quality reps logged'], [techAll.length ? (techAll.reduce((a, b) => a + b) / techAll.length).toFixed(1) : '–', 'average form, out of 5']].map(([v, l]) => `<div class="kpi"><b class="num">${v}</b><span>${l}</span></div>`).join('')}</div>
    <div class="split even">
      <section class="panel"><h3>Quality reps per week</h3>${!weekReps.some(Boolean) ? '<p class="small mut" style="margin-top:6px">Builds up from your first session.</p>' : ''}<div class="vbars"${!weekReps.some(Boolean) ? ' hidden' : ''}>${reports.map((r, k) => `<div><span class="num">${weekReps[k] || ''}</span><i style="height:${Math.max(3, weekReps[k] / maxReps * 100)}%"></i><em>W${r.week}</em></div>`).join('')}</div></section>
      <section class="panel"><h3>Technique confidence</h3>${techAll.length < 2 ? '<p class="mut small" style="margin-top:6px">The trend appears after two sessions.</p>' : '<div class="fig" id="techfig"></div>'}</section>
    </div>
    <div class="sechead" style="margin-top:28px"><h2>Personal bests</h2></div>
    ${pbs.length ? `<div class="pbs">${pbs.map(p => `<button class="pb" data-ex="${p.id}">${demo(p.id)}<span><b>${esc(EX[p.id].name)}</b><span class="tiny mut">${PATHS[EX[p.id].path]?.name || 'Conditioning'} · ${fmtD(p.date)}</span></span><span class="num">${p.v}<small class="tiny mut">${EX[p.id].type === 'hold' ? ' s' : ''}</small></span></button>`).join('')}</div>` : '<div class="empty">Your best sets show up here after your first session.</div>'}
    <div class="sechead" style="margin-top:28px"><h2>This week's report</h2><a class="small linky" href="#progress/reports">All reports →</a></div>
    <div class="reports">${report(reports[reports.length - 1], true)}</div>`;
  if (progTab === 'compare') body = `
    ${tn.length ? `<div class="tnlist">${tn.map(r => `<div class="tnrow"><div class="tnlabel">${PATHS[r.path].name}</div>
      <div class="tncell"><span>Then</span><b>${esc(EX[r.then.id].name)}</b><em class="num">${r.then.best}${unitOf(r.then.id) || ' reps'}</em></div>
      <div class="tntrack">${r.ladder.map((l, k) => `<i class="${k === r.levelThen ? 'then' : ''} ${k === r.levelNow ? 'now' : ''} ${k > r.levelThen && k < r.levelNow ? 'mid' : ''}"></i>`).join('')}</div>
      <div class="tncell now"><span>Now</span><b>${esc(EX[r.now.id].name)}</b><em class="num">${r.now.best}${unitOf(r.now.id) || ' reps'}</em>${r.levelNow > r.levelThen ? `<small>+${r.levelNow - r.levelThen} level${r.levelNow - r.levelThen > 1 ? 's' : ''}</small>` : r.now.best > r.then.best && r.now.id === r.then.id ? `<small>+${r.now.best - r.then.best}${unitOf(r.now.id) || ' reps'}</small>` : ''}</div></div>`).join('')}</div>` : `<div class="empty">Complete your first session and your calibration results become the "then". Week 6 review sets become the final "now".</div>`}
    ${S.blocks.length ? `<div class="sechead" style="margin-top:28px"><h2>Earlier blocks</h2></div><div class="reports">${S.blocks.map(b => `<details class="report"><summary><span class="num rw">B${b.n}</span><span class="grow"><b>Block ${b.n}</b><span class="small mut">${b.start} to ${b.end} · ${b.sessions} sessions</span></span></summary><div class="rtable">${b.thenNow.map(r => `<div><span>${PATHS[r.path]?.name || r.path}</span><span class="mut">${esc(EX[r.then.id]?.name || '')} → ${esc(EX[r.now.id]?.name || '')}</span><span class="num">${r.now.best}</span><span class="mut">${r.then.best} before</span></div>`).join('')}</div></details>`).join('')}</div>` : ''}`;
  if (progTab === 'reports') body = `<div class="reports">${[...reports].reverse().map(r => report(r, r.week === week)).join('')}</div>`;
  if (progTab === 'milestones') body = `${weekCard()}${medalShelf()}<h3 class="subh">Milestones</h3><p class="small mut tabnote">${got} of ${E.MILESTONES.length} earned</p><div class="miles">${E.MILESTONES.map(([k, n, d]) => `<div class="mile ${S.milestones[k] ? 'got' : ''}"><i>${S.milestones[k] ? '✓' : ''}</i><b>${n}</b><span>${d}</span>${S.milestones[k] ? `<em>${fmtD(S.milestones[k])}</em>` : ''}</div>`).join('')}</div>`;
  if (progTab === 'history') body = S.sessions.length ? `<div class="history">${[...S.sessions].reverse().map((s, k) => `<button class="hrow" data-s="${S.sessions.length - 1 - k}"><span class="num hd">${s.date.slice(8)}<small>${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+s.date.slice(5, 7) - 1]}</small></span><span class="grow"><b>${esc(s.templateName)}</b><span class="small mut">Week ${s.week}, ${s.mode === 'full' ? 'full session' : s.mode === 'time' ? 'short on time' : 'recovery-aware'}${s.minutes ? `, ${s.minutes} min` : ''}</span></span>${s.items.some(i => i.decision?.kind === 'levelup') ? '<span class="pill acc">Level up</span>' : `<span class="pill">${s.items.length} exercises</span>`}</button>`).join('')}</div>` : '<div class="empty">No sessions yet.</div>';
  app.innerHTML = `<div class="wrap wide"><header class="pagehead"><div><p class="eyebrow">My progress · week ${week} of 6</p><h1>${S.sessions.length ? 'What’s changed.' : 'Session one starts it.'}</h1></div></header>
    ${subnav('progress', [['rank', 'Rank'], ['overview', 'Overview'], ['compare', 'Then vs now'], ['reports', 'Reports', reports.length], ['milestones', 'Awards', `${got + H.medalCount(S).total}`], ['history', 'History', S.sessions.length || '']], progTab)}
    <div class="tabbody">${body}</div></div>`;
  app.querySelectorAll('[data-s]').forEach(r => r.onclick = () => openSessionDetail(S.sessions[+r.dataset.s]));
  app.querySelectorAll('.pb[data-ex], .mrow[data-ex], .fast[data-ex], .in-ex[data-ex]').forEach(r => r.onclick = () => openExercise(r.dataset.ex));
  app.querySelectorAll('[data-protect]').forEach(b => b.onclick = () => { const k = b.dataset.protect; S.profile.limits = { ...(S.profile.limits || {}), [k]: true }; save(); toast(`${CK_PAIN.find(p => p[0] === k)[1]} protected. Change it any time in Training setup.`); viewProgress(); });
  const fig = $('#techfig'); const pts = sessTech.map((v, i) => [i, v]).filter(p => p[1] != null);
  if (fig && pts.length >= 2) {
    const draw = () => { const W = fig.clientWidth, H = fig.clientHeight, pad = 24; const x = i => pad + (W - pad * 2) * (i / (sessTech.length - 1 || 1)), y = v => H - pad - (H - pad * 2) * ((v - 1) / 4);
      const line = pts.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
      fig.innerHTML = `<svg viewBox="0 0 ${W} ${H}">${[1, 3, 5].map(v => `<line x1="${pad}" x2="${W - pad}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="2" y="${y(v) + 4}" font-size="12" fill="var(--mut)">${v}</text>`).join('')}<polygon fill="color-mix(in srgb, var(--acc) 14%, transparent)" points="${x(pts[0][0])},${H - pad} ${line} ${x(pts[pts.length - 1][0])},${H - pad}"/><polyline fill="none" stroke="var(--acc)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${line}"/>${pts.map(p => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="4.5" fill="var(--bg)" stroke="var(--acc)" stroke-width="2.5"/>`).join('')}</svg>`; };
    const techRO = new ResizeObserver(draw); techRO.observe(fig);
  }
}
function openSessionDetail(s) {
  openSheet(`<p class="eyebrow">${fmtD(s.date, true)}, week ${s.week}, ${{ full: 'full session', time: 'short on time', recovery: 'recovery' }[s.mode] || s.mode}</p><h2 class="xtitle">${esc(s.templateName)}</h2>
    <div class="history" style="margin-top:14px">${s.items.map(i => `<div class="altrow static">${demo(i.id)}<div><b>${esc(EX[i.id].name)}</b><span>${i.log.map(l => l.v).join(' / ')}${EX[i.id].type === 'hold' ? ' s' : ' reps'}, target ${i.target}, form ${i.tech || '–'}/5</span><span class="dtext">${esc(i.decision?.text || '')}</span></div></div>`).join('')}</div>`);
}

// ---------------- Calendar reminders (.ics) ----------------
async function downloadIcs() {
  const p = S.profile, [hh, mm] = (S.settings.time || '16:30').split(':').map(Number);
  const start = E.today(S._dayOffset || 0), end = new Date(E.parseIso(S.startDate).getTime() + 42 * 864e5);
  const pad = n => String(n).padStart(2, '0');
  const stamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(hh)}${pad(mm)}00`;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Melbourne';
  const now = new Date(), dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  const ev = [];
  for (let d = new Date(start); d < end; d = new Date(d.getTime() + 864e5)) {
    if (!p.days.includes(d.getDay())) continue;
    const e2 = new Date(d); const endMin = hh * 60 + mm + p.minutes;
    ev.push(['BEGIN:VEVENT', `UID:lever-${stamp(d)}-${S.block}@lever`, `DTSTAMP:${dtstamp}`, `DTSTART;TZID=${tz}:${stamp(d)}`, `DTEND;TZID=${tz}:${e2.getFullYear()}${pad(e2.getMonth() + 1)}${pad(e2.getDate())}T${pad(Math.floor(endMin / 60) % 24)}${pad(endMin % 60)}00`,
      `SUMMARY:Lever training (${p.minutes} min)`, 'DESCRIPTION:Open Lever and start today\'s session. Rest day tomorrow.', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Training in 15 minutes', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT'].join('\r\n'));
  }
  if (!ev.length) return toast('No training days left in this block');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lever//Training//EN', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
  const filename = `lever-block-${S.block}.ics`;
  try {
    const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
    if (dl) { await dl.save({ filename, data: new Blob([ics], { type: 'text/calendar' }) }); toast(`Saved ${ev.length} sessions. Open the file to add them to your calendar.`); return; }
  } catch (err) { /* fall through */ }
  try { const u = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); const l = document.createElement('a'); l.href = u; l.download = filename; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); toast(`Downloaded ${ev.length} sessions. Open the file to add them`); }
  catch { toast('Downloads are blocked here. Try Lever in your phone’s browser.'); }
}

// ---------------- rank UI ----------------
// Nine crests, each a different metal and each more elaborate than the last, so the next one is always worth chasing.
let BID = 0;
const BADGE = [
  { shape: 'circle', chev: 0 }, { shape: 'circle', chev: 1 }, { shape: 'shield', chev: 2 },
  { shape: 'shield', wings: 'm' }, { shape: 'hex', wings: 'm', chev: 1 }, { shape: 'hex', wings: 'l' },
  { shape: 'hex', wings: 'l', laurel: true }, { shape: 'star', wings: 'l', laurel: true, crown: true },
  { shape: 'star', wings: 'xl', laurel: true, crown: true, halo: true }
];
const C = [70, 72];
const poly = (n, r, rot = -90, r2) => Array.from({ length: n * (r2 ? 2 : 1) }, (_, k) => { const rr = r2 && k % 2 ? r2 : r, a = (rot + k * 360 / (n * (r2 ? 2 : 1))) * Math.PI / 180; return `${(C[0] + rr * Math.cos(a)).toFixed(1)},${(C[1] + rr * Math.sin(a)).toFixed(1)}`; }).join(' ');
const SHAPES = {
  circle: s => `<circle cx="70" cy="72" r="${42 * s}"/>`,
  shield: s => `<path transform="translate(70 72) scale(${s}) translate(-70 -72)" d="M70 26L108 39V70C108 96 91 113 70 121C49 113 32 96 32 70V39Z"/>`,
  hex: s => `<polygon points="${poly(6, 47 * s)}"/>`,
  star: s => `<polygon points="${poly(8, 50 * s, -90, 41 * s)}" stroke-linejoin="round"/>`
};
const WING = 'M40 56C28 48 16 38 8 23C21 28 33 36 43 46ZM39 69C25 65 11 57 2 44C17 46 30 52 43 60ZM40 82C28 81 15 77 6 67C19 66 30 69 43 74Z';
function badge(k, level, size = 64, { locked = false, shine = false, cls = '' } = {}) {
  const t = E.RANKS[k], b = BADGE[k], m = t.m, id = 'bd' + (++BID);
  const grad = `<linearGradient id="${id}m" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${m[0]}"/><stop offset=".34" stop-color="${m[1]}"/><stop offset=".55" stop-color="${m[3]}"/><stop offset=".8" stop-color="${m[2]}"/><stop offset="1" stop-color="${m[1]}"/></linearGradient>
    <radialGradient id="${id}f" cx="50%" cy="32%" r="75%"><stop offset="0" stop-color="#383a3e"/><stop offset="1" stop-color="#16181c"/></radialGradient>
    <clipPath id="${id}c">${SHAPES[b.shape](1)}</clipPath>
    <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  const ws = { m: 1, l: 1.14, xl: 1.3 }[b.wings];
  const wings = b.wings ? `<g fill="url(#${id}m)" stroke="${m[2]}" stroke-width="1.2" stroke-linejoin="round"><path d="${WING}" transform="translate(43 64) scale(${ws}) translate(-43 -64)"/><path d="${WING}" transform="matrix(-1 0 0 1 140 0) translate(43 64) scale(${ws}) translate(-43 -64)"/></g>` : '';
  const leaves = b.laurel ? (() => { let s = ''; for (const side of [1, -1]) for (let i = 0; i < 6; i++) { const a = (side > 0 ? 100 + i * 17 : 80 - i * 17) * Math.PI / 180, x = C[0] + 54 * Math.cos(a), y = C[1] + 54 * Math.sin(a), r = (a * 180 / Math.PI) + (side > 0 ? 70 : 110); s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="8" ry="3.4" transform="rotate(${r.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`; } return `<g fill="url(#${id}m)" stroke="${m[2]}" stroke-width=".8">${s}</g>`; })() : '';
  const crown = b.crown ? `<g><path d="M52 31L49 13L60 22L70 6L80 22L91 13L88 31Z" fill="url(#${id}m)" stroke="${m[2]}" stroke-width="1.2" stroke-linejoin="round"/><circle cx="49" cy="13" r="2.6" fill="${t.col}"/><circle cx="70" cy="6" r="3.2" fill="#fff"/><circle cx="91" cy="13" r="2.6" fill="${t.col}"/></g>` : '';
  const halo = b.halo ? `<g class="bhalo" style="transform-origin:70px 72px">${Array.from({ length: 16 }, (_, i) => `<path d="M70 72L${(70 + 70 * Math.cos((i * 22.5 - 3) * Math.PI / 180)).toFixed(1)} ${(72 + 70 * Math.sin((i * 22.5 - 3) * Math.PI / 180)).toFixed(1)}L${(70 + 70 * Math.cos((i * 22.5 + 3) * Math.PI / 180)).toFixed(1)} ${(72 + 70 * Math.sin((i * 22.5 + 3) * Math.PI / 180)).toFixed(1)}Z" fill="${t.col}" opacity="${i % 2 ? .18 : .32}"/>`).join('')}</g>` : '';
  const chev = b.chev ? Array.from({ length: b.chev }, (_, i) => `<path d="M62 ${91 + i * 6}L70 ${96 + i * 6}L78 ${91 + i * 6}" fill="none" stroke="url(#${id}m)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`).join('') : '';
  const ny = b.chev ? 81 : 88, fs = b.chev ? (String(level).length > 1 ? 36 : 40) : (String(level).length > 1 ? 42 : 46);
  return `<svg class="bdg t${k}${locked ? ' locked' : ''} ${cls}" viewBox="0 0 140 140" width="${size}" height="${size}" role="img" aria-label="${t.name} crest, level ${level}"><defs>${grad}</defs>
    ${halo}${wings}${leaves}
    <g fill="url(#${id}m)" stroke="${m[2]}" stroke-width="2.4">${SHAPES[b.shape](1)}</g>
    <g fill="none" stroke="${m[0]}" stroke-opacity=".75" stroke-width="1.4">${SHAPES[b.shape](0.93)}</g>
    <g fill="url(#${id}f)" stroke="${m[2]}" stroke-width="1.6">${SHAPES[b.shape](0.76)}</g>
    <g fill="${t.col}" opacity=".16">${SHAPES[b.shape](0.76)}</g>
    <ellipse cx="62" cy="54" rx="22" ry="11" fill="#fff" opacity=".07"/>
    ${chev}${crown}
    <text x="70" y="${ny}" text-anchor="middle" class="blv" font-size="${fs}">${level}</text>
    ${shine ? `<g clip-path="url(#${id}c)"><rect x="-60" y="0" width="40" height="140" fill="url(#${id}s)" transform="skewX(-18)"><animate attributeName="x" values="-80;200;200" keyTimes="0;.45;1" dur="4.5s" repeatCount="indefinite"/></rect></g>` : ''}</svg>`;
}
// Five pips: one per area that already meets the next rank's standard.
function pips(r) {
  const n = E.RANK_AREAS.length, on = r.nextTier ? r.met : n;
  return `<span class="pips" style="--tc:${r.tier.col}" aria-label="${on} of ${n} standards met${r.nextTier ? ` for ${r.nextTier.name}` : ''}">${Array.from({ length: n }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('')}</span>`;
}
function rankBar(frac, col, big = false) {
  const p = Math.round(frac * 100);
  return `<span class="rbar${big ? ' lg' : ''}" style="--tc:${col}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><i class="rfill" style="width:${Math.max(3, p)}%"><b class="rspark"></b></i></span>`;
}
const sessWord = n => `${n} session${n === 1 ? '' : 's'}`;
function rankChip(r) {
  return `<a class="rankchip" href="#progress/rank" style="--tc:${r.tier.col}">
    <span class="rc-badge">${badge(r.tierIdx, r.level, 76, { shine: true })}</span>
    <span class="rc-body">
      <span class="rc-top"><span class="rc-name"><b>${r.tier.name}</b></span><span class="rc-lv"><small>Level</small><b class="num">${r.level}</b></span></span>
      ${rankBar(r.frac, r.tier.col)}
      <span class="rc-foot"><span><b class="num">${Math.round(r.frac * 100)}%</b> to level ${r.level + 1}</span>${r.nextTier ? `<span class="rc-next">${pips(r)}${r.met}/${E.RANK_AREAS.length} for ${r.nextTier.name}</span>` : '<span>Top rank</span>'}</span>
    </span></a>`;
}
// The unmet standards for the next rank, closest first, with exactly what to do next on each.
// what to do next for one rank requirement, in plain words
// What the numbers mean: a few specific, true observations from the training history (none when the data is thin)
// An area flagged in at least 2 of the last 3 check-ins (the check-in answers are kept with each session).
function recurringArea() {
  const last = S.sessions.slice(-3).map(s => s.readiness?.areas || []), n = {};
  last.forEach(a => a.forEach(k => n[k] = (n[k] || 0) + 1));
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < 2) return null;
  recurringArea.k = top[0]; recurringArea.n = top[1]; return top[0];
}
function insights() {
  const out = [], ss = S.sessions; if (!ss.length) return out;
  const unit = id => EX[id].type === 'hold' ? ' s' : EX[id].uni ? ' each side' : ' reps';
  // biggest improvement on one exercise: best set in the first session it appeared vs best set lately
  let best = null;
  const byEx = {}; ss.forEach((s, k) => (s.items || []).forEach(i => { const v = Math.max(0, ...(i.log || []).map(l => l.v || 0)); if (v) (byEx[i.id] = byEx[i.id] || []).push({ k, v }); }));
  for (const [id, arr] of Object.entries(byEx)) { if (arr.length < 2 || !EX[id]) continue; const first = arr[0].v, now = Math.max(...arr.slice(-2).map(x => x.v)), g = (now - first) / first; if (now > first && (!best || g > best.g)) best = { id, first, now, g }; }
  if (best) out.push({ k: 'up', t: `${esc(EX[best.id].name)}: ${best.first} → ${best.now}${unit(best.id)} since you started.` });
  // the area holding the rank back
  const r = E.rank(S), open = r.reqs.filter(q => !q.met).sort((a, b) => b.left - a.left);
  if (open.length && r.nextTier) { const q = open[0], p = r.parts.find(x => x.path === q.path); out.push({ k: 'focus', t: `${q.area} is furthest from ${r.nextTier.name}. ${esc(EX[p.id].name)} is the move to push.`, ex: p.id }); }
  // form trend over the last three sessions against the three before
  const tech = s => { const t = (s.items || []).map(i => i.tech).filter(Boolean); return t.length ? t.reduce((x, y) => x + y, 0) / t.length : null; };
  const recent = ss.slice(-3).map(tech).filter(v => v != null), before = ss.slice(-6, -3).map(tech).filter(v => v != null);
  if (recent.length >= 2) { const a = recent.reduce((x, y) => x + y, 0) / recent.length, b = before.length >= 2 ? before.reduce((x, y) => x + y, 0) / before.length : null;
    out.push({ k: 'form', t: b != null && Math.abs(a - b) >= 0.2 ? `Form averaged ${a.toFixed(1)} over your last ${recent.length} sessions, ${a > b ? 'up' : 'down'} from ${b.toFixed(1)}.` : `Form has averaged ${a.toFixed(1)} out of 5 over your last ${recent.length} sessions.` }); }
  // consistency over the last 14 days
  const day = E.programDay(S), planned = (() => { let n = 0; for (let d = Math.max(0, day - 13); d <= day; d++) { const dt = new Date(E.parseIso(S.startDate).getTime() + d * 864e5); if (S.profile.days.includes(dt.getDay())) n++; } return n; })();
  const did = new Set(ss.filter(s => s.pday != null && s.pday > day - 14).map(s => s.pday)).size;
  if (planned >= 2) out.push({ k: 'days', t: did >= planned ? `Every planned session done in the last two weeks.` : `${did} of ${planned} planned sessions done in the last two weeks.` });
  // recovery: short sleep across recent check-ins, or an area that keeps hurting
  const sl = ss.slice(-4).map(s => s.readiness?.sleep).filter(v => v != null);
  const ra = recurringArea();
  if (ra && !S.profile.limits?.[ra]) out.push({ k: 'rec', act: ra, t: `${CK_PAIN.find(p => p[0] === ra)[1]} came up in ${recurringArea.n} of your last 3 check-ins. Protecting it means Lever picks gentler options for it in every session.` });
  else if (sl.length >= 3) { const av = sl.reduce((x, y) => x + y, 0) / sl.length; if (av < 8) out.push({ k: 'rec', t: `You've averaged ${av % 1 ? av.toFixed(1) : av} hours of sleep before your last ${sl.length} sessions. Eight to ten is what recovery needs at your age, and it's where strength gains come from.` }); }
  return out.slice(0, 4);
}
function nextStepText(r, q) {
  const p = r.parts.find(x => x.path === q.path), e = EX[p.id], u = e.type === 'hold' ? ' s' : e.uni ? ' each side' : ' reps', steps = q.need - q.step;
  const now = p.target < p.hi ? `get to ${p.hi}${u} on every set, then 3 sessions there` : `${3 - p.ready} more session${3 - p.ready === 1 ? '' : 's'} with every set at ${p.hi}${u}`;
  return `${esc(e.name)} now: ${now}. ${steps} step${steps > 1 ? 's' : ''} to go.`;
}
function fastest(r) {
  return r.reqs.filter(q => !q.met).sort((a, b) => a.left - b.left).map(q => {
    const p = r.parts.find(x => x.path === q.path), e = EX[p.id], u = e.type === 'hold' ? 's' : e.uni ? ' each side' : ' reps', steps = q.need - q.step;
    const now = p.target < p.hi ? `${p.target} → ${p.hi}${u} on every set, then 3 sessions there` : `${3 - p.ready} more session${3 - p.ready === 1 ? '' : 's'} with every set at ${p.hi}${u}`;
    return `<button class="fast" data-ex="${q.needId}" style="--tc:${r.nextTier.col}"><span class="fthumb">${demo(q.needId)}</span><span class="fbody"><span class="ftop"><b>${q.area}</b><span class="tiny mut">${steps} step${steps > 1 ? 's' : ''} away</span></span>
      <span class="small">Needs <b>${esc(EX[q.needId].name)}</b>. Now: ${esc(e.name)}, ${now}.</span>${rankBar(Math.min(1, (q.step - 1 + q.frac) / Math.max(1, q.need - 1)), r.nextTier.col)}</span></button>`;
  }).join('');
}
// particles in the rank's colours
function burst(el, n = 22, spread = 1) {
  if (!el || reduceMotion.matches) return;
  const b = document.createElement('span'); b.className = 'burst';
  b.innerHTML = Array.from({ length: n }, (_, k) => `<i style="--a:${(k * 360 / n + Math.random() * 12).toFixed(0)}deg;--d:${((60 + Math.random() * 50) * spread).toFixed(0)}px;--t:${(0.8 + Math.random() * 0.5).toFixed(2)}s"></i>`).join('');
  el.appendChild(b); setTimeout(() => b.remove(), 1500);
}
function fanfare(big) { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => voice.beep(f, i === 3 ? 260 : 110, 0.1), i * 95)); if (big) setTimeout(() => voice.clank(true), 420); }
// Session summary: tween from before to after; each level crossed pops the crest, lights a pip and plays a chime.
function animateRank(root, from, to, tb = 0, ta = 0) {
  return new Promise(done => {
    const q = s => root.querySelector(s);
    const draw = (t, ti) => {
      const lv = Math.floor(t) + 1, tier = E.RANKS[ti];
      root.style.setProperty('--tc', tier.col);
      q('.rs-fill').style.width = `${Math.max(3, (t % 1) * 100)}%`; q('.rs-pct').textContent = Math.round((t % 1) * 100) + '%';
      q('.rs-lv').textContent = lv; q('.rs-sub').textContent = `Level ${lv} → ${lv + 1}`;
      if (q('.rs-badge').dataset.k !== `${ti}-${lv}`) { q('.rs-badge').dataset.k = `${ti}-${lv}`; q('.rs-badge').innerHTML = badge(ti, lv, 96, { shine: true }); q('.rs-name').textContent = tier.name; }
      return lv;
    };
    let last = draw(from, tb);
    if (reduceMotion.matches || to === from) { draw(to, ta); return done(); }
    const D = to < from ? 900 : Math.min(4200, 1100 + (to - from) * 1300), t0 = performance.now() + 500;
    const step = now => {
      const u = Math.max(0, Math.min(1, (now - t0) / D)), lv = draw(from + (to - from) * ease(u), tb);
      if (lv > last) { root.classList.remove('pop'); void root.offsetWidth; root.classList.add('pop'); burst(q('.rs-badge')); fanfare(false); }
      last = lv;
      if (u < 1) requestAnimationFrame(step);
      else { if (ta < tb) draw(to, ta); const d = q('.rs-delta'); if (d && to > from) { d.textContent = `+${Math.round((to - from) * 100)}%`; d.classList.add('on'); } done(); }
    };
    requestAnimationFrame(step);
  });
}
const ease = u => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
// What it took to earn this rank: sessions and quality reps since the previous rank was reached.
function earnedSince(tierIdx) {
  const log = S.rankLog || [], i = log.findIndex(x => x.tier != null && x.tier >= tierIdx - 1), from = i >= 0 ? log[i].date : null;
  const ss = S.sessions.filter(s => !from || s.date >= from);
  const reps = ss.reduce((a, s) => a + s.items.reduce((x, it) => x + (EX[it.id]?.type === 'reps' ? it.log.reduce((y, l) => y + (l.v || 0) * (EX[it.id].uni ? 2 : 1), 0) : 0), 0), 0);
  return { sessions: ss.length, reps, from };
}
function rankUp(tierIdx, level) {
  const t = E.RANKS[tierIdx], prev = E.RANKS[tierIdx - 1], nx = E.RANKS[tierIdx + 1], earned = earnedSince(tierIdx);
  const o = document.createElement('div');
  o.className = 'rankup'; o.style.setProperty('--tc', t.col); o.style.setProperty('--pc', prev.col);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const gather = Array.from({ length: 26 }, (_, i) => `<i style="--a:${(i * 360 / 26).toFixed(0)}deg;--d:${rnd(120, 190).toFixed(0)}px;--w:${rnd(.7, 1.2).toFixed(2)}s;--dl:${rnd(0, .6).toFixed(2)}s"></i>`).join('');
  const shards = Array.from({ length: 12 }, (_, i) => `<i style="--a:${(i * 30 + rnd(-10, 10)).toFixed(0)}deg;--d:${rnd(140, 260).toFixed(0)}px;--r:${rnd(-540, 540).toFixed(0)}deg;--s:${rnd(14, 30).toFixed(0)}px"></i>`).join('');
  const confetti = Array.from({ length: 70 }, () => `<i style="left:${rnd(0, 100).toFixed(1)}%;--x:${rnd(-80, 80).toFixed(0)}px;--r:${rnd(360, 1080).toFixed(0)}deg;--t:${rnd(2.6, 4.6).toFixed(2)}s;--dl:${rnd(0, 1.6).toFixed(2)}s;--c:${[t.col, t.m[0], t.m[3], '#ffffff'][Math.floor(rnd(0, 4))]};width:${rnd(6, 11).toFixed(0)}px;height:${rnd(9, 16).toFixed(0)}px"></i>`).join('');
  o.innerHTML = `<div class="ru-rays"></div><div class="ru-white"></div><div class="ru-confetti">${confetti}</div>
    <div class="ru-in">
      <div class="ru-stage">
        <svg class="ru-ring" viewBox="0 0 200 200"><circle cx="100" cy="100" r="92" class="ru-ring-track"/><circle cx="100" cy="100" r="92" class="ru-ring-fill" pathLength="100"/></svg>
        <span class="ru-gather">${gather}</span><span class="ru-shock"></span><span class="ru-shock s2"></span>
        <span class="ru-old">${badge(tierIdx - 1, level - 1, 220)}</span><span class="ru-shards">${shards}</span>
        <span class="ru-new">${badge(tierIdx, level, 220, { shine: true })}</span>
      </div>
      <p class="ru-k">Rank up</p>
      <h2 class="ru-name" aria-label="${t.name}">${[...t.name].map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('')}</h2>
      <p class="ru-metal">${t.metal} crest · rank ${tierIdx + 1} of ${E.RANKS.length}</p>
      <div class="ru-earned"><span><b class="num">${earned.sessions}</b> sessions</span><span><b class="num">${earned.reps.toLocaleString()}</b> quality reps</span><span><b class="num">${level}</b> level</span></div>
      <div class="ru-path">${E.RANKS.map((r, k) => `<span class="${k < tierIdx ? 'got' : k === tierIdx ? 'now' : ''}">${badge(k, k + 1, 34, { locked: k > tierIdx })}</span>`).join('')}</div>
      ${nx ? `<p class="ru-next">Next: <b>${nx.name}</b>. ${(() => { const rr = E.rank(S); const todo = rr.reqs.filter(q => !q.met).map(q => esc(EX[q.needId].name)); return todo.length ? 'needs ' + todo.join(', ') : 'all standards met'; })()}</p>` : '<p class="ru-next">The top rank. Every standard met.</p>'}
      <div class="ru-actions"><button class="btn lg" id="ru-share">Share</button><button class="btn pri lg" id="ru-ok">Keep climbing</button></div>
    </div>`;
  document.body.appendChild(o);
  const close = () => { o.classList.remove('on'); setTimeout(() => o.remove(), 350); };
  o.querySelector('#ru-ok').onclick = close;
  o.querySelector('#ru-share').onclick = () => shareRank(tierIdx, level, earned);
  if (reduceMotion.matches) { o.classList.add('on', 'boom', 'reveal'); voice.say(`Rank up! ${t.say}. ${L.proud(S.profile.name)}`, true); return; }
  requestAnimationFrame(() => o.classList.add('on'));
  setTimeout(() => { o.classList.add('charge'); voice.charge(1.4); }, 250);                       // beat 1: charge
  setTimeout(() => { o.classList.add('boom'); voice.impact(); burst(o.querySelector('.ru-stage'), 54, 2.6); }, 1700); // beat 2: impact
  setTimeout(() => { o.classList.add('reveal'); voice.say(`Rank up! ${t.say}. ${L.proud(S.profile.name)}`, true); }, 2150); // beat 3+
  setTimeout(() => burst(o.querySelector('.ru-path .now'), 16, 0.6), 3300);
}
// Share card: a 1080×1350 image of the crest and rank, drawn on a canvas with the app's fonts.
async function shareRank(tierIdx, level, earned) {
  const t = E.RANKS[tierIdx], W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  try { await document.fonts.load('800 100px Archivo'); } catch {}
  const bg = g.createRadialGradient(W / 2, 520, 50, W / 2, 520, 900); bg.addColorStop(0, t.col + '88'); bg.addColorStop(0.45, '#202226'); bg.addColorStop(1, '#111317');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.save(); g.translate(W / 2, 520); g.globalAlpha = 0.16; g.fillStyle = t.col;
  for (let i = 0; i < 18; i++) { g.rotate(Math.PI / 9); g.beginPath(); g.moveTo(0, 0); g.lineTo(900, -60); g.lineTo(900, 60); g.closePath(); g.fill(); }
  g.restore();
  const svg = badge(tierIdx, level, 620, {}).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/class="blv"/, `font-family="Arial Narrow, Arial, sans-serif" font-weight="800" fill="#fff" stroke="#0008" stroke-width="3" paint-order="stroke"`);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode().catch(() => {}); g.drawImage(img, W / 2 - 310, 210, 620, 620);
  g.textAlign = 'center'; g.fillStyle = '#fff';
  g.font = '700 44px Archivo, system-ui, sans-serif'; g.fillStyle = t.col; g.fillText(`RANK UP · ${t.metal.toUpperCase()}`, W / 2, 150);
  g.fillStyle = '#fff'; g.font = '800 200px Archivo, system-ui, sans-serif'; g.fillText(t.name, W / 2, 1030);
  g.font = '600 46px Archivo, system-ui, sans-serif'; g.fillStyle = '#c3ccd8';
  g.fillText(`${S.profile.name} · Level ${level} · ${earned.sessions} sessions · ${earned.reps.toLocaleString()} reps`, W / 2, 1110);
  g.font = '800 64px Archivo, system-ui, sans-serif'; g.fillStyle = '#fff'; g.fillText('LEVER', W / 2, 1260);
  g.font = '600 32px Archivo, system-ui, sans-serif'; g.fillStyle = '#8e9bab'; g.fillText(location.host, W / 2, 1305);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  const file = new File([blob], `lever-${t.name.toLowerCase().replace(/\s+/g, '-')}.png`, { type: 'image/png' });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: `${t.name} rank`, text: `Just ranked up to ${t.name} on Lever.` }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); toast('Rank card saved');
}

// What the reminder service needs to write a rank-aware notification.
function rankSnapshot(S) {
  const r = E.rank(S), log = S.rankLog || [], last = S.sessions[S.sessions.length - 1];
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const before = [...log].reverse().find(x => x.date < weekAgo);
  return { level: r.level, pct: Math.round(r.frac * 100), tier: r.tier.name, tierIdx: r.tierIdx, next: r.nextTier?.name || null, met: r.met, of: E.RANK_AREAS.length,
    needs: r.reqs.filter(q => !q.met).sort((a, b) => a.left - b.left).map(q => ({ area: q.area, ex: EX[q.needId].name.replace(/\s*\(.*?\)/g, '') })),
    gain: Math.round(E.pace(S) * 100), lastSession: last?.date || null,
    weekSessions: S.sessions.filter(s => s.date >= weekAgo).length, weekGain: +((r.total - (before ? before.total : (log[0]?.total ?? r.total)))).toFixed(1) };
}

// Coach notes on the next rank: how far today's session moved each missing standard.
function rankNotesHtml(notes, animate = false) {
  if (!notes?.length) return '';
  const nx = E.RANKS.find(r => r.name === notes[0].next), col = nx ? nx.col : '#cfd8e3';
  return `<div class="rnotes" style="--tc:${col}"><p class="rnotes-h"><b>Toward ${esc(notes[0].next)}</b><span class="small">What today did for your missing standards</span></p>${notes.map(n => `<div class="rnote${n.met ? ' met' : ''}"><span class="rn-top"><b>${esc(n.area)}</b><span class="small">${n.met ? 'Standard met ✓' : `${Math.round(n.before * 100)}% → <b class="num">${Math.round(n.after * 100)}%</b>`}</span></span>
    <span class="rbar"><i class="rfill${animate ? ' grow' : ''}" style="width:${Math.max(3, (animate ? n.before : n.after) * 100)}%" data-to="${Math.max(3, n.after * 100)}"><b class="rspark"></b></i></span><span class="tiny">${n.met ? `${esc(EX[n.needId].name)} unlocked.` : n.after > n.before ? `Needs ${esc(EX[n.needId].name)}.` : n.after < n.before - 0.005 ? `Target reset from today's test set, so the next sets finish hard but clean. Needs ${esc(EX[n.needId].name)}.` : `No change today. Needs ${esc(EX[n.needId].name)}: every set at the top of the range moves it.`}</span></div>`).join('')}</div>`;
}

// ---------------- Placement test ----------------
// Area by area, hardest question first. 'No' moves to an easier question; 'Yes' must be proven on camera.
// Renders into `el`; calls onDone({ push, legs, ... } steps, log) when every area is decided.
const AREA_NAME = Object.fromEntries(E.RANK_AREAS.map(a => [a.key, a.name]));
function placementTest(el, onDone, { intro = true } = {}) {
  const T = { a: 0, q: 0, res: {}, log: [], phase: intro ? 'intro' : 'ask', msg: '' };
  const camOk = cameraSupported();
  try { if (localStorage.getItem('lever.skiptest')) { E.PLACEMENT.forEach(ar => T.res[ar.area] = 1); T.phase = 'done'; setTimeout(() => onDone(T.res, T.log)); } } catch {} // automated tests only
  const strip = () => `<div class="pt-strip">${E.PLACEMENT.map((ar, i) => `<span class="${i < T.a ? 'done' : i === T.a && T.phase !== 'done' ? 'cur' : ''}"><b>${AREA_NAME[ar.area]}</b>${i < T.a || T.phase === 'done' ? `<em>${T.res[ar.area] > 1 ? '✓ Proven' : 'Base'}</em>` : ''}</span>`).join('')}</div>`;
  const render = () => {
    if (T.phase === 'intro') {
      el.innerHTML = `<div class="ptest"><h2>Prove your level</h2>
        <p class="mut">Five areas: push, legs, core, back and overhead. Each question gets easier. Answer <b>yes</b> and you prove it on camera, and the rep counter or hold checker has to see it. Answer <b>no</b> and you move to an easier one.</p>
        <div class="pt-rules"><p><b>Honest beats high.</b> A failed proof just moves you to the next question.</p><p><b>Starting rank tops out at Intermediate I.</b> Everything above that is earned in training.</p>${camOk ? '' : '<p class="warn"><b>No camera here.</b> Proofs need the camera, so a yes can\'t count on this device. Open Lever on your phone to take the test, or start from the beginning and retake it later in My Program.</p>'}</div>
        <div class="row"><button class="btn pri lg" id="pt-go">Start the test</button><button class="btn ghost" id="pt-skip">${camOk ? 'Skip for now' : 'Start from the beginning'}</button></div>${camOk ? '<p class="tiny mut">Skipping starts every area at the first step. You can take the test any time from My Program.</p>' : ''}</div>`;
      el.querySelector('#pt-go').onclick = () => { T.phase = 'ask'; render(); };
      el.querySelector('#pt-skip')?.addEventListener('click', () => { E.PLACEMENT.forEach(ar => T.res[ar.area] = 1); T.phase = 'done'; render(); onDone(T.res, T.log); });
      return;
    }
    if (T.phase === 'done') {
      el.innerHTML = `<div class="ptest">${strip()}<h2>Test complete</h2><ul class="pt-sum">${E.PLACEMENT.map(ar => { const l = T.log.find(x => x.area === ar.area && x.passed); return `<li class="${l ? 'ok' : ''}"><span class="pt-ic">${l ? '✓' : '–'}</span><span><b>${AREA_NAME[ar.area]}</b><span class="small mut">${l ? (l.hold ? `Held ${esc(EX[l.ex].name.toLowerCase())} for ${l.got} s` : `${l.got} × ${esc(EX[l.ex].name.toLowerCase())}`) : 'Starting at the first step'}</span></span></li>`; }).join('')}</ul></div>`;
      return;
    }
    const ar = E.PLACEMENT[T.a], qq = ar.qs[T.q];
    el.innerHTML = `<div class="ptest">${strip()}
      <div class="pt-card"><span class="pt-demo">${demo(qq.ex)}</span><div class="pt-q"><span class="pt-k">${AREA_NAME[ar.area]} · question ${T.q + 1} of ${ar.qs.length}</span><h3>${esc(qq.q)}</h3>
        <p class="small mut">${esc(EX[qq.ex].cues?.[0] || '')}</p></div></div>
      ${T.msg ? `<p class="pt-msg">${T.msg}</p>` : ''}
      <div class="pt-btns"><button class="btn" id="pt-no">No</button><button class="btn pri" id="pt-yes" ${camOk ? '' : 'disabled'}>Yes, I'll show it</button></div>
      ${camOk ? '<p class="tiny mut">The camera checks it on this phone. Nothing is recorded or uploaded.</p>' : '<p class="tiny mut">Proofs need a camera. Answer No for now and retake the test from My Program on your phone.</p>'}</div>`;
    el.querySelector('#pt-no').onclick = () => next(false);
    el.querySelector('#pt-yes').onclick = () => prove(qq);
  };
  const decide = step => { const ar = E.PLACEMENT[T.a]; T.res[ar.area] = step; T.a++; T.q = 0; T.msg = ''; if (T.a >= E.PLACEMENT.length) { T.phase = 'done'; render(); onDone(T.res, T.log); } else render(); };
  const next = () => { const ar = E.PLACEMENT[T.a]; if (T.q + 1 < ar.qs.length) { T.q++; render(); } else decide(1); };
  async function prove(qq) {
    voice.unlock();
    const name = EX[qq.ex].name;
    let r = null;
    if (qq.hold) r = await openHold({ exId: qq.ex, name, seconds: qq.hold, beep: voice.beep, say: t => voice.say(t, true) });
    else { const c = await openCounter({ exId: qq.ex, name, target: qq.n, uni: !!qq.uni, beep: voice.beep, say: t => voice.say(L.cue(t), true), strict: true }); if (c) r = { got: qq.uni ? Math.min(c.l ?? c.reps, c.r ?? c.reps) : c.reps, passed: (qq.uni ? Math.min(c.l ?? 0, c.r ?? 0) : c.reps) >= qq.n }; }
    if (!r) return render(); // cancelled — ask again
    const got = qq.hold ? r.seconds : r.got;
    T.log.push({ area: E.PLACEMENT[T.a].area, ex: qq.ex, need: qq.hold || qq.n, got, hold: !!qq.hold, passed: !!r.passed });
    if (r.passed) { fanfare(false); toast(qq.hold ? `Proven: ${name.toLowerCase()} for ${got} s` : `Proven: ${got} × ${name.toLowerCase()}`); decide(qq.step); }
    else { T.msg = `Not this time: ${got}${qq.hold ? ' s' : ''} of ${qq.hold || qq.n}${qq.uni ? ' on each leg' : ''}. Next question.`; next(); }
  }
  render();
}

// ---------------- cloud backup helpers ----------------
function cloudLine() {
  const c = store.cloud, t = c.last || S?.cloudAt;
  if (c.status === 'saving') return 'Backing up…';
  if (c.status === 'offline') return 'Offline. Backs up when you reconnect.';
  if (c.status === 'error') return 'Last backup failed. Retrying.';
  if (!t) return 'Backs up automatically after every change';
  const m = Math.round((Date.now() - t) / 60000);
  return `Backed up ${m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(t).toLocaleDateString()} · saves automatically`;
}
function restoreFlow(code, el) {
  const c = String(code || '').trim();
  if (!c) return toast('Type your backup code first');
  const go = async () => {
    el.innerHTML = '<p class="small mut">Restoring…</p>';
    try { S = E.migrate(await store.cloudRestore(c)); voice.configure(S.settings); toast(`Welcome back, ${S.profile.name}. Progress restored.`); location.hash = '#train'; route(); }
    catch (e) { el.innerHTML = `<p class="small" style="color:var(--warn)">${e.message === 'not-found' ? 'No backup found for that code. Check it and try again.' : e.message === 'bad-code' ? 'That doesn’t look like a backup code (it’s 10 letters and numbers, like ABCDE-12345).' : 'Couldn’t reach the backup service. Check your connection.'}</p>`; }
  };
  if (S && S.sessions?.length) { el.innerHTML = `<div class="callout"><b>Replace this device's progress?</b><p>${S.sessions.length} session${S.sessions.length > 1 ? 's' : ''} on this device will be replaced by the backup.</p><div class="row" style="margin-top:10px"><button class="btn sm pri" id="rs-yes">Replace</button><button class="btn ghost sm" id="rs-no">Cancel</button></div></div>`; $('#rs-yes').onclick = go; $('#rs-no').onclick = () => el.innerHTML = ''; }
  else go();
}

// ---------------- Parent view (read-only) ----------------
// Opened from a link on a parent's phone. Reads a copy of the athlete's progress; never saves or changes anything.
let parentCache = null;
// Developer diagnostics (#diag, not linked from the app): what the camera coach saw in the last few sets.
async function viewDiag() {
  window.scrollTo(0, 0);
  const { readDiag, cameraSupported: camOk } = await import('./camera.js');
  const sets = readDiag(), dbg = (() => { try { return localStorage.getItem('lever.debug') === '1'; } catch { return false; } })();
  const v = x => x == null ? '<span class="mut">–</span>' : esc(String(x));
  const repRows = side => (side?.repsList || []).map(r => `<tr><td>${r.i}</td>${r.seen ? `<td>${v(r.rom)}°</td><td>${r.src === 'seen' ? 'seen' : 'est.'}</td><td${r.timeWhy ? ` title="${esc(r.timeWhy)}"` : ''}>${v(r.lower)}</td><td>${v(r.lift)}</td><td>${r.lr != null ? r.lr + '°' : `<span class="mut" title="${esc(r.lrWhy || '')}">n/a</span>`}</td><td>${v(r.line ?? r.lean)}</td><td>${v(r.sway)}</td><td>${v(r.cover)}</td>` : `<td colspan="8" class="mut">${esc(r.why)}</td>`}</tr>`).join('');
  const sideBlock = (sd, label) => !sd ? '' : `<p class="small">${label}<b>${sd.analysed} of ${sd.reps}</b> reps measured${sd.why ? ` (${esc(sd.why)})` : ''} · range ${v(sd.rom)}° (±${v(sd.romVar)}%) · lowering ${v(sd.lower)} s · lifting ${v(sd.lift)} s · left-right ${v(sd.lr)}° · source ${sd.src === 'seen' ? 'measured from the picture' : sd.src ? '3D estimate' : '–'}</p>
    ${sd.repsList?.length ? `<div class="dtab"><table><tr><th>#</th><th>range</th><th>from</th><th>down s</th><th>up s</th><th>L−R</th><th>line/lean</th><th>sway</th><th>in view</th></tr>${repRows(sd)}</table></div>` : ''}`;
  let vcErr = ''; try { vcErr = localStorage.getItem('lever.vc.err') || ''; } catch {}
  app.innerHTML = `<div class="wrap diag"><p class="eyebrow">Diagnostics</p>${vcErr ? `<p class="small"><b>Last voice-control error:</b> ${esc(vcErr)}</p>` : ''}<h1>Voice control test</h1>
    <div class="panel stack" id="dg-vc"><p class="small">Tap Start, allow the microphone, then say “Lever” a few times at normal volume from where you train. Screenshot this while you do.</p>
      <div class="row"><button class="btn sm pri" id="dg-vc-go">Start</button><button class="btn sm" id="dg-vc-stop">Stop</button></div>
      <pre class="small" id="dg-vc-out" style="white-space:pre-wrap;margin:0"></pre></div>
    <h1>Camera coach</h1>
    <div class="panel stack"><p class="small">Camera ${camOk() ? 'available' : 'not available'} in this browser. Numbers below are from this device's last ${sets.length} camera set${sets.length === 1 ? '' : 's'}; nothing here is sent anywhere.</p>
      <label class="small"><input type="checkbox" id="dg-dbg"${dbg ? ' checked' : ''}> Show live numbers on the camera screen</label>
      <div class="row"><button class="btn sm" id="dg-clear">Clear</button><a class="btn sm" href="#">Back to the app</a></div></div>
    ${sets.length ? sets.map(d => `<div class="panel stack"><p><b>${esc(EX[d.ex]?.name || d.ex)}</b> <span class="small mut">${new Date(d.at).toLocaleString()} · ${d.sec} s</span></p>
      <p class="small">Tracker: ${esc(d.model)} on ${esc(d.delegate || '?')} · ${d.fps} fps · pose ${v(d.ms50)} ms typical, ${v(d.ms95)} ms slow frames · person in view ${d.inView}% · joint confidence ${v(d.vis)} · rotation ${d.rot}° · counted ${v(d.counted)} · analysis ${v(d.eng95)} µs per frame (slowest 5%)</p>
      ${(d.counter || []).map(c => `<p class="small">Counter: ${c.reps} counted · ${c.wrong} rejected as the wrong variation · ${c.offPose} rejected for body position · ${c.partials} half reps · ${c.unseen} counted without a variation check</p>${c.why?.length ? `<p class="small mut">Not counted: ${c.why.slice(0, 12).map(w => esc(w.kind + (w.arm != null ? ` (arm ${w.arm})` : w.value != null ? ` (${w.value})` : w.tilt != null ? ` (body ${w.tilt}°)` : ''))).join(', ')}</p>` : ''}`).join('')}
      ${d.sides.length > 1 ? sideBlock(d.sides[0], 'Left side: ') + sideBlock(d.sides[1], 'Right side: ') : sideBlock(d.sides[0], '')}
      <p class="small">Notes: ${d.notes.length ? d.notes.map((n, i) => `${i === 0 ? '<b>spoken</b> ' : ''}“${esc(NOTES[n.id] || n.id)}” (confidence ${n.conf})`).join(' · ') : 'none (no clear pattern, or too few measured reps)'}</p></div>`).join('')
      : '<div class="panel"><p class="small mut">No camera sets on this device yet. Count a set with the camera, then come back.</p></div>'}</div>`;
  let dvc = null, dvcT = 0, dvcSaid = '';
  const bar = (v, lo, hi, n = 20) => { const k = Math.max(0, Math.min(n, Math.round((v - lo) / (hi - lo) * n))); return '█'.repeat(k) + '░'.repeat(n - k); };
  const show = () => {
    if (!document.getElementById('dg-vc-out')) { clearInterval(dvcT); dvc?.stop(); return; }
    const st = dvc?.stats; if (!st) return;
    $('#dg-vc-out').textContent = [`state: ${st.state}${dvc.detail ? ' (' + dvc.detail + ')' : ''}`, `mic level:  ${bar(st.level, -80, -10)} ${st.level.toFixed(0)} dB`,
      `wake network: ${bar(st.prob, 0, 1)} ${st.prob.toFixed(2)}${st.gated ? ' · quiet' : ''}`, `coach speaking: ${st.speaking ? 'YES (mic ignored)' : 'no'} · blocked ${st.blockedBySpeech}`,
      `command recogniser ready: ${st.modelReady ? 'yes' : 'no'} · audio ${st.sampleRate} Hz`, `network fired ${st.wakes} · woke ${st.verified}`, `last heard: “${st.heard}”`, `answered: “${dvcSaid}”`, ...(st.spots || []).slice(-3).map(x => 'spotted: ' + x)].join('\n');
  };
  $('#dg-vc-go').onclick = () => {
    voice.unlock();
    dvc ||= createVoiceControl({ speaking: voice.speaking, chime: voice.chime, stopSpeech: () => voice.stop(), onState: show, audioSession: voice.setRecording,
      handle: { say: t => { dvcSaid = t; return voice.say(t, true); }, command: c => ({ say: `I heard: ${c.text || 'lever'}` }) } });
    dvc.start(); clearInterval(dvcT); dvcT = setInterval(show, 150);
  };
  $('#dg-vc-stop').onclick = () => { dvc?.stop(); clearInterval(dvcT); show(); };
  $('#dg-dbg').onchange = e => { try { localStorage.setItem('lever.debug', e.target.checked ? '1' : '0'); } catch {} };
  $('#dg-clear').onclick = () => { try { localStorage.removeItem('lever.diag'); } catch {} viewDiag(); };
}
async function viewParent(code) {
  window.scrollTo(0, 0);
  if (parentCache?.code !== code) {
    app.innerHTML = `<div class="wrap pview"><p class="eyebrow">Parent view</p><h1>Loading…</h1></div>`;
    try { const j = await store.watchFetch(code); parentCache = { code, st: E.migrate(j.state), at: j.updatedAt }; }
    catch (e) {
      app.innerHTML = `<div class="wrap pview"><p class="eyebrow">Parent view</p><h1>${e.message === 'not-found' ? 'This link has been turned off.' : 'Can’t load right now.'}</h1>
        <p class="lede">${e.message === 'not-found' ? 'Ask for a new parent link from Lever: My Program, then Parent view.' : 'Check your connection and try again.'}</p>
        <button class="btn pri" id="pv-retry" style="margin-top:20px">Try again</button></div>`;
      $('#pv-retry').onclick = () => { parentCache = null; viewParent(code); };
      return;
    }
  }
  const P = parentCache.st, x = H.parentSummary(P), r = x.r, last = x.last, name = esc(x.name);
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  const when = x.daysSince == null ? 'No sessions yet' : x.daysSince === 0 ? 'Today' : x.daysSince === 1 ? 'Yesterday' : `${x.daysSince} days ago`;
  const formWord = v => v >= 4.5 ? 'Excellent' : v >= 3.8 ? 'Solid' : v >= 3 ? 'Mostly good' : 'Needs attention';
  const nudge = x.daysSince == null ? `${name} hasn't trained yet. The first session sets every target.`
    : x.pains.length ? `${name} flagged pain recently. Worth asking how it feels. If it was sharp, in a joint, or hasn't settled, a physio can check it.`
    : x.daysSince >= 5 ? `It's been ${x.daysSince} days since the last session. A nudge might help.`
    : x.st.doneNow ? `Every planned session is done this week. That's worth a well done.`
    : x.challenges.some(c => c.done) ? `${x.challenges.filter(c => c.done).length} of 3 weekly challenges done so far.` : `On track this week.`;
  app.innerHTML = `<div class="wrap pview">
    <header class="pv-head"><p class="eyebrow">Parent view · read only</p><h1>${name}'s training</h1><p class="small mut">Updated ${ago(parentCache.at)} · <button class="linkbtn" id="pv-ref">Refresh</button></p></header>
    <p class="pv-nudge">${nudge}</p>
    ${rankChip(r).replace('<a class="rankchip" href="#progress/rank"', '<div class="rankchip"').replace(/<\/a>$/, '</div>')}
    ${weekCard({ readOnly: true, st: x.st, ch: x.challenges, medals: x.medals })}
    <div class="pv-kpis"><div><b class="num">${when}</b><span>last session${last ? ` · ${esc(last.templateName)}` : ''}</span></div>
      <div><b class="num">${x.form != null ? x.form.toFixed(1) : '–'}</b><span>form, out of 5 (last 2 weeks)${x.form != null ? ` · ${formWord(x.form)}` : ''}</span></div>
      <div><b class="num">${x.recent.length}</b><span>sessions in the last 2 weeks${x.minutes ? ` · ${x.minutes} min` : ''}</span></div>
      <div><b class="num">${x.sessions}</b><span>sessions in total</span></div></div>
    <h3 class="subh">Pain reports, last 4 weeks</h3>
    <div class="panel">${x.pains.length ? `<ul class="pv-list">${x.pains.map(q => `<li><b>${esc(EX[q.id]?.name || q.id)}</b><span>${fmtD(q.date, true)}</span></li>`).join('')}</ul><p class="tiny mut" style="margin-top:10px">Lever pauses that exercise for a week and swaps in a gentler one.</p>` : `<p class="small">None reported.</p>`}</div>
    <h3 class="subh">Level-ups, last 4 weeks</h3>
    <div class="panel">${x.ups.length ? `<ul class="pv-list">${x.ups.map(q => `<li><b>${esc(EX[q.id]?.name || q.id)}</b><span>${fmtD(q.date, true)}</span></li>`).join('')}</ul>` : `<p class="small mut">None yet. Moving up a level takes three good sessions at the top of the range, so they come every few weeks.</p>`}</div>
    <p class="tiny mut pv-foot">Lever never sets max tests or sets to failure, and anything that hurts gets swapped out. Add this page to your home screen to check in any time.${S ? ' <a href="#program/parent">Back to Lever</a>' : ''}</p>
  </div>`;
  $('#pv-ref').onclick = () => { parentCache = null; viewParent(code); };
}

// ---------------- Program ----------------
// A hub (grouped menu) with sub-screens at #program/<id>. Phones show one at a time with a back link;
// wide screens show the menu beside the open screen.
const ICO = {
  plan: '<path d="M4 6h16M4 12h10M4 18h6"/><circle cx="18" cy="16" r="3"/>',
  paths: '<path d="M5 19V13M10 19V9M15 19V5M20 19v-8"/>',
  week: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  training: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  voice: '<path d="M5 10v4M9 7v10M13 4v16M17 8v8M21 11v2"/>',
  alerts: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
  parent: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.8-3.6 3.2-5.6 6-5.6s5.2 2 6 5.6"/><circle cx="17" cy="10" r="2.4"/><path d="M15.6 14.6c2.5-.4 4.6 1.2 5.4 4.4"/>',
  data: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3 3 7 3s7-1.3 7-3"/>',
  safety: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
};
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const PSUB = {
  plan: { t: 'Six-week plan', d: 'Where you are in the block and how it is adjusting to you' },
  paths: { t: 'Pathways', d: 'Your current level and target in every movement' },
  week: { t: 'Weekly schedule', d: 'Which session falls on which day' },
  training: { t: 'Training setup', d: 'Name, days, session length and anything to protect' },
  voice: { t: 'Voice coach', d: 'What the coach says, and how' },
  alerts: { t: 'Reminders', d: 'Notifications, calendar and installing the app' },
  parent: { t: 'Parent view', d: 'A private, read-only link so a parent can follow along' },
  data: { t: 'Your data', d: 'Where it is saved, backups and starting over' },
  safety: { t: 'Training safely', d: 'How Lever keeps the hard work safe' },
};
let progSub = '';
wideMQ.addEventListener?.('change', () => { if ((location.hash.slice(1) || 'train').startsWith('program') && S) viewProgram(); });

function viewProgram(sub = progSub) {
  progSub = PSUB[sub] ? sub : '';
  const cur = progSub || (wideMQ.matches ? 'plan' : '');
  const week = E.weekOf(S), p = S.profile, adj = S.adjust[week], ph = E.PHASES[week - 1];
  const paths = Object.keys(S.paths), ready = paths.filter(k => S.paths[k].ready).length;
  const adjusted = !!(adj && (adj.volume || adj.techFocus?.length || adj.stall?.length));
  const lim = Object.keys(p.limits || {}).filter(k => p.limits[k]).length;
  const val = {
    plan: `Week ${week} of 6`,
    paths: ready ? `${ready} closing in` : `${paths.length} movements`,
    week: p.days.length > 3 ? `${p.days.length} days` : p.days.map(d => DOW[d]).join(' · '),
    training: `${E.FOCI[E.focusOf(S)].name} · ${p.minutes} min`,
    voice: S.settings.voice ? 'On' : 'Off',
    alerts: S.settings.push ? 'Notifications on' : 'Off',
    parent: S.watchCode ? 'Link on' : 'Off',
    data: S.cloudCode ? 'Cloud backup on' : store.sync.status === 'account' ? 'Account + device' : 'This device only',
    safety: '',
  };
  const row = k => `<a class="prow" href="#program/${k}"${cur === k ? ' aria-current="page"' : ''}><span class="pico">${svg(ICO[k])}</span><span class="pt"><b>${PSUB[k].t}</b>${k === 'plan' && adjusted ? '<span class="pill acc">Adjusted</span>' : ''}</span><span class="pv">${esc(val[k])}</span>${svg('<path d="M9 6l6 6-6 6"/>').replace('<svg', '<svg class="chev"')}</a>`;
  const group = (h, ks) => `<div class="pgrp"><h4>${h}</h4><div class="plist">${ks.map(row).join('')}</div></div>`;
  const nav = `<header class="phub"><p class="eyebrow">My program</p><h1>${esc(p.name)}'s six weeks</h1></header>
    <a class="pweek" href="#program/plan"><div class="row" style="justify-content:space-between"><span class="small">Block ${S.block} · week ${week} of 6</span><span class="pill">${p.days.length}× a week · ${p.minutes} min</span></div>
      <b>${ph.name}</b><div class="wbar">${E.PHASES.map(x => `<i class="${x.w < week ? 'done' : x.w === week ? 'cur' : ''}"></i>`).join('')}</div></a>
    ${group('Program', ['plan', 'paths', 'week'])}${group('Settings', ['training', 'voice', 'alerts', 'parent', 'data'])}${group('About', ['safety'])}`;
  app.innerHTML = `<div class="wrap wide"><div class="prog${progSub ? ' in' : ''}"><nav class="pnav" aria-label="My program">${nav}</nav>
    <section class="pdetail">${cur ? `<a class="pback" href="#program">${svg('<path d="M15 6l-6 6 6 6"/>')}My program</a><header class="dhead"><h2>${PSUB[cur].t}</h2></header>${progScreen(cur, { week, adj })}` : ''}</section></div></div>`;
  if (cur) progBind(cur);
}

function progScreen(k, { week, adj }) {
  const p = S.profile;
  if (k === 'plan') return `${adj && (adj.volume || adj.techFocus?.length || adj.stall?.length) ? `<div class="callout" style="margin-top:0"><b>This week's adjustments, from your week ${week - 1} report</b><p>${adj.volume ? 'One set lighter across the board. ' : ''}${adj.techFocus?.length ? 'Technique primer sets on ' + adj.techFocus.map(x => PATHS[x].name.toLowerCase()).join(', ') + '. ' : ''}${adj.stall?.length ? 'One extra set on ' + adj.stall.map(x => PATHS[x].name.toLowerCase()).join(', ') + '.' : ''}</p></div>` : ''}
    ${week === 6 && !E.blockDone(S) ? `<div class="callout quiet" style="margin-top:0"><b>Final week</b><p>Finish your review sets this week. Once your week 6 sessions are done, Train offers block ${S.block + 1}, starting from your new levels.</p></div>` : ''}
    <ol class="phlist">${E.PHASES.map(ph => `<li class="${ph.w < week ? 'past' : ph.w === week ? 'cur' : ''}"><span class="num">${ph.w}</span><div><b>${ph.name}</b>${ph.w === week ? ' <span class="pill acc">This week</span>' : ph.w < week ? ' <span class="pill">Done</span>' : ''}<p>${ph.note}</p></div></li>`).join('')}</ol>
    <p class="small mut" style="margin-top:16px">Phases set the volume; your performance sets the difficulty. Block ${S.block} focus: <b>${E.FOCI[E.focusOf(S)].name}</b>${S.block > 1 ? ` · the bar to level up is ${Math.min(S.block - 1, 3) * 2} reps higher than block 1` : ''}.</p>
    ${S.blocks.length ? `<div class="callout quiet"><b>Past blocks</b><p>${S.blocks.map(b => `Block ${b.n}: ${b.start} to ${b.end}, ${b.sessions} sessions`).join(' · ')}</p></div>` : ''}`;
  if (k === 'paths') return `<div class="paths">${Object.keys(S.paths).map(path => { const id = E.currentEx(S, path), lad = ladderFor(path), i = lad.indexOf(id); return `<button class="pathcard" data-ex="${id}">${demo(id)}<div class="pbody"><span class="ppath">${PATHS[path].name}</span><b>${esc(EX[id].name)}</b><div class="lad">${lad.map((l, n) => `<i class="${n < i ? 'done' : n === i ? 'cur' : ''}"></i>`).join('')}</div><span class="small mut">Level ${i + 1} of ${lad.length} · target ${tgt(id, S.ex[id].target)}${S.paths[path].ready ? ` · ${S.paths[path].ready} of 3 toward next level` : ''}${p.override?.[path] ? ' · your swap' : ''}</span></div></button>`; }).join('')}</div>`;
  if (k === 'week') { const tpls = E.templates(p); return `<div class="tpls">${tpls.map((t, n) => `<div class="tpl"><span class="kicker">${p.days[n] != null ? DOW[p.days[n]] : 'Extra'}</span><b>${t.name}</b><ul>${t.slots.map(([pa, role]) => `<li><span>${PATHS[pa].name}</span><em>${role === 'main' ? 'main' : role === 'sec' ? 'secondary' : 'accessory'}</em></li>`).join('')}<li><span>Finisher</span><em>EMOM</em></li></ul></div>`).join('')}</div><p class="small mut" style="margin-top:14px">Sessions rotate in this order. Change your days in <a href="#program/training">Training setup</a>.</p>`; }
  if (k === 'training') return `<div class="panel stack"><div class="field">Appearance ${chipGroup('theme', [['dark', 'Dark'], ['light', 'Light'], ['system', 'Match phone']], S.settings.theme || 'dark')}</div></div>
    <div class="panel stack" style="margin-top:16px">
      <label class="field">Name <input type="text" id="s-name" value="${esc(p.name)}" maxlength="30"></label>
      <div class="field">Training days ${chipGroup('days', [1, 2, 3, 4, 5, 6, 0].map(d => [d, DOW[d]]), Object.fromEntries(p.days.map(d => [d, true])), true)}<span class="tiny mut">Pick 2 to 4.</span></div>
      <div class="field">Session length ${chipGroup('minutes', [[30, '30 min'], [45, '45 min'], [60, '60 min']], p.minutes)}</div></div>
    <div class="panel stack" style="margin-top:16px"><div class="field">Block focus ${chipGroup('focus', Object.entries(E.FOCI).map(([k, f]) => [k, f.name]), E.focusOf(S))}<span class="tiny mut">${esc(E.FOCI[E.focusOf(S)].note)} Focus movements can also earn trial sets sooner. You can change it any time; it's best set at the start of a block.</span>${(() => { const sg = E.suggestFocus(S); return sg && sg.focus !== E.focusOf(S) ? `<span class="tiny" style="color:var(--acc);font-weight:700">Suggested: ${E.FOCI[sg.focus].name}, which targets ${sg.areas.join(' and ').toLowerCase()} for ${esc(sg.next)}.</span>` : ''; })()}</div></div>
    <div class="panel stack" style="margin-top:16px"><div><b>Placement test</b><p class="small mut" style="margin-top:4px">Got stronger outside Lever, or skipped the test? Prove it on camera. It can only raise your levels, never lower them, and starting levels top out at Intermediate I.</p></div><button class="btn sm" id="s-retest" style="justify-self:start">Retake placement test</button></div>
    <div class="panel stack" style="margin-top:16px"><div class="field">Protect these areas ${chipGroup('limits', [['wrists', 'Wrists'], ['shoulders', 'Shoulders'], ['knees', 'Knees'], ['back', 'Lower back']], p.limits, true)}<span class="tiny mut">Lever picks gentler options for anything ticked.</span></div>
      ${Object.keys(p.override || {}).length ? `<div class="field">Permanent swaps <div class="chips">${Object.entries(p.override).map(([pa, id]) => `<button class="chip" data-unswap="${pa}">${esc(EX[id].name)} ✕</button>`).join('')}</div></div>` : ''}</div>`;
  if (k === 'voice') return `<div class="panel"><div class="srow"><div><b>Spoken coaching</b><p class="small mut">Exercise intros, rest countdowns, encouragement</p></div><button class="tog" role="switch" id="s-voice" aria-checked="${!!S.settings.voice}" aria-label="Spoken coaching"></button></div>
      <div class="srow"><div><b>Timer beeps</b><p class="small mut">Last seconds of rests and holds</p></div><button class="tog" role="switch" id="s-sounds" aria-checked="${!!S.settings.sounds}" aria-label="Timer beeps"></button></div>
      <div class="srow"><div><b>Hands-free voice control</b><p class="small mut">During workouts, say “Lever”, then a command: “what’s next?”, “add thirty seconds”, “log twelve”. Listening happens on this phone; nothing is recorded or sent. Downloads about 35 MB the first time.</p><p class="small vc-dl" id="s-hands-st">${S.settings.handsFree ? vcReadyLine() : ''}</p></div><button class="tog" role="switch" id="s-hands" aria-checked="${!!S.settings.handsFree}" aria-label="Hands-free voice control"></button></div></div>
    <div class="panel stack" style="margin-top:16px"><div class="field">Coach voice ${chipGroup('coach', Object.entries(voice.COACHES).map(([c, l]) => [c, l.split(' —')[0]]), S.settings.coach || 'coach')}</div>
      ${S.settings.coach === 'device' && voice.voices().length ? `<label class="field">Device voice <select id="s-vn"><option value="">Best available</option>${voice.voices().map(v => `<option ${S.settings.voiceName === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : ''}
      <label class="field">Speaking speed <input type="range" id="s-rate" min="0.8" max="1.3" step="0.05" value="${S.settings.rate}"></label>
      <button class="btn sm pri" id="s-test" style="justify-self:start">Test voice</button>
      <p class="small mut">Using ${voice.engineName()}. The coach speaks at the start of each exercise, between sets, in the last 10 seconds of rest, at hold checkpoints and at the end, never constantly.</p></div>`;
  if (k === 'alerts') return `<div class="panel stack"><label class="field">Usual training time <input type="time" id="s-time" value="${esc(S.settings.time || '16:30')}"></label><span class="tiny mut">Used by notifications and calendar alerts.</span></div>
    <h3 class="subh">Notifications &amp; app</h3><div class="panel stack" id="pwa-panel"></div>
    <h3 class="subh">Calendar</h3><div class="panel stack"><p class="small mut">Adds your training days to your phone's calendar for the rest of this block, with an alert 15 minutes before.</p><button class="btn sm pri" id="s-ics" style="justify-self:start">Add to my calendar</button></div>`;
  if (k === 'parent') {
    if (!store.cloudAvailable()) return `<div class="callout" style="margin-top:0"><b>Parent view works in the online app</b><p>Open the Lever web app (or the installed app) to make a parent link.</p></div>`;
    const url = S.watchCode ? `${location.origin}${location.pathname}#parent/${S.watchCode}` : '';
    return `<div class="pview-what panel"><p>A parent opens the link on their own phone and sees how training is going. They can't change anything.</p>
        <ul class="ticks"><li>Rank, level and week streak</li><li>This week's sessions and challenges</li><li>Form ratings and level-ups</li><li>Any pain flagged after a set, so it can be checked</li></ul></div>
      ${S.watchCode ? `<div class="panel stack"><div class="codebox"><span class="tiny mut">Parent link</span><b class="plink" id="plink">${esc(url.replace(/^https?:\/\//, ''))}</b><span class="tiny mut">Send it to a parent. Anyone with the link can see this progress, so keep it in the family.</span></div>
        <div class="row"><button class="btn sm pri" id="pl-share">Share link</button><button class="btn sm" id="pl-copy">Copy</button><a class="btn sm" href="#parent/${esc(S.watchCode)}">Preview</a><button class="btn ghost sm" id="pl-off">Turn off</button></div></div>`
      : `<div class="panel stack"><p class="small mut">${S.cloudCode ? 'The link reads your cloud backup, which is already on.' : 'The link reads your cloud backup, so this also turns cloud backup on.'}</p><button class="btn pri" id="pl-on" style="justify-self:start">Create parent link</button></div>`}`;
  }
  if (k === 'data') {
    const cl = store.cloudAvailable();
    return `${cl ? `<div class="panel stack" id="cloudpanel">${S.cloudCode ? `<div class="srow" style="padding-top:0"><div><b>Cloud backup is on</b><p class="small mut" id="cloudstat">${cloudLine()}</p></div><span class="pill good">On</span></div>
        <div class="codebox"><span class="tiny mut">Your backup code</span><b class="num" id="ccode">${esc(S.cloudCode)}</b><span class="tiny mut">Write it down or screenshot it. Enter it on any phone or computer to carry on where you left off.</span></div>
        <div class="row"><button class="btn sm" id="c-copy">Copy code</button><button class="btn sm" id="c-now">Back up now</button><button class="btn ghost sm" id="c-off">Turn off</button></div><div id="c-offc"></div>`
      : `<div><b>Cloud backup</b><p class="small mut" style="margin-top:4px">Right now everything lives only on this device. Turn on cloud backup and every session is saved online automatically, so a lost or reset phone doesn't lose six weeks of training. You also get a code to use Lever on another device.</p></div>
        <button class="btn sm pri" id="c-on" style="justify-self:start">Turn on cloud backup</button>`}</div>
      <h3 class="subh">Use a backup code</h3><div class="panel stack"><p class="small mut">Bring progress over from another device. This replaces what's on this device.</p>
        <div class="row"><input type="text" id="c-code" placeholder="ABCDE-12345" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="11" style="flex:1;min-width:160px"><button class="btn sm" id="c-get">Restore</button></div><div id="c-getc"></div></div>` : ''}
    <h3 class="subh">${cl ? 'Manual backup' : 'Backup'}</h3><div class="panel stack"><p class="small" id="sync">${store.sync.status === 'account' ? 'Saved to your Claude account and this device.' : 'Saved on this device.'} Copy a backup any time.</p>
      <div class="chips"><button class="btn sm" id="s-copy">Copy backup</button><button class="btn sm" id="s-imp">Restore from backup</button></div>
      <div id="imp" hidden class="stack"><textarea id="imp-t" placeholder="Paste a Lever backup here"></textarea><button class="btn sm pri" id="imp-go">Restore</button></div></div>
    ${S.reportsSent ? `<h3 class="subh">Count reports</h3><div class="panel stack"><p class="small">${S.reportsSent} wrong-count report${S.reportsSent === 1 ? '' : 's'} sent from the camera screen.</p><p class="small mut">Report code: <b class="num">${esc(S.cloudCode || S.reportCode || '')}</b>. Share it with whoever tunes the app so they can find these sets.</p></div>` : ''}
    <h3 class="subh">Danger zone</h3><div class="panel stack"><p class="small mut">Deletes every session and starts the six weeks again from onboarding.${S.cloudCode ? ' Your cloud copy is kept, so you can restore it with your code.' : ''}</p><button class="btn sm" id="s-reset" style="color:var(--bad,#ff7a66);justify-self:start">Reset program</button><div id="reset-c"></div></div>`;
  }
  if (k === 'safety') return `<div class="callout" style="margin-top:0"><b>Training safely at ${p.age}</b><p>Strength training is safe and effective for teens when technique comes first and difficulty climbs gradually. Lever never prescribes sets to failure or max tests, spaces hard sessions with rest days, and swaps out anything that hurts.</p></div>
    <div class="callout quiet"><b>When to stop</b><p>Sharp pain, joint pain, or pain that lingers: stop, tell a parent, and see a physio or doctor. Use the "Something hurt" button after any set and Lever will swap that movement out.</p></div>
    <p class="credit">Illustrations and exercise data: <a href="https://repdb.co" target="_blank" rel="noopener">Exercise data by RepDB (repdb.co)</a>, free tier, used in-app with attribution. 3D exercise animations by <a href="https://crossfitos.com/exercises" target="_blank" rel="noopener">CrossFitOS</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> (3D anatomy: Z-Anatomy, CC BY-SA 4.0, based on BodyParts3D, CC BY 4.0; body: MakeHuman, CC0).</p>`;
  return '';
}

function progBind(k) {
  const p = S.profile, re = () => viewProgram();
  app.querySelectorAll('.pathcard[data-ex]').forEach(r => r.onclick = () => openExercise(r.dataset.ex));
  app.querySelectorAll('.pdetail [data-group]').forEach(g => g.onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const gk = g.dataset.group, v = b.dataset.v;
    if (gk === 'days') { const d = +v; const nd = p.days.includes(d) ? p.days.filter(x => x !== d) : [...p.days, d].sort(); if (nd.length < 2 || nd.length > 4) return toast('Keep 2 to 4 training days'); p.days = nd; }
    if (gk === 'minutes') p.minutes = +v;
    if (gk === 'focus') p.focus = v;
    if (gk === 'limits') p.limits[v] = !p.limits[v];
    if (gk === 'coach') { S.settings.coach = v; voice.configure(S.settings); }
    if (gk === 'theme') { S.settings.theme = v; applyTheme(); }
    save(); pwa.syncPush(S).catch(() => {}); re();
  });
  app.querySelectorAll('[data-unswap]').forEach(b => b.onclick = () => { delete p.override[b.dataset.unswap]; save(); re(); });
  const on = (sel, ev, fn) => { const el = $(sel); if (el) el[ev] = fn; };
  on('#s-name', 'onchange', e => { p.name = e.target.value.trim() || 'Hamza'; save(); re(); });
  on('#s-voice', 'onclick', () => { S.settings.voice = !S.settings.voice; voice.configure(S.settings); save(); re(); });
  on('#s-sounds', 'onclick', () => { S.settings.sounds = !S.settings.sounds; voice.configure(S.settings); save(); re(); });
  on('#s-hands', 'onclick', async () => {
    S.settings.handsFree = !S.settings.handsFree; save(); re();
    if (!S.settings.handsFree) return vc?.stop();
    // ask for the microphone now (from this tap), and fetch the voice files so the first workout is ready
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach(t => t.stop()); toast('Voice control is on. Say “Lever” during a workout.'); }
    catch { toast('Allow the microphone for Lever to use voice control'); }
    prepVC();
  });
  if (S.settings.handsFree && !vcReady()) prepVC();
  on('#s-test', 'onclick', () => { voice.unlock(); voice.beep(); voice.say(`${L.greet(p.name)} ${L.line('hello')} ${L.intro({ id: 'decline_pu', sets: 3, target: 10 })}`, true); });
  $('#s-vn')?.addEventListener('change', e => { S.settings.voiceName = e.target.value; voice.configure(S.settings); save(); });
  on('#s-rate', 'onchange', e => { S.settings.rate = +e.target.value; voice.configure(S.settings); save(); });
  on('#s-time', 'onchange', e => { S.settings.time = e.target.value; save(); pwa.syncPush(S).catch(() => {}); });
  if (k === 'alerts') pwa.renderPanel($('#pwa-panel'), S, { save, toast, rerender: re, openSheet });
  on('#s-ics', 'onclick', () => downloadIcs());
  on('#s-retest', 'onclick', () => {
    openSheet('<div id="pt2"></div>');
    placementTest($('#pt2'), res => {
      const before = E.rank(S), st = E.placeSteps(res), up = [];
      for (const a of E.RANK_AREAS) { const ps = S.paths[a.path], lad = ladderFor(a.path), i = st[a.key] - 1; if (ps && i > ps.idx) { ps.idx = i; ps.ready = 0; E.ensureEx(S, lad[i]); up.push(a.name); } }
      save(); pwa.syncPush(S).catch(() => {});
      const after = E.rank(S);
      $('#pt2').insertAdjacentHTML('beforeend', `<p class="pt-msg" style="margin-top:14px">${up.length ? `Raised: ${up.join(', ')}.` : 'No change: you were already at or above what you proved.'}</p><button class="btn pri" id="pt2-ok">Done</button>`);
      $('#pt2-ok').onclick = () => { closeSheet(); re(); if (after.tierIdx > before.tierIdx) rankUp(after.tierIdx, after.level); };
    });
  });
  on('#s-copy', 'onclick', async () => { try { await navigator.clipboard.writeText(JSON.stringify(S)); toast('Backup code copied. Keep it somewhere safe.'); } catch { $('#imp').hidden = false; $('#imp-t').value = JSON.stringify(S); $('#imp-t').select(); toast('Select all and copy the text below'); } });
  on('#s-imp', 'onclick', () => { $('#imp').hidden = !$('#imp').hidden; });
  on('#imp-go', 'onclick', () => { try { const n = JSON.parse($('#imp-t').value); if (!n.v || !n.profile) throw 0; S = n; save(); toast('Backup restored'); route(); } catch { toast('That does not look like a Lever backup'); } });
  on('#c-on', 'onclick', async e => { e.target.disabled = true; e.target.textContent = 'Turning on…'; try { await store.cloudEnable(); toast('Cloud backup is on. Save your code.'); } catch { toast('Couldn’t reach the backup service. Check your connection.'); } re(); });
  on('#c-copy', 'onclick', async () => { try { await navigator.clipboard.writeText(S.cloudCode); toast('Code copied'); } catch { toast('Couldn’t copy. Write the code down instead.'); } });
  on('#c-now', 'onclick', async () => { await store.cloudPush(true); toast(store.cloud.status === 'on' ? 'Backed up' : 'Backup failed. Retries when you’re online.'); });
  on('#c-off', 'onclick', () => { $('#c-offc').innerHTML = `<div class="callout"><b>Turn off cloud backup?</b><p>This device keeps everything. You can keep the online copy (restore later with the code) or delete it.</p><div class="row" style="margin-top:10px"><button class="btn sm" id="co-keep">Turn off, keep copy</button><button class="btn sm" id="co-del" style="color:var(--warn)">Turn off and delete copy</button><button class="btn ghost sm" id="co-no">Cancel</button></div></div>`;
    $('#co-no').onclick = () => $('#c-offc').innerHTML = ''; $('#co-keep').onclick = async () => { await store.cloudDisable(false); toast('Cloud backup off'); re(); }; $('#co-del').onclick = async () => { await store.cloudDisable(true); toast('Cloud backup off and online copy deleted'); re(); }; });
  on('#pl-on', 'onclick', async e => { e.target.disabled = true; e.target.textContent = 'Creating…'; try { if (!S.cloudCode) await store.cloudEnable(); else await store.cloudPush(true); await store.watchCreate(); toast('Parent link ready'); } catch { toast('Couldn’t reach the server. Check your connection and try again.'); } re(); });
  const plUrl = () => `${location.origin}${location.pathname}#parent/${S.watchCode}`;
  on('#pl-share', 'onclick', async () => { const d = { title: `${p.name}'s training`, text: `Follow ${p.name}'s training in Lever (read-only):`, url: plUrl() }; try { if (navigator.share) await navigator.share(d); else { await navigator.clipboard.writeText(d.url); toast('Link copied'); } } catch {} });
  on('#pl-copy', 'onclick', async () => { try { await navigator.clipboard.writeText(plUrl()); toast('Link copied'); } catch { toast('Copy failed. Press and hold the link to copy it.'); } });
  on('#pl-off', 'onclick', async () => { await store.watchRevoke(); toast('Parent link turned off. The old link no longer works.'); re(); });
  on('#c-get', 'onclick', () => restoreFlow($('#c-code').value, $('#c-getc')));
  on('#s-reset', 'onclick', () => { $('#reset-c').innerHTML = `<div class="callout"><b>Delete all sessions and start over?</b><p>This can't be undone.</p><div class="row" style="margin-top:10px"><button class="btn sm" id="rc-no">Cancel</button><button class="btn sm pri" id="rc-yes">Yes, reset</button></div></div>`; $('#rc-no').onclick = () => $('#reset-c').innerHTML = ''; $('#rc-yes').onclick = () => { store.reset(); S = null; location.hash = ''; route(); }; });
}

store.sync.listeners.add(() => { const cs = $('#cloudstat'); if (cs) cs.textContent = cloudLine(); const el = $('#sync'); if (el) el.textContent = store.sync.status === 'account' ? 'Saved to your Claude account and this device.' : 'Saved on this device.'; });

// test hooks (time travel for QA)
window.__lever = { voiceControl: () => voiceControl(), voiceCommand: c => voiceCommand(c), rankUp: (...a) => rankUp(...a), badge: (...a) => badge(...a), voice, get state() { return S; }, setDayOffset(n) { S._dayOffset = n; save(); route(); }, E };
pwa.register();
pwa.setRankSnapshot(rankSnapshot);
setTimeout(() => { if (S) pwa.syncPush(S).catch(() => {}); }, 4000); // keep the reminder service's rank snapshot fresh
boot();
