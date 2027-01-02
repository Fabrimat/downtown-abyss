/**
 * San Raineri, the arm of the harbour of Messina: shipyards, the base, and what is left of the citadel.
 * The water is towards +z. All pieces stand on dry ground.
 */
import type { Geo } from '../geometry';
import { prism } from './messina';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, LIGHT, RED, SLATE, STEEL, STONE, T, TEAL, TYRE, WHITE, WOOD, YELLOW } from './parts';

const RUST = 0xb0563f;
const SAND = 0xe7d5b3;
const TILE = 0xc06a48;
/** The walls of the large hall, the red below the waterline, the blue above it. */
const OCHRE = 0xe2b56e;
const KEEL = 0xb8443a;
const SEA = 0x2f6f8f;
/** The foot of the walls. */
const FOOT = 0xa79e8d;
/** Old walls, their broken tops, and what grows on them. */
const WALL = 0xcdb48c;
const WORN = 0xb59a74;
const GRASS = 0x86a558;
const LEAVES = 0x5f8a48;
/** Darker and paler growth, so that no two mounds beside each other look the same. */
const THICKET = 0x4f7440;
const MOSS = 0x7a9a52;
const HAY = 0xa2ac62;
const BRICK = 0xb98263;
/** A wreck: brown scale, the black of a hole, and what is left of pale paint. */
const SCALE = 0x5a3428;
const SOOT = 0x2b2522;
const PALE = 0xd9d2c3;

/** A window as the houses have it: glass in a pale frame, with a bar and a sill. `s` is the side it looks to. */
function pane(g: Geo, x: number, y: number, z: number, w: number, h: number, s: number): void {
  g.box(x, y - 0.12, z, w + 0.36, h + 0.3, 0.12, CREAM).box(x, y, z + s * 0.05, w, h, 0.12, GLASS, 0, LAMP).box(x, y, z + s * 0.09, 0.1, h, 0.12, CREAM).box(x, y - 0.24, z + s * 0.1, w + 0.6, 0.16, 0.36, CREAM);
}

/** A lamp on a bracket above a door. */
function lantern(g: Geo, x: number, y: number, z: number): void {
  g.box(x, y + 0.24, z, 0.14, 0.14, 0.7, DARK).box(x, y, z + 0.28, 0.4, 0.28, 0.36, LIGHT, 0, LAMP);
}

/** Foot, leaning wall, round line and the earth behind it, ten metres long. */
function rampartBody(g: Geo, h: number): void {
  g.box(0, 0, 0, 10, 0.9, 6.3, WORN).box(0, 0.9, 0, 10, h - 0.9, 6.1, WALL, 0, 0, 1, 0.9).roll(0, h - 0.06, 2.72, 0.2, 9.95, 7, STONE, 0, true).box(0, h, -0.45, 10, 0.12, 4.3, GRASS);
  for (const [x, y, w] of [[-3.6, 1.9, 1.6], [0.6, 1.5, 1.2], [2, 4, 1.5]] as const) g.box(x, y, 0.05, w, 0.4, 6.02, 0xc2a77e);
}

/** A side view, given as z and y from the front over the top to the back, drawn out across from `x0` to `x1`. */
function across(g: Geo, side: readonly (readonly [number, number])[], x0: number, x1: number, hex: number, tint: number): void {
  const at = (x: number, k: number): number[] => {
    const [z, y] = side[k % side.length]!;
    return [x, y, z];
  };
  for (let k = 0; k < side.length; k++) g.quad(at(x0, k), at(x1, k), at(x1, k + 1), at(x0, k + 1), hex, tint);
  for (let k = 1; k + 1 < side.length; k++) g.tri3(at(x1, 0), at(x1, k + 1), at(x1, k), hex, tint).tri3(at(x0, 0), at(x0, k), at(x0, k + 1), hex, tint);
}

