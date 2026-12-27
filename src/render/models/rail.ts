/** Stations and the different kinds of trains. Built from the same primitives as everything else, see geometry.ts. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<
  ArchKey,
  'station' | 'terminus' | 'stairs' | 'points' | 'railsignal' | 'express' | 'expresscar' | 'railcar' | 'railcoach' | 'steamer' | 'oldcoach' | 'boxcar' | 'tankcar' | 'hopper' | 'shunter' | 'railcrane'
>;

const WHITE = 0xffffff;
const CREAM = 0xf4efe2;
const DARK = 0x3b4252;
const GLASS = 0x7fb6c9;
const LIGHT = 0xfff0c2;
const STONE = 0xd9d2c2;
const STEEL = 0x9aa3ad;
const SLATE = 0x5f6f80;
const TYRE = 0x2f343d;
const RED = 0xe4574c;
/** Glow kinds, as in geometry.ts, which imports this file. */
const LAMP = 3;
const ALWAYS = 4;
const T = 1;

/** Two bogies with four wheels each. */
function bogies(g: Geo, at = 3.6, r = 0.45): void {
  for (const z of [-at - 0.6, -at + 0.6, at - 0.6, at + 0.6]) for (const s of [-1, 1]) g.roll(s * 1.05, r, z, r, 0.2, 7, TYRE, 0, true);
}

/** A clock with its hands at ten past ten, on the front. */
function clock(g: Geo, x: number, y: number, z: number, r: number): void {
  g.roll(x, y, z, r, 0.16, 12, DARK).roll(x, y, z + 0.06, r * 0.86, 0.14, 12, 0xfdf6e3);
  g.box(x - r * 0.2, y + r * 0.1, z + 0.16, r * 0.5, 0.09, 0.04, DARK).box(x + r * 0.22, y, z + 0.16, 0.09, r * 0.62, 0.04, DARK);
}

