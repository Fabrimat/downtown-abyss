/**
 * What stands inside a building. Written by hand and the same in every one of its kind, so that one bit a thing is
 * enough to remember what has gone. Metres, x to the right and z towards the camera, the middle of the hall at 0, 0.
 */
import type { ArchKey } from '../archetypes';
import { CORKWORKERS } from './crews';
import { THINGS } from './numbers';
import { DOORWAYS, OUTLINES, PATH, SHELL, WAY, edges, within, type AreaId, type Corner, type Side } from './plan';
import type { Crew } from './posts';

export type { AreaId };

export type ThingKind = keyof typeof THINGS;

export interface Spot {
  x: number;
  z: number;
}

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** `turn` 1: a quarter turn, `a` and `b` change places. `yaw`: turned further, for the picture only. */
export interface Thing {
  kind: ThingKind;
  x: number;
  z: number;
  turn: 0 | 1;
  yaw?: number;
  /** A piece of partition drawn this much longer, so that it reaches the next one. For the picture only. */
  long?: number;
  /** A thick wall or post: it withstands a narrow hole for a moment and a wide one not at all, see `INSIDE.thick`. */
  thick?: boolean;
}

/** A part of a building with its own floor, walls and things. The rectangle is the one around its outline. */
export interface Area extends Rect {
  id: AreaId;
  outline: readonly Corner[];
}

/** The area at a place of the floor. None on the main way. */
export const areaAt = (floor: { areas?: readonly Area[] }, x: number, z: number): Area | undefined => floor.areas?.find((a) => within(a.outline, x, z));

export interface Floor {
  w: number;
  d: number;
  start: Spot;
  /** A gap in the wall at the camera's side: its middle and half its width. */
  door: (Spot & { half: number }) | null;
  /** A room of glass that stays shut until enough of the hall is gone. */
  vault: Rect | null;
  things: readonly Thing[];
  /** Its walls: the outer ring, then one around each court. Without them it is the rectangle of `w` and `d`. */
  shell?: readonly (readonly Side[])[];
  /** For the picture and the tests: where each area is. */
  areas?: readonly Area[];
  /** Carpets and marked places. Painted on the floor. */
  rugs?: readonly Rect[];
  /** The middle of the main way, from the door to the far end. Painted on the floor. */
  way?: readonly Corner[];
  /** Places kept free for further sprayers. */
  posts?: readonly Spot[];
}

/** Things are numbered through all floors. A new `layout` number forgets what had gone, but not that it was weakened. */
export interface Interior {
  id: 'foundry';
  layout: number;
  floors: readonly Floor[];
  /** Who works there, on the first floor. */
  crews?: readonly Crew[];
}

/** The pieces of partitions, and those of them that are as high as a room. */
export const WALLS: ReadonlySet<ThingKind> = new Set<ThingKind>(['wall', 'stub', 'pane', 'backwall', 'gallery', 'shelfwall', 'toolwall', 'slope']);
export const HIGH: ReadonlySet<ThingKind> = new Set<ThingKind>(['backwall', 'gallery', 'shelfwall', 'toolwall', 'slope']);

const W = 166;
const D = 120;
/** Metres kept free behind a high wall, or it would hide what stands there. */
const SHADOW = 1.2;

