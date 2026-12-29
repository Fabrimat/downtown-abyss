/** The boxes for cyclists at lights: who stops where at red, and how they ride off. TELL=1 prints what was seen. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { depth } from '../src/sim/boxes';
import type { Cycle } from '../src/sim/cycles';
import type { Game } from '../src/sim/game';
import { CYCLING } from '../src/sim/plan/ground';
import type { Line, Node } from '../src/sim/plan/net';
import { laneFor } from '../src/sim/plan/profile';
import { along, inside } from '../src/sim/plan/shape';
import { clearance, junction } from '../src/sim/plan/streets';
import { BOX, boxAt, boxFrom } from '../src/sim/plan/waiting';
import { signalPhase } from '../src/sim/signals';
import { CH } from '../src/sim/terrain';
import { World } from '../src/sim/world';
import { driver, empty, junctions, linesAround, massFor } from './places';

const TELL = process.env['TELL'];
const SEEDS = (process.env['SEEDS'] ?? '1,7,21').split(',').map(Number);
const DT = 1 / 30;

test.each(SEEDS)('city %i has boxes at its lights where a cycle path leads into them and nowhere else, clear of tracks and stops', (seed) => {
  const { cutter } = new World(seed);
  /** The colour that one sees there. */
  const colour = (x: number, z: number): number => {
    const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
    const { polys: p } = cutter.cut(cx, cz);
    let top = -1;
    let seen = 0;
    for (let q = 0; q < p.length; q += 5 + p[q]! * 2) {
      if (p[q + 1]! < top || !inside(p.slice(q + 5, q + 5 + p[q]! * 2), x - cx * CH, z - cz * CH)) continue;
      top = p[q + 1]!;
      seen = p[q + 3]!;
    }
    return seen;
  };
  let n = 0;
  /** Lights at the end of a street that is long enough for one. */
  let lights = 0;
  const gaps: string[] = [];
  for (const l of linesAround({ cutter }, 0, 0, 14)) {
    for (const start of [true, false]) {
      const node = start ? l.a : l.b;
      cutter.junction(node);
      cutter.junction(start ? l.b : l.a);
      const deep = boxAt(l, start);
      const path = laneFor(l, 'cycle');
      const light = (l.kind === 'link' || l.kind === 'street') && junction(node).signal && l.length - clearance(l, true) - clearance(l, false) > 45;
      if (light) lights++;
      expect(deep > 0).toBe(light && path !== null);
      if (deep === 0 || !path) continue;
      n++;
      // The path goes on into the box without a gap, and no line lies across it.
      const [far, off] = [clearance(l, start), (start ? -1 : 1) * path.at];
      for (let s = far + 4; s < far + 6.5; s += 0.1) {
        const [x, z, dx, dz] = along(l.pts, start ? s : l.length - s);
        if (colour(x - dz * off, z + dx * off) !== CYCLING) gaps.push(`${x.toFixed(1)},${z.toFixed(1)}, ${(s - far).toFixed(1)} m from the junction`);
      }
      const track = laneFor(l, 'tram');
      if (track) expect(boxFrom(l)).toBeGreaterThan(track.at + track.wide / 2);
      // Room for two side by side.
      expect(path.at - boxFrom(l)).toBeGreaterThan(1.2);
      for (const b of cutter.bays(l)) if (b.island) expect(start ? b.s - clearance(l, true) : l.length - b.s - clearance(l, false)).toBeGreaterThan(BOX + 14);
    }
  }
  if (TELL) console.log(`BOXES city ${seed}: ${n} of ${lights} lights`);
  expect(gaps).toEqual([]);
  // Some cities have none near their middle. That there are any at all is what the light with a path below needs.
  expect(n).toBeLessThan(lights);
});

interface Seen {
  boxed: number;
  abreast: number;
  behind: number;
  /** Cars and cyclists that waited at the line itself. */
  carsAtLine: number;
  cyclesAtLine: number;
  inBox: string[];
  touched: string[];
  first: number;
  second: number;
}

