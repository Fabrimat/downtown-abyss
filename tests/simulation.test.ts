/** The moving parts: falling, streaming, traffic, trains, crews and whole runs. */
import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { ARCH, rooted, type ArchKey } from '../src/sim/archetypes';
import { Autoplayer } from '../src/sim/autoplayer';
import { Bodies, type HoleShape } from '../src/sim/bodies';
import { Game, NO_HOOKS } from '../src/sim/game';
import { ROADS, type Line, type Node } from '../src/sim/plan/net';
import { crossing, onward, radius, zone } from '../src/sim/plan/rails';
import { along, away } from '../src/sim/plan/shape';
import { boxAt } from '../src/sim/plan/waiting';
import { PHASE, signalPhase } from '../src/sim/signals';
import { CH } from '../src/sim/terrain';
import { Trains, type Train } from '../src/sim/trains';
import type { Car } from '../src/sim/traffic';
import { NULL_STAGE, State, World, chunkKey, type Obj } from '../src/sim/world';
import { DT, crossings, empty, findHalt, junctions, live, signalJunctions } from './places';

/** One city for all that is dropped: only its ground matters, and it takes a while to plan. */
const world = new World(1);

function drop(key: ArchKey, r: number, offset: number, seconds = 4): { eaten: Obj[]; body: Obj; bodies: Bodies } {
  const eaten: Obj[] = [];
  const bodies = new Bodies(world, (o) => eaten.push(o));
  const hole: HoleShape = { x: 0, z: 0, r, vx: 0, vz: 0 };
  const o = world.spawn(ARCH[key], offset, 0, 0.4, 1, 1, 1, 0xffffff, State.Still);
  bodies.add(o);
  for (let t = 0; t < seconds; t += DT) bodies.step(DT, hole, 1);
  return { eaten, body: o, bodies };
}

describe('falling', () => {
  test('everything that fits goes down, wherever it stands over the opening', { timeout: 180_000 }, () => {
    for (const key of Object.keys(ARCH) as ArchKey[]) {
      const need = ARCH[key].need;
      if (rooted(ARCH[key])) continue;
      for (const at of [0, 0.4, 0.8]) {
        const r = need * 1.02;
        const { eaten, bodies } = drop(key, r, r * at);
        expect(eaten.length, `${key} at ${at} R`).toBe(1);
        expect(bodies.count, `${key} still falling`).toBe(0);
      }
    }
  });

  test('what does not fit stays up', () => {
    for (const key of ['house', 'car', 'bench'] as ArchKey[]) {
      const { eaten, body } = drop(key, ARCH[key].need * 0.45, 0);
      expect(eaten).toHaveLength(0);
      expect(body.y).toBeGreaterThan(-0.6);
    }
  });

  test('something beside the hole rests on the ground', () => {
    const { eaten, body } = drop('crate', 2, 12);
    expect(eaten).toHaveLength(0);
    expect(Math.abs(body.y)).toBeLessThan(0.1);
    expect(body.state).toBe(State.Still);
  });

  test('a moving hole takes along what it caught', () => {
    const world = new World(1);
    let eaten = 0;
    const bodies = new Bodies(world, () => eaten++);
    const hole: HoleShape = { x: -3, z: 0, r: 2.5, vx: 9, vz: 0 };
    bodies.add(world.spawn(ARCH.car, 0, 0, 0, 1, 1, 1, 0, State.Still));
    for (let t = 0; t < 3; t += DT) {
      hole.x += hole.vx * DT;
      bodies.step(DT, hole, 1);
    }
    expect(eaten).toBe(1);
  });
});

/** Places where railways cross or part, with the lines that lead there from outside and the direction towards it. */
const places = (world: World): { node: Node; arms: { line: Line; dir: number }[] }[] => {
  const out = new Map<number, { node: Node; arms: { line: Line; dir: number }[] }>();
  for (const f of world.plan.around(-2500, -2500, 2500, 2500)) {
    for (const line of f.net.lines) {
      // Tracks inside a junction are closed for everybody else.
      if (line.kind !== 'rail' || !line.open) continue;
      for (const node of [line.a, line.b]) {
        if (!crossing(node)) continue;
        const z = zone(node);
        if (!out.has(z)) out.set(z, { node, arms: [] });
        out.get(z)!.arms.push({ line, dir: line.b === node ? 1 : -1 });
      }
    }
  }
  return [...out.values()].filter((p) => p.arms.length > 2);
};

