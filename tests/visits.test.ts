/** Cars turn in at the yards beside the road, stand there for a while and come out again. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Box, cover, depth } from '../src/sim/boxes';
import type { Game } from '../src/sim/game';
import { laneAt, ride } from '../src/sim/plan/streets';
import { NOWHERE, type Visit } from '../src/sim/visits';
import type { Car } from '../src/sim/traffic';
import { State } from '../src/sim/world';
import type { Walker } from '../src/sim/people';
import type { Gate, Way } from '../src/sim/ways';
import type { Pose } from '../src/sim/steering';
import { DT, driver, empty } from './places';
import { beside, watch } from './watch';
import { nameOf, yardsOf, type Ground } from './yards';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 5];
const SECONDS = Number(process.env['SECONDS'] ?? 240);
const TELL = process.env['TELL'] === '1';

describe('one car', () => {
  // The first yard of its kind with room for a car to come along the road.
  const grounds = [1, 2, 5].flatMap((s) => yardsOf(s)).filter((g) => g.yard.stands[0]?.kind !== 'dock');

  /** Somebody who comes along the road and turns in here, and the game around them. The hole is far away and does nothing. */
  function guest(use: string): { game: Game; g: Ground; car: Car; v: Visit; step: (dt?: number) => void } {
    for (const g of grounds) {
      if (g.block.use !== use) continue;
      const { yard } = g;
      const way = g.drives.find((d) => d.way !== 'out')!;
      const { line } = way;
      const at = way.side > 0 ? way.s : line.length - way.s;
      if (at < 24.5) continue;
      const game = empty({ seed: g.seed, x: yard.x + 60, z: yard.z });
      game.world.stream(yard.x, yard.z, 120, Infinity);
      const env = { x: 1e6, z: 1e6, r: 0.1, time: 0, range: 1e7, tick: 1, railClosed: () => false };
      const own = game.world.cutter.lines(yard.x, yard.z).concat(line).find((l) => l.id === line.id)!;
      const car = driver(game, 'car', own, way.side, at - 23);
      game.traffic.people = game.people;
      const step = (dt = DT): void => {
        env.tick++;
        env.time += dt;
        game.traffic.target = 0;
        game.people.target = 0;
        game.traffic.update(dt, env);
        game.people.update(dt, env);
      };
      (game as unknown as { near: typeof env }).near = env;
      for (let k = 0; k < 60 && !car.visit; k++) game.traffic.visits.scout(car, env);
      if (!car.visit) continue;
      return { game, g, car, v: car.visit, step };
    }
    throw new Error(`no ${use}`);
  }
  const until = (step: () => void, done: () => boolean, seconds: number): boolean => {
    for (let t = 0; t < seconds; t += DT) {
      if (done()) return true;
      step();
    }
    return done();
  };

  test('at a pump somebody gets out, fills up and gets in again', () => {
    const { game, car, v, step } = guest('petrol');
    const { riders } = car.obj;
    expect(until(step, () => v.phase === 'stay', 40)).toBe(true);
    step();
    const [w] = game.people.list.filter((q) => q.active);
    expect(w?.mode).toBe('busy');
    expect(car.obj.riders).toBe(riders - 1);
    const s = v.stand!;
    expect(s.kind).toBe('pump');
    // Between the car and the pump, and in neither of them.
    expect(Math.hypot(w!.obj.x - s.need!.x, w!.obj.z - s.need!.z)).toBeLessThan(2);
    expect(game.world.solids.hit(w!.obj.x, w!.obj.z, 0.2)).toBe(null);
    expect(until(step, () => v.phase === 'go', 60)).toBe(true);
    expect(w!.active).toBe(false);
    expect(car.obj.riders).toBe(riders);
    expect(until(step, () => car.visit === null, 60)).toBe(true);
    expect(car.active).toBe(true);
    expect(car.line).toBe(v.out.line);
  });

  test.each(['petrol', 'supermarket'])('the engine is off and the driver is out while a car stands in its place, %s', (use) => {
    const { game, car, v, step } = guest(use);
    const { obj } = car;
    obj.riders = 2;
    // What is drawn last has to be what is true, or the lamps would stay as they were.
    let drawn = '';
    const say = (): string => `${obj.riders} in it, ${obj.idle ? 'off' : 'on'}`;
    const { stage } = game.world;
    const { moved } = stage;
    stage.moved = (o) => {
      if (o === obj) drawn = say();
      moved.call(stage, o);
    };
    const phases = new Set<string>();
    const wrong = new Set<string>();
    until(
      () => {
        step();
        phases.add(v.phase);
        // Whoever has filled it up may sit in it and wait until the way out is free.
        const out = v.phase === 'stay' && (use === 'supermarket' || v.driver !== null);
        // At a pump the one beside the driver stays where they are.
        if (out ? obj.riders !== (use === 'petrol' ? 1 : 0) || !obj.idle : obj.riders < 1) wrong.add(`${v.phase}: ${say()}`);
        if (v.moving && obj.idle) wrong.add(`${v.phase}: ${say()}`);
        if (drawn !== '' && drawn !== say()) wrong.add(`${v.phase}: ${say()}, but drawn ${drawn}`);
      },
      () => car.visit === null,
      200,
    );
    expect([...phases]).toEqual(['come', 'in', 'stay', 'go']);
    expect([...wrong]).toEqual([]);
    expect(car.active).toBe(true);
    expect(say()).toBe('2 in it, on');
    stage.moved = moved;
  });

  test('behind a queue on the road a car waits at the edge, however long that takes', () => {
    const { game, car, v, step } = guest('supermarket');
    // Across the pavement, where it does not go back to looking any more.
    expect(until(step, () => v.phase === 'go' && v.off && v.road.gone > v.way!.brink + v.gateOut.walk - 1, 150)).toBe(true);
    // It has begun to drive out, and now a bus comes to stand right in front of it.
    const bus = driver(game, 'bus', v.out.line, v.out.side, (v.out.side > 0 ? v.out.s : v.out.line.length - v.out.s) + 2);
    // Somebody on the pavement keeps it waiting as well, for longer than its patience lasts.
    const traffic = game.traffic as unknown as { yieldTo(c: Car, ...how: number[]): number };
    const { yieldTo } = traffic;
    traffic.yieldTo = (c, ...how) => (c === car ? ((c.held += DT), 0) : yieldTo.call(traffic, c, ...how));
    let waited = 0;
    for (let t = 0; t < 40; t += DT) {
      bus.crash = 1;
      step();
      if (car.foe === bus && car.v < 0.05) waited += DT;
      expect(v.off).toBe(true);
      expect(depth(car.box, bus.box)).toBeLessThan(0.02);
    }
    expect(waited).toBeGreaterThan(30);
    expect(car.active).toBe(true);
    traffic.yieldTo = yieldTo;
    bus.crash = 0;
    expect(until(step, () => car.visit === null, 60)).toBe(true);
    expect(car.active).toBe(true);
  });

  /** Somebody who stands there and does not go away by themselves. */
  function somebody(game: Game, x: number, z: number): Walker {
    const p = game.people as unknown as { slot(): Walker; create(w: Walker, key: string, x: number, z: number): void };
    const w = p.slot();
    p.create(w, 'person', x, z);
    Object.assign(w, { mode: 'busy', timer: Infinity, v: 0 });
    return w;
  }
  const leaves = (game: Game, w: Walker): void => {
    game.people.release(w);
    game.world.destroy(w.obj);
  };
  /** Middle of the pavement in a way in or out. */
  const middle = (g: Gate): [number, number] => [g.x + g.nx * (g.walk / 2), g.z + g.nz * (g.walk / 2)];

  test('nobody turns in across the pavement while somebody walks there', () => {
    const { game, v, step } = guest('supermarket');
    const g = v.gateIn;
    const [x, z] = middle(g);
    // To and fro in front of the car, never further than two steps from the middle.
    const w = somebody(game, x, z);
    for (let t = 0; t < 40 && v.car.visit === v && v.waits < 4; t += DT) {
      const u = Math.sin(t * 1.2) * 1.5;
      [w.obj.x, w.obj.z] = [x + g.ux * u, z + g.uz * u];
      step();
      expect(v.inside).toBe(false);
    }
    expect(v.waits).toBeGreaterThan(3.9);
    leaves(game, w);
    expect(until(step, () => v.inside, 5)).toBe(true);
  });

  test('nobody comes out across the pavement while somebody walks there', () => {
    const { game, v, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'go', 150)).toBe(true);
    const g = v.gateOut;
    const [x, z] = middle(g);
    const w = somebody(game, x, z);
    for (let t = 0; t < 40 && v.waits < 8; t += DT) {
      const u = Math.sin(t * 1.2) * 1.5;
      [w.obj.x, w.obj.z] = [x + g.ux * u, z + g.uz * u];
      step();
      expect(v.off).toBe(false);
    }
    expect(v.waits).toBeGreaterThan(7.9);
    leaves(game, w);
    expect(until(step, () => v.car.visit === null, 30)).toBe(true);
  });

  test('beside a full pavement a car gets in and out again, and hits nobody', { timeout: 120_000 }, () => {
    const { game, car, v, step } = guest('supermarket');
    game.world.hidden = () => false;
    let hits = 0;
    game.people.onKnock = () => hits++;
    const REACH = 14;
    // Somebody every four metres, in both directions, and new ones as soon as they are past.
    const send = (w: Walker, g: Gate, from: number, dir: number): void => {
      const at = (u: number): [number, number] => [g.x + g.ux * u + g.nx * (g.walk / 2 + dir * 0.5), g.z + g.uz * u + g.nz * (g.walk / 2 + dir * 0.5)];
      [w.obj.x, w.obj.z] = at(from);
      const [tx, tz] = at(dir * (REACH + 8));
      Object.assign(w, { mode: 'walk', line: v.into.line, side: v.into.side, dir, over: null, tx, tz, yaw: Math.atan2(g.ux * dir, g.uz * dir), speed: 1.4, v: 1.4, mind: 1e6, bend: 0, tries: 0, looking: 0 });
      w.via.length = 0;
    };
    const crowd = [1, -1].flatMap((dir) => Array.from({ length: 7 }, (_, k) => ({ dir, w: somebody(game, 0, 0), k })));
    let gate = v.gateIn;
    for (const { dir, w, k } of crowd) send(w, gate, -REACH + k * 4, dir);
    const busy = (): void => {
      step();
      const g = v.phase === 'come' || v.phase === 'in' ? v.gateIn : v.gateOut;
      const other = g !== gate;
      gate = g;
      for (const { dir, w, k } of crowd) {
        const u = (w.obj.x - g.x) * g.ux + (w.obj.z - g.z) * g.uz;
        if (other || Math.abs(u) > REACH + 1 || !w.active) send(w, g, other ? -REACH + k * 4 : -dir * REACH, dir);
      }
    };
    let kerb = 0;
    expect(until(() => (busy(), (kerb = v.inside ? kerb : v.waits)), () => v.inside || car.visit !== v, 40)).toBe(true);
    expect(v.inside, 'it turned in').toBe(true);
    expect(until(busy, () => v.phase === 'stay', 40), 'it got to its place').toBe(true);
    expect(until(busy, () => v.phase === 'go', 150)).toBe(true);
    // From its place to the road, with the wait at the edge.
    let took = 0;
    let edge = 0;
    expect(until(() => (busy(), (took += DT), (edge = v.off ? edge : v.waits)), () => car.visit === null, 60), 'it came out').toBe(true);
    if (TELL) console.log(`=full pavement: waited ${kerb.toFixed(1)} s to get in and ${edge.toFixed(1)} s to get out, ${took.toFixed(1)} s from its place to the road`);
    expect(took).toBeLessThan(45);
    expect(car.active).toBe(true);
    expect(hits).toBe(0);
  });

  /** On the path beside the lane, or at the kerb where there is none, so many metres before the middle of a way in. */
  function cyclist(game: Game, g: Gate, u: number, pace: number): (dt: number) => number {
    const o = game.world.spawn(ARCH.cycle, 0, 0, 0, 1, 1, 1, 0, State.Driven);
    const rider = { obj: o, vx: g.ux * pace, vz: g.uz * pace };
    game.traffic.guests.push(rider);
    const off = -Math.min(0.9, g.lane / 2);
    let at = -u;
    const move = (dt: number): number => {
      at += pace * dt;
      [o.x, o.z] = [g.x + g.ux * at + g.nx * off, g.z + g.uz * at + g.nz * off];
      return at;
    };
    move(0);
    return move;
  }

  test('nobody turns in across the way of a cyclist', () => {
    const { v, game, step } = guest('supermarket');
    const g = v.gateIn;
    const along = v.into.side;
    expect(until(step, () => v.at - v.car.s < 2 || v.car.visit !== v, 60)).toBe(true);
    expect(v.car.visit).toBe(v);
    const move = cyclist(game, g, along * 14, along * 4.5);
    let at = -along * 14;
    for (let t = 0; t < 8 && at * along < 2; t += DT) {
      at = move(DT);
      step();
      expect(v.inside).toBe(false);
    }
    expect(at * along).toBeGreaterThan(1.9);
    expect(v.car.visit).toBe(v);
    for (let t = 0; t < 6 && !v.inside; t += DT) {
      move(DT);
      step();
    }
    expect(v.inside).toBe(true);
  });

  test('a cyclist who waits beside the way out keeps nobody in the yard', () => {
    const { v, car, game, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'go', 150)).toBe(true);
    // The last one of a queue at a red light: close, but not in the way.
    cyclist(game, v.gateOut, v.out.side * 2.8, 0);
    const bike = cover(game.traffic.guests[game.traffic.guests.length - 1]!.obj, new Box());
    let most = 0;
    expect(until(() => (step(), (most = Math.max(most, depth(car.box, bike)))), () => car.visit === null, 40)).toBe(true);
    expect(most).toBe(0);
  });

  test('whoever comes to a queue at a way out stops in front of it and leaves it clear', () => {
    const { game, v, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'go', 150)).toBe(true);
    const { line, side, s } = v.out;
    const at = side > 0 ? s : line.length - s;
    // Somebody stands right behind it, and another one comes along long before anybody would let the car in.
    driver(game, 'car', line, side, at + 5).crash = 1e3;
    expect(until(step, () => v.waits > 0, 30)).toBe(true);
    const next = driver(game, 'car', line, side, at - 18);
    expect(until(step, () => next.v < 0.05, 8)).toBe(true);
    for (let t = 0; t < 60; t += DT) step();
    expect(next.s + next.len / 2).toBeLessThan(at - 6);
    expect(next.s + next.len / 2).toBeGreaterThan(at - 9);
    expect(v.off).toBe(false);
  });

  test('nobody comes out in front of a cyclist, however long they have waited', () => {
    const { v, game, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'go', 150)).toBe(true);
    cyclist(game, v.gateOut, 0, 0);
    for (let t = 0; t < 60 && v.waits < 12; t += DT) {
      step();
      expect(v.off).toBe(false);
    }
    expect(v.waits).toBeGreaterThan(11.9);
  });

  test.each([0, 1.2])('whoever was held up %d m behind the edge looks again before coming out', (behind) => {
    const { car, v, game, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'go' && v.off, 150)).toBe(true);
    expect(until(step, () => v.road.gone > v.way!.brink + behind - 0.1, 10)).toBe(true);
    // Somebody on the pavement stops it there, and meanwhile a cyclist comes.
    const traffic = game.traffic as unknown as { yieldTo(c: Car, ...how: number[]): number };
    const { yieldTo } = traffic;
    traffic.yieldTo = (c, ...how) => (c === car ? 0 : yieldTo.call(traffic, c, ...how));
    expect(until(step, () => car.v < 0.05, 3)).toBe(true);
    cyclist(game, v.gateOut, 0, 0);
    traffic.yieldTo = yieldTo;
    const [x, z] = [car.obj.x, car.obj.z];
    for (let t = 0; t < 5; t += DT) {
      step();
      expect(v.off).toBe(false);
    }
    // Up to the edge it may still roll.
    expect(Math.hypot(car.obj.x - x, car.obj.z - z)).toBeLessThan(0.7);
  });

  test('no new car appears in front of one that comes out', () => {
    const { game, car, v, step } = guest('supermarket');
    const { line, side, s } = v.out;
    const traffic = game.traffic as unknown as { vacant(x: number, z: number, dx: number, dz: number, len: number, wide: number, l: typeof line): boolean };
    const at = side > 0 ? s : line.length - s;
    /** May a van appear anywhere on the first metres of its way along the road? */
    const free = (): boolean => [-4, 0, 4, 8].some((by) => traffic.vacant(...ride(line, side, at + by, laneAt(line, line.lanes - 1)), 5.2, 2.1, line));
    expect(until(step, () => v.phase === 'go' && v.off, 150)).toBe(true);
    let looks = 0;
    for (let t = 0; t < 30 && car.visit === v; t += DT) {
      expect(free(), `${(v.road.gone - v.way!.brink).toFixed(1)} m behind the edge`).toBe(false);
      looks++;
      step();
    }
    expect(looks).toBeGreaterThan(30);
    expect(car.visit).toBe(null);
  });

  test('nobody comes out into the traffic', () => {
    const { game, v, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'go', 150)).toBe(true);
    const { line, side, s } = v.out;
    const at = side > 0 ? s : line.length - s;
    // First somebody stands there, and then somebody comes along.
    const stands = driver(game, 'car', line, side, at + 2);
    for (let t = 0; t < 40 && v.waits < 6; t += DT) {
      stands.crash = 1;
      step();
      expect(v.off).toBe(false);
    }
    expect(v.waits).toBeGreaterThan(5.9);
    game.traffic.release(stands);
    game.world.destroy(stands.obj);
    const comes = driver(game, 'car', line, side, at - 16);
    comes.v = 9;
    let passed = false;
    for (let t = 0; t < 6 && !passed; t += DT) {
      step();
      passed = comes.line !== line || comes.s > at;
      if (!passed) expect(v.off).toBe(false);
    }
    expect(passed).toBe(true);
    expect(until(step, () => v.car.visit === null, 30)).toBe(true);
  });

  test('whoever fills up does not vanish without the car', () => {
    const { game, car, v, step } = guest('petrol');
    expect(until(step, () => v.driver !== null, 40)).toBe(true);
    const w = v.driver!;
    const env = (game as unknown as { near: { x: number; z: number; range: number } }).near;
    const { world } = game;
    world.hidden = () => true;
    // People are taken away sooner than cars that stand with their nose to the hole.
    env.range = 100;
    const go = (d: number): void => {
      [env.x, env.z] = [w.obj.x + car.box.fx * d, w.obj.z + car.box.fz * d];
      step();
    };
    go(126);
    expect(car.active).toBe(true);
    expect([w.active, v.driver]).toEqual([true, w]);
    // Too far for the car as well: then both of them go.
    go(160);
    expect(car.active).toBe(false);
    for (let k = 0; k < 5; k++) step();
    expect(w.active).toBe(false);
  });

  test('passengers are still there when the driver has run away', () => {
    const { game, car, v, step } = guest('petrol');
    const { obj } = car;
    obj.riders = 3;
    expect(until(step, () => v.driver !== null, 40)).toBe(true);
    v.driver!.mode = 'flee';
    expect(until(step, () => !car.active, 5)).toBe(true);
    expect(obj.state).toBe(State.Still);
    expect(obj.riders).toBe(2);
    expect(game.people.list.filter((q) => q.active)).toHaveLength(1);
  });

  test('there is one search for a way in each step, and none for a way that is known', () => {
    const { car, v, step } = guest('supermarket');
    let searches = 0;
    let most = 0;
    for (const name of ['enter', 'leave'] as const) {
      const old = v.pilot[name] as (...a: unknown[]) => Way | null;
      (v.pilot as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => (searches++, old.apply(v.pilot, a));
    }
    const each = (): void => {
      const before = searches;
      step();
      most = Math.max(most, searches - before);
    };
    expect(until(each, () => v.phase === 'stay', 60)).toBe(true);
    expect(searches).toBeGreaterThan(0);
    expect(most).toBe(1);
    // The way out was looked for before it turned in.
    searches = 0;
    expect(until(each, () => car.visit === null, 150)).toBe(true);
    expect(searches).toBe(0);
  });

  test('two cars that look for a way at once do it one after the other', () => {
    const { game, v } = guest('supermarket');
    const visits = game.traffic.visits as unknown as { env: { tick: number }; recall(v: Visit, kind: null, from: Pose, search: () => null): null | undefined };
    let searches = 0;
    const ask = (): null | undefined => visits.recall(v, null, v.car.box, () => (searches++, null));
    visits.env.tick++;
    expect([ask(), ask(), searches]).toEqual([null, undefined, 1]);
    visits.env.tick++;
    expect([ask(), searches]).toEqual([null, 2]);
  });

  test('without its driver a car stays where it is, and nobody else gets the place', () => {
    const { game, car, v, step } = guest('petrol');
    expect(until(step, () => v.driver !== null, 40)).toBe(true);
    const w = v.driver!;
    const o = w.obj;
    game.people.release(w);
    game.world.destroy(o);
    const { obj } = car;
    expect(until(step, () => !car.active, 5)).toBe(true);
    expect(obj.state).toBe(State.Still);
    step();
    expect(game.traffic.visits.list).toHaveLength(0);
    // It is in the way now like anything else that stands there.
    const s = v.stand!;
    expect(game.traffic.visits.walled(Object.assign(v.car.box, { x: s.x, z: s.z, fx: s.fx, fz: s.fz }))).toBe(true);
  });

  test('a place is free again when the car in it is gone', () => {
    const { game, car, v, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'stay', 60)).toBe(true);
    game.traffic.release(car);
    game.world.destroy(car.obj);
    step();
    expect(game.traffic.visits.list).toHaveLength(0);
  });

  test('nobody turns in when the building or the pump is gone', () => {
    for (const [use, key] of [['supermarket', 'supermarket'], ['petrol', 'fuelshop'], ['petrol', 'pump']] as const) {
      const { game, g, car, v, step } = guest(use);
      const objs = [...game.world.chunks.values()].flatMap((c) => c.objs);
      const gone = objs.filter((o) => o?.arch.key === key && Math.hypot(o.x - g.yard.x, o.z - g.yard.z) < 40);
      expect(gone.length).toBeGreaterThan(0);
      for (const o of gone) game.world.destroy(o!);
      expect(until(step, () => v.inside, 12), key).toBe(false);
      expect(car.active, key).toBe(true);
      expect(game.traffic.visits.list, key).toHaveLength(0);
      expect(car.line, key).not.toBe(NOWHERE);
    }
  });

  test('something in the way in keeps everybody out', () => {
    const { game, v, step, car } = guest('supermarket');
    const [x, z] = [v.gateIn.x + v.gateIn.nx * 3.5, v.gateIn.z + v.gateIn.nz * 3.5];
    for (const u of [-2, 0, 2]) game.world.abandon(game.world.spawn(ARCH.crate, x + v.gateIn.ux * u, z + v.gateIn.uz * u, 0, 1, 1, 1, 0, State.Still));
    expect(until(step, () => v.inside, 12)).toBe(false);
    expect(car.active).toBe(true);
  });

  test.each(['petrol', 'supermarket'])('from the hole a car gets out if it can, %s', (use) => {
    const { game, car, v, step } = guest(use);
    expect(until(step, () => v.phase === 'stay' && v.timer > 5, 60)).toBe(true);
    // Somebody has stayed at the wheel. Without them the car would have to wait for whoever is in the shop.
    if (use === 'supermarket') {
      expect(v.driver).not.toBe(null);
      game.world.destroy(v.driver!.obj);
      game.people.release(v.driver!);
      v.driver = null;
    }
    const env = (game as unknown as { near: { x: number; z: number; r: number } }).near;
    // From behind: the way out leads away from it.
    const g = v.gateOut;
    [env.x, env.z, env.r] = [v.yard.x + g.nx * (v.yard.hd + 1), v.yard.z + g.nz * (v.yard.hd + 1), 2];
    const d = Math.hypot(env.x - car.obj.x, env.z - car.obj.z);
    if (d > 14) [env.x, env.z] = [env.x + ((car.obj.x - env.x) * (d - 14)) / d, env.z + ((car.obj.z - env.z) * (d - 14)) / d];
    expect(until(step, () => v.phase === 'go', 3)).toBe(true);
    expect(v.driver).toBe(null);
    expect(until(step, () => car.visit === null, 30)).toBe(true);
    expect(car.active).toBe(true);
  });

  test('a car stays in its place while the hole is in the way out', () => {
    const { game, car, v, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'stay' && v.timer > 5, 60)).toBe(true);
    const env = (game as unknown as { near: { x: number; z: number; r: number } }).near;
    [env.x, env.z, env.r] = [v.gateOut.x + v.gateOut.nx * 3, v.gateOut.z + v.gateOut.nz * 3, 2.5];
    const [x, z] = [car.obj.x, car.obj.z];
    let searches = 0;
    const { leave } = v.pilot;
    v.pilot.leave = (...how) => (searches++, leave.apply(v.pilot, how));
    for (let t = 0; t < 100; t += DT) step();
    expect([car.active, car.obj.x, car.obj.z]).toEqual([true, x, z]);
    // It looks now and then, not in every step.
    expect(searches).toBeLessThan(40);
    env.x = 1e6;
    expect(until(step, () => car.visit === null, 60)).toBe(true);
  });
});

