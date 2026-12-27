/** The car ferries in the city: they come, land and leave, keep clear of others, and stop for good when something is eaten. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { SILL, type Mover } from '../src/sim/boarding';
import { Box, cover, depth } from '../src/sim/boxes';
import type { Ship } from '../src/sim/carferries';
import { Ferries } from '../src/sim/ferries';
import { parseFrozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Berth, Route } from '../src/sim/plan/ferries';
import { WATER } from '../src/sim/terrain';
import { World } from '../src/sim/world';
import { massFor } from './places';

const STEP = 1 / 30;

/** The first route of a city, and the berth where it begins. */
function route(seed: number): { r: Route; b: Berth } {
  const { macro } = new World(seed).plan;
  for (let x = 0; x < 3000; x += 800) {
    const [r] = macro.routes(x, 0);
    if (r) return { r, b: r.from };
  }
  throw new Error(`no ferry in city ${seed}`);
}

/** A hole in the water beside a berth, `out` metres from its edge and `beside` metres to the side, so many seconds before the ferry lands there. */
function open(seed: number, before = 45, out = 20, beside = 30, r = 4): { game: Game; ship: () => Ship; b: Berth } {
  const { r: way, b } = route(seed);
  const game = new Game({ seed, x: b.x + b.dx * out + b.dz * beside, z: b.z + b.dz * out - b.dx * beside, mass: massFor(r), relaxed: true, hooks: NO_HOOKS });
  // Where a ship is follows from the clock alone, so nobody has to wait for it.
  const clock = new Ferries(seed);
  const lies = (t: number): boolean => clock.call({ id: way.id, from: way.from.id, to: way.to.id, pts: way.pts }, t, 0)!.berth === b.id;
  let t = 100;
  while (lies(t)) t++;
  while (!lies(t)) t++;
  game.time = t - before;
  game.lens.follow(game.hole, 0, 390 / 844);
  game.range = game.lens.range;
  game.prepare();
  return { game, b, ship: () => game.ferries.ships.find((s) => s.route.id === way.id)! };
}

function run(game: Game, seconds: number, each: (t: number) => unknown, r = 0.1, x = game.hole.x, z = game.hole.z): void {
  const env = { x, z, r, range: game.range, time: game.time };
  for (let t = 0; t < seconds; t += STEP) {
    env.time += STEP;
    game.ferries.update(STEP, env);
    game.boats.update(STEP, env);
    if (each(t) === true) break;
  }
  game.time = env.time;
}

test.each([1, 2, 5])('city %i: the ferry lands, lets down its ramp, and sails again', { timeout: 120_000 }, (seed) => {
  const { game, ship, b } = open(seed);
  let last: [number, number] | null = null;
  let leap = 0;
  const ramps = [Infinity, -Infinity];
  let landed = -1;
  let sailed = -1;
  run(game, 200, (t) => {
    const s = ship();
    if (!s.obj) return void (last = null);
    if (last) leap = Math.max(leap, Math.hypot(s.obj.x - last[0], s.obj.z - last[1]));
    last = [s.obj.x, s.obj.z];
    if (s.berth === b.id && s.ramp === 1) {
      if (landed < 0) landed = t;
      const f = s.flaps[s.route.from.id === b.id ? 0 : 1]!;
      // The far end of the ramp lies on the link span, a little above it.
      const up = 2 * (f.qy * f.qz - f.qw * f.qx);
      const tip = game.world.land.surface(f.x, f.z) + f.y + (up * f.arch.d) / 2;
      ramps[0] = Math.min(ramps[0]!, tip);
      ramps[1] = Math.max(ramps[1]!, tip);
      const on = (f.x - b.x) * b.dx + (f.z - b.z) * b.dz;
      expect(on - f.arch.d / 2, 'reaches the link span').toBeLessThan(-0.5);
      expect(Math.abs((f.x - b.x) * b.dz - (f.z - b.z) * b.dx)).toBeLessThan(0.1);
    }
    if (landed >= 0 && s.berth === null) sailed = t;
    return sailed >= 0 && t > sailed + 5;
  });
  expect(landed).toBeGreaterThanOrEqual(0);
  expect(sailed).toBeGreaterThan(landed);
  expect(leap).toBeLessThan(7.2 * STEP);
  expect(ramps[0]).toBeGreaterThan(0.9);
  expect(ramps[1]).toBeLessThan(1.3);
  expect(SILL).toBeGreaterThan(WATER + 4);
});

