import { EX, PATHS, COOLDOWN, mobilityFor, ladderFor, alternatives, imgSrc } from './exercises.js';
import { REPDB } from './repdb-data.js';
import * as E from './engine.js';
import * as store from './store.js';
import * as voice from './voice.js';
import * as L from './lines.js';
import { cameraSupported, canCount } from './camera.js';
import * as pwa from './pwa.js';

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

function demo(imgOrEx, opts = {}) {
  const img = EX[imgOrEx] ? EX[imgOrEx].img : imgOrEx;
  const frames = REPDB[img]?.frames || ['main'];
  const tempo = EX[imgOrEx]?.tempo;
  const cyc = tempo ? 4.6 : 3.2;
  const a = frames.includes('start') ? 'start' : 'main';
  const pk = frames.includes('peak') ? `<img class="pk" src="${imgSrc(img, 'peak')}" alt="" loading="lazy">` : '';
  return `<div class="demo" style="--cyc:${cyc}s"><img src="${imgSrc(img, a)}" alt="${esc(opts.alt || (EX[imgOrEx]?.name || img) + ' demonstration')}" loading="lazy">${pk}${opts.tag ? `<span class="tag">${esc(opts.tag)}</span>` : ''}</div>`;
}

// ---------------- boot & routing ----------------
async function boot() {
  S = store.load();
  if (S && !S.v) S = null;
  if (S) E.migrate(S);
  voice.init();
  if (S) voice.configure(S.settings);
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
const ob = { name: 'Hamza', age: 14, exp: 'intermediate', cap: { pushups: 28, pike: 'some', legs: 'bulgarian', hollow: 25, crow: false }, days: [1, 3, 5], minutes: 45, limits: {} };
function chipGroup(name, opts, val, multi = false) {
  return `<div class="chips" data-group="${name}">${opts.map(([v, l]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${multi ? !!val[v] : String(val) === String(v)}">${l}</button>`).join('')}</div>`;
}
function onboarding(step) {
  const steps = [
    () => `<p class="eyebrow">Lever · six weeks of bodyweight training</p>
      <h1 style="margin:10px 0 14px">Hamza, train like you have a coach in your pocket.</h1>
      <p class="mut">No equipment — just the floor, a wall and a sturdy chair. Lever places you at the right level, coaches every set out loud, and moves you up only when your numbers and your form say you're ready.</p>
      <div class="grid" style="margin:24px 0;grid-template-columns:repeat(3,minmax(0,1fr))">${['archer-push-ups', 'pistol-squat', 'crow-pose'].map(i => demo(i)).join('')}</div>
      <div class="stack small"><p><b>The brain</b> — progression rules driven by your reps, effort, form and recovery.</p><p><b>The coach</b> — demos, timers, rest, spoken cues, smart session modes.</p><p><b>The record</b> — weekly reports, Then vs Now, milestones you actually earn.</p></div>`,
    () => `<p class="eyebrow">Step 1 of 5</p><h2 style="margin:8px 0 18px">About you</h2>
      <div class="stack"><label class="field">First name <input type="text" id="o-name" value="${esc(ob.name)}" autocomplete="given-name" maxlength="30"></label>
      <label class="field">Age <input type="number" id="o-age" value="${ob.age}" min="10" max="80" inputmode="numeric"></label>
      <div class="field">Calisthenics experience ${chipGroup('exp', [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']], ob.exp)}</div></div>`,
    () => `<p class="eyebrow">Step 2 of 5</p><h2 style="margin:8px 0 6px">What can you do right now?</h2><p class="mut small" style="margin-bottom:18px">Be honest — week 1 calibrates everything anyway. No need to test a max.</p>
      <div class="stack">
      <label class="field">Strict push-ups in one set (chest near the floor): <span class="num" id="o-pu-v" style="font-size:22px">${ob.cap.pushups}</span><input type="range" id="o-pu" min="0" max="60" value="${ob.cap.pushups}"></label>
      <div class="field">Pike push-ups / handstands ${chipGroup('pike', [['none', 'Never tried'], ['some', 'A few pike push-ups'], ['solid', '10+ pike push-ups'], ['handstand', 'Wall handstand 20 s+']], ob.cap.pike)}</div>
      <div class="field">Single-leg strength ${chipGroup('legs', [['basic', 'Squats only'], ['split', 'Split squats are easy'], ['bulgarian', 'Bulgarian split squats are easy'], ['pistol', 'Working on pistols']], ob.cap.legs)}</div>
      <label class="field">Hollow body hold (seconds): <span class="num" id="o-ho-v" style="font-size:22px">${ob.cap.hollow}</span><input type="range" id="o-ho" min="0" max="90" step="5" value="${ob.cap.hollow}"></label>
      <div class="field">Crow pose ${chipGroup('crow', [['false', 'Can’t hold it yet'], ['true', 'Can hold 5+ seconds']], String(ob.cap.crow))}</div></div>`,
    () => `<p class="eyebrow">Step 3 of 5</p><h2 style="margin:8px 0 18px">When will you train?</h2>
      <div class="stack"><div class="field">Training days (pick 2–4) ${chipGroup('days', [1, 2, 3, 4, 5, 6, 0].map(d => [d, DOW[d]]), Object.fromEntries(ob.days.map(d => [d, true])), true)}</div>
      <p class="small mut" id="o-days-msg"></p>
      <div class="field">Time per session ${chipGroup('minutes', [[30, '30 min'], [45, '45 min'], [60, '60 min']], ob.minutes)}</div>
      <p class="small mut">Short on time one day? Every session can switch to a time-constrained version.</p></div>`,
    () => `<p class="eyebrow">Step 4 of 5</p><h2 style="margin:8px 0 6px">Anything to be careful with?</h2><p class="mut small" style="margin-bottom:18px">Lever avoids exercises that load these areas heavily and offers gentler swaps. Leave blank if nothing bothers you.</p>
      ${chipGroup('limits', [['wrists', 'Wrists'], ['shoulders', 'Shoulders'], ['knees', 'Knees'], ['back', 'Lower back']], ob.limits, true)}
      <div class="card soft small" style="margin-top:20px"><b>Space check:</b> room to lie down, a clear wall, and a sturdy chair that can't roll — always pushed against a wall before you put weight on it.</div>`,
    () => {
      const prof = profileFromOb();
      const st = E.initialState(prof);
      ob._preview = st;
      return `<p class="eyebrow">Step 5 of 5</p><h2 style="margin:8px 0 6px">Your starting levels</h2><p class="mut small" style="margin-bottom:14px">Placed from your answers. Week 1 calibration sets confirm or move each one.</p>
      ${Object.keys(st.paths).map(p => { const id = E.currentEx(st, p), lad = ladderFor(p); return `<div class="exrow">${demo(id)}<div><b>${esc(EX[id].name)}</b><span class="small mut">${PATHS[p].name} · level ${lad.indexOf(id) + 1} of ${lad.length}</span></div><span class="pill">${tgt(id, st.ex[id].target)}</span></div>`; }).join('')}
      ${prof.age < 18 ? `<div class="card soft small" style="margin-top:18px"><b>Built for ${prof.age}.</b> Hard sets, real progressions — but never to failure, no max tests, rest days between sessions, and pain always means stop. Sleep 8–10 hours and eat enough; that is when the strength actually gets built.</div>` : ''}`;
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
  if (dm) { const s = [...ob.days].sort(); const consec = s.some((d, i) => s.includes((d + 1) % 7)); dm.textContent = ob.days.length < 2 || ob.days.length > 4 ? 'Choose between 2 and 4 days.' : consec ? 'Heads-up: back-to-back days. Lever alternates session types, but a rest day between hard sessions recovers best.' : `${ob.days.length} sessions a week with rest days between — ideal.`; }
  $('#o-back')?.addEventListener('click', () => onboarding(step - 1));
  $('#o-next').onclick = () => {
    if (step === 3 && (ob.days.length < 2 || ob.days.length > 4)) return toast('Pick 2 to 4 training days');
    if (step < last) return onboarding(step + 1);
    S = ob._preview; S.profile = profileFromOb(); save(); voice.configure(S.settings);
    location.hash = '#train'; route(); toast('Program ready. Week 1 starts today.');
  };
}
function profileFromOb() { return { name: ob.name || 'Hamza', age: ob.age, exp: ob.exp, cap: { ...ob.cap }, days: [...ob.days], minutes: ob.minutes, limits: { ...ob.limits }, equipment: {}, override: {} }; }

// ---------------- Train ----------------
let trainMode = 'full', trainMinutes = 30, trainTpl = null;
const tplOf = k => k ? E.templates(S.profile).find(t => t.key === k) || null : null;
const ICON = {
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 3 5 14h6l-1 7 8-11h-6l1-7z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>'
};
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
  const greet = !S.sessions.length ? `Let's start, ${esc(S.profile.name)}.` : doneToday ? `Good work today, ${esc(S.profile.name)}.` : isDay ? `Training day, ${esc(S.profile.name)}.` : `Rest day, ${esc(S.profile.name)}.`;
  const sub2 = !S.sessions.length ? 'Week 1 calibrates everything — your first set of each main exercise sets your real targets.' : doneToday ? `Recovery is part of the program. Next session ${DOW[nextDay]}.` : isDay ? phase.note : 'Missed a session this week? You can still train today.';
  const flags = it => [it.focus && 'Focus', it.calib && 'Calibration set', it.trial && 'Trial set', it.primer && 'Technique primer', it.swapNote && 'Swapped'].filter(Boolean);
  const notes = lastS ? lastS.items.filter(i => i.decision && i.decision.kind !== 'skip') : [];
  const doneWeek = S.sessions.filter(s => s.week === week).length;
  let body = '';
  if (trainSub === 'plan') body = `<p class="small mut tabnote">Tap any exercise for the demo, cues and muscles.</p>
    <div class="plan">${sess.items.map((it, k) => `<button class="pcard" data-ex="${it.id}">${demo(it.id)}<span class="pnum num">${String(k + 1).padStart(2, '0')}</span><div class="pbody"><span class="ppath">${PATHS[it.path].name}</span><b>${esc(EX[it.id].name)}</b><div class="row tight"><span class="pill ink">${E.describeTarget(it)}</span>${flags(it).map(f => `<span class="pill acc">${f}</span>`).join('')}</div></div></button>`).join('')}
    ${sess.finisher ? `<div class="pcard fin">${demo(sess.finisher.moves[0].id)}<span class="pnum num">${ICON.bolt}</span><div class="pbody"><span class="ppath">Finisher · every minute on the minute</span><b>${sess.finisher.minutes}-minute EMOM</b><span class="small mut">${sess.finisher.moves.map(m => `${tgt(m.id, m.n)} ${EX[m.id].name.toLowerCase()}`).join(' / ')}</span></div></div>` : ''}</div>`;
  if (trainSub === 'week') {
    const tpls = E.templates(S.profile);
    const rows = [0, 1, 2, 3, 4, 5, 6].map(k => { const pd = weekStart + k; const dt = new Date(E.parseIso(S.startDate).getTime() + pd * 864e5); const d = dt.getDay(); const did = S.sessions.find(s => s.pday === pd); const ix = S.profile.days.indexOf(d); return { pd, d, dt, did, plan: ix >= 0, name: did ? did.templateName : ix >= 0 ? tpls[ix % tpls.length]?.name : 'Rest' }; });
    body = `<div class="panel"><div class="days">${rows.map(r => `<div class="day ${r.plan ? 'sched' : ''} ${r.did ? 'did' : ''} ${r.pd === progDay ? 'today' : ''}"><span>${DOW[r.d][0]}</span><i></i></div>`).join('')}</div>
      <p class="small mut">${doneWeek} of ${S.profile.days.length} sessions done · week ${week} · ${phase.name}</p></div>
      <div class="plist wlist">${rows.map(r => `<div class="wrow ${r.pd === progDay ? 'today' : ''}"><span class="num hd">${r.dt.getDate()}<small>${DOW[r.d]}</small></span><span class="grow"><b>${esc(r.name)}</b><span class="small mut">${r.did ? `Done · ${r.did.minutes || '–'} min` : r.plan ? (r.pd < progDay ? 'Missed' : r.pd === progDay ? 'Today' : 'Planned') : 'Recovery day'}</span></span>${r.did ? '<span class="pill good">Done</span>' : r.pd === progDay && r.plan ? '<span class="pill acc">Today</span>' : ''}</div>`).join('')}</div>`;
  }
  if (trainSub === 'notes') body = notes.length ? `<p class="small mut tabnote">From your last session, ${lastS.date}. Every change Lever makes to your plan is explained here.</p><div class="panel">${notes.map(i => `<div class="cnote k-${i.decision.kind}"><b>${esc(EX[i.id].name)}</b><p>${esc(i.decision.text)}</p></div>`).join('')}</div>` : '<div class="empty">After each session, this is where Lever explains every change it makes to your plan.</div>';
  app.innerHTML = `<div class="wrap wide"><div id="ib"></div>
    ${E.blockDone(S) && !S.active ? `<section class="blockdone"><div><span class="kicker">Six weeks complete</span><h2>Block ${S.block} done. Ready for the next one?</h2><p>The next block starts from the levels you've earned — not from scratch. Week 1 re-calibrates, then the targets climb again. Check Then vs Now in My Progress first.</p></div><div class="row"><button class="btn pri big" id="nextblock">Start block ${S.block + 1}</button><a class="btn" href="#progress/compare">See my progress</a></div></section>` : ''}
    <header class="pagehead"><div><p class="eyebrow">${S.block > 1 ? `Block ${S.block} · ` : ''}Week ${week} · ${phase.name}${E.focusOf(S) !== 'balanced' ? ` · ${E.FOCI[E.focusOf(S)].name} focus` : ''}</p><h1>${greet}</h1><p class="lede">${sub2}</p></div>${weekRing(week)}</header>
    ${rankChip(E.rank(S))}
    <section class="session">
      <div class="session-txt">
        <div class="row" style="justify-content:space-between;gap:10px"><span class="kicker">${kicker}</span>${S.active ? '' : `<button class="chgbtn" id="chg">${trainTpl ? 'Your pick · change' : 'Change session'}</button>`}</div>
        <h2>${esc(sess.templateName)}</h2>
        <div class="meta"><span>${ICON.clock}${sess.est} min</span><span>${ICON.list}${sess.items.length} exercises</span>${sess.finisher ? `<span>${ICON.bolt}${sess.finisher.minutes}-min finisher</span>` : ''}</div>
        <div class="seg" role="group" aria-label="Session mode">${[['full', 'Full'], ['time', 'Short on time'], ['recovery', 'Recovery']].map(([m, l]) => `<button data-mode="${m}" aria-pressed="${trainMode === m}">${l}</button>`).join('')}</div>
        ${trainMode === 'time' ? `<div class="seg sm" role="group" aria-label="Minutes available">${[20, 30, 40].map(m => `<button data-min="${m}" aria-pressed="${trainMinutes === m}">${m} min</button>`).join('')}</div>` : ''}
        ${sess.notes.length ? `<p class="session-note">${esc(sess.notes[0])}${sess.notes.length > 1 ? ` <span>+${sess.notes.length - 1} more change${sess.notes.length > 2 ? 's' : ''}</span>` : ''}</p>` : ''}
        <button class="btn pri big" id="start">${ICON.play}${S.active ? 'Resume session' : doneToday ? 'Train again' : 'Start session'}</button>
        ${!isDay && trainedYesterday && S.profile.age < 18 && !S.active && S.sessions.length ? `<p class="session-warn">You trained yesterday — a rest day today makes the next session better.</p>` : ''}
      </div>
      ${first ? `<div class="session-art">${demo(first.id)}<span class="art-cap">First up · ${esc(EX[first.id].name)}</span></div>` : ''}
    </section>
    ${subnav('train', [['plan', 'Exercises', sess.items.length + (sess.finisher ? 1 : 0)], ['week', 'This week', `${doneWeek}/${S.profile.days.length}`], ['notes', 'Coach notes', notes.length || '']], trainSub)}
    <div class="tabbody">${body}</div>
  </div>`;
  app.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { trainMode = b.dataset.mode; viewTrain(); });
  app.querySelectorAll('[data-min]').forEach(b => b.onclick = () => { trainMinutes = +b.dataset.min; viewTrain(); });
  app.querySelectorAll('.pcard[data-ex]').forEach(r => r.onclick = () => openExercise(r.dataset.ex));
  $('#start').onclick = () => { voice.unlock(); if (S.active) openPlayer(); else startCheck(); };
  pwa.installBanner($('#ib'), { toast, openSheet });
  $('#chg')?.addEventListener('click', () => {
    const up = E.nextTemplate(S).key, tpls = E.templates(S.profile);
    openSheet(`<p class="eyebrow">Today's session</p><h2 class="xtitle">Pick a session</h2><p class="mut" style="margin-bottom:14px">Lever rotates these so every movement gets trained each week. Picking a different one is fine — the rotation carries on from the one you do.</p>
      <div class="stack">${tpls.map(t => `<button class="tplpick" data-t="${t.key}" aria-pressed="${(trainTpl || up) === t.key}"><span class="grow"><b>${esc(t.name)}</b><span class="small mut">${t.slots.map(([p]) => PATHS[p].name).join(' · ')}</span></span>${t.key === up ? '<span class="pill acc">Up next</span>' : ''}</button>`).join('')}</div>`);
    sheet.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { trainTpl = b.dataset.t === up ? null : b.dataset.t; closeSheet(); viewTrain(); });
  });
  $('#nextblock')?.addEventListener('click', () => {
    const cur = E.focusOf(S);
    openSheet(`<p class="eyebrow">Block ${S.block + 1}</p><h2 class="xtitle">Pick a focus</h2><p class="mut" style="margin-bottom:14px">Focus movements get an extra set every session and can earn trial sets sooner. Everything else keeps its level. The bar to level up rises a notch this block.</p>
      <div class="stack">${Object.entries(E.FOCI).map(([k, f]) => `<button class="tplpick" data-f="${k}" aria-pressed="${k === cur}"><span class="grow"><b>${f.name}</b><span class="small mut">${f.note}</span></span>${k === cur ? '<span class="pill">Last block</span>' : ''}</button>`).join('')}</div>`);
    sheet.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { E.nextBlock(S, b.dataset.f); save(); closeSheet(); toast(`Block ${S.block} started — ${E.FOCI[b.dataset.f].name} focus`); route(); });
  });
}

// ---------------- Player ----------------
let tick = 0, wake = null;
function sessionLines(sess) {
  const t = [L.hey(S.profile.name), L.line('warm'), L.line('rate'), L.line('ten'), L.line('last'), L.line('done'), L.line('doneUp'), L.nice(S.profile.name), ...L.ENCOURAGE];
  for (const it of sess.items) { t.push(L.intro(it, it.calib ? L.line('calib') : '')); for (let k = 1; k <= it.sets; k++) t.push(L.setLine(k)); EX[it.id].cues.forEach(c => t.push(L.cue(c))); }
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
function closePlayer() { player.hidden = true; document.body.style.overflow = ''; clearInterval(tick); voice.stop(); try { wake?.release(); } catch {} route(); }
const A = () => S.active;
const curItem = () => A().sess?.items[A().i];

function progressPct() {
  const a = A(); if (!a.sess) return 0;
  const total = a.sess.items.reduce((x, i) => x + i.sets, 0) + 2;
  const done = a.sess.items.reduce((x, i) => x + i.log.length, 0) + (['fin', 'cool', 'sum'].includes(a.phase) ? 2 : a.phase !== 'warm' ? 1 : 0);
  return Math.min(100, Math.round(done / total * 100));
}
function shell(main, foot = '') {
  player.innerHTML = `<div class="pl"><div class="pl-top"><button class="btn ghost sm" id="pl-x" aria-label="Pause and exit">✕</button><div class="pl-prog"><i style="width:${progressPct()}%"></i></div><button class="btn ghost sm" id="pl-v" aria-label="Toggle voice coach">${S.settings.voice ? 'Voice on' : 'Voice off'}</button></div><div class="pl-main">${main}</div><div class="stack">${foot}</div></div>`;
  $('#pl-x').onclick = exitPrompt;
  $('#pl-v').onclick = () => { S.settings.voice = !S.settings.voice; voice.configure(S.settings); if (!S.settings.voice) voice.stop(); save(); $('#pl-v').textContent = S.settings.voice ? 'Voice on' : 'Voice off'; };
}
function exitPrompt() {
  const a = A();
  if (!a.sess || a.phase === 'check') { S.active = null; save(); return closePlayer(); }
  player.querySelector('.pl-main').innerHTML = `<h2>Pause this session?</h2><p class="mut">Your sets are saved. Resume any time from Train, or end it now and Lever will learn from what you completed.</p>
    <button class="btn pri wide" id="q-res">Keep training</button><button class="btn wide" id="q-pause">Pause and close</button><button class="btn ghost wide" id="q-end">End session now</button><button class="btn ghost wide" id="q-discard" style="color:var(--warn)">Discard session</button>`;
  $('#q-res').onclick = renderPlayer;
  $('#q-pause').onclick = () => { save(); closePlayer(); };
  $('#q-end').onclick = () => { a.sess.items = a.sess.items.filter(i => i.log.length); if (!a.sess.items.length) { S.active = null; save(); toast('No sets logged — nothing saved'); return closePlayer(); } finishSession(); };
  $('#q-discard').onclick = () => { S.active = null; save(); closePlayer(); };
}

function renderPlayer() {
  const a = A(); if (!a) return closePlayer();
  ({ check: pCheck, warm: pWarm, intro: pIntro, set: pSet, rest: pRest, rate: pRate, fin: pFin, cool: pCool, sum: pSum, swap: pSwap, trialrate: pTrialRate }[a.phase] || pIntro)();
}

function pCheck() {
  const r = A().r;
  const rd = E.readiness(r);
  const scale = (k, labels) => `<div class="scale" data-k="${k}">${labels.map((l, i) => `<button data-v="${i + 1}" aria-pressed="${r[k] === i + 1}">${l}</button>`).join('')}</div>`;
  shell(`<p class="eyebrow">Check-in</p><h2>How are you today?</h2>
    <label class="field">Sleep last night: <span class="num" id="sl-v" style="font-size:24px">${r.sleep} h</span><input type="range" id="sl" min="4" max="11" step="0.5" value="${r.sleep}"></label>
    <div class="field">Muscle soreness ${scale('soreness', ['None', 'A little', 'Sore', 'Very sore'].concat([]).slice(0, 4))}</div>
    <div class="field">Energy ${scale('energy', ['Flat', 'Okay', 'Good', 'Great'])}</div>
    <div class="field">Any pain (sharp, or in a joint)? <div class="chips" id="painc">${[['wrists', 'Wrists'], ['shoulders', 'Shoulders'], ['knees', 'Knees'], ['back', 'Lower back']].map(([k, l]) => `<button class="chip" data-a="${k}" aria-pressed="${!!r.areas[k]}">${l}</button>`).join('')}</div></div>
    <div class="dec"><b>${rd.level === 'good' ? 'Ready' : rd.level === 'moderate' ? 'Moderate' : 'Take it easier'}</b><span class="small">${esc(rd.msg)}</span></div>
    <div class="modes">${[['full', 'Full'], ['time', 'Short on time'], ['recovery', 'Recovery-aware']].map(([m, l]) => `<button class="mode" data-mode="${m}" aria-pressed="${A().mode === m}"><b>${l}${rd.level === 'low' && m === 'recovery' ? ' · suggested' : ''}</b></button>`).join('')}</div>
    ${A().mode === 'time' ? `<div class="chips">${[20, 30, 40].map(m => `<button class="chip" data-min="${m}" aria-pressed="${A().minutes === m}">${m} min</button>`).join('')}</div>` : ''}`,
    `<button class="btn pri wide" id="go" style="min-height:56px">Start warm-up</button>`);
  $('#sl').oninput = e => { r.sleep = +e.target.value; $('#sl-v').textContent = r.sleep + ' h'; };
  $('#sl').onchange = () => { save(); pCheck(); };
  player.querySelectorAll('.scale').forEach(g => g.onclick = e => { const b = e.target.closest('button'); if (!b) return; r[g.dataset.k] = +b.dataset.v; save(); pCheck(); });
  $('#painc').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; r.areas[b.dataset.a] = !r.areas[b.dataset.a]; r.pain = Object.values(r.areas).some(Boolean); if (r.pain) A().mode = 'recovery'; save(); pCheck(); };
  player.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { A().mode = b.dataset.mode; save(); pCheck(); });
  player.querySelectorAll('[data-min]').forEach(b => b.onclick = () => { A().minutes = +b.dataset.min; save(); pCheck(); });
  $('#go').onclick = () => {
    voice.unlock();
    const a = A();
    a.readiness = { ...E.readiness(r), ...r };
    a.sess = E.buildSession(S, a.mode, { minutes: a.minutes, template: tplOf(a.tpl), painAreas: Object.keys(r.areas).filter(k => r.areas[k]) });
    a.sess.readiness = { score: a.readiness.score, level: a.readiness.level };
    a.i = 0; a.set = 0; a.phase = 'warm'; a.warmEnd = Date.now() + 6 * 60000; save();
    voice.preload(sessionLines(a.sess));
    voice.say(`${L.hey(S.profile.name)} ${L.line('warm')}`);
    renderPlayer();
  };
}
function pWarm() {
  const mob = mobilityFor(A().sess.week);
  shell(`<p class="eyebrow">Warm-up · 6 min · week ${A().sess.week} mobility</p><h2>${esc(mob.focus)}</h2><div class="big num" id="wt" style="font-size:80px">${dg('6:00')}</div>
    <div class="grid" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">${mob.list.map(([img, n, d]) => `<div>${demo(img)}<p class="small" style="margin-top:6px"><b>${n}</b><br><span class="mut">${d}</span></p></div>`).join('')}</div>`,
    `<button class="btn pri wide" id="go" style="min-height:56px">Warm-up done — first exercise</button>`);
  $('#go').onclick = () => { A().phase = 'intro'; save(); renderPlayer(); announce(); };
}
function announce() {
  const it = curItem(); if (!it) return;
  const e = EX[it.id];
  const lead = it.calib ? L.line('calib') : it.trial ? L.line('trialLead') : '';
  voice.say(L.intro(it, lead));
}
function pIntro() {
  const it = curItem(), e = EX[it.id], a = A();
  shell(`<p class="eyebrow">Exercise ${a.i + 1} of ${a.sess.items.length} · ${PATHS[it.path].name}${it.pair ? ' · superset with ' + PATHS[it.pair].name.toLowerCase() : ''}</p>
    <h2>${esc(e.name)}</h2>${demo(it.id)}
    <div class="row"><span class="pill acc">${E.describeTarget(it)}</span>${e.tempo ? `<span class="pill">Tempo ${e.tempo}</span>` : ''}<span class="pill">Rest ${it.rest}s</span><span class="pill">Stop with ${it.rir} left</span></div>
    ${it.calib ? `<div class="dec"><b>${it.calibKind === 'review' ? 'Review set' : 'Calibration set'}</b><span class="small">Set 1: do as many clean ${e.type === 'hold' ? 'seconds' : 'reps'} as you can while keeping about two in reserve. Lever sets your targets from it. Not a max test.</span></div>` : ''}
    ${it.primer ? `<div class="dec"><b>Technique focus</b><span class="small">Last week's report flagged form here. One slow primer set at 60% first, then work sets.</span></div>` : ''}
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
  if (it.primer && !it.primerDone) return { id: it.id, target: Math.max(1, Math.round(it.target * 0.6)), label: 'Primer set — slow and perfect', kind: 'primer' };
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
    shell(`<p class="eyebrow">${esc(info.label)}</p><h2>${esc(e.name)}</h2>${demo(info.id)}${dots}
      ${e.uni && info.kind !== 'trial' ? `<div class="sides"><span class="${a.side1 == null ? 'on' : 'done'}">Left${a.side1 != null ? ' · ' + a.side1 + ' s' : ''}</span><span class="${a.side1 != null ? 'on' : ''}">Right</span></div>` : ''}
      <div style="text-align:center"><div class="big num" id="hv">${dg(running ? Math.floor((Date.now() - a.holdStart) / 1000) : 0)}</div><p class="mut">${info.kind === 'calib' ? 'Hold until about 2 seconds of good form are left' : `Target ${tgt(info.id, info.target)}`}</p></div>
      <p class="cue" style="text-align:center">${esc(cue)}</p>`,
      running ? `<button class="btn pri wide" id="stop" style="min-height:64px;font-size:20px">Stop</button>` : `<button class="btn pri wide" id="hgo" style="min-height:64px;font-size:20px">Start ${e.uni ? (a.side1 == null ? 'left side' : 'right side') : 'hold'}</button><button class="btn ghost wide" id="manual">Log seconds manually</button>`);
    if (!running) {
      $('#hgo').onclick = () => { a.countdown = Date.now() + 3000; a.holdStart = Date.now() + 3000; a.spoke = {}; save(); voice.say(L.line('count')); renderPlayer(); };
      $('#manual').onclick = () => { a.manual = true; e.type = e.type; pManual(info); };
    } else $('#stop').onclick = () => logSet(Math.max(0, Math.round((Date.now() - a.holdStart) / 1000)));
    return;
  }
  const lrUi = e.uni && info.kind !== 'trial';
  shell(`<p class="eyebrow">${esc(info.label)}${it.pair ? ' · superset' : ''}</p><h2>${esc(e.name)}</h2>${demo(info.id)}${dots}
    <p class="mut" style="text-align:center">${info.kind === 'calib' ? 'Clean reps, stop with about two left. How many did you do?' : `Target ${tgt(info.id, info.target)} · stop with ${it.rir} left`}</p>
    ${lrUi ? `<div class="lr">${['l', 'r'].map(s => `<div><span>${s === 'l' ? 'Left' : 'Right'}</span><div class="stepper sm"><button id="m${s}" aria-label="One fewer, ${s === 'l' ? 'left' : 'right'}">−</button><div class="num" id="v${s}">${dg(a['v' + s])}</div><button id="p${s}" aria-label="One more, ${s === 'l' ? 'left' : 'right'}">+</button></div></div>`).join('')}</div><p class="tiny mut" style="text-align:center">Start with your weaker side. Targets follow the weaker side.</p>`
    : `<div class="stepper"><button id="m" aria-label="One fewer">−</button><div class="big num" id="rv">${dg(a.val)}</div><button id="p" aria-label="One more">+</button></div>`}
    <p class="cue" style="text-align:center">${esc(cue)}</p>
    ${a.cam ? `<div class="dec camres"><b>Camera count: ${a.cam.reps} rep${a.cam.reps === 1 ? '' : 's'}${a.cam.l != null && a.cam.r != null ? ` (left ${a.cam.l}, right ${a.cam.r})` : ''}</b><span class="small">${a.cam.shallow ? `${a.cam.shallow} not deep enough · ` : ''}${a.cam.line ? `${a.cam.line} with hips out of line · ` : ''}${a.cam.partials ? `${a.cam.partials} half rep${a.cam.partials > 1 ? 's' : ''} not counted · ` : ''}${!a.cam.shallow && !a.cam.line && !a.cam.partials ? 'Every rep hit full depth. ' : ''}Adjust the numbers above if it missed anything.</span></div>` : ''}`,
    `${cameraSupported() && canCount(info.id) && info.kind !== 'trial' ? `<button class="btn wide" id="cam" style="min-height:52px">${a.cam ? 'Recount with camera' : 'Count reps with camera'}</button>` : ''}<button class="btn pri wide" id="done" style="min-height:64px;font-size:20px">Log set</button>`);
  $('#cam')?.addEventListener('click', async () => {
    const { openCounter } = await import('./camera.js');
    voice.unlock();
    const res = await openCounter({ exId: info.id, name: e.name, target: info.target, uni: e.uni, beep: voice.beep, say: t => voice.say(L.cue(t)) });
    if (!res) return;
    a.cam = { ...res.summary, l: res.l, r: res.r };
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
  if (info.kind === 'calib') { it.log[it.log.length - 1].target0 = it.target; it.target = Math.max(E.range(S, it.id)[0], Math.min(E.range(S, it.id)[1], Math.round(v * 0.8))); toast(`Calibrated: working target ${tgt(it.id, it.target)}`); }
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
  shell(`<p class="eyebrow">Trial set · ${esc(EX[it.trialResult.id].name)}</p><h2>${it.trialResult.v}${unitOf(it.trialResult.id) || ' reps'} — how was your form?</h2>
    <div class="scale" id="tq">${['Fell apart', 'Shaky', 'Mostly', 'Solid', 'Perfect'].map((l, k) => `<button data-v="${k + 1}">${l}</button>`).join('')}</div>`, '');
  $('#tq').onclick = ev => {
    const b = ev.target.closest('button'); if (!b) return;
    it.trialResult.tech = +b.dataset.v;
    const pass = it.trialResult.v >= E.trialNeed(it.trialResult.id) && it.trialResult.tech >= 4;
    toast(pass ? 'Trial passed — level-up confirmed at the end of the session' : 'Not yet — stay at this level and keep building');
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
    <p class="small mut" style="text-align:center">Last set: ${it.log[it.log.length - 1].v}${EX[it.id].type === 'hold' ? ' s' : ' reps'} · target ${it.target}</p>`,
    `<div class="row"><button class="btn grow" id="plus">+15 s</button><button class="btn pri grow" id="skip">Start next set</button></div><button class="btn ghost wide" id="undo">Fix last set (${it.log[it.log.length - 1].v}${EX[it.id].type === 'hold' ? ' s' : ' reps'})</button>`);
  $('#plus').onclick = () => { a.restEnd += 15000; save(); };
  $('#undo').onclick = () => { const l = it.log.pop(); a.val = l.v; a.vl = l.l ?? l.v; a.vr = l.r ?? l.v; a.side1 = null; if (l.calib) it.target = l.target0 ?? it.target; a.phase = 'set'; a.holdStart = null; save(); voice.stop(); renderPlayer(); toast('Last set removed — log it again'); };
  $('#skip').onclick = endRest;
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
  const camNote = cams.length ? `Camera checked ${cams.length} set${cams.length > 1 ? 's' : ''}: ${cams.reduce((t, c) => t + c.shallow, 0)} shallow, ${cams.reduce((t, c) => t + c.line, 0)} hips out of line, ${cams.reduce((t, c) => t + c.partials, 0)} half reps. Suggested rating is selected — change it if it's wrong.` : '';
  shell(`<p class="eyebrow">${esc(EX[it.id].name)} · ${it.log.map(l => l.v).join(' / ')}${EX[it.id].type === 'hold' ? ' s' : ''}</p><h2>How did that go?</h2>
    <div class="field">On your last set, how many more good reps could you have done?<div class="scale" id="ef">${[['0', '0 · failed'], ['1', '1'], ['2', '2'], ['3', '3–4'], ['4', '5+']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${effort === +v}">${l}</button>`).join('')}</div></div>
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
    ${demo(mv.id)}
    <div style="text-align:center"><div class="big num">${tgt(mv.id, mv.n).replace(' reps', '')}</div><p class="mut">${esc(EX[mv.id].name)}${EX[mv.id].type === 'reps' ? ' reps' : ''} · then rest until the minute is up</p>
    <div class="num" id="ft" style="font-size:56px">${running ? Math.max(0, 60 - Math.floor(el % 60)) : 60}s</div></div>
    ${done ? `<div class="field">Effort on the finisher?<div class="scale" id="fe">${[['0', 'Couldn’t finish'], ['1', 'Very hard'], ['2', 'Hard'], ['3', 'Moderate'], ['4', 'Easy']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${f.effort === +v}">${l}</button>`).join('')}</div></div>` : ''}`,
    done ? `<button class="btn pri wide" id="fdone" style="min-height:56px" ${f.effort == null ? 'disabled' : ''}>Cool-down</button>`
      : running ? `<button class="btn wide" id="miss">I missed this round</button>` : `<button class="btn pri wide" id="fgo" style="min-height:56px">Start the clock</button><button class="btn ghost wide" id="fskip">Skip finisher</button>`);
  $('#fgo')?.addEventListener('click', () => { a.finStart = Date.now(); f.log = Array(f.rounds).fill(true); a.spoke = {}; save(); voice.say(`${L.line('go')} ${L.target(f.moves[0].id, f.moves[0].n)} ${L.name(f.moves[0].id)}`); renderPlayer(); });
  $('#fskip')?.addEventListener('click', () => { a.sess.finisher = null; a.phase = 'cool'; save(); renderPlayer(); });
  $('#miss')?.addEventListener('click', () => { f.log[round - 1] = false; save(); toast(`Round ${round} marked missed`); });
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
  const res = E.completeSession(S, a.sess);
  a.result = res; a.phase = 'sum'; save(); renderPlayer();
  const lv = res.decisions.find(d => d.kind === 'levelup'), rk = res.rank;
  const rankLine = rk.after.level > rk.before.level ? ` Level up. You're now level ${rk.after.level}.${rk.after.tierIdx > rk.before.tierIdx ? ` New rank. ${E.RANKS[rk.after.tierIdx].name}.` : ''}` : '';
  voice.say(`${L.line(lv ? 'doneUp' : 'done')} ${L.nice(S.profile.name)}${rankLine}`);
}
function pSum() {
  const a = A(), last = S.sessions[S.sessions.length - 1];
  const reps = last.items.reduce((x, i) => x + (EX[i.id].type === 'reps' ? i.log.reduce((y, l) => y + l.v * (EX[i.id].uni ? 2 : 1), 0) : 0), 0);
  const secs = last.items.reduce((x, i) => x + (EX[i.id].type === 'hold' ? i.log.reduce((y, l) => y + l.v, 0) : 0), 0);
  const label = { levelup: 'Level up', progress: 'Progress', calibrated: 'Calibrated', ready: 'Almost there', maintain: 'Hold steady', ease: 'Eased', technique: 'Technique first', regress: 'Step back', swap: 'Swapped', skip: 'Skipped' };
  const rk = a.result.rank, rb = rk && (a.rankShown ? rk.after : rk.before), tb = rb && E.RANKS[rb.tierIdx];
  const stage = rk ? `<div class="rankstage" id="rs" style="--tc:${tb.col}"><div class="rs-em">${emblem(rb.level, rb.tierIdx, 96)}</div><div class="rs-body"><div class="rs-top"><b>${tb.name}</b><span class="rs-delta"></span><span class="rs-pct num">${Math.round((rb.total % 1) * 100)}%</span></div>${rankBar(rb.total % 1, tb.col, true)}<span class="rs-sub">Level ${rb.level} → ${rb.level + 1}</span></div></div>` : '';
  shell(`<p class="eyebrow">Session complete · ${last.minutes} min</p>${stage}<h2>What changes next time</h2>
    <div class="row"><div class="grow"><div class="num" style="font-size:44px">${reps}</div><span class="small mut">quality reps</span></div><div class="grow"><div class="num" style="font-size:44px">${secs}s</div><span class="small mut">time under tension in holds</span></div><div class="grow"><div class="num" style="font-size:44px">${last.items.length}</div><span class="small mut">exercises</span></div></div>
    ${a.result.milestones.map(m => { const d = E.MILESTONES.find(x => x[0] === m); return `<div class="dec k-levelup"><b>Milestone: ${d[1]}</b><span class="small">${d[2]}</span></div>`; }).join('')}
    ${last.items.map(i => `<div class="dec k-${i.decision.kind}"><b>${label[i.decision.kind]} · ${esc(EX[i.id].name)}</b><span class="small">${esc(i.decision.text)}</span></div>`).join('')}
    ${last.finisher?.decision ? `<div class="dec"><b>Finisher</b><span class="small">${esc(last.finisher.decision)}</span></div>` : ''}`,
    `<button class="btn pri wide" id="ok" style="min-height:56px">Done</button>`);
  $('#ok').onclick = () => { S.active = null; trainTpl = null; save(); closePlayer(); location.hash = '#train'; };
  if (rk && !a.rankShown) {
    a.rankShown = true; save();
    const root = $('#rs');
    animateRank(root, rk.before.total, rk.after.total).then(() => {
      if (rk.after.tierIdx !== rk.before.tierIdx) { root.querySelector('.rs-em').innerHTML = emblem(rk.after.level, rk.after.tierIdx, 96); root.querySelector('.rs-top b').textContent = E.RANKS[rk.after.tierIdx].name; root.style.setProperty('--tc', E.RANKS[rk.after.tierIdx].col); root.querySelectorAll('.rbar').forEach(b => b.style.setProperty('--tc', E.RANKS[rk.after.tierIdx].col)); }
      if (rk.after.tierIdx > rk.before.tierIdx) rankUp(rk.after.tierIdx, rk.after.level);
    });
  }
}
function onTick() {
  const a = A(); if (!a || player.hidden) return;
  if (a.phase === 'warm') { const l = Math.max(0, a.warmEnd - Date.now()); const el = $('#wt'); if (el) el.innerHTML = dg(`${Math.floor(l / 60000)}:${String(Math.floor(l / 1000) % 60).padStart(2, '0')}`); }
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
    html = `<header class="pagehead"><div><p class="eyebrow">Movement explorer</p><h1>${Object.keys(EX).length} movements. Zero equipment.</h1><p class="lede">Browse by movement, or search by name or muscle.</p></div></header>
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
      <div class="grid">${(lad ? [...list].sort((a, b) => lad.indexOf(a.id) - lad.indexOf(b.id)) : list).map(tile).join('') || '<p class="mut">No exercises match. Try fewer filters.</p>'}</div>`;
  }
  app.innerHTML = `<div class="wrap wide">${html}<p class="credit">Illustrations and exercise data: <a href="https://repdb.co" target="_blank" rel="noopener">Exercise data by RepDB (repdb.co)</a>.</p></div>`;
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
      ${lad.length ? `<h3>Mastery pathway</h3><p class="small mut">Move up only after every set hits the top of the range with form rated 4+/5 — three sessions running (two if form was perfect with plenty left). A miss or shaky form resets the count, and each new block raises the bar.</p>
        <div class="ladder">${lad.map((l, k) => `<button class="${l === cur ? 'cur' : ''} ${l === base && l !== cur ? 'base' : ''} ${l === id ? 'this' : ''}" data-alt="${l}"><span class="num">${k + 1}</span><span class="grow">${esc(EX[l].name)}</span>${l === cur ? '<em>You</em>' : l === base ? '<em>Start</em>' : ''}</button>`).join('')}</div>` : ''}
      ${alts.length ? `<h3>Alternatives</h3>${alts.map(o => `<button class="altrow" data-alt="${o.id}">${demo(o.id)}<div><b>${esc(EX[o.id].name)}</b><span>${esc(o.why[0].toUpperCase() + o.why.slice(1))}</span></div></button>`).join('')}` : ''}
    </div></div>
    <p class="credit">Illustration and steps: Exercise data by <a href="https://repdb.co" target="_blank" rel="noopener">RepDB (repdb.co)</a>.</p>`);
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
  const report = (r, open) => `<details class="report" ${open ? 'open' : ''}><summary><span class="num rw">W${r.week}</span><span class="grow"><b>${E.PHASES[r.week - 1].name}</b><span class="small mut">${r.sessions}/${r.planned} sessions${r.week === week ? ' · in progress' : ''}</span></span><span class="pill ${r.consistency >= 1 ? 'good' : r.consistency >= 0.67 ? '' : 'warn'}">${Math.round(r.consistency * 100)}%</span></summary>
      ${r.paths.length ? `<div class="rtable">${r.paths.map(p => `<div><span>${PATHS[p.path].name}</span><span class="mut">${esc(EX[p.first].name)}${p.first !== p.last ? ' → ' + esc(EX[p.last].name) : ''}</span><span class="num">${p.best}${unitOf(p.last) || ''}</span><span class="mut">form ${p.tech ? p.tech.toFixed(1) : '–'}</span></div>`).join('')}</div>` : ''}
      <div class="prios">${r.priorities.map(p => `<p>${esc(p)}</p>`).join('')}</div>
      <p class="tiny mut">${r.week < week ? `Applied to week ${r.week + 1}: ${S.adjust[r.week + 1]?.volume ? 'one set lighter' : 'volume unchanged'}${S.adjust[r.week + 1]?.techFocus?.length ? ', technique primer on ' + S.adjust[r.week + 1].techFocus.map(p => PATHS[p].name.toLowerCase()).join(', ') : ''}${S.adjust[r.week + 1]?.stall?.length ? ', extra set on ' + S.adjust[r.week + 1].stall.map(p => PATHS[p].name.toLowerCase()).join(', ') : ''}.` : `This report shapes week ${r.week + 1} when the week ends.`}</p></details>`;
  let body = '';
  if (progTab === 'rank') {
    const r = E.rank(S), log = S.rankLog || [];
    const close = r.parts.filter(p => !p.top).sort((a, b) => b.frac - a.frac);
    const toNext = r.nextTier ? Math.max(0, r.nextTier.min - 1 - r.total) : 0;
    const spark = log.length >= 2 ? (() => { const W = 600, H = 120, v = log.map(x => x.total + 1), lo = Math.floor(Math.min(...v)), hi = Math.ceil(Math.max(...v)) + 0.001; const x = i => 8 + (W - 16) * i / (v.length - 1), y = t => H - 12 - (H - 24) * (t - lo) / (hi - lo); const pts = v.map((t, i) => `${x(i).toFixed(1)},${y(t).toFixed(1)}`).join(' ');
      return `<svg viewBox="0 0 ${W} ${H}" class="rspark" preserveAspectRatio="none"><polygon points="8,${H - 12} ${pts} ${x(v.length - 1)},${H - 12}" fill="color-mix(in srgb, ${r.tier.col} 18%, transparent)"/><polyline points="${pts}" fill="none" stroke="${r.tier.col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg><div class="row" style="justify-content:space-between"><span class="tiny mut">${log[0].date}</span><span class="tiny mut">Level ${Math.floor(v[0])} → ${Math.floor(v[v.length - 1])}</span><span class="tiny mut">${log[log.length - 1].date}</span></div>`; })() : '<p class="small mut">Your level history draws itself after your next two sessions.</p>';
    body = `<section class="rankhero" style="--tc:${r.tier.col}"><div class="rs-em">${emblem(r.level, r.tierIdx, 150, 'big')}</div>
      <div class="rh-body"><h2 class="rh-tier">${r.tier.name}</h2><p class="rh-lv">Level ${r.level} of ${r.maxLevel}</p>
      ${rankBar(r.frac, r.tier.col, true)}
      <div class="rh-row"><span>${r.level >= r.maxLevel ? 'Top level reached' : `<b class="num">${Math.round(r.frac * 100)}%</b> to level ${r.level + 1}`}</span><span>${r.nextTier ? `${r.nextTier.name} in ${toNext.toFixed(1)} levels` : 'Top rank'}</span></div></div></section>
      <p class="small mut tabnote" style="margin-top:14px">The bar fills when your targets climb and you bank mastery sessions. Every new step on a movement's ladder is worth a full level — and it only moves for real reps with real form.</p>
      <div class="sechead" style="margin-top:26px"><h2>Closest to the next step</h2></div>
      <div class="plist mlist">${close.map(p => `<button class="mrow" data-ex="${p.id}"><span class="mthumb">${demo(p.id)}</span><span class="mbody"><span class="mtop"><b>${PATHS[p.path].name}</b><span class="num mpct">${Math.round(p.frac * 100)}%</span></span>${rankBar(p.frac, r.tier.col)}<span class="tiny mut">Step ${p.step} of ${p.of} · next: ${esc(EX[p.next].name)}${p.ready ? ` · ${p.ready} of 3 mastery sessions` : ''}</span></span></button>`).join('')}
        ${r.parts.filter(p => p.top).map(p => `<div class="mrow done"><span class="mthumb">${demo(p.id)}</span><span class="mbody"><span class="mtop"><b>${PATHS[p.path].name}</b><span class="pill good">Top step</span></span><span class="tiny mut">${esc(EX[p.id].name)} — keep owning it</span></span></div>`).join('')}</div>
      <div class="sechead" style="margin-top:26px"><h2>Level history</h2></div><div class="panel">${spark}</div>
      <div class="sechead" style="margin-top:26px"><h2>Ranks</h2><span class="small mut">${r.tierIdx + 1} of ${E.RANKS.length} reached</span></div>
      <div class="road">${E.RANKS.map((t, k) => `<div class="rstep ${k < r.tierIdx ? 'got' : k === r.tierIdx ? 'cur' : ''}" style="--tc:${t.col}">${emblem(t.min, k, 52)}<span><b>${t.name}</b><span class="tiny mut">Level ${t.min}${E.RANKS[k + 1] ? `–${E.RANKS[k + 1].min - 1}` : '+'}</span></span>${k === r.tierIdx ? '<span class="pill acc">You</span>' : k < r.tierIdx ? '<span class="pill good">Reached</span>' : ''}</div>`).join('')}</div>`;
  }
  if (progTab === 'overview') body = `<div class="kpis">${[[S.sessions.length, `sessions of ${planned} planned so far`], [ups, 'level-ups earned'], [weekReps.reduce((a, b) => a + b, 0), 'quality reps logged'], [techAll.length ? (techAll.reduce((a, b) => a + b) / techAll.length).toFixed(1) : '–', 'average form, out of 5']].map(([v, l]) => `<div class="kpi"><b class="num">${v}</b><span>${l}</span></div>`).join('')}</div>
    <div class="split even">
      <section class="panel"><h3>Quality reps per week</h3><div class="vbars">${reports.map((r, k) => `<div><span class="num">${weekReps[k] || ''}</span><i style="height:${Math.max(3, weekReps[k] / maxReps * 100)}%"></i><em>W${r.week}</em></div>`).join('')}</div></section>
      <section class="panel"><h3>Technique confidence</h3><p class="small mut">Average form rating per session</p><div class="fig" id="techfig">${techAll.length < 2 ? '<p class="mut small">Needs two sessions to draw a trend.</p>' : ''}</div></section>
    </div>
    <div class="sechead" style="margin-top:28px"><h2>Personal bests</h2><span class="small mut">Best single set on each exercise</span></div>
    ${pbs.length ? `<div class="pbs">${pbs.map(p => `<button class="pb" data-ex="${p.id}">${demo(p.id)}<span><b>${esc(EX[p.id].name)}</b><span class="tiny mut">${PATHS[EX[p.id].path]?.name || 'Conditioning'} · ${p.date}</span></span><span class="num">${p.v}<small class="tiny mut">${EX[p.id].type === 'hold' ? ' s' : ''}</small></span></button>`).join('')}</div>` : '<div class="empty">Your best sets show up here after your first session.</div>'}
    <div class="sechead" style="margin-top:28px"><h2>This week's report</h2><a class="small linky" href="#progress/reports">All reports →</a></div>
    <div class="reports">${report(reports[reports.length - 1], true)}</div>`;
  if (progTab === 'compare') body = `<p class="small mut tabnote">Calibration on the left, latest on the right. Built only from sets you logged.</p>
    ${tn.length ? `<div class="tnlist">${tn.map(r => `<div class="tnrow"><div class="tnlabel">${PATHS[r.path].name}</div>
      <div class="tncell"><span>Then</span><b>${esc(EX[r.then.id].name)}</b><em class="num">${r.then.best}${unitOf(r.then.id) || ' reps'}</em></div>
      <div class="tntrack">${r.ladder.map((l, k) => `<i class="${k === r.levelThen ? 'then' : ''} ${k === r.levelNow ? 'now' : ''} ${k > r.levelThen && k < r.levelNow ? 'mid' : ''}"></i>`).join('')}</div>
      <div class="tncell now"><span>Now</span><b>${esc(EX[r.now.id].name)}</b><em class="num">${r.now.best}${unitOf(r.now.id) || ' reps'}</em>${r.levelNow > r.levelThen ? `<small>+${r.levelNow - r.levelThen} level${r.levelNow - r.levelThen > 1 ? 's' : ''}</small>` : r.now.best > r.then.best && r.now.id === r.then.id ? `<small>+${r.now.best - r.then.best}${unitOf(r.now.id) || ' reps'}</small>` : ''}</div></div>`).join('')}</div>` : `<div class="empty">Complete your first session and your calibration results become the "then". Week 6 review sets become the final "now".</div>`}
    ${S.blocks.length ? `<div class="sechead" style="margin-top:28px"><h2>Earlier blocks</h2></div><div class="reports">${S.blocks.map(b => `<details class="report"><summary><span class="num rw">B${b.n}</span><span class="grow"><b>Block ${b.n}</b><span class="small mut">${b.start} to ${b.end} · ${b.sessions} sessions</span></span></summary><div class="rtable">${b.thenNow.map(r => `<div><span>${PATHS[r.path]?.name || r.path}</span><span class="mut">${esc(EX[r.then.id]?.name || '')} → ${esc(EX[r.now.id]?.name || '')}</span><span class="num">${r.now.best}</span><span class="mut">${r.then.best} before</span></div>`).join('')}</div></details>`).join('')}</div>` : ''}`;
  if (progTab === 'reports') body = `<p class="small mut tabnote">Each report shapes the following week. Tap one to open it.</p><div class="reports">${[...reports].reverse().map(r => report(r, r.week === week)).join('')}</div>`;
  if (progTab === 'milestones') body = `<p class="small mut tabnote">${got} of ${E.MILESTONES.length} earned. Earned by doing the work — never handed out.</p><div class="miles">${E.MILESTONES.map(([k, n, d]) => `<div class="mile ${S.milestones[k] ? 'got' : ''}"><i>${S.milestones[k] ? '✓' : ''}</i><b>${n}</b><span>${d}</span>${S.milestones[k] ? `<em>${S.milestones[k]}</em>` : ''}</div>`).join('')}</div>`;
  if (progTab === 'history') body = S.sessions.length ? `<p class="small mut tabnote">Tap a session to see every set.</p><div class="history">${[...S.sessions].reverse().map((s, k) => `<button class="hrow" data-s="${S.sessions.length - 1 - k}"><span class="num hd">${s.date.slice(8)}<small>${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+s.date.slice(5, 7) - 1]}</small></span><span class="grow"><b>${esc(s.templateName)}</b><span class="small mut">Week ${s.week} · ${s.mode === 'full' ? 'full' : s.mode === 'time' ? 'short on time' : 'recovery-aware'} · ${s.minutes || '–'} min</span></span>${s.items.some(i => i.decision?.kind === 'levelup') ? '<span class="pill acc">Level up</span>' : `<span class="pill">${s.items.length} exercises</span>`}</button>`).join('')}</div>` : '<div class="empty">No sessions yet.</div>';
  app.innerHTML = `<div class="wrap wide"><header class="pagehead"><div><p class="eyebrow">My progress · week ${week} of 6</p><h1>${S.sessions.length ? 'Here is what has changed.' : 'Your record starts with session one.'}</h1></div></header>
    ${subnav('progress', [['rank', 'Rank'], ['overview', 'Overview'], ['compare', 'Then vs now'], ['reports', 'Reports', reports.length], ['milestones', 'Milestones', `${got}/${E.MILESTONES.length}`], ['history', 'History', S.sessions.length || '']], progTab)}
    <div class="tabbody">${body}</div></div>`;
  app.querySelectorAll('[data-s]').forEach(r => r.onclick = () => openSessionDetail(S.sessions[+r.dataset.s]));
  app.querySelectorAll('.pb[data-ex], .mrow[data-ex]').forEach(r => r.onclick = () => openExercise(r.dataset.ex));
  const fig = $('#techfig'); const pts = sessTech.map((v, i) => [i, v]).filter(p => p[1] != null);
  if (fig && pts.length >= 2) {
    const draw = () => { const W = fig.clientWidth, H = fig.clientHeight, pad = 24; const x = i => pad + (W - pad * 2) * (i / (sessTech.length - 1 || 1)), y = v => H - pad - (H - pad * 2) * ((v - 1) / 4);
      const line = pts.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
      fig.innerHTML = `<svg viewBox="0 0 ${W} ${H}">${[1, 3, 5].map(v => `<line x1="${pad}" x2="${W - pad}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="2" y="${y(v) + 4}" font-size="12" fill="var(--mut)">${v}</text>`).join('')}<polygon fill="color-mix(in srgb, var(--acc) 14%, transparent)" points="${x(pts[0][0])},${H - pad} ${line} ${x(pts[pts.length - 1][0])},${H - pad}"/><polyline fill="none" stroke="var(--acc)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${line}"/>${pts.map(p => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="4.5" fill="var(--bg)" stroke="var(--acc)" stroke-width="2.5"/>`).join('')}</svg>`; };
    const techRO = new ResizeObserver(draw); techRO.observe(fig);
  }
}
function openSessionDetail(s) {
  openSheet(`<p class="eyebrow">${s.date} · week ${s.week} · ${s.mode}</p><h2 class="xtitle">${esc(s.templateName)}</h2>
    <div class="history" style="margin-top:14px">${s.items.map(i => `<div class="altrow static">${demo(i.id)}<div><b>${esc(EX[i.id].name)}</b><span>${i.log.map(l => l.v).join(' / ')}${EX[i.id].type === 'hold' ? ' s' : ' reps'} · target ${i.target} · form ${i.tech || '–'}/5</span><span class="dtext">${esc(i.decision?.text || '')}</span></div></div>`).join('')}</div>`);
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
    if (dl) { await dl.save({ filename, data: new Blob([ics], { type: 'text/calendar' }) }); toast(`Saved ${ev.length} sessions — open the file to add them to your calendar`); return; }
  } catch (err) { /* fall through */ }
  try { const u = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); const l = document.createElement('a'); l.href = u; l.download = filename; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); toast(`Downloaded ${ev.length} sessions — open the file to add them`); }
  catch { toast('Downloads are blocked here — try the app in your phone browser'); }
}

