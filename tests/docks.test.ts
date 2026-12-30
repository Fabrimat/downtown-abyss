/** Lorries turn in at the docks of a harbour, stand there with their back to the goods and come out again. SEEDS=1,2,3 looks at other cities, TELL=1 prints what it found. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Box, depth, sunk } from '../src/sim/boxes';
import type { Game } from '../src/sim/game';
import type { Walker } from '../src/sim/people';
import { KINDS, clearOf, places } from '../src/sim/plan/stands';
import { laneAt, ride } from '../src/sim/plan/streets';
import { chassis, type Pose } from '../src/sim/steering';
import type { Car, Guest } from '../src/sim/traffic';
import type { Visit } from '../src/sim/visits';
import { State } from '../src/sim/world';
import { Pilot, Traveller, type Gate, type Vehicle, type Way } from '../src/sim/ways';
import { DT, driver, empty, massFor } from './places';
import { beside, watch } from './watch';
import { meets, nameOf, spanOf, under, yardsOf, type Ground } from './yards';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 8];
const SECONDS = Number(process.env['SECONDS'] ?? 260);
const TELL = process.env['TELL'] === '1';
const lorry: Vehicle = { body: chassis(ARCH.truck.d), wide: ARCH.truck.w, long: ARCH.truck.d };
const boxOf = (p: Pose): Box => Object.assign(new Box(), { x: p.x, z: p.z, fx: p.fx, fz: p.fz, hw: lorry.wide / 2, hd: lorry.long / 2 });
const all = SEEDS.flatMap((s) => yardsOf(s)).filter((g) => g.yard.stands[0]?.kind === 'dock');

/** Drives all of a way and says whether it touches anything. */
function touches(way: Way, things: readonly Box[]): boolean {
  const t = new Traveller();
  t.start(way);
  while (!t.done) {
    t.step(0.05, lorry.body);
    if (meets(things, boxOf(t), 0.02)) return true;
  }
  return false;
}

test('a lorry gets into every dock in reverse, and out again with its nose first', { timeout: 300_000 }, () => {
  const wrong: string[] = [];
  let free = 0;
  let n = 0;
  for (const g of all) {
    const { yard } = g;
    const [d] = yard.drives;
    const still = g.items.filter((it) => it.arch.cat !== 'people' && Math.hypot(it.x - yard.x, it.z - yard.z) < spanOf(yard)).map(under);
    for (const s of yard.stands) {
      n++;
      if (!s.taken) free++;
      const what = `dock ${yard.stands.indexOf(s)} of ${yard.stands.length} at ${s.x.toFixed(0)},${s.z.toFixed(0)}, ${nameOf(g)}`;
      expect(places(yard, lorry.long, lorry.wide)).toContain(s);
      expect(places(yard, ARCH.sedan.d, ARCH.sedan.w)).toEqual([]);
      const place = boxOf(s);
      if (!s.taken && meets(still, place)) wrong.push(`something stands in it: ${what}`);
      const things = still.filter((b) => !(s.taken && depth(place, b) > 1));
      const pilot = new Pilot(yard, lorry, (b) => meets(things, b));
      const { line, side } = d!;
      const at = (side > 0 ? d!.s : line.length - d!.s) - Pilot.before(lorry.body);
      const [x, z, fx, fz] = ride(line, side, at, laneAt(line, line.lanes - 1));
      const into = pilot.enter({ x, z, fx, fz }, d!, s, 'tail');
      const out = into && pilot.leave({ x: s.x, z: s.z, fx: -s.fx, fz: -s.fz }, d!, s);
      if (!into || !out) wrong.push(`no way ${into ? 'out' : 'in'}: ${what}`);
      else if (!into.tail || touches(into, things) || touches(out, things)) wrong.push(`touches something: ${what}`);
    }
  }
  if (TELL) console.log(`${all.length} yards, ${n} docks, ${free} free\n${wrong.join('\n')}`);
  expect(wrong).toEqual([]);
  expect(all.length).toBeGreaterThan(SEEDS.length * 5);
  expect(free / n).toBeGreaterThan(0.3);
});

test('nobody on foot is put where lorries drive to the docks', () => {
  const wrong: string[] = [];
  let n = 0;
  for (const g of all) {
    for (const it of g.items) {
      if (it.arch.cat !== 'people' || Math.hypot(it.x - g.yard.x, it.z - g.yard.z) > spanOf(g.yard)) continue;
      n++;
      if (!clearOf(g.yard, it.x, it.z, 0.3)) wrong.push(`${it.arch.key} at ${it.x.toFixed(0)},${it.z.toFixed(0)}, ${g.yard.stands.length} docks, ${nameOf(g)}`);
    }
  }
  expect(n).toBeGreaterThan(20);
  expect(wrong).toEqual([]);
});

