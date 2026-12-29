/** Cars turn in at the yards beside the road, stand there for a while and come out again. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Box, cover, depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { away } from '../src/sim/plan/shape';
import { laneAt, ride } from '../src/sim/plan/streets';
import { NOWHERE, type Visit } from '../src/sim/visits';
import type { Car } from '../src/sim/traffic';
import { State } from '../src/sim/world';
import type { Walker } from '../src/sim/people';
import type { Gate, Way } from '../src/sim/ways';
import { DT, driver, empty, massFor } from './places';
import { Slips, slides } from './slides';
import type { Pose } from '../src/sim/steering';
import { nameOf, yardsOf, type Ground } from './yards';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 5];
const SECONDS = Number(process.env['SECONDS'] ?? 240);
const TELL = process.env['TELL'] === '1';

interface Log {
  phases: string[];
  car: Car;
  obj: Car['obj'];
  from: number;
  parked: number;
  left: number;
  held: number;
  trail: string[];
}

export interface Seen {
  visits: Log[];
  wrong: Set<string>;
  /** Longest time that anybody stood in a yard outside of a place, and at the way in on the road. */
  stood: number;
  /** The same for whoever could not come out because a queue on the road stood across the way out. */
  queued: number;
  kerb: number;
  given: number;
}

/** A yard of this kind with a hole beside it that does nothing. */
function beside(g: Ground, by = 48): Game {
  const [gate] = g.drives;
  const { yard } = g;
  // On the other side of the yard than the road, or along it if there is water.
  const f = Math.sign((yard.x - gate!.aisle[0]!) * -yard.uz + (yard.z - gate!.aisle[1]!) * yard.ux) || 1;
  const game = new Game({ seed: g.seed, x: yard.x - yard.uz * f * by, z: yard.z + yard.ux * f * by, mass: massFor(0.85), mode: 'sated' });
  game.range = 125;
  game.prepare();
  return game;
}

