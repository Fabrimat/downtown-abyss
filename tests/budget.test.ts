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

  test('stays small when a small picture was enough for a while and then there is more to draw', () => {
    const b = new Budget();
    /** Seconds with a given share of late pictures. */
    let owed = 0;
    const late = (seconds: number, share: number): void => {
      for (let t = 0; t < seconds; ) {
        owed += share;
        const dt = owed >= 1 ? 2 / 60 : 1 / 60;
        if (owed >= 1) owed--;
        b.sample(dt);
        t += dt;
      }
    };
    for (let k = 0; k < 300 && b.share > SHARES[3]; k++) late(0.1, 0.09);
    late(10, 0);
    expect(b.share).toBe(SHARES[3]);
    late(20, 0.25);
    expect(b.share).toBe(SHARES[3]);
  });

  test('helps a card that is slow all the time, and tries again in another run', () => {
    // The game never tells of more than 50 ms.
    const told = (b: Budget, seconds: number, cost: (share: number) => number): void => {
      for (let t = 0; t < seconds; t += 0.05) b.sample(Math.min(0.05, cost(b.share) / 1000));
    };
    const b = new Budget();
    told(b, 5, () => 60);
    expect(b.share).toBeLessThan(1);
    told(b, 30, () => 60);
    expect(b.share).toBe(1);
    told(b, 30, () => 60);
    expect(b.share).toBe(1);
    b.again();
    told(b, 5, () => 60);
    expect(b.share).toBeLessThan(1);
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
