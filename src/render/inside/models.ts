/**
 * What stands in the hall of the cork foundry, from the same shapes and in the same colours as the city. Each model
 * stands on 0 and stays within the half sizes of its kind, see `THINGS`. They are read from above, so what a thing
 * is has to be seen on its top.
 */
import type { BufferGeometry } from 'three';
import type { Floor, ThingKind } from '../../sim/inside/layout';
import { boxed, type Side } from '../../sim/inside/plan';
import { Geo, GLOW } from '../geometry';
import { CREAM, ICE, RED, YELLOW } from '../models/parts';
import { HOUSE, isYard, LOOKS, PAINT, topOf, type Look } from './looks';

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

/** The two heights of a partition, and how thick it is on top, where one sees it. */
const LOW = 1.1;
const HIGH = 2.3;
const BROAD = 0.56;

/** Skirting, body and the flat light top, `h` metres in all. The top is the widest, so no two faces share a plane. */
function partition(g: Geo, h: number, w = PIECE): void {
  g.box(0, 0, 0, w, 0.26, 0.5, PAINT.skirt).box(0, 0.26, 0, w - 0.02, h - 0.38, 0.42, PAINT.wall).box(0, h - 0.12, 0, w, 0.12, BROAD, PAINT.top);
}

/** A round clock flat on a wall, at five to five. */
function wallclock(g: Geo, x: number, y: number, z: number): void {
  g.roll(x, y, z, 0.42, 0.06, 14, DARK).roll(x, y, z + 0.02, 0.34, 0.06, 14, PAPER);
  g.box(x + 0.08, y - 0.1, z + 0.055, 0.22, 0.05, 0.02, DARK).box(x - 0.03, y, z + 0.055, 0.05, 0.27, 0.02, DARK);
}

