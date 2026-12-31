/**
 * A newborn hole lives on small things. Where a pavement or a square of a real city has few of them, some of what stands
 * in such a street is put there, in small groups: flower pots, posts, tubs of flowers and bicycles.
 *
 * They come after everything else of a chunk, so that nothing else moves or changes its number.
 */
import { atan2, cos, hypot, sin } from '../../core/exact';
import { hash01 } from '../../core/rng';
import { ARCH } from '../archetypes';
import { CH } from '../terrain';
import type { Area } from './face';
import type { Item } from './fill';
import { ROADS, type Block, type Line } from './net';
import { along, away, inside, locate } from './shape';
import { WALK } from './streets';
import { POST, byBench, byWall, type Small } from './tidy';

/** Metres between the places that are looked at. */
const CELL = 7;
/** So many small things this close by are enough. */
const ENOUGH = 3;
const NEAR = 8;
/** What a newborn hole swallows. */
const MOUTH = 0.85;
/** Metres kept free before the door of a church. */
const DOOR = 14;

const CHURCH = /front$|church|chapel|catalani/;
/** Nothing is put down on the green, on the water or among the cranes. */
const URBAN: ReadonlySet<Area> = new Set<Area>(['oldtown', 'downtown', 'suburbs', 'village', 'food', 'mall']);

/** A planter of a good size: the pots by the doors alone feed too little. */
const PLANTER: Small = ['planter', 0.85, 0x3f7a4a];
const POTS: readonly Small[] = [PLANTER, byWall(true), byWall(true)];
const POSTS: readonly Small[] = [POST, POST, POST];
const BLOOMING: readonly Small[] = [['flowers', 1, 0xf2b8c6], PLANTER, ['flowers', 1, 0xf4d35e]];
const BIKES: readonly Small[] = [['bike', 1, 0x3a9aa8], ['bike', 1, 0xd9574a], byBench(false)];
/** On a square, and on a pavement, which is narrow. */
const ON_SQUARES = [POTS, BLOOMING, POSTS, BIKES] as const;
const ON_PAVEMENTS = [POTS, POSTS, BIKES] as const;

export interface Ground {
  seed: number;
  /** The lines around the chunk. */
  lines: readonly Line[];
  blocks: readonly { block: Block; area: Area }[];
  /** What stands in the chunk, and what stands just over its edge. */
  items: readonly Item[];
  beside: readonly Item[];
  /** Ways into yards, stands and whatever else must stay free. */
  free: (x: number, z: number) => boolean;
}

/** Is this where people walk, and on no road, cycle lane or track? Then how the street or square runs there. */
function walked({ lines, blocks }: Ground, x: number, z: number, r: number): { yaw: number; square: boolean } | null {
  let pavement: number | null = null;
  for (const l of lines) {
    const d = away(l.pts, x, z);
    // A street for people alone is theirs, but its middle stays open.
    const keep = l.kind === 'rail' ? l.half + 4 : l.foot && l.profile !== 'promenade' ? l.half * 0.55 : l.half + r + 0.15;
    if (d < keep) return null;
    if (ROADS[l.kind] && d < l.half + WALK - r && pavement === null) {
      const [, s] = locate(l.pts, x, z);
      const [, , dx, dz] = along(l.pts, s);
      pavement = atan2(dx, dz);
    }
  }
  const at = blocks.find((b) => inside(b.block.pts, x, z));
  if (!at || !URBAN.has(at.area)) return null;
  const square = at.block.given !== undefined && at.block.given !== null && at.block.given.houses.length === 0;
  if (pavement !== null) return { yaw: pavement, square: false };
  return square ? { yaw: 0, square } : null;
}

/** Does it stand on something, or before the door of a church? */
function taken(all: readonly (readonly Item[])[], x: number, z: number, r: number): boolean {
  for (const items of all) {
    for (const it of items) {
      const dx = x - it.x;
      const dz = z - it.z;
      const reach = (it.arch.w * it.sx + it.arch.d * it.sz) / 2 + r + DOOR;
      if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
      const [s, c] = [sin(it.yaw), cos(it.yaw)];
      const u = dx * c - dz * s;
      const v = dx * s + dz * c;
      const hw = (it.arch.w * it.sx) / 2;
      const hd = (it.arch.d * it.sz) / 2;
      if (Math.abs(u) < hw + r + 0.3 && Math.abs(v) < hd + r + 0.3) return true;
      if (it.arch.cat === 'buildings' && CHURCH.test(it.arch.key) && Math.abs(u) < hw + 1 && v > 0 && v < hd + DOOR) return true;
    }
  }
  return false;
}

export function crumbs(ground: Ground, cx: number, cz: number): Item[] {
  const { seed, items, beside } = ground;
  const out: Item[] = [];
  const small = (it: Item): boolean => it.arch.cat !== 'people' && it.arch.need * it.sx <= MOUTH;
  const already = [...items, ...beside].filter(small);
  const x0 = cx * CH;
  const z0 = cz * CH;
  // On one grid over the whole city, so that two chunks never put something in the same place.
  for (let i = Math.floor(x0 / CELL); i <= (x0 + CH) / CELL; i++) {
    for (let j = Math.floor(z0 / CELL); j <= (z0 + CH) / CELL; j++) {
      const luck = (salt: number): number => hash01(seed, i, j, 860 + salt);
      const x = (i + 0.15 + 0.7 * luck(0)) * CELL;
      const z = (j + 0.15 + 0.7 * luck(1)) * CELL;
      if (x < x0 || x >= x0 + CH || z < z0 || z >= z0 + CH) continue;
      let close = 0;
      for (const it of already) if (hypot(it.x - x, it.z - z) < NEAR) close++;
      if (close >= ENOUGH) continue;
      const here = walked(ground, x, z, 0.3);
      if (!here) continue;
      const kinds = here.square ? ON_SQUARES : ON_PAVEMENTS;
      const group = kinds[Math.floor(luck(2) * kinds.length)]!;
      const yaw = here.square ? (luck(3) < 0.5 ? 0 : 1.5708) : here.yaw;
      group.forEach(([key, scale, tint], k) => {
        const arch = ARCH[key];
        const step = (k - 1) * (key === 'bike' ? 1 : 1.3);
        // Bicycles stand side by side, the rest in a row along the street.
        const px = x + sin(yaw) * step;
        const pz = z + cos(yaw) * step;
        const r = (Math.min(arch.w, arch.d) * scale) / 2;
        if (px < x0 || px >= x0 + CH || pz < z0 || pz >= z0 + CH) return;
        if (!walked(ground, px, pz, r) || !ground.free(px, pz) || taken([items, beside, out], px, pz, r)) return;
        const it: Item = { arch, x: px, z: pz, yaw: key === 'bike' ? yaw + 1.5708 : yaw, sx: scale, sy: scale, sz: scale, tint };
        out.push(it);
        already.push(it);
      });
    }
  }
  return out;
}
