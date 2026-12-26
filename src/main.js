import { host, join, normalizeCode } from './net.js';
import { Room, pack, MAX_PLAYERS, COUNTDOWN_MS } from './room.js';
import { makeTrack, makeRacer, step, press, release, topple, launch, DT, GRAVITY, LENGTHS } from './logic.js';
import { drawWorld, drawRacer, drawConfetti, LOOKS, INK } from './draw.js';
import { play, unlock, toggleMute, muted } from './sound.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#scene');
const c = canvas.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LERP_MS = 130;
const LOBBY_TRACK = { length: 1e6, segs: [{ x0: -60, x1: 200, h: 0 }], fences: [], muds: [], shrooms: [], hogs: [] };

// ---------- pomocníci DOM ----------
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false));
  return n;
}
let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('on'), 3500);
}
const store = {
  get: (s, k) => { try { return s.getItem(k); } catch { return null; } },
  set: (s, k, v) => { try { s.setItem(k, v); } catch { /* soukromé okno */ } },
};
const pid = store.get(sessionStorage, 'fg-pid') ?? Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('');
store.set(sessionStorage, 'fg-pid', pid);
const seconds = (t) => `${t.toFixed(2).replace('.', ',')} s`;

// ---------- stav ----------
let screen = 'home'; // home | busy | room
let link = null; // { code, isHost, send(msg), close() }
let room = null; // Room jen u hostitele
let state = null; // poslední zpráva 'room'
let myId = null;
let game = null; // běžící závod

const params = new URLSearchParams(location.search);
let invited = normalizeCode(params.get('lobby'));
if (invited.length !== 4) invited = '';
const inviteUrl = () => {
  const u = new URL(location.href);
  u.hash = '';
  u.searchParams.set('lobby', link.code);
  return u.href;
};

function receive(m) {
  if (m.t === 'you') myId = m.id;
  else if (m.t === 'room') {
    const was = state?.phase;
    state = m;
    if (m.phase !== 'race') {
      if (was === 'race') releaseInput();
      if (m.phase === 'lobby') game = null;
    }
    if (screen !== 'room') screen = 'room';
    render();
  } else if (m.t === 'start') startRace(m);
  else if (m.t === 'full') { leave(); toast('Lobby je plné, vejde se do něj 8 hráčů.'); }
  else if (m.t === 'bye') { leave(); toast('Hostitel lobby zavřel.'); }
  else if (!game) return;
  else if (m.t === 'pos') {
    const at = performance.now();
    for (const [id, x, y, st, charge, combo] of m.p) {
      if (id === myId && game.me) continue;
      const g = game.ghosts.get(id);
      if (!g) continue;
      g.buf.push({ at, x, y, st, charge, combo });
      if (g.buf.length > 30) g.buf.shift();
    }
  } else if (m.t === 'fins') {
    game.fins = m.fin;
    renderHud();
  } else if (m.t === 'bopped' && game.me && !game.me.air && !game.me.immune && game.me.finish === null) {
    topple(game.me, 0.6);
    game.me.immune = 3;
    play('bop');
    toast(`${nameOf(m.by)} ti skočil(a) na hlavu!`);
  }
}
const nameOf = (id) => state?.players.find((p) => p.id === id)?.name ?? '?';

// ---------- připojení ----------
function myName() {
  const name = $('#name')?.value.trim() ?? '';
  if (!name) { $('#name').focus(); toast('Napiš nejdřív svoje jméno.'); return null; }
  store.set(localStorage, 'fg-name', name);
  return name;
}

