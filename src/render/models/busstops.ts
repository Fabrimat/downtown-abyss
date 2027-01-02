/**
 * A bus stop beside a way for cycles that goes on over it: the platform of rubber tiles with its ramps, the post at
 * its head, the low kerbs that keep cars out of the lane, the shelter under solar panels, the pole and the bin.
 * All of them face +z, which on the platform and at the shelter is the road.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { LAMP, LIGHT, WOOD } from './parts';

type Key = Extract<ArchKey, 'busdeck' | 'busramp' | 'buspost' | 'lanekerb' | 'solarshelter' | 'buspole' | 'rimbin' | 'medianbed'>;

const RUBBER = 0x2d3038;
const ORANGE = 0xe8762c;
const RED = 0xc4483c;
const BLUE = 0x3b6fb6;
const PALE = 0xeeeae0;
const YELLOW = 0xf2c230;
const COAL = 0x3d424d;
const CELL = 0x243a63;
const SKY = 0x8ecbe8;
const INK = 0x2b3040;
const BROWN = 0x7a5138;
const RIM = 0x4c9a5b;
const STONE = 0xd9d4c6;
const SOIL = 0x8a7357;
const GROWTH = 0x6f9a52;

/** The letters as strokes on a net of 4 by 6. */
const LETTERS: Record<string, readonly (readonly [number, number, number, number])[]> = {
  F: [[0, 0, 0, 6], [0, 6, 3.6, 6], [0, 3.1, 3, 3.1]],
  E: [[0, 0, 0, 6], [0, 6, 3.6, 6], [0, 3.1, 3, 3.1], [0, 0, 3.6, 0]],
  R: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 4, 5], [4, 5, 3, 3], [3, 3, 0, 3], [2, 3, 4, 0]],
  M: [[0, 0, 0, 6], [0, 6, 2, 3], [2, 3, 4, 6], [4, 6, 4, 0]],
  A: [[0, 0, 2, 6], [2, 6, 4, 0], [0.8, 2, 3.2, 2]],
  T: [[2, 0, 2, 6], [0, 6, 4, 6]],
};

/** A word with its middle at `x`, so many metres high, flat at `z`. */
function write(g: Geo, text: string, x: number, y: number, z: number, high: number): void {
  const unit = high / 6;
  let at = x - ((text.length * 5.6 - 1.6) * unit) / 2;
  for (const c of text) {
    for (const [ax, ay, bx, by] of LETTERS[c] ?? []) {
      const d = Math.hypot(bx - ax, by - ay);
      const [ux, uy] = [((bx - ax) / d) * 0.45, ((by - ay) / d) * 0.45];
      const p = (u: number, v: number, s: number, q: number): number[] => [at + (u + ux * s - uy * q) * unit, y + (v + uy * s + ux * q) * unit, z];
      g.quad(p(ax, ay, -1, -1), p(bx, by, 1, -1), p(bx, by, 1, 1), p(ax, ay, -1, 1), INK);
    }
    at += 5.6 * unit;
  }
}

