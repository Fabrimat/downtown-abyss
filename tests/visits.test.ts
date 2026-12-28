/** Cars turn in at the yards beside the road, stand there for a while and come out again. */
import { describe, expect, test } from 'vitest';
import { depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { away } from '../src/sim/plan/shape';
import { NOWHERE, type Visit } from '../src/sim/visits';
import type { Car } from '../src/sim/traffic';
import { State } from '../src/sim/world';
import { DT, massFor } from './places';
import { nameOf, yardsOf, type Ground } from './yards';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 5];
const SECONDS = Number(process.env['SECONDS'] ?? 150);
const TELL = process.env['TELL'] === '1';

interface Log {
  phases: string[];
  car: Car;
  obj: Car['obj'];
  from: number;
  parked: number;
  left: number;
  held: number;
}

export interface Seen {
  visits: Log[];
  wrong: Set<string>;
  /** Longest time that anybody stood in a yard outside of a place, and at the way in on the road. */
  stood: number;
  kerb: number;
  given: number;
}

/** A yard of this kind with a hole beside it that does nothing. */
function beside(g: Ground, by = 48): Game {
  const [gate] = g.drives;
  const { yard } = g;
  // On the other side of the yard than the road, or along it if there is water.
  const f = Math.sign((yard.x - gate!.aisle[0]!) * -yard.uz + (yard.z - gate!.aisle[1]!) * yard.ux) || 1;
  const game = new Game({ seed: g.seed, x: yard.x - yard.uz * f * by, z: yard.z + yard.ux * f * by, mass: massFor(0.85), relaxed: true });
  game.range = 125;
  game.prepare();
  return game;
}

export function watch(game: Game, seconds: number, each: (t: number) => void = () => undefined): Seen {
  const logs = new Map<Visit, Log>();
  const wrong = new Set<string>();
  const seen: Seen = { visits: [], wrong, stood: 0, kerb: 0, given: 0 };
  const still = new Map<Car, number>();
  for (let t = 0; t < seconds; t += DT) {
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
    each(t);
    const taken = new Set<number>();
    for (const v of game.traffic.visits.list) {
      const { car: c } = v;
      if (!c.active || c.visit !== v) continue;
      let log = logs.get(v);
      if (!log) {
        logs.set(v, (log = { phases: [], car: c, obj: c.obj, from: t, parked: 0, left: 0, held: 0 }));
        seen.visits.push(log);
      }
      const last = log.phases[log.phases.length - 1];
      if (last !== v.phase) {
        log.phases.push(v.phase);
        still.delete(c);
      }
      if (v.stand) {
        if (taken.has(v.stand.id)) wrong.add('two for one place');
        taken.add(v.stand.id);
      }
      if (c.v < 0.05) still.set(c, (still.get(c) ?? 0) + DT);
      else still.delete(c);
      if (v.phase === 'come') {
        if (c.s > v.at - 1) seen.kerb = Math.max(seen.kerb, still.get(c) ?? 0);
        continue;
      }
      expect(c.line).toBe(NOWHERE);
      if (v.phase === 'stay') {
        log.parked += DT;
        const s = v.stand!;
        if (v.looks === 0 && (Math.hypot(c.obj.x - s.x, c.obj.z - s.z) > 0.05 || Math.abs(c.box.fx * s.fx + c.box.fz * s.fz) < 0.9995)) wrong.add('beside its place');
      } else seen.stood = Math.max(seen.stood, still.get(c) ?? 0);
      for (const w of game.world.solids.at(c.box.x, c.box.z)) if (w.o.arch.cat !== 'people' && depth(c.box, w) > 0.05) wrong.add(`inside a ${w.o.arch.key}, ${v.phase}`);
      for (const o of game.traffic.cars) if (o !== c && o.active && depth(c.box, o.box) > 0.1) wrong.add(`inside a car, ${v.phase}`);
    }
    for (const [v, log] of logs) {
      if (v.car.active && v.car.visit === v) continue;
      logs.delete(v);
      const last = log.phases[log.phases.length - 1];
      if (last === 'go' && v.car.active && v.car.obj === log.obj) {
        log.left = t;
        const { car: c } = v;
        if (away(c.line.pts, c.obj.x, c.obj.z) > c.line.half) wrong.add('not on the road when it is back');
      } else if (last !== 'come' && log.obj.state === State.Still) seen.given++;
    }
  }
  return seen;
}

describe('by itself', () => {
  const some = SEEDS.flatMap((seed) => {
    const grounds = yardsOf(seed);
    return ['petrol', 'supermarket', 'retail'].flatMap((use) => grounds.find((g) => g.block.use === use) ?? []);
  });

  test('cars turn in, stand in their place and come out again', { timeout: 600_000 }, () => {
    let came = 0;
    let back = 0;
    for (const g of some) {
      const game = beside(g);
      const seen = watch(game, SECONDS);
      const inside = seen.visits.filter((l) => l.phases.includes('in'));
      const done = inside.filter((l) => l.left > 0);
      came += inside.length;
      back += done.length;
      if (TELL) console.log(`=${nameOf(g)}: planned ${seen.visits.length}, in ${inside.length}, back ${done.length}, given up ${seen.given}, whole ${done.map((l) => (l.left - l.from).toFixed(0)).join(' ')}, parked ${inside.map((l) => l.parked.toFixed(0)).join(' ')}, stood ${seen.stood.toFixed(1)}, at the kerb ${seen.kerb.toFixed(1)} ${[...seen.wrong].join('; ')}`);
      expect([...seen.wrong], nameOf(g)).toEqual([]);
      expect(seen.given, nameOf(g)).toBe(0);
      expect(seen.kerb, nameOf(g)).toBeLessThan(6.5);
      expect(seen.stood, nameOf(g)).toBeLessThan(75);
      for (const l of inside) expect(l.parked, nameOf(g)).toBeLessThan(170);
    }
    expect(came).toBeGreaterThan(9);
    expect(back).toBeGreaterThan(4);
  });
});
