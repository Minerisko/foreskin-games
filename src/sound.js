let ctx;
export let muted = false;
try { muted = localStorage.getItem('fg-mute') === '1'; } catch { /* soukromé okno */ }

export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem('fg-mute', muted ? '1' : '0'); } catch { /* nevadí */ }
  return muted;
}
// Prohlížeč pustí zvuk až po prvním klepnutí.
export function unlock() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(from, to, dur, { type = 'sine', vol = 0.16, at = 0 } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

const SOUNDS = {
  jump: ({ charge = 0.5, combo = 0 }) => tone(170 + 50 * combo, 380 + 260 * charge + 60 * combo, 0.2, { type: 'triangle' }),
  land: ({ mud }) => tone(mud ? 90 : 140, 50, mud ? 0.2 : 0.09),
  shroom: () => { tone(200, 900, 0.35); tone(300, 1200, 0.3, { at: 0.05, vol: 0.08 }); },
  fence: () => tone(220, 60, 0.25, { type: 'square', vol: 0.09 }),
  hog: () => { tone(900, 400, 0.12, { type: 'sawtooth', vol: 0.07 }); tone(700, 200, 0.2, { at: 0.1, type: 'sawtooth', vol: 0.07 }); },
  overhold: () => tone(420, 80, 0.5, { type: 'triangle' }),
  pit: () => tone(700, 90, 0.7, { vol: 0.12 }),
  bop: () => { tone(500, 200, 0.1, { type: 'square', vol: 0.07 }); tone(300, 800, 0.2, { at: 0.08 }); },
  tick: () => tone(440, 440, 0.12, { type: 'triangle' }),
  go: () => tone(880, 880, 0.4, { type: 'triangle' }),
  finish: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.25, { at: i * 0.11, type: 'triangle' })),
};
export function play(name, data = {}) {
  if (!muted && ctx?.state === 'running') SOUNDS[name]?.(data);
}
