/** The railway of a real city: its station, and the trains that end there or go on to the quay. */
import { expect, test } from 'vitest';
import { hypot } from '../src/core/exact';
import { Game } from '../src/sim/game';
import { ARCH } from '../src/sim/archetypes';
import { Cutter } from '../src/sim/plan/chunk';
import { RAMP, aside, courses, furnish, gate, semaphores } from '../src/sim/plan/yards';
import { MAKES, type Train } from '../src/sim/trains';
import { OWN, QUAY, STATION, planted, railtown, withOwn } from './railtown';

/** Metres from the middle of one vehicle to the next. */
const PITCH = 12.7;

const station = (plan = railtown()) => plan.face().net.lines.find((l) => l.layout)!;

test('the map says where a large station is, on which side its building stands and where its door leads', () => {
  const l = station();
  expect(l.length).toBeCloseTo(STATION[0] - STATION[1], 5);
  expect(l.layout!.house).toBe(1);
  const { pts, line, s } = l.layout!.gate!;
  // From the building in the east to the street in front of it.
  expect(pts[0]).toBeGreaterThan(20);
  expect(pts.slice(2)).toEqual([line.a.x, line.a.z - s]);
});

test('where the map has the building itself the game puts none, and the way begins at its door', () => {
  const count = (plan: ReturnType<typeof railtown>): number => furnish(station(plan), 7).filter((it) => it.arch === ARCH.station).length;
  expect(count(railtown())).toBe(1);
  expect(count(withOwn())).toBe(0);
  const { gate: way, wall } = station(withOwn()).layout!;
  expect(wall).toBe(OWN.wall);
  expect(way!.pts.slice(0, 2)).toEqual(OWN.door);
});

test('nothing stands between the tracks and the building of the map', () => {
  const trees = (own: boolean): number[] => {
    const plan = planted(own);
    const cutter = new Cutter(plan, plan.land());
    const items = plan.face().net.blocks.flatMap((b) => cutter.fill(b, plan.areaOf(b)).items);
    return items.filter((it) => it.arch.cat === 'nature' && Math.abs(it.z - 30) < 1).map((it) => Math.round(it.x)).filter((x) => x === 36 || x === 62).sort();
  };
  expect(trees(false)).toEqual([36, 62]);
  expect(trees(true)).toEqual([62]);
});

test('a switch leads back from the platform of the trains that come in, with a signal before it', () => {
  const l = station();
  const back = courses(l).filter((c) => c.lane && c.lane.base === 0 && Math.sign(c.lane.off) !== c.dir);
  expect(back).toHaveLength(1);
  const [{ lane, dir, from, to }] = back as [(typeof back)[number]];
  // It ends on the main track of those who leave, without a gap.
  expect(aside(l, lane, from, dir)).toBeCloseTo(aside(l, null, from, dir), 5);
  expect(aside(l, lane, to, dir)).toBeCloseTo(lane!.off, 5);
  expect(semaphores(l).filter((m) => m.lane === lane).map((m) => m.dir).sort()).toEqual([-1, 1]);
});

/** Drives for so many seconds, and calls `see` after every step. */
function drive(near: [number, number], seconds: number, see: (game: Game, all: readonly Train[]) => unknown): void {
  const game = new Game({ seed: 7, plan: railtown(), near, mode: 'sated' });
  for (let k = 0; k < seconds * 30; k++) {
    game.hunger = 90;
    game.update(1 / 30, 0, 0);
    if (see(game, game.trains.list.filter((t) => t.active)) === true) return;
  }
}

test('regional trains end at the station and go back, the others go on', { timeout: 60_000 }, () => {
  const turned = new Set<string>();
  const served = new Set<Train['make']>();
  let [left, alone] = [0, 0];
  drive([60, 60], 240, (game, all) => {
    const l = station(game.plan as ReturnType<typeof railtown>);
    for (const t of all) {
      const on = t.path.find((q) => t.at >= q.from && t.at < q.from + q.line.length);
      // Through services can also arrive from the quay. Only locals must come from the south.
      if (t.dwell > 0 && on?.line.layout) {
        if (t.make === MAKES.local) expect(on.dir).toBe(1);
        served.add(t.make);
      }
      if (!on?.line.layout || !on.lane || Math.sign(on.lane.off) === on.dir) continue;
      turned.add(t.make.engine);
      // It leaves over the switches of those who come in, so it has to have both for itself, and its signal waits for both.
      const nose = t.at + PITCH / 2;
      const signal = semaphores(l).find((m) => m.lane === on.lane && m.dir === on.dir)!;
      const both = t.holds.has(gate(l, 'out', -1)) && t.holds.has(gate(l, 'in', 1));
      if (nose > on.from + l.length - RAMP) {
        left++;
        expect(both).toBe(true);
      } else {
        expect(game.trains.clear(signal)).toBe(both);
        // One of the two is not enough.
        if (both) for (const z of [gate(l, 'out', -1), gate(l, 'in', 1)]) {
          t.holds.delete(z);
          expect(game.trains.clear(signal)).toBe(false);
          t.holds.add(z);
          alone++;
        }
      }
    }
    return left > 30 && served.has(MAKES.distance) && served.has(MAKES.local);
  });
  expect(left).toBeGreaterThan(30);
  expect(alone).toBeGreaterThan(0);
  expect([...turned]).toEqual([MAKES.local.engine]);
  expect(served.has(MAKES.local)).toBe(true);
  expect(served.has(MAKES.distance)).toBe(true);
});

test.each([[60, 60], [60, 330], [60, -380]] as [number, number][])('no train vanishes in sight, jumps or touches another one around %i, %i', { timeout: 60_000 }, (x, z) => {
  const last = new Map<Train, [number, number][]>();
  let came = 0;
  drive([x, z], 150, (game, all) => {
    for (const [t, was] of last) {
      if (t.active) continue;
      for (const [px, pz] of was) expect(game.world.hidden(px, pz, 6, 5)).toBe(true);
      last.delete(t);
    }
    for (const t of all) {
      const was = last.get(t);
      if (!was) came++;
      const now = t.cars.map((c): [number, number] => [c.x, c.z]);
      // Whoever turns back counts its vehicles from the other end.
      if (was) for (const [px, pz] of now) expect(Math.min(...was.map(([qx, qz]) => hypot(px - qx, pz - qz)))).toBeLessThan(1);
      for (const c of t.cars) expect(c.z).toBeGreaterThan(QUAY + 18);
      last.set(t, now);
      for (const o of all) if (o !== t) for (const c of t.cars) for (const d of o.cars) expect(hypot(c.x - d.x, c.z - d.z)).toBeGreaterThan(3.2);
    }
  });
  expect(came).toBeGreaterThan(4);
});

test('at the quay the buffers stand before the end of the track, and a train stops there', () => {
  let buffers: number[] = [];
  let first = Infinity;
  drive([60, -470], 150, (game, all) => {
    buffers = [...game.world.chunks.values()].flatMap((c) => c.data.items).filter((it) => it.arch === ARCH.buffers && Math.abs(it.x) < 3).map((it) => it.z);
    for (const t of all) for (const c of t.cars) if (t.v < 0.1) first = Math.min(first, c.z);
  });
  expect(buffers).toHaveLength(1);
  expect(buffers[0]).toBeCloseTo(QUAY + 12 - 0.8, 1);
  expect(first).toBeGreaterThan(QUAY + 15);
  expect(first).toBeLessThan(QUAY + 30);
});
