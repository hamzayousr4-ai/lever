// Post-set 3D replay: the picture. A real human body (MakeHuman's CC0 base mesh, assets/replay/body.bin) is posed
// from the tracked skeleton every frame: 17 bones, each turned to match the tracked limb and stretched to the
// person's own limb lengths, skinned on the GPU. Drawn in a dark studio: key light with soft shadows, contact
// shading on a glossy floor with a reflection and a fading grid, an orange rim light, working muscles that glow
// as the rep gets deep, a hologram "ghost" of the best rep, and a scan-line reveal. WebGL2, no libraries.
import { NJ } from './replay-data.js';

export function webgl2Ok() {
  try { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); const ok = !!g; g?.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; }
}

// ---------- the body asset ----------
let bodyP = null;
export function loadBody(url = new URL('../assets/replay/body.bin', import.meta.url).href) {
  return bodyP ??= fetch(url).then(r => { if (!r.ok) throw new Error('body ' + r.status); return r.arrayBuffer(); }).then(parseBody).catch(e => { bodyP = null; throw e; });
}
export function parseBody(buf) {
  const dv = new DataView(buf);
  if (String.fromCharCode(...new Uint8Array(buf, 0, 4)) !== 'LVB1') throw new Error('not a body file');
  const jl = dv.getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl)));
  let o = 8 + jl; const n = meta.n, t = meta.t;
  const pos = new Uint16Array(buf, o, n * 3); o += n * 6; o += (4 - o % 4) % 4;   // over meta.q's box
  const nrm = new Int8Array(buf, o, n * 4); o += n * 4;
  const bi = new Uint8Array(buf, o, n * 4); o += n * 4;
  const bw = new Uint8Array(buf, o, n * 4); o += n * 4;
  const idx = new Uint16Array(buf.slice(o, o + t * 6)); o += t * 6; o += (4 - o % 4) % 4;
  let shorts = null;
  if (meta.shorts) {
    const m = meta.shorts.n, u = meta.shorts.t;
    const sp = new Uint16Array(buf, o, m * 3); o += m * 6; o += (4 - o % 4) % 4;
    const sn = new Int8Array(buf, o, m * 4); o += m * 4;
    const sbi = new Uint8Array(buf, o, m * 4); o += m * 4;
    const sbw = new Uint8Array(buf, o, m * 4); o += m * 4;
    const aux = new Uint8Array(buf, o, m * 4); o += m * 4;
    shorts = { pos: sp, nrm: sn, bi: sbi, bw: sbw, aux, idx: new Uint16Array(buf.slice(o, o + u * 6)) };
  }
  return { meta, pos, nrm, bi, bw, idx, shorts };
}

