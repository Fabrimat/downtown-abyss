/** Whoever parks in a small car park gets out, walks a little way along the pavement, and comes back to the car. */
import { describe, expect, test } from 'vitest';
import type { Game } from '../src/sim/game';
import { DOOR, passed, wayOut } from '../src/sim/outings';
import { away } from '../src/sim/plan/shape';
import { WALK } from '../src/sim/plan/streets';
import type { Car } from '../src/sim/traffic';
import type { Visit } from '../src/sim/visits';
import { State } from '../src/sim/world';
import { DT, driver, empty } from './places';
import { kindOf, nameOf, yardsOf, type Ground } from './yards';

const TELL = process.env['TELL'] === '1';
const LONG = 4.2;
const HALF = 0.95;
// The driver of a lorry stays at the dock.
const parks = [1, 2, 3, 5, 7].flatMap((s) => yardsOf(s, 1000, 3)).filter((g) => g.yard.needs.length === 0 && !['coach', 'mall', 'dock'].includes(kindOf(g)));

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
  /** A car on its way to a car park in a city where nobody else is. */
  function guest(g: Ground): { game: Game; car: Car; v: Visit; step: () => void } | null {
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
    return car.visit ? { game, car, v: car.visit, step } : null;
  }

  const until = (step: () => void, done: () => boolean, seconds: number): boolean => {
    for (let t = 0; t < seconds; t += DT) {
      if (done()) return true;
      step();
    }
    return done();
  };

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
