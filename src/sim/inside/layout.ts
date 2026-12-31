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

/** The parts of a building. Each has its own floor and its own things. */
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
      if (Math.abs(x - t.x) < a + c + 0.05 && Math.abs(z - t.z) < b + d + 0.05) return;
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
  /** A partition from one end to the other in pieces of four metres, along x or along z. */
  const partX = (kind: 'wall' | 'pane', z: number, from: number, to: number): void => {
    for (let x = from; x + 4 <= to + 0.01; x += 4.1) put(kind, x + 2, z);
  };
  const partZ = (kind: 'wall' | 'pane', x: number, from: number, to: number): void => {
    for (let z = from; z + 4 <= to + 0.01; z += 4.1) put(kind, x, z + 2, 1);
  };
  /** Small things in the gaps of an area: on a loose grid, by turns, and only where there is room. */
  const fill = (id: AreaId, kinds: readonly ThingKind[], step: number): void => {
    const r = AREAS.find((q) => q.id === id)!;
    let n = 0;
    step *= 1.3;
    for (let j = 0, z = r.z0 + 1.5; z < r.z1 - 0.9; j++, z += step) {
      for (let i = 0, x = r.x0 + 1.5 + (j % 2) * (step / 2); x < r.x1 - 0.9; i++, x += step) {
        const jx = ((i * 7 + j * 3) % 5) * 0.22 - 0.44;
        const jz = ((i * 3 + j * 5) % 5) * 0.18 - 0.36;
        put(kinds[n++ % kinds.length]!, x + jx, z + jz);
      }
    }
  };

  // Partitions first: along the main way with wide openings, and between the areas.
  for (const s of [-1, 1]) {
    // The areas at the door open wide onto it.
    partZ('wall', s * 5.2, 32.3, 40.6);
    partZ('pane', s * 5.2, 17, 31.8);
    partZ('pane', s * 5.2, -2, 7);
    partZ('wall', s * 5.2, -30, -18);
  }
  for (const [from, to] of [[-83, -62], [-48, -30], [-18, -5]] as const) partX('wall', 32, from, to);
  for (const [from, to] of [[14, 30], [42, 66], [74, 83]] as const) partX('wall', 32, from, to);
  for (const [from, to] of [[-83, -68], [-56, -38], [-26, -13]] as const) partX('wall', -6, from, to);
  for (const [from, to] of [[-83, -72], [-58, -34], [-20, -18]] as const) partX('wall', -30, from, to);
  partX('pane', 12, 14, 36);
  partX('pane', 12, 46, 74);
  partX('wall', -10, 14, 36);
  partX('wall', -10, 52, 74);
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

  // 1 the loading bay: trucks at their ramp, pallets and forklifts.
  row('truck', -76, 53, 7, 9);
  for (const [x, z] of [[-13, 47], [-62, 37], [-31, 39], [-20, 55], [-48, 40]] as const) put('forklift', x, z);
  grid('pallet', -74, 36, 4, 2, 3, 2);
  grid('pallet', -28, 45, 5, 2, 3, 2.1);
  grid('pallet', -14, 34, 4, 2, 2, 2);
  grid('crate', -12, 52, 4, 1.5, 3, 1.5);
  row('crate', -10, 44, 3, 1.6);
  row('barrel', -56, 34, 10, 1.3);
  fill('loading', ['crate', 'boxes', 'pallet', 'barrel', 'tools', 'crate', 'bin'], 3.7);

  // 2 the cork store: high racks in aisles, sacks and bales.
  grid('rack', 13, 39, 8, 4, 2, 8);
  grid('crate', 7.5, 34, 4, 1.5, 3, 1.5);
  row('bale', 8, 57, 14, 2.6);
  grid('crate', 7.5, 43, 2, 1.5, 6, 1.6);
  fill('store', ['crate', 'bale', 'crate', 'boxes'], 2.7);

  // 3 packing: belts that end in boxes on pallets.
  for (const z of [38, 46]) row('belt', 49, z, 8, 3.2);
  grid('pallet', 76, 36, 3, 2, 8, 2.2);
  grid('boxes', 48, 41, 18, 1.5, 2, 1.3);
  grid('stock', 48, 52, 7, 3.6, 2, 3);
  fill('packing', ['boxes', 'pallet', 'boxes', 'tools', 'bin'], 3);

  // 4 the production hall: long lines of belts and the presses between them.
  for (const z of [1, 10, 19, 27]) {
    row('belt', -79, z, 11, 3.2);
    row('belt', -36, z, 9, 3.2);
  }
  for (const z of [5.5, 14.5, 23]) {
    row('press', -76, z, 4, 8.6);
    row('press', -33, z, 3, 9);
  }
  fill('production', ['crate', 'tools', 'barrel', 'boxes', 'bin', 'crate'], 3.5);

  // 5 the furnaces.
  row('furnace', -76, -12, 4, 8);
  row('furnace', -72, -24, 3, 10);
  grid('bale', -80, -22, 1, 1, 5, 2);
  row('barrel', -70, -18, 16, 1.4);
  fill('furnaces', ['crate', 'barrel', 'tools', 'bale', 'crate', 'bin'], 3);

  // 6 the workshop: workbenches, tools and shelves of parts.
  grid('workbench', -39, -26, 6, 6, 3, 7);
  grid('tools', -39, -23.5, 12, 3, 3, 7);
  row('shelf', -41, -10, 8, 4.4, 0, 1);
  row('forklift', -9, -13, 1, 4);
  fill('workshop', ['crate', 'tools', 'barrel', 'boxes', 'bin', 'lamp'], 2.8);

  // 7 painting and stamping: barrels, stamps, and the finished corks in the Department's colours.
  grid('stock', 10, -6, 5, 4, 3, 2.4);
  grid('stamp', 31, -5, 3, 4.5, 3, 6.5);
  grid('barrel', 9, 2, 14, 1.4, 3, 1.3);
  grid('barrel', 8, 8, 8, 1.4, 2, 1.3);
  fill('painting', ['barrel', 'crate', 'barrel', 'tools', 'boxes'], 2.6);

  // 8 the laboratory: benches, and small holes to try the corks on.
  grid('labbench', 49, -6, 6, 6, 3, 6);
  grid('rig', 49, -3, 12, 3, 2, 6);
  grid('chair', 48.5, -4.6, 14, 2.5, 3, 6);
  row('cabinet', 48, 10, 13, 2.6);
  fill('lab', ['rig', 'crate', 'bin', 'boxes', 'plant', 'papers'], 2.6);

  // 9 the canteen: long tables with their chairs, the counter and the machines.
  for (const x of [11, 18, 25, 32]) {
    for (const z of [17, 22.5]) {
      put('table', x, z);
      for (const dx of [-1.1, 0, 1.1]) for (const dz of [-1.3, 1.3]) put('chair', x + dx, z + dz);
    }
  }
  row('counter', 14, 29, 4, 6);
  row('vending', 42.5, 15, 7, 0, 2, 1);
  fill('canteen', ['bin', 'plant', 'chair', 'papers', 'table', 'chair'], 2.7);

  // 10 the changing room.
  for (const z of [14, 19, 24, 29]) {
    row('locker', 49, z, 12, 2.8);
    row('bench', 49, z + 1.7, 12, 2.8);
  }
  fill('changing', ['boxes', 'bin', 'chair', 'papers', 'tools'], 2.6);

  // 11 the control room: rows of consoles before their screens.
  for (const z of [-27, -22, -17]) {
    row('console', 10, z, 9, 3.8);
    row('chair', 10, z + 1.5, 9, 3.8);
  }
  fill('control', ['plant', 'bin', 'papers', 'cabinet', 'boxes', 'chair'], 2.8);

  // 12 the open office: desks with screens in pairs, plants and a copier.
  for (const z of [-56, -50, -44, -38, -32, -26, -20, -14]) {
    for (const x of [49, 56, 63, 70, 77]) {
      put('workdesk', x, z);
      put('chair', x, z + 1.3);
      put('workdesk', x + 2.2, z);
      put('chair', x + 2.2, z + 1.3);
    }
  }
  row('copier', 47, -59, 3, 2.2);
  fill('office', ['plant', 'bin', 'papers', 'lamp', 'cabinet', 'boxes', 'chair'], 3.6);

  // 13 the meeting room: the long tables and the plans of the city with a hole on them.
  for (const z of [-50, -39]) {
    put('meeting', 31, z);
    for (const dx of [-2.4, -0.8, 0.8, 2.4]) for (const dz of [-2, 2]) put('chair', 31 + dx, z + dz);
    put('chair', 27, z);
    put('chair', 35, z);
  }
  row('plan', 24, -56, 5, 3.5);
  row('plant', 20, -33, 8, 3);
  fill('meeting', ['chair', 'papers', 'plant', 'bin', 'boxes', 'lamp'], 2.8);

  // 14 the archive: rows of filing cabinets and boxes of paper.
  for (const z of [-56, -50, -44, -38]) {
    // By turns a row of cabinets and a row of shelves.
    const stand = z === -50 || z === -38 ? 'shelf' : 'cabinet';
    const along = stand === 'shelf' ? 1 : 0;
    row(stand, -79, z, 8, 3.4, 0, along);
    row(stand, -50, z, 9, 3.4, 0, along);
    row('boxes', -79, z + 1.6, 20, 3);
  }
  fill('archive', ['boxes', 'papers', 'lamp', 'boxes', 'bin'], 3.3);

  // 15 the anteroom, and the office of the boss.
  for (const s of [-1, 1]) {
    put('desk', s * 10, -35);
    put('chair', s * 10, -36.4);
    put('sofa', s * 14, -32.5);
    put('plant', s * 6, -40);
    put('plant', s * 17, -40);
    row('trophy', s * 16, -46, 4, 0, -3.5);
    row('cabinet', s * 6, -58.5, 3, s * 2.3);
    put('sofa', s * 10.5, -46);
    put('sofa', s * 10.5, -52);
    put('plant', s * 4, -58);
    put('lamp', s * 3.2, -54);
    put('chair', s * 2, -50.5);
  }
  put('boss', 0, -55);
  put('meeting', 0, -46.5);
  fill('boss', ['trophy', 'plant', 'lamp', 'chair', 'papers', 'boxes'], 3.4);
  fill('anteroom', ['chair', 'lamp', 'plant', 'papers', 'bin'], 3.2);

  // Along the way, at its two edges: what has been set down in passing.
  const passing: readonly ThingKind[] = ['crate', 'bin', 'plant', 'boxes', 'barrel', 'pallet', 'lamp', 'papers'];
  for (let k = 0, z = 56; z > -28; k++, z -= 2.4) {
    put(passing[k % 8]!, -4, z);
    put(passing[(k + 3) % 8]!, 4, z - 1.2);
  }

  return {
    w: W,
    d: D,
    start,
    door,
    vault: VAULT,
    things,
    areas: AREAS,
    way: { x0: -5, z0: VAULT.z1, x1: 5, z1: D / 2 },
    posts: POSTS,
  };
}

export const FOUNDRY: Interior = { id: 'foundry', layout: 2, floors: [foundry()] };

export const INTERIORS: Partial<Record<ArchKey, Interior>> = { corkworks: FOUNDRY };