export const RAIL: Record<Key, (g: Geo) => void> = {
  // A long house with a hall in the middle.
  station: (g) => {
    g.box(0, 0, 0, 30, 0.5, 9, STONE);
    for (const s of [-1, 1]) {
      g.box(s * 10, 0.5, 0, 9.6, 5, 7.4, WHITE, T).roof(s * 10, 5.5, 0, 10.4, 2.6, 8.4, SLATE);
      for (const x of [7, 10, 13]) {
        g.box(s * x, 1.9, 3.72, 1.5, 2.3, 0.08, GLASS, 0, LAMP).box(s * x, 1.9, -3.72, 1.5, 2.3, 0.08, GLASS, 0, LAMP).box(s * x, 4.2, 3.76, 1.9, 0.25, 0.16, CREAM);
      }
      g.box(s * 10, 3.4, 4.3, 9.8, 0.16, 1.6, DARK);
    }
    g.box(0, 0.5, 0, 10.4, 7.4, 8.4, WHITE, T).box(0, 7.9, 0, 11, 0.4, 9, CREAM).roofz(0, 8.3, 0, 11, 2.7, 9, SLATE);
    for (const x of [-3, 0, 3]) g.box(x, 0.5, 4.24, 2, 3.5, 0.08, GLASS, 0, LAMP).box(x, 0.5, -4.24, 2, 3.5, 0.08, GLASS, 0, LAMP).box(x, 4, 4.28, 2.4, 0.3, 0.14, CREAM);
    clock(g, 0, 6.2, 4.24, 1.05);
    for (const x of [-12, 12]) g.box(x, 0.5, 4.1, 2.2, 0.45, 0.6, 0xb98546);
  },
  // The hall of a railway that ends here: a great arch of glass between two wings, and a clock tower.
  terminus: (g) => {
    g.box(0, 0, 0, 46, 0.4, 13, STONE);
    for (const s of [-1, 1]) {
      g.box(s * 16.5, 0.4, 0, 12.6, 8.6, 11, WHITE, T).box(s * 16.5, 9, 0, 13.2, 0.6, 11.6, CREAM).box(s * 16.5, 9.6, 0, 11.4, 1.6, 9.6, SLATE, 0, 0, 0.84, 0.8);
      for (const x of [12.6, 16.5, 20.4]) {
        g.box(s * x, 1, 5.54, 2.1, 3, 0.08, GLASS, 0, LAMP).box(s * x, 5.4, 5.54, 1.7, 2.2, 0.08, GLASS, 0, LAMP).box(s * x, 4.3, 5.6, 2.5, 0.24, 0.2, CREAM);
      }
      g.box(s * 10.4, 0.4, 5.2, 1.3, 11.4, 1.6, CREAM).box(s * 10.4, 11.8, 5.2, 1.8, 0.7, 2, STONE);
    }
    // The roof over the middle, in steps of an arch.
    const n = 8;
    for (let k = 0; k < n; k++) {
      const a = (Math.PI * k) / n;
      const b = (Math.PI * (k + 1)) / n;
      const [x0, y0, x1, y1] = [-Math.cos(a) * 10, 7 + Math.sin(a) * 7, -Math.cos(b) * 10, 7 + Math.sin(b) * 7];
      const hex = k % 2 ? 0x8fb9c4 : 0x7aa7b4;
      g.sheet([x0, y0, 6], [x1, y1, 6], [x1, y1, -6], hex).sheet([x0, y0, 6], [x1, y1, -6], [x0, y0, -6], hex);
      // The windows at both ends of the hall.
      g.box((x0 + x1) / 2, 0.4, 5.3, Math.abs(x1 - x0) - 0.3, (y0 + y1) / 2 - 1, 0.12, GLASS, 0, LAMP);
      g.box((x0 + x1) / 2, 6, -5.3, Math.abs(x1 - x0) - 0.3, (y0 + y1) / 2 - 6.6, 0.12, GLASS, 0, LAMP);
      g.box(x0, 0.4, 5.44, 0.3, y0 - 0.7, 0.2, CREAM);
    }
    g.box(0, 4, 5.9, 20, 0.35, 2.2, DARK);
    g.box(0, 13.6, 4.9, 3.6, 3, 1.4, WHITE, T).box(0, 16.6, 4.9, 4.2, 0.4, 2, CREAM);
    clock(g, 0, 15.1, 5.6, 1.25);
  },
  // Down to the street under the tracks. Stands on the platform.
  stairs: (g) => {
    g.box(0, 0, -0.85, 3.6, 1.9, 0.12, CREAM).box(0, 0, 0.85, 3.6, 1.9, 0.12, CREAM).box(-1.74, 0, 0, 0.12, 1.9, 1.7, CREAM).box(0.1, 0.8, 0, 3.4, 0.04, 1.56, 0x23262e);
    for (const x of [-1.5, 1.5]) for (const z of [-0.8, 0.8]) g.box(x, 1.9, z, 0.12, 1.5, 0.12, DARK);
    g.box(0, 3.4, 0, 3.8, 0.16, 2.1, WHITE, T).box(1.84, 2.8, 0, 0.1, 0.5, 1, 0x3a7ca5, 0, LAMP);
  },
  // The lamp beside a switch, with the lever that throws it.
  points: (g) => {
    g.box(0, 0, 0, 0.9, 0.24, 0.6, DARK).box(0, 0.24, 0, 0.14, 0.7, 0.14, STEEL).box(0, 0.92, 0, 0.44, 0.44, 0.44, 0x23262e).box(0, 1.0, 0, 0.3, 0.28, 0.48, LIGHT, 0, ALWAYS);
    g.limb(0.3, 0.2, 0, 0.62, 0.85, 0, 0.04, RED, 0.04).ball(0.62, 0.88, 0, 0.1, 0.1, 0.1, CREAM);
  },
  railsignal: (g) => {
    g.box(0, 0, 0, 0.6, 0.3, 0.6, STONE).box(0, 0.3, 0, 0.16, 4.5, 0.16, STEEL).box(0, 3.5, 0.12, 0.62, 1.5, 0.22, 0x23262e).box(0, 5, 0, 0.7, 0.08, 0.5, 0x23262e);
    g.box(0, 2.6, 0.1, 0.5, 0.5, 0.05, CREAM);
  },

  // Low, long nosed and quick.
  express: (g) => {
    g.box(0, 0.35, -0.6, 2.7, 0.4, 11, DARK).box(0, 0.7, -2.1, 2.8, 2.9, 8.2, CREAM, 0, 0, 0.9, 1).box(0, 1.1, -2.1, 2.84, 0.5, 8.26, WHITE, T);
    // The nose in three steps.
    g.box(0, 0.7, 2.9, 2.74, 2.5, 1.9, WHITE, T, 0, 0.88, 0.8).box(0, 0.6, 4.3, 2.6, 1.75, 1.5, WHITE, T, 0, 0.82, 0.5).box(0, 0.5, 5.4, 2.2, 1.05, 1.4, WHITE, T, 0, 0.7, 0.4);
    g.box(0, 2.35, 3.1, 2.1, 0.75, 1.3, 0x23262e, 0, 0, 0.8, 0.4).box(0, 1.1, 3.5, 2.7, 0.4, 2.4, WHITE, T, 0, 0.96, 0.9);
    g.box(0, 3.58, -2.1, 1.3, 0.1, 8.12, WHITE, T).box(0, 3.66, -4, 0.9, 0.16, 2.2, DARK).box(-0.7, 1.05, 5.9, 0.4, 0.16, 0.3, LIGHT, 0, ALWAYS).box(0.7, 1.05, 5.9, 0.4, 0.16, 0.3, LIGHT, 0, ALWAYS);
    bogies(g, 3.4, 0.42);
  },
  expresscar: (g) => {
    g.box(0, 0.35, 0, 2.7, 0.4, 12, DARK).box(0, 0.7, 0, 2.8, 2.9, 12.1, CREAM, 0, 0, 0.9, 1).box(0, 1.1, 0, 2.84, 0.5, 12.16, WHITE, T).box(0, 2.05, 0, 2.74, 0.7, 10.6, 0x23262e).box(0, 3.58, 0, 1.3, 0.1, 12.02, WHITE, T).box(0, 3.66, 3.6, 0.9, 0.12, 1.8, DARK).box(0, 3.66, -3.6, 0.9, 0.12, 1.8, DARK);
    bogies(g, 4, 0.42);
  },
  // Boxy, with many doors, for the way to work.
  railcar: (g) => {
    g.box(0, 0.5, 0, 2.6, 0.35, 11.9, DARK).box(0, 0.85, 0, 2.8, 2.6, 11.9, WHITE, T).box(0, 1.9, -0.8, 2.84, 0.9, 9.6, GLASS).box(0, 3.45, 0, 2.6, 0.2, 11.6, WHITE, T);
    for (const z of [-4.4, -2.2, 0, 2.2]) g.box(0, 3.65, z, 1.3, 0.14, 0.9, CREAM);
    g.box(0, 3.46, 5, 2.66, 0.22, 1.5, 0xf0b63c);
    for (const z of [-4.2, -1.4, 1.4]) g.box(0, 0.9, z, 2.88, 2.2, 1.3, CREAM).box(0, 1.8, z, 2.94, 1, 0.9, GLASS);
    g.box(0, 1.9, 5.92, 2.3, 1.1, 0.1, GLASS).box(0, 0.9, 5.94, 2.5, 0.75, 0.1, 0xf0b63c).box(0, 3.05, 5.95, 1.5, 0.3, 0.06, 0xffb347, 0, ALWAYS);
    g.box(-0.95, 1.1, 6, 0.36, 0.24, 0.05, LIGHT, 0, ALWAYS).box(0.95, 1.1, 6, 0.36, 0.24, 0.05, LIGHT, 0, ALWAYS);
    bogies(g);
  },
  railcoach: (g) => {
    g.box(0, 0.5, 0, 2.6, 0.35, 11.9, DARK).box(0, 0.85, 0, 2.8, 2.6, 11.9, WHITE, T).box(0, 1.9, 0, 2.84, 0.9, 11, GLASS).box(0, 3.45, 0, 2.6, 0.2, 11.6, WHITE, T);
    for (const z of [-4.4, -2.2, 0, 2.2, 4.4]) g.box(0, 3.65, z, 1.3, 0.14, 0.9, CREAM);
    for (const z of [-4.2, -1.4, 1.4, 4.2]) g.box(0, 0.9, z, 2.88, 2.2, 1.3, CREAM).box(0, 1.8, z, 2.94, 1, 0.9, GLASS);
    bogies(g);
  },
  // Boiler, chimney, dome, cab and the tender behind it, in one piece.
  steamer: (g) => {
    g.box(0, 0.7, 1, 2.22, 0.35, 9.4, 0x7a3d34).roll(0, 2.05, 2.7, 0.98, 6, 12, WHITE, T).roll(0, 2.05, 5.76, 1.02, 0.3, 12, DARK).roll(0, 2.05, 5.95, 0.5, 0.16, 10, STEEL);
    g.cyl(0, 2.9, 4.8, 0.32, 0.46, 1.1, 8, DARK).cyl(0, 2.95, 3, 0.42, 0.3, 0.55, 8, 0xe0b45c).cyl(0, 2.95, 1.6, 0.3, 0.24, 0.45, 8, 0xe0b45c);
    for (const z of [0.6, 2.2, 3.8]) g.roll(0, 2.05, z, 1.02, 0.12, 12, 0xe0b45c);
    g.box(0, 1, -1.3, 2.7, 2.3, 2, WHITE, T).box(0, 2.35, -1.3, 2.74, 0.7, 1.4, GLASS).box(0, 3.3, -1.4, 2.9, 0.18, 2.7, DARK);
    g.box(0, 0.7, -4.4, 2.6, 0.3, 3.4, DARK).box(0, 1, -4.4, 2.7, 1.5, 3.3, WHITE, T).box(0, 2.3, -4.4, 2.2, 0.4, 2.8, 0x2b2b30, 0, 0, 0.7);
    for (const z of [0.4, 2, 3.6]) for (const s of [-1, 1]) g.roll(s * 1.08, 0.72, z, 0.72, 0.18, 10, 0x9c4036, 0, true);
    for (const s of [-1, 1]) {
      g.box(s * 1.22, 0.7, 2, 0.1, 0.16, 3.6, STEEL).roll(s * 1.05, 0.4, 5, 0.4, 0.18, 8, 0x9c4036, 0, true);
      for (const z of [-5.3, -3.6]) g.roll(s * 1.05, 0.45, z, 0.45, 0.2, 8, 0x9c4036, 0, true);
    }
    g.sheet([-1.2, 0.2, 5.9], [1.2, 0.2, 5.9], [0, 0.9, 6.1], RED).box(0, 3.1, 5.9, 0.4, 0.4, 0.2, LIGHT, 0, ALWAYS);
  },
  oldcoach: (g) => {
    g.box(0, 0.55, 0, 2.5, 0.3, 11.9, DARK).box(0, 0.85, 0, 2.6, 1.2, 9.8, WHITE, T).box(0, 2.05, 0, 2.56, 0.9, 9.7, CREAM).box(0, 2.95, 0, 2.8, 0.3, 11.9, SLATE, 0, 0, 0.86, 1).box(0, 3.25, 0, 1.2, 0.25, 9, CREAM);
    for (let z = -4.2; z <= 4.3; z += 1.4) g.box(0, 2.15, z, 2.62, 0.66, 0.9, GLASS, 0, LAMP);
    for (const z of [-5.4, 5.4]) for (const s of [-1, 1]) g.box(s * 1.18, 0.85, z, 0.08, 2.1, 0.08, 0xe0b45c).box(s * 1.18, 1.65, z, 0.06, 0.08, 1, 0xe0b45c);
    bogies(g, 3.6);
  },
  boxcar: (g) => {
    g.box(0, 0.55, 0, 2.5, 0.3, 11.9, DARK).box(0, 0.85, 0, 2.7, 2.6, 11.5, WHITE, T).box(0, 3.45, 0, 2.8, 0.25, 11.7, SLATE, 0, 0, 0.7, 1).box(0, 1, 0, 2.78, 2.2, 2.6, WHITE, T).box(0, 1, 0, 2.84, 2.23, 0.1, DARK);
    for (const z of [-4.6, -3, 3, 4.6]) g.box(0, 0.85, z, 2.78, 2.6, 0.14, DARK);
    bogies(g, 3.8);
  },
  tankcar: (g) => {
    g.box(0, 0.55, 0, 2.4, 0.3, 11.9, DARK).roll(0, 2, 0, 1.2, 11, 12, WHITE, T).cyl(0, 3.1, 0, 0.45, 0.45, 0.4, 8, STEEL).box(0, 3.15, 0, 0.6, 0.08, 7, STEEL);
    for (const z of [-3.4, 3.4]) g.roll(0, 2, z, 1.24, 0.3, 12, CREAM).box(0, 0.8, z, 2.2, 0.8, 0.5, DARK);
    bogies(g, 3.8);
  },
  hopper: (g) => {
    g.box(0, 0.55, 0, 2.5, 0.3, 11.9, DARK).box(0, 0.85, 0, 2, 1.9, 10.4, WHITE, T, 0, 1.38, 1.1);
    for (const z of [-3.4, 0, 3.4]) g.box(0, 2.55, z, 2.5, 0.75, 3.3, 0x33343b, 0, 0, 0.3, 0.4);
    for (const z of [-5, -1.7, 1.7, 5]) g.box(0, 0.85, z, 2.78, 1.93, 0.12, DARK);
    bogies(g, 3.8);
  },
  // Works trains.
  shunter: (g) => {
    g.box(0, 0.5, 0, 2.6, 0.5, 11.4, DARK).box(0, 1, 2, 2, 1.7, 6.6, WHITE, T).box(0, 1, -3.1, 2.7, 1.5, 3.2, WHITE, T).box(0, 2.5, -3.1, 2.6, 1, 3, GLASS).box(0, 3.5, -3.1, 2.8, 0.18, 3.4, CREAM);
    for (const z of [0, 1.6, 3.2, 4.8]) g.box(0, 1.25, z, 2.04, 1.1, 0.5, DARK);
    for (let k = 0; k < 4; k++) g.box(-0.95 + k * 0.63, 0.55, 5.74, 0.32, 0.45, 0.06, k % 2 ? DARK : 0xf0b63c);
    g.cyl(0.6, 2.7, 3.6, 0.14, 0.14, 0.7, 6, DARK).box(0, 3.68, -3.1, 0.34, 0.3, 0.34, 0xffb347, 0, ALWAYS).box(0, 2, 5.34, 0.5, 0.35, 0.06, LIGHT, 0, ALWAYS);
    bogies(g, 3.2, 0.5);
  },
  railcrane: (g) => {
    g.box(0, 0.6, 0, 2.6, 0.4, 11.9, DARK).box(0, 1, 4.4, 2.2, 0.9, 2.4, 0xb98546).box(0, 1, 3, 2.2, 0.5, 0.3, STEEL).cyl(0, 1, -2.6, 1.1, 1.1, 0.4, 10, STEEL);
    g.box(0, 1.4, -3.2, 2.5, 1.9, 3.2, WHITE, T).box(0.65, 1.9, -1.5, 1, 1.2, 0.4, GLASS).box(0, 1.5, -4.9, 2.44, 1.2, 0.8, DARK);
    g.limb(0, 2.6, -1.7, 0, 3.9, 4.6, 0.26, 0xf0b63c, 0.16).box(0, 2.3, 4.6, 0.05, 1.6, 0.05, DARK).box(0, 2, 4.6, 0.3, 0.35, 0.3, RED);
    bogies(g, 3.8);
  },
};
