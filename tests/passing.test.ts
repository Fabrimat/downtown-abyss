/**
 * Past a van at the kerb whose driver is at a door. On a narrow street others have to cross the middle of the road for
 * that, and once the driver has run away for good somebody has to push it out of the way.
 */
import { expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import type { Cycle } from '../src/sim/cycles';
import { Round, type Door } from '../src/sim/deliveries';
import type { Game } from '../src/sim/game';
import type { Walker } from '../src/sim/people';
import type { Line } from '../src/sim/plan/net';
import { laneAt, ride } from '../src/sim/plan/streets';
import type { Car } from '../src/sim/traffic';
import { Box, depth } from '../src/sim/boxes';
import { PULLED } from '../src/sim/towing';
import { State } from '../src/sim/world';
import { driver, live, onStreet } from './places';

const VAN = ARCH.postvan;

/** Somebody at the wheel of any vehicle. */
function wheel(game: Game, key: ArchKey, line: Line, dir: number, s: number): Car {
  const c = driver(game, 'car', line, dir, s);
  const { x, z } = c.obj;
  game.world.destroy(c.obj);
  c.obj = game.world.spawn(ARCH[key], x, z, c.yaw, 1, 1, 1, 0xffffff, State.Driven);
  c.obj.riders = 1;
  c.len = ARCH[key].d;
  c.wide = ARCH[key].w;
  Object.assign(c, { fresh: false, stop: Infinity, kept: false, top: 8, v: 5 });
  game.traffic.settleIn(c);
  return c;
}

/** Metres that it has left up to the middle of the road, or less than nothing beyond it. */
const middle = (c: Car): number => laneAt(c.line, 0) + c.pull - c.wide / 2;

test.each([20, 26, 32, 38])('a lorry that has to cross the middle to get past a van lets the one from %i m further on come first', (apart) => {
  const { game, line } = onStreet(3, 110);
  const { traffic, world } = game;
  const at = line.length / 2;
  // As deliveries.ts leaves it: at the kerb, and somebody comes back.
  const off = line.half - 0.03 - VAN.w / 2;
  const [x, z, dx, dz] = ride(line, 1, at, off);
  const van = world.spawn(VAN, x, z, Math.atan2(dx, dz), 1, 1, 1, 0xffffff, State.Driven);
  world.abandon(van);
  van.idle = van.awaited = true;
  traffic.parked.push({ line, dir: 1, s: at, len: VAN.d, edge: line.half - 0.03 - VAN.w });
  const past = wheel(game, 'truck', line, 1, at - 24);
  const other = wheel(game, 'truck', line, -1, line.length - at - apart);
  let crossed = false;
  let early = false;
  let [first, second] = [0, 0];
  live(game, 30, (t) => {
    if (past.line === line && middle(past) < 0) {
      crossed = true;
      if (other.line === line && line.length - other.s - other.len / 2 > past.s + past.len / 2) early = true;
    }
    if (!second && (other.line !== line || line.length - other.s < at - 12)) second = t;
    if (!first && (past.line !== line || past.s > at + 10)) first = t;
    return first > 0 && second > 0;
  }, ['traffic']);
  expect(crossed, 'there was room enough, so this shows nothing').toBe(true);
  expect(second, 'the other one never got through').toBeGreaterThan(0);
  expect(first, 'the lorry never got past').toBeGreaterThan(0);
  expect(second, 'the lorry did not wait').toBeLessThan(first);
  expect(early, 'it was over the middle while the other one was still coming').toBe(false);
  expect(traffic.crashes).toBe(0);
  expect(van.state).toBe(State.Still);
});

test.each([
  ['police', null],
  ['ambulance', null],
  ['engine', null],
  ['police', 'car'],
  ['ambulance', 'car'],
  ['engine', 'truck'],
] as const)('a %s with its siren on gets past a van at the kerb, with somebody coming the other way: %s', (key, against) => {
  const { game, line } = onStreet(3, 110);
  const { traffic, world } = game;
  const at = line.length / 2;
  const [x, z, dx, dz] = ride(line, 1, at, line.half - 0.03 - VAN.w / 2);
  const van = world.spawn(VAN, x, z, Math.atan2(dx, dz), 1, 1, 1, 0xffffff, State.Driven);
  world.abandon(van);
  van.idle = van.awaited = true;
  traffic.parked.push({ line, dir: 1, s: at, len: VAN.d, edge: line.half - 0.03 - VAN.w });
  const siren = wheel(game, key, line, 1, at - 26);
  const [gx, gz] = [siren.obj.x + siren.box.fx * 400, siren.obj.z + siren.box.fz * 400];
  siren.duty = { x: gx, z: gz, near: 5, there: false };
  const other = against ? wheel(game, against, line, -1, line.length - at - 24) : null;
  let past = 0;
  live(game, 22, (t) => {
    past = t;
    return siren.line !== line || siren.s > at + 10;
  }, ['traffic']);
  // The driver of the van is back after 22 s at most, but nobody with a siren has that much time.
  expect(past, 'it waits for the driver of the van').toBeLessThan(15);
  expect(van.state).toBe(State.Still);
  expect(Math.hypot(van.x - x, van.z - z), 'it has pushed the van').toBeLessThan(0.1);
  expect(traffic.crashes).toBe(0);
  if (other) expect(other.active).toBe(true);
});

test('with a van at the kerb a siren stays on its side until another one has come past', () => {
  const { game, line } = onStreet(3, 110);
  const { traffic, world } = game;
  const at = line.length / 2;
  const [x, z, dx, dz] = ride(line, 1, at, line.half - 0.03 - VAN.w / 2);
  const van = world.spawn(VAN, x, z, Math.atan2(dx, dz), 1, 1, 1, 0xffffff, State.Driven);
  world.abandon(van);
  van.idle = van.awaited = true;
  traffic.parked.push({ line, dir: 1, s: at, len: VAN.d, edge: line.half - 0.03 - VAN.w });
  const siren = wheel(game, 'police', line, 1, at - 20);
  const other = wheel(game, 'ambulance', line, -1, line.length - at - 16);
  siren.duty = { x: siren.obj.x + siren.box.fx * 400, z: siren.obj.z + siren.box.fz * 400, near: 5, there: false };
  other.duty = { x: other.obj.x + other.box.fx * 400, z: other.obj.z + other.box.fz * 400, near: 5, there: false };
  let least = Infinity;
  let met = 0;
  live(game, 22, () => {
    const both = siren.line === line && other.line === line && siren.turn < 0 && other.turn < 0;
    if (both && line.length - other.s - siren.s > 2 && siren.s < at - 2) {
      least = Math.min(least, siren.side);
      met++;
    }
    return siren.line !== line || siren.s > at + 10;
  }, ['traffic']);
  expect(met).toBeGreaterThan(20);
  expect(least, 'it goes to the middle in front of the other one').toBeGreaterThan(-0.5);
  expect(siren.line !== line || siren.s > at + 10, 'it gets past the van after that').toBe(true);
  expect(traffic.crashes).toBe(0);
});

test('a car with a caravan stays out until the caravan is past the van as well', () => {
  const { game, line } = onStreet(3, 110);
  const { traffic, world } = game;
  const at = line.length / 2;
  const [x, z, dx, dz] = ride(line, 1, at, line.half - 0.03 - VAN.w / 2);
  const van = world.spawn(VAN, x, z, Math.atan2(dx, dz), 1, 1, 1, 0xffffff, State.Driven);
  world.abandon(van);
  van.idle = van.awaited = true;
  traffic.parked.push({ line, dir: 1, s: at, len: VAN.d, edge: line.half - 0.03 - VAN.w });
  const c = wheel(game, 'car', line, 1, at - 24);
  traffic.hitch(c, PULLED.tourer!);
  const stands = new Box();
  Object.assign(stands, { x, z, fx: dx, fz: dz, hw: VAN.w / 2, hd: VAN.d / 2 });
  let [touched, beside] = [0, 0];
  live(game, 30, () => {
    if (!c.tow) return true;
    if (c.line === line && Math.abs((c.tow.box.x - x) * dx + (c.tow.box.z - z) * dz) < 2) beside++;
    touched = Math.max(touched, depth(stands, c.box), depth(stands, c.tow.box));
    return c.line !== line || c.s > at + 16;
  }, ['traffic']);
  expect(c.tow, 'the caravan is gone').not.toBeNull();
  expect(c.line !== line || c.s > at + 16, 'it never got past').toBe(true);
  expect(beside, 'it was never beside the van, so this shows nothing').toBeGreaterThan(10);
  expect(touched).toBeLessThan(0.02);
  expect(Math.hypot(van.x - x, van.z - z), 'it has pushed the van').toBeLessThan(0.1);
});

test('a van whose driver has run away does not block the road, even with its lamps off', () => {
  const { game, line } = onStreet(3, 110);
  const { people, deliveries, world } = game;
  const at = line.length / 2;
  const c = wheel(game, 'postvan', line, 1, at);
  c.v = 0;
  const [x, z] = ride(line, 1, at, line.half + 0.38);
  const [nx, nz] = ride(line, 1, at, line.half + 3);
  const r = new Round(c, c.obj, 'parcels', 3, 8, true);
  const l = Math.hypot(nx - x, nz - z);
  r.door = { house: { chunk: {}, state: State.Still }, side: 1, s: at, x: nx, z: nz, nx: (x - nx) / l, nz: (z - nz) / l, sells: null, steps: true } as unknown as Door;
  Object.assign(r, { phase: 'stop', line, x, z });
  // It has stopped in the lane, so that nobody gets past it.
  Object.assign(c, { stop: at, berth: 0, pull: 0 });
  deliveries.rounds.push(r);
  const env = { x: game.hole.x, z: game.hole.z, r: 0.1, time: 0, range: 200, tick: 5000, railClosed: () => false };
  const behind = wheel(game, 'car', line, 1, at - 26);
  behind.v = 0;
  behind.top = 0;
  live(game, 6, () => {
    deliveries.update(1 / 60, env);
    return r.phase === 'go';
  });
  expect(r.phase).toBe('go');
  expect(c.obj.awaited).toBe(true);
  (people as unknown as { scare(w: Walker): void }).scare(r.who!);
  behind.top = 8;
  let t = 0;
  live(game, 60, (s) => {
    deliveries.update(1 / 60, env);
    // The way the lamps of everything that is parked are kept dark.
    c.obj.idle = true;
    t = s;
    return behind.line !== line || behind.s > at + 8;
  });
  expect(deliveries.rounds).not.toContain(r);
  expect(world.strays.includes(c.obj) || c.obj.state !== State.Still).toBe(true);
  expect(t, 'the one behind it waits for nobody').toBeLessThan(55);
});

test('whoever stops at the kerb lets the cyclist beside it ride on first', () => {
  type Enter = (kind: object, line: Line, dir: number, s: number, off: number, top: number, from: number, env: object) => Cycle | null;
  const wrong: string[] = [];
  for (const key of ['delivery', 'postvan'] as const) {
    for (const by of [-3, -2, -1, 0, 1]) {
      const { game, line } = onStreet(3, 110);
      const { cycles, traffic } = game;
      // The hole is far away from the cyclist, or they would turn round.
      const env = { x: 1e6, z: 1e6, r: 0.1, time: game.time, range: 1e7, tick: 1000, railClosed: () => false };
      cycles.target = 0;
      const enter = (cycles as unknown as { enter: Enter }).enter.bind(cycles);
      const one = enter({ key: 'cycle', tints: [0xffffff] }, line, 1, 34 + by, line.half - 0.42, 4.6, 0, env)!;
      const { born } = one;
      // The way the game tells the traffic about everybody else.
      traffic.guests.push(one);
      const c = wheel(game, key, line, 1, 34);
      Object.assign(c, { v: 5, stop: 34 + 18, berth: line.half - 0.03 - c.wide / 2 - laneAt(line, c.lane) });
      live(game, 12, () => cycles.update(1 / 30, env), ['traffic']);
      const what = `${key}, the cyclist ${by} m further on`;
      if (!one.active || one.born !== born) wrong.push(`${what}: thrown off`);
      else if (one.line === line && one.s < 34 + 18) wrong.push(`${what}: did not get past`);
      if (Math.abs(c.s - c.stop) > 0.5) wrong.push(`${what}: stands ${(c.s - c.stop).toFixed(1)} m from its place`);
      // Whoever has waited for them has a hand less of the way left to the side. The others hear of it, see `Deliveries.stand`.
      if (Math.abs(c.pull - c.berth) > 0.25) wrong.push(`${what}: stands ${(c.berth - c.pull).toFixed(2)} m from the kerb`);
      if (traffic.crashes > 0) wrong.push(`${what}: a crash`);
    }
  }
  expect(wrong).toEqual([]);
});
