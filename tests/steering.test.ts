/**
 * A vehicle moves sideways only by steering. Follows every vehicle through several cities, calm, with a hole that
 * drives about, with all sirens out, with the Department behind it and with road blocks in front of many. SEEDS and SECONDS make the runs longer,
 * TELL=1 prints the tables, RUNS=calm,sirens picks some of the runs.
 */
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { laneAt, ride } from '../src/sim/plan/streets';
import { chassis, roll, settle, tilt, trail, Turnabout, veer, type Pose } from '../src/sim/steering';
import type { Car, TrafficEnv } from '../src/sim/traffic';
import { measure, Wall } from '../src/sim/solids';
import { State, type Obj } from '../src/sim/world';
import { Watch, report, tally } from './overlaps';
import { empty } from './places';
import { play, slides, Slips, table, TURNERS, type Run } from './slides';

const DT = 1 / 30;
const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [7, 11, 21];
const SECONDS = Number(process.env['SECONDS'] ?? 60);
const TELL = Number(process.env['TELL'] ?? 0);
const RUNS = (process.env['RUNS']?.split(',') as Run[] | undefined) ?? (['calm', 'driving', 'sirens', 'chase', 'blocks'] as const);

describe('vehicles move sideways only by steering', () => {
  test.each(RUNS)('%s', { timeout: 3_600_000 }, (run) => {
    const out = slides();
    const hits = tally();
    // Turning round is rare elsewhere, so this run sees more cities.
    const seeds = run === 'blocks' ? new Set([...SEEDS, 3, 5, 13, 14, 18, 20, 77, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) : SEEDS;
    for (const seed of seeds) play(run, seed, SECONDS, DT, (game) => [new Slips(game, out), ...(TELL ? [new Watch(game, hits)] : [])]);
    if (TELL) console.log(`${table(run, out)}\n${report(run, hits)}`);
    expect(out.kinds.size).toBeGreaterThan(4);
    expect(out.jumps).toEqual([]);
    // Nobody stands across the road for long.
    expect(out.slowest, table(run, out)).toBeLessThan(45);
    if (run === 'blocks') for (const alike of TURNERS) expect(alike.reduce((n, key) => n + (out.turns.get(key) ?? 0), 0), `${alike.join(' or ')}\n${table(run, out)}`).toBeGreaterThan(1);
    for (const [what, r] of [...out.kinds, ...out.causes]) {
      // Whoever is hit may slide.
      if (what === 'accident') continue;
      const tell = `${what}, ${r.note}\n${table(run, out)}`;
      expect(r.above / r.time, tell).toBeLessThan(0.001);
      expect(r.worst, tell).toBeLessThan(0.05);
      expect(r.standing, tell).toBeLessThan(0.02);
      // One or two steps may be a hair off where a bend begins.
      expect(r.back, `against its nose: ${tell}`).toBeLessThan(0.1);
    }
  });

  test.each([
    [7, 'tractor'],
    [1, 'harvester'],
  ] as const)('city %i: a %s drives up one row and down another one, and never backwards', { timeout: 60_000 }, (seed, key) => {
    const { game, x, z } = field(seed, key);
    const out = slides();
    const slips = new Slips(game, out);
    const looks = new Set<number>();
    for (let t = 0; t < 120; t += DT) {
      game.animals.update(DT, { x: x + 60, z, r: 1 }, 2000);
      expect(game.animals.backing).toEqual([]);
      for (const c of game.world.chunks.values()) for (const i of c.herd) {
        const o = c.objs[i];
        if (o?.arch.key === key) looks.add(Math.round(Math.atan2(2 * (o.qx * o.qz + o.qw * o.qy), 1 - 2 * (o.qx * o.qx + o.qy * o.qy))));
      }
      slips.look(DT);
    }
    const r = out.kinds.get(key)!;
    expect(r.time).toBeGreaterThan(50);
    // It has looked to all sides.
    expect(looks.size).toBeGreaterThan(5);
    expect(r.above).toBe(0);
    expect(r.wrung).toBe(0);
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
    // Whoever pulls a caravan does not turn round.
    // These are seldom there, so one of them takes the place of a car.
    const rare = key === 'truck' || key === 'foodtruck' || key === 'van';
    // Whatever is longer than a car cannot turn round between two kerbs that are 7.2 m apart. Every street is that
    // narrow, but some of the roads between the areas are wider.
    const least = kind === 'link' && ARCH[key].d > 5 ? 4.4 : 0;
    // The way back has to be long enough to straighten up before the next light, which stays red: time stands still here.
    const back = least > 0 ? 36 : 20;
    for (let seed = 1; seed <= 80; seed++) {
      const game = new Game({ seed, mode: 'sated' });
      game.prepare();
      const { traffic } = game;
      const c = traffic.cars.find((k) => k.active && !k.tow && k.turn < 0 && k.obj.arch === ARCH[rare ? 'car' : key] && k.line.kind === kind && k.line.half > least && k.s > back && k.s < k.line.length - 32);
      if (!c) continue;
      if (rare) {
        const { x, z } = c.obj;
        game.world.destroy(c.obj);
        c.obj = game.world.spawn(ARCH[key], x, z, c.yaw, 1, 1, 1, 0xffffff, State.Driven);
        c.len = ARCH[key].d;
        c.wide = ARCH[key].w;
        traffic.settleIn(c);
      }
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
    ['foodtruck', 'link'],
    ['truck', 'link'],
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

  /** Drives a car halfway round in front of the hole, and takes the hole away again. */
  function halfway(key: ArchKey, kind: string): { game: Game; c: Car; env: TrafficEnv } {
    const { game, c, env } = alone(key, kind);
    const [ux, uz] = [c.box.fx, c.box.fz];
    for (let t = 0; t < 60 && !(c.swing > 0 && c.box.fx * ux + c.box.fz * uz < 0.5); t += DT) game.traffic.update(DT, env);
    expect(c.swing).toBeGreaterThan(0);
    return { game, c, env: { ...env, x: env.x + 400, range: 900 } };
  }

  /** Something that lies in front of its bumper, or behind it, as close as that. */
  function drop(game: Game, c: Car, what: ArchKey, end: 1 | -1, apart = 0.5): Obj {
    const { box } = c;
    const d = (box.hd + ARCH[what].w / 2 + apart) * end;
    const o = game.world.spawn(ARCH[what], box.x + box.fx * d, box.z + box.fz * d, c.yaw + Math.PI / 2, 1, 1, 1, 0xffffff, State.Still);
    game.world.abandon(o);
    return o;
  }

  test.each([
    ['car', 'street', 'log', 20],
    ['taxi', 'street', 'haystack', 20],
    ['van', 'link', 'van', 20],
    ['car', 'street', 'truck', 40],
    ['car', 'link', 'truck', 40],
    ['van', 'link', 'truck', 40],
  ] as const)('a %s halfway round on a %s gets out between two of %s within %i seconds', (key, kind, what, most) => {
    const { game, c, env } = halfway(key, kind);
    // From 0.9 on drivers see it at all, and below 2.4 they soon push it aside.
    expect(ARCH[what].need).toBeGreaterThan(0.9);
    expect(ARCH[what].need < 2.4).toBe(most === 20);
    drop(game, c, what, 1);
    drop(game, c, what, -1);
    const out = slides();
    const slips = new Slips(game, out);
    const changes: number[] = [];
    let { gear } = c;
    let t = 0;
    for (; t < 90 && c.active && c.swing > 0; t += DT) {
      game.traffic.update(DT, env);
      game.bodies.step(DT, { x: 1e6, z: 1e6, r: 0.1, vx: 0, vz: 0 }, 1);
      slips.look(DT);
      if (c.gear !== gear && c.swing > 0) changes.push(t);
      ({ gear } = c);
    }
    expect(t, 'it stands across the road').toBeLessThan(most);
    expect(c.active, 'nothing here is worth a wreck').toBe(true);
    for (let k = 1; k < changes.length; k++) expect(changes[k]! - changes[k - 1]!, 'the white lights flicker').toBeGreaterThan(0.9);
    // And on it goes.
    const { x, z } = c.obj;
    for (let k = 0; k < 8 / DT; k++) game.traffic.update(DT, env);
    expect(Math.hypot(c.obj.x - x, c.obj.z - z)).toBeGreaterThan(5);
    expect(out.kinds.get(key)?.back ?? 0).toBe(0);
  });

  test('somebody who cannot get out at all is given up and becomes a wreck', () => {
    const { game, c, env } = halfway('car', 'street');
    // Nothing here can be pushed aside.
    game.traffic.shove = () => undefined;
    const { obj } = c;
    drop(game, c, 'truck', 1);
    drop(game, c, 'truck', -1);
    let t = 0;
    for (; t < 90 && c.active; t += DT) game.traffic.update(DT, env);
    expect(t).toBeLessThan(40);
    expect(game.world.strays).toContain(obj);
    expect(obj.state).toBe(State.Still);
  });

  test('a siren turns round in front of a road block, like everybody else', () => {
    const { game, c, env } = alone('sedan', 'street');
    const { dir } = c;
    c.duty = { x: c.obj.x + c.box.fx * 300, z: c.obj.z + c.box.fz * 300, near: 5, there: false };
    const [x, z, fx, fz] = ride(c.line, c.dir, c.s + 16, 0);
    game.world.abandon(game.world.spawn(ARCH.containers, x, z, Math.atan2(fx, fz), 1.2, 1, 1, 0xffffff, State.Still));
    const away = { ...env, x: env.x + 400, range: 900 };
    let t = 0;
    for (; t < 60 && c.swing === 0; t += DT) game.traffic.update(DT, away);
    expect(t).toBeLessThan(20);
    for (; t < 60 && c.swing > 0; t += DT) game.traffic.update(DT, away);
    expect(c.active).toBe(true);
    expect(c.dir).toBe(-dir);
  });

  test('a siren goes to the kerb for somebody on the wrong side, not over the pavement', () => {
    const { game, c, env } = alone('sedan', 'street');
    const { traffic } = game;
    c.duty = { x: c.obj.x + c.box.fx * 300, z: c.obj.z + c.box.fz * 300, near: 5, there: false };
    const facing = traffic.cars.find((o) => !o.active)!;
    Object.assign(facing, { active: true, line: c.line, dir: -c.dir, lane: 0, s: c.line.length - c.s - 14, len: ARCH.car.d, wide: ARCH.car.w, pull: -3.8, turn: -1, swing: 0, duty: null });
    facing.obj = game.world.spawn(ARCH.car, 0, 0, 0, 1, 1, 1, 0xffffff, State.Driven);
    traffic.settleIn(facing);
    facing.crash = 60;
    // And somebody in front, or it would stay in its lane anyway.
    const ahead = traffic.cars.find((o) => !o.active)!;
    Object.assign(ahead, { active: true, line: c.line, dir: c.dir, lane: 0, s: c.s + 22, len: ARCH.car.d, wide: ARCH.car.w, pull: 0, turn: -1, duty: null, crash: 60 });
    ahead.obj = game.world.spawn(ARCH.car, 0, 0, 0, 1, 1, 1, 0xffffff, State.Driven);
    traffic.settleIn(ahead);
    let most = 0;
    for (let t = 0; t < 8; t += DT) {
      traffic.update(DT, { ...env, x: env.x + 400, range: 900 });
      most = Math.max(most, c.side, c.pull);
    }
    expect(most).toBeLessThan(1.4);
  });

  test('nobody drives into the corner of a car that stands across the kerb', () => {
    const { game, c, env } = alone('car', 'street');
    const [obj, from] = [c.obj, c.s];
    const wall = { ...env, x: env.x + 400, range: 900 };
    // At every slant, reaching a little or a lot into the lane, and at any point of a step.
    for (const yaw of [0.5, 0.8, 1.1, 2.2]) {
      for (const beside of [2.1, 2.5, 2.9]) {
        for (const ahead of [14, 14.2, 14.4]) {
          Object.assign(c, { s: from, v: 7, stuck: 0, blocked: 0, faced: 0, pull: 0, side: 0, aim: 0 });
          Object.assign(c.drift, { off: 0, slope: 0 });
          game.traffic.settleIn(c);
          const [x, z, fx, fz] = ride(c.line, c.dir, c.s + ahead, laneAt(c.line, c.lane) + beside);
          const other = game.world.spawn(ARCH.car, x, z, Math.atan2(fx, fz) + yaw, 1, 1, 1, 0xffffff, State.Still);
          game.world.abandon(other);
          const box = measure(other, new Wall(other));
          let most = 0;
          // Until it has stopped. After a while it would push the other one aside.
          for (let t = 0; t < 3; t += DT) {
            game.traffic.update(DT, wall);
            most = Math.max(most, depth(c.box, box));
          }
          expect(c.obj).toBe(obj);
          expect(most, `${yaw} rad, ${beside} m beside, ${ahead} m ahead`).toBeLessThan(0.08);
          game.world.destroy(other);
        }
      }
    }
  });

  test('nobody keeps the white lights on while standing after a crash', () => {
    const { game, c, env } = alone('car', 'street');
    const away = { ...env, x: env.x + 400, range: 900 };
    c.retreat = 4;
    for (let k = 0; k < 10; k++) game.traffic.update(DT, away);
    expect(c.gear).toBe(-1);
    c.crash = 8;
    for (let k = 0; k < 100; k++) {
      game.traffic.update(DT, away);
      expect(c.gear).toBe(1);
    }
    // Once it moves again it goes on with what it was doing.
    for (let t = 0; t < 6 && c.gear > 0; t += DT) game.traffic.update(DT, away);
    expect(c.gear).toBe(-1);
  });

  test('a car that is used again keeps nothing of the one before', () => {
    const { game, c } = alone('car', 'street');
    c.out = -3;
    c.lost = c.jammed = c.past = 9;
    game.traffic.release(c);
    game.world.destroy(c.obj);
    for (const o of game.traffic.cars) if (o !== c) o.active = true;
    game.range = 120;
    const env = { x: game.hole.x, z: game.hole.z, r: 1, time: 0, range: 120, tick: 0, railClosed: () => false };
    for (let k = 0; k < 400 && !c.active; k++) game.traffic.spawn(env, 0.1);
    expect(c.active).toBe(true);
    expect(c.out).toBe(c.pull);
    expect([c.lost, c.jammed, c.past]).toEqual([0, 0, 0]);
  });

  test.each([0.2, 1, 2, 3, 4, 5, 6])('whoever is stopped after %f m of its way round changes gear once, not at every step', (metres) => {
    const about = new Turnabout();
    const c = chassis(4.2);
    about.start(pose(-1.8, 0), pose(0, 0), 3.6, 1.8, 1.9, 4.2, c, 0);
    for (let k = 0; k < metres * 50; k++) about.step(0.02);
    about.shift();
    let since = 0;
    for (let k = 0; k < 2000 && !about.done; k++) {
      const { gear } = about;
      since += about.step(0.02);
      if (about.gear === gear) continue;
      expect(since).toBeGreaterThan(0.5);
      since = 0;
    }
    expect(about.done).toBe(true);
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
