/**
 * What stands in the hall of the cork foundry, from the same shapes and in the same colours as the city. Each model
 * stands on 0 and stays within the half sizes of its kind, see `THINGS`. They are read from above, so what a thing
 * is has to be seen on its top.
 */
import type { BufferGeometry } from 'three';
import type { Area, Floor, ThingKind } from '../../sim/inside/layout';
import { Geo, GLOW } from '../geometry';
import { CREAM, ICE, RED, YELLOW } from '../models/parts';
import { HOUSE, LOOKS, PAINT, topOf, type Look } from './looks';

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

/** A box of brown card with its tape. */
function parcel(g: Geo, x: number, y: number, z: number, w: number, h: number, d: number, hex = 0xc79a66): void {
  g.box(x, y, z, w, h, d, hex).box(x, y + h, z, w * 0.18, 0.02, d, PAPER);
}

/** A screen on its foot, its face towards +z. */
function screen(g: Geo, x: number, y: number, z: number, w: number): void {
  g.box(x, y, z, 0.12, 0.16, 0.1, DARK).box(x, y + 0.14, z, w, w * 0.6, 0.08, DARK).box(x, y + 0.18, z + 0.05, w - 0.1, w * 0.6 - 0.1, 0.02, 0x7fd0e8, 0, GLOW.always);
}

const GREEN = 0x4f9b5c;
const LEAF = 0x6fb86a;
const BLUE = 0x4a7fc1;
const HOLE = 0x5b2f91;
const GOLD = 0xe8b84a;
const WATER = 0x6fc3e8;

/** A round thing of `n` slices standing at `x`, `z`, of which the first `gone` are missing. */
function pie(g: Geo, x: number, y: number, z: number, r: number, h: number, n: number, gone: number, side: number, top: number): void {
  const at = (k: number, up: number): number[] => {
    const a = (k / n) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + up, z + Math.sin(a) * r];
  };
  for (let k = gone; k < n; k++) {
    g.quad(at(k + 1, 0), at(k, 0), at(k, h), at(k + 1, h), side).tri3([x, y + h, z], at(k + 1, h), at(k, h), top, 0);
  }
  // The two cut faces, where one can see what it is made of.
  g.quad(at(gone, 0), [x, y, z], [x, y + h, z], at(gone, h), 0x8a5a34).quad([x, y, z], at(0, 0), at(0, h), [x, y + h, z], 0x8a5a34);
}

/** Length of a piece of partition: a little short of its place in the row, so that the pieces read as one wall. */
const PIECE = 4.08;

/** Skirting, body and the flat light top, `h` metres in all. The top is the widest, so no two faces share a plane. */
function partition(g: Geo, h: number): void {
  g.box(0, 0, 0, PIECE, 0.28, 0.28, PAINT.skirt).box(0, 0.28, 0, PIECE - 0.02, h - 0.4, 0.22, PAINT.wall).box(0, h - 0.12, 0, PIECE, 0.12, 0.3, PAINT.top);
}

