import { expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { Nearby } from '../src/sim/plan/nearby';

test('a crowd finds the same as looking at everybody, also while it grows', () => {
  const rng = new Rng(5);
  const all: { x: number; z: number; hw: number; hd: number }[] = [];
  const crowd = new Nearby(all);
  let found = 0;
  for (let k = 0; k < 4000; k++) {
    const [x, z, r] = [rng.range(-300, 300), rng.range(-300, 300), rng.range(0.1, 9)];
    const near = (q: (typeof all)[number]): boolean => Math.hypot(q.x - x, q.z - z) < q.hw + q.hd + r;
    const right = all.some(near);
    expect(crowd.some(x, z, r, near)).toBe(right);
    if (right) found++;
    // Most are small, some as large as a hall.
    if (k % 5 === 0) all.push({ x, z, hw: rng.next() < 0.05 ? 40 : rng.range(0.2, 6), hd: rng.range(0.2, 6) });
  }
  expect(found).toBeGreaterThan(500);
  expect(found).toBeLessThan(3500);
});
