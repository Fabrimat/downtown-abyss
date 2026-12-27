/**
 * A vehicle moves sideways only by steering. Follows every vehicle through several cities, calm, with a hole that
 * drives about, with all sirens out and with the Department behind it. SEEDS and SECONDS make the runs longer,
 * TELL=1 prints the tables, RUNS=calm,sirens picks some of the runs.
 */
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { chassis, roll, settle, tilt, trail, Turnabout, veer, type Pose } from '../src/sim/steering';
import type { Car, TrafficEnv } from '../src/sim/traffic';
import { Watch, report, tally } from './overlaps';
import { empty } from './places';
import { play, slides, Slips, table, type Run } from './slides';

const DT = 1 / 30;
const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [7, 11, 21];
const SECONDS = Number(process.env['SECONDS'] ?? 60);
const TELL = Number(process.env['TELL'] ?? 0);
const RUNS = (process.env['RUNS']?.split(',') as Run[] | undefined) ?? (['calm', 'driving', 'sirens', 'chase'] as const);

describe('vehicles move sideways only by steering', () => {
  test.each(RUNS)('%s', { timeout: 3_600_000 }, (run) => {
    const out = slides();
    const hits = tally();
    for (const seed of SEEDS) play(run, seed, SECONDS, DT, (game) => [new Slips(game, out), ...(TELL ? [new Watch(game, hits)] : [])]);
    if (TELL) console.log(`${table(run, out)}\n${report(run, hits)}`);
    expect(out.kinds.size).toBeGreaterThan(4);
    for (const [what, r] of [...out.kinds, ...out.causes]) {
      // Whoever is hit may slide.
      if (what === 'accident') continue;
      const tell = `${what}, ${r.note}\n${table(run, out)}`;
      expect(r.above / r.time, tell).toBeLessThan(0.001);
      expect(r.standing, tell).toBeLessThan(0.02);
      // One or two steps may be a hair off where a bend begins.
      expect(r.back, `against its nose: ${tell}`).toBeLessThan(0.1);
    }
  });

  test.each([
    [7, 'tractor'],
    [1, 'harvester'],
  ] as const)('city %i: a %s drives up its row, and back in reverse', (seed, key) => {
    const { game, x, z } = field(seed, key);
    const out = slides();
    const slips = new Slips(game, out);
    let back = 0;
    for (let t = 0; t < 60; t += DT) {
      game.animals.update(DT, { x: x + 60, z, r: 1 }, 2000);
      if (game.animals.backing.length > 0) back += DT;
      slips.look(DT);
    }
    const r = out.kinds.get(key)!;
    expect(r.time).toBeGreaterThan(50);
    expect(back).toBeGreaterThan(5);
    expect(r.above).toBe(0);
    expect(r.back).toBe(0);
  });
});

/** A city around the first machine that has some way to go. */
function field(seed: number, key: ArchKey): { game: Game; x: number; z: number } {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  for (let r = 1; r < 45; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const it = cutter.cut(i, j).items.find((k) => k.arch.key === key && (k.roam ?? 0) > 6);
        if (it) return { game: empty({ seed, x: it.x + 60, z: it.z }), x: it.x, z: it.z };
      }
    }
  }
  throw new Error(`no ${key} in city ${seed}`);
}

const pose = (x = 0, z = 0, fx = 0, fz = 1): Pose => ({ x, z, fx, fz });

