/**
 * What stands in the hall of the cork foundry, from the same shapes and in the same colours as the city. Each model
 * stands on 0 and stays within the half sizes of its kind, see `THINGS`. They are read from above, so what a thing
 * is has to be seen on its top.
 */
import type { BufferGeometry } from 'three';
import type { Floor, ThingKind } from '../../sim/inside/layout';
import { Geo, GLOW } from '../geometry';
import { CREAM, ICE, RED, YELLOW } from '../models/parts';

const NAVY = 0x3b4a6b;
const ROOF = 0xb4bac4;
const STEEL = 0x8d95a3;
const DARK = 0x3b4252;
const CORK = 0xd9a86c;
const DARKCORK = 0xb98552;
const WOOD = 0xb98556;
const JUTE = 0xc9b48a;
const ORANGE = 0xf08a2c;
const EMBER = 0xff9a3c;
const HOT = 0xffd166;
const BRICK = 0xb5654a;
const PAPER = 0xfbf8ef;

/** A cork on its end, with its darker top. */
function cork(g: Geo, x: number, y: number, z: number, r: number, h: number): void {
  g.cyl(x, y, z, r * 0.85, r, h, 6, CORK, 0, 0, false).cyl(x, y + h - 0.01, z, r, r * 0.92, 0.04, 6, DARKCORK);
}

/** A sack that is open at the top and full. */
function sack(g: Geo, x: number, y: number, z: number, r: number, h: number): void {
  g.cyl(x, y, z, r * 0.85, r, h * 0.55, 8, JUTE).cyl(x, y + h * 0.55, z, r, r * 0.8, h * 0.45, 8, JUTE, 0, 0, false);
  g.cyl(x, y + h * 0.88, z, r * 0.9, r * 0.9, h * 0.14, 8, 0xa8946c, 0, 0, false).cyl(x, y + h * 0.86, z, r * 0.8, r * 0.8, 0.05, 8, DARKCORK);
}

