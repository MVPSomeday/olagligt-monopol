// Small synthesised sound effects, so the game needs no audio files. Nothing plays until the first click.
let ctx = null, out = null, noiseBuf = null;
let volume = 0.6;
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  out = ctx.createGain(); out.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  out.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function setVolume(v) { volume = v; if (out) out.gain.value = v; }

function tone(f, t, len, { type = 'sine', gain = 0.2, to = null, attack = 0.005 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.currentTime + t;
  o.type = type; o.frequency.setValueAtTime(f, s);
  if (to) o.frequency.exponentialRampToValueAtTime(to, s + len);
  g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(gain, s + attack); g.gain.exponentialRampToValueAtTime(0.0008, s + len);
  o.connect(g).connect(out); o.start(s); o.stop(s + len + 0.02);
}
function noise(t, len, { f = 1800, q = 1, gain = 0.25, type = 'bandpass', to = null } = {}) {
  const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), s = ctx.currentTime + t;
  n.buffer = noiseBuf; n.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, s);
  if (to) b.frequency.exponentialRampToValueAtTime(to, s + len);
  g.gain.setValueAtTime(gain, s); g.gain.exponentialRampToValueAtTime(0.0008, s + len);
  n.connect(b).connect(g).connect(out); n.start(s, Math.random() * 0.5); n.stop(s + len + 0.02);
}
const FX = {
  dice() { for (let i = 0; i < 9; i++) noise(i * 0.085 + Math.random() * 0.03, 0.05, { f: 1500 + Math.random() * 1800, q: 4, gain: 0.4 * (1 - i / 11) }); },
  step() { noise(0, 0.035, { f: 900, q: 3, gain: 0.16 }); tone(330, 0, 0.05, { gain: 0.04, type: 'triangle' }); },
  cash() { tone(1318, 0, 0.12, { gain: 0.09 }); tone(1976, 0.07, 0.3, { gain: 0.1 }); },
  pay() { tone(520, 0, 0.12, { gain: 0.09, type: 'triangle' }); tone(390, 0.09, 0.2, { gain: 0.09, type: 'triangle' }); },
  buy() { tone(784, 0, 0.12, { gain: 0.1 }); tone(988, 0.08, 0.12, { gain: 0.1 }); tone(1568, 0.16, 0.35, { gain: 0.11 }); },
  build() { tone(420, 0, 0.3, { to: 1500, gain: 0.07, type: 'sawtooth' }); tone(1500, 0.18, 0.3, { gain: 0.05 }); },
  card() { noise(0, 0.12, { f: 3500, to: 1200, q: 0.8, gain: 0.2 }); },
  gavel() { noise(0, 0.06, { f: 500, q: 2, gain: 0.8 }); tone(170, 0, 0.14, { gain: 0.35, type: 'triangle' }); },
  bid() { tone(700, 0, 0.07, { gain: 0.08, type: 'square' }); },
  jail() { for (const t of [0, 0.18]) { noise(t, 0.3, { f: 2400, q: 9, gain: 0.35 }); tone(140, t, 0.3, { gain: 0.25, type: 'square' }); } },
  fly() { noise(0, 1.8, { f: 300, to: 1600, q: 0.8, gain: 0.3 }); },
  train() { for (let i = 0; i < 6; i++) noise(i * 0.17, 0.09, { f: 700, q: 2, gain: 0.25 }); },
  spin() { for (let i = 0; i < 22; i++) tone(1200, 0.02 * i + i * i * 0.0052, 0.025, { gain: 0.05, type: 'square' }); },
  roulette(sec = 5) { noise(0, sec * 0.8, { f: 700, to: 260, q: 2, gain: 0.13 }); for (let i = 0; i < 7; i++) noise(sec * (0.62 + i * 0.045), 0.04, { f: 2600, q: 5, gain: 0.22 }); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.4, { gain: 0.1 })); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, i * 0.13, 0.35, { gain: 0.1, type: 'triangle' })); },
  bust() { tone(300, 0, 1.2, { to: 55, gain: 0.25, type: 'sawtooth' }); },
  turn() { tone(880, 0, 0.16, { gain: 0.1 }); tone(1174, 0.12, 0.35, { gain: 0.1 }); },
  lights() { [196, 247, 294, 392, 494].forEach((f, i) => tone(f, i * 0.32, 1.6, { gain: 0.07, type: 'triangle', attack: 0.05 })); noise(0, 1.8, { f: 200, to: 2600, q: 0.7, gain: 0.07 }); },
  offer() { tone(988, 0, 0.12, { gain: 0.09 }); tone(740, 0.12, 0.12, { gain: 0.09 }); tone(988, 0.24, 0.25, { gain: 0.09 }); },
  fanfare() { [[523, 0], [523, 0.16], [523, 0.32], [698, 0.48], [659, 0.78], [784, 0.95], [1046, 1.15]].forEach(([f, t]) => { tone(f, t, 0.5, { gain: 0.13, type: 'triangle' }); tone(f / 2, t, 0.5, { gain: 0.09 }); }); },
};
export function play(name, ...a) { if (ctx && ctx.state === 'running' && volume > 0 && FX[name]) { try { FX[name](...a); } catch { /* audio is a bonus */ } } }