export const MODELS: Record<ThingKind, (g: Geo) => void> = {
  // Flat boxes stacked on a wooden pallet.
  pallet: (g) => {
    for (const x of [-0.65, 0, 0.65]) g.box(x, 0, 0, 0.2, 0.14, 1.5, DARKCORK);
    g.box(0, 0.14, 0, 1.6, 0.08, 1.6, WOOD);
    for (const [x, z] of [[-0.37, -0.37], [0.37, -0.37], [-0.37, 0.37], [0.37, 0.37]] as const) parcel(g, x, 0.22, z, 0.66, 0.45, 0.66);
    parcel(g, 0.1, 0.69, -0.1, 0.75, 0.4, 0.75, 0xb98552);
  },
  forklift: (g) => {
    for (const x of [-0.85, 0.85]) for (const z of [-0.9, 0.55]) g.box(x, 0, z, 0.35, 0.7, 0.7, DARK);
    g.box(0, 0.3, -0.35, 1.5, 0.9, 2, YELLOW).box(0, 0.3, -1.45, 1.6, 1.1, 0.5, ORANGE);
    for (const x of [-0.6, 0.6]) for (const z of [-0.9, 0.3]) g.box(x, 1.2, z, 0.1, 1.2, 0.1, DARK);
    g.box(0, 2.4, -0.3, 1.4, 0.1, 1.4, DARK).box(0, 1.2, -0.6, 0.6, 0.6, 0.2, NAVY);
    for (const x of [-0.5, 0.5]) g.box(x, 0.1, 0.8, 0.15, 2.6, 0.15, STEEL).box(x, 0.12, 1.3, 0.2, 0.1, 1, STEEL);
    parcel(g, 0, 0.22, 1.35, 1.2, 0.7, 0.8);
  },
  // Backed up to its ramp, its doors open and the load in sight.
  truck: (g) => {
    for (const x of [-1.4, 1.4]) for (const z of [-2.5, -1.4, 2.5]) g.box(x, 0, z, 0.5, 0.95, 0.95, DARK);
    g.box(0, 0.7, -0.7, 3.1, 0.35, 5.6, STEEL);
    for (const x of [-1.48, 1.48]) g.box(x, 1.05, -0.7, 0.14, 1.5, 5.6, CREAM).box(x, 2.55, -0.7, 0.2, 0.2, 5.6, NAVY);
    g.box(0, 1.05, 2.05, 3.1, 1.5, 0.14, CREAM);
    g.box(0, 0.6, 2.85, 3.1, 1.9, 1.35, RED).box(0, 2.5, 2.75, 3, 0.35, 1.15, RED).box(0, 1.7, 3.55, 2.6, 0.7, 0.05, ICE, 0, GLOW.always);
    sack(g, -0.6, 1.05, 0.9, 0.7, 0.95);
    parcel(g, 0.6, 1.05, 0.2, 1.2, 0.8, 1.4);
    parcel(g, -0.3, 1.05, -1.5, 1.6, 0.7, 1.3, 0xb98552);
  },
  // Cork bark, pressed and bound.
  bale: (g) => {
    g.box(0, 0, 0, 2, 0.5, 1.6, DARKCORK).box(0, 0.5, 0, 1.9, 0.5, 1.5, CORK).box(0.1, 1, -0.05, 1.4, 0.4, 1.2, DARKCORK);
    for (const x of [-0.6, 0.6]) g.box(x, 0, 0, 0.1, 1.04, 1.62, DARK);
  },
  // A high rack with sacks and parcels on three floors.
  rack: (g) => {
    for (const z of [-2.15, 0, 2.15]) for (const x of [-0.62, 0.62]) g.box(x, 0, z, 0.12, 3.4, 0.12, ORANGE);
    for (const y of [0.2, 1.35, 2.5]) g.box(0, y, 0, 1.4, 0.1, 4.4, NAVY);
    for (const [y, k] of [[0.3, 0], [1.45, 1], [2.6, 2]] as const) {
      for (let j = 0; j < 4; j++) {
        const z = -1.6 + j * 1.07;
        if ((j + k) % 2) parcel(g, 0, y, z, 1, 0.7, 0.85);
        else g.ball(0, y + 0.35, z, 0.55, 0.38, 0.48, JUTE);
      }
    }
  },
  barrel: (g) => {
    g.cyl(0, 0, 0, 0.45, 0.5, 0.55, 8, BLUE, 0, 0, false).cyl(0, 0.55, 0, 0.5, 0.45, 0.55, 8, BLUE, 0, 0, false);
    g.cyl(0, 0.5, 0, 0.51, 0.51, 0.1, 8, YELLOW, 0, 0, false).cyl(0, 1.08, 0, 0.45, 0.45, 0.04, 8, NAVY).cyl(0.18, 1.12, 0.1, 0.1, 0.1, 0.05, 6, RED);
  },
  // A board of finished corks, banded in the Department's colours.
  stock: (g) => {
    g.box(0, 0, 0, 3.2, 0.5, 1, NAVY).box(0, 0.5, 0, 3.2, 0.08, 1, STEEL);
    for (let k = 0; k < 5; k++) {
      const x = -1.28 + k * 0.64;
      g.cyl(x, 0.58, 0, 0.24, 0.26, 0.25, 8, CORK, 0, 0, false).cyl(x, 0.83, 0, 0.27, 0.27, 0.16, 8, k % 2 ? RED : YELLOW, 0, 0, false).cyl(x, 0.99, 0, 0.25, 0.27, 0.2, 8, CORK);
    }
  },
  // The stamp of the Department, on its arm over an ink pad.
  stamp: (g) => {
    g.box(0, 0, 0, 2.2, 0.8, 2.2, NAVY).box(0, 0.8, 0.3, 1.4, 0.1, 1.3, RED);
    g.box(0, 0.8, -0.85, 0.5, 2.2, 0.4, STEEL).box(0, 2.8, -0.25, 0.4, 0.3, 1.6, STEEL);
    g.cyl(0, 1.7, 0.3, 0.55, 0.55, 0.3, 12, RED).cyl(0, 2, 0.3, 0.2, 0.3, 0.8, 8, YELLOW).ball(0, 3.0, 0.3, 0.35, 0.3, 0.35, WOOD);
  },
  bench: (g) => {
    for (const x of [-0.95, 0.95]) g.box(x, 0, 0, 0.12, 0.45, 0.55, DARK);
    g.box(0, 0.45, 0, 2.4, 0.12, 0.6, WOOD).box(-0.5, 0.57, 0, 0.5, 0.12, 0.45, BLUE);
  },
  // A workbench with a vice and what was being mended.
  workbench: (g) => {
    for (const x of [-1.25, 1.25]) g.box(x, 0, 0, 0.18, 0.8, 1, DARK);
    g.box(0, 0.8, 0, 2.8, 0.16, 1.2, WOOD).box(0, 0.96, -0.55, 2.8, 0.7, 0.08, STEEL);
    g.box(-0.85, 0.96, 0.15, 0.35, 0.3, 0.3, BLUE).roll(0.1, 1.2, 0.1, 0.24, 0.6, 8, ORANGE, 0, true).box(0.9, 0.96, 0.2, 0.55, 0.1, 0.18, RED);
  },
  // A white bench with holes as small as a coin in it, and corks waiting for theirs.
  labbench: (g) => {
    for (const x of [-1.2, 1.2]) g.box(x, 0, 0, 0.2, 0.8, 1, STEEL);
    g.box(0, 0.8, 0, 2.8, 0.14, 1.2, PAPER).box(0, 0.8, 0.6, 2.8, 0.15, 0.04, PAINT.accent);
    for (const [x, r] of [[-0.95, 0.14], [-0.4, 0.2], [0.2, 0.27]] as const) g.cyl(x, 0.94, 0.15, r + 0.05, r + 0.05, 0.02, 10, STEEL).cyl(x, 0.96, 0.15, r, r, 0.01, 10, 0x141018);
    cork(g, 0.2, 0.97, 0.15, 0.18, 0.3);
    cork(g, 0.75, 0.94, -0.2, 0.14, 0.3);
    g.cyl(1.1, 0.94, 0.1, 0.16, 0.2, 0.3, 8, LEAF).cyl(1.1, 1.24, 0.1, 0.06, 0.06, 0.25, 8, PAPER);
  },
  // A test floor: a plate with a little hole, a tiny fence around it and a flag.
  rig: (g) => {
    g.box(0, 0, 0, 2, 0.14, 2, STEEL).cyl(0, 0.14, 0, 0.62, 0.62, 0.03, 14, YELLOW).cyl(0, 0.17, 0, 0.45, 0.45, 0.02, 14, 0x141018);
    for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]] as const) g.box(x, 0.14, z, 0.1, 0.45, 0.1, RED);
    g.box(-0.9, 0.55, -0.9, 0.05, 0.5, 0.05, DARK).box(-0.66, 0.85, -0.9, 0.45, 0.22, 0.04, RED);
    cork(g, 0.55, 0.14, 0.5, 0.17, 0.3);
  },
  // A long table of the canteen, with plates and a bottle.
  table: (g) => {
    for (const x of [-1.6, 1.6]) g.box(x, 0, 0, 0.14, 0.72, 1.3, DARK);
    g.box(0, 0.72, 0, 3.6, 0.12, 1.6, CREAM).box(0, 0.84, 0, 3.6, 0.015, 0.5, PAINT.accent);
    for (const [x, z] of [[-1.1, -0.5], [0, 0.5], [1.1, -0.5]] as const) g.cyl(x, 0.84, z, 0.26, 0.26, 0.04, 10, PAPER).cyl(x, 0.88, z, 0.13, 0.13, 0.08, 6, ORANGE);
    g.cyl(0.6, 0.85, 0, 0.09, 0.11, 0.42, 6, GREEN);
  },
  chair: (g) => {
    for (const x of [-0.25, 0.25]) for (const z of [-0.25, 0.25]) g.box(x, 0, z, 0.07, 0.45, 0.07, DARK);
    g.box(0, 0.45, 0, 0.66, 0.12, 0.66, PAINT.accent).box(0, 0.57, 0.28, 0.66, 0.6, 0.1, PAINT.accent);
  },
  // The counter, with pots, a till and a tray of rolls.
  counter: (g) => {
    g.box(0, 0, 0, 5.2, 1, 1.3, PAINT.accent).box(0, 1, 0, 5.2, 0.1, 1.4, CREAM);
    for (const x of [-1.9, -1]) g.cyl(x, 1.1, 0, 0.36, 0.34, 0.45, 10, STEEL).cyl(x, 1.55, 0, 0.3, 0.3, 0.04, 10, x < -1.5 ? ORANGE : GREEN);
    g.box(0.4, 1.1, 0, 1.3, 0.08, 0.8, PAPER);
    for (const x of [0.05, 0.4, 0.75]) g.ball(x, 1.3, 0, 0.17, 0.14, 0.24, CORK);
    g.box(1.95, 1.1, 0, 0.7, 0.35, 0.6, DARK).box(1.95, 1.45, -0.15, 0.6, 0.3, 0.1, YELLOW, 0, GLOW.always);
  },
  vending: (g) => {
    g.box(0, 0, 0, 1.4, 2.3, 1.1, RED).box(-0.2, 0.7, 0.56, 0.85, 1.4, 0.04, ICE, 0, GLOW.always);
    for (const y of [0.85, 1.3, 1.75]) for (const x of [-0.45, -0.2, 0.05]) g.box(x, y, 0.6, 0.18, 0.26, 0.03, y > 1.5 ? ORANGE : y > 1 ? GREEN : YELLOW);
    g.box(0.45, 1.1, 0.57, 0.3, 0.7, 0.04, DARK).box(0, 0.2, 0.57, 1, 0.3, 0.04, DARK).box(0, 2.3, 0, 1.3, 0.1, 1, CREAM);
  },
  locker: (g) => {
    for (const [x, hex] of [[-0.8, PAINT.accent], [0, STEEL], [0.8, PAINT.accent]] as const) {
      g.box(x, 0, 0, 0.77, 1.9, 0.75, hex).box(x, 1.45, 0.39, 0.45, 0.2, 0.02, DARK).box(x + 0.22, 0.95, 0.39, 0.08, 0.2, 0.03, YELLOW);
    }
    g.ball(-0.6, 2.05, 0, 0.3, 0.2, 0.3, YELLOW).box(0.6, 1.9, 0, 0.55, 0.3, 0.45, RED);
  },
  // A desk of the open office: a screen, keys, a mug.
  workdesk: (g) => {
    for (const x of [-0.9, 0.9]) g.box(x, 0, 0, 0.12, 0.75, 1, DARK);
    g.box(0, 0.75, 0, 2, 0.1, 1.2, PAPER).box(0, 0.85, -0.55, 2, 0.14, 0.1, PAINT.accent);
    screen(g, -0.1, 0.85, -0.25, 0.9);
    g.box(-0.1, 0.85, 0.25, 0.75, 0.05, 0.3, DARK).cyl(0.65, 0.85, 0.2, 0.11, 0.11, 0.22, 6, RED).box(-0.72, 0.85, 0.1, 0.35, 0.08, 0.5, YELLOW);
  },
  // The desk of the control room: three screens and a row of lamps.
  console: (g) => {
    g.box(0, 0, 0, 2.8, 0.85, 1.4, DARK).box(0, 0.85, 0.15, 2.8, 0.1, 1.05, STEEL);
    for (const x of [-0.9, 0, 0.9]) screen(g, x, 0.95, -0.4, 0.85);
    for (let k = 0; k < 7; k++) g.box(-1.05 + k * 0.35, 0.95, 0.4, 0.14, 0.07, 0.14, k % 3 === 0 ? RED : k % 3 === 1 ? YELLOW : LEAF, 0, GLOW.always);
  },
  plant: (g) => {
    g.cyl(0, 0, 0, 0.26, 0.34, 0.5, 8, BRICK).ball(0, 0.85, 0, 0.45, 0.45, 0.45, GREEN).ball(0.12, 1.25, -0.08, 0.28, 0.3, 0.28, LEAF);
  },
  copier: (g) => {
    g.box(0, 0, 0, 1.6, 0.9, 1.2, CREAM).box(0, 0.9, -0.15, 1.5, 0.35, 0.85, STEEL).box(0, 1.25, -0.2, 1.3, 0.08, 0.7, DARK);
    g.box(-0.3, 0.9, 0.4, 0.7, 0.04, 0.35, PAPER).box(0.5, 0.9, 0.42, 0.35, 0.1, 0.25, LEAF, 0, GLOW.always);
  },
  // The long table of the meeting, with the papers of everyone who sits there.
  meeting: (g) => {
    for (const x of [-2.3, 2.3]) g.box(x, 0, 0, 0.6, 0.75, 1.4, DARK);
    g.box(0, 0.75, 0, 6.4, 0.16, 2.8, DARKCORK).box(0, 0.91, 0, 5.6, 0.02, 1.9, WOOD);
    for (const x of [-2.4, -0.8, 0.8, 2.4]) for (const z of [-0.9, 0.9]) g.box(x, 0.93, z, 0.55, 0.04, 0.7, PAPER).cyl(x + 0.42, 0.93, z, 0.1, 0.1, 0.2, 6, ICE);
    g.cyl(0, 0.93, 0, 0.45, 0.45, 0.06, 12, NAVY).cyl(0, 0.99, 0, 0.2, 0.2, 0.3, 8, CORK);
  },
  // A board with the plan of the city, leaning back to be read from above, and a hole drawn on it.
  plan: (g) => {
    for (const x of [-1.2, 1.2]) g.box(x, 0, 0, 0.1, 0.9, 0.5, DARK);
    g.box(0, 0.9, 0, 2.8, 0.12, 0.6, PAPER);
    for (const x of [-0.9, -0.3, 0.4, 1]) g.box(x, 1.03, 0, 0.07, 0.01, 0.56, STEEL);
    g.box(0, 1.03, 0.06, 2.7, 0.01, 0.07, STEEL).box(-0.6, 1.03, -0.17, 0.4, 0.02, 0.18, ORANGE).box(0.72, 1.03, -0.15, 0.38, 0.02, 0.2, LEAF);
    g.cyl(0.1, 1.04, 0.02, 0.27, 0.27, 0.02, 12, RED).cyl(0.1, 1.06, 0.02, 0.19, 0.19, 0.01, 12, 0x141018);
  },
  // Boxes of paper, one without its lid.
  boxes: (g) => {
    parcel(g, -0.22, 0, 0, 0.72, 0.5, 0.85, 0xc79a66);
    parcel(g, 0.34, 0, 0.05, 0.45, 0.42, 0.7, PAPER);
    g.box(-0.2, 0.52, 0, 0.6, 0.35, 0.7, 0xd8b98a).box(-0.2, 0.87, 0, 0.5, 0.04, 0.6, PAPER);
  },
  bin: (g) => {
    g.cyl(0, 0, 0, 0.24, 0.32, 0.7, 8, STEEL, 0, 0, false).cyl(0, 0.55, 0, 0.3, 0.3, 0.05, 8, DARK).ball(0.05, 0.68, 0, 0.2, 0.14, 0.2, PAPER);
  },
  lamp: (g) => {
    g.cyl(0, 0, 0, 0.28, 0.28, 0.06, 8, DARK).box(0, 0.06, 0, 0.07, 1.4, 0.07, STEEL).cyl(0, 1.4, 0, 0.3, 0.16, 0.3, 10, YELLOW, 0, GLOW.always);
  },
  // A stool with a cup, and the papers that slid off it.
  papers: (g) => {
    g.box(0, 0, 0, 0.12, 0.5, 0.12, DARK).box(0, 0.5, 0, 0.55, 0.08, 0.55, WOOD).cyl(0.1, 0.58, 0.08, 0.1, 0.09, 0.2, 6, RED);
    g.box(-0.2, 0, 0.2, 0.45, 0.04, 0.4, PAPER).box(0.22, 0.04, -0.2, 0.4, 0.04, 0.45, PAPER).box(-0.1, 0.58, -0.1, 0.25, 0.06, 0.3, PAPER);
  },
  tools: (g) => {
    g.box(0, 0, 0, 1.1, 0.4, 0.65, RED).box(0, 0.4, 0, 1, 0.06, 0.55, DARK).box(0, 0.46, 0, 0.55, 0.25, 0.08, STEEL);
    g.box(-0.3, 0.46, 0.18, 0.4, 0.08, 0.1, YELLOW).box(0.3, 0.46, -0.18, 0.4, 0.08, 0.1, BLUE);
  },
  sofa: (g) => {
    g.box(0, 0, 0, 3, 0.4, 1.3, DARK).box(0, 0.4, -0.45, 3, 0.7, 0.4, PAINT.accent);
    for (const x of [-1.35, 1.35]) g.box(x, 0.4, 0.15, 0.3, 0.4, 0.95, PAINT.accent);
    for (const x of [-0.65, 0.65]) g.box(x, 0.4, 0.15, 1.05, 0.18, 0.9, PAINT.accent);
    g.box(-0.8, 0.58, -0.1, 0.5, 0.4, 0.2, YELLOW);
  },
  // A golden cork on its column.
  trophy: (g) => {
    g.box(0, 0, 0, 1.2, 0.15, 1.2, NAVY).box(0, 0.15, 0, 0.7, 0.9, 0.7, CREAM).box(0, 1.05, 0, 0.9, 0.12, 0.9, NAVY);
    g.cyl(0, 1.17, 0, 0.26, 0.3, 0.45, 10, YELLOW, 0, GLOW.always).cyl(0, 1.62, 0, 0.36, 0.38, 0.18, 10, RED).cyl(0, 1.8, 0, 0.36, 0.4, 0.3, 10, YELLOW, 0, GLOW.always);
  },
  // A piece of solid partition cut open as in a doll's house: skirting, body, and the light top that draws the plan.
  wall: (g) => partition(g, 1.1),
  // The wall behind a room, twice as high.
  backwall: (g) => partition(g, 2.2),
  // And one of glass, between posts, under the same light top.
  pane: (g) => {
    for (const x of [-1.9, 1.9]) g.box(x, 0, 0, 0.16, 1.08, 0.24, PAINT.wall);
    g.box(0, 0, 0, 4.08, 0.3, 0.28, PAINT.wall).box(0, 0.3, 0, 3.7, 0.78, 0.06, ICE).box(0, 1.08, 0, 4.08, 0.12, 0.28, PAINT.top);
  },
  // The post at either side of a doorway.
  jamb: (g) => {
    g.box(0, 0, 0, 0.46, 0.3, 0.46, PAINT.skirt).box(0, 0.3, 0, 0.38, 2, 0.38, PAINT.accent).box(0, 2.3, 0, 0.5, 0.18, 0.5, PAINT.top);
  },
  // Two brass posts and the sagging rope that nobody queues at.
  rope: (g) => {
    for (const x of [-0.95, 0.95]) g.cyl(x, 0, 0, 0.19, 0.19, 0.08, 8, GOLD).cyl(x, 0.08, 0, 0.06, 0.06, 0.9, 6, GOLD).ball(x, 1.05, 0, 0.11, 0.11, 0.11, GOLD);
    for (const [x, y] of [[-0.68, 0.82], [-0.28, 0.7], [0.12, 0.68], [0.52, 0.74], [0.78, 0.86]] as const) g.box(x, y, 0, 0.42, 0.14, 0.14, PAINT.accent);
  },
  // The clock of the house, its face turned up. It is always five to five.
  clock: (g) => {
    g.box(0, 0, 0, 0.14, 1, 0.14, DARK).cyl(0, 1, 0, 0.55, 0.55, 0.1, 14, PAINT.accent).cyl(0, 1.1, 0, 0.45, 0.45, 0.02, 14, PAPER);
    g.box(0.11, 1.13, 0.07, 0.26, 0.02, 0.07, DARK).box(0, 1.13, -0.17, 0.07, 0.02, 0.36, DARK).cyl(0, 1.14, 0, 0.06, 0.06, 0.03, 6, RED);
    for (const [x, z] of [[0, -0.37], [0.37, 0], [0, 0.37], [-0.37, 0]] as const) g.box(x, 1.12, z, 0.06, 0.01, 0.06, DARK);
  },
  // A framed picture of the hole, struck through.
  picture: (g) => {
    for (const x of [-0.55, 0.55]) g.box(x, 0, 0, 0.1, 0.75, 0.4, DARK);
    g.box(0, 0.75, 0, 1.5, 0.1, 0.6, GOLD).box(0, 0.85, 0, 1.3, 0.02, 0.46, PAPER).cyl(0, 0.87, 0, 0.18, 0.18, 0.01, 10, HOLE);
    for (let k = -3; k <= 3; k++) g.box(k * 0.09, 0.885, -k * 0.06, 0.13, 0.02, 0.09, RED);
  },
  // A coat that somebody left, and the hat above it.
  coatstand: (g) => {
    g.cyl(0, 0, 0, 0.4, 0.4, 0.08, 8, DARK).box(0, 0.08, 0, 0.09, 1.7, 0.09, DARKCORK);
    g.box(0, 1.55, 0, 0.9, 0.07, 0.07, DARKCORK).box(0, 1.55, 0, 0.07, 0.07, 0.9, DARKCORK);
    g.box(0.24, 0.7, 0.05, 0.42, 0.9, 0.34, PAINT.accent, 0, 0, 0.7);
    g.cyl(0, 1.78, 0, 0.32, 0.32, 0.06, 10, DARK).cyl(0, 1.84, 0, 0.2, 0.18, 0.2, 10, DARK);
  },
  // A stand with three umbrellas, one opened indoors to dry.
  umbrellas: (g) => {
    g.cyl(0, 0, 0, 0.22, 0.26, 0.6, 8, STEEL);
    for (const [x, z, hex] of [[-0.08, -0.08, RED], [0.1, 0.02, NAVY]] as const) g.box(x, 0.6, z, 0.06, 0.55, 0.06, DARK).box(x, 0.72, z, 0.14, 0.3, 0.14, hex);
    g.box(0, 0.6, 0.06, 0.05, 0.5, 0.05, DARK).cyl(0, 1.1, 0, 0.45, 0.05, 0.26, 8, YELLOW).ball(0, 1.4, 0, 0.07, 0.07, 0.07, DARK);
  },
  // A cake on its little table, one slice missing and the knife beside it.
  cake: (g) => {
    g.cyl(0, 0, 0, 0.3, 0.3, 0.06, 8, DARK).box(0, 0.06, 0, 0.14, 0.64, 0.14, DARK).cyl(0, 0.7, 0, 0.68, 0.68, 0.08, 14, PAINT.accent).cyl(0, 0.78, 0, 0.56, 0.56, 0.02, 14, PAPER);
    pie(g, 0, 0.8, 0, 0.44, 0.34, 9, 2, 0xf6c7cf, 0xfff4f6);
    for (const [x, z] of [[-0.2, -0.08], [0.02, -0.26], [-0.22, 0.18], [0.05, 0.2]] as const) g.ball(x, 1.17, z, 0.06, 0.06, 0.06, RED);
    g.box(0.4, 0.8, -0.24, 0.3, 0.02, 0.06, STEEL);
  },
  // Every mug of the floor, built into a tower.
  mugs: (g) => {
    g.box(0, 0, 0, 0.9, 0.5, 0.9, DARKCORK);
    const hex = [RED, BLUE, YELLOW, PAPER, GREEN];
    let n = 0;
    for (const [y, k] of [[0.5, 3], [0.74, 2], [0.98, 1]] as const) {
      for (let i = 0; i < k; i++) for (let j = 0; j < k; j += k === 3 ? 2 : 1) g.cyl((i - (k - 1) / 2) * 0.27, y, (j - (k - 1) / 2) * 0.27, 0.11, 0.12, 0.23, 6, hex[n++ % 5]!);
    }
    g.cyl(0.06, 1.21, 0.03, 0.1, 0.11, 0.2, 6, ORANGE);
  },
  // Slippers, kicked off on their mat.
  slippers: (g) => {
    g.box(0, 0, 0, 0.86, 0.04, 0.76, PAINT.accent);
    for (const [x, z] of [[-0.2, -0.04], [0.2, 0.08]] as const) {
      g.box(x, 0.04, z, 0.28, 0.08, 0.56, 0xf4a9b8).box(x, 0.12, z - 0.15, 0.3, 0.14, 0.24, 0xe86f8a).ball(x, 0.28, z - 0.15, 0.08, 0.07, 0.08, PAPER);
    }
  },
  // Somebody's helmet, put to use as a flower pot.
  helmet: (g) => {
    g.cyl(0, 0, 0, 0.52, 0.52, 0.08, 12, YELLOW).cyl(0, 0.08, 0, 0.42, 0.34, 0.34, 12, YELLOW).cyl(0, 0.42, 0, 0.34, 0.34, 0.03, 12, 0x6b4a32);
    g.cyl(0, 0.45, 0, 0.13, 0.13, 0.5, 8, GREEN).ball(0, 0.95, 0, 0.13, 0.14, 0.13, GREEN);
    for (const s of [-1, 1]) g.box(s * 0.2, 0.62, 0, 0.18, 0.11, 0.11, GREEN).box(s * 0.27, 0.66, 0, 0.11, 0.24, 0.11, GREEN);
    g.ball(0, 1.12, 0, 0.09, 0.09, 0.09, 0xf06a9a);
  },
  // The first cork of the house, under an open frame of glass.
  corkcase: (g) => {
    g.box(0, 0, 0, 1, 0.8, 1, DARK).box(0, 0.8, 0, 1.14, 0.08, 1.14, GOLD).box(0, 0.88, 0, 0.8, 0.06, 0.8, PAINT.accent);
    cork(g, 0, 0.94, 0, 0.27, 0.48);
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) g.box(x, 0.88, z, 0.06, 0.8, 0.06, ICE);
    for (const s of [-0.5, 0.5]) g.box(0, 1.68, s, 1.06, 0.05, 0.06, ICE).box(s, 1.68, 0, 0.06, 0.05, 0.94, ICE);
  },
  // A fan that still turns, as far as one can tell.
  fan: (g) => {
    g.cyl(0, 0, 0, 0.36, 0.36, 0.1, 10, DARK).box(0, 0.1, 0, 0.1, 0.8, 0.1, STEEL);
    g.roll(0, 1.2, 0, 0.5, 0.08, 14, STEEL).roll(0, 1.2, 0.07, 0.42, 0.02, 14, ICE);
    g.box(0, 1.2, 0.1, 0.16, 0.4, 0.03, PAINT.accent).box(-0.2, 1, 0.1, 0.32, 0.16, 0.03, PAINT.accent).box(0.2, 1, 0.1, 0.32, 0.16, 0.03, PAINT.accent);
    g.roll(0, 1.2, 0.14, 0.11, 0.08, 8, DARK);
  },
  // A bucket under a drip from the ceiling.
  bucket: (g) => {
    g.cyl(0, 0, 0, 0.52, 0.52, 0.02, 14, WATER).cyl(0, 0.02, 0, 0.3, 0.42, 0.55, 10, STEEL, 0, 0, false).cyl(0, 0.45, 0, 0.39, 0.39, 0.02, 10, WATER);
    g.box(-0.42, 0.57, 0, 0.05, 0.28, 0.05, DARK).box(0.42, 0.57, 0, 0.05, 0.28, 0.05, DARK).box(0, 0.83, 0, 0.9, 0.05, 0.05, DARK);
    g.ball(0.08, 1.25, 0.05, 0.07, 0.12, 0.07, WATER);
  },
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
    for (const z of [-1.55, 1.55]) for (const x of [-0.44, 0.44]) g.box(x, 0, z, 0.1, 2, 0.1, PAINT.accent);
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
    for (const y of [0.15, 0.68, 1.21]) g.box(0, y, 0.38, 1.8, 0.42, 0.06, y > 1 ? PAINT.accent : ROOF).box(0, y + 0.22, 0.43, 0.5, 0.08, 0.05, DARK);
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

