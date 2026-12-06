// Post-set 3D replay: the player. Full-screen, dark, cinematic: the set replays as a human figure in a studio,
// the camera glides around it and drops into slow motion at the bottom of every rep. The timeline shows every rep
// (clean, needs work, not counted); tap one to loop it. Drag to look around, pinch to zoom, double-tap to hand the
// camera back. "vs best" lays a hologram of the best rep over the one playing, in step.
import { buildReplay, poseAt, valueAt, syncTime, NJ, J_INDEX as I, lastReplay } from './replay-data.js';
import { ReplayRenderer, webgl2Ok, loadBody } from './replay3d.js';

let glOk = null;
export const replaySupported = () => (glOk ??= (typeof document !== 'undefined' && webgl2Ok()));
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ease = x => x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDamp = (a, b, k, dt) => { let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * (1 - Math.exp(-k * dt)); };
// which body part works, per movement: arms, legs, core
const HEAT = { push: [1, 0, 0.45], pike: [1, 0, 0.3], squat: [0, 1, 0.3], jump: [0.2, 1, 0.3], bridge: [0, 0.7, 1], hinge: [0, 0.8, 1] };

// The replay built from the last camera set (built once, on first use)
let built = null, builtFrom = null;
export function currentReplay() {
  const src = lastReplay(); if (!src) return null;
  // the recorder keeps compact arrays; they're unpacked only here, once
  if (builtFrom !== src) { built = buildReplay(src.raw ? { ...src.raw(), analysis: src.analysis, id: src.id } : src); builtFrom = src; }
  return built;
}

// a short video of the replay, to keep or share (made on the phone, never uploaded)
const clipType = () => { try { return ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || ''; } catch { return ''; } };
const clipOk = () => typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream && !!clipType();

function verdict(r) {
  if (r.type === 'partial') return ['bad', 'Half rep · not counted'];
  if (r.type === 'wrong') return ['bad', 'Wrong variation · not counted'];
  if (!r.ok) return ['warn', r.cue || 'Counted with a form note'];
  return ['ok', 'Clean rep'];
}

