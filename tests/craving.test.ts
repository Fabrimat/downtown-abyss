/** What the hole fancies: where its tag stands, and that the tag says what the game counts. */
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { State } from '../src/sim/world';
import { above } from '../src/ui/craving';
import { massFor } from './places';

describe('the tag above what the hole fancies', () => {
  test('stands over the thing in the middle of the picture', () => {
    expect(above({ x: 200, y: 400 }, 360, 390, 844)).toEqual({ x: 200, y: 360 });
  });

  test('stays in the picture when the thing is higher than that', () => {
    const at = above({ x: 330, y: 300 }, -80, 390, 844)!;
    expect(at.x).toBe(330);
    expect(at.y).toBeGreaterThan(80);
    expect(at.y).toBeLessThan(300);
  });

  test('never lies on the receipt, the folder or the buttons', () => {
    for (const [w, h] of [[320, 568], [390, 844], [844, 390], [1280, 800]] as const)
      for (let x = 0; x <= w; x += 10)
        for (let y = 0; y <= h; y += 10)
          for (const high of [0, 40, 400]) {
            const at = above({ x, y }, y - high, w, h);
            if (!at) continue;
            const where = `${at.x} ${at.y} of ${w} ${h}`;
            // The tag reaches about 40 pixels up from its point, and 40 to both sides.
            expect(at.x - 40 < 240 && at.y - 40 < 140, `receipt ${where}`).toBe(false);
            expect(at.x + 40 > w - 60 && at.y - 40 < 60, `pause ${where}`).toBe(false);
            expect(at.x + 40 > w - 120 && at.y > h - 180, `buttons ${where}`).toBe(false);
            expect(at.x - 40 < 240 && at.y > h - 130, `folder ${where}`).toBe(false);
            expect(at.x - 40).toBeGreaterThanOrEqual(0);
            expect(at.x + 40).toBeLessThanOrEqual(w);
            expect(at.y).toBeLessThanOrEqual(y);
          }
  });
});

test.each([[1, 2.5], [2, 4]])('the factor on the tag is what the game counts, level %i', { timeout: 30_000 }, (level, factor) => {
  const game = new Game({ seed: 7, mass: massFor(3), mode: 'sated' });
  game.lens.follow(game.hole, 0, 390 / 844);
  game.range = game.lens.range;
  game.prepare();
  game.wear([['eye', level]]);
  for (let t = 0; t < 5 && !game.organs.gaze; t += 1 / 30) game.update(1 / 30, 0, 0);
  const { gaze, craving } = game.organs;
  expect(gaze!.state).toBe(State.Still);
  expect(craving).toBe(factor);
  const marked = game.organs.worth(gaze!);
  game.organs.gaze = null;
  expect(marked - game.organs.worth(gaze!)).toBeCloseTo(craving - 1);
});