/** Metres of the outer walls: the far one, the two at the sides, and the one towards the camera. */
const FAR = 2.4;
const SIDE = 1.1;
const NEAR = 0.5;
const THICK = 0.6;
/** Height of the sign of the house over the far wall. */
const SIGN = 2.4;

/** A stretch of outer wall in the colours of the area it closes. Its light top is as wide as the wall. */
function wall(g: Geo, x: number, z: number, w: number, d: number, h: number, look: Look): void {
  const foot = Math.min(0.4, h * 0.4);
  const cap = 0.14;
  g.box(x, 0, z, w, foot, d, look.skirt).box(x, foot, z, w - 0.08, h - foot - cap, d - 0.08, look.wall).box(x, h - cap, z, w, cap, d, topOf(look.wall));
}

/** The stretches of one edge from `lo` to `hi`: one for each area that lies on it, the house's own in between. */
function stretches(lo: number, hi: number, on: readonly Area[], ends: (a: Area) => [number, number]): [number, number, Look][] {
  const out: [number, number, Look][] = [];
  let at = lo;
  for (const a of [...on].sort((p, q) => ends(p)[0] - ends(q)[0])) {
    const [from, to] = ends(a);
    if (from > at + 0.01) out.push([at, from, HOUSE]);
    const start = Math.max(at, from);
    if (to > start + 0.01) out.push([start, to, LOOKS[a.id]]);
    at = Math.max(at, to);
  }
  if (hi > at + 0.01) out.push([at, hi, HOUSE]);
  return out;
}

