/** Bus and tram stops on streets with cycle paths: an island with the path behind it, or a path that rises to the pavement. TELL=1 prints what was seen. */
import { describe, expect, test } from 'vitest';
import { sunk } from '../src/sim/boxes';
import type { Cycle } from '../src/sim/cycles';
import type { Game } from '../src/sim/game';
import type { Halt } from '../src/sim/halts';
import type { Walker } from '../src/sim/people';
import { BEND, CROSS, ISLE, LANESIDE, PLATFORM, SLIM, SWING, TRACKSIDE, ZEBRA, crossAt, edge, front, pathAt } from '../src/sim/plan/bays';
import type { Line } from '../src/sim/plan/net';
import { laneFor } from '../src/sim/plan/profile';
import { along, locate } from '../src/sim/plan/shape';
import { WALK, clearance, laneAt, ride } from '../src/sim/plan/streets';
import { CH } from '../src/sim/terrain';
import { PULLED } from '../src/sim/towing';
import { SOFT, type Car } from '../src/sim/traffic';
import type { Tram } from '../src/sim/trams';
import { World } from '../src/sim/world';
import { driver, empty, linesAround, massFor } from './places';

const TELL = process.env['TELL'];
const SEEDS = (process.env['SEEDS'] ?? '1,9,21').split(',').map(Number);
const DT = 1 / 30;

describe.each(SEEDS)('stops beside cycle paths in city %i', (seed) => {
  const { cutter } = new World(seed);
  const lines = [...linesAround({ cutter }, 0, 0, 20)];

  test('are all of one of the two kinds, with a path that goes on without a gap', () => {
    const seen = { island: 0, raised: 0, tram: 0, plain: 0 };
    for (const l of lines) {
      const stops = [...cutter.halts(l), ...cutter.tramStops(l)];
      const bays = cutter.bays(l);
      if (!laneFor(l, 'cycle')) {
        expect(bays).toHaveLength(0);
        seen.plain += stops.length;
        continue;
      }
      expect(bays.map((b) => [b.side, b.s])).toEqual(stops.map((h) => [h.side, h.s]));
      seen.tram += cutter.tramStops(l).length;
      for (const b of bays) {
        seen[b.island ? 'island' : 'raised']++;
        const { at } = laneFor(l, 'cycle')!;
        // Where the path begins and ends it is where it always is, and nowhere does it jump.
        for (const s of [clearance(l, true), l.length - clearance(l, false)]) expect(pathAt(l, b.side, s, bays)).toBeCloseTo(at, 5);
        for (let s = 1; s < l.length; s++) expect(Math.abs(pathAt(l, b.side, s, bays) - pathAt(l, b.side, s - 1, bays))).toBeLessThan(0.45);
        if (!b.island) continue;
        // There is an island between the road and the path, and room for people behind the path.
        const mid = pathAt(l, b.side, b.s, bays);
        expect(mid - SLIM / 2 - edge(l)).toBeGreaterThan(1.9);
        expect(l.half + WALK - mid - SLIM / 2).toBeGreaterThan(0.7);
        // Nobody who waits there stands on the road, nor does the way behind it belong to the cars.
        const [x, z] = ride(l, 1, b.s, b.side * (front(l, b) + 0.6));
        if (cutter.lines(x, z).filter((q) => q !== l).every((q) => locate(q.pts, x, z)[0] > q.half)) expect(cutter.onRoad(x, z)).toBe(false);
        const [px, pz] = ride(l, 1, b.s, b.side * mid);
        expect(cutter.ridden(px, pz)).toBe(true);
      }
    }
    if (TELL) console.log(`STOPS city ${seed}: ${JSON.stringify(seen)}`);
    expect(seen.island + seen.raised).toBeGreaterThan(0);
  });

  test('keep the path free of everything that stands along the street', () => {
    let n = 0;
    let looked = 0;
    for (const l of lines) {
      for (const b of cutter.bays(l)) {
        if (!b.island || n > 12) continue;
        n++;
        const [x, z] = along(l.pts, b.s);
        const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
        for (let i = -1; i <= 1; i++) {
          for (let j = -1; j <= 1; j++) {
            for (const it of cutter.cut(cx + i, cz + j).items) {
              if (it.arch.cat === 'people' || it.arch.key === 'tramwire') continue;
              const [d, s, side] = locate(l.pts, it.x, it.z);
              if (side !== b.side || Math.abs(s - b.s) > ISLE + SWING * 0.7) continue;
              looked++;
              const thick = Math.min(it.arch.w * it.sx, it.arch.d * it.sz) / 2;
              const by = Math.abs(d - pathAt(l, side, s, [b]));
              if (d < l.half + WALK) expect(by, `${it.arch.key} at ${it.x.toFixed(1)}, ${it.z.toFixed(1)}`).toBeGreaterThan(SLIM / 2 + Math.min(thick, 0.2));
              // Nor does anything stand on the crossing.
              if (d < l.half + WALK) expect(Math.abs(s - crossAt(b)) < ZEBRA * 0.7 && it.arch.key !== 'busstop' && (!b.deck || d > TRACKSIDE), it.arch.key).toBe(false);
            }
          }
        }
      }
    }
    if (n > 0) expect(looked).toBeGreaterThan(n);
  });
});

