import { describe, expect, test } from 'vitest';
import { Budget } from '../src/render/budget';
import { EXTRAS, LIMITS, Pace } from '../src/render/extras';
import { Governor } from '../src/render/quality';
import { defaultSave, parseSave } from '../src/save';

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

test('a save from before the switches has all effects, and a limit that nobody offers is none', () => {
  const old = JSON.parse(JSON.stringify(defaultSave())) as { settings: Record<string, unknown> };
  for (const k of Object.keys(EXTRAS)) old.settings[k] = undefined;
  expect(parseSave(JSON.stringify(old)).settings).toMatchObject(EXTRAS);
  Object.assign(old.settings, { glow: false, pictures: 40 });
  expect(parseSave(JSON.stringify(old)).settings).toMatchObject({ ...EXTRAS, glow: false, pictures: 40 });
  Object.assign(old.settings, { glow: 'no', pictures: 7 });
  expect(parseSave(JSON.stringify(old)).settings).toMatchObject(EXTRAS);
});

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

  /** A device that needs `work` milliseconds for a picture, on a screen with so many in a second. What do its judges say after a minute? */
  function judged(hertz: number, most: number, work: number): { level: number; least: number } {
    const pace = new Pace();
    const governor = new Governor(2, 2);
    const budget = new Budget();
    const step = 1000 / hertz;
    let least = 1;
    let last = 0;
    for (let k = 0; k * step < 60000; ) {
      const now = 5000 + k * step + ((k * 7) % 5) * 0.3;
      let busy = 0;
      if (pace.due(now, most)) {
        const strain = pace.strain(last === 0 ? 1 / 60 : (now - last) / 1000, most);
        last = now;
        governor.sample(strain);
        budget.sample(Math.min(strain, 0.05));
        least = Math.min(least, budget.share);
        busy = work;
      }
      // The screen asks again when the picture is done, but only at its own beat.
      k += Math.max(1, Math.ceil(busy / step));
    }
    return { level: governor.level, least };
  }

  test('is not taken for a slow device, on any screen', () => {
    for (const hertz of [60, 75, 90, 120, 144]) for (const most of LIMITS) expect(judged(hertz, most, 5), `${most} on ${hertz}`).toEqual({ level: 2, least: 1 });
  });

  test('a device that has time enough for the limit keeps its level', () => {
    for (const hertz of [60, 75, 90, 120, 144]) expect(judged(hertz, 30, 24), String(hertz)).toEqual({ level: 2, least: 1 });
    expect(judged(60, 0, 24).level).toBeLessThan(2);
  });

  test('a device that does not even reach the limit is still helped', () => {
    for (const hertz of [60, 75, 90, 120, 144]) {
      for (const most of [40, 30]) {
        const { level, least } = judged(hertz, most, 62);
        expect(level, `${most} on ${hertz}`).toBeLessThan(2);
        expect(least, `${most} on ${hertz}`).toBeLessThan(1);
      }
    }
  });
});
