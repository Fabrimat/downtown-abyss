/** Brown signs beside the roads: every rare place has some, each points towards one, and there are none anywhere else. */
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { FINDS, isFind, SIGNED, sightOf } from '../src/sim/plan/finds';
import { Land } from '../src/sim/plan/land';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { away } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';

const SEEDS = (process.env.SEEDS ?? '1,2').split(',').map(Number);
const N = 2;
/** Chunks around a place in which signs may stand: the furthest road, and half its length. */
const ROUND = Math.ceil((SIGNED[1] + 60) / CH);
/** Places to look at in each city. */
const MANY = 4;
const isSign = (it: Item): boolean => it.arch === ARCH['sightsign' satisfies ArchKey];

interface Place {
  name: string;
  x: number;
  z: number;
  signs: Item[];
  plan: Plan;
}

const places: Place[] = [];
const sights = new Map<Plan, { x: number; z: number }[]>();
for (const seed of SEEDS) {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const all: { x: number; z: number }[] = [];
  // One region more than is looked at, so that no place a sign may mean is missing.
  for (let i = -N - 2; i <= N + 1; i++) for (let j = -N - 2; j <= N + 1; j++) for (const b of plan.face(i, j).net.blocks) all.push(...[sightOf(b)].filter((q) => q !== undefined));
  sights.set(plan, all);
  const near = [...all].sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z)).slice(0, MANY);
  for (const q of near) {
    const [a, b] = [Math.floor(q.x / CH), Math.floor(q.z / CH)];
    const signs: Item[] = [];
    for (let i = a - ROUND; i <= a + ROUND; i++) for (let j = b - ROUND; j <= b + ROUND; j++) signs.push(...cutter.cut(i, j).items.filter(isSign));
    places.push({ name: `city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`, x: q.x, z: q.z, signs, plan });
  }
}

/** How far the arrow of a sign points towards a place: 1 straight at it, -1 away from it. */
function towards(it: Item, q: { x: number; z: number }): number {
  const d = Math.hypot(q.x - it.x, q.z - it.z);
  return ((q.x - it.x) * Math.cos(it.yaw) - (q.z - it.z) * Math.sin(it.yaw)) / d;
}

describe('brown signs', () => {
  test('nearly every rare place has signs around it, and not a forest of them', () => {
    expect(places.length).toBeGreaterThanOrEqual(SEEDS.length * 2);
    const counts = places.map((p) => p.signs.filter((it) => Math.hypot(it.x - p.x, it.z - p.z) < SIGNED[1] + 60 && towards(it, p) > 0).length);
    const told = places.map((p, k) => `${p.name}: ${counts[k]}`).join('; ');
    if (process.env.TELL) console.log(told);
    expect(counts.filter((n) => n > 0).length / counts.length, told).toBeGreaterThanOrEqual(0.75);
    for (const n of counts) expect(n, told).toBeLessThan(40);
  });

  test('each points towards a place that is near enough', () => {
    for (const p of places) {
      for (const it of p.signs) {
        const ok = sights.get(p.plan)!.some((q) => Math.hypot(q.x - it.x, q.z - it.z) < SIGNED[1] + 60 && towards(it, q) > 0.2);
        expect(ok, `${p.name}: the sign at ${it.x.toFixed(1)},${it.z.toFixed(1)} points nowhere`).toBe(true);
      }
    }
  });

  test('each stands beside a road, not on it', () => {
    for (const p of places) {
      for (const it of p.signs) {
        const roads = p.plan.around(it.x - 2, it.z - 2, it.x + 2, it.z + 2).flatMap((f) => p.plan.lines(f)).filter((l) => ROADS[l.kind]);
        const gap = Math.min(...roads.map((l) => away(l.pts, it.x, it.z) - l.half));
        const where = `${p.name}: the sign at ${it.x.toFixed(1)},${it.z.toFixed(1)}`;
        expect(gap, where).toBeGreaterThan(0.3);
        expect(gap, where).toBeLessThan(2);
      }
    }
  });
});

test('the page knows the rare places and nothing else', () => {
  for (const k of FINDS) expect(isFind(k)).toBe(true);
  expect(isFind('fields')).toBe(false);
  expect(isFind('downtown')).toBe(false);
});
