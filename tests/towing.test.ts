/**
 * Pairs in the traffic: a car and what it pulls. SEEDS and SECONDS for more of them, TELL=1 for the numbers.
 */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { depth, sunk, type Box } from '../src/sim/boxes';
import { MIXES } from '../src/sim/fleet';
import { Game } from '../src/sim/game';
import { FOLD } from '../src/sim/steering';
import { LEGS, PULLED, spanOf, type Tow } from '../src/sim/towing';
import type { Car } from '../src/sim/traffic';
import { State, type Obj } from '../src/sim/world';
import { clear, driver, empty, linesAround, live, walker } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 4];
const SECONDS = Number(process.env['SECONDS'] ?? 90);
const PAIR = PULLED.tourer!;

const angle = (c: Car): number => Math.atan2(c.box.fx * c.tow!.box.fz - c.box.fz * c.tow!.box.fx, c.box.fx * c.tow!.box.fx + c.box.fz * c.tow!.box.fz);

/** Metres between the hook and the end of the bar. */
const loose = (c: Car): number => {
  const { box: b, hitch: h } = c.tow!;
  const d = h.bar - h.axle;
  return Math.hypot(c.obj.x - c.box.fx * h.hook - b.x - b.fx * d, c.obj.z - c.box.fz * h.hook - b.z - b.fz * d);
};

/** A pair alone on a long road. */
function pair(game: Game): Car {
  for (const line of linesAround(game.world)) {
    if (line.kind !== 'street' || line.length < 90) continue;
    const c = driver(game, 'car', line, 1, 35);
    game.traffic.hitch(c, PAIR);
    return c;
  }
  throw new Error('no road');
}

/** While `run` lasts, every other vehicle is one of a pair. */
function holidays(run: () => void): void {
  const was = Object.entries(MIXES).map(([area, mix]) => [area, { ...mix }] as const);
  const mixes = MIXES as unknown as Record<string, Record<string, number>>;
  for (const mix of Object.values(mixes)) mix['tourer'] = Object.values(mix).reduce((a, b) => a + b, 0);
  try {
    run();
  } finally {
    for (const [area, mix] of was) mixes[area] = mix;
  }
}

describe.each(SEEDS)('city %i full of caravans', (seed) => {
  test('they follow through every bend, touch nobody and let the others keep their distance', { timeout: 400_000 }, () => {
    holidays(() => {
      const game = new Game({ seed, mode: 'sated' });
      game.range = 110;
      game.prepare();
      const last = new Map<Tow, { a: number; x: number; z: number; fx: number; fz: number }>();
      const n = { pairs: new Set<Tow>(), bent: 0, wide: 0, apart: 0, jump: 0, touch: 0, folded: 0, still: 0, bends: new Set<Tow>() };
      const waits = new Map<Car, number>();
      const crashed = new Set<Car>();
      const askew = new Map<Car, Car['line']>();
      let where = '';
      for (let t = 0; t < SECONDS; t += 1 / 30) {
        game.attention = 0;
        game.mass = 0;
        game.update(1 / 30, 0, 0);
        // Two that have run into each other are tangled until one of them has left that road.
        for (const c of game.traffic.cars) {
          if (c.active && c.crash > 0) askew.set(c, c.line);
          else if (!c.active || askew.get(c) !== c.line) askew.delete(c);
        }
        for (const c of game.traffic.cars) {
          const { tow } = c;
          if (!c.active || !tow) continue;
          n.pairs.add(tow);
          // An accident turns the car around at once, and the caravan follows in the next step.
          const fresh = c.crash > 0 && !crashed.has(c);
          if (c.crash > 0) crashed.add(c);
          else crashed.delete(c);
          if (!fresh) n.apart = Math.max(n.apart, loose(c));
          const a = angle(c);
          n.bent = Math.max(n.bent, Math.abs(a));
          if (Math.abs(a) > 0.4) n.bends.add(tow);
          if (Math.abs(a) > FOLD - 0.01) n.folded++;
          const w = last.get(tow);
          if (w && c.crash <= 0) {
            // Nothing turns without rolling: the car turns with its metres, and so does what it pulls.
            const by = Math.hypot(c.obj.x - w.x, c.obj.z - w.z);
            const turned = Math.abs(Math.atan2(w.fx * c.box.fz - w.fz * c.box.fx, w.fx * c.box.fx + w.fz * c.box.fz));
            n.jump = Math.max(n.jump, Math.abs(a - w.a) - by / PAIR.hitch.bar - turned * (1 + PAIR.hitch.hook / PAIR.hitch.bar));
          }
          last.set(tow, { a, x: c.obj.x, z: c.obj.z, fx: c.box.fx, fz: c.box.fz });
          const still = c.v < 0.05 ? (waits.get(c) ?? 0) + 1 / 30 : 0;
          waits.set(c, still);
          n.still = Math.max(n.still, still);
          for (const o of game.traffic.cars) {
            if (!o.active || o === c || o.crash > 0 || c.crash > 0 || (askew.has(c) && askew.has(o))) continue;
            const d = depth(tow.box, o.box);
            if (d <= n.touch) continue;
            n.touch = d;
            where = `second ${t.toFixed(1)}: ${o.obj.arch.key} at ${o.obj.x.toFixed(1)},${o.obj.z.toFixed(1)} turn ${o.turn.toFixed(1)} v ${o.v.toFixed(1)}, the caravan at ${tow.obj.x.toFixed(1)},${tow.obj.z.toFixed(1)} way ${c.way} turn ${c.turn.toFixed(1)} v ${c.v.toFixed(1)}`;
          }
        }
      }
      if (process.env['TELL']) console.log(seed, JSON.stringify({ ...n, pairs: n.pairs.size, bends: n.bends.size, crashes: game.traffic.crashes }), where);
      expect(n.pairs.size).toBeGreaterThan(15);
      expect(n.bends.size).toBeGreaterThan(3);
      expect(n.apart).toBeLessThan(1e-3);
      expect(n.jump).toBeLessThan(0.02);
      expect(n.touch, where).toBeLessThan(0.3);
      expect(n.still).toBeLessThan(100);
    });
  });
});

