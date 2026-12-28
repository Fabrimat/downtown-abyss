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
  expect(wayOut(walls, guest.x, guest.z)).toBe(false);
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
          if (!wayOut(solid.filter((it) => Math.hypot(it.x - p.x, it.z - p.z) < 6), p.x, p.z)) stuck.push(`city ${seed} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
        }
      }
    }
  }
  expect(all).toBeGreaterThan(300);
  expect(stuck).toEqual([]);
});