interface Coming {
  game: Game;
  g: Ground;
  car: Car;
  v: Visit;
  step: () => void;
}

/** A lorry that comes along the road and turns in at a dock, with nobody else around. */
function coming(good: (g: Ground) => boolean = () => true): Coming {
  for (const g of all) {
    const { yard } = g;
    const [way] = yard.drives;
    const at = way!.side > 0 ? way!.s : way!.line.length - way!.s;
    if (at < 42 || !good(g)) continue;
    const game = empty({ seed: g.seed, x: yard.x + 60, z: yard.z });
    game.world.stream(yard.x, yard.z, 120, Infinity);
    const env = { x: 1e6, z: 1e6, r: 0.1, time: 0, range: 1e7, tick: 1, railClosed: () => false };
    const own = game.world.cutter.lines(yard.x, yard.z).concat(way!.line).find((l) => l.id === way!.line.id)!;
    const car = driver(game, 'truck', own, way!.side, at - 30, own.lanes - 1);
    game.traffic.people = game.people;
    const step = (): void => {
      env.tick++;
      env.time += DT;
      game.traffic.target = 0;
      game.people.target = 0;
      game.traffic.update(DT, env);
    };
    (game as unknown as { near: typeof env }).near = env;
    for (let k = 0; k < 60 && !car.visit; k++) game.traffic.visits.scout(car, env);
    if (car.visit) return { game, g, car, v: car.visit, step };
  }
  throw new Error('no dock for this');
}

function until(step: () => void, done: () => boolean, seconds: number): boolean {
  for (let t = 0; t < seconds && !done(); t += DT) step();
  return done();
}

