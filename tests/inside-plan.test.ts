/** The plan of the foundry before anything stands in it: do the areas fit together, and does no way end blind. */
import { describe, expect, test } from 'vitest';
import { DOORWAYS, OUTLINES, PATH, SHELL, WAY, boxed, edges, keepIn, within, type AreaId, type Corner, type Side } from '../src/sim/inside/plan';
import { HUG } from '../src/sim/inside/room';
import { INSIDE } from '../src/sim/inside/numbers';

type Place = AreaId | 'way';
const all: readonly (readonly [Place, readonly Corner[]])[] = [...(Object.entries(OUTLINES) as [AreaId, readonly Corner[]][]), ['way', WAY]];
const where = (x: number, z: number): Place[] => all.filter(([, o]) => within(o, x, z)).map(([id]) => id);

/** What lies on the two sides of each doorway. */
const links = DOORWAYS.map(([x, z]) => {
  const e = edges(() => false).find(({ a, b }) => {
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

const indoors = (x: number, z: number): boolean => SHELL.filter((o) => within(o.map(({ a }) => a), x, z)).length % 2 === 1;
const sides = SHELL.flat();
const longOf = ({ a, b }: Side): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

describe('the outer walls of the foundry', () => {
  test('are one closed ring and one around each court, with the building on their right', () => {
    expect(SHELL.length).toBe(3);
    for (const ring of SHELL) {
      ring.forEach((s, i) => {
        expect(ring[(i + 1) % ring.length]!.a).toEqual(s.b);
        const [x, z] = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
        expect(indoors(x + s.nx * 0.1, z + s.nz * 0.1), s.a.join()).toBe(true);
        expect(indoors(x - s.nx * 0.1, z - s.nz * 0.1), s.a.join()).toBe(false);
      });
    }
  });

  test('are as large as before, but no rectangle: no long straight side, slanted ones, a round end, deep recesses', () => {
    const ring = SHELL[0]!;
    const xs = ring.map(({ a }) => a[0]);
    const zs = ring.map(({ a }) => a[1]);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]).toEqual([-83, 83, -60, 60]);
    // What goes on in the same line is one side, whatever areas lie behind it.
    let run = 0;
    let longest = 0;
    for (const s of [...ring, ...ring]) {
      const last = ring[(ring.indexOf(s) + ring.length - 1) % ring.length]!;
      run = last.nx * s.nx + last.nz * s.nz > 0.9999 ? run + longOf(s) : longOf(s);
      longest = Math.max(longest, run);
    }
    expect(longest).toBeLessThanOrEqual(40);
    expect(ring.filter((s) => Math.abs(Math.abs(s.nx) - Math.abs(s.nz)) < 1e-6).length).toBeGreaterThanOrEqual(3);
    expect(ring.filter((s) => s.of === 'furnaces').length).toBeGreaterThanOrEqual(8);
    // From four places in the recesses it is eight metres or more to the line of the rectangle.
    for (const [x, z] of [[32, -53], [77, -20], [-76, 15], [30, 53], [-14.5, 51]] as const) expect(indoors(x, z), `${x} ${z}`).toBe(false);
  });

  test('hold a hole of any size from every place, and let it go again', () => {
    for (const r of [INSIDE.least, INSIDE.r, 3.5, INSIDE.most]) {
      const far = r * HUG;
      const gap = (x: number, z: number): number => Math.min(...sides.map(({ a, b }) => {
        const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
        const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      }));
      for (const s of sides) {
        for (let m = 0; m <= 1; m += 0.125) {
          const [x, z] = [s.a[0] + (s.b[0] - s.a[0]) * m, s.a[1] + (s.b[1] - s.a[1]) * m];
          // Pushed against the wall straight, and to either side of it, for a second each.
          for (const aside of [0, 1, -1]) {
            const p = { x: x + s.nx * far, z: z + s.nz * far, vx: 0, vz: 0 };
            keepIn(sides, p, far);
            const speed = INSIDE.speed / Math.hypot(1, aside);
            let went = [0, 0];
            for (let k = 0; k < 30; k++) {
              const before = [p.x, p.z];
              p.vx = (-s.nx - s.nz * aside) * speed;
              p.vz = (-s.nz + s.nx * aside) * speed;
              p.x += p.vx / 30;
              p.z += p.vz / 30;
              keepIn(sides, p, far);
              const what = `${r} ${s.a.join()} ${m} ${aside} step ${k}`;
              expect(indoors(p.x, p.z), what).toBe(true);
              expect(gap(p.x, p.z), what).toBeGreaterThan(far - 0.02);
              const now = [p.x - before[0]!, p.z - before[1]!];
              // Never faster than it goes, and never to and fro.
              if (k > 0) expect(Math.hypot(now[0]!, now[1]!), what).toBeLessThan(INSIDE.speed / 30 + 0.2);
              expect(now[0]! * went[0]! + now[1]! * went[1]!, what).toBeGreaterThan(-1e-3);
              went = now;
            }
            // And away again: straight back from where it came to rest it is free at once.
            const rest = [p.x, p.z];
            for (let k = 0; k < 6; k++) {
              p.x += ((s.nx + s.nz * aside) * speed) / 30;
              p.z += ((s.nz - s.nx * aside) * speed) / 30;
              keepIn(sides, p, far);
            }
            expect(Math.hypot(p.x - rest[0]!, p.z - rest[1]!), `${r} ${s.a.join()} ${m} ${aside}`).toBeGreaterThan(1.5);
          }
        }
      }
    }
  });

  test('of a plain hall are its four sides', () => {
    const p = { x: 90, z: 70, vx: 3, vz: 3 };
    keepIn(boxed(166, 120).flat(), p, 1);
    expect(p).toEqual({ x: 82, z: 59, vx: 0, vz: 0 });
  });
});

describe('the plan of the foundry', () => {
  test('covers all that lies within the outer walls and nothing else, and no place twice', () => {
    const wrong: string[] = [];
    let floor = 0;
    for (let x = -82.75; x < 83; x += 0.5) {
      for (let z = -59.75; z < 60; z += 0.5) {
        const here = indoors(x + 0.01, z + 0.02);
        if (here) floor++;
        if (where(x + 0.01, z + 0.02).length !== Number(here)) wrong.push(`${x} ${z}`);
      }
    }
    expect(wrong).toEqual([]);
    // A sixth or so less than the rectangle around it.
    expect(floor / 4 / (166 * 120)).toBeGreaterThan(0.78);
    expect(floor / 4 / (166 * 120)).toBeLessThan(0.88);
  });

  test('has hardly a plain rectangle, and only straight and slanted partitions', () => {
    const plain = all.filter(([, o]) => o.length <= 4).map(([id]) => id);
    expect(plain).toEqual(['boss']);
    for (const { a, b } of edges(() => false)) {
      const [dx, dz] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
      expect(dx < 1e-6 || dz < 1e-6 || Math.abs(dx - dz) < 1e-6, a.join()).toBe(true);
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
