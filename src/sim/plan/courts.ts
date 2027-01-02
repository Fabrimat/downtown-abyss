/**
 * The ground between the houses of a real city, where the map says nothing about it: asphalt courts, small
 * gardens, paved yards with washing lines, and corners with sheds. Each lies behind or beside a house, on ground of its own.
 */
import { atan2, cos, sin } from '../../core/exact';
import type { Lot } from './fill';
import { LAWN, SURFACE, type Surface } from './ground';
import type { Pad } from './plot';

const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;

export type Court = 'court' | 'garden' | 'yard' | 'work';

/** Width along the wall and depth of each kind, what it is paved with and in which colours. */
const COURTS: Record<Court, { w: number; d: number; surface: Surface; colours: readonly number[] }> = {
  court: { w: 10, d: 5.4, surface: SURFACE.asphalt, colours: [0x7c7c7e, 0x8a8884] },
  garden: { w: 7.4, d: 6, surface: SURFACE.grass, colours: [LAWN] },
  yard: { w: 7, d: 5.4, surface: SURFACE.paving, colours: [0xc98d6b, 0xb9735a, 0xd8cdb8] },
  work: { w: 7.4, d: 5.6, surface: SURFACE.plain, colours: [0x9b8064, 0x8f7a62] },
};

/** How often each is met: where the houses are high, and where they are low. */
const TALL: Record<Court, number> = { court: 0.55, garden: 0.25, yard: 0.15, work: 0.05 };
const LOW: Record<Court, number> = { court: 0.2, garden: 0.3, yard: 0.3, work: 0.2 };
/** From so many floors on the houses of a block are high. */
const HIGH = 3.5;
/** Square metres of open ground for one court, and the most of them in a block. */
const EACH = 170;
const MOST = 18;
/** Metres between a house and its court. */
const GAP = 1.2;

/** Does a rectangle come near ground that is painted already? Two on the same ground would flicker. */
function painted(pads: readonly Pad[], x0: number, z0: number, x1: number, z1: number): boolean {
  return pads.some(({ pts }) => {
    let [w, n, e, s] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < pts.length; k += 2) {
      [w, e] = [Math.min(w, pts[k]!), Math.max(e, pts[k]!)];
      [n, s] = [Math.min(n, pts[k + 1]!), Math.max(s, pts[k + 1]!)];
    }
    return x0 < e && x1 > w && z0 < s && z1 > n;
  });
}

/** Lays out courts beside the houses of a block, seven numbers each. `open` is the ground without them, in square metres. */
export function* courts(l: Lot, houses: readonly number[], open: number): Generator<undefined, void> {
  const { rng } = l;
  const count = houses.length / 7;
  if (count === 0) return;
  let floors = 0;
  for (let k = 5; k < houses.length; k += 7) floors += houses[k]!;
  const shares = floors / count >= HIGH ? TALL : LOW;
  const draw = (): Court => {
    let r = rng.next();
    for (const key of Object.keys(shares) as Court[]) if ((r -= shares[key]) < 0) return key;
    return 'garden';
  };
  for (let k = Math.min(MOST, Math.round(open / EACH)); k > 0; k--) {
    yield;
    const kind = draw();
    const { w, d, surface, colours } = COURTS[kind];
    for (let t = 0; t < 8; t++) {
      const q = rng.int(count) * 7;
      // Never at the front, where the doors are.
      const side = 1 + rng.int(3);
      const a = (houses[q + 2]! * Math.PI) / 180 + side * (Math.PI / 2);
      const [wide, deep] = side % 2 ? [houses[q + 4]!, houses[q + 3]!] : [houses[q + 3]!, houses[q + 4]!];
      // Outwards from the wall, and along it.
      const [nx, nz] = [sin(a), cos(a)];
      const [ux, uz] = [nz, -nx];
      const out = deep / 2 + GAP + d / 2;
      const along = rng.range(-0.3, 0.3) * wide;
      const [x, z] = [houses[q]! + nx * out + ux * along, houses[q + 1]! + nz * out + uz * along];
      if (!l.fits(x, z, ux, uz, w / 2, d / 2, 0.3)) continue;
      /** So far along the wall and away from it, seen from the middle. */
      const at = (u: number, v: number): [number, number] => [x + ux * u + nx * v, z + uz * u + nz * v];
      const corners = [at(-w / 2, -d / 2), at(w / 2, -d / 2), at(w / 2, d / 2), at(-w / 2, d / 2)];
      const xs = corners.map((p) => p[0]);
      const zs = corners.map((p) => p[1]);
      if (painted(l.pads, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))) continue;
      l.pads.push({ layer: 1, pts: corners.flat(), surface, colour: rng.pick(colours) });
      furnish(l, kind, at, atan2(nx, nz), atan2(-nx, -nz));
      l.hold(x, z, ux, uz, w / 2, d / 2);
      break;
    }
  }
}