describe('one lorry', () => {
  test('turns in, stands in its dock and comes back onto the road', { timeout: 120_000 }, () => {
    const { car, v, step } = coming();
    expect(until(step, () => v.phase === 'stay', 60)).toBe(true);
    const s = v.stand!;
    expect(s.kind).toBe('dock');
    expect(Math.hypot(car.box.x - s.x, car.box.z - s.z)).toBeLessThan(0.05);
    // Its tail points at the goods.
    expect(car.box.fx * s.fx + car.box.fz * s.fz).toBeLessThan(-0.999);
    expect(car.obj.idle).toBe(true);
    const [lo, hi] = KINDS.dock.stay;
    let stood = 0;
    expect(until(() => (step(), (stood += DT)), () => v.phase === 'go', hi + 5)).toBe(true);
    expect(stood).toBeGreaterThan(lo - 1);
    expect(until(step, () => car.visit === null, 60)).toBe(true);
    expect(car.active).toBe(true);
    expect(car.line).toBe(v.out.line);
  });

  test('drives faster on the long way over a pier, but not in a bend or in reverse', { timeout: 120_000 }, () => {
    const { car, v, step } = coming((g) => g.yard.stands.length === 4);
    let fastest = 0;
    let bend = 0;
    let reverse = 0;
    const watched = (): void => {
      step();
      if (v.phase !== 'in') return;
      if (v.road.gear < 0) reverse = Math.max(reverse, car.v);
      else if (v.road.straight > 0) fastest = Math.max(fastest, car.v);
      else bend = Math.max(bend, car.v);
    };
    expect(until(watched, () => v.phase === 'stay', 60)).toBe(true);
    expect(fastest).toBeGreaterThan(4);
    expect(fastest).toBeLessThan(5.1);
    expect(bend).toBeLessThan(3);
    expect(reverse).toBeLessThan(1.8);
  });

  test('waits for somebody who comes the other way before it swings out into their lane', { timeout: 120_000 }, () => {
    const { game, car, v, step } = coming((g) => g.yard.drives[0]!.line.lanes === 1 && g.yard.drives[0]!.line.length > 110);
    expect(v.edge).toBeLessThan(0);
    expect(until(step, () => v.phase === 'stay', 60)).toBe(true);
    v.timer = 0;
    expect(until(step, () => v.phase === 'go' && v.way!.brink - v.road.gone < 1.5, 60)).toBe(true);
    const { line, side, s } = v.out;
    const at = side > 0 ? line.length - s : s;
    const o = driver(game, 'car', line, -side, Math.max(3, at - v.end - 10));
    let met = Infinity;
    let first = 0;
    until(
      () => {
        step();
        if (o.active && o.line === line) met = Math.min(met, Math.hypot(o.box.x - car.box.x, o.box.z - car.box.z));
        if (!first && v.off) first = o.line === line ? o.s : Infinity;
      },
      () => car.visit === null,
      90,
    );
    expect(car.visit).toBe(null);
    // The other one was past it when it set out, and they never touched.
    expect(first).toBeGreaterThan(at);
    expect(met).toBeGreaterThan(2.3);
  });

  test('gets out into steady traffic from the other side', { timeout: 120_000 }, () => {
    const { game, car, v, step } = coming((g) => g.yard.drives[0]!.line.lanes === 1 && g.yard.drives[0]!.line.length > 110);
    expect(until(step, () => v.phase === 'stay', 60)).toBe(true);
    const { line, side } = v.out;
    const row: Car[] = [];
    let since = 0;
    let met = Infinity;
    v.timer = 0;
    const out = until(
      () => {
        step();
        since += DT;
        if (since > 2.2 && !row.some((o) => o.active && o.line === line && o.s < 16)) {
          row.push(driver(game, 'car', line, -side, 6));
          since = 0;
        }
        for (const o of row) if (o.active) met = Math.min(met, -depth(o.box, car.box));
      },
      () => car.visit === null,
      55,
    );
    expect(row.length).toBeGreaterThan(5);
    expect(out).toBe(true);
    expect(met).toBeGreaterThan(-0.1);
  });

  test('pulls a bicycle that has fallen into its way out aside', () => {
    const { game, car, v, step } = coming();
    expect(until(step, () => v.phase === 'stay', 90)).toBe(true);
    const { box } = car;
    const [x, z] = [box.x + box.fx * 7.5, box.z + box.fz * 7.5];
    const bike = game.world.spawn(ARCH.cycle, x, z, Math.atan2(box.fx, box.fz) + 1.2, 1, 1, 1, 0, State.Still);
    game.world.abandon(bike);
    v.timer = 1;
    const move = (): void => {
      step();
      game.bodies.step(DT, { x: 1e6, z: 1e6, r: 0.1, vx: 0, vz: 0 }, 1);
    };
    expect(until(move, () => car.visit === null, 90)).toBe(true);
    expect(car.active).toBe(true);
    expect(Math.hypot(bike.x - x, bike.z - z)).toBeGreaterThan(0.5);
  });

  test('lets cyclists ride past the way in', () => {
    const { game, car, v } = coming();
    const { visits } = game.traffic;
    const free = Reflect.get(visits, 'cyclists') as (v: Visit, g: Visit['gateIn']) => boolean;
    const g = v.gateIn;
    const rider = (u: number, pace: number, off: number): Guest => ({ obj: { arch: ARCH.cycle, x: g.x + g.ux * u + g.nx * off, z: g.z + g.uz * u + g.nz * off }, vx: g.ux * pace, vz: g.uz * pace }) as unknown as Guest;
    const look = (...list: Guest[]): boolean => {
      visits.guests = list;
      return free.call(visits, v, g);
    };
    expect(car.active).toBe(true);
    expect(look()).toBe(true);
    expect(look(rider(-12, 4.5, -1))).toBe(false);
    expect(look(rider(12, -4.5, -1))).toBe(false);
    // Somebody stands right in front of it.
    expect(look(rider(0, 0, -1))).toBe(false);
    // Already past, too far away, and on the other side of the road.
    expect(look(rider(4, 4.5, -1), rider(-60, 4.5, -1), rider(-12, 4.5, -9))).toBe(true);
  });
});