export const BUS_STOPS: Record<Key, (g: Geo) => void> = {
  // Red where one gets on, towards the road, then blue, white and blue where the bicycles pass.
  busdeck: (g) => {
    for (const [from, to, colour] of [[-0.925, -0.525, BLUE], [-0.525, -0.125, PALE], [-0.125, 0.275, BLUE], [0.275, 0.925, RED]] as const) {
      g.box(0, 0, (from + to) / 2, 2.73, 0.15, to - from, colour);
    }
  },
  // Black, going down towards +x, with orange squares.
  busramp: (g) => {
    // A wedge, closed all round: one can look at it from below when it tips into the hole.
    g.quad([-0.5, 0.15, 0.925], [0.5, 0, 0.925], [0.5, 0, -0.925], [-0.5, 0.15, -0.925], RUBBER);
    g.tri3([-0.5, 0, 0.925], [0.5, 0, 0.925], [-0.5, 0.15, 0.925], RUBBER, 0).tri3([0.5, 0, -0.925], [-0.5, 0, -0.925], [-0.5, 0.15, -0.925], RUBBER, 0);
    g.quad([-0.5, 0, -0.925], [0.5, 0, -0.925], [0.5, 0, 0.925], [-0.5, 0, 0.925], RUBBER);
    g.quad([-0.5, 0, -0.925], [-0.5, 0, 0.925], [-0.5, 0.15, 0.925], [-0.5, 0.15, -0.925], RUBBER);
    for (const z of [-0.6, 0, 0.6]) g.quad([-0.2, 0.13, z + 0.17], [0.14, 0.079, z + 0.17], [0.14, 0.079, z - 0.17], [-0.2, 0.13, z - 0.17], ORANGE);
  },
  // A short orange drum with a round blue sign, and an arrow that points down to the left.
  buspost: (g) => {
    g.cyl(0, 0, 0, 0.19, 0.17, 0.85, 8, ORANGE).cyl(0, 0.85, 0, 0.05, 0.05, 0.12, 5, COAL);
    g.roll(0, 1.14, 0, 0.29, 0.08, 10, PALE).roll(0, 1.14, 0.03, 0.25, 0.07, 10, BLUE);
    for (const [x0, y0, x1, y1] of [[0.12, 1.26, -0.12, 1.02], [-0.12, 1.02, -0.12, 1.19], [-0.12, 1.02, 0.05, 1.02]] as const) g.limb(x0, y0, 0.09, x1, y1, 0.09, 0.02, PALE, 0.02);
  },
  // A low kerb with two short posts, yellow and white.
  lanekerb: (g) => {
    g.box(0, 0, 0, 1.8, 0.15, 0.24, ORANGE, 0, 0, 0.94, 0.6);
    for (const x of [-0.55, 0.55]) g.cyl(x, 0.15, 0, 0.055, 0.05, 0.27, 5, YELLOW).cyl(x, 0.42, 0, 0.05, 0.048, 0.16, 5, PALE).cyl(x, 0.58, 0, 0.048, 0.045, 0.14, 5, YELLOW);
  },
  // Dark grey, with solar panels on the roof, and at one end an oval totem.
  solarshelter: (g) => {
    for (const x of [-1.95, 1.2]) g.box(x, 0, -0.5, 0.12, 2.4, 0.12, COAL);
    g.box(-0.35, 2.4, 0, 3.5, 0.12, 1.45, COAL);
    for (const x of [-1.55, -0.75, 0.05, 0.85]) g.box(x, 2.52, 0, 0.74, 0.06, 1.3, CELL).box(x, 2.58, 0, 0.03, 0.025, 1.3, SKY);
    g.box(-0.4, 0.3, -0.5, 3.05, 1.9, 0.04, 0xa9cfd6).box(-0.4, 2.2, -0.55, 3.15, 0.08, 0.09, COAL).box(-0.6, 0.42, -0.25, 1.9, 0.08, 0.4, WOOD);
    for (const x of [-1.4, 0.2]) g.box(x, 0, -0.25, 0.08, 0.42, 0.3, COAL);
    g.box(-0.4, 2.36, 0.3, 2.6, 0.04, 0.12, LIGHT, 0, LAMP);
    // The totem: round above and below.
    g.box(1.62, 0.5, -0.1, 0.9, 1.6, 0.16, COAL).roll(1.62, 2.1, -0.1, 0.45, 0.16, 10, COAL).roll(1.62, 0.5, -0.1, 0.45, 0.16, 10, COAL);
    g.box(1.62, 1.5, -0.1, 0.8, 0.3, 0.22, PALE, 0, LAMP);
    write(g, 'FERMATA', 1.62, 1.59, 0.032, 0.12);
  },
  // A tall pole with a light blue plate and the drawing of a bus, on both sides.
  buspole: (g) => {
    g.cyl(0, 0, 0, 0.055, 0.05, 2.6, 5, COAL, 0, 0, false).box(0, 2.55, 0, 0.84, 0.74, 0.07, SKY);
    for (const s of [-1, 1]) {
      g.box(0, 2.78, s * 0.05, 0.6, 0.34, 0.02, PALE).box(0, 2.92, s * 0.072, 0.5, 0.14, 0.02, INK);
      for (const x of [-0.18, 0.18]) g.roll(x, 2.76, s * 0.075, 0.07, 0.03, 8, INK);
    }
  },
  // Long in x: a kerb of pale stone all round, and inside it low green over dark soil.
  medianbed: (g) => {
    for (const z of [-0.7, 0.7]) g.box(0, 0, z, 3, 0.26, 0.2, STONE);
    for (const x of [-1.43, 1.43]) g.box(x, 0, 0, 0.14, 0.26, 1.2, STONE);
    g.box(0, 0, 0, 2.72, 0.2, 1.2, SOIL);
    for (const [x, z, r] of [[-0.8, 0.15, 0.34], [0.3, -0.2, 0.4], [1.0, 0.18, 0.28]] as const) g.box(x, 0.2, z, r * 1.6, 0.08, r, GROWTH);
  },
  rimbin: (g) => void g.cyl(0, 0, 0, 0.26, 0.31, 0.88, 8, BROWN).cyl(0, 0.88, 0, 0.35, 0.33, 0.14, 8, RIM),
};
