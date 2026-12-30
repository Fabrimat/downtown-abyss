/**
 * Whoever parks in a small car park gets out, walks a little way along the pavement, and comes back to the car. At a
 * shop they go in through its door and come out again with what they have bought.
 */
import { describe, expect, test } from 'vitest';
import { sunk } from '../src/sim/boxes';
import { HOLD } from '../src/sim/folk';
import type { Game } from '../src/sim/game';
import { DOOR, passed, wayIn, wayOut } from '../src/sim/outings';
import type { Walker } from '../src/sim/people';
import { away } from '../src/sim/plan/shape';
import type { Door, Stand } from '../src/sim/plan/stands';
import { WALK } from '../src/sim/plan/streets';
import type { Car, TrafficEnv } from '../src/sim/traffic';
import type { Visit } from '../src/sim/visits';
import { NULL_STAGE, State, type Obj } from '../src/sim/world';
import { DT, driver, empty } from './places';
import { kindOf, nameOf, under, yardsOf, type Ground } from './yards';

const TELL = process.env['TELL'] === '1';
const LONG = 4.2;
const HALF = 0.95;
const yards = [1, 2, 3, 5, 7].flatMap((s) => yardsOf(s, 1000, 3));
// The driver of a lorry stays at the dock.
const parks = yards.filter((g) => g.yard.needs.length === 0 && !['coach', 'mall', 'dock'].includes(kindOf(g)));
/** The three kinds of yard with a shop, by the building without which nobody comes. */
const SHOPS = ['supermarket', 'mall', 'mallgate'] as const;
const shops = (key: (typeof SHOPS)[number]): Ground[] => yards.filter((g) => g.yard.needs[0]?.key === key);
/** What people walk through. */
const THROUGH: ReadonlySet<string> = new Set(['mallgate', 'glassroof', 'fuelroof']);

/** Is something that the plan has put there in the way, apart from what would be in the space that somebody takes? */
function inTheWay(g: Ground, own: Stand): (x: number, z: number, r: number) => boolean {
  const boxes = g.items
    .filter((it) => it.arch.cat !== 'people' && !THROUGH.has(it.arch.key) && Math.hypot(it.x - own.x, it.z - own.z) > 1)
    .map(under);
  return (x, z, r) => boxes.some((b) => sunk(b, x, z, r) > 0);
}

/** Where somebody is out of sight behind a door. */
const behind = (d: Door): [number, number] => [d.x + d.dx * d.deep, d.z + d.dz * d.deep];

/** A car on its way to a yard in a city where nobody else is. */
function guest(g: Ground): { game: Game; car: Car; v: Visit; env: TrafficEnv; step: () => void } | null {
  const { yard } = g;
  const way = g.drives.find((d) => d.way !== 'out')!;
  const at = way.side > 0 ? way.s : way.line.length - way.s;
  if (at < 24.5) return null;
  const game = empty({ seed: g.seed, x: yard.x + 60, z: yard.z });
  game.world.stream(yard.x, yard.z, 120, Infinity);
  const env = { x: 1e6, z: 1e6, r: 0.1, time: 0, range: 1e7, tick: 1, railClosed: () => false };
  const line = game.world.cutter.lines(yard.x, yard.z).concat(way.line).find((l) => l.id === way.line.id)!;
  const car = driver(game, 'car', line, way.side, at - 23);
  car.obj.riders = 2;
  game.traffic.people = game.people;
  const step = (): void => {
    env.tick++;
    env.time += DT;
    game.traffic.target = game.people.target = 0;
    game.traffic.update(DT, env);
    game.people.update(DT, env);
  };
  for (let k = 0; k < 60 && !car.visit; k++) game.traffic.visits.scout(car, env);
  return car.visit ? { game, car, v: car.visit, env, step } : null;
}

const until = (step: () => void, done: () => boolean, seconds: number): boolean => {
  for (let t = 0; t < seconds; t += DT) {
    if (done()) return true;
    step();
  }
  return done();
};

