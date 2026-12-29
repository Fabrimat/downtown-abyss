/** People, buses and trains as state machines, and the question whether everybody eaten is counted. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Halt } from '../src/sim/halts';
import type { Walker } from '../src/sim/people';
import type { Line } from '../src/sim/plan/net';
import { along, away } from '../src/sim/plan/shape';
import { corner, laneAt, ride } from '../src/sim/plan/streets';
import { PHASE, signalPhase, walkLeft } from '../src/sim/signals';
import { CH } from '../src/sim/terrain';
import type { Car } from '../src/sim/traffic';
import type { Train, TrainKind } from '../src/sim/trains';
import { State, World, type Obj } from '../src/sim/world';
import { DT, clear, crossings, driver, empty, findHalt, live, massFor, onStreet, signalJunctions, walker } from './places';

/** People standing on a platform, waiting for a train. */
function queueUp(game: Game, halt: Halt, n: number): Walker[] {
  return Array.from({ length: n }, () => {
    const place = halt.claim(3);
    const at = (place - 5.5) * 1.45;
    const w = walker(game, halt.x + halt.ux * at, halt.z + halt.uz * at);
    w.halt = halt;
    w.place = place;
    w.deck = halt;
    w.base = 0.8;
    w.tx = w.obj.x;
    w.tz = w.obj.z;
    return w;
  });
}

/** Where a car begins: just past the junction behind it. */
function begin(game: Game, line: Line, len: number): number {
  return game.world.cutter.junction(line.a).arms.find((a) => a.line === line && a.start)!.clear + len / 2 + 1;
}

/** Position on the path of a train, and the track there. */
const track = (game: Game, t: Train, d: number): [number, number, number, number] =>
  (game.trains as unknown as { point(t: Train, d: number): [number, number, number, number] }).point(t, d);