// ---------- posing: tracked joints → 17 bone matrices ----------
// Joint order (JN in replay-data.js)
const H = 0, NK = 1, LSH = 2, RSH = 3, LEL = 4, REL = 5, LWR = 6, RWR = 7, LHA = 8, RHA = 9, PEL = 10, LHP = 11, RHP = 12, LKN = 13, RKN = 14, LAN = 15, RAN = 16, LHE = 17, RHE = 18, LTO = 19, RTO = 20, NOSE = 21;
const JNAMES = ['head', 'neck', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhand', 'rhand', 'pelvis', 'lhip', 'rhip', 'lknee', 'rknee', 'lank', 'rank', 'lheel', 'rheel', 'ltoe', 'rtoe', 'nose'];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// a frame whose y runs along yv and whose x leans toward xh (columns X, Y, Z)
function frame(yv, xh) {
  const Y = norm(yv); let x = sub(xh, mul(Y, dot(xh, Y)));
  if (len(x) < 1e-4) x = Math.abs(Y[1]) < 0.9 ? cross(Y, [0, 1, 0]) : cross(Y, [1, 0, 0]);
  const X = norm(x); return [X, Y, cross(X, Y)];
}
// hinge axis of a bent limb (elbow, knee), on the same side as ref; a straight limb falls back to ref
function hinge(a, b, c, ref) {
  const u = sub(b, a), f = sub(c, b); let h = cross(u, f);
  const w = len(h) / ((len(u) * len(f)) || 1); if (dot(h, ref) < 0) h = mul(h, -1);
  const k = Math.min(1, Math.max(0, (w - 0.06) / 0.3));
  return add(mul(norm(h), k), mul(norm(ref), 1 - k));
}
// per bone: origin, frame, length along the bone (to stretch the body to the person's own proportions)
function rig(P) {
  const latH = sub(P[RHP], P[LHP]), latS = sub(P[RSH], P[LSH]), spine = sub(P[NK], P[PEL]), sl = len(spine);
  const hA = s => hinge(P[s ? RSH : LSH], P[s ? REL : LEL], P[s ? RWR : LWR], latS), hL = s => hinge(P[s ? RHP : LHP], P[s ? RKN : LKN], P[s ? RAN : LAN], latH);
  const headY = sub(P[H], P[NK]), face = sub(P[NOSE], P[H]);
  const B = [
    [P[PEL], frame(spine, latH), sl], [P[PEL], frame(spine, add(norm(latH), norm(latS))), sl], [P[NK], frame(spine, latS), sl],
    [P[NK], frame(headY, latS), len(headY)], [P[H], frame(headY, cross(face, headY)), 0],
  ];
  const seg = (o, a, b, h) => [P[o], frame(sub(P[b], P[a]), h), len(sub(P[b], P[a]))];
  for (const s of [0, 1]) B.push(seg(s ? RSH : LSH, s ? RSH : LSH, s ? REL : LEL, hA(s)));
  for (const s of [0, 1]) B.push(seg(s ? REL : LEL, s ? REL : LEL, s ? RWR : LWR, hA(s)));
  for (const s of [0, 1]) B.push(seg(s ? RWR : LWR, s ? RWR : LWR, s ? RHA : LHA, hA(s)));
  for (const s of [0, 1]) B.push(seg(s ? RHP : LHP, s ? RHP : LHP, s ? RKN : LKN, hL(s)));
  for (const s of [0, 1]) B.push(seg(s ? RKN : LKN, s ? RKN : LKN, s ? RAN : LAN, hL(s)));
  for (const s of [0, 1]) B.push(seg(s ? RAN : LAN, s ? RHE : LHE, s ? RTO : LTO, hL(s)));
  return { B, sw: len(latS), sl };
}
// bone order matches meta.bones: pelvis, abdomen, chest, neck, head, uarm L R, farm L R, hand L R, thigh L R, shin L R, foot L R
export class Poser {
  constructor(meta) {
    this.rest = rig(JNAMES.map(n => meta.joints[n]));
    this.groups = meta.bones.map(b => /arm|hand/.test(b) ? 0 : /thigh|shin|foot/.test(b) ? 1 : 2);
  }
  // the person's own bone lengths, measured once over the whole set, so the body never stretches frame to frame
  fit(poses) {
    const L = this.rest.B.map(() => []), S = [], W = [];
    for (const J of poses) { const c = rig(Array.from({ length: NJ }, (_, k) => [J[k * 3], J[k * 3 + 1], J[k * 3 + 2]])); c.B.forEach(([, , l], b) => L[b].push(l)); S.push(c.sl); W.push(c.sw); }
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
    this.fixed = L.map(med); this.fixedS = { sl: med(S), sw: med(W) };
  }
  // pose (Float32Array NJ*3) → Float32Array 17*12 (rows of 3x4 matrices)
  matrices(J, out = new Float32Array(17 * 12)) {
    const P = Array.from({ length: NJ }, (_, k) => [J[k * 3], J[k * 3 + 1], J[k * 3 + 2]]), cur = rig(P), R = this.rest;
    const fs = this.fixedS || cur, g = Math.max(0.8, Math.min(1.2, (fs.sw / R.sw + fs.sl / R.sl) / 2));   // build: wider or slimmer than the model
    R.B.forEach(([or, Fr, lr], b) => {
      const [ot, Ft, lt0] = cur.B[b], lt = this.fixed ? this.fixed[b] : lt0, sy = lr > 0.01 && lt > 0 ? Math.max(0.6, Math.min(1.6, lt / lr)) : g, S = [g, sy, g];
      // M = Ft · diag(S) · Frᵀ ; t = ot − M·or
      for (let i = 0; i < 3; i++) {
        const row = [0, 0, 0];
        for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += Ft[k][i] * S[k] * Fr[k][j]; row[j] = s; }
        out.set([row[0], row[1], row[2], ot[i] - (row[0] * or[0] + row[1] * or[1] + row[2] * or[2])], b * 12 + i * 4);
      }
    });
    return out;
  }
}