/** The walls of a floor, and what hangs on the far one. */
export function walls(floor: Floor): BufferGeometry {
  const g = new Geo();
  const wide = floor.w / 2 + THICK / 2;
  const deep = floor.d / 2 + THICK / 2;
  const areas = floor.areas ?? [];
  const across = (a: Area): [number, number] => [a.x0, a.x1];
  const along = (a: Area): [number, number] => [a.z0, a.z1];
  const edge = floor.w / 2 + THICK;
  for (const [from, to, look] of stretches(-edge, edge, areas.filter((a) => a.z0 <= -floor.d / 2), across)) wall(g, (from + to) / 2, -deep, to - from, THICK, FAR, look);
  for (const s of [-1, 1]) {
    for (const [from, to, look] of stretches(-floor.d / 2, floor.d / 2, areas.filter((a) => (s < 0 ? a.x0 <= -floor.w / 2 : a.x1 >= floor.w / 2)), along)) {
      wall(g, s * wide, (from + to) / 2, THICK, to - from, SIDE, look);
    }
  }
  const { door } = floor;
  const gap = door ? [door.x - door.half, door.x + door.half] : [0, 0];
  for (const [lo, hi] of [[-edge, gap[0]!], [gap[1]!, edge]] as const) {
    for (const [from, to, look] of stretches(lo, hi, areas.filter((a) => a.z1 >= floor.d / 2 && a.x1 > lo && a.x0 < hi), across)) wall(g, (from + to) / 2, deep, to - from, THICK, NEAR, look);
  }
  // The way out has a frame in the colours of the house.
  if (door) for (const s of [-1, 1]) g.box(door.x + s * (door.half + 0.25), 0, deep, 0.5, 1.4, THICK + 0.1, YELLOW).box(door.x + s * (door.half + 0.25), 1.4, deep, 0.3, 0.3, 0.3, ORANGE, 0, GLOW.always);
  const face = -floor.d / 2 + 0.04;
  for (let x = -floor.w / 2 + 4; x < floor.w / 2 - 2; x += 4.8) g.box(x, 0.9, face, 2.4, 0.95, 0.08, ICE, 0, GLOW.always);
  // Pipes from the furnaces, and the sign of the house: the largest cork of all.
  for (const s of [-1, 1]) g.roll(s * floor.w * 0.3, 2.1, -floor.d / 2 + 0.3, 0.18, floor.w * 0.25, 8, STEEL, 0, true);
  g.box(0, SIGN, -deep, 5.4, 0.35, 1.2, NAVY).cyl(0, SIGN + 0.35, -deep, 1.3, 1.42, 1, 14, CORK).cyl(0, SIGN + 1.35, -deep, 1.46, 1.5, 0.4, 14, RED).cyl(0, SIGN + 1.75, -deep, 1.48, 1.62, 0.8, 14, CORK);
  for (const [x, z] of [[0.7, 0.3], [-0.5, 0.75], [-0.75, -0.5], [0.35, -0.75]] as const) g.cyl(x, SIGN + 2.53, -deep + z, 0.2, 0.16, 0.08, 6, DARKCORK);
  return g.build();
}

/** The lamp over the door of the boss: a post beside the shutter, which stays when the shutter goes down. */
export function lamp(floor: Floor, open: boolean): BufferGeometry {
  const g = new Geo();
  const v = floor.vault!;
  const x = (v.x0 + v.x1) / 2 + 3.25;
  const z = v.z1 + 0.35;
  g.box(x, 0, z, 0.2, 3, 0.2, NAVY).cyl(x, 3, z, 0.42, 0.42, 0.12, 12, YELLOW).ball(x, 3.3, z, 0.34, 0.34, 0.34, open ? 0x57d46a : 0xe5483c, 0, GLOW.always);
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