async function createLobby() {
  const name = myName();
  if (!name) return;
  screen = 'busy';
  render('Zakládám lobby…');
  const conns = new Map(); // conn -> id
  try {
    const net = await host({
      onMessage(conn, m) {
        if (m.t === 'join') {
          if (conns.has(conn)) return;
          // Id musí být známé dřív, než room začne posílat, proto se spojení váže průběžně.
          room.pending = conn;
          const id = room.join(m);
          room.pending = null;
          if (id === null) { net.send(conn, { t: 'full' }); net.drop(conn); return; }
          for (const [old, oid] of conns) if (oid === id && old !== conn) { conns.delete(old); net.drop(old); }
          conns.set(conn, id);
        } else if (conns.has(conn)) room.handle(conns.get(conn), m);
      },
      onLeave(conn) {
        const id = conns.get(conn);
        conns.delete(conn);
        if (id !== undefined) room.leave(id);
      },
    });
    let hostId = null;
    room = new Room((id, m) => {
      if (id === hostId || (hostId === null && !room.pending)) { hostId = id; receive(m); return; }
      // Nově připojený ještě není v mapě a při návratu má v ní staré spojení.
      if (room.pending && m.t === 'you') room.pendingId = id;
      if (room.pending && id === room.pendingId) { net.send(room.pending, m); return; }
      for (const [conn, cid] of conns) if (cid === id) net.send(conn, m);
    });
    const timer = setInterval(() => room?.tick(), 25);
    link = {
      code: net.code, isHost: true,
      send: (m) => room.handle(hostId, m),
      close() {
        clearInterval(timer);
        for (const conn of conns.keys()) net.send(conn, { t: 'bye' });
        room = null;
        setTimeout(() => net.close(), 400);
      },
    };
    room.join({ name, pid });
  } catch (e) {
    console.warn(e);
    screen = 'home';
    render();
    toast('Lobby se nepodařilo založit. Zkontroluj připojení a zkus to znovu.');
  }
}

function joinLobby(code) {
  const name = myName();
  if (!name) return;
  if (code.length !== 4) { toast('Kód lobby má čtyři písmena.'); $('#code')?.focus(); return; }
  screen = 'busy';
  render('Připojuju se k lobby…');
  const net = join(code, { name, pid }, {
    onMessage: receive,
    onStatus(s) {
      if (s === 'retry') toast('Spojení vypadlo, připojuju se znovu…');
      if (s === 'online' || s === 'retry') return;
      leave();
      toast({
        missing: `Lobby ${code} neexistuje. Možná ho hostitel už zavřel.`,
        failed: 'K lobby se nejde připojit. Zkus jinou síť, třeba mobilní data.',
        lost: 'Spojení s hostitelem se ztratilo.',
      }[s]);
    },
  });
  link = { code, isHost: false, send: net.send, close: net.close };
}

function leave() {
  link?.close();
  link = state = game = null;
  myId = null;
  screen = 'home';
  render();
}

async function copyInvite() {
  const url = inviteUrl();
  try {
    await navigator.clipboard.writeText(url);
    toast('Odkaz je zkopírovaný, pošli ho kámošům.');
  } catch {
    $('#invite').select();
    toast('Označil jsem ti odkaz, zkopíruj ho ručně.');
  }
}

// ---------- závod ----------
function startRace(m) {
  const track = makeTrack(m.seed, m.length);
  const elapsed = m.elapsed ?? -COUNTDOWN_MS;
  // Kdo se vrátí po výpadku spojení, pokračuje tam, kde skákal.
  if (game && game.track.seed === m.seed && game.me) return;
  game = {
    track, go: performance.now() - elapsed, acc: 0, sent: 0, fins: [], bits: [], shake: 0, squash: 0, said: 4,
    me: m.ids.includes(myId) ? makeRacer() : null,
    ghosts: new Map(m.ids.map((id) => [id, { buf: [] }])),
    boppedAt: new Map(), confetti: null,
  };
  render();
}
const raceTime = () => (performance.now() - game.go) / 1000;

function puff(x, y, n, color) {
  if (calm) return;
  for (let i = 0; i < n; i++) game.bits.push({ x, y, vx: (Math.random() - 0.5) * 5, vy: Math.random() * 4, age: 0, color });
}