// ---------- the scene driver (shared by the full player and the small teaser) ----------
class Director {
  constructor(R, canvas, hud, { teaser = false, body } = {}) {
    this.R = R; this.teaser = teaser; this.hud = hud; this.ctx = hud?.getContext('2d');
    this.gl = new ReplayRenderer(canvas, { scale: teaser ? 0.75 : 0.9, maxScale: 1, reflections: true, body });
    this.P = new Float32Array(NJ * 3); this.Q = new Float32Array(NJ * 3); this.tmp = new Float32Array(NJ * 3); this.reps = R.reps; this.focus = null;
    // fit the body to this person's proportions once, from poses across the set
    const [fa, fb] = this.window(), samples = []; for (let k = 0; k < 80; k++) { const t = fa + (fb - fa) * k / 79, Pk = new Float32Array(NJ * 3); if (poseAt(R, t, Pk) > 0.5) samples.push(Pk); }
    if (samples.length) this.gl.poser.fit(samples);
    const reps = R.reps;
    this.t = reps.length ? Math.max(R.t0, reps[0].t0 - 500) : R.t0;
    this.playing = true; this.speed = 1; this.view = reduced() ? 'side' : 'cinema'; this.trails = false; this.ghost = false; this.focus = null;
    const b = R.bounds, cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const rad = Math.max(0.6, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2);
    this.home = { x: cx, y: Math.min(1.0, (b.min[1] + b.max[1]) / 2), z: cz, rad };
    this.cam = { yaw: R.sideYaw + 2.2, pitch: 0.9, dist: rad * 9, tx: cx, ty: this.home.y, tz: cz };
    this.free = { yaw: 0, pitch: 0.2, dist: 0 };
    // the part of the screen the figure should fill: f = its share of the height, c = where its middle sits
    // (−1 top … 1 bottom); the player measures it between its panels
    this.frame = teaser ? { f: 0.82, c: -0.04 } : { f: 0.6, c: 0 };
    this.intro = teaser ? 1 : 0; this.clock = 0; this.flash = []; this.lastRep = null; this.angSide = 0;
    const h = R.key && HEAT[R.key] || [0.4, 0.4, 0.4]; this.heatW = h; this.snap = teaser;
    // lying down (push-ups, planks, bridges) on a phone held upright: a more end-on view fills the screen better
    this.lying = (b.max[1] - b.min[1]) < 0.75 * Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]);
  }
  repAt(t) { return this.reps.find(r => t >= r.t0 - 120 && t <= r.t1 + 120) || null; }
  window() {
    const R = this.R;
    if (this.focus) return [this.focus.t0 - 350, this.focus.t1 + 450];
    if (!this.reps.length) return R.span || [R.t0, R.t1];
    return [Math.max(R.t0, this.reps[0].t0 - 600), Math.min(R.t1, this.reps.at(-1).t1 + 700)];
  }
  // slow motion around the bottom of each rep (bullet time); 1 = normal speed
  bullet(t) {
    if (this.view !== 'cinema' && !this.focus) return 1;
    let s = 1;
    for (const r of this.reps) { if (r.type !== 'rep') continue; const d = (t - r.tb) / 260; s = Math.min(s, 1 - 0.72 * Math.exp(-d * d)); }
    return s;
  }
  sweep(t) {   // camera swing during the slow motion, -1..1 envelope
    let e = 0; for (const r of this.reps) { if (r.type !== 'rep') continue; const d = (t - r.tb) / 520; e = Math.max(e, Math.exp(-d * d)); } return e;
  }
  step(dtReal) {
    const R = this.R, dt = Math.min(0.1, dtReal);
    this.clock += dt;
    if (this.intro < 1) this.intro = Math.min(1, this.intro + dt / 1.7);
    const [w0, w1] = this.window();
    if (this.playing && this.intro > 0.55) {
      this.t += dt * 1000 * this.speed * this.bullet(this.t);
      if (this.t > w1) { this.t = w0; this.flash = []; this.lastRep = null; }
    }
    if (this.t < w0 - 1000) this.t = w0;
    const t = this.t;
    const vis = poseAt(R, t, this.P);
    // working-muscle glow: how deep into the current rep the body is
    const rep = this.repAt(t);
    let depth = 0;
    if (rep) {
      if (R.useH) { const top = valueAt(R, R.height, rep.t0), bot = valueAt(R, R.height, rep.tb), h = valueAt(R, R.height, t); depth = Math.max(0, Math.min(1, (h - top) / ((bot - top) || 1))); }
      else { const top = valueAt(R, R.ang, rep.t0), bot = valueAt(R, R.ang, rep.tb), a = valueAt(R, R.ang, t); depth = Math.max(0, Math.min(1, (a - top) / ((bot - top) || 1))); }
    }
    this.depth = depth; this.rep = rep;
    const g = this.gl; g.setPose(this.P, vis);
    g.heat = this.heatW.map(w => w * depth * depth);
    g.scan = this.intro >= 1 ? 9 : -0.05 + ease(Math.min(1, this.intro / 0.85)) * (R.bounds.max[1] + 0.15);
    // ghost of the best rep, in step with this one
    const best = R.best ? this.reps[R.best - 1] : null;
    let ga = 0;
    if (this.ghost && best && rep && rep !== best) {
      poseAt(R, syncTime(rep, best, t), this.Q);
      // stand it where this rep happens (same pelvis spot on the floor)
      poseAt(R, rep.tb, this.tmp); const ax = this.tmp[I.pelvis * 3], az = this.tmp[I.pelvis * 3 + 2];
      poseAt(R, best.tb, this.tmp); const dx = ax - this.tmp[I.pelvis * 3], dz = az - this.tmp[I.pelvis * 3 + 2];
      for (let k = 0; k < NJ; k++) { this.Q[k * 3] += dx; this.Q[k * 3 + 2] += dz; }
      ga = 0.85;
    }
    this.ga = damp(this.ga || 0, ga, 8, dt); g.setGhost(this.ga > 0.01 ? this.Q : null, this.ga);
    // rep completion pop
    if (rep && t >= rep.t1 - 40 && this.lastRep !== rep) { this.lastRep = rep; if (!this.teaser) this.flash.push({ rep, at: this.clock }); }
    this.camera(dt);
  }
  camera(dt) {
    const R = this.R, c = this.cam, h = this.home, P = this.P;
    const px = P[I.pelvis * 3], py = P[I.pelvis * 3 + 1], pz = P[I.pelvis * 3 + 2];
    let yaw, pitch, dist, ty = h.y * 0.6 + Math.min(py, 1.1) * 0.4;
    const sw = this.sweep(this.t), side = R.sideYaw, wob = Math.sin(this.clock * 0.21);
    const toward = Math.sign(Math.sin(R.camYaw - side)) || 1, front = side + Math.PI / 2 * toward;
    // distance that fits the whole set in the frame, whatever the screen's shape (a phone held upright is narrow)
    const fit = (y, p) => this.fit(y, p, ty);
    switch (this.view) {
      case 'phone': yaw = R.camYaw; pitch = 0.08; dist = fit(yaw, pitch); break;   // where the phone stood
      case 'side': yaw = side; pitch = 0.12; dist = fit(yaw, pitch); break;
      case 'front': yaw = front; pitch = 0.16; dist = fit(yaw, pitch); break;
      case 'top': yaw = side + 0.001; pitch = 1.3; ty = 0.2; dist = fit(yaw, pitch); break;
      case 'free': yaw = this.free.yaw; pitch = this.free.pitch; dist = this.free.dist; break;
      default: // cinema: a slow drift around a three-quarter view; it swings and leans in at each rep's bottom
        { const narrowLying = this.lying && this.gl.c.clientWidth < this.gl.c.clientHeight, dir = this.lying ? (Math.sign(Math.sin(R.headYaw - side)) || 1) : toward;
          yaw = side + dir * ((narrowLying ? 0.95 : 0.55) + wob * 0.22) + sw * 0.4 * (this.reps.indexOf(this.rep) % 2 ? -1 : 1); }
        pitch = 0.2 + 0.08 * Math.sin(this.clock * 0.13) - sw * 0.1;
        dist = fit(yaw, pitch) * (1 - sw * 0.1);
    }
    this.fitDist = fit(c.yaw, c.pitch);
    if (this.intro < 1) { const e = ease(this.intro); yaw += (1 - e) * 1.6; pitch += (1 - e) * 0.6; dist *= 1 + (1 - e) * 0.9; }
    const k = this.snap ? 1e6 : this.view === 'free' ? 14 : this.intro < 1 ? 5 : 2.2; this.snap = false;
    c.yaw = angDamp(c.yaw, yaw, k, dt); c.pitch = damp(c.pitch, pitch, k, dt); c.dist = damp(c.dist, dist, k, dt);
    c.tx = damp(c.tx, h.x * 0.5 + px * 0.5, 3, dt); c.ty = damp(c.ty, ty, 3, dt); c.tz = damp(c.tz, h.z * 0.5 + pz * 0.5, 3, dt);
    const cp = Math.cos(c.pitch);
    const eye = [c.tx + Math.sin(c.yaw) * cp * c.dist, Math.max(0.06, c.ty + Math.sin(c.pitch) * c.dist), c.tz + Math.cos(c.yaw) * cp * c.dist];
    // centre the figure in the free space: slide the camera along its own up direction
    const fx = c.tx - eye[0], fy = c.ty - eye[1], fz = c.tz - eye[2], fl = Math.hypot(fx, fy, fz) || 1, f = [fx / fl, fy / fl, fz / fl];
    const rl = Math.hypot(f[2], f[0]) || 1, r = [-f[2] / rl, 0, f[0] / rl], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const sh = this.frame.c * c.dist * Math.tan(18 * Math.PI / 180);
    const tg = [c.tx + u[0] * sh, c.ty + u[1] * sh, c.tz + u[2] * sh];
    this.gl.setCamera([eye[0] + u[0] * sh, Math.max(0.06, eye[1] + u[1] * sh), eye[2] + u[2] * sh], tg, 36);
  }
  // camera distance that frames the whole set from this direction, whatever the screen's shape
  fit(yaw, pitch, ty) {
    const b = this.R.bounds, h = this.home, cv = this.gl.c, asp = (cv.clientWidth || 16) / (cv.clientHeight || 9), th = Math.tan(18 * Math.PI / 180);
    const cp = Math.cos(pitch), back = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
    const r = [Math.cos(yaw), 0, -Math.sin(yaw)], u = [back[1] * r[2] - back[2] * r[1], back[2] * r[0] - back[0] * r[2], back[0] * r[1] - back[1] * r[0]];
    let need = 0.5;
    for (const X of [b.min[0], b.max[0]]) for (const Y of [b.min[1], b.max[1]]) for (const Z of [b.min[2], b.max[2]]) {
      const d = [X - h.x, Y - ty, Z - h.z], x = Math.abs(d[0] * r[0] + d[2] * r[2]), y = Math.abs(d[0] * u[0] + d[1] * u[1] + d[2] * u[2]), z = d[0] * back[0] + d[1] * back[1] + d[2] * back[2];
      need = Math.max(need, x / (th * asp * 0.92) + z, y / (th * this.frame.f) + z);   // fit the free space between the panels
    }
    return need * 1.05;
  }
  draw() {
    const t0 = performance.now();
    this.gl.render(this.clock);
    if (this.ctx) this.overlay();
    return performance.now() - t0;
  }
  // 2D layer drawn in 3D: motion trails, the joint angle, rep pops
  overlay() {
    const cv = this.hud, x = this.ctx, dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    if (this.intro < 1 || this.gl.vis < 0.3) return;
    const R = this.R, pr = p => this.gl.project(p);
    // trails: hips (orange) and chest (sky), the last 1.4 s
    if (this.trails) {
      for (const [j, col] of [[I.pelvis, '242,85,44'], [I.neck, '140,212,255']]) {
        const pts = [];
        for (let k = 0; k <= 42; k++) {
          const tt = this.t - k * 34; if (tt < R.t0) break;
          poseAt(R, tt, this.tmp); const p = pr([this.tmp[j * 3], this.tmp[j * 3 + 1], this.tmp[j * 3 + 2]]); if (p) pts.push(p);
        }
        x.lineCap = 'round'; x.lineJoin = 'round';
        for (let k = 1; k < pts.length; k++) {
          const a = 1 - k / pts.length; x.strokeStyle = `rgba(${col},${(a * a * 0.85).toFixed(3)})`; x.lineWidth = 1 + a * 4;
          x.beginPath(); x.moveTo(pts[k - 1][0], pts[k - 1][1]); x.lineTo(pts[k][0], pts[k][1]); x.stroke();
        }
        if (pts[0]) { x.fillStyle = `rgb(${col})`; x.shadowColor = `rgba(${col},0.9)`; x.shadowBlur = 12; x.beginPath(); x.arc(pts[0][0], pts[0][1], 4, 0, 7); x.fill(); x.shadowBlur = 0; }
      }
    }
    // the counted joint's angle, on the side nearer the camera
    if (R.joint && !R.useH) {
      const J = this.P, eye = this.gl.eye, g = s => { const n = I[s]; return [J[n * 3], J[n * 3 + 1], J[n * 3 + 2]]; };
      const dl = Math.hypot(...g('l' + R.joint[1]).map((v, i) => v - eye[i])), dr = Math.hypot(...g('r' + R.joint[1]).map((v, i) => v - eye[i]));
      this.angSide = damp(this.angSide, dl < dr ? 0 : 1, 6, 1 / 60);
      const s = this.angSide < 0.5 ? 'l' : 'r', A = g(s + R.joint[0]), B = g(s + R.joint[1]), C = g(s + R.joint[2]);
      const u = A.map((v, i) => v - B[i]), w = C.map((v, i) => v - B[i]), lu = Math.hypot(...u), lw = Math.hypot(...w);
      const un = u.map(v => v / lu), wn = w.map(v => v / lw), ang = Math.acos(Math.max(-1, Math.min(1, un[0] * wn[0] + un[1] * wn[1] + un[2] * wn[2])));
      const rr = Math.min(0.13, lu * 0.45, lw * 0.45), arc = [];
      for (let k = 0; k <= 24; k++) {
        const f = k / 24, s1 = Math.sin((1 - f) * ang) / (Math.sin(ang) || 1), s2 = Math.sin(f * ang) / (Math.sin(ang) || 1);
        const d = un.map((v, i) => v * s1 + wn[i] * s2), p = pr(B.map((v, i) => v + d[i] * rr)); if (p) arc.push(p);
      }
      const pb = pr(B);
      if (pb && arc.length > 2) {
        const deep = this.depth > 0.85, col = deep ? (this.rep?.ok ? '69,196,140' : '240,166,70') : '255,255,255';
        x.fillStyle = `rgba(${deep ? col : '242,85,44'},0.22)`; x.beginPath(); x.moveTo(pb[0], pb[1]); arc.forEach(p => x.lineTo(p[0], p[1])); x.closePath(); x.fill();
        x.strokeStyle = `rgba(${col},0.95)`; x.lineWidth = 2.5; x.beginPath(); arc.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke();
        const m = arc[arc.length >> 1], dx = m[0] - pb[0], dy = m[1] - pb[1], dl2 = Math.hypot(dx, dy) || 1;
        const lx = m[0] + dx / dl2 * 26, ly = m[1] + dy / dl2 * 26;
        x.font = '800 26px "Big Shoulders", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.lineWidth = 5; x.strokeStyle = 'rgba(10,17,28,0.85)'; const txt = Math.round(ang * 180 / Math.PI) + '°';
        x.strokeText(txt, lx, ly); x.fillStyle = `rgb(${col})`; x.fillText(txt, lx, ly);
      }
    }
    // rep pops: rise from above the head and fade
    const head = [this.P[I.head * 3], this.P[I.head * 3 + 1] + 0.32, this.P[I.head * 3 + 2]], ph = pr(head);
    this.flash = this.flash.filter(f => this.clock - f.at < 1.3);
    for (const f of this.flash) {
      if (!ph) break;
      const a = (this.clock - f.at) / 1.3, [cls, txt] = verdict(f.rep), col = cls === 'ok' ? '69,196,140' : cls === 'warn' ? '240,166,70' : '242,85,44';
      const yy = ph[1] - ease(Math.min(1, a * 1.6)) * 34, al = a < 0.15 ? a / 0.15 : 1 - Math.max(0, (a - 0.6) / 0.4);
      x.globalAlpha = Math.max(0, al); x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '800 40px "Big Shoulders", "Arial Narrow", sans-serif'; x.fillStyle = `rgb(${col})`; x.shadowColor = `rgba(${col},0.7)`; x.shadowBlur = 18;
      x.fillText(f.rep.type === 'rep' ? `${f.rep.n || f.rep.k}` : '✕', ph[0], yy);
      x.shadowBlur = 0; x.font = '700 13px Figtree, system-ui, sans-serif'; x.fillStyle = 'rgba(237,241,246,0.92)'; x.fillText(txt, ph[0], yy + 24);
      x.globalAlpha = 1;
    }
  }
  destroy() { this.gl.destroy(); }
}

