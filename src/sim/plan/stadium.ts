/**
 * The stadium: where the plan puts one, what is played in it, and what stands where. The match is in `sim/stadium.ts`,
 * what it looks like in `render/models/stadium.ts`. The frame is that of site.ts.
 *
 * All of them have the same site, the same car park and the same gates, and a way out at both corners towards the road.
 * What is between the square and the back wall is up to the sport, see GROUNDS.
 */
import { cos, sin } from '../../core/exact';
import { hash } from '../../core/rng';
import type { ArchKey } from '../archetypes';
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
/** The colours of those at home and of their guests. */
export const HOME = 0xd9483b;
export const AWAY = 0x3f8f9d;

/** The guests sit behind one of the goals. Everybody else is at home. */
export const GUESTS: ReadonlySet<number> = new Set([10, 11]);

export const GOALS: readonly Spot[] = [-1, 1].map((s) => ({ a: s * GOAL, b: MID, fa: -s, fb: 0 }));
/** One in each corner. */
export const MASTS: readonly Spot[] = [-1, 1].flatMap((s) => [-1, 1].map((e) => ({ a: s * 40.4, b: MID + e * 23, fa: -s, fb: -e * 0.55 })));
/** The boards are in the corners at the back, the gates in those towards the road. */
export const BOARDS: readonly Spot[] = [-1, 1].map((s) => ({ a: s * 36, b: 72.6, fa: -s, fb: -0.8 }));
export const GATES: readonly Spot[] = [-1, 1].map((s) => ({ a: s * 37.2, b: 24.2, fa: 0, fb: -1 }));

/** What is played. A city has one sport, and all its stadiums are for that one. */
export const SPORTS = ['football', 'athletics', 'baseball', 'hockey', 'gridiron', 'basketball', 'tennis'] as const;
export type Sport = (typeof SPORTS)[number];
export const sportOf = (seed: number): Sport => SPORTS[hash(seed, 664) % SPORTS.length]!;

/** Something that stands on the pitch. Without what is `vital` nobody can go on. */
export interface Gear extends Spot {
  key: ArchKey;
  vital?: boolean;
}

export interface Ground {
  /** The sectors of the stands, what is behind each of them, and who of them is there for the guests. */
  stands: readonly Spot[];
  shells: readonly Spot[];
  shell: ArchKey;
  guests: ReadonlySet<number>;
  masts: readonly Spot[];
  boards: readonly Spot[];
  gear: readonly Gear[];
  /** Half of what is played on, and half of what the lamps light up, from the middle of the pitch. */
  field: readonly [a: number, b: number];
  bright: readonly [a: number, b: number];
  /**
   * For the left and the right: how those who play get off the field, the sector whose door is used by the others who
   * leave, that door, and the places from there to the gate.
   */
  doors: readonly { off: readonly (readonly [a: number, b: number])[]; from: number; at: readonly [a: number, b: number]; way: readonly (readonly [a: number, b: number])[] }[];
}

const both = (of: (s: -1 | 1) => Ground['doors'][number]): Ground['doors'] => [of(-1), of(1)];

/** Between the end of the front stand and the first one at the side. */
const CORNER = (from: readonly [number, number]): Ground['doors'] =>
  both((s) => ({ off: [[s * 30.4, MID - 16.7], [s * 33.6, MID - 16.7]], from: from[s < 0 ? 0 : 1], at: [s * 31.5, MID - GRASS[1] - SECTOR[1] / 2], way: [[s * 33.6, MID - GRASS[1] - SECTOR[1] / 2]] }));

const FOOTBALL: Ground = {
  stands: STANDS,
  shells: SHELLS,
  shell: 'stadiumwall',
  guests: GUESTS,
  masts: MASTS,
  boards: BOARDS,
  gear: GOALS.map((g) => ({ ...g, key: 'goal', vital: true })),
  field: FIELD,
  bright: GRASS,
  doors: CORNER([0, 3]),
};

/**
 * The track: how long the straight half is, the radius of the line in the middle of the innermost lane, how wide a lane
 * is, and how many there are. It is as large as the grass of a football pitch. Only its long sides have stands.
 */
export const TRACK = { half: 13.6, inner: 11.6, lane: 1.15, lanes: 5 } as const;
/** Where the runners finish, and where the pit of the long jump begins and ends. */
export const FINISH = -9;
export const PIT = { a0: 5, a1: 11, b: -7.6, half: 1.5, run: 15 } as const;
/** Where a javelin is thrown from, from the middle of the pitch, towards the right. */
export const THROWER = [-14, 1] as const;
const LONG = [0, 1, 2, 3, 4, 5, 6, 7] as const;

