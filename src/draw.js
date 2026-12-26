// Veškeré kreslení na plátno. Závodníci i svět jsou v metrech, y roste nahoru.
import { hogX, rng } from './logic.js';

export const INK = '#33202a';
export const LOOKS = [
  { shirt: '#e4392f', hat: 'cap' }, { shirt: '#2368d1', hat: 'beanie' },
  { shirt: '#f4b81c', hat: 'crown' }, { shirt: '#159a6c', hat: 'bow' },
  { shirt: '#8a45c7', hat: 'party' }, { shirt: '#f27a1a', hat: 'cap' },
  { shirt: '#17a5bd', hat: 'bow' }, { shirt: '#e85a9b', hat: 'beanie' },
];
const SKIN = '#edb093';
const SKIN_DARK = '#d98f72';
const FOLD = '#a95f4b';
const FACE = ['#f6d0b1', '#c98d63', '#f2c39e', '#8b5a3c'];

const shape = (c, fill, stroke = INK, w = 0.05) => {
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = w; c.stroke(); }
};
const oval = (c, x, y, rx, ry, rot = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 7); };

function hat(c, kind, color) {
  c.beginPath();
  if (kind === 'cap') {
    c.arc(0, -2.02, 0.27, Math.PI, 0);
    c.lineTo(0.5, -2.0); c.lineTo(0.48, -1.94); c.lineTo(-0.27, -1.96); c.closePath();
    shape(c, color);
  } else if (kind === 'beanie') {
    c.arc(0, -2.02, 0.28, Math.PI, 0); c.closePath(); shape(c, color);
    c.beginPath(); c.roundRect(-0.31, -2.08, 0.62, 0.13, 0.06); shape(c, '#fff6e6');
    oval(c, 0, -2.33, 0.09, 0.09); shape(c, '#fff6e6');
  } else if (kind === 'crown') {
    c.moveTo(-0.26, -2.0); c.lineTo(-0.3, -2.36); c.lineTo(-0.13, -2.19); c.lineTo(0, -2.42);
    c.lineTo(0.13, -2.19); c.lineTo(0.3, -2.36); c.lineTo(0.26, -2.0); c.closePath(); shape(c, '#ffd23f');
  } else if (kind === 'party') {
    c.moveTo(-0.2, -2.04); c.lineTo(0.04, -2.55); c.lineTo(0.22, -2.04); c.closePath(); shape(c, color);
    oval(c, 0.04, -2.55, 0.07, 0.07); shape(c, '#fff6e6');
  } else {
    c.arc(0, -1.98, 0.29, Math.PI, 0); c.closePath(); shape(c, '#5b3423');
    c.beginPath(); c.moveTo(0, -2.22); c.lineTo(-0.24, -2.38); c.lineTo(-0.24, -2.08); c.closePath(); shape(c, color);
    c.beginPath(); c.moveTo(0, -2.22); c.lineTo(0.24, -2.38); c.lineTo(0.24, -2.08); c.closePath(); shape(c, color);
  }
}

