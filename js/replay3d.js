// Post-set 3D replay: the picture. A WebGL2 ray-marched studio: a smooth sculpted mannequin built from the
// tracked skeleton (22 tapered limbs blended into one surface), soft shadows, ambient occlusion, a glossy floor
// with a reflection and a fading grid, an orange rim light, working muscles that glow as the rep gets deep, a
// hologram "ghost" of the best rep, and a scan-line reveal. No libraries.
import { NJ } from './replay-data.js';

export function webgl2Ok() {
  try { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); const ok = !!g; g?.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; }
}

const VS = `#version 300 es
in vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }`;

// Joint indices (see JN in replay-data.js)
const FS = `#version 300 es
precision highp float;
out vec4 oC;
uniform vec3 uJ[${NJ}];
uniform vec3 uG[${NJ}];
uniform float uGA, uVis, uScan, uTime, uTan, uQ;
uniform vec3 uHeat;            // glow: arms, legs, core
uniform vec3 uEye, uBmin, uBmax, uFoc;
uniform mat3 uCam;
uniform vec2 uRes;

const vec3 NAVY = vec3(0.039, 0.067, 0.11);
const vec3 ACC = vec3(0.949, 0.333, 0.173);
const vec3 SKY = vec3(0.55, 0.83, 1.0);
const vec3 LDIR = normalize(vec3(-0.45, 0.85, 0.55));

float dot2(vec3 v){ return dot(v, v); }
float sdRC(vec3 p, vec3 a, vec3 b, float r1, float r2){
  vec3 ba = b - a; float l2 = max(dot(ba, ba), 1e-6); float rr = r1 - r2; float a2 = l2 - rr * rr; float il2 = 1.0 / l2;
  vec3 pa = p - a; float y = dot(pa, ba); float z = y - l2;
  float x2 = dot2(pa * l2 - ba * y); float y2 = y * y * l2; float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }

// ---------- anatomy ----------
// The body is sculpted around the tracked skeleton: ribcage, chest, shoulder blades, belly, pelvis and glutes in the
// torso's own frame; deltoids, biceps, forearms, quads, kneecaps, calves; mitten hands, arched feet, skull and jaw.
// Each limb first checks a cheap bounding capsule and only works out the detail when the ray is close.
float sdEll(vec3 q, vec3 r){ float k0 = length(q / r), k1 = length(q / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-5); }
float sdCap(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); return length(pa - ba * h) - r; }
// frame: x = toward the person's right, y = up the spine, z = the way the chest faces
vec3 loc(vec3 d, vec3 X, vec3 Y, vec3 Z){ return vec3(dot(d, X), dot(d, Y), dot(d, Z)); }
// a muscle belly along a bone: two tapered cones meeting at its widest point (exact distance, so no holes)
float belly(vec3 p, vec3 a, vec3 b, float ra, float rm, float rb, float at){ vec3 m = mix(a, b, at); return min(sdRC(p, a, m, ra, rm), sdRC(p, m, b, rm, rb)); }
// small flattened ellipsoid along a bone (hands, feet): conservative distance so the ray never overshoots it
// unit vector along n with the part along unit Y removed (any perpendicular when n is nearly along Y)
vec3 perp(vec3 n, vec3 Y){
  vec3 z = n - Y * dot(n, Y);
  if (dot(z, z) < 1e-4) z = abs(Y.y) < 0.9 ? cross(Y, vec3(0, 1, 0)) : cross(Y, vec3(1, 0, 0));
  return normalize(z);
}
float pad(vec3 p, vec3 a, vec3 b, float r, vec3 n, float f){
  vec3 Y = b - a; float L = max(length(Y), 1e-4); Y /= L;
  vec3 Z = perp(n, Y); vec3 X = cross(Y, Z);
  vec3 R = vec3(r, L * 0.5, r * f), q = loc(p - (a + b) * 0.5, X, Y, Z);
  return (length(q / R) - 1.0) * min(min(R.x, R.y), R.z);
}
float arm(vec3 p, vec3 sh, vec3 el, vec3 wr, vec3 hd, vec3 fw, vec3 out_){
  float bound = min(sdCap(p, sh, el, 0.08), sdCap(p, el, hd, 0.075)); if (bound > 0.06) return bound;
  vec3 u = el - sh;
  float d = sdRC(p, sh, el, 0.04, 0.03);
  d = smin(d, length(p - (sh + u * 0.1 + out_ * 0.012)) - 0.052, 0.035);                 // deltoid
  d = smin(d, belly(p, sh + u * 0.2, sh + u * 0.98, 0.034, 0.043, 0.03, 0.5), 0.025);     // biceps / triceps
  vec3 f = wr - el;
  d = smin(d, sdRC(p, el, wr, 0.031, 0.022), 0.02);
  d = smin(d, belly(p, el - f * 0.03, el + f * 0.75, 0.032, 0.039, 0.025, 0.3), 0.02);    // forearm muscles
  vec3 hdir = hd - wr;
  d = smin(d, pad(p, wr - hdir * 0.1, hd + hdir * 0.7, 0.04, perp(fw, normalize(hdir + vec3(1e-5))), 0.5), 0.018); // mitten hand
  d = smin(d, sdRC(p, wr + out_ * -0.012, wr + hdir * 0.6 - out_ * 0.035, 0.014, 0.011), 0.012);                         // thumb
  return d;
}
float leg(vec3 p, vec3 hp, vec3 kn, vec3 an, vec3 he, vec3 to, vec3 fw){
  float bound = min(min(sdCap(p, hp, kn, 0.1), sdCap(p, kn, an, 0.075)), sdCap(p, he, to, 0.06)); if (bound > 0.06) return bound;
  vec3 t = kn - hp, s = an - kn, tn = normalize(t + vec3(1e-5));
  vec3 lf = perp(fw, tn);                                // front of the thigh
  float d = sdRC(p, hp, kn, 0.068, 0.043);
  d = smin(d, belly(p, hp + t * 0.08 + lf * 0.01, kn - t * 0.04 + lf * 0.012, 0.064, 0.07, 0.045, 0.4), 0.03); // quads
  d = smin(d, length(p - (kn + lf * 0.03)) - 0.034, 0.02);                                 // kneecap
  vec3 sn = normalize(s + vec3(1e-5)), sf = perp(fw, sn);
  d = smin(d, sdRC(p, kn, an, 0.042, 0.026), 0.02);
  d = smin(d, belly(p, kn + s * 0.06 - sf * 0.012, kn + s * 0.75 - sf * 0.004, 0.04, 0.05, 0.03, 0.35), 0.025); // calf
  d = smin(d, length(p - an) - 0.03, 0.015);
  d = smin(d, length(p - he) - 0.03, 0.02);                                                   // heel
  d = smin(d, pad(p, he, to + (to - he) * 0.1, 0.036, normalize(kn - an + vec3(1e-5)), 0.6), 0.03); // arched foot (flat toward the shin)
  return d;
}
float torso(vec3 p, vec3 neck, vec3 pel, vec3 lsh, vec3 rsh, vec3 lhp, vec3 rhp, vec3 X, vec3 Y, vec3 Z){
  float Ls = length(neck - pel), W = length(rsh - lsh) * 0.5, Hw = length(rhp - lhp) * 0.5;
  float bound = sdCap(p, pel, neck, max(W, Hw) + 0.1); if (bound > 0.06) return bound;
  vec3 rib = mix(neck, pel, 0.3) - Y * 0.0;
  float d = sdEll(loc(p - rib - Z * 0.005, X, Y, Z), vec3(W * 0.78, Ls * 0.3, 0.105));                    // ribcage
  d = smin(d, sdEll(loc(p - (rib + Y * Ls * 0.1 + Z * 0.045 - X * W * 0.4), X, Y, Z), vec3(0.085, 0.06, 0.05)), 0.04); // chest
  d = smin(d, sdEll(loc(p - (rib + Y * Ls * 0.1 + Z * 0.045 + X * W * 0.4), X, Y, Z), vec3(0.085, 0.06, 0.05)), 0.04);
  d = smin(d, sdEll(loc(p - (rib + Y * Ls * 0.08 - Z * 0.05), X, Y, Z), vec3(W * 0.72, Ls * 0.2, 0.06)), 0.05);    // shoulder blades
  d = smin(d, sdEll(loc(p - mix(neck, pel, 0.64) - Z * 0.008, X, Y, Z), vec3(max(W * 0.68, Hw + 0.03), Ls * 0.24, 0.088)), 0.07);   // waist and belly
  d = smin(d, sdEll(loc(p - (pel + Y * 0.03), X, Y, Z), vec3(Hw + 0.045, 0.085, 0.08)), 0.05);                 // pelvis
  d = smin(d, sdEll(loc(p - (lhp - Z * 0.032 - Y * 0.035), X, Y, Z), vec3(0.06, 0.07, 0.05)), 0.025);          // glutes
  d = smin(d, sdEll(loc(p - (rhp - Z * 0.032 - Y * 0.035), X, Y, Z), vec3(0.06, 0.07, 0.05)), 0.025);
  d = smin(d, sdRC(p, neck + Y * 0.035 - Z * 0.02, mix(lsh, neck, 0.15), 0.045, 0.035), 0.04);                // trapezius
  d = smin(d, sdRC(p, neck + Y * 0.035 - Z * 0.02, mix(rsh, neck, 0.15), 0.045, 0.035), 0.04);
  return d;
}
float head(vec3 p, vec3 hc, vec3 nose, vec3 neck, vec3 Y){
  float bound = min(length(p - hc) - 0.16, sdCap(p, neck, hc, 0.08)); if (bound > 0.06) return bound;
  vec3 hf = normalize(nose - hc + vec3(1e-5)), hu = perp(Y, hf), hx = cross(hu, hf);
  float d = sdEll(loc(p - (hc + hu * 0.015 - hf * 0.012), hx, hu, hf), vec3(0.074, 0.092, 0.095));          // skull
  d = smin(d, sdEll(loc(p - (hc + hf * 0.04 - hu * 0.05), hx, hu, hf), vec3(0.056, 0.05, 0.058)), 0.035);    // jaw and face
  d = smin(d, sdRC(p, neck, hc - hu * 0.05 - hf * 0.015, 0.05, 0.042), 0.03);                                // neck
  return d;
}
#define BODY(NAME, J) \
float NAME(vec3 p, out vec3 g){ \
  vec3 Y = normalize(J[1] - J[10] + vec3(1e-5)); \
  vec3 X0 = J[3] - J[2] + J[12] - J[11]; vec3 Z = normalize(cross(Y, X0) + vec3(1e-5)); vec3 X = cross(Z, Y); \
  float c = torso(p, J[1], J[10], J[2], J[3], J[11], J[12], X, Y, Z); \
  c = smin(c, head(p, J[0], J[21], J[1], Y), 0.03); \
  float ar = min(arm(p, J[2], J[4], J[6], J[8], Z, -X), arm(p, J[3], J[5], J[7], J[9], Z, X)); \
  float lg = min(leg(p, J[11], J[13], J[15], J[17], J[19], Z), leg(p, J[12], J[14], J[16], J[18], J[20], Z)); \
  g = vec3(ar, lg, c); \
  return smin(smin(c, ar, 0.035), lg, 0.045); \
}
BODY(bodyM, uJ)
BODY(bodyG, uG)

// the replayed body, cut by the reveal scan
float mapM(vec3 p){ vec3 g; return max(bodyM(p, g), p.y - uScan); }
vec2 box(vec3 ro, vec3 rd, vec3 mn, vec3 mx){
  vec3 inv = 1.0 / rd, t0 = (mn - ro) * inv, t1 = (mx - ro) * inv;
  vec3 a = min(t0, t1), b = max(t0, t1);
  return vec2(max(max(a.x, a.y), max(a.z, 0.0)), min(min(b.x, b.y), b.z));
}
vec3 nrm(vec3 p){
  const vec2 k = vec2(1, -1); const float h = 0.0015;
  return normalize(k.xyy * mapM(p + k.xyy * h) + k.yyx * mapM(p + k.yyx * h) + k.yxy * mapM(p + k.yxy * h) + k.xxx * mapM(p + k.xxx * h));
}
vec3 nrmG(vec3 p){
  const vec2 k = vec2(1, -1); const float h = 0.002; vec3 g;
  return normalize(k.xyy * bodyG(p + k.xyy * h, g) + k.yyx * bodyG(p + k.yyx * h, g) + k.yxy * bodyG(p + k.yxy * h, g) + k.xxx * bodyG(p + k.xxx * h, g));
}
float shadow(vec3 ro, vec3 rd){
  vec2 b = box(ro, rd, uBmin, uBmax); if (b.x > b.y) return 1.0;
  float res = 1.0, t = max(b.x, 0.02);
  for (int i = 0; i < 28; i++) {
    if (t > b.y) break;
    float h = mapM(ro + rd * t);
    res = min(res, 10.0 * h / t);
    if (res < 0.01) break;
    t += clamp(h, 0.015, 0.2);
  }
  res = clamp(res, 0.0, 1.0); return res * res * (3.0 - 2.0 * res);
}
float ao(vec3 p, vec3 n){
  float o = 0.0, s = 1.0;
  for (int i = 1; i <= 4; i++) { float h = 0.025 * float(i * i); o += (h - mapM(p + n * h)) * s; s *= 0.6; }
  return clamp(1.0 - 1.6 * o, 0.0, 1.0);
}
// march the body; returns t or -1
float march(vec3 ro, vec3 rd, int steps){
  vec2 b = box(ro, rd, uBmin, uBmax); if (b.x > b.y) return -1.0;
  float t = b.x;
  for (int i = 0; i < 96; i++) {
    if (i >= steps || t > b.y) break;
    float d = mapM(ro + rd * t);
    if (d < 0.0012 * (1.0 + t)) return t;
    t += d * 0.9;
  }
  return -1.0;
}
vec3 skin(vec3 p, vec3 n, vec3 rd, bool full){
  vec3 g; bodyM(p, g);
  float gm = min(g.x, min(g.y, g.z));
  float heat = g.x <= gm + 0.002 ? uHeat.x : g.y <= gm + 0.002 ? uHeat.y : uHeat.z;
  vec3 base = vec3(0.78, 0.81, 0.86);
  float nl = dot(n, LDIR), dif = max(nl, 0.0), wrap = clamp(nl * 0.4 + 0.6, 0.0, 1.0);
  float sh = full ? shadow(p + n * 0.004, LDIR) : 1.0, oc = full ? ao(p, n) : 0.8;
  float fill = clamp(dot(n, normalize(vec3(0.8, 0.25, -0.5))) * 0.5 + 0.5, 0.0, 1.0);
  float sky = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  float fr = pow(1.0 - max(dot(n, -rd), 0.0), 3.5);
  vec3 h = normalize(LDIR - rd); float spec = pow(max(dot(n, h), 0.0), 40.0) * 0.28 * sh;
  float sss = pow(clamp(1.0 - dif, 0.0, 1.0), 2.0) * 0.06;                      // soft light bleeding into the shade side
  vec3 c = base * (dif * sh * vec3(1.0, 0.97, 0.92) * 1.55 + fill * vec3(0.10, 0.15, 0.24) * oc + sky * vec3(0.06, 0.08, 0.12) * oc + vec3(sss * 1.2, sss * 0.6, sss * 0.5));
  c *= mix(0.55, 1.0, oc);
  c += spec;
  c += ACC * fr * (0.75 + 0.8 * heat) * oc * 1.1;                              // orange rim light
  c = mix(c, c * vec3(1.0, 0.6, 0.45) + ACC * 0.5, heat * 0.75 * (0.6 + 0.4 * fr)); // working muscles glow
  float sc = abs(p.y - uScan);
  c = mix(c, ACC * 1.7, clamp(exp(-sc * 70.0) * step(uScan, 3.0), 0.0, 1.0)); // reveal line: the cut glows orange
  return c;
}
vec3 backdrop(vec3 rd){
  float y = rd.y;
  vec3 c = mix(vec3(0.05, 0.075, 0.115), vec3(0.018, 0.03, 0.05), smoothstep(-0.05, 0.55, y));
  c += vec3(0.05, 0.08, 0.12) * exp(-abs(y) * 9.0) * 0.6;                     // faint horizon haze
  return c;
}
vec3 floorCol(vec3 ro, vec3 rd, float t){
  vec3 p = ro + rd * t;
  vec2 q = p.xz - uFoc.xz; float r = length(q);
  // grid: 25 cm lines, metre lines a touch brighter, anti-aliased
  vec2 gq = p.xz / 0.25, gw = fwidth(gq);
  vec2 gl = abs(fract(gq - 0.5) - 0.5) / max(gw, 1e-4);
  float line = 1.0 - min(min(gl.x, gl.y), 1.0);
  vec2 mq = p.xz, mw = fwidth(mq); vec2 ml = abs(fract(mq - 0.5) - 0.5) / max(mw, 1e-4);
  float mline = 1.0 - min(min(ml.x, ml.y), 1.0);
  float fade = exp(-r * r * 0.32);
  vec3 c = mix(vec3(0.035, 0.055, 0.085), vec3(0.085, 0.125, 0.18), exp(-r * r * 0.9));   // studio spot
  c += vec3(0.3, 0.5, 0.7) * (line * 0.06 + mline * 0.1) * fade;
  // contact shadow + light shadow from the body
  float sh = 1.0, oc = 1.0;
  if (uVis > 0.01) {
    sh = mix(1.0, shadow(p + vec3(0, 0.001, 0), LDIR), uVis);
    vec3 g; float d = bodyM(p, g);
    oc = 1.0 - 0.75 * exp(-max(d, 0.0) * 9.0) * uVis;
  }
  c *= (0.3 + 0.7 * sh) * oc;
  // glossy reflection of the body
  if (uVis > 0.01 && uQ > 0.5) {
    vec3 rr = reflect(rd, vec3(0, 1, 0));
    float tr = march(p + rr * 0.002, rr, 40);
    if (tr > 0.0) {
      vec3 hp = p + rr * tr; vec3 n = nrm(hp);
      float k = exp(-hp.y * 3.0) * 0.16 * uVis;
      c = mix(c, skin(hp, n, rr, false), k);
    }
  }
  return mix(backdrop(rd), c, smoothstep(5.5, 2.0, r));
}
void main(){
  vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / uRes.y;
  vec3 ro = uEye, rd = normalize(uCam * vec3(uv * uTan, 1.0));
  vec3 col;
  float tf = rd.y < -1e-4 ? -ro.y / rd.y : 1e9;
  float tb = uVis > 0.01 ? march(ro, rd, 88) : -1.0;
  if (tb > 0.0 && tb < tf) {
    vec3 p = ro + rd * tb, n = nrm(p);
    vec3 bg = tf < 1e8 ? floorCol(ro, rd, tf) : backdrop(rd);
    col = mix(bg, skin(p, n, rd, true), uVis);
  } else col = tf < 1e8 ? floorCol(ro, rd, tf) : backdrop(rd);
  // ghost: hologram of the best rep, drawn over everything as a glowing shell
  if (uGA > 0.01) {
    vec3 gmn = uG[0], gmx = uG[0];
    for (int i = 1; i < ${NJ}; i++) { gmn = min(gmn, uG[i]); gmx = max(gmx, uG[i]); }
    vec2 b = box(ro, rd, gmn - 0.14, gmx + 0.14);
    if (b.x < b.y) {
      float t = b.x, glow = 0.0; vec3 g;
      for (int i = 0; i < 56; i++) {
        if (t > b.y) break;
        vec3 p = ro + rd * t; float d = bodyG(p, g);
        if (d < 0.002) {
          vec3 n = nrmG(p); float fr = pow(1.0 - abs(dot(n, rd)), 2.2);
          float hide = (tb > 0.0 && tb < t) ? 0.35 : 1.0;
          float scan = 0.75 + 0.25 * sin(p.y * 160.0 - uTime * 6.0);
          col = mix(col, SKY * 1.4, clamp((0.12 + fr * 0.85) * scan * uGA * hide, 0.0, 1.0));
          glow = 0.0; break;
        }
        glow += exp(-d * 60.0) * 0.02;
        t += max(d * 0.95, 0.004);
      }
      col += SKY * glow * uGA * 0.5;
    }
  }
  // grade: filmic curve, gentle vignette, dither against banding
  col = col * (2.51 * col + 0.03) / (col * (2.43 * col + 0.59) + 0.14);
  vec2 sv = gl_FragCoord.xy / uRes - 0.5; col *= 1.0 - dot(sv, sv) * 0.55;
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime) * 43758.5453) - 0.5) / 255.0;
  oC = vec4(col, 1.0);
}`;

