/**
 * The odd things that a small town is proud of: the largest ball of wool in the world, a cuckoo clock as large as a
 * house, the longest row of dominoes, a pan, a gnome, a house on its roof, and a museum that nobody fits into. Where the
 * plan puts them. What stands there is in oddyard.ts, what happens in `sim/oddities.ts` and `sim/curios.ts`. The frame
 * is that of site.ts.
 *
 * Regions are counted in tiles of four by four, and the first tile lies around the place where a run begins. A tile
 * has only a few of them, each once at most, in a region that is known without looking at any other.
 */
import { cos, hypot, sin } from '../../core/exact';
import { hash01 } from '../../core/rng';
import type { Area } from './face';
import type { Macro } from './macro';
import type { Block } from './net';
import { centroid } from './shape';
import { seek, type Site, type Wish } from './site';

export const ODDS = ['wool', 'cuckoo', 'domino', 'pan', 'gnome', 'topsy', 'tiny'] as const;
export type OddKey = (typeof ODDS)[number];

export interface Odd extends Site {
  kind: OddKey;
  /** The largest in the world. All others are the second largest. */
  first: boolean;
}

/** Half of its width, its depth, and the width of the way in. */
export const SIZES: Readonly<Record<OddKey, { half: number; deep: number; way: number }>> = {
  wool: { half: 24, deep: 29, way: 6 },
  // The tail of a sedan swings out beside the last space of its car park.
  cuckoo: { half: 15.4, deep: 24, way: 6 },
  domino: { half: 17, deep: 28, way: 3 },
  // These have the same car park as the clock, and stand beside it.
  pan: { half: 15.4, deep: 24, way: 6 },
  gnome: { half: 15.4, deep: 24, way: 6 },
  topsy: { half: 15.4, deep: 24, way: 6 },
  tiny: { half: 15.4, deep: 24, way: 6 },
};

/** Where the ball lies, and half of its width. The second largest is a little smaller. */
export const BALL = [14, 15.5] as const;
export const ROUND = 2.6;
export const SECOND = 0.86;

/** Where the clock stands, and where its bird sits in it, behind the wall: to the side, up, and in front of the middle. */
export const CLOCK = [6.4, 16.4] as const;
export const NEST = [0, 9, 1.6] as const;

/** The stones stand on an arc around this place, the smallest first. */
const ARC = { a: -1.5, b: 14.5, r: 9.6, from: -1.1 } as const;
export const STONES = 22;
/** Metres that the first one is high, how much higher each is than the one before it, so that the last one has 8 m, and how large the model is. */
const LOW = 0.9;
const GROWS = 1.10964;
export const STONE = { h: 4, d: 0.5 } as const;
/** From one to the next, for each metre of height. */
const APART = 0.46;

/** A stone: where it stands, which way it falls, and its size. */
export interface Stone {
  a: number;
  b: number;
  fa: number;
  fb: number;
  size: number;
}

export const STONE_ROW: readonly Stone[] = (() => {
  const out: Stone[] = [];
  let at: number = ARC.from;
  let h = LOW;
  for (let k = 0; k < STONES; k++) {
    out.push({ a: ARC.a + cos(at) * ARC.r, b: ARC.b + sin(at) * ARC.r, fa: -sin(at), fb: cos(at), size: h / STONE.h });
    at += (h * APART) / ARC.r;
    h *= GROWS;
  }
  return out;
})();

/** The middle of the pan with its handle, which points to the left, how far from there the middle of the pancake is, and half of its width. */
export const PAN = [7.4, 17.6] as const;
export const DISH = 2.5;
export const PANCAKE = 3.1;

/** The tall gnome, and all the others in two rows in front of him. Nobody has ever seen one of them move. */
export const GNOME = [7.6, 17] as const;
export const GNOMES: readonly (readonly [number, number])[] = ([
  [5, 7, 0.1, 0.5],
  [7, 6, 0.3, 0.42],
] as const).flatMap(([r, n, from, step]) => Array.from({ length: n }, (_, k) => [GNOME[0] + cos(from + k * step) * r, GNOME[1] - sin(from + k * step) * r] as const));

/** The house on its roof, and how high and how wide it is. It needs room to turn over. */
export const HOUSE = [7, 16.2] as const;
export const HOUSE_SIZE = { w: 8, h: 8.6 } as const;

/** The museum, and how far in front of its middle people come out of it. */
export const TINY = [8.4, 17.4] as const;
export const DOOR = 1.7;

/** So many of them a tile has at most. */
const MOST = 3;

/** So many regions along the side of a tile, and how many of the first tile lie before the beginning. */
const TILE = 4;
const BEGIN = 2;
/** The outer regions of a tile have a harder time: what nobody comes past is of no use. */
const FAR = 0.4;
/** Metres from a ball of wool to the middle of the closest block with houses, at most. */
const STROLL = 260;

/** Whoever lives here has wound the wool. */
const HOMES: ReadonlySet<Area> = new Set<Area>(['village', 'suburbs']);

