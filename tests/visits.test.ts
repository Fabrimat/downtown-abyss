/** Cars turn in at the yards beside the road, stand there for a while and come out again. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { away } from '../src/sim/plan/shape';
import { NOWHERE, type Visit } from '../src/sim/visits';
import type { Car } from '../src/sim/traffic';
import { State } from '../src/sim/world';
import { DT, driver, empty, massFor } from './places';
import { Slips, slides } from './slides';
import { nameOf, yardsOf, type Ground } from './yards';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 5];
const SECONDS = Number(process.env['SECONDS'] ?? 150);
const TELL = process.env['TELL'] === '1';

interface Log {
  phases: string[];
  car: Car;
  obj: Car['obj'];
  from: number;
  parked: number;
  left: number;
  held: number;
}

export interface Seen {
  visits: Log[];
  wrong: Set<string>;
  /** Longest time that anybody stood in a yard outside of a place, and at the way in on the road. */
  stood: number;
  kerb: number;
  given: number;
}

/** A yard of this kind with a hole beside it that does nothing. */
function beside(g: Ground, by = 48): Game {
  const [gate] = g.drives;
  const { yard } = g;
  // On the other side of the yard than the road, or along it if there is water.
  const f = Math.sign((yard.x - gate!.aisle[0]!) * -yard.uz + (yard.z - gate!.aisle[1]!) * yard.ux) || 1;
  const game = new Game({ seed: g.seed, x: yard.x - yard.uz * f * by, z: yard.z + yard.ux * f * by, mass: massFor(0.85), relaxed: true });
  game.range = 125;
  game.prepare();
  return game;
}

export function watch(game: Game, seconds: number, each: (t: number) => void = () => undefined): Seen {
  const logs = new Map<Visit, Log>();
  const wrong = new Set<string>();
  const seen: Seen = { visits: [], wrong, stood: 0, kerb: 0, given: 0 };
  const still = new Map<Car, number>();
  const slid = slides();
  const slips = new Slips(game, slid);
  for (let t = 0; t < seconds; t += DT) {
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
        logs.set(v, (log = { phases: [], car: c, obj: c.obj, from: t, parked: 0, left: 0, held: 0 }));
        seen.visits.push(log);
      }
      const last = log.phases[log.phases.length - 1];
      if (last !== v.phase) {
        log.phases.push(v.phase);
        still.delete(c);
      }
      if (v.stand) {
        if (taken.has(v.stand.id)) wrong.add('two for one place');
        taken.add(v.stand.id);
      }
      if (c.v < 0.05) still.set(c, (still.get(c) ?? 0) + DT);
      else still.delete(c);
      if (v.phase === 'come') {
        if (c.s > v.at - 1) seen.kerb = Math.max(seen.kerb, still.get(c) ?? 0);
        continue;
      }
      expect(c.line).toBe(NOWHERE);
      if (v.phase === 'stay') {
        log.parked += DT;
        const s = v.stand!;
        if (v.looks === 0 && (Math.hypot(c.obj.x - s.x, c.obj.z - s.z) > 0.05 || Math.abs(c.box.fx * s.fx + c.box.fz * s.fz) < 0.9995)) wrong.add('beside its place');
      } else seen.stood = Math.max(seen.stood, still.get(c) ?? 0);
      for (const w of game.world.solids.at(c.box.x, c.box.z)) if (w.o.arch.cat !== 'people' && depth(c.box, w) > 0.05) wrong.add(`inside a ${w.o.arch.key}, ${v.phase}`);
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
      } else if (last !== 'come' && log.obj.state === State.Still) seen.given++;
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
      if (at < 31) continue;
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
    expect(car.obj.riders).toBe(0);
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

  test.each(['petrol', 'supermarket'])('nobody is in a car while it stands in its place, %s', (use) => {
    const { game, car, v, step } = guest(use);
    const { obj } = car;
    obj.riders = 2;
    // What is drawn last has to be what is true, or the lamps would stay as they were.
    let drawn = -1;
    const { stage } = game.world;
    const { moved } = stage;
    stage.moved = (o) => {
      if (o === obj) drawn = o.riders;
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
        if (out ? obj.riders !== 0 : obj.riders < 1) wrong.add(`${v.phase}: ${obj.riders} in it`);
        if (drawn !== obj.riders) wrong.add(`${v.phase}: ${obj.riders} in it, ${drawn} drawn`);
      },
      () => car.visit === null,
      200,
    );
    expect([...phases]).toEqual(['come', 'in', 'stay', 'go']);
    expect([...wrong]).toEqual([]);
    expect(car.active).toBe(true);
    expect(obj.riders).toBe(2);
    stage.moved = moved;
  });

  test('behind a queue on the road a car waits at the edge, however long that takes', () => {
    const { game, car, v, step } = guest('supermarket');
    expect(until(step, () => v.phase === 'go' && v.off, 150)).toBe(true);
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
      expect(depth(car.box, bus.box)).toBeLessThan(0.02);
    }
    expect(waited).toBeGreaterThan(30);
    expect(car.active).toBe(true);
    traffic.yieldTo = yieldTo;
    bus.crash = 0;
    expect(until(step, () => car.visit === null, 60)).toBe(true);
    expect(car.active).toBe(true);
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
    let came = 0;
    let back = 0;
    for (const g of some) {
      const game = beside(g);
      const seen = watch(game, SECONDS);
      const inside = seen.visits.filter((l) => l.phases.includes('in'));
      const done = inside.filter((l) => l.left > 0);
      came += inside.length;
      back += done.length;
      if (TELL) console.log(`=${nameOf(g)}: planned ${seen.visits.length}, in ${inside.length}, back ${done.length}, given up ${seen.given}, whole ${done.map((l) => (l.left - l.from).toFixed(0)).join(' ')}, parked ${inside.map((l) => l.parked.toFixed(0)).join(' ')}, stood ${seen.stood.toFixed(1)}, at the kerb ${seen.kerb.toFixed(1)} ${[...seen.wrong].join('; ')}`);
      expect([...seen.wrong], nameOf(g)).toEqual([]);
      expect(seen.given, nameOf(g)).toBe(0);
      expect(seen.kerb, nameOf(g)).toBeLessThan(6.5);
      expect(seen.stood, nameOf(g)).toBeLessThan(75);
      for (const l of inside) expect(l.parked, nameOf(g)).toBeLessThan(170);
    }
    expect(came).toBeGreaterThan(9);
    expect(back).toBeGreaterThan(4);
  });
});