export const MODELS: Record<ThingKind, (g: Geo) => void> = {
  // A sack of corks, with what did not fit beside it.
  crate: (g) => {
    sack(g, 0, 0, 0, 0.66, 1.05);
    for (const [x, z, h] of [[-0.22, -0.17, 0.3], [0.25, -0.12, 0.36], [-0.05, 0.25, 0.44]] as const) cork(g, x, 0.92, z, 0.19, h);
  },
  // A desk with papers and a rubber stamp.
  desk: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.8, 0, 0, 0.5, 0.75, 1.2, DARKCORK);
    g.box(0, 0.75, 0, 2.2, 0.16, 1.4, WOOD);
    g.box(-0.45, 0.91, 0.1, 0.6, 0.05, 0.75, PAPER).box(0.15, 0.91, -0.15, 0.5, 0.12, 0.65, PAPER).box(0.15, 1.03, -0.15, 0.5, 0.02, 0.2, RED);
    g.box(0.75, 0.91, 0.25, 0.32, 0.12, 0.32, RED).cyl(0.75, 1.03, 0.25, 0.09, 0.14, 0.28, 8, NAVY);
  },
  // Two boards of sacks between navy uprights.
  shelf: (g) => {
    for (const z of [-1.55, 1.55]) for (const x of [-0.44, 0.44]) g.box(x, 0, z, 0.1, 2, 0.1, NAVY);
    for (const y of [0.55, 1.45]) g.box(0, y, 0, 1, 0.1, 3.2, STEEL);
    for (const z of [-1.05, 0, 1.05]) {
      g.ball(0, 0.93, z, 0.45, 0.34, 0.48, JUTE);
      g.ball(0, 1.84, z, 0.45, 0.34, 0.48, JUTE).cyl(0, 2.1, z, 0.17, 0.17, 0.12, 6, CORK);
    }
  },
  // A belt that brings the corks along, with a yellow edge on either side.
  belt: (g) => {
    for (const x of [-1.2, 1.2]) g.box(x, 0, 0, 0.2, 0.55, 1.1, NAVY);
    g.box(0, 0.55, 0, 3, 0.2, 1.3, DARK);
    for (const z of [-0.65, 0.65]) g.box(0, 0.55, z, 3, 0.3, 0.1, YELLOW);
    for (const [x, z] of [[-1.1, -0.15], [-0.35, 0.18], [0.4, -0.18], [1.15, 0.14]] as const) cork(g, x, 0.75, z, 0.27, 0.5);
  },
  // A bed full of corks, and the head that comes down on them.
  press: (g) => {
    g.box(0, 0, 0, 3.2, 0.8, 3.2, NAVY).box(0, 0.8, 0.35, 2.7, 0.12, 2.2, STEEL);
    for (const x of [-1.25, 1.25]) g.box(x, 0.8, -0.9, 0.45, 2.4, 0.6, CREAM);
    g.box(0, 3, -0.7, 3.1, 0.7, 1.4, YELLOW).cyl(0, 2.2, -0.35, 0.3, 0.3, 0.8, 8, STEEL).box(0, 1.9, -0.25, 1.9, 0.35, 1.1, ORANGE);
    for (const x of [-0.9, -0.3, 0.3, 0.9]) cork(g, x, 0.92, 0.95, 0.22, 0.45);
    g.box(0, 3.7, -0.7, 0.4, 0.2, 0.4, RED, 0, GLOW.always);
  },
  // A kiln of brick, open on top so that the fire shows from above, with its mouth to the camera.
  furnace: (g) => {
    g.cyl(0, 0, 0, 2.45, 2.45, 0.5, 16, NAVY);
    g.cyl(0, 0.5, 0, 2.2, 2.1, 2.4, 16, BRICK, 0, 0, false).cyl(0, 2.9, 0, 2.2, 2.2, 0.4, 16, YELLOW, 0, 0, false);
    g.cyl(0, 3.3, 0, 2.2, 1.55, 0.6, 16, CREAM, 0, 0, false).cyl(0, 3.9, 0, 1.55, 1.55, 0.2, 16, STEEL, 0, 0, false);
    g.cyl(0, 3.8, 0, 1.45, 1.45, 0.15, 16, EMBER, 0, GLOW.always).cyl(0, 3.96, 0, 0.8, 0.6, 0.05, 10, HOT, 0, GLOW.always);
    g.box(0, 0.5, 2.1, 1.8, 1.7, 0.4, DARK).box(0, 0.65, 2.3, 1.35, 1.25, 0.1, EMBER, 0, GLOW.always).box(0, 0.65, 2.36, 0.7, 0.6, 0.04, HOT, 0, GLOW.always);
    g.cyl(-1.5, 3, -1.5, 0.55, 0.42, 2.2, 8, BRICK).cyl(-1.5, 5.2, -1.5, 0.5, 0.5, 0.25, 8, DARK);
  },
  // A tank of glaze on a round foot. Its nozzle looks along +z, and is turned with `yaw`.
  sprayer: (g) => {
    g.cyl(0, 0, 0, 0.9, 0.82, 0.35, 12, NAVY).cyl(0, 0.35, 0, 0.6, 0.6, 1.2, 12, ORANGE).cyl(0, 1.55, 0, 0.6, 0.3, 0.3, 12, CREAM);
    g.box(0, 0.9, 0, 1.22, 0.2, 1.22, YELLOW).box(0, 1.85, 0.1, 0.45, 0.4, 0.55, STEEL);
    g.roll(0, 2.05, 0.55, 0.14, 0.6, 8, DARK).roll(0, 2.05, 0.86, 0.26, 0.14, 8, STEEL);
    g.box(0, 2.25, -0.1, 0.24, 0.2, 0.24, RED, 0, GLOW.always);
  },
  // Three drawers of files, one of them not quite shut.
  cabinet: (g) => {
    g.box(0, 0, -0.05, 2, 1.7, 0.85, STEEL).box(0, 1.7, -0.05, 2, 0.08, 0.9, NAVY);
    for (const y of [0.15, 0.68, 1.21]) g.box(0, y, 0.38, 1.8, 0.42, 0.06, ROOF).box(0, y + 0.22, 0.43, 0.5, 0.08, 0.05, DARK);
    g.box(-0.45, 1.78, -0.05, 0.7, 0.25, 0.6, CREAM).box(0.45, 1.78, -0.1, 0.6, 0.14, 0.55, RED);
  },
  // The large desk, the green lamp, the stamp that decides, and behind them the safe.
  boss: (g) => {
    for (const s of [-1, 1]) g.box(s * 1.65, 0, 0.45, 0.9, 0.9, 1.3, DARKCORK);
    g.box(0, 0.4, 1.05, 2.4, 0.5, 0.1, DARKCORK).box(0, 0.9, 0.45, 4.4, 0.2, 1.5, WOOD).box(0, 1.1, 0.5, 2.2, 0.03, 0.9, NAVY);
    g.box(-0.4, 1.13, 0.5, 0.65, 0.05, 0.75, PAPER).box(0.5, 1.13, 0.55, 0.5, 0.12, 0.6, PAPER);
    g.cyl(-1.6, 1.1, 0.3, 0.2, 0.06, 0.55, 8, YELLOW).box(-1.6, 1.62, 0.45, 0.7, 0.2, 0.35, 0x3f8f68, 0, GLOW.always);
    g.box(1.6, 1.1, 0.4, 0.55, 0.2, 0.55, RED).cyl(1.6, 1.3, 0.4, 0.14, 0.24, 0.5, 8, YELLOW);
    g.box(0, 0, -0.75, 2.2, 2.3, 0.9, NAVY).box(0, 2.3, -0.75, 2.3, 0.12, 1, YELLOW).box(0, 0.25, -0.28, 1.8, 1.8, 0.06, STEEL);
    g.roll(0, 1.2, -0.2, 0.45, 0.08, 10, YELLOW).roll(0, 1.2, -0.14, 0.14, 0.1, 8, DARK);
    // Gold, which in a foundry for corks is a cork.
    g.cyl(-0.5, 2.42, -0.75, 0.3, 0.34, 0.45, 10, YELLOW).cyl(0.4, 2.42, -0.75, 0.3, 0.34, 0.45, 10, YELLOW);
  },
};

