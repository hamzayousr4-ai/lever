// The warm-up's body: the replay's human figure standing in the dark studio, breathing, slowly turning. It starts
// cold (steel blue) and each part glows warm as the warm-up works it. The camera eases toward what the current
// move works (closer on the wrists, lower for the hips). Drawn at up to 30 fps; stops when its canvas leaves the page.
import { loadBody, ReplayRenderer, webgl2Ok } from './replay3d.js';
import { NJ, JN } from './replay-data.js';

const IDX = Object.fromEntries(JN.map((n, i) => [n, i]));
// a relaxed standing pose built from the model's own joints (arms hanging, feet hip-width)
function standingPose(rest) {
  const P = {}; for (const n of JN) P[n] = rest[n].slice();
  const L = (a, b) => Math.hypot(...[0, 1, 2].map(k => rest[a][k] - rest[b][k]));
  const nrm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  for (const [s, sg] of [['l', 1], ['r', -1]]) {
    const sh = P[s + 'sh'], ua = L(s + 'sh', s + 'el'), fa = L(s + 'el', s + 'wr'), ha = L(s + 'wr', s + 'hand');
    const d1 = nrm([sg * 0.2, -1, -0.04]), d2 = nrm([sg * 0.1, -1, 0.2]), d3 = nrm([sg * 0.04, -1, 0.12]);
    P[s + 'el'] = sh.map((x, k) => x + d1[k] * ua);
    P[s + 'wr'] = P[s + 'el'].map((x, k) => x + d2[k] * fa);
    P[s + 'hand'] = P[s + 'wr'].map((x, k) => x + d3[k] * ha);
    // feet a little narrower than the model's wide stance, legs straight down from the hips
    const hip = P[s + 'hip'], dx = sg * 0.115 - rest[s + 'ank'][0];
    for (const j of ['knee', 'ank', 'heel', 'toe']) P[s + j] = [rest[s + j][0] + dx * (j === 'knee' ? 0.6 : 1), rest[s + j][1], rest[s + j][2]];
    P[s + 'knee'][0] = (hip[0] + P[s + 'ank'][0]) / 2;
  }
  const J = new Float32Array(NJ * 3); JN.forEach((n, i) => J.set(P[n], i * 3)); return J;
}
// camera focus per region (target height, distance)
const FOCUS = { full: [0.92, 3.5], upper: [1.02, 3.15], wrists: [1.02, 2.95], hips: [0.9, 3.4], legs: [0.86, 3.45], spine: [0.98, 3.3] };
export function focusFor(w) {
  if (!w) return 'full';
  const sum = idx => idx.reduce((t, b) => t + w[b], 0);
  const wr = sum([9, 10]), up = sum([2, 3, 5, 6]), hip = sum([0, 11, 12]), leg = sum([13, 14, 15, 16]), sp = sum([1, 2, 3]);
  if (wr >= 1.5 && up < 1.5) return 'wrists';
  const best = [['upper', up / 4], ['hips', hip / 3], ['legs', leg / 4], ['spine', sp / 3]].sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0.6 ? best[0] : 'full';
}