// ---------- shaders ----------
const COMMON = `
const vec3 NAVY = vec3(0.07, 0.074, 0.084);   // graphite (name kept for the shader code that uses it)
const vec3 ACC = vec3(0.949, 0.333, 0.173);
const vec3 SKY = vec3(0.55, 0.83, 1.0);
const vec3 LDIR = normalize(vec3(-0.45, 0.85, 0.55));
uniform vec3 uEye; uniform vec2 uRes; uniform float uTime;
vec3 backdrop(vec3 rd){
  float y = rd.y;
  vec3 c = mix(vec3(0.118, 0.124, 0.137), vec3(0.068, 0.072, 0.082), smoothstep(-0.05, 0.55, y));   // graphite floor fading up into the dark
  return c + vec3(0.07, 0.072, 0.078) * exp(-abs(y) * 9.0) * 0.6;
}
vec4 grade(vec3 col, float a){
  col = col * (2.51 * col + 0.03) / (col * (2.43 * col + 0.59) + 0.14);
  vec2 sv = gl_FragCoord.xy / uRes - 0.5; col *= 1.0 - dot(sv, sv) * 0.55;
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime) * 43758.5453) - 0.5) / 255.0;
  return vec4(col, a);
}`;
const SKIN_VS = `#version 300 es
precision highp float;
in vec3 aP; in vec4 aN; in vec4 aB; in vec4 aW; in vec4 aX;
uniform vec4 uB[51]; uniform mat4 uVP; uniform float uMirror; uniform float uHeatB[17]; uniform vec2 uShorts; uniform vec3 uQ0, uQ1;
out vec3 vW; out vec3 vN; out float vCav; out float vHeat; out float vShorts; out vec4 vX;
void main(){
  vec4 r0 = vec4(0), r1 = vec4(0), r2 = vec4(0); float h = 0.0;
  for (int k = 0; k < 4; k++) { int b = int(aB[k]); float w = aW[k]; r0 += uB[b * 3] * w; r1 += uB[b * 3 + 1] * w; r2 += uB[b * 3 + 2] * w; h += uHeatB[b] * w; }
  vec3 rp = uQ0 + aP * (uQ1 - uQ0);            // positions come packed as 16-bit steps over the body's box
  vec4 p = vec4(rp, 1.0);
  vec3 wp = vec3(dot(r0, p), dot(r1, p), dot(r2, p));
  vec3 n = normalize(vec3(dot(r0.xyz, aN.xyz), dot(r1.xyz, aN.xyz), dot(r2.xyz, aN.xyz)));
  vHeat = h; vCav = aN.w; vX = aX;
  // shorts: from the waist to mid-thigh on the model at rest, not on the arms
  float arm = 0.0; for (int k = 0; k < 4; k++) { int b = int(aB[k]); if (b >= 5 && b <= 10) arm += aW[k]; }
  // skin well inside the shorts is hidden (the fabric covers it; this stops skin poking through in deep bends)
  vShorts = step(uShorts.x + 0.015, rp.y) * step(rp.y, uShorts.y - 0.015) * step(arm, 0.5);
  if (uMirror > 0.5) { wp.y = -wp.y; n.y = -n.y; }
  vW = wp; vN = n;
  gl_Position = uVP * vec4(wp, 1.0);
}`;
const DEPTH_FS = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(1.0); }`;
const BODY_FS = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; in float vCav; in float vHeat; in float vShorts; in vec4 vX;
out vec4 oC;
uniform highp sampler2DShadow uSh; uniform mat4 uLVP;
uniform float uVis, uScan, uMode, uGA, uCloth;     // mode 0 body, 1 reflection, 2 ghost; uCloth: drawing the shorts
uniform float uCool;                                // warm-up: unheated skin reads cold (steel blue), heat brings it to life
${COMMON}
float shadowAt(vec3 p, vec3 n){
  vec4 q = uLVP * vec4(p + n * 0.015, 1.0); vec3 s = q.xyz / q.w * 0.5 + 0.5;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) return 1.0;
  float a = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) a += texture(uSh, vec3(s.xy + vec2(i, j) * 1.5 / 1024.0, s.z - 0.002));
  return a / 9.0;
}
void main(){
  if (vW.y > uScan && uMode < 0.5) discard;
  if (uCloth < 0.5 && vShorts > 0.5 && uMode < 1.5) discard;
  vec3 rd = normalize(vW - uEye), n = normalize(vN);
  float cl = uCloth;
  if (!gl_FrontFacing) n = -n;
  if (uMode > 1.5) {   // ghost: hologram shell
    float fr = pow(1.0 - abs(dot(n, rd)), 2.2), sc = 0.75 + 0.25 * sin(vW.y * 160.0 - uTime * 6.0);
    oC = vec4(SKY * 1.5 * (0.15 + fr * 0.9) * sc, clamp((0.1 + fr * 0.8) * uGA, 0.0, 1.0)); return;
  }
  float nl = dot(n, LDIR), dif = max(nl, 0.0), oc = clamp(0.8 + vCav * 0.4, 0.3, 1.0);
  float sh = uMode > 0.5 ? 1.0 : shadowAt(vW, n);
  float fill = clamp(dot(n, normalize(vec3(0.8, 0.25, -0.5))) * 0.5 + 0.5, 0.0, 1.0), sky = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  float fr = pow(1.0 - max(dot(n, -rd), 0.0), 3.5);
  vec3 hv = normalize(LDIR - rd); float spec = pow(max(dot(n, hv), 0.0), mix(36.0, 10.0, cl)) * mix(0.22, 0.08, cl) * sh;
  float sss = pow(clamp(1.0 - dif, 0.0, 1.0), 2.0) * 0.07;
  vec3 base = vec3(0.79, 0.81, 0.85);
  float hW = clamp(vHeat, 0.0, 1.0) * (1.0 - uCloth), cold = uCool * (1.0 - hW) * (1.0 - uCloth);
  if (uCool > 0.0) base = mix(base, mix(vec3(0.055, 0.075, 0.115), vec3(0.78, 0.36, 0.19), hW), uCool);   // warm-up: graphite when cold, warm skin when worked
  if (cl > 0.5) {
    // shorts: matte navy fabric, a waistband with a seam, a folded hem, soft folds
    float t = vX.x, hemE = vX.z;
    base = vec3(0.085, 0.11, 0.16);
    base *= 0.92 + 0.08 * sin(vW.y * 90.0 + sin(vW.x * 40.0) * 2.0) * (0.4 + t);           // folds
    float tw = fwidth(t) * 1.2;
    base *= mix(1.0, 0.8, 1.0 - smoothstep(0.1 - tw, 0.1 + tw, t));                          // waistband
    base *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, tw * 1.5, abs(t - 0.112)));                // its seam
    base *= 1.0 - 0.15 * hemE;                                                                // hem fold, slightly shaded
    if (hemE > 0.9) base *= 0.4;                                                             // the fold just inside the opening
    else if (!gl_FrontFacing) base *= 0.35;                                                  // inside of the shorts
    oc = 1.0;
  }
  vec3 c = base * (dif * sh * vec3(1.0, 0.97, 0.92) * 1.55 + fill * vec3(0.10, 0.15, 0.24) * oc + sky * vec3(0.07, 0.09, 0.13) * oc + vec3(sss * 1.2, sss * 0.6, sss * 0.5));
  c *= mix(0.6, 1.0, oc);
  float glow = vHeat * (1.0 - cl);                                                // the muscles glow, not the shorts
  c += spec + mix(ACC, SKY * 0.7, cold) * fr * (0.75 + 0.8 * glow) * oc * (1.0 - 0.85 * cl) + cl * vec3(0.35, 0.45, 0.6) * fr * 0.18;  // fabric: a soft cool sheen, not the orange rim
  c = mix(c, c * vec3(1.0, 0.6, 0.45) + ACC * 0.5, glow * 0.75 * (0.6 + 0.4 * fr) * (1.0 - 0.7 * uCool));
  if (uCool > 0.0) {   // warm-up: warmth glows from inside, rising through the worked parts like heat
    float h = clamp(vHeat, 0.0, 1.2) * (1.0 - cl);
    float flow = 0.5 + 0.5 * sin(vW.y * 24.0 - uTime * 2.4 + sin(vW.x * 9.0 + vW.z * 7.0) * 1.7);
    c += ACC * h * (0.05 + 1.1 * fr + 0.13 * flow * (0.4 + 0.6 * h)) * uCool;
  }
  c = mix(c, ACC * 1.7, clamp(exp(-abs(vW.y - uScan) * 70.0) * step(uScan, 3.0), 0.0, 1.0));
  if (uMode > 0.5) { oC = grade(c, exp(vW.y * 3.0) * 0.16 * uVis); return; }   // reflection, fading with depth below the floor
  oC = grade(c, uVis);
}`;
const FLOOR_VS = `#version 300 es
in vec2 aP; uniform mat4 uVP; out vec3 vW;
void main(){ vW = vec3(aP.x, 0.0, aP.y); gl_Position = uVP * vec4(vW, 1.0); }`;
const FLOOR_FS = `#version 300 es
precision highp float;
in vec3 vW; out vec4 oC;
uniform highp sampler2DShadow uSh; uniform mat4 uLVP; uniform highp sampler2D uAo; uniform mat4 uAVP; uniform vec3 uFoc; uniform float uVis;
${COMMON}
void main(){
  vec3 rd = normalize(vW - uEye);
  vec2 q = vW.xz - uFoc.xz; float r = length(q);
  vec2 gq = vW.xz / 0.25, gw = fwidth(gq), gl = abs(fract(gq - 0.5) - 0.5) / max(gw, 1e-4);
  float line = 1.0 - min(min(gl.x, gl.y), 1.0);
  vec2 mw = fwidth(vW.xz), ml = abs(fract(vW.xz - 0.5) - 0.5) / max(mw, 1e-4);
  float mline = 1.0 - min(min(ml.x, ml.y), 1.0), fade = exp(-r * r * 0.32);
  vec3 c = mix(vec3(0.07, 0.074, 0.084), vec3(0.15, 0.156, 0.17), exp(-r * r * 0.9));   // graphite floor, lit under the figure
  c += vec3(0.55, 0.57, 0.6) * (line * 0.05 + mline * 0.08) * fade;
  // key-light shadow, soft
  vec4 lq = uLVP * vec4(vW, 1.0); vec3 ls = lq.xyz / lq.w * 0.5 + 0.5; float sh = 1.0;
  if (ls.x > 0.0 && ls.x < 1.0 && ls.y > 0.0 && ls.y < 1.0) {
    sh = 0.0; for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) sh += texture(uSh, vec3(ls.xy + vec2(i, j) * 2.2 / 1024.0, ls.z - 0.003)); sh /= 25.0;
  }
  // contact shading: how close the body is overhead (a top-down depth map, blurred)
  vec4 aq = uAVP * vec4(vW, 1.0); vec2 at = aq.xy / aq.w * 0.5 + 0.5; float ao = 1.0;
  if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
    float acc = 0.0;
    for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
      float d = texture(uAo, at + vec2(i, j) * 4.0 / 512.0).r;   // depth seen from 3 m up: 1 = nothing above
      if (d < 0.9999) acc += exp(-3.0 * (1.0 - d) * 9.0);          // the closer the body above, the darker
    }
    ao = 1.0 - 0.7 * acc / 25.0;
  }
  sh = mix(1.0, sh, uVis); ao = mix(1.0, ao, uVis);
  c *= (0.3 + 0.7 * sh) * ao;
  oC = grade(mix(backdrop(rd), c, smoothstep(5.5, 2.0, r)), 1.0);
}`;
const BG_VS = `#version 300 es
in vec2 aP; void main(){ gl_Position = vec4(aP, 0.9999, 1.0); }`;
const BG_FS = `#version 300 es
precision highp float;
out vec4 oC; uniform mat3 uCam; uniform float uTan;
${COMMON}
void main(){ vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / uRes.y; vec3 rd = normalize(uCam * vec3(uv * uTan, 1.0)); oC = grade(backdrop(rd), 1.0); }`;

