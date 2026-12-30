/**
 * Long automatic runs that look for jams: cars, trains and queues that wait forever because
 * the hole ate somebody halfway through. SECONDS and SEEDS make them longer.
 */
import { describe, expect, test } from 'vitest';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS } from '../src/sim/rules';
import { ARCH } from '../src/sim/archetypes';
import { along } from '../src/sim/plan/shape';
import { signalPhase } from '../src/sim/signals';
import type { Arm } from '../src/sim/plan/streets';
import { ROADS, type Line, type Node } from '../src/sim/plan/net';
import { depth } from '../src/sim/boxes';
import type { Cycle } from '../src/sim/cycles';
import type { Car } from '../src/sim/traffic';
import { State } from '../src/sim/world';
import { clear as emptied, driver, empty, linesAround, live } from './places';

const DT = 1 / 30;
const SECONDS = Number(process.env['SECONDS'] ?? 150);
const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [11, 21, 7];
const massFor = (r: number): number => GROWTH_BASE * (Math.pow(r / START_RADIUS, 1 / GROWTH_POWER) - 1);

/** Longest anybody may stand still. A red light can cost two or three rounds of 25.8 s. */
const LIMIT = { car: 100, train: 30, queue: 85, board: 12, wait: 60 };

describe.each(SEEDS)('city %i', (seed) => {
  // From too small for a car, through eating freight and cars, to eating whole trains.
  test.each([
    ['watching', 0.85, false],
    ['hungry', 0.85, true],
    ['sated', 3, true],
    ['sated', 7, true],
  ] as const)('%s from %d m has no permanent jam', { timeout: 240_000 }, (mode, r, plays) => {
    const game = new Game({ seed, mass: massFor(r), mode: mode === 'hungry' ? 'hungry' : 'sated' });
    game.range = 80 + 8 * r;
    game.prepare();
    const auto = new Autoplayer(game);
    const since = new Map<object, [string, number]>();
    const patience = new Map<object, number>();
    const trains = new Set<unknown>();
    let apart = Infinity;
    const worst: Record<string, number> = { car: 0, train: 0, queue: 0, board: 0, wait: 0 };
    /** Where the longest wait was, for whoever has to find out why. */
    const where: Record<string, string> = {};
    const stay = (who: object, what: string, still: boolean): void => {
      const s = since.get(who);
      if (!still) since.delete(who);
      else if (!s || s[0] !== what) since.set(who, [what, game.time]);
      else if (game.time - s[1] > worst[what]!) {
        worst[what] = game.time - s[1];
        const o = 'obj' in who ? (who.obj as { x: number; z: number }) : 'cars' in who ? (who.cars as { x: number; z: number }[])[0] : null;
        where[what] = `${what}${o ? ` at ${o.x.toFixed(0)},${o.z.toFixed(0)}` : ''}, second ${game.time.toFixed(0)}, the hole at ${game.hole.x.toFixed(0)},${game.hole.z.toFixed(0)}`;
        // All that a car counts while it waits.
        if (what === 'car') for (const [k, v] of Object.entries(who)) if (typeof v === 'number' && v > 0) where[what] += `, ${k} ${v.toFixed(1)}`;
      }
    };
    for (let t = 0; t < SECONDS && !game.over; t += DT) {
      if (plays) auto.update(DT);
      // Keep it around the size this run is about.
      if (mode === 'sated') game.mass = Math.min(game.mass, massFor(r * 1.4));
      if (mode === 'watching') game.attention = 0;
      game.update(DT, plays ? auto.ix : 0, plays ? auto.iz : 0);
      if (game.choice) game.choose(game.choice[0]!);
      for (const c of game.traffic.cars) stay(c, 'car', c.active && c.v < 0.05 && !c.hunter && c.visit?.phase !== 'stay');
      for (const q of game.trains.list) {
        stay(q, 'train', q.active && Math.abs(q.v) < 0.05);
        for (const o of q.active ? q.cars : []) expect(o.state).toBe(State.Driven);
        for (const o of q.active ? q.loads : []) expect(q.cars.includes(o.carrier!)).toBe(true);
        for (const p of game.trains.list) {
          if (p === q || !p.active || !q.active) continue;
          for (const a of p.cars) for (const b of q.cars) apart = Math.min(apart, Math.hypot(a.x - b.x, a.z - b.z));
        }
        if (q.active) trains.add(q.cars[0]);
      }
      const claimed = new Map<object, number>();
      for (const w of game.people.list) {
        // Patience only ever runs out. When there is more of it than before, somebody else stands here now.
        if (w.mode === 'queue' && w.timer > (patience.get(w) ?? 0)) since.delete(w);
        patience.set(w, w.timer);
        stay(w, w.mode, w.active && (w.mode === 'queue' || w.mode === 'board' || w.mode === 'wait'));
        if (w.active && w.halt) claimed.set(w.halt, (claimed.get(w.halt) ?? 0) | (1 << w.place));
      }
      // Every place in every queue belongs to exactly one person who is still there.
      for (const c of game.world.chunks.values()) for (const h of c.halts) expect(h.mask).toBe(claimed.get(h) ?? 0);
    }
    if (process.env['TELL']) console.log(seed, mode, r, JSON.stringify(worst), 'cars', game.traffic.count, 'people', game.people.list.filter((w) => w.active).length, 'trains', trains.size, 'apart', apart.toFixed(1), 'eaten', JSON.stringify(game.counts));
    // Two tracks are 4.6 m apart. Anything closer is one train inside another.
    expect(apart).toBeGreaterThan(4.2);
    for (const [what, limit] of Object.entries(LIMIT)) expect(worst[what], where[what] ?? what).toBeLessThan(limit);
    // The player follows ferries as well, and out at sea nobody drives.
    if ([...linesAround(game.world, game.hole.x, game.hole.z, 1)].some((l) => ROADS[l.kind])) expect(game.traffic.count).toBeGreaterThan(5);
  });
});

