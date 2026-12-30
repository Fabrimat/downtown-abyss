/**
 * The zoo: where the plan puts one, its enclosures, and the ways between them. What happens there is in `sim/zoo.ts`,
 * what it looks like in `render/models/zoo.ts`. The frame is that of site.ts.
 *
 * An avenue leads from the gate to the back, and a path crosses it. All enclosures lie on a grid of 4 m, which is the
 * length of a piece of their fence. A wall goes around all of it, except for the car park.
 */
import { hypot } from '../../core/exact';
import { clamp } from '../../core/math';
import type { ArchKey } from '../archetypes';
import type { Area } from './face';
import type { Macro } from './macro';
import type { Block } from './net';
import { chosen, seek, type Wish } from './site';

/** Half of its width, its depth, and the width of the way in. */
export const HALF = 58.5;
export const DEEP = 81.5;
export const WAY = 7;

/** Metres from the road to the wall with the gate, and half of what the gate leaves open. */
export const FRONT = 22;
export const GATE_HALF = 4;
/** Half of the avenue, and the middle of the path across, of the two at the sides, of the one behind the front wall, and of the one around everything. */
export const AVENUE = 5;
export const ACROSS = 46;
export const ASIDE = 23;
export const INSIDE = 24.2;
export const AROUND = 51;
export const BEHIND = 72;

export type Beast = Extract<ArchKey, 'elephant' | 'giraffe' | 'lion' | 'zebra' | 'kangaroo' | 'penguin' | 'flamingo'>;

export interface Pen {
  beast: Beast;
  n: number;
  /** From the one side to the other, along the road and into the site. */
  a0: number;
  a1: number;
  b0: number;
  b1: number;
}

export const PENS: readonly Pen[] = [
  { beast: 'elephant', n: 3, a0: -49, a1: -25, b0: 26, b1: 42 },
  { beast: 'penguin', n: 8, a0: -21, a1: -5, b0: 26, b1: 42 },
  { beast: 'flamingo', n: 7, a0: 5, a1: 21, b0: 26, b1: 42 },
  { beast: 'giraffe', n: 3, a0: 25, a1: 49, b0: 26, b1: 42 },
  { beast: 'lion', n: 4, a0: -49, a1: -25, b0: 50, b1: 70 },
  { beast: 'kangaroo', n: 5, a0: -21, a1: -5, b0: 50, b1: 70 },
  { beast: 'zebra', n: 5, a0: 25, a1: 49, b0: 50, b1: 70 },
];

/** The glass house with the birds in it, between the other two at the back. */
export const HOUSE = [13, 60] as const;

/** A piece of fence is this long. */
export const PIECE = 4;

/** Something in the frame of the site that looks along (fa, fb). */
export interface Spot {
  a: number;
  b: number;
  fa: number;
  fb: number;
}

/** The fence around an enclosure, piece by piece. Each looks outwards. */
export function fenceOf({ a0, a1, b0, b1 }: Pen): Spot[] {
  const out: Spot[] = [];
  for (let a = a0 + PIECE / 2; a < a1; a += PIECE) out.push({ a, b: b0, fa: 0, fb: -1 }, { a, b: b1, fa: 0, fb: 1 });
  for (let b = b0 + PIECE / 2; b < b1; b += PIECE) out.push({ a: a0, b, fa: -1, fb: 0 }, { a: a1, b, fa: 1, fb: 0 });
  return out;
}

export interface Piece extends Spot {
  key: Extract<ArchKey, 'zoowall' | 'zoomural' | 'zooservice'>;
  /** Its length, as a share of what the model has. */
  long: number;
}

/** The middle of the wall at the sides and at the back, half of the thickness of its pillars, and where it meets the towers of the gate. */
export const EDGE = 54.4;
export const REAR = 78;
export const PILLAR = 0.35;
const TOWER = 6.15;
/** Pieces of the front with a picture on them, counted from the gate, and the one that is a gate for the keepers. */
const MURALS: ReadonlySet<number> = new Set([2, 4, 6]);
const SERVICE = 9;

/** The wall around everything, piece by piece. Each looks outwards. The front and the back reach around the corners. */
function wallOf(): Piece[] {
  const out: Piece[] = [];
  const end = EDGE + PILLAR;
  const row = (from: number, to: number, put: (at: number, k: number, long: number) => void): void => {
    const n = Math.round((to - from) / PIECE);
    for (let k = 0; k < n; k++) put(from + ((k + 0.5) * (to - from)) / n, k, (to - from) / n / PIECE);
  };
  for (const s of [-1, 1]) {
    row(TOWER, end, (a, k, long) => out.push({ key: s > 0 && k === SERVICE ? 'zooservice' : MURALS.has(k) ? 'zoomural' : 'zoowall', long, a: s * a, b: FRONT, fa: 0, fb: -1 }));
    row(FRONT + PILLAR, REAR - PILLAR, (b, k, long) => out.push({ key: k % 5 === 2 ? 'zoomural' : 'zoowall', long, a: s * EDGE, b, fa: s, fb: 0 }));
  }
  row(-end, end, (a, _k, long) => out.push({ key: 'zoowall', long, a, b: REAR, fa: 0, fb: 1 }));
  return out;
}
export const WALL: readonly Piece[] = wallOf();
/** The gate for the keepers: a drive leads to it from the lane between the cars. */
export const SERVICE_AT = WALL.find((p) => p.key === 'zooservice')!.a;