// Pytel: široký, sražený dolů, samý záhyb, nahoře nařasený ohrnutý okraj.
function sack(c, wob) {
  c.beginPath();
  c.moveTo(-0.46, -0.98);
  c.bezierCurveTo(-0.6 + wob, -0.75, -0.76, -0.42, -0.66, -0.12);
  c.quadraticCurveTo(-0.6, 0.01, -0.36, 0);
  c.lineTo(0.36, 0);
  c.quadraticCurveTo(0.6, 0.01, 0.66, -0.12);
  c.bezierCurveTo(0.76, -0.42, 0.6 + wob, -0.75, 0.46, -0.98);
  c.closePath();
  shape(c, SKIN);
  c.save();
  c.clip();
  c.beginPath();
  c.ellipse(0.62, -0.4, 0.3, 0.8, 0.1, 0, 7);
  shape(c, SKIN_DARK, null);
  c.restore();
  c.lineCap = 'round';
  c.beginPath();
  for (const [x0, y0, cx, cy, x1, y1] of [
    [-0.6, -0.62, -0.25, -0.46, 0.12, -0.6], [0.6, -0.68, 0.42, -0.55, 0.2, -0.56],
    [-0.68, -0.38, -0.3, -0.2, 0.02, -0.34], [0.69, -0.42, 0.4, -0.24, 0.1, -0.31],
    [-0.62, -0.14, -0.2, -0.02, 0.16, -0.13], [0.62, -0.18, 0.48, -0.08, 0.3, -0.1],
    [-0.36, -0.92, -0.34, -0.8, -0.4, -0.72], [-0.1, -0.88, -0.07, -0.78, -0.12, -0.68],
    [0.16, -0.88, 0.16, -0.8, 0.11, -0.7], [0.38, -0.92, 0.4, -0.84, 0.36, -0.75],
  ]) { c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); }
  shape(c, null, FOLD, 0.035);
}
function rimBack(c) {
  oval(c, 0, -1.02, 0.5, 0.15);
  shape(c, '#7c3f38');
}
function rimFront(c) {
  // Nařasený lem: řada baculatých záhybů kolem předního okraje.
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.02 + 0.96 * (i / (n - 1)));
    const x = -Math.cos(a) * 0.52;
    const y = -1.0 + Math.sin(a) * 0.13;
    oval(c, x, y, 0.115, 0.14, (i - 3) * -0.12);
    shape(c, i % 2 ? SKIN : '#f4c0a4', INK, 0.04);
  }
}

// r: { x, y, st, charge, combo, vy, look, name, me, tilt }
export function drawRacer(c, r, t) {
  const look = LOOKS[r.look % LOOKS.length];
  const air = r.st === 1;
  const down = r.st === 2;
  const vy = r.vy ?? 0;
  let sy = 1 - 0.3 * r.charge;
  if (air) sy = 1 + Math.max(-0.08, Math.min(0.14, Math.abs(vy) * 0.012));
  if (r.squash) sy -= 0.22 * r.squash;
  const cheer = r.st === 4;
  const idle = r.st === 0 && r.charge === 0;
  const hop = cheer ? Math.abs(Math.sin(t * 7 + r.look)) * 0.35 : 0;
  if (idle) sy += Math.sin(t * 3 + r.look) * 0.015;

  c.save();
  c.translate(r.x, -r.y - hop);
  if (down) { c.translate(-0.3, -0.35); c.rotate(-1.35 + Math.sin(t * 22) * 0.05); }
  else if (r.st === 3) c.rotate(t * 9);
  else if (air) c.rotate(Math.max(-0.2, Math.min(0.28, -vy * 0.015)));
  if (r.charge > 0.98 && !down) c.translate(Math.sin(t * 60) * 0.03, 0);
  c.scale(1 / Math.sqrt(sy), sy);

  rimBack(c);
  // Tělo v tričku
  c.beginPath(); c.roundRect(-0.29, -1.52, 0.58, 0.62, 0.16); shape(c, look.shirt);
  c.beginPath(); c.moveTo(-0.27, -1.22); c.lineTo(0.27, -1.22); shape(c, null, '#fff6e6', 0.09);
  // Hlava
  oval(c, 0.02, -1.82, 0.29, 0.3); shape(c, FACE[r.look % FACE.length]);
  c.beginPath();
  if (down || r.st === 3) {
    for (const x of [0.02, 0.2]) { c.moveTo(x - 0.05, -1.9); c.lineTo(x + 0.05, -1.8); c.moveTo(x + 0.05, -1.9); c.lineTo(x - 0.05, -1.8); }
    shape(c, null);
    oval(c, 0.1, -1.67, 0.06, 0.07); shape(c, INK, null);
  } else {
    c.ellipse(0.02, -1.85, 0.035, r.charge > 0.3 ? 0.02 : 0.055, 0, 0, 7);
    c.ellipse(0.2, -1.85, 0.035, r.charge > 0.3 ? 0.02 : 0.055, 0, 0, 7);
    shape(c, INK, null);
    c.beginPath();
    if (air || cheer) { c.arc(0.11, -1.74, 0.1, 0, Math.PI); c.closePath(); shape(c, '#8e2430', INK, 0.03); }
    else { c.arc(0.11, -1.76, 0.09, 0.3, Math.PI - 0.3); shape(c, null, INK, 0.04); }
  }
  hat(c, look.hat, look.shirt);
  sack(c, air ? Math.sin(t * 18) * 0.03 : 0);
  rimFront(c);
  // Ruce drží okraj, v cíli mávají
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(s * 0.27, -1.4);
    if (cheer) c.quadraticCurveTo(s * 0.6, -1.5, s * 0.55, -2.0);
    else c.quadraticCurveTo(s * 0.62, -1.3, s * 0.47, -1.04);
    c.lineCap = 'round';
    shape(c, null, INK, 0.21);
    shape(c, null, look.shirt, 0.12);
    oval(c, s * (cheer ? 0.55 : 0.47), cheer ? -2.02 : -1.02, 0.1, 0.1);
    shape(c, FACE[r.look % FACE.length], INK, 0.04);
  }
  c.restore();

  c.save();
  c.translate(r.x, -r.y - hop);
  if (r.st === 0 && r.charge > 0) {
    c.beginPath(); c.roundRect(-0.6, -2.75, 1.2, 0.2, 0.1); shape(c, '#fff6e6');
    c.beginPath(); c.roundRect(-0.56, -2.71, Math.max(0.12, 1.12 * r.charge), 0.12, 0.06);
    shape(c, r.charge > 0.98 ? '#e4392f' : '#159a6c', null);
  } else if (r.name) {
    c.font = `${r.me ? 800 : 700} 0.36px "Baloo 2",sans-serif`;
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.strokeStyle = '#fff6e6';
    c.lineWidth = 0.13;
    const y = down ? -1.5 : -2.68;
    c.strokeText(r.name, 0, y);
    c.fillStyle = INK;
    c.fillText(r.name, 0, y);
    if (r.me) { c.beginPath(); c.moveTo(-0.14, y - 0.62); c.lineTo(0.14, y - 0.62); c.lineTo(0, y - 0.42); c.closePath(); shape(c, look.shirt); }
  }
  c.restore();
}