test('there is a way on foot from every space to the pavement, and it cuts through no other space', () => {
  const wrong = new Set<string>();
  let n = 0;
  for (const g of parks) {
    const gate = g.drives.find((d) => d.way !== 'out')!;
    for (const s of g.yard.stands) {
      for (const side of [1, -1]) {
        n++;
        const by = side * (HALF + DOOR);
        const p = wayOut(g.yard, s, gate, [s.x + s.fz * by, s.z - s.fx * by], LONG);
        let long = 0;
        for (let k = 2; k < p.length; k += 2) {
          const [ax, az, bx, bz] = [p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!];
          const d = Math.hypot(bx - ax, bz - az);
          long += d;
          for (let u = 0; u <= d; u += 0.3) {
            const [x, z] = [ax + ((bx - ax) * u) / (d || 1), az + ((bz - az) * u) / (d || 1)];
            for (const q of g.yard.stands) {
              if (q === s) continue;
              const [dx, dz] = [x - q.x, z - q.z];
              if (Math.abs(dx * q.fx + dz * q.fz) < q.long / 2 && Math.abs(dx * q.fz - dz * q.fx) < HALF) wrong.add(`${nameOf(g)}: through a space`);
            }
          }
        }
        if (long > 45) wrong.add(`${nameOf(g)}: ${long.toFixed(0)} m`);
        const out = away(gate.line.pts, p[p.length - 2]!, p[p.length - 1]!) - gate.line.half;
        if (out < 0.5 || out > WALK) wrong.add(`${nameOf(g)}: ends ${out.toFixed(1)} m from the kerb`);
      }
    }
  }
  expect([...wrong]).toEqual([]);
  expect(n).toBeGreaterThan(200);
});