interface Seen {
  touched: string[];
  passed: number;
  waited: number;
  over: number;
  open: number;
  /** Cyclists who come from behind the tram and ride past while the doors are open. */
  along: number;
  berth: string[];
}

/** A stop at which buses or trams arrive while cyclists ride past. */
function busy(game: Game, halt: Halt, seconds: number): Seen {
  const seen: Seen = { touched: [], passed: 0, waited: 0, over: 0, open: 0, along: 0, berth: [] };
  const { line, side } = halt;
  const b = halt.bay!;
  const at = pathAt(line, side, b.s, [b]);
  const enter = (game.cycles as unknown as { enter(kind: object, line: Line, dir: number, s: number, off: number, top: number, from: number, env: object): Cycle | null }).enter.bind(game.cycles);
  const crossed = new Set<object>();
  const paused = new Set<object>();
  const past = new Set<object>();
  const along = new Set<object>();
  const behind = new Set<object>();
  let bus: Car | null = null;
  let tram: Tram | null = null;
  let nextBus = 2;
  let nextBike = 0;
  game.mass = massFor(0.3);
  game.range = 90;
  // Nobody else drives here: a bus must not begin on top of a car.
  Object.defineProperty(game.traffic, 'target', { get: () => 0, set: () => undefined });
  for (let t = 0; t < seconds; t += DT) {
    if (t > nextBike) {
      nextBike = t + 4;
      const s = Math.max(clearance(line, side > 0) + 2, halt.s - 32);
      enter({ key: 'cycle', tints: [0xffffff] }, line, side, s, laneFor(line, 'cycle')!.at, 4.6, 0, { x: game.hole.x, z: game.hole.z, range: 200 });
    }
    const start = Math.max(clearance(line, side > 0) + 7, halt.s - 24);
    if (t > nextBus && !(bus?.active && bus.line === line) && !(tram?.active && tram.path.some((p) => p.line === line))) {
      nextBus = t + 24;
      if (halt.kind === 'tram') tram = game.trams.launch(line, side, halt.s - 4);
      else {
        bus = driver(game, 'bus', line, side, start, line.lanes - 1);
        bus.obj.riders = 9;
      }
      // Some wait for it already.
      const people = game.people as unknown as { slot(): object | null; stand(w: object, h: Halt): boolean };
      for (let k = 0; k < 4; k++) {
        const w = people.slot();
        if (w) people.stand(w, halt);
      }
    }
    game.hunger = 90;
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.decline();
    const open = halt.kind === 'tram' && tram?.active === true && tram.halt === halt && tram.dwell > 0.5;
    if (open) seen.open += DT;
    if (TELL && tram && Math.floor(t / 4) > Math.floor((t - DT) / 4)) console.log(`=tram ${t.toFixed(0)} active ${tram.active} v ${tram.v.toFixed(1)} dwell ${tram.dwell.toFixed(1)} waited ${tram.waited.toFixed(1)} at ${tram.at.toFixed(1)} tail ${tram.tail.toFixed(1)} here ${tram.path.some((p) => p.line === line)}`);
    if (bus?.active && bus.line === line && bus.dwell > 0.5) {
      seen.open += DT;
      // At the kerb, and not on the path. A hand further over after it has made room for a siren: cyclists keep four times as much.
      const out = laneAt(line, bus.lane) + bus.pull + bus.obj.arch.w / 2;
      if (out > edge(line) + 0.1 || out < edge(line) - 0.75) seen.berth.push(`${out.toFixed(2)} side ${bus.side.toFixed(2)} pull ${bus.pull.toFixed(2)} v ${bus.v.toFixed(1)}`);
    }
    for (const w of game.people.list) {
      if (!w.active || w.mode === 'fly' || w.mode === 'down') continue;
      const [d, s, on] = locate(line.pts, w.obj.x, w.obj.z);
      if (on !== side || Math.abs(s - b.s) > ISLE + SWING) continue;
      if (Math.abs(d - at) < 0.6) crossed.add(w.obj);
      for (const c of game.cycles.list) {
        // Whoever runs for their life does not look, and may run into somebody from the side.
        if (w.mode !== 'flee' && c.active && c.line === line && c.turn < 0 && sunk(c.box, w.obj.x, w.obj.z, 0.2) > 0.02) seen.touched.push(`${t.toFixed(1)} s ${w.mode} at ${(s - b.s).toFixed(1)}, ${d.toFixed(2)} v ${c.v.toFixed(1)} ${w.cross ? 'crossing ' : ''}${w.halt ? 'to the stop ' : ''}${w.via.length / 2} to ${w.via.slice(-2).map((q) => q.toFixed(1)).join(',')} from ${w.obj.x.toFixed(1)},${w.obj.z.toFixed(1)}`);
      }
    }
    for (const c of game.cycles.list) {
      if (!c.active || c.line !== line || c.dir !== side || c.turn >= 0) continue;
      const s = side > 0 ? c.s : line.length - c.s;
      const by = (s - b.s) * side;
      if (by < 0 && by > -ISLE - SWING && c.v < 0.1) paused.add(c.obj);
      if (by > 8) past.add(c.obj);
      if (!open) behind.clear();
      else if (by < -tram!.len / 2 - 1.5) behind.add(c.obj);
      // Whoever had to wait for the tram would stop behind its tail.
      else if (by > 3 - tram!.len / 2 && behind.has(c.obj)) along.add(c.obj);
    }
  }
  seen.passed = past.size;
  seen.waited = paused.size;
  seen.over = crossed.size;
  seen.along = along.size;
  return seen;
}

