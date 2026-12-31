/**
 * What stands inside a building. Written by hand and the same in every one of its kind, so that one bit a thing is
 * enough to remember what has gone. Metres, x to the right and z towards the camera, the middle of the hall at 0, 0.
 */
import type { ArchKey } from '../archetypes';
import { THINGS } from './numbers';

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
}

/** The parts of a building. Each has its own floor, walls and things. */
export type AreaId =
  | 'loading' | 'store' | 'packing' | 'production' | 'furnaces' | 'workshop' | 'painting' | 'lab'
  | 'canteen' | 'changing' | 'control' | 'office' | 'meeting' | 'archive' | 'anteroom' | 'boss';

export interface Area extends Rect {
  id: AreaId;
}

export interface Floor {
  w: number;
  d: number;
  start: Spot;
  /** A gap in the wall at the camera's side: its middle and half its width. */
  door: (Spot & { half: number }) | null;
  /** A room of glass that stays shut until enough of the hall is gone. */
  vault: Rect | null;
  things: readonly Thing[];
  /** For the picture and the tests: where each area is. */
  areas?: readonly Area[];
  /** Carpets and marked places. Painted on the floor. */
  rugs?: readonly Rect[];
  /** The main way, from the door to the far end. Painted on the floor. */
  way?: Rect;
  /** Places kept free for further sprayers. */
  posts?: readonly Spot[];
}

/** Things are numbered through all floors. A new `layout` number forgets what had gone, but not that it was weakened. */
export interface Interior {
  id: 'foundry';
  layout: number;
  floors: readonly Floor[];
}

/** The pieces of partitions, and those of them that are as high as a room. */
export const WALLS: ReadonlySet<ThingKind> = new Set<ThingKind>(['wall', 'stub', 'pane', 'backwall', 'gallery', 'shelfwall', 'toolwall']);
export const HIGH: ReadonlySet<ThingKind> = new Set<ThingKind>(['backwall', 'gallery', 'shelfwall', 'toolwall']);

const W = 166;
const D = 120;
/** Metres kept free behind a high wall, or it would hide what stands there. */
const SHADOW = 1.2;

const area = (id: AreaId, x0: number, z0: number, x1: number, z1: number): Area => ({ id, x0, z0, x1, z1 });

/** From the door at z = 60 to the boss at z = -60. The main way is in the middle, the areas lie on both sides. */
const AREAS: readonly Area[] = [
  area('loading', -83, 32, -5, 60),
  area('store', 5, 32, 44, 60),
  area('packing', 44, 32, 83, 60),
  area('production', -83, -6, -5, 32),
  area('canteen', 5, 12, 44, 32),
  area('changing', 44, 12, 83, 32),
  area('painting', 5, -10, 44, 12),
  area('lab', 44, -10, 83, 12),
  area('furnaces', -83, -30, -44, -6),
  area('workshop', -44, -30, -5, -6),
  area('control', 5, -30, 44, -10),
  area('office', 44, -60, 83, -10),
  area('meeting', 18, -60, 44, -30),
  area('archive', -83, -60, -18, -30),
  area('anteroom', -18, -42, 18, -30),
  area('boss', -18, -60, 18, -42),
];

/** Kept free of everything, for the sprayers to come. */
const POSTS: readonly Spot[] = [
  { x: -40, z: 13 },
  { x: -62, z: -18 },
  { x: 24, z: 46 },
  { x: 62, z: -35 },
  { x: -40, z: 46 },
];

const VAULT: Rect = { x0: -18, z0: -60, x1: 18, z1: -42 };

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
/** An opening of a partition: its middle and its width. */
type Gap = readonly [number, number];