describe('by itself', () => {
  const some = SEEDS.flatMap((seed) => {
    const grounds = yardsOf(seed);
    return ['petrol', 'supermarket', 'retail'].flatMap((use) => grounds.find((g) => g.block.use === use) ?? []);
  });

  test('cars turn in, stand in their place and come out again', { timeout: 600_000 }, () => {
    // Yards that had guests, and guests that came out again. Each yard is only watched until the first one does.
    let lively = 0;
    let back = 0;
    for (const g of some) {
      const game = beside(g);
      // A visit takes one to three minutes. So this goes on until one of them is over, but not for ever: some yards get no guests.
      const seen = watch(game, SECONDS, undefined, (s) => s.visits.some((l) => l.left > 0));
      const inside = seen.visits.filter((l) => l.phases.includes('in'));
      const done = inside.filter((l) => l.left > 0);
      if (inside.length > 0) lively++;
      back += done.length;
      if (TELL) console.log(`=${nameOf(g)}: planned ${seen.visits.length}, in ${inside.length}, back ${done.length}, given up ${seen.given}, whole ${done.map((l) => (l.left - l.from).toFixed(0)).join(' ')}, parked ${inside.map((l) => l.parked.toFixed(0)).join(' ')}, stood ${seen.stood.toFixed(1)}, behind a queue ${seen.queued.toFixed(1)}, at the kerb ${seen.kerb.toFixed(1)} ${[...seen.wrong].join('; ')}`);
      expect([...seen.wrong], nameOf(g)).toEqual([]);
      expect(seen.given, nameOf(g)).toBe(0);
      expect(seen.kerb, nameOf(g)).toBeLessThan(6.5);
      expect(seen.stood, nameOf(g)).toBeLessThan(75);
      // Four rounds of a light.
      expect(seen.queued, nameOf(g)).toBeLessThan(110);
      for (const l of inside) expect(l.parked, nameOf(g)).toBeLessThan(170);
    }
    expect(lively).toBeGreaterThan(some.length * 0.6);
    expect(back).toBeGreaterThan(4);
  });
});