describe('everybody counts', () => {
  test.each([0.85, 1.6, 2.5, 3.5, 6, 12, 20])('one person at a radius of %d m gives score, growth, food, chain and count', (r) => {
    let told = 0;
    const game = empty({ r, hooks: { swallowed: (_o, points, _m, _r, people) => void (told += points > 0 ? people : 0) } });
    for (const c of game.world.chunks.values()) for (const o of [...c.objs]) if (o) game.world.destroy(o);
    for (const o of [...game.world.strays]) game.world.destroy(o);
    game.density = 0;
    const { mass } = game;
    game.hunger = 50;
    walker(game, game.hole.x, game.hole.z);
    let chained = false;
    let fed = 0;
    for (let k = 0; k < 90 && game.counts.people === 0; k++) {
      game.choice = null;
      const before = game.hunger;
      game.update(DT, 0, 0);
      fed = game.hunger - before;
      chained ||= game.chain.has('people');
    }
    expect(game.counts.people).toBeGreaterThanOrEqual(1);
    expect(game.score).toBeGreaterThan(0);
    expect(game.mass).toBeGreaterThan(mass);
    expect(chained).toBe(true);
    expect(fed).toBeGreaterThan(0.1);
    expect(told).toBe(game.counts.people);
  });

  test.each(['walk', 'wait', 'flee', 'idle', 'queue', 'board', 'fly', 'down'] as const)('someone who is busy with "%s" goes down like anybody else', (mode) => {
    const { game, halt } = mode === 'queue' || mode === 'board' ? findHalt('bus') : { game: empty(), halt: null };
    game.mass = massFor(3);
    game.hole.r = 3;
    const w = walker(game, halt?.x ?? game.hole.x, halt?.z ?? game.hole.z);
    if (halt) {
      w.halt = halt;
      w.place = halt.claim(0);
    }
    if (mode === 'fly' || mode === 'down') {
      game.people.knock(w, 1, 0, 8);
      if (mode === 'down') live(game, 1, () => w.mode === 'down');
    }
    w.mode = mode;
    if (mode === 'down') w.timer = 9;
    game.hole.x = w.obj.x;
    game.hole.z = w.obj.z;
    const { obj } = w;
    game.density = 0;
    for (let k = 0; k < 150; k++) {
      game.update(DT, 0, 0);
      // No pause for mutations.
      game.choice = null;
    }
    expect(w.active && w.obj === obj, 'gone for good').toBe(false);
    expect(game.counts.people).toBeGreaterThanOrEqual(1);
    expect(halt?.mask ?? 0, 'nobody keeps a place in the queue').toBe(0);
  });

  test('a whole group counts one by one', () => {
    const game = empty({ r: 6 });
    game.density = 0;
    const before = game.counts.people;
    const group = Array.from({ length: 14 }, (_, k) => walker(game, game.hole.x + Math.cos(k) * 2, game.hole.z + Math.sin(k) * 2).obj);
    // Objects are pooled, so the kind has to be noted down on the spot.
    const eaten: Obj[] = [];
    let people = 0;
    game.hooks = { ...NO_HOOKS, swallowed: (o, _p, _m, _r, n) => ((people += n), void eaten.push(o)) };
    for (let k = 0; k < 150; k++) {
      game.choice = null;
      game.update(DT, 0, 0);
    }
    expect(group.every((o) => eaten.includes(o))).toBe(true);
    expect(game.counts.people - before).toBe(people);
    expect(people).toBeGreaterThanOrEqual(14);
  });

  test('people inside a car, a bus and a train go down with it', () => {
    for (const [key, riders] of [
      ['car', 2],
      ['bus', 13],
      ['carriage', 11],
      ['loco', 1],
    ] as const) {
      const game = empty({ r: 6 });
      for (const c of game.world.chunks.values()) for (const o of [...c.objs]) if (o) game.world.destroy(o);
      game.density = 0;
      game.traits.tremor = 0;
      const o = game.world.spawn(ARCH[key], game.hole.x, game.hole.z, 0, 1, 1, 1, 0, State.Still);
      o.riders = riders;
      game.world.abandon(o);
      let told = -1;
      let chained = false;
      game.hooks = { ...NO_HOOKS, swallowed: (e, _p, _m, _r, people) => void (e === o && ((told = people), (chained = game.chain.has('people')))) };
      for (let k = 0; k < 240 && told < 0; k++) {
        game.choice = null;
        game.update(DT, 0, 0);
      }
      expect(told, key).toBe(riders);
      expect(chained, key).toBe(true);
      expect(game.aboard, key).toBeGreaterThanOrEqual(riders);
      expect(game.counts.people, key).toBeGreaterThanOrEqual(riders);
    }
  });

  test('a standing person is eaten even when nobody else can start running', () => {
    const game = empty();
    for (const w of game.people.list) {
      const o = game.world.spawn(ARCH.person, game.hole.x + 60, game.hole.z, 0, 1, 1, 1, 0, State.Driven);
      Object.assign(w, { active: true, obj: o, mode: 'idle', timer: 99 });
    }
    const chunk = game.world.chunkAt(game.hole.x, game.hole.z)!;
    const p = game.world.spawn(ARCH.person, game.hole.x, game.hole.z, 0, 1, 1, 1, 0, State.Still);
    p.chunk = chunk;
    p.index = chunk.objs.push(p) - 1;
    for (let k = 0; k < 120; k++) game.update(DT, 0, 0);
    expect(game.counts.people).toBe(1);
  });
});

