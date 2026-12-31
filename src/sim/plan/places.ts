/**
 * Picks blocks for places that a town or a stretch of country has one of: a quarter full of
 * restaurants, a petrol station, a supermarket, a retail park, a cinema, a market square, a camp
 * site. The streets around them stay as they are. Pure: always the same for the same face.
 */
import { hypot } from '../../core/exact';
import { hash01 } from '../../core/rng';
import type { Area } from './face';
import type { Macro } from './macro';
import { ROADS, ringLength, type Block, type Use } from './net';
import { away, centroid } from './shape';

/** A quarter of restaurants reaches this far from its middle. */
const QUARTER = 110;
/** Fewer blocks than this are no quarter, and fewer blocks of town than this are no city. */
const FEWEST = 2;
const CITY = 6;
/** Shares of the faces with a town or with open country that have one. */
const FOOD = 0.8;
const CAMP = 0.6;

const OPEN: ReadonlySet<Area> = new Set<Area>(['meadow', 'forest', 'fields']);
/** Metres between two blocks with a large sign on a roof, and where such restaurants are. */
const FAR = 260;
const SIGNED: ReadonlySet<Area> = new Set<Area>(['oldtown', 'downtown', 'suburbs', 'harbour', 'industrial']);

interface Errand {
  use: Use;
  areas: ReadonlySet<Area>;
  /** Part of the faces with such blocks that has one. */
  share: number;
  /** Metres of road the block needs in one piece, and how wide it has to be, more or less. */
  front: number;
  width: number;
  /** Only beside a main road. */
  main?: boolean;
  /** How built up the place may be. */
  dense?: readonly [least: number, most: number];
}

/** The ones that need the most room choose first. */
const ERRANDS: readonly Errand[] = [
  { use: 'retail', areas: new Set<Area>(['suburbs', 'industrial', 'harbour']), share: 0.75, front: 50, width: 42, main: true },
  { use: 'supermarket', areas: new Set<Area>(['suburbs']), share: 0.85, front: 34, width: 34 },
  { use: 'petrol', areas: new Set<Area>(['suburbs', 'industrial', 'fields', 'meadow', 'village']), share: 0.85, front: 30, width: 24, main: true, dense: [0.05, 0.55] },
  { use: 'cinema', areas: new Set<Area>(['oldtown', 'downtown']), share: 0.65, front: 20, width: 20 },
  { use: 'market', areas: new Set<Area>(['oldtown', 'village']), share: 0.85, front: 22, width: 22 },
];

/** Metres of road along a block, in its longest piece. */
const front = (b: Block, main = false): number => b.ring.reduce((n, s) => (ROADS[s.line.kind] && (!main || s.line.kind === 'link') ? Math.max(n, s.line.length) : n), 0);
/** How wide a block is, more or less. */
const width = (b: Block): number => (4 * b.area) / ringLength(b);

/** `taken` are the blocks that have to stay what they are. */
export function* assign(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined> {
  const { seed } = macro;
  const luck = (n: number): number => hash01(seed, i, j, 660 + n);
  const of = (kinds: ReadonlySet<Area>): Block[] => blocks.filter((b) => !taken.has(b) && !b.use && kinds.has(area.get(b.id) ?? 'fields'));

  let quarter: Block | undefined;
  const town = of(new Set<Area>(['oldtown', 'downtown'])).filter((b) => b.ring.every((s) => s.line.kind !== 'shore' && s.line.kind !== 'river'));
  if (town.length >= CITY && luck(0) < FOOD) {
    // Around one block, not too far from the middle of the town.
    const room = town.filter((b) => b.area < 12000 && front(b) > 30 && width(b) > 30);
    let best: Block[] = [];
    let score = 0;
    // Once for each: every block is compared with every other.
    const middles = room.map((q) => centroid(q.pts));
    for (const [k, b] of room.entries()) {
      const [x, z] = middles[k]!;
      const near = room.filter((_, n) => {
        const [u, v] = middles[n]!;
        return hypot(u - x, v - z) < QUARTER;
      });
      const s = Math.min(near.length, 4) + 2 * macro.density(x, z) + 1.5 * hash01(seed, b.id % 65536, i, 670);
      if (near.length < FEWEST || s <= score) continue;
      score = s;
      best = near.sort((p, q) => dist(p, x, z) - dist(q, x, z)).slice(0, 3);
    }
    for (const b of best) area.set(b.id, 'food');
    quarter = best[0];
  }
  yield;

  for (const [n, e] of ERRANDS.entries()) {
    if (luck(1 + n) >= e.share) continue;
    let best: Block | null = null;
    let score = 0;
    for (const b of of(e.areas)) {
      if (front(b, e.main) < e.front || width(b) < e.width || b.area < e.front * e.width) continue;
      const [x, z] = centroid(b.pts);
      const d = macro.density(x, z);
      if (e.dense && (d < e.dense[0] || d > e.dense[1])) continue;
      const s = 0.01 + hash01(seed, b.id % 65536, j, 671 + n) + (b.ring.some((q) => q.line.kind === 'link') ? 0.5 : 0);
      if (s <= score) continue;
      score = s;
      best = b;
    }
    if (best) best.use = e.use;
    yield;
  }

  if (luck(1 + ERRANDS.length) < CAMP) {
    let best: Block | null = null;
    let score = 0;
    const wet = blocks.flatMap((b) => b.ring).filter((s) => s.line.kind === 'shore' || s.line.kind === 'river');
    for (const b of of(OPEN)) {
      if (front(b) < 45 || width(b) < 62 || b.area < 5000) continue;
      const [x, z] = centroid(b.pts);
      if (macro.density(x, z) > 0.12) continue;
      const water = wet.reduce((d, s) => Math.min(d, away(s.line.pts, x, z)), 260);
      // Water and woods, but not a whole forest for a few tents.
      const s = 1 + (260 - water) / 130 + (area.get(b.id) === 'fields' ? 0 : 0.8) - b.area / 60000 + hash01(seed, b.id % 65536, j, 671 + ERRANDS.length);
      if (s <= score) continue;
      score = s;
      best = b;
    }
    if (best) area.set(best.id, 'camping');
  }

  yield;

  // Where a restaurant may have a large sign: at the retail park, in one block of the quarter, and in a few places far from these.
  const marked = blocks.filter((b) => b.use === 'retail' || b === quarter);
  const own = new Set<Block | null>(blocks);
  const rest = blocks.filter((b) => !taken.has(b) && !b.use && SIGNED.has(area.get(b.id) ?? 'fields') && b.ring.every((s) => own.has(s.line.left) && own.has(s.line.right)));
  const roll = (b: Block): number => hash01(seed, b.id % 65536, i * 31 + j, 680);
  for (const b of rest.sort((p, q) => roll(p) - roll(q))) {
    const [x, z] = centroid(b.pts);
    if (marked.every((q) => dist(q, x, z) > FAR)) marked.push(b);
  }
  for (const b of marked) b.figure = true;
}

function dist(b: Block, x: number, z: number): number {
  const [u, v] = centroid(b.pts);
  return hypot(u - x, v - z);
}