test('a pair is as long as it looks, and the queue behind keeps away from the end of it', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  expect(c.span).toBeCloseTo(spanOf('tourer'), 6);
  expect(c.wide).toBe(ARCH.caravan.w);
  const o = driver(game, 'car', c.line, 1, 12);
  c.top = 0;
  let least = Infinity;
  live(game, 12, () => {
    const { box } = c.tow!;
    const gap = (box.x - o.obj.x) * box.fx + (box.z - o.obj.z) * box.fz - c.tow!.len / 2 - 2;
    least = Math.min(least, gap);
  }, ['traffic']);
  expect(o.v).toBeLessThan(0.05);
  expect(least).toBeGreaterThan(0.8);
});

test('nobody drives into a road where the hole leaves room for the car, but not for what it pulls', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  const { line } = c;
  const j = game.world.cutter.junction(line.b);
  const a = j.arms.find((q) => q.line !== line)!;
  const traffic = game.traffic as unknown as { holed(j: unknown, a: unknown, c: Car, env: { x: number; z: number; r: number }): boolean };
  // The rim is as far behind the junction as a car and half a caravan are long.
  const r = 3;
  const on = a.clear + 2 + (ARCH.car.d + c.span) / 2 + r;
  const env = { x: j.node.x + a.dx * on, z: j.node.z + a.dz * on, r };
  expect(traffic.holed(j, a, c, env)).toBe(true);
  game.traffic.unhook(c);
  expect(traffic.holed(j, a, c, env)).toBe(false);
});

test('nobody passes a cyclist where only the car has room, and not what it pulls', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  live(game, 1, () => undefined, ['traffic']);
  const traffic = game.traffic as unknown as { expect(c: Car): void; until(c: Car, o: Box, looks: number, exact: boolean): number };
  const { box } = c;
  // A cargo bicycle that leaves a hand's breadth beside the car.
  const by = box.hw + ARCH.cargobike.w / 2 + 0.07;
  const at = (ahead: number): Box => ({ x: box.x + box.fx * ahead - box.fz * by, z: box.z + box.fz * ahead + box.fx * by, fx: box.fx, fz: box.fz, hw: ARCH.cargobike.w / 2, hd: ARCH.cargobike.d / 2 });
  const room = (o: Box): number => {
    traffic.expect(c);
    return traffic.until(c, o, 12, false);
  };
  expect(room(at(8))).toBeLessThan(6);
  // Whoever is beside it already does not stop it.
  expect(room(at(0))).toBe(Infinity);
  game.traffic.unhook(c);
  expect(room(at(8))).toBe(Infinity);
});

test('in reverse it bends more and more, but never folds into the car', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  live(game, 1, () => undefined, ['traffic']);
  // Not quite straight, as after a bend.
  const { box } = c.tow!;
  [box.fx, box.fz] = [box.fx - box.fz * 0.12, box.fz + box.fx * 0.12];
  const from = c.s;
  let least = Infinity;
  live(game, 6, () => {
    c.retreat = 4;
    least = Math.min(least, FOLD - Math.abs(angle(c)));
    expect(loose(c)).toBeLessThan(1e-3);
    return c.s < 20;
  }, ['traffic']);
  // Far enough to fold, if nothing held it.
  expect(from - c.s).toBeGreaterThan(8);
  expect(least).toBeGreaterThanOrEqual(-1e-6);
});

