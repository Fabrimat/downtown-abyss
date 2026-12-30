/** A region is the same whether the ones around it were there before it, came after it, or had been forgotten in between. */
import { expect, test } from 'vitest';
import { isCivic } from '../src/sim/plan/civic';
import type { Face } from '../src/sim/plan/face';
import { Plan } from '../src/sim/plan/plan';

const SEEDS = (process.env['SEEDS'] ?? '1,3,7,11').split(',').map(Number);
const AROUND = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [i, j] as const)).filter(([i, j]) => i !== 0 || j !== 0);

/** Where the places are that a region has one of at most. */
const sites = (f: Face): string[] =>
  f.net.blocks.flatMap((b) => [b.dam, b.fair, b.pad, b.mall, b.office, b.arena, b.zoo, b.odd].flatMap((q) => (q ? [`${b.id}: ${q.x.toFixed(3)},${q.z.toFixed(3)} on ${q.line.id} at ${q.s.toFixed(3)}`] : [])));

test.each(SEEDS)('the places of city %i do not depend on the way one came', { timeout: 240_000 }, (seed) => {
  const wrong: string[] = [];
  let places = 0;
  for (const [i, j] of [[0, 0], [2, -1], [-2, 1], [1, 2]] as const) {
    const alone = new Plan(seed).face(i, j);
    const own = sites(alone);
    const areas = [...alone.area];
    const later = new Plan(seed);
    for (const [a, b] of AROUND) later.face(i + a, j + b);
    const last = later.face(i, j);
    for (const [id, area] of areas) {
      if (isCivic(area)) places++;
      if (last.area.get(id) !== area) wrong.push(`region ${i},${j}, block ${id}: ${area} on its own, ${last.area.get(id)} after the others`);
    }
    expect(sites(last), `region ${i},${j}`).toEqual(own);
  }
  expect(places).toBeGreaterThan(1);
  expect(wrong).toEqual([]);
});