/** A light with cyclists and cars on their way to it, for some rounds. */
function watch(game: Game, line: Line, dir: number, node: Node, seconds: number): Seen {
  const seen: Seen = { boxed: 0, abreast: 0, behind: 0, carsAtLine: 0, cyclesAtLine: 0, inBox: [], touched: [], first: 0, second: 0 };
  const { cutter } = game.world;
  const arms = cutter.junction(node).arms;
  const arm = arms.find((a) => a.line === line && a.start === dir < 0)!;
  const enter = (game.cycles as unknown as { enter(kind: object, line: Line, dir: number, s: number, off: number, top: number, from: number, env: object): Cycle | null }).enter.bind(game.cycles);
  const end = line.length - arm.clear;
  const off = laneFor(line, 'cycle')?.at ?? line.half - 0.42;
  const waited = new Set<object>();
  const still = new Map<object, number>();
  let bike = 0;
  let car = 6;
  let wasGreen = true;
  let rode: object[] = [];
  let drove = false;
  let caught = new Set<object>();
  game.range = 90;
  for (let t = 0; t < seconds; t += DT) {
    const green = signalPhase(game.world.seed, node.id, game.time) === arm.group;
    // Not on top of a queue that reaches this far.
    if (!green && t > bike && game.cycles.list.every((c) => !c.active || c.line !== line || c.dir !== dir || Math.abs(c.s - end + 16) > 7)) {
      bike = t + 1.5;
      enter({ key: 'cycle', tints: [0xffffff] }, line, dir, end - 16, off, 4.6, 0, { x: game.hole.x, z: game.hole.z, range: 200 });
    }
    if (!green && t > car) {
      car = t + 5;
      const s = end - 24;
      if (game.traffic.cars.every((c) => !c.active || c.line !== line || c.dir !== dir || Math.abs(c.s - s) > 10)) driver(game, 'car', line, dir, s, line.lanes - 1);
    }
    game.mass = massFor(0.3);
    game.hunger = 90;
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.decline();
    const mine = game.cycles.list.filter((c) => c.active && c.line === line && c.dir === dir && c.turn < 0);
    const cars = game.traffic.cars.filter((c) => c.active && c.line === line && c.dir === dir && c.turn < 0 && !c.duty);
    if (green && !wasGreen) {
      rode = mine.filter((c) => c.slot >= 0 && c.v < 0.2);
      drove = cars.some((c) => c.v < 0.2 && c.s > end - 12);
    }
    if (!green && wasGreen) {
      // The next cars come a little later than the first cyclists, or there is no way past them to the box.
      car = Math.max(car, t + 6);
      // Whoever is in the middle of the box behind slow cyclists when the light changes may wait at the line.
      caught = new Set(cars.filter((c) => c.s + c.len / 2 > end - BOX + 0.7));
    }
    // A tram may hold up those who turn, and not those who go straight on.
    if (game.trams.ways(node).length > 0) drove = false;
    wasGreen = green;
    // Who is the first to leave after red?
    if (green && rode.length > 0) {
      const bikeOff = game.cycles.list.some((c) => rode.includes(c) && c.turn > 1);
      const carOff = game.traffic.cars.some((c) => c.active && c.turn > 1 && c.line === line && c.dir === dir);
      if (bikeOff || carOff) {
        if (drove) seen[bikeOff ? 'first' : 'second']++;
        rode = [];
      }
    }
    const resting = mine.filter((c) => c.slot >= 0 && c.v < 0.05);
    for (const c of resting) waited.add(c.obj);
    if (!green) seen.cyclesAtLine += mine.filter((c) => c.slot < 0 && c.v < 0.05 && end - c.s - c.box.hd < 1).length;
    if (resting.some((a) => resting.some((b) => a !== b && Math.abs(a.s - b.s) < 0.8 && Math.abs(a.off - b.off) > 0.7))) seen.abreast++;
    for (const c of cars) {
      const front = c.s + c.len / 2;
      const time = !green && c.v < 0.05 ? (still.get(c) ?? 0) + DT : 0;
      still.set(c, time);
      if (time >= 1 && front > end - 2.5) seen.carsAtLine++;
      if (time < 1 || caught.has(c)) continue;
      if (front > end - BOX - 0.3) seen.inBox.push(`${t.toFixed(0)} s ${c.obj.arch.key} ${(end - front).toFixed(1)} m`);
      else if (front > end - BOX - 3) seen.behind++;
    }
    for (const a of game.cycles.list) {
      if (!a.active || Math.hypot(a.obj.x - node.x, a.obj.z - node.z) > 30) continue;
      for (const c of game.traffic.cars) if (c.active && depth(a.box, c.box) > 0.1) seen.touched.push(`${t.toFixed(1)} s ${c.obj.arch.key} v ${c.v.toFixed(1)} bike v ${a.v.toFixed(1)} turn ${a.turn.toFixed(1)}`);
      for (const b of game.cycles.list) if (b !== a && b.active && b.born > a.born && depth(a.box, b.box) > 0.1) seen.touched.push(`${t.toFixed(1)} s two bikes v ${a.v.toFixed(1)} ${b.v.toFixed(1)} turn ${a.turn.toFixed(1)} ${b.turn.toFixed(1)} slots ${a.slot} ${b.slot}`);
    }
  }
  seen.boxed = waited.size;
  return seen;
}

