/**
 * The large shopping centre beside a main road: where the plan puts one, and what stands where in it. What happens there
 * is in `sim/mall.ts`, what it looks like in `render/models/mall.ts`. The frame is that of site.ts.
 *
 * A hall under glass runs along the road, with six shops behind it and five in front, where the sixth place is the way
 * in. Each field of the glass rests on the two posts below it.
 */
import type { ArchKey } from '../archetypes';
import type { Area } from './face';
import type { Macro } from './macro';
import type { Block } from './net';
import { chosen, seek, type Site, type Wish } from './site';

export type Mall = Site;

/** Half of its width, its depth, and the width of the way in. */
export const HALF = 47;
export const DEEP = 68;
export const WAY = 7;

/** The middle of the hall, and half of its depth. */
export const HALL = 49;
export const BROAD = 7;
/** How wide a field of the glass is, which is as wide as a shop, and where the middle of each is. */
export const FIELD = 12;
export const FIELDS = [-36, -24, -12, 0, 12, 24] as const;
/** The field with the way in. */
export const GATE = 3;
/** The middle of the shops in front of the hall and of those behind it, and how deep they are. */
export const FRONT = 37.4;
export const BACK = 60.6;
export const SHOP = 9;
/** Height of the glass above the floor. */
export const EAVES = 7.2;
/** The posts on both sides of the hall, and how far they stand from the middle of their field. */
export const POSTS = [HALL - 5.6, HALL + 5.6] as const;
export const POST = -4.6;

/** What is sold where, from the left. The last one behind the hall is the store, with its gate towards the yard. */
const SOLD = {
  front: ['fashionshop', 'toyshop', 'soundshop', 'mallgate', 'fashionshop', 'gardenshop'],
  back: ['gardenshop', 'soundshop', 'fashionshop', 'toyshop', 'soundshop', 'stockroom'],
} as const satisfies Record<string, readonly ArchKey[]>;

/** Everything large: which model, where, and whether it looks towards the back. */
export const SHOPS: readonly (readonly [key: ArchKey, a: number, b: number, look: 1 | -1])[] = [
  ...SOLD.front.flatMap((key, k) => (key === 'mallgate' ? [] : [[key, FIELDS[k]!, FRONT, 1] as const])),
  ...SOLD.back.map((key, k) => [key, FIELDS[k]!, BACK, -1] as const),
];
/** The way in, and the walls at both ends of the hall. */
export const SHELL = [
  ['mallgate', FIELDS[GATE], FRONT, 0, -1],
  ['mallend', FIELDS[0] - FIELD / 2 - 0.3, HALL, -1, 0],
  ['mallend', FIELDS[5] + FIELD / 2 + 0.3, HALL, 1, 0],
] as const satisfies readonly (readonly [ArchKey, number, number, number, number])[];

/** In the middle of the hall: the fountain, and the board that says how cheap everything is. */
export const FOUNTAIN = [FIELDS[GATE], HALL] as const;
export const BOARD = [FIELDS[4], HALL] as const;

/** The delivery yard beside the building. */
export const YARD = [32, 45.4] as const;
/** Where the lanes of the car park are, with room for two rows of cars between them, and how far to the sides they go. */
export const LANES = [8.8, 24.8] as const;
export const REACH = 41;

/** Regions with houses mostly have one, but never two neighbours. */
const SHARE = 0.8;

const WISH: Wish = {
  half: HALF,
  deep: DEEP,
  way: WAY,
  ground: new Set<Area>(['suburbs', 'industrial', 'meadow', 'fields']),
  // From a provincial road nobody gets round the corner.
  road: 3.5,
  dense: [0.15, 0.85],
  // Beside a main road, close to the houses, and rather with its front towards the one who looks at it.
  score: (q, b, d, at) => (q.line.kind === 'link' ? 1.5 : 0) + d - 0.4 * Math.max(0, q.dx) - b.area / 200000 - Math.abs(at - 0.5) * 0.4,
};

/** Finds the best place for one in a region, and leaves it at its block. */
export function* malls(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block | null> {
  if (!chosen(macro, i, j, 740, SHARE)) return null;
  const found = yield* seek(macro, blocks, area, taken, WISH);
  if (!found) return null;
  const [q, home] = found;
  home.mall = q;
  area.set(home.id, 'mall');
  return home;
}
