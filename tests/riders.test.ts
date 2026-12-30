/**
 * Whoever rides a bicycle, a scooter or a motorcycle sits on it until something happens to them: a stop is a stop.
 * In front of the hole they get off beside it and run, on their feet. TELL=1 prints everybody who left a saddle.
 */
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { saddled } from '../src/sim/saddles';
import type { Obj } from '../src/sim/world';
import { massFor } from './places';

const DT = 1 / 30;
const TELL = process.env['TELL'] === '1';
const SEEDS = (process.env['SEEDS'] ?? '1,2').split(',').map(Number);
const HOLE = 1.6;

interface Left {
  on: string;
  /** How fast it went, and metres from the rim. */
  v: number;
  far: number;
  /** Who made them leave it. */
  by: string;
  t: number;
  rider: Obj;
  /** What happened to them after: knocked over within five seconds, or fallen within four.*/
  fell: string;
}

interface Watched {
  game: Game;
  left: Left[];
  step(): void;
}

function watch(seed: number): Watched {
  const game = new Game({ seed, mass: massFor(HOLE), mode: 'sated' });
  game.range = 90;
  game.prepare();
  const left: Left[] = [];
  const { saddles } = game.traffic;
  const stack = (from: number, n: number): string => new Error().stack!.split('\n').slice(from + 1, from + 1 + n).map((q) => q.trim().split(' ')[1]).join(' < ');
  const spill = saddles.spill.bind(saddles);
  saddles.spill = (o, ...rest) => {
    // Things are used again: somebody who is long gone may still know this one. Whoever sat on it is right there.
    const far = (k: { box: { x: number; z: number } }): number => Math.hypot(k.box.x - o.x, k.box.z - o.z);
    const c = [...game.traffic.cars, ...game.cycles.list].filter((k) => k.obj === o).sort((p, q) => far(p) - far(q))[0]!;
    for (const p of saddles.riders) if (p.carrier === o) left.push({ on: o.arch.key, v: c.v, far: Math.hypot(o.x - game.hole.x, o.z - game.hole.z) - game.hole.r, by: stack(2, 3), t: game.time, rider: p, fell: '' });
    spill(o, ...rest);
  };
  const knock = game.people.knock.bind(game.people);
  game.people.knock = (w, ...rest) => {
    const e = left.find((k) => k.rider === w.obj && game.time - k.t < 5 && k.fell === '');
    if (e) e.fell = `knocked after ${(game.time - e.t).toFixed(2)} s at ${rest[2].toFixed(1)} m/s by ${stack(2, 2)}`;
    knock(w, ...rest);
  };
  const step = (): void => {
    game.hunger = 90;
    game.attention = 0;
    game.mass = massFor(HOLE);
    game.update(DT, 0, 0);
    if (game.choice) game.decline();
    for (const e of left) {
      if (e.fell !== '' || game.time - e.t > 4) continue;
      const w = game.people.list.find((k) => k.active && k.obj === e.rider);
      if (w && ['trip', 'fallen', 'down', 'fly'].includes(w.mode)) e.fell = `${w.mode} after ${(game.time - e.t).toFixed(2)} s`;
    }
  };
  return { game, left, step };
}

const tell = (seed: number, what: string, left: readonly Left[]): void => {
  if (TELL) for (const e of left) console.log(`LEFT city ${seed} ${what} ${e.t.toFixed(1)} ${e.on} v ${e.v.toFixed(1)} rim ${e.far.toFixed(1)} by ${e.by}: ${e.fell || 'on their feet'}`);
};

describe.each(SEEDS)('city %i', (seed) => {
  test('whoever stops in front of the hole gets off and is not knocked over', { timeout: 120_000 }, () => {
    const { game, left, step } = watch(seed);
    for (let t = 0; t < 4; t += DT) step();
    const asked = new Set<Obj>();
    for (let n = 0; n < 14; n++) {
      // In front of somebody who has room to brake.
      const c = [...game.cycles.list, ...game.traffic.cars].find((k) => k.active && saddled(k.obj.arch.key) && k.v > 2 && k.turn < 0 && !asked.has(k.obj));
      if (!c) {
        for (let t = 0; t < 2; t += DT) step();
        continue;
      }
      asked.add(c.obj);
      const by = 7 + HOLE + (c.v * c.v) / 6;
      game.hole.x = c.obj.x + c.box.fx * by;
      game.hole.z = c.obj.z + c.box.fz * by;
      for (let t = 0; t < 5; t += DT) step();
    }
    tell(seed, 'hole', left);
    expect(left.length).toBeGreaterThan(4);
    // Another vehicle that runs into them may still throw them off, and a tram that cannot stop in time may hit whoever has just got off on the rails.
    expect(left.filter((e) => e.v < 1 && e.fell !== '' && !e.by.includes('bumped') && !e.fell.includes('Trams.hit')).map((e) => `${e.on} at ${e.v.toFixed(1)} m/s, ${e.far.toFixed(1)} m from the rim, left by ${e.by}: ${e.fell}`)).toEqual([]);
  });

  test('far from the hole a stop is only a stop', { timeout: 120_000 }, () => {
    const { game, left, step } = watch(seed);
    game.hole.x += 45;
    game.hole.z += 45;
    let stood = 0;
    const still = new Map<Obj, number>();
    for (let t = 0; t < 60; t += DT) {
      step();
      for (const c of [...game.cycles.list, ...game.traffic.cars]) {
        if (!c.active || !saddled(c.obj.arch.key)) continue;
        const s = c.v < 0.1 ? (still.get(c.obj) ?? 0) + DT : 0;
        if (s >= 2 && s - DT < 2) stood++;
        still.set(c.obj, s);
      }
    }
    tell(seed, `far, ${stood} stops`, left);
    expect(stood).toBeGreaterThan(3);
    // Only after a long wait does somebody get off, and that on their feet as well. Whoever still rolls may be hit by somebody else.
    expect(left.filter((e) => e.far > 8 && e.v < (e.by.includes('bumped') ? 0.1 : 1) &&(e.fell !== '' || (still.get(e.rider.carrier ?? e.rider) ?? 99) < 10)).map((e) => `${e.on}: ${e.by} ${e.fell}`)).toEqual([]);
  });
});
