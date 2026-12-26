// Trať, fyzika skákání a boti. Bez DOM, ať jde všechno testovat v Node.
// Jednotky: metry a sekundy, y roste nahoru.

export const GRAVITY = 30;
export const CHARGE_S = 0.55; // doba do plného nátahu
export const OVERHOLD_S = 1.15; // kdo drží déle, převrátí se
export const MAX_COMBO = 5;
export const LENGTHS = { short: 120, medium: 200, long: 320 };
export const HALF = 0.3; // polovina šířky dna pytle
export const DT = 1 / 120;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// segs: pevná zem seřazená podle x, mezery mezi segmenty jsou díry.
export function makeTrack(seed, length) {
  const r = rng(seed);
  const between = (a, b) => a + (b - a) * r();
  const segs = [];
  const fences = [];
  const muds = [];
  const shrooms = [];
  const hogs = [];
  let start = -30;
  let x = 12;
  let h = 0;
  const cut = (gap, nextH) => {
    segs.push({ x0: start, x1: x, h });
    x += gap;
    start = x;
    h = nextH;
  };
  const newHeight = () => Math.max(0, Math.min(2, h + [-1, 0, 0, 1][Math.floor(r() * 4)]));
  const kinds = {
    pit: (d) => cut(between(1.8, 3 + 2 * d), newHeight()),
    fence: (d) => {
      const n = r() < 0.25 + 0.3 * d ? 2 : 1;
      for (let i = 0; i < n; i++) {
        fences.push({ x: x + 1, y: h, h: between(0.7, 1 + 0.4 * d) });
        x += i < n - 1 ? 4 : 2;
      }
    },
    mud: () => {
      const w = between(2.2, 4);
      muds.push({ x0: x, x1: x + w });
      x += w;
    },
    shroom: () => {
      shrooms.push({ x: x + 1, y: h });
      x += 2;
      cut(6, h);
      x += 4;
    },
    hog: (d) => {
      hogs.push({ x: x + 3, y: h, amp: 1.8, w: between(1, 1.5 + 0.7 * d), ph: between(0, 6.28) });
      x += 6;
    },
    step: () => cut(0, h === 0 ? 1 : h === 2 ? 1 : r() < 0.5 ? 0 : 2),
    stones: (d) => {
      const n = d > 0.5 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        cut(between(1.8, 2.8), h);
        x += between(1.8, 2.4);
      }
      cut(between(1.8, 2.8), h);
    },
  };
  const names = Object.keys(kinds);
  let last = '';
  while (x < length - 22) {
    const kind = names[Math.floor(r() * names.length)];
    if (kind === last) continue;
    last = kind;
    kinds[kind](x / length);
    x += between(3, 5);
  }
  segs.push({ x0: start, x1: length + 60, h });
  return { seed, length, segs, fences, muds, shrooms, hogs };
}

export function groundAt(track, x) {
  for (const s of track.segs) if (x >= s.x0 && x < s.x1) return s.h;
  return -Infinity;
}
export const hogX = (hog, t) => hog.x + hog.amp * Math.sin(hog.ph + hog.w * Math.max(0, t));

export function makeRacer(x = 2) {
  return {
    x, y: 0, vx: 0, vy: 0, air: false,
    held: false, hold: 0, charge: 0, pressAge: 9, tapAge: 9, groundAge: 9, rhythm: false,
    combo: 0, down: 0, dead: 0, immune: 0, safeX: x, knocked: new Set(), finish: null,
  };
}

export function press(p) {
  if (p.held) return;
  p.held = true;
  p.pressAge = 0;
  if (!p.air) p.rhythm = p.groundAge < 0.12;
}
export function release(p) {
  if (!p.held) return;
  p.held = false;
  if (p.air) p.tapAge = p.pressAge < 0.2 ? 0 : 9;
}

export function topple(p, seconds) {
  p.down = seconds;
  p.immune = seconds + 1.5;
  p.combo = 0;
  p.hold = p.charge = 0;
  p.held = p.rhythm = false;
}

export const launch = (charge, combo) => ({
  vx: (4 + 6 * charge) * (1 + 0.06 * combo),
  vy: 7 + 8 * charge,
});

function jump(p, events) {
  p.combo = p.rhythm ? Math.min(MAX_COMBO, p.combo + 1) : 0;
  Object.assign(p, launch(p.charge, p.combo));
  events?.push({ e: 'jump', charge: p.charge, combo: p.combo });
  p.air = true;
  p.hold = p.charge = 0;
  p.rhythm = false;
  p.tapAge = 9;
}

function hit(p, events, kind) {
  topple(p, 0.7);
  p.air = true;
  p.vx = -2;
  p.vy = 4;
  events?.push({ e: kind });
}

