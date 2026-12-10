// Camera rep counter. Runs Google MediaPipe Pose Landmarker entirely on the device:
// video never leaves the phone and nothing is recorded.
import { RepCounter, profileFor, VARIANTS, uprightPose, PersonLock } from './repcount.js';
import { SetAnalyzer, compareSides } from './biomech.js';
import { framing, SetupWatch, SETUP_LINES, AngleWatch, viewFor, holdView } from './framing.js';
import { ReplayRecorder, setLastReplay } from './replay-data.js';

// ---------- picture rotation ----------
// With rotation lock on, a phone propped sideways can deliver a sideways picture, and pose tracking then sees a
// standing person as lying down. The rotate button turns the picture (and the tracking) until it's upright; the
// choice is remembered on this device.
const ROT_KEY = 'lever.camrot';
const getRot = () => { try { return +(localStorage.getItem(ROT_KEY) || 0) % 360; } catch { return 0; } };
const setRot = r => { try { localStorage.setItem(ROT_KEY, String(r % 360)); } catch {} };
function placeRotated(stage, els, rot, mirror) {
  const W = stage.clientWidth, H = stage.clientHeight, side = rot % 180 !== 0;
  for (const el of els) {
    el.style.width = (side ? H : W) + 'px'; el.style.height = (side ? W : H) + 'px';
    el.style.inset = 'auto'; el.style.left = '50%'; el.style.top = '50%';
    el.style.transform = `translate(-50%,-50%)${mirror ? ' scaleX(-1)' : ''} rotate(${rot}deg)`;
  }
}
// Every cue on the camera screens is also spoken. A new cue is said straight away; the same cue again only after
// 12 s, so a steady instruction doesn't nag. Forced cues (reps, mistakes, targets) always play.
function speaker(say) {
  let last = '', at = 0;
  return (t, force) => {
    if (!say || !t) return; const n = performance.now();
    if (!force && ((t === last && n - at < 12000) || n - at < 1500)) return;
    last = t; at = n; say(t);
  };
}
// All fixed camera lines, so the voice pack can record them (js/lines.js adds these to the script).
export const CAM_LINES = ['Get into position — counting starts when you move', 'Step back so your whole body is in view', 'Good rep', 'Target reached!',
  'Not counting? If the picture is sideways, tap the rotate button.', "Picture turned. Tap again until you're upright.", 'Right side — counting', 'Right side.',
  'Back in position, clock running', 'Almost there, hold it!', 'Holding, keep the shape', 'Clock paused.', 'Set over', 'Hold broke — get back into position and it restarts',
  'Almost there — hold it!', 'Holding — keep the shape', 'Proven!', 'No camera available on this device.',
  'Camera permission was declined. Allow it in your browser settings to count reps.', 'Camera permission was declined. Allow it in your browser settings to prove this hold.',
  'The pose tracker could not load. Check your connection once, then it works offline.', 'Thanks. Sent to the coach.', "Couldn't send right now. Your number is still saved."];
