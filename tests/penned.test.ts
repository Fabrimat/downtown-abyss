/** Whoever sits between a table and a planter has to be able to get up and run. */
import { expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Act } from '../src/sim/folk';
import { Cutter } from '../src/sim/plan/chunk';
import type { Item } from '../src/sim/plan/fill';
import { Land } from '../src/sim/plan/land';
import { letOut, wayOut } from '../src/sim/plan/penned';
import { Plan } from '../src/sim/plan/plan';

const item = (key: ArchKey, x: number, z: number): Item => ({ arch: ARCH[key], x, z, yaw: 0, sx: 1, sy: 1, sz: 1, tint: 0 });

test('somebody who is walled in stands outside, everybody else stays', () => {
  const walls = [item('table', 0, 0), item('planter', 1.7, 0.6), item('planter', 1.7, -0.6), item('planter', 0.1, 1), item('planter', 0.1, -1)];
  const guest = { ...item('person', 0.78, 0), folk: { act: Act.Sit, day: true } };
  const other = { ...item('person', 8, 0), folk: { act: Act.Sit } };
  const items = [...walls, guest, other];
  expect(wayOut(walls, guest.x, guest.z, true)).toBe(false);
  letOut(items, [], (x) => x > 0);
  const moved = items[5]!;
  expect(moved).not.toBe(guest);
  expect(wayOut(walls, moved.x, moved.z)).toBe(true);
  expect(moved.x).toBeGreaterThan(0);
  expect(moved.folk).toEqual({ act: Act.Free, day: true });
  // The guest is shared with other chunks and stays as it was.
  expect([guest.x, guest.z, guest.folk.act]).toEqual([0.78, 0, Act.Sit]);
  expect(items[6]).toBe(other);
});

test('a gap to one side is not enough, and nobody sits in a planter', () => {
  // As it was in three places of two cities: the table, and what stands behind the chair.
  const at = (key: ArchKey, x: number, z: number, yaw = 0): Item => ({ ...item(key, x, z), yaw });
  expect(wayOut([at('table', 0.78, 0), at('planter', -1.06, -0.2, Math.PI)], 0, 0, true)).toBe(false);
  expect(wayOut([at('table', 0.06, -0.78, Math.PI / 2), at('planter', 0.1, 1.16), at('bin', 1.33, 1.55), at('bin', 1.31, 0.21)], 0, 0, true)).toBe(false);
  expect(wayOut([at('table', -0.09, 0.78, Math.PI / 2), at('delivery', 0.66, -1.44), at('delivery', 0.55, -0.44)], 0, 0, true)).toBe(false);
  expect(wayOut([at('table', 0.78, 0)], 0, 0, true)).toBe(true);
});

test('what stands over the edge of the chunk is in the way too', () => {
  const guest = { ...item('person', 0.78, 0), folk: { act: Act.Sit } };
  const items = [item('table', 0, 0), item('planter', 0.1, 1), item('planter', 0.1, -1), guest];
  letOut(items, [item('planter', 1.7, 0.6), item('planter', 1.7, -0.6)], () => true);
  expect(items[3]).not.toBe(guest);
});

test('nobody in a city is walled in', () => {
  const stuck: string[] = [];
  let all = 0;
  for (const seed of [2, 4]) {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    const tiles = new Map<string, Item[]>();
    const tile = (i: number, j: number): Item[] => {
      const key = `${i} ${j}`;
      if (!tiles.has(key)) tiles.set(key, cutter.cut(i, j).items);
      return tiles.get(key)!;
    };
    for (let i = -6; i < 6; i++) {
      for (let j = -6; j < 6; j++) {
        const items = tile(i, j);
        const solid = [-1, 0, 1].flatMap((u) => [-1, 0, 1].flatMap((v) => tile(i + u, j + v))).filter((it) => ['table', 'planter', 'bin', 'bench', 'trolley', 'menuboard'].includes(it.arch.key));
        for (const p of items) {
          if (p.arch.cat !== 'people' || p.y) continue;
          all++;
          if (!wayOut(solid.filter((it) => Math.hypot(it.x - p.x, it.z - p.z) < 6), p.x, p.z, p.folk?.act === Act.Sit)) stuck.push(`city ${seed} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
        }
      }
    }
  }
  expect(all).toBeGreaterThan(300);
  expect(stuck).toEqual([]);
});