// ---------- full-screen player ----------
export async function openReplay(R = currentReplay(), { title = '', onClose } = {}) {
  if (!R || !replaySupported() || document.querySelector('.rp:not(.out)')) return null;   // one player at a time
  let raf = 0, alive = true, D = null;
  const key = e => {
    if (e.key === 'Escape') close();
    else if (e.key === ' ' && D && (e.target === document.body || e.target.closest?.('.rp-hud'))) { e.preventDefault(); setPlay(!D.playing); }
  };
  let measure = null, ro = null;
  function close() {
    if (!alive) return; alive = false; cancelAnimationFrame(raf); removeEventListener('keydown', key);
    if (measure) removeEventListener('resize', measure); ro?.disconnect();
    D?.destroy(); el.classList.add('out'); document.documentElement.classList.remove('rp-open');
    setTimeout(() => el.remove(), 260); onClose && onClose();
  }
  const fail = msg => { el.innerHTML = `<div class="rp-fail"><p>${esc(msg)}</p><button class="btn">Close</button></div>`; el.querySelector('button').onclick = close; return { close }; };
  // the player opens at once; the body model (cached after the first time) loads behind a short note
  const el = document.createElement('div'); el.className = 'rp loading'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '3D replay');
  el.innerHTML = '<p class="rp-load">Loading 3D replay…</p>';
  document.body.append(el); document.documentElement.classList.add('rp-open'); addEventListener('keydown', key);
  let body; try { body = await loadBody(); } catch { return fail('The 3D body could not load. Check your connection once; after that it works offline.'); }
  if (!alive) return null;
  el.classList.remove('loading');
  const reps = R.reps, counted = reps.filter(r => r.type === 'rep').length;
  el.innerHTML = `<canvas class="rp-gl"></canvas><canvas class="rp-hud" aria-hidden="true"></canvas>
    <div class="rp-top"><button class="rp-x" aria-label="Close replay"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <div class="rp-title"><b>${esc(title || R.name || 'Your set')}</b><span>3D replay · ${R.hold ? `${R.hold.seconds} s hold` : `${counted} rep${counted === 1 ? '' : 's'}`}</span></div>
      ${R.best ? `<button class="rp-best" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/></svg>Best rep</button>` : ''}</div>
    <div class="rp-rep" aria-live="polite"><div class="rp-rhead"><b class="rp-n num"></b><span class="rp-v"></span></div><div class="rp-st"></div></div>
    <div class="rp-bot">
      <div class="rp-tl" role="slider" aria-label="Replay position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0"><div class="rp-track">${reps.map((r, k) => `<button class="rp-tick ${verdict(r)[0]}${r.i === R.best ? ' best' : ''}" data-k="${k}" style="left:0" aria-label="${r.k ? `Rep ${r.k}` : 'Not counted'}: ${esc(verdict(r)[1])}"></button>`).join('')}<i class="rp-head"></i></div></div>
      <div class="rp-ctl">
        <button class="rp-play" aria-label="Pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-pause" d="M8 5v14M16 5v14"/><path class="i-play" d="M7 4.5v15l12.5-7.5z"/></svg></button>
        <div class="rp-seg rp-speed" role="group" aria-label="Speed">${[[0.25, '¼×'], [0.5, '½×'], [1, '1×']].map(([v, l]) => `<button data-s="${v}" aria-pressed="${v === 1}">${l}</button>`).join('')}</div>
        <div class="rp-seg rp-view" role="group" aria-label="Camera">${[['cinema', 'Cinema'], ['phone', 'Phone'], ['side', 'Side'], ['front', 'Front'], ['top', 'Top']].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>
        <div class="rp-tg"><button class="rp-trail" aria-pressed="false">Trails</button>${R.best && counted > 1 ? '<button class="rp-ghost" aria-pressed="false">vs best</button>' : ''}${clipOk() ? '<button class="rp-clip">Save clip</button>' : ''}</div>
      </div>
    </div>
    <p class="rp-hint">Drag to look around · pinch to zoom · double-tap for cinema</p>`;
  const $ = s => el.querySelector(s);
  try { D = new Director(R, $('.rp-gl'), $('.rp-hud'), { body }); }
  catch { return fail('3D replay needs a newer browser on this device.'); }
  const span = () => { const [a, b] = D.window(); return [a, b]; };
  const ticks = [...el.querySelectorAll('.rp-tick')], headEl = $('.rp-head'), tl = $('.rp-tl');
  const placeTicks = () => { const [a, b] = span(); ticks.forEach(tk => { const r = reps[+tk.dataset.k], f = (r.tb - a) / (b - a); tk.style.left = (f * 100).toFixed(2) + '%'; tk.hidden = f < 0 || f > 1; tk.setAttribute('aria-current', D.focus === r ? 'true' : 'false'); }); };
  const setView = v => { D.view = v; el.querySelectorAll('.rp-view button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); };
  setView(D.view); placeTicks();
  measure = () => {
    const H = el.clientHeight || 1, W = el.clientWidth || 1, top = $('.rp-top').getBoundingClientRect().bottom - 12;
    const card = W < H ? $('.rp-rep').getBoundingClientRect().bottom + 8 : 0, bot = $('.rp-bot').getBoundingClientRect().top + 24;
    const a = Math.max(top, card), b = Math.max(a + 80, bot);
    D.frame = { f: Math.max(0.3, (b - a) / H), c: ((a + b) / 2 - H / 2) / (H / 2) };
  };
  measure(); addEventListener('resize', measure); ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null; ro?.observe($('.rp-rep'));
  // rep card
  let shownRep;
  const repCard = () => {
    const r = D.rep || D.focus;
    if (r === shownRep) return; shownRep = r;
    const card = $('.rp-rep');
    if (R.hold) {   // a hold: one card for the whole thing
      const h = R.hold, vv = card.querySelector('.rp-v');
      card.querySelector('.rp-n').textContent = `${h.seconds} second${h.seconds === 1 ? '' : 's'}`;
      vv.className = 'rp-v ' + (h.breaks ? 'warn' : 'ok'); vv.textContent = h.breaks ? `Shape broke ${h.breaks} time${h.breaks > 1 ? 's' : ''}` : 'Held the shape the whole time';
      card.querySelector('.rp-st').innerHTML = h.line ? `<span><b class="num">${h.line}°</b>body line (180° is straight)</span>` : '';
      card.classList.add('on'); return;
    }
    if (!r) { card.classList.remove('on'); return; }
    const [cls, txt] = verdict(r), st = [];
    if (r.rom != null) st.push(`<span><b class="num">${r.rom}°</b>range</span>`);
    if (r.deep != null) st.push(`<span><b class="num">${r.deep}°</b>${esc(R.jointName || 'joint')} at the ${R.flex ? 'bottom' : 'top'}</span>`);
    if (r.dip != null) st.push(`<span><b class="num">${r.dip}°</b>knee at the bottom</span>`);
    if (r.air != null) st.push(`<span><b class="num">${r.air}</b>cm off the floor</span>`);
    if (r.lower != null) st.push(`<span><b class="num">${r.lower}s</b>down</span>`);
    if (r.lift != null) st.push(`<span><b class="num">${r.lift}s</b>up</span>`);
    card.querySelector('.rp-n').textContent = (r.k ? `Rep ${r.k}` : 'Not counted') + (r.side ? ' · ' + r.side : '');
    const vv = card.querySelector('.rp-v'); vv.className = 'rp-v ' + cls; vv.textContent = (r.i === R.best ? '★ Best · ' : '') + txt;
    card.querySelector('.rp-st').innerHTML = st.join('');
    card.classList.add('on');
  };
  // controls
  const playBtn = $('.rp-play'), setPlay = p => { D.playing = p; playBtn.classList.toggle('paused', !p); playBtn.setAttribute('aria-label', p ? 'Pause' : 'Play'); };
  playBtn.onclick = () => setPlay(!D.playing);
  el.querySelectorAll('.rp-speed button').forEach(b => b.onclick = () => { D.speed = +b.dataset.s; el.querySelectorAll('.rp-speed button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  el.querySelectorAll('.rp-view button').forEach(b => b.onclick = () => setView(b.dataset.v));
  $('.rp-trail').onclick = e => { D.trails = !D.trails; e.currentTarget.setAttribute('aria-pressed', String(D.trails)); };
  $('.rp-ghost')?.addEventListener('click', e => { D.ghost = !D.ghost; e.currentTarget.setAttribute('aria-pressed', String(D.ghost)); });
  const focusRep = r => {
    D.focus = D.focus === r ? null : r; if (D.focus) { D.t = D.focus.t0 - 300; D.lastRep = null; }
    $('.rp-best')?.setAttribute('aria-pressed', String(!!D.focus && D.focus.i === R.best)); placeTicks(); shownRep = undefined; setPlay(true);
  };
  $('.rp-best')?.addEventListener('click', () => focusRep(reps[R.best - 1]));
  ticks.forEach(tk => tk.addEventListener('click', e => { e.stopPropagation(); focusRep(reps[+tk.dataset.k]); }));
  // scrub
  let scrub = false;
  const seek = e => { const b = tl.getBoundingClientRect(), [a, z] = span(); D.t = a + Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (z - a); D.lastRep = D.repAt(D.t); };
  tl.addEventListener('pointerdown', e => { if (e.target.closest('.rp-tick')) return; scrub = true; tl.setPointerCapture(e.pointerId); seek(e); });
  tl.addEventListener('pointermove', e => { if (scrub) seek(e); });
  tl.addEventListener('pointerup', () => { scrub = false; });
  tl.addEventListener('keydown', e => { const [a, z] = span(); if (e.key === 'ArrowRight') D.t = Math.min(z, D.t + 500); if (e.key === 'ArrowLeft') D.t = Math.max(a, D.t - 500); });
  // orbit, pinch, double-tap
  const gl = $('.rp-hud'), pts = new Map(); let pinch0 = 0, lastTap = 0;
  const toFree = () => { if (D.view !== 'free') { D.free = { yaw: D.cam.yaw, pitch: D.cam.pitch, dist: D.cam.dist }; setView('free'); } };
  gl.addEventListener('pointerdown', e => {
    gl.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    const now = performance.now(); if (now - lastTap < 300 && pts.size === 1) setView(reduced() ? 'side' : 'cinema'); lastTap = now;
    el.classList.add('touched');
  });
  gl.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const [px, py] = pts.get(e.pointerId), dx = e.clientX - px, dy = e.clientY - py; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1 && Math.hypot(dx, dy) > 0.5) { toFree(); D.free.yaw -= dx * 0.009; D.free.pitch = Math.max(-0.05, Math.min(1.45, D.free.pitch + dy * 0.007)); }
    if (pts.size === 2) { toFree(); const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch0) D.free.dist = Math.max(D.fitDist * 0.35, Math.min(D.fitDist * 2.2, D.free.dist * pinch0 / d)); pinch0 = d; }
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
  gl.addEventListener('pointerup', up); gl.addEventListener('pointercancel', up);
  gl.addEventListener('wheel', e => { e.preventDefault(); toFree(); D.free.dist = Math.max(D.fitDist * 0.35, Math.min(D.fitDist * 2.2, D.free.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
  // loop
  let last = performance.now(), ariaRep;
  const frame = now => {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = (now - last) / 1000; last = now;
    D.step(dt); D.draw(); if (!clip) D.gl.adapt(dt * 1000); else clipFrame();
    const [a, b] = span(), pc = Math.max(0, Math.min(1, (D.t - a) / (b - a))) * 100; headEl.style.left = pc.toFixed(2) + '%';
    if (Math.abs(pc - (+tl.getAttribute('aria-valuenow'))) >= 5) tl.setAttribute('aria-valuenow', Math.round(pc));
    ticks.forEach(tk => tk.classList.toggle('now', reps[+tk.dataset.k] === D.rep));
    repCard();
    if (ariaRep !== D.rep) { ariaRep = D.rep; tl.setAttribute('aria-valuetext', D.rep ? (D.rep.k ? `Rep ${D.rep.k} of ${counted}` : 'A rep that wasn\'t counted') : 'Between reps'); }
  };
  raf = requestAnimationFrame(frame);
  $('.rp-x').onclick = () => close();
  // ---- save clip: the best rep (or the hold), cinematic, 3D and labels together, with a small Lever mark ----
  let clip = null, clipFile = null;
  const clipBtn = $('.rp-clip');
  function clipFrame() {
    const { cv, x, W, H } = clip, g = D.gl.c, hud = $('.rp-hud');
    x.drawImage(g, 0, 0, W, H); x.drawImage(hud, 0, 0, W, H);
    x.fillStyle = 'rgba(10,17,28,0.55)'; x.fillRect(0, H - 64, W, 64);
    x.font = '800 30px "Big Shoulders", "Arial Narrow", sans-serif'; x.fillStyle = '#edf1f6'; x.textBaseline = 'middle'; x.textAlign = 'left';
    x.fillText((title || R.name || 'Lever').toUpperCase(), 22, H - 32);
    x.textAlign = 'right'; x.fillStyle = '#f2552c'; x.fillText('LEVER', W - 22, H - 32);
    if (D.t >= clip.end || performance.now() - clip.at > 14000) clip.rec.state === 'recording' && clip.rec.stop();
  }
  clipBtn?.addEventListener('click', async () => {
    if (clipFile) {   // second tap: share it (a fresh tap, which the share sheet needs)
      try {
        if (navigator.canShare?.({ files: [clipFile] })) await navigator.share({ files: [clipFile], title: clipFile.name });
        else { const a = document.createElement('a'); a.href = URL.createObjectURL(clipFile); a.download = clipFile.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
      } catch {}
      return;
    }
    if (clip) return;
    const g = D.gl.c, W = Math.min(1080, Math.round(g.clientWidth * 2) & ~1), H = Math.round(W * g.clientHeight / g.clientWidth) & ~1;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
    const type = clipType(), stream = cv.captureStream(30), chunks = [];
    let rec; try { rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6 }); } catch { clipBtn.remove(); return; }
    // set the scene: best rep (or the current one / the hold), cinema camera, normal speed, from the top
    const r = R.best ? reps[R.best - 1] : D.rep || reps[0] || null;
    if (r) { D.focus = r; D.t = r.t0 - 300; placeTicks(); } else D.t = D.window()[0];
    setView(reduced() ? 'side' : 'cinema'); D.speed = 1; setPlay(true); D.flash = []; D.lastRep = null;
    const end = r ? r.t1 + 400 : Math.min(D.window()[1], D.t + 8000);
    clip = { cv, x, W, H, rec, end, at: performance.now() };
    clipBtn.textContent = 'Recording…'; clipBtn.disabled = true; el.classList.add('recording');
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop()); clip = null; el.classList.remove('recording');
      const ext = type.includes('mp4') ? 'mp4' : 'webm', name = `lever-${(title || R.name || 'set').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${r ? 'best-rep' : 'hold'}.${ext}`;
      clipFile = new File([new Blob(chunks, { type: type.split(';')[0] })], name, { type: type.split(';')[0] });
      clipBtn.disabled = false; clipBtn.textContent = navigator.canShare?.({ files: [clipFile] }) ? 'Share clip' : 'Download clip'; clipBtn.classList.add('ready');
    };
    rec.start(250);
  });
  if (typeof window !== 'undefined') window.__leverReplay = { D, close };
  return { close, director: D };
}

// ---------- small looping teaser for the set screen: the best rep, slow, cinematic ----------
export async function mountTeaser(host, R = currentReplay(), { title = '', beforeOpen } = {}) {
  if (!host || !R || !replaySupported() || !(R.reps.length || R.hold)) return null;
  let body; try { body = await loadBody(); } catch { return null; }
  if (!host.isConnected) return null;
  host.innerHTML = `<canvas class="rp-tz-gl" aria-hidden="true"></canvas><span class="rp-tz-cta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>Watch your ${R.hold ? 'hold' : 'set'} in 3D</span>${R.bestK ? `<span class="rp-tz-best">★ Best: rep ${R.bestK}</span>` : ''}`;
  let D;
  try { D = new Director(R, host.querySelector('canvas'), null, { teaser: true, body }); } catch { host.hidden = true; return null; }
  const best = R.best ? R.reps[R.best - 1] : R.reps[0] || null; D.focus = best; D.t = best ? best.t0 - 300 : D.window()[0]; D.view = reduced() ? 'side' : 'cinema'; D.speed = best ? 0.6 : 1;
  let raf = 0, last = performance.now(), alive = true, seen = true;
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(es => { seen = es.some(e => e.isIntersecting); }) : null; io?.observe(host);
  const frame = now => {
    if (!alive) return; raf = requestAnimationFrame(frame);
    if (!host.isConnected) { stop(); return; }
    if (!seen || document.hidden || document.documentElement.classList.contains('rp-open')) { last = now; return; }
    const dt = (now - last) / 1000; if (dt < 1 / 32) return; last = now;
    D.step(dt); D.draw(); D.gl.adapt(dt * 1000 * 0.55);
  };
  raf = requestAnimationFrame(frame);
  // opening the player hands the GPU over to it; the preview comes back when the player closes
  host.onclick = async () => {
    beforeOpen && beforeOpen(); stop();
    const p = await openReplay(R, { title, onClose: () => { if (host.isConnected) mountTeaser(host, R, { title, beforeOpen }); } });
    if (!p && host.isConnected) mountTeaser(host, R, { title, beforeOpen });
  };
  function stop() { if (!alive) return; alive = false; cancelAnimationFrame(raf); io?.disconnect(); D.destroy(); }
  return { stop };
}