test('long trains do not set out where only buffers are ahead', () => {
  let towards = 0;
  let sent = 0;
  for (const seed of [2, 3, 5, 7]) {
    const world = new World(seed);
    const ends = world.plan.around(-2500, -2500, 2500, 2500).flatMap((f) => f.net.lines.filter((l) => l.layout?.end));
    for (const l of ends.slice(0, 4)) {
      const trains = new Trains(world, new Rng(seed));
      const node = l.layout!.end > 0 ? l.a : l.b;
      // Out on the line, far enough from the hall that the buffers are not on the known path yet.
      const [, , dx, dz] = along(l.pts, l.length / 2);
      const f = -l.layout!.end;
      const env = { x: node.x + dx * f * 330, z: node.z + dz * f * 330, range: 30, tick: 0 };
      (world as unknown as { hidden: () => boolean }).hidden = () => true;
      for (let k = 0; k < 400; k++) {
        const t = trains.spawn(env, k % 2 ? 'freight' : 'passenger');
        if (!t) continue;
        sent++;
        const last = t.path.at(-1)!;
        let { line } = last;
        let at = last.dir > 0 ? line.b : line.a;
        let turns = t.path.some((q) => q.from + q.line.length > t.at && crossing(q.dir > 0 ? q.line.b : q.line.a));
        for (let n = 0; n < 60 && !turns; n++) {
          turns = crossing(at);
          const next = onward(line, at);
          if (!next) break;
          at = next.a === at ? next.b : next.a;
          line = next;
        }
        if (!turns) {
          towards++;
          expect(t.cars.length, `city ${seed}`).toBeLessThanOrEqual(6);
        }
        for (const o of [...t.cars, ...t.loads]) world.destroy(o);
        t.active = false;
        t.cars.length = 0;
        t.loads.length = 0;
      }
    }
  }
  expect(sent).toBeGreaterThan(50);
  // Short ones still go there, or this would prove nothing.
  expect(towards).toBeGreaterThan(10);
});