// ---------- matrices (column-major) ----------
function perspective(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; }
function ortho(l, r, b, t, n, f) { return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]; }
function lookAt(e, c, up) {
  const z = norm(sub(e, c)), x = norm(cross(up, z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
}
function mm(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }

export class ReplayRenderer {
  constructor(canvas, { scale = 1, maxScale = 1, reflections = true, body } = {}) {
    if (!body) throw new Error('body not loaded');
    this.c = canvas; this.scale = scale; this.maxScale = maxScale; this.reflections = reflections;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.body = body; this._init();
    this.poser = new Poser(body.meta); this.groups = this.poser.groups; this.heatB = new Float32Array(17);
    this.shorts = body.meta.shorts ? [body.meta.shorts.lo, body.meta.shorts.hi] : [-9, -9];
    this.M = new Float32Array(17 * 12); this.MG = new Float32Array(17 * 12);
    this.J = new Float32Array(NJ * 3); this.G = new Float32Array(NJ * 3); this.ga = 0; this.vis = 1; this.scan = 9; this.heat = [0, 0, 0]; this.heatBones = null; this.cool = 0;
    this.eye = [0, 1, 3]; this.tgt = [0, 0.5, 0]; this.fov = 36; this.frameMs = []; this.good = 0; this.lost = false;
    // phones drop the GPU's state when the app goes to the background: rebuild it when it comes back
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { try { this._init(); this.lost = false; } catch {} });
  }
  // GPU programs, buffers and depth maps (again after a lost context)
  _init() {
    const gl = this.gl, body = this.body;
    const prog = (vs, fs) => {
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      ['aP', 'aN', 'aB', 'aW', 'aX'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < nu; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a.name); }
      return { p, u };
    };
    this.P = { body: prog(SKIN_VS, BODY_FS), depth: prog(SKIN_VS, DEPTH_FS), floor: prog(FLOOR_VS, FLOOR_FS), bg: prog(BG_VS, BG_FS) };
    const buf = (data, loc, size, type, normd) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, normd, 0, 0); };
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    buf(body.pos, 0, 3, gl.UNSIGNED_SHORT, true); buf(body.nrm, 1, 4, gl.BYTE, true); buf(body.bi, 2, 4, gl.UNSIGNED_BYTE, false); buf(body.bw, 3, 4, gl.UNSIGNED_BYTE, true);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, body.idx, gl.STATIC_DRAW); this.nIdx = body.idx.length;
    gl.disableVertexAttribArray(4); gl.vertexAttrib4f(4, 0, 0, 0, 0);
    this.svao = null;
    if (body.shorts) {
      const S = body.shorts; this.svao = gl.createVertexArray(); gl.bindVertexArray(this.svao);
      buf(S.pos, 0, 3, gl.UNSIGNED_SHORT, true); buf(S.nrm, 1, 4, gl.BYTE, true); buf(S.bi, 2, 4, gl.UNSIGNED_BYTE, false); buf(S.bw, 3, 4, gl.UNSIGNED_BYTE, true); buf(S.aux, 4, 4, gl.UNSIGNED_BYTE, true);
      const sb = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, S.idx, gl.STATIC_DRAW); this.nS = S.idx.length;
    }
    this.fvao = gl.createVertexArray(); gl.bindVertexArray(this.fvao); buf(new Float32Array([-30, -30, 30, -30, -30, 30, 30, 30]), 0, 2, gl.FLOAT, false);
    this.bvao = gl.createVertexArray(); gl.bindVertexArray(this.bvao); buf(new Float32Array([-1, -1, 3, -1, -1, 3]), 0, 2, gl.FLOAT, false);
    gl.bindVertexArray(null);
    // shadow map (key light) and contact map (looking straight down)
    const depthTarget = (size, compare) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
      const flt = compare ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, flt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, flt);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (compare) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { t, f, size };
    };
    this.sh = depthTarget(1024, true); this.ao = depthTarget(512, false);
  }
  setPose(J, vis = 1) { this.J.set(J); this.vis = vis; this.poser.matrices(this.J, this.M); }
  setGhost(G, a) { if (G) { this.G.set(G); this.poser.matrices(this.G, this.MG); } this.ga = G ? a : 0; }
  setCamera(eye, tgt, fov = 36) { this.eye = eye; this.tgt = tgt; this.fov = fov; }
  basis() { const f = norm(sub(this.tgt, this.eye)), r = norm([-f[2], 0, f[0]]), u = cross(r, f); return { f, r, u }; }
  // world point → CSS pixels on the canvas (and depth); null behind the camera
  project(p) {
    const { f, r, u } = this.basis(), d = sub(p, this.eye), z = dot(d, f); if (z < 0.05) return null;
    const W = this.c.clientWidth, H = this.c.clientHeight, th = Math.tan(this.fov * Math.PI / 360);
    return [W / 2 + (dot(d, r) / (z * th)) * H / 2, H / 2 - (dot(d, u) / (z * th)) * H / 2, z];
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), s = this.scale * dpr;
    const w = Math.max(64, Math.round(this.c.clientWidth * s)), h = Math.max(64, Math.round(this.c.clientHeight * s));
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
  }
  // adaptive quality from the real time between frames (WebGL is asynchronous: timing the draw call says nothing)
  adapt(frameMs) {
    this.frameMs.push(frameMs); if (this.frameMs.length < 24) return;
    const s = this.frameMs.slice().sort((a, b) => a - b), mid = s[s.length >> 1]; this.frameMs = [];
    if (mid > 22 && this.scale > 0.45) { this.scale = Math.max(0.45, this.scale * 0.85); this.good = 0; }
    else if (mid < 18 && this.scale < this.maxScale && ++this.good >= 3) { this.scale = Math.min(this.maxScale, this.scale * 1.06); this.good = 0; }
  }
  drawBody(prog, M, shorts = true) {
    const gl = this.gl, q = this.body.meta.q; gl.uniform4fv(prog.u.uB, M);
    gl.uniform3fv(prog.u.uQ0, q[0]); gl.uniform3fv(prog.u.uQ1, q[1]);
    if (prog.u.uCloth) gl.uniform1f(prog.u.uCloth, 0);
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0);
    if (shorts && this.svao) { if (prog.u.uCloth) gl.uniform1f(prog.u.uCloth, 1); gl.bindVertexArray(this.svao); gl.drawElements(gl.TRIANGLES, this.nS, gl.UNSIGNED_SHORT, 0); }
  }
  render(time) {
    if (this.lost) return;
    const gl = this.gl, P = this.P; this.resize();
    const W = this.c.width, H = this.c.height;
    for (let b = 0; b < 17; b++) this.heatB[b] = this.heatBones ? this.heatBones[b] : this.heat[this.groups[b]] || 0;
    // shadow cameras fitted to the body
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let k = 0; k < NJ; k++) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], this.J[k * 3 + a]); mx[a] = Math.max(mx[a], this.J[k * 3 + a]); }
    const cen = mul(add(mn, mx), 0.5), rad = len(sub(mx, mn)) / 2 + 0.35;
    const L = norm([-0.45, 0.85, 0.55]), LVP = mm(ortho(-rad, rad, -rad, rad, 0.5, 8), lookAt(add(cen, mul(L, 4)), cen, [0, 1, 0]));
    const AVP = mm(ortho(-rad - 0.3, rad + 0.3, -rad - 0.3, rad + 0.3, 0, 3), lookAt([cen[0], 3, cen[2]], [cen[0], 0, cen[2]], [0, 0, -1]));
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    // 1. depth maps
    const D = P.depth; gl.useProgram(D.p); gl.uniform1f(D.u.uMirror, 0);
    for (const [t, VPd] of [[this.sh, LVP], [this.ao, AVP]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.size, t.size); gl.clear(gl.DEPTH_BUFFER_BIT);
      if (this.vis > 0.01) { gl.uniformMatrix4fv(D.u.uVP, false, VPd); this.drawBody(D, this.M); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.clearColor(0.07, 0.074, 0.084, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const VP = mm(perspective(this.fov * Math.PI / 180, W / H, 0.05, 80), lookAt(this.eye, this.tgt, [0, 1, 0]));
    const common = pr => { gl.uniform3fv(pr.u.uEye, this.eye); gl.uniform2f(pr.u.uRes, W, H); gl.uniform1f(pr.u.uTime, time); };
    // 2. backdrop
    const { f, r, u } = this.basis();
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(P.bg.p); common(P.bg); gl.uniformMatrix3fv(P.bg.u.uCam, false, [...r, ...u, ...f]); gl.uniform1f(P.bg.u.uTan, Math.tan(this.fov * Math.PI / 360));
    gl.bindVertexArray(this.bvao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 3. floor (writes depth so the body stands in it)
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    const Fl = P.floor; gl.useProgram(Fl.p); common(Fl);
    gl.uniformMatrix4fv(Fl.u.uVP, false, VP); gl.uniformMatrix4fv(Fl.u.uLVP, false, LVP); gl.uniformMatrix4fv(Fl.u.uAVP, false, AVP);
    gl.uniform3fv(Fl.u.uFoc, [this.J[30], 0, this.J[32]]); gl.uniform1f(Fl.u.uVis, this.vis);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sh.t); gl.uniform1i(Fl.u.uSh, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.ao.t); gl.uniform1i(Fl.u.uAo, 1);
    gl.bindVertexArray(this.fvao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // 4. reflection, body, ghost
    const B = P.body; gl.useProgram(B.p); common(B);
    gl.uniformMatrix4fv(B.u.uVP, false, VP); gl.uniformMatrix4fv(B.u.uLVP, false, LVP);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sh.t); gl.uniform1i(B.u.uSh, 0);
    gl.uniform1fv(B.u.uHeatB, this.heatB); gl.uniform2fv(B.u.uShorts, this.shorts); gl.uniform1f(B.u.uScan, this.scan); gl.uniform1f(B.u.uVis, this.vis); gl.uniform1f(B.u.uGA, this.ga); if (B.u.uCool) gl.uniform1f(B.u.uCool, this.cool);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (this.vis > 0.01 && this.reflections) {
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.uniform1f(B.u.uMode, 1); gl.uniform1f(B.u.uMirror, 1); this.drawBody(B, this.M);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    }
    gl.uniform1f(B.u.uMirror, 0);
    if (this.vis > 0.01) { gl.uniform1f(B.u.uMode, 0); this.drawBody(B, this.M); }
    if (this.ga > 0.01) { gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.uniform1f(B.u.uMode, 2); this.drawBody(B, this.MG, false); gl.depthMask(true); }
    gl.disable(gl.BLEND);
  }
  destroy() { try { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {} }
}