/** A stop of one kind, with room for a bus in front of it. The plan is asked first: a whole city for every stop would take minutes. */
function place(island: boolean, fits: (l: Line, trams: boolean) => boolean): { game: Game; halt: Halt } {
  for (const seed of [21, 1, 7, 31, 5, 11]) {
    const { cutter } = new World(seed);
    for (const l of linesAround({ cutter }, 0, 0, 20)) {
      // Where barriers close, everybody may stand for a minute.
      if (!fits(l, cutter.tramStops(l).length > 0) || cutter.junction(l.a).rail || cutter.junction(l.b).rail) continue;
      const b = cutter.bays(l).find((q) => q.island === island && Math.min(q.s, l.length - q.s) > 30);
      if (!b) continue;
      const [x, z, dx, dz] = along(l.pts, b.s);
      const game = empty({ seed, x: x - dz * 28, z: z + dx * 28 });
      game.world.stream(x, z, 90, Infinity);
      for (const c of game.world.chunks.values()) {
        const halt = c.halts.find((h) => h.line.id === l.id && h.side === b.side);
        if (halt) return { game, halt };
      }
    }
  }
  throw new Error('no such stop');
}

describe.each([
  ['a bus stop with an island', true, (_: Line, trams: boolean) => !trams],
  ['a raised bus stop', false, (_: Line, trams: boolean) => !trams],
  ['a tram stop with an island', true, (_: Line, trams: boolean) => trams],
] as const)('%s', (name, island, fits) => {
  test('people get on and off, cyclists let them cross, and nobody touches anybody', { timeout: 120_000 }, () => {
    const { game, halt } = place(island, fits);
    // In 100 s a single tram stops, with its doors open for 8 to 12 s, and then often nobody comes from behind.
    const seen = busy(game, halt, halt.kind === 'tram' ? 300 : 100);
    if (TELL) console.log(`BUSY ${name}: ${JSON.stringify({ ...seen, touched: seen.touched.length, berth: seen.berth.length })} ${seen.touched.slice(0, 6).join('; ')} ${[...new Set(seen.berth)].slice(0, 6).join(' ')}`);
    expect(seen.touched).toEqual([]);
    expect(seen.berth).toEqual([]);
    expect(seen.open).toBeGreaterThan(5);
    expect(seen.over).toBeGreaterThan(3);
    expect(seen.passed).toBeGreaterThan(6);
    expect(seen.waited).toBeGreaterThan(0);
    // An island is there so that nobody on the path has to wait for the tram itself.
    if (island && halt.kind === 'tram') expect(seen.along).toBeGreaterThan(0);
  });
});

