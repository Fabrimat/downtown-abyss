/** The car ferries in the city: they come, land and leave, keep clear of others, and stop for good when something is eaten. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { QUEUE, SILL, type Mover } from '../src/sim/boarding';
import { Box, cover, depth } from '../src/sim/boxes';
import type { Ship } from '../src/sim/carferries';
import { Ferries } from '../src/sim/ferries';
import { parseFrozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Berth, Route } from '../src/sim/plan/ferries';
import { WATER } from '../src/sim/terrain';
import { State, World, chunkKey, type Obj } from '../src/sim/world';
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
  const game = new Game({ seed, x: b.x + b.dx * out + b.dz * beside, z: b.z + b.dz * out - b.dx * beside, mass: massFor(r), mode: 'sated', hooks: NO_HOOKS });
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

/** Is a ship there, and so close that boats are around it as well? */
const close = (game: Game, { obj }: Ship): boolean => obj !== null && Math.hypot(obj.x - game.hole.x, obj.z - game.hole.z) < game.range * 1.2 + ARCH.carferry.d / 2 + 10;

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
  expect(ship().obj).not.toBeNull();
  expect(Math.hypot(ship().obj!.x - x, ship().obj!.z - z)).toBeGreaterThan(30);
});

test('no boat ever touches it', { timeout: 120_000 }, () => {
  const { game, ship } = open(1);
  let worst = Infinity;
  let seen = 0;
  run(game, 200, () => {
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

test('it never sails over somebody who stays in its way: it sounds its horn, and goes back in the end', { timeout: 240_000 }, () => {
  const { game, ship } = open(2);
  run(game, 200, () => close(game, ship()) && ship().berth === null && Math.abs(ship().v) > 6);
  const s = ship();
  const o = s.obj!;
  const way = s.way;
  // So close that it has to brake hard, and somebody who does not move at all.
  const [x, z] = [o.x + Math.sin(s.yaw) * way * 50, o.z + Math.cos(s.yaw) * way * 50];
  const who = game.world.spawn(ARCH.person, x, z, 0, 1, 1, 1, 0xffffff, State.Driven);
  expect(game.people.startle(who)!.mode).toBe('swim');
  let near = Infinity;
  let before = [o.x, o.z];
  run(game, 150, () => {
    who.x = x;
    who.z = z;
    expect(Math.hypot(o.x - before[0]!, o.z - before[1]!)).toBeLessThan(0.3);
    before = [o.x, o.z];
    const dx = x - o.x;
    const dz = z - o.z;
    near = Math.min(near, Math.abs(dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw)) - ARCH.carferry.d / 2);
    return s.way === -way && Math.abs(s.v) > 3;
  });
  expect(near, 'metres between them').toBeGreaterThan(0.5);
  expect(game.ferries.blasts).toBeGreaterThanOrEqual(3);
  expect(s.way, 'it goes back').toBe(-way);
});

/** Metres between a boat and the hull of the ferry, and how far it lies in front of it. */
function apart(s: Ship, o: Obj, way: number): { gap: number; on: number } {
  const dx = o.x - s.obj!.x;
  const dz = o.z - s.obj!.z;
  const on = dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw);
  const by = dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw);
  return { gap: Math.max(Math.abs(on) - ARCH.carferry.d / 2, Math.abs(by) - ARCH.carferry.w / 2) - Math.min(o.arch.w, o.arch.d) / 2, on: on * way };
}

test.each(['rowboat', 'trawler', 'freighter'] as const)('a %s in its way is asked to leave, does so to the side, and the ferry goes on', { timeout: 240_000 }, (name) => {
  const { game, ship } = open(2);
  game.boats.density = 0;
  run(game, 200, () => close(game, ship()) && ship().berth === null && Math.abs(ship().v) > 6);
  const s = ship();
  const { way } = s;
  for (const b of game.boats.list) if (b.active) { game.world.destroy(b.obj); game.boats.release(b); }
  // Nobody goes away because he is out of the picture.
  game.world.hidden = () => false;
  // Far enough that the ship can stop, and it rests there until somebody asks.
  const far = ARCH.carferry.d / 2 + 34 + ARCH[name].d / 2;
  const b = game.boats.put(name, s.obj!.x + Math.sin(s.yaw) * way * far, s.obj!.z + Math.cos(s.yaw) * way * far, s.yaw + (way > 0 ? Math.PI : 0))!;
  let asked = 0;
  let near = Infinity;
  let stood = false;
  let past = false;
  run(game, 120, () => {
    expect(b.active).toBe(true);
    if (Number.isNaN(b.leave)) {
      if (asked === 0) b.rest = 1;
    } else asked += STEP;
    const { gap, on } = apart(s, b.obj, way);
    near = Math.min(near, gap);
    if (s.v === 0) stood = true;
    expect(game.world.land.surface(b.obj.x, b.obj.z), 'in the water').toBeLessThanOrEqual(WATER);
    // It may land before it comes by.
    past = on < 0 || (stood && Math.abs(s.v) > 3);
    return past;
  });
  expect(stood, 'it waits').toBe(true);
  expect(asked, 'seconds that it was asked').toBeGreaterThan(0);
  expect(near, 'metres between them').toBeGreaterThan(0.3);
  expect(past, 'the ferry goes on').toBe(true);
  expect(s.way, 'without going back').toBe(way);
});

test('a boat with land close to its nearer side leaves to the other one', { timeout: 240_000 }, () => {
  const { game, ship } = open(2);
  game.boats.density = 0;
  run(game, 200, () => close(game, ship()) && ship().berth === null && Math.abs(ship().v) > 6);
  const s = ship();
  const { way } = s;
  for (const b of game.boats.list) {
    if (!b.active) continue;
    game.world.destroy(b.obj);
    game.boats.release(b);
  }
  game.world.hidden = () => false;
  const { x, z } = s.obj!;
  const beside = (px: number, pz: number): number => (px - x) * Math.cos(s.yaw) - (pz - z) * Math.sin(s.yaw);
  const far = ARCH.carferry.d / 2 + 36;
  const b = game.boats.put('trawler', x + Math.sin(s.yaw) * way * far + Math.cos(s.yaw) * 8, z + Math.cos(s.yaw) * way * far - Math.sin(s.yaw) * 8, s.yaw)!;
  // A shore along the way of the ship, on the side where the boat lies.
  const water = game.boats as unknown as { afloat(x: number, z: number, r: number, depth: number): boolean };
  const afloat = water.afloat.bind(game.boats);
  water.afloat = (px, pz, r, depth) => beside(px, pz) + r < 8 + b.r + 1 && afloat(px, pz, r, depth);
  let went = false;
  run(game, 70, () => {
    if (Number.isNaN(b.leave) && !went) b.rest = 1;
    if (beside(b.obj.x, b.obj.z) < -8) went = true;
    return went && Math.abs(s.v) > 1;
  });
  expect(went, 'it crosses to the open side').toBe(true);
  expect(s.way, 'the ferry does not have to go back').toBe(way);
});

test('at a berth it looks only when it wants to leave, and waits there until the way is free', { timeout: 240_000 }, () => {
  const { game, ship, b } = open(2, 5);
  game.boats.density = 0;
  run(game, 60, () => ship().berth === b.id && ship().ramp === 1);
  const s = ship();
  const { x, z } = s.obj!;
  const [wx, wz] = [x + Math.sin(s.yaw) * s.way * 45, z + Math.cos(s.yaw) * s.way * 45];
  const who = game.world.spawn(ARCH.person, wx, wz, 0, 1, 1, 1, 0xffffff, State.Driven);
  const w = game.people.startle(who)!;
  expect(w.mode).toBe('swim');
  const stay = (): void => {
    who.x = wx;
    who.z = wz;
  };
  // Boarding goes on as if nobody were there.
  run(game, 120, () => {
    stay();
    if (s.left > 9) expect(game.ferries.blasts).toBe(0);
    return s.left < 7;
  });
  expect(s.left).toBeLessThan(7);
  run(game, 100, stay);
  expect(s.berth, 'it does not sail').toBe(b.id);
  expect(game.ferries.blasts, 'it sounds its horn').toBeGreaterThanOrEqual(3);
  w.active = false;
  run(game, 40, () => Math.abs(s.v) > 1);
  expect(Math.abs(s.v), 'now it leaves').toBeGreaterThan(1);
});

/** Everything that waits at a berth, by its place in the plan. Whoever is only there by day does not wait for the ship. */
function waiting(game: Game, b: Berth): string[] {
  const out: string[] = [];
  for (const c of game.world.chunks.values()) {
    c.objs.forEach((o, k) => {
      if (c.data.items[k]?.folk?.day) return;
      if (o && (o.arch.key === 'person' || QUEUE.has(o.arch.key)) && Math.hypot(o.x - b.x, o.z - b.z) < 95) out.push(`${c.key}:${k}`);
    });
  }
  return out;
}

test.each([1, 2, 6])('city %i: cars and people go aboard one after the other, and others wait there the next time', { timeout: 180_000 }, (seed) => {
  // Far enough to the side that nobody is afraid of the hole.
  const { game, ship, b } = open(seed, 45, 30, 45, 1);
  const before = waiting(game, b);
  const last = new Map<Mover, [number, number, number]>();
  const went = { cars: 0, walkers: 0 };
  const came = { cars: 0, walkers: 0 };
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
      const u = (x - b.x) * b.dx + (z - b.z) * b.dz;
      if (m.exit) {
        // Out of the picture nobody has to go on to the road.
        if (u > -64 && !game.world.hidden(x, z, 3, 2)) faults.add(`somebody from the ship is gone at ${u.toFixed(1)}`);
        came[m.walks ? 'walkers' : 'cars']++;
        continue;
      }
      // The only way to go is through the door of the ship.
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
  expect(came.cars, 'cars ashore').toBeGreaterThan(0);
  expect(came.walkers, 'people ashore').toBeGreaterThan(0);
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

test.each([
  ['people', 'ship'],
  ['people', 'link span'],
  ['cars', 'ship'],
  ['cars', 'link span'],
] as const)('%s on the ramp fall when the %s is gone, and are not put back', { timeout: 120_000 }, (who, what) => {
  const { game, ship, b } = open(2, 45, 30, 45, 1);
  const { boarding } = game.ferries;
  const up = (): Mover[] => boarding.movers.filter((m) => m.on && m.loan && m.walks === (who === 'people') && m.obj.y > 0.5);
  run(game, 130, () => up().length > 0);
  const on = up();
  expect(on.length).toBeGreaterThan(0);
  const height = (o: Obj): number => game.world.land.surface(o.x, o.z) + o.y;
  const things = on.map((m) => ({ o: m.obj, key: m.obj.arch.key, look: m.obj.look, h: height(m.obj), y: m.obj.y }));
  if (what === 'ship') {
    const s = ship();
    game.world.destroy(s.obj!);
    game.ferries.lose(s);
  } else game.world.destroy([...game.world.chunks.values()].flatMap((k) => k.objs).find((o) => o?.arch === ARCH.linkspan && Math.hypot(o.x - b.x, o.z - b.z) < 8)!);
  // The whole game, because others see to it that nothing hangs in the air.
  for (let t = 0; t < 6; t += STEP) {
    game.update(STEP, 0, 0);
    for (const q of things) {
      if (q.o.state === State.Gone || q.o.arch.key !== q.key || q.o.look !== q.look) continue;
      const h = height(q.o);
      expect(q.h - h, `${q.key} falls, and does not jump`).toBeLessThan(0.45);
      q.h = h;
      q.y = q.o.y;
    }
  }
  for (const q of things) expect(q.y, `${q.key} above the ground or the water`).toBeLessThan(0.6);
  expect(boarding.movers.filter((m) => m.ship)).toEqual([]);
  game.world.hidden = () => true;
  run(game, 2, () => {});
  for (const m of on) if (m.loan) expect(game.world.lends(m.loan)).toBe(true);
});

test.each([1, 2, 5])('city %i: those who came with the ship go ashore and on into the streets', { timeout: 180_000 }, (seed) => {
  const { game, ship, b } = open(seed, 20, 30, 45, 1);
  const { boarding } = game.ferries;
  const came = new Map<Mover, Obj>();
  const [one, two] = [new Box(), new Box()];
  let worst = 0;
  // All of the pier is in the picture, so everybody has to go all the way.
  game.world.hidden = () => false;
  // It may have to wait for a boat, both when it comes and when it goes. The last ones are still on the pier when it sails.
  let landed = Infinity;
  for (let t = 0; t < 300 && (t < landed + 90 || ship().berth === b.id); t += STEP) {
    if (ship().berth === b.id) landed = Math.min(landed, t);
    game.hole.x = b.x + b.dx * 30 + b.dz * 45;
    game.hole.z = b.z + b.dz * 30 - b.dx * 45;
    game.update(STEP, 0, 0);
    for (const m of boarding.movers) {
      if (!m.exit) continue;
      came.set(m, m.obj);
      if (!m.walks && !m.ship) worst = Math.max(worst, game.traffic.touching(cover(m.obj, one)));
      for (const q of boarding.movers) if (q !== m && (!q.walks || !m.walks)) worst = Math.max(worst, depth(cover(m.obj, one), cover(q.obj, two)));
    }
  }
  const all = [...came];
  expect(all.filter(([m]) => !m.walks).length, 'cars').toBeGreaterThanOrEqual(2);
  expect(all.filter(([m]) => m.walks).length, 'people').toBeGreaterThanOrEqual(3);
  expect(boarding.movers.filter((m) => m.exit), 'still on their way').toEqual([]);
  expect(worst).toBeLessThan(0.05);
  expect(ship().berth, 'the ship sails all the same').not.toBe(b.id);
});

test.each([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]])('there is a way off the pier for cars and for people at every landing of the cities %i, %i, %i and %i', { timeout: 240_000 }, (...seeds) => {
  const bad: string[] = [];
  let berths = 0;
  for (const seed of seeds) {
    const { macro } = new World(seed).plan;
    const ways = new Map<number, Route>();
    for (let x = -1600; x <= 1600; x += 800) for (let z = -1600; z <= 1600; z += 800) for (const r of macro.routes(x, z)) ways.set(r.id, r);
    for (const way of [...ways.values()].slice(0, 4)) {
      for (const b of [way.from, way.to]) {
        const clock = new Ferries(seed);
        const lies = (t: number): boolean => clock.call({ id: way.id, from: way.from.id, to: way.to.id, pts: way.pts }, t, 0)!.berth === b.id;
        let t = 100;
        while (lies(t)) t++;
        while (!lies(t)) t++;
        // Beside the pier, a few seconds after it has landed.
        const game = new Game({ seed, x: b.x + b.dx * 20 + b.dz * 45, z: b.z + b.dz * 20 - b.dx * 45, mass: massFor(1), mode: 'sated', hooks: NO_HOOKS });
        game.time = t + 3;
        game.lens.follow(game.hole, 0, 390 / 844);
        game.range = game.lens.range;
        game.prepare();
        const ship = game.ferries.ships.find((q) => q.route.id === way.id)!;
        const { boarding } = game.ferries;
        const inner = boarding as unknown as { unload(s: Ship, b: Berth, found: []): void };
        boarding.movers.length = 0;
        inner.unload(ship, b, []);
        berths++;
        const got = [boarding.movers.some((m) => m.exit && !m.walks), boarding.movers.some((m) => m.exit && m.walks)];
        if (!got[0] || !got[1]) bad.push(`city ${seed}, ${b.x.toFixed(0)}, ${b.z.toFixed(0)}: cars ${got[0]}, people ${got[1]}`);
      }
    }
  }
  expect(berths).toBeGreaterThan(8);
  expect(bad).toEqual([]);
});

test('the hole takes a car on its way to the ship, and its place stays empty', { timeout: 120_000 }, () => {
  const { game } = open(2, 45, 30, 45, 3);
  const { boarding } = game.ferries;
  const car = (): Mover | undefined => boarding.movers.find((m) => !m.walks && !m.on);
  run(game, 130, () => car() !== undefined);
  const m = car()!;
  const loan = m.loan!;
  game.hole.x = m.obj.x;
  game.hole.z = m.obj.z;
  const before = game.counts.vehicles;
  for (let t = 0; t < 3; t += STEP) game.update(STEP, 0, 0);
  expect(game.counts.vehicles).toBeGreaterThan(before);
  expect(boarding.movers).not.toContain(m);
  expect([...game.world.missing()].some(([cx, cz, bits]) => chunkKey(cx, cz) === loan.key && (bits[loan.index >> 3]! & (1 << (loan.index & 7))) !== 0)).toBe(true);
});

test('who goes aboard when nobody looks any more is not lost', { timeout: 120_000 }, () => {
  const { game, ship } = open(2, 45, 30, 45, 1);
  const { boarding } = game.ferries;
  run(game, 130, () => boarding.movers.some((m) => m.on && m.loan));
  const on = boarding.movers.filter((m) => m.on).flatMap((m) => m.loan ?? []);
  game.world.hidden = () => true;
  run(game, 0.2, () => {}, 0.1, game.hole.x + 900);
  expect(ship()?.obj ?? null).toBeNull();
  const gone = [...game.world.missing()];
  for (const loan of on) expect(gone.some(([cx, cz, bits]) => chunkKey(cx, cz) === loan.key && (bits[loan.index >> 3]! & (1 << (loan.index & 7))) !== 0)).toBe(false);
  expect(boarding.movers.filter((m) => m.on)).toEqual([]);
});

/** Runs the whole game, with the hole kept in its place, until something is true. */
function play(game: Game, seconds: number, until: () => unknown = () => false): boolean {
  const { x, z } = game.hole;
  for (let t = 0; t < seconds; t += STEP) {
    game.hole.x = x;
    game.hole.z = z;
    game.update(STEP, 0, 0);
    if (until()) return true;
  }
  return false;
}

test.each(['behind it', 'in front of it'])('a car that stops for one from the ferry, %s, does not block it for ever', { timeout: 120_000 }, (where) => {
  const { game } = open(1, 20, 30, 45, 1);
  game.world.hidden = () => false;
  const { movers } = game.ferries.boarding;
  const cars = (): Mover[] => movers.filter((m) => m.exit && !m.walks);
  expect(play(game, 90, () => cars().some((m) => !m.ship && m.rest < 25))).toBe(true);
  const m = cars().sort((p, q) => p.rest - q.rest)[0]!;
  const o = m.obj;
  const { traffic } = game;
  // Somebody who has broken down there, and does not move at all.
  const other = traffic.cars.find((c) => !c.active)!;
  const e = m.exit!;
  const obj = game.world.spawn(ARCH.car, o.x, o.z, 0, 1, 1, 1, 0xffffff, State.Driven);
  expect(traffic.join(obj, { ...e, s: e.s + 60 }, 0) || traffic.cars.some((c) => c.active)).toBe(true);
  const c = traffic.cars.find((k) => k.active && k.obj === obj) ?? other;
  const drive = traffic as unknown as { drive(c: unknown, dt: number, env: unknown): void };
  const usual = drive.drive.bind(traffic);
  const yaw = Math.atan2(m.vx, m.vz);
  const off = where === 'behind it' ? -5.2 : 7;
  const at = [o.x + Math.sin(yaw) * off, o.z + Math.cos(yaw) * off] as const;
  drive.drive = (k, dt, env) => {
    if (k !== c) return usual(k, dt, env);
    [obj.x, obj.z] = at;
    obj.setYaw(yaw);
    cover(obj, c.box);
  };
  expect(play(game, 140, () => cars().length === 0)).toBe(true);
  expect(depth(cover(o, new Box()), cover(obj, new Box()))).toBeLessThan(0.05);
});

test('when the ship is eaten nobody who wanted to go ashore is left on it', { timeout: 120_000 }, () => {
  const { game, ship } = open(2, 20, 30, 45, 1);
  const { movers } = game.ferries.boarding;
  expect(play(game, 90, () => movers.filter((m) => m.exit && m.ship).length > 3)).toBe(true);
  const all = movers.filter((m) => m.exit && m.ship);
  const s = ship();
  game.world.destroy(s.obj!);
  game.ferries.lose(s);
  play(game, 6);
  expect(movers.filter((m) => m.ship)).toEqual([]);
  for (const m of all) if (m.obj.state !== State.Gone) expect(m.obj.y).toBeLessThan(0.6);
});

test('a run that is saved while they go aboard has lost nobody', { timeout: 120_000 }, () => {
  const { game, b } = open(2, 45, 30, 45, 1);
  const before = waiting(game, b).length;
  const { boarding } = game.ferries;
  run(game, 130, () => boarding.movers.filter((m) => m.on && m.loan).length > 2);
  expect(waiting(game, b).length).toBeLessThan(before - 2);
  const again = new Game({ seed: 2, from: parseFrozen(JSON.parse(JSON.stringify(game.freeze(7))), 7)!, hooks: NO_HOOKS });
  again.lens.follow(again.hole, 0, 390 / 844);
  again.range = again.lens.range;
  again.prepare();
  expect([...again.world.missing()]).toEqual([]);
  // The ship lies there, and some set out at once.
  expect(waiting(again, b).length + again.ferries.boarding.movers.filter((m) => m.loan).length).toBe(before);
});

test('nobody stands there twice when the place was away while they went aboard', { timeout: 120_000 }, () => {
  const { game, b } = open(2, 45, 30, 45, 1);
  const before = waiting(game, b).sort();
  const { boarding } = game.ferries;
  run(game, 130, () => boarding.movers.filter((m) => m.on && m.loan).length > 2);
  const [x, z] = [game.hole.x, game.hole.z];
  const go = (tx: number, tz: number): void => {
    game.hole.x = tx;
    game.hole.z = tz;
    game.lens.follow(game.hole, 0, 390 / 844);
    for (let k = 0; k < 90; k++) game.update(STEP, 0, 0);
  };
  go(x + b.dx * 1500, z + b.dz * 1500);
  expect(game.world.chunkAt(b.x, b.z)).toBeFalsy();
  go(x, z);
  expect(boarding.movers.filter((m) => m.loan && !game.world.lends(m.loan))).toEqual([]);
  const now = waiting(game, b);
  expect(new Set(now).size).toBe(now.length);
  expect(now.length).toBeLessThanOrEqual(before.length);
  expect(now.length + boarding.movers.filter((m) => m.loan).length).toBeGreaterThan(before.length - 6);
});

test('the ferry waits for somebody who swims in its way', { timeout: 120_000 }, () => {
  const { game, ship } = open(2);
  run(game, 200, () => ship().obj && Math.abs(ship().v) > 6);
  const s = ship();
  const o = s.obj!;
  const ahead = [o.x + Math.sin(s.yaw) * s.way * 66, o.z + Math.cos(s.yaw) * s.way * 66] as const;
  const who = game.world.spawn(ARCH.person, ...ahead, 0, 1, 1, 1, 0xffffff, State.Driven);
  const w = game.people.startle(who)!;
  expect(w.mode).toBe('swim');
  run(game, 25, () => {});
  expect(s.v).toBe(0);
  expect(Math.hypot(o.x - who.x, o.z - who.z)).toBeGreaterThan(ARCH.carferry.d / 2);
  w.active = false;
  run(game, 20, () => Math.abs(s.v) > 1);
  expect(Math.abs(s.v)).toBeGreaterThan(1);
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
  expect(parseFrozen({ ...kept, ferries: { berths: [], ships: [], late: [[3, 41.5]] } }, 7)?.ferries?.late).toEqual([[3, 41.5]]);
  for (const late of [[3], [[3]], [[3, 'x']], [[0.5, 4]], 'x']) expect(parseFrozen({ ...kept, ferries: { berths: [], ships: [], late } }, 7)).toBeNull();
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
  // What the hole has left goes down where it was, and nobody sails on with it.
  const { wrecks } = game.founder;
  expect(wrecks.map((w) => w.adrift)).toEqual([true, true]);
  const depth = (): number => wrecks.reduce((sum, w) => sum + w.ends[0].sunk + w.ends[1].sunk, 0);
  const before = depth();
  const places = wrecks.map((w) => [w.x, w.z]);
  for (let t = 0; t < 4; t += STEP) game.update(STEP, 0, 0);
  expect(depth()).toBeGreaterThan(before);
  expect(wrecks.map((w) => [w.x, w.z])).toEqual(places);
  expect(s.obj).toBeNull();
});