const GROUND: Readonly<Record<OddKey, ReadonlySet<Area>>> = {
  wool: new Set<Area>(['meadow', 'fields']),
  cuckoo: new Set<Area>(['village', 'suburbs', 'meadow', 'fields']),
  domino: new Set<Area>(['village', 'oldtown']),
  pan: new Set<Area>(['village', 'suburbs', 'meadow', 'fields']),
  gnome: new Set<Area>(['village', 'suburbs', 'meadow']),
  topsy: new Set<Area>(['village', 'suburbs', 'meadow', 'fields']),
  tiny: new Set<Area>(['village', 'suburbs', 'oldtown', 'meadow']),
};
const DENSE: Readonly<Record<OddKey, readonly [number, number]>> = {
  wool: [0, 0.6],
  cuckoo: [0.05, 0.75],
  domino: [0, 0.9],
  pan: [0.05, 0.75],
  gnome: [0.05, 0.75],
  topsy: [0.05, 0.75],
  tiny: [0.05, 0.85],
};

/**
 * A ball of wool needs a town that ends somewhere: people at one corner of the region at least, hardly any at another
 * one, and no city in its middle.
 */
const EDGE = { some: 0.3, few: 0.25, middle: 0.4 } as const;

function edge(macro: Macro, i: number, j: number, d: number): boolean {
  let [most, least] = [0, 1];
  for (let k = 0; k < 4; k++) {
    const s = macro.site(i + (k & 1), j + (k >> 1));
    if (s.sea) continue;
    most = Math.max(most, s.pop);
    least = Math.min(least, s.pop);
  }
  return d <= EDGE.middle && most >= EDGE.some && least <= EDGE.few;
}

const tileOf = (i: number): number => Math.floor((i + BEGIN) / TILE);

/** The region of a tile that has this one. */
function region(macro: Macro, ti: number, tj: number, n: number): readonly [number, number] | null {
  let best: readonly [number, number] | null = null;
  let least = Infinity;
  const [lo, hi] = DENSE[ODDS[n]!];
  for (let u = 0; u < TILE; u++) {
    for (let v = 0; v < TILE; v++) {
      const [i, j] = [ti * TILE - BEGIN + u, tj * TILE - BEGIN + v];
      const d = macro.density(...macro.centre(i, j));
      // By the sea there is little room, and no village lies in the open country.
      if (macro.wet(i, j) > 1 || (n === 0 ? !edge(macro, i, j, d) : d < lo + 0.04 || d > hi)) continue;
      const inner = u > 0 && u < TILE - 1 && v > 0 && v < TILE - 1;
      const rank = hash01(macro.seed, i, j, 760 + n) + (inner ? 0 : FAR);
      if (rank >= least) continue;
      least = rank;
      best = [i, j];
    }
  }
  return best;
}

/** Which of them a tile has, and where. By chance, so that no two cities are proud of the same things. */
function pride(macro: Macro, ti: number, tj: number): Map<OddKey, readonly [number, number]> {
  const out = new Map<OddKey, readonly [number, number]>();
  const ranked = ODDS.map((kind, n) => ({ kind, n, rank: hash01(macro.seed, ti, tj, 790 + n) })).sort((a, b) => a.rank - b.rank);
  for (const { kind, n } of ranked) {
    const at = region(macro, ti, tj, n);
    if (at) out.set(kind, at);
    if (out.size === MOST) break;
  }
  return out;
}

function wishOf(kind: OddKey, homes: readonly (readonly [number, number])[]): Wish {
  const near = (x: number, z: number): number => homes.reduce((d, [a, b]) => Math.min(d, hypot(a - x, b - z)), Infinity);
  return {
    ...SIZES[kind],
    ground: GROUND[kind],
    // From a provincial road nobody gets round the corner to the places there.
    road: kind === 'domino' ? 2.4 : 3.5,
    dense: DENSE[kind],
    score: (q, b, d, at) => {
      // Rather so that one looks at it from the road, and in the middle of its side.
      const seen = -0.3 * Math.max(0, q.dx) - Math.abs(at - 0.5) * 0.4;
      if (kind === 'wool') {
        const way = near(q.x, q.z);
        return way > STROLL ? -Infinity : seen - way / 80 + (q.line.kind === 'lane' ? 0 : 0.6);
      }
      // At a street only where no wide road goes past.
      if (kind === 'cuckoo') return seen + d - b.area / 60000 - (q.line.kind === 'link' ? 0 : 20);
      return seen + 2 * d - b.area / 60000;
    },
  };
}

/** Finds a place for each that this region has, and leaves it at its block. */
export function* odds(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block[]> {
  const out: Block[] = [];
  const [ti, tj] = [tileOf(i), tileOf(j)];
  const here = pride(macro, ti, tj);
  for (const kind of ODDS) {
    const at = here.get(kind);
    if (at?.[0] !== i || at[1] !== j) continue;
    const homes = blocks.filter((b) => HOMES.has(area.get(b.id)!)).map((b) => centroid(b.pts));
    const found = yield* seek(macro, blocks, area, new Set([...taken, ...out]), wishOf(kind, homes));
    if (!found) continue;
    const [q, home] = found;
    home.odd = { ...q, kind, first: ti === 0 && tj === 0 };
    // Nobody ploughs around it.
    if ((area.get(home.id) ?? 'fields') === 'fields') area.set(home.id, 'meadow');
    out.push(home);
  }
  return out;
}
