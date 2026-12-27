import { describe, expect, test } from 'vitest';
import { Budget, SHARES } from '../src/render/budget';

/** Plays for some seconds on a screen with 60 pictures per second. `cost` tells the milliseconds of work at a share of the size. */
function play(b: Budget, seconds: number, cost: (share: number) => number, beat = 1000 / 60): number {
  let changes = 0;
  let spare = 0;
  for (let t = 0; t < seconds; ) {
    // Work that is over by a little adds up until a picture misses its turn.
    spare = Math.max(0, spare + cost(b.share) - beat);
    const turns = spare > beat * 0.5 ? 2 : 1;
    if (turns > 1) spare = 0;
    const dt = (beat * turns) / 1000;
    t += dt;
    if (b.sample(dt)) changes++;
  }
  return changes;
}

const by = (whole: number, fixed = 3) => (share: number): number => fixed + (whole - fixed) * share * share;

describe('the size of the inner picture', () => {
  test('stays whole while every picture is in time', () => {
    const b = new Budget();
    expect(play(b, 120, by(14))).toBe(0);
    expect(b.share).toBe(1);
  });

  test('goes down as far as it has to, and stays there most of the time', () => {
    const b = new Budget();
    play(b, 12, by(19));
    expect(b.share).toBeLessThan(1);
    expect(by(19)(b.share)).toBeLessThan(1000 / 60);
    // It looks now and then whether there is room again, less and less often.
    expect(play(b, 600, by(19))).toBeLessThan(14);
  });

  test('comes back when there is room again', () => {
    const b = new Budget();
    play(b, 12, by(19));
    play(b, 200, by(9));
    expect(b.share).toBe(1);
  });

  test('gives up when a smaller picture changes nothing', () => {
    const slow = new Budget();
    play(slow, 20, () => 25);
    expect(slow.share).toBe(1);
    expect(play(slow, 300, () => 25)).toBe(0);
    // The same for a screen that only takes 40 pictures per second.
    const screen = new Budget();
    play(screen, 20, () => 5, 25);
    expect(screen.share).toBe(1);
  });

  test('a single long stop, another tab or a pause is no reason', () => {
    const b = new Budget();
    for (let k = 0; k < 2000; k++) expect(b.sample(k % 120 === 7 ? 0.5 : k % 90 === 3 ? 0 : k % 60 === 5 ? 0.034 : 1 / 60)).toBe(false);
    expect(b.share).toBe(1);
  });

  test('another level begins whole', () => {
    const b = new Budget();
    play(b, 12, by(30));
    expect(b.share).toBe(SHARES[3]);
    b.reset();
    expect(b.share).toBe(1);
  });
});