/** Everything of a kind that nobody drives any more. */
const left = (game: Game, key: string): Obj[] => game.world.strays.filter((o) => o.arch.key === key);

test('the hole takes the caravan alone, and the car drives on', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  const { obj } = c.tow!;
  game.traffic.offer((o) => o === obj && game.claim(o, 0, 0, null, 1));
  expect(c.tow).toBeNull();
  expect(c.active).toBe(true);
  expect(obj.state).not.toBe(State.Driven);
  expect(left(game, 'caravan')).toHaveLength(0);
  // The museum counts the pair by what hung on the hook. The car is an ordinary one again, also in its width.
  expect([obj.pair, c.obj.pair, c.wide]).toEqual(['tourer', null, ARCH.car.w * c.obj.sx]);
  const { s } = c;
  live(game, 2, () => undefined, ['traffic']);
  expect(c.s).toBeGreaterThan(s + 5);
});

test('without its car the caravan stands there on its legs, and the traffic gets past it', { timeout: 60_000 }, () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  c.v = 0;
  const at = [c.tow!.obj.x, c.tow!.obj.z] as const;
  live(game, 0.05, () => undefined, ['traffic']);
  game.traffic.offer((o) => o === c.obj && game.claim(o, 0, 0, null, 1));
  expect(c.active).toBe(false);
  expect(c.tow).toBeNull();
  const [stands] = left(game, 'caravan');
  expect(stands!.state).toBe(State.Still);
  expect(stands!.tint & 7).toBe(LEGS);
  // It still counts as the pair for whoever eats the car first.
  expect(stands!.pair).toBe('tourer');
  expect(Math.hypot(stands!.x - at[0], stands!.z - at[1])).toBeLessThan(1);
  // Somebody comes from behind.
  const o = driver(game, 'car', c.line, 1, 8);
  const { line } = c;
  let past = Infinity;
  live(game, 60, (t) => {
    if (o.line === line && o.dir === 1 && o.turn < 0 && o.s < 45) return false;
    past = t;
    return true;
  }, ['traffic']);
  expect(past).toBeLessThan(50);
});

test('somebody who stands in its way is pushed aside gently, and not run over', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  c.top = 2;
  c.v = 2;
  const { box } = c.tow!;
  // Between the wheels of the car and those of the caravan, where only the caravan comes close.
  const w = walker(game, box.x + box.fx * 2 + box.fz * (box.hw + 0.05), box.z + box.fz * 2 - box.fx * (box.hw + 0.05));
  w.exposed = true;
  w.mode = 'idle';
  game.people.exposed.push(w);
  let inside = 0;
  live(game, 4, () => {
    inside = Math.max(inside, sunk(c.tow!.box, w.obj.x, w.obj.z, 0.2));
  }, ['traffic']);
  expect(w.active).toBe(true);
  expect(inside).toBeLessThan(0.2);
});

test('whoever stands behind a caravan knows whose it is, and only the caravan is left when it has to go', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  const o = driver(game, 'car', c.line, 1, 20);
  c.top = 0;
  const boxes: Box[] = [];
  live(game, 8, () => undefined, ['traffic']);
  game.traffic.nearby(c.tow!.obj.x, c.tow!.obj.z, 1, () => false, boxes);
  const its = boxes.find((b) => Math.hypot(b.x - c.tow!.obj.x, b.z - c.tow!.obj.z) < 0.1)!;
  expect(o.v).toBeLessThan(0.05);
  expect(game.traffic.holder(its)).toBe(c);
  const stands = game.traffic.leave(c, its)!;
  expect(stands.state).toBe(State.Still);
  expect(c.active).toBe(true);
  expect(c.tow).toBeNull();
});

test('nobody behind a caravan is run over when it backs up', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  live(game, 0.5, () => undefined, ['traffic']);
  const { box } = c.tow!;
  const w = walker(game, box.x - box.fx * 4.5, box.z - box.fz * 4.5);
  w.exposed = true;
  w.mode = 'idle';
  game.people.exposed.push(w);
  const at = [w.obj.x, w.obj.z] as const;
  live(game, 6, () => {
    c.retreat = 4;
  }, ['traffic']);
  expect(Math.hypot(w.obj.x - at[0], w.obj.z - at[1])).toBeLessThan(0.05);
  expect(sunk(c.tow!.box, w.obj.x, w.obj.z, 0.2)).toBeLessThanOrEqual(0);
});

test('nothing is left behind when the streets are emptied', () => {
  const game = empty({ seed: 3 });
  const c = pair(game);
  clear(game);
  expect(game.traffic.count).toBe(0);
  expect(c.tow).toBeNull();
  expect(left(game, 'caravan')).toHaveLength(0);
});