describe('the hole at the docks', () => {
  /** The whole game goes on, with the hole there and so large. */
  function feast(game: Game, x: number, z: number, r: number, seconds: number, each: () => void = () => undefined): void {
    for (let t = 0; t < seconds; t += DT) {
      game.attention = 0;
      game.hunger = 90;
      game.mass = massFor(r);
      game.traffic.target = 0;
      game.people.target = 0;
      Object.assign(game.hole, { x, z, vx: 0, vz: 0 });
      game.update(DT, 0, 0);
      if (game.choice) game.decline();
      each();
    }
  }

  test.each(['in', 'stay', 'go'] as const)('eats a lorry halfway, %s, and the dock is free again', { timeout: 120_000 }, (phase) => {
    const { game, car, v, step } = coming();
    // With its tail in the yard and its nose still on the road, in its place, or on the way back.
    expect(until(step, () => v.phase !== 'come' && (phase !== 'in' || v.road.gone > 6), 60)).toBe(true);
    if (phase !== 'in') expect(until(step, () => v.phase === 'stay', 60)).toBe(true);
    if (phase === 'go') {
      v.timer = 0;
      expect(until(step, () => v.phase === 'go' && v.road.gone > 4, 60)).toBe(true);
    }
    expect(v.phase).toBe(phase);
    const { visits } = game.traffic;
    const { obj, box } = car;
    const claimed = (): boolean => (visits as unknown as { claimed(s: Visit['stand']): boolean }).claimed(v.stand);
    expect(claimed()).toBe(true);
    // The ground opens under it, and nothing of its visit stays behind.
    const { serial } = obj;
    feast(game, box.x, box.z, 9, 4);
    // Its place in memory may be somebody else by now.
    const there = obj.state !== State.Gone && obj.serial === serial;
    expect(there).toBe(false);
    expect(car.active && car.obj === obj && there).toBe(false);
    expect(visits.list).not.toContain(v);
    expect(claimed()).toBe(false);
  });

  test('a lorry leaves its dock when the hole comes close', { timeout: 120_000 }, () => {
    const { game, car, v, step } = coming();
    expect(until(step, () => v.phase === 'stay', 60)).toBe(true);
    const s = v.stand!;
    v.timer = 1e6;
    let left = false;
    // Behind the goods: the way out is free.
    feast(game, s.x + s.fx * 16, s.z + s.fz * 16, 3, 40, () => (left ||= car.active && car.visit === null));
    expect(left).toBe(true);
  });

  test('nobody turns in at a dock with the hole beside it, and the same lorry does without it', () => {
    const { game, g, car, v } = coming();
    const { visits } = game.traffic;
    const { x, z } = g.yard;
    const look = (r: number): boolean => {
      const env = { x: r ? x : 1e6, z: r ? z : 1e6, r: r || 0.1, time: 0, range: 1e7, tick: 1, railClosed: () => false };
      for (let k = 0; k < 60 && !car.visit; k++) visits.scout(car, env);
      return car.visit !== null;
    };
    visits.drop(v);
    visits.list.length = 0;
    expect(look(3)).toBe(false);
    expect(look(0)).toBe(true);
  });
});

