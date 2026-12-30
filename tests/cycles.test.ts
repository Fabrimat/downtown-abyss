/**
 * Cyclists share the roads with everybody else: they are not inside cars, they do not jump, they get on, and
 * where they have a path they use it. SEEDS=1,2 picks cities, SECONDS makes it longer, TELL=1 prints the numbers.
 */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Box, cover, depth } from '../src/sim/boxes';
import type { Cycle } from '../src/sim/cycles';
import { Game } from '../src/sim/game';
import { pathAt } from '../src/sim/plan/bays';
import { laneFor } from '../src/sim/plan/profile';
import { locate } from '../src/sim/plan/shape';
import { ride } from '../src/sim/plan/streets';
import { State, type Obj } from '../src/sim/world';
import { driver, herds, massFor, onStreet } from './places';

const DT = 1 / 30;
const SEEDS = (process.env['SEEDS'] ?? '1,2,3').split(',').map(Number);
const SECONDS = Number(process.env['SECONDS'] ?? 100);
const TELL = Number(process.env['TELL'] ?? 0);

function start(seed: number, x?: number, z?: number, r = 0.85): Game {
  const game = new Game({ seed, x, z, mass: massFor(r), mode: 'sated' });
  game.range = 110;
  game.prepare();
  return game;
}

function step(game: Game, r = 0.85, ix = 0, iz = 0): void {
  game.hunger = 90;
  game.attention = 0;
  game.mass = massFor(r);
  game.update(DT, ix, iz);
  if (game.choice) game.decline();
}

const deep = (a: Obj, b: Obj): number => depth(cover(a, new Box()), cover(b, new Box()));

test('a cyclist rides on beside a car that only brushes their elbow, and is thrown off by one that gets further in or comes across', () => {
  const { game, line } = onStreet(7);
  const { traffic } = game;
  const c = driver(game, 'car', line, 1, line.length / 2);
  c.v = 6;
  const { box } = c;
  // Their middle beside that of the car, with so many metres of the two inside each other.
  const hit = (inside: number, across: boolean): boolean => {
    const b = new Box();
    Object.assign(b, { hw: 0.31, hd: 0.9, fx: across ? box.fz : box.fx, fz: across ? -box.fx : box.fz });
    const by = box.hw + (across ? b.hd : b.hw) - inside;
    b.x = box.x + box.fz * by;
    b.z = box.z - box.fx * by;
    expect(depth(b, box)).toBeCloseTo(inside, 5);
    return traffic.bump(b, () => true, 0.12, 0, 0, 1.6) !== null;
  };
  expect(hit(0.18, false)).toBe(false);
  expect(hit(0.26, false)).toBe(true);
  expect(hit(0.18, true)).toBe(true);
});