/** A framed picture on a wall, `w` by `h`. */
function framed(g: Geo, x: number, y: number, z: number, w: number, h: number, frame: number, ground: number): void {
  g.box(x, y, z, w, h, 0.06, frame).box(x, y + 0.08, z + 0.02, w - 0.16, h - 0.16, 0.06, ground);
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
  wall: (g) => partition(g, LOW),
  // These two are drawn with the models of `wall` and `backwall`, see `AS` in scene.ts.
  stub: (g) => partition(g, LOW, PIECE / 2),
  slope: (g) => g.box(0, 0, 0, 2.06, HIGH, 2.06, PAINT.wall),
  // The largest stamp of the house, taller than any wall, on its pad: one steers by it.
  giant: (g) => {
    g.cyl(0, 0, 0, 3, 2.9, 0.4, 16, NAVY).cyl(0, 0.4, 0, 2.6, 2.6, 0.12, 16, YELLOW).cyl(0, 0.52, 0, 2.3, 2.3, 0.1, 16, RED);
    g.cyl(0, 1.3, 0, 2, 2, 0.7, 14, NAVY).cyl(0, 2, 0, 1.8, 0.7, 0.8, 14, YELLOW).cyl(0, 2.8, 0, 0.6, 0.6, 1.8, 8, WOOD).ball(0, 5.2, 0, 1.15, 0.95, 1.15, RED);
    for (const s of [-1, 1]) g.box(s * 2.5, 0.4, 0, 0.4, 3.4, 0.5, STEEL).box(s * 1.5, 3.5, 0, 2.2, 0.3, 0.4, STEEL);
  },
  // The first cork that was ever too large, on its pedestal.
  greatcork: (g) => {
    g.cyl(0, 0, 0, 2.6, 2.6, 0.35, 16, NAVY).cyl(0, 0.35, 0, 2.2, 2.2, 0.5, 14, CREAM).cyl(0, 0.85, 0, 2.3, 2.3, 0.12, 14, GOLD);
    g.cyl(0, 0.97, 0, 1.35, 1.55, 2.4, 14, CORK).cyl(0, 3.37, 0, 1.62, 1.62, 0.5, 14, RED).cyl(0, 3.87, 0, 1.9, 1.75, 1.3, 14, CORK);
    for (const [x, z, r] of [[0.8, 0.5, 0.3], [-0.6, 0.8, 0.24], [-0.7, -0.6, 0.34]] as const) g.cyl(x, 5.17, z, r, r, 0.04, 6, DARKCORK);
  },
  // The wall behind a room, twice as high.
  backwall: (g) => partition(g, HIGH),
  // The same with two pictures and the clock of the house. One picture is of the hole, struck through.
  gallery: (g) => {
    partition(g, HIGH);
    framed(g, -1.15, 0.75, 0.24, 1.25, 1.05, GOLD, PAPER);
    g.roll(-1.15, 1.27, 0.29, 0.28, 0.05, 12, HOLE);
    for (let k = -3; k <= 3; k++) g.box(-1.15 + k * 0.11, 1.21 + k * 0.1, 0.325, 0.15, 0.12, 0.02, RED);
    wallclock(g, 0.25, 1.35, 0.24);
    framed(g, 1.35, 0.85, 0.24, 0.95, 0.85, DARK, ICE);
    g.box(1.35, 0.95, 0.3, 0.75, 0.25, 0.02, LEAF).box(1.5, 1.2, 0.3, 0.2, 0.2, 0.02, ORANGE);
  },
  // With two boards, full of what a room collects.
  shelfwall: (g) => {
    partition(g, HIGH);
    for (const [y, k] of [[0.75, 0], [1.4, 1]] as const) {
      g.box(0, y, 0.26, 3.5, 0.08, 0.16, WOOD);
      const hex = [RED, BLUE, YELLOW, GREEN, CREAM, ORANGE];
      for (let j = 0; j < 7; j++) if ((j + k * 2) % 4 !== 3) g.box(-1.45 + j * 0.48, y + 0.08, 0.26, 0.3 - (j % 3) * 0.05, 0.42 - ((j + k) % 3) * 0.08, 0.13, hex[(j + k * 3) % 6]!);
    }
  },
  // With a pale board on which every tool has its place, and one is missing.
  toolwall: (g) => {
    partition(g, HIGH);
    g.box(0, 0.6, 0.23, 3.6, 1.45, 0.06, CREAM);
    const z = 0.29;
    g.box(-1.5, 0.8, z, 0.1, 0.8, 0.06, WOOD).box(-1.5, 1.55, z, 0.42, 0.22, 0.07, STEEL);
    g.box(-0.95, 0.75, z, 0.12, 0.9, 0.06, BLUE).box(-0.95, 1.6, z, 0.34, 0.12, 0.06, BLUE);
    g.box(-0.2, 1.15, z, 0.85, 0.3, 0.05, STEEL).box(-0.72, 1.1, z, 0.24, 0.42, 0.07, ORANGE);
    g.box(0.55, 0.8, z, 0.1, 0.5, 0.06, STEEL).box(0.55, 1.3, z, 0.16, 0.42, 0.07, RED);
    g.box(1, 0.8, z, 0.1, 0.4, 0.06, STEEL).box(1, 1.2, z, 0.16, 0.4, 0.07, YELLOW);
    g.roll(1.48, 1.35, z, 0.26, 0.06, 10, DARK).roll(1.48, 1.35, z + 0.01, 0.13, 0.06, 8, CREAM);
  },
  // And one of glass, between posts, under the same light top.
  pane: (g) => {
    for (const x of [-1.9, 1.9]) g.box(x, 0, 0, 0.2, LOW - 0.02, 0.42, PAINT.wall);
    g.box(0, 0, 0, PIECE, 0.3, 0.5, PAINT.wall).box(0, 0.3, 0, 3.7, LOW - 0.42, 0.06, ICE).box(0, LOW - 0.12, 0, PIECE, 0.12, BROAD, PAINT.top);
  },
  // The post at either side of a doorway.
  jamb: (g) => {
    g.box(0, 0, 0, 0.56, 0.3, 0.56, PAINT.skirt).box(0, 0.3, 0, 0.46, 2.05, 0.46, PAINT.accent).box(0, 2.35, 0, 0.58, 0.16, 0.58, PAINT.top);
  },
  // A tray with its post, a curtain half drawn and the water that nobody turned off.
  shower: (g) => {
    g.box(0, 0, 0, 1.8, 0.16, 1.8, PAPER).box(0, 0.16, 0, 1.5, 0.02, 1.5, WATER);
    g.box(0, 0.16, -0.8, 1.8, 1.7, 0.12, ICE).box(-0.84, 0.16, 0.05, 0.1, 1.7, 1.6, PAINT.accent);
    g.box(0, 0.18, -0.65, 0.08, 2, 0.08, STEEL).box(0, 2.1, -0.4, 0.08, 0.08, 0.5, STEEL).cyl(0, 2, -0.15, 0.24, 0.12, 0.1, 10, STEEL);
    for (const [x, z] of [[-0.1, -0.2], [0.1, -0.1], [0, -0.25]] as const) g.box(x, 0.2, z, 0.03, 1.8, 0.03, WATER);
    g.box(0.35, 0.18, 0.35, 0.3, 0.12, 0.2, YELLOW).ball(0.35, 0.36, 0.33, 0.08, 0.08, 0.08, YELLOW);
  },
  // Two bowls under a long mirror.
  basin: (g) => {
    g.box(0, 0, 0, 2.3, 0.8, 0.75, PAINT.accent).box(0, 0.8, 0, 2.4, 0.1, 0.9, PAPER);
    for (const x of [-0.6, 0.6]) g.cyl(x, 0.9, 0.08, 0.34, 0.34, 0.03, 12, STEEL).cyl(x, 0.93, 0.08, 0.27, 0.27, 0.01, 12, WATER).box(x, 0.9, -0.28, 0.08, 0.26, 0.08, DARK);
    g.box(0, 1.15, -0.4, 2.2, 0.8, 0.06, DARK).box(0, 1.22, -0.37, 2.06, 0.66, 0.04, ICE, 0, GLOW.always).box(0, 0.9, 0.1, 0.2, 0.16, 0.14, RED);
  },
  // A cart that was left standing with its load.
  trolley: (g) => {
    for (const x of [-0.8, 0.7]) for (const z of [-0.45, 0.45]) g.roll(x, 0.16, z, 0.16, 0.1, 8, DARK);
    g.box(-0.05, 0.3, 0, 1.9, 0.12, 1.1, BLUE).box(1, 0.42, 0, 0.08, 0.85, 1, STEEL);
    parcel(g, -0.5, 0.42, 0.1, 0.75, 0.55, 0.75);
    parcel(g, 0.35, 0.42, -0.1, 0.7, 0.4, 0.8, 0xb98552);
    parcel(g, -0.4, 0.97, 0.05, 0.5, 0.35, 0.5, PAPER);
  },
  // A large machine with its hood off, taken to pieces on a cloth. Somebody will know where they go.
  wreck: (g) => {
    g.box(0, 0, 0, 6.2, 0.03, 4.2, 0x6f8fb0).box(-0.9, 0.03, -0.7, 3.6, 0.7, 2.4, NAVY).box(-0.9, 0.73, -0.7, 3.3, 0.06, 2.1, DARK);
    for (const [x, z] of [[-2.4, -1.6], [0.6, -1.6], [-2.4, 0.2], [0.6, 0.2]] as const) g.box(x, 0.73, z, 0.3, 1.4, 0.3, YELLOW);
    g.box(-0.9, 2.1, -1.6, 3.4, 0.3, 0.4, YELLOW).roll(-1.6, 1.15, -0.6, 0.55, 0.3, 10, STEEL).roll(-0.4, 1.05, -0.5, 0.4, 0.3, 8, ORANGE).cyl(0.3, 0.79, -0.9, 0.3, 0.3, 0.6, 8, RED);
    // What came out of it: the hood, two wheels, a rod, a spring and a handful of nuts.
    g.box(2, 0.03, -1.1, 1.6, 0.5, 1.5, YELLOW).box(2, 0.53, -1.1, 1.3, 0.04, 1.2, DARK);
    g.cyl(1.7, 0.03, 0.7, 0.62, 0.62, 0.2, 12, STEEL).cyl(1.7, 0.23, 0.7, 0.25, 0.25, 0.05, 6, DARK).cyl(2.6, 0.03, 1.4, 0.4, 0.4, 0.2, 10, ORANGE).cyl(2.6, 0.23, 1.4, 0.15, 0.15, 0.04, 6, DARK);
    g.roll(-1.7, 0.2, 1.4, 0.13, 1.7, 6, STEEL, 0, true).roll(0.1, 0.22, 1.5, 0.2, 0.7, 6, RED, 0, true);
    for (const [x, z] of [[-0.6, 1.1], [0.9, 1.6]] as const) g.cyl(x, 0.03, z, 0.15, 0.15, 0.1, 6, DARK);
  },
  // A mountain of paper that has given way on one side.
  heap: (g) => {
    for (const [x, y, z, w, h, d, hex] of [
      [-0.2, 0, -0.15, 1.7, 0.4, 1.5, PAPER], [-0.3, 0.4, -0.2, 1.35, 0.35, 1.2, 0xf0e6cf], [-0.35, 0.75, -0.25, 1, 0.35, 0.95, PAPER], [-0.45, 1.1, -0.25, 0.7, 0.3, 0.7, 0xf0e6cf],
      [-0.5, 1.4, -0.3, 0.45, 0.06, 0.5, RED], [0.75, 0, 0.45, 0.7, 0.16, 0.8, 0xf0e6cf], [0.55, 0.16, 0.5, 0.6, 0.12, 0.6, PAPER], [0.95, 0, -0.5, 0.42, 0.1, 0.5, PAPER], [-0.5, 0, 0.85, 0.6, 0.1, 0.45, PAPER],
    ] as const) g.box(x, y, z, w, h, d, hex);
    g.box(0.1, 0.75, 0.32, 0.4, 0.05, 0.3, YELLOW).box(-0.1, 0.4, 0.5, 0.5, 0.05, 0.22, BLUE);
  },
  // The machine around which an office turns.
  coffee: (g) => {
    g.box(0, 0, 0, 2.6, 0.85, 0.9, PAINT.wall).box(0, 0.85, 0, 2.6, 0.1, 1, PAPER);
    g.box(-0.6, 0.95, -0.1, 1, 0.8, 0.65, RED).box(-0.6, 1.75, -0.1, 1.05, 0.08, 0.7, STEEL).box(-0.6, 1.05, 0.24, 0.8, 0.35, 0.04, DARK).box(-0.6, 1.5, 0.24, 0.5, 0.12, 0.04, LEAF, 0, GLOW.always);
    for (const [x, hex] of [[0.25, YELLOW], [0.55, BLUE], [0.85, RED]] as const) g.cyl(x, 0.95, 0.15, 0.13, 0.14, 0.22, 8, hex);
    g.cyl(0.85, 0.95, -0.22, 0.2, 0.24, 0.4, 8, 0x6b4a32);
  },
  // Pigeonholes: a letter in most of them, and one with far too many.
  pigeon: (g) => {
    g.box(0, 0, -0.08, 2.8, 1.8, 0.7, DARKCORK).box(0, 1.8, -0.05, 2.8, 0.1, 0.8, WOOD);
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 3; j++) {
        const x = -1.08 + i * 0.54;
        g.box(x, 0.18 + j * 0.54, 0.28, 0.44, 0.42, 0.02, DARK);
        if ((i + j * 2) % 4) g.box(x, 0.2 + j * 0.54, 0.31, 0.34, 0.12 + ((i * 3 + j) % 3) * 0.11, 0.06, (i + j) % 3 ? PAPER : YELLOW);
      }
    }
    g.box(0.5, 1.9, -0.05, 0.9, 0.3, 0.5, PAPER).box(-0.6, 1.9, 0, 0.6, 0.16, 0.45, RED);
  },
  // A piece of street with a real hole in it, a crane over it and the cork that hangs there.
  testbed: (g) => {
    g.box(0, 0, 0, 4.4, 0.3, 4.4, NAVY).box(0, 0.3, 0, 4.1, 0.06, 4.1, 0x6d7280);
    g.cyl(0, 0.36, 0.3, 1.35, 1.35, 0.05, 20, YELLOW).cyl(0, 0.41, 0.3, 1.12, 1.12, 0.02, 20, 0x141018);
    for (const x of [-1.7, 1.7]) g.box(x, 0.36, -1.5, 0.35, 2.6, 0.35, PAINT.accent);
    g.box(0, 2.9, -1.5, 3.8, 0.35, 0.45, PAINT.accent).box(0, 2.95, -0.7, 0.3, 0.25, 1.5, PAINT.accent).box(0, 2.35, 0, 0.06, 0.6, 0.06, DARK);
    g.cyl(0, 1.3, 0, 0.55, 0.62, 0.6, 12, CORK).cyl(0, 1.9, 0, 0.66, 0.66, 0.2, 12, RED).cyl(0, 2.1, 0, 0.62, 0.55, 0.3, 12, CORK);
    for (const [x, z] of [[-1.8, 1.8], [1.8, 1.8]] as const) g.cyl(x, 0.36, z, 0.2, 0.06, 0.6, 8, ORANGE);
  },
  // A range with four rings, two pots and something that boils over.
  stove: (g) => {
    g.box(0, 0, 0, 2.6, 0.9, 1.2, STEEL).box(0, 0.9, 0, 2.6, 0.08, 1.3, DARK).box(-0.6, 0.25, 0.6, 0.9, 0.45, 0.05, EMBER, 0, GLOW.always).box(0.65, 0.2, 0.6, 1, 0.55, 0.05, DARK);
    g.cyl(-0.75, 0.98, 0, 0.4, 0.4, 0.5, 12, RED).cyl(-0.75, 1.48, 0, 0.34, 0.34, 0.05, 12, PAPER).ball(-0.4, 1.4, 0.15, 0.14, 0.12, 0.14, PAPER);
    g.cyl(0.25, 0.98, -0.1, 0.32, 0.36, 0.14, 12, NAVY).cyl(0.25, 1.12, -0.1, 0.27, 0.27, 0.02, 12, YELLOW).box(0.25, 1.05, 0.38, 0.09, 0.07, 0.4, WOOD);
    g.cyl(0.95, 0.98, 0, 0.28, 0.28, 0.03, 12, EMBER, 0, GLOW.always);
  },
  // A pallet that tipped, and where its corks went.
  spill: (g) => {
    g.box(-0.8, 0, -0.3, 1.2, 0.5, 1.4, WOOD).box(-0.75, 0.5, -0.3, 0.9, 0.35, 1, 0xc79a66).box(-0.75, 0.85, -0.3, 0.3, 0.02, 1, PAPER);
    g.ball(0.1, 0.3, 0.1, 0.55, 0.32, 0.6, JUTE);
    for (const [x, z, s] of [[0.75, 0.3, 0], [1.15, -0.35, 1], [0.55, 0.85, 1], [1.2, 0.8, 0], [0.45, -0.75, 0], [-0.35, 0.9, 1], [0.95, -0.9, 1]] as const) g.roll(x, 0.17, z, 0.17, 0.42, 7, s ? CORK : DARKCORK, 0, !!s);
  },
  // Two brass posts and the sagging rope that nobody queues at.
  rope: (g) => {
    for (const x of [-0.95, 0.95]) g.cyl(x, 0, 0, 0.19, 0.19, 0.08, 8, GOLD).cyl(x, 0.08, 0, 0.06, 0.06, 0.9, 6, GOLD).ball(x, 1.05, 0, 0.11, 0.11, 0.11, GOLD);
    for (const [x, y] of [[-0.68, 0.82], [-0.28, 0.7], [0.12, 0.68], [0.52, 0.74], [0.78, 0.86]] as const) g.box(x, y, 0, 0.42, 0.14, 0.14, PAINT.accent);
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

/** What is there to be smiled at is larger than life, or nobody would see it from up here. */
const GROWN: Partial<Record<ThingKind, number>> = { cake: 1.4, mugs: 1.6, slippers: 1.9, helmet: 1.6, corkcase: 1.5, fan: 1.5, bucket: 1.55 };

export function model(kind: ThingKind): BufferGeometry {
  const g = new Geo();
  MODELS[kind](g);
  const out = g.build();
  const s = GROWN[kind];
  return s ? out.scale(s, s, s) : out;
}

/** Metres of the outer walls: the far one, the two at the sides, and the one towards the camera. */
const FAR = 2.4;
const SIDE = 1.1;
const NEAR = 0.5;
const THICK = 0.6;
/** Height of the sign of the house over the far wall. */
const SIGN = 2.4;

/** How high a wall stands: one that is seen from its front the highest, one between the eye and the room the lowest. */
const rise = ({ nz }: Side): number => (nz > 0.3 ? FAR : nz < -0.3 ? NEAR : SIDE);

/** A corner of the walls, moved `off` metres out of the building, where the two walls that meet there still meet. */
function mitre([x, z]: readonly [number, number], p: Side, q: Side, off: number): [number, number] {
  const k = off / (1 + p.nx * q.nx + p.nz * q.nz);
  return [x - (p.nx + q.nx) * k, z - (p.nz + q.nz) * k];
}

/**
 * A stretch of outer wall in the colours of the area it closes. Its light top is as wide as the wall, so that seen
 * from above the building is a drawing. `before` and `after`: the walls it meets at its two ends.
 */
function wall(g: Geo, s: Side, before: Side, after: Side, look: Look): void {
  const h = rise(s);
  const foot = Math.min(0.4, h * 0.4);
  const cap = 0.14;
  const layer = (y0: number, y1: number, slim: number, hex: number, top: boolean): void => {
    const [a, b, c, d] = [mitre(s.a, before, s, slim), mitre(s.b, s, after, slim), mitre(s.b, s, after, THICK - slim), mitre(s.a, before, s, THICK - slim)];
    const face = (p: readonly number[], q: readonly number[]): void => void g.quad([p[0]!, y0, p[1]!], [q[0]!, y0, q[1]!], [q[0]!, y1, q[1]!], [p[0]!, y1, p[1]!], hex);
    face(a, b);
    face(c, d);
    // Its end is seen where it stands higher than the next one, and beside the door.
    if (before === s || rise(before) < h) face(d, a);
    if (after === s || rise(after) < h) face(b, c);
    if (top) g.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], hex);
  };
  layer(0, foot, 0, look.skirt, true);
  layer(foot, h - cap, 0.04, look.wall, false);
  layer(h - cap, h, 0, topOf(look.wall), true);
}

