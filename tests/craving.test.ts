/** What the hole fancies: where its tag stands, and that it is worth what the tag reads from the game. */
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { State } from '../src/sim/world';
import { above, aside, type Rect } from '../src/ui/craving';
import { massFor } from './places';

const SIZE = { w: 80, h: 42 };
const rect = (left: number, top: number, w: number, h: number): Rect => ({ left, top, right: left + w, bottom: top + h });

/** Receipt, pause, folder, map and gulp, about as they lie on these screens. */
const papers = (w: number, h: number, left = false): Rect[] => {
  const side = h < w;
  const folder = side ? 170 : 220;
  const hands = side ? [rect(w - 157, h - 58, 44, 44), rect(w - 102, h - 102, 88, 88)] : [rect(w - 80, h - 158, 44, 44), rect(w - 102, h - 102, 88, 88)];
  const low = [rect(14, h - 70, folder, 56), ...hands];
  return [rect(14, 12, 190, 100), rect(w - 58, 12, 44, 44), ...(left ? low.map((r) => rect(w - r.right, r.top, r.right - r.left, r.bottom - r.top)) : low)];
};
const SCREENS = [[320, 568], [390, 844], [568, 320], [844, 390], [1280, 800]] as const;
const meets = (a: Rect, b: Rect): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe('the tag above what the hole fancies', () => {
  test('stands over the thing in the middle of the picture', () => {
    expect(above({ x: 200, y: 400 }, 360, SIZE, 390, 844, papers(390, 844))).toEqual({ x: 200, y: 360 });
  });

  test('stays in the picture when the thing is higher than that', () => {
    const at = above({ x: 250, y: 300 }, -80, SIZE, 390, 844, papers(390, 844))!;
    expect(at.x).toBe(250);
    expect(at.y).toBe(SIZE.h);
  });

  test.each(SCREENS)('never lies on a paper, and nearly always has room, %i by %i', (w, h) => {
    for (const left of [false, true]) {
      const all = papers(w, h, left);
      let open = 0;
      let shown = 0;
      for (let x = 0; x <= w; x += 8)
        for (let y = 0; y <= h; y += 8) {
          // Whoever stands under a paper, or half outside, cannot be seen anyway.
          const clear = x > SIZE.w / 2 && x < w - SIZE.w / 2 && y > SIZE.h && y < h && !all.some((p) => meets(rect(x - SIZE.w / 2, y - SIZE.h, SIZE.w, SIZE.h), { left: p.left - 5, top: p.top - 5, right: p.right + 5, bottom: p.bottom + 5 }));
          if (clear) open++;
          for (const high of [0, 40, 400]) {
            const at = above({ x, y }, y - high, SIZE, w, h, all);
            if (at && clear && high === 40) shown++;
            if (clear) expect(at, `${x} ${y}, ${high} high`).not.toBeNull();
            if (!at) continue;
            const box = rect(at.x - SIZE.w / 2, at.y - SIZE.h, SIZE.w, SIZE.h);
            expect(all.some((p) => meets(box, p)), `${x} ${y}, ${high} high`).toBe(false);
            expect(box.left >= 0 && box.right <= w && box.top >= 0 && at.y <= Math.max(y, SIZE.h)).toBe(true);
          }
        }
      expect(open).toBeGreaterThan(0);
      expect(shown).toBe(open);
    }
  });

  test.each(SCREENS)('waits at the side it is on, clear of the papers, %i by %i', (w, h) => {
    for (const left of [false, true])
      for (let a = 0; a < 360; a += 5) {
        const [dx, dz] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
        const at = aside(dx, dz, SIZE, w, h, papers(w, h, left));
        const box = rect(at.x - SIZE.w / 2, at.y - SIZE.h / 2, SIZE.w, SIZE.h);
        const where = `${a} degrees, left ${left}`;
        expect(papers(w, h, left).some((p) => meets(box, p)), where).toBe(false);
        expect(box.left >= 0 && box.right <= w && box.top >= 0 && box.bottom <= h, where).toBe(true);
        // On the right side of the hole, and not on top of it.
        expect((at.x - w / 2) * dx + (at.y - h / 2) * dz, where).toBeGreaterThan(20);
      }
  });
});

test.each([
  ['level 1', [['eye', 1]], 2.5],
  ['level 2', [['eye', 2]], 4],
  // The dish of the day counts as well: they are added up.
  ['the critic', [['eye', 1], ['dish', 1], ['critic', 1]], 3.5],
] as [string, [string, number][], number][])('is worth what the card says, %s', { timeout: 30_000 }, (_, worn, factor) => {
  const game = new Game({ seed: 7, mass: massFor(3), mode: 'sated' });
  game.lens.follow(game.hole, 0, 390 / 844);
  game.range = game.lens.range;
  game.prepare();
  game.wear(worn);
  for (let t = 0; t < 20 && !game.organs.gaze; t += 1 / 30) {
    // Something that stands around everywhere, or the wait may be long.
    if (game.organs.dish) game.organs.dish = 'street';
    game.update(1 / 30, 0, 0);
  }
  const { gaze } = game.organs;
  expect(gaze!.state).toBe(State.Still);
  expect(game.organs.worth(gaze!)).toBeCloseTo(factor);
});