const ATHLETICS: Ground = {
  stands: LONG.map((k) => STANDS[k]!),
  shells: LONG.map((k) => SHELLS[k]!),
  shell: 'stadiumwall',
  guests: new Set([6, 7]),
  masts: MASTS,
  boards: [{ a: -38, b: MID, fa: 1, fb: 0 }],
  gear: [
    { key: 'finisharch', a: FINISH, b: MID - TRACK.inner - TRACK.lane * 2, fa: 1, fb: 0 },
    { key: 'cauldron', a: 38, b: MID, fa: -1, fb: 0 },
    { key: 'highbar', a: -8.5, b: MID + 5.4, fa: 1, fb: 0 },
  ],
  field: [TRACK.half + TRACK.inner, TRACK.inner],
  bright: GRASS,
  doors: CORNER([0, 3]),
};

/**
 * The diamond: home is at the back, the two foul lines go from there towards the corners at the road, and between them
 * the ground is open. Metres from home to a base and to the fence, and how far the stands are from the lines.
 */
export const HOME_BASE = 64;
export const BASE = 15;
export const FENCE = 38;
const ASIDE = 3.4;
export const R2 = Math.SQRT1_2;
/** A place `t` metres along the line on one side and `out` metres behind it. */
export const beside = (s: number, t: number, out: number): [number, number] => [s * R2 * (t + out), HOME_BASE - R2 * (t - out)];

/** First, second and third, and home, in the frame of the site. And how far from home the clay reaches. */
export const BASES: readonly (readonly [a: number, b: number])[] = [beside(1, BASE, 0), [0, HOME_BASE - BASE / R2], beside(-1, BASE, 0), [0, HOME_BASE]];
export const CLAY_OUT = 24;

function vee(out: number, behind: number): Spot[] {
  const spots: Spot[] = [{ a: 0, b: HOME_BASE + behind, fa: 0, fb: -1 }];
  for (const s of [-1, 1]) {
    for (const t of [12.4, 28.6]) {
      const [a, b] = beside(s, t, out);
      spots.push({ a, b, fa: -s * R2, fb: -R2 });
    }
  }
  return spots;
}
/** Pieces of the fence between the two poles, as chords of their circle. */
const PIECES = 14;
export const PIECE = (2 * FENCE * sin(Math.PI / 4 / PIECES)) / 4;

const BASEBALL: Ground = {
  stands: vee(ASIDE + SECTOR[1] / 2, 2.6 + SECTOR[1] / 2),
  shells: vee(ASIDE + SECTOR[1] + WALL / 2, 2.6 + SECTOR[1] + WALL / 2),
  shell: 'stadiumwall',
  guests: new Set([3, 4]),
  masts: MASTS,
  // Between the fence of the site and the one of the field.
  boards: [-1, 1].map((s) => ({ a: s * 13, b: 25.1, fa: 0, fb: 1 })),
  gear: [
    ...Array.from({ length: PIECES }, (_, k): Gear => {
      const t = -Math.PI / 4 + ((k + 0.5) / PIECES) * (Math.PI / 2);
      return { key: 'padwall', a: sin(t) * FENCE, b: HOME_BASE - cos(t) * FENCE, fa: sin(t), fb: -cos(t) };
    }),
    ...[-1, 1].map((s): Gear => ({ key: 'foulpole', a: s * R2 * (FENCE + 0.6), b: HOME_BASE - R2 * (FENCE + 0.6), fa: 0, fb: -1 })),
    ...[-1, 1].map((s): Gear => {
      const [a, b] = beside(s, 12.4, 2);
      return { key: 'dugout', a, b, fa: -s * R2, fb: -R2 };
    }),
  ],
  field: [27, 13],
  bright: [30, 22],
  doors: both((s) => {
    const [a, b] = beside(s, 37.6, ASIDE + 4);
    return { off: [], from: s < 0 ? 2 : 4, at: beside(s, 36, ASIDE + 4), way: [[a, b], [s * 36.4, 36]] };
  }),
};

/** The rink: half of the ice, and the radius of its corners. */
export const RINK = [22, 10.6] as const;
export const BEND = 5;
/** Everything around it: from the ice to the seats, how deep a wall is, and how high the roof lies on it. */
const EDGE = 0.7;
export const HALL = { deep: 1.2, eaves: 10.4, corner: [9.4, 13.4] } as const;