describe.each(SEEDS)('city %i', (seed) => {
  // In town, and out in the country.
  test.each(['town', 'country'] as const)('cyclists get on with everybody in the %s', { timeout: 120_000 }, (where) => {
    const at = where === 'country' ? herds(seed) : null;
    const game = start(seed, at?.x, at?.z);
    const last = new Map<Cycle, { born: number; x: number; z: number }>();
    const stands = new Map<Cycle, number>();
    const touching = new Map<string, number>();
    let looks = 0;
    let metres = 0;
    let most = 0;
    let longest = 0;
    let longestAt = '';
    let onPath = 0;
    let withPath = 0;
    let worst = 0;
    let fell = 0;
    let left = 0;
    let parked = 0;
    const told: string[] = [];
    const release = game.cycles.release.bind(game.cycles);
    game.cycles.release = (c, vx, vz) => {
      // In front of the hole they may, that is another test.
      // And whoever has waited for too long, in a street that the hole blocks, gets off and leaves on foot.
      if (c.stuck > 13.9) left++;
      else if (Math.hypot(c.obj.x - game.hole.x, c.obj.z - game.hole.z) > 12) fell++;
      if (TELL > 1) told.push(`off${c.obj.arch.key} v ${c.v.toFixed(1)} turn ${c.turn.toFixed(1)} stuck ${c.stuck.toFixed(0)} faced ${c.faced.toFixed(1)} from the hole ${Math.hypot(c.obj.x - game.hole.x, c.obj.z - game.hole.z).toFixed(1)} ${c.line.kind}`);
      release(c, vx, vz);
    };
    for (let t = 0; t < SECONDS; t += DT) {
      step(game);
      most = Math.max(most, game.cycles.count);
      for (const c of game.cycles.list) {
        if (!c.active) {
          last.delete(c);
          continue;
        }
        const { obj: o } = c;
        looks++;
        metres += c.v * DT;
        const was = last.get(c);
        if (was?.born === c.born) {
          const jump = Math.hypot(o.x - was.x, o.z - was.z);
          if (jump > worst) {
            worst = jump;
            if (jump > 0.6) told.push(`${t.toFixed(1)} jump ${jump.toFixed(2)} turn ${c.turn.toFixed(1)}/${c.turnLen.toFixed(1)} s ${c.s.toFixed(1)} off ${c.off.toFixed(2)} v ${c.v.toFixed(1)} ${c.line.kind} ${c.line.profile}`);
          }
        }
        last.set(c, { born: c.born, x: o.x, z: o.z });
        const still = c.v < 0.1 && was?.born === c.born ? (stands.get(c) ?? 0) + DT : 0;
        stands.set(c, still);
        if (still > longest) {
          longest = still;
          longestAt = `${t.toFixed(0)} s ${o.x.toFixed(1)},${o.z.toFixed(1)} s ${c.s.toFixed(1)}/${c.line.length.toFixed(0)} turn ${c.turn.toFixed(1)}/${c.turnLen.toFixed(1)} waited ${c.waited.toFixed(0)} stuck ${c.stuck.toFixed(0)} pass ${c.pass} ${c.line.kind} ${c.line.profile}`;
        }
        const path = laneFor(c.line, 'cycle');
        // In the box at a light they stand side by side.
        if (path && c.turn < 0 && c.dodging <= 0 && c.slot < 0) {
          withPath++;
          const [d, s, side] = locate(c.line.pts, o.x, o.z);
          if (Math.abs(d - pathAt(c.line, side, s, game.world.cutter.bays(c.line))) < path.wide / 2) onPath++;
        }
        for (const k of game.traffic.cars) {
          if (!k.active || Math.hypot(k.obj.x - o.x, k.obj.z - o.z) > 8) continue;
          const d = deep(o, k.obj);
          if (d < 0.1) continue;
          const key = `${k.obj.arch.key} turn ${k.turn >= 0} with ${o.arch.key} turn ${c.turn >= 0} on ${c.line.kind} ${c.line.profile} same way ${k.line === c.line && k.dir === c.dir}`;
          touching.set(key, Math.max(touching.get(key) ?? 0, d));
        }
        if (Math.round(t / DT) % 15 === 0) for (const p of game.world.chunkAt(o.x, o.z)?.objs ?? []) if (p && p.arch.cat === 'vehicles' && p.state === State.Still && deep(o, p) > 0.1) parked++;
      }
      for (const p of game.traffic.saddles.riders) expect(p.carrier?.state).toBe(State.Driven);
    }
    const pace = metres / (looks * DT);
    if (TELL) console.log(`CYCLES ${seed} ${where}: ${(looks / (SECONDS / DT)).toFixed(1)} on the road, ${pace.toFixed(1)} m/s, longest stand ${longest.toFixed(0)} s (${longestAt}), worst step ${worst.toFixed(2)}, on their path ${onPath} of ${withPath}, fell ${fell}, got off ${left}, in parked ${parked}, touching ${JSON.stringify([...touching].map(([k, d]) => `${k}: ${d.toFixed(2)}`))}${TELL > 1 ? told.join('\n') : ''}`);
    expect(most).toBeGreaterThan(2);
    expect(pace).toBeGreaterThan(1.5);
    // Two rounds of the lights, 25.8 s each: whoever turns left may miss one green behind those who come towards them, and is the first at the next.
    expect(longest, longestAt).toBeLessThan(52);
    // The fastest go 12 m/s down a hill.
    expect(worst).toBeLessThan(0.6);
    expect(onPath).toBeGreaterThanOrEqual(withPath * 0.9);
    expect([...touching.values()].filter((d) => d > 0.35)).toEqual([]);
    expect(fell).toBeLessThan(4);
    expect(left).toBeLessThan(10);
    expect(parked).toBe(0);
  });
});

test('whoever comes to the hole stops, falls or runs, and rider and bicycle can be eaten apart', { timeout: 60_000 }, () => {
  const game = start(2, undefined, undefined, 3);
  let off = 0;
  const seen = new Set<Obj>();
  for (let t = 0; t < 60; t += DT) {
    const on = game.cycles.list.filter((c) => c.active);
    // Along a road, so that somebody meets it.
    step(game, 3, Math.sin(t / 6), Math.cos(t / 6));
    for (const c of on) if (!c.active && c.obj.state !== State.Driven && !seen.has(c.obj)) {
      seen.add(c.obj);
      off++;
    }
    for (const c of game.cycles.list) if (c.active) expect(game.traffic.saddles.driven(c.obj)).toBe(true);
  }
  if (TELL) console.log('off', off, 'eaten', JSON.stringify(game.counts));
  expect(off).toBeGreaterThan(0);
  expect(ARCH.cycle.need).toBeGreaterThan(ARCH.person.need);
});

