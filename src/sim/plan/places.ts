/**
 * Picks blocks for places that a town or a stretch of country has one of: a quarter full of
 * restaurants, a camp site. The streets around them stay as they are. Pure: always the same for
 * the same face.
 */
import { hash01 } from '../../core/rng';
import type { Area } from './face';
import type { Macro } from './macro';
import { ROADS, ringLength, type Block } from './net';
import { away, centroid } from './shape';

/** A quarter of restaurants reaches this far from its middle. */
const QUARTER = 78;
/** Fewer blocks than this are no quarter. */
const FEWEST = 2;
/** Shares of the faces with a town or with open country that have one. */
const FOOD = 0.8;
const CAMP = 0.6;

const TOWN: ReadonlySet<Area> = new Set<Area>(['oldtown', 'downtown']);
const OPEN: ReadonlySet<Area> = new Set<Area>(['meadow', 'forest', 'fields']);

/** Metres of road along a block, in its longest piece. */
const front = (b: Block): number => b.ring.reduce((n, s) => (ROADS[s.line.kind] ? Math.max(n, s.line.length) : n), 0);
/** How wide a block is, more or less. */
const width = (b: Block): number => (4 * b.area) / ringLength(b);

/** `taken` are the blocks that have to stay what they are. */
export function assign(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): void {
  const { seed } = macro;
  const luck = (n: number): number => hash01(seed, i, j, 660 + n);
  const of = (kinds: ReadonlySet<Area>): Block[] => blocks.filter((b) => !taken.has(b) && kinds.has(area.get(b.id) ?? 'fields'));

  if (luck(0) < FOOD) {
    // Around one block, not too far from the middle of the town.
    const town = of(TOWN).filter((b) => b.ring.every((s) => s.line.kind !== 'shore' && s.line.kind !== 'river') && b.area < 12000 && front(b) > 30 && width(b) > 30);
    let best: Block[] = [];
    let score = 0;
    for (const b of town) {
      const [x, z] = centroid(b.pts);
      const near = town.filter((q) => {
        const [u, v] = centroid(q.pts);
        return Math.hypot(u - x, v - z) < QUARTER;
      });
      const s = Math.min(near.length, 4) + 2 * macro.density(x, z) + 1.5 * hash01(seed, b.id % 65536, i, 670);
      if (near.length < FEWEST || s <= score) continue;
      score = s;
      best = near.sort((p, q) => dist(p, x, z) - dist(q, x, z)).slice(0, 4);
    }
    for (const b of best) area.set(b.id, 'food');
  }

  if (luck(1) < CAMP) {
    let best: Block | null = null;
    let score = 0;
    const wet = blocks.flatMap((b) => b.ring).filter((s) => s.line.kind === 'shore' || s.line.kind === 'river');
    for (const b of of(OPEN)) {
      if (front(b) < 45 || width(b) < 62 || b.area < 5000) continue;
      const [x, z] = centroid(b.pts);
      if (macro.density(x, z) > 0.12) continue;
      const water = wet.reduce((d, s) => Math.min(d, away(s.line.pts, x, z)), 260);
      // Water and woods, but not a whole forest for a few tents.
      const s = 1 + (260 - water) / 130 + (area.get(b.id) === 'fields' ? 0 : 0.8) - b.area / 60000 + hash01(seed, b.id % 65536, j, 671);
      if (s <= score) continue;
      score = s;
      best = b;
    }
    if (best) area.set(best.id, 'camping');
  }
}

function dist(b: Block, x: number, z: number): number {
  const [u, v] = centroid(b.pts);
  return Math.hypot(u - x, v - z);
}
