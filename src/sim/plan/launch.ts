/**
 * The launch site, out in the open country: where the plan puts one, and what stands where in it. What happens there is
 * in `sim/launch.ts`, what it looks like in `render/models/launch.ts`. The frame is that of site.ts.
 */
import type { Area } from './face';
import type { Macro } from './macro';
import type { Block } from './net';
import { chosen, seek, type Site, type Wish } from './site';

/** Half of its width, its depth, and the width of the way in. Large trucks come here. */
export const HALF = 62;
export const DEEP = 84;
export const WAY = 7;

/** Where the rocket stands, and how tall and how thick it is. */
export const ROCKET = [30, 48] as const;
export const TALL = 25;
export const THICK = 1.7;
/** The tower beside it, and its arms: how far from the rocket they reach out, and how high up. */
export const TOWER = [38.4, 48] as const;
export const ARMS = [[34, 48, 9.2], [34, 48, 17.6]] as const;
/** The tanks, the hoses from there to the rocket, and the button that nobody should press. */
export const TANKS = [[33.3, 31.8], [42.4, 37.1]] as const;
export const HOSES = [[31.62, 40.06], [36.08, 42.65]] as const;
export const BUTTON = [16, 24] as const;
/** The broad way from the hall to the rocket. If the rocket falls over it slides along here, on its belly. */
export const TRACKWAY = 48;
export const HALL = [-47, 48] as const;
/** Metres that it slides. */
export const SLIDE = 21;

/** What everything depends on, in the frame of the site. */
export const PARTS = {
  rocket: ['rocket', ROCKET[0], ROCKET[1]],
  tower: ['launchtower', TOWER[0], TOWER[1]],
  button: ['launchbutton', BUTTON[0], BUTTON[1]],
} as const;

/** Regions with a coast have one more often than others: it is a good place to let things fall into the sea. */
const SHARE = [0.45, 0.95] as const;
const OPEN: ReadonlySet<Area> = new Set<Area>(['meadow', 'fields']);

const WISH: Wish = {
  half: HALF,
  deep: DEEP,
  way: WAY,
  ground: OPEN,
  dense: [0, 0.35],
  // Far from the houses, and rather so that one looks at it from the road.
  score: (q, b, d, at) => -2 * d - 0.4 * Math.max(0, q.dx) - b.area / 200000 - Math.abs(at - 0.5) * 0.4,
};

/** Finds the best place for one in a region, and leaves it at its block. */
export function* pads(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block | null> {
  if (!chosen(macro, i, j, 662, SHARE[macro.wet(i, j) > 0 ? 1 : 0])) return null;
  const found = yield* seek(macro, blocks, area, taken, WISH);
  if (!found) return null;
  const [q, home] = found;
  home.pad = q;
  area.set(home.id, 'launch');
  return home;
}

export type Launchpad = Site;
