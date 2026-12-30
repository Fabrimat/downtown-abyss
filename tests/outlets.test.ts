/** Restaurants, petrol stations, supermarkets and the like: a city has all of them, on dry ground, beside the road and not inside each other. */
import { expect, test } from 'vitest';
import { en } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { DISH, EATERY_NAMES, KITCHENS, signOf } from '../src/sim/eateries';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { dress } from '../src/sim/seasonal';
import type { Season } from '../src/sim/seasons';
import { WATER } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';
import { DT, empty } from './places';

const PLACES: readonly ArchKey[] = ['fuelroof', 'fuelshop', 'pump', 'supermarket', 'mall', 'cinema', 'marketstall', 'icekiosk', 'flowerkiosk'];
const OURS: ReadonlySet<ArchKey> = new Set<ArchKey>([...KITCHENS, 'fuelshop', 'supermarket', 'mall', 'cinema']);
/** So many squares in each direction from the start. */
const REACH = 17;

function city(seed: number, christmas = false): { cutter: Cutter; land: Land; items: Item[] } {
  const plan = new Plan(seed, christmas);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  const items: Item[] = [];
  for (let i = -REACH; i < REACH; i++) for (let j = -REACH; j < REACH; j++) items.push(...cutter.cut(i, j).items);
  return { cutter, land, items };
}

const cities = [1, 7].map((seed) => city(seed));

test('there is every kind of kitchen and shop', () => {
  const seen = new Set(cities.flatMap(({ items }) => items.map((it) => it.arch.key)));
  // Beach bars and cabins are at the sea and in the mountains, mostly further out than this. So are the service areas,
  // which the test of the motorways looks at.
  expect([...KITCHENS, ...PLACES].filter((k) => !seen.has(k) && !['beachbar', 'cabin', 'servicehouse', 'grillhall'].includes(k))).toEqual([]);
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

test('a retail park has its restaurant, and nobody stands in the car at the pump', () => {
  let parks = 0;
  let pumps = 0;
  for (const { items } of cities) {
    const near = (it: Item, key: ArchKey, d: number): Item[] => items.filter((o) => o.arch.key === key && Math.hypot(o.x - it.x, o.z - it.z) < d);
    for (const it of items) {
      if (it.arch.key === 'mall') {
        parks++;
        expect(near(it, 'burgerbar', 40).length, `mall at ${it.x.toFixed(0)}, ${it.z.toFixed(0)}`).toBeGreaterThan(0);
      }
      if (it.arch.key !== 'pump') continue;
      pumps++;
      for (const car of [...near(it, 'car', 8), ...near(it, 'sedan', 8)]) {
        const [s, c] = [Math.sin(car.yaw), Math.cos(car.yaw)];
        for (const o of near(car, 'person', 4)) {
          const [dx, dz] = [o.x - car.x, o.z - car.z];
          const inside = Math.abs(dx * c - dz * s) < car.arch.w / 2 && Math.abs(dx * s + dz * c) < car.arch.d / 2;
          expect(inside, `person at ${o.x.toFixed(1)}, ${o.z.toFixed(1)}`).toBe(false);
        }
      }
    }
  }
  expect(parks).toBeGreaterThan(2);
  expect(pumps).toBeGreaterThan(5);
});

test.each([true, false])('snowmen wait for snow, and the stalls of winter for the calendar. Christmas: %s', (christmas) => {
  const { cutter } = christmas ? city(1, true) : cities[0]!;
  const keys = (season: Season, date: Season): Set<string> => {
    const out = new Set<string>();
    for (let i = -REACH; i < REACH; i++) for (let j = -REACH; j < REACH; j++) for (const it of dress(cutter.cut(i, j), cutter, season, date)) out.add(it.arch.key);
    return out;
  };
  const bare = keys('spring', 'winter');
  expect(bare).toContain('chestnuts');
  expect(bare).toContain(christmas ? 'xmasstall' : 'pretzelcart');
  expect(bare).not.toContain(christmas ? 'pretzelcart' : 'xmasstall');
  expect(bare).not.toContain('snowman');
  const white = keys('winter', 'summer');
  expect(white).toContain('snowman');
  expect(white).not.toContain('icecart');
  expect(white).not.toContain('xmasstall');
});

test('a city is always the same', () => {
  const again = city(7);
  const list = (items: readonly Item[]): string[] => items.filter((it) => OURS.has(it.arch.key)).map((it) => `${it.arch.key} ${it.x} ${it.z} ${it.yaw}`);
  expect(list(again.items)).toEqual(list(cities[1]!.items));
});

test('a restaurant goes down under the name that was over its door', () => {
  const down: Obj[] = [];
  const game = empty({ r: 24, hooks: { swallowed: (o) => void (o.sign && down.push(o)) } });
  const { x, z } = game.hole;
  const o = game.world.spawn(ARCH.bakery, x + 21, z + 3, 0.4, 1, 1, 1, 0xffffff, State.Still);
  const name = signOf('bakery', x + 21, z + 3);
  expect(o.sign).toEqual(name);
  expect(game.claim(o, -3, 0)).toBe(true);
  let moved = 0;
  for (let t = 0; t < 12 && !down.includes(o); t += DT) {
    if (game.choice) game.decline();
    game.update(DT, 0, 0);
    moved = Math.max(moved, Math.hypot(o.x - x - 21, o.z - z - 3));
  }
  expect(down).toContain(o);
  expect(moved).toBeGreaterThan(1);
  expect(o.sign).toEqual(name);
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
