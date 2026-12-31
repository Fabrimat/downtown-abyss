/** Businesses on the ground floors: how many, which ones where, and that what stands in front of them leaves the door free. */
import { expect, test } from 'vitest';
import { en } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import type { Area } from '../src/sim/plan/face';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { CH } from '../src/sim/terrain';
import { NAMES, SHOPFRONTS, TRADES, type TradeKey } from '../src/sim/trades';

const HOMES: ReadonlySet<ArchKey> = new Set<ArchKey>(['house', 'villa', 'rowhouse', 'cornershop', 'office', 'tower', 'spire', 'slab', 'fishhut']);

interface Count {
  homes: number;
  open: number;
  kinds: Map<TradeKey, number>;
}

/** Everything that stands in a few cities, by the area it is in. */
function survey(seeds: readonly number[], reach: number): { by: Map<Area, Count>; items: Item[][] } {
  const by = new Map<Area, Count>();
  const items: Item[][] = [];
  for (const seed of seeds) {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    const all: Item[] = [];
    for (let i = -reach; i < reach; i++) {
      for (let j = -reach; j < reach; j++) {
        for (const it of cutter.cut(i * 3, j * 3).items) {
          all.push(it);
          if (!HOMES.has(it.arch.key)) continue;
          const area = cutter.areaAt(it.x, it.z);
          if (!area) continue;
          const c = by.get(area) ?? { homes: 0, open: 0, kinds: new Map<TradeKey, number>() };
          by.set(area, c);
          c.homes++;
          if (it.fronts?.length) c.open++;
          for (const f of it.fronts ?? []) c.kinds.set(TRADES[f.trade]!.key, (c.kinds.get(TRADES[f.trade]!.key) ?? 0) + 1);
        }
      }
    }
    items.push(all);
  }
  return { by, items };
}

const { by, items } = survey([1, 7, 23], 9);

test('hardly a ground floor in the centre is without a business, and every village has its shops', () => {
  const share = (area: Area): number => by.get(area)!.open / by.get(area)!.homes;
  const table = [...by].map(([area, c]) => `${area}: ${c.open} of ${c.homes} (${Math.round((c.open / c.homes) * 100)} %), ${c.kinds.size} kinds`);
  if (process.env['TABLE']) console.log(table.join('\n'));
  expect(share('downtown')).toBeGreaterThan(0.85);
  expect(share('oldtown')).toBeGreaterThan(0.55);
  expect(share('village')).toBeGreaterThan(0.2);
  expect(share('fishing')).toBeGreaterThan(0.12);
  // Where people live it stays quiet.
  expect(share('suburbs')).toBeGreaterThan(0.05);
  expect(share('suburbs')).toBeLessThan(0.25);
  expect(by.get('downtown')!.kinds.size).toBeGreaterThan(18);
  expect(by.get('oldtown')!.kinds.size).toBeGreaterThan(22);
});

test('every kind is somewhere, and no two neighbours in one building sell the same', () => {
  const seen = new Set([...by.values()].flatMap((c) => [...c.kinds.keys()]));
  expect(TRADES.filter((t) => !t.mapped && !seen.has(t.key))).toEqual([]);
  expect(TRADES.filter((t) => t.mapped && seen.has(t.key))).toEqual([]);
  for (const it of items.flat()) for (let k = 1; k < (it.fronts?.length ?? 0); k++) expect(it.fronts![k]!.trade).not.toBe(it.fronts![k - 1]!.trade);
});

test('fronts fit on their buildings', () => {
  for (const [key, { z, at }] of Object.entries(SHOPFRONTS)) {
    const { w, d } = ARCH[key as ArchKey];
    expect(z).toBeLessThan(d / 2 + 0.05);
    for (const [x, wide] of at) expect(Math.abs(x) + wide / 2).toBeLessThanOrEqual(w / 2);
    at.slice(1).forEach(([x, wide], k) => expect(x - wide / 2).toBeGreaterThan(at[k]![0] + at[k]![1] / 2));
  }
});

test('nothing stands in a door, and chairs are where the pavement is', () => {
  let doors = 0;
  let blocked = 0;
  for (const all of items) {
    const cells = new Map<string, Item[]>();
    const cell = (x: number, z: number): string => `${Math.floor(x / CH)},${Math.floor(z / CH)}`;
    for (const it of all) if (it.arch.cat === 'street') cells.set(cell(it.x, it.z), [...(cells.get(cell(it.x, it.z)) ?? []), it]);
    for (const it of all) {
      for (const f of it.fronts ?? []) {
        const [s, c] = [Math.sin(it.yaw), Math.cos(it.yaw)];
        const [u, v] = [(f.x + (f.w / 7) * 2.6) * it.sx, SHOPFRONTS[it.arch.key]!.z * it.sz + 0.9];
        const [x, z] = [it.x + u * c + v * s, it.z - u * s + v * c];
        doors++;
        if ((cells.get(cell(x, z)) ?? []).some((o) => Math.hypot(o.x - x, o.z - z) < 0.55)) blocked++;
      }
    }
  }
  expect(doors).toBeGreaterThan(500);
  expect(blocked / doors).toBeLessThan(0.02);
});

test.each([['en', en.signs], ['it', italian.signs]] as const)('%s has short names for every sign', (_, signs) => {
  for (const { key } of TRADES) {
    const names = (signs[key] as string).split(' | ');
    expect(names, key).toHaveLength(NAMES);
    expect(new Set(names).size, key).toBe(NAMES);
    for (const n of names) expect(n.length, n).toBeLessThanOrEqual(24);
  }
  const all = Object.values(signs).flatMap((s) => (s as string).split(' | '));
  expect(new Set(all).size).toBe(all.length);
});