const wave = (x, f) => Math.sin(x * f) + 0.5 * Math.sin(x * f * 2.3 + 1);
function hills(c, w, h, cam, k, base, amp, f, color) {
  c.beginPath();
  c.moveTo(0, h);
  for (let px = 0; px <= w + 12; px += 12) c.lineTo(px, base - amp * wave(px + cam * k, f));
  c.lineTo(w, h);
  c.fillStyle = color;
  c.fill();
}

// view: { w, h, cam:{x,y}, scale } v CSS pixelech; origin nohou je v 72 % výšky.
export function toScreen(v, x, y) {
  return [v.anchorX + (x - v.cam.x) * v.scale, v.anchorY - (y - v.cam.y) * v.scale];
}

export function drawWorld(c, v, track, raceT, knocked, t) {
  const { w, h, scale: S } = v;
  const camPx = v.cam.x * S;
  c.fillStyle = '#bfe6ea';
  c.fillRect(0, 0, w, h);
  oval(c, w * 0.8, h * 0.18, S * 0.9, S * 0.9);
  c.fillStyle = '#ffe27a';
  c.fill();
  c.fillStyle = '#f3fbf6';
  for (let i = 0; i < 6; i++) {
    const span = w + S * 8;
    const x = (((i * span) / 6 + i * 71 - camPx * 0.08) % span + span) % span - S * 4;
    const y = h * (0.12 + 0.06 * ((i * 7) % 4));
    for (const [dx, rr] of [[-0.8, 0.42], [0, 0.65], [0.8, 0.45]]) { oval(c, x + dx * S, y, rr * S * 1.3, rr * S); c.fill(); }
  }
  hills(c, w, h, camPx, 0.15, h * 0.55, h * 0.05, 0.004, '#9fd3b4');
  hills(c, w, h, camPx, 0.3, h * 0.64, h * 0.035, 0.007, '#7fc193');

  c.save();
  c.translate(...toScreen(v, 0, 0));
  c.scale(S, S);
  const left = v.cam.x - v.anchorX / S - 2;
  const right = left + w / S + 4;
  const bottom = 14;

  // Praporky nad tratí
  const first = Math.floor(left / 9);
  for (let i = first; i * 9 < right; i++) {
    const x = i * 9;
    if (x > track.length + 27) continue;
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, -6.2); shape(c, null, '#8a5a3a', 0.12);
    c.beginPath(); c.moveTo(x, -6.1); c.quadraticCurveTo(x + 4.5, -5.0, x + 9, -6.1); shape(c, null, INK, 0.04);
    for (let j = 1; j < 9; j++) {
      const q = j / 9;
      const y = -6.1 + 2 * q * (1 - q) * 1.1;
      c.beginPath(); c.moveTo(x + j - 0.28, y); c.lineTo(x + j + 0.28, y); c.lineTo(x + j + Math.sin(t * 3 + j + i) * 0.06, y + 0.55); c.closePath();
      c.fillStyle = LOOKS[(((i * 8 + j) % 5) + 5) % 5].shirt;
      c.fill();
    }
  }

  // Zem
  for (const s of track.segs) {
    if (s.x1 < left || s.x0 > right) continue;
    const x0 = Math.max(s.x0, left - 1);
    const x1 = Math.min(s.x1, right + 1);
    c.beginPath(); c.rect(x0, -s.h, x1 - x0, bottom + s.h); shape(c, '#b9774a', INK, 0.07);
    c.fillStyle = '#a5653b';
    for (let i = Math.ceil(x0 / 1.7); i * 1.7 < x1 - 0.6; i++) {
      if (i * 1.7 < s.x0 + 0.2) continue;
      c.fillRect(i * 1.7, -s.h + 0.9 + ((i * 37) % 5) * 0.42, 0.45, 0.14);
    }
    c.beginPath(); c.rect(x0, -s.h, x1 - x0, 0.42); shape(c, '#4fae5c', INK, 0.07);
    c.fillStyle = '#7ccf74';
    c.fillRect(x0, -s.h + 0.03, x1 - x0, 0.12);
  }

  // Metry
  c.font = '0.5px "Titan One",sans-serif';
  c.textAlign = 'center';
  for (let m = Math.max(20, Math.ceil(left / 20) * 20); m < Math.min(right, track.length); m += 20) {
    const s = track.segs.find((g) => m >= g.x0 && m < g.x1);
    if (!s) continue;
    c.fillStyle = '#fff6e6';
    c.fillText(`${m} m`, m, -s.h + 1.35);
  }

  for (const m of track.muds) {
    if (m.x1 < left || m.x0 > right) continue;
    const s = track.segs.find((g) => m.x0 >= g.x0 && m.x0 < g.x1);
    c.beginPath(); c.ellipse((m.x0 + m.x1) / 2, -s.h + 0.1, (m.x1 - m.x0) / 2, 0.2, 0, 0, 7); shape(c, '#6d452f');
    for (let i = 0; i < 3; i++) { oval(c, m.x0 + 0.6 + i * 0.8, -s.h + 0.06, 0.12, 0.05 + 0.03 * Math.sin(t * 4 + i)); shape(c, '#8d5f43', null); }
  }
  for (const s of track.shrooms) {
    if (s.x < left || s.x > right) continue;
    c.save(); c.translate(s.x, -s.y);
    c.beginPath(); c.roundRect(-0.25, -0.35, 0.5, 0.4, 0.1); shape(c, '#fff6e6');
    c.beginPath(); c.ellipse(0, -0.28, 0.85, 0.42, 0, Math.PI, 0); c.closePath(); shape(c, '#e4392f');
    c.fillStyle = '#fff6e6';
    for (const [x, y] of [[-0.45, -0.42], [0, -0.55], [0.45, -0.42]]) { oval(c, x, y, 0.11, 0.07); c.fill(); }
    c.restore();
  }
  track.fences.forEach((f, i) => {
    if (f.x < left || f.x > right) return;
    c.save(); c.translate(f.x, -f.y);
    if (knocked?.has(i)) { c.translate(0.3, 0); c.rotate(1.45); }
    for (const x of [-0.2, 0.2]) { c.beginPath(); c.roundRect(x - 0.08, -f.h, 0.16, f.h, 0.05); shape(c, '#fff6e6'); }
    c.beginPath(); c.roundRect(-0.38, -f.h + 0.1, 0.76, 0.2, 0.05); shape(c, '#e4392f');
    if (f.h > 0.75) { c.beginPath(); c.roundRect(-0.38, -f.h + 0.45, 0.76, 0.17, 0.05); shape(c, '#fff6e6'); }
    c.restore();
  });
  for (const g of track.hogs) {
    if (g.x < left - 2 || g.x > right + 2) continue;
    const dir = Math.cos(g.ph + g.w * Math.max(0, raceT)) >= 0 ? 1 : -1;
    c.save(); c.translate(hogX(g, raceT), -g.y); c.scale(dir, 1);
    c.beginPath(); c.moveTo(0.42, 0);
    for (let i = 0; i <= 9; i++) {
      const a = Math.PI * (0.12 + 0.88 * (i / 9));
      c.lineTo(Math.cos(a) * 0.6, -Math.sin(a) * 0.62); c.lineTo(Math.cos(a + 0.15) * 0.44, -Math.sin(a + 0.15) * 0.46);
    }
    c.closePath(); shape(c, '#6b4a3a');
    c.beginPath(); c.moveTo(0.3, -0.42); c.quadraticCurveTo(0.72, -0.3, 0.74, -0.14); c.lineTo(0.3, 0); c.closePath(); shape(c, '#f2c39e');
    oval(c, 0.74, -0.16, 0.06, 0.06); shape(c, INK, null);
    oval(c, 0.47, -0.25, 0.035, 0.045); shape(c, INK, null);
    c.restore();
  }

  // Start a cíl
  gate(c, 0, 'START', '#159a6c');
  const endH = track.segs.at(-1).h;
  c.save(); c.translate(0, -endH); gate(c, track.length, 'CÍL', '#e4392f', true); c.restore();
  c.restore();
}

