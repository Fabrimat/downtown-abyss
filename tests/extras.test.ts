import { describe, expect, test } from 'vitest';
import { Budget } from '../src/render/budget';
import { beyond, Pace } from '../src/render/extras';
import { Governor } from '../src/render/quality';

/** Times at which a screen shows pictures, a little uneven, and which of them are drawn. */
function drawn(hertz: number, most: number, seconds = 10): number[] {
  const pace = new Pace();
  const out: number[] = [];
  for (let k = 0; k < hertz * seconds; k++) {
    const now = 5000 + (k * 1000) / hertz + ((k * 7) % 5) * 0.3;
    if (pace.due(now, most)) out.push(now);
  }
  return out;
}

const gaps = (times: number[]): number[] => times.slice(1).map((t, k) => t - times[k]!);

describe('a limit for pictures', () => {
  test('none leaves every one', () => {
    expect(drawn(60, 0)).toHaveLength(600);
    expect(drawn(144, 0)).toHaveLength(1440);
  });

  test('draws as many as asked for, in an even beat where the screen allows it', () => {
    for (const [hertz, most] of [[60, 30], [120, 60], [120, 30], [120, 40], [90, 30]] as const) {
      const times = drawn(hertz, most);
      expect(Math.abs(times.length - most * 10), `${most} on ${hertz}`).toBeLessThanOrEqual(2);
      for (const g of gaps(times)) expect(Math.abs(g - 1000 / most), `${most} on ${hertz}`).toBeLessThan(3);
    }
  });

  test('is never more than asked for on other screens, and not much less', () => {
    for (const [hertz, most] of [[60, 40], [144, 60], [144, 40], [90, 60], [75, 30]] as const) {
      const n = drawn(hertz, most).length / 10;
      expect(n, `${most} on ${hertz}`).toBeLessThanOrEqual(most * 1.03);
      expect(n, `${most} on ${hertz}`).toBeGreaterThan(most * 0.85);
    }
  });

  test('a screen that is slower than the limit loses nothing', () => {
    expect(drawn(60, 60)).toHaveLength(600);
    expect(drawn(50, 60)).toHaveLength(500);
  });

  test('goes on at once after a stop, without a burst', () => {
    const pace = new Pace();
    for (let k = 0; k < 60; k++) pace.due(k * 16.667, 30);
    expect(pace.due(9000, 30)).toBe(true);
    let n = 0;
    for (let k = 1; k <= 60; k++) if (pace.due(9000 + k * 16.667, 30)) n++;
    expect(n).toBeLessThanOrEqual(31);
  });

  test('is not taken for a slow device', () => {
    const governor = new Governor(2);
    const budget = new Budget();
    for (let k = 0; k < 3000; k++) {
      expect(governor.level).toBeGreaterThanOrEqual(2);
      governor.sample(beyond(1 / 30, 30));
      budget.sample(beyond(1 / 30, 30));
    }
    expect(budget.share).toBe(1);
  });

  test('a device that does not even reach the limit is still helped', () => {
    const governor = new Governor(2);
    const budget = new Budget();
    let least = 1;
    for (let k = 0; k < 200; k++) {
      governor.sample(beyond(1 / 15, 30));
      budget.sample(beyond(1 / 15, 30));
      least = Math.min(least, budget.share);
    }
    expect(governor.level).toBeLessThan(2);
    expect(least).toBeLessThan(1);
  });
});
