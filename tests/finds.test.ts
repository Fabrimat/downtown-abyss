/** Rare places: the brown signs that lead to them, and their mark on the map. */
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Survey } from '../src/sim/atlas';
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

/** The place a sign means: the closest one that its arrow points to. The road leads there within 53 degrees, and the board may be turned by 30 more. */
function meant(it: Item, plan: Plan): { x: number; z: number } | undefined {
  const far = (q: { x: number; z: number }): number => Math.hypot(q.x - it.x, q.z - it.z);
  return sights
    .get(plan)!
    .filter((q) => far(q) < SIGNED[1] + 60 && towards(it, q) > 0)
    .sort((a, b) => far(a) - far(b))[0];
}

/** Do the ground plans of two things reach more than 5 cm into each other? */
function across(a: Item, b: Item): boolean {
  const axes = [a, b].flatMap((it) => [[Math.cos(it.yaw), -Math.sin(it.yaw)], [Math.sin(it.yaw), Math.cos(it.yaw)]] as const);
  const reach = (it: Item, [x, z]: readonly [number, number]): number =>
    (Math.abs(Math.cos(it.yaw) * x - Math.sin(it.yaw) * z) * it.arch.w * it.sx + Math.abs(Math.sin(it.yaw) * x + Math.cos(it.yaw) * z) * it.arch.d * it.sz) / 2;
  return axes.every((q) => Math.abs((a.x - b.x) * q[0] + (a.z - b.z) * q[1]) < reach(a, q) + reach(b, q) - 0.05);
}

describe('brown signs', () => {
  test('nearly every rare place has signs around it, and not a forest of them', () => {
    expect(places.length).toBeGreaterThanOrEqual(SEEDS.length * 2);
    // A sign between two places belongs to the closer one of those it points to.
    const counts = places.map((p) => p.signs.filter((it) => meant(it, p.plan)?.x === p.x && meant(it, p.plan)?.z === p.z).length);
    const told = places.map((p, k) => `${p.name}: ${counts[k]}`).join('; ');
    if (process.env.TELL) console.log(told);
    expect(counts.filter((n) => n > 0).length / counts.length, told).toBeGreaterThanOrEqual(0.75);
    for (const n of counts) expect(n, told).toBeLessThan(40);
  });

  test('each points towards a place that is near enough', () => {
    for (const p of places) {
      for (const it of p.signs) {
        expect(meant(it, p.plan), `${p.name}: the sign at ${it.x.toFixed(1)},${it.z.toFixed(1)} points nowhere`).toBeDefined();
      }
    }
  });

  test('each has firm ground under it, and nothing else in its place', () => {
    const wrong: string[] = [];
    for (const p of places) {
      const land = new Land(p.plan);
      const cutter = new Cutter(p.plan, land);
      for (const it of p.signs) {
        const where = `${p.name}: the sign at ${it.x.toFixed(1)},${it.z.toFixed(1)}`;
        if (land.ground(it.x, it.z) < -0.3 && !land.deck(it.x, it.z)) wrong.push(`${where} stands over water`);
        const { items } = cutter.cut(Math.floor(it.x / CH), Math.floor(it.z / CH));
        for (const q of items) {
          if (q.arch === it.arch || Math.hypot(q.x - it.x, q.z - it.z) > 12) continue;
          if (across(it, q)) wrong.push(`${where} stands in ${q.arch.key}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test('each stands beside a road, not on it', () => {
    for (const p of places) {
      for (const it of p.signs) {
        const roads = p.plan.around(it.x - 2, it.z - 2, it.x + 2, it.z + 2).flatMap((f) => p.plan.lines(f)).filter((l) => ROADS[l.kind]);
        const gap = Math.min(...roads.map((l) => away(l.pts, it.x, it.z) - l.half));
        const where = `${p.name}: the sign at ${it.x.toFixed(1)},${it.z.toFixed(1)}`;
        expect(gap, where).toBeGreaterThan(0.3);
        expect(gap, where).toBeLessThan(2);
        // On the right of those who go where it points: the road is on its left.
        const [rx, rz] = [Math.sin(it.yaw), Math.cos(it.yaw)];
        // The camera looks north, and sees more of the board than its edge.
        expect(Math.abs(rz), where).toBeGreaterThan(0.49);
        const near = (by: number): number => Math.min(...roads.map((l) => away(l.pts, it.x + rx * by, it.z + rz * by)));
        expect(near(-1), where).toBeLessThan(near(1));
      }
    }
  });

  test('they do not depend on the way one came', () => {
    for (const p of places) {
      const it = p.signs[0];
      if (!it) continue;
      const [a, b] = [Math.floor(it.x / CH), Math.floor(it.z / CH)];
      const plan = new Plan(p.plan.seed);
      const alone = new Cutter(plan, new Land(plan)).cut(a, b).items.filter(isSign);
      expect(alone, p.name).toEqual(p.signs.filter((q) => Math.floor(q.x / CH) === a && Math.floor(q.z / CH) === b));
    }
  });
});

test('every rare place has its mark on the map, however small it is', () => {
  for (const seed of SEEDS) {
    const survey = new Survey(seed);
    for (const p of places.filter((q) => q.plan.seed === seed)) {
      while (!survey.prepare(p.x, p.z, 300, 1000, () => performance.now()));
      const marks = [...survey.drawn(p.x - 200, p.z - 200, p.x + 200, p.z + 200)].flatMap((s) => s.names).filter((n) => isFind(n.area));
      expect(Math.min(...marks.map((n) => Math.hypot(n.x - p.x, n.z - p.z))), p.name).toBeLessThan(200);
    }
  }
});

test('the page knows the rare places and nothing else', () => {
  for (const k of FINDS) expect(isFind(k)).toBe(true);
  expect(isFind('fields')).toBe(false);
  expect(isFind('downtown')).toBe(false);
});