// ---------------- rank UI ----------------
// Emblem: level number in a medallion; the ring's 9 segments light up one per rank reached, in that rank's colour.
function emblem(level, tierIdx, size = 64, cls = '') {
  const col = E.RANKS[tierIdx].col, n = E.RANKS.length, gap = 5, seg = 360 / n;
  const arc = k => { const a0 = (k * seg + gap / 2 - 90) * Math.PI / 180, a1 = ((k + 1) * seg - gap / 2 - 90) * Math.PI / 180, r = 46;
    return `M${50 + r * Math.cos(a0)} ${50 + r * Math.sin(a0)}A${r} ${r} 0 0 1 ${50 + r * Math.cos(a1)} ${50 + r * Math.sin(a1)}`; };
  return `<svg class="emblem ${cls}" viewBox="0 0 100 100" width="${size}" height="${size}" style="--tc:${col}" role="img" aria-label="Level ${level}, ${E.RANKS[tierIdx].name}">
    <defs><radialGradient id="eg${size}" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#2a3f5c"/><stop offset="1" stop-color="#0e1a2b"/></radialGradient></defs>
    ${Array.from({ length: n }, (_, k) => `<path d="${arc(k)}" fill="none" stroke="${k <= tierIdx ? E.RANKS[k].col : '#ffffff22'}" stroke-width="6" stroke-linecap="round"/>`).join('')}
    <circle cx="50" cy="50" r="38" fill="url(#eg${size})"/><circle cx="50" cy="50" r="38" fill="none" stroke="${col}" stroke-width="2.5" opacity=".9"/>
    <text x="50" y="${size >= 90 ? 61 : 63}" text-anchor="middle" class="elv" fill="#fff">${level}</text></svg>`;
}
function rankBar(frac, col, big = false) {
  const p = Math.round(frac * 100);
  return `<div class="rbar${big ? ' big' : ''}" style="--tc:${col}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><i class="rfill" style="width:${Math.max(2, p)}%"></i><span class="rticks"></span></div>`;
}
function rankChip(r) {
  return `<a class="rankchip" href="#progress/rank" style="--tc:${r.tier.col}">${emblem(r.level, r.tierIdx, 60)}
    <span class="rc-body"><span class="rc-top"><b class="rc-tier">${r.tier.name}</b><span class="rc-pct num">${r.level >= r.maxLevel ? 'Max' : Math.round(r.frac * 100) + '%'}</span></span>
    ${rankBar(r.frac, r.tier.col)}<span class="rc-sub">${r.level >= r.maxLevel ? 'Top level reached' : `Level ${r.level} → ${r.level + 1}${r.nextTier ? ` · ${r.nextTier.name} at ${r.nextTier.min}` : ''}`}</span></span></a>`;
}
// Animates a rank card from one total to another; each whole level crossed gets its own moment.
async function animateRank(root, from, to, { onLevel } = {}) {
  const wait = ms => new Promise(r => setTimeout(r, reduceMotion.matches ? 0 : ms));
  const fill = root.querySelector('.rfill'), lv = root.querySelector('.elv'), pct = root.querySelector('.rs-pct'), sub = root.querySelector('.rs-sub');
  const set = (t, ms) => { const lvN = Math.floor(t) + 1, f = t - Math.floor(t); fill.style.transition = ms ? `width ${ms}ms cubic-bezier(.3,.7,.2,1)` : 'none'; fill.style.width = `${Math.max(2, f * 100)}%`; pct.textContent = Math.round(f * 100) + '%'; lv.textContent = lvN; sub.textContent = `Level ${lvN} → ${lvN + 1}`; };
  set(from, 0); await wait(500);
  if (to < from) { root.classList.add('dip'); set(to, 700); return; }
  let t = from, guard = 0;
  while (Math.floor(t) < Math.floor(to) && guard++ < 12) {
    fill.style.transition = `width 650ms cubic-bezier(.3,.7,.2,1)`; fill.style.width = '100%'; pct.textContent = '100%';
    await wait(700);
    t = Math.floor(t) + 1; set(t, 0); lv.textContent = Math.floor(t) + 1;
    root.classList.remove('pop'); void root.offsetWidth; root.classList.add('pop'); burst(root.querySelector('.rs-em'));
    voice.beep(660, 90); setTimeout(() => voice.beep(990, 90), 110); setTimeout(() => voice.beep(1320, 180), 220);
    onLevel?.(Math.floor(t) + 1); await wait(650);
  }
  const gain = to - Math.floor(to);
  set(to, Math.round(400 + gain * 700));
  const d = root.querySelector('.rs-delta'); if (d) { d.textContent = `+${Math.round((to - from) * 100)}%`; d.classList.add('on'); }
}
function burst(el) {
  if (!el || reduceMotion.matches) return;
  const b = document.createElement('span'); b.className = 'burst';
  b.innerHTML = Array.from({ length: 18 }, (_, k) => `<i style="--a:${k * 20 + (k % 2) * 8}deg;--d:${60 + (k % 3) * 22}px"></i>`).join('');
  el.appendChild(b); setTimeout(() => b.remove(), 1100);
}
function rankUp(tierIdx, level) {
  const t = E.RANKS[tierIdx], o = document.createElement('div');
  o.className = 'rankup'; o.style.setProperty('--tc', t.col);
  o.innerHTML = `<div class="ru-in"><div class="ru-em">${emblem(level, tierIdx, 180, 'big')}</div><p class="ru-k">New rank</p><h2 class="ru-name">${t.name}</h2><p class="ru-sub">Level ${level}. ${E.RANKS[tierIdx + 1] ? `Next: ${E.RANKS[tierIdx + 1].name} at level ${E.RANKS[tierIdx + 1].min}.` : 'The top rank. Earned the hard way.'}</p><button class="btn pri big" id="ru-ok">Keep going</button></div>`;
  document.body.appendChild(o); requestAnimationFrame(() => o.classList.add('on'));
  setTimeout(() => burst(o.querySelector('.ru-em')), 350);
  o.querySelector('#ru-ok').onclick = () => { o.classList.remove('on'); setTimeout(() => o.remove(), 300); };
}