test('a car that turns round near a wide junction stays on its road', () => {
  const game = empty({ seed: 7 });
  const { cutter } = game.world;
  const clear = (l: Line, n: Node, start: boolean): number => cutter.junction(n).arms.find((a) => a.line === l && a.start === start)?.clear ?? 0;
  const { d } = ARCH.car;
  const apart = d / 2 + ARCH.truck.d / 2 + 1;
  let turned = false;
  for (const line of linesAround(game.world)) {
    // The junction ahead takes much more of the road than the one behind.
    if (line.kind !== 'street' || line.length < 40 || clear(line, line.b, false) - clear(line, line.a, true) < d / 2 + 2.3) continue;
    const c = driver(game, 'car', line, 1, clear(line, line.a, true) + d / 2 + 2.1);
    c.v = 0;
    c.blocked = 5.1;
    // It was asked to back up just before.
    [c.since, c.vain] = [2, 3];
    const wreck = game.world.spawn(ARCH.truck, c.obj.x + Math.sin(c.yaw) * apart, c.obj.z + Math.cos(c.yaw) * apart, c.yaw, 1, 1, 1, 0, State.Still);
    game.world.strays.push(wreck);
    live(game, 0.5, () => c.dir < 0 && (turned = true), ['traffic']);
    expect(c.line).toBe(line);
    if (turned) expect([c.since, c.vain], 'that is over when it has turned round').toEqual([0, 0]);
    game.traffic.release(c);
    game.world.destroy(c.obj);
    game.world.destroy(wreck);
    if (turned) break;
  }
  expect(turned).toBe(true);
});

test.each(['another road', 'the same road'] as const)('two at the light, of whom the one behind turns off into a narrower road and has waited longest, do not wait for each other when the other goes to %s', { timeout: 120_000 }, (where) => {
  let tried = 0;
  for (const seed of [24, 7, 3, 1, 2, 5]) {
    const game = empty({ seed });
    for (const line of linesAround(game.world, 0, 0, 6)) {
      if (tried >= 6) break;
      // Whoever is further than that from the hole is taken off the road.
      if (line.lanes < 2 || Math.hypot(line.b.x, line.b.z) > 150) continue;
      const j = game.world.cutter.junction(line.b);
      const from = j.arms.findIndex((a) => a.line === line && !a.start);
      const f = j.arms[from];
      if (!j.signal || !f || j.rail) continue;
      const to = (a: Arm): number => -(f.dx * a.dx + f.dz * a.dz);
      const right = j.arms.find((a) => a !== f && a.line.kind === 'street' && a.line.lanes === 1 && a.line.length > 40 && Math.abs(to(a)) < 0.3 && f.dx * a.dz - f.dz * a.dx < 0);
      const on = j.arms.find((a) => a !== f && a.line.lanes > 1 && a.line.length > 40 && to(a) > 0.9);
      if (!right || !on) continue;
      tried++;
      // Their light has just changed to green.
      while (signalPhase(seed, line.b.id, game.time) === f.group) game.time += 0.1;
      while (signalPhase(seed, line.b.id, game.time) !== f.group) game.time += 0.1;
      const at = (lane: number, left: number, a: Arm, way: number, queued: number): Car => {
        const c = driver(game, 'car', line, 1, line.length - f.clear - 6 - left, lane);
        Object.assign(c, { v: 0, next: a.line, nextDir: a.start ? 1 : -1, nextLane: a.line.lanes - 1, way, queued, pass: false, over: false });
        (game.traffic as unknown as { trace(c: Car): void }).trace(c);
        return c;
      };
      const inner = at(0, 1.4, right, 1, 60);
      const outer = where === 'another road' ? at(1, 0, on, 0, 24) : at(1, 0, right, 1, 24);
      let went = false;
      live(game, 7.5, () => (went ||= inner.turn >= 0 || outer.turn >= 0), ['traffic']);
      expect(went, `city ${seed}, ${line.b.x.toFixed(0)},${line.b.z.toFixed(0)}`).toBe(true);
      emptied(game);
    }
  }
  expect(tried).toBeGreaterThan(2);
});

