/**
 * The stadium: where the plan puts one, and what stands where in it. The match is in `sim/stadium.ts`, what it looks
 * like in `render/models/stadium.ts`. The frame is that of site.ts.
 */
import type { Area } from './face';
import type { Macro } from './macro';
import type { Block } from './net';
import { chosen, seek, type Site, type Wish } from './site';

/** Half of its width, its depth, and the width of the way in. */
export const HALF = 44;
export const DEEP = 80;
export const WAY = 7;

/**
 * The middle of the pitch, half of the grass between the stands, and half of what the lines enclose. The stands at the
 * ends are shorter than the grass is wide, so in each corner there is a way out between two of them.
 */
export const MID = 51.2;
export const GRASS = [32, 17.4] as const;
export const FIELD = [27, 12.6] as const;
/** The place of a goal, from the middle: its bar is just behind the line. Half of what is between the posts. */
export const GOAL = FIELD[0] + 0.7;
export const GOAL_HALF = 2.3;

/** A sector of the stands: how wide and how deep it is. And how deep a piece of the wall behind it is. */
export const SECTOR = [16, 8] as const;
export const WALL = 2.6;

/** Something in the frame of the site that looks along (fa, fb). */
export interface Spot {
  a: number;
  b: number;
  fa: number;
  fb: number;
}

/** What goes around the pitch, `out` metres behind the edge of the grass. */
function around(out: number): Spot[] {
  const spots: Spot[] = [];
  for (const s of [-1, 1]) for (const a of [-24, -8, 8, 24]) spots.push({ a, b: MID + s * (GRASS[1] + out), fa: 0, fb: -s });
  for (const s of [-1, 1]) for (const b of [-8, 8]) spots.push({ a: s * (GRASS[0] + out), b: MID + b, fa: -s, fb: 0 });
  return spots;
}
export const STANDS: readonly Spot[] = around(SECTOR[1] / 2);
export const SHELLS: readonly Spot[] = around(SECTOR[1] + WALL / 2);
/** The guests sit behind one of the goals. Everybody else is at home. */
export const GUESTS: ReadonlySet<number> = new Set([10, 11]);

export const GOALS: readonly Spot[] = [-1, 1].map((s) => ({ a: s * GOAL, b: MID, fa: -s, fb: 0 }));
/** One in each corner. */
export const MASTS: readonly Spot[] = [-1, 1].flatMap((s) => [-1, 1].map((e) => ({ a: s * 40.4, b: MID + e * 23, fa: -s, fb: -e * 0.55 })));
/** The boards are in the corners at the back, the gates in those towards the road. */
export const BOARDS: readonly Spot[] = [-1, 1].map((s) => ({ a: s * 36, b: 72.6, fa: -s, fb: -0.8 }));
export const GATES: readonly Spot[] = [-1, 1].map((s) => ({ a: s * 37.2, b: 24.2, fa: 0, fb: -1 }));

/** This share of the regions with room for one have one, and it is always in the same place. */
const SHARE = 0.4;
const GROUND: ReadonlySet<Area> = new Set<Area>(['park', 'industrial', 'suburbs', 'downtown', 'oldtown', 'meadow', 'fields']);

const WISH: Wish = {
  half: HALF,
  deep: DEEP,
  way: WAY,
  ground: GROUND,
  dense: [0.25, 1],
  // Close to the houses, in the middle of its road, and not on more land than it needs.
  score: (_q, b, d, at) => 1.5 * d - b.area / 60000 - Math.abs(at - 0.5) * 0.4,
};

/** Finds the best place for one in a region, and leaves it at its block. */
export function* grounds(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block | null> {
  if (!chosen(macro, i, j, 663, SHARE, true)) return null;
  const found = yield* seek(macro, blocks, area, taken, WISH);
  if (!found) return null;
  const [q, home] = found;
  home.arena = q;
  area.set(home.id, 'stadium');
  return home;
}

export type Stadium = Site;
