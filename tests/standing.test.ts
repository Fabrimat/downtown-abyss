/**
 * Cities in which queues once stood for minutes, because of cars that came out of a yard or lay in
 * the road after an accident. The hole walks round in a small circle and is too small to eat a car.
 */
import { expect, test } from 'vitest';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Car } from '../src/sim/traffic';
import { massFor } from './places';

const DT = 1 / 30;
const SECONDS = 300;
/** Seconds. The same as for cars in the long automatic runs: more than three rounds of the lights. */
const LIMIT = 100;

test.each([15, 17, 23, 24])('in city %i nobody stands still for minutes', { timeout: 300_000 }, (seed) => {
  const game = new Game({ seed, mass: massFor(0.9), mode: 'sated', cards: false, hooks: NO_HOOKS });
  game.range = 90;
  game.prepare();
  const still = new Map<Car, number>();
  let longest = 0;
  let where = '';
  for (let k = 0; k < SECONDS / DT; k++) {
    const a = (k * DT) / 14;
    game.update(DT, Math.cos(a) * 0.35, Math.sin(a) * 0.35);
    for (const c of game.traffic.cars) {
      // Whoever is parked may stay as long as they like.
      if (!c.active || c.v > 0.1 || c.visit?.phase === 'stay') {
        still.delete(c);
        continue;
      }
      const now = (still.get(c) ?? 0) + DT;
      still.set(c, now);
      if (now <= longest) continue;
      longest = now;
      where = `${c.obj.arch.key} at ${c.obj.x.toFixed(0)},${c.obj.z.toFixed(0)}, second ${(k * DT).toFixed(0)}`;
    }
  }
  expect(game.over).toBe(false);
  expect(game.traffic.count).toBeGreaterThan(5);
  expect(longest, where).toBeLessThan(LIMIT);
});
