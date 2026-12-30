/** The case file: every stamp is a state of its own, and the next one comes nearer without jumps. */
import { describe, expect, test } from 'vitest';
import { FULL_ATTENTION } from '../src/sim/airlift';
import { Fold, STATES, STAYS, caseStatus } from '../src/ui/casefile';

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

  test('the folder does not open for a blink, and stays open once it is', () => {
    const f = new Fold();
    const at = (now: number, attention: number, truce = 0): boolean => f.update(now, attention, caseStatus(attention, step(attention), truce));
    // One bite, and a little less again.
    for (const [k, a] of [0, 0.03, 0.02, 0.028, 0.024].entries()) expect(at(k, a)).toBe(false);
    for (const [k, a] of [0.06, 0.02, 0.05, 0.01].entries()) expect(at(5 + k, a)).toBe(true);
    // Nothing is left of it at all.
    expect(at(5 + STAYS / 2, 0)).toBe(true);
    expect(at(5 + STAYS, 0)).toBe(false);
    expect(at(30, 1.2)).toBe(true);
    expect(at(31, 0.5, 60)).toBe(true);
    expect(at(30 + STAYS, 0.5, 50)).toBe(false);
  });

  test('a closed case is calm, whatever is eaten', () => {
    expect(caseStatus(0.9, 0, 12)).toEqual({ state: 'closed', stamps: 0, near: 0, alarm: 0 });
  });
});
