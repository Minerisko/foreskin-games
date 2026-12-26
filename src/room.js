// Místnost běží u hostitele: seznam hráčů, start, přeposílání poloh, výsledky.
import { makeTrack, makeBot, stepBot, LENGTHS, DT } from './logic.js';

export const MAX_PLAYERS = 8;
export const COUNTDOWN_MS = 3600;
const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
const FLUSH_MS = 50;
const AFTER_FIRST_MS = 45000; // tolik času mají ostatní po prvním v cíli
const RACE_MAX_MS = 300000;
const BOT_NAMES = ['Pytlouš', 'Skokan Béďa', 'Hopsinka', 'Kloubák', 'Žabák Ota', 'Paní Dupalová', 'Strejda Pružina'];

export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Skokan';
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);

// send(id, msg) pošle jednomu hráči, clock vrací milisekundy.
export class Room {
  constructor(send, clock = () => performance.now(), random = Math.random) {
    Object.assign(this, { send, clock, random });
    this.players = [];
    this.phase = 'lobby';
    this.length = 'medium';
    this.race = null;
    this.results = null;
  }

  all(msg) { for (const p of this.players) if (p.on && !p.bot) this.send(p.id, msg); }
  freeSlot(key) {
    for (let i = 0; ; i++) if (!this.players.some((p) => p[key] === i)) return i;
  }
  state() {
    return {
      t: 'room', phase: this.phase, length: this.length, results: this.results,
      players: this.players.map(({ id, name, look, pts, on, bot }) => ({ id, name, look, pts, on, bot })),
    };
  }
  sync() { this.all(this.state()); }

  // Vrátí id hráče, nebo null, když je plno.
  join({ name, pid }) {
    let p = pid && this.players.find((q) => q.pid === pid);
    if (p) {
      p.on = true;
      p.name = cleanName(name);
    } else {
      if (this.players.length >= MAX_PLAYERS) {
        // Přednost mají živí: nejdřív uvolní místo odpojený, pak bot.
        const out = this.players.find((q) => !q.on) ?? (this.phase !== 'race' && this.players.find((q) => q.bot));
        if (!out) return null;
        this.players.splice(this.players.indexOf(out), 1);
      }
      p = { id: this.freeSlot('id'), pid, name: cleanName(name), look: this.freeSlot('look'), pts: 0, on: true, bot: false };
      this.players.push(p);
    }
    this.send(p.id, { t: 'you', id: p.id });
    if (this.phase === 'race') this.send(p.id, { ...this.startMsg(), elapsed: this.clock() - this.race.go });
    this.sync();
    return p.id;
  }