const ROT_BTN = '<button class="cam-rot" aria-label="Rotate picture" title="Rotate picture"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg></button>';
const ZOOM_BTN = '<button class="cam-zoom" hidden aria-label="Wide lens">1×</button>';
// Back camera 0.5× (ultra-wide). iPhone Safari lists each back lens as its own camera ("Back Ultra Wide Camera");
// Android may instead offer a zoom below 1. Front cameras have no wider lens.
const WIDE_KEY = 'lever.camWide';
export const wantWide = () => { try { return localStorage.getItem(WIDE_KEY) !== '0'; } catch { return true; } };
const setWide = on => { try { localStorage.setItem(WIDE_KEY, on ? '1' : '0'); } catch {} };
export const isUltraWide = label => /ultra[\s-]?wide/i.test(label || '') && !/front/i.test(label || '');
// iOS gives facingMode 'environment' a virtual multi-lens camera that swaps lenses and crops on its own (looks like a
// random zoom), so each mode opens one physical lens by id: "Back Ultra Wide Camera" for 0.5×, "Back Camera" for 1×.
let lens; // undefined = not looked yet; else { wide, main } device ids (null when absent)
async function findLenses() {
  if (lens) return lens;
  try {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    if (!cams.some(d => d.label)) return { wide: null, main: null }; // names stay hidden until camera permission is given; look again later
    const back = cams.filter(d => /back|rear/i.test(d.label) && !/front/i.test(d.label));
    lens = { wide: back.find(d => isUltraWide(d.label))?.deviceId || null,
      main: back.find(d => /^back camera$/i.test(d.label.trim()))?.deviceId || back.find(d => !/ultra|wide|dual|triple|tele|desk/i.test(d.label))?.deviceId || null };
  } catch { lens = { wide: null, main: null }; }
  return lens;
}
const byId = (id, size) => navigator.mediaDevices.getUserMedia({ video: { ...size, deviceId: { exact: id } }, audio: false });
// Opens the camera. Returns { stream, wide (0.5× in use), canWide (a 0.5× lens exists for this side) }.
export async function openCam(facing, wide) {
  const size = { width: { ideal: 960 }, height: { ideal: 720 } };
  if (facing === 'environment') {
    const L = await findLenses();
    if (L.wide && wide) { try { return { stream: await byId(L.wide, size), wide: true, canWide: true }; } catch {} }
    if (L.main) { try { return { stream: await byId(L.main, size), wide: false, canWide: !!L.wide }; } catch {} }
    const stream = await navigator.mediaDevices.getUserMedia({ video: { ...size, facingMode: facing }, audio: false });
    const L2 = await findLenses();
    if (L2.wide || L2.main) { // first look happened only now: reopen on the fixed lens
      const id = (wide && L2.wide) || L2.main;
      if (id) { try { const s2 = await byId(id, size); stream.getTracks().forEach(t => t.stop()); return { stream: s2, wide: id === L2.wide, canWide: !!L2.wide }; } catch {} }
    }
    const t = stream.getVideoTracks()[0], z = t?.getCapabilities?.().zoom;
    if (z && z.min < 1) {
      if (wide) { try { await t.applyConstraints({ advanced: [{ zoom: z.min }] }); return { stream, wide: true, canWide: true }; } catch {} }
      return { stream, wide: false, canWide: true };
    }
    return { stream, wide: false, canWide: !!L2.wide };
  }
  return { stream: await navigator.mediaDevices.getUserMedia({ video: { ...size, facingMode: facing }, audio: false }), wide: false, canWide: false };
}
const showZoom = (wrap, cam) => { const b = wrap.querySelector('.cam-zoom'); if (!b) return; b.hidden = !cam.canWide; b.textContent = cam.wide ? '0.5×' : '1×'; b.setAttribute('aria-pressed', String(cam.wide)); b.title = cam.wide ? 'Wide lens on (0.5×). Tap for 1×' : 'Tap for the wide lens (0.5×)'; };
import { HOLDS, geom } from './holds.js';

let landmarker = null, loading = null;
const base = new URL('../', import.meta.url).href;

export function cameraSupported() {
  try { return !!navigator.mediaDevices?.getUserMedia && window.self === window.top && /^https:|^http:\/\/localhost/.test(location.href); } catch { return false; }
}
export const canCount = exId => !!profileFor(exId);

// Pose model: lite. Benchmarked against 'full' on 47 real exercise videos with this counter: full was no more
// accurate (36 vs 37 within one rep) and is a 9 MB download that runs ~2x slower. One person is tracked: asking
// MediaPipe for two makes it re-detect every frame and the joints get jumpy (one push-up video: 23 of 30 counted
// vs 7). The tracker already sticks to the person it found; PersonLock stops a passer-by taking over on a dropout.
const loadedModel = 'lite';
let delegate = null;

