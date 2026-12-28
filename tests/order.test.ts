/** A region is the same whether the ones around it were there before it, came after it, or had been forgotten in between. */
import { expect, test } from 'vitest';
import { isCivic } from '../src/sim/plan/civic';
import { Plan } from '../src/sim/plan/plan';

const SEEDS = (process.env['SEEDS'] ?? '1,3,7,11').split(',').map(Number);
const AROUND = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [i, j] as const)).filter(([i, j]) => i !== 0 || j !== 0);

test.each(SEEDS)('the places of city %i do not depend on the way one came', { timeout: 240_000 }, (seed) => {
  const wrong: string[] = [];
  let places = 0;
  for (const [i, j] of [[0, 0], [2, -1], [-2, 1], [1, 2]] as const) {
    const alone = [...new Plan(seed).face(i, j).area];
    const later = new Plan(seed);
    for (const [a, b] of AROUND) later.face(i + a, j + b);
    const last = new Map(later.face(i, j).area);
    for (const [id, area] of alone) {
      if (isCivic(area)) places++;
      if (last.get(id) !== area) wrong.push(`region ${i},${j}, block ${id}: ${area} on its own, ${last.get(id)} after the others`);
    }
  }
  expect(places).toBeGreaterThan(1);
  expect(wrong).toEqual([]);
});
