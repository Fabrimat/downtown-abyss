/** Car parks are used: at no time of the day is one of them empty, and somebody who comes along the road still finds a place. */
import { expect, test } from 'vitest';
import { hourOf, HOURS } from '../src/sim/food';
import { crowdAt, crowdMost } from '../src/sim/plan/crowds';
import { CH } from '../src/sim/terrain';
import { World } from '../src/sim/world';
import { kindOf, nameOf, yardsOf } from './yards';

const SEEDS = [1, 5, 11];
const grounds = SEEDS.flatMap((s) => yardsOf(s, 600, 2)).filter((g) => g.yard.stands.some((s) => s.kind === 'space'));

test('what stands in a car park has its full size', () => {
  const wrong = new Set<string>();
  let n = 0;
  for (const g of grounds) {
    for (const it of g.items) {
      if (Math.abs(it.x - g.yard.x) > g.yard.hw + 1 || Math.abs(it.z - g.yard.z) > g.yard.hw + 1) continue;
      if (it.busy || it.arch.key === 'parksign') {
        n++;
        if (it.sx !== 1 || it.sy !== 1 || it.sz !== 1) wrong.add(`${it.arch.key} of ${it.sx} at the ${nameOf(g)}`);
      } else if (it.sx < 0.3) wrong.add(`${it.arch.key} of ${it.sx} at the ${nameOf(g)}`);
    }
  }
  expect([...wrong]).toEqual([]);
  expect(n).toBeGreaterThan(60);
});

test('cars stand there from the start, more or less of them by the time of day', { timeout: 300_000 }, () => {
  const wrong: string[] = [];
  const share = new Map<string, [number, number]>();
  for (const day of [0.25, 0.45, 0.6, 0.85]) {
    for (const seed of SEEDS) {
      const world = new World(seed);
      world.hour = day;
      for (const g of grounds) {
        if (g.seed !== seed) continue;
        const { yard } = g;
        world.stream(yard.x, yard.z, Math.hypot(yard.hw, yard.hd) + CH, Infinity);
        const spaces = yard.stands.filter((s) => s.kind === 'space');
        const cars = [...world.chunks.values()].flatMap((c) => c.objs).filter((o) => o?.arch.cat === 'vehicles');
        const n = spaces.filter((s) => cars.some((o) => Math.abs(o!.x - s.x) < 0.5 && Math.abs(o!.z - s.z) < 0.5)).length;
        if (n === 0 || n === spaces.length) wrong.push(`${n} of ${spaces.length} at ${hourOf(day)} at the ${nameOf(g)}`);
        const key = `${['supermarket', 'retail', 'mall'].includes(kindOf(g)) ? 'shops' : 'others'} ${hourOf(day)}`;
        const s = share.get(key) ?? share.set(key, [0, 0]).get(key)!;
        s[0] += n;
        s[1] += spaces.length;
      }
    }
  }
  const of = (key: string): number => share.get(key)![0] / share.get(key)![1];
  expect(wrong).toEqual([]);
  expect(of('shops noon')).toBeGreaterThan(0.55);
  expect(of('shops afternoon')).toBeGreaterThan(0.55);
  expect(of('shops night')).toBeLessThan(0.35);
  expect(of('others noon')).toBeGreaterThan(0.45);
  expect(of('others evening')).toBeGreaterThan(0.45);
  expect(of('others night')).toBeGreaterThan(0.2);
});

test('the plan knows the busiest hour', () => {
  for (const when of ['home', 'work', 'shop', 'dine', 'leisure', 'fun'] as const) {
    const all = HOURS.map(([, end]) => crowdAt(when, end - 0.01));
    expect(crowdMost(when)).toBe(Math.max(...all));
    expect(Math.min(...all)).toBeGreaterThan(0.1);
    expect(Math.max(...all)).toBeLessThan(0.85);
  }
});
