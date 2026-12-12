// Camera acquisition: which camera and lens to open, and keeping it running.
//  - lens: iOS gives facingMode 'environment' a virtual multi-lens camera that swaps lenses and crops on its own (it
//    looks like a random zoom), so each mode opens one physical lens by id: "Back Ultra Wide Camera" for 0.5×,
//    "Back Camera" for 1×. Android may instead offer a zoom below 1. Front cameras have no wider lens.
//  - recovery: a camera can stop mid-set (a call comes in, another app takes it, the app goes to the background,
//    the picture freezes). watchStream notices and asks for a restart, instead of leaving a frozen picture that
//    silently counts nothing.
// Back camera 0.5× (ultra-wide). iPhone Safari lists each back lens as its own camera ("Back Ultra Wide Camera");
// Android may instead offer a zoom below 1. Front cameras have no wider lens.
const WIDE_KEY = 'lever.camWide';
export const wantWide = () => { try { return localStorage.getItem(WIDE_KEY) !== '0'; } catch { return true; } };
export const setWide = on => { try { localStorage.setItem(WIDE_KEY, on ? '1' : '0'); } catch {} };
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

// Watches a running camera. Calls onLost(reason) once when the track ends, is muted for more than 1.5 s, or the
// picture stops changing for 2.5 s while the page is visible; also calls onLost('resume') when the page comes back
// to the foreground (iOS stops the camera in the background). Returns a function that stops watching.
export function watchStream(stream, video, onLost) {
  const track = stream.getVideoTracks()[0]; let done = false, muteT = null, lastT = -1, lastChange = performance.now(), timer = 0;
  const lost = why => { if (done) return; done = true; stop(); onLost(why); };
  const onEnd = () => lost('ended');
  const onMute = () => { clearTimeout(muteT); muteT = setTimeout(() => track.muted && lost('muted'), 1500); };
  const onVis = () => { if (document.visibilityState === 'visible' && (track.readyState === 'ended' || track.muted)) lost('resume'); };
  track?.addEventListener('ended', onEnd); track?.addEventListener('mute', onMute); document.addEventListener('visibilitychange', onVis);
  // frames actually shown: requestVideoFrameCallback where it exists (a dead stream's clock can keep running)
  let shown = 0, rvfc = 0; const onFrame = () => { shown++; if (!done) rvfc = video.requestVideoFrameCallback(onFrame); };
  if ('requestVideoFrameCallback' in video) rvfc = video.requestVideoFrameCallback(onFrame);
  timer = setInterval(() => {
    if (track && track.readyState === 'ended') return lost('ended');                // stopped by the system or another app
    if (document.hidden) { lastChange = performance.now(); return; }
    const mark = rvfc ? shown : video.currentTime;
    if (mark !== lastT) { lastT = mark; lastChange = performance.now(); }
    else if (performance.now() - lastChange > 2500 && video.readyState >= 2) lost('frozen');
  }, 500);
  function stop() { clearInterval(timer); if (rvfc) try { video.cancelVideoFrameCallback(rvfc); } catch {} clearTimeout(muteT); track?.removeEventListener('ended', onEnd); track?.removeEventListener('mute', onMute); document.removeEventListener('visibilitychange', onVis); }
  return () => { done = true; stop(); };
}