test('nobody meets a bus nose to nose in a road that is too short for the two', { timeout: 120_000 }, () => {
  let tried = 0;
  let turned = 0;
  const roads = [7, 42, 3].flatMap((seed) => {
    const game = empty({ seed });
    return [...linesAround(game.world, 0, 0, 3)].filter((l) => l.kind === 'street' && l.length < 32).map((short) => ({ game, short }));
  });
  for (const { game, short } of roads) {
    const { cutter } = game.world;
    const into = (n: Node): Arm | undefined => cutter.junction(n).arms.find((a) => a.line !== short && a.line.kind === 'street' && a.line.length > 45);
    /** Somebody who comes to one end of the short road and wants to turn into it. */
    const comes = (key: 'car' | 'bus', a: Arm, dir: number, left: number): Car => {
      const c = driver(game, key, a.line, a.start ? -1 : 1, a.line.length - a.clear - ARCH[key].d / 2 - left);
      // It has not looked yet whether it may go there: what it was allowed when it was put here was another way.
      Object.assign(c, { next: short, nextDir: dir, nextLane: 0, way: 1, pass: false, over: false });
      const t = game.traffic as unknown as { trace(c: Car): void; learn(c: Car): void };
      t.trace(c);
      if (key === 'bus') t.learn(c);
      return c;
    };
    for (const dir of [1, -1]) {
      const near = into(dir > 0 ? short.a : short.b);
      const far = into(dir > 0 ? short.b : short.a);
      if (!near || !far) continue;
      const left = 4 + (tried % 4) * 4;
      const bus = comes('bus', near, dir, 6);
      if (bus.tight) {
        tried++;
        const car = comes('car', far, -dir, left);
        let still = 0;
        live(game, 60, () => {
          still = bus.active && bus.turn >= 0 && bus.v < 0.05 ? still + DT : 0;
          expect(still, `in the junction at ${bus.obj.x.toFixed(0)},${bus.obj.z.toFixed(0)}`).toBeLessThan(8);
          // Not both on the way into it, from its two ends.
          const coming = car.next === short && car.nextDir === -dir && car.turn >= 0;
          expect(coming && bus.next === short && bus.nextDir === dir && bus.turn >= 0).toBe(false);
          return bus.line === short && bus.turn < 0 && car.line !== short;
        }, ['traffic']);
        if (bus.line === short) turned++;
      }
      emptied(game);
    }
  }
  expect(tried).toBeGreaterThan(3);
  expect(turned).toBeGreaterThan(0);
});