const AREAS: readonly Area[] = (Object.entries(OUTLINES) as [AreaId, readonly Corner[]][]).map(([id, outline]) => {
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  return { id, outline, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
});

/** Kept free of everything, for the sprayers to come: open places, with something to go round. */
const POSTS: readonly Spot[] = [
  { x: -18, z: 21 },
  { x: 21, z: 4 },
  { x: -56, z: 16 },
  { x: 62, z: -35 },
  { x: -40, z: 46 },
];

const VAULT: Rect = { x0: -18, z0: -60, x1: 18, z1: -42 };

const RINGS: readonly (readonly Corner[])[] = SHELL.map((ring) => ring.map(({ a }) => a));

/** Is all of a box within the outer walls: its corners, and no corner of a wall within it. */
export function indoors(x: number, z: number, a: number, b: number): boolean {
  for (const p of [-a, a]) for (const q of [-b, b]) if (RINGS.filter((o) => within(o, x + p, z + q)).length % 2 === 0) return false;
  return !RINGS.some((o) => o.some(([p, q]) => Math.abs(p - x) < a && Math.abs(q - z) < b));
}

/** Where the front of a thing looks: towards the camera, away from it, right or left. */
type Face = 's' | 'n' | 'e' | 'w';
const FACES: Record<Face, { turn: 0 | 1; yaw: number; dx: number; dz: number }> = {
  s: { turn: 0, yaw: 0, dx: 0, dz: 1 },
  n: { turn: 0, yaw: Math.PI, dx: 0, dz: -1 },
  e: { turn: 1, yaw: 0, dx: 1, dz: 0 },
  w: { turn: 1, yaw: Math.PI, dx: -1, dz: 0 },
};
/** What people push about: it never stands quite straight. */
const LOOSE: ReadonlySet<ThingKind> = new Set<ThingKind>(['chair', 'boxes', 'pallet', 'papers', 'tools', 'trolley', 'heap', 'spill', 'bale', 'crate', 'rig']);
/** So small that it may lie in the middle of the way: it is what leads along it. */
export const SMALL: ReadonlySet<ThingKind> = new Set<ThingKind>(['crate', 'boxes', 'barrel', 'papers', 'plant']);
/** An opening of a partition within an area: its middle and its width. */
type Gap = readonly [number, number];
const DOOR = 6.4;

function foundry(): Floor {
  const things: Thing[] = [];
  const rugs: Rect[] = [];
  const start: Spot = { x: 0, z: 50 };
  const door = { x: 0, z: D / 2, half: 4 };
  const half = (kind: ThingKind, turn: number): [number, number] => {
    const { a, b } = THINGS[kind];
    return turn ? [b, a] : [a, b];
  };
  let thick = false;
  /** What is being furnished: nothing is put outside of it. And how far its things are from where they are written. */
  let here: readonly Corner[] | null = null;
  let [dx0, dz0] = [0, 0];
  const into = (id: AreaId | 'way', dx = 0, dz = 0): void => {
    here = id === 'way' ? WAY : OUTLINES[id];
    [dx0, dz0] = [dx, dz];
  };
  const clear = (x: number, z: number, a: number, b: number): boolean => {
    for (let i = 0; i + 1 < PATH.length; i++) {
      const [[ax, az], [bx, bz]] = [PATH[i]!, PATH[i + 1]!];
      for (let t = 0; t <= 1; t += 0.02) {
        if (Math.hypot(Math.max(0, Math.abs(ax + (bx - ax) * t - x) - a), Math.max(0, Math.abs(az + (bz - az) * t - z) - b)) < 3.05) return false;
      }
    }
    return true;
  };
  /** Puts a thing down where there is room for it, and nowhere else. So what is put first has its place. */
  const put = (kind: ThingKind, px: number, pz: number, turn: 0 | 1 = 0, yaw = 0, long = 1): void => {
    const [x, z] = [px + dx0, pz + dz0];
    const [a, b] = half(kind, turn);
    if (here && [[-a, -b], [a, -b], [-a, b], [a, b]].some(([p, q]) => !within(here!, x + p!, z + q!))) return;
    if (!indoors(x, z, a + 0.1, b + 0.1)) return;
    const near = (p: Spot, r: number): boolean => Math.hypot(Math.max(0, Math.abs(p.x - x) - a), Math.max(0, Math.abs(p.z - z) - b)) < r;
    // Nothing to eat right before the door, or a wide hole that goes for it is outside before it knows.
    if (near(start, 2.4) || near(door, WALLS.has(kind) || kind === 'jamb' ? 3.2 : 6)) return;
    // The middle of the main way stays clear up to the office of the boss, but for what its places are built around.
    const built = kind === 'jamb' || WALLS.has(kind);
    const mark = kind === 'sprayer' || kind === 'giant' || kind === 'greatcork';
    if (!mark && !built && !SMALL.has(kind) && z > VAULT.z1 && !clear(x, z, a, b)) return;
    if (!mark && POSTS.some((p) => near(p, 1.5))) return;
    for (const t of things) {
      const [c, d] = half(t.kind, t.turn);
      const behind = HIGH.has(t.kind) && !built ? SHADOW : 0;
      if (Math.abs(x - t.x) < a + c + 0.03 && z - t.z < b + d + 0.03 && t.z - z < b + d + 0.03 + behind) return;
    }
    // By its place, so that it is the same every time.
    const off = LOOSE.has(kind) ? (((Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 43758.5453) % 1) - 0.5) * 0.44 : 0;
    things.push({ kind, x, z, turn, ...(yaw + off ? { yaw: yaw + off } : {}), ...(long === 1 ? {} : { long }), ...(thick ? { thick } : {}) });
  };
  /** The same, with its front to a side. Who sits on a chair looks there. */
  const to = (kind: ThingKind, x: number, z: number, face: Face): void => {
    const f = FACES[face];
    put(kind, x, z, f.turn, f.yaw + (kind === 'chair' ? Math.PI : 0));
  };
  /** Some of a kind side by side, looking the same way: from left to right, or from far to near. */
  const line = (kind: ThingKind, x: number, z: number, n: number, step: number, face: Face): void => {
    const { turn } = FACES[face];
    for (let k = 0; k < n; k++) to(kind, x + (turn ? 0 : k * step), z + (turn ? k * step : 0), face);
  };
  /** `n` of a kind from x, z on, `dx` and `dz` apart. */
  const row = (kind: ThingKind, x: number, z: number, n: number, dx: number, dz = 0, turn: 0 | 1 = 0): void => {
    for (let k = 0; k < n; k++) put(kind, x + k * dx, z + k * dz, turn);
  };
  const grid = (kind: ThingKind, x: number, z: number, nx: number, dx: number, nz: number, dz: number, turn: 0 | 1 = 0): void => {
    for (let j = 0; j < nz; j++) row(kind, x, z + j * dz, nx, dx, 0, turn);
  };
  /** One kind at places written down one by one. */
  const some = (kind: ThingKind, places: readonly (readonly [number, number])[]): void => {
    for (const [x, z] of places) put(kind, x, z);
  };
  /** A carpet, if all of it lies in the area. */
  const rug = (x0: number, z0: number, x1: number, z1: number): void => {
    const r = { x0: x0 + dx0, z0: z0 + dz0, x1: x1 + dx0, z1: z1 + dz0 };
    if (here && [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]].some(([x, z]) => !within(here!, x!, z!))) return;
    rugs.push(r);
  };
  /** A place to work at: whatever it is, with a chair before it that was not pushed back quite straight. */
  const seat = (kind: ThingKind, x: number, z: number, face: Face, aside = 0): void => {
    to(kind, x, z, face);
    const { dx, dz, turn } = FACES[face];
    const far = THINGS[kind].b + 0.5;
    const back = ({ s: 'n', n: 's', e: 'w', w: 'e' } as const)[face];
    to('chair', x + dx * far + (turn ? 0 : aside), z + dz * far + (turn ? aside : 0), back);
  };
  /**
   * Things with their backs to a wall, one after the other from `from` on, from left to right or from far to near.
   * `at` is the face of the wall, a number in the list is that much room left free.
   */
  const lean = (face: Face, at: number, from: number, list: readonly (ThingKind | number)[]): void => {
    const { dx, dz } = FACES[face];
    let m = from;
    for (const kind of list) {
      if (typeof kind === 'number') {
        m += kind;
        continue;
      }
      // Racks and shelves are deep where the others are wide.
      const { a, b } = THINGS[kind];
      const flat = kind === 'shelf' || kind === 'rack';
      const [wide, deep] = flat ? [b, a] : [a, b];
      const off = at + (dx + dz) * (deep + 0.06);
      const [x, z] = dz ? [m + wide, off] : [off, m + wide];
      if (flat) put(kind, x, z, dz ? 1 : 0);
      else to(kind, x, z, face);
      m += 2 * wide + 0.06;
    }
  };
  /** A table with chairs at its two long sides, at these places along it. */
  const set = (kind: 'table' | 'meeting', x: number, z: number, turn: 0 | 1, one: readonly number[], other: readonly number[]): void => {
    put(kind, x, z, turn);
    const far = THINGS[kind].b + 0.5;
    for (const [s, list] of [[-1, one], [1, other]] as const) {
      for (const k of list) {
        if (turn) to('chair', x + s * far, z + k, s < 0 ? 'e' : 'w');
        else to('chair', x + k, z + s * far, s < 0 ? 's' : 'n');
      }
    }
  };

  /**
   * A partition from one end to the other, open only at its gaps. Its pieces are taken in turn from `kinds`, and
   * what is too short for one gets a short one. `posts`: with a post at either side of each gap.
   */
  const wall = (along: 'x' | 'z', at: number, from: number, till: number, gaps: readonly Gap[], kinds: readonly ThingKind[], posts = false): void => {
    const set1 = (kind: ThingKind, m: number): void => (along === 'x' ? put(kind, m, at) : put(kind, at, m, 1));
    let k = 0;
    const stretch = (lo: number, hi: number, left: boolean, right: boolean): void => {
      const post = posts ? 0.64 : 0;
      const p = lo + (left ? post : 0);
      const long = hi - (right ? post : 0) - p;
      const n = Math.floor((long + 0.1) / 4.1);
      const short = long - n * 4.1 >= 2 ? 1 : 0;
      const used = n * 4.1 + short * 2.1 - 0.1;
      if (used < 1) return;
      // Whatever is left over makes the gap a little wider, and never the corner.
      const begin = p + (left ? (right ? (long - used) / 2 : long - used) : 0);
      // The short piece goes where the wall meets another, or into the middle.
      const early = short && right && !left;
      let m = begin;
      if (early) {
        set1('stub', m + 1);
        m += 2.1;
      }
      for (let j = 0; j < n; j++, m += 4.1) set1(kinds[k++ % kinds.length]!, m + 2);
      if (short && !early) set1('stub', m + 1);
      if (left && posts) set1('jamb', begin - 0.33);
      if (right && posts) set1('jamb', begin + used + 0.33);
    };
    let lo = from;
    const sorted = [...gaps].sort((p, q) => p[0] - q[0]);
    sorted.forEach(([m, w], i) => {
      stretch(lo, m - w / 2, i > 0, true);
      lo = m + w / 2;
    });
    stretch(lo, till, sorted.length > 0, false);
  };

  // The partitions between the areas, first of all, straight from the plan. Those that run along x or at a slant
  // stand behind a room and are high, those along z are low or of glass. A post stands at every corner and doorway.
  const LINED: readonly ThingKind[] = ['backwall', 'gallery', 'backwall', 'shelfwall'];
  const SIDES: readonly ThingKind[] = ['wall', 'pane', 'wall'];
  let taken = 0;
  const partition = (a: Corner, b: Corner): void => {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const long = Math.max(Math.abs(dx), Math.abs(dz));
    const slant = dx !== 0 && dz !== 0;
    const [ux, uz] = [dx / long, dz / long];
    // The closed office has its own walls: these stand just outside.
    const aside = !slant && dx === 0 && Math.abs(a[0]) === VAULT.x1 && Math.max(a[1], b[1]) <= VAULT.z1 ? Math.sign(a[0]) * 0.45 : 0;
    const post = (m: number): void => put('jamb', a[0] + ux * m + aside, a[1] + uz * m);
    const pieces = (from: number, to: number): void => {
      const room = to - from;
      const step = slant ? 2.09 : 4.03;
      const n = Math.floor(room / step);
      // A short piece where a long one does not fit, and what is left over makes all of them a little longer.
      const short = !slant && room - n * step >= 2.03 ? 1 : 0;
      if (n + short === 0) {
        // Too short even for that: a broad post fills it.
        const m = from + room / 2;
        if (room > 0.6) put('jamb', a[0] + ux * m + aside, a[1] + uz * m, dx === 0 ? 1 : 0, slant ? (-Math.sign(dx * dz) * Math.PI) / 4 : 0, (room * (slant ? Math.SQRT2 : 1)) / 0.58);
        return;
      }
      const more = room / (n * step + short * 2.03);
      let m = from;
      for (let k = 0; k < n + short; k++) {
        const own = (k < n ? step : 2.03) * more;
        const kind = k === n ? 'stub' : slant ? 'slope' : dz === 0 ? LINED[taken++ % LINED.length]! : SIDES[taken++ % SIDES.length]!;
        put(kind, a[0] + ux * (m + own / 2) + aside, a[1] + uz * (m + own / 2), dx === 0 ? 1 : 0, slant ? (-Math.sign(dx * dz) * Math.PI) / 4 : 0, more);
        m += own;
      }
    };
    const cuts = DOORWAYS.flatMap(([x, z, w]) => {
      const m = (x - a[0]) * ux + (z - a[1]) * uz;
      const off = Math.abs((x - a[0]) * dz - (z - a[1]) * dx);
      const mid = slant ? m / 2 : m;
      return off < 1e-6 && mid > 0 && mid < long ? [[mid, slant ? w / Math.SQRT2 / 2 : w / 2] as const] : [];
    }).sort((p, q) => p[0] - q[0]);
    let from = 0.32;
    for (const [mid, w] of cuts) {
      post(mid - w - 0.29);
      post(mid + w + 0.29);
      pieces(from, mid - w - 0.6);
      from = mid + w + 0.6;
    }
    pieces(from, long - 0.32);
  };
  const lines = edges(({ a, b }) => (a[1] === VAULT.z1 && b[1] === VAULT.z1) || (a[1] === -18 && b[1] === -18 && a[0] === -7));
  for (const [x, z] of new Map(lines.flatMap(({ a, b }) => [a, b]).map((c) => [c.join(), c])).values()) {
    if (z !== VAULT.z1) put('jamb', x, z);
  }
  for (const { a, b, of } of lines) {
    // Those along the main way are the thick ones.
    thick = of.includes('way');
    partition(a, b);
  }
  thick = false;
  // Beside the entrance the partition begins at a corner of the outer wall: its post stands just inside.
  put('jamb', -8.58, 49.58);

  // What the places of the way are built around: too large to be quick at first, and a feast on the way back. And
  // the one sprayer of this trial, in the open place before the office.
  put('giant', -13, 27);
  put('greatcork', 15, -2);
  put('sprayer', -2, -29);

  into('loading', 0, 0.7);
  // 1 the loading bay: trucks at their ramp with what goes into them, one ramp empty but for what fell there, stacks
  // behind and the box of whoever keeps the lists.
  wall('x', 41.5, -82.8, -72.3, [[-74.6, 4.6]], ['pane']);
  wall('z', -71.7, 32.65, 41.2, [], ['wall']);
  seat('desk', -78.5, 37, 's', 0.3);
  to('pigeon', -78.6, 33, 's');
  to('coffee', -74.4, 33.1, 's');
  to('cabinet', -82.3, 38.6, 'e');
  some('plant', [[-82, 34], [-73, 39.6]]);
  for (const [x, n] of [[-54.4, 2], [-37, 1], [-28.4, 2]] as const) {
    put('truck', x, 53);
    rug(x - 2.1, 48.4, x + 2.1, 57.4);
    grid('pallet', x - 0.9, 44.2, n, 1.9, 2, 2);
  }
  rug(-49.8, 48.4, -45.6, 57.4);
  some('spill', [[-48, 51], [-46.4, 54.4], [-49.5, 55.6]]);
  some('pallet', [[-45, 48.9], [-43.8, 52.2]]);
  put('trolley', -51.5, 50.2);
  put('forklift', -43.2, 56.6);
  for (const [x, z] of [[-72.6, 50.5], [-63.6, 52.4], [-54, 54], [-32.6, 51], [-23.2, 53.2]] as const) grid('crate', x, z, 2, 1.45, 2, 1.5);
  grid('pallet', -69.6, 35.4, 1, 1.9, 3, 1.9);
  grid('pallet', -58, 35.4, 4, 1.9, 3, 1.9);
  grid('pallet', -47.4, 35.2, 3, 1.9, 2, 1.9);
  grid('pallet', -37.6, 35.4, 4, 1.9, 3, 1.9);
  grid('pallet', -17.5, 35.6, 4, 1.9, 2, 1.9);
  some('pallet', [[-49.8, 38.6], [-28.9, 38.4], [-30, 41.6]]);
  some('forklift', [[-50.4, 43], [-23.4, 42.4]]);
  grid('barrel', -69, 41.4, 3, 1.15, 2, 1.2);
  grid('barrel', -41.6, 35, 2, 1.15, 4, 1.2);
  grid('bale', -12.4, 52, 3, 2.2, 4, 1.8);
  some('boxes', [[-81, 58.6], [-73, 58.4], [-71.4, 57.2], [-62.6, 58.6], [-34, 58.8], [-23.6, 58.8]]);
  put('bucket', -61.8, 46.2);

  into('store', 2.4, 5);
  // 2 the cork store: high racks in aisles with one pulled out of its row, sacks and bales in their blocks.
  grid('rack', 9.4, 37.4, 3, 3.9, 1, 1);
  grid('rack', 28.6, 37.2, 4, 3.9, 1, 1);
  row('rack', 29.6, 43.6, 4, 3.9);
  put('rack', 12.6, 43, 1);
  row('spill', 16.4, 41.8, 2, 0.4, 2.8);
  row('rack', 31.4, 51.6, 3, 3.9);
  grid('bale', 8, 52.2, 3, 2.3, 2, 1.9);
  grid('bale', 10.2, 56.4, 4, 2.3, 2, 1.9);
  grid('bale', 27, 57.2, 2, 2.3, 1, 1.9);
  some('bale', [[16.6, 52.6], [24.6, 55]]);
  grid('crate', 20, 50.2, 3, 1.5, 2, 1.5);
  grid('crate', 33, 56.8, 4, 1.5, 2, 1.5);
  grid('crate', 7.2, 34, 2, 1.5, 1, 1);
  grid('crate', 11.8, 33.8, 3, 1.5, 1, 1.5);
  put('forklift', 26.2, 50.6);
  put('trolley', 41.4, 56);
  put('corkcase', 42, 40.4);
  some('barrel', [[20, 39.6], [21.2, 40.3], [6.8, 40.4], [42.9, 34.2]]);

  into('packing', 1.6, 1);
  // 3 packing: two belts that end at the tables, one of them open where a piece is missing, and pallets ready to go.
  row('belt', 49, 38.6, 6, 3.2);
  row('belt', 49, 42, 3, 3.2);
  row('belt', 62, 42, 2, 3.2);
  put('tools', 59.2, 41.6);
  put('belt', 59.6, 44, 1);
  grid('pallet', 75.5, 36.2, 3, 2.1, 2, 2.2);
  grid('pallet', 75.5, 41.8, 3, 2.1, 2, 2.2);
  grid('pallet', 79.6, 50, 2, 2.1, 4, 2.2);
  some('pallet', [[72.6, 47.6], [70.4, 45.8]]);
  for (const [x, z, f] of [[49, 51.6, 's'], [53, 51.2, 's'], [57.6, 51.8, 's'], [64, 52.6, 'e'], [68, 49.6, 'w'], [68.4, 53.8, 'w']] as const) seat('workbench', x, z, f, 0.2);
  for (const [x, z, n, m] of [[47, 34.6, 3, 2], [54.4, 34.4, 3, 1], [70, 34.6, 1, 2], [46.6, 56, 2, 2], [52, 56.4, 3, 2], [61, 57, 2, 2], [73, 55, 3, 2]] as const) grid('boxes', x, z, n, 1.4, m, 1.15);
  put('stock', 58.6, 36.3);
  put('stock', 50.4, 45);
  put('stock', 54.4, 45.3);
  some('trolley', [[63.6, 46], [71.4, 51.6]]);
  put('mugs', 60.8, 53.6);

  into('production', 0, 4);
  // 4 the production hall: long lines of belts and the presses between them. One press is being mended.
  for (const [z, from, n, gap] of [[8.4, -79, 10, 4], [15.8, -79, 9, 7], [27.4, -79, 4, 9]] as const) {
    for (let k = 0; k < n; k++) if (k !== gap) put('belt', from + k * 3.2, z);
  }
  row('belt', -34.6, 8.4, 4, 3.2);
  row('belt', -18, 8.4, 3, 3.2);
  row('belt', -34.6, 15.8, 8, 3.2);
  row('belt', -53, 27.4, 6, 3.2);
  row('belt', -20, 28.6, 3, 3.2);
  for (const [x, z] of [[-76, 4.2], [-69.6, 4.2], [-54.4, 4.6], [-32, 4.2], [-15.6, 4.4], [-76, 12.1], [-61.4, 12.1], [-52, 12.1], [-33, 12.1], [-22.2, 12.1], [-15, 12.1], [-75, 22.8], [-68.4, 22.8], [-51.6, 23], [-45, 23], [-30.6, 23.2], [-15, 23.4]] as const) {
    put('press', x, z);
    put('tools', x - 2.6, z + 0.6);
    put('boxes', x + 2.6, z - 0.4);
  }
  for (const [x0, z0, x1, z1] of [[-79.5, 1.6, -66.5, 6.8], [-79.5, 9.8, -48, 14.3], [-36.5, 9.8, -11.5, 14.3], [-78.5, 20.2, -65.5, 25.6], [-55, 20.2, -41.5, 25.6]] as const) rug(x0, z0, x1, z1);
  put('wreck', -59, 22.6);
  put('spill', -46.6, 9);
  put('spill', -44.6, 12.2);
  some('trolley', [[-62.4, 3.4], [-26, 5], [-38.4, 24.6]]);
  grid('crate', -47.6, 3.6, 3, 1.5, 2, 1.5);
  grid('crate', -10.4, 3.8, 2, 1.5, 2, 1.5);
  grid('crate', -9.6, 26.4, 2, 1.5, 3, 1.5);
  grid('crate', -47.8, 15.4, 2, 1.5, 2, 1.5);
  grid('pallet', -80.4, -3.6, 3, 1.9, 2, 1.9);
  grid('pallet', -55, -3.4, 4, 1.9, 1, 1.9);
  grid('barrel', -45, -3.8, 4, 1.2, 2, 1.2);
  grid('bale', -36, -3.4, 4, 2.3, 1, 1.9);
  grid('barrel', -11.8, -3.6, 4, 1.2, 2, 1.2);
  line('shelf', -72.6, -4.2, 2, 3.4, 'e');
  grid('pallet', -82, 20.6, 1, 1.9, 4, 1.9);
  put('forklift', -40.4, 19);
  put('forklift', -20.4, 2.2);
  put('helmet', -69.4, -0.6);

  into('furnaces', 0, 4.6);
  // 5 the furnaces, no two with the same beside them, and the place where one has been taken away.
  for (const [x, z] of [[-76.5, -12.4], [-68.6, -11.6], [-53.4, -12], [-74, -24], [-56.4, -24.4], [-49, -23.6]] as const) {
    put('furnace', x, z);
    rug(x - 3, z - 3, x + 3, z + 3.8);
  }
  rug(-63.6, -15, -57.8, -8.6);
  some('bale', [[-61.8, -12.6], [-59.4, -12.2]]);
  put('trolley', -61, -9.6);
  grid('bale', -81.4, -27.6, 1, 2.2, 4, 1.9);
  grid('bale', -81.4, -18.4, 1, 2.2, 4, 1.9);
  grid('bale', -69, -26, 2, 2.3, 3, 1.9);
  grid('crate', -72.4, -13.6, 1, 1, 3, 1.5);
  grid('crate', -48.8, -14.4, 2, 1.5, 2, 1.5);
  grid('crate', -52.8, -26.4, 1, 1, 4, 1.5);
  grid('barrel', -73, -18.6, 4, 1.2, 1, 1.2);
  grid('barrel', -57.4, -18.4, 3, 1.2, 2, 1.2);
  grid('barrel', -47.6, -10, 3, 1.2, 1, 1.2);
  some('spill', [[-64, -21.4]]);
  put('fan', -64.6, -14.2);

  into('workshop', 8, 10);
  // 6 the workshop: benches along the walls, a machine in pieces in the middle, and the glass box of the foreman.
  wall('x', -14.4, -17, -5.55, [[-8.2, 4.8]], ['pane']);
  wall('z', -17.2, -14, -7.4, [], ['pane']);
  seat('desk', -12.4, -11.6, 's', -0.2);
  to('cabinet', -6.1, -10.4, 'w');
  put('plant', -15.9, -8.4);
  put('lamp', -14.4, -11.4);
  put('mugs', -8.4, -8.6);
  put('wreck', -28.6, -17.4);
  some('tools', [[-32.9, -17], [-28, -14.2], [-24.2, -18.4], [-30.6, -20.6], [-24.4, -15.6]]);
  some('chair', [[-26, -20.7], [-32.8, -14.8]]);
  for (const [x, aside] of [[-41.2, 0], [-37.8, 0.3], [-32.6, -0.2], [-17.4, 0.2], [-13.4, 0]] as const) seat('workbench', x, -28.9, 's', aside);
  for (const [x, aside] of [[-40.4, 0.2], [-36.4, 0], [-31.8, -0.3], [-20.4, 0]] as const) seat('workbench', x, -8.3, 'n', aside);
  to('shelf', -43, -25, 's');
  to('shelf', -43, -12.4, 's');
  put('stamp', -37.6, -23.2);
  put('stamp', -37, -13);
  put('forklift', -11, -22);
  some('tools', [[-13.2, -22.4], [-9.2, -20.4], [-39.6, -22.6], [-35, -27], [-15.6, -27]]);
  grid('crate', -9.6, -28, 3, 1.5, 2, 1.5);
  grid('barrel', -19.4, -24.4, 2, 1.2, 2, 1.2);
  grid('boxes', -41.8, -21.2, 2, 1.4, 1, 1.1);
  put('trolley', -19, -17.6, 1);
  put('belt', -21.4, -12.4);
  put('belt', -38.6, -17.6);
  some('tools', [[-23.6, -13.4], [-36.4, -17]]);
  some('crate', [[-26.4, -10.4], [-27.9, -10.7], [-22.8, -26.6]]);
  some('barrel', [[-33.4, -23.8], [-34.6, -24.4]]);
  put('stock', -26.4, -24.2);
  some('chair', [[-21, -14]]);
  put('bale', -13.8, -18.4);

  into('painting');
  // 7 painting and stamping: boards that dry before the fan, the colours in the pointed corner, and the stamps behind
  // a wall.
  wall('z', 36.6, -7.65, 18.65, [[3.4, DOOR]], ['wall', 'pane']);
  put('fan', 28.7, -6.6);
  some('stock', [[31.6, -6.9], [34.9, -6.9], [32.2, -4.8], [34.5, -3.1], [30.2, 5.6], [33.6, 5.6], [31.2, 7.9], [34.7, 8.1]]);
  seat('workbench', 32, 0.6, 'n', 0.3);
  some('tools', [[30, -0.6], [29.7, 10.6], [42.6, 4]]);
  rug(31.4, 11.2, 36.2, 15.4);
  grid('barrel', 32.4, 12, 3, 1.25, 2, 1.25);
  some('barrel', [[33.2, 14.7], [34.8, 15], [34.3, 16.4], [35.6, 16.6], [28, 5], [28.4, 3.4]]);
  for (const [x, z, f] of [[39.8, -4.6, 's'], [44.8, -1.6, 's'], [40, 7.4, 'n'], [45.6, 9.4, 'w']] as const) {
    seat('stamp', x, z, f, 0.2);
    rug(x - 2.2, z - 2, x + 2.2, z + 2.4);
  }
  seat('workbench', 40.6, 1.2, 's', -0.3);
  some('crate', [[37.8, -6.9], [37.9, -5.3], [42, -6.6], [42.8, -5.2], [48.6, 1.6], [47.4, 12.8]]);
  grid('boxes', 37.8, 11.4, 2, 1.4, 3, 1.1);
  some('boxes', [[45.6, 3.4], [47.2, 3.9]]);
  some('stock', [[39.2, 16.6], [42.8, 16]]);
  some('barrel', [[43, 13], [44.3, 13.6], [43.6, 11.6]]);
  put('trolley', 38.7, 14.6);

  into('lab', 0, 0.8);
  // 8 the laboratory: a hall where corks are tried on holes, and two small rooms where nobody may disturb.
  wall('z', 69, -9.65, 10.4, [[-4.6, 4.4], [6.4, 4.4]], ['wall']);
  wall('x', 1, 69.35, 82.8, [], ['gallery', 'shelfwall']);
  put('testbed', 49.6, -5.4);
  put('testbed', 57, -6.4);
  put('testbed', 52.4, 7.4);
  for (const [x, z] of [[49.6, -5.4], [57, -6.4], [52.4, 7.4]] as const) rug(x - 2.8, z - 2.8, x + 2.8, z + 2.8);
  seat('labbench', 53.4, -2.6, 'n', 0.3);
  to('console', 57.4, 6.8, 'w');
  seat('labbench', 47, 9.4, 'n', 0);
  some('rig', [[46, 6], [57.4, 9.4], [66.6, -7.8]]);
  put('trolley', 65.6, 9);
  line('cabinet', 46, -9.1, 1, 2.1, 's');
  some('crate', [[46, -3.4], [60, -8.8], [53.3, -8.8]]);
  line('rope', 55.8, -3.7, 2, 2.4, 's');
  line('rope', 51.2, 4.7, 2, 2.4, 's');
  to('plan', 47.6, 0.6, 's');
  some('chair', [[47, 2], [48.6, 2.2], [60.6, -2]]);
  seat('console', 61.6, 7.4, 'w', 0.2);
  seat('console', 66.8, -3.2, 'w', -0.2);
  some('barrel', [[67.8, 1.2], [67.6, 2.5], [66.4, 2]]);
  some('boxes', [[62.6, -8.6], [66.4, 5.2]]);
  // The first small room: benches around the walls. The second: one large bench in the middle, and what grows there.
  seat('labbench', 72, -9, 's', 0.2);
  seat('labbench', 75.4, -9, 's', -0.3);
  seat('labbench', 82.2, -6.6, 'w', 0);
  seat('labbench', 82.2, -2.8, 'w', 0.3);
  put('rig', 76, -4);
  to('cabinet', 79, -9.1, 's');
  put('plant', 70.2, -1.4);
  seat('labbench', 75, 5.4, 'n', 0.2);
  seat('labbench', 75, 6.7, 's', -0.3);
  seat('labbench', 77.9, 5.4, 'n', 0);
  seat('labbench', 77.9, 6.7, 's', 0.3);
  rug(72.6, 3, 80.2, 9);
  some('plant', [[81.8, 3], [82.2, 4.4], [81.6, 9.6], [70.2, 9.8]]);
  put('lamp', 82.2, 8);
  put('corkcase', 71, 2.6);

  into('canteen', -8.2, 7);
  // 9 the canteen: the kitchen with its counter in one corner, tables of all sorts, and the machines on the other side.
  wall('z', 28.6, 12.35, 16.6, [], ['wall']);
  line('counter', 31.4, 18, 2, 5.3, 's');
  line('stove', 30.8, 13.1, 2, 2.8, 's');
  to('basin', 36.4, 12.9, 's');
  to('cabinet', 39, 12.9, 's');
  to('workbench', 43, 15, 'w');
  some('crate', [[41.2, 13.2]]);
  some('barrel', [[30, 15.6], [31.2, 15.8]]);
  some('boxes', [[35.4, 15.7]]);
  line('rope', 31, 19.6, 3, 2.7, 's');
  line('vending', 7, 12.95, 2, 1.55, 's');
  to('vending', 11.4, 12.95, 's');
  to('coffee', 15.4, 12.9, 's');
  put('cake', 18.6, 16.4);
  rug(7, 14.6, 15.2, 18);
  to('sofa', 9.6, 17.1, 'n');
  to('sofa', 14, 16.2, 'w');
  set('table', 9.4, 21.4, 0, [-1.1, 0, 1.2], [-1, 0.9]);
  set('table', 16.4, 22.4, 0, [-1.1, 0.2], [-1.2, 0, 1.1]);
  set('table', 9.2, 27.2, 1, [-1.1, 0, 1.1], [-0.9, 0.6]);
  set('table', 15.6, 27.6, 0, [-1.1, 0.1, 1.2], [-1.1, 0]);
  set('table', 31.4, 23, 0, [0, 1.2], [-1.2, 0, 1.1]);
  set('table', 37.8, 23.8, 1, [-1.1, 0.1, 1.1], [-0.4, 0.9]);
  set('table', 32.4, 28.2, 0, [-1.2, 0, 1.1], [-0.8, 0.5]);
  set('table', 40.4, 28.6, 0, [-0.9, 0.4], [-1.1, 1]);
  some('chair', [[20, 25.4], [27.6, 26.6], [12.4, 24.2]]);
  some('plant', [[6.2, 30], [20, 13], [42.8, 25.6], [28.8, 30]]);
  put('papers', 24, 29);

  into('changing', 0, 1);
  // 10 the changing room: lockers along the walls, benches between them, showers behind a wall and a room to dry in.
  wall('z', 69, 12.35, 20.7, [], ['wall']);
  wall('x', 21.2, 68.7, 82.8, [[71.6, 5]], ['wall']);
  rug(69.6, 12.4, 82.8, 20.6);
  line('shower', 71, 13.4, 3, 2.1, 's');
  to('shower', 80.6, 13.4, 's');
  to('basin', 82.3, 17.2, 'w');
  to('basin', 78, 20.3, 'n');
  put('bench', 74.6, 17.2);
  line('locker', 46.4, 12.8, 3, 2.45, 's');
  line('locker', 55, 12.8, 2, 2.45, 's');
  line('locker', 46.6, 30, 2, 2.45, 'n');
  line('locker', 53.4, 30, 3, 2.45, 'n');
  to('locker', 44.8, 16.2, 'e');
  to('locker', 44.8, 27.2, 'e');
  to('locker', 67.9, 15, 'w');
  line('locker', 55.2, 25.8, 1, 2.45, 'e');
  line('locker', 54.3, 25.8, 1, 2.45, 'w');
  put('bench', 48.4, 16.2);
  put('bench', 52, 16.6);
  put('bench', 57.6, 16);
  put('bench', 48.2, 26.6);
  put('bench', 51.8, 26.2, 1);
  put('bench', 57.4, 26.4, 1);
  rug(46.6, 14.4, 59, 18.2);
  some('boxes', [[60, 13], [50, 24.8], [59.2, 28.2]]);
  some('papers', [[50.2, 17.4], [47, 24.6]]);
  line('locker', 61.7, 26.2, 1, 2.45, 'w');
  line('locker', 62.6, 26.2, 1, 2.45, 'e');
  put('bench', 65.2, 26.4, 1);
  put('bench', 62.8, 17.8);
  put('plant', 60.1, 29.9);
  some('boxes', [[65.6, 14.4], [56, 21.4]]);
  some('papers', [[52.4, 21.6]]);
  line('locker', 82.3, 24, 2, 2.5, 'w');
  grid('barrel', 72, 29.4, 3, 1.2, 1, 1.2);
  some('bench', [[76.8, 25.2]]);
  line('locker', 74.6, 22, 2, 2.45, 's');
  put('trolley', 73, 26.8);
  some('boxes', [[77.6, 28], [78.6, 29.4]]);

  into('control', 5, 2);
  // 11 the control room: desks in an arc before the wall, the chief on a carpet behind them, and the machines behind
  // glass.
  wall('z', 28.6, -29.65, -23.6, [], ['pane']);
  wall('x', -23.2, 28.3, 43.6, [[40.2, 5]], ['pane']);
  seat('console', 7.8, -26, 's', 0.2);
  seat('console', 11.4, -27, 's', 0);
  seat('console', 15, -27, 's', -0.2);
  seat('console', 18.6, -26, 's', 0.2);
  seat('console', 8.2, -14, 's', 0);
  seat('console', 12, -13.4, 's', 0.3);
  seat('console', 15.8, -14, 's', -0.3);
  rug(30.4, -21.4, 39.6, -12);
  seat('desk', 35, -17.8, 's', 0);
  line('cabinet', 31, -14.4, 2, 2.2, 's');
  some('chair', [[33.4, -20], [36.8, -20.2]]);
  line('cabinet', 31, -28.9, 4, 2.2, 's');
  line('cabinet', 31, -26, 3, 2.2, 's');
  to('cabinet', 43, -26.6, 'w');
  some('plant', [[6.4, -29], [20.2, -29], [42.8, -12.2], [29.8, -12.4]]);
  to('copier', 41.8, -21.6, 's');
  to('coffee', 20, -12.8, 's');
  put('slippers', 28.4, -15.8);
  rug(17.6, -21.6, 26.4, -16.6);
  set('table', 21.8, -19.2, 0, [-1, 0.3], [-0.6, 1]);
  to('plan', 24.8, -13, 's');
  seat('desk', 11.4, -19.6, 's', 0.3);
  some('chair', [[13.8, -21]]);
  some('boxes', [[26.8, -24.8], [25.6, -25.8]]);
  some('papers', [[17, -23.4], [6.6, -21.8]]);

  into('office', 0.6);
  // 12 the offices. Four of glass with one desk each at the far wall, and along a passage a corner with sofas, the post
  // room, a room for many and the one with the copiers.
  wall('x', -50.8, 45.75, 82.1, [[51.4, 4.8], [61, 4.8], [70.6, 4.8], [80.2, 4.8]], ['pane']);
  for (const x of [54.2, 63.8, 73.4]) wall('z', x, -59.6, -51.15, [], ['pane', 'wall']);
  wall('x', -41.5, 44.35, 60.2, [], ['gallery', 'backwall', 'shelfwall']);
  wall('x', -41.5, 67.8, 82.8, [], ['shelfwall', 'backwall', 'gallery']);
  wall('z', 60, -41.15, -11.6, [[-34.6, 5], [-18.5, DOOR]], ['wall', 'pane']);
  wall('z', 68, -41.15, -27.3, [[-34.6, 5]], ['wall', 'pane']);
  wall('x', -27, 44.35, 59.65, [], ['shelfwall', 'gallery', 'backwall']);
  // One who sits with the back to the window, one by the wall, one who never clears up, one who receives.
  to('desk', 48.6, -56, 'n');
  to('chair', 48.6, -57.6, 's');
  rug(45.6, -59, 52.6, -53.4);
  some('chair', [[47.6, -54.6], [49.8, -54.4]]);
  line('cabinet', 44.95, -57, 2, 2.2, 'e');
  some('plant', [[53.2, -59], [45, -52.2]]);
  put('lamp', 51.4, -56);
  seat('workdesk', 55.4, -56.6, 'e', 0.2);
  to('shelf', 62.9, -56.4, 's');
  put('lamp', 60.6, -58.8);
  some('plant', [[55.2, -59]]);
  put('papers', 59.6, -54.4);
  seat('desk', 68.4, -58, 's', 0.4);
  some('heap', [[65.4, -58.4], [71.8, -58]]);
  some('boxes', [[65, -55.6], [66, -54.2], [72.4, -54.8]]);
  put('slippers', 70, -54.4);
  to('desk', 77, -57.2, 's');
  to('chair', 77, -58.6, 's');
  to('sofa', 82.1, -55.6, 'w');
  some('chair', [[75.8, -55.2], [78.2, -55]]);
  rug(74.6, -59, 80.6, -53.6);
  some('plant', [[74.4, -59], [82.2, -59]]);
  // The passage.
  some('plant', [[45.4, -49.8], [82, -49.6], [66.8, -39.6], [61.2, -24.4], [66.8, -12]]);
  put('bench', 57, -43.6);
  put('bench', 74, -43.6);
  put('bench', 67, -27.4, 1);
  put('papers', 61.1, -13);
  rug(48, -48.6, 79, -44.6);
  rug(62, -31, 66, -13);
  put('trolley', 64.6, -47.2);
  to('copier', 82, -46.4, 'w');
  some('boxes', [[80.4, -43.8], [79, -43.6], [66.9, -22.8]]);
  some('papers', [[53, -46.4], [71.4, -46.8]]);
  some('chair', [[55, -46.9], [65.4, -29.6]]);
  put('trolley', 64.2, -23.4, 1);
  to('sofa', 69.8, -49.6, 's');
  // Sofas around a carpet, and the machine that keeps all of them awake.
  rug(46.4, -39.4, 56, -30.4);
  to('sofa', 50.4, -40.2, 's');
  to('sofa', 45.4, -35, 'e');
  to('sofa', 51.4, -30.6, 'n');
  put('cake', 50.6, -35);
  to('coffee', 57, -40.6, 's');
  some('plant', [[45.2, -40.4], [45.2, -29.4], [58.9, -30]]);
  put('lamp', 54, -40.4);
  some('papers', [[55.6, -33.4]]);
  // The post: pigeonholes at the far wall, a table to sort at and what has been waiting for days.
  line('pigeon', 70.2, -40.6, 3, 3, 's');
  to('workbench', 75, -36, 's');
  to('chair', 74.6, -34.8, 'n');
  to('chair', 75.8, -37.2, 's');
  some('trolley', [[70.8, -32], [79, -38]]);
  some('boxes', [[81.8, -40.4], [81.6, -39], [82, -36], [80.8, -35], [81.9, -33.6], [76.2, -30.4], [77.8, -29.8], [81.4, -30]]);
  put('plant', 69.2, -29.4);
  // Desks for eight, as they were pushed together over the years.
  seat('workdesk', 47.6, -24.4, 'n', 0.2);
  seat('workdesk', 49.7, -24.4, 'n', 0);
  seat('workdesk', 47.6, -23.1, 's', 0);
  seat('workdesk', 49.7, -23.1, 's', -0.3);
  seat('workdesk', 55, -24.6, 'w', 0);
  seat('workdesk', 56.3, -24.6, 'e', 0.3);
  seat('workdesk', 47, -13.8, 's', 0.2);
  seat('workdesk', 49.1, -13.8, 's', 0);
  seat('workdesk', 58.8, -14, 'w', 0);
  rug(45.9, -26.2, 51.4, -21.2);
  put('papers', 53.6, -14);
  to('plan', 55.4, -11.9, 's');
  set('table', 53.6, -18.4, 0, [-0.9, 0.8], [-1.1, 0.2]);
  to('cabinet', 44.95, -12.6, 'e');
  seat('workbench', 71.8, -17.6, 's', 0.3);
  some('plant', [[45.2, -26], [58.8, -26]]);
  // Three copiers at the wall and one that was pulled out and opened.
  line('copier', 70.2, -25.9, 3, 2.1, 's');
  to('copier', 75.4, -20.2, 'e');
  some('tools', [[73.6, -20.4]]);
  some('heap', [[77.8, -22.8]]);
  line('cabinet', 82.2, -25, 2, 2.2, 'w');
  grid('boxes', 79.8, -13.8, 2, 1.4, 2, 1.15);
  grid('boxes', 70, -13.4, 2, 1.4, 1, 1.15);
  put('fan', 77.4, -17.6);
  some('papers', [[74, -13]]);

  into('meeting', 0.2, -0.6);
  // 13 the meeting room with one long table, and before it the room where plans are shown to those who have to wait.
  wall('x', -41, 18.25, 39.5, [[24, DOOR]], ['gallery', 'backwall', 'gallery']);
  rug(31.4, -49.2, 40.9, -43.8);
  set('meeting', 36.2, -46.3, 0, [-2.4, -0.8, 0.9, 2.4], [-2.3, -0.7, 0.8]);
  to('chair', 32.2, -46.3, 'e');
  to('chair', 40.4, -46.1, 'w');
  line('plan', 28.6, -58.4, 2, 3.4, 's');
  line('cabinet', 19.3, -56, 3, 2.2, 'e');
  to('coffee', 40.6, -59, 's');
  some('plant', [[19.6, -59], [43, -56.6], [20, -43.6], [42.6, -49.8]]);
  put('lamp', 26, -57.8);
  put('fan', 20.4, -47);
  line('chair', 43.1, -55, 3, 1, 'w');
  to('sofa', 38.6, -43.8, 'n');
  put('trophy', 20, -49.5);
  some('papers', [[36.2, -44], [23.4, -52.4]]);
  to('plan', 42.6, -36, 'w');
  for (const [x, n] of [[38.4, 4], [36.2, 3], [34, 4]] as const) line('chair', x, -38.6 + (4 - n), n, 1.35, 'e');
  rug(33, -39.6, 40.8, -32.4);
  to('sofa', 29.6, -40, 's');
  some('plant', [[43, -40.2], [27.8, -32.2]]);
  some('papers', [[31.8, -34]]);

  into('archive');
  // 14 the archive: narrow aisles in one half. In the other a table to read at, a room where the paper has won, and the
  // desk where one has to ask.
  wall('z', -49.5, -59.6, -30.35, [[-34, DOOR]], ['wall']);
  wall('x', -42, -49.15, -18.75, [[-42, 5.6], [-26, 5.6]], ['shelfwall', 'gallery', 'backwall']);
  wall('z', -33.6, -59.6, -42.35, [], ['wall']);
  for (const [z, n] of [[-58.4, 4], [-55, 4], [-51.6, 3], [-48.2, 4], [-44.8, 4]] as const) row('shelf', -79.4, z, n, 3.4, 0, 1);
  put('shelf', -69.6, -51.2);
  for (const [x, from, n] of [[-64.4, -57.6, 4], [-61, -57.6, 3], [-57.6, -57.6, 4], [-54.2, -54.2, 3]] as const) row('shelf', x, from, n, 0, 3.4);
  to('cabinet', -61, -46, 's');
  to('cabinet', -52.6, -59, 's');
  row('boxes', -78, -56.7, 2, 1.4);
  some('boxes', [[-72, -53.4], [-76, -49.9], [-70.6, -46.4], [-62.7, -51], [-59.2, -55], [-55.9, -48], [-51.6, -46], [-52, -50.6], [-52, -52]]);
  line('cabinet', -82.2, -41, 3, 2.2, 'e');
  line('cabinet', -77, -40.6, 3, 2.2, 's');
  some('trolley', [[-71, -37.6]]);
  some('heap', [[-52.6, -40.6], [-78, -36.4]]);
  some('papers', [[-59, -40.4], [-74.4, -34]]);
  put('trolley', -61.8, -36.8);
  put('heap', -67, -36);
  some('boxes', [[-44.4, -37], [-43, -36.4], [-23.4, -38.6], [-53.4, -36.4]]);
  to('shelf', -57, -33.4, 'e');
  grid('boxes', -75.4, -33, 2, 1.4, 1, 1.1);
  some('boxes', [[-80.6, -33.4], [-81.8, -34.6], [-70, -40.6]]);
  rug(-47.6, -56.2, -36, -46.2);
  set('meeting', -41.8, -51.4, 0, [-2.3, -0.6, 1], [-1.6, 0.2, 2.3]);
  some('lamp', [[-46.4, -53.4], [-46.4, -49.4], [-37.2, -53.4], [-37.2, -49.4]]);
  line('shelf', -48.6, -57, 1, 3.4, 's');
  line('cabinet', -45.4, -59.1, 3, 2.2, 's');
  to('sofa', -35, -46, 'w');
  to('shelf', -34.9, -56.6, 's');
  put('slippers', -37.6, -45.4);
  put('plant', -48.6, -44.2);
  some('heap', [[-31.8, -58.2], [-28.6, -57.4], [-31.6, -54.6], [-25, -58.4], [-20.6, -57.6], [-21, -53.6], [-31.8, -49.4], [-20.8, -48], [-26.6, -53.4]]);
  some('boxes', [[-29.4, -53.4], [-23.4, -55], [-23, -50.4], [-29, -49.6], [-32, -46.4], [-20, -45]]);
  some('papers', [[-28.4, -46.4], [-24.4, -47.6]]);
  to('cabinet', -28.4, -59.2, 's');
  put('chair', -25.4, -50.6);
  put('helmet', -30, -45.4);
  rug(-39.6, -40, -30.6, -33);
  to('desk', -35, -37.4, 's');
  to('chair', -35, -38.8, 's');
  line('rope', -36.2, -34.6, 2, 2.4, 's');
  line('cabinet', -33.4, -41.1, 2, 2.2, 's');
  to('pigeon', -46.8, -41.2, 's');
  some('plant', [[-48.4, -32.4], [-19.4, -41], [-19.4, -32.2]]);
  to('bench', -45.6, -32.4, 'n');
  put('lamp', -31.6, -36);

  // The far end of the boss's office is cut at both corners, like a stage.
  into('boss');
  for (const s of [-1, 1]) for (const [x, z] of [[16.85, -56.7], [14.75, -58.8]] as const) put('slope', s * x, z, 0, (-s * Math.PI) / 4);
  put('corkcase', -13.4, -55.4);
  // The machine in the open place has columns around it, and a way out on every side.
  into('anteroom');
  some('trophy', [[-8.4, -25.4], [6.6, -25], [-8.6, -31.4], [6.8, -31]]);
  some('crate', [[-14, -26.4], [-12.6, -25.6], [9.6, -27.4]]);
  some('barrel', [[-3.4, -20], [2.6, -21.6], [12.4, -28.4], [11.2, -29]]);
  some('trophy', [[-13.4, -29.8], [13.6, -30.2]]);
  some('crate', [[-0.6, -20.6], [0.2, -24.4], [1, -33.4], [-0.8, -36.2]]);
  some('boxes', [[0.8, -22.4], [-10, -21.6], [-11.2, -22.2], [0.4, -34.8], [1.2, -38]]);
  put('bench', -16.6, -27.4, 1);
  put('bench', 4.6, -20.4);
  some('plant', [[-15.4, -22.4], [-7, -19.4]]);
  here = null;
  // 15 the anteroom: waiting on a carpet behind a rope. And the office of the boss.
  for (const s of [-1, 1] as const) {
    rug(s * 11.5 - 5.5, -41, s * 11.5 + 5.5, -31.6);
    put('sofa', s * 13.5, -39.8);
    put('plant', s * 17, -41);
    put('plant', s * 17.2, -32);
    put('lamp', s * 4, -41);
    row('rope', s * 5.2, -39.5, 2, 0, 2.4, 1);
    row('trophy', s * 16, -46, 4, 0, -3.5);
    row('cabinet', s * 6, -58.5, 3, s * 2.3);
    to('sofa', s * 10.5, -46, s < 0 ? 'e' : 'w');
    to('sofa', s * 10.5, -52, s < 0 ? 'e' : 'w');
    put('plant', s * 4, -58);
    put('lamp', s * 3.2, -54);
    to('chair', s * 2, -50.5, 'n');
    row('rope', s * 6.6, -49.5, 2, 0, 3, 1);
  }
  // On one side somebody lets people in, on the other they have waited too long.
  seat('desk', -9.6, -35, 's', 0.3);
  to('cabinet', -12.6, -35, 's');
  some('chair', [[8.4, -33], [9.6, -33.2], [13, -33.6]]);
  put('papers', 11.2, -36);
  put('bucket', 15.6, -36);
  rug(-7.5, -57.5, 7.5, -43.5);
  put('boss', 0, -55);
  set('meeting', 0, -46.5, 0, [], []);
  put('slippers', 4.6, -56.4);
  put('cake', 13.4, -49);

  // The entrance, full of small things: whoever comes in grows at once.
  into('way');
  some('boxes', [[-7.6, 58.8], [-6.2, 57.6], [-7.8, 56.6], [6.2, 58.6], [7.8, 58.9], [3.4, 53], [-3.6, 51.4], [8.8, 49], [5.4, 45.6]]);
  some('crate', [[-6, 59.2], [-7.4, 50.2], [-5.6, 48.8], [9.6, 58.8], [10.9, 57.6], [9.4, 56.9], [4.6, 50.4], [-1.6, 46.9], [7.6, 46.6]]);
  some('barrel', [[-5, 54.4], [-6.2, 53.4], [-4.8, 53], [7, 55.6], [8.2, 54.8], [6.9, 54.2], [1.6, 46.6]]);
  some('pallet', [[-6.4, 51.7], [10.6, 47.6], [6.6, 51.8]]);
  some('plant', [[-4.6, 47.2], [11.2, 59.3], [-3.6, 57]]);
  some('papers', [[-3.4, 49], [3.2, 48], [5.2, 56.8]]);
  // Food along the tight stretches, in the middle, where one goes anyway.
  some('crate', [[2.4, 42.6], [-1.4, 38.4], [1, 15], [6, 10], [6, -9.6]]);
  some('boxes', [[0.6, 40.4], [-3.4, 37], [-1.4, 17.2], [3.4, 12.4], [8, -7.6], [1.6, -14.2]]);
  some('barrel', [[-0.6, 41.4], [-0.4, 14.6], [4.6, 11.6], [4.2, -11.8]]);
  some('papers', [[1.6, 39], [2.2, 14.2], [7.4, -9.6], [-0.2, -15.6]]);
  // The place of the stamp: benches to look at it from, and what waits to be stamped.
  for (const s of [-1, 1]) {
    put('bench', -13 + s * 6.2, 30.6, 1);
    put('plant', -13 + s * 6.2, 32.4);
    put('lamp', -13 + s * 6.2, 28.8);
  }
  grid('pallet', -21.4, 31.8, 2, 1.9, 2, 1.9);
  grid('boxes', -17.6, 37.6, 2, 1.4, 1, 1.1);
  some('stock', [[-14.2, 18], [-8.2, 18.6]]);
  some('crate', [[-23.4, 23], [-22, 23.8], [-9, 35.6], [-10.6, 36.4], [-4.4, 32.6], [-4, 24.6]]);
  put('trolley', -9.8, 21.2);
  row('rope', -15.4, 31.4, 3, 2.4);
  // The place of the great cork, behind its rope.
  row('rope', 12.6, 2.2, 3, 2.4);
  row('rope', 12.6, -6.2, 3, 2.4);
  some('plant', [[19, -10.6], [9.4, -10.8], [24.4, -6.4], [24.6, 2.6]]);
  some('bench', [[13.6, 6.2], [19, -8.4]]);
  to('sofa', 23, -4.6, 'w');
  some('barrel', [[6.2, 3.4], [6.4, 4.8], [7.6, 5.8], [5, -6.4]]);
  some('crate', [[23.4, 5], [22, 6.6], [17.4, 7], [19.6, 8.4], [10, 7.6]]);
  some('papers', [[21, -9.4], [9.4, 5]]);

  // What the bays and corners of the areas hold.
  into('loading');
  grid('crate', -32, 38, 3, 1.5, 2, 1.5);
  grid('pallet', -20.6, 43, 3, 1.9, 2, 1.9);
  some('boxes', [[-12, 47], [-10.4, 44.4], [-7.6, 43.6]]);
  into('store');
  grid('crate', 21.4, 46.6, 3, 1.5, 2, 1.5);
  grid('bale', 27.6, 47, 2, 2.3, 2, 1.9);
  put('corkcase', 17.6, 49);
  put('trolley', 24.4, 51.4);
  some('barrel', [[9.4, 41.2], [10.4, 40.4], [34, 53.6]]);
  some('boxes', [[14.4, 47.4], [44.4, 58.8], [43.2, 58.6]]);
  some('crate', [[16, 42.4], [17.6, 42.8], [10.4, 42]]);
  into('packing');
  grid('boxes', 52, 43, 3, 1.4, 2, 1.15);
  grid('pallet', 66, 36.4, 3, 1.9, 2, 1.9);
  to('workbench', 43.4, 42.6, 's');
  into('production');
  grid('barrel', -57.4, 37, 3, 1.2, 2, 1.2);
  grid('pallet', -50, 37, 2, 1.9, 1, 1.9);
  some('press', [[-30, 11.6]]);
  put('press', -31, 21.6);
  some('tools', [[-33.6, 22], [-28.4, 20.4]]);
  some('stock', [[-30.4, 16], [-33.4, 13.8]]);
  grid('crate', -35.6, 29, 3, 1.5, 2, 1.5);
  grid('barrel', -37.2, 25, 2, 1.2, 2, 1.2);
  some('boxes', [[-29.6, 29.8], [-28.6, 31], [-24, 16.4], [-23, 17.8]]);
  into('canteen');
  set('table', 14, 14.6, 0, [-1, 0.2], [-1.1, 0.9]);
  set('table', 5.4, 34.4, 0, [-1.1, 0.8], [0]);
  set('table', 16.6, 34.6, 0, [-1, 0, 1.1], [-0.8, 0.6]);
  set('table', 27.4, 34.4, 0, [-1, 0.2, 1.1], [-0.8]);
  some('plant', [[2, 21], [34.6, 37], [7.6, 37.2]]);
  into('changing');
  line('locker', 39.4, 20.4, 2, 2.5, 's');
  to('locker', 36.9, 24, 'e');
  some('bench', [[40.4, 23.4], [42, 33.8], [47, 35.4]]);
  line('locker', 42.6, 37, 3, 2.5, 'n');
  some('boxes', [[38.4, 35.6], [52.6, 35.6]]);
  some('vending', [[3.6, 19.8], [6, 17.2]]);
  into('lab');
  put('testbed', 56.6, 1.6);
  some('plant', [[45.6, -6.4], [52, 11.8]]);
  seat('labbench', 47.6, -1.4, 'n', 0.2);
  into('furnaces');
  put('furnace', -78, 1.4);
  put('furnace', -41.4, -12.6);
  grid('bale', -56, -4.4, 4, 2.3, 1, 1.9);
  into('workshop');
  seat('workbench', -13.4, 12.4, 'n', 0);
  put('stamp', -1.6, 4.4);
  grid('crate', -7.6, 10.6, 2, 1.5, 2, 1.5);
  some('tools', [[-10, 7], [-19.4, 10.6], [-13, -14.6]]);
  put('forklift', -14.6, 5.4);
  some('barrel', [[-9.4, -14.8], [-10.6, -15.2], [-0.6, -8.6]]);
  into('control');
  seat('console', 11.4, -18.6, 's', 0.1);
  seat('console', 31, -10.7, 'n', 0.1);
  seat('console', 41.4, -11, 'n', -0.2);
  seat('console', 43.6, -17, 'w', 0.2);
  to('plan', 27, -20.4, 's');
  into('office');
  line('cabinet', 47.6, -14.4, 2, 2.2, 's');
  some('plant', [[43.4, -38], [42, -33], [56.4, -10]]);
  seat('workdesk', 43.4, -29.6, 'e', 0.1);
  to('sofa', 50, -10.6, 'n');
  into('meeting');
  line('chair', 21, -37, 3, 1.2, 'n');
  into('archive');
  row('shelf', -79.6, -29.2, 4, 3.4, 0, 1);
  row('shelf', -54.4, -29.4, 2, 3.4, 0, 1);
  row('shelf', -57.4, -35.6, 2, 3.4, 0, 1);
  put('heap', -49.6, -32.6);
  line('shelf', -40.4, -28.6, 2, 3.4, 's');
  some('heap', [[-33.2, -29], [-22, -28.4]]);
  some('boxes', [[-36.8, -21.4], [-35.4, -24.8], [-28.6, -28], [-20.6, -31]]);

  // What fills the rooms: something along every wall, half walls that make two scenes of one, a group in every
  // middle, and small food from one to the next.
  into('loading');
  // A load has fallen right across the middle, and beyond it the pallets have become a maze.
  some('spill', [[-51.6, 47], [-47, 45.2]]);
  some('crate', [[-49.2, 46.2], [-48.6, 47.8], [-46.4, 47.2]]);
  some('barrel', [[-47.4, 43.2], [-43.2, 46]]);
  row('pallet', -36, 44, 3, 1.75);
  put('pallet', -30.8, 45.7);
  row('pallet', -36.2, 47.4, 3, 1.75);
  some('pallet', [[-24.2, 47.3], [-14, 44.6], [-14.1, 46.4]]);
  some('boxes', [[-33.6, 45.8], [-22.2, 46.8], [-18.2, 48.4], [-33.4, 49]]);
  some('crate', [[-12.4, 41.8], [-11, 42.4], [-22, 49.2]]);
  put('trolley', -10.6, 48.4, 1);
  lean('n', 59.9, -57.4, ['crate', 'crate', 2, 'boxes', 2, 'crate', 9, 'crate', 'crate', 3, 'barrel', 5.2, 'crate', 'barrel', 0.6, 'shelf']);
  lean('e', -57.9, 49.6, ['barrel', 'barrel', 0.8, 'crate', 1.6, 'barrel']);
  lean('w', -20.1, 51, ['shelf', 0.4, 'cabinet', 0.6, 'plant']);
  lean('n', 49.9, -19.4, ['crate', 'barrel', 0.8, 'crate', 1.4, 'locker']);
  lean('n', 48.9, -65.6, ['locker', 0.4, 'crate', 'barrel', 0.8, 'crate']);
  // The box of the guard, in the point of the wing.
  seat('desk', -75.2, 36.4, 's', 0.2);
  some('plant', [[-77.2, 34.4], [-68.4, 45.4]]);
  some('boxes', [[-73.4, 38.6], [-73, 35.6], [-66.4, 46.4]]);
  some('barrel', [[-76.8, 36.6], [-70.4, 43.6], [-69.4, 44.4]]);
  lean('s', 33.3, -37, ['shelf', 0.4, 'cabinet', 'plant', 0.5, 'shelf', 0.2, 'barrel']);

  into('store');
  // The one who counts sits by the slanted wall. A bale has burst in the aisle.
  put('spill', 26.6, 42.6);
  some('crate', [[24.4, 43.4], [14, 49.6], [15.4, 50.4], [8.8, 40.2]]);
  some('barrel', [[13.8, 48.4], [36.2, 42.4], [15, 44.2]]);
  some('boxes', [[16, 48.8], [22, 43.6], [23, 50.4]]);
  some('plant', [[39.2, 45], [45.2, 51.2]]);
  put('papers', 42.8, 50.6);
  lean('n', 51.9, 21.4, ['boxes', 'crate', 1, 'barrel', 9, 'cabinet', 0.4, 'crate', 'crate']);

  into('packing');
  // The pointed corner has been filled with cartons until one had to climb over them.
  some('boxes', [[42.8, 41.8], [46.7, 45.4], [46.2, 47], [48.8, 47.6], [44.8, 42.4], [47.6, 43]]);
  put('stock', 48.6, 41.2);
  put('trolley', 48.8, 45.2);
  wall('z', 61.25, 47, 59.7, [[50.5, 6]], ['wall']);
  some('crate', [[63, 49.6], [64.4, 50.2], [71.4, 43.6], [73, 43.2]]);
  some('boxes', [[62.8, 51.4], [70, 44.2], [66.8, 55.4], [59.6, 57.6]]);
  some('barrel', [[73.4, 41], [48.6, 50.6], [69.6, 53], [59, 49.6]]);
  lean('s', 33.3, 62.4, ['cabinet']);
  lean('w', 74.9, 35, ['cabinet', 0.5, 'plant', 2, 'locker', 0.6, 'crate', 1.4, 'shelf', 0.3, 'barrel']);
  lean('e', 46.1, 53.4, ['shelf', 0.4, 'barrel']);

  into('production');
  // Where the finished ones are looked at: a carpet in the bay by the loading bay.
  rug(-64, 30.6, -57, 35.6);
  seat('workbench', -62, 33.4, 's', 0.2);
  seat('workbench', -58.6, 32.4, 'n', -0.2);
  some('crate', [[-64.6, 32.6], [-60.4, 30.6], [-60, 35], [-66, 33.6]]);
  put('spill', -57.2, 35);
  some('barrel', [[-64, 36], [-54.4, 33.6]]);
  lean('s', -1.7, -61.6, ['locker', 'locker', 0.5, 'cabinet', 'plant']);
  lean('s', -1.7, -46, ['vending', 'coffee', 0.8, 'shelf', 0.4, 'plant']);
  some('boxes', [[-60.4, 1.8], [-58, 2.4], [-62.6, 3], [-65.4, 3.6]]);
  some('crate', [[-56.8, 3.6], [-59, 4.6], [-23, 13.2]]);
  seat('console', -40, 5.4, 's', 0.3);
  some('tools', [[-37.2, 6.8], [-41.8, 7.6], [-42, 13.6], [-29, 9.6]]);
  put('stock', -40.4, 9.8);
  put('stock', -40.8, 12.6);
  some('barrel', [[-38.4, 3.4], [-39, 14.6], [-28, 28.8]]);
  put('trolley', -41.2, 16.4);
  lean('e', -69.9, 7.6, ['locker', 'locker', 0.5, 'vending', 0.8, 'plant', 0.6, 'shelf', 0.3, 'barrel', 'crate', 1.6, 'cabinet', 0.8, 'crate', 'crate', 0.6, 'shelf', 0.3, 'barrel']);
  some('crate', [[-67.4, 13.4], [-67, 18.4], [-68, 25.6]]);
  some('tools', [[-67.6, 9.4], [-67.4, 23.4]]);
  lean('w', -25.4, 21.4, ['locker']);
  put('papers', -29.6, 6.8);

  into('furnaces');
  // The corner to cool down in: a carpet, a bench, a fan and water.
  rug(-45, -8, -37.4, -3.4);
  to('sofa', -41.4, -4.6, 'n');
  put('fan', -38, -4.6);
  some('barrel', [[-39.2, -7.2], [-37.6, -5.6]]);
  // What fell off the last cart between the two that burn, and the rack for the long tongs.
  put('spill', -71, -0.6);
  some('crate', [[-68.8, -1], [-74, 2.2], [-78.6, -4], [-77.6, 0.6], [-79.4, -18.2]]);
  some('barrel', [[-70.8, 1.6], [-74, 3.6], [-72.2, 4], [-78.4, -19.4]]);
  some('boxes', [[-72.4, -24.2], [-80.6, -15.6], [-65.4, -13.6]]);
  put('crate', -47.4, -13.6);
  lean('s', -25.9, -56.8, ['locker', 'locker', 0.6, 'vending', 0.4, 'plant', 0.8, 'locker']);
  lean('s', -25.9, -73.4, ['shelf', 0.3, 'barrel']);
  put('trolley', -66.6, -2.6);
  put('bale', -76, -3.8);
  some('stock', [[-42.6, -20], [-44.6, -21.6]]);
  seat('workbench', -41.4, -17, 'n', 0.2);
  put('tools', -39.4, -19);
  some('barrel', [[-46.4, -23.4], [-45.2, -24], [-61.4, -13.4]]);
  some('crate', [[-60.4, -23.6], [-61.8, -22.4], [-63, -24.6], [-37, -14.6], [-50.4, -13], [-77.4, -13]]);
  some('boxes', [[-64.6, -3.8], [-50, -4.6]]);

  into('workshop');
  // A second machine that nobody has put together again, and the wall of tools beside it.
  put('wreck', -20.4, 5);
  some('tools', [[-24.4, 5.6], [-20.6, 8.2], [-16.6, 3.6], [-23.8, 7.6], [-18.6, 1.8]]);
  put('chair', -16.4, 6.6);
  some('barrel', [[-20.6, 10.4], [-15.6, 13.6], [-26.2, 4.2]]);
  some('crate', [[-18.4, 9.4], [-22, -20.4], [-16.6, -20.6]]);
  put('stock', -19.6, -18.8);
  put('rack', -17.2, -17);
  some('boxes', [[-21.4, -17.6], [-18.6, -20.4], [-26, 1.4]]);
  put('trolley', -5.6, 6.6);
  some('tools', [[-3.6, 6.6], [-6.6, 8.6]]);
  some('crate', [[-3.2, 8], [-7.8, 5.8], [-30.6, 0], [0, -4.4]]);
  lean('e', -35.7, -5.6, ['locker']);
  lean('w', 2.7, 2.2, ['cabinet']);
  rug(-24.4, 1.8, -16.4, 8);
  some('crate', [[-6.4, -9.6], [-2.6, -12], [-13.4, -10.6]]);
  some('tools', [[-4.2, -8.2], [-14.8, -11.8]]);

  into('painting');
  some('barrel', [[27.8, 0.8], [37.4, 4.4], [48.4, 11.4]]);
  some('crate', [[28, 12], [28.4, -1.4], [37.6, 2]]);
  some('boxes', [[28.2, 9.4], [31, 16.6], [46.4, 13.6]]);
  put('tools', 38.4, 5.6);
  lean('n', 17.45, 42.6, ['cabinet']);

  into('lab');
  // Rows of small holes in the one small room, and more of everything around the great one in the hall.
  some('rig', [[73.4, -3.2], [78.6, -3.2], [73.4, -5.5], [76, -5.5], [78.6, -5.5], [73.4, -0.9], [76, -0.9]]);
  rug(72, -7, 80, 0.4);
  lean('s', -7.7, 46.6, ['cabinet', 'cabinet', 0.4, 'plant', 0.3, 'shelf']);
  seat('labbench', 63, -4, 'n', 0.3);
  seat('labbench', 63, -2.7, 's', -0.2);
  some('papers', [[65, 0.6], [70.4, 7.4]]);
  put('rig', 54, 9);
  put('corkcase', 63.4, 1.6);
  some('crate', [[51.4, 1.6], [62.4, 10.6]]);
  some('barrel', [[64.6, -9.4], [63.4, -10.4]]);
  lean('n', 11.45, 57.6, ['cabinet', 0.4, 'locker']);
  lean('n', 11.45, 72, ['cabinet', 0.6, 'cabinet', 0.3, 'boxes']);
  lean('w', 68.6, -11.4, ['cabinet']);
  some('plant', [[61.4, 12.2], [68, 11.8], [49, -5.2]]);

  into('canteen');
  // Two long tables pushed together for a birthday, a low wall before them, and all the chairs nobody needed.
  wall('x', 21.2, 5.8, 20.4, [[13, 6]], ['wall']);
  rug(10, 24.6, 21, 31.4);
  set('table', 13.6, 28, 0, [-1.2, -0.3, 0.9], [-1, 0.2, 1.2]);
  set('table', 17.3, 28, 0, [-1, 0.4, 1.2], [-1.2, -0.1]);
  put('cake', 15.4, 25);
  grid('chair', 21.4, 16, 3, 0.8, 3, 0.8);
  put('chair', 20, 18.4);
  put('trolley', 18.6, 24);
  some('papers', [[19.4, 25.6], [21.4, 32.8], [2.6, 31.4]]);
  some('crate', [[12.8, 18.8], [35.2, 26.2], [12, 34.4]]);
  put('barrel', 7.4, 13.8);
  some('boxes', [[10.4, 11.4], [16.6, 17.6], [3, 18.8]]);
  lean('n', 37.45, 9.6, ['cabinet', 0.3, 'vending']);
  lean('n', 37.45, 27, ['coffee']);
  lean('e', -0.7, 31, ['plant']);
  put('plant', 20.6, 11.2);

  into('changing');
  // Rows of lockers with benches between them, a place to wash in the middle, and slippers on the way to the showers.
  for (const [x, zs] of [[55.2, [24.3, 29.3]], [62.6, [24.7, 29.7]], [42.4, [25.4, 27.9, 30.4]]] as const) {
    for (const z of zs) {
      to('locker', x, z, 'e');
      to('locker', x - 0.9, z, 'w');
    }
  }
  some('bench', [[39.6, 31.8]]);
  put('bench', 39.4, 26.4, 1);
  put('bench', 65, 30, 1);
  rug(57.6, 19.6, 65.2, 23.4);
  for (const x of [60, 62.5]) {
    to('basin', x, 21, 'n');
    to('basin', x, 21.96, 's');
  }
  some('slippers', [[67, 23.4], [66.6, 18.2]]);
  some('boxes', [[58, 22.8], [49.4, 22.6], [41.4, 33], [64.8, 20]]);
  some('papers', [[46.2, 22.4], [38.6, 29.6], [54.8, 22]]);
  some('plant', [[45.4, 19.4], [68, 31.2], [37.2, 21.6]]);
  some('crate', [[44, 23.2], [47.2, 32.2], [52, 32.4]]);
  lean('e', 36.3, 32.8, ['locker', 'plant']);
  // A row of lockers before the showers, with a bench on either side.
  for (const z of [24.4, 26.85]) {
    to('locker', 71.4, z, 'e');
    to('locker', 70.5, z, 'w');
  }
  put('bench', 73, 25.4, 1);
  put('bench', 68.8, 27, 1);
  some('boxes', [[78, 18.4], [79.8, 25.4], [81.4, 22.4]]);
  some('papers', [[80, 17], [55.4, 20], [75.2, 30.6]]);
  put('plant', 82.2, 24.2);
  lean('e', 44.1, 20.4, ['vending', 'vending']);

  into('control');
  // A second row faces the great table, and along the slants stand the machines that hum.
  seat('console', 32.4, -19.2, 'w', 0.2);
  seat('console', 15.6, -22.6, 's', 0.2);
  lean('n', -9.6, 28.4, ['cabinet', 'plant', 4, 'cabinet']);
  some('cabinet', [[21.4, -28.4], [23.6, -28.4], [29, -28.4], [31.2, -28.4]]);
  put('plant', 26.2, -28.2);
  some('lamp', [[29.6, -20.6], [24, -20.6], [44.6, -14.2]]);
  some('papers', [[29.8, -25.4], [35.6, -14.4]]);
  some('boxes', [[13.4, -16], [18.8, -15]]);
  some('plant', [[10.2, -21.2], [19, -30.2]]);
  put('mugs', 21, -18);
  some('crate', [[26.2, -24.2], [12, -21.8], [40.4, -24.4]]);

  into('office');
  // Four desks pushed together across the passage with the cake that is always left over, and sofas further on.
  seat('workdesk', 49.6, -47.1, 'n', 0.2);
  seat('workdesk', 51.7, -47.1, 'n', -0.2);
  seat('workdesk', 49.6, -45.8, 's', 0);
  seat('workdesk', 51.7, -45.8, 's', 0.3);
  put('cake', 47.4, -46.4);
  to('sofa', 74.6, -47.9, 's');
  to('sofa', 77.8, -46, 'w');
  put('mugs', 74.8, -45.6);
  to('cabinet', 60, -49.9, 's');
  to('copier', 66, -49.8, 's');
  some('plant', [[62.2, -50], [72.6, -49.8], [42, -42], [41, -40.6], [59.2, -45]]);
  some('papers', [[60.8, -47.6], [66.2, -45]]);
  some('boxes', [[63, -44], [69.8, -47.6]]);
  // The long passage has become a store: cupboards on one side, whatever waits to be thrown away on the other.
  lean('e', 60.95, -40.8, ['cabinet', 0.3, 'plant']);
  lean('w', 68.25, -39, ['vending']);
  lean('e', 60.95, -30.8, ['cabinet', 'cabinet']);
  some('boxes', [[65.4, -20], [63.4, -15]]);
  to('sofa', 66.6, -15.6, 'w');
  some('papers', [[65, -26.4], [64.2, -13.4]]);
  put('heap', 64, -40);
  lean('w', 69.9, -26.4, ['cabinet', 0.4, 'plant', 0.6, 'locker', 1, 'vending', 2, 'cabinet', 0.4, 'boxes']);
  // Three copiers behind the post, and what came out of them before somebody pulled the plug.
  lean('n', -27.1, 70, ['copier', 0.3, 'copier', 0.8, 'copier', 2, 'cabinet', 'plant']);
  some('heap', [[72, -30.2], [81.4, -32.4]]);
  some('papers', [[75.6, -29.8], [78, -29.4], [70.4, -32.6], [80.4, -30]]);
  // The post.
  rug(72.4, -37.8, 78.6, -33.6);
  some('boxes', [[74.4, -32], [71.6, -35.4]]);
  put('heap', 79, -31.6);
  // The desks for many.
  rug(50.8, -21, 57.4, -15.8);
  some('papers', [[52.6, -23.2], [50.6, -16.4], [46.8, -19.8]]);
  some('boxes', [[47.2, -17.4], [59.4, -21]]);
  some('plant', [[52.8, -26], [47, -11]]);
  // The four of glass.
  some('cabinet', [[57.6, -59.2]]);
  some('papers', [[50.6, -52.2], [69, -44.4], [46.2, -53]]);
  put('boxes', 51.6, -51.2);
  some('boxes', [[58, -53.6], [82, -52.6]]);
  some('chair', [[57.6, -55.4], [67, -53]]);
  put('trophy', 80.2, -59.2);
  put('sofa', 59.8, -56.8, 1);
  // Beside the sofas.
  some('papers', [[42.4, -36.6], [57.6, -36]]);
  some('boxes', [[41.4, -34.4], [44.6, -31.8]]);
  to('cabinet', 48.4, -29.4, 'n');

  into('meeting');
  // Before the long table a round of sofas for those who came too early.
  rug(20.6, -47, 30.4, -43.4);
  to('sofa', 22.2, -46.2, 'e');
  to('sofa', 25.6, -46.6, 's');
  put('mugs', 25.4, -44.4);
  to('sofa', 28.6, -45.4, 'w');
  lean('s', -51.9, 21.2, ['cabinet', 'cabinet', 0.4, 'plant', 1, 'coffee', 1.4, 'plan', 0.8, 'plan', 1.2, 'cabinet', 0.4, 'plant']);
  some('papers', [[30.4, -48.6], [29, -37], [24.6, -49]]);
  some('boxes', [[42.4, -47.6], [21, -34]]);
  // Where the plans are shown.
  to('plan', 24, -40, 's');
  some('chair', [[25, -38], [23.6, -37.8]]);
  to('coffee', 32, -32.8, 'n');
  some('crate', [[29.6, -35], [32.4, -36.4]]);
  put('cabinet', 19.6, -40.6);

  into('archive');
  // Another half wall, and between the two a landslide.
  wall('z', -64.2, -43, -30, [[-33.6, 7]], ['wall']);
  rug(-32, -38, -22, -30);
  set('table', -27.4, -34, 0, [-1.1, 0, 1.2], [-0.9, 0.7]);
  some('lamp', [[-31, -35], [-23.8, -32.4]]);
  some('heap', [[-61.6, -30.6], [-59, -29], [-66.8, -31], [-61.4, -41.6], [-68, -41.4], [-24.4, -37], [-40.8, -33.4]]);
  put('spill', -56.4, -38.6);
  some('papers', [[-58.6, -31.4], [-61.6, -33.6], [-66.6, -28.4], [-65.6, -34.2], [-28.6, -31.6], [-45, -29.4], [-25.8, -27.2]]);
  some('boxes', [[-65.6, -39.4], [-60, -34.8], [-59, -42.6], [-29.6, -36.8], [-31.4, -27.4], [-38.4, -25], [-44.6, -39.2]]);
  // Around the shaft one leans what is still to be sorted.
  lean('n', -35.1, -53.6, ['cabinet', 0.4, 'bench', 0.5, 'plant']);
  lean('w', -57.1, -31.6, ['cabinet', 0.3, 'boxes']);
  lean('e', -45.9, -34.4, ['shelf', 0.3, 'boxes', 0.4, 'plant']);
  lean('e', -75.9, -45.4, ['cabinet', 'cabinet', 0.5, 'plant', 1, 'shelf', 0.3, 'boxes']);
  lean('s', -57.9, -47.4, ['cabinet', 'cabinet', 0.4, 'pigeon', 0.3, 'plant', 0.4, 'cabinet']);
  lean('s', -49.9, -32.6, ['cabinet', 0.3, 'shelf', 0.8, 'cabinet', 0.4, 'plant']);
  some('papers', [[-73.6, -31.2], [-24.6, -46.2], [-68.2, -54.6], [-73.2, -48.6], [-70.8, -33.6], [-26, -43.4]]);
  some('boxes', [[-70.8, -51.4], [-39.2, -38.4]]);
  put('trolley', -67.4, -50.6);
  put('trolley', -41.6, -45);
  put('shelf', -27.2, -29.6, 1);
  lean('w', -18.4, -39.6, ['cabinet', 0.4, 'boxes']);
  lean('w', -18.4, -29.2, ['cabinet', 'plant']);
  put('trolley', -53.6, -42.6);

  into('anteroom');
  some('papers', [[2.4, -27.2], [-3.8, -24.4], [-4.4, -33.4]]);
  some('boxes', [[8.6, -23.6], [3.6, -32.6]]);
  put('plant', -17.2, -30.8);
  put('chair', -14.8, -33.4);
  to('desk', 10.2, -38, 's');
  into('boss');
  for (const s of [-1, 1]) {
    put('trophy', s * 8.4, -43.2);
    put('plant', s * 17.2, -43);
    put('lamp', s * 12.8, -57.4);
    put('chair', s * 13.4, -44.2);
    put('papers', s * 2.6, -48.8);
  }
  put('mugs', -7, -54);
  some('papers', [[5.8, -53], [-13.4, -46.6]]);

  into('way');
  some('crate', [[-20.4, 25.4], [-9.4, 16.6], [1.4, 8.6], [-1.4, 34.8]]);
  some('boxes', [[-20.6, 28.8], [4.4, 7.4], [18.4, -12.4], [24.8, -1.6]]);
  some('barrel', [[-22.4, 26.8], [-3.6, 20.4], [24, 0.8], [12.4, -11.6]]);
  some('papers', [[-16.6, 35.6], [7.6, -4.6]]);

  return {
    w: W,
    d: D,
    start,
    door,
    vault: VAULT,
    shell: SHELL,
    things,
    areas: AREAS,
    rugs,
    way: PATH,
    posts: POSTS,
  };
}

export const FOUNDRY: Interior = { id: 'foundry', layout: 3, floors: [foundry()], crews: CORKWORKERS };

export const INTERIORS: Partial<Record<ArchKey, Interior>> = { corkworks: FOUNDRY };
