// Spoken coaching. First choice: a pre-recorded natural voice pack (assets/voice/<id>), stitched sentence by sentence.
// Fallbacks: Claude voice (when the page runs inside Claude), then the device's own speech engine.
import { pronounce } from './lines.js';
let tts = null, settings = { voice: true, rate: 1, voiceName: '', sounds: true, coach: 'coach' }, ctx = null;
let pack = null, packId = null, packBytes = null, packing = null;
const decoded = new Map();
let playing = [], token = 0;

export const COACHES = { coach: 'Lever coach — natural, energetic', device: 'Phone\u2019s built-in voice' };
export const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const split = t => t.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);

export function configure(s) { if (!s.coach) s.coach = 'coach'; settings = s; if (s.coach !== packId) loadPack(s.coach).catch(() => {}); }
export async function init() {
  try { if (window.claude && window.claude.use) tts = await window.claude.use('tts'); } catch { tts = null; }
  setRecording(recording);
}
// iPhone audio session: 'playback' plays even with the silent switch on, but iOS won't open the microphone in it.
// While voice control is listening it's 'play-and-record', which also plays through the silent switch.
let recording = false;
export function setRecording(on) {
  recording = !!on;
  try { if (navigator.audioSession) navigator.audioSession.type = on ? 'play-and-record' : 'playback'; } catch {}
}

export async function loadPack(id) {
  if (!id || id === 'device') { pack = null; packId = id; return; }
  if (packId === id && (pack || packing)) return packing;
  packId = id; pack = null; decoded.clear();
  const base = new URL(`../assets/voice/${id}/`, import.meta.url).href;
  packing = (async () => {
    const r = await fetch(base + 'index.json'); if (!r.ok) throw new Error('no pack');
    const idx = await r.json();
    const b = await fetch(base + 'clips.mp3'); if (!b.ok) throw new Error('no pack');
    packBytes = await b.arrayBuffer();
    pack = idx; // { map: { normText: [offset, length] } }
  })();
  try { await packing; } catch { pack = null; } finally { packing = null; }
  for (const id of extras.keys()) loadExtra(id).catch(() => {});
}
// An extra pack recorded in the same voice (the voice-control answers, 'coach-vc'): merged into the coach pack, so
// sentences from both play as one voice. Loaded only when hands-free is on; merged again if the coach pack reloads.
const extras = new Map();
export async function loadExtra(id) {
  if (!extras.has(id)) extras.set(id, (async () => {
    const base = new URL(`../assets/voice/${id}/`, import.meta.url).href;
    const r = await fetch(base + 'index.json'); if (!r.ok) throw new Error('no pack');
    const b = await fetch(base + 'clips.mp3'); if (!b.ok) throw new Error('no pack');
    return { map: (await r.json()).map, bytes: await b.arrayBuffer() };
  })().catch(e => { extras.delete(id); throw e; }));
  const x = await extras.get(id);
  if (packing) await packing.catch?.(() => {});
  if (!pack || pack.merged?.includes(id)) return;
  const off = packBytes.byteLength, all = new Uint8Array(off + x.bytes.byteLength);
  all.set(new Uint8Array(packBytes), 0); all.set(new Uint8Array(x.bytes), off);
  const map = { ...pack.map }; for (const [k, [o, n]] of Object.entries(x.map)) if (!map[k]) map[k] = [o + off, n];
  packBytes = all.buffer; pack = { ...pack, map, merged: [...(pack.merged || []), id] };
}
export const hasPack = () => !!pack;
export const engineName = () => pack ? 'the Lever coach voice (pre-recorded, works offline)' : settings.coach === 'coach' ? 'the Lever coach voice (loading…)' : tts ? 'the Claude voice' : ('speechSynthesis' in window ? 'your phone\u2019s built-in voice' : 'no voice — not supported here');
export function voices() { try { return speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); } catch { return []; } }