function hall(out: number): Spot[] {
  const spots: Spot[] = [];
  for (const s of [-1, 1]) for (const a of [-16, 0, 16]) spots.push({ a, b: MID + s * (RINK[1] + EDGE + out), fa: 0, fb: -s });
  for (const s of [-1, 1]) spots.push({ a: s * (RINK[0] + EDGE + out), b: MID, fa: -s, fb: 0 });
  return spots;
}
const HALLS = hall(SECTOR[1] + HALL.deep / 2);
/** How far the outside of the hall is from its middle. */
export const OUTSIDE = [RINK[0] + EDGE + SECTOR[1] + HALL.deep, RINK[1] + EDGE + SECTOR[1] + HALL.deep] as const;
export const CORNERS: readonly Spot[] = [-1, 1].flatMap((s) => [-1, 1].map((e) => ({ a: s * (OUTSIDE[0] - HALL.corner[0] / 2 + 1.6), b: MID + e * (OUTSIDE[1] - HALL.corner[1] / 2 + 1.6), fa: 0, fb: e })));

/** Through the gap in the boards at the corner, and along between the seats. The door is just inside the end of a stand: the corner of the hall is open at the bottom. */
const HALL_DOORS = both((s) => ({ off: [[s * 19.2, MID - 7.8], [s * 22.2, MID - 10.3], [s * 25.4, MID - 10.6]], from: s < 0 ? 0 : 2, at: [s * 23.6, MID - 15.3], way: [[s * 28.4, MID - 16], [s * 30, MID - OUTSIDE[1] - 3]] }));

const HOCKEY: Ground = {
  stands: hall(SECTOR[1] / 2),
  shells: HALLS,
  shell: 'hallwall',
  guests: new Set([5]),
  masts: [],
  boards: [],
  gear: [
    ...[-1, 1].map((s): Gear => ({ key: 'hockeygoal', a: s * (RINK[0] - 3), b: MID, fa: -s, fb: 0, vital: true })),
    ...CORNERS.map((c): Gear => ({ ...c, key: 'hallcorner' })),
  ],
  field: RINK,
  bright: [RINK[0] + 3, RINK[1] + 3],
  doors: HALL_DOORS,
};

/** American football is played where football is, between two forks. How far they are from the middle. */
export const POSTS = FIELD[0] + 0.9;
const GRIDIRON: Ground = { ...FOOTBALL, gear: [-1, 1].map((s): Gear => ({ key: 'goalfork', a: s * POSTS, b: MID, fa: -s, fb: 0, vital: true })) };

/** Basketball: half of the court, how far the rings are from the middle, and how high. The hall is the one of the ice. */
export const COURT = [14, 7.5] as const;
export const HOOP = COURT[0] - 1.4;
export const RING = 3.05;
/** From the ring back to the middle of what carries it. */
export const ARM = 1.4;
const BASKETBALL: Ground = {
  ...HOCKEY,
  gear: [...[-1, 1].map((s): Gear => ({ key: 'courthoop', a: s * (HOOP + ARM), b: MID, fa: -s, fb: 0, vital: true })), ...CORNERS.map((c): Gear => ({ ...c, key: 'hallcorner' }))],
  field: COURT,
};

/** Tennis: half of the court with the outer lanes, and the net. The stands are as close as in a hall, below the open sky. */
export const LAWN = [11.9, 5.5] as const;
export const NET = { high: 1, half: 6.2 } as const;
const TENNIS: Ground = {
  stands: hall(SECTOR[1] / 2),
  shells: hall(SECTOR[1] + WALL / 2),
  shell: 'stadiumwall',
  guests: new Set([5]),
  masts: MASTS,
  boards: [-1, 1].map((s) => ({ a: s * 29.4, b: MID + 16.4, fa: -s, fb: -1 })),
  gear: [
    { key: 'tennisnet', a: 0, b: MID, fa: 1, fb: 0, vital: true },
    { key: 'umpirechair', a: 0, b: MID - LAWN[1] - 1.6, fa: 0, fb: 1 },
  ],
  field: LAWN,
  bright: [RINK[0], RINK[1] + 2],
  doors: HALL_DOORS,
};

export const GROUNDS: Readonly<Record<Sport, Ground>> = { football: FOOTBALL, athletics: ATHLETICS, baseball: BASEBALL, hockey: HOCKEY, gridiron: GRIDIRON, basketball: BASKETBALL, tennis: TENNIS };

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
