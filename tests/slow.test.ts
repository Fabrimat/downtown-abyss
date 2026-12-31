import { describe, expect, test } from 'vitest';
import { SLOW, SlowMotion } from '../src/core/slow';

const DT = 1 / 60;

describe('slow motion', () => {
  test('holds at a third, comes back softly, and ends at full speed', () => {
    const slow = new SlowMotion();
    expect(slow.step(DT)).toBe(1);
    slow.start('collapse');
    const speeds = Array.from({ length: 90 }, () => slow.step(DT));
    expect(speeds[0]).toBe(SLOW.collapse.rate);
    expect(speeds[35]).toBe(SLOW.collapse.rate);
    for (let k = 1; k < speeds.length; k++) {
      expect(speeds[k]!).toBeGreaterThanOrEqual(speeds[k - 1]!);
      expect(speeds[k]! - speeds[k - 1]!).toBeLessThan(0.05);
    }
    expect(speeds.at(-1)).toBe(1);
  });

  test('a shorter one does not cut off a longer one', () => {
    const slow = new SlowMotion();
    slow.start('collapse');
    slow.start('office');
    expect(slow.step(DT)).toBe(SLOW.collapse.rate);
  });
});
