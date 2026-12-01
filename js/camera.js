// Camera rep counter. Runs Google MediaPipe Pose Landmarker entirely on the device:
// video never leaves the phone and nothing is recorded.
import { RepCounter, profileFor } from './repcount.js';

let landmarker = null, loading = null;
const base = new URL('../', import.meta.url).href;

export function cameraSupported() {
  try { return !!navigator.mediaDevices?.getUserMedia && window.self === window.top && /^https:|^http:\/\/localhost/.test(location.href); } catch { return false; }
}
export const canCount = exId => !!profileFor(exId);

async function load() {
  if (landmarker) return landmarker;
  if (loading) return loading;
  loading = (async () => {
    const v = await import(base + 'vendor/mediapipe/vision_bundle.mjs');
    const fs = await v.FilesetResolver.forVisionTasks(base + 'vendor/mediapipe/wasm');
    const opts = d => ({ baseOptions: { modelAssetPath: base + 'vendor/models/pose_landmarker_lite.task', delegate: d }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    try { landmarker = await v.PoseLandmarker.createFromOptions(fs, opts('GPU')); }
    catch { landmarker = await v.PoseLandmarker.createFromOptions(fs, opts('CPU')); }
    return landmarker;
  })();
  try { return await loading; } catch (e) { loading = null; throw e; }
}

const BONES = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];

// Opens a full-screen counter. Resolves with { reps, l, r, summary } or null if cancelled.
export function openCounter({ exId, name, target, uni, beep, say }) {
  return new Promise(resolve => {
    const key = profileFor(exId);
    const wrap = document.createElement('div');
    wrap.className = 'cam';
    wrap.innerHTML = `<div class="cam-stage"><video playsinline muted></video><canvas></canvas>
      <div class="cam-top"><span class="cam-name"></span><button class="cam-flip" aria-label="Switch camera">Flip</button></div>
      <div class="cam-count"><b class="num">0</b><span class="cam-of"></span></div>
      <div class="cam-cue" aria-live="polite">Loading the pose tracker…</div></div>
      <div class="cam-bar"><p class="cam-tip">Turn your phone sideways, prop it on the floor 2–3 m away and film side-on with your whole body in frame. The video never leaves your phone.</p>
      <div class="row"><button class="btn" data-act="cancel">Cancel</button>${uni ? '<button class="btn" data-act="side">Switch to right side</button>' : ''}<button class="btn pri grow" data-act="done">Use this count</button></div></div>`;
    document.body.append(wrap);
    const video = wrap.querySelector('video'), canvas = wrap.querySelector('canvas'), ctx = canvas.getContext('2d');
    const countEl = wrap.querySelector('.cam-count b'), cueEl = wrap.querySelector('.cam-cue'), nameEl = wrap.querySelector('.cam-name'), ofEl = wrap.querySelector('.cam-of');
    let facing = 'user', stream = null, raf = 0, counter = null, sideName = uni ? 'left' : '', first = null, lastCue = 0, stopped = false, lastTs = -1;
    const setLabels = () => { nameEl.textContent = name + (uni ? ` · ${sideName} side` : ''); ofEl.textContent = `of ${target}`; };
    setLabels();
    const cue = (t, force) => { const n = performance.now(); if (!t) return; if (force || n - lastCue > 2500) { cueEl.textContent = t; lastCue = n; } };

    async function start() {
      stop(true);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 720 } }, audio: false });
      } catch (e) { cue(e && e.name === 'NotAllowedError' ? 'Camera permission was declined. Allow it in your browser settings to count reps.' : 'No camera available on this device.', true); return; }
      video.srcObject = stream; await video.play().catch(() => {});
      video.classList.toggle('mirror', facing === 'user');
      canvas.classList.toggle('mirror', facing === 'user');
      try { await load(); } catch { cue('The pose tracker could not load. Check your connection once, then it works offline.', true); return; }
      counter = counter || new RepCounter(key, { aspect: video.videoWidth / video.videoHeight || 4 / 3 });
      counter.aspect = video.videoWidth / video.videoHeight || 4 / 3;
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
      let res;
      try { res = landmarker.detectForVideo(video, ts); } catch { return; }
      const lm = res?.landmarks?.[0];
      draw(lm);
      if (!lm) { cue('Step back so your whole body is in view'); return; }
      const out = counter.update(lm.map((p, i) => ({ ...p, visibility: res.landmarks[0][i].visibility ?? 1 })), ts);
      if (!out.visible) { cue(out.cue); return; }
      if (out.event === 'rep') {
        countEl.innerHTML = String(counter.reps).replace(/\d/g, d => `<i class="d">${d}</i>`); countEl.parentElement.classList.remove('pop'); void countEl.offsetWidth; countEl.parentElement.classList.add('pop');
        beep && beep(out.cue ? 520 : 880, 90);
        if (counter.reps === target) say && say('Target reached!');
        if (out.cue) { cue(out.cue, true); say && counter.reps !== target && say(out.cue); } else cue('Good rep', true);
      } else if (out.event === 'partial') { cue(out.cue, true); beep && beep(330, 120); }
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
      if (!keep) wrap.remove();
    }
    wrap.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (e.target.closest('.cam-flip')) { facing = facing === 'user' ? 'environment' : 'user'; start(); return; }
      if (act === 'cancel') { stop(); resolve(null); }
      if (act === 'side') {
        first = { counter }; counter = new RepCounter(key, { aspect: counter?.aspect || 4 / 3 }); sideName = 'right'; setLabels(); countEl.textContent = '0';
        e.target.closest('[data-act]').remove(); say && say('Right side.'); cue('Right side — counting', true);
      }
      if (act === 'done') {
        const cur = counter ? counter.summary() : { reps: 0 };
        if (uni && first) {
          const a = first.counter.summary(), b = cur;
          const sum = { reps: Math.min(a.reps, b.reps), clean: Math.min(a.clean, b.clean), shallow: a.shallow + b.shallow, partials: a.partials + b.partials, line: a.line + b.line, tech: Math.min(a.tech ?? 5, b.tech ?? 5) };
          stop(); resolve({ reps: sum.reps, l: a.reps, r: b.reps, summary: sum });
        } else { stop(); resolve({ reps: cur.reps, l: uni ? cur.reps : undefined, r: undefined, summary: cur }); }
      }
    });
    start();
  });
}
