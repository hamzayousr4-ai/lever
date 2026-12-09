// Plays the CrossFitOS exercise clips in Lever's demo viewers. The clips are animated images with transparency, so
// the 3D figure sits on the app's own surfaces like the illustrations do. The two poses are always there; a clip is
// only loaded for a viewer that is big enough to watch and on screen, at most two at a time, and it's unloaded again
// as soon as the viewer scrolls away, closes or the app is hidden. The clip replaces the poses only after its first
// frame has been decoded, so a slow connection shows the poses, never an empty frame. Nothing loads at start-up, and
// with reduced motion the poses stay.
const MIN_W = 150, MAX_PLAY = 2;
const visible = new Set();
let io = null, queued = false;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function attach(el) {
  if (el.querySelector('img.cv')) return;
  const c = new Image();
  c.className = 'cv'; c.alt = ''; c.setAttribute('aria-hidden', 'true'); c.decoding = 'async';
  c.src = el.dataset.clip;
  el.append(c);
  // only swap once the first frame is ready to paint; a failed or unsupported clip leaves the poses in place
  (c.decode ? c.decode() : new Promise((ok, no) => { c.onload = ok; c.onerror = no; }))
    .then(() => { if (c.isConnected && c.naturalWidth) el.classList.add('vid'); })
    .catch(() => { if (c.isConnected) detach(el); });
}
function detach(el) {
  el.classList.remove('vid');
  const c = el.querySelector('img.cv');
  if (c) { c.removeAttribute('src'); c.remove(); }   // drops the decoded frames
}
function update() {
  queued = false;
  if (document.hidden || reduced()) { for (const c of document.querySelectorAll('.demo img.cv')) detach(c.parentElement); return; }
  // a sheet or the workout player on top: only its demos play, not the page underneath
  const top = [document.getElementById('player'), document.getElementById('sheet')].find(x => x && !x.hidden);
  const cand = [...visible].filter(el => el.isConnected && (!top || top.contains(el))).map(el => [el, el.getBoundingClientRect()]).filter(([, r]) => r.width >= MIN_W && r.height > 0)
    .sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height).slice(0, MAX_PLAY).map(([el]) => el);
  for (const c of document.querySelectorAll('.demo[data-clip] img.cv')) if (!cand.includes(c.parentElement)) detach(c.parentElement);
  for (const el of cand) attach(el);
  for (const el of visible) if (!el.isConnected) visible.delete(el);
}
const later = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
function scan(root = document) {
  for (const el of root.querySelectorAll?.('.demo[data-clip]:not([data-io])') || []) { el.dataset.io = '1'; io.observe(el); }
}
export function initDemoVideos() {
  if (io || !('IntersectionObserver' in window)) return;
  io = new IntersectionObserver(es => { for (const e of es) e.isIntersecting ? visible.add(e.target) : (visible.delete(e.target), detach(e.target)); later(); }, { threshold: 0.3 });
  new MutationObserver(ms => {
    let add = false;
    for (const m of ms) {
      if (m.type !== 'childList') continue;
      if ([...m.addedNodes].some(n => n.nodeType === 1 && !n.classList.contains('cv'))) add = true;
      for (const n of m.removedNodes) if (n.nodeType === 1) for (const el of [n, ...n.querySelectorAll('.demo[data-io]')]) if (el.dataset?.io) { io.unobserve(el); visible.delete(el); detach(el); }
    }
    if (add) scan();
    later();
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', later);
  addEventListener('resize', later);
  scan(); later();
}