export class ReplayRenderer {
  constructor(canvas, { scale = 0.75, maxScale = 1, reflections = true } = {}) {
    this.c = canvas; this.scale = scale; this.maxScale = maxScale; this.reflections = reflections;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = this.pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'aP'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ['uJ', 'uG', 'uGA', 'uVis', 'uScan', 'uTime', 'uTan', 'uQ', 'uHeat', 'uEye', 'uBmin', 'uBmax', 'uFoc', 'uCam', 'uRes']) this.u[n] = gl.getUniformLocation(pr, n);
    this.J = new Float32Array(NJ * 3); this.G = new Float32Array(NJ * 3); this.ga = 0; this.vis = 1; this.scan = 9; this.heat = [0, 0, 0];
    this.eye = [0, 1, 3]; this.tgt = [0, 0.5, 0]; this.fov = 38; this.frameMs = []; this.good = 0; this.lost = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
  }
  setPose(J, vis = 1) { this.J.set(J); this.vis = vis; }
  setGhost(G, a) { if (G) this.G.set(G); this.ga = G ? a : 0; }
  setCamera(eye, tgt, fov = 38) { this.eye = eye; this.tgt = tgt; this.fov = fov; }
  basis() {
    const [ex, ey, ez] = this.eye, [tx, ty, tz] = this.tgt;
    let f = [tx - ex, ty - ey, tz - ez]; const fl = Math.hypot(...f); f = f.map(x => x / fl);
    let r = [-f[2], 0, f[0]]; const rl = Math.hypot(...r) || 1; r = r.map(x => x / rl);   // right = f × up
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    return { f, r, u };
  }
  // world point → CSS pixels on the canvas (and depth); null behind the camera
  project(p) {
    const { f, r, u } = this.basis(), d = [p[0] - this.eye[0], p[1] - this.eye[1], p[2] - this.eye[2]];
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; if (z < 0.05) return null;
    const x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2], y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
    const W = this.c.clientWidth, H = this.c.clientHeight, th = Math.tan(this.fov * Math.PI / 360);
    return [W / 2 + (x / (z * th)) * H / 2, H / 2 - (y / (z * th)) * H / 2, z];
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), W = this.c.clientWidth, H = this.c.clientHeight, s = this.scale * dpr;
    const w = Math.max(64, Math.round(W * s)), h = Math.max(64, Math.round(H * s));
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
  }
  // adaptive quality, from the real time between frames (WebGL work is asynchronous, so timing the draw call alone
  // says nothing): drop resolution quickly when frames run long, raise it slowly and only after steady good frames
  adapt(frameMs) {
    this.frameMs.push(frameMs); if (this.frameMs.length < 24) return;
    const s = this.frameMs.slice().sort((a, b) => a - b), mid = s[s.length >> 1]; this.frameMs = [];
    if (mid > 22 && this.scale > 0.3) { this.scale = Math.max(0.3, this.scale * 0.82); this.good = 0; }
    else if (mid < 18 && this.scale < this.maxScale && ++this.good >= 3) { this.scale = Math.min(this.maxScale, this.scale * 1.06); this.good = 0; }
    this.reflections = this.scale > 0.42;   // the floor reflection is the first thing to go on a struggling phone
  }
  render(time) {
    if (this.lost) return;
    const gl = this.gl, u = this.u; this.resize();
    gl.viewport(0, 0, this.c.width, this.c.height);
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let k = 0; k < NJ; k++) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], this.J[k * 3 + a]); mx[a] = Math.max(mx[a], this.J[k * 3 + a]); }
    mn = mn.map(x => x - 0.16); mx = mx.map(x => x + 0.16); mx[1] = Math.min(mx[1], this.scan + 0.02); mn[1] = Math.max(mn[1], -0.05);
    const { f, r, u: up } = this.basis();
    gl.uniform3fv(u.uJ, this.J); gl.uniform3fv(u.uG, this.G);
    gl.uniform1f(u.uGA, this.ga); gl.uniform1f(u.uVis, this.vis); gl.uniform1f(u.uScan, this.scan); gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uTan, Math.tan(this.fov * Math.PI / 360)); gl.uniform1f(u.uQ, this.reflections ? 1 : 0);
    gl.uniform3fv(u.uHeat, this.heat); gl.uniform3fv(u.uEye, this.eye); gl.uniform3fv(u.uBmin, mn); gl.uniform3fv(u.uBmax, mx);
    gl.uniform3fv(u.uFoc, [this.J[30], 0, this.J[32]]);
    gl.uniformMatrix3fv(u.uCam, false, [...r, ...up, ...f]);
    gl.uniform2f(u.uRes, this.c.width, this.c.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  destroy() { try { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {} }
}
