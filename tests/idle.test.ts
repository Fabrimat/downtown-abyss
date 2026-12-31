import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { State } from '../src/sim/world';
import { Game, NO_HOOKS } from '../src/sim/game';
import { RealPlan } from '../src/sim/plan/real';
import { messina, parts } from './cities';
import { empty, massFor } from './places';

for (const mode of ['hungry', 'sated'] as const) {
  for (const [seed, radius, initial, city] of [[3, 0.9, 0, false], [7, 3, 2.4, false], [7, 6, 0, true], [3, 2, 2.4, true]] as const) {
    test(`ten idle minutes in ${mode}, seed ${seed}, radius ${radius}, attention ${initial}${city ? ', Messina' : ''}`, { timeout: 240_000 }, () => {
      const rises: string[] = [];
      let eaten = 0;
      const game = new Game({
        seed, mode, mass: massFor(radius), cards: false,
        ...(city ? { plan: new RealPlan(messina, seed, false, parts()) } : {}),
        hooks: { ...NO_HOOKS, swallowed() { eaten++; } },
      });
      game.range = 42;
      game.prepare();
      game.attention = initial;
      for (let k = 0; k < 6000; k++) {
        // Keep hunger and filling from ending the experiment without taking a bite.
        game.hunger = 100;
        game.filled = 0;
        const before = game.attention;
        const meals = eaten;
        game.update(0.1, 0, 0);
        if (game.attention > before) {
          const cause = eaten > meals ? 'meal' : game.crews.air.final ? 'operation' : game.department.fury ? 'stand' : 'clock';
          if (!rises.length || Math.floor(game.attention) > Math.floor(before)) rises.push(`${game.time.toFixed(1)}s: ${cause}, ${game.attention.toFixed(3)}, clock ${game.known.toFixed(1)}, meals ${eaten}`);
        }
      }
      expect(game.time).toBeCloseTo(600);
      expect(rises).toEqual([]);
      expect(game.attention).toBe(0);
    });
  }
}

test('a car still feeds an idle hole, but only active play attracts attention', () => {
  for (const active of [false, true]) {
    const game = empty({ r: 4 });
    game.hunger = 30;
    const { x, z } = game.hole;
    const car = game.world.spawn(ARCH.car, x, z, 0, 1, 1, 1, 0, State.Still);
    expect(game.claim(car, 0, 0)).toBe(true);
    for (let k = 0; k < 60 && game.score === 0; k++) game.update(1 / 30, active ? (k % 2 ? 1 : -1) : 0, 0);
    expect(game.score).toBeGreaterThan(0);
    expect(game.hunger).toBeGreaterThan(30);
    expect(game.attention > 0).toBe(active);
  }
});

test('an operation already under way cannot raise an idle file', () => {
  const game = empty({ mode: 'sated' });
  game.attention = 3;
  game.known = 400;
  Object.assign(game.crews.air.siege, { phase: 'on', need: 3, t: 60 });
  game.update(0.05, 0, 0);
  expect(game.crews.air.final).toBe(true);
  expect(game.attention).toBeLessThan(3);
  expect(game.known).toBe(400);
});
