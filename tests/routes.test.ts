/** The ways of the car ferries over the water: deep enough all along, and with nothing standing in them. */
import { expect, test } from 'vitest';
import { ARCH, BIRDS, FLAT } from '../src/sim/archetypes';
import type { Route } from '../src/sim/plan/ferries';
import { along } from '../src/sim/plan/shape';
import { CH, WATER } from '../src/sim/terrain';
import { World } from '../src/sim/world';

/** Metres from the middle of the way that have to be free: half of the ship, and a little. */
const FREE = ARCH.carferry.w / 2 + 1.5;

function routes(world: World): Route[] {
  const all = new Map<number, Route>();
  for (let x = -2400; x <= 2400; x += 800) for (let z = -2400; z <= 2400; z += 800) for (const r of world.plan.macro.routes(x, z)) all.set(r.id, r);
  return [...all.values()].slice(0, 4);
}

test.for([1, 2, 3, 5, 7, 8])('city %i: a berth has one ferry, and a landing is only there for one', { timeout: 60_000 }, (seed) => {
  const { macro } = new World(seed).plan;
  const calls = new Map<number, Set<number>>();
  const berths = new Map<number, boolean>();
  for (let x = -5600; x <= 5600; x += 800) {
    for (let z = -5600; z <= 5600; z += 800) {
      for (const r of macro.routes(x, z)) for (const b of [r.from, r.to]) calls.set(b.id, (calls.get(b.id) ?? new Set()).add(r.id));
      if (Math.max(Math.abs(x), Math.abs(z)) <= 3200) for (const b of macro.berths(x, z)) berths.set(b.id, b.landing);
    }
  }
  expect(calls.size).toBeGreaterThan(0);
  expect([...calls].filter(([, r]) => r.size > 1).map(([b]) => b)).toEqual([]);
  expect([...berths].filter(([b, landing]) => landing && !calls.has(b)).map(([b]) => b)).toEqual([]);
});

test.for([1, 2, 5])('city %i',{ timeout: 180_000 }, (seed) => {
  const world = new World(seed);
  const found = routes(world);
  expect(found.length).toBeGreaterThan(0);
  const wrong = new Map<string, number>();
  const note = (what: string): void => void wrong.set(what, (wrong.get(what) ?? 0) + 1);
  for (const r of found) {
    let length = 0;
    for (let k = 2; k < r.pts.length; k += 2) length += Math.hypot(r.pts[k]! - r.pts[k - 2]!, r.pts[k + 1]! - r.pts[k - 1]!);
    const chunks = new Set<string>();
    const spots: [number, number, number][] = [];
    for (let s = 5; s < length - 5; s += 4) {
      const [x, z, dx, dz] = along(r.pts, s);
      spots.push([x, z, s]);
      for (const o of [-6, 0, 6]) {
        const [px, pz] = [x - dz * o, z + dx * o];
        // At its berth the ship lies closer to the wall, and the ground still rises there.
        const near = Math.min(s, length - s) < 14;
        if (WATER - world.land.ground(px, pz) < (near ? 1.5 : 3)) note(`route ${r.id}: too shallow`);
        if (world.land.deck(px, pz)) note(`route ${r.id}: below a bridge`);
      }
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) chunks.add(`${Math.floor(x / CH) + a},${Math.floor(z / CH) + b}`);
    }
    for (const c of chunks) {
      const [i, j] = c.split(',').map(Number) as [number, number];
      const t = world.cutter.cut(i, j);
      for (const k of t.floats) {
        const o = t.items[k]!;
        if (BIRDS.has(o.arch.key) || FLAT.has(o.arch.key)) continue;
        const reach = Math.min(o.arch.w * o.sx, o.arch.d * o.sz) / 2;
        for (const [x, z, s] of spots) {
          if (Math.hypot(o.x - x, o.z - z) >= FREE + reach) continue;
          note(`route ${r.id}: ${o.arch.key} at ${s} of ${length.toFixed(0)}`);
          break;
        }
      }
    }
  }
  expect([...wrong].map(([k, n]) => `${k} (${n})`)).toEqual([]);
});
