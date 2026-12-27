/** How the hole blinks: quick down, slower up, sometimes twice, and never in the middle of something. */
import { expect, test } from 'vitest';
import { Blink } from '../src/render/eyes';

const STEP = 1 / 120;

/** Every closing, as the values of its frames. */
function watch(b: Blink, seconds: number, busy = false): { from: number; frames: number[] }[] {
  const out: { from: number; frames: number[] }[] = [];
  let before = 0;
  for (let t = 0; t < seconds; t += STEP) {
    b.update(STEP, busy);
    if (b.shut > 0 && before === 0) out.push({ from: t, frames: [] });
    if (b.shut > 0) out.at(-1)!.frames.push(b.shut);
    before = b.shut;
  }
  return out;
}

test('goes down quickly, closes fully, and comes up a little slower without a jump', () => {
  const seen = watch(new Blink(() => 0.5), 30);
  expect(seen.length).toBeGreaterThan(5);
  for (const { frames } of seen) {
    const first = frames.findIndex((s) => s === 1);
    const last = frames.lastIndexOf(1);
    expect(first).toBeGreaterThan(3);
    expect(frames.length - last).toBeGreaterThan(first * 1.5);
    expect(frames.length * STEP).toBeLessThan(0.4);
    for (const [k, s] of [...frames, 0].entries()) expect(Math.abs(s - (frames[k - 1] ?? 0))).toBeLessThan(0.25);
  }
});

test('closes twice now and then, never three times', () => {
  const always = watch(new Blink(() => 0.1), 30);
  const gaps = always.slice(1).map((s, k) => s.from - always[k]!.from);
  gaps.forEach((g, k) => expect(g < 0.6).toBe(k % 2 === 0));
  const never = watch(new Blink(() => 0.5), 30);
  expect(never.slice(1).every((s, k) => s.from - never[k]!.from > 1.5)).toBe(true);
});

test('waits while something is going on, and still closes at a low frame rate', () => {
  const b = new Blink(() => 0.5);
  expect(watch(b, 20, true)).toEqual([]);
  expect(watch(b, 1).length).toBe(1);
  const slow = new Blink(() => 0.5);
  let most = 0;
  for (let t = 0; t < 10; t += 1 / 20) {
    slow.update(1 / 20, false);
    most = Math.max(most, slow.shut);
  }
  expect(most).toBe(1);
});
