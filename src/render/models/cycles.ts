/**
 * Bicycles, scooters and motorcycles, without anybody on them: a rider is a person of their own, who sits
 * on the saddle. All of them look at +z. Built from the same primitives as everything
 * else, see geometry.ts.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { CREAM, DARK, LAMP, LIGHT, RED, STEEL, T, TYRE, WHITE, WOOD, type P } from './parts';

type Key = Extract<ArchKey, 'cycle' | 'familybike' | 'cargobike' | 'racer' | 'scooter' | 'delivery' | 'motorbike' | 'cruiser'>;

const LEATHER = 0x8a5a3c;
const SPOKES = 0xb4bbc4;
const CHROME = 0xdfe5ea;
const BASKET = 0xc99a62;

/** A thin wheel: the tyre, and a paler disc in it that stands for the spokes. */
function wheel(g: Geo, y: number, z: number, wide = 0.05, x = 0, r = y): void {
  g.roll(x, y, z, r, wide, 11, TYRE, 0, true).roll(x, y, z, r * 0.84, wide + 0.07, 9, SPOKES, 0, true);
}

/** A tube of the frame. It has to lean a little: `limb` knows no upright ones. */
function tube(g: Geo, a: P, b: P, r: number, hex: number, tint = 0): void {
  g.limb(a[0], a[1], a[2], b[0], b[1], b[2], r, hex, r, tint);
}

function scooter(g: Geo): void {
  g.roll(0, 0.24, 0.62, 0.24, 0.12, 10, TYRE, 0, true).roll(0, 0.24, -0.62, 0.24, 0.14, 10, TYRE, 0, true).roll(0, 0.24, 0.62, 0.13, 0.19, 8, CHROME, 0, true).roll(0, 0.24, -0.62, 0.13, 0.21, 8, CHROME, 0, true);
  g.box(0, 0.26, 0.05, 0.36, 0.09, 0.7, WHITE, T).box(0, 0.35, 0.06, 0.3, 0.02, 0.6, DARK);
  g.box(0, 0.28, -0.52, 0.42, 0.42, 0.78, WHITE, T, 0, 0.8, 0.86).box(0, 0.7, -0.44, 0.32, 0.11, 0.74, LEATHER, 0, 0, 0.92, 0.94);
  g.box(0, 0.3, 0.42, 0.44, 0.6, 0.1, WHITE, T, 0, 0.72).box(0, 0.42, 0.66, 0.18, 0.1, 0.4, WHITE, T, 0, 0.8, 0.7);
  tube(g, [0, 0.24, 0.62], [0, 0.98, 0.4], 0.035, STEEL);
  g.box(0, 0.9, 0.4, 0.24, 0.18, 0.18, WHITE, T, 0, 0.8).box(0, 0.98, 0.33, 0.62, 0.04, 0.05, DARK);
  for (const s of [-1, 1]) {
    tube(g, [s * 0.28, 1, 0.34], [s * 0.35, 1.18, 0.38], 0.012, STEEL);
    g.box(s * 0.35, 1.16, 0.38, 0.11, 0.08, 0.03, CHROME);
  }
  g.box(0, 0.93, 0.505, 0.14, 0.12, 0.05, LIGHT, 0, LAMP).box(0, 0.5, -0.93, 0.2, 0.1, 0.05, 0xe23b30, 0, LAMP);
}

/** The frame that all pedal bikes have in common, `low` with a step in the middle. */
function frame(g: Geo, back: number, front: number, low: boolean): void {
  const pedals: P = [0, 0.3, -0.08];
  const head: P = [0, 0.8, front - 0.17];
  tube(g, pedals, [0, 0.86, -0.22], 0.028, WHITE, T);
  tube(g, pedals, head, 0.032, WHITE, T);
  tube(g, low ? [0, 0.5, -0.13] : [0, 0.76, -0.19], [0, low ? 0.74 : 0.8, front - 0.18], 0.028, WHITE, T);
  tube(g, [0, 0.34, back], pedals, 0.024, WHITE, T);
  tube(g, [0, 0.34, back], [0, 0.76, -0.19], 0.02, WHITE, T);
  tube(g, [0, 0.34, front], [0, 0.96, front - 0.2], 0.026, STEEL);
  g.roll(0.05, 0.3, -0.08, 0.1, 0.03, 8, DARK, 0, true);
}

/** Lights that burn at night, white in front and red behind. */
function lamps(g: Geo, y: number, z: number, by: number, bz: number, w = 0.1): void {
  g.box(0, y, z, w, w, 0.06, LIGHT, 0, LAMP).box(0, by, bz, w, w * 0.8, 0.05, 0xe23b30, 0, LAMP);
}

