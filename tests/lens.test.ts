/** The camera steps back while something large goes on, and comes back afterwards. */
import { describe, expect, test } from 'vitest';
import { Lens } from '../src/sim/lens';

const DT = 1 / 60;

/** The distance after so many seconds of an event that wants to be seen from so far away. */
function after(lens: Lens, r: number, event: number, seconds: number): number {
  const hole = { x: 0, z: 0, r, vx: 0, vz: 0 };
  lens.event = event;
  for (let t = 0; t < seconds; t += DT) {
    const was = lens.dist;
    lens.follow(hole, DT, 1.6);
    // Never a jump: at most a few metres in a tenth of a second.
    if (t > 0) expect(Math.abs(lens.dist - was)).toBeLessThan(1.5);
  }
  return lens.dist;
}

/** A camera that has been with a hole of this size for a while. */
function settled(r: number): Lens {
  const lens = new Lens();
  lens.cut({ x: 0, z: 0, r, vx: 0, vz: 0 });
  lens.follow({ x: 0, z: 0, r, vx: 0, vz: 0 }, 0, 1.6);
  return lens;
}

describe('the camera and an event', () => {
  test('goes out for it and comes back', () => {
    const lens = settled(4.7);
    const usual = lens.dist;
    expect(usual).toBeLessThan(65);
    expect(after(lens, 4.7, 125, 8)).toBeCloseTo(125, 0);
    expect(after(lens, 4.7, 0, 10)).toBeCloseTo(usual, 0);
  });

  test('does not lose a small hole', () => {
    const lens = settled(0.6);
    const usual = lens.dist;
    const out = after(lens, 0.6, 145, 10);
    expect(out).toBeGreaterThan(usual * 1.5);
    expect(out).toBeLessThan(usual * 3);
  });

  test('never comes closer for it', () => {
    const lens = settled(30);
    const usual = lens.dist;
    expect(usual).toBeGreaterThan(145);
    expect(after(lens, 30, 145, 6)).toBeCloseTo(usual, 3);
  });

  test('starts anew with a new run', () => {
    const lens = settled(4.7);
    const usual = lens.dist;
    after(lens, 4.7, 125, 8);
    lens.event = 0;
    const hole = { x: 900, z: 0, r: 4.7, vx: 0, vz: 0 };
    lens.cut(hole);
    lens.follow(hole, 0, 1.6);
    expect(lens.dist).toBeCloseTo(usual, 3);
  });
});