describe('steering', () => {
  test('the back follows the front, in however many steps', () => {
    const c = chassis(4.4);
    const once = pose();
    const often = pose();
    trail(once, c.rear, 0.8, 3);
    for (let k = 0; k < 100; k++) trail(often, c.rear, 0.008, 0.03);
    expect(often.fx).toBeCloseTo(once.fx, 6);
    expect(often.fz).toBeCloseTo(once.fz, 6);
    expect(Math.hypot(once.fx, once.fz)).toBeCloseTo(1, 9);
    // Towards where it goes, but not all the way at once.
    expect(once.fx).toBeGreaterThan(0.1);
    expect(once.fx / once.fz).toBeLessThan(0.8 / 3);
  });

  test('nobody changes lanes without driving', () => {
    const d = { off: 0, slope: 0 };
    veer(d, 3, 0, 0, chassis(4));
    expect(d).toEqual({ off: 0, slope: 0 });
  });

  test.each([
    [2, 1.2, 4],
    [9, 1.2, 4],
    [9, -3, 7],
    [13, -1.8, 5.6],
  ])('at %i m/s it gets %f m to the side in one smooth curve and straightens up again', (v, to, length) => {
    const c = chassis(length);
    const d = { off: 0, slope: 0 };
    let far = 0;
    let bend = 0;
    let metres = 0;
    while (metres < 120 && (d.off !== to || d.slope !== 0)) {
      const was = d.slope;
      veer(d, to, v * DT, v, c);
      if (d.slope !== 0) bend = Math.max(bend, Math.abs(d.slope - was) / (v * DT));
      far = Math.max(far, d.off / to);
      metres += v * DT;
    }
    expect(d).toEqual({ off: to, slope: 0 });
    // Never past its line, and never tighter than its wheels go.
    expect(far).toBeLessThan(1.05);
    expect(bend).toBeLessThanOrEqual(c.curve + 1e-9);
    expect(metres).toBeGreaterThan(v * 0.8);
    expect(metres).toBeLessThan(60);
  });

  test('where it straightens up is where it ends up', () => {
    const c = chassis(5);
    expect(settle({ off: 0.6, slope: 0.2 }, 8, c)).toBeGreaterThan(0.6);
    expect(settle({ off: 0.6, slope: 0 }, 8, c)).toBe(0.6);
  });

  test('in a curve and in reverse the rear axle only rolls', () => {
    const c = chassis(5);
    for (const ds of [0.05, -0.05]) {
      const p = pose();
      for (let k = 0; k < 200; k++) {
        const [x, z, fx, fz] = [p.x - p.fx * c.rear, p.z - p.fz * c.rear, p.fx, p.fz];
        roll(p, c, ds, c.curve);
        const dx = p.x - p.fx * c.rear - x;
        const dz = p.z - p.fz * c.rear - z;
        const [mx, mz] = [fx + p.fx, fz + p.fz];
        expect(Math.abs(dx * mz - dz * mx)).toBeLessThan(1e-9);
        expect(Math.sign(dx * mx + dz * mz)).toBe(Math.sign(ds));
      }
    }
  });

  test('a body that leans still points to where it drives', () => {
    const o = { qx: 0, qy: 0, qz: 0, qw: 1 };
    tilt(o, 1.1, 0.03);
    expect(2 * Math.atan2(o.qy, o.qw)).toBeCloseTo(1.1, 9);
    expect(Math.hypot(o.qx, o.qy, o.qz, o.qw)).toBeCloseTo(1, 9);
  });
});