export const CYCLES: Record<Key, (g: Geo) => void> = {
  // Upright, with mudguards and a rack.
  cycle: (g) => {
    wheel(g, 0.34, 0.54);
    wheel(g, 0.34, -0.54);
    frame(g, -0.54, 0.54, true);
    g.box(0, 0.86, -0.23, 0.2, 0.08, 0.28, LEATHER, 0, 0, 0.9, 0.7).box(0, 0.96, 0.31, 0.56, 0.04, 0.05, DARK);
    for (const s of [-1, 1]) g.box(s * 0.27, 0.955, 0.24, 0.05, 0.05, 0.14, LEATHER);
    g.box(0, 0.7, -0.56, 0.16, 0.03, 0.4, STEEL).box(0, 0.69, 0.56, 0.08, 0.03, 0.34, WHITE, T);
    lamps(g, 0.8, 0.46, 0.6, -0.79);
    // Somebody's dinner on the rack, in a box with a bright lid.
    g.kit(1).box(0, 0.74, -0.68, 0.56, 0.46, 0.5, CREAM).box(0, 1.2, -0.68, 0.6, 0.08, 0.54, WHITE, T).box(0, 0.86, -0.935, 0.34, 0.22, 0.02, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 0.285, 0.86, -0.68, 0.02, 0.22, 0.3, WHITE, T);
    g.kit(0);
  },
  // A basket in front, a small seat behind.
  familybike: (g) => {
    wheel(g, 0.34, 0.56);
    wheel(g, 0.34, -0.56);
    frame(g, -0.56, 0.56, true);
    g.box(0, 0.86, -0.23, 0.2, 0.08, 0.28, DARK, 0, 0, 0.9, 0.7).box(0, 0.96, 0.33, 0.58, 0.04, 0.05, DARK);
    g.box(0, 0.8, 0.63, 0.34, 0.24, 0.3, BASKET, 0, 0, 1.16, 1.12).box(0, 1.01, 0.63, 0.3, 0.05, 0.26, 0x7fb352);
    g.box(0, 0.72, -0.58, 0.3, 0.1, 0.32, WHITE, T).box(0, 0.8, -0.74, 0.3, 0.42, 0.06, WHITE, T, 0, 0.9);
    for (const s of [-1, 1]) g.box(s * 0.15, 0.4, -0.52, 0.04, 0.36, 0.12, DARK);
    lamps(g, 0.62, 0.8, 0.56, -0.92);
  },
  // Two wheels in front and a box between them: children, shopping or somebody's dinner.
  cargobike: (g) => {
    wheel(g, 0.34, -0.82);
    for (const s of [-1, 1]) wheel(g, 0.27, 0.62, 0.06, s * 0.41);
    tube(g, [0, 0.34, -0.82], [0, 0.3, -0.36], 0.026, DARK);
    tube(g, [0, 0.3, -0.36], [0, 0.86, -0.5], 0.03, DARK);
    tube(g, [0, 0.34, -0.82], [0, 0.76, -0.47], 0.02, DARK);
    tube(g, [0, 0.3, -0.36], [0, 0.4, 0.2], 0.04, DARK);
    g.roll(0.05, 0.3, -0.36, 0.1, 0.03, 8, DARK, 0, true);
    g.box(0, 0.32, 0.6, 0.66, 0.5, 0.94, WHITE, T, 0, 1.08, 1.06).box(0, 0.79, 0.6, 0.62, 0.06, 0.92, WOOD).box(0, 0.85, 0.6, 0.05, 0.04, 0.8, CREAM);
    g.box(0, 0.86, -0.51, 0.2, 0.08, 0.28, LEATHER, 0, 0, 0.9, 0.7).box(0, 0.98, 0.02, 0.6, 0.04, 0.05, DARK);
    tube(g, [0, 0.4, 0.1], [0, 0.98, 0.03], 0.024, DARK);
    lamps(g, 0.5, 1.12, 0.62, -1.08, 0.12);
  },
  // Light, with bent handlebars and a narrow saddle.
  racer: (g) => {
    wheel(g, 0.34, 0.5, 0.035);
    wheel(g, 0.34, -0.5, 0.035);
    frame(g, -0.5, 0.5, false);
    g.box(0, 0.88, -0.24, 0.13, 0.06, 0.28, DARK, 0, 0, 0.9, 0.6).box(0, 0.93, 0.34, 0.42, 0.04, 0.05, DARK);
    for (const s of [-1, 1]) g.box(s * 0.2, 0.8, 0.43, 0.04, 0.17, 0.05, DARK).box(s * 0.2, 0.92, 0.4, 0.045, 0.045, 0.14, CREAM);
    g.box(0, 0.46, 0.09, 0.07, 0.19, 0.07, 0x7fb6c9);
    lamps(g, 0.84, 0.36, 0.74, -0.26, 0.05);
  },
  // Small wheels, a shield for the knees and a seat for two.
  scooter: (g) => scooter(g),
  // The same with a box behind the saddle, in the colours of whoever sends it out.
  delivery: (g) => {
    scooter(g);
    g.box(0, 0.72, -0.86, 0.36, 0.06, 0.5, STEEL).box(0, 0.78, -0.88, 0.62, 0.48, 0.56, CREAM).box(0, 1.26, -0.88, 0.66, 0.08, 0.6, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 0.315, 0.9, -0.88, 0.02, 0.24, 0.32, WHITE, T);
    g.box(0, 0.9, -1.165, 0.36, 0.24, 0.02, WHITE, T).box(0, 0.8, -1.17, 0.2, 0.06, 0.03, 0xe23b30, 0, LAMP);
  },
  // Fast: a tank with shoulders, an engine that shows and a tail that points up.
  motorbike: (g) => {
    g.roll(0, 0.33, 0.72, 0.33, 0.13, 11, TYRE, 0, true).roll(0, 0.33, -0.7, 0.33, 0.18, 11, TYRE, 0, true).roll(0, 0.33, 0.72, 0.19, 0.2, 8, STEEL, 0, true).roll(0, 0.33, -0.7, 0.19, 0.25, 8, STEEL, 0, true);
    g.box(0, 0.26, 0.04, 0.32, 0.4, 0.56, DARK, 0, 0, 0.9).box(0, 0.36, 0.04, 0.36, 0.05, 0.4, STEEL).box(0, 0.46, 0.04, 0.35, 0.05, 0.4, STEEL);
    g.box(0, 0.66, 0.14, 0.36, 0.28, 0.6, WHITE, T, 0, 0.7, 0.8).box(0, 0.68, -0.36, 0.28, 0.1, 0.5, DARK, 0, 0, 0.9).box(0, 0.7, -0.76, 0.22, 0.14, 0.42, WHITE, T, 0, 0.7, 0.8);
    g.box(0, 0.6, 0.6, 0.32, 0.4, 0.3, WHITE, T, 0, 0.7, 0.6).box(0, 0.98, 0.56, 0.24, 0.16, 0.05, 0x7fb6c9, 0, 0, 0.7);
    for (const s of [-1, 1]) {
      tube(g, [s * 0.1, 0.33, 0.72], [s * 0.1, 0.86, 0.48], 0.03, CHROME);
      g.box(s * 0.26, 0.92, 0.42, 0.24, 0.045, 0.05, DARK);
      tube(g, [s * 0.09, 0.33, -0.7], [s * 0.09, 0.36, -0.2], 0.035, STEEL);
    }
    tube(g, [0.2, 0.3, 0.1], [0.2, 0.5, -0.78], 0.055, CHROME);
    g.box(0, 0.72, 0.755, 0.2, 0.12, 0.05, LIGHT, 0, LAMP).box(0, 0.76, -0.98, 0.16, 0.07, 0.04, 0xe23b30, 0, LAMP);
  },
  // Long and low, with wide handlebars, chrome and bags for a week away.
  cruiser: (g) => {
    g.roll(0, 0.35, 0.86, 0.35, 0.13, 11, TYRE, 0, true).roll(0, 0.33, -0.74, 0.33, 0.22, 11, TYRE, 0, true).roll(0, 0.35, 0.86, 0.23, 0.2, 9, CHROME, 0, true).roll(0, 0.33, -0.74, 0.2, 0.29, 8, CHROME, 0, true);
    g.box(0, 0.22, 0.02, 0.36, 0.36, 0.52, CHROME, 0, 0, 0.8).box(0, 0.3, 0.02, 0.4, 0.05, 0.36, DARK).box(0, 0.4, 0.02, 0.39, 0.05, 0.36, DARK);
    g.box(0, 0.58, 0.2, 0.34, 0.24, 0.62, WHITE, T, 0, 0.66, 0.74).box(0, 0.58, -0.3, 0.38, 0.12, 0.44, LEATHER, 0, 0, 0.9).box(0, 0.68, -0.66, 0.3, 0.1, 0.34, LEATHER, 0, 0, 0.9);
    g.box(0, 0.64, -0.92, 0.26, 0.05, 0.34, WHITE, T).box(0, 0.7, 0.88, 0.18, 0.05, 0.46, WHITE, T).box(0, 0.76, -0.86, 0.06, 0.34, 0.04, CHROME);
    for (const s of [-1, 1]) {
      tube(g, [s * 0.1, 0.35, 0.86], [s * 0.1, 0.98, 0.46], 0.03, CHROME);
      tube(g, [s * 0.06, 0.96, 0.46], [s * 0.36, 1.1, 0.24], 0.022, CHROME);
      g.box(s * 0.38, 1.08, 0.19, 0.05, 0.05, 0.14, DARK).box(s * 0.25, 0.34, -0.74, 0.16, 0.3, 0.42, LEATHER, 0, 0, 0.94);
      tube(g, [s * 0.24, 0.24, 0.16], [s * 0.24, 0.27, -0.46], 0.05, CHROME);
    }
    g.roll(0, 0.86, 0.62, 0.1, 0.12, 9, CHROME).box(0, 0.79, 0.685, 0.13, 0.13, 0.03, LIGHT, 0, LAMP).box(0, 0.56, -1.05, 0.12, 0.08, 0.05, RED, 0, LAMP);
  },
};