test('trams stop at a platform beside their track: cars drive around it, and stop for whoever crosses', { timeout: 120_000 }, () => {
  const { game, halt } = place(true, (_, trams) => trams);
  const { line, side } = halt;
  const b = halt.bay!;
  expect(b.deck).toBe(true);
  // Whoever waits there stands beside the track and not on the road.
  expect(locate(line.pts, halt.x, halt.z)[0]).toBeCloseTo(TRACKSIDE + 0.6, 1);
  expect(game.world.cutter.onRoad(halt.x, halt.z)).toBe(false);
  game.mass = massFor(0.3);
  game.range = 90;
  Object.defineProperty(game.traffic, 'target', { get: () => 0, set: () => undefined });
  const people = game.people as unknown as { slot(): Walker | null; stand(w: Walker, h: Halt): boolean; walkOn(w: Walker): void };
  const cars: Car[] = [];
  const past = new Set<Car>();
  const over = new Set<object>();
  const waited = new Set<Car>();
  let towed = false;
  const touched: string[] = [];
  let nextCar = 0;
  let nextWalk = 3;
  for (let t = 0; t < 150; t += DT) {
    if (t > nextCar) {
      nextCar = t + 7;
      const s = Math.max(clearance(line, side > 0) + 4, halt.s - 30);
      if (!cars.some((c) => c.active && c.line === line && c.turn < 0 && c.dir === side && c.s < s + 9)) {
        const c = driver(game, cars.length % 3 === 2 ? 'bus' : 'car', line, side, s);
        // One in three has a caravan, whose end swings in towards the platform.
        if (cars.length % 3 === 1) game.traffic.hitch(c, PULLED.tourer!);
        cars.push(c);
      }
    }
    if (t > nextWalk) {
      // Back from the platform to the pavement.
      nextWalk = t + 5;
      const w = people.slot();
      if (w && people.stand(w, halt)) people.walkOn(w);
    }
    game.hunger = 90;
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.decline();
    let busy = false;
    for (const w of game.people.list) {
      if (!w.active || w.mode === 'fly' || w.mode === 'down') continue;
      const [d, s, on] = locate(line.pts, w.obj.x, w.obj.z);
      if (on !== side || Math.abs(s - crossAt(b)) > ZEBRA + 1 || d < LANESIDE || d > line.half) continue;
      busy = true;
      over.add(w.obj);
      for (const c of cars) if (c.active && c.v > 0.3 && sunk(c.box, w.obj.x, w.obj.z, 0.2) > 0.02) touched.push(`${t.toFixed(1)} s somebody at ${(s - b.s).toFixed(1)}, ${d.toFixed(2)}`);
    }
    for (const c of cars) {
      if (!c.active || c.line !== line || c.turn >= 0) continue;
      const by = ((side > 0 ? c.s : line.length - c.s) - b.s) * side;
      if (by > PLATFORM) past.add(c);
      if (by > PLATFORM && c.tow) towed = true;
      if (busy && c.v < 0.2 && by < 0) waited.add(c);
      for (const { x, z, fx, fz, hw, hd } of c.tow ? [c.box, c.tow.box] : [c.box]) for (const f of [-1, 1]) {
        for (const r of [-1, 1]) {
          const [d, s, on] = locate(line.pts, x + fx * hd * f + fz * hw * r, z + fz * hd * f - fx * hw * r);
          if (on === side && Math.abs(s - b.s) < PLATFORM && d < LANESIDE - 0.08) touched.push(`${t.toFixed(1)} s a car on the platform at ${(s - b.s).toFixed(1)}, ${d.toFixed(2)}, pull ${c.pull.toFixed(2)}`);
        }
      }
    }
  }
  if (TELL) console.log(`DECK ${past.size} cars past, ${waited.size} waited, ${over.size} people over, touched ${touched.length}: ${touched.slice(0, 8).join('; ')}`);
  expect(touched).toEqual([]);
  expect(past.size).toBeGreaterThan(4);
  expect(towed, 'one of them with a caravan').toBe(true);
  expect(over.size).toBeGreaterThan(4);
  expect(waited.size).toBeGreaterThan(0);
});