/** Puts into a court what belongs there. `away` looks away from the house, `home` back at it. */
function furnish(l: Lot, kind: Court, at: (u: number, v: number) => [number, number], away: number, home: number): void {
  const { rng } = l;
  const along = away + Math.PI / 2;
  const put = (key: Parameters<Lot['put']>[0], u: number, v: number, yaw: number, tint = 0xffffff, sx = 1, sy = sx): void => {
    const [x, z] = at(u, v);
    l.put(key, x, z, yaw, tint, sx, sy, sx);
  };
  if (kind === 'court') {
    // No car or bike: those stand only where a way leads to them from the road, see `parking`.
    put('hoop', -3.6, 0, along);
    put('bin', 3.4, 1.8, home, 0x46597a);
    put('bin', 4.3, 1.8, home, 0x3f7a52);
    put('crate', 3.6, -1.6, rng.range(0, 6.283), 0xffffff, 0.8);
    put(rng.chance(0.5) ? 'barrel' : 'planter', 1.8, 2, home, 0x9d6b45, 0.8);
  } else if (kind === 'garden') {
    put(rng.chance(0.5) ? 'appletree' : 'tree', -1.8, 0.7, rng.range(0, 6.283), rng.pick(LEAVES), 0.75);
    put('bush', 2.4, 1.8, 0, rng.pick(LEAVES), 0.9);
    put('flowers', 1.4, -1.2, away, rng.pick([0xf2b8c6, 0xf4d35e, 0xffffff]));
    put('flowers', -1.6, -2, away, rng.pick([0xf2b8c6, 0xf4d35e, 0xffffff]));
    put(rng.chance(0.5) ? 'cabbage' : 'pots', 2.2, 0, away, rng.pick(LEAVES));
    // The low wall at the far end.
    put('fence', -1.8, 2.8, away, 0xd9cdb4, 0.88);
    put('fence', 1.8, 2.8, away, 0xd9cdb4, 0.88);
  } else if (kind === 'yard') {
    put('washline', -0.6, 1.2, away, rng.pick([0xffffff, 0xbcd3e6, 0xf2c4a4]));
    put('pots', 2.4, -1.6, home);
    put(rng.chance(0.5) ? 'table' : 'planter', -2, -1, home, rng.pick([0xd9574a, 0x3f8f86, 0xf4d9a0]), 0.85);
    put(rng.chance(0.5) ? 'barrel' : 'crate', 2.8, 0.8, home, 0x9d6b45, 0.8);
    put('fence', 3.4, 0, along, 0xcfc3ac, 0.9);
  } else {
    put('shed', -1.9, 0.9, home, rng.pick([0x9c4f4a, 0x6b5876, 0x5f7f8f]));
    put('woodpile', 1.9, 1.8, home, 0xffffff, 0.85);
    put('crate', 1.2, -0.6, rng.range(0, 6.283), 0xffffff, 0.7);
    put('barrel', 2.8, -0.2, 0, 0x9d6b45);
    put('hen', -0.4, -1.6, rng.range(0, 6.283));
    put('hen', 0.6, -2, rng.range(0, 6.283));
  }
}
