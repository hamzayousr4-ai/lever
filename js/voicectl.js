// Hands-free voice control: say "Lever", then a command. Everything runs on the phone:
//   DORMANT     the microphone feeds a tiny wake-word network ("Lever", js/wake.js in a worker) every 100 ms;
//               nothing is recognised, recorded or sent anywhere. Ignored while the coach itself is talking.
//   (check)     when it fires, the command recogniser looks at the last 1.3 s: only if it also hears "lever" (and
//               not "never", "clever", "level"…) does Lever wake. Otherwise it goes back to sleep without a sound.
//               Measured on 39 minutes of real speech from 10 unseen speakers: 0 false wake-ups; 41 of 42 "Lever"s
//               in unseen voices detected, even run straight into the command.
//   LISTENING   after "Lever": a soft chime, then an on-device recogniser (Vosk, Apache-2.0) that only knows
//               Lever's command words hears the next few seconds (natural pauses are fine, up to ~6 s).
//   PROCESSING  the words are turned into one intent locally (js/voicecmd.js) and run through the app's own actions.
//   RESPONDING  a short spoken answer, then straight back to DORMANT.
// Ending the workout or skipping an exercise asks "yes or no?" first. When the app is hidden or the screen locks the
// microphone is released; it resumes when the workout is visible again (a tap is needed if the browser insists).
import { parse, VOCAB } from './voicecmd.js';

const WAKE_URL = 'assets/voicectl/wake-lever.json';
const VOSK_JS = 'vendor/vosk/vosk.js';
const MODEL_PARTS = ['assets/voicectl/command-model.part1', 'assets/voicectl/command-model.part2'], MODEL_NAME = 'lever-commands-v1';
const SR16 = 16000, HOP = 1600;

// windowed-sinc low-pass + fractional resampling to 16 kHz, carrying state between chunks
class Resampler {
  constructor(from) {
    this.r = from / SR16; this.pos = 0; this.hist = new Float32Array(0);
    const N = 31, fc = 7200 / from; this.h = new Float32Array(N);
    let sum = 0; for (let i = 0; i < N; i++) { const n = i - (N - 1) / 2, s = n ? Math.sin(2 * Math.PI * fc * n) / (Math.PI * n) : 2 * fc, w = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (N - 1)); this.h[i] = s * w; sum += this.h[i]; }
    for (let i = 0; i < N; i++) this.h[i] /= sum;
  }
  push(x) {
    if (this.r === 1) return x;
    const N = this.h.length, buf = new Float32Array(this.hist.length + x.length); buf.set(this.hist); buf.set(x, this.hist.length);
    const out = [];
    while (this.pos + N + 1 < buf.length) {
      const i = Math.floor(this.pos), f = this.pos - i; let a = 0, b = 0;
      for (let k = 0; k < N; k++) { a += this.h[k] * buf[i + k]; b += this.h[k] * buf[i + k + 1]; }
      out.push(a + (b - a) * f); this.pos += this.r;
    }
    const keep = Math.floor(this.pos); this.hist = buf.slice(keep); this.pos -= keep;
    return Float32Array.from(out);
  }
}

let voskLoading = null, workletLoaded = false, ctxOf = null;
function loadVosk() {
  if (window.Vosk) return Promise.resolve(window.Vosk);
  return voskLoading ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = VOSK_JS; s.onload = () => ok(window.Vosk); s.onerror = () => { voskLoading = null; no(new Error('recogniser failed to load')); }; document.head.append(s); });
}

