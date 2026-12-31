/**
 * The city is planned in small steps between two pictures, so no step may do much. This is measured in work, not in
 * time: how often the expensive parts run between one rest and the next.
 */
import { describe, expect, test } from 'vitest';
import { FaceBuilder, LOOKS } from '../src/sim/plan/face';
import { Plan } from '../src/sim/plan/plan';

/** The expensive parts, and how many of each fit into one step. */
const MOST = {
  /** The road in front of the door of a station. */
  gate: 1,
  /** A way for a new road to that door. */
  clear: LOOKS,
  /** A coast from border to border. */
  coastline: 1,
};

describe('one step of the planning', () => {
  test('does only a little work', () => {
    let done: Record<string, number> = {};
    const most: Record<string, number> = {};
    const all: Record<string, number> = {};
    const proto = FaceBuilder.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const were = new Map(Object.keys(MOST).map((name) => [name, proto[name]!]));
    for (const [name, was] of were) {
      proto[name] = function (this: unknown, ...a: unknown[]): unknown {
        done[name] = (done[name] ?? 0) + 1;
        return was.apply(this, a);
      };
    }
    try {
      for (const seed of [1, 4, 7]) {
        const plan = new Plan(seed);
        for (let j = -2; j <= 2; j++) {
          for (let i = -2; i <= 2; i++) {
            const job = (plan as unknown as { begin(i: number, j: number): Generator<undefined> }).begin(i, j);
            for (let over = false; !over; ) {
              done = {};
              over = job.next().done!;
              for (const [name, n] of Object.entries(done)) {
                most[name] = Math.max(most[name] ?? 0, n);
                all[name] = (all[name] ?? 0) + n;
              }
            }
          }
        }
      }
    } finally {
      for (const [name, was] of were) proto[name] = was;
    }
    for (const [name, limit] of Object.entries(MOST)) {
      expect(most[name], name).toBeLessThanOrEqual(limit);
      // And it did happen, far more often than fits into one step.
      expect(all[name], name).toBeGreaterThan(limit * 10);
    }
  });
});
