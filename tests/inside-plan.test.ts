/** The plan of the foundry before anything stands in it: do the areas fit together, and does no way end blind. */
import { describe, expect, test } from 'vitest';
import { DOORWAYS, OUTLINES, PATH, WAY, edges, within, type AreaId, type Corner } from '../src/sim/inside/plan';

type Place = AreaId | 'way';
const all: readonly (readonly [Place, readonly Corner[]])[] = [...(Object.entries(OUTLINES) as [AreaId, readonly Corner[]][]), ['way', WAY]];
const where = (x: number, z: number): Place[] => all.filter(([, o]) => within(o, x, z)).map(([id]) => id);

/** What lies on the two sides of each doorway. */
const links = DOORWAYS.map(([x, z]) => {
  const e = edges(all.map(([, o]) => o), 166, 120, () => false).find(({ a, b }) => {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz);
    return Math.abs((x - a[0]) * dz - (z - a[1]) * dx) < 1e-6 && t > 0 && t < 1;
  });
  if (!e) return { x, z, sides: [] as Place[], long: 0 };
  const [dx, dz] = [e.b[0] - e.a[0], e.b[1] - e.a[1]];
  const long = Math.hypot(dx, dz);
  const [nx, nz] = [(-dz / long) * 0.5, (dx / long) * 0.5];
  return { x, z, sides: [...where(x + nx, z + nz), ...where(x - nx, z - nz)], long };
});
// The anteroom is the last place of the way: nothing stands between the two.
const pairs = [...links.map((l) => l.sides), ['way', 'anteroom'] as Place[]];

/** Everything one can get to from the way, without one of the areas. */
function reached(without?: Place): Set<Place> {
  const got = new Set<Place>(['way']);
  for (let more = true; more; ) {
    more = false;
    for (const [a, b] of pairs) {
      if (a === without || b === without) continue;
      if (got.has(a!) !== got.has(b!)) {
        got.add(a!).add(b!);
        more = true;
      }
    }
  }
  return got;
}

describe('the plan of the foundry', () => {
  test('covers the whole floor, and no place twice', () => {
    const wrong: string[] = [];
    for (let x = -82.75; x < 83; x += 0.5) for (let z = -59.75; z < 60; z += 0.5) if (where(x + 0.01, z + 0.02).length !== 1) wrong.push(`${x} ${z}`);
    expect(wrong).toEqual([]);
  });

  test('has hardly a plain rectangle, and only straight and slanted edges', () => {
    const plain = all.filter(([, o]) => o.length <= 4).map(([id]) => id);
    expect(plain).toEqual(['boss']);
    for (const [id, o] of all) {
      o.forEach(([x, z], i) => {
        const [p, q] = o[(i + 1) % o.length]!;
        const [dx, dz] = [Math.abs(p - x), Math.abs(q - z)];
        expect(dx < 1e-6 || dz < 1e-6 || Math.abs(dx - dz) < 1e-6, `${id} ${x} ${z}`).toBe(true);
      });
    }
  });

  test('has every doorway between two different areas, with wall on either side of it', () => {
    links.forEach((l, i) => {
      expect(new Set(l.sides).size, `${l.x} ${l.z}`).toBe(2);
      expect(l.long, `${l.x} ${l.z}`).toBeGreaterThan(DOORWAYS[i]![2]);
    });
  });

  test('has no dead end: two ways into every area, and none hangs on another', () => {
    for (const [id] of all) {
      if (id === 'boss' || id === 'way') continue;
      expect(pairs.filter((p) => p.includes(id)).length, id).toBeGreaterThanOrEqual(2);
      expect(reached(id).size, id).toBe(all.length - 2);
    }
  });

  test('has a main way that bends, is eight metres wide all along and never leaves itself', () => {
    let bends = 0;
    for (let i = 0; i + 1 < PATH.length; i++) {
      const [[ax, az], [bx, bz]] = [PATH[i]!, PATH[i + 1]!];
      if (i > 0) {
        const [px, pz] = PATH[i - 1]!;
        const turn = Math.abs(Math.atan2(bx - ax, bz - az) - Math.atan2(ax - px, az - pz));
        if (Math.min(turn, 2 * Math.PI - turn) > 0.6) bends++;
      }
      for (let t = 0.03; t < 0.98; t += 0.02) {
        const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const p = where(x + Math.cos(a) * 3.5, z + Math.sin(a) * 3.5);
          if (z > -37 && z < 56) expect(p.every((id) => id === 'way' || id === 'anteroom'), `${x.toFixed(1)} ${z.toFixed(1)}`).toBe(true);
        }
      }
    }
    expect(bends).toBeGreaterThanOrEqual(2);
  });
});