export function createVoiceControl({ speaking, chime, stopSpeech, onState, handle, debug, audioSession }) {
  const stats = { level: -120, prob: 0, gated: true, wakes: 0, rejected: 0, verified: 0, heard: '', blockedBySpeech: 0 };
  let state = 'off', detail = '', ctx = null, stream = null, src = null, tap = null, worker = null, rs = null, acc = [], accN = 0;
  let model = null, rec = null, ring = [], ringN = 0, listen = null, wanted = false, modelReady = false, verifying = null;
  // Siri-style spotting: while someone is talking, the speech recogniser itself listens for "lever" (it caught every
  // test "Lever", where the small first-stage network misses some voices); the network's score only helps it decide
  let spotting = false, voiceAt = 0, probHiAt = 0;
  const SPOT_SURE = 0.8, SPOT_MAYBE = 0.55, PROB_HELP = 0.3;
  const set = (s, d = '') => { if (s === 'dormant' && state !== 'dormant') { spotting = false; if (model && ctx) newRec(); } state = s; detail = d; onState?.(s, d); };

  function feedWake(x16) {
    acc.push(x16); accN += x16.length;
    while (accN >= HOP) {
      const pcm = new Float32Array(HOP); let o = 0;
      while (o < HOP) { const a = acc[0], n = Math.min(a.length, HOP - o); pcm.set(a.subarray(0, n), o); o += n; if (n === a.length) acc.shift(); else acc[0] = a.subarray(n); }
      accN -= HOP;
      if (state === 'dormant') { if (speaking()) stats.blockedBySpeech++; else worker?.postMessage({ type: 'audio', pcm, debug }, [pcm.buffer]); }
    }
  }
  function onAudio(x) {
    { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; const db = 10 * Math.log10(e / x.length + 1e-12); stats.level = Math.max(db, stats.level - 1.5); }
    // keep the last ~0.8 s, so a command said straight after "Lever" isn't clipped
    ring.push(x); ringN += x.length; while (ringN - ring[0].length > ctx.sampleRate * 1.3) ringN -= ring.shift().length;
    if (verifying) { try { rec?.acceptWaveformFloat(x, ctx.sampleRate); } catch {} if (performance.now() > verifying.until) rejectWake(); return; }
    if (state === 'listening' || state === 'confirm') { try { rec?.acceptWaveformFloat(x, ctx.sampleRate); } catch {} if (listen && performance.now() > listen.until) endListening(); return; }
    feedWake(rs.push(x));
    if (state !== 'dormant' || !modelReady) return;
    const now = performance.now(), talking = now - voiceAt < 1200 && !speaking();
    if (talking && !spotting) { spotting = true; reset(); for (const y of ring) { try { rec.acceptWaveformFloat(y, ctx.sampleRate); } catch {} } }
    else if (talking) { try { rec.acceptWaveformFloat(x, ctx.sampleRate); } catch {} }
    else if (spotting) { spotting = false; try { rec.retrieveFinalResult(); } catch {} }   // the phrase ended: its final words decide
  }

  async function loadCommands() {
    try {
      const Vosk = await loadVosk();
      // two parts (hosting caps files at 25 MiB); downloaded once, then kept extracted on the phone under this name
      model = await Vosk.createModel(`${MODEL_PARTS.map(u => new URL(u, location.href).href).join('|')}#${MODEL_NAME}`);
      newRec(); modelReady = true; try { localStorage.setItem('lever.vc.ready', '1'); } catch {}
    } catch (e) { modelReady = false; if (wanted) set('error', 'Voice commands could not load. Check your connection and try again.'); }
  }

  function heard(text) {
    if (!listen) return;
    listen.text = `${listen.text} ${text}`.trim();
    const final = listen.flushing;
    // a command only counts when the recogniser's own words include "lever" before it
    if (!listen.confirm && !/\blever\b/.test(listen.text)) { if (final) giveUp(); return; }
    const cmd = parse(listen.text);
    if (cmd.intent === 'none' || (cmd.intent === 'unknown' && !final && performance.now() < listen.hard)) { if (final) return giveUp(); return; }  // keep listening through a pause
    const L = listen; listen = null; run(cmd, L.confirm);
  }
  function endListening() {
    if (!listen || listen.flushing) return;
    listen.flushing = true; try { rec.retrieveFinalResult(); } catch {}
    setTimeout(() => { if (listen?.flushing) giveUp(); }, 900);
  }
  function giveUp() { const L = listen; listen = null; spotting = false; if (L?.confirm) { L.confirm.no?.(); return say('Okay, carrying on.'); } chime(false); set('dormant'); }
  function startListening(confirm) {             // a yes/no answer: no wake word needed
    reset(); listen = { text: '', until: performance.now() + 5000, hard: performance.now() + 8000, confirm };
    set('confirm');
  }
  async function say(text) { set('responding'); if (text) await speakOut(text); setTimeout(() => state === 'responding' && set('dormant'), 150); }
  // Like Siri: stop listening while answering. On iPhone an open microphone keeps the audio in record mode, where
  // speech can be routed to the quiet earpiece or not play at all; so the mic is let go, the answer plays normally,
  // and the mic is picked up again straight after (the recogniser, wake network and audio graph all stay loaded).
  const MIC = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
  async function speakOut(text) {
    const had = !!stream;
    if (had) { try { src?.disconnect(); } catch {} try { stream.getTracks().forEach(t => t.stop()); } catch {} stream = src = null; audioSession?.(false); }
    try { await handle.say(text); }
    finally { if (had && wanted) await reopenMic(); }
  }
  async function reopenMic() {
    try {
      audioSession?.(true);
      stream = await navigator.mediaDevices.getUserMedia({ audio: MIC });
      if (!wanted) return release();
      stream.getAudioTracks()[0].addEventListener('ended', () => { if (wanted) { release(); set('paused', 'The microphone was interrupted. Tap to listen again.'); } });
      src = ctx.createMediaStreamSource(stream); src.connect(tap);
      if (ctx.state !== 'running') await ctx.resume().catch(() => {});
      if (ctx.state !== 'running') set('paused', 'Tap the mic to listen again.');
    } catch { release(); set('paused', 'Tap the mic to listen again.'); }
  }

  async function run(cmd, confirm) {
    set('processing', cmd.text);
    if (confirm) {
      if (cmd.intent === 'yes') { const r = await confirm.yes(); return say(r?.say); }
      confirm.no?.(); return say(cmd.intent === 'no' ? 'Okay.' : 'Okay, carrying on.');
    }
    let r; try { r = await handle.command(cmd); } catch { r = { say: "Sorry, that didn't work." }; }
    if (r?.confirm) { set('responding'); await speakOut(r.confirm.ask); if (!wanted) return; return startListening(r.confirm); }
    set('done', r?.show || cmd.text);
    if (r?.say) return say(r.say);
    setTimeout(() => state === 'done' && set('dormant'), 900);
  }

  const saysLever = t => /\blever\b/.test(t);
  // a fresh recogniser for every wake-up or question, so nothing heard before can leak into a command
  function newRec() {
    try { rec?.remove(); } catch {}
    const me = rec = new model.KaldiRecognizer(ctx.sampleRate, JSON.stringify([...VOCAB, '[unk]']));
    try { me.setWords(true); } catch {}
    me.on('result', m => {
      if (me !== rec) return; const t = m.result?.text || ''; if (t) stats.heard = t;
      if (listen) return heard(t);
      if (state !== 'dormant') return;
      // spotting: a "lever" the recogniser is sure of, or a likely one the wake network also scored
      const w = (m.result?.result || []).find(x => x.word === 'lever');
      if (w) ((stats.spots ||= []).length > 20 && stats.spots.shift(), stats.spots).push(`final ${w.conf.toFixed(2)} prob${(performance.now() - probHiAt < 2500) ? '+' : '-'} “${t}”`);
      if (w && (w.conf >= SPOT_SURE || (w.conf >= SPOT_MAYBE && performance.now() - probHiAt < 2500))) spotted(t);
    });
    me.on('partialresult', m => {
      if (me !== rec) return; const t = m.result?.partial || '';
      if (listen && t) { listen.until = Math.max(listen.until, performance.now() + 1500); return; }
      // the fast path: "lever" in the partial words while the wake network also heard it, so it answers at once
      if (state === 'dormant' && saysLever(t) && performance.now() - probHiAt < 1500) { ((stats.spots ||= []).length > 20 && stats.spots.shift(), stats.spots).push(`partial “${t}”`); spotted(''); }
    });
  }
  function onWake() { probHiAt = performance.now(); }   // the network fired: the recogniser's "lever" gets the benefit of the doubt
  function spotted(text) {
    if (state !== 'dormant' || listen || speaking()) return;
    stats.verified++; stopSpeech(); chime(true);
    listen = { text: '', until: performance.now() + 4500, hard: performance.now() + 8000, confirm: null, after: true };
    set('listening');
    if (text) heard(text);           // the whole command may already be in that result
  }
  function confirmWake(text) {
    if (!verifying) return; verifying = null; stats.verified++;
    stopSpeech(); chime(true);
    listen = { text: '', until: performance.now() + 4500, hard: performance.now() + 8000, confirm: null, after: true };
    set('listening');
    if (text) heard(text);           // the whole command may already be in that result
  }
  function rejectWake() { if (!verifying) return; verifying = null; stats.rejected++; reset(); }
  const reset = () => { if (model) newRec(); };

  async function start() {
    wanted = true;
    if (state !== 'off' && state !== 'paused' && state !== 'error') return;
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode || !window.Worker) return set('unsupported', 'This browser can’t run voice control.');
    set('loading');
    let step = 'audio context';
    try {
      audioSession?.(true);   // before the audio context exists: switching afterwards can leave it hearing silence on iOS
      ctx = ctx || new AudioContext(); workletLoaded = workletLoaded && ctxOf === ctx; ctxOf = ctx;
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      step = 'microphone';
      audioSession?.(true);   // iOS only opens the microphone in a recording-capable audio session
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });   // = MIC
      if (!wanted) return release();
      stream.getAudioTracks()[0].addEventListener('ended', () => { if (wanted) { release(); set('paused', 'The microphone was interrupted. Tap to listen again.'); } });
      step = 'audio';
      src = ctx.createMediaStreamSource(stream); rs = new Resampler(ctx.sampleRate); acc = []; accN = 0; ring = []; ringN = 0;
      // the microphone tap: an AudioWorklet from a real file; if the phone refuses it, the older ScriptProcessor
      try {
        if (!ctx.audioWorklet) throw new Error('no AudioWorklet');
        if (!workletLoaded) { await ctx.audioWorklet.addModule(new URL('./tap-worklet.js', import.meta.url).href); workletLoaded = true; }
        tap = new AudioWorkletNode(ctx, 'lever-tap'); tap.port.onmessage = e => onAudio(e.data);
      } catch (we) {
        tap = ctx.createScriptProcessor(2048, 1, 1); tap.onaudioprocess = e => onAudio(new Float32Array(e.inputBuffer.getChannelData(0)));
      }
      const mute = ctx.createGain(); mute.gain.value = 0; src.connect(tap); tap.connect(mute); mute.connect(ctx.destination);
      step = 'wake word';
      if (!worker) {
        worker = new Worker(new URL('./wake-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => { if (data.type === 'score') { stats.prob = data.prob || 0; stats.gated = !!data.gated; if (!data.gated) voiceAt = performance.now(); if (data.prob >= PROB_HELP) probHiAt = performance.now(); if (data.triggered) stats.wakes++; } if (data.type === 'score' && data.triggered) onWake(); if (data.type === 'score') handle.debug?.(data); };
        await new Promise((ok, no) => { const f = ({ data }) => { if (data.type === 'ready') { worker.removeEventListener('message', f); ok(); } else if (data.type === 'error') no(new Error(data.error)); }; worker.addEventListener('message', f); worker.addEventListener('error', ev => no(new Error(ev.message || 'the wake-word worker could not start')), { once: true }); setTimeout(() => no(new Error('the wake-word worker did not answer')), 15000); worker.postMessage({ type: 'load', url: new URL(WAKE_URL, location.href).href }); });
      } else worker.postMessage({ type: 'reset' });
      if (ctx.state !== 'running') { set('paused', 'Tap to start listening.'); return; }
      if (!model) loadCommands();
      set('dormant');
    } catch (e) {
      release(); audioSession?.(false);
      const denied = e?.name === 'NotAllowedError' || e?.name === 'SecurityError';
      const why = `${step}: ${e?.name || 'Error'}${e?.message ? ' – ' + String(e.message).slice(0, 120) : ''}`;
      try { localStorage.setItem('lever.vc.err', `${new Date().toISOString()} ${why}`); } catch {}
      if (worker && step === 'wake word') { try { worker.terminate(); } catch {} worker = null; }
      set(denied ? 'denied' : 'error', denied ? 'Microphone access is off for Lever. Allow it in Settings to use voice control.' : `Voice control couldn’t start (${why}). Tap the mic to try again.`);
    }
  }
  function release() {
    listen = null;
    try { stream?.getTracks().forEach(t => t.stop()); } catch {} stream = null;
    try { src?.disconnect(); tap?.disconnect(); } catch {} src = tap = null;
  }
  function stop(keep = false) {
    wanted = keep; release();
    if (!keep) { audioSession?.(false); try { model?.terminate(); } catch {} model = rec = null; modelReady = false; worker?.terminate(); worker = null; try { ctx?.close(); } catch {} ctx = null; }
    set(keep ? 'paused' : 'off', keep ? 'Tap to listen again.' : '');
  }
  // screen locked or app hidden: let go of the microphone; pick it up again when the workout is back
  const onVis = () => { if (!wanted) return; if (document.hidden) { if (stream) stop(true); } else if (state === 'paused') start(); };
  document.addEventListener('visibilitychange', onVis);

  return { start, stop: () => stop(false), get state() { return state; }, get detail() { return detail; }, get on() { return wanted; }, get stats() { return { ...stats, state, speaking: speaking(), modelReady, sampleRate: ctx?.sampleRate || 0 }; }, _wake: onWake, _heard: t => heard(t) };
}

