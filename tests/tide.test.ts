/** Water with levels of its own beside a dam, and the same level everywhere else. */
import { describe, expect, test } from 'vitest';
import { placePool, shared } from '../src/render/materials';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { Level, WATER, poolSide, type Pool } from '../src/sim/terrain';
import { shore } from './places';

const pool = (over: Partial<Pool> = {}): Pool => ({ x: 100, z: 50, ux: 0.6, uz: 0.8, half: 40, up: 120, down: 90, high: WATER, low: -30, ...over });
/** A place `a` metres above the dam and `b` metres beside its middle. */
const at = (p: Pool, a: number, b = 0): [number, number] => [p.x + p.ux * a + p.uz * b, p.z + p.uz * a - p.ux * b];

describe('the level of the water', () => {
  test('is the same everywhere without a dam', () => {
    const land = new Level(1);
    for (const [x, z] of [[0, 0], [1e4, -3e3]] as const) expect(land.tide(x, z)).toBe(WATER);
  });

  test('differs above and below a dam, and only there', () => {
    const land = new Level(1);
    const p = (land.pool = pool({ high: -3, low: -5 }));
    expect(land.tide(...at(p, 1))).toBe(-3);
    expect(land.tide(...at(p, 119, 39))).toBe(-3);
    expect(land.tide(...at(p, -1))).toBe(-5);
    expect(land.tide(...at(p, -89, -39))).toBe(-5);
    for (const [a, b] of [[121, 0], [-91, 0], [10, 41], [-10, -41]] as const) {
      expect(poolSide(p, ...at(p, a, b))).toBe(0);
      expect(land.tide(...at(p, a, b))).toBe(WATER);
    }
  });

  test('decides what stands in the water and what stands on dry ground', () => {
    const land = new Land(new Plan(7));
    // From the shore out to where it is deep.
    const s = shore(7);
    let deep: [number, number] | null = null;
    for (let k = 0; k < 4000 && !deep; k++) {
      const [x, z] = [s.x + 5 * Math.sqrt(k) * Math.cos(k), s.z + 5 * Math.sqrt(k) * Math.sin(k)];
      if (land.ground(x, z) < WATER - 3 && !land.deck(x, z)) deep = [x, z];
    }
    expect(deep).not.toBeNull();
    const [x, z] = deep!;
    const y = land.ground(x, z);
    expect(land.surface(x, z)).toBe(WATER);
    const p = (land.pool = pool({ x: x - 5, z, ux: 1, uz: 0, high: WATER - 2 }));
    expect(land.surface(x, z)).toBe(WATER - 2);
    p.high = -30;
    expect(land.surface(x, z)).toBe(y);
    land.pool = null;
    expect(land.surface(x, z)).toBe(WATER);
  });

  test('reaches the shaders in the space of the scene', () => {
    const p = pool({ high: -2, low: -7 });
    placePool(p, 56, -112);
    expect(shared.uPool.value.toArray()).toEqual([44, 162, 0.6, 0.8]);
    expect(shared.uReach.value.toArray()).toEqual([40, 120, 90]);
    expect(shared.uLevels.value.toArray()).toEqual([-2, -7]);
    placePool(null, 0, 0);
    expect(shared.uReach.value.x).toBeLessThan(0);
  });
});
