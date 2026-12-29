/** Sine and its relatives for the plan of the city. `npm run engines` compares whole cities in two engines. */
import { expect, test } from 'vitest';
import { atan2, cbrt, cos, hypot, sin } from '../src/core/exact';
import { Rng } from '../src/core/rng';

const rng = new Rng(7);
const ANGLES = [0, 1e-9, Math.PI / 4, Math.PI / 2, Math.PI, Math.PI * 1.5, Math.PI * 2, ...Array.from({ length: 50_000 }, () => rng.range(-60, 60))].flatMap((a) => [a, -a]);
const PLACES = Array.from({ length: 50_000 }, () => [rng.range(-40, 40), rng.range(-1, 1) * rng.range(0, 40)] as const);

test('they are as good as those of the browser', () => {
  let worst = 0;
  const near = (a: number, b: number): void => void (worst = Math.max(worst, Math.abs(a - b)));
  for (const a of ANGLES) {
    near(sin(a), Math.sin(a));
    near(cos(a), Math.cos(a));
  }
  for (const [x, z] of PLACES) {
    near(atan2(x, z), Math.atan2(x, z));
    near(hypot(x, z) / 40, Math.hypot(x, z) / 40);
    near(cbrt(Math.abs(x) + 0.001), Math.cbrt(Math.abs(x) + 0.001));
  }
  expect(worst).toBeLessThan(2e-15);
});

test('along the axes the angle is the one that everybody expects', () => {
  for (const x of [0, -0, 1, -1, 7.5, -7.5]) {
    for (const z of [0, -0, 1, -1, 7.5, -7.5]) {
      if (x !== 0 && z !== 0) continue;
      expect(atan2(x, z), `${x}, ${z}`).toBe(Math.atan2(x, z));
    }
  }
});

test('they give the same bits everywhere', () => {
  // Taken once. When this is another number in some engine, cities there are others as well.
  let h = 0x811c9dc5;
  const bits = new DataView(new ArrayBuffer(8));
  const add = (v: number): void => {
    bits.setFloat64(0, v);
    h = Math.imul(h ^ bits.getInt32(0), 0x01000193);
    h = Math.imul(h ^ bits.getInt32(4), 0x01000193);
  };
  for (const a of ANGLES) [sin(a), cos(a)].forEach(add);
  for (const [x, z] of PLACES) [atan2(x, z), hypot(x, z), cbrt(Math.abs(x) + 0.001)].forEach(add);
  expect(h >>> 0).toBe(1833314827);
});
