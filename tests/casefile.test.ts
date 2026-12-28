/** The case file: every stamp is a state of its own, and the next one comes nearer without jumps. */
import { describe, expect, test } from 'vitest';
import { FULL_ATTENTION } from '../src/sim/airlift';
import { STATES, caseStatus } from '../src/ui/casefile';

/** The step the game announces while attention rises. */
const step = (a: number): number => (a >= FULL_ATTENTION ? 5 : Math.floor(a));

describe('case file', () => {
  test('goes from calm to alarm, a word for each stamp and never back on the way up', () => {
    const seen = [0, 1, 2, 3, 4, 5].map((n) => caseStatus(n, n, 0));
    expect(seen.map((s) => s.state)).toEqual([...STATES]);
    expect(seen.map((s) => s.alarm)).toEqual([0, 1, 1, 2, 2, 3]);
  });

  test('the next stamp fills up to the brim, and then it falls', () => {
    let last = caseStatus(0, 0, 0);
    for (let a = 0.01; a <= 5; a += 0.01) {
      const now = caseStatus(a, step(a), 0);
      if (now.stamps === last.stamps) expect(now.near).toBeGreaterThanOrEqual(last.near);
      else {
        expect(last.near).toBeGreaterThan(0.95);
        expect(now.near).toBeLessThan(0.05);
      }
      last = now;
    }
    expect(last).toEqual({ state: 'cork', stamps: 5, near: 0, alarm: 3 });
  });

  test('a stamp that has not been taken back yet does not pull the next one below nothing', () => {
    expect(caseStatus(1.7, 2, 0)).toMatchObject({ state: 'watched', near: 0 });
  });

  test('a closed case is calm, whatever is eaten', () => {
    expect(caseStatus(0.9, 0, 12)).toEqual({ state: 'closed', stamps: 0, near: 0, alarm: 0 });
  });
});
