// Tiny synthesized sound effects (no audio files to load).
let ctx = null;
let muted = localStorage.getItem('tr-muted') === '1';

export const isMuted = () => muted;
export function toggleMute() { muted = !muted; localStorage.setItem('tr-muted', muted ? '1' : '0'); return muted; }

export function unlock() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; } }
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(freq, start, dur, { type = 'sine', vol = 0.15, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + start;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export const sfx = {
  deliver() { [1319, 1568, 2093, 2637].forEach((f, i) => { tone(f, i * 0.07, 0.5, { vol: 0.12 }); tone(f * 2, i * 0.07, 0.25, { vol: 0.04 }); }); },
  honk(near = true) { // jeepney 'beep-beep'
    const v = near ? 0.1 : 0.035;
    [0, 0.18].forEach((st) => { tone(440, st, 0.14, { type: 'square', vol: v }); tone(554, st, 0.14, { type: 'square', vol: v * 0.7 }); });
  },
  bonk() { tone(420, 0, 0.18, { type: 'triangle', vol: 0.2, slide: 0.25 }); },
  steal() { tone(700, 0, 0.35, { type: 'sawtooth', vol: 0.06, slide: 0.4 }); },
  carrot() { tone(660, 0, 0.08, { vol: 0.1 }); tone(990, 0.07, 0.12, { vol: 0.1 }); },
  crash() { tone(110, 0, 0.3, { type: 'square', vol: 0.1, slide: 0.5 }); },
  drop() { tone(520, 0, 0.07, { type: 'triangle', vol: 0.08 }); },
  tick() { tone(1000, 0, 0.05, { vol: 0.05 }); },
  fanfare() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.12, 0.4, { type: 'triangle', vol: 0.1 })); },
};