// Diagnostics for the last few camera sets (the #diag page): tracking quality, timing, and what the movement
// analysis measured. Numbers only, kept on this device.
const DIAG_KEY = 'lever.diag';
export const readDiag = () => { try { return JSON.parse(localStorage.getItem(DIAG_KEY)) || []; } catch { return []; } };
function saveDiag(d) { try { const all = readDiag(); all.unshift(d); localStorage.setItem(DIAG_KEY, JSON.stringify(all.slice(0, 6))); } catch {} }
const pct = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))] * 10) / 10; };
// Setup check shown before the first rep (or before a hold's clock starts): one thing to fix, said once, then a
// green "all set". It never stops the counter counting.
function setupCheck(stage, speak, exId, view) {
  const el = Object.assign(document.createElement('div'), { className: 'cam-setup', hidden: true }); el.setAttribute('role', 'status'); stage.append(el);
  const w = new SetupWatch(); let saidGood = false, done = false, locked = false, flash = 0;
  view = view || viewFor(exId); const angle = new AngleWatch(view);
  return {
    // runs every frame for the whole set: repeats the camera-angle instruction a few times if it's ignored
    angle(ts, lm, wl, aspect, rot) {
      if (!angle.active || !lm || !wl) return;
      const up = uprightPose(lm, wl, aspect, rot), t = angle.update(ts, up?.world || wl);
      if (!t) return;
      speak(t, true); el.hidden = false; el.classList.remove('ok'); el.textContent = t;
      clearTimeout(flash); flash = setTimeout(() => { if (done) el.hidden = true; }, 3500);
    },
    update(ts, lm, wl, aspect, rot) {
      if (done || locked) return;
      const up = lm ? uprightPose(lm, wl, aspect, rot) : null;
      const v = w.update(ts, framing(up?.lm || null, up?.world || null, up?.aspect || aspect, exId, view));
      if (v.id === 'pending') return;
      el.hidden = false; el.classList.toggle('ok', v.id === 'good'); el.textContent = (v.id === 'good' ? '✓ ' : '') + v.text;
      if (v.changed && (v.id !== 'good' || !saidGood)) { speak(v.text); if (v.id === 'good') saidGood = true; if (v.id === view) angle.heard(ts); }
      // once the setup is confirmed good the phone hasn't moved: show the tick briefly, then step aside (a noisy
      // frame later shouldn't flip it back to a complaint)
      if (v.changed && v.id === 'good') { locked = true; setTimeout(() => this.finish(), 1500); }
    },
    finish() { done = true; el.hidden = true; },
  };
}
const debugOn = () => { try { return localStorage.getItem('lever.debug') === '1'; } catch { return false; } };
async function load() {
  if (landmarker) return landmarker;
  if (loading) return loading;
  loading = (async () => {
    const v = await import(base + 'vendor/mediapipe/vision_bundle.mjs');
    const fs = await v.FilesetResolver.forVisionTasks(base + 'vendor/mediapipe/wasm');
    const opts = d => ({ baseOptions: { modelAssetPath: base + 'vendor/models/pose_landmarker_lite.task', delegate: d }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    try { landmarker = await v.PoseLandmarker.createFromOptions(fs, opts('GPU')); delegate = 'GPU'; }
    catch { landmarker = await v.PoseLandmarker.createFromOptions(fs, opts('CPU')); delegate = 'CPU'; }
    return landmarker;
  })();
  try { return await loading; } catch (e) { loading = null; throw e; }
}

const BONES = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];

// Opens a full-screen counter. Resolves with { reps, l, r, summary } or null if cancelled.
export function openCounter({ exId, name, target, uni, beep, say, strict = false, report = null }) {
  if (window.__leverFakeCam?.length) return Promise.resolve(window.__leverFakeCam.shift()); // automated tests only
  return new Promise(resolve => {
    const key = profileFor(exId);
    const wrap = document.createElement('div');
    wrap.className = 'cam';
    wrap.innerHTML = `<div class="cam-stage"><video playsinline muted></video><canvas></canvas>
      <div class="cam-top"><span class="cam-name"></span><span class="cam-btns">${ROT_BTN}${ZOOM_BTN}<button class="cam-flip" aria-label="Switch camera">Flip</button></span></div>
      <div class="cam-count"><b class="num">0</b><span class="cam-of"></span></div>
      <div class="cam-cue" aria-live="polite">Loading the pose tracker…</div></div>
      <div class="cam-bar"><p class="cam-tip">${VARIANTS[exId]?.metric === 'gap' ? 'Prop your phone on the floor 2–3 m away, angled toward your front (halfway between front and side) so it can see your hands.' : 'Prop your phone on the floor 2–3 m away, side-on, with your whole body in frame.'} If the picture is sideways, tap ↻. The video never leaves your phone.</p>
      <p class="cam-nc" hidden></p>
      ${report ? '<button class="cam-wrong" data-act="report">Wrong count?</button>' : ''}
      <div class="row cam-main"><button class="btn" data-act="cancel">Cancel</button>${uni ? '<button class="btn" data-act="side">Switch to right side</button>' : ''}<button class="btn pri grow" data-act="done">Use this count</button></div>
      <div class="cam-report" hidden><p class="cam-rq">How many did you really do?</p>
        <div class="cam-step"><button class="btn" data-act="rminus" aria-label="One less">−</button><b class="num" id="cam-rn">0</b><button class="btn" data-act="rplus" aria-label="One more">+</button></div>
        <p class="cam-rnote">Sends this set's movement data (joint positions only, never video) so counting can be tuned to you.</p>
        <div class="row"><button class="btn" data-act="rback">Back</button><button class="btn pri grow" data-act="rsend">Send and use this number</button></div></div></div>`;
    document.body.append(wrap);
    const video = wrap.querySelector('video'), canvas = wrap.querySelector('canvas'), ctx = canvas.getContext('2d');
    const countEl = wrap.querySelector('.cam-count b'), cueEl = wrap.querySelector('.cam-cue'), nameEl = wrap.querySelector('.cam-name'), ofEl = wrap.querySelector('.cam-of'), ncEl = wrap.querySelector('.cam-nc');
    let facing = 'user', stream = null, raf = 0, counter = null, sideName = uni ? 'left' : '', first = null, lastCue = 0, stopped = false, lastTs = -1;
    const setLabels = () => { nameEl.textContent = name + (uni ? ` · ${sideName} side` : ''); ofEl.textContent = `of ${target}`; };
    setLabels();
    const speak = speaker(say);
    const cue = (t, force) => { const n = performance.now(); if (!t) return; if (force || n - lastCue > 2500) { if (cueEl.textContent !== t || force) speak(t, force); cueEl.textContent = t; lastCue = n; } };
    let rot = getRot(), seenAt = 0, actual = 0, frozen = null; // frozen: the count when the report panel opened (counting pauses)
    const lock = new PersonLock(), setup = setupCheck(wrap.querySelector('.cam-stage'), speak, exId);
    // 3D replay: the set's pose in memory (never saved or sent), shown after the set from any angle
    const replay = new ReplayRecorder({ exId, name });
    // movement analysis (measures the counted reps; never counts) and timing for diagnostics
    let an = null, firstAn = null; const perf = { ms: [], eng: [], frames: 0, seen: 0, vis: [], t0: performance.now() };
    const dbg = debugOn() ? Object.assign(document.createElement('pre'), { className: 'cam-dbg' }) : null; if (dbg) wrap.querySelector('.cam-stage').append(dbg);
    // movement record for "Wrong count?": 12 joints, ~16 frames a second, up to ~4 minutes. Numbers only.
    const KJ = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], r3 = v => Math.round(v * 1000) / 1000, trace = [];
    const rec = (ts, lm, wl) => { if (trace.length < 3600 && (!trace.length || ts - trace[trace.length - 1][0] >= 60)) trace.push([Math.round(ts), KJ.map(i => [r3(lm[i].x), r3(lm[i].y), r3(lm[i].visibility ?? 1)]), wl ? KJ.map(i => [r3(wl[i].x), r3(wl[i].y), r3(wl[i].z)]) : null]); };
    const stage = wrap.querySelector('.cam-stage');
    const rotate = d => { rot = (rot + d) % 360; setRot(rot); placeRotated(stage, [video, canvas], rot, facing === 'user'); if (counter) { counter.baseAspect && (counter.aspect = counter.baseAspect); counter.baseAspect = null; counter.rot = rot; } if (an) an.rot = rot; };
    const onResize = () => placeRotated(stage, [video, canvas], rot, facing === 'user'); addEventListener('resize', onResize);
    video.addEventListener('resize', () => { onResize(); const a = video.videoWidth / video.videoHeight; if (!a) return; if (counter) { counter.aspect = a; counter.baseAspect = null; } if (an) an.aspect = a; });

    async function start() {
      stop(true);
      try {
        const cam = await openCam(facing, wantWide()); stream = cam.stream; showZoom(wrap, cam);
      } catch (e) { cue(e && e.name === 'NotAllowedError' ? 'Camera permission was declined. Allow it in your browser settings to count reps.' : 'No camera available on this device.', true); return; }
      video.srcObject = stream; await video.play().catch(() => {});
      rotate(0);
      try { await load(); } catch { cue('The pose tracker could not load. Check your connection once, then it works offline.', true); return; }
      counter = counter || new RepCounter(key, { aspect: video.videoWidth / video.videoHeight || 4 / 3, exId, strict });
      counter.aspect = video.videoWidth / video.videoHeight || 4 / 3; counter.baseAspect = null; counter.rot = rot;
      an = an || new SetAnalyzer(exId); an.aspect = counter.aspect; an.rot = rot;
      cue('Get into position — counting starts when you move', true);
      stopped = false; loop();
    }
    function loop() {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      if (video.readyState < 2) return;
      const ts = performance.now();
      if (ts - lastTs < 45) return; // ~20 fps is plenty
      lastTs = ts;
      let res; const d0 = performance.now();
      try { res = landmarker.detectForVideo(video, ts); } catch { return; }
      perf.frames++; if (perf.ms.length < 6000) perf.ms.push(performance.now() - d0);
      const who = lock.pick(res?.landmarks), lm = who >= 0 ? res.landmarks[who] : null, wl = who >= 0 ? res.worldLandmarks?.[who] : null;
      draw(lm);
      if (lm) rec(ts, lm, wl);
      if (frozen != null) return;
      replay.frame(ts, lm, wl, rot, video.videoWidth / video.videoHeight || 4 / 3);
      if (lm) { perf.seen++; if (perf.vis.length < 6000) perf.vis.push([11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].reduce((t, i) => t + (lm[i].visibility ?? 1), 0) / 12); }
      const e0 = performance.now(); an?.frame(ts, lm, wl); if (perf.eng.length < 6000) perf.eng.push(performance.now() - e0);
      if (dbg && perf.frames % 5 === 0) dbg.textContent = debugText();
      if (!first && counter && counter.reps === 0) setup.update(ts, lm, wl, counter.baseAspect || video.videoWidth / video.videoHeight || 4 / 3, rot); else setup.finish();
      setup.angle(ts, lm, wl, counter?.baseAspect || video.videoWidth / video.videoHeight || 4 / 3, rot);
      if (!lm) { cue('Step back so your whole body is in view'); return; }
      const out = counter.update(lm.map(p => ({ ...p, visibility: p.visibility ?? 1 })), ts, wl);
      if (out.event === 'rep') { an?.rep(ts, { depth: out.depth ?? null }); replay.mark(ts, 'rep', { cue: out.cue || '', n: counter.reps, side: sideName }); }
      else if (out.event === 'partial' || out.event === 'wrong') replay.mark(ts, out.event, { cue: out.cue || '', side: sideName });
      if (out.visible && !seenAt) seenAt = ts;
      if (seenAt && counter.reps + counter.wrong + counter.partials === 0 && ts - seenAt > 15000 && ts - seenAt < 15100) cue('Not counting? If the picture is sideways, tap the rotate button.', true);
      if (!out.visible) { cue(out.cue); return; }
      if (out.event === 'rep') {
        countEl.innerHTML = String(counter.reps).replace(/\d/g, d => `<i class="d">${d}</i>`); countEl.parentElement.classList.remove('pop'); void countEl.offsetWidth; countEl.parentElement.classList.add('pop');
        beep && beep(out.cue ? 520 : 880, 90);
        if (counter.reps === target) cue('Target reached!', true);
        else if (out.cue) cue(out.cue, true); else cue('Good rep', true);
      } else if (out.event === 'wrong') {
        cue(out.cue, true); beep && beep(220, 220);
        ncEl.hidden = false; ncEl.textContent = `${counter.wrong} not counted: wrong variation`;
        wrap.classList.remove('nope'); void wrap.offsetWidth; wrap.classList.add('nope');
      } else if (out.event === 'partial') { cue(out.cue, true); beep && beep(330, 120); }
      else if (out.event === 'ignored' && out.cue) cue(out.cue);
    }
    function debugText() {
      const sec = (performance.now() - perf.t0) / 1000, last = an?.reps.at(-1);
      return `${delegate || '?'} ${loadedModel} · ${(perf.frames / sec).toFixed(0)} fps · pose ${pct(perf.ms, 0.5)}/${pct(perf.ms, 0.95)} ms\nin view ${Math.round(100 * perf.seen / Math.max(1, perf.frames))}% · joints ${perf.vis.length ? (perf.vis.at(-1)).toFixed(2) : '-'}` +
        (last ? `\nrep ${last.i}: ${last.seen ? `range ${last.rom}° (${last.src}) down ${last.lower ?? '-'}s up ${last.lift ?? '-'}s${last.lr != null ? ` L-R ${last.lr}°` : ''}` : last.why}` : '');
    }
    // the set's movement summary (both sides for one-sided exercises) and a diagnostics record
    function finish(counted) {
      // hand the recording to the replay (kept in memory until the next camera set)
      let rid = null;
      if (replay.duration > 2) { replay.analysis = [...(firstAn?.reps || []), ...(an?.reps || [])]; replay.id = rid = Date.now(); setLastReplay(replay); }
      const bio = an ? an.summary() : null, bioA = firstAn ? firstAn.summary() : null;
      const notes = [...(bioA?.notes || []), ...(bio?.notes || [])];
      const gap = compareSides(bioA, bio); if (gap) notes.unshift(gap);
      const best = notes.sort((a, b) => b.conf - a.conf).filter((n, i, a) => a.findIndex(m => m.id === n.id) === i).slice(0, 2);
      const sec = (performance.now() - perf.t0) / 1000;
      saveDiag({ at: Date.now(), ex: exId, model: loadedModel, delegate, rot, aspect: Math.round((video.videoWidth / video.videoHeight || 0) * 100) / 100, sec: Math.round(sec),
        fps: Math.round(perf.frames / Math.max(1, sec)), ms50: pct(perf.ms, 0.5), ms95: pct(perf.ms, 0.95), inView: Math.round(100 * perf.seen / Math.max(1, perf.frames)), vis: pct(perf.vis, 0.5), eng95: pct(perf.eng.map(x => x * 1000), 0.95),
        counted, counter: [first?.counter, counter].filter(Boolean).map(c => { const x = c.summary(); return { reps: x.reps, wrong: x.wrong, offPose: x.offPose, partials: x.partials, unseen: x.unseen, variant: x.variant, why: x.why }; }), sides: (bioA ? [[firstAn, bioA], [an, bio]] : [[an, bio]]).map(([z, b]) => b && { ...b, notes: undefined, repsList: z.reps.slice(0, 80) }), notes: best });
      return bio || bioA || rid ? { rom: bio?.rom ?? bioA?.rom, lower: bio?.lower ?? bioA?.lower, lift: bio?.lift ?? bioA?.lift, src: bio?.src ?? bioA?.src, notes: best.map(n => ({ id: n.id, conf: n.conf })), rid } : null;
    }
    function draw(lm) {
      const w = canvas.width = canvas.clientWidth * devicePixelRatio, h = canvas.height = canvas.clientHeight * devicePixelRatio;
      ctx.clearRect(0, 0, w, h);
      if (!lm) return;
      // map video coords (object-fit: cover) to canvas
      const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(w / vw, h / vh), ox = (w - vw * s) / 2, oy = (h - vh * s) / 2;
      const P = p => [ox + p.x * vw * s, oy + p.y * vh * s];
      ctx.lineWidth = 5 * devicePixelRatio; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.85)';
      for (const [a, b] of BONES) { if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue; const [x1, y1] = P(lm[a]), [x2, y2] = P(lm[b]); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
      ctx.fillStyle = '#f2552c';
      for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { if ((lm[i].visibility ?? 1) < 0.4) continue; const [x, y] = P(lm[i]); ctx.beginPath(); ctx.arc(x, y, 6 * devicePixelRatio, 0, 7); ctx.fill(); }
    }
    function stop(keep) {
      stopped = true; cancelAnimationFrame(raf);
      if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
      if (!keep) { wrap.remove(); removeEventListener('resize', onResize); }
    }
    wrap.addEventListener('click', async e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (e.target.closest('.cam-flip')) { facing = facing === 'user' ? 'environment' : 'user'; start(); return; }
      if (e.target.closest('.cam-zoom')) { setWide(!wantWide()); start(); return; }
      if (e.target.closest('.cam-rot')) { rotate(90); cue('Picture turned. Tap again until you\'re upright.', true); return; }
      if (act === 'cancel') { stop(); resolve(null); }
      if (act === 'side') {
        first = { counter }; firstAn = an; an = new SetAnalyzer(exId); an.aspect = firstAn?.aspect || 4 / 3; an.rot = rot; counter = new RepCounter(key, { aspect: counter?.baseAspect || counter?.aspect || 4 / 3, exId, strict }); counter.rot = rot; ncEl.hidden = true; sideName = 'right'; setLabels(); countEl.textContent = '0';
        e.target.closest('[data-act]').remove(); cue('Right side — counting', true); replay.mark(performance.now(), 'side', { side: 'right' });
      }
      const main = wrap.querySelector('.cam-main'), rep = wrap.querySelector('.cam-report'), wrongBtn = wrap.querySelector('.cam-wrong'), rn = wrap.querySelector('#cam-rn');
      const counted = () => (first ? first.counter.reps : 0) + (counter ? counter.reps : 0);
      if (act === 'report') { frozen = actual = counted(); rn.textContent = actual; main.hidden = true; wrongBtn.hidden = true; rep.hidden = false; wrap.querySelector('.cam-tip').hidden = true; return; }
      if (act === 'rminus' || act === 'rplus') { actual = Math.max(0, Math.min(300, actual + (act === 'rplus' ? 1 : -1))); rn.textContent = actual; return; }
      if (act === 'rback') { frozen = null; wrap.querySelector('.cam-tip').hidden = false; rep.hidden = true; main.hidden = false; wrongBtn.hidden = false; return; }
      if (act === 'rsend') {
        const btn = e.target.closest('button'); btn.disabled = true; btn.textContent = 'Sending…';
        const cur = counter ? counter.summary() : { reps: 0 };
        try { await report({ ex: exId, counted: frozen, actual, model: loadedModel, why: (counter ? counter.summary().why : []), rot, aspect: video.videoWidth / video.videoHeight || 4 / 3, frames: trace }); cue('Thanks. Sent to the coach.', true); }
        catch { cue('Couldn\'t send right now. Your number is still saved.', true); }
        const bio = finish(frozen);
        setTimeout(() => { stop(); resolve({ reps: actual, l: uni ? actual : undefined, r: undefined, summary: { ...cur, reps: actual, clean: Math.min(cur.clean ?? actual, actual), corrected: true, counted: frozen, bio } }); }, 700);
        return;
      }
      if (act === 'done') {
        const cur = counter ? counter.summary() : { reps: 0 };
        if (uni && first) {
          const a = first.counter.summary(), b = cur;
          const sum = { reps: Math.min(a.reps, b.reps), clean: Math.min(a.clean, b.clean), shallow: a.shallow + b.shallow, partials: a.partials + b.partials, line: a.line + b.line, wrong: (a.wrong || 0) + (b.wrong || 0), tech: Math.min(a.tech ?? 5, b.tech ?? 5) };
          sum.bio = finish(sum.reps); stop(); resolve({ reps: sum.reps, l: a.reps, r: b.reps, summary: sum });
        } else { cur.bio = finish(cur.reps); stop(); resolve({ reps: cur.reps, l: uni ? cur.reps : undefined, r: undefined, summary: cur }); }
      }
    });
    start();
  });
}