test.each(['stands', 'drives on and stops'])('a car leaves the crossing to a platform free when the one in front %s', { timeout: 60_000 }, (how) => {
  const { game, halt } = place(true, (_, trams) => trams);
  const { line, side } = halt;
  const b = halt.bay!;
  game.mass = massFor(0.3);
  Object.defineProperty(game.traffic, 'target', { get: () => 0, set: () => undefined });
  // One of them ends up right behind the crossing for good, and another one arrives.
  const at = crossAt(b);
  const s = side > 0 ? at : line.length - at;
  const start = clearance(line, side > 0) + 3;
  let lead = how === 'stands' ? s + 6 : start + 8;
  const first = driver(game, 'car', line, side, lead);
  const cars: Car[] = [];
  let on = 0;
  for (let t = 0; t < 14; t += DT) {
    if (cars.length === 0) cars.push(driver(game, 'car', line, side, start));
    // The other one brakes as hard as everybody does.
    first.v = Math.min(6, Math.sqrt(2 * SOFT * Math.max(0, s + 6 - lead)));
    lead += first.v * DT;
    first.s = lead;
    game.hunger = 90;
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.decline();
    const c = cars[0]!;
    if (t > 8 && c.active && c.line === line && c.turn < 0 && Math.abs(c.s - s) < ZEBRA + c.len / 2) on++;
    if (t > 8) expect(c.v).toBeLessThan(0.1);
  }
  expect(on).toBe(0);
  expect(cars[0]!.line).toBe(line);
  // Close to it, and not far away.
  expect(s - ZEBRA - cars[0]!.s - cars[0]!.len / 2).toBeLessThan(2);
});

test('a car that waits for the hole leaves the crossing to a platform free', { timeout: 60_000 }, () => {
  const { game, halt } = place(true, (_, trams) => trams);
  const { line, side } = halt;
  const at = crossAt(halt.bay!);
  const s = side > 0 ? at : line.length - at;
  // It lies in the lane, a little behind the crossing.
  const [x, z] = ride(line, side, s + 5, laneAt(line, 0) + BEND);
  Object.defineProperty(game.traffic, 'target', { get: () => 0, set: () => undefined });
  const c = driver(game, 'car', line, side, clearance(line, side > 0) + 3);
  let on = 0;
  let still = 0;
  // Before it has had enough and tries another way.
  for (let t = 0; t < 6; t += DT) {
    [game.hole.x, game.hole.z] = [x, z];
    game.mass = massFor(1.2);
    game.hunger = 90;
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.decline();
    if (!c.active || c.line !== line || c.dir !== side || c.v > 0.1) continue;
    still++;
    if (Math.abs(c.s - s) < ZEBRA + c.len / 2) on++;
  }
  expect(still).toBeGreaterThan(30);
  expect(on).toBe(0);
});

