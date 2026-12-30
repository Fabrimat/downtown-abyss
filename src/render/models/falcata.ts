/** San Raineri. The water is towards +z. All pieces stand on dry ground. */
import type { Geo } from '../geometry';
import { prism } from './messina';
import { CREAM, DARK, GLASS, LAMP, LIGHT, RED, SLATE, STEEL, STONE, TEAL, WOOD, YELLOW } from './parts';

const RUST = 0xad503d;
const SAND = 0xe7d5b3;

export const FALCATA = {
  // Raise the sides around a dark floor so the basin needs no hole in the terrain.
  drydock(g: Geo) {
    g.box(0, 0, 0, 14, 0.25, 26, SLATE);
    for (let k = 0; k < 4; k++) {
      const w = 3.2 - k * 0.7;
      const y = 0.25 + k * 0.75;
      for (const s of [-1, 1]) g.box(s * (7 - w / 2), y, 0, w, 0.75, 26, k === 3 ? CREAM : STONE);
      g.box(0, y, -13 + w / 2, 14 - 2 * w, 0.75, w, STONE);
    }
    for (let z = -8; z <= 10; z += 3) g.box(0, 0.25, z, 2, 0.46, 1, WOOD);
    // The caisson widens towards the top with the steps.
    g.box(0, 0.25, 12.4, 7.6, 3, 0.8, TEAL, 0, 0, 1.55, 1).box(0, 3.25, 12.4, 12.1, 0.22, 1, YELLOW);
    for (const x of [-3, 0, 3]) g.box(x, 0.3, 12.82, 0.28, 2.95, 0.22, DARK);
  },
  slipway(g: Geo) {
    const end = (x: number, z: number): number[] => [x, 1.2 - z * 0.11, z];
    for (const s of [-1, 1]) {
      const x = s * 4;
      const z = s * 10;
      g.quad([x, 0, z], [x, 0, -z], end(x, -z), end(x, z), SLATE);
      g.quad([-x, 0, z], [x, 0, z], end(x, z), end(-x, z), STONE);
      g.limb(s * 2, 2.34, -10, s * 2, 0.14, 10, 0.13, DARK, 0.13);
      g.limb(s * 3.7, 2.33, -10, s * 3.7, 0.13, 10, 0.1, YELLOW, 0.1);
    }
    g.quad(end(-4, 10), end(4, 10), end(4, -10), end(-4, -10), STEEL);
    g.quad([-4, 0, -10], [4, 0, -10], [4, 0, 10], [-4, 0, 10], DARK);
  },
  shiphall(g: Geo) {
    g.box(0, 0, 0, 15.6, 11, 23.4, STEEL).roofz(0, 11, 0, 16, 2, 24, SLATE);
    for (const s of [-1, 1]) {
      g.box(s * 3.04, 0, 11.74, 6, 9.5, 0.18, TEAL).box(s * 3.04, 7, 11.86, 5.5, 1, 0.12, GLASS, 0, LAMP);
      g.box(s * 7.81, 8, 0, 0.14, 2, 22.8, GLASS, 0, LAMP);
      for (const z of [-11, -6.6, -2.2, 2.2, 6.6, 11]) g.box(s * 7.84, 0, z, 0.32, 11, 0.38, CREAM);
    }
    g.box(0, 9.6, 11.78, 13, 0.46, 0.42, YELLOW);
    for (const z of [-6, 0, 6]) g.box(0, 12.6, z, 3, 0.9, 3.6, LIGHT, 0, LAMP).box(0, 13.5, z, 3.4, 0.2, 4, SLATE);
  },
  steelplates(g: Geo) {
    for (let i = 0; i < 4; i++) {
      for (const x of [-2, 2]) g.box(x, i * 0.36, 0, 0.38, 0.16, 2.8, WOOD);
      g.box(0, i * 0.36 + 0.16, 0, 6, 0.2, 3, i % 2 ? SLATE : RUST);
    }
  },
  // One transverse section on blocks. Place a scaffold along its broad side.
  hullsection(g: Geo) {
    for (const x of [-2.5, 2.5]) g.box(x, 0, 0, 2, 0.6, 4, WOOD);
    g.box(0, 0.6, 0, 8, 0.6, 3.8, RUST);
    for (const s of [-1, 1]) {
      const side = [[3.2 * s, 1.2], [4 * s, 1.2], [5.7 * s, 5], [5.1 * s, 5]] as const;
      prism(g, s > 0 ? side : [...side].reverse(), -1.86, 1.86, RUST);
      g.box(s * 5.4, 5, 0, 0.6, 2, 3.8, SLATE);
    }
  },
  basewall(g: Geo) {
    g.box(0, 0, 0, 8, 2.6, 0.46, SAND).box(0, 2.6, 0, 8, 0.22, 0.68, SLATE);
    for (const x of [-2, 2]) g.box(x, 0, 0, 0.58, 2.6, 0.62, STONE);
  },
  basegate(g: Geo) {
    for (const x of [-3.6, 3.6]) g.box(x, 0, 0, 0.72, 2.8, 0.72, SAND).box(x, 2.8, 0, 0.8, 0.22, 0.8, SLATE);
    g.box(-2.9, 0, 0, 0.5, 1.48, 0.62, DARK).box(0, 1.16, 0, 6.4, 0.28, 0.2, CREAM);
    for (let x = -2; x <= 3; x++) g.box(x, 1.14, 0, 0.44, 0.32, 0.24, RED);
  },
  basewing(g: Geo) {
    g.box(0, 0, 0, 21.6, 4.6, 7.6, SAND).roof(0, 4.6, 0, 22, 1.3, 8, 0xb86950, 0, SAND);
    g.box(0, 0, 3.81, 2, 2.9, 0.16, TEAL).box(0, 2.9, 4, 3, 0.18, 1, CREAM);
    for (const s of [-1, 1]) for (const x of [2.8, 5, 7.2, 9.4]) {
      g.box(s * x, 1.4, 3.81, 1.2, 1.8, 0.12, GLASS, 0, LAMP).box(s * x, 1.24, 3.86, 1.5, 0.16, 0.28, CREAM);
      g.box(s * x, 1.4, -3.81, 1.2, 1.8, 0.12, GLASS, 0, LAMP);
    }
  },
  bastion(g: Geo) {
    g.box(0, 0, 0, 14, 2, 5, 0xb7a58d, 0, 0, 1, 0.88);
    for (const [x, w, h] of [[-5, 4, 4.6], [-2, 2, 3], [0, 2, 1], [2.5, 3, 1.8], [5.5, 3, 4]] as const) {
      g.box(x, 2, 0, w, h, 4.4, SAND, 0, 0, 0.96, 1 - h * 0.07);
      g.box(x - w * 0.14, 2 + h, 0, w * 0.58, 0.52, 2.7, STONE, 0, 0, 0.82);
    }
    for (const x of [-6, -4.1, 5.6]) g.box(x, 5.3, 0, 1.72, 0.32, 3.7, CREAM);
  },
};
