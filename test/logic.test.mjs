import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTrack, makeRacer, makeBot, stepBot, step, press, release, topple, launch, DT, LENGTHS } from '../src/logic.js';
import { Room, pack } from '../src/room.js';

test('stejné semínko dá stejnou trať', () => {
  assert.deepEqual(makeTrack(7, 200), makeTrack(7, 200));
  assert.notDeepEqual(makeTrack(7, 200), makeTrack(8, 200));
});

test('bot doskáče do cíle na každé z 300 tratí', () => {
  const times = [];
  for (let seed = 0; seed < 300; seed++) {
    const len = Object.values(LENGTHS)[seed % 3];
    const track = makeTrack(seed * 7919, len);
    const b = makeBot(seed);
    let t = 0;
    while (b.p.finish === null && t < 240) { stepBot(b, track, t, DT); t += DT; }
    assert.ok(b.p.finish !== null, `seed ${seed} zasekl se na ${b.p.x}/${len}`);
    times.push([len, b.p.finish]);
  }
  for (const len of Object.values(LENGTHS)) {
    const v = times.filter((x) => x[0] === len).map((x) => x[1]).sort((a, b) => a - b);
    console.log(len, 'm:', v[0].toFixed(1), v[v.length >> 1].toFixed(1), v.at(-1).toFixed(1));
  }
});

const flat = { length: 1000, segs: [{ x0: -30, x1: 2000, h: 0 }], fences: [], muds: [], shrooms: [], hogs: [] };
const run = (p, s, track = flat) => { for (let i = 0; i < Math.round(s / DT); i++) step(p, track, 0, DT); };

test('delší držení skočí dál, přetažení převrátí', () => {
  const dist = (hold) => { const p = makeRacer(0); press(p); run(p, hold); release(p); run(p, 1.5); return p.x; };
  assert.ok(dist(0.5) > dist(0.2) && dist(0.2) > dist(0.05) && dist(0.05) > 1.5);
  const p = makeRacer(0);
  press(p); run(p, 1.3);
  assert.ok(p.down > 0 && p.x === 0);
});

test('stisk těsně před dopadem zvedá rytmus, pozdní ho shodí', () => {
  const p = makeRacer(0);
  press(p); run(p, 0.2); release(p);
  run(p, 0.1);
  while (p.vy > -8) step(p, flat, 0, DT);
  press(p);
  while (p.air) step(p, flat, 0, DT);
  run(p, 0.2); release(p); run(p, 0.02);
  assert.equal(p.combo, 1);
  while (p.air) step(p, flat, 0, DT);
  run(p, 0.4); press(p); run(p, 0.2); release(p); run(p, 0.02);
  assert.equal(p.combo, 0);
  assert.ok(launch(1, 5).vx > launch(1, 0).vx);
});

test('pád do díry vrátí hráče na pevnou zem', () => {
  const track = { ...flat, segs: [{ x0: -30, x1: 3, h: 0 }, { x0: 30, x1: 2000, h: 0 }] };
  const p = makeRacer(0);
  press(p); run(p, 0.5); release(p); run(p, 4, track);
  assert.equal(p.x, 0);
  assert.equal(p.y, 0);
});

function setup() {
  let now = 0;
  const log = [];
  const room = new Room((id, m) => log.push([id, m]), () => now, () => 0.5);
  const advance = (ms) => { for (let i = 0; i < ms; i += 40) { now += 40; room.tick(); } };
  return { room, log, advance, last: (id, t) => log.findLast(([i, m]) => i === id && m.t === t)?.[1] };
}

test('místnost: závod, pořadí, body, návrat hráče', () => {
  const { room, advance, last } = setup();
  const a = room.join({ name: '  Áďa ', pid: 'a' });
  const b = room.join({ name: 'Bob', pid: 'b' });
  assert.notEqual(a, b);
  room.setLength('short');
  room.start();
  assert.deepEqual(last(b, 'start').ids, [a, b]);
  advance(5000);
  room.handle(a, { t: 's', s: [50, 0, 1, 0, 0] });
  assert.deepEqual(last(b, 'pos').p, [[a, 50, 0, 1, 0, 0]]);
  room.handle(a, { t: 'bop', id: b });
  assert.equal(last(b, 'bopped').by, a);
  room.leave(b);
  assert.equal(room.join({ name: 'Bob', pid: 'b' }), b);
  assert.ok(last(b, 'start').elapsed > 0);
  room.handle(b, { t: 'fin', time: 30 });
  room.handle(a, { t: 'fin', time: 29 }); // rychlejší, i když zpráva přišla později
  advance(3000);
  assert.equal(room.phase, 'results');
  assert.deepEqual(room.results.map((r) => [r.id, r.got]), [[a, 10], [b, 8]]);
});

test('nedoskákaní dostanou nulu a závod skončí i bez nich', () => {
  const { room, advance } = setup();
  const a = room.join({ name: 'A', pid: 'a' });
  room.join({ name: 'B', pid: 'b' });
  room.start();
  advance(4000);
  room.handle(a, { t: 'fin', time: 20 });
  advance(50000);
  assert.equal(room.phase, 'results');
  assert.equal(room.results[1].time, null);
  assert.equal(room.results[1].got, 0);
});

test('plno: bot uvolní místo člověku, devátý člověk se nevejde', () => {
  const { room } = setup();
  room.join({ name: 'A', pid: '0' });
  for (let i = 0; i < 9; i++) room.addBot();
  assert.equal(room.players.length, 8);
  for (let i = 1; i < 8; i++) assert.notEqual(room.join({ name: 'H', pid: String(i) }), null);
  assert.equal(room.join({ name: 'X', pid: 'x' }), null);
  assert.equal(new Set(room.players.map((p) => p.look)).size, 8);
});

test('závod jen s boty dojede do výsledků', () => {
  const { room, advance } = setup();
  const a = room.join({ name: 'A', pid: 'a' });
  room.addBot(); room.addBot();
  room.start();
  room.handle(a, { t: 'fin', time: 999 });
  advance(150000);
  assert.equal(room.phase, 'results');
  assert.equal(room.results.length, 3);
});

test('převrácení a balení stavu', () => {
  const p = makeRacer();
  topple(p, 1);
  assert.equal(pack(p)[2], 2);
});