test('nobody follows into a junction when those in front fill the road behind it', { timeout: 60_000 }, () => {
  const { d } = ARCH.car;
  let tried = 0;
  for (const seed of [7, 42, 3]) {
    const game = empty({ seed });
    const { cutter } = game.world;
    const { traffic } = game;
    for (const from of [...linesAround(game.world, game.hole.x, game.hole.z, 4)]) {
      if (from.kind !== 'street' || from.length < 50 || tried >= 8) continue;
      const j = cutter.junction(from.b);
      const own = j.arms.find((a) => a.line === from && !a.start);
      const to = j.arms.find((a) => a.line !== from && a.line.kind === 'street' && a.line.length > 55 && own && a.dx * own.dx + a.dz * own.dz < -0.9);
      if (!own || !to || j.through || j.signal || j.rail) continue;
      // Whoever is far from the hole is taken away at once.
      game.hole.x = from.b.x;
      game.hole.z = from.b.z;
      const dir = to.start ? 1 : -1;
      const rule = traffic as unknown as { full(c: Car, next: Line, out: number): boolean };
      const room = d + 1.5;
      // One stands there and one still rolls up to it. Behind those two there is room for one more, who is in the junction already.
      const stands = driver(game, 'car', to.line, dir, to.clear + 3 * room + d / 2);
      stands.v = 0;
      const rolls = driver(game, 'car', to.line, dir, to.clear + room + d / 2 + 1.5);
      const [first, second] = [6, 6 + d + 3].map((left) => {
        const c = driver(game, 'car', from, 1, from.length - own.clear - d / 2 - left);
        Object.assign(c, { next: to.line, nextDir: dir, nextLane: 0, way: 0, pass: false, over: false });
        return c;
      }) as [Car, Car];
      rolls.v = first.v = 5;
      first.turn = 1;
      tried++;
      const at = `city ${seed}, ${from.b.x.toFixed(0)},${from.b.z.toFixed(0)}`;
      expect([stands, rolls, first, second].every((c) => c.active), at).toBe(true);
      expect(rule.full(second, to.line, to.clear + 1), at).toBe(true);
      // With one less in front of it there is a place for it as well.
      rolls.active = false;
      expect(rule.full(second, to.line, to.clear + 1), at).toBe(false);
      rolls.active = true;
      emptied(game);
    }
  }
  expect(tried).toBeGreaterThan(3);
});

/** A straight street with a lot of room, away from the hole. */
function straight(game: Game): Line {
  for (const l of linesAround(game.world)) {
    game.world.cutter.junction(l.a);
    game.world.cutter.junction(l.b);
    if (l.kind === 'street' && !l.profile && l.lanes === 1 && l.length > 90 && Math.hypot(l.b.x - l.a.x, l.b.z - l.a.z) > l.length * 0.999 && Math.hypot(l.a.x - game.hole.x, l.a.z - game.hole.z) > 60) return l;
  }
  throw new Error('no such street');
}

test.each(['cars', 'a car and one with a siren'])('whoever meets somebody nose to nose with a queue of %s behind it gets the queue to back up, and lets them past', { timeout: 60_000 }, (queue) => {
  const game = empty({ seed: 7 });
  const line = straight(game);
  // Whoever drives away from the hole and is far from it leaves the scene.
  const [x, z, dx, dz] = along(line.pts, line.length / 2);
  Object.assign(game.hole, { x: x - dz * 80, z: z + dx * 80 });
  const { d } = ARCH.car;
  const s = line.length / 2 + 8;
  const first = driver(game, 'car', line, 1, s);
  // With a siren they stand close together: nobody has room to back up before those behind have been asked, one after the other.
  const gap = queue === 'cars' ? 1.3 : 0.3;
  const second = driver(game, 'car', line, 1, s - d - gap);
  const third = driver(game, 'car', line, 1, s - 2 * (d + gap));
  // This one stands on the wrong side of the road, and a wreck behind it leaves it no way back.
  const other = driver(game, 'car', line, -1, line.length - s - d - 0.25);
  other.pull = -line.half;
  game.traffic.settleIn(other);
  const wreck = game.world.spawn(ARCH.car, other.obj.x - Math.sin(other.yaw) * (d + 0.4), other.obj.z - Math.cos(other.yaw) * (d + 0.4), other.yaw, 1, 1, 1, 0, State.Still);
  game.world.strays.push(wreck);
  for (const c of [first, second, third, other]) c.v = 0;
  if (queue !== 'cars') second.duty = { x: x + dx * 400, z: z + dz * 400, near: 2, there: false };
  let past = -1;
  /** What they did, second by second, for whoever has to find out why. */
  const told: string[] = [];
  live(game, 90, (t) => {
    if (Math.floor(t) > Math.floor(t - 1 / 60)) told.push(`${Math.floor(t)} s: ${[other, first, second, third].map((c) => (c.active ? `${(c.dir > 0 ? c.s : line.length - c.s).toFixed(1)} off ${c.drift.off.toFixed(1)} v ${c.v.toFixed(1)} stuck ${c.stuck.toFixed(1)} back ${c.retreat.toFixed(1)} vain ${c.vain.toFixed(1)} crash ${c.crash.toFixed(1)} spared ${c.spared.toFixed(1)}` : 'gone')).join(' | ')}`);
    if (other.line !== line || line.length - other.s < third.s - d) past = t;
    return past >= 0;
  }, ['traffic']);
  expect([first, second, third, other].map((c) => c.active), told.slice(0, 40).join('\n')).toEqual([true, true, true, true]);
  expect(past, told.slice(0, 40).join('\n')).toBeGreaterThan(0);
});

