// "Lever" wake-word detector, entirely on the device. A tiny convolutional network (trained for Lever with Heed,
// Apache-2.0) looks at the last second of audio every 100 ms. The features match Heed's Python pipeline exactly:
// causal 100 Hz high-pass + 50/60 Hz notches, 1-s window, -3 dBFS peak normalisation, 40-bin log-mel (25 ms Hann
// window zero-padded to 512, 10 ms hop, centred with reflect padding), per-bin mean subtraction. It only runs the
// network when the window holds enough voice-band energy, and fires after two hops in a row above threshold.
// Input: 16 kHz mono Float32 chunks of 1600 samples. No audio leaves the device; nothing is stored.
const SR = 16000, HOP = 160, WIN = 400, NFFT = 512, NBIN = NFFT / 2 + 1;
const f32 = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Float32Array(u.buffer); };

function melBank(nMels) {
  const hz2mel = h => 2595 * Math.log10(1 + h / 700), mel2hz = m => 700 * (10 ** (m / 2595) - 1);
  const lo = hz2mel(0), hi = hz2mel(SR / 2), pts = [];
  for (let i = 0; i < nMels + 2; i++) pts.push(mel2hz(lo + (hi - lo) * i / (nMels + 1)));
  const fb = []; for (let m = 0; m < nMels; m++) {
    const row = new Float32Array(NBIN), [l, c, r] = [pts[m], pts[m + 1], pts[m + 2]];
    for (let k = 0; k < NBIN; k++) { const f = k * (SR / 2) / (NBIN - 1); row[k] = Math.max(0, Math.min((f - l) / (c - l + 1e-9), (r - f) / (r - c + 1e-9))); }
    fb.push(row);
  }
  return fb;
}
// radix-2 FFT of a real frame (in place on re/im of length NFFT)
const REV = new Uint16Array(NFFT), COS = new Float64Array(NFFT / 2), SIN = new Float64Array(NFFT / 2);
for (let i = 0, j = 0; i < NFFT; i++) { REV[i] = j; let b = NFFT >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; }
for (let i = 0; i < NFFT / 2; i++) { COS[i] = Math.cos(-2 * Math.PI * i / NFFT); SIN[i] = Math.sin(-2 * Math.PI * i / NFFT); }
function fft(re, im) {
  for (let i = 0; i < NFFT; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= NFFT; size <<= 1) {
    const half = size >> 1, step = NFFT / size;
    for (let i = 0; i < NFFT; i += size) for (let j = 0; j < half; j++) {
      const k = j * step, a = i + j, b = a + half, tr = re[b] * COS[k] - im[b] * SIN[k], ti = re[b] * SIN[k] + im[b] * COS[k];
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}
// torch.hann_window(400) (periodic), centred in the 512-point frame
const HANN = new Float64Array(NFFT); for (let i = 0; i < WIN; i++) HANN[i + (NFFT - WIN) / 2] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN);

export function logMel(x, fb, out) {           // x: Float32Array(16000) → out: Float32Array(nMels * frames), CMN applied
  const nM = fb.length, F = Math.floor(x.length / HOP) + 1, pad = NFFT / 2, re = new Float64Array(NFFT), im = new Float64Array(NFFT), pw = new Float64Array(NBIN);
  const at = i => x[i < 0 ? -i : i >= x.length ? 2 * (x.length - 1) - i : i];        // reflect padding
  for (let t = 0; t < F; t++) {
    const s = t * HOP - pad;
    for (let i = 0; i < NFFT; i++) { re[i] = at(s + i) * HANN[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < NBIN; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < nM; m++) { const row = fb[m]; let v = 0; for (let k = 0; k < NBIN; k++) v += row[k] * pw[k]; out[m * F + t] = Math.log(Math.max(v, 1e-9)); }
  }
  for (let m = 0; m < nM; m++) { let mu = 0; for (let t = 0; t < F; t++) mu += out[m * F + t]; mu /= F; for (let t = 0; t < F; t++) out[m * F + t] -= mu; }
  return F;
}

export class WakeDetector {
  constructor(M) {
    this.M = M; this.threshold = M.threshold; this.fb = melBank(M.nMels);
    this.inS = f32(M.inScale); this.inB = f32(M.inShift); this.fcW = f32(M.fcW);
    this.layers = M.layers.map(l => ({ ...l, w: f32(l.w), b: l.b ? f32(l.b) : null }));
    this.buf = new Float32Array(SR); this.mel = new Float32Array(M.nMels * 101); this.reset();
  }
  reset() { this.buf.fill(0); this.zi = this.M.filter.map(() => null); this.above = 0; this.last = -1e9; this.t = 0; }
  // causal high-pass + notches, with each stage's state carried between chunks (scipy sosfilt, DF-II transposed)
  filter(x) {
    let y = Float64Array.from(x);
    this.M.filter.forEach((st, si) => {
      if (!this.zi[si]) this.zi[si] = st.zi.map(z => z.map(v => v * y[0]));
      const zi = this.zi[si];
      st.sos.forEach(([b0, b1, b2, , a1, a2], k) => {
        let z0 = zi[k][0], z1 = zi[k][1];
        for (let i = 0; i < y.length; i++) { const xi = y[i], yi = b0 * xi + z0; z0 = b1 * xi - a1 * yi + z1; z1 = b2 * xi - a2 * yi; y[i] = yi; }
        zi[k][0] = z0; zi[k][1] = z1;
      });
    });
    return y;
  }
  // energy + voice-band gate on the filtered window (cheap: averaged 512-point spectra)
  gate() {
    const x = this.buf; let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i];
    const rms = Math.sqrt(e / x.length); if (rms < 10 ** (-55 / 20)) return false;
    const re = new Float64Array(NFFT), im = new Float64Array(NFFT); let tot = 0, band = 0;
    for (let s = 0; s + NFFT <= x.length; s += 2000) {
      for (let i = 0; i < NFFT; i++) { re[i] = x[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / NFFT)); im[i] = 0; }
      fft(re, im);
      for (let k = 0; k < NBIN; k++) { const p = re[k] * re[k] + im[k] * im[k], f = k * SR / NFFT; tot += p; if (f >= 100 && f <= 7000) band += p; }
    }
    return band / Math.max(tot, 1e-12) >= 0.15;
  }
  net() {
    const M = this.M, nM = M.nMels, F = logMel(this.peakNorm(), this.fb, this.mel);
    let x = new Float32Array(nM * F), C = nM, T = F;
    for (let m = 0; m < nM; m++) for (let t = 0; t < F; t++) x[m * F + t] = this.mel[m * F + t] * this.inS[m] + this.inB[m];
    for (const L of this.layers) {
      if (L.type === 'conv' || L.type === 'dw') {
        const cout = L.type === 'conv' ? L.cout : L.c, To = Math.floor((T + 2 * L.pad - L.k) / L.stride) + 1, y = new Float32Array(cout * To);
        for (let o = 0; o < cout; o++) for (let t = 0; t < To; t++) {
          let v = L.b ? L.b[o] : 0; const t0 = t * L.stride - L.pad;
          if (L.type === 'conv') { for (let c = 0; c < L.cin; c++) for (let j = 0; j < L.k; j++) { const ti = t0 + j; if (ti >= 0 && ti < T) v += L.w[(o * L.cin + c) * L.k + j] * x[c * T + ti]; } }
          else for (let j = 0; j < L.k; j++) { const ti = t0 + j; if (ti >= 0 && ti < T) v += L.w[o * L.k + j] * x[o * T + ti]; }
          y[o * To + t] = L.relu && v < 0 ? 0 : v;
        }
        x = y; C = cout; T = To;
      } else {                                         // pointwise
        const y = new Float32Array(L.cout * T);
        for (let o = 0; o < L.cout; o++) for (let t = 0; t < T; t++) { let v = L.b[o]; for (let c = 0; c < L.cin; c++) v += L.w[o * L.cin + c] * x[c * T + t]; y[o * T + t] = L.relu && v < 0 ? 0 : v; }
        x = y; C = L.cout;
      }
    }
    // the pooled 64-number summary of this second of sound: the classifier's input, and the "voice fingerprint" that
    // personal wake training (Siri-style setup) compares against
    const emb = this.emb && this.emb.length === C ? this.emb : (this.emb = new Float32Array(C));
    let z = M.fcB; for (let c = 0; c < C; c++) { let mu = 0; for (let t = 0; t < T; t++) mu += x[c * T + t]; emb[c] = mu / T; z += this.fcW[c] * emb[c]; }
    return 1 / (1 + Math.exp(-z));
  }
  peakNorm() { const x = this.buf; let p = 0; for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i])); if (p < 1e-6) return x; const g = 10 ** (-3 / 20) / p, y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * g; return y; }
  // feed 1600 new samples (100 ms); returns { prob, triggered, gated }
  push(chunk, now = (this.t += 0.1)) {
    const y = this.filter(chunk), n = y.length;
    this.buf.copyWithin(0, n); for (let i = 0; i < n; i++) this.buf[SR - n + i] = y[i];
    if (!this.gate()) { this.above = 0; return { prob: 0, triggered: false, gated: true }; }
    const prob = this.net();
    this.above = prob > this.threshold ? this.above + 1 : 0;
    let triggered = false;
    if (this.above >= 2 && now - this.last > 0.7) { triggered = true; this.last = now; this.above = 0; }
    return { prob, triggered, gated: false };
  }
}