/** Windows along a wall that is seen from its front, and pictures between them where it runs straight across. */
function hung(g: Geo, s: Side): void {
  const long = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  const [ux, uz] = [(s.b[0] - s.a[0]) / long, (s.b[1] - s.a[1]) / long];
  const n = Math.floor((long - 0.8) / 4.8);
  const first = (long - n * 4.8) / 2 + 1.2;
  for (let k = 0; k < Math.max(1, n); k++) {
    const m = n ? first + k * 4.8 : long / 2;
    const w = Math.min(1.2, long / 2 - 0.4);
    const at = (o: number, y: number): number[] => [s.a[0] + ux * (m + o) + s.nx * 0.05, y, s.a[1] + uz * (m + o) + s.nz * 0.05];
    g.quad(at(-w, 0.9), at(w, 0.9), at(w, 1.85), at(-w, 1.85), ICE, 0, GLOW.always);
    const x = s.a[0] + ux * (m + 2.4);
    if (n === 0 || uz !== 0 || Math.abs(x) < 3) continue;
    const face = s.a[1] + 0.04;
    framed(g, x, 0.85, face + 0.03, 1.3, 1.05, k % 2 ? GOLD : DARK, PAPER);
    if (k % 3) g.box(x, 1.05, face + 0.1, 0.8, 0.3, 0.02, k % 2 ? LEAF : BLUE).box(x + 0.15, 1.35, face + 0.1, 0.25, 0.25, 0.02, ORANGE);
    else g.roll(x, 1.38, face + 0.1, 0.28, 0.03, 10, HOLE);
  }
  // A pipe under the top of the long ones.
  if (uz === 0 && long > 20) g.roll((s.a[0] + s.b[0]) / 2, 2.1, s.a[1] + 0.3, 0.18, long - 5, 8, STEEL, 0, true);
}