export function watch(game: Game, seconds: number, each: (t: number) => void = () => undefined, enough: (seen: Seen) => boolean = () => false): Seen {
  const logs = new Map<Visit, Log>();
  const wrong = new Set<string>();
  const seen: Seen = { visits: [], wrong, stood: 0, queued: 0, kerb: 0, given: 0 };
  const still = new Map<Car, number>();
  const queued = new Map<Car, number>();
  const slid = slides();
  const slips = new Slips(game, slid);
  for (let t = 0; t < seconds && !enough(seen); t += DT) {
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
    each(t);
    slips.look(DT);
    const taken = new Set<number>();
    for (const v of game.traffic.visits.list) {
      const { car: c } = v;
      if (!c.active || c.visit !== v) continue;
      let log = logs.get(v);
      if (!log) {
        logs.set(v, (log = { phases: [], car: c, obj: c.obj, from: t, parked: 0, left: 0, held: 0, trail: [] }));
        seen.visits.push(log);
      }
      // The last seconds of each, for whoever gives up.
      if (TELL && Math.floor(t) > Math.floor(t - DT)) log.trail = [...log.trail.slice(-19), `${v.phase} ${c.v.toFixed(1)} at ${c.box.x.toFixed(1)},${c.box.z.toFixed(1)} jammed ${c.jammed.toFixed(1)} lost ${c.lost.toFixed(1)} moves ${c.about.moves}${v.shut ? ' shut' : ''} held ${c.held.toFixed(1)}${c.foe ? ` behind ${c.foe.obj.arch.key}` : ''} near ${[...game.people.list.filter((w) => w.active).map((w) => ({ o: w.obj, as: w.mode as string })), ...game.traffic.cars.filter((k) => k.active && k !== c).map((k) => ({ o: k.obj, as: k.visit?.phase ?? 'road' })), ...game.cycles.list.filter((k) => k.active).map((k) => ({ o: k.obj, as: 'rides' })), ...game.world.strays.map((o) => ({ o, as: 'stray' }))].map(({ o, as }) => ({ o, as, d: Math.hypot(o.x - c.box.x, o.z - c.box.z) })).filter((k) => k.d < 4.5).sort((p, q) => p.d - q.d).slice(0, 4).map((k) => `${k.o.arch.key} ${k.as} ${k.d.toFixed(1)}`).join(', ')}`];
      const last = log.phases[log.phases.length - 1];
      if (last !== v.phase) {
        log.phases.push(v.phase);
        still.delete(c);
        queued.delete(c);
      }
      if (v.stand) {
        if (taken.has(v.stand.id)) wrong.add('two for one place');
        taken.add(v.stand.id);
      }
      // A queue at the next light that stands right across the way out is nobody's fault. It is counted apart.
      const counts = v.phase === 'go' && v.shut ? queued : still;
      if (c.v < 0.05) counts.set(c, (counts.get(c) ?? 0) + DT);
      else {
        still.delete(c);
        queued.delete(c);
      }
      if (v.phase === 'come') {
        // A queue on the road is no waiting for the way in.
        if (c.foe) still.delete(c);
        if (c.s > v.at - 1) seen.kerb = Math.max(seen.kerb, still.get(c) ?? 0);
        continue;
      }
      expect(c.line).toBe(NOWHERE);
      if (v.phase === 'stay') {
        log.parked += DT;
        const s = v.stand!;
        if (v.looks === 0 && (Math.hypot(c.obj.x - s.x, c.obj.z - s.z) > 0.05 || Math.abs(c.box.fx * s.fx + c.box.fz * s.fz) < 0.9995)) wrong.add('beside its place');
      } else {
        seen.stood = Math.max(seen.stood, still.get(c) ?? 0);
        seen.queued = Math.max(seen.queued, queued.get(c) ?? 0);
      }
      for (const w of game.world.solids.at(c.box.x, c.box.z)) {
        if (w.o.arch.cat === 'people' || depth(c.box, w) <= 0.05) continue;
        wrong.add(`inside a ${w.o.arch.key}, ${v.phase}`);
        if (TELL) console.log(`=${t.toFixed(2)} ${c.obj.arch.key} at ${c.box.x.toFixed(2)},${c.box.z.toFixed(2)} nose ${c.box.fx.toFixed(2)},${c.box.fz.toFixed(2)} v ${c.v.toFixed(2)} ${depth(c.box, w).toFixed(3)} m in ${w.o.arch.key} at ${w.x.toFixed(2)},${w.z.toFixed(2)} state ${w.o.state} idle ${w.o.idle} stand ${v.stand?.x.toFixed(2)},${v.stand?.z.toFixed(2)}`);
      }
      for (const o of game.traffic.cars) if (o !== c && o.active && depth(c.box, o.box) > 0.1) wrong.add(`inside a car, ${v.phase}`);
    }
    for (const [v, log] of logs) {
      if (v.car.active && v.car.visit === v) continue;
      logs.delete(v);
      const last = log.phases[log.phases.length - 1];
      if (last === 'go' && v.car.active && v.car.obj === log.obj) {
        log.left = t;
        const { car: c } = v;
        if (away(c.line.pts, c.obj.x, c.obj.z) > c.line.half) wrong.add('not on the road when it is back');
      } else if (last !== 'come' && log.obj.state === State.Still) {
        seen.given++;
        if (TELL) console.log(`=gave up at ${t.toFixed(1)}: ${log.obj.arch.key} ${log.phases.join(' ')} ${log.trail.join(' | ')}`);
      }
    }
  }
  // The rear axle rolls and never slides, and nobody moves against the nose without being in reverse.
  const row = slid.causes.get('yard');
  if (TELL && row) console.log(`=yard: ${JSON.stringify(row)}`);
  if (row && (row.above > 0 || row.standing > 0.01 || row.back > 0)) wrong.add(`slides: ${row.note}`);
  return seen;
}

describe('one car', () => {
  // The first yard of its kind with room for a car to come along the road.
  const grounds = [1, 2, 5].flatMap((s) => yardsOf(s));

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
