/** Via Garibaldi in front of the town hall of Messina: one open piece of asphalt between the two ends of the strip of trees. */
import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { RealPlan } from '../src/sim/plan/real';
import { messina, parts, sheets } from './cities';

const all = parts();
/** Metres of the game: the middle of the street in front of the square, and from where to where it is open. */
const [X, NORTH, SOUTH] = [208, -202, -151] as const;

test('the strip of trees stops at both ends of the square', () => {
  const strip = [...sheets, messina].flatMap((m) => ('landmarks' in m ? (m.landmarks as (string | number)[][]) : [])).filter(([what]) => what === 'medianbed');
  const near = strip.filter(([, x]) => Math.abs((x as number) - X) < 12).map(([, , z]) => z as number);
  expect(near.filter((z) => z > NORTH && z < SOUTH)).toEqual([]);
  expect(near.some((z) => z < NORTH && z > NORTH - 20)).toBe(true);
  expect(near.some((z) => z > SOUTH && z < SOUTH + 20)).toBe(true);
});

test('for three minutes no car stands for good at the square, and none drives between the two ends over the middle', { timeout: 300_000 }, () => {
  const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [150, -176], mode: 'sated' });
  const standing = new Map<unknown, number>();
  let [worst, passed] = [0, 0];
  const seen = new Set<unknown>();
  for (let k = 0; k < 180 * 30; k++) {
    game.hunger = 90;
    game.update(1 / 30, 0, 0);
    for (const c of game.traffic.cars) {
      if (!c.active) continue;
      const { x, z } = c.obj;
      if (x < 190 || x > 225 || z < -250 || z > -100) {
        standing.delete(c.obj);
        continue;
      }
      if (z > NORTH && z < SOUTH && !seen.has(c.obj)) {
        seen.add(c.obj);
        passed++;
      }
      const long = c.v < 0.2 ? (standing.get(c.obj) ?? 0) + 1 / 30 : 0;
      standing.set(c.obj, long);
      worst = Math.max(worst, long);
    }
  }
  expect(passed).toBeGreaterThan(10);
  expect(worst).toBeLessThan(75);
});