// ---------- Hold checker (placement test) ----------
// Times a hold only while the body is actually in the position; a break longer than a second resets the clock.
export { HOLDS, canHold } from './holds.js';
// Placement (proof): the clock resets if the hold breaks for over a second.
// Training (train: true): the clock only runs while in position, pauses when the shape breaks, and the set
// ends after 3 s out of position or, on a work set, at the target.
export function openHold({ exId, name, seconds, beep, say, train = false, calib = false }) {
  if (window.__leverFakeCam?.length) return Promise.resolve(window.__leverFakeCam.shift()); // automated tests only
  return new Promise(resolve => {
    const H = HOLDS[exId];
    const wrap = document.createElement('div'); wrap.className = 'cam';
    wrap.innerHTML = `<div class="cam-stage"><video playsinline muted></video><canvas></canvas>
      <div class="cam-top"><span class="cam-name"></span><span class="cam-btns">${ROT_BTN}${ZOOM_BTN}<button class="cam-flip" aria-label="Switch camera">Flip</button></span></div>
      <div class="cam-count"><b class="num">0</b><span class="cam-of">${train && calib ? 'seconds' : `of ${seconds} s`}</span></div>
      <div class="cam-cue" aria-live="polite">Loading the pose tracker…</div></div>
      <div class="cam-bar"><p class="cam-tip">${H.tip} Prop your phone 2–3 m away with your whole body in frame. The video never leaves your phone.</p>
      <div class="row"><button class="btn" data-act="cancel">Cancel</button><button class="btn grow" data-act="fail">${train ? 'Stop here' : 'I couldn\'t hold it'}</button></div></div>`;
    document.body.append(wrap);
    const video = wrap.querySelector('video'), canvas = wrap.querySelector('canvas'), cx = canvas.getContext('2d');
    const countEl = wrap.querySelector('.cam-count b'), cueEl = wrap.querySelector('.cam-cue');
    wrap.querySelector('.cam-name').textContent = name;
    let facing = 'user', stream = null, raf = 0, stopped = false, lastTs = -1, held = 0, lastOk = 0, startedAt = 0, best = 0, done = false, lastSay = 0, breaks = 0, prevTs = 0, wasOk = false, inPos = false;
    // 3D replay of the hold (in memory and on this device only)
    const replay = new ReplayRecorder({ exId, name });
    const keep = secs => {
      if (replay.duration < 2 || !replay.marks.some(m => m.type === 'in')) return null;
      replay.mark(performance.now(), 'end'); replay.hold = { seconds: Math.floor(secs), breaks }; replay.analysis = []; replay.id = Date.now(); setLastReplay(replay); return replay.id;
    };
    const finish = (secs, passed) => { if (done) return; done = true; stop(); resolve({ seconds: Math.floor(secs), passed, breaks, rid: keep(secs) }); };
    let rot = getRot(); const stage = wrap.querySelector('.cam-stage');
    const lock = new PersonLock(); let setup = null;
    const onResize = () => placeRotated(stage, [video, canvas], rot, facing === 'user'); addEventListener('resize', onResize);
    const show = s => { countEl.innerHTML = String(s).replace(/\d/g, d => `<i class="d">${d}</i>`); };
    const speak = speaker(say);
    const cue = (t, force) => { if (cueEl.textContent !== t || force) speak(t, force); cueEl.textContent = t; };
    setup = setupCheck(stage, speak, exId, holdView(H));
    async function start() {
      stop(true);
      try { const cam = await openCam(facing, wantWide()); stream = cam.stream; showZoom(wrap, cam); }
      catch (e) { cue(e && e.name === 'NotAllowedError' ? 'Camera permission was declined. Allow it in your browser settings to prove this hold.' : 'No camera available on this device.'); return; }
      video.srcObject = stream; await video.play().catch(() => {});
      placeRotated(stage, [video, canvas], rot, facing === 'user');
      try { await load(); } catch { cue('The pose tracker could not load. Check your connection once, then it works offline.'); return; }
      cue(H.cue); stopped = false; loop();
    }
    function loop() {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      if (video.readyState < 2) return;
      const ts = performance.now(); if (ts - lastTs < 60) return; lastTs = ts;
      let res; try { res = landmarker.detectForVideo(video, ts); } catch { return; }
      const who = lock.pick(res?.landmarks), lm = who >= 0 ? res.landmarks[who] : null, wl = who >= 0 ? res.worldLandmarks?.[who] : null; draw(lm);
      const asp = video.videoWidth / video.videoHeight || 4 / 3, up = lm && uprightPose(lm, null, asp, rot);
      const g = up && geom(up.lm, up.aspect);
      const ok = !!(g && H.ok(g));
      replay.frame(ts, lm, wl, rot, asp);
      if (ok !== inPos) { inPos = ok; replay.mark(ts, ok ? 'in' : 'out'); }
      if (ok || startedAt) setup.finish(); else setup.update(ts, lm, wl, asp, rot);
      setup.angle(ts, lm, wl, asp, rot);
      if (train) {
        const dt = prevTs ? Math.min(0.25, (ts - prevTs) / 1000) : 0; prevTs = ts;
        if (ok) { if (!startedAt) startedAt = ts; held += dt; lastOk = ts; if (!wasOk && held > 0.5) cue('Back in position, clock running'); }
        else if (startedAt && wasOk) { breaks++; }
        wasOk = ok;
        const sec = Math.floor(held); show(sec);
        if (ok) { if (sec > 0 && sec % 5 === 0 && ts - lastSay > 1500) { beep && beep(660, 60); lastSay = ts; } if (ts - lastOk < 100 && held > 0.5) cue(!calib && sec >= seconds - 5 ? 'Almost there, hold it!' : 'Holding, keep the shape'); }
        else if (startedAt) { const out = (ts - lastOk) / 1000; cue(`Clock paused. ${H.cue}`); if (out > 3) { beep && beep(330, 200); cue('Set over', true); setTimeout(() => finish(held, true), 500); stopped = true; } }
        else cue(g ? H.cue : 'Step back so your whole body is in view');
        if (!calib && !done && held >= seconds) { beep && beep(988, 220); cue('Target reached!', true); stopped = true; setTimeout(() => finish(held, true), 900); }
        return;
      }
      if (ok) { if (!startedAt) startedAt = ts; lastOk = ts; held = (ts - startedAt) / 1000; }
      else if (startedAt && ts - lastOk > 1000) { best = Math.max(best, held); startedAt = 0; held = 0; cue('Hold broke — get back into position and it restarts'); }
      const sec = Math.floor(held); show(sec);
      if (ok) { cue(sec >= seconds - 5 ? 'Almost there — hold it!' : 'Holding — keep the shape'); if (sec > 0 && sec % 5 === 0 && ts - lastSay > 1500 && sec < seconds) { beep && beep(660, 60); lastSay = ts; } }
      else if (!startedAt) cue(g ? H.cue : 'Step back so your whole body is in view');
      if (!done && held >= seconds) { done = true; beep && beep(988, 220); cue('Proven!', true); setTimeout(() => { stop(); resolve({ seconds: Math.floor(held), passed: true, rid: keep(held) }); }, 900); }
    }
    function draw(lm) {
      const w = canvas.width = canvas.clientWidth * devicePixelRatio, h = canvas.height = canvas.clientHeight * devicePixelRatio;
      cx.clearRect(0, 0, w, h); if (!lm) return;
      const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(w / vw, h / vh), ox = (w - vw * s) / 2, oy = (h - vh * s) / 2, P = p => [ox + p.x * vw * s, oy + p.y * vh * s];
      cx.lineWidth = 5 * devicePixelRatio; cx.lineCap = 'round'; cx.strokeStyle = startedAt ? 'rgba(80,220,140,.9)' : 'rgba(255,255,255,.85)';
      for (const [a, b] of BONES) { if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue; const [x1, y1] = P(lm[a]), [x2, y2] = P(lm[b]); cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x2, y2); cx.stroke(); }
    }
    function stop(keep) { stopped = true; cancelAnimationFrame(raf); if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } if (!keep) { wrap.remove(); removeEventListener('resize', onResize); } }
    wrap.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (e.target.closest('.cam-flip')) { facing = facing === 'user' ? 'environment' : 'user'; start(); return; }
      if (e.target.closest('.cam-zoom')) { setWide(!wantWide()); start(); return; }
      if (e.target.closest('.cam-rot')) { rot = (rot + 90) % 360; setRot(rot); onResize(); cue('Picture turned. Tap again until you\'re upright.'); return; }
      if (act === 'cancel') { stop(); resolve(null); }
      if (act === 'fail') { if (train) finish(held, true); else { const sec = Math.max(best, held); stop(); resolve({ seconds: Math.floor(sec), passed: false, rid: keep(sec) }); } }
    });
    start();
  });
}