// ---------------- cloud backup helpers ----------------
function cloudLine() {
  const c = store.cloud, t = c.last || S?.cloudAt;
  if (c.status === 'saving') return 'Backing up…';
  if (c.status === 'offline') return 'Offline — will back up when you reconnect';
  if (c.status === 'error') return 'Last backup failed — retrying automatically';
  if (!t) return 'Backs up automatically after every change';
  const m = Math.round((Date.now() - t) / 60000);
  return `Backed up ${m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(t).toLocaleDateString()} · saves automatically`;
}
function restoreFlow(code, el) {
  const c = String(code || '').trim();
  if (!c) return toast('Type your backup code first');
  const go = async () => {
    el.innerHTML = '<p class="small mut">Restoring…</p>';
    try { S = E.migrate(await store.cloudRestore(c)); voice.configure(S.settings); toast(`Welcome back, ${S.profile.name} — progress restored`); location.hash = '#train'; route(); }
    catch (e) { el.innerHTML = `<p class="small" style="color:var(--warn)">${e.message === 'not-found' ? 'No backup found for that code. Check it and try again.' : e.message === 'bad-code' ? 'That doesn’t look like a backup code (it’s 10 letters and numbers, like ABCDE-12345).' : 'Couldn’t reach the backup service. Check your connection.'}</p>`; }
  };
  if (S && S.sessions?.length) { el.innerHTML = `<div class="callout"><b>Replace this device's progress?</b><p>${S.sessions.length} session${S.sessions.length > 1 ? 's' : ''} on this device will be replaced by the backup.</p><div class="row" style="margin-top:10px"><button class="btn sm pri" id="rs-yes">Replace</button><button class="btn ghost sm" id="rs-no">Cancel</button></div></div>`; $('#rs-yes').onclick = go; $('#rs-no').onclick = () => el.innerHTML = ''; }
  else go();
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
    data: S.cloudCode ? 'Cloud backup on' : store.sync.status === 'account' ? 'Account + device' : 'This device only',
    safety: '',
  };
  const row = k => `<a class="prow" href="#program/${k}"${cur === k ? ' aria-current="page"' : ''}><span class="pico">${svg(ICO[k])}</span><span class="pt"><b>${PSUB[k].t}</b>${k === 'plan' && adjusted ? '<span class="pill acc">Adjusted</span>' : ''}</span><span class="pv">${esc(val[k])}</span>${svg('<path d="M9 6l6 6-6 6"/>').replace('<svg', '<svg class="chev"')}</a>`;
  const group = (h, ks) => `<div class="pgrp"><h4>${h}</h4><div class="plist">${ks.map(row).join('')}</div></div>`;
  const nav = `<header class="phub"><p class="eyebrow">My program</p><h1>${esc(p.name)}'s six weeks</h1></header>
    <a class="pweek" href="#program/plan"><div class="row" style="justify-content:space-between"><span class="small">Block ${S.block} · week ${week} of 6</span><span class="pill">${p.days.length}× a week · ${p.minutes} min</span></div>
      <b>${ph.name}</b><div class="wbar">${E.PHASES.map(x => `<i class="${x.w < week ? 'done' : x.w === week ? 'cur' : ''}"></i>`).join('')}</div></a>
    ${group('Program', ['plan', 'paths', 'week'])}${group('Settings', ['training', 'voice', 'alerts', 'data'])}${group('About', ['safety'])}`;
  app.innerHTML = `<div class="wrap wide"><div class="prog${progSub ? ' in' : ''}"><nav class="pnav" aria-label="My program">${nav}</nav>
    <section class="pdetail">${cur ? `<a class="pback" href="#program">${svg('<path d="M15 6l-6 6 6 6"/>')}My program</a><header class="dhead"><h2>${PSUB[cur].t}</h2><p class="mut">${PSUB[cur].d}</p></header>${progScreen(cur, { week, adj })}` : ''}</section></div></div>`;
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
  if (k === 'training') return `<div class="panel stack">
      <label class="field">Name <input type="text" id="s-name" value="${esc(p.name)}" maxlength="30"></label>
      <div class="field">Training days ${chipGroup('days', [1, 2, 3, 4, 5, 6, 0].map(d => [d, DOW[d]]), Object.fromEntries(p.days.map(d => [d, true])), true)}<span class="tiny mut">Pick 2 to 4.</span></div>
      <div class="field">Session length ${chipGroup('minutes', [[30, '30 min'], [45, '45 min'], [60, '60 min']], p.minutes)}</div></div>
    <div class="panel stack" style="margin-top:16px"><div class="field">Block focus ${chipGroup('focus', Object.entries(E.FOCI).map(([k, f]) => [k, f.name]), E.focusOf(S))}<span class="tiny mut">${esc(E.FOCI[E.focusOf(S)].note)} Focus movements can also earn trial sets sooner. You can change it any time; it's best set at the start of a block.</span></div></div>
    <div class="panel stack" style="margin-top:16px"><div class="field">Protect these areas ${chipGroup('limits', [['wrists', 'Wrists'], ['shoulders', 'Shoulders'], ['knees', 'Knees'], ['back', 'Lower back']], p.limits, true)}<span class="tiny mut">Lever picks gentler options for anything ticked.</span></div>
      ${Object.keys(p.override || {}).length ? `<div class="field">Permanent swaps <div class="chips">${Object.entries(p.override).map(([pa, id]) => `<button class="chip" data-unswap="${pa}">${esc(EX[id].name)} ✕</button>`).join('')}</div></div>` : ''}</div>`;
  if (k === 'voice') return `<div class="panel"><div class="srow"><div><b>Spoken coaching</b><p class="small mut">Exercise intros, rest countdowns, encouragement</p></div><button class="tog" role="switch" id="s-voice" aria-checked="${!!S.settings.voice}" aria-label="Spoken coaching"></button></div>
      <div class="srow"><div><b>Timer beeps</b><p class="small mut">Last seconds of rests and holds</p></div><button class="tog" role="switch" id="s-sounds" aria-checked="${!!S.settings.sounds}" aria-label="Timer beeps"></button></div></div>
    <div class="panel stack" style="margin-top:16px"><div class="field">Coach voice ${chipGroup('coach', Object.entries(voice.COACHES).map(([c, l]) => [c, l.split(' —')[0]]), S.settings.coach || 'coach')}</div>
      ${S.settings.coach === 'device' && voice.voices().length ? `<label class="field">Device voice <select id="s-vn"><option value="">Best available</option>${voice.voices().map(v => `<option ${S.settings.voiceName === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : ''}
      <label class="field">Speaking speed <input type="range" id="s-rate" min="0.8" max="1.3" step="0.05" value="${S.settings.rate}"></label>
      <button class="btn sm pri" id="s-test" style="justify-self:start">Test voice</button>
      <p class="small mut">Using ${voice.engineName()}. The coach speaks at the start of each exercise, between sets, in the last 10 seconds of rest, at hold checkpoints and at the end — never constantly.</p></div>`;
  if (k === 'alerts') return `<div class="panel stack"><label class="field">Usual training time <input type="time" id="s-time" value="${esc(S.settings.time || '16:30')}"></label><span class="tiny mut">Used by notifications and calendar alerts.</span></div>
    <h3 class="subh">Notifications &amp; app</h3><div class="panel stack" id="pwa-panel"></div>
    <h3 class="subh">Calendar</h3><div class="panel stack"><p class="small mut">Adds your training days to your phone's calendar for the rest of this block, with an alert 15 minutes before.</p><button class="btn sm pri" id="s-ics" style="justify-self:start">Add to my calendar</button></div>`;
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
    <h3 class="subh">Danger zone</h3><div class="panel stack"><p class="small mut">Deletes every session and starts the six weeks again from onboarding.${S.cloudCode ? ' Your cloud copy is kept, so you can restore it with your code.' : ''}</p><button class="btn sm" id="s-reset" style="color:var(--warn);justify-self:start">Reset program</button><div id="reset-c"></div></div>`;
  }
  if (k === 'safety') return `<div class="callout" style="margin-top:0"><b>Training safely at ${p.age}</b><p>Strength training is safe and effective for teens when technique comes first and difficulty climbs gradually. Lever never prescribes sets to failure or max tests, spaces hard sessions with rest days, and swaps out anything that hurts.</p></div>
    <div class="callout quiet"><b>When to stop</b><p>Sharp pain, joint pain, or pain that lingers: stop, tell a parent, and see a physio or doctor. Use the "Something hurt" button after any set and Lever will swap that movement out.</p></div>
    <p class="credit">Illustrations and exercise data: <a href="https://repdb.co" target="_blank" rel="noopener">Exercise data by RepDB (repdb.co)</a>, free tier, used in-app with attribution.</p>`;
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
    save(); pwa.syncPush(S).catch(() => {}); re();
  });
  app.querySelectorAll('[data-unswap]').forEach(b => b.onclick = () => { delete p.override[b.dataset.unswap]; save(); re(); });
  const on = (sel, ev, fn) => { const el = $(sel); if (el) el[ev] = fn; };
  on('#s-name', 'onchange', e => { p.name = e.target.value.trim() || 'Hamza'; save(); re(); });
  on('#s-voice', 'onclick', () => { S.settings.voice = !S.settings.voice; voice.configure(S.settings); save(); re(); });
  on('#s-sounds', 'onclick', () => { S.settings.sounds = !S.settings.sounds; voice.configure(S.settings); save(); re(); });
  on('#s-test', 'onclick', () => { voice.unlock(); voice.beep(); voice.say(`${L.greet(p.name)} ${L.line('hello')} ${L.intro({ id: 'decline_pu', sets: 3, target: 10 })}`, true); });
  $('#s-vn')?.addEventListener('change', e => { S.settings.voiceName = e.target.value; voice.configure(S.settings); save(); });
  on('#s-rate', 'onchange', e => { S.settings.rate = +e.target.value; voice.configure(S.settings); save(); });
  on('#s-time', 'onchange', e => { S.settings.time = e.target.value; save(); pwa.syncPush(S).catch(() => {}); });
  if (k === 'alerts') pwa.renderPanel($('#pwa-panel'), S, { save, toast, rerender: re, openSheet });
  on('#s-ics', 'onclick', () => downloadIcs());
  on('#s-copy', 'onclick', async () => { try { await navigator.clipboard.writeText(JSON.stringify(S)); toast('Backup copied — paste it somewhere safe'); } catch { $('#imp').hidden = false; $('#imp-t').value = JSON.stringify(S); $('#imp-t').select(); toast('Select all and copy the text below'); } });
  on('#s-imp', 'onclick', () => { $('#imp').hidden = !$('#imp').hidden; });
  on('#imp-go', 'onclick', () => { try { const n = JSON.parse($('#imp-t').value); if (!n.v || !n.profile) throw 0; S = n; save(); toast('Backup restored'); route(); } catch { toast('That does not look like a Lever backup'); } });
  on('#c-on', 'onclick', async e => { e.target.disabled = true; e.target.textContent = 'Turning on…'; try { await store.cloudEnable(); toast('Cloud backup on — save your code'); } catch { toast('Couldn’t reach the backup service — check your connection'); } re(); });
  on('#c-copy', 'onclick', async () => { try { await navigator.clipboard.writeText(S.cloudCode); toast('Code copied'); } catch { toast('Copy failed — write the code down instead'); } });
  on('#c-now', 'onclick', async () => { await store.cloudPush(true); toast(store.cloud.status === 'on' ? 'Backed up' : 'Backup failed — will retry when online'); });
  on('#c-off', 'onclick', () => { $('#c-offc').innerHTML = `<div class="callout"><b>Turn off cloud backup?</b><p>This device keeps everything. You can keep the online copy (restore later with the code) or delete it.</p><div class="row" style="margin-top:10px"><button class="btn sm" id="co-keep">Turn off, keep copy</button><button class="btn sm" id="co-del" style="color:var(--warn)">Turn off and delete copy</button><button class="btn ghost sm" id="co-no">Cancel</button></div></div>`;
    $('#co-no').onclick = () => $('#c-offc').innerHTML = ''; $('#co-keep').onclick = async () => { await store.cloudDisable(false); toast('Cloud backup off'); re(); }; $('#co-del').onclick = async () => { await store.cloudDisable(true); toast('Cloud backup off and online copy deleted'); re(); }; });
  on('#c-get', 'onclick', () => restoreFlow($('#c-code').value, $('#c-getc')));
  on('#s-reset', 'onclick', () => { $('#reset-c').innerHTML = `<div class="callout"><b>Delete all sessions and start over?</b><p>This can't be undone.</p><div class="row" style="margin-top:10px"><button class="btn sm" id="rc-no">Cancel</button><button class="btn sm pri" id="rc-yes">Yes, reset</button></div></div>`; $('#rc-no').onclick = () => $('#reset-c').innerHTML = ''; $('#rc-yes').onclick = () => { store.reset(); S = null; location.hash = ''; route(); }; });
}

store.sync.listeners.add(() => { const cs = $('#cloudstat'); if (cs) cs.textContent = cloudLine(); const el = $('#sync'); if (el) el.textContent = store.sync.status === 'account' ? 'Saved to your Claude account and this device.' : 'Saved on this device.'; });

// test hooks (time travel for QA)
window.__lever = { voice, get state() { return S; }, setDayOffset(n) { S._dayOffset = n; save(); route(); }, E };
pwa.register();
boot();