test('it waits in front of the hole, and goes on when the hole has gone', { timeout: 120_000 }, () => {
  const { game, ship } = open(2);
  let s: Ship | null = null;
  run(game, 200, () => (s = ship()).obj && Math.abs(s.v) > 6);
  s = ship();
  const o = s.obj!;
  const at = [o.x + Math.sin(s.yaw) * s.way * 72, o.z + Math.cos(s.yaw) * s.way * 72] as const;
  let near = Infinity;
  run(game, 60, () => void (near = Math.min(near, Math.hypot(o.x - at[0], o.z - at[1]) - ARCH.carferry.d / 2)), 5, ...at);
  expect(ship().v).toBe(0);
  expect(near).toBeGreaterThan(5);
  const { x, z } = o;
  run(game, 30, () => ship().obj === null);
  if (ship().obj) expect(Math.hypot(ship().obj!.x - x, ship().obj!.z - z)).toBeGreaterThan(30);
});

test('no boat ever touches it', { timeout: 120_000 }, () => {
  const { game, ship } = open(1);
  let worst = Infinity;
  let seen = 0;
  run(game, 170, () => {
    const s = ship();
    if (!s.obj) return;
    if (s.v !== 0) seen += STEP;
    for (const b of game.boats.list) {
      if (!b.active || b.kind.habit === 'leap' || b.kind.habit === 'dive') continue;
      const dx = b.obj.x - s.obj.x;
      const dz = b.obj.z - s.obj.z;
      const on = Math.abs(dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw)) - ARCH.carferry.d / 2;
      const by = Math.abs(dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)) - ARCH.carferry.w / 2;
      worst = Math.min(worst, Math.max(on, by) - Math.min(b.obj.arch.w, b.obj.arch.d) / 2);
    }
  });
  expect(seen, 'seconds under way').toBeGreaterThan(40);
  expect(worst).toBeGreaterThan(-0.5);
});

/** Everything that waits at a berth, by its place in the plan. */
function waiting(game: Game, b: Berth): string[] {
  const out: string[] = [];
  for (const c of game.world.chunks.values()) {
    c.objs.forEach((o, k) => {
      if (o && ['car', 'van', 'truck', 'person'].includes(o.arch.key) && Math.hypot(o.x - b.x, o.z - b.z) < 95) out.push(`${c.key}:${k}`);
    });
  }
  return out;
}

test.each([1, 2, 5])('city %i: cars and people go aboard one after the other, and others wait there the next time', { timeout: 180_000 }, (seed) => {
  // Far enough to the side that nobody is afraid of the hole.
  const { game, ship, b } = open(seed, 45, 30, 45, 1);
  const before = waiting(game, b);
  const last = new Map<Mover, [number, number, number]>();
  const went = { cars: 0, walkers: 0 };
  const faults = new Set<string>();
  let sailed = false;
  const [one, two] = [new Box(), new Box()];
  run(game, 150, () => {
    const s = ship();
    const { movers } = game.ferries.boarding;
    for (const [m, [x, y, z]] of last) {
      if (movers.includes(m)) {
        const o = m.obj;
        const h = game.world.land.surface(o.x, o.z) + o.y;
        if (Math.hypot(o.x - x, o.z - z) > 5.2 * STEP) faults.add('jumps');
        if (Math.abs(h - y) > 5.2 * STEP) faults.add('jumps up or down');
        continue;
      }
      // The only way to go is through the door of the ship.
      const u = (x - b.x) * b.dx + (z - b.z) * b.dz;
      if (u < 12 || Math.abs(y - SILL) > 0.05) faults.add(`${m.obj.arch.key} is gone at ${u.toFixed(1)}`);
      if (s.berth !== b.id || s.ramp < 1) faults.add('goes aboard without a ramp');
      went[m.walks ? 'walkers' : 'cars']++;
    }
    last.clear();
    for (const m of movers) {
      const o = m.obj;
      last.set(m, [o.x, game.world.land.surface(o.x, o.z) + o.y, o.z]);
      for (const q of movers) {
        if (q !== m && depth(cover(o, one), cover(q.obj, two)) > 0.05) faults.add(`${o.arch.key} in ${q.obj.arch.key} ${m.on ? 'on' : 'waiting'}, ${q.on ? 'on' : 'waiting'}`);
      }
    }
    if (s.obj && s.berth === null && went.cars > 0) sailed = true;
    return sailed;
  });
  expect([...faults]).toEqual([]);
  expect(sailed).toBe(true);
  expect(went.cars).toBeGreaterThan(5);
  expect(went.walkers).toBeGreaterThan(0);
  // In the picture nobody comes back, and out of it not before the ship is far enough away. Then everybody does.
  game.world.hidden = () => true;
  run(game, 2, () => {});
  expect(waiting(game, b).length).toBeLessThanOrEqual(before.length - went.cars - went.walkers);
  game.world.hidden = () => false;
  run(game, 40, () => {});
  expect(waiting(game, b).length).toBeLessThanOrEqual(before.length - went.cars - went.walkers);
  game.world.hidden = () => true;
  run(game, 2, () => {});
  expect(waiting(game, b).sort()).toEqual(before.sort());
});