test.each([false, true])('cyclists who are in the way of a vehicle in the junction walk back, or get off when they cannot (blocked: %s)', { timeout: 60_000 }, (blocked) => {
  const game = empty({ seed: 7 });
  const line = straight(game);
  const env = { x: game.hole.x, z: game.hole.z, r: 0.1, time: game.time, range: 400, tick: 1000, railClosed: () => false };
  const end = line.length - game.world.cutter.junction(line.b).arms.find((a) => a.line === line && !a.start)!.clear;
  type Enter = (kind: object, line: Line, dir: number, s: number, off: number, top: number, from: number, env: object) => Cycle | null;
  const enter = (game.cycles as unknown as { enter: Enter }).enter.bind(game.cycles);
  const off = line.half - 0.42;
  const [one, two] = [0, 2.6].map((by) => enter({ key: 'cycle', tints: [0xffffff] }, line, 1, end - 1.5 - by, off, 4.6, 0, env)!) as [Cycle, Cycle];
  game.cycles.target = 0;
  for (const c of [one, two]) c.v = 0;
  const was = one.s;
  // The one that cannot go on, somewhere else: only what it says about them counts here.
  const bus = driver(game, 'bus', line, 1, 30);
  if (blocked) {
    const car = driver(game, 'car', line, 1, two.s - two.box.hd - ARCH.car.d / 2 - 0.15);
    car.pull = off - line.half / 2;
    game.traffic.settleIn(car);
  }
  let back = 0;
  let gone = -1;
  for (let t = 0; t < 12 && gone < 0; t += DT) {
    bus.bars = blocked || t < 1 ? one : null;
    game.cycles.update(DT, env);
    if (!one.active) gone = t;
    else {
      back = Math.max(back, was - one.s);
      if (two.active) expect(depth(one.box, two.box)).toBeLessThan(0.1);
      if (!blocked && t > 4.5 && t < 6) expect(was - one.s).toBeGreaterThan(2.9);
    }
  }
  if (blocked) {
    expect(back).toBeLessThan(1);
    expect(gone).toBeGreaterThan(7);
  } else {
    expect(gone).toBe(-1);
    expect(back).toBeCloseTo(3, 1);
  }
});

// A bus that turned right against a cyclist at the line, and a coach that met a tanker which was past its line already.
test.each([
  [1, -4091, 1433],
  [2, 2317, 2945],
])('city %i: nobody waits for ever around a hole that stands still at %i,%i', { timeout: 240_000 }, (seed, x, z) => {
  const game = new Game({ seed, x, z, mass: massFor(0.85), mode: 'sated' });
  game.range = 150;
  game.prepare();
  const [hx, hz] = [game.hole.x, game.hole.z];
  const still = new Map<Car, { since: number; x: number; z: number }>();
  let longest = 0;
  let who = '';
  let stand = 0;
  let all = 0;
  for (let k = 1; k <= 30 * 240; k++) {
    game.mass = massFor(0.85);
    game.hunger = 90;
    game.attention = 0;
    [game.hole.x, game.hole.z] = [hx, hz];
    game.hole.vx = game.hole.vz = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.decline();
    if (k % 30) continue;
    const t = k / 30;
    stand = all = 0;
    for (const c of game.traffic.cars) {
      if (!c.active) {
        still.delete(c);
        continue;
      }
      let was = still.get(c);
      if (!was || Math.hypot(was.x - c.box.x, was.z - c.box.z) > 1) still.set(c, (was = { since: t, x: c.box.x, z: c.box.z }));
      if (c.inside) continue;
      all++;
      if (t - was.since >= 60) stand++;
      if (c.stuck <= longest) continue;
      longest = c.stuck;
      who = `${c.obj.arch.key} at ${c.box.x.toFixed(1)},${c.box.z.toFixed(1)} after ${t} s, ${c.turn >= 0 ? 'in the junction' : c.over ? 'past the line' : 'on the road'}`;
    }
  }
  expect(longest, who).toBeLessThan(45);
  expect(stand, `of ${all} stand for a minute`).toBeLessThan(all / 4);
});
