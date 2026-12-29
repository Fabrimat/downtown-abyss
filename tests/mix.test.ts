/** Not every wide road looks the same, and none of the sorts is hard to find. TELL=1 prints the lengths. */
import { expect, test } from 'vitest';
import { Plan } from '../src/sim/plan/plan';

const SEEDS = (process.env['SEEDS'] ?? '1,2,3,4,5,6').split(',').map(Number);

test('the wide roads around the start of a city are a mix', () => {
  const sum: Record<string, number> = {};
  const near: Record<string, number> = {};
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    const mine: Record<string, number> = {};
    const seen = new Set<number>();
    for (let i = -4; i < 4; i++) {
      for (let j = -4; j < 4; j++) {
        for (const l of plan.lines(plan.face(i, j))) {
          if (l.kind !== 'link' || seen.has(l.id)) continue;
          seen.add(l.id);
          const key = l.profile ?? 'plain';
          mine[key] = (mine[key] ?? 0) + l.length / 1000;
        }
      }
    }
    if (process.env['TELL']) console.log(`MIX ${seed}: ${Object.entries(mine).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')} km`);
    for (const [k, v] of Object.entries(mine)) {
      sum[k] = (sum[k] ?? 0) + v;
      if (v > 0.2) near[k] = (near[k] ?? 0) + 1;
    }
  }
  // Every sort lies near the start of at least half of the cities.
  for (const k of ['avenue', 'bus', 'cycle', 'tram', 'state', 'road', 'provincial']) expect(near[k] ?? 0, k).toBeGreaterThanOrEqual(SEEDS.length / 2);
  // Trams at most on two thirds of the wide ones.
  expect(sum['tram']!).toBeLessThan(2 * (sum['avenue']! + sum['bus']! + sum['cycle']!));
});
