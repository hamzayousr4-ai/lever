// Runs the "Lever" wake-word detector off the main thread. Receives 16 kHz Float32 chunks of 1600 samples.
import { WakeDetector } from './wake.js';
let det = null;
self.onmessage = async ({ data }) => {
  if (data.type === 'load') {
    try { det = new WakeDetector(await (await fetch(data.url)).json()); self.postMessage({ type: 'ready' }); }
    catch (e) { self.postMessage({ type: 'error', error: String(e) }); }
  } else if (data.type === 'audio' && det) {
    const r = det.push(data.pcm);
    self.postMessage({ type: 'score', ...r });   // every 100 ms: the score drives the live voice test at #diag
  } else if (data.type === 'reset' && det) det.reset();
};