describe('turning round', () => {
  /** Drives along z in the middle of its lane. Its right is towards -x, so the lane it wants is where x is positive. */
  const turn = (half: number, length: number, wide: number): { end: Turnabout; out: number; first: number } => {
    const end = new Turnabout();
    const c = chassis(length);
    const lane = half / 2;
    end.start(pose(-lane, 0), pose(0, 0), half, lane, wide, length, c, 0);
    let out = 0;
    let first = 0;
    for (let k = 0; k < 4000 && !end.done && !end.cramped; k++) {
      const { x, z, fx, fz, gear } = end;
      end.step(0.02);
      const dx = end.x - end.fx * c.rear - x + fx * c.rear;
      const dz = end.z - end.fz * c.rear - z + fz * c.rear;
      expect((dx * (end.fx + fx) + dz * (end.fz + fz)) * gear).toBeGreaterThan(0);
      if (k === 0) first = end.fx;
      for (const u of [-1, 1]) for (const w of [-1, 1]) out = Math.max(out, Math.abs(end.x + (end.fx * u * length) / 2 - (end.fz * w * wide) / 2) - half);
    }
    return { end, out, first };
  };

  test('on a wide road in one curve, nose first, into the other lane', () => {
    const { end, out, first } = turn(7.5, 4.2, 1.9);
    expect(end.done).toBe(true);
    expect(end.moves).toBe(1);
    // To the left, across the middle of the road.
    expect(first).toBeGreaterThan(0);
    expect(end.x).toBeGreaterThan(1);
    // The rest of the curve is an ordinary change of lanes.
    expect(end.fz).toBeLessThan(-0.6);
    expect(out).toBeLessThan(0.7);
  });

  test('on a narrow road in three moves, the second one in reverse', () => {
    const { end, out } = turn(3.6, 4.2, 1.9);
    expect(end.done).toBe(true);
    expect(end.moves).toBe(3);
    expect(end.x).toBeGreaterThan(0);
    expect(end.fz).toBeLessThan(-0.6);
    expect(out).toBeLessThan(0.8);
  });

  test('a bus has no room for that', () => {
    const { end } = turn(3.6, ARCH.bus.d, ARCH.bus.w);
    expect(end.done).toBe(false);
    expect(end.cramped).toBe(true);
  });

  /** Somebody alone on an open stretch of road. */
  function alone(key: ArchKey, kind: string): { game: Game; c: Car; env: TrafficEnv } {
    for (let seed = 1; seed < 20; seed++) {
      const game = new Game({ seed, relaxed: true });
      game.prepare();
      const { traffic } = game;
      const c = traffic.cars.find((k) => k.active && k.turn < 0 && k.obj.arch === ARCH[key] && k.line.kind === kind && k.s > 20 && k.s < k.line.length - 32);
      if (!c) continue;
      for (const o of traffic.cars) {
        if (o === c || !o.active) continue;
        game.world.destroy(o.obj);
        traffic.release(o);
      }
      traffic.target = 0;
      traffic.people = null;
      return { game, c, env: { x: c.obj.x + c.box.fx * 13, z: c.obj.z + c.box.fz * 13, r: 2, time: 0, range: 90, tick: 0, railClosed: () => false } };
    }
    throw new Error(`no ${key} on a ${kind}`);
  }

  test.each([
    ['car', 'street'],
    ['sedan', 'street'],
    ['taxi', 'street'],
    ['car', 'link'],
    ['van', 'link'],
  ] as const)('a %s on a %s in front of the hole ends up in the opposite lane, and never drives against its nose', (key, kind) => {
    const { game, c, env } = alone(key, kind);
    const { line, dir } = c;
    const out = slides();
    const slips = new Slips(game, out);
    let turned = 0;
    for (let t = 0; t < 60 && !(turned > 0 && c.swing === 0); t += DT) {
      game.traffic.update(DT, env);
      if (c.swing > 0) turned += DT;
      slips.look(DT);
    }
    expect(turned, 'it looked into the hole and did nothing').toBeGreaterThan(2);
    expect(c.line).toBe(line);
    expect(c.dir).toBe(-dir);
    for (let k = 0; k < 150; k++) {
      game.traffic.update(DT, env);
      slips.look(DT);
    }
    expect(Math.abs(c.pull)).toBeLessThan(1);
    const r = out.kinds.get(key)!;
    expect(r.back).toBe(0);
    expect(r.above).toBe(0);
  });

  test.each(['van', 'truck'] as const)('a %s waits where the street is too narrow for it to turn', (key) => {
    const { game, c, env } = alone(key, 'street');
    const { dir } = c;
    for (let t = 0; t < 30; t += DT) game.traffic.update(DT, env);
    expect(c.dir).toBe(dir);
    expect(c.v).toBeLessThan(0.1);
    // It goes on as soon as the hole has gone.
    env.x += 500;
    const { x, z } = c.obj;
    for (let t = 0; t < 5; t += DT) game.traffic.update(DT, { ...env, range: 900 });
    expect(Math.hypot(c.obj.x - x, c.obj.z - z)).toBeGreaterThan(5);
  });
});