function foundry(): Floor {
  const things: Thing[] = [];
  const rugs: Rect[] = [];
  const start: Spot = { x: 0, z: 50 };
  const door = { x: 0, z: D / 2, half: 4 };
  const half = (kind: ThingKind, turn: number): [number, number] => {
    const { a, b } = THINGS[kind];
    return turn ? [b, a] : [a, b];
  };
  /** Puts a thing down where there is room for it, and nowhere else. So what is put first has its place. */
  const put = (kind: ThingKind, x: number, z: number, turn: 0 | 1 = 0, yaw = 0): void => {
    const [a, b] = half(kind, turn);
    if (Math.abs(x) + a > W / 2 - 0.1 || Math.abs(z) + b > D / 2 - 0.1) return;
    const near = (p: Spot, r: number): boolean => Math.hypot(Math.max(0, Math.abs(p.x - x) - a), Math.max(0, Math.abs(p.z - z) - b)) < r;
    if (near(start, 2.4) || near(door, 3.2)) return;
    // The middle of the main way stays clear up to the office of the boss: only a sprayer may stand in it.
    if (kind !== 'sprayer' && z + b > VAULT.z1 && Math.abs(x) - a < 3.05) return;
    if (kind !== 'sprayer' && POSTS.some((p) => near(p, 1.5))) return;
    const built = kind === 'jamb' || WALLS.has(kind);
    for (const t of things) {
      const [c, d] = half(t.kind, t.turn);
      const behind = HIGH.has(t.kind) && !built ? SHADOW : 0;
      if (Math.abs(x - t.x) < a + c + 0.03 && z - t.z < b + d + 0.03 && t.z - z < b + d + 0.03 + behind) return;
    }
    // By its place, so that it is the same every time.
    const off = LOOSE.has(kind) ? (((Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 43758.5453) % 1) - 0.5) * 0.44 : 0;
    things.push(yaw + off ? { kind, x, z, turn, yaw: yaw + off } : { kind, x, z, turn });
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
  const rug = (x0: number, z0: number, x1: number, z1: number): void => void rugs.push({ x0, z0, x1, z1 });
  /** A place to work at: whatever it is, with a chair before it that was not pushed back quite straight. */
  const seat = (kind: ThingKind, x: number, z: number, face: Face, aside = 0): void => {
    to(kind, x, z, face);
    const { dx, dz, turn } = FACES[face];
    const far = THINGS[kind].b + 0.5;
    const back = ({ s: 'n', n: 's', e: 'w', w: 'e' } as const)[face];
    to('chair', x + dx * far + (turn ? 0 : aside), z + dz * far + (turn ? aside : 0), back);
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

  // The partitions between the areas, first of all. The openings lie on straight lines from the main way through
  // the rooms to the outer wall, so that one sees from one room into the next.
  const DOOR = 6.4;
  const LINED: readonly ThingKind[] = ['backwall', 'gallery', 'backwall', 'shelfwall'];
  for (const s of [-1, 1]) {
    wall('z', s * 5.2, -29.7, 59.8, [[47, DOOR], [22, DOOR], [1, DOOR], [-18.5, 5.8]], ['wall', 'wall', 'pane'], true);
    wall('z', s * 18.4, -59.8, -30.35, [[-33.6, 6]], ['wall'], true);
  }
  for (const z of [32, 12, -10]) wall('x', z, 5.55, 82.8, [[24, DOOR], [64, DOOR]], LINED, true);
  wall('x', -30, 5.55, 43.6, [[24, DOOR]], LINED, true);
  wall('x', 32, -82.8, -5.55, [[-64, DOOR], [-24, DOOR]], LINED, true);
  wall('x', -6, -82.8, -5.55, [[-64, DOOR], [-24, DOOR]], LINED, true);
  wall('x', -30, -82.8, -5.55, [[-64, DOOR], [-24, DOOR]], ['toolwall', 'backwall', 'gallery', 'toolwall'], true);
  wall('z', 44, 32.35, 59.8, [[47, DOOR]], ['wall'], true);
  wall('z', 44, 12.35, 31.65, [[22, 5.7]], ['wall'], true);
  wall('z', 44, -9.65, 11.65, [[1, DOOR]], ['pane', 'wall'], true);
  wall('z', 44, -59.8, -10.35, [[-45.5, DOOR], [-18.5, DOOR]], ['wall', 'wall', 'pane'], true);
  wall('z', -44, -29.65, -6.35, [[-18.5, DOOR]], ['wall'], true);

  // The one sprayer of this trial: on the way, before the anteroom.
  put('sprayer', 0, -25);

  // 1 the loading bay: trucks at their ramp with what goes into them, one ramp empty but for what fell there, stacks
  // behind and the box of whoever keeps the lists.
  wall('x', 41.5, -82.8, -72.3, [[-74.6, 4.6]], ['pane']);
  wall('z', -72, 32.35, 41.2, [], ['wall']);
  seat('desk', -78.5, 37, 's', 0.3);
  to('pigeon', -78.6, 33, 's');
  to('coffee', -74.4, 33.1, 's');
  to('cabinet', -82.3, 38.6, 'e');
  some('plant', [[-82, 34], [-73, 39.6]]);
  for (const [x, n] of [[-77, 2], [-68, 1], [-58.5, 2], [-37, 1], [-28, 2], [-18.5, 2]] as const) {
    put('truck', x, 53);
    rug(x - 2.1, 48.4, x + 2.1, 57.4);
    grid('pallet', x - 0.9, 44.2, n, 1.9, 2, 2);
  }
  rug(-49.8, 48.4, -45.6, 57.4);
  some('spill', [[-48, 51], [-46.4, 54.4], [-49.5, 55.6]]);
  some('pallet', [[-45, 48.9], [-43.8, 52.2]]);
  put('trolley', -51.5, 50.2);
  put('forklift', -43.2, 56.6);
  for (const [x, z] of [[-72.6, 50.5], [-63.6, 52.4], [-54, 54], [-32.6, 51], [-23.2, 53.2]] as const) grid('crate', x, z, 2, 1.45, 3, 1.5);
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
  grid('crate', 20, 50.2, 3, 1.5, 3, 1.5);
  grid('crate', 33, 56.8, 4, 1.5, 2, 1.5);
  grid('crate', 7.2, 34, 2, 1.5, 1, 1);
  grid('crate', 11.8, 33.8, 3, 1.5, 1, 1.5);
  put('forklift', 26.2, 50.6);
  put('trolley', 41.4, 56);
  put('corkcase', 42, 40.4);
  some('barrel', [[20, 39.6], [21.2, 40.3], [6.8, 40.4], [42.9, 34.2]]);

  // 3 packing: two belts that end at the tables, one of them open where a piece is missing, and pallets ready to go.
  row('belt', 49, 38.6, 6, 3.2);
  row('belt', 49, 42, 3, 3.2);
  row('belt', 62, 42, 2, 3.2);
  put('tools', 59.2, 41.6);
  put('belt', 59.6, 44, 1);
  grid('pallet', 73.4, 36.2, 4, 2.1, 2, 2.2);
  grid('pallet', 75.5, 41.8, 3, 2.1, 2, 2.2);
  grid('pallet', 79.6, 50, 2, 2.1, 4, 2.2);
  some('pallet', [[72.6, 47.6], [70.4, 45.8]]);
  for (const [x, z, f] of [[49, 51.6, 's'], [53, 51.2, 's'], [57.6, 51.8, 's'], [64, 52.6, 'e'], [68, 49.6, 'w'], [68.4, 53.8, 'w']] as const) seat('workbench', x, z, f, 0.2);
  for (const [x, z, n, m] of [[47, 34.6, 3, 2], [54.4, 34.4, 3, 1], [70, 34.6, 1, 2], [46.6, 56, 2, 3], [52, 56.4, 4, 2], [61, 57, 3, 2], [73, 55, 3, 3]] as const) grid('boxes', x, z, n, 1.4, m, 1.15);
  put('stock', 58.6, 36.3);
  put('stock', 50.4, 45);
  put('stock', 54.4, 45.3);
  some('trolley', [[63.6, 46], [71.4, 51.6]]);
  put('mugs', 60.8, 53.6);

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
  grid('crate', -47.8, 15.4, 2, 1.5, 3, 1.5);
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

  // 7 painting and stamping: boards that dry, the colours in a store of their own, and the stamps behind a wall.
  wall('z', 29, -9.65, 10.4, [[1, DOOR]], ['wall', 'pane']);
  wall('x', 4.4, 5.55, 20, [[18, 4]], ['wall']);
  grid('stock', 8.6, -8.4, 3, 3.9, 1, 1);
  grid('stock', 7.6, -5.8, 2, 3.9, 2, 2.4);
  put('stock', 17.6, -4.4, 1);
  put('stock', 19.6, -4.8, 1);
  seat('workbench', 12.8, 2.6, 'n', 0.3);
  put('fan', 27, -7.8);
  grid('barrel', 7, 6.2, 3, 1.25, 3, 1.25);
  grid('barrel', 12.2, 6.6, 3, 1.25, 2, 1.25);
  some('barrel', [[13, 9.8], [17.4, 9.6], [18.4, 8.4], [21.4, 6.4]]);
  some('tools', [[15.4, 9.6], [22.6, 9.8]]);
  for (const [x, z, f] of [[33.4, -6.4, 's'], [40, -5.6, 's'], [33.8, 7.6, 'n'], [39.8, 6.6, 'w']] as const) {
    seat('stamp', x, z, f, 0.2);
    rug(x - 2.6, z - 2.6, x + 2.6, z + 2.6);
  }
  grid('crate', 36.4, -8.6, 2, 1.3, 2, 1.4);
  grid('crate', 42.6, -8.6, 1, 1.3, 2, 1.5);
  grid('boxes', 36.4, 8.4, 1, 1.4, 2, 1.1);
  some('boxes', [[31, -2], [42.6, 9.8], [30.4, 10]]);
  put('trolley', 24.6, 9.2);
  put('stock', 24.2, -4.2);
  put('stock', 22.6, 3.4);
  some('barrel', [[26.4, 2.4], [27.3, 3.6], [18.6, 1.6]]);
  some('tools', [[25.2, 4.6], [34.4, 2.6]]);
  seat('workbench', 37.6, 0.8, 's', -0.3);
  some('crate', [[8.4, 0.4], [7, -0.6]]);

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
  put('helmet', 60, 2.4);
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

  // 10 the changing room: lockers along the walls, benches between them, showers behind a wall and a room to dry in.
  wall('z', 69, 12.35, 20.7, [], ['wall']);
  wall('x', 21.2, 68.7, 82.8, [[71.6, 5]], ['wall']);
  wall('z', 69, 21.55, 30.4, [[24.2, 4.6]], ['wall']);
  rug(69.6, 12.4, 82.8, 20.6);
  line('shower', 71, 13.4, 3, 2.1, 's');
  to('shower', 80.6, 13.4, 's');
  to('basin', 82.3, 17.2, 'w');
  to('basin', 78, 20.3, 'n');
  put('bench', 74.6, 17.2);
  put('bucket', 78, 16.8);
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

  // 12 the offices. Four of glass with one desk each at the far wall, and along a passage a corner with sofas, the post
  // room, a room for many and the one with the copiers.
  wall('x', -50.8, 44.35, 82.8, [[51.4, 4.8], [61, 4.8], [70.6, 4.8], [80.2, 4.8]], ['pane']);
  for (const x of [54.2, 63.8, 73.4]) wall('z', x, -59.6, -51.15, [], ['pane', 'wall']);
  wall('x', -41.5, 44.35, 60.2, [], ['gallery', 'backwall', 'shelfwall']);
  wall('x', -41.5, 67.8, 82.8, [], ['shelfwall', 'backwall', 'gallery']);
  for (const x of [60, 68]) wall('z', x, -41.15, -11.6, [[-34.6, 5], [-18.5, DOOR]], ['wall', 'pane']);
  wall('x', -27, 44.35, 59.65, [], ['shelfwall', 'gallery', 'backwall']);
  wall('x', -27, 68.35, 82.8, [], ['backwall', 'shelfwall', 'gallery']);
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
  put('mugs', 53.6, -14);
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

  // 13 the meeting room with one long table, and before it the room where plans are shown to those who have to wait.
  wall('x', -41, 18.75, 43.6, [[24, DOOR]], ['gallery', 'backwall', 'gallery']);
  rug(25, -55.4, 38.6, -46.4);
  set('meeting', 31.8, -51, 0, [-2.4, -0.8, 0.9, 2.4], [-2.3, -0.7, 0.8]);
  to('chair', 27.8, -51, 'e');
  to('chair', 35.8, -50.8, 'w');
  put('chair', 34.6, -47.4);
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
  put('corkcase', -13.5, -58);
  put('slippers', 4.6, -56.4);
  put('cake', 13.4, -49);

  // Along the way, at its two edges: a few things set down together, with room between.
  const passing: readonly (readonly ThingKind[])[] = [['pallet', 'crate', 'boxes'], ['bench', 'plant'],['barrel', 'barrel', 'crate'], ['plant', 'papers', 'lamp']];
  for (let k = 0, z = 57; z > -28; k++, z -= 8.2) {
    for (const [side, shift] of [[-1, 0], [1, 2]] as const) {
      const group = passing[(k + shift) % passing.length]!;
      let at = z - (side > 0 ? 3 : 0);
      for (const kind of group) {
        const turn = kind === 'bench' ? 1 : 0;
        const [, b] = half(kind, turn);
        put(kind, side * 4.05, at - b, turn);
        at -= 2 * b + 0.2;
      }
    }
  }

  return {
    w: W,
    d: D,
    start,
    door,
    vault: VAULT,
    things,
    areas: AREAS,
    rugs,
    way: { x0: -5, z0: VAULT.z1, x1: 5, z1: D / 2 },
    posts: POSTS,
  };
}

export const FOUNDRY: Interior = { id: 'foundry', layout: 3, floors: [foundry()] };

export const INTERIORS: Partial<Record<ArchKey, Interior>> = { corkworks: FOUNDRY };
