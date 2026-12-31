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

/** `turn` 1: a quarter turn, `a` and `b` change places. */
export interface Thing {
  kind: ThingKind;
  x: number;
  z: number;
  turn: 0 | 1;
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
  const put = (kind: ThingKind, x: number, z: number, turn: 0 | 1 = 0): void => {
    const [a, b] = half(kind, turn);
    if (Math.abs(x) + a > W / 2 - 0.1 || Math.abs(z) + b > D / 2 - 0.1) return;
    const near = (p: Spot, r: number): boolean => Math.hypot(Math.max(0, Math.abs(p.x - x) - a), Math.max(0, Math.abs(p.z - z) - b)) < r;
    if (near(start, 2.4) || near(door, 3.2)) return;
    // The middle of the main way stays clear up to the office of the boss: only a sprayer may stand in it.
    if (kind !== 'sprayer' && z + b > VAULT.z1 && Math.abs(x) - a < 3.05) return;
    if (kind !== 'sprayer' && POSTS.some((p) => near(p, 1.5))) return;
    for (const t of things) {
      const [c, d] = half(t.kind, t.turn);
      const behind = t.kind === 'backwall' && kind !== 'jamb' && kind !== 'backwall' ? SHADOW : 0;
      if (Math.abs(x - t.x) < a + c + 0.05 && z - t.z < b + d + 0.05 && t.z - z < b + d + 0.05 + behind) return;
    }
    things.push({ kind, x, z, turn });
  };
  /** `n` of a kind from x, z on, `dx` and `dz` apart. */
  const row = (kind: ThingKind, x: number, z: number, n: number, dx: number, dz = 0, turn: 0 | 1 = 0): void => {
    for (let k = 0; k < n; k++) put(kind, x + k * dx, z + k * dz, turn);
  };
  const grid = (kind: ThingKind, x: number, z: number, nx: number, dx: number, nz: number, dz: number, turn: 0 | 1 = 0): void => {
    for (let j = 0; j < nz; j++) row(kind, x, z + j * dz, nx, dx, 0, turn);
  };
  /** Things that stand once each: kind, x, z. */
  const each = (list: readonly (readonly [ThingKind, number, number])[]): void => {
    for (const [kind, x, z] of list) put(kind, x, z);
  };
  const rug = (x0: number, z0: number, x1: number, z1: number): void => void rugs.push({ x0, z0, x1, z1 });
  /** A table with `n` chairs on either long side. */
  const set = (kind: 'table' | 'meeting', x: number, z: number, n: number, dx: number, dz: number): void => {
    put(kind, x, z);
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) put('chair', x + (k - (n - 1) / 2) * dx, z + s * dz);
  };

  /** A partition from one end to the other in pieces of four metres, with a post at both ends of it. */
  const partX = (kind: 'backwall' | 'pane', z: number, from: number, to: number): void => {
    let x = from;
    for (; x + 4 <= to + 0.01; x += 4.1) put(kind, x + 2, z);
    for (const end of [from - 0.3, x - 0.1 + 0.3]) if (Math.abs(end) < W / 2 - 1 && Math.abs(end) > 5.6) put('jamb', end, z);
  };
  const partZ = (kind: 'wall' | 'pane', x: number, from: number, to: number): void => {
    let z = from;
    for (; z + 4 <= to + 0.01; z += 4.1) put(kind, x, z + 2, 1);
    for (const end of [from - 0.3, z - 0.1 + 0.3]) put('jamb', x, end);
  };

  // Partitions first: along the main way with wide openings, and between the areas. Those that stand behind a room,
  // seen from the camera, are high.
  for (const s of [-1, 1]) {
    // The areas at the door open wide onto it.
    partZ('wall', s * 5.2, 32.3, 40.6);
    partZ('pane', s * 5.2, 17, 31.8);
    partZ('pane', s * 5.2, -2, 7);
    partZ('wall', s * 5.2, -30, -18);
  }
  for (const [from, to] of [[-83, -62], [-48, -30], [-18, -5]] as const) partX('backwall', 32, from, to);
  for (const [from, to] of [[14, 30], [42, 66], [74, 83]] as const) partX('backwall', 32, from, to);
  for (const [from, to] of [[-83, -68], [-56, -38], [-26, -13]] as const) partX('backwall', -6, from, to);
  for (const [from, to] of [[-83, -72], [-58, -34], [-20, -18]] as const) partX('backwall', -30, from, to);
  partX('pane', 12, 14, 36);
  partX('pane', 12, 46, 74);
  partX('backwall', -10, 14, 36);
  partX('backwall', -10, 52, 74);
  partX('pane', -30, 22, 40);
  partZ('wall', 44, 32.3, 50);
  partZ('wall', 44, 12.3, 24);
  partZ('pane', 44, -10, 3);
  partZ('pane', 44, -27, -14);
  partZ('pane', 44, -60, -40);
  partZ('wall', -44, -30, -17);
  partZ('wall', -18.4, -60, -43);
  partZ('pane', 18.4, -60, -43);

  // The one sprayer of this trial: on the way, before the anteroom.
  put('sprayer', 0, -25);

  // 1 the loading bay: trucks at their ramp, what goes into each of them in front, and the stacks behind.
  for (let k = 0; k < 7; k++) {
    const x = -76 + k * 9;
    put('truck', x, 53);
    rug(x - 2.1, 48.4, x + 2.1, 57.4);
    grid('pallet', x - 0.9, 44, 2, 1.8, 2, 2);
    if (k < 6) grid('crate', x + 3.7, 51.5, 2, 1.4, 2, 1.4);
  }
  for (const x of [-79, -56, -30, -18]) {
    grid('pallet', x, 35.5, 4, 1.8, 3, 1.9);
    put('forklift', x + 8.4, 38.5);
  }
  row('barrel', -71, 34, 8, 1.15);
  row('barrel', -47, 34, 6, 1.15);
  row('boxes', -79, 58.8, 14, 1.4);
  grid('bale', -13.5, 47, 3, 2.2, 4, 1.8);
  grid('crate', -13, 54, 4, 1.4, 3, 1.4);
  each([['bucket', -46, 39.5], ['fan', -61.5, 36], ['clock', -52, 34], ['helmet', -20.5, 41.5], ['umbrellas', -8, 58], ['coatstand', -9.6, 58]]);

  // 2 the cork store: high racks in aisles, sacks and bales in their blocks.
  grid('rack', 13, 39, 8, 4, 2, 8);
  grid('crate', 7.5, 34, 4, 1.4, 4, 1.4);
  grid('crate', 7.5, 41.5, 2, 1.4, 7, 1.5);
  row('bale', 12, 56.8, 12, 2.3);
  row('bale', 12, 54.6, 5, 2.3);
  row('stock', 27, 54.3, 4, 3.6);
  grid('crate', 16, 33.8, 14, 1.4, 1, 1);
  each([['corkcase', 42.4, 57], ['clock', 40, 34], ['fan', 27, 51.4], ['bucket', 37.5, 35.5]]);

  // 3 packing: belts that end in boxes, pallets ready to go and the packing tables.
  for (const z of [38, 46]) row('belt', 49, z, 8, 3.2);
  grid('pallet', 76, 36, 3, 2, 8, 2.2);
  grid('boxes', 48, 40.4, 18, 1.45, 1, 1);
  row('stock', 49.5, 42.3, 7, 3.6);
  grid('stock', 49, 56.5, 7, 3.6, 2, 2);
  for (let k = 0; k < 6; k++) {
    const x = 50 + k * 4.2;
    put('workbench', x, 50.5);
    put('chair', x, 52.1);
    put('tools', x, 49);
    grid('boxes', x - 0.65, 33.8, 2, 1.3, 1, 1);
  }
  each([['mugs', 74.5, 52.5], ['cake', 46.4, 53.5], ['clock', 46, 34.5], ['fan', 74.5, 49]]);

  // 4 the production hall: long lines of belts and the presses between them.
  for (const z of [1, 10, 19, 27]) {
    row('belt', -79, z, 11, 3.2);
    row('belt', -36, z, 9, 3.2);
    grid('crate', -45.2, z - 0.7, 3, 1.4, 2, 1.4);
    grid('crate', -10, z - 0.7, 2, 1.4, 2, 1.4);
  }
  for (const z of [5.5, 14.5, 23]) {
    rug(-79.5, z - 2.6, -47, z + 2.6);
    rug(-36.5, z - 2.6, -12, z + 2.6);
    for (const x of [-76, -67.4, -58.8, -50.2, -33, -24, -15]) {
      put('press', x, z);
      put('tools', x - 2.5, z - 0.8);
      put('boxes', x + 2.5, z + 0.8);
    }
  }
  row('shelf', -82.2, -3.5, 9, 0, 4);
  each([['helmet', -45, 23], ['slippers', -54.6, 5.5], ['fan', -43, 14.5], ['bucket', -42, 4.5], ['coatstand', -7, 30], ['clock', -10, 14.5]]);

  // 5 the furnaces, each with what is to be fired beside it.
  for (const x of [-76, -68, -60, -52]) {
    put('furnace', x, -12);
    grid('crate', x + 3.4, -13, 1, 1, 3, 1.4);
    rug(x - 3, -15, x + 3, -8.2);
  }
  for (const x of [-72, -62, -52]) {
    put('furnace', x, -24);
    grid('crate', x + 4, -25.4, 2, 1.4, 3, 1.4);
  }
  grid('bale', -81, -26, 2, 2.2, 7, 1.9);
  row('barrel', -70, -18.2, 17, 1.3);
  each([['fan', -46, -10], ['bucket', -46.5, -18.5], ['helmet', -66.5, -20.8], ['clock', -76.5, -28.2]]);

  // 6 the workshop: benches with their stools and tool boxes, and shelves of parts along the wall.
  for (const z of [-25.5, -18.5, -11.5]) {
    for (let k = 0; k < 6; k++) {
      const x = -37 + k * 5.6;
      put('workbench', x, z);
      put('chair', x, z + 1.3);
      put('tools', x - 0.9, z + 2.5);
      put('tools', x + 0.6, z + 2.5);
    }
  }
  row('shelf', -42.6, -26.5, 5, 0, 3.6);
  put('forklift', -8, -13);
  grid('crate', -9.5, -27, 3, 1.4, 4, 1.4);
  each([['mugs', -8.5, -18.8], ['fan', -40, -8.6], ['slippers', -20.6, -23], ['helmet', -8, -9]]);

  // 7 painting and stamping: drying boards, stamps on their mats, and the colours in their blocks.
  grid('stock', 10, -6.5, 5, 4, 3, 2.3);
  for (const x of [31, 35.5, 40]) {
    for (const z of [-5.5, 0.5, 6.5]) {
      put('stamp', x, z);
      put('chair', x, z + 2);
    }
    rug(x - 1.8, -7.4, x + 1.8, 9.2);
  }
  grid('barrel', 9, 2, 6, 1.25, 4, 1.25);
  grid('barrel', 18.5, 2, 6, 1.25, 4, 1.25);
  grid('barrel', 8, 8.4, 14, 1.25, 1, 1.25);
  grid('crate', 41.8, -6, 1, 1.3, 10, 1.6);
  row('picture', 8.5, -8, 3, 2.2);
  each([['bucket', 28, 8], ['mugs', 28, -7.5], ['coatstand', 27.6, 10]]);

  // 8 the laboratory: benches with their stools and small holes to try the corks on, cupboards along the walls.
  for (const z of [-6, 0, 6]) {
    for (let k = 0; k < 4; k++) {
      const x = 50 + k * 8;
      put('labbench', x, z);
      put('labbench', x + 2.9, z);
      for (const dx of [0, 2.9]) put('chair', x + dx, z + 1.3);
      put('rig', x + 0.3, z + 3);
      put('rig', x + 2.6, z + 3);
    }
  }
  row('cabinet', 46.5, -8.7, 16, 2.15);
  row('cabinet', 81.8, -6, 8, 0, 2.1, 1);
  each([['corkcase', 46.6, 10.2], ['corkcase', 80, 10], ['helmet', 46.4, 3], ['fan', 46.4, -3]]);
  grid('boxes', 48.5, 10.2, 6, 1.35, 1, 1);
  row('plant', 63, 10.2, 7, 1.15);

  // 9 the canteen: tables with their chairs, the counter with its rope, and the machines.
  for (const x of [10.5, 17.5, 24.5, 31.5]) {
    for (const z of [21.5, 27]) set('table', x, z, 3, 1.15, 1.35);
    put('papers', x + 2.7, 24.2);
  }
  row('counter', 11, 14, 4, 5.4);
  row('rope', 11, 16.2, 7, 2.5);
  row('vending', 42.6, 14, 6, 0, 1.6, 1);
  grid('crate', 36.5, 27, 3, 1.4, 3, 1.4);
  for (const z of [21.5, 27]) set('table', 38.6, z, 2, 1.2, 1.35);
  row('bin', 36, 18.5, 4, 1);
  each([['cake', 31, 17.6], ['cake', 36, 14.5], ['mugs', 33.5, 14], ['mugs', 33.5, 15.3], ['clock', 8, 17.5], ['coatstand', 7, 30], ['umbrellas', 8.4, 30]]);
  for (const [x, z] of [[7, 14], [40, 13.5], [42.6, 24.6], [42.6, 30], [7, 24]] as const) put('plant', x, z);

  // 10 the changing room: lockers in long rows against each other, a bench before each.
  for (const z of [14, 22, 30]) {
    row('locker', 49, z, 12, 2.5);
    row('bench', 49, z === 30 ? z - 1.4 : z + 1.4, 12, 2.5);
    if (z === 22) {
      row('locker', 49, z - 0.85, 12, 2.5);
      row('bench', 49, z - 2.3, 12, 2.5);
    }
  }
  for (const x of [50, 56, 62, 68, 74]) {
    put('slippers', x, 17.5);
    put('slippers', x + 1.2, 26);
    put('boxes', x + 3, 26);
  }
  row('cabinet', 81.6, 14.5, 7, 0, 2.3, 1);
  row('coatstand', 46.6, 13.5, 1, 1);
  each([['umbrellas', 46.4, 25], ['coatstand', 46.4, 27], ['clock', 46.4, 16], ['bucket', 78.3, 17.5], ['fan', 78.3, 26]]);

  // 11 the control room: rows of desks before their screens, cupboards behind.
  for (const z of [-27, -22, -17]) {
    row('console', 10, z, 9, 3.6);
    row('chair', 10, z + 1.5, 9, 3.6);
  }
  row('cabinet', 9, -13, 14, 2.3);
  row('plant', 42.4, -26, 8, 0, 1.6);
  each([['mugs', 8, -20], ['fan', 8, -25], ['clock', 41.5, -12.8], ['cake', 8, -15.5]]);

  // 12 the open office: blocks of desks on their carpets, each with its chair.
  for (const z of [-52, -42, -32, -22, -14]) {
    for (const x of [49.5, 60.5, 71.5]) {
      for (let k = 0; k < 3; k++) {
        put('workdesk', x + k * 2.15, z - 0.7);
        put('chair', x + k * 2.15, z - 2.1);
        put('workdesk', x + k * 2.15, z + 0.6);
        put('chair', x + k * 2.15, z + 2);
      }
      rug(x - 1.6, z - 3, x + 5.9, z + 2.9);
      put('bin', x + 6.5, z);
    }
  }
  row('cabinet', 81.8, -57, 20, 0, 2.3, 1);
  row('copier', 47, -59, 4, 2);
  for (const z of [-47, -27]) {
    row('plant', 49.5, z, 4, 1.4);
    row('boxes', 73, z, 4, 1.4);
  }
  each([['slippers', 51.6, -18.2], ['slippers', 73.6, -48.6], ['cake', 64, -37], ['mugs', 65.6, -37], ['helmet', 58.5, -57], ['fan', 46.4, -21], ['coatstand', 46.4, -13], ['umbrellas', 46.4, -15], ['clock', 58, -59], ['corkcase', 46.6, -55], ['bucket', 70, -37]]);

  // 13 the meeting room: two long tables on their carpet and the plans of the city with a hole on them.
  for (const z of [-50, -39]) {
    set('meeting', 31, z, 5, 1.4, 2);
    put('chair', 27, z);
    put('chair', 35, z);
    rug(25.5, z - 3.6, 36.5, z + 3.6);
  }
  row('plan', 24, -56.5, 5, 3.5);
  row('plant', 20, -33, 8, 3);
  row('chair', 41.8, -56, 16, 0, 1.3);
  row('cabinet', 20.3, -52, 7, 0, 2.3, 1);
  row('picture', 38, -58.5, 2, 2.4);
  each([['clock', 22, -58.5], ['mugs', 39.5, -44.5], ['coatstand', 39.5, -33], ['umbrellas', 41, -33]]);

  // 14 the archive: aisles of cupboards and shelves, the boxes that found no place, and a desk to read at.
  for (const z of [-56, -50, -44, -38]) {
    // By turns a row of cabinets and a row of shelves.
    const stand = z === -50 || z === -38 ? 'shelf' : 'cabinet';
    const along = stand === 'shelf' ? 1 : 0;
    row(stand, -79, z, 8, 3.4, 0, along);
    row(stand, -50, z, 9, 3.4, 0, along);
    row('boxes', -79, z + 2.3, 7, 1.3);
    row('cabinet', -68, z + 2.6, 4, 2.3);
    row('boxes', -50, z + 2.3, 8, 1.3);
    row('cabinet', -38, z + 2.6, 4, 2.3);
    row('papers', -80, z + 3.5, 4, 1.1);
  }
  for (const x of [-37, -29]) {
    put('desk', x + 10, -34.5);
    put('chair', x + 10, -33);
    put('lamp', x + 11.8, -34.5);
  }
  row('cabinet', -81.9, -55, 10, 0, 2.3, 1);
  each([['corkcase', -20.5, -58], ['clock', -52, -58.5], ['slippers', -22, -32.5], ['bucket', -50, -33.5], ['fan', -55, -33.5], ['mugs', -16 - 5, -46]]);

  // 15 the anteroom: waiting on a carpet behind a rope. And the office of the boss.
  for (const s of [-1, 1]) {
    rug(s * 11.5 - 5.5, -41, s * 11.5 + 5.5, -31);
    put('desk', s * 9, -34.5);
    put('chair', s * 9, -36);
    put('sofa', s * 13.5, -32.3);
    put('sofa', s * 13.5, -39.8);
    put('papers', s * 13.5, -36);
    row('rope', s * 5.2, -39.5, 2, 0, 2.4, 1);
    put('plant', s * 17, -40.5);
    put('plant', s * 17, -31.5);
    put('lamp', s * 4, -41);

    row('trophy', s * 16, -46, 4, 0, -3.5);
    row('cabinet', s * 6, -58.5, 3, s * 2.3);
    put('sofa', s * 10.5, -46);
    put('sofa', s * 10.5, -52);
    put('plant', s * 4, -58);
    put('lamp', s * 3.2, -54);
    put('chair', s * 2, -50.5);
    row('rope', s * 6.6, -49.5, 2, 0, 3, 1);
  }
  rug(-7.5, -57.5, 7.5, -43.5);
  put('boss', 0, -55);
  put('meeting', 0, -46.5);
  each([['corkcase', -13.5, -58], ['picture', -9, -56], ['picture', 9, -56], ['slippers', 3.6, -56.8], ['clock', 13.5, -58.5], ['coatstand', -13, -43.5], ['umbrellas', 13, -43.5], ['cake', -10.5, -49], ['mugs', 10.5, -49], ['helmet', 13.5, -49], ['fan', -13.5, -49], ['clock', -16, -37], ['coatstand', 16.6, -36], ['picture', -10, -41], ['picture', 10, -41]]);

  // Along the way, at its two edges: a few things set down together, with room between.
  const passing: readonly (readonly ThingKind[])[] = [['pallet', 'crate', 'boxes'], ['bench', 'plant', 'bin'], ['barrel', 'barrel', 'crate'], ['plant', 'papers', 'lamp']];
  for (let k = 0, z = 56; z > -28; k++, z -= 7) {
    for (const [side, shift] of [[-1, 0], [1, 2]] as const) {
      const group = passing[(k + shift) % passing.length]!;
      let at = z - (side > 0 ? 2 : 0);
      for (const kind of group) {
        const turn = kind === 'bench' ? 1 : 0;
        const [, b] = half(kind, turn);
        put(kind, side * 4.1, at - b, turn);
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
