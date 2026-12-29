/** Things on the pavement and in rows: each lies the way its footprint says, and none stands in another. */
import type { BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { ARCHETYPES, type ArchKey } from '../src/sim/archetypes';
import type { Item } from '../src/sim/plan/fill';
import { World } from '../src/sim/world';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 3, 5];

interface Size {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** What a model covers near the ground, where things could stand in each other. */
function low(key: ArchKey, top = 1.1): Size {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const { cold, leaves } = geometry.userData as { cold: number; leaves: number };
  const s: Size = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (let i = cold; i < Math.min(leaves, pos.count); i++) {
    if (pos.getY(i) > top) continue;
    s.x0 = Math.min(s.x0, pos.getX(i));
    s.x1 = Math.max(s.x1, pos.getX(i));
    s.z0 = Math.min(s.z0, pos.getZ(i));
    s.z1 = Math.max(s.z1, pos.getZ(i));
  }
  return s;
}

test('no model lies across its own footprint', () => {
  const across: string[] = [];
  for (const { key, w, d, cat } of ARCHETYPES) {
    if (cat === 'people' || Math.max(w, d) < 1.25 * Math.min(w, d)) continue;
    const s = low(key, Infinity);
    const [x, z] = [s.x1 - s.x0, s.z1 - s.z0];
    if (!Number.isFinite(x + z)) continue;
    const off = (a: number, b: number): number => Math.abs(Math.log(a / w)) + Math.abs(Math.log(b / d));
    if (off(z, x) < off(x, z) - 0.15) across.push(`${key}: ${x.toFixed(2)} x ${z.toFixed(2)}, footprint ${w} x ${d}`);
  }
  expect(across).toEqual([]);
});

/** Everything that parks somewhere, except for lorries in their yards. */
const KINDS_PARKED: readonly ArchKey[] = ['car', 'mini', 'sedan', 'estate', 'suv', 'sports', 'cabrio', 'classic', 'pickup', 'electric', 'caravan', 'van', 'minibus', 'coach'];

/** What stands on pavements and squares. */
const CLUTTER: readonly ArchKey[] = ['bike', 'bench', 'bin', 'postbox', 'hydrant', 'planter', 'sign', 'stopsign', 'table', 'busstop', 'tramshelter', 'kiosk', 'stall', 'lamp', 'taxi', 'charger', ...KINDS_PARKED];

/** How deep two boxes stand in each other, in metres. */
function depth(a: Item, b: Item, sizes: ReadonlyMap<ArchKey, Size>): number {
  const box = (i: Item): { x: number; z: number; ux: number; uz: number; hw: number; hd: number } => {
    const s = sizes.get(i.arch.key)!;
    const [c, n] = [Math.cos(i.yaw), Math.sin(i.yaw)];
    const [mx, mz] = [((s.x0 + s.x1) / 2) * i.sx, ((s.z0 + s.z1) / 2) * i.sz];
    return { x: i.x + mx * c + mz * n, z: i.z - mx * n + mz * c, ux: c, uz: -n, hw: ((s.x1 - s.x0) / 2) * i.sx, hd: ((s.z1 - s.z0) / 2) * i.sz };
  };
  const [p, q] = [box(a), box(b)];
  let least = Infinity;
  for (const [ux, uz] of [[p.ux, p.uz], [-p.uz, p.ux], [q.ux, q.uz], [-q.uz, q.ux]] as const) {
    const half = (o: typeof p): number => Math.abs(o.ux * ux + o.uz * uz) * o.hw + Math.abs(-o.uz * ux + o.ux * uz) * o.hd;
    least = Math.min(least, half(p) + half(q) - Math.abs((p.x - q.x) * ux + (p.z - q.z) * uz));
    if (least <= 0) return 0;
  }
  return least;
}

test('nothing on a pavement stands in something else', () => {
  const sizes = new Map(CLUTTER.map((k) => [k, low(k)]));
  const found = new Map<string, number>();
  let bikes = 0;
  for (const seed of SEEDS) {
    const { cutter } = new World(seed);
    for (let i = -7; i <= 7; i++) {
      for (let j = -7; j <= 7; j++) {
        const items = cutter.cut(i, j).items.filter((it) => sizes.has(it.arch.key));
        for (let a = 0; a < items.length; a++) {
          const p = items[a]!;
          if (p.arch.key === 'bike') bikes++;
          for (let b = a + 1; b < items.length; b++) {
            const q = items[b]!;
            if (Math.abs(p.x - q.x) > 10 || Math.abs(p.z - q.z) > 10) continue;
            const deep = depth(p, q, sizes);
            if (deep < 0.05) continue;
            const key = [p.arch.key, q.arch.key].sort().join(' in ');
            found.set(key, (found.get(key) ?? 0) + 1);
            if (process.env['REPORT']) console.log(seed, key, deep.toFixed(2), p.x.toFixed(1), p.z.toFixed(1));
          }
        }
      }
    }
  }
  expect(bikes).toBeGreaterThan(50);
  expect(Object.fromEntries(found)).toEqual({});
});
