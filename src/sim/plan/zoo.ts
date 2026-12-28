/**
 * The zoo: where the plan puts one, its enclosures, and the ways between them. What happens there is in `sim/zoo.ts`,
 * what it looks like in `render/models/zoo.ts`. The frame is that of site.ts.
 *
 * An avenue leads from the gate to the back, and a path crosses it. All enclosures lie on a grid of 4 m, which is the
 * length of a piece of their fence.
 */
import type { ArchKey } from '../archetypes';
import type { Area } from './face';
import type { Macro } from './macro';
import type { Block } from './net';
import { chosen, seek, type Wish } from './site';

/** Half of its width, its depth, and the width of the way in. */
export const HALF = 53;
export const DEEP = 75;
export const WAY = 7;

/** Metres from the road to the fence with the gate, and half of what the gate leaves open. */
export const FRONT = 22;
export const GATE_HALF = 4;
/** Half of the avenue, and the middle of the path across, of the two at the sides, of the one behind the front fence, and of the one around everything. */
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

/**
 * The way from a gap in a fence to the road, along the paths and through the gate. An enclosure has a path on every side,
 * so whichever piece is missing there is one.
 */
export function wayOut(gap: Spot): [a: number, b: number][] {
  const way: [number, number][] = [];
  let [a, b] = [gap.a + gap.fa * 2, gap.b + gap.fb * 2];
  const to = (na: number, nb: number): void => {
    if (Math.hypot(na - a, nb - b) > 0.5) way.push([na, nb]);
    [a, b] = [na, nb];
  };
  way.push([a, b]);
  const s = gap.a < 0 ? -1 : 1;
  if (gap.fa !== 0 && Math.abs(a) > AROUND - 2) {
    to(s * AROUND, b);
    to(s * AROUND, INSIDE);
  } else if (gap.fa !== 0 && Math.abs(a) > AVENUE) {
    to(s * ASIDE, b);
    to(s * ASIDE, b > ACROSS ? ACROSS : INSIDE);
  } else if (gap.fb > 0 && b > ACROSS + 5) {
    to(a, BEHIND);
    to(s * ASIDE, BEHIND);
    to(s * ASIDE, ACROSS);
  } else if (gap.fb !== 0) to(a, Math.abs(b - ACROSS) < 5 ? ACROSS : INSIDE);
  to(0, b);
  to(0, FRONT - 3);
  to(0, 0);
  return way;
}

/** This share of the regions with room for one have one, and it is always in the same place. */
const SHARE = 0.45;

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