test('who is on the ramp falls when the ship is gone, and is not put back', { timeout: 120_000 }, () => {
  const { game, ship, b } = open(2, 45, 30, 45, 1);
  const { boarding } = game.ferries;
  const up = (): Mover[] => boarding.movers.filter((m) => m.on && m.obj.y > 1);
  run(game, 130, () => up().length > 0);
  const on = up();
  expect(on.length).toBeGreaterThan(0);
  const things = on.map((m) => m.obj);
  const s = ship();
  game.world.destroy(s.obj!);
  game.ferries.lose(s);
  run(game, 0.1, () => {});
  for (const o of things) expect(game.world.strays).toContain(o);
  expect(up()).toEqual([]);
  game.world.hidden = () => true;
  const left = waiting(game, b).length;
  run(game, 2, () => {});
  for (const m of on) expect(game.world.lends(m.loan)).toBe(true);
  expect(waiting(game, b).length).toBeGreaterThanOrEqual(left);
});

test('without its link span the berth is closed, and a run that comes back remembers it', { timeout: 120_000 }, () => {
  const { game, ship, b } = open(5);
  const c = [...game.world.chunks.values()].flatMap((k) => k.objs).find((o) => o?.arch === ARCH.linkspan && Math.hypot(o.x - b.x, o.z - b.z) < 8)!;
  expect(c).toBeDefined();
  const { timetable } = game.ferries;
  run(game, 2, () => {});
  expect(timetable.standing(ship().crossing).open).toBe(true);
  game.world.destroy(c);
  run(game, 2, () => {});
  const now = timetable.standing(ship().crossing);
  expect([now.open, now.ship, now.from]).toEqual([false, true, false]);
  const kept = parseFrozen(JSON.parse(JSON.stringify(game.freeze(7))), 7)!;
  expect(kept.ferries!.berths).toEqual([b.id]);
  const again = new Game({ seed: 5, from: kept, hooks: NO_HOOKS });
  expect(again.ferries.timetable.standing(ship().crossing)).toEqual(now);
  // Old runs do not know about ferries, broken ones are not read at all.
  expect(parseFrozen({ ...kept, ferries: undefined }, 7)).not.toBeNull();
  expect(parseFrozen({ ...kept, ferries: { berths: ['x'], ships: [] } }, 7)).toBeNull();
});

test('a hole that is large enough takes the ship, and the route is closed', { timeout: 120_000 }, () => {
  const { game, ship } = open(2, -5, 20, 60, 15);
  run(game, 60, () => ship().obj !== null);
  const s = ship();
  const o = s.obj!;
  game.hole.x = o.x;
  game.hole.z = o.z;
  for (let t = 0; t < 6; t += STEP) game.update(STEP, 0, 0);
  // The object itself may be somebody else by now.
  expect(game.biggest).toBe('carferry');
  expect(s.obj).toBeNull();
  expect(game.ferries.timetable.standing(s.crossing).ship).toBe(false);
  expect(s.flaps).toEqual([null, null]);
});