describe('people on the pavement', () => {
  /** Somebody who walks along the pavement, from `u` metres beside the middle of the way in to as far on the other side. */
  function walker(game: Game, v: Visit, g: Gate, u: number): Walker {
    const p = game.people as unknown as { slot(): Walker; create(w: Walker, key: string, x: number, z: number): void };
    const w = p.slot();
    const at = (by: number): [number, number] => [g.x + g.ux * by + g.nx * (g.walk / 2), g.z + g.uz * by + g.nz * (g.walk / 2)];
    p.create(w, 'person', ...at(u));
    const [tx, tz] = at(-u);
    Object.assign(w, { mode: 'walk', line: v.into.line, side: v.into.side, dir: u < 0 ? 1 : -1, over: null, tx, tz, yaw: Math.atan2(tx - w.obj.x, tz - w.obj.z), speed: 1.5, v: 1.5, mind: 1e6 });
    w.via.length = 0;
    return w;
  }
  const across = (g: Gate, o: { x: number; z: number }): number => (o.x - g.x) * g.nx + (o.z - g.z) * g.nz;

  test('wait until a lorry has crossed it, and then walk on', { timeout: 120_000 }, () => {
    const { game, car, v, step } = coming();
    game.world.hidden = () => false;
    const env = { x: 1e6, z: 1e6, r: 0.1, time: 0, range: 1e7, tick: 1, railClosed: () => false };
    const both = (): void => {
      step();
      env.tick++;
      env.time += DT;
      game.people.update(DT, env);
    };
    const g = v.gateIn;
    const nose = (): number => across(g, { x: car.box.x + car.box.fx * car.box.hd, z: car.box.z + car.box.fz * car.box.hd });
    expect(until(both, () => v.phase === 'in' && nose() > 0, 60)).toBe(true);
    const all = [-9, -6, 6, 9].map((u) => ({ u, w: walker(game, v, g, u) }));
    let waited = false;
    let deepest = 0;
    let hit = 0;
    game.people.onKnock = () => hit++;
    const past = new Set<Walker>();
    const done = until(
      () => {
        both();
        for (const { u, w } of all) {
          if (past.has(w)) continue;
          expect(w.active).toBe(true);
          waited ||= w.mode === 'wait';
          deepest = Math.max(deepest, sunk(car.box, w.obj.x, w.obj.z, 0));
          if (((w.obj.x - g.x) * g.ux + (w.obj.z - g.z) * g.uz) * Math.sign(u) < -3) past.add(w);
        }
      },
      () => past.size === all.length,
      60,
    );
    expect(hit).toBe(0);
    expect(deepest).toBeLessThan(0.1);
    expect(waited).toBe(true);
    expect(done).toBe(true);
    expect(until(step, () => v.phase === 'stay', 60)).toBe(true);
  });

  test('walk around a lorry that stands across it, and never through it', { timeout: 120_000 }, () => {
    const { game, car, v, step } = coming();
    game.world.hidden = () => false;
    const env = { x: 1e6, z: 1e6, r: 0.1, time: 0, range: 1e7, tick: 1, railClosed: () => false };
    const g = v.gateIn;
    expect(until(step, () => v.phase === 'in' && across(g, car.box) > g.walk / 2, 60)).toBe(true);
    // It does not get any further.
    car.crash = 1e6;
    const all = [-9, 9].map((u) => ({ u, w: walker(game, v, g, u) }));
    let deepest = 0;
    const past = new Set<Walker>();
    const done = until(
      () => {
        step();
        env.tick++;
        env.time += DT;
        game.people.update(DT, env);
        for (const { u, w } of all) {
          if (past.has(w) || !w.active) continue;
          deepest = Math.max(deepest, sunk(car.box, w.obj.x, w.obj.z, 0));
          if (((w.obj.x - g.x) * g.ux + (w.obj.z - g.z) * g.uz) * Math.sign(u) < -3) past.add(w);
        }
      },
      () => past.size === all.length,
      60,
    );
    expect(deepest).toBeLessThan(0.05);
    expect(done).toBe(true);
  });

  test('come first as long as nobody has turned in yet, also when they only just set out', () => {
    const { game, v } = coming();
    const { visits } = game.traffic;
    visits.people = game.people;
    const free = (): boolean => (visits as unknown as { pavement(v: Visit, g: Gate): boolean }).pavement(v, v.gateIn);
    expect(free()).toBe(true);
    const w = walker(game, v, v.gateIn, 5);
    expect(free()).toBe(false);
    w.v = 0;
    expect(free()).toBe(false);
    // Away from there, or to stay where they are.
    w.yaw += Math.PI;
    expect(free()).toBe(true);
    w.yaw -= Math.PI;
    w.mode = 'busy';
    expect(free()).toBe(true);
  });
});

describe('by itself', () => {
  // On a pier and in a block with stores or a terminal, for long enough to see them leave again.
  const some = SEEDS.flatMap((seed) => {
    const own = all.filter((g) => g.seed === seed);
    const pier = own.find((g) => g.yard.stands.length === 4);
    return [pier, ...own.filter((g) => g.yard.stands.length !== 4).slice(1, 2)].flatMap((g) => g ?? []);
  });

  test('lorries come to the docks and leave them again', { timeout: 600_000 }, () => {
    let came = 0;
    let back = 0;
    for (const g of some) {
      const seen = watch(beside(g), SECONDS);
      const inside = seen.visits.filter((l) => l.phases.includes('in') && l.obj.arch.d >= KINDS.dock.from);
      const done = inside.filter((l) => l.left > 0);
      came += inside.length;
      back += done.length;
      if (TELL) console.log(`=${nameOf(g)}, ${g.yard.stands.length} docks: all ${seen.visits.length}, lorries in ${inside.length}, back ${done.length}, given up ${seen.given}, parked ${inside.map((l) => l.parked.toFixed(0)).join(' ')}, stood ${seen.stood.toFixed(1)}, at the kerb ${seen.kerb.toFixed(1)} ${[...seen.wrong].join('; ')}`);
      expect.soft([...seen.wrong], nameOf(g)).toEqual([]);
      expect.soft(seen.given, nameOf(g)).toBe(0);
      expect.soft(seen.kerb, nameOf(g)).toBeLessThan(6.5);
      expect.soft(seen.stood, nameOf(g)).toBeLessThan(75);
    }
    expect(came).toBeGreaterThan(3);
    expect(back).toBeGreaterThan(2);
  });
});