const WITH = (l: Line): boolean => laneFor(l, 'cycle') !== null;

/** A light on a street of this kind, some metres off so that the hole is in nobody's way. */
function light(fits: (l: Line) => boolean): { game: Game; line: Line; dir: number; node: Node } {
  for (const seed of [21, 1, 7, 31]) {
    const world = new World(seed);
    for (const n of junctions(world, 0, 0, 16)) {
      const j = world.cutter.junction(n);
      const arm = j.arms.find((a) => {
        world.cutter.junction(a.start ? a.line.b : a.line.a);
        return j.signal && (a.line.kind === 'link' || a.line.kind === 'street') && fits(a.line) && a.line.length - clearance(a.line, true) - clearance(a.line, false) > 45;
      });
      if (!arm) continue;
      const far = 40;
      const game = empty({ seed, x: n.x + arm.dx * far - arm.dz * 32, z: n.z + arm.dz * far + arm.dx * 32 });
      game.world.stream(n.x, n.z, 90, Infinity);
      const node = [...junctions(game.world, n.x, n.z, 2)].find((q) => q.id === n.id)!;
      const line = node.lines.find((l) => l.id === arm.line.id)!;
      return { game, line, dir: arm.start ? -1 : 1, node };
    }
  }
  throw new Error('no such light');
}

describe('a light on a street', () => {
  test('without a cycle path: everybody waits at the line, and nobody touches anybody', { timeout: 120_000 }, () => {
    const { game, line, dir, node } = light((l) => l.profile === undefined);
    const seen = watch(game, line, dir, node, 120);
    if (TELL) console.log(`LIGHT without: ${JSON.stringify({ ...seen, inBox: seen.inBox.length, touched: seen.touched.length })} ${seen.touched.slice(0, 8).join('; ')}`);
    expect(seen.boxed).toBe(0);
    expect(seen.carsAtLine).toBeGreaterThan(0);
    expect(seen.cyclesAtLine).toBeGreaterThan(0);
    expect(seen.touched).toEqual([]);
  });

  test('with a cycle path: cyclists wait in front, the others behind the box, and nobody touches anybody when they ride off', { timeout: 120_000 }, () => {
    const { game, line, dir, node } = light(WITH);
    const seen = watch(game, line, dir, node, 120);
    if (TELL) console.log(`LIGHT with: ${JSON.stringify({ ...seen, inBox: seen.inBox.length, touched: seen.touched.length })} ${[...new Set(seen.inBox)].slice(0, 5).join('; ')} ${seen.touched.slice(0, 8).join('; ')}`);
    expect(seen.boxed).toBeGreaterThan(3);
    expect(seen.abreast).toBeGreaterThan(0);
    expect(seen.behind).toBeGreaterThan(0);
    expect(seen.inBox).toEqual([]);
    expect(seen.touched).toEqual([]);
    expect(seen.first).toBeGreaterThan(0);
    expect(seen.second).toBe(0);
  });
});

test.each([
  [0.6, false],
  [4, true],
])('a car at the box with %f s of green left (drives off: %s)', { timeout: 60_000 }, (left, goes) => {
  const { game, line, dir, node } = light(WITH);
  const { seed } = game.world;
  const arm = game.world.cutter.junction(node).arms.find((a) => a.line === line && a.start === dir < 0)!;
  const end = line.length - arm.clear;
  // Nobody else is there, on foot or on rails.
  Object.defineProperty(game.traffic, 'target', { get: () => 0, set: () => undefined });
  Object.defineProperty(game.cycles, 'target', { get: () => 0, set: () => undefined });
  Object.defineProperty(game.people, 'target', { get: () => 0, set: () => undefined });
  const green = (t: number): boolean => signalPhase(seed, node.id, t) === arm.group;
  while (!(green(game.time) && green(game.time + left - 0.05) && !green(game.time + left + 0.05))) game.time += 0.05;
  const car = driver(game, 'car', line, dir, end - 1 - BOX - 0.02 - ARCH.car.d / 2, line.lanes - 1);
  car.v = 0;
  let most = 0;
  for (let t = 0; t < left + 1.5; t += DT) {
    game.hunger = 90;
    game.attention = 0;
    game.update(DT, 0, 0);
    most = Math.max(most, car.turn >= 0 ? BOX + 1 + car.turn : car.s + car.len / 2 - end + 1 + BOX);
  }
  if (goes) expect(most).toBeGreaterThan(BOX + 1);
  else expect(most).toBeLessThan(0.5);
});