// Download and unpack everything voice control needs, ahead of the first workout, reporting progress:
// onProgress({ phase: 'download', pct }) while the files arrive, then { phase: 'setup' }. Resolves once the command
// recogniser is ready on this phone (kept offline from then on). Safe to call again: cached files make it quick.
export const VC_READY_KEY = 'lever.vc.ready';
export async function prepareVoiceControl(onProgress = () => {}) {
  const files = [...MODEL_PARTS, 'assets/voicectl/wake-lever.json', 'vendor/vosk/vosk.js'];
  const sizes = await Promise.all(files.map(u => fetch(u, { method: 'HEAD' }).then(r => +r.headers.get('content-length') || 0).catch(() => 0)));
  const total = sizes.reduce((a, b) => a + b, 0) || 1; let got = 0;
  for (const u of files) {
    const r = await fetch(u); if (!r.ok) throw new Error('download ' + u);
    const rd = r.body?.getReader();
    if (!rd) { got += (await r.arrayBuffer()).byteLength; onProgress({ phase: 'download', pct: Math.min(99, got / total * 100) }); continue; }
    for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.byteLength; onProgress({ phase: 'download', pct: Math.min(99, got / total * 100) }); }
  }
  onProgress({ phase: 'setup' });
  const Vosk = await loadVosk();
  const m = await Vosk.createModel(`${MODEL_PARTS.map(u => new URL(u, location.href).href).join('|')}#${MODEL_NAME}`);
  try { m.terminate(); } catch {}
  try { localStorage.setItem(VC_READY_KEY, '1'); } catch {}
}