describe('pedestrians and cars', () => {
  test('there is only time to start crossing during the walk phase', () => {
    const world = new World(3);
    for (const node of signalJunctions(world, 5)) {
      let walking = 0;
      for (let t = 0; t < 60; t += 0.1) {
        const left = walkLeft(3, node.id, t);
        expect(left > 0).toBe(signalPhase(3, node.id, t) === PHASE.walk);
        if (left > 0) {
          walking++;
          for (let u = 0; u < left - 0.11; u += 0.1) expect([PHASE.walk, PHASE.clear]).toContain(signalPhase(3, node.id, t + u));
        }
      }
      expect(walking).toBeGreaterThan(50);
    }
  });

  test('somebody at a kerb waits for the walk phase before stepping out', () => {
    let waited = 0;
    for (const node of signalJunctions(new World(3), 6)) {
      const game = empty({ x: node.x + 40, z: node.z + 40 });
      const j = game.world.cutter.junction(game.world.cutter.lines(node.x, node.z).flatMap((l) => [l.a, l.b]).find((n) => n.id === node.id)!);
      const [x, z] = corner(j, 0);
      const [tx, tz] = corner(j, 1);
      const w = walker(game, x, z);
      Object.assign(w, { line: j.arms[1]!.line, over: j.node, road: 1, next: 1, waiting: true, heedless: false, tx, tz });
      let started = -1;
      live(
        game,
        45,
        (t) => {
          if (Math.hypot(w.obj.x - x, w.obj.z - z) > 0.01) started = t + DT;
          return started >= 0;
        },
        ['people'],
      );
      expect(started, `junction ${node.id}`).toBeGreaterThan(0);
      expect(signalPhase(game.seed, node.id, started), `junction ${node.id}`).toBe(PHASE.walk);
      if (started > 1) waited++;
    }
    expect(waited).toBeGreaterThan(2);
  });

  test('a driver who sees somebody in time stops, and later finds a way past', () => {
    const { game, line } = onStreet(3);
    const s0 = begin(game, line, ARCH.car.d);
    const c = driver(game, 'car', line, 1, s0);
    const sw = s0 + 18;
    const [x, z] = ride(line, 1, sw, laneAt(line, 0));
    const w = walker(game, x, z);
    w.mode = 'idle';
    w.timer = 1e9;
    let knocks = 0;
    game.people.onKnock = () => knocks++;
    let stopped = Infinity;
    let passed = Infinity;
    live(game, 30, (t) => {
      if (c.v < 0.1 && stopped === Infinity) stopped = sw - c.s;
      if ((c.line !== line || c.s > sw + 3) && passed === Infinity) passed = t;
      return passed < Infinity;
    });
    expect(knocks).toBe(0);
    expect(stopped).toBeGreaterThan(c.len / 2 + 0.4);
    expect(stopped).toBeLessThan(c.len / 2 + 3);
    expect(passed).toBeLessThan(20);
  });

  test('stepping out right in front of a car ends in the air, off the road, and mostly on two feet again', () => {
    let up = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { game, line } = onStreet(seed);
      const c = driver(game, 'car', line, 1, begin(game, line, ARCH.car.d) + 2);
      c.v = 9;
      live(game, DT);
      const sw = c.s + c.len / 2 + 1.2;
      const [wx, wz] = ride(line, 1, sw, laneAt(line, 0));
      const { x, z } = c.obj;
      const w = walker(game, wx, wz);
      w.mode = 'idle';
      w.timer = 1e9;
      let knocks = 0;
      game.people.onKnock = () => knocks++;
      let lay = false;
      live(game, 1.5, () => void (lay ||= w.mode === 'down'));
      expect(knocks, `seed ${seed}`).toBe(1);
      expect(lay, `seed ${seed}`).toBe(true);
      expect(game.world.cutter.onRoad(w.obj.x, w.obj.z), `seed ${seed}: not left lying on the road`).toBe(false);
      live(game, 7);
      if ((w.mode as string) !== 'down') up++;
      // The driver goes on as well.
      expect(Math.hypot(c.obj.x - x, c.obj.z - z), `seed ${seed}`).toBeGreaterThan(12);
    }
    expect(up).toBeGreaterThan(4);
    expect(up).toBeLessThan(12);
  });

  test('a wreck on the road is pushed aside or driven around', () => {
    for (const key of ['crate', 'carriage'] as const) {
      const { game, line } = onStreet(3);
      const c = driver(game, 'car', line, 1, begin(game, line, ARCH.car.d));
      live(game, DT);
      const [wx, wz] = ride(line, 1, c.s + 16, laneAt(line, 0));
      const wreck = game.world.spawn(ARCH[key], wx, wz, c.yaw + Math.PI / 2, 1.5, 1.5, 1.5, 0, State.Still);
      game.world.abandon(wreck);
      let still = 0;
      let worst = 0;
      let turned = false;
      live(game, 40, () => {
        still = c.active && c.v < 0.05 ? still + DT : 0;
        worst = Math.max(worst, still);
        turned ||= c.line === line && c.dir === -1;
        return !c.active || c.line !== line;
      });
      expect(worst, key).toBeLessThan(25);
      if (key === 'crate') expect(Math.hypot(wreck.x - wx, wreck.z - wz)).toBeGreaterThan(1);
      else expect(turned, 'turned round').toBe(true);
    }
  });

  test('a driver waits at a closed level crossing and goes on when it opens', () => {
    const node = crossings(new World(3), 1)[0]!;
    const game = empty({ x: node.x + 40, z: node.z + 40 });
    const arm = game.world.cutter.lines(node.x, node.z).find((l) => (l.a.id === node.id || l.b.id === node.id) && l.kind !== 'rail')!;
    const dir = arm.b.id === node.id ? 1 : -1;
    const j = game.world.cutter.junction(dir > 0 ? arm.b : arm.a);
    const enter = arm.length - j.arms.find((a) => a.line === arm)!.clear;
    const c = driver(game, 'car', arm, dir, enter - 20);
    let closed = true;
    game.trains.closed = () => closed;
    live(game, 12, undefined, ['traffic']);
    expect(c.line).toBe(arm);
    expect(c.turn).toBe(-1);
    expect(c.v).toBeLessThan(0.1);
    expect(c.s + c.len / 2).toBeLessThanOrEqual(enter);
    closed = false;
    live(game, 12, () => c.line !== arm, ['traffic']);
    expect(c.line).not.toBe(arm);
  });
});