function simulate(now, dt) {
  const { me, track } = game;
  const t = raceTime();
  const count = Math.ceil(-t);
  if (count < game.said && count >= 0) { game.said = count; play(count > 0 ? 'tick' : 'go'); }
  if (!me || t < 0) return;
  const events = [];
  game.acc = Math.min(0.1, game.acc + dt);
  while (game.acc >= DT) { step(me, track, t, DT, events); game.acc -= DT; }
  for (const e of events) {
    play(e.e, e);
    if (e.e === 'land') { game.squash = 1; puff(me.x, me.y, 5, e.mud ? '#6d452f' : '#d9f0c8'); }
    if (e.e === 'fence' || e.e === 'hog') { game.shake = 1; puff(me.x, me.y + 0.5, 9, '#fff6e6'); }
    if (e.e === 'finish') {
      link.send({ t: 'fin', time: me.finish });
      game.confetti = now;
      renderHud();
    }
  }
  // Skok na hlavu soupeře
  if (me.air && me.vy < 0 && me.down === 0 && me.x > 10 && me.finish === null) {
    for (const [id, g] of game.ghosts) {
      const o = g.now;
      if (id === myId || !o || o.st !== 0) continue;
      const above = me.y - o.y;
      if (Math.abs(me.x - o.x) < 0.6 && above > 0.9 && above < 2 && now - (game.boppedAt.get(id) ?? -1e9) > 3000) {
        game.boppedAt.set(id, now);
        me.vy = 11;
        me.vx = 7;
        link.send({ t: 'bop', id });
        play('bop');
        puff(o.x, o.y + 2, 8, '#ffd23f');
        break;
      }
    }
  }
  if (now - game.sent > 60) { game.sent = now; link.send({ t: 's', s: pack(me) }); }
}

function ghostAt(g, at) {
  const { buf } = g;
  if (!buf.length) return null;
  let i = buf.length - 1;
  while (i > 0 && buf[i].at > at) i--;
  const a = buf[i];
  const b = buf[i + 1];
  if (!b || a.at > at) return { ...a, vy: 0 };
  const k = Math.min(1, (at - a.at) / Math.max(1, b.at - a.at));
  const far = Math.abs(b.x - a.x) > 6 || a.st === 3; // návrat z díry se neplynulí
  return {
    ...a, x: far ? a.x : a.x + (b.x - a.x) * k, y: far ? a.y : a.y + (b.y - a.y) * k,
    vy: ((b.y - a.y) / Math.max(1, b.at - a.at)) * 1000,
  };
}

// ---------- ovládání ----------
const racing = () => game?.me && state?.phase === 'race' && raceTime() > 0;
function pressInput() { if (racing()) press(game.me); }
function releaseInput() { if (game?.me) release(game.me); }
canvas.addEventListener('pointerdown', (e) => { unlock(); e.preventDefault(); pressInput(); });
addEventListener('pointerup', releaseInput);
addEventListener('pointercancel', releaseInput);
addEventListener('blur', releaseInput);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW', 'Enter'];
addEventListener('keydown', (e) => {
  unlock();
  if (state?.phase !== 'race' || !JUMP_KEYS.includes(e.code)) return;
  e.preventDefault();
  if (!e.repeat) pressInput();
});
addEventListener('keyup', (e) => {
  if (!JUMP_KEYS.includes(e.code)) return;
  if (state?.phase === 'race') e.preventDefault();
  releaseInput();
});
addEventListener('pointerdown', unlock);
addEventListener('beforeunload', (e) => { if (link?.isHost && state?.players.filter((p) => p.on && !p.bot).length > 1) e.preventDefault(); });
addEventListener('pagehide', () => link?.close());

