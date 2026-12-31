import { expect, test } from 'vitest';
import { room } from '../src/sim/plan/drives';
import { ROADS } from '../src/sim/plan/net';
import { BRANCHES, sizeOf } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { inside } from '../src/sim/plan/shape';
import { siteOf } from '../src/sim/plan/site';
import start from './office-start.json';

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

for (let seed = 1; seed <= start.length; seed++) {
  test(`office groups in city ${seed}`, () => {
    const plan = new Plan(seed);
    const home = group(plan, 0, 0);
    const coords = (list: typeof home) => list.map((q) => [q.branch, q.x, q.z, q.dx, q.dz]);
    expect(coords(home)).toEqual(start[seed - 1]);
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