export const FALCATA = {
  // Raise the sides around a dark floor so the basin needs no hole in the terrain. A trawler stands in it to be painted.
  drydock(g: Geo) {
    g.box(0, 0, 0, 14, 0.25, 26, SLATE);
    for (let k = 0; k < 4; k++) {
      const w = 3.2 - k * 0.7;
      const y = 0.25 + k * 0.75;
      const hex = k === 3 ? CREAM : k % 2 ? 0xcfc7b6 : STONE;
      for (const s of [-1, 1]) g.box(s * (7 - w / 2), y, 0, w, 0.75, 26, hex);
      g.box(0, y, -13 + w / 2, 14 - 2 * w, 0.75, w, hex);
    }
    for (let z = -8; z <= 8; z += 4) g.box(0, 0.25, z, 2.4, 0.6, 0.9, WOOD);
    g.hull(0.85, 5.2, 1.5, -8.6, 3.6, 9, KEEL, 0, KEEL).hull(2.3, 5.5, 1.5, -8.8, 3.8, 9.6, SEA, 0, 0xc9a273);
    g.box(0, 3.8, -4.6, 3.4, 1.9, 3.4, CREAM).box(0, 4.6, -4.4, 3.5, 0.75, 3.1, GLASS, 0, LAMP).box(0, 5.7, -4.6, 3.8, 0.2, 3.9, KEEL).cyl(0, 5.9, -5.4, 0.12, 0.09, 1.6, 6, DARK).box(0, 3.8, 1.2, 2, 0.4, 2.2, DARK);
    // Props between the ship and the steps, a ladder, and pots of paint.
    for (const s of [-1, 1]) for (const z of [-5.5, -1, 3]) g.limb(s * 2.6, 2.9, z, s * 4.6, 1.8, z, 0.13, WOOD, 0.13);
    g.limb(4.4, 1.6, 0.6, 2.9, 3.9, 0.6, 0.07, YELLOW, 0.07).limb(4.4, 1.6, 1.2, 2.9, 3.9, 1.2, 0.07, YELLOW, 0.07);
    for (let k = 1; k < 6; k++) g.box(4.4 - k * 0.25, 1.6 + k * 0.38, 0.9, 0.1, 0.08, 0.6, YELLOW);
    for (const [x, z, hex] of [[6.2, 4.6, KEEL], [5.9, 5.3, SEA], [6.4, 5.7, YELLOW]] as const) g.cyl(x, 3.25, z, 0.24, 0.24, 0.42, 8, hex);
    for (const s of [-1, 1]) for (const z of [-9, 0, 9]) g.cyl(s * 6.4, 3.25, z + (s > 0 ? 1.6 : 0), 0.2, 0.32, 0.55, 8, DARK);
    // The gate widens towards the top with the steps.
    g.box(0, 0.25, 12.4, 7.6, 3, 0.8, TEAL, 0, 0, 1.55, 1).box(0, 3.25, 12.4, 12.1, 0.22, 1, YELLOW);
    for (const x of [-3, 0, 3]) g.box(x, 0.3, 12.82, 0.28, 2.95, 0.22, DARK);
  },
  // A ramp with rails, a cradle with a small boat, and the winch that pulls it up.
  slipway(g: Geo) {
    const up = (z: number): number => 1.2 - z * 0.11;
    const end = (x: number, z: number, more = 0): number[] => [x, up(z) + more, z];
    for (const s of [-1, 1]) {
      const x = s * 4;
      const z = s * 10;
      g.quad([x, 0, z], [x, 0, -z], end(x, -z), end(x, z), STONE);
      g.quad([-x, 0, z], [x, 0, z], end(x, z), end(-x, z), STONE);
      g.limb(s * 1.5, 2.42, -9.9, s * 1.5, 0.24, 9.9, 0.12, STEEL, 0.12);
      g.limb(s * 3.72, 2.4, -9.9, s * 3.72, 0.2, 9.9, 0.2, CREAM, 0.2);
    }
    g.quad(end(-4, 10), end(4, 10), end(4, -10), end(-4, -10), 0xb9b1a2);
    g.quad([-4, 0, -10], [4, 0, -10], [4, 0, 10], [-4, 0, 10], DARK);
    for (let z = -9; z <= 9; z += 1.8) g.box(0, up(z) - 0.06, z, 4.2, 0.2, 0.5, WOOD);
    // Where the water reaches, weed grows on it.
    g.quad(end(-3.5, 9.9, 0.04), end(3.5, 9.9, 0.04), end(3.5, 7.4, 0.04), end(-3.5, 7.4, 0.04), 0x6f8f62);
    for (const z of [-3.4, 0.6]) {
      g.box(0, up(z) + 0.2, z, 3.8, 0.3, 0.5, YELLOW);
      for (const s of [-1, 1]) g.box(s * 1.7, up(z) + 0.4, z, 0.26, 1.2, 0.36, YELLOW).roll(s * 1.5, up(z) + 0.2, z, 0.26, 0.2, 8, DARK, 0, true);
    }
    g.hull(1.85, 3, 1.2, -5.2, 0.4, 3, CREAM, 0, WOOD).box(0, 3.05, -2.6, 1.7, 1.1, 1.8, CREAM).box(0, 3.55, -2.5, 1.78, 0.42, 1.7, GLASS, 0, LAMP).box(0, 4.15, -2.6, 2, 0.14, 2.2, RED);
    for (const s of [-1, 1]) g.box(s * 1.36, 2.7, -2.4, 0.2, 0.2, 5, RED);
    g.box(0, 2.2, -9.2, 2.6, 0.3, 1.3, DARK).roll(0, 2.95, -9.2, 0.46, 1.4, 10, RUST, 0, true).box(1.05, 2.4, -9.2, 0.6, 1, 0.9, TEAL).limb(0, 2.9, -8.8, 0, 2.5, -5.1, 0.05, DARK, 0.05);
  },
  // The large hall: one of its doors stands open, and the bow of what they build there looks out.
  shiphall(g: Geo) {
    g.box(0, 0, 0, 15.2, 11, 23, OCHRE).box(0, 0, 0, 15.5, 1.1, 23.3, 0x8a8f96).roofz(0, 11, 0, 16, 1.9, 23.7, SLATE);
    prism(g, [[-7.9, 10.75], [7.9, 10.75], [7.9, 11.2], [0, 13.05], [-7.9, 11.2]], 11.45, 11.95, CREAM);
    g.box(1.6, 0, 11.5, 12, 9.4, 0.5, CREAM).box(1.6, 0.2, 11.55, 11.2, 8.8, 0.46, DARK).box(4.5, 0.2, 11.6, 5.3, 8.8, 0.5, TEAL);
    for (const y of [2.2, 4.4, 6.6]) g.box(4.5, y, 11.65, 5.22, 0.22, 0.48, 0x34808d);
    for (const x of [2.7, 4.5, 6.3]) g.box(x, 7.2, 11.65, 1.3, 1, 0.48, GLASS, 0, LAMP);
    // Its nose, still in the red of the first coat.
    prism(g, [[-2.2, 0.8], [0.2, 0.8], [1.3, 5.6], [-3.3, 5.6]], 11.6, 11.86, RUST);
    g.box(-1, 0.8, 11.8, 0.3, 4.8, 0.22, KEEL).box(-1, 5.6, 11.72, 4.8, 0.32, 0.36, CREAM);
    g.box(1.6, 9.5, 11.66, 12.6, 0.4, 0.5, YELLOW).box(-6.4, 0.2, 11.6, 1.3, 2.5, 0.2, RED);
    lantern(g, -6.4, 3.2, 11.5);
    pane(g, -6.4, 5.4, 11.55, 1.2, 1.7, 1);
    for (const s of [-1, 1]) {
      // Frames of steel along the sides, with windows high up between them.
      for (const z of [-11.2, -6.7, -2.2, 2.3, 6.8, 11.2]) g.box(s * 7.62, 0, z, 0.5, 10.9, 0.55, CREAM);
      for (const z of [-8.95, -4.45, 0.05, 4.55, 9]) g.box(s * 7.6, 6.9, z, 0.2, 2.4, 3.3, CREAM).box(s * 7.63, 7.1, z, 0.24, 2, 2.9, GLASS, 0, LAMP).box(s * 7.66, 7.1, z, 0.26, 2, 0.14, CREAM);
      g.box(s * 7.8, 10.7, 0, 0.36, 0.3, 22.8, STEEL);
    }
    g.box(7.66, 0.2, 4.55, 0.3, 2.6, 1.4, RED).box(-7.66, 0.2, -4.45, 0.3, 3.4, 3, TEAL);
    for (const z of [-7.5, -1, 5.5]) g.box(0, 12.2, z, 3, 1, 3.6, LIGHT, 0, LAMP).box(0, 13.2, z, 3.4, 0.24, 4, CREAM);
    g.cyl(-5.4, 11, -9.4, 0.5, 0.5, 2.3, 8, STEEL).cyl(-5.4, 13.3, -9.4, 0.72, 0.4, 0.35, 8, DARK);
  },
  // No pile is ever straight. A mark of chalk on the top one, and the chains of the crane still on it.
  steelplates(g: Geo) {
    const lie = [[0, 0, RUST], [0.12, -0.06, SLATE], [-0.1, 0.05, 0xc46a4a], [0.05, 0.02, 0x748598]] as const;
    lie.forEach(([dx, dz, hex], i) => {
      for (const x of [-2, 2]) g.box(x, i * 0.32, 0, 0.36, 0.14, 2.7, WOOD);
      g.box(dx, i * 0.32 + 0.14, dz, 5.74, 0.18, 2.86, hex);
    });
    g.box(-1.5, 1.24, 0.3, 0.9, 0.07, 0.12, CREAM).box(-1.5, 1.24, -0.4, 0.12, 0.07, 0.8, CREAM);
    for (const x of [1.1, 2.3]) for (const z of [-1, 1]) g.limb(x, 1.32, z, 1.7, 1.38, z * 0.15, 0.05, DARK, 0.05);
    g.box(1.7, 1.24, 0, 0.36, 0.2, 0.36, YELLOW);
  },
  // One slice of a ship on blocks: one looks in at its decks and ribs. Place a scaffold along its broad side.
  hullsection(g: Geo) {
    for (const x of [-2.5, 2.5]) g.box(x, 0, 0, 1.6, 0.35, 3.9, WOOD).box(x, 0.35, 0, 1.2, 0.35, 3.6, 0x9c6f47);
    g.box(0, 0.7, 0, 7.6, 0.5, 3.76, KEEL).box(0, 0.6, 0, 0.7, 0.7, 3.9, RUST);
    for (const s of [-1, 1]) {
      const side = (list: [number, number][]): [number, number][] => (s > 0 ? list : list.map(([x, y]): [number, number] => [-x, y]).reverse());
      // Red below, a pale line, blue above.
      prism(g, side([[3.2, 1.2], [3.8, 0.75], [5.1, 3], [4.6, 3.2]]), -1.88, 1.88, KEEL);
      prism(g, side([[4.6, 3.2], [5.1, 3], [5.3, 3.4], [4.8, 3.5]]), -1.92, 1.92, CREAM);
      prism(g, side([[4.8, 3.5], [5.3, 3.4], [5.7, 6.6], [5.2, 6.6]]), -1.88, 1.88, SEA);
      for (const z of [-1.55, 0, 1.55]) prism(g, side([[2.9, 1.2], [3.3, 1.2], [4.9, 6.2], [4.5, 6.2]]), z - 0.12, z + 0.12, YELLOW);
      g.box(s * 5.42, 6.6, 0, 0.5, 0.18, 3.9, CREAM).cyl(s * 5.42, 6.7, 1.7, 0.06, 0.06, 0.3, 5, STEEL).cyl(s * 5.42, 6.7, -1.7, 0.06, 0.06, 0.3, 5, STEEL);
    }
    g.box(0, 3.5, 0, 9, 0.24, 3.5, 0x9aa3ad).box(0, 5.9, 0, 9.8, 0.24, 3.5, 0x9aa3ad);
    for (const x of [-1.6, 1.6]) g.box(x, 1.2, 0, 0.26, 4.7, 0.26, YELLOW);
    // A lamp on a cable, and a bucket that somebody left.
    g.box(0.6, 5.2, 1.5, 0.3, 0.34, 0.3, LIGHT, 0, ALWAYS).box(0.6, 5.5, 1.5, 0.05, 0.42, 0.05, DARK).cyl(-0.6, 3.74, 1.2, 0.2, 0.26, 0.42, 8, RED);
  },
  basewall(g: Geo) {
    g.box(0, 0, 0, 7.96, 2.5, 0.44, SAND).box(0, 0, 0, 7.9, 0.5, 0.58, FOOT).box(0, 2.5, 0, 8, 0.3, 0.68, CREAM);
    for (const x of [-2, 2]) g.box(x, 0, 0, 0.6, 2.62, 0.64, STONE);
    // Plaster has come off in two places.
    g.box(0.5, 1.1, 0, 1.3, 0.7, 0.5, 0xc49a78).box(-3.2, 1.6, 0, 0.7, 0.5, 0.5, 0xc49a78);
  },
  // Two posts with a lamp each, the barrier with its weight, and a round sign on it.
  basegate(g: Geo) {
    for (const x of [-3.6, 3.6]) g.box(x, 0, 0, 0.7, 2.4, 0.7, SAND).box(x, 0, 0, 0.8, 0.4, 0.8, FOOT).box(x, 2.4, 0, 0.8, 0.2, 0.8, CREAM).box(x, 2.6, 0, 0.36, 0.34, 0.36, LIGHT, 0, LAMP).box(x, 2.94, 0, 0.48, 0.08, 0.48, DARK);
    g.box(-2.75, 0, 0, 0.46, 1.25, 0.6, DARK).box(-2.75, 1.25, 0, 0.3, 0.36, 0.5, STEEL).box(-3.08, 1.12, 0, 0.3, 0.4, 0.42, YELLOW);
    for (let k = 0; k < 7; k++) g.box(-2.25 + k * 0.8, 1.3, 0, 0.8, 0.24, 0.2, k % 2 ? RED : CREAM);
    g.box(2.9, 0, 0, 0.12, 1.3, 0.12, STEEL).box(2.9, 0.62, 0, 0.36, 0.14, 0.26, DARK).roll(0.55, 1.42, 0.14, 0.34, 0.08, 12, RED).box(0.55, 1.35, 0.2, 0.42, 0.13, 0.04, CREAM);
  },
  // Long and low: tall windows with shutters, a door under a small roof, tiles, two chimneys.
  basewing(g: Geo) {
    g.box(0, 0, 0, 21.4, 4.5, 7.4, SAND).box(0, 0, 0, 21.6, 0.6, 7.6, FOOT).box(0, 4.3, 0, 21.8, 0.3, 7.9, CREAM).roof(0, 4.6, 0, 22, 1.3, 8.3, TILE, 0, TILE, 0, 2.2);
    for (const s of [-1, 1]) {
      for (const x of [3.6, 6.3, 9.1]) {
        for (const z of [-1, 1]) {
          pane(g, s * x, 1.5, z * 3.72, 1, 1.8, z);
          for (const u of [-1, 1]) g.box(s * x + u * 0.86, 1.42, z * 3.74, 0.36, 1.96, 0.14, TEAL);
        }
      }
      g.box(s * 10.72, 1.4, 0, 0.14, 2, 1.4, CREAM).box(s * 10.75, 1.5, 0, 0.14, 1.8, 1, GLASS, 0, LAMP);
      g.box(s * 5.6, 5.1, -1.1, 0.8, 0.66, 0.7, SAND).box(s * 5.6, 5.76, -1.1, 0.96, 0.12, 0.86, TILE);
    }
    g.box(0, 0, 3.8, 1.9, 2.9, 0.2, CREAM).box(0, 0.2, 3.86, 1.4, 2.4, 0.2, TEAL).box(0, 0, 4.05, 2.6, 0.22, 0.8, STONE).box(0, 3.1, 4.05, 2.8, 0.18, 0.9, TILE);
    for (const s of [-1, 1]) g.limb(s * 1.15, 2.5, 3.75, s * 1.15, 3.1, 4.35, 0.07, DARK, 0.07);
    // Boxes of the air conditioning, never in one line.
    g.box(-4, 3.6, 3.86, 0.8, 0.5, 0.4, STEEL).box(6.2, 0.7, 3.86, 0.8, 0.5, 0.4, STEEL).box(8.4, 3.65, -3.86, 0.8, 0.5, 0.4, STEEL);
  },
  // Ten metres of the rampart of the fortress, its outer side towards +z. The wall leans back, a round line runs along it,
  // what is left of the parapet is broken, and the earth behind it lies in mounds that have grown over. The recipe turns
  // some of them round a little and makes them higher or lower, so that no stretch reads as a row of boxes.
  rampart(g: Geo) {
    rampartBody(g, 5.2);
    g.box(-3.5, 5.2, 2.25, 2.8, 1.35, 1.1, 0xd6be98, 0, 0, 0.75).box(-0.5, 5.2, 2.2, 1.8, 0.45, 1, WORN).box(3.6, 5.2, 2.25, 2.6, 0.9, 1.1, WALL, 0, 0, 0.7);
    g.ball(-2.5, 5.2, -0.8, 2.5, 1.75, 2.2, GRASS).ball(0.5, 5.2, -1.3, 2.1, 0.9, 1.8, MOSS).ball(3, 5.2, -0.4, 2, 1.35, 2.5, HAY);
    // What grows out of the top, over the parapet and down the face.
    g.ball(-4.1, 6, 1.8, 0.85, 0.75, 1, LEAVES).ball(0.9, 5.4, 2.3, 1.2, 0.85, 0.85, THICKET).ball(1.5, 4.2, 2.85, 0.8, 1.3, 0.32, LEAVES).ball(3.9, 6.2, -1.6, 0.9, 0.7, 1, THICKET);
    // Stones of another colour where it was mended.
    g.box(-2.2, 2.4, 2.98, 1.4, 0.8, 0.3, WORN).box(3.4, 3.3, 2.9, 0.9, 0.6, 0.3, STONE);
  },
  // The same ten metres after they gave way: a gap in the middle, its stones in front of it, and green that came through.
  rampartgap(g: Geo) {
    for (const [x, w, h] of [[-4.1, 1.8, 5.2], [-2.5, 1.4, 3.6], [-0.9, 1.8, 1.7], [1, 2, 1], [2.7, 1.4, 2.6], [4.2, 1.6, 4.4]] as const) {
      g.box(x, 0, 0, w, h, 6.1, w > 1.7 ? WALL : 0xd6be98, 0, 0, 1, 0.9).box(x + 0.1, h, -0.3, w * 0.7, 0.26, 3.6, h > 3 ? GRASS : WORN, 0, 0, 0.8);
    }
    for (const [x, y, z, r] of [[-0.4, 0.48, 3.1, 0.6], [1.2, 0.4, 3.3, 0.5], [2.3, 0.32, 2.95, 0.4], [-1.5, 0.29, 3.5, 0.36], [1.6, 0.32, -3.45, 0.42], [0.2, 0.28, -3.3, 0.34]] as const) g.ball(x, y, z, r * 1.2, r * 0.8, r, r > 0.45 ? WALL : WORN);
    g.ball(-3.8, 5, -0.9, 1.2, 0.55, 2, GRASS).ball(4.1, 4.3, -0.6, 0.9, 0.7, 1.8, HAY).ball(0.3, 1.3, -0.9, 2.1, 1, 1.9, MOSS).ball(0.9, 0.7, 2.2, 1.5, 0.75, 0.95, GRASS).ball(1.8, 2.1, -1.4, 0.9, 1, 0.9, THICKET).ball(-1.9, 3.7, 1.3, 0.8, 0.7, 0.8, LEAVES);
  },
  // Where two ramparts meet: a round corner, overgrown, with the stump of what once stood watch on it.
  rampartcorner(g: Geo) {
    g.cyl(0, 0, 0, 4.1, 4.02, 0.9, 12, WORN).cyl(0, 0.9, 0, 3.95, 3.5, 4.3, 12, WALL, 0, 0, false).cyl(0, 5, 0, 3.68, 3.68, 0.34, 12, STONE).cyl(0, 5.34, 0, 3.3, 3.2, 0.2, 12, GRASS);
    g.box(0.2, 5.3, 2.4, 2, 1.4, 1.5, 0xd6be98).box(-0.3, 6.7, 2.4, 0.8, 0.9, 1.3, WORN, 0, 0, 0.7);
    g.ball(-0.7, 5.4, -0.7, 2.6, 1.7, 2.4, GRASS).ball(1.5, 5.4, 0.4, 1.7, 1.1, 1.8, HAY).ball(-2.2, 5.5, 1.5, 1, 0.8, 1, THICKET).ball(1.7, 5.7, -1.8, 0.9, 0.75, 0.9, LEAVES).ball(1.9, 3.9, 3, 0.75, 1.2, 0.5, LEAVES);
  },
  // A corner of the old fortress: what stands is high on one side and low on the other, with grass on top and stones that fell.
  bastion(g: Geo) {
    g.box(0, 0, 0, 14, 1.6, 4.9, WORN, 0, 0, 1, 0.94).box(0, 1.6, 0, 13.7, 0.35, 4.5, STONE);
    const walls = [[-5.4, 3, 4.6, 0.95], [-2.85, 2.1, 3.4, 0.95], [-0.8, 2, 1.7, 0.92], [1.3, 2.2, 0.7, 0.9], [3.35, 1.9, 2.1, 0.93], [5.55, 2.5, 3.9, 0.95]] as const;
    walls.forEach(([x, w, h, top], k) => {
      g.box(x, 1.95, 0, w, h, 4.1, k % 2 ? WALL : 0xd6be98, 0, 0, top, 0.9);
      // Broken edges, none like the other.
      g.box(x - w * 0.2, 1.95 + h, -0.5, w * 0.42, 0.34 + (k % 3) * 0.12, 2, WORN, 0, 0, 0.8).box(x + w * 0.2, 1.95 + h, 0.7, w * 0.36, 0.2, 1.5, GRASS, 0, 0, 0.8);
    });
    for (const s of [-1, 1]) {
      // Openings for guns.
      for (const [x, y] of [[-5.4, 4.2], [-2.9, 2.6], [5.5, 3.9]] as const) g.box(x, y - 0.14, s * 1.88, 1.3, 1.2, 0.36, STONE).box(x, y, s * 1.94, 0.8, 0.9, 0.36, DARK);
    }
    // What fell down lies below the gap, and a bush has found its place.
    for (const [x, y, z, r] of [[0.2, 2.1, 1.3, 0.5], [1.5, 2.8, -0.6, 0.45], [2.1, 2.7, 1, 0.38], [-0.4, 1.9, 1.9, 0.36]] as const) g.ball(x, y, z, r * 1.3, r * 0.8, r, WALL);
    g.ball(0.6, 3, -0.9, 0.7, 0.6, 0.6, LEAVES).ball(1.1, 3.2, -0.5, 0.45, 0.5, 0.45, GRASS).ball(-4.7, 6.75, 0.8, 0.5, 0.3, 0.45, LEAVES);
    g.cyl(3.2, 4.05, 0.6, 0.45, 0.45, 0.3, 9, TYRE);
  },
  // The powder store: round, with a door to +z and a dome of stone.
  polveriera(g: Geo) {
    g.cyl(0, 0, 0, 8, 7.85, 0.9, 20, WORN).cyl(0, 0.9, 0, 7.5, 7.3, 6.5, 20, 0xd6be98, 0, 0, false).cyl(0, 7.4, 0, 7.75, 7.75, 0.5, 20, STONE);
    g.cyl(0, 7.9, 0, 6.9, 5.9, 1.3, 20, WALL, 0, 0, false).cyl(0, 9.2, 0, 5.9, 4, 1.25, 20, 0xc9b99c, 0, 0, false).cyl(0, 10.45, 0, 4, 1.5, 0.85, 20, WORN).cyl(0, 11.3, 0, 1.1, 0.6, 0.7, 10, STONE);
    g.box(0, 0, 7.35, 3.2, 4.2, 0.8, STONE).box(0, 0, 7.55, 1.9, 3.3, 0.5, DARK);
    for (const s of [-1, 1]) g.box(s * 7.25, 3.4, 0, 0.5, 1.4, 1, DARK).box(s * 5.15, 3.4, -5.15, 0.9, 1.4, 0.9, DARK);
    g.ball(-4.6, 8.2, 3.2, 1.5, 0.8, 1.3, LEAVES).ball(2.6, 9.6, -3.4, 1.3, 0.7, 1.2, MOSS).ball(5.6, 1.25, 4.4, 1.4, 1.2, 1.3, THICKET);
  },
  // A large building without a roof: two floors of empty windows, none of the walls still whole, rubble inside and grass
  // on what stands.
  rovina(g: Geo) {
    const tops = [9, 7.4, 4.8, 8.2, 6.1, 7.8];
    for (const s of [-1, 1]) {
      g.box(0, 0, s * 5.6, 15.9, 1.4, 0.8, WORN);
      [-7.4, -4.44, -1.48, 1.48, 4.44, 7.4].forEach((x, k) => {
        const h = tops[(k + (s > 0 ? 0 : 3)) % 6]!;
        g.box(x, 1.4, s * 5.6, 1.15, h - 1.4, 0.75, k % 2 ? WALL : 0xd6be98);
        if (k % 2 === 0) g.ball(x, h - 0.25, s * 5.6, 0.7, 0.25, 0.4, GRASS);
      });
      // What is left of the floor above, over some of the windows.
      g.box(s * -4.44, 3.6, s * 5.6, 5.9, 1, 0.7, WALL).box(s * 3, 3.6, s * 5.6, 2.9, 1, 0.7, BRICK).box(s * -5.9, 6, s * 5.6, 3, 0.8, 0.7, WALL);
      g.box(s * 7.55, 0, 0, 0.8, 1.4, 10.4, WORN);
      for (const [z, h] of [[-3.5, 6.6], [0, 8.4], [3.5, 5.2]] as const) g.box(s * 7.55, 1.4, z * s, 0.75, h - 1.4, 1.4, WALL);
      g.box(s * 7.55, 3.6, s * -1.75, 0.7, 1, 2.2, BRICK).ball(s * 7.5, 8.15, 0, 0.45, 0.35, 1, MOSS);
    }
    // The wall across, and what fell.
    g.box(1.4, 0, -1.4, 0.6, 3.4, 7.4, BRICK).box(1.4, 3.4, -3.4, 0.6, 1.8, 2.8, WALL, 0, 0, 1, 0.6);
    for (const [x, z, r] of [[-5, -3, 1.4], [-3.4, 1.8, 1], [4.4, 2.6, 1.6], [3.4, -3, 0.9], [-1, -1, 0.7]] as const) g.ball(x, r * 0.75, z, r * 1.3, r * 0.75, r, r > 1 ? WORN : WALL);
    g.ball(-4, 1.6, 2.6, 2, 1.6, 1.8, GRASS).ball(5, 1.7, -2.4, 1.6, 1.7, 1.6, THICKET).ball(-6, 2, -4.4, 1.1, 2, 1, LEAVES);
  },
  // A wall that still has its window of two lights, with the little column between them.
  bifora(g: Geo) {
    g.box(0, 0, 0, 9.96, 1.2, 1.96, WORN, 0, 0, 1, 0.9).box(0, 1.2, 0, 9.6, 3.8, 1.5, WALL);
    g.box(-3.4, 5, 0, 2.8, 3.4, 1.3, 0xd6be98).box(3.4, 5, 0, 2.8, 2.6, 1.3, WALL).box(0, 7.4, 0, 4, 1, 1.3, BRICK);
    g.box(0, 4.85, 0, 4.4, 0.3, 1.75, STONE).cyl(0, 5.15, 0, 0.2, 0.17, 1.9, 8, CREAM).box(0, 7.05, 0, 0.7, 0.35, 1, CREAM);
    // The two little arches.
    for (const x of [-1.05, 1.05]) g.box(x - 0.6, 6.7, 0, 0.5, 0.7, 1.2, BRICK, 0, 0, 0.3, 1).box(x + 0.6, 6.7, 0, 0.5, 0.7, 1.2, BRICK, 0, 0, 0.3, 1);
    g.box(-3.6, 8.4, 0, 2, 1.6, 1.2, WORN, 0, 0, 0.6, 0.9).box(-0.8, 8.4, 0, 1.6, 0.5, 1.2, WALL, 0, 0, 0.8);
    g.ball(3.6, 7.7, 0, 1.2, 0.6, 0.8, GRASS).ball(-3.4, 9.2, 0, 0.9, 0.5, 0.75, LEAVES).ball(4, 2.2, 0.65, 0.9, 1.8, 0.33, THICKET);
  },
  // The small round old car that the wreck carries: a domed roof, a round bonnet, round lamps, and four mudguards of
  // their own. The colour is that of the car, +z forward.
  roundcar(g: Geo) {
    across(g, [[1.9, 0.34], [1.82, 0.62], [1.45, 0.86], [0.85, 0.98], [-0.9, 0.98], [-1.5, 0.82], [-1.88, 0.52], [-1.88, 0.34]], -0.62, 0.62, WHITE, T);
    across(g, [[0.88, 0.96], [0.52, 1.34], [0.1, 1.5], [-0.5, 1.47], [-1.08, 1.22], [-1.44, 0.9]], -0.66, 0.66, WHITE, T);
    across(g, [[0.64, 1.04], [0.42, 1.3], [0.08, 1.39], [-0.46, 1.37], [-0.9, 1.18], [-1.04, 1.04]], -0.68, 0.68, GLASS, 0);
    g.quad([-0.54, 1.01, 0.88], [0.54, 1.01, 0.88], [0.54, 1.34, 0.565], [-0.54, 1.34, 0.565], GLASS);
    for (const s of [-1, 1]) {
      for (const z of [1.22, -1.22]) {
        across(g, [[z + 0.62, 0.3], [z + 0.42, 0.68], [z, 0.8], [z - 0.42, 0.68], [z - 0.62, 0.3]], Math.min(s * 0.6, s * 0.85), Math.max(s * 0.6, s * 0.85), WHITE, T);
        g.roll(s * 0.72, 0.3, z, 0.3, 0.2, 8, TYRE, 0, true);
      }
      g.roll(s * 0.5, 0.7, 1.72, 0.13, 0.14, 8, CREAM).box(s * 0.5, 0.52, -1.89, 0.14, 0.14, 0.02, RED);
    }
    // Rust along the sills and on the bonnet.
    g.box(0.63, 0.36, 0.1, 0.02, 0.2, 0.9, RUST).box(-0.63, 0.4, -0.35, 0.02, 0.26, 0.5, RUST).box(0.18, 0.955, 1.1, 0.4, 0.02, 0.35, RUST);
  },
  // The Rigoletto, a car carrier that has been lying off this beach since 1980, as it was while its bow still stood
  // high out of the water. Two things of their own, so that the bow can be left out: this is the bow, +z forward, with
  // the water at y = 0. It leans to one side.
  rigoletto(g: Geo) {
    const lean = 0.14;
    // The middle of the model lies behind the forecastle.
    const fore = 3.8;
    // A place on the ship, turned over to its side around the keel line.
    const at = (x: number, y: number, z: number): number[] => [x * Math.cos(lean) - y * Math.sin(lean) + 0.55, x * Math.sin(lean) + y * Math.cos(lean), z + fore];
    const line = (a: number[], b: number[], r: number, hex: number): void => void g.limb(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, r, hex, r, 0, 'foot');
    // Along the ship: where, half the width at the water and at the top, and how high the side is.
    const ribs = [[-1, 3.5, 4.1, 7.6], [4, 3.4, 4.1, 7.9], [8.5, 2.6, 3.5, 8.3], [11.8, 1.2, 2.1, 8.7], [13.2, 0.05, 0.2, 9]] as const;
    for (const s of [-1, 1]) {
      for (let k = 0; k + 1 < ribs.length; k++) {
        const [z0, w0, t0, h0] = ribs[k]!;
        const [z1, w1, t1, h1] = ribs[k + 1]!;
        // A panel from one height to another, both given as parts of the side.
        const band = (f0: number, f1: number, hex: number): void => {
          const p = (z: number, w: number, t: number, h: number, f: number): number[] => at(s * (w + (t - w) * f), -1 + (h + 1) * f, z);
          const [a, b, c, d] = [p(z0, w0, t0, h0, f0), p(z1, w1, t1, h1, f0), p(z1, w1, t1, h1, f1), p(z0, w0, t0, h0, f1)];
          if (s > 0) g.quad(b, a, d, c, hex);
          else g.quad(a, b, c, d, hex);
        };
        band(0, 0.16, SOOT);
        band(0.16, 0.46, k % 2 ? 0x7a4330 : SCALE);
        band(0.46, 0.84, k % 2 ? 0xc4703a : RUST);
        band(0.84, 1, k > 1 ? PALE : RUST);
        line(at(s * t0, h0 + 0.9, z0), at(s * t1, h1 + 0.9, z1), 0.09, SCALE);
        line(at(s * t0, h0, z0), at(s * t0, h0 + 0.9, z0), 0.07, SCALE);
      }
      // Holes at the water line, and the hawse hole with its streak of rust.
      for (const [x, y, z, w, h] of [[3.75, 1.2, 1.4, 0.9, 1.1], [3.55, 0.7, 5.6, 1.2, 0.8], [2.5, 6, 10, 0.9, 0.9]] as const) {
        const p = at(s * x, y, z);
        g.box(p[0]!, p[1]!, p[2]!, 0.3, h, w, SOOT);
      }
      const p = at(s * 2.3, 3.6, 10);
      g.box(p[0]!, p[1]!, p[2]!, 0.2, 2.4, 0.4, 0x8a3f28);
    }
    // The deck of the forecastle, and the torn wall below it towards the stern.
    for (let k = 0; k + 1 < ribs.length; k++) {
      const [z0, , t0, h0] = ribs[k]!;
      const [z1, , t1, h1] = ribs[k + 1]!;
      g.quad(at(-t0, h0 - 0.15, z0), at(-t1, h1 - 0.15, z1), at(t1, h1 - 0.15, z1), at(t0, h0 - 0.15, z0), 0x8f5b41);
    }
    g.quad(at(-4.1, 7.6, -1), at(4.1, 7.6, -1), at(3.5, -1, -1), at(-3.5, -1, -1), SOOT);
    // The bottom: the bow is seen from below while it goes into the hole.
    for (let k = 0; k + 1 < ribs.length; k++) {
      const [z0, w0] = ribs[k]!;
      const [z1, w1] = ribs[k + 1]!;
      g.quad(at(-w0, -1, z0), at(w0, -1, z0), at(w1, -1, z1), at(-w1, -1, z1), SOOT);
    }
    // Winches, bollards, the stump of a mast, and the thick red rope that hangs from the bow.
    for (const [x, z, w, h, d, hex] of [[-1.4, 2.5, 1.6, 1, 1.2, SCALE], [1.5, 3, 1.4, 0.8, 1.4, SOOT], [0, 7, 2.2, 0.7, 1, SCALE], [-2.6, 5.5, 0.4, 0.8, 0.4, SOOT], [2.6, 6, 0.4, 0.8, 0.4, SOOT], [-1.2, 10, 0.4, 0.8, 0.4, SOOT], [1.2, 10, 0.4, 0.8, 0.4, SOOT]] as const) {
      const p = at(x, 7.8 + (z > 6 ? 0.5 : 0), z);
      g.box(p[0]!, p[1]!, p[2]!, w, h, d, hex, 0, 0);
    }
    line(at(0, 7.8, 5), at(0.5, 10.4, 5), 0.18, SCALE);
    line(at(0, 9, 13.1), at(1.6, 4, 12.4), 0.22, 0xb3362c);
    line(at(1.6, 4, 12.4), at(2.4, -0.5, 10.8), 0.22, 0xb3362c);
    // Aft of the forecastle: low sides, bare frames going down into the water, and plates that have come loose.
    for (let k = 0; k < 10; k++) {
      const z = -3 - k * 2;
      const high = 4.6 - k * 0.45;
      for (const s of [-1, 1]) {
        line(at(s * 3.5, -1, z), at(s * 4.2, high + (s > 0 ? 0 : 0.5), z), 0.16, k % 2 ? SCALE : 0x8a4a32);
        if (k % 2 === 0) g.box(s * 3.9 - 0.3, -0.6, z + fore - 0.9, 0.25, high * 0.6 + 0.6, 1.9, k % 4 ? RUST : 0x7a4330, 0, 0, 0.8);
      }
      if (k % 3 === 1) line(at(-4.1, high, z), at(2.4, 0.2, z - 0.8), 0.14, SCALE);
    }
    g.box(0.8, -0.8, -5, 3.6, 1.1, 2.8, 0x7a4330, 0, 0, 0.7).box(-2.2, -0.8, -11, 2.2, 0.9, 2, SCALE, 0, 0, 0.8);
  },
  // The rest of the Rigoletto, +z towards the bow: just under and at the surface. Broken plates, a few ribs, the open
  // hatches with its old cars, what is left of the bridge, and the funnel.
  rigopoppa(g: Geo) {
    // The two sides, broken, here a little above the water and there just under it.
    const rim = [0.5, 0.9, -0.2, 0.7, 0.3, -0.3, 1.1, 0.6, -0.2, 0.9];
    rim.forEach((top, k) => {
      const z = -19.6 + k * 4.33;
      for (const s of [-1, 1]) {
        const w = k < 1 ? 5.2 : k > 8 ? 4.6 : 6;
        const y = s > 0 ? top : rim[(k + 3) % rim.length]!;
        g.box(s * w, -1.6, z, 0.5, 1.75 + y, 4, k % 3 === 0 ? SCALE : k % 3 === 1 ? RUST : 0x7a4330);
        if (y > 0.4) g.box(s * (w - 0.3), y - 0.08, z + 0.6, 0.9, 0.25, 2.2, 0xc4703a);
      }
    });
    // Decks that are still there, and pale weed on them.
    for (const [x, z, w, d, hex] of [[0, -18.5, 10, 5, 0x8a4a32], [-2.5, -9, 5, 6, SCALE], [2, 1.5, 6.5, 4, 0x7a4330], [-1, 13, 9, 3.5, 0x8a4a32], [1.5, 19, 7, 5, SCALE]] as const) g.box(x, -0.5, z, w, 0.65, d, hex);
    for (const [x, z] of [[-3, -17.5], [3.5, 2], [-2, 19.5]] as const) g.box(x, 0.15, z, 2.2, 0.08, 1.6, 0x5f7a4a);
    // Ribs, bare and curved.
    for (const z of [-3, 10.5, 17.5]) {
      for (const s of [-1, 1]) g.limb(s * 5.9, -1, z, s * 5.6, 1.9, z, 0.18, SCALE, 0.16).limb(s * 5.6, 1.9, z, s * 3.8, 2.4, z, 0.16, SCALE, 0.08);
    }
    // What is left of the bridge, and the funnel, lying over.
    g.box(0, -0.6, -13, 7, 2.4, 5, 0x7a4330).box(-0.6, 1.8, -13.4, 4.6, 1.3, 3.2, RUST).box(-0.6, 2.2, -11.75, 4, 0.5, 0.15, SOOT);
    g.limb(1.8, 1.5, -16, 3.4, 4.4, -16.6, 0.85, SCALE, 0.7).limb(3.4, 4.4, -16.6, 3.8, 5.1, -16.8, 0.72, SOOT, 0.72);
    // A derrick that has come down, and loose plates.
    g.limb(-1, 0.2, 2, 4.5, 2.2, 14, 0.2, SCALE, 0.14);
    g.box(3, -0.6, -2, 3, 0.9, 2.2, RUST, 0, 0, 0.6).box(-3.4, -0.6, 0.5, 2.4, 1, 3, SCALE, 0, 0, 0.7).box(0.4, -0.8, 21, 4, 1, 1.9, 0x7a4330, 0, 0, 0.6);
  },
};