/** What grows between the paving: a patch of grass with a few flowers. */
function grass(g: Geo, x: number, z: number, w: number, d: number): void {
  g.box(x, 0, z, w, 0.04, d, LEAF);
  for (const [i, k] of [[-0.3, 0.2], [0.25, -0.25], [0.35, 0.3]] as const) g.ball(x + i * w, 0.12, z + k * d, 0.1, 0.1, 0.1, k > 0 ? YELLOW : CREAM);
}

/** What stands in a court: out of reach, and clearly out of doors. */
function court(g: Geo, ring: readonly Side[]): void {
  const [xs, zs] = [ring.map(({ a }) => a[0]), ring.map(({ a }) => a[1])];
  const [x, z] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
  if (isYard(ring)) yard(g, x, z);
  else garden(g, x, z);
}

/** A bench before a little round pond, and two bushes. */
function garden(g: Geo, x: number, z: number): void {
  grass(g, x - 2.6, z - 0.4, 3.6, 3.6);
  grass(g, x + 3.3, z + 0.6, 2.4, 2.8);
  g.cyl(x - 2.6, 0, z - 0.4, 1.35, 1.35, 0.4, 14, 0xe6dcc6).cyl(x - 2.6, 0.4, z - 0.4, 1.05, 1.05, 0.03, 14, WATER);
  g.ball(x - 2.95, 0.47, z - 0.15, 0.3, 0.05, 0.3, GREEN).ball(x - 2.2, 0.47, z - 0.75, 0.2, 0.05, 0.2, LEAF);
  g.box(x + 1.1, 0.35, z - 1.4, 2.2, 0.14, 0.7, WOOD).box(x + 1.1, 0.5, z - 1.75, 2.2, 0.6, 0.12, WOOD);
  for (const s of [-1, 1]) g.box(x + 1.1 + s * 0.9, 0, z - 1.4, 0.16, 0.35, 0.6, DARK);
  for (const [i, k] of [[3.6, 0.2], [2.9, 1.3]] as const) g.ball(x + i, 0.55, z + k, 0.75, 0.6, 0.75, GREEN).ball(x + i - 0.25, 0.9, z + k + 0.15, 0.45, 0.4, 0.45, LEAF);
}