function gate(c, x, text, color, checker) {
  for (const dx of [-1.6, 1.6]) { c.beginPath(); c.roundRect(x + dx - 0.12, -4.4, 0.24, 4.4, 0.06); shape(c, '#fff6e6'); }
  c.beginPath(); c.roundRect(x - 2, -5.2, 4, 1.15, 0.15); shape(c, color, INK, 0.07);
  c.font = '0.8px "Titan One",sans-serif';
  c.textAlign = 'center';
  c.fillStyle = '#fff6e6';
  c.fillText(text, x, -4.34);
  if (checker) for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? INK : '#fff6e6'; c.fillRect(x - 0.2 + j * 0.2, 0.02 + i * 0.05, 0.2, 0.05); }
}

const conf = rng(5);
const CONFETTI = Array.from({ length: 70 }, () => [conf(), conf(), conf(), conf()]);
export function drawConfetti(c, w, h, age) {
  for (const [a, b, d, e] of CONFETTI) {
    const y = -20 + age * h * (0.25 + 0.3 * b) - d * h * 0.5;
    if (y < -20 || y > h) continue;
    c.save();
    c.translate(a * w + Math.sin(age * 3 + e * 7) * 20, y);
    c.rotate(age * 4 * (e - 0.5) + e * 6);
    c.fillStyle = LOOKS[Math.floor(e * 8)].shirt;
    c.fillRect(-5, -3, 10, 6);
    c.restore();
  }
}
