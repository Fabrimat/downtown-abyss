/**
 * What people leave on the grass: picnics, ice cream carts, piles of leaves and snowmen.
 * Every chunk has a fixed number of places for them, whatever the season, because eaten
 * things are remembered by their index. Only what stands there depends on the season, so a
 * chunk that comes back later in the year may have something else on offer.
 *
 * They are numbered after everything that the plan put into the chunk, and the plan knows
 * nothing of them.
 */
import { Rng, hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import type { Cutter, Item, Tile } from './plan/chunk';
import type { Area } from './plan/face';
import type { Season } from './seasons';
import { CH } from './terrain';

const SHARE: Readonly<Partial<Record<Area, number>>> = { park: 4, suburbs: 3, village: 2, downtown: 1, oldtown: 1, meadow: 1, shore: 1 };
/** Radius that is kept free around a place, enough for the largest of them. */
export const ROOM = 1.55;
/** And from the edges of the chunk: nobody asks what stands on the other side. */
const INSET = 4;

const BLANKETS = [0xd9574a, 0x3a7ca5, 0xf0b63c, 0x8a5aa8] as const;
const CARTS = [0xf2a7b8, 0x8fd0c4, 0xf6d27a] as const;
const SCARVES = [0xd9483b, 0x2f8f9d, 0xf0a030, 0x5b8e55] as const;

/** Something with a crown: the trunk is all that stands in the way. */
const crowned = (it: Item): boolean => it.arch.cat === 'nature' && it.arch.h > 5 && it.arch.key !== 'crag';

function clear(items: readonly Item[], own: readonly Item[], x: number, z: number, r: number): boolean {
  return (
    items.every((it) => Math.hypot(it.x - x, it.z - z) >= r + (crowned(it) ? 0.6 : Math.hypot(it.arch.w * it.sx, it.arch.d * it.sz) / 2)) &&
    // Those of the season all count as equally large, or the season would move them.
    own.every((it) => Math.hypot(it.x - x, it.z - z) >= r * 2)
  );
}

function thing(season: Season, k: number): [key: ArchKey, tints: readonly number[], lo: number, hi: number] {
  if (season === 'winter') return ['snowman', SCARVES, 0.85, 1.15];
  if (season === 'autumn') return ['leafpile', [0xffffff], 0.75, 1.15];
  if (season === 'summer' && k % 2 === 0) return ['icecart', CARTS, 1, 1];
  return ['picnic', BLANKETS, 0.95, 1.05];
}

/** The things of the season for one chunk, in world coordinates. */
export function dress(data: Tile, cutter: Cutter, season: Season): Item[] {
  const out: Item[] = [];
  const share = SHARE[data.area] ?? 0;
  if (share === 0) return out;
  const trees = data.items.filter(crowned);
  if (trees.length === 0) return out;
  const rng = new Rng(hash(cutter.plan.seed, data.cx, data.cz, 61));
  const x0 = data.cx * CH + INSET;
  const z0 = data.cz * CH + INSET;
  const x1 = x0 + CH - INSET * 2;
  const z1 = z0 + CH - INSET * 2;
  for (let k = 0; k < share * 4 && out.length < share; k++) {
    // Close to a tree: in the shade, and where the leaves are.
    const tree = rng.pick(trees);
    const a = rng.range(0, 6.283);
    const d = rng.range(2.4, 4.5);
    const x = tree.x + Math.cos(a) * d;
    const z = tree.z + Math.sin(a) * d;
    const yaw = rng.range(-0.9, 0.9);
    const tint = rng.next();
    const size = rng.next();
    if (x < x0 || z < z0 || x > x1 || z > z1 || !clear(data.items, out, x, z, ROOM)) continue;
    const area = cutter.open(x, z, ROOM);
    if (!area || !SHARE[area]) continue;
    const [key, tints, lo, hi] = thing(season, out.length + data.cx + data.cz);
    const s = lo + (hi - lo) * size;
    out.push({ arch: ARCH[key], x, z, yaw, sx: s, sy: s, sz: s, tint: tints[Math.floor(tint * tints.length)]! });
  }
  return out;
}