// ---------- kreslení ----------
const view = { w: 0, h: 0, scale: 50, anchorX: 0, anchorY: 0, cam: { x: 0, y: 0 } };
function resize() {
  const d = Math.min(2, devicePixelRatio || 1);
  view.w = innerWidth;
  view.h = innerHeight;
  canvas.width = view.w * d;
  canvas.height = view.h * d;
  c.setTransform(d, 0, 0, d, 0, 0);
  // Každý vidí 10 až 20 metrů trati, ať je to na mobilu i monitoru podobně férové.
  view.scale = Math.max(view.w / 20, Math.min(view.w / 10.5, view.h / 8.5));
}
addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  if (game && state?.phase === 'race') simulate(now, dt);
  if (game) drawRace(now, dt, t);
  else drawLobby(t);
}

function drawLobby(t) {
  const list = state?.players.filter((p) => p.on) ?? [0, 1, 2, 3].map((i) => ({ id: i, look: i, name: '' }));
  const wide = view.w > 860;
  view.anchorX = wide ? view.w * 0.7 : view.w * 0.5;
  view.anchorY = view.h * (wide ? 0.78 : 0.94);
  const gap = Math.min(1.9, ((wide ? 0.5 : 0.9) * view.w) / view.scale / Math.max(1, list.length));
  view.cam.x = 5 + ((list.length - 1) * gap) / 2;
  view.cam.y = 0;
  drawWorld(c, view, LOBBY_TRACK, 0, null, t);
  inWorld(() => list.forEach((p, i) => {
    const beat = calm ? 0 : Math.max(0, Math.sin(t * 3.2 + i * 1.7));
    drawRacer(c, { x: 5 + i * gap, y: beat * 0.6, st: beat > 0.02 ? 1 : 0, charge: 0, vy: beat ? Math.cos(t * 3.2 + i * 1.7) * 5 : 0, look: p.look, name: p.name, me: p.id === myId && state }, t);
  }));
}
function inWorld(fn) {
  c.save();
  c.translate(view.anchorX - view.cam.x * view.scale, view.anchorY + view.cam.y * view.scale);
  c.scale(view.scale, view.scale);
  fn();
  c.restore();
}