/** Metres from the front to where one walks outside of it, and the way around the wall at the sides and at the back. */
const OUTSIDE = FRONT - 3.6;
const PAST = 56.8;
const BEYOND = DEEP - 1.6;

/** The middle of all paths: from the front to the back, and across. */
const UPS = [-AROUND, -ASIDE, 0, ASIDE, AROUND] as const;
const ACROSSES = [INSIDE, ACROSS, BEHIND] as const;

type Place = [a: number, b: number];
const nearest = (list: readonly number[], v: number): number => list.reduce((x, y) => (Math.abs(y - v) < Math.abs(x - v) ? y : x));
const length = (way: readonly Place[]): number => way.reduce((n, [a, b], k) => (k > 0 ? n + hypot(a - way[k - 1]![0], b - way[k - 1]![1]) : n), 0);

/** The next crossings of paths on either side of a place on one of them. */
function crossings([a, b]: Place): Place[] {
  const up = UPS.some((v) => v === a);
  const across = ACROSSES.some((v) => v === b);
  if (up && across) return [[a, b]];
  const beside = (list: readonly number[], v: number): number[] => [Math.max(...list.filter((w) => w <= v)), Math.min(...list.filter((w) => w >= v))];
  return up ? beside(ACROSSES, b).map((v): Place => [a, v]) : beside(UPS, a).map((v): Place => [v, b]);
}

/** The shortest way along the paths between two places on them. Every path meets every one that crosses it. */
function along(from: Place, to: Place): Place[] {
  if ((from[0] === to[0] && UPS.some((v) => v === from[0])) || (from[1] === to[1] && ACROSSES.some((v) => v === from[1]))) return [from, to];
  let best: Place[] = [];
  for (const c of crossings(from)) {
    for (const d of crossings(to)) {
      const way: Place[] = [from, c, [c[0], d[1]], d, to];
      if (best.length === 0 || length(way) < length(best)) best = way;
    }
  }
  return best;
}

/** The end of the paths next to a gap in the wall, and the way from there to the road. */
function past({ a, b, fa, fb }: Spot): [Place, Place[]] {
  const front: Place[] = [[0, OUTSIDE], [0, 0]];
  const s = a < 0 ? -1 : 1;
  if (fb < 0) return [[clamp(a, -AROUND, AROUND), INSIDE], [[a, b], [a, OUTSIDE], ...front]];
  if (fa !== 0) return [[s * AROUND, clamp(b, INSIDE, BEHIND)], [[a, b], [s * PAST, b], [s * PAST, OUTSIDE], ...front]];
  return [[clamp(a, -AROUND, AROUND), BEHIND], [[a, b], [a, BEYOND], [s * PAST, BEYOND], [s * PAST, OUTSIDE], ...front]];
}

/**
 * The way from a gap in a fence to the road: along the paths and through the gate, or through one of the `holes` in the
 * wall if that is closer to them. An enclosure has a path on every side, so whichever piece is missing there is a way.
 */
export function wayOut(gap: Spot, holes: readonly Spot[] = []): Place[] {
  // Between the outermost paths and the wall there is no other one: from there it begins on the path.
  const first: Place = [clamp(gap.a + gap.fa * 2, -AROUND, AROUND), clamp(gap.b + gap.fb * 2, INSIDE, BEHIND)];
  const from: Place = gap.fa !== 0 ? [nearest(UPS, first[0]), first[1]] : [first[0], nearest(ACROSSES, first[1])];
  let best: Place[] = [];
  let least = Infinity;
  // Behind the first piece beside the gate stands a booth, and the gate is as close.
  const exits = [[[0, INSIDE], [[0, OUTSIDE], [0, 0]]] as [Place, Place[]], ...holes.filter((h) => h.fb >= 0 || Math.abs(h.a) > TOWER + PIECE * 1.1).map(past)];
  for (const [to, on] of exits) {
    const inside = [first, ...along(from, to), on[0]!];
    if (length(inside) >= least) continue;
    least = length(inside);
    best = [...inside, ...on.slice(1)];
  }
  return best.filter(([a, b], k) => k === 0 || hypot(a - best[k - 1]![0], b - best[k - 1]![1]) > 0.5);
}

/** This share of the regions with room for one have one, and it is always in the same place. */
const SHARE = 0.04;

const WISH: Wish = {
  half: HALF,
  deep: DEEP,
  way: WAY,
  ground: new Set<Area>(['park', 'suburbs', 'meadow', 'fields']),
  dense: [0.08, 0.75],
  // At the edge of the houses, in the middle of its road, and not on more land than it needs.
  score: (_q, b, d, at) => -Math.abs(d - 0.4) - b.area / 80000 - Math.abs(at - 0.5) * 0.4,
};

/** Finds the best place for one in a region, and leaves it at its block. */
export function* zoos(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block | null> {
  if (!chosen(macro, i, j, 741, SHARE, true)) return null;
  const found = yield* seek(macro, blocks, area, taken, WISH);
  if (!found) return null;
  const [q, home] = found;
  home.zoo = q;
  area.set(home.id, 'zoo');
  return home;
}