describe('bus stops', () => {
  const stop = (): { game: Game; halt: Halt; bus: Car } => {
    // Room to pull in from a distance, and clear of both junctions.
    const { game, halt } = findHalt('bus', (h) => h.s >= 38 && h.line.length - h.s >= 22);
    const bus = driver(game, 'bus', halt.line, halt.side, halt.s - 20, halt.line.lanes - 1);
    return { game, halt, bus };
  };
  const queue = (game: Game, halt: Halt, n: number): Walker[] =>
    Array.from({ length: n }, () => {
      const w = walker(game, halt.x, halt.z);
      w.halt = halt;
      w.place = halt.claim(0);
      w.tx = halt.x;
      w.tz = halt.z;
      return w;
    });

  test('a bus pulls in, lets people off and on, and leaves with them', () => {
    const { game, halt, bus } = stop();
    const waiting = queue(game, halt, 4);
    let opened = 0;
    let off = 0;
    const alight = game.people.alight.bind(game.people);
    game.people.alight = (h, k, o) => {
      const ok = alight(h, k, o);
      if (ok) off++;
      return ok;
    };
    let left = false;
    live(game, 45, () => {
      if (bus.dwell >= 0) opened += DT;
      return (left = opened > 0 && bus.dwell < 0 && bus.v > 3);
    });
    expect(left).toBe(true);
    expect(opened).toBeGreaterThan(2.9);
    expect(opened).toBeLessThan(12);
    expect(off).toBeGreaterThan(0);
    const aboard = waiting.filter((w) => w.halt !== halt).length;
    expect(aboard).toBeGreaterThan(2);
    expect(bus.obj.riders).toBe(9 - off + aboard);
    expect(halt.mask.toString(2).replaceAll('0', '')).toHaveLength(4 - aboard);
  });

  test('when the shelter or the bus goes down halfway, everybody else walks on', () => {
    for (const victim of ['shelter', 'bus'] as const) {
      const { game, halt, bus } = stop();
      const waiting = queue(game, halt, 6);
      live(game, 45, () => bus.dwell > 0.5);
      expect(bus.dwell).toBeGreaterThan(0);
      if (victim === 'bus') {
        game.traffic.release(bus);
        game.world.destroy(bus.obj);
      } else game.world.destroy(halt.chunk.objs[halt.item]!);
      live(game, 6);
      expect(waiting.some((w) => w.active && w.mode === 'board'), `${victim}: nobody runs after a door that is gone`).toBe(false);
      if (victim === 'shelter') {
        expect(bus.dwell).toBe(-1);
        expect(halt.mask).toBe(0);
      } else {
        // Without another bus everybody loses patience. Later somebody may stroll by and wait again, even one of them.
        const left = new Set<Walker>();
        live(game, 85, () => {
          for (const w of waiting) if (w.halt !== halt) left.add(w);
          return left.size === waiting.length;
        });
        expect(left.size).toBe(waiting.length);
        // Every place that is taken belongs to somebody who is still there.
        let taken = 0;
        for (const w of game.people.list) if (w.active && w.halt === halt) taken |= 1 << w.place;
        expect(halt.mask).toBe(taken);
      }
    }
  });
});

