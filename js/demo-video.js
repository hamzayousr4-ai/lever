// Plays the CrossFitOS exercise clips in Lever's demo viewers. The pictures are always there (poster, and a start/peak
// flip in small thumbnails); a clip is only loaded for a viewer that is big enough to watch and on screen, at most two
// at a time, and it's unloaded again as soon as the viewer scrolls away, closes or the app is hidden. Nothing loads
// at start-up, and with reduced motion or no video support the pictures stay.
const MIN_W = 150, MAX_PLAY = 2;
const visible = new Set();
let io = null, queued = false;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function attach(el) {
  if (el.querySelector('video')) return;
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
  for (const a of ['muted', 'playsinline', 'loop', 'disablepictureinpicture']) v.setAttribute(a, '');
  v.setAttribute('aria-hidden', 'true'); v.className = 'cv';
  v.addEventListener('playing', () => el.classList.add('vid'));
  v.addEventListener('error', () => detach(el));
  v.src = el.dataset.clip; el.append(v);
  v.play().catch(() => {});
}
function detach(el) {
  const v = el.querySelector('video'); el.classList.remove('vid');
  if (!v) return;
  v.pause(); v.removeAttribute('src'); v.load(); v.remove();     // frees the decoder and its memory
}
function update() {
  queued = false;
  if (document.hidden || reduced()) { for (const el of document.querySelectorAll('.demo video')) detach(el.parentElement); return; }
  // a sheet or the workout player on top: only its demos play, not the page underneath
  const top = [document.getElementById('player'), document.getElementById('sheet')].find(x => x && !x.hidden);
  const cand = [...visible].filter(el => el.isConnected && (!top || top.contains(el))).map(el => [el, el.getBoundingClientRect()]).filter(([, r]) => r.width >= MIN_W && r.height > 0)
    .sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height).slice(0, MAX_PLAY).map(([el]) => el);
  for (const v of document.querySelectorAll('.demo[data-clip] video')) if (!cand.includes(v.parentElement)) detach(v.parentElement);
  for (const el of cand) { attach(el); const v = el.querySelector('video'); if (v?.paused) v.play().catch(() => {}); }
  for (const el of visible) if (!el.isConnected) visible.delete(el);
}
const later = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
function scan(root = document) {
  for (const el of root.querySelectorAll?.('.demo[data-clip]:not([data-io])') || []) { el.dataset.io = '1'; io.observe(el); }
}
export function initDemoVideos() {
  if (io || !('IntersectionObserver' in window) || !document.createElement('video').canPlayType('video/mp4')) return;
  io = new IntersectionObserver(es => { for (const e of es) e.isIntersecting ? visible.add(e.target) : (visible.delete(e.target), detach(e.target)); later(); }, { threshold: 0.3 });
  new MutationObserver(ms => {
    let add = false;
    for (const m of ms) {
      if (m.type !== 'childList') continue;
      if (m.addedNodes.length) add = true;
      for (const n of m.removedNodes) if (n.nodeType === 1) for (const el of [n, ...n.querySelectorAll('.demo[data-io]')]) if (el.dataset?.io) { io.unobserve(el); visible.delete(el); detach(el); }
    }
    if (add) scan();
    later();
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', later);
  addEventListener('resize', later);
  scan(); later();
}