test('whoever finds every other road blocked turns back after a while', { timeout: 60_000 }, () => {
  for (let seed = 1; seed < 20; seed++) {
    const game = start(seed);
    const { cutter } = game.world;
    const c = game.cycles.list.find((k) => {
      const j = cutter.junction(k.ahead);
      return k.active && k.turn < 0 && !j.through && !j.rail && j.arms.length > 2 && k.line.length - k.s > 25;
    });
    if (!c) continue;
    const { line, dir } = c;
    for (const o of game.traffic.cars) {
      if (!o.active) continue;
      game.world.destroy(o.obj);
      game.traffic.release(o);
    }
    // Nor does anybody else come: whoever gets stuck in the junction in front of a bus would keep it from turning. The game sets this number in every step.
    Object.defineProperty(game.traffic, 'target', { get: () => 0, set: () => undefined });
    // A bus lies across every other road.
    const buses: { bus: Obj; x: number; z: number }[] = [];
    for (const a of cutter.junction(c.ahead).arms) {
      if (a.line === line && a.start === dir < 0) continue;
      const to = a.start ? 1 : -1;
      const [x, z, dx, dz] = ride(a.line, to, game.traffic.clear(a.line, to, false) + 2.5, 0);
      const bus = game.world.spawn(ARCH.bus, x, z, Math.atan2(dx, dz) + Math.PI / 2, 1, 1, 1, 0xffffff, State.Still);
      game.world.strays.push(bus);
      buses.push({ bus, x, z });
    }
    let back = -1;
    for (let t = 0; t < 130 && back < 0 && c.active; t += DT) {
      // Nobody gets them out of the way.
      for (const { bus, x, z } of buses) [bus.x, bus.z] = [x, z];
      step(game);
      if (c.turn >= 0) expect(c.next, 'it went in without a way out').toBe(line);
      if (c.line === line && c.dir === -dir) back = t;
      if (TELL > 1 && Math.floor(t / 4) > Math.floor((t - DT) / 4)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const q = game.cycles as any;
        const n = c.ahead;
        console.log('=turn', t.toFixed(0), JSON.stringify({ v: c.v, left: c.line.length - q.clear(c.line, c.dir, true) - c.s, turn: c.turn, slot: c.slot, pass: c.pass, ready: c.ready, barred: c.barred, waited: c.waited, turns: c.turns, host: !!c.host, back: c.next === line, tram: q.derailed(c, n), stopped: q.stopped(c), blocked: q.blocked(c), inside: game.traffic.inside(n, c.path, 0.6, 1.2), stuck: c.stuck, signal: cutter.junction(n).signal, at: [c.box.x, c.box.z, n.x, n.z] }));
      }
    }
    if (TELL) console.log('city', seed, 'back after', back, 'active', c.active, 'turns', c.turns);
    expect(back).toBeGreaterThan(20);
    return;
  }
  throw new Error('no cyclist in front of a junction');
});

test('a bicycle that lies on the road is never pulled into a car', () => {
  const game = start(1);
  const { traffic } = game;
  const [c, other] = traffic.cars.filter((k) => k.active && k.turn < 0);
  if (!c || !other) throw new Error('no cars');
  const { yaw } = c;
  const [x, z] = [-Math.cos(yaw), Math.sin(yaw)];
  const by = c.wide / 2 + 0.7;
  const bike = game.world.spawn(ARCH.cycle, c.obj.x + x * by, c.obj.z + z * by, yaw, 1, 1, 1, 0xffffff, State.Still);
  game.world.strays.push(bike);
  step(game);
  const { box } = (traffic as unknown as { things: { obj: Obj; box: Box }[] }).things.find((k) => k.obj === bike)!;
  const pulls: number[] = [];
  traffic.shove = (o, vx, vz) => void (o === bike && pulls.push(vx * x + vz * z));
  // One car close to the left of it, and all others far away.
  const put = (o: Box, at: number): void => void Object.assign(o, { x: box.x + x * at, z: box.z + z * at, fx: box.fx, fz: box.fz });
  for (const k of traffic.cars) if (k.active) put(k.box, 50);
  put(c.box, -by);
  expect(traffic.clearAway(box, yaw, -1)).toBe(true);
  expect(pulls).toHaveLength(1);
  expect(pulls[0], 'away from the car').toBeGreaterThan(1);
  // Between two cars it stays where it is.
  put(other.box, other.wide / 2 + 0.7);
  expect(traffic.clearAway(box, yaw, -1)).toBe(false);
  expect(traffic.clearAway(box, yaw, 1)).toBe(false);
  expect(pulls).toHaveLength(1);
});