let primed = false;
export function unlock() {
  try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch {}
  // iPhone only lets the speech engine talk later (voice-control answers aren't in the recorded pack) once it has
  // spoken from a tap: say nothing, silently, from this one
  if (!primed && typeof speechSynthesis !== 'undefined') { primed = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch {} }
}
async function clip(key) {
  if (decoded.has(key)) return decoded.get(key);
  const [off, len] = pack.map[key];
  const p = ctx.decodeAudioData(packBytes.slice(off, off + len));
  decoded.set(key, p);
  return p;
}
// Decode the clips a session will need ahead of time so speech starts instantly.
export function preload(texts) {
  if (!pack) return;
  unlock();
  for (const t of texts) for (const s of split(t)) { const k = norm(s); if (pack.map[k]) clip(k).catch(() => decoded.delete(k)); }
}
export const covers = text => !!pack && split(text).every(s => pack.map[norm(s)]);
export const stats = { pack: 0, fallback: 0, misses: [] }; // QA: lines spoken without a recording

export function stop() {
  token++;
  for (const s of playing) { try { s.stop(); } catch {} } playing = []; speakingUntil = 0;
  try { tts && tts.stop(); } catch {} try { speechSynthesis.cancel(); } catch {}
}

// Sentences that may be left out when they aren't in the voice pack (exercise names and cues added after it was
// recorded): the rest of the line is still said in the coach's voice instead of switching to the device voice.
let optional = new Set();
export function setOptional(list) { optional = new Set(list.map(norm)); }
// Is the coach talking right now? (voice control ignores the microphone while it is, so Lever never hears itself)
let speakingUntil = 0, ttsBusy = 0, lastLine = '';
// is the coach talking? (voice control ignores the mic meanwhile). iOS can leave speechSynthesis.speaking stuck on,
// and a device voice can fail to report its end, so those only count within 20 s of the last line starting
let sayAt = 0;
export const speaking = () => Date.now() < speakingUntil || (Date.now() - sayAt < 20000 && (ttsBusy > 0 || (typeof speechSynthesis !== 'undefined' && speechSynthesis.speaking)));
export const last = () => lastLine;
export async function say(text, force = false) {
  sayAt = Date.now();
  if ((!settings.voice && !force) || !text) return;
  lastLine = text;
  if (pack && !covers(text)) {
    const parts = split(text), miss = parts.filter(s => !pack.map[norm(s)]);
    if (miss.every(s => optional.has(norm(s)))) { text = parts.filter(s => pack.map[norm(s)]).join(' '); if (!text) return; }
  }
  if (pack) { if (covers(text)) stats.pack++; else { stats.fallback++; stats.misses.push(...split(text).filter(s => !pack.map[norm(s)])); } }
  if (covers(text)) {
    stop(); unlock();
    const my = ++token;
    try {
      const bufs = await Promise.all(split(text).map(s => clip(norm(s))));
      if (my !== token) return;
      let t = ctx.currentTime + 0.03;
      const rate = settings.rate || 1;
      for (const b of bufs) {
        const src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
        const g = ctx.createGain(); g.gain.value = 1;
        src.connect(g); g.connect(ctx.destination); src.start(t); playing.push(src);
        t += b.duration / rate + 0.14;
      }
      speakingUntil = Date.now() + (t - ctx.currentTime) * 1000 + 250;
      await new Promise(r => setTimeout(r, (t - ctx.currentTime) * 1000));
      return;
    } catch { /* fall through to speech engines */ }
  }
  const spoken = pronounce(text);
  ttsBusy++;
  try { if (tts) return await tts.speak(spoken, { rate: settings.rate || 1 }).catch(() => fallback(spoken)); return await fallback(spoken); }
  finally { ttsBusy--; speakingUntil = Math.max(speakingUntil, Date.now() + 250); }
}
// Voice control acknowledgements: a soft two-note rise when Lever starts listening, a fall when it gives up.
export function chime(up = true) {
  if (!settings.sounds) return;
  try {
    unlock(); const t = ctx.currentTime;
    (up ? [660, 990] : [740, 494]).forEach((f, k) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + k * 0.07); g.gain.exponentialRampToValueAtTime(0.07, t + k * 0.07 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + k * 0.07 + 0.11);
      o.connect(g); g.connect(ctx.destination); o.start(t + k * 0.07); o.stop(t + k * 0.07 + 0.13);
    });
    speakingUntil = Math.max(speakingUntil, Date.now() + 300);
  } catch {}
}
function pickVoice() {
  const vs = voices();
  return vs.find(v => v.name === settings.voiceName) || vs.find(v => /natural|neural|premium|enhanced/i.test(v.name) && /en-(AU|GB|US)/i.test(v.lang)) || vs.find(v => /Google UK English|Samantha|Karen|Daniel/i.test(v.name)) || vs[0];
}
function fallback(text) {
  return new Promise(res => {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice(); if (v) u.voice = v;
      u.rate = settings.rate || 1; u.onend = res; u.onerror = res;
      speechSynthesis.speak(u); setTimeout(res, 12000);
    } catch { res(); }
  });
}
// Warm-up: a soft breath of air rising into the next move (filtered noise, no tone)
export function swell(sec = 1.1) {
  if (!settings.sounds) return;
  try {
    unlock(); const t = ctx.currentTime, n = ctx.createBufferSource(), buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * (sec + 0.3)), ctx.sampleRate), ch = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < ch.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; ch[i] = b * 6; }
    const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1800, t + sec);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + sec * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + sec + 0.25);
    n.buffer = buf; n.connect(f); f.connect(g); g.connect(ctx.destination); n.start(t); n.stop(t + sec + 0.3);
  } catch {}
}
// Rank-up ceremony sounds: a rising charge, then an impact (sub drop + struck metal + major chord).
export function charge(sec = 1.3) {
  try { navigator.vibrate?.([15, 90, 20, 70, 25, 50, 30, 35, 40, 20, 50]); } catch {}
  if (!settings.sounds) return;
  try {
    unlock(); const t = ctx.currentTime, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + sec);
    f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5000, t + sec); f.Q.value = 6;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + sec * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + sec + 0.05);
    o.connect(f); f.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + sec + 0.1);
  } catch {}
}
export function impact() {
  try { navigator.vibrate?.([90, 40, 140]); } catch {}
  if (!settings.sounds) return;
  try {
    unlock(); const t = ctx.currentTime, out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination);
    const b = ctx.createOscillator(), bg = ctx.createGain(); b.type = 'sine'; b.frequency.setValueAtTime(110, t); b.frequency.exponentialRampToValueAtTime(38, t + 0.5);
    bg.gain.setValueAtTime(0.5, t); bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.7); b.connect(bg); bg.connect(out); b.start(t); b.stop(t + 0.75);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((fr, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = fr;
      g.gain.setValueAtTime(0.0001, t + 0.04 + i * 0.03); g.gain.exponentialRampToValueAtTime(0.07, t + 0.08 + i * 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.9); });
  } catch {}
  clank(true);
}
// A struck-steel 'clank' for level-ups: inharmonic partials with a fast decay, plus a short noise tick.
export function clank(big = false) {
  try { navigator.vibrate?.(big ? [30, 40, 60] : [25, 20, 25]); } catch {}
  if (!settings.sounds) return;
  try {
    unlock(); const t = ctx.currentTime, out = ctx.createGain(); out.gain.value = big ? 0.22 : 0.16; out.connect(ctx.destination);
    for (const [f, d, v] of [[392, 0.9, 1], [1043, 0.55, 0.6], [1797, 0.35, 0.45], [2719, 0.22, 0.3]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f * (big ? 0.8 : 1);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.05);
    }
    const n = ctx.createBufferSource(), buf = ctx.createBuffer(1, ctx.sampleRate * 0.04, ctx.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
    const ng = ctx.createGain(); ng.gain.value = 0.5; n.buffer = buf; n.connect(ng); ng.connect(out); n.start(t);
  } catch {}
}
export function beep(freq = 880, ms = 120, vol = 0.12) {
  try { navigator.vibrate?.(ms >= 150 ? [40, 30, 40] : 15); } catch {}
  if (!settings.sounds) return;
  try {
    unlock(); const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq; o.type = 'sine'; g.gain.value = vol;
    o.connect(g); g.connect(ctx.destination); o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ms / 1000); o.stop(ctx.currentTime + ms / 1000 + 0.02);
  } catch {}
}
