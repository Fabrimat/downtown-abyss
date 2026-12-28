/** The start of a run must not stop the picture: no more is built in one go than what can be seen. */
import { describe, expect, test } from 'vitest';
import { Relief } from '../src/render/relief';
import { Game } from '../src/sim/game';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { CH } from '../src/sim/terrain';

/** As much as the title plans ahead, see `PLANNED` in main.ts. */
const planned = (seed: number): Plan => {
  const plan = new Plan(seed);
  while (!plan.prepare(0, 0, 500, 1, () => 0));
  return plan;
};

describe('a plan that was begun behind the title', () => {
  test.each([1, 7, 100, 4242])('is the same city, %i', (seed) => {
    const tell = (plan?: Plan): string => {
      const game = new Game({ seed, plan });
      game.prepare();
      for (let k = 0; k < 60; k++) game.update(1 / 30, 0.5, 0.2);
      const all: string[] = [];
      for (const c of game.world.chunks.values()) for (const o of c.objs) if (o) all.push(`${o.arch.key} ${o.x} ${o.z} ${o.qy} ${o.tint}`);
      return [game.startX, game.startZ, game.hole.x, game.hole.z, game.score, ...all.sort()].join('\n');
    };
    expect(tell(planned(seed))).toBe(tell());
  });

  test('leaves next to nothing to build when the run begins', () => {
    let waited = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const plan = planned(seed);
      const before = plan.size;
      const game = new Game({ seed, plan });
      const { lens, hole } = game;
      // The same as the view does.
      lens.cut(hole);
      lens.follow(hole, 0, 16 / 9, 0, 0);
      game.range = lens.range;
      const relief = new Relief();
      relief.begin(game.world.land);
      relief.follow(hole.x, hole.z - lens.range * 0.12, lens.range * 1.45 + CH);
      game.prepare();
      if (plan.size > before) waited++;
    }
    // Now and then the first busy street is far from the middle of the city.
    expect(waited).toBeLessThanOrEqual(2);
  });
});

describe('the map of the land', () => {
  const RIVER = { seed: 7, x: -1055, z: -471 };

  test('has at once what can be seen, and all of it later', () => {
    const { seed, x, z } = RIVER;
    const all = new Relief();
    all.begin(new Land(new Plan(seed)));
    all.follow(x, z);
    expect(all.wet).toBe(true);

    const plan = new Plan(seed);
    const some = new Relief();
    some.begin(new Land(plan));
    some.follow(x, z, 90);
    const few = plan.size;
    let right = 0;
    for (let k = 0; k < all.data.length; k++) if (all.data[k] === some.data[k]) right++;
    expect(right).toBeLessThan(all.data.length);
    expect(some.wet).toBe(true);

    // It waits for the streets instead of building them itself.
    for (let k = 0; k < 400; k++) some.follow(x, z, 90);
    expect(plan.size).toBe(few);
    while (!plan.prepare(x, z, 1700, 1, () => 0));
    const known = plan.size;
    for (let k = 0; k < 400; k++) some.follow(x, z, 90);
    expect(plan.size).toBe(known);
    expect(some.data).toEqual(all.data);
    expect(some.wet).toBe(all.wet);
  });

  test('is right around the camera wherever it goes', () => {
    const land = new Land(new Plan(7));
    const some = new Relief();
    some.begin(land);
    for (let k = 0; k < 40; k++) {
      const x = -1055 + k * 23;
      const z = -471 + k * 11;
      const reach = 60 + k * 5;
      some.follow(x, z, reach);
      for (let a = Math.ceil((x - reach) / 7); a <= (x + reach) / 7; a++) {
        for (let b = Math.ceil((z - reach) / 7); b <= (z + reach) / 7; b++) {
          expect(some.data[((b & 127) * 128 + (a & 127)) * 2]).toBe(land.node(a, b));
        }
      }
    }
  });
});
