import { expect, test } from 'vitest';
import { WORLD } from '../src/save';
import { room } from '../src/sim/plan/drives';
import { ROADS } from '../src/sim/plan/net';
import { BRANCHES, sizeOf } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { inside } from '../src/sim/plan/shape';
import { siteOf } from '../src/sim/plan/site';
import publicStart from './office-start.json';
import previewStart from './office-start-77.json';

/**
 * Where the four offices of the home town stand. The public game (world 76) keeps the places of world 61. The preview
 * of 1 January (world 77) has the motorways and state roads, which move offices in most cities, so it has a table of
 * its own. It is written down by
 *   RECORD_OFFICES=1 npx vitest run tests/office-groups.test.ts -t 'office groups in city'
 * which prints a line `OFFICES <seed> <places>` for every city.
 */
const record = !!process.env['RECORD_OFFICES'];
const TABLES: Record<number, typeof publicStart> = { 76: publicStart, 77: previewStart as typeof publicStart };
const start = TABLES[WORLD];

test('this world has a table of office places', () => {
  expect(start, `world ${WORLD} needs a table, see above`).toBeDefined();
});

function group(p: Plan, a: number, b: number, reverse = false) {
  const regions = p.posts(a, b);
  if (reverse) regions.reverse();
  const offices = regions.flatMap(([i, j]) => p.face(i, j).net.blocks.flatMap((block) => {
    const q = block.office;
    if (!q) return [];
    const { half, deep, way } = sizeOf(q);
    expect(ROADS[q.line.kind] && room(q.line, q.side, q.s, way)).toBe(true);
    for (const x of [-half, 0, half]) for (const z of [0, deep / 2, deep]) expect(inside(block.pts, ...siteOf(q, x, z))).toBe(true);
    return [q];
  }));
  expect(offices.map((q) => q.branch ?? 'bureau').sort()).toEqual([...BRANCHES, 'bureau'].sort());
  return reverse ? offices.reverse() : offices;
}

for (let seed = 1; seed <= publicStart.length; seed++) {
  test(`office groups in city ${seed}`, () => {
    const plan = new Plan(seed);
    const home = group(plan, 0, 0);
    const coords = (list: typeof home) => list.map((q) => [q.branch, q.x, q.z, q.dx, q.dz]);
    if (record) console.log(`OFFICES ${seed} ${JSON.stringify(coords(home))}`);
    else expect(coords(home)).toEqual(start?.[seed - 1]);
    const began = performance.now();
    const east = group(plan, 16, 0);
    const elapsed = performance.now() - began;
    const south = group(plan, 8, 14);
    const other = new Plan(seed);
    expect(coords(group(other, 8, 14, true))).toEqual(coords(south));
    expect(coords(group(other, 16, 0, true))).toEqual(coords(east));
    let minimum = Infinity;
    const groups = [home, east, south];
    for (const a of groups) for (const b of groups) if (a !== b) {
      for (const p of a) for (const q of b) minimum = Math.min(minimum, Math.hypot(p.x - q.x, p.z - q.z));
    }
    expect(minimum).toBeGreaterThanOrEqual(10000);
    let far = 0;
    const offices = groups.flat();
    for (let i = 0; i <= 160; i++) for (let j = 0; j <= 160 - i; j++) {
      const [x, z] = plan.macro.anchor(i / 10 + j / 20, j * 14 / 160);
      far = Math.max(far, Math.min(...offices.map((q) => Math.hypot(x - q.x, z - q.z))));
    }
    expect(far).toBeLessThan(10000);
    if (process.env['DISTANCES']) console.log('DIST', seed, Math.round(minimum), Math.round(far), Math.round(elapsed), JSON.stringify(coords([east.find(q => !q.branch)!, south.find(q => !q.branch)!])));
  }, 60000);
}