/** A tree, two bins and what somebody sat on. */
function yard(g: Geo, x: number, z: number): void {
  grass(g, x - 0.2, z + 0.2, 4.6, 4.4);
  g.cyl(x, 0, z, 1.3, 1.3, 0.3, 10, 0x8a7a66).cyl(x, 0.3, z, 0.22, 0.16, 1.5, 6, WOOD);
  g.ball(x, 2.5, z, 1.7, 1.2, 1.6, GREEN).ball(x - 0.9, 2.2, z + 0.8, 1, 0.8, 1, LEAF).ball(x + 0.8, 3, z - 0.4, 1, 0.8, 1, LEAF);
  for (const k of [0, 1]) g.box(x + 2 + k * 1.1, 0, z - 3, 0.9, 1.1, 0.9, k ? BLUE : GREEN).box(x + 2 + k * 1.1, 1.1, z - 3, 1, 0.12, 1, DARK);
  g.box(x - 2.8, 0, z - 1.4, 0.7, 0.45, 0.7, RED);
}

/** The walls of a floor, and what hangs on those one sees from the front. */
export function walls(floor: Floor): BufferGeometry {
  const g = new Geo();
  const deep = floor.d / 2 + THICK / 2;
  const { door } = floor;
  const rings = floor.shell ?? boxed(floor.w, floor.d);
  for (const [r, ring] of rings.entries()) {
    ring.forEach((s, i) => {
      const before = ring.at(i - 1)!;
      const after = ring[(i + 1) % ring.length]!;
      const look = s.of === 'way' ? HOUSE : LOOKS[s.of];
      const holds = door && s.a[1] === door.z && s.b[1] === door.z && Math.min(s.a[0], s.b[0]) < door.x && Math.max(s.a[0], s.b[0]) > door.x;
      if (holds) {
        // On either side of the way out. A wall that is its own neighbour ends square.
        const k = Math.sign(s.b[0] - s.a[0]) * door.half;
        const [one, two] = [{ ...s, b: [door.x - k, door.z] as const }, { ...s, a: [door.x + k, door.z] as const }];
        wall(g, one, before, one, look);
        wall(g, two, two, after, look);
      } else wall(g, s, before, after, look);
      if (rise(s) === FAR) hung(g, s);
    });
    if (r > 0) court(g, ring);
  }
  // The way out has a frame in the colours of the house.
  if (door) for (const s of [-1, 1]) g.box(door.x + s * (door.half + 0.25), 0, deep, 0.5, 1.4, THICK + 0.1, YELLOW).box(door.x + s * (door.half + 0.25), 1.4, deep, 0.3, 0.3, 0.3, ORANGE, 0, GLOW.always);
  // The sign of the house: the largest cork of all.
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
