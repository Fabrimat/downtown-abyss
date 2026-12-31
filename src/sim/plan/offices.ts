/**
 * The Department of Subsidence itself: its headquarters in the middle of the city where everybody starts, and three
 * branch offices in the districts around it. Every city has all four. What happens there is in `sim/department.ts`, what
 * stands there in officeyard.ts, and the frame is that of site.ts.
 */
import { zoneAt } from './zones';
import { hash01 } from '../../core/rng';
import type { ArchKey } from '../archetypes';
import type { Area } from './face';
import { M, type Macro } from './macro';
import type { Block } from './net';
import { seek, type Site, type Wish } from './site';

/** What the branch offices are for: the mixers, the helicopters, and the corks. */
export const BRANCHES = ['motorpool', 'heliport', 'foundry'] as const;
export type Branch = (typeof BRANCHES)[number];

export interface Office extends Site {
  /** Null at the headquarters. */
  branch: Branch | null;
}

/** What everybody may know about one, also before its block is there. */
export type Posted = Pick<Office, 'branch' | 'x' | 'z' | 'dx' | 'dz'> & { readonly id?: number };

/** One in a real city, see `src/cities/offices.ts`: the middle of its front edge, and the direction along it in degrees, with the office on the right hand side. */
export interface Posting {
  branch: Branch | null;
  x: number;
  z: number;
  turn: number;
}

/** Half of the width, the depth, and the width of the way in: trucks come here. */
export const OFFICE = { half: 23, deep: 38, way: 7 } as const;
export const BUREAU = { half: 32, deep: 54, way: 7 } as const;
export const sizeOf = (q: Pick<Office, 'branch'>): typeof OFFICE | typeof BUREAU => (q.branch ? OFFICE : BUREAU);

/** What has to go at each of them, all of it, and where it stands: the main building of a branch, and four at the headquarters. */
export const KEYS = { motorpool: 'motorhall', heliport: 'helihangar', foundry: 'corkworks' } as const satisfies Record<Branch, ArchKey>;
export const PARTS = {
  branch: [-10.6, 28.6],
  bureau: [
    ['hqwing', -21.6, 31.8],
    ['hqwing', 21.6, 31.8],
    ['hqarchive', 0, 28.8],
    ['hqtower', 0, 44.1],
  ],
} as const satisfies { branch: readonly [a: number, b: number]; bureau: readonly (readonly [key: ArchKey, a: number, b: number])[] };

/** The hole is born at 0, 0. So far from there none of them stands. */
const CRADLE = 110;

const apart = (q: Site, x: number, z: number): number => Math.sqrt((q.x - x) * (q.x - x) + (q.z - z) * (q.z - z));
const born = (q: Site): number => (apart(q, 0, 0) < CRADLE ? -10 : 0);

const GROUND: ReadonlySet<Area> = new Set<Area>(['downtown', 'oldtown', 'suburbs', 'industrial', 'park', 'village', 'meadow', 'fields']);
const CLEARING: ReadonlySet<Area> = new Set<Area>([...GROUND, 'forest']);

/** The branch offices keep to the middle of their regions, which is here: so no two of them are neighbours. */
const branchWish = (x: number, z: number): Wish => ({
  ...OFFICE,
  ground: GROUND,
  road: 2.8,
  dense: [0, 1],
  // Among the houses, beside a wide road, and rather with the front towards the one who looks at it.
  score: (q, b, d, at) => born(q) + (q.line.half > 3 ? 1 : 0) + d - Math.max(0, apart(q, x, z) - 200) / 80 - 0.4 * Math.max(0, q.dx) - b.area / 60000 - Math.abs(at - 0.5) * 0.4,
});

/** The headquarters want the middle of the city, which is at this site. */
const bureauWish = (x: number, z: number): Wish => ({
  ...BUREAU,
  ground: GROUND,
  road: 2.8,
  dense: [0, 1],
  score: (q, b) => born(q) - apart(q, x, z) / 400 - b.area / 40000 - 0.3 * Math.max(0, q.dx),
});

/** Which of the four belongs into a region, if any. */
export function posted(macro: Macro, i: number, j: number): Branch | 'bureau' | null {
  const [a, b] = zoneAt(i, j);
  if (a !== 0 || b !== 0) {
    if (a === i && b === j) return 'bureau';
    if (Math.abs(i - a) + Math.abs(j - b) !== 1) return null;
    const sides = [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]] as const;
    const order = [...sides].sort(([x, z], [u, v]) => hash01(macro.seed, x, z, 790) - hash01(macro.seed, u, v, 790));
    return BRANCHES[order.findIndex(([x, z]) => x === i && z === j)] ?? null;
  }
  if (i === 0 && j === 0) return 'bureau';
  if (Math.max(Math.abs(i), Math.abs(j)) > 1) return null;
  // The five or more regions around the first one that are on land, in an order of their own in every city.
  const around: [number, number, number][] = [];
  for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) if ((p !== 0 || q !== 0) && macro.wet(p, q) === 0) around.push([p, q, hash01(macro.seed, p, q, 790)]);
  around.sort((a, b) => a[2] - b[2]);
  const k = around.findIndex(([p, q]) => p === i && q === j);
  return BRANCHES[k] ?? null;
}

/** Finds the place for it, and leaves it at its block. */
export function* offices(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block | null> {
  const what = posted(macro, i, j);
  if (!what) return null;
  const [a, b] = zoneAt(i, j);
  const remote = a !== 0 || b !== 0;
  const [x, z] = macro.anchor(a, b);
  let wish: Wish;
  if (remote) {
    wish = what === 'bureau' ? bureauWish(x, z) : branchWish(...macro.centre(i, j));
    // Leave room even for a diagonal branch of the original group, up to 3.1 km out.
    const score = wish.score;
    wish.score = (q, block, d, at) => apart(q, x, z) <= 2200 ? score(q, block, d, at) : -Infinity;
  } else {
    const middle = [macro.site(0, 0), macro.site(1, 0), macro.site(0, 1), macro.site(1, 1)].reduce((a, b) => (b.pop > a.pop ? b : a));
    wish = what === 'bureau' ? bureauWish(middle.x, middle.z) : branchWish((i + 0.5) * M, (j + 0.5) * M);
  }
  // Where the houses stand too close together it is a clearing beside a road.
  const found = (yield* seek(macro, blocks, area, taken, wish)) ?? (yield* seek(macro, blocks, area, taken, { ...wish, ground: CLEARING, road: 2.4 }));
  if (!found) return null;
  const [q, home] = found;
  home.office = { ...q, branch: what === 'bureau' ? null : what };
  area.set(home.id, what === 'bureau' ? 'bureau' : 'branch');
  return home;
}