test('whoever goes no further knows which part of the way is behind them, also on a detour', () => {
  const way = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  // The next point comes last.
  expect(passed(way, [6, 7, 4, 5, 2, 3])).toEqual([0, 1]);
  expect(passed(way, [6, 7])).toEqual([0, 1, 2, 3, 4, 5]);
  expect(passed(way, [])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  // Two more points to get round something.
  expect(passed(way, [6, 7, 4, 5, 70, 71, 60, 61])).toEqual([0, 1, 2, 3]);
});

describe('one of them', () => {
  test('gets out, is back after a while, and drives off with everybody in the car', { timeout: 240_000 }, () => {
    let n = 0;
    const wrong: string[] = [];
    for (const g of parks) {
      if (n >= 12) break;
      const q = guest(g);
      if (!q) continue;
      const { car, v, step } = q;
      if (!until(step, () => v.phase === 'stay' || car.visit !== v, 60) || car.visit !== v) continue;
      n++;
      const w = v.driver;
      if (!w) {
        wrong.push(`${nameOf(g)}: nobody got out`);
        continue;
      }
      let far = 0;
      let road = 0;
      let t = 0;
      const ok = until(() => {
        step();
        t += DT;
        if (v.driver === w) {
          far = Math.max(far, away(v.into.aisle, w.obj.x, w.obj.z));
          if (w.exposed) road += DT;
          expect(car.obj.riders, nameOf(g)).toBe(0);
        }
      }, () => v.phase !== 'stay' || car.visit !== v, 150);
      if (TELL) console.log(`${nameOf(g)}: ${t.toFixed(0)} s, ${far.toFixed(0)} m away, on the road ${road.toFixed(1)} s`);
      if (!ok || car.visit !== v || v.phase !== 'go') wrong.push(`${nameOf(g)}: not back after ${t.toFixed(0)} s, ${v.phase}, ${w.outing?.leg}, ${w.mode}`);
      else if (car.obj.riders !== 2 || w.active) wrong.push(`${nameOf(g)}: ${car.obj.riders} in the car`);
      else if (far < 4) wrong.push(`${nameOf(g)}: only ${far.toFixed(1)} m away`);
      if (road > 0) wrong.push(`${nameOf(g)}: ${road.toFixed(1)} s on the road`);
    }
    expect(wrong).toEqual([]);
    expect(n).toBeGreaterThan(7);
  });

  test('leaves the car behind after running away', { timeout: 120_000 }, () => {
    for (const g of parks) {
      const q = guest(g);
      if (!q) continue;
      const { car, v, step } = q;
      if (!until(step, () => v.driver !== null, 60)) continue;
      const { obj } = car;
      v.driver!.mode = 'flee';
      expect(until(step, () => !car.active, 30)).toBe(true);
      expect(obj.state).toBe(State.Still);
      expect(obj.riders).toBe(0);
      return;
    }
    throw new Error('nobody parked');
  });

  test.each(['out', 'there', 'back'] as const)('does not wait for a car that is gone, on the way %s', { timeout: 120_000 }, (leg) => {
    for (const g of parks) {
      const q = guest(g);
      if (!q) continue;
      const { car, v, step } = q;
      if (!until(step, () => v.driver !== null, 60)) continue;
      const w = v.driver!;
      expect(until(step, () => w.outing?.leg === leg, 120)).toBe(true);
      q.game.traffic.release(car);
      expect(until(step, () => w.outing === null && w.mode === 'walk', 5)).toBe(true);
      const { x, z } = w.obj;
      expect(until(step, () => Math.hypot(w.obj.x - x, w.obj.z - z) > 4, 20)).toBe(true);
      return;
    }
    throw new Error('nobody parked');
  });

  test('is not taken for somebody else who is there in the same place of the list', { timeout: 120_000 }, () => {
    for (const g of parks) {
      const q = guest(g);
      if (!q) continue;
      const { car, v, step } = q;
      if (!until(step, () => v.driver?.outing?.leg === 'there', 90)) continue;
      const w = v.driver!;
      // Swallowed, and somebody new walks there.
      w.n++;
      expect(until(step, () => !car.active, 30)).toBe(true);
      expect(car.obj.riders).toBe(0);
      return;
    }
    throw new Error('nobody parked');
  });
});

test('there is a way on foot from every space at a shop to its door, clear of everything', () => {
  const wrong = new Set<string>();
  let n = 0;
  for (const key of SHOPS) {
    const list = shops(key);
    expect(list.length, key).toBeGreaterThan(0);
    for (const g of list) {
      const gate = g.drives.find((d) => d.way !== 'out')!;
      // Every door leads into the building, and is not in its wall.
      const need = g.yard.needs[0]!;
      const house = under(g.items.find((it) => it.arch.key === need.key && Math.hypot(it.x - need.x, it.z - need.z) < 0.5)!);
      for (const d of g.yard.doors) {
        if (sunk(house, ...behind(d), 0) <= 0) wrong.add(`${nameOf(g)}: a door that leads nowhere`);
        if (!THROUGH.has(need.key) && sunk(house, d.x, d.z, 0.3) > 0) wrong.add(`${nameOf(g)}: a door in the wall`);
      }
      for (const s of g.yard.stands) {
        const blocked = inTheWay(g, s);
        for (const side of [1, -1]) {
          n++;
          const by = side * (HALF + DOOR);
          const way = wayIn(g.yard, s, gate, [s.x + s.fz * by, s.z - s.fx * by], LONG, (x, z) => blocked(x, z, 0.3));
          if (!way) {
            wrong.add(`${nameOf(g)}: no way from ${(s.x - g.yard.x).toFixed(0)}, ${(s.z - g.yard.z).toFixed(0)}`);
            continue;
          }
          const p = way.points;
          let long = 0;
          for (let k = 2; k < p.length; k += 2) {
            const [ax, az, bx, bz] = [p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!];
            const d = Math.hypot(bx - ax, bz - az);
            long += d;
            for (let u = 0; u <= d; u += 0.1) {
              const [x, z] = [ax + ((bx - ax) * u) / (d || 1), az + ((bz - az) * u) / (d || 1)];
              if (blocked(x, z, 0.25)) wrong.add(`${nameOf(g)}: through a thing`);
              for (const q of g.yard.stands) {
                // Out of their own space, and never through their own car again.
                if (q === s && k <= 4) continue;
                const [dx, dz] = [x - q.x, z - q.z];
                if (Math.abs(dx * q.fx + dz * q.fz) < q.long / 2 && Math.abs(dx * q.fz - dz * q.fx) < HALF) wrong.add(`${nameOf(g)}: through a space`);
              }
            }
          }
          if (long > 100) wrong.add(`${nameOf(g)}: ${long.toFixed(0)} m`);
          if (!g.yard.doors.includes(way.door) || Math.hypot(p[p.length - 2]! - way.door.x, p[p.length - 1]! - way.door.z) > 0.01) wrong.add(`${nameOf(g)}: does not end at a door`);
        }
      }
    }
  }
  expect([...wrong]).toEqual([]);
  expect(n).toBeGreaterThan(200);
});

describe('at a shop', () => {
  type Guest = NonNullable<ReturnType<typeof guest>> & { g: Ground; w: Walker };

  /** Cars of which somebody has just got out, one at each shop of this kind. */
  function* arrivals(key: (typeof SHOPS)[number]): Generator<Guest> {
    for (const g of shops(key)) {
      const q = guest(g);
      if (!q || !until(q.step, () => q.v.driver !== null || q.car.visit !== q.v, 90) || !q.v.driver) continue;
      yield { ...q, g, w: q.v.driver };
    }
  }

  function arrival(key: (typeof SHOPS)[number]): Guest {
    for (const q of arrivals(key)) return q;
    throw new Error(`nobody parked at a ${key}`);
  }

  /** Where somebody comes into the picture or leaves it. */
  function watch(q: Guest): { what: 'gone' | 'there'; x: number; z: number }[] {
    const seen: { what: 'gone' | 'there'; x: number; z: number }[] = [];
    const note = (what: 'gone' | 'there') => (o: Obj): void => {
      if (o.arch.cat === 'people') seen.push({ what, x: o.x, z: o.z });
    };
    q.game.world.stage = { ...NULL_STAGE, added: note('there'), removed: note('gone') };
    return seen;
  }

  const takeAway = (q: Guest): void => {
    for (const n of q.g.yard.needs) {
      const o = q.game.world.chunkAt(n.x, n.z)!.objs.find((k) => k && k.arch.key === n.key && Math.hypot(k.x - n.x, k.z - n.z) < 0.5)!;
      q.game.world.destroy(o);
    }
  };

  test.each(SHOPS)('goes into a %s, comes out with a bag and drives off', { timeout: 240_000 }, (key) => {
    let n = 0;
    let laden = 0;
    for (const q of arrivals(key)) {
      const { game, car, v, env, step, w, g } = q;
      const o = w.obj;
      const same = [o, o.arch, o.look, o.tint, o.job, o.sy];
      const seen = watch(q);
      expect(until(step, () => w.indoors, 150), nameOf(g)).toBe(true);
      const { door } = w.outing!.shop!;
      const [ix, iz] = behind(door);
      expect(w.active).toBe(false);
      // Nobody else is wanted in their place.
      expect(game.people.alive).toBe(1);
      expect(seen.map((s) => s.what)).toEqual(['gone']);
      expect(Math.hypot(seen[0]!.x - ix, seen[0]!.z - iz), nameOf(g)).toBeLessThan(1);
      // While the hole is at the door they stay inside.
      [env.x, env.z] = [door.x, door.z];
      for (let t = 0; t < 120; t += DT) step();
      expect(w.indoors, nameOf(g)).toBe(true);
      expect(v.phase).toBe('stay');
      [env.x, env.z] = [1e6, 1e6];
      expect(until(step, () => !w.indoors, 1)).toBe(true);
      expect(seen.map((s) => s.what)).toEqual(['gone', 'there']);
      expect(Math.hypot(seen[1]!.x - ix, seen[1]!.z - iz), nameOf(g)).toBeLessThan(1);
      expect([w.obj, w.obj.arch, w.obj.look, w.obj.tint, w.obj.job, w.obj.sy]).toEqual(same);
      if (o.held === HOLD.bag || o.held === HOLD.groceries) laden++;
      expect(until(step, () => v.phase === 'go' || car.visit !== v, 150), `${nameOf(g)}: ${w.outing?.leg}, ${w.mode}`).toBe(true);
      expect(car.visit).toBe(v);
      expect(car.obj.riders).toBe(2);
      expect(w.active).toBe(false);
      // Into the car, and nowhere else.
      expect(seen.map((s) => s.what)).toEqual(['gone', 'there', 'gone']);
      expect(Math.hypot(seen[2]!.x - car.obj.x, seen[2]!.z - car.obj.z), nameOf(g)).toBeLessThan(2.5);
      if (++n >= 3) break;
    }
    expect(n).toBeGreaterThan(0);
    expect(laden).toBeGreaterThan(0);
  });

  test.each(SHOPS)('is gone with a %s that goes while they are inside, and the car stays', { timeout: 240_000 }, (key) => {
    const q = arrival(key);
    const { game, car, v, step, w } = q;
    expect(until(step, () => w.indoors, 150)).toBe(true);
    const seen = watch(q);
    takeAway(q);
    seen.length = 0;
    for (let t = 0; t < 130; t += DT) step();
    expect(w.indoors).toBe(false);
    expect(w.active).toBe(false);
    expect(seen).toEqual([]);
    expect(game.people.alive).toBe(0);
    expect(car.visit).toBe(v);
    expect(game.traffic.visits.given(v)).toBe(true);
    expect(car.obj.riders).toBe(0);
  });

  test.each(['on the way there', 'inside'])('hurries back to the car when an alarm rings, %s', { timeout: 240_000 }, (where) => {
    const q = arrival('supermarket');
    const { game, v, step, w, g } = q;
    w.outing!.rest = 1e4;
    if (where === 'inside') expect(until(step, () => w.indoors, 150)).toBe(true);
    else for (let t = 0; t < 1; t += DT) step();
    expect(until(() => {
      game.traffic.visits.alarmed = g.yard.block;
      step();
    }, () => v.phase === 'go', 200)).toBe(true);
  });

  test('walks on when the shop goes before they are there', { timeout: 240_000 }, () => {
    const q = arrival('supermarket');
    const { step, w, game, v } = q;
    takeAway(q);
    const seen = watch(q);
    expect(until(step, () => w.outing === null, 150)).toBe(true);
    expect(w.active).toBe(true);
    expect(seen).toEqual([]);
    for (let t = 0; t < 5; t += DT) step();
    expect(game.traffic.visits.given(v)).toBe(true);
  });

  test.each(SHOPS)('comes out of a %s and walks on when the car has gone', { timeout: 240_000 }, (key) => {
    const q = arrival(key);
    const { game, car, step, w } = q;
    expect(until(step, () => w.indoors, 150)).toBe(true);
    const [ix, iz] = behind(w.outing!.shop!.door);
    game.traffic.release(car);
    const seen = watch(q);
    expect(until(step, () => !w.indoors, 120)).toBe(true);
    expect(seen.map((s) => s.what)).toEqual(['there']);
    expect(Math.hypot(seen[0]!.x - ix, seen[0]!.z - iz)).toBeLessThan(1);
    expect(until(step, () => w.outing === null, 20)).toBe(true);
    expect(w.active).toBe(true);
    const { x, z } = w.obj;
    expect(until(step, () => Math.hypot(w.obj.x - x, w.obj.z - z) > 4, 20)).toBe(true);
  });
});