describe('where people end up', () => {
  test('nobody hit by a train lands on the road of a level crossing', () => {
    const nodes = crossings(new World(3), 8);
    let tried = 0;
    for (const node of nodes) {
      const game = empty({ x: node.x + 40, z: node.z + 40 });
      const j = game.world.cutter.junction(game.world.cutter.lines(node.x, node.z).flatMap((l) => [l.a, l.b]).find((n) => n.id === node.id)!);
      const rail = j.node.lines.find((l) => l.kind === 'rail')!;
      const [, , rx, rz] = along(rail.pts, rail.a === j.node ? 0 : rail.length);
      for (const a of j.arms) {
        for (const side of [-1, 1]) {
          for (const dir of [-1, 1]) {
            const out = side * (a.half + 1.3);
            const w = walker(game, node.x + a.dx * 1.5 - a.dz * out, node.z + a.dz * 1.5 + a.dx * out);
            game.people.knock(w, rx * dir, rz * dir, 14);
            expect(game.world.cutter.onRoad(w.tx, w.tz, 0.2), `crossing at ${node.x.toFixed(0)},${node.z.toFixed(0)}`).toBe(false);
            game.people.release(w);
            game.world.destroy(w.obj);
            tried++;
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(20);
  });

  test('nobody floats after running away from a platform', () => {
    const { game, halt } = findHalt('rail');
    const deck = halt.chunk.objs[halt.item]!;
    // Away from the tracks.
    const nx = -halt.uz * halt.side;
    const nz = halt.ux * halt.side;
    const waiting = queueUp(game, halt, 6);
    let floated = '';
    let fled = 0;
    const watch = (): void => {
      for (const w of waiting) {
        if (!w.active) continue;
        if (w.mode === 'flee') fled++;
        const a = Math.abs((w.obj.x - deck.x) * halt.ux + (w.obj.z - deck.z) * halt.uz);
        const b = Math.abs((w.obj.x - deck.x) * nx + (w.obj.z - deck.z) * nz);
        if (w.mode !== 'flee' && w.base > 0.6 && !(a < 16 && b < 3.2)) floated = `${w.mode} at ${a.toFixed(1)}, ${b.toFixed(1)}`;
      }
    };
    // From behind, so that they run across the tracks, and then from the front.
    for (const side of [3, -3]) {
      game.hole.x = halt.x + nx * side;
      game.hole.z = halt.z + nz * side;
      live(game, 1.2, watch, ['people']);
      game.hole.x = halt.x + nx * 150;
      game.hole.z = halt.z + nz * 150;
      live(game, 25, watch, ['people']);
    }
    expect(fled).toBeGreaterThan(0);
    expect(floated).toBe('');
  });
});

describe('stations and freight', () => {
  const COACHES: Record<TrainKind, number> = { passenger: 4, freight: 8, gravy: 5, golden: 5 };
  /** A train some way before a station, on its way there. `middle` is where the station is on its path. */
  const rails = (kind: TrainKind): { game: Game; halt: Halt; t: Train; middle: number } => {
    const { game, halt } = findHalt('rail', (h) => h.line.length < 80);
    game.world.stream(halt.x, halt.z, 160, Infinity);
    // The middle of the train stops 7.65 m past the middle of the station.
    const s = halt.s + 7.65 - 90;
    const t = game.trains.launch(kind, halt.line, halt.side, s, COACHES[kind])!;
    return { game, halt, t, middle: halt.s };
  };

  test('a passenger train opens its doors at the platform, swaps people and leaves', () => {
    const { game, halt, t } = rails('passenger');
    const waiting = queueUp(game, halt, 5);
    let open = 0;
    let doors = 0;
    let left = false;
    let seen = 0;
    let boarded = 0;
    let shut = 0;
    let clearAhead = 0;
    // The first step of live() is number 1001.
    let tick = 1000;
    const enter = halt.leave.bind(halt);
    halt.leave = (place) => {
      // Whoever gives up a place while the doors are open and is gone afterwards went in.
      const w = waiting.find((k) => k.halt === halt && k.place === place);
      if (w?.mode === 'board') boarded++;
      enter(place);
    };
    live(game, 60, () => {
      tick++;
      if (t.dwell >= 0 && halt.doors > 0 && halt.openAt === tick) {
        open += DT;
        doors = Math.max(doors, halt.doors);
        const deck = halt.chunk.objs[halt.item]!;
        for (let k = 0; k < halt.doors; k++) expect(Math.abs((halt.doorX[k]! - deck.x) * halt.ux + (halt.doorZ[k]! - deck.z) * halt.uz)).toBeLessThan(15);
        // The roads behind the platform stay usable, those under the train do not.
        const tail = t.at - 12.7 * (t.cars.length - 1);
        for (const l of t.path) {
          const node = l.dir > 0 ? l.line.a : l.line.b;
          if (l.from > tail - 6 && l.from < t.at + 6) {
            shut++;
            expect(game.trains.closed(node), 'under the train').toBe(true);
          } else if (l.from > t.at + 12 || l.from < tail - 12) {
            clearAhead++;
            expect(game.trains.closed(node), 'away from the train').toBe(false);
          }
        }
      }
      seen = Math.max(seen, game.people.alive);
      return (left = open > 0 && t.v > 5);
    });
    expect(left).toBe(true);
    expect(shut).toBeGreaterThan(0);
    expect(clearAhead).toBeGreaterThan(0);
    expect(open).toBeGreaterThan(4.9);
    expect(open).toBeLessThan(14);
    expect(doors).toBeGreaterThan(1);
    expect(boarded, 'people on board').toBeGreaterThan(2);
    expect(seen).toBeGreaterThan(4);
  });

  test('a freight train is longer, slower and does not stop', () => {
    const p = rails('passenger').t;
    const { game, t } = rails('freight');
    expect(t.cars.length).toBeGreaterThan(7);
    expect(t.v).toBeLessThan(p.v);
    expect(t.loads.length).toBeGreaterThan(t.cars.length - 1);
    let slowest = Infinity;
    live(game, 25, () => {
      if (!t.active) return true;
      slowest = Math.min(slowest, t.v);
      for (const o of t.loads) expect(Math.hypot(o.x - o.carrier!.x, o.z - o.carrier!.z)).toBeLessThan(6);
      return false;
    });
    expect(slowest).toBeGreaterThan(9);
  });

  test('a hole that is far too small for the wagon still takes the freight, piece by piece', () => {
    const { game, t, middle } = rails('freight');
    clear(game);
    game.density = 0;
    game.range = 110;
    game.mass = massFor(3.2);
    game.hole.r = 3.2;
    // On the track, in the middle of the station.
    const [x, z] = track(game, t, t.path.find((l) => l.from + l.line.length > middle)!.from + middle);
    game.hole.x = x;
    game.hole.z = z;
    expect(ARCH.flatcar.need).toBeGreaterThan(3.2 * 1.12);
    const wagons = t.cars.length;
    const freight = new Set(t.loads);
    const eaten: Obj[] = [];
    game.hooks = { ...NO_HOOKS, swallowed: (o) => void eaten.push(o) };
    for (let k = 0; k < 60 * 22 && t.active; k++) {
      game.mass = massFor(3.2);
      game.choice = null;
      game.update(DT, 0, 0);
      if (t.active) expect(t.cars).toHaveLength(wagons);
    }
    expect(eaten.filter((o) => freight.has(o)).length).toBeGreaterThan(3);
  });

  test('losing a wagon spills its freight, the front goes on and the rest rolls out', () => {
    const { game, t } = rails('freight');
    const lost = t.cars[3]!;
    const on = t.loads.filter((o) => o.carrier === lost);
    live(game, 1);
    game.world.destroy(lost);
    game.trains.uncouple(t, 3);
    expect(on.every((o) => o.carrier === null)).toBe(true);
    const rest = game.trains.list.find((k) => k.runaway)!;
    let braked = Infinity;
    live(game, 20, () => {
      if (t.active) braked = Math.min(braked, t.v);
      return !rest.active && t.v > 8;
    });
    expect(braked, 'the driver feels the jolt').toBeLessThan(5);
    expect(rest.active).toBe(false);
    expect(game.world.strays.filter((o) => o.arch === ARCH.flatcar).length).toBeGreaterThan(2);
    expect(game.world.strays.every((o) => o.carrier === null)).toBe(true);
  });

  test('a train in front of a wreck backs away, and is abandoned when it cannot', () => {
    for (const trapped of [false, true]) {
      const { game, t } = rails('passenger');
      const wreck = (d: number): void => {
        const [x, z, dx, dz] = track(game, t, d);
        game.world.abandon(game.world.spawn(ARCH.carriage, x, z, Math.atan2(dx, dz), 1, 1, 1, 0, State.Still));
      };
      wreck(t.at + 150);
      let standing = 0;
      let worst = 0;
      let backed = false;
      let shut = false;
      const passengers = t.cars.reduce((n, o) => n + o.riders, 0);
      live(game, 120, () => {
        standing = t.active && Math.abs(t.v) < 0.05 && t.dwell < 0 ? standing + DT : 0;
        worst = Math.max(worst, standing);
        if (t.retreat && !backed) {
          backed = true;
          if (trapped) wreck(t.at - 12.7 * t.cars.length - 9);
        }
        if (t.retreat && t.v < -1) {
          const tail = t.at - 12.7 * (t.cars.length - 1);
          for (const l of t.path) if (l.from > tail - 14 && l.from < tail) shut ||= game.trains.closed(l.dir > 0 ? l.line.a : l.line.b);
        }
        return !t.active;
      });
      expect(backed).toBe(true);
      expect(t.active).toBe(false);
      expect(worst).toBeLessThan(20);
      if (trapped) {
        expect(game.people.count, 'passengers climbed out').toBeGreaterThan(3);
        expect(game.world.strays.reduce((n, o) => n + o.riders, 0) + game.people.count).toBeLessThanOrEqual(passengers);
      } else expect(shut, 'barriers also close for a train that backs up').toBe(true);
    }
  });

  test('a car stuck on the crossing is pushed off instead of being waited for', () => {
    const { game, t } = rails('freight');
    // The next level crossing on the way of the train.
    const leg = t.path.find((l) => {
      const node = l.dir > 0 ? l.line.b : l.line.a;
      const j = game.world.cutter.junction(node);
      return l.from + l.line.length > t.at + 20 && j.rail && j.arms.length > 0;
    })!;
    const node = leg.dir > 0 ? leg.line.b : leg.line.a;
    const [px, pz] = track(game, t, leg.from + leg.line.length);
    // Just short of the node, on the side where the train comes through.
    const stands = game.world.cutter.junction(node).arms.map((a) => ({ line: a.line, dir: a.start ? -1 : 1 }));
    const off = stands.map(({ line, dir }) => {
      const [x, z] = ride(line, dir, line.length - 2.3, laneAt(line, 0));
      return Math.hypot(x - px, z - pz);
    });
    const best = stands[off.indexOf(Math.min(...off))]!;
    const c = driver(game, 'car', best.line, best.dir, best.line.length - 2.3);
    c.v = 0;
    const { obj } = c;
    live(game, DT);
    // The engine has died.
    game.traffic.update = () => undefined;
    let waited = 0;
    live(game, 60, () => {
      if (t.active && t.v < 0.05) waited += DT;
      return !t.active;
    });
    expect(waited).toBeGreaterThan(4);
    expect(waited).toBeLessThan(12);
    expect(c.active).toBe(false);
    for (const l of game.world.cutter.lines(obj.x, obj.z)) if (l.kind === 'rail') expect(away(l.pts, obj.x, obj.z)).toBeGreaterThan(3.4);
  });
});

describe('a run without hunger', () => {
  test('never starves, offers nothing about hunger and still has the rest of the game', () => {
    const calls: string[] = [];
    const game = new Game({ seed: 1, mode: 'sated', hooks: { ...NO_HOOKS, closing: () => void calls.push('closing'), over: () => void calls.push('over') } });
    // Whoever only goes round in circles is plugged sooner or later, as the rules have it. That is not what this is about.
    game.crews.air.plugging = false;
    game.prepare();
    game.gulp();
    expect(game.gulpWait).toBeGreaterThan(0);
    const offered = new Set<string>();
    for (let k = 0; k < 60 * 240; k++) {
      if (k % 400 === 0) game.mass = game.mass * 1.25 + 20;
      // About a chunk per half turn, around the start.
      game.update(DT, Math.sin(k / 900), Math.cos(k / 900));
      if (game.choice) {
        for (const m of game.choice) offered.add(m.id);
        game.choose(game.choice[0]!);
      }
    }
    expect(game.hunger).toBe(100);
    expect(game.over).toBe(false);
    expect(calls).toEqual([]);
    expect(offered.size).toBeGreaterThan(6);
    expect(offered.has('digestion')).toBe(false);
    expect(game.score).toBeGreaterThan(0);
    expect(Number.isFinite(game.hole.x + game.hole.z)).toBe(true);
    expect(game.world.chunkAt(game.hole.x, game.hole.z)).toBeDefined();
    expect(Math.abs(game.hole.x)).toBeLessThan(400 * CH);
  });
});