describe('railway crossings', () => {
  /** Smallest distance between two trains, measured at both ends and in the middle of all vehicles. */
  const between = (a: Train, b: Train): number => {
    const spots = (t: Train): [number, number][] => t.cars.flatMap((o) => [-5, 0, 5].map((k): [number, number] => [o.x + 2 * o.qw * o.qy * k, o.z + (1 - 2 * o.qy * o.qy) * k]));
    let best = Infinity;
    const other = spots(b);
    for (const [x, z] of spots(a)) for (const [u, v] of other) best = Math.min(best, Math.hypot(x - u, z - v));
    return best;
  };

  test.each(['retreat', 'runaway', 'forward'] as const)('are held by trains that move on: %s', { timeout: 150_000 }, (how) => {
    let met = 0;
    const bad: string[] = [];
    for (const seed of [2, 5, 7]) {
      const world = new World(seed);
      for (const { node, arms } of places(world).slice(0, 3)) {
        const pairs = arms.flatMap((a) => arms.filter((b) => b !== a).map((b) => [a, b] as const));
        for (const [n, [one, two]] of pairs.entries()) {
          for (let wait = (n % 3) * 1.5; wait < 12; wait += 4.5) {
            const trains = new Trains(world, new Rng(1));
            (trains as unknown as { timer: number }).timer = Infinity;
            // Everybody takes another way through the switches.
            (trains as unknown as { sent: number }).sent = n * 7 + wait;
            const env = { x: node.x, z: node.z, range: 5000, tick: 0 };
            // A long one that has just passed and comes back, or comes closer, perhaps without a locomotive.
            const long = how === 'retreat' ? trains.launch('freight', one.line, -one.dir, 9 * 12.7 + 25, 8)! : trains.launch('freight', one.line, one.dir, one.line.length - (how === 'runaway' ? 34 : 60), 8)!;
            if (how === 'retreat') long.retreat = true;
            if (how === 'runaway') long.runaway = true;
            long.v = how === 'retreat' ? 0 : how === 'runaway' ? 16 : 10;
            let other: Train | null = null;
            for (let t = 0; t < 45; t += DT) {
              // Its place in the list may be used again.
              if (!long.active) break;
              if (!other && t >= wait) other = trains.launch('passenger', two.line, two.dir, two.line.length - 90, 4);
              env.tick++;
              trains.update(DT, env);
              if (!other?.active || !long.active) continue;
              const d = between(long, other);
              if (d < 30) met++;
              if (d < 2) {
                bad.push(`city ${seed} at ${node.x.toFixed(0)},${node.z.toFixed(0)} after ${t.toFixed(1)} s, wait ${wait}, arms ${n}`);
                break;
              }
            }
            for (const t of trains.list) for (const o of [...t.cars, ...t.loads]) world.destroy(o);
            for (const o of [...world.strays]) world.destroy(o);
          }
        }
      }
    }
    expect(met).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});

describe('streaming', () => {
  test.each([
    [7, 20000],
    [3, 3000],
    [11, 60000],
  ])('never has to build a part of the plan in the middle of a step, city %i with %i t', (seed, mass) => {
    const game = new Game({ seed, stage: NULL_STAGE, mass, mode: 'sated' });
    game.prepare();
    let built = 0;
    const plan = game.world.plan as unknown as { begin(i: number, j: number): unknown };
    const begin = plan.begin.bind(plan);
    plan.begin = (i, j) => {
      built++;
      return begin(i, j);
    };
    const late: string[] = [];
    let ahead = 0;
    for (let t = 0; t < 40; t += DT) {
      built = 0;
      game.world.prepare(game.hole.x, game.hole.z, 2.5, () => 0);
      ahead += built;
      built = 0;
      game.mass = mass;
      if (game.choice) game.choose(game.choice[0]!);
      game.update(DT, t < 20 ? 1 : 0.3, t < 20 ? 0.2 : -1);
      if (built > 0) late.push(`${built} at ${game.hole.x.toFixed(0)},${game.hole.z.toFixed(0)}`);
    }
    expect(late).toEqual([]);
    expect(ahead).toBeGreaterThan(0);
  });

  test('loads what is near, forgets what is far and reuses objects', () => {
    const living = new Set<Obj>();
    let most = 0;
    const chunks = new Set<number>();
    const world = new World(5, {
      ...NULL_STAGE,
      added: (o) => {
        living.add(o);
        most = Math.max(most, living.size);
      },
      removed: (o) => void living.delete(o),
      chunkAdded: (c) => void chunks.add(c.key),
      chunkRemoved: (c) => void chunks.delete(c.key),
    });
    for (let x = 0; x < 9000; x += 7) {
      world.stream(x, x * 0.3, 90, 1);
      expect(world.chunkAt(x, x * 0.3), `ground under the hole at ${x}`).toBeDefined();
    }
    expect(chunks.size).toBe(world.chunks.size);
    expect(world.chunks.size).toBeLessThan(40);
    let n = 0;
    for (const c of world.chunks.values()) n += c.objs.filter(Boolean).length;
    expect(living.size).toBe(n);
    // Nothing is made anew while something lies in the pool.
    expect(world.allocated).toBe(most);
  });

  test('builds at most the budget per call', () => {
    const world = new World(5);
    world.stream(0, 0, 90, 1);
    expect(world.chunks.size).toBe(1);
    world.stream(0, 0, 90, 2);
    expect(world.chunks.size).toBe(3);
    expect(world.pending).toBeGreaterThan(0);
  });

  test('a chunk remembers what was taken', () => {
    const world = new World(5);
    world.stream(28, 28, 60, Infinity);
    const c = world.chunkAt(28, 28)!;
    const total = c.objs.length;
    expect(total).toBeGreaterThan(5);
    world.destroy(c.objs[3]!);
    world.destroy(c.objs[total - 1]!);
    world.stream(28 + CH * 30, 28, 60, Infinity);
    expect(world.chunkAt(28, 28)).toBeUndefined();
    world.stream(28, 28, 60, Infinity);
    const again = world.chunkAt(28, 28)!;
    expect(again.objs).toHaveLength(total);
    expect(again.objs[3]).toBeNull();
    expect(again.objs[total - 1]).toBeNull();
    expect(again.objs[4]).not.toBeNull();
  });

  test('chunk keys are unique on both sides of the origin', () => {
    const keys = new Set<number>();
    for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) keys.add(chunkKey(x, z));
    expect(keys.size).toBe(61 * 61);
    expect(chunkKey(900000, -900000)).not.toBe(chunkKey(900000, -899999));
  });
});

describe('traffic', () => {
  test('lights never let crossing roads, or cars and walkers, go at once', () => {
    const world = new World(3);
    for (const node of signalJunctions(world, 8)) {
      const seen = new Set<number>();
      for (let t = 0; t < 60; t += 0.1) seen.add(signalPhase(3, node.id, t));
      expect([...seen].sort()).toEqual([PHASE.first, PHASE.second, PHASE.walk, PHASE.clear]);
      const { arms } = world.cutter.junction(node);
      expect(new Set(arms.map((a) => a.group))).toEqual(new Set([PHASE.first, PHASE.second]));
    }
  });

  test('cars stay on roads, keep apart, respect red lights and closed barriers', { timeout: 150_000 }, () => {
    // Beside a level crossing near town, so that there are lights as well as barriers.
    const at = crossings(new World(11), 1)[0]!;
    const game = new Game({ seed: 11, x: at.x + 40, z: at.z + 40 });
    game.range = 130;
    game.prepare();
    let red = 0;
    let entered = 0;
    let lights = 0;
    let barred = 0;
    let overlaps = 0;
    let samples = 0;
    let onRails = 0;
    let off = 0;
    const turning = new Map<Car, boolean>();
    /** Whoever drove into a box for cyclists in the green, and at which junction: they leave it even if somebody held them up there. */
    const begun = new Map<Car, Node>();
    let late = 0;
    for (let k = 0; k < 60 * 90; k++) {
      // Keep the hole small, fed and still, so that it does not interfere.
      game.hunger = 80;
      game.attention = 0;
      game.update(DT, 0, 0);
      const cars = game.traffic.cars.filter((c) => c.active);
      for (const c of cars) {
        // Whoever stands in a car park is on no road.
        if (c.inside) continue;
        expect(ROADS[c.line.kind]).toBe(true);
        const inside = c.turn >= 0;
        if (!inside && c.swing === 0 && away(c.line.pts, c.obj.x, c.obj.z) > c.line.half + 0.6) off++;
        const node: Node = c.ahead;
        const j = game.world.cutter.junction(node);
        if (!inside && c.over && j.signal && boxAt(c.line, c.dir < 0) > 0 && signalPhase(game.seed, node.id, game.time) === j.arms.find((a) => a.line === c.line && a.start === c.dir < 0)!.group) begun.set(c, node);
        if (inside && turning.get(c) === false) {
          entered++;
          if (j.signal) {
            lights++;
            const green = j.arms.find((a) => a.line === c.line && a.start === c.dir < 0)!.group;
            // Whoever is at the line when the light changes rolls on, and is across before the others start: 1.6 s.
            if (signalPhase(game.seed, node.id, game.time) !== green && signalPhase(game.seed, node.id, game.time - 1.5) !== green) {
              if (begun.get(c) === node) late++;
              else red++;
            }
          }
          begun.delete(c);
        } else if (!inside && !c.pass) begun.delete(c);
        turning.set(c, inside);
        if (j.rail) {
          if (game.trains.closed(node)) barred++;
          for (const t of game.trains.list) {
            if (!t.active) continue;
            for (const o of t.cars) {
              const fx = 2 * (o.qx * o.qz + o.qw * o.qy);
              const fz = 1 - 2 * (o.qx * o.qx + o.qy * o.qy);
              const dx = c.obj.x - o.x;
              const dz = c.obj.z - o.z;
              if (Math.abs(dx * fx + dz * fz) < 7 && Math.abs(dx * fz - dz * fx) < 2) onRails++;
            }
          }
        }
      }
      if (k % 30 === 0) {
        for (let a = 0; a < cars.length; a++) {
          for (let b = a + 1; b < cars.length; b++) {
            samples++;
            const p = cars[a]!;
            const q = cars[b]!;
            if (Math.hypot(p.obj.x - q.obj.x, p.obj.z - q.obj.z) < 1.6) overlaps++;
          }
        }
      }
    }
    expect(entered).toBeGreaterThan(40);
    expect(lights).toBeGreaterThan(5);
    expect(barred, 'a car met closed barriers').toBeGreaterThan(0);
    expect(red).toBe(0);
    expect(late, 'held up in the box').toBeLessThan(lights / 5);
    expect(off).toBe(0);
    expect(onRails).toBe(0);
    expect(overlaps / samples).toBeLessThan(0.0005);
  });

  test('traffic keeps flowing', { timeout: 240_000 }, () => {
    // One accident beside the hole can hold up a whole street, so one city says little.
    const shares = [4, 5, 6].map((seed) => {
      const game = new Game({ seed });
      game.range = 110;
      game.prepare();
      let moved = 0;
      let n = 0;
      for (let k = 0; k < 60 * 90; k++) {
        game.hunger = 80;
        game.attention = 0;
        game.update(DT, 0, 0);
        if (k < 60 * 45) continue;
        for (const c of game.traffic.cars) {
          if (!c.active || c.inside) continue;
          n++;
          if (c.v > 1) moved++;
        }
      }
      return moved / n;
    });
    const told = shares.map((v) => v.toFixed(2)).join(', ');
    expect(Math.min(...shares), told).toBeGreaterThan(0.2);
    expect(shares.reduce((a, b) => a + b) / shares.length, told).toBeGreaterThan(0.3);
  });
});

describe('trains', () => {
  test('turn off at the switches, slowly, and some go straight on', () => {
    const world = new World(2);
    const used = new Set<Line>();
    let turned = 0;
    let straight = 0;
    for (const { node, arms } of places(world).slice(0, 4)) {
      for (const { line, dir } of arms) {
        const trains = new Trains(world, new Rng(1));
        (trains as unknown as { timer: number }).timer = Infinity;
        const env = { x: node.x, z: node.z, range: 5000, tick: 0 };
        for (let k = 0; k < 8; k++) {
          const t = trains.launch('passenger', line, dir, line.length - 90, 3)!;
          let bent = false;
          for (let s = 0; s < 40 && t.active; s += DT) {
            env.tick++;
            trains.update(DT, env);
            for (const l of t.path) {
              if (l.from > t.at + 6 || l.from + l.line.length < t.tail - 6 || radius(l.line) > 80) continue;
              used.add(l.line);
              bent = true;
              expect(t.v).toBeLessThan(10.5);
            }
          }
          if (bent) turned++;
          else straight++;
          for (const o of [...t.cars, ...t.loads]) world.destroy(o);
          t.active = false;
        }
      }
    }
    expect(used.size).toBeGreaterThan(2);
    expect(turned).toBeGreaterThan(20);
    expect(straight).toBeGreaterThan(10);
  });

  test('run on their line, stop at stations and close the crossings around them', () => {
    const { game, halt } = findHalt('rail');
    game.world.stream(halt.x, halt.z, 160, Infinity);
    const t = game.trains.launch('passenger', halt.line, halt.side, halt.s - 80, 4)!;
    let stopped = 0;
    let closed = 0;
    live(
      game,
      25,
      () => {
        if (!t.active) return true;
        if (t.v < 0.01) stopped += DT;
        for (const l of t.path) {
          const node = l.dir > 0 ? l.line.b : l.line.a;
          const d = l.from + l.line.length;
          if (d > t.at - 12.7 * 4 && d < t.at) {
            closed++;
            expect(game.trains.closed(node)).toBe(true);
          } else if (d > t.at + 100) expect(game.trains.closed(node)).toBe(false);
        }
        for (const o of t.cars) expect(Math.min(...t.path.map((l) => away(l.line.pts, o.x, o.z)))).toBeLessThan(2.5);
        return false;
      },
      ['trains'],
    );
    expect(stopped).toBeGreaterThan(3);
    expect(closed).toBeGreaterThan(0);
  });

  test('new trains never run into one another', () => {
    const { game, halt } = findHalt('rail');
    const env = { x: halt.x, z: halt.z, range: 120, tick: 0 };
    let sent = 0;
    for (let k = 0; k < 200; k++) if (game.trains.spawn(env, k % 2 ? 'freight' : 'passenger')) sent++;
    expect(sent).toBeGreaterThan(0);
    const cars = game.trains.list.filter((t) => t.active).map((t) => t.cars);
    for (let a = 0; a < cars.length; a++) {
      for (let b = a + 1; b < cars.length; b++) {
        for (const p of cars[a]!) for (const q of cars[b]!) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(4.2);
      }
    }
  });

  test('new trains leave the barriers time to come down', () => {
    let sent = 0;
    for (const seed of [3, 11]) {
      const world = new World(seed);
      for (const at of crossings(world, 3)) {
        const game = empty({ seed, x: at.x + 40, z: at.z + 40 });
        const env = { x: at.x + 40, z: at.z + 40, range: 120, tick: 0 };
        const near = [...junctions(game.world, env.x, env.z, 5)].filter((n) => n.lines.some((l) => l.kind === 'rail') && n.lines.some((l) => ROADS[l.kind]) && Math.hypot(n.x - env.x, n.z - env.z) < 150);
        for (let k = 0; k < 120; k++) {
          const t = game.trains.spawn(env, k % 2 ? 'freight' : 'passenger');
          if (!t) continue;
          sent++;
          for (const n of near) expect(game.trains.closed(n)).toBe(false);
          for (const o of t.cars) game.world.destroy(o);
          t.active = false;
        }
      }
    }
    // They still come.
    expect(sent).toBeGreaterThan(20);
  });

  test('losing a carriage leaves the rest rolling to a stop', () => {
    const { game, halt } = findHalt('rail');
    const { trains } = game;
    const t = trains.launch('gravy', halt.line, halt.side, halt.s, 5)!;
    const total = t.cars.length;
    expect(total).toBe(6);
    game.world.destroy(t.cars[2]!);
    trains.uncouple(t, 2);
    expect(t.cars).toHaveLength(2);
    const rest = trains.list.find((k) => k.active && k.runaway)!;
    expect(rest.cars).toHaveLength(total - 3);
    live(game, 10, () => !rest.active, ['trains']);
    expect(rest.active).toBe(false);
    expect(game.world.strays.filter((o) => o.arch === ARCH.gravy)).toHaveLength(total - 3);
  });
});

describe('a run', () => {
  test('is reproducible', () => {
    const play = (): string => {
      const game = new Game({ seed: 33 });
      const auto = new Autoplayer(game);
      game.prepare();
      for (let k = 0; k < 30 * 40; k++) {
        auto.update(1 / 30);
        game.update(1 / 30, auto.ix, auto.iz);
      }
      return JSON.stringify([game.score, game.hole, game.counts, game.hunger, game.level]);
    };
    expect(play()).toBe(play());
  });

  test('ends when nobody eats, with a warning first', () => {
    const calls: string[] = [];
    const game = new Game({ seed: 1, hooks: { ...NO_HOOKS, closing: (on) => void calls.push(`closing ${on}`), over: () => void calls.push('over') } });
    game.prepare();
    // Stand still: eat nothing worth living on.
    for (let k = 0; k < 60 * 200 && !game.over; k++) {
      game.update(DT, 0, 0);
      if (game.choice) game.choose(game.choice[0]!);
    }
    expect(game.over).toBe(true);
    expect(calls.at(-1)).toBe('over');
    expect(calls).toContain('closing true');
    const { time } = game;
    game.update(DT, 1, 0);
    expect(game.time, 'nothing moves after the end').toBe(time);
  });

  test('waits for a choice on level up and applies it', () => {
    const game = new Game({ seed: 1 });
    game.prepare();
    game.mass = 60;
    const crumb = game.world.spawn(ARCH.can, game.hole.x, game.hole.z, 0, 1, 1, 1, 0, State.Still);
    game.world.abandon(crumb);
    for (let k = 0; k < 120 && !game.choice; k++) game.update(DT, 0, 0);
    expect(game.choice).toHaveLength(3);
    const { time } = game;
    game.update(DT, 1, 0);
    expect(game.time).toBe(time);
    game.choose(game.choice![0]!);
    expect(game.owned.size).toBe(1);
  });

  test('gulping costs hunger, has a cooldown and pulls food in', () => {
    const results: boolean[] = [];
    const game = new Game({ seed: 1, hooks: { ...NO_HOOKS, gulp: (ok) => void results.push(ok) } });
    game.prepare();
    game.hunger = 50;
    game.gulp();
    game.gulp();
    expect(results).toEqual([true, false]);
    expect(game.hunger).toBe(47);
  });

  test('works the same very far from the start', () => {
    const game = new Game({ seed: 6, x: 2_000_010, z: -3_000_010 });
    const auto = new Autoplayer(game);
    game.prepare();
    for (let k = 0; k < 30 * 60 && !game.over; k++) {
      auto.update(1 / 30);
      game.update(1 / 30, auto.ix, auto.iz);
      expect(game.world.chunkAt(game.hole.x, game.hole.z)).toBeDefined();
    }
    expect(game.score).toBeGreaterThan(100);
  });
});