// The smaller one is only reached where the lane really lies.
test.each([0.5, 0.9])('a bus that waits for a hole of %s m further on leaves the crossing free as well, and dares to go on in the end', { timeout: 60_000 }, (r) => {
  const { game, halt } = place(true, (_, trams) => trams);
  const { line, side } = halt;
  const at = crossAt(halt.bay!);
  const s = side > 0 ? at : line.length - at;
  // Ten metres are free between the crossing and the hole: too few to leave it, and more than from where it looks into a hole.
  const [x, z] = ride(line, side, s - ZEBRA - 0.6 + 10 + r + 1, laneAt(line, 0) + BEND);
  Object.defineProperty(game.traffic, 'target', { get: () => 0, set: () => undefined });
  const c = driver(game, 'bus', line, side, clearance(line, side > 0) + 6);
  c.v = 3;
  let on = 0;
  let still = 0;
  let past = false;
  for (let t = 0; t < 50 && !past; t += DT) {
    [game.hole.x, game.hole.z] = [x, z];
    game.mass = massFor(r);
    game.hunger = 90;
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.decline();
    if (!c.active || c.line !== line || c.dir !== side) break;
    past = c.s > s + ZEBRA + c.len / 2 + 1;
    if (c.v > 0.1) continue;
    still++;
    if (Math.abs(c.s - s) < ZEBRA + c.len / 2) on++;
  }
  expect(still * DT).toBeGreaterThan(10);
  expect(on).toBe(0);
  expect(past, 'it creeps on over a hole that is smaller than itself').toBe(true);
});

test('the last stop of a tram has a platform on the shortest streets as well', { timeout: 60_000 }, () => {
  const { cutter } = new World(11);
  // Between the junctions these four have hardly more room than a tram, its switch and a platform need.
  for (const [x, z] of [[4387, -2440], [6928, 5280], [-1021, -3829], [-1310, 791]] as const) {
    const ends = [...linesAround({ cutter }, x, z, 1)].filter((l) => cutter.tramStops(l).some((h) => h.last));
    expect(ends.some((l) => l.length < 80), `a short one near ${x},${z}`).toBe(true);
    for (const l of ends) expect(cutter.bays(l).map((b) => b.deck), `${l.length.toFixed(1)} m near ${x},${z}`).toEqual([true]);
  }
});

test('no island reaches into the way in to a park', () => {
  const seek = ({ cutter }: World): Line => [...linesAround({ cutter }, 0, 0, 20)].find((l) => (l.right ?? l.left) && cutter.bays(l).some((b) => b.island))!;
  const old = new World(1);
  const line = seek(old);
  const at = old.cutter.bays(line).find((b) => b.island)!;
  // The same city once more, with a park whose entrance is behind the end of that island.
  const { cutter } = new World(1);
  const l = [...linesAround({ cutter }, 0, 0, 20)].find((q) => q.id === line.id)!;
  (l.right ?? l.left)!.fair = { id: 0, x: 0, z: 0, dx: 1, dz: 0, line: l, side: at.side > 0 ? 1 : -1, s: at.s + 14.5, verge: 0 };
  const now = cutter.bays(l).find((b) => b.side === at.side && b.s === at.s);
  expect(now, 'the stop is still there').toBeDefined();
  expect(now!.island).toBe(false);
});

test('whoever gives up before the island stays on their side of the path, and from the island there is a way back', { timeout: 60_000 }, () => {
  const { game, halt } = place(true, (_, trams) => !trams);
  const { line, side } = halt;
  const b = halt.bay!;
  const people = game.people as unknown as { slot(): Walker | null; stand(w: Walker, h: Halt): boolean; walkOn(w: Walker): void };
  const by = (x: number, z: number): number => {
    const [d, s] = locate(line.pts, x, z);
    return d - pathAt(line, side, s, [b]);
  };
  for (const island of [false, true]) {
    const w = people.slot()!;
    expect(people.stand(w, halt)).toBe(true);
    if (!island) [w.obj.x, w.obj.z] = ride(line, 1, crossAt(b), side * (pathAt(line, side, crossAt(b), [b]) + SLIM / 2 + 0.5));
    expect(by(w.obj.x, w.obj.z) < 0).toBe(island);
    people.walkOn(w);
    const over = [];
    for (let k = 0; k < w.via.length; k += 2) if (Math.abs(locate(line.pts, w.via[k]!, w.via[k + 1]!)[1] - b.s) < ISLE) over.push(by(w.via[k]!, w.via[k + 1]!));
    expect(w.cross).toBe(island ? b : null);
    expect(over.some((q) => q < 0)).toBe(island);
    expect(over.some((q) => q > 0)).toBe(true);
  }
});

test('the crossing lies behind the queue and in front of the bend', () => {
  expect(CROSS - ZEBRA).toBeGreaterThan(2.5);
  expect(CROSS + ZEBRA).toBeLessThan(ISLE);
});
