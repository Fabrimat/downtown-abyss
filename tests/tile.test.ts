/** Chunks cut out of the plan: complete, the same in any order, and quick to make. */
import { describe, expect, test } from 'vitest';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { CH } from '../src/sim/terrain';

const SEEDS = (process.env.SEEDS ?? '1,2,3').split(',').map(Number);
const PLACES = [
  [0, 0],
  [250, -160],
] as const;
const R = 9;

function cutter(seed: number): Cutter {
  const plan = new Plan(seed);
  return new Cutter(plan, new Land(plan));
}

/** Ground on the lowest layer, in square metres. */
function floor(t: Tile): number {
  let sum = 0;
  const p = t.polys;
  for (let q = 0; q < p.length; q += 5 + p[q]! * 2) {
    if (p[q + 1] !== 0) continue;
    const n = p[q]!;
    let a = 0;
    for (let k = 0; k < n; k++) {
      const u = q + 5 + k * 2;
      const v = q + 5 + ((k + 1) % n) * 2;
      a += p[u]! * p[v + 1]! - p[v]! * p[u + 1]!;
    }
    expect(a).toBeLessThan(0);
    sum -= a / 2;
  }
  return sum;
}

describe.each(SEEDS)('chunks of world %i', (seed) => {
  const c = cutter(seed);
  for (const [px, pz] of PLACES) c.plan.around((px - R) * CH, (pz - R) * CH, (px + R) * CH, (pz + R) * CH);
  const tiles: Tile[] = [];
  let worst = 0;
  const t0 = performance.now();
  for (const [px, pz] of PLACES) {
    for (let i = px - R; i < px + R; i++) {
      for (let j = pz - R; j < pz + R; j++) {
        const t = performance.now();
        tiles.push(c.cut(i, j));
        worst = Math.max(worst, performance.now() - t);
      }
    }
  }
  const mean = (performance.now() - t0) / tiles.length;

  test('have ground everywhere but in the sea', () => {
    const items = tiles.reduce((n, t) => n + t.items.length, 0);
    const polys = tiles.reduce((n, t) => n + t.polys.length, 0);
    console.info(`seed ${seed}: ${mean.toFixed(2)} ms per chunk, worst ${worst.toFixed(1)}, ${(items / tiles.length).toFixed(0)} things, ${(polys / tiles.length).toFixed(0)} numbers of ground, ${tiles.reduce((n, t) => n + t.stops.length, 0)} stops, ${tiles.reduce((n, t) => n + t.signals.length, 0)} lights, ${tiles.reduce((n, t) => n + t.gates.length, 0)} gates`);
    const holes = tiles.filter((t) => {
      const wet = c.land.low(t.cx, t.cz) < 0;
      const a = floor(t);
      return a > CH * CH + 1 || (!wet && a < CH * CH - 1);
    });
    expect(holes.map((t) => `${t.cx},${t.cz} ${floor(t).toFixed(1)}`)).toEqual([]);
  });

  test('keep buildings off the streets and out of the water', () => {
    const bad: string[] = [];
    for (const t of tiles) for (const it of t.items) if (it.arch.cat === 'buildings' && c.land.surface(it.x, it.z) < -0.3) bad.push(`${it.arch.key} ${it.x.toFixed(0)},${it.z.toFixed(0)}`);
    expect(bad).toEqual([]);
  });

  test('never move anything onto asphalt, onto rails or into water', () => {
    // The same chunks as they were planned, with everything still in its first place.
    const d = cutter(seed);
    (d as unknown as { part: () => void }).part = () => undefined;
    let moved = 0;
    const bad: string[] = [];
    for (const t of tiles) {
      const plan = d.cut(t.cx, t.cz).items;
      expect(plan.length).toBe(t.items.length);
      t.items.forEach((it, k) => {
        const was = plan[k]!;
        expect(it.arch).toBe(was.arch);
        // Cones have got their place behind the kerb already.
        if (it.x === was.x && it.z === was.z && it.x !== it.to?.x) return;
        moved++;
        if (c.onRoad(it.x, it.z) || (c.land.ground(it.x, it.z) < -0.3 && !c.land.deck(it.x, it.z))) bad.push(`${it.arch.key} ${it.x.toFixed(1)}, ${it.z.toFixed(1)}`);
      });
    }
    expect(moved).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  test('are the same when the city is seen from the other end', () => {
    const d = cutter(seed);
    const some = tiles.filter((_, k) => k % 7 === 0).reverse();
    for (const t of some) {
      const u = d.cut(t.cx, t.cz);
      expect(u.items.map((i) => `${i.arch.key} ${i.x} ${i.z} ${i.yaw}`), `${t.cx},${t.cz}`).toEqual(t.items.map((i) => `${i.arch.key} ${i.x} ${i.z} ${i.yaw}`));
      expect(u.polys).toEqual(t.polys);
      expect(u.frames).toEqual(t.frames);
      expect(u.walls).toEqual(t.walls);
    }
  });

  test('are the same after the region has been forgotten, near and 200 km away', () => {
    const tell = (t: Tile): string =>
      JSON.stringify([
        t.area,
        t.items.map((i) => [i.arch.key, i.x, i.z, i.yaw, i.sx, i.tint]),
        t.polys,
        t.walls,
        [t.signals, t.gates].map((l) => l.map((q) => [q.item, q.node.id, q.arm])),
        [t.stops, t.platforms].map((l) => l.map((q) => [q.item, q.line.id, q.side, q.s])),
      ]);
    for (const [x, z] of [[-300, -200], [-200_000, 150_000], [150_000, 200_000]] as const) {
      const d = cutter(seed);
      const some: [number, number][] = [];
      for (let k = 0; k < 40; k++) some.push([Math.floor(x / CH) + (k % 8) * 3 - 10, Math.floor(z / CH) + Math.floor(k / 8) * 5 - 10]);
      const before = some.map(([a, b]) => tell(d.cut(a, b)));
      const face = d.plan.at(x, z);
      // Off to somewhere else, until nothing here is left, and back from the other side.
      for (const far of [9000, 16_000]) d.plan.prepare(x + far, z, 2200, Infinity, () => 0);
      expect(d.plan.ready(x - 1, z - 1, x + 1, z + 1) === null, 'forgotten').toBe(true);
      for (const far of [2500, 0]) d.plan.prepare(x - far, z + far, 1300, Infinity, () => 0);
      expect(d.plan.at(x, z) !== face, 'built again').toBe(true);
      const after = some.map(([a, b]) => tell(d.cut(a, b)));
      after.forEach((t, k) => expect(t === before[k], `chunk ${some[k]!.join()} of ${x},${z}`).toBe(true));
    }
  });
});