export function model(kind: ThingKind): BufferGeometry {
  const g = new Geo();
  MODELS[kind](g);
  return g.build();
}

/** Metres of the walls: the far one, the two at the sides, and the one towards the camera. */
const FAR = 4;
const SIDE = 1.2;
const NEAR = 0.4;
const THICK = 0.6;

/** A wall as the halls of the Department have them: navy foot, cream, and the yellow band at the top. */
function wall(g: Geo, x: number, z: number, w: number, d: number, h: number): void {
  const foot = Math.min(1.1, h * 0.4);
  const band = Math.min(0.5, h * 0.25);
  g.box(x, 0, z, w, foot, d, NAVY).box(x, foot, z, w - 0.1, h - foot - band, d - 0.1, CREAM).box(x, h - band, z, w, band, d, YELLOW);
}

/** The walls of a floor, and what hangs on the far one. */
export function walls(floor: Floor): BufferGeometry {
  const g = new Geo();
  const wide = floor.w / 2 + THICK / 2;
  const deep = floor.d / 2 + THICK / 2;
  wall(g, 0, -deep, floor.w + 2 * THICK, THICK, FAR);
  for (const s of [-1, 1]) wall(g, s * wide, 0, THICK, floor.d, SIDE);
  const { door } = floor;
  const gap = door ? [door.x - door.half, door.x + door.half] : [0, 0];
  for (const [from, to] of [[-floor.w / 2 - THICK, gap[0]!], [gap[1]!, floor.w / 2 + THICK]] as const) wall(g, (from + to) / 2, deep, to - from, THICK, NEAR);
  if (door) for (const s of [-1, 1]) g.box(door.x + s * (door.half + 0.25), 0, deep, 0.5, 1.4, THICK + 0.1, YELLOW).box(door.x + s * (door.half + 0.25), 1.4, deep, 0.3, 0.3, 0.3, ORANGE, 0, GLOW.always);
  const face = -floor.d / 2 + 0.04;
  for (let x = -floor.w / 2 + 4; x < floor.w / 2 - 2; x += 4.8) g.box(x, 1.7, face, 2.4, 1.4, 0.08, ICE, 0, GLOW.always);
  // Pipes from the furnaces, and the sign of the house: the largest cork of all.
  g.roll(-18, 3.45, -floor.d / 2 + 0.3, 0.22, 16, 8, STEEL, 0, true).roll(18, 3.45, -floor.d / 2 + 0.3, 0.22, 16, 8, STEEL, 0, true);
  g.box(0, FAR, -deep, 5.4, 0.35, 1.2, NAVY).cyl(0, FAR + 0.35, -deep, 1.3, 1.42, 1, 14, CORK).cyl(0, FAR + 1.35, -deep, 1.46, 1.5, 0.4, 14, RED).cyl(0, FAR + 1.75, -deep, 1.48, 1.62, 0.8, 14, CORK);
  for (const [x, z] of [[0.7, 0.3], [-0.5, 0.75], [-0.75, -0.5], [0.35, -0.75]] as const) g.cyl(x, FAR + 2.53, -deep + z, 0.2, 0.16, 0.08, 6, DARKCORK);
  return g.build();
}

/** Posts, rails and the closed shutter of the boss's office, around 0 in y so that all of it can go down. */
export function shutter(floor: Floor): BufferGeometry {
  const g = new Geo();
  const v = floor.vault!;
  const mid = (v.x0 + v.x1) / 2;
  const w = v.x1 - v.x0;
  g.box(mid, 2.3, v.z1, w, 0.18, 0.22, NAVY);
  for (const x of [v.x0, v.x1]) {
    g.box(x, 2.3, (v.z0 + v.z1) / 2, 0.22, 0.18, v.z1 - v.z0, NAVY).box(x, 0, v.z1, 0.3, 2.6, 0.3, NAVY);
  }
  for (const s of [-1, 1]) g.box(mid + s * 2.9, 0, v.z1, 0.3, 2.6, 0.3, NAVY);
  for (let k = 0; k < 5; k++) g.box(mid, k * 0.45, v.z1, 5.5, 0.4, 0.16, k % 2 ? NAVY : YELLOW);
  g.box(mid, 2.5, v.z1 + 0.14, 0.7, 0.45, 0.2, RED, 0, GLOW.always);
  return g.build();
}

/** The glass beside the shutter and along the sides. */
export function glass(floor: Floor): BufferGeometry {
  const g = new Geo();
  const v = floor.vault!;
  const mid = (v.x0 + v.x1) / 2;
  for (const s of [-1, 1]) {
    const edge = s < 0 ? v.x0 : v.x1;
    g.box((edge + mid + s * 2.9) / 2, 0, v.z1, Math.abs(edge - mid - s * 2.9), 2.3, 0.08, ICE);
    g.box(edge, 0, (v.z0 + v.z1) / 2, 0.08, 2.3, v.z1 - v.z0, ICE);
  }
  return g.build();
}
