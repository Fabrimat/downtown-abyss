/** What stands on a container terminal and floats in front of it, and the water that the largest ships need. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { TERMINAL, type Macro } from '../src/sim/plan/macro';
import { Plan } from '../src/sim/plan/plan';
import { STRIP, wharf } from '../src/sim/plan/port';
import { CH, WATER } from '../src/sim/terrain';
import { World } from '../src/sim/world';

const TELL = Number(process.env['TELL'] ?? 0);

/** The first terminal around the middle of a city. */
function terminal(macro: Macro): readonly number[] | null {
  for (let r = 1; r < 6; r++) {
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        for (const south of [false, true]) {
          const l = macro.link(i, j, south);
          if (l.large) return macro.at(l, l.coast);
        }
      }
    }
  }
  return null;
}

test.for([1, 2, 5])('the terminal of city %i is full, and its strip and its water are free', { timeout: 120_000 }, (seed) => {
  const plan = new Plan(seed);
  const [cx, cz] = terminal(plan.macro) as [number, number];
  const q = plan.macro.quay(cx, cz)!;
  const world = new World(seed);
  const at = (a: number, v: number): [number, number] => [q.x + q.ux * a * q.large + q.vx * v, q.z + q.uz * a * q.large + q.vz * v];

  const shallow: string[] = [];
  for (let a = 40; a <= 370; a += 15) {
    // The ground is measured at corners of squares, so it still rises to the wall in the last metres.
    for (const v of [4, 10, 18, 40, 80, 150]) {
      const [x, z] = at(a, v);
      const deep = WATER - world.land.ground(x, z);
      if (deep < (v < 10 ? 3 : 6)) shallow.push(`${deep.toFixed(1)} m at ${a},${v}`);
    }
  }
  expect(shallow).toEqual([]);

  const count = new Map<string, number>();
  const wrong: string[] = [];
  const seen = new Set<string>();
  for (let a = 0; a <= TERMINAL.quay; a += CH / 3) {
    for (let v = -TERMINAL.deep; v <= 60; v += CH / 3) {
      const [x, z] = at(a, v);
      const [i, j] = [Math.floor(x / CH), Math.floor(z / CH)];
      if (seen.has(`${i},${j}`)) continue;
      seen.add(`${i},${j}`);
      for (const o of world.cutter.cut(i, j).items) {
        const key = Object.keys(ARCH).find((k) => ARCH[k as keyof typeof ARCH] === o.arch)!;
        const u = ((o.x - q.x) * q.ux + (o.z - q.z) * q.uz) * q.large;
        const w = (o.x - q.x) * q.vx + (o.z - q.z) * q.vz;
        if (!wharf(q, o.x, o.z) && !(w >= 0 && u > 0 && u < TERMINAL.quay)) continue;
        count.set(key, (count.get(key) ?? 0) + 1);
        if (u > 60 && u < 380 && w > -STRIP && w < 0 && !['gantry', 'bollard'].includes(key)) wrong.push(`${key} at ${u.toFixed(0)},${w.toFixed(0)}`);
      }
    }
  }
  if (TELL) console.log(`WHARF ${seed}`, [...count].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
  expect(wrong).toEqual([]);
  expect(count.get('gantry') ?? 0).toBeGreaterThan(5);
  expect((count.get('containers') ?? 0) + (count.get('container') ?? 0)).toBeGreaterThan(200);
  expect(count.get('freighter') ?? 0).toBeGreaterThan(2);
  expect(count.get('mole') ?? 0).toBe(0);
});
