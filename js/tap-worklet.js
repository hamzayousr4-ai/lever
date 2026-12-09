// Lever voice control: passes microphone audio to the page in 2048-sample blocks (loaded by js/voicectl.js)
class Tap extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process(inp) { const c = inp[0] && inp[0][0]; if (c) { this.b.set(c, this.n); this.n += c.length; if (this.n >= 2048) { this.port.postMessage(this.b.slice(0, this.n)); this.n = 0; } } return true; } }
registerProcessor('lever-tap', Tap);