  leave(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p) return;
    p.on = false;
    if (this.phase !== 'race' && p.pts === 0) this.players.splice(this.players.indexOf(p), 1);
    this.sync();
    this.checkEnd();
  }

  addBot() {
    if (this.phase === 'race' || this.players.length >= MAX_PLAYERS) return;
    const used = this.players.map((p) => p.name);
    this.players.push({
      id: this.freeSlot('id'), name: BOT_NAMES.find((n) => !used.includes(n)) ?? 'Bot',
      look: this.freeSlot('look'), pts: 0, on: true, bot: true,
    });
    this.sync();
  }
  removeBot() {
    const i = this.players.findLastIndex((p) => p.bot);
    if (i < 0 || this.phase === 'race') return;
    this.players.splice(i, 1);
    this.sync();
  }
  setLength(length) {
    if (!LENGTHS[length] || this.phase === 'race') return;
    this.length = length;
    this.sync();
  }

  startMsg() { return { t: 'start', seed: this.race.seed, length: this.race.track.length, ids: this.race.ids }; }
  start() {
    if (this.phase === 'race') return;
    this.players = this.players.filter((p) => p.on || p.pts > 0);
    const seed = Math.floor(this.random() * 2 ** 31);
    const ids = this.players.filter((p) => p.on).map((p) => p.id);
    this.race = {
      seed, ids, track: makeTrack(seed, LENGTHS[this.length]), go: this.clock() + COUNTDOWN_MS,
      pos: new Map(), dirty: new Set(), flushed: 0, fin: new Map(), firstAt: null,
      bots: new Map(this.players.filter((p) => p.bot).map((p) => [p.id, makeBot(seed + p.id + 1)])), simulated: 0,
    };
    this.phase = 'race';
    this.results = null;
    this.all(this.startMsg());
    this.sync();
  }

  handle(id, m) {
    const race = this.race;
    if (this.phase !== 'race' || !race.ids.includes(id)) return;
    if (m.t === 's' && Array.isArray(m.s)) {
      const [x, y, st, charge, combo] = m.s;
      this.setPos(id, [num(x, -30, race.track.length + 60), num(y, -10, 50), num(st, 0, 4) | 0, num(charge, 0, 1), num(combo, 0, 5) | 0]);
      this.flush();
    } else if (m.t === 'bop') {
      const bot = race.bots.get(m.id);
      if (bot) {
        if (!bot.p.immune && !bot.p.air) Object.assign(bot.p, { down: 0.6, immune: 3, combo: 0, hold: 0, charge: 0, held: false });
      } else if (m.id !== id && race.ids.includes(m.id)) this.send(m.id, { t: 'bopped', by: id });
    } else if (m.t === 'fin') this.finish(id, m.time);
  }

  setPos(id, s) {
    this.race.pos.set(id, s);
    this.race.dirty.add(id);
  }
  flush() {
    const { race } = this;
    const now = this.clock();
    if (!race.dirty.size || now - race.flushed < FLUSH_MS) return;
    race.flushed = now;
    this.all({ t: 'pos', p: [...race.dirty].map((id) => [id, ...race.pos.get(id)]) });
    race.dirty.clear();
  }

  finish(id, time) {
    const { race } = this;
    if (race.fin.has(id) || !Number.isFinite(time) || time <= 0) return;
    race.fin.set(id, time);
    race.firstAt ??= this.clock();
    this.all({ t: 'fins', fin: [...race.fin].sort((a, b) => a[1] - b[1]) });
    this.checkEnd();
  }
  checkEnd() {
    if (this.phase !== 'race' || this.race.endAt) return;
    const waiting = this.players.some((p) => p.on && this.race.ids.includes(p.id) && !this.race.fin.has(p.id));
    if (!waiting) this.race.endAt = this.clock() + 1800;
  }

  // Volá se pravidelně, i když je okno hostitele na pozadí a časovač zpomalený.
  tick() {
    if (this.phase !== 'race') return;
    const { race } = this;
    const now = this.clock();
    const t = (now - race.go) / 1000;
    while (race.simulated < t) {
      for (const [id, b] of race.bots) {
        const before = b.p.finish;
        stepBot(b, race.track, race.simulated, DT);
        if (before === null && b.p.finish !== null) this.finish(id, b.p.finish);
      }
      race.simulated += DT;
    }
    if (race.bots.size && t > 0) for (const [id, b] of race.bots) this.setPos(id, pack(b.p));
    this.flush();
    if (now > race.go + RACE_MAX_MS || (race.firstAt && now > race.firstAt + AFTER_FIRST_MS) || (race.endAt && now > race.endAt)) this.end();
  }

  end() {
    const { race } = this;
    const order = [...race.fin].sort((a, b) => a[1] - b[1]);
    const rest = race.ids.filter((id) => !race.fin.has(id)).sort((a, b) => (race.pos.get(b)?.[0] ?? 0) - (race.pos.get(a)?.[0] ?? 0));
    this.results = [];
    for (const [id, time] of [...order, ...rest.map((id) => [id, null])]) {
      const p = this.players.find((q) => q.id === id);
      if (!p) continue;
      const got = time === null ? 0 : POINTS[this.results.length];
      p.pts += got;
      this.results.push({ id, name: p.name, look: p.look, time, got });
    }
    this.phase = 'results';
    this.sync();
  }
}

// Stav pro kreslení: 0 stojí, 1 letí, 2 leží, 3 spadl do díry, 4 v cíli
export const pack = (p) => [
  Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100,
  p.dead > 0 ? 3 : p.down > 0 ? 2 : p.air ? 1 : p.finish !== null ? 4 : 0,
  Math.round(p.charge * 100) / 100, p.combo,
];