export async function mountWarmFigure(canvas, { onFail } = {}) {
  if (!webgl2Ok()) { onFail?.(); return null; }
  let body; try { body = await loadBody(); } catch { onFail?.(); return null; }
  if (!canvas.isConnected) return null;
  let R; try { R = new ReplayRenderer(canvas, { body, scale: 0.85, maxScale: 1, reflections: true }); } catch { onFail?.(); return null; }
  const rest = body.meta.joints, base = standingPose(rest), J = new Float32Array(base);
  R.cool = 1; R.heatBones = new Float32Array(17); R.scan = -0.05;
  const st = { heat: new Float32Array(17), pulse: null, focus: 'full', breath: null, alive: true, ignite: -9 };
  const cam = { y: FOCUS.full[0], d: FOCUS.full[1] };
  const t0 = performance.now(); let last = 0, raf = 0;
  const breathers = ['head', 'neck', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhand', 'rhand', 'nose'].map(n => IDX[n]);
  function frame(now) {
    if (!st.alive) return;
    if (!canvas.isConnected) return destroy();
    raf = requestAnimationFrame(frame);
    if (st.prev) R.adapt(now - st.prev); st.prev = now;  // quality from the real frame rate
    if (now - last < 32) return;                         // ~30 fps is plenty for a slow scene
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    const t = (now - t0) / 1000;
    // scan the body in from the floor up when it first appears
    if (R.scan !== 9) { R.scan = -0.05 + t * 1.5; if (R.scan > 2.2) R.scan = 9; }
    // breathing: shoulders, arms and head rise a few millimetres; paced by the breath guide when there is one
    const br = st.breath != null ? st.breath : 0.5 + 0.5 * Math.sin(t * 2 * Math.PI / 4.8);
    const sway = Math.sin(t * 0.7) * 0.004;
    J.set(base);
    for (const k of breathers) { J[k * 3 + 1] += br * 0.009; J[k * 3] += sway; }
    R.setPose(J, 1);
    // heat, plus a gentle pulse on the parts the current move works
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
    // the finish: a surge of heat through the whole body that settles
    const surge = Math.max(0, 1 - (t - st.ignite) / 1.6) * (t >= st.ignite ? 1 : 0);
    for (let b = 0; b < 17; b++) R.heatBones[b] = Math.min(1.2, st.heat[b] + (st.pulse ? st.pulse[b] * 0.25 * pulse : 0) + surge * 0.5);
    st.t = t;
    // camera: eases toward the current focus, slow swing around the body
    const [fy, fd] = FOCUS[st.focus] || FOCUS.full, k = 1 - Math.exp(-dt * 1.6);
    cam.y += (fy - cam.y) * k; cam.d += (fd - cam.d) * k;
    const yaw = 0.55 * Math.sin(t * 0.11) + 0.25;
    R.setCamera([Math.sin(yaw) * cam.d, cam.y + 0.25, Math.cos(yaw) * cam.d], [0, cam.y, 0], 30);
    R.render(t);
  }
  raf = requestAnimationFrame(frame);
  function destroy() { if (!st.alive) return; st.alive = false; cancelAnimationFrame(raf); R.destroy(); }
  return {
    set(heat, pulse, focus, breath) { st.heat.set(heat); st.pulse = pulse; st.focus = focus || 'full'; st.breath = breath ?? null; },
    ignite() { st.ignite = st.t || 0; },
    destroy,
  };
}

// The check-in's "anything hurting?" body: the same figure, standing still and breathing, seen from a fixed angle so
// tap targets can sit on its joints. A flagged area glows warm on the body and pulses gently.
const PAIN_BONES = { shoulders: [5, 6, 2], wrists: [7, 8, 9, 10], back: [0, 1], knees: [11, 12, 13, 14] };
export async function mountPainFigure(canvas, { onFail } = {}) {
  if (!webgl2Ok()) { onFail?.(); return null; }
  let body; try { body = await loadBody(); } catch { onFail?.(); return null; }
  if (!canvas.isConnected) return null;
  let R; try { R = new ReplayRenderer(canvas, { body, scale: 0.9, maxScale: 1, reflections: true }); } catch { onFail?.(); return null; }
  const rest = body.meta.joints, base = standingPose(rest), J = new Float32Array(base);
  R.cool = 1; R.heatBones = new Float32Array(17); R.scan = -0.05;
  const eye = [Math.sin(0.32) * 3.3, 1.1, Math.cos(0.32) * 3.3], tgt = [0, 0.92, 0];
  R.setCamera(eye, tgt, 30);
  const P = n => { const i = IDX[n]; return [base[i * 3], base[i * 3 + 1], base[i * 3 + 2]]; };
  const mid = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);
  const SPOTS = { shoulders: [P('lsh'), P('rsh')], wrists: [P('lwr'), P('rwr')], back: [mid(P('pelvis'), P('neck'), 0.22)], knees: [P('lknee'), P('rknee')] };
  const st = { alive: true, areas: {}, prev: 0 };
  const t0 = performance.now(); let last = 0, raf = 0;
  const breathers = ['head', 'neck', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhand', 'rhand', 'nose'].map(n => IDX[n]);
  function frame(now) {
    if (!st.alive) return;
    if (!canvas.isConnected) return destroy();
    raf = requestAnimationFrame(frame);
    if (st.prev) R.adapt(now - st.prev); st.prev = now;
    if (now - last < 32) return; last = now;
    const t = (now - t0) / 1000;
    if (R.scan !== 9) { R.scan = -0.05 + t * 1.8; if (R.scan > 2.2) R.scan = 9; }
    const br = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI / 4.8);
    J.set(base); for (const k of breathers) J[k * 3 + 1] += br * 0.008;
    R.setPose(J, 1);
    const pulse = 0.75 + 0.25 * Math.sin(t * 3.4);
    R.heatBones.fill(0);
    for (const [a, bones] of Object.entries(PAIN_BONES)) if (st.areas[a]) for (const b of bones) R.heatBones[b] = Math.max(R.heatBones[b], (b === 2 ? 0.45 : 1.05) * pulse);
    R.render(t);
  }
  raf = requestAnimationFrame(frame);
  function destroy() { if (!st.alive) return; st.alive = false; cancelAnimationFrame(raf); R.destroy(); }
  return {
    set(areas) { st.areas = { ...areas }; },
    // where each area's tap targets go, in CSS pixels on the canvas
    spots() { R.resize?.(); return Object.fromEntries(Object.entries(SPOTS).map(([k, ps]) => [k, ps.map(p => R.project(p)).filter(Boolean)])); },
    destroy,
  };
}