// Jeden krok simulace. t je čas závodu, události (zvuky, částice) jdou do pole events.
export function step(p, track, t, dt, events) {
  p.pressAge += dt;
  p.tapAge += dt;
  p.groundAge += dt;
  p.immune = Math.max(0, p.immune - dt);

  if (p.dead > 0) {
    p.dead -= dt;
    if (p.dead > 0) return;
    p.dead = 0;
    p.x = p.safeX;
    p.y = groundAt(track, p.x);
    p.vx = p.vy = 0;
    p.air = false;
    p.immune = 1.5;
    return;
  }
  p.down = Math.max(0, p.down - dt);

  if (!p.air) {
    if (p.down === 0 && p.finish === null) {
      if (p.held) {
        const mud = track.muds.some((m) => p.x > m.x0 && p.x < m.x1);
        p.hold += dt * (mud ? 0.5 : 1);
        p.charge = Math.min(1, p.hold / CHARGE_S);
        if (p.hold > OVERHOLD_S) {
          topple(p, 0.8);
          events?.push({ e: 'overhold' });
        }
      } else if (p.hold > 0 || p.tapAge < 0.15) jump(p, events);
    }
  } else {
    const nx = p.x + p.vx * dt;
    const side = nx + Math.sign(p.vx) * HALF;
    const wall = groundAt(track, side);
    if (wall <= p.y) p.x = nx;
    // Těsně pod hranou: vytáhne se nahoru, ať to není k vzteku.
    else if (p.vy <= 0 && wall - p.y < 0.35) { p.x = nx; p.y = wall; }
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;

    const ground = Math.max(groundAt(track, p.x - HALF), groundAt(track, p.x + HALF));
    if (p.vy <= 0 && p.y <= ground) {
      p.y = ground;
      const shroom = p.down === 0 && p.finish === null && track.shrooms.find((s) => Math.abs(s.x - p.x) < 0.8);
      if (shroom) {
        p.vx = 10;
        p.vy = 15;
        events?.push({ e: 'shroom' });
      } else {
        p.vx = p.vy = 0;
        p.air = false;
        p.groundAge = 0;
        p.rhythm = p.held ? p.pressAge < 0.18 : p.tapAge < 0.15;
        if (Number.isFinite(groundAt(track, p.x - 0.6)) && Number.isFinite(groundAt(track, p.x + 0.6))) p.safeX = p.x;
        events?.push({ e: 'land', mud: track.muds.some((m) => p.x > m.x0 && p.x < m.x1) });
      }
    } else if (p.y < -5) {
      topple(p, 0);
      p.dead = 0.9;
      events?.push({ e: 'pit' });
      return;
    }
  }

  if (p.finish !== null) return;
  if (p.x >= track.length) {
    p.finish = t;
    p.held = false;
    p.hold = p.charge = 0;
    events?.push({ e: 'finish' });
    return;
  }
  if (p.down > 0) return;
  for (let i = 0; i < track.fences.length; i++) {
    const f = track.fences[i];
    if (Math.abs(f.x - p.x) < 0.42 && p.y < f.y + f.h && !p.knocked.has(i)) {
      p.knocked.add(i); // shozený plot už nepřekáží, takže se nikdo nezasekne
      return hit(p, events, 'fence');
    }
  }
  if (p.immune > 0) return;
  for (const g of track.hogs) {
    if (Math.abs(hogX(g, t) - p.x) < 0.55 && p.y >= g.y - 0.1 && p.y < g.y + 0.5) return hit(p, events, 'hog');
  }
}

// Bot si v duchu zkusí několik skoků, vybere nejrychlejší bezpečný a pak trochu netrefí sílu.
export function botPlan(p, track, t, rand, sloppy) {
  let best = { score: -Infinity, charge: 0.3 };
  for (let c = 0; c <= 1.001; c += 0.1) {
    const q = { ...p, knocked: new Set(p.knocked), charge: c, hold: 1, held: false, rhythm: false };
    let time = c * CHARGE_S;
    const events = [];
    jump(q);
    while (q.air && q.dead === 0 && time < 5) { step(q, track, t + time, DT, events); time += DT; }
    const bad = q.dead > 0 || events.some((e) => e.e === 'fence' || e.e === 'hog');
    const score = (q.x - p.x) / (time + 0.15) - (bad ? 20 : 0);
    if (score > best.score) best = { score, charge: c };
  }
  return Math.max(0, Math.min(1, best.charge + (rand() - 0.5) * sloppy));
}

export function makeBot(seed) {
  const rand = rng(seed);
  return { p: makeRacer(), rand, sloppy: 0.15 + 0.3 * rand(), wait: 0.2 * rand(), plan: null };
}
export function stepBot(b, track, t, dt) {
  const { p } = b;
  if (!p.air && p.down === 0 && p.dead === 0 && p.finish === null) {
    if (b.wait > 0) b.wait -= dt;
    else if (b.plan === null) {
      b.plan = botPlan(p, track, t, b.rand, b.sloppy);
      press(p);
    } else if (p.charge >= b.plan) {
      release(p);
      b.plan = null;
      b.wait = 0.08 + 0.2 * b.rand();
    }
  } else if (b.plan !== null && !p.held) b.plan = null;
  step(p, track, t, dt);
}