function drawRace(now, dt, t) {
  const { me, track } = game;
  const rt = raceTime();
  const racers = [];
  let lane = 0;
  for (const [id, g] of game.ghosts) {
    const p = state?.players.find((q) => q.id === id);
    if (!p) continue;
    if (id === myId && me) continue;
    g.now = ghostAt(g, now - LERP_MS) ?? { x: 2, y: 0, st: 0, charge: 0, combo: 0 };
    // Na startu stojí soupeři viditelně za sebou, i když všichni vyrážejí ze stejné čáry. Do 10. metru se to srovná.
    const line = ++lane * 0.95 * Math.max(0, Math.min(1, (10 - g.now.x) / 8));
    if (g.now.st !== 3) racers.push({ ...g.now, line, look: p.look, name: p.name, id });
  }
  const mine = me && { ...stateOf(me), look: state?.players.find((q) => q.id === myId)?.look ?? 0, name: 'ty', me: true, id: myId, squash: game.squash };
  // Po doskákání kamera sleduje nejlepšího z těch, co ještě závodí.
  let focus = mine;
  if (!me || (me.finish !== null && rt - me.finish > 2.5)) {
    const rest = racers.filter((r) => r.st !== 4).sort((a, b) => b.x - a.x)[0];
    focus = rest ?? mine ?? racers[0];
  }
  view.anchorX = view.w * (view.w > view.h ? 0.3 : 0.24);
  view.anchorY = view.h * 0.7;
  if (focus) {
    const far = Math.abs(focus.x - view.cam.x) > 40;
    const k = far ? 1 : 1 - Math.exp(-dt * 9);
    view.cam.x += (focus.x - view.cam.x) * k;
    view.cam.y += (Math.max(0, focus.y) * 0.45 - view.cam.y) * (far ? 1 : 1 - Math.exp(-dt * 4));
  }
  game.shake = Math.max(0, game.shake - dt * 4);
  game.squash = Math.max(0, game.squash - dt * 7);
  if (game.shake && !calm) view.anchorX += Math.sin(now * 0.09) * 7 * game.shake;

  drawWorld(c, view, track, rt, me?.knocked, t);
  inWorld(() => {
    // Soupeři stojí v zadních drahách, já vepředu.
    racers.sort((a, b) => b.id - a.id).forEach((r) => { c.globalAlpha = 0.88; drawRacer(c, { ...r, x: r.x - r.line, y: r.y + 0.05 }, t); });
    c.globalAlpha = 1;
    if (me && !me.air && me.charge > 0) aim(me);
    if (mine && mine.st !== 3) drawRacer(c, mine, t);
    game.bits = game.bits.filter((b) => (b.age += dt) < 0.6);
    for (const b of game.bits) {
      c.globalAlpha = 1 - b.age / 0.6;
      c.fillStyle = b.color;
      c.beginPath();
      c.arc(b.x + b.vx * b.age, -(b.y + b.vy * b.age - 6 * b.age * b.age), 0.13, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
  });

  if (rt < 0.8) {
    const text = rt >= 0 ? 'SKÁKEJ!' : Math.ceil(-rt) <= 3 ? String(Math.ceil(-rt)) : '';
    big(text, view.h * 0.34, 1 + 0.25 * (Math.ceil(rt) - rt > 0 && !calm ? 1 - Math.abs(rt % 1) : 0));
  }
  if (game.confetti && !calm && now - game.confetti < 5000) drawConfetti(c, view.w, view.h, (now - game.confetti) / 1000);
  if (state?.phase === 'race') drawProgress(racers, mine, rt);
}
function stateOf(p) {
  const [x, y, st, charge, combo] = pack(p);
  return { x: p.x, y: p.y, st, charge, combo, vy: p.vy };
}
function big(text, y, k) {
  if (!text) return;
  const size = Math.min(view.w / 6, 120) * k;
  c.font = `${size}px "Titan One",sans-serif`;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.strokeStyle = INK;
  c.lineWidth = size * 0.16;
  c.strokeText(text, view.w / 2, y);
  c.fillStyle = '#ffd23f';
  c.fillText(text, view.w / 2, y);
}
// Tečky ukazují jen začátek oblouku, dopad už si musíš odhadnout.
function aim(p) {
  const v = launch(p.charge, p.rhythm ? Math.min(5, p.combo + 1) : 0);
  const dur = (2 * v.vy) / GRAVITY;
  for (let i = 1; i <= 7; i++) {
    const s = (i / 7) * dur * 0.6;
    c.beginPath();
    c.arc(p.x + v.vx * s, -(p.y + 0.6 + v.vy * s - (GRAVITY / 2) * s * s), 0.1 - i * 0.006, 0, 7);
    c.fillStyle = '#fff6e6';
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 0.035;
    c.stroke();
  }
}
function drawProgress(racers, mine, rt) {
  const pad = Math.max(24, view.w * 0.08);
  const y = 74;
  const w = view.w - pad * 2;
  c.beginPath(); c.roundRect(pad, y - 5, w, 10, 5); c.fillStyle = '#fff6e6'; c.fill(); c.strokeStyle = INK; c.lineWidth = 2.5; c.stroke();
  const dots = mine ? [...racers, mine] : racers;
  for (const r of dots) {
    c.beginPath();
    c.arc(pad + w * Math.max(0, Math.min(1, r.x / game.track.length)), y, r.me ? 11 : 8, 0, 7);
    c.fillStyle = LOOKS[r.look % LOOKS.length].shirt; c.fill(); c.stroke();
  }
  const time = $('#time');
  if (time) time.textContent = seconds(Math.max(0, game.me?.finish ?? rt));
  const rank = $('#rank');
  if (rank && mine) {
    const at = game.fins.findIndex(([id]) => id === myId);
    // Kdo už je v cíli, je přede mnou, i kdybych oba viděl za čárou.
    const ahead = racers.filter((r) => game.fins.some(([id]) => id === r.id) || (r.x > mine.x && mine.st !== 4)).length;
    rank.textContent = `${at >= 0 ? at + 1 : ahead + 1}. z ${dots.length}`;
  }
  const combo = $('#combo');
  if (combo) combo.textContent = mine?.combo ? `Rytmus ×${mine.combo}` : '';
}

// ---------- obrazovky ----------
const ui = $('#ui');
const avatar = (look) => el('span', { class: 'dot', style: `background:${LOOKS[look % LOOKS.length].shirt}` });

function home() {
  const saved = $('#name')?.value ?? store.get(localStorage, 'fg-name') ?? '';
  const nameField = el('label', {}, 'Tvoje jméno', el('input', { id: 'name', maxlength: 14, autocomplete: 'off', value: saved, placeholder: 'Třeba Skokan' }));
  const code = el('input', { id: 'code', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'ABCD', 'aria-label': 'Kód lobby' });
  const own = el('button', { class: invited ? 'plain' : 'main', type: invited ? 'button' : 'submit', ...(invited && { onclick: createLobby }) }, 'Založit lobby');
  return el('form', {
    class: 'card',
    onsubmit(e) { e.preventDefault(); if (invited) joinLobby(invited); else if (code.value) joinLobby(normalizeCode(code.value)); else createLobby(); },
  },
  el('h1', {}, 'Foreskin', el('br'), 'games'),
  el('p', { class: 'lead' }, 'Závod ve skákání v pytli, který vypadá… povědomě. Pro 2 až 8 kámošů.'),
  nameField,
  invited
    ? [el('button', { class: 'main' }, `Skočit do lobby ${invited}`), own]
    : [own, el('div', { class: 'row' }, code, el('button', { class: 'plain', type: 'button', onclick: () => joinLobby(normalizeCode(code.value)) }, 'Připojit se kódem'))],
  howTo());
}
const howTo = () => el('ul', { class: 'how' },
  el('li', {}, el('b', {}, 'Podrž a pusť. '), 'Mezerník, myš nebo prst. Čím déle držíš, tím dál skočíš.'),
  el('li', {}, el('b', {}, 'Nepřetáhni to. '), 'Kdo drží moc dlouho, převrátí se.'),
  el('li', {}, el('b', {}, 'Chyť rytmus. '), 'Stiskni přesně při dopadu a budeš skákat rychleji.'),
  el('li', {}, el('b', {}, 'Skoč soupeři na hlavu. '), 'Odrazíš se a on si lehne.'));

function lobby() {
  const { players, phase, results } = state;
  const isHost = link.isHost;
  const done = phase === 'results';
  const names = { short: 'Krátká', medium: 'Střední', long: 'Dlouhá' };
  const list = done
    ? el('ol', { class: 'list' }, results.map((r) => el('li', { class: r.id === myId ? 'me' : '' }, avatar(r.look), el('span', { class: 'n' }, r.name),
      el('span', {}, r.time === null ? 'nedoskákal(a)' : seconds(r.time)), el('b', {}, `+${r.got}`))))
    : null;
  const table = el('ul', { class: 'list' }, [...players].sort((a, b) => b.pts - a.pts).map((p) => el('li', { class: `${p.id === myId ? 'me' : ''} ${p.on ? '' : 'off'}` },
    avatar(p.look), el('span', { class: 'n' }, p.name, p.bot ? ' (bot)' : p.on ? '' : ' (odpojený)'), el('b', {}, players.some((q) => q.pts) ? `${p.pts} b.` : ''))));
  const go = isHost && el('button', { class: 'main', onclick: () => room.start() }, done ? 'Další závod' : 'Odstartovat');
  const invite = el('div', { class: 'invite' },
      el('label', {}, done ? 'Pozvat další kámoše' : 'Odkaz pro kámoše', el('input', { id: 'invite', readonly: true, value: inviteUrl(), onclick: (e) => e.target.select() })),
      el('div', { class: 'row' }, el('button', { class: 'plain', onclick: copyInvite }, 'Zkopírovat odkaz'),
        navigator.share && el('button', { class: 'plain', onclick: () => navigator.share({ title: 'Foreskin games', url: inviteUrl() }).catch(() => {}) }, 'Sdílet')));
  return el('section', { class: 'card' },
    done
      ? el('h2', {}, results[0]?.time == null ? 'Nikdo nedoskákal' : results[0].id === myId ? 'Vyhráváš!' : `Vyhrává ${results[0].name}`)
      : el('h2', {}, `Lobby ${link.code}`),
    list,
    done && go,
    !done && invite,
    el('h3', {}, done ? 'Celkové pořadí' : `Hráči ${players.length} z ${MAX_PLAYERS}`),
    table,
    isHost
      ? [
        el('div', { class: 'row' },
          el('button', { class: 'plain', onclick: () => room.addBot(), disabled: players.length >= MAX_PLAYERS }, 'Přidat bota'),
          el('button', { class: 'plain', onclick: () => room.removeBot(), disabled: !players.some((p) => p.bot) }, 'Odebrat bota')),
        el('div', { class: 'seg', role: 'group', 'aria-label': 'Délka trati' }, Object.keys(LENGTHS).map((k) =>
          el('button', { 'aria-pressed': String(state.length === k), onclick: () => room.setLength(k) }, `${names[k]} ${LENGTHS[k]} m`))),
        !done && go,
        el('p', { class: 'note' }, 'Nech tohle okno otevřené, hra běží u tebe.'),
      ]
      : el('p', { class: 'note' }, `Trať: ${names[state.length].toLowerCase()}, ${LENGTHS[state.length]} m. Čeká se, až hostitel odstartuje.`),
    done && invite,
    el('button', { class: 'text', onclick: leave }, 'Opustit lobby'));
}

function hud() {
  return el('div', { class: 'hud' },
    el('span', { id: 'rank' }, game?.me ? '' : 'Koukáš'), el('span', { id: 'time' }, '0,00 s'),
    el('span', { class: 'tools' },
      el('button', { 'aria-pressed': String(muted), onclick: (e) => { e.currentTarget.setAttribute('aria-pressed', String(toggleMute())); e.currentTarget.blur(); } }, 'Ztlumit'),
      el('button', { onclick: leave }, 'Odejít')),
    el('span', { id: 'combo' }),
    el('div', { id: 'hudnote', role: 'status' }));
}
function renderHud() {
  const n = $('#hudnote');
  if (!n || !game) return;
  if (!game.me) n.textContent = 'Závod už běží, naskočíš do dalšího.';
  else if (game.me.finish !== null) {
    const at = game.fins.findIndex(([id]) => id === myId);
    n.textContent = at < 0 ? 'Jsi v cíli!' : `Jsi v cíli na ${at + 1}. místě. Čeká se na ostatní.`;
  } else n.textContent = game.fins.length ? `${nameOf(game.fins[0][0])} už je v cíli, na doskákání zbývá nejvýš 45 s.` : '';
}

function render(busy) {
  document.body.dataset.screen = screen;
  const race = screen === 'room' && state?.phase === 'race' && game;
  if (race && $('.hud') && game === hud.for) return;
  const top = $('.card')?.scrollTop ?? 0;
  const focused = document.activeElement?.textContent;
  if (screen === 'home') ui.replaceChildren(home());
  else if (screen === 'busy') ui.replaceChildren(el('section', { class: 'card' }, el('h2', {}, busy), el('button', { class: 'text', onclick: leave }, 'Zrušit')));
  else if (race) { hud.for = game; ui.replaceChildren(hud()); renderHud(); document.activeElement?.blur(); return; }
  else if (state) {
    ui.replaceChildren(lobby());
    // Překreslení nesmí vzít fokus tomu, kdo ovládá lobby klávesnicí.
    if (focused) [...ui.querySelectorAll('button')].find((b) => b.textContent === focused)?.focus({ preventScroll: true });
  }
  if ($('.card')) $('.card').scrollTop = top;
}
render();
requestAnimationFrame(frame);
