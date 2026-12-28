/** A crossing is asked about while the city around it is still being built. It has to know every road that ends there at that moment. */
import { expect, test } from 'vitest';
import type { Face } from '../src/sim/plan/face';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { junction } from '../src/sim/plan/streets';

test.each([1, 2, 3])('city %i: a crossing never remembers a road that has been divided since', (seed) => {
  const plan = new Plan(seed);
  const { faces } = plan as unknown as { faces: Map<unknown, Face> };
  let ends = 0;
  let wrong = 0;
  const look = (): void => {
    for (const f of faces.values()) {
      for (const l of plan.lines(f)) {
        if (!ROADS[l.kind]) continue;
        for (const [node, start] of [[l.a, true], [l.b, false]] as const) {
          ends++;
          if (!junction(node).arms.some((a) => a.line === l && a.start === start)) wrong++;
        }
      }
    }
  };
  // In small steps, as in the game.
  let t = 0;
  for (let k = 0; k < 3000 && !plan.prepare(0, 0, 700, 1, () => t++); k++) if (k % 7 === 0) look();
  look();
  expect(ends).toBeGreaterThan(1000);
  expect(wrong).toBe(0);
});
