/** Restaurants, petrol stations, supermarkets and the like: a city has all of them, on dry ground, beside the road and not inside each other. */
import { expect, test } from 'vitest';
import { en } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { DISH, EATERY_NAMES, KITCHENS } from '../src/sim/eateries';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { WATER } from '../src/sim/terrain';

const PLACES: readonly ArchKey[] = ['fuelroof', 'fuelshop', 'pump', 'supermarket', 'mall', 'cinema', 'marketstall', 'icekiosk', 'flowerkiosk'];
const OURS: ReadonlySet<ArchKey> = new Set<ArchKey>([...KITCHENS, 'fuelshop', 'supermarket', 'mall', 'cinema']);
/** So many squares in each direction from the start. */
const REACH = 17;

function city(seed: number): { cutter: Cutter; land: Land; items: Item[] } {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  const items: Item[] = [];
  for (let i = -REACH; i < REACH; i++) for (let j = -REACH; j < REACH; j++) items.push(...cutter.cut(i, j).items);
  return { cutter, land, items };
}

const cities = [1, 7].map(city);

test('there is every kind of kitchen and shop', () => {
  const seen = new Set(cities.flatMap(({ items }) => items.map((it) => it.arch.key)));
  // Beach bars and cabins are at the sea and in the mountains, further out than this.
  expect([...KITCHENS, ...PLACES].filter((k) => !seen.has(k))).toEqual(['beachbar', 'cabin']);
});

test('they stand beside the road, on dry ground, and not in one another', () => {
  const wrong: string[] = [];
  let looked = 0;
  for (const { cutter, land, items } of cities) {
    const big = items.filter((it) => it.arch.cat === 'buildings' || it.arch.cat === 'civic');
    for (const it of items) {
      if (!OURS.has(it.arch.key)) continue;
      looked++;
      const where = `${it.arch.key} at ${it.x.toFixed(0)}, ${it.z.toFixed(0)}`;
      const [s, c] = [Math.sin(it.yaw), Math.cos(it.yaw)];
      const { w, d } = it.arch;
      for (const [u, v] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const [a, b] = [(u * w) / 2, (v * d) / 2];
        const [x, z] = [it.x + a * c + b * s, it.z - a * s + b * c];
        if (cutter.onRoad(x, z)) wrong.push(`${where} is on a road`);
        if (land.ground(x, z) < WATER) wrong.push(`${where} is in the water`);
      }
      for (const o of big) {
        if (o === it || Math.hypot(o.x - it.x, o.z - it.z) > 60) continue;
        const [dx, dz] = [it.x - o.x, it.z - o.z];
        const [os, oc] = [Math.sin(o.yaw), Math.cos(o.yaw)];
        if (Math.abs(dx * oc - dz * os) < o.arch.w / 2 && Math.abs(dx * os + dz * oc) < o.arch.d / 2) wrong.push(`${where} is inside a ${o.arch.key}`);
      }
    }
  }
  expect([...new Set(wrong)]).toEqual([]);
  expect(looked).toBeGreaterThan(60);
});

test('a city is always the same', () => {
  const again = city(7);
  const list = (items: readonly Item[]): string[] => items.filter((it) => OURS.has(it.arch.key)).map((it) => `${it.arch.key} ${it.x} ${it.z} ${it.yaw}`);
  expect(list(again.items)).toEqual(list(cities[1]!.items));
});

test('every kitchen has its names in both languages', () => {
  for (const lang of [en, italian]) {
    for (const k of KITCHENS) {
      const names = String(lang.eateries[k]).split(' | ');
      expect(new Set(names).size, k).toBe(EATERY_NAMES);
      for (const n of names) expect(n.trim().length, k).toBeGreaterThan(3);
    }
  }
  for (const dish of Object.values(DISH)) expect(ARCH[dish].h).toBeGreaterThan(0);
});
