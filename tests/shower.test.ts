import { describe, expect, test } from 'vitest';
import { SPELL, showerAt } from '../src/render/shower';

const DAY = 0;

describe('showers', () => {
  test('come now and then, and the same ones for the same city', () => {
    let wet = 0;
    let n = 0;
    let other = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (let t = 0; t < 900; t += 5, n++) {
        const { rain } = showerAt(seed, t, DAY);
        if (rain !== showerAt(seed, t, DAY).rain) other++;
        if (rain > 0.5) wet++;
      }
    }
    expect(other).toBe(0);
    expect(wet / n).toBeGreaterThan(0.08);
    expect(wet / n).toBeLessThan(0.25);
  });

  test('nothing jumps, also not where one spell gives way to the next', () => {
    let [step, least, most] = [0, 0, 0];
    for (let seed = 1; seed <= 40; seed++) {
      let was = showerAt(seed, 0, DAY);
      for (let t = 0.1; t < SPELL * 4; t += 0.1) {
        const is = showerAt(seed, t, DAY);
        for (const k of ['rain', 'wet', 'cover'] as const) {
          step = Math.max(step, Math.abs(is[k] - was[k]));
          least = Math.min(least, is[k]);
          most = Math.max(most, is[k]);
        }
        was = is;
      }
    }
    expect(step).toBeLessThan(0.03);
    expect(least).toBe(0);
    expect(most).toBe(1);
  });

  test('nothing jumps while it gets cold', () => {
    let step = 0;
    let most = 0;
    for (let seed = 1; seed <= 200; seed++) {
      let was = showerAt(seed, 0, 0.4);
      // The cold comes within two minutes, at another time in every city.
      const from = seed % 100;
      for (let t = 0.1; t < SPELL * 2; t += 0.1) {
        const is = showerAt(seed, t, Math.min(1, 0.4 + 0.005 * Math.max(0, t - from)));
        for (const k of ['rain', 'wet', 'cover'] as const) step = Math.max(step, Math.abs(is[k] - was[k]));
        most = Math.max(most, is.rain);
        was = is;
      }
    }
    expect(most).toBeGreaterThan(0.9);
    expect(step).toBeLessThan(0.05);
  });

  test('clouds come first, and the streets stay wet for a while', () => {
    const seed = [...Array(50).keys()].find((s) => showerAt(s, 100, DAY).rain > 0.9)!;
    let t = 100;
    while (showerAt(seed, t, DAY).rain > 0) t--;
    expect(showerAt(seed, t, DAY).cover).toBeGreaterThan(0.5);
    t = 100;
    while (showerAt(seed, t, DAY).rain > 0) t++;
    expect(showerAt(seed, t, DAY).wet).toBeGreaterThan(0.8);
    expect(showerAt(seed, t + 65, DAY).wet).toBeLessThan(0.6);
  });

  test('it never rains in winter', () => {
    let most = 0;
    for (let seed = 1; seed <= 40; seed++) for (let t = 0; t < 900; t += 10) most = Math.max(most, showerAt(seed, t, 1).rain);
    expect(most).toBe(0);
  });
});
