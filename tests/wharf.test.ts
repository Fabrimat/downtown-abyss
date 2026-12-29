/** What stands on a container terminal and floats in front of it, and the water that the largest ships need. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { TERMINAL, type Macro } from '../src/sim/plan/macro';
import { Plan } from '../src/sim/plan/plan';
import { OVER_SHIPS, STRIP, wharf } from '../src/sim/plan/port';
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
  const sections: [number, number][] = [];
  const cranes: number[] = [];
  const heights = new Set<string>();
  const machines: [number, number][] = [];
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
        if (u > 60 && u < 380 && w > -STRIP && w < 0 && !['gantry', 'quaycrane', 'bollard'].includes(key) && !(key === 'straddle' && w < -30)) wrong.push(`${key} at ${u.toFixed(0)},${w.toFixed(0)}`);
        if (key.startsWith('ship')) sections.push([u, w]);
        if (key === 'quaycrane') {
          cranes.push(u);
          heights.add(o.sy.toFixed(4));
        }
        if (key === 'straddle') {
          expect(o.roam).toBeGreaterThan(5);
          machines.push([u, o.roam!]);
        }
      }
    }
  }
  if (TELL) console.log(`WHARF ${seed}`, [...count].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
  expect(wrong).toEqual([]);
  expect(count.get('mole') ?? 0).toBe(0);
  expect(count.get('boxbay') ?? 0).toBeGreaterThan(100);
  expect(count.get('yardcrane') ?? 0).toBeGreaterThan(10);
  // Four tracks in the goods yard, each with its buffers, and wagons on two of them.
  expect(count.get('buffers')).toBe(4);
  expect(['boxcar', 'tankcar', 'hopper', 'flatcar'].reduce((s, k) => s + (count.get(k) ?? 0), 0)).toBeGreaterThan(8);
  // What has no room is left out without a word, so each kind of machine is counted.
  expect(count.get('truck') ?? 0).toBeGreaterThan(2);
  expect(count.get('stacker') ?? 0).toBeGreaterThan(1);

  // Ships are whole: one stern, three pieces and one bow in a line, without a gap.
  const ships = count.get('shipstern') ?? 0;
  expect(ships).toBeGreaterThan(0);
  expect([count.get('shipmid'), count.get('shipbow')]).toEqual([ships * 3, ships]);
  sections.sort((a, b) => a[0] - b[0]);
  for (let k = 0; k < sections.length; k++) {
    if (k % 5) expect(sections[k]![0] - sections[k - 1]![0]).toBeCloseTo(ARCH.shipmid.d, 3);
    // The side of the ship is clear of the quay, and the arms of the cranes reach over most of it.
    expect(sections[k]![1] - ARCH.shipmid.w / 2).toBeGreaterThan(1);
    expect(sections[k]![1]).toBeLessThan(OVER_SHIPS - 4);
  }

  // Cranes stand clear of each other, each works at its own time, and machines never meet.
  expect(cranes).toHaveLength(6);
  expect(heights.size).toBe(6);
  cranes.sort((a, b) => a - b);
  for (let k = 1; k < cranes.length; k++) expect(cranes[k]! - cranes[k - 1]!).toBeGreaterThan(ARCH.quaycrane.w + 1);
  expect(machines.length).toBeGreaterThan(2);
  machines.sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < machines.length; k++) expect(machines[k]![0] - machines[k]![1] - machines[k - 1]![0] - machines[k - 1]![1]).toBeGreaterThan(ARCH.straddle.d);
});
