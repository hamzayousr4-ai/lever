// Pose estimation: loads MediaPipe Pose Landmarker (on the device; video never leaves the phone) and runs it on
// video frames, with timing and recovery.
// Pose model: lite. Benchmarked against 'full' on 47 real exercise videos with this counter: full was no more
// accurate (36 vs 37 within one rep) and is a 9 MB download that runs ~2x slower. One person is tracked: asking
// MediaPipe for two makes it re-detect every frame and the joints get jumpy (one push-up video: 23 of 30 counted
// vs 7). The tracker already sticks to the person it found; PersonLock stops a passer-by taking over on a dropout.
const MODEL = 'lite';
let landmarker = null, loading = null, delegate = null, fails = 0;
const base = new URL('../', import.meta.url).href;
let vision = null, files = null;
const opts = d => ({ baseOptions: { modelAssetPath: base + `vendor/models/pose_landmarker_${MODEL}.task`, delegate: d }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
async function create(d) { landmarker = await vision.PoseLandmarker.createFromOptions(files, opts(d)); delegate = d; fails = 0; return landmarker; }
// GPU first (WebGL); CPU (WASM) if the GPU can't be used on this device.
export async function loadPose() {
  if (landmarker) return landmarker;
  if (loading) return loading;
  loading = (async () => {
    vision = vision || await import(base + 'vendor/mediapipe/vision_bundle.mjs');
    files = files || await vision.FilesetResolver.forVisionTasks(base + 'vendor/mediapipe/wasm');
    // diagnostics: localStorage lever.posecpu = 1 forces the CPU path (to compare devices or rule the GPU out)
    let cpu = false; try { cpu = localStorage.getItem('lever.posecpu') === '1'; } catch {}
    if (cpu) return await create('CPU');
    try { return await create('GPU'); } catch { return await create('CPU'); }
  })();
  try { return await loading; } catch (e) { loading = null; throw e; }
}
let lastTs = -1;
// One frame. Returns the result, or null for a frame that couldn't be read. If the GPU keeps failing (the WebGL
// context was lost, which happens when iOS reclaims memory), the tracker is rebuilt on the CPU instead of every
// frame failing silently for the rest of the set.
export function detectPose(video, ts) {
  if (!landmarker) return null;
  if (ts <= lastTs) ts = lastTs + 1; lastTs = ts; // MediaPipe needs strictly increasing timestamps
  try { const r = landmarker.detectForVideo(video, ts); fails = 0; return r; }
  catch {
    if (++fails >= 8 && !loading?.rebuild) {
      const old = landmarker; landmarker = null;
      loading = Object.assign((async () => { try { old.close?.(); } catch {} return create('CPU'); })().finally(() => { loading = null; }), { rebuild: true });
    }
    return null;
  }
}
export const poseInfo = () => ({ model: MODEL, delegate });

// Smoothing for drawing the skeleton only (counting reads the raw landmarks, so it adds no delay to a rep).
// One Euro filter (Casiez et al., CHI 2012): strong smoothing while a joint is nearly still (no shimmer), little
// while it moves fast (no lag).
class OneEuro {
  constructor(minCut = 1.2, beta = 0.6, dCut = 1) { this.mc = minCut; this.b = beta; this.dc = dCut; this.x = null; this.dx = 0; this.t = 0; }
  f(x, t) {
    if (this.x == null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, (t - this.t) / 1000); this.t = t;
    const a = c => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    const dx = (x - this.x) / dt; this.dx += a(this.dc) * (dx - this.dx);
    this.x += a(this.mc + this.b * Math.abs(this.dx)) * (x - this.x); return this.x;
  }
}
export class LandmarkSmoother {
  constructor() { this.f = null; }
  reset() { this.f = null; }
  apply(lm, t) {
    if (!lm) { this.f = null; return null; }
    this.f = this.f || lm.map(() => [new OneEuro(), new OneEuro()]);
    return lm.map((p, i) => ({ ...p, x: this.f[i][0].f(p.x, t), y: this.f[i][1].f(p.y, t) }));
  }
}
