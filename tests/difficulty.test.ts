import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { drainRate } from '../src/sim/rules';

test('normal keeps the original points and drain', () => {
  const game = new Game({ seed: 1 });
  expect(game.difficulty).toBe('normal');
  game.reward(123);
  expect(game.score).toBe(123);
  game.prepare();
  game.update(0.01, 0, 0);
  expect(game.hunger).toBeCloseTo(100 - 0.01 * drainRate(game.time, 1, game.night, game.larder.plenty));
});
