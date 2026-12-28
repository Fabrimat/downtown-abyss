/** The dam: its wall, what holds it up, what runs it, and what the lake has covered. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, LIGHT, RED, STEEL, T, WHITE, WOOD, YELLOW } from './parts';

type Key = Extract<ArchKey, 'damwall' | 'buttress' | 'winchhouse' | 'powerhouse' | 'sirenmast' | 'spyglass' | 'steeple' | 'damblock'>;

const CONCRETE = 0xc9c5ba;
const JOINT = 0xaaa79d;
const DAMP = 0x8f978d;
const RUST = 0x9a5b3c;
const ROOF = 0xb5553c;

export const DAM: Record<Key, (g: Geo) => void> = {
  // Three of them side by side are the wall. The front looks down the gorge.
  damwall: (g) => {
    g.box(0, 0, 0, 19, 11.8, 4.2, CONCRETE);
    // Where one day's concrete ends and the next begins, and what runs down between them.
    for (const y of [2.6, 5.2, 7.8]) g.box(0, y, 2.12, 19, 0.16, 0.08, JOINT);
    for (const [x, h] of [[-7.6, 6.4], [-3.4, 4.2], [2.9, 7.2], [8.2, 5]] as const) g.box(x, 0, 2.14, 0.9, h, 0.06, DAMP);
    for (const x of [-9.3, 9.3]) g.box(x, 0, 2.2, 0.4, 11.8, 0.24, JOINT);
    // Two outlets with a shutter each.
    for (const x of [-5.4, 5.4]) g.box(x, 8.6, 2.2, 2.4, 1.7, 0.2, DARK).box(x, 9.4, 2.32, 2, 0.8, 0.12, RUST).box(x, 8.25, 2.35, 2.9, 0.32, 0.5, JOINT);
    // The road on top, with railings and lamps.
    g.box(0, 11.8, 0, 19, 0.45, 5, JOINT).box(0, 12.25, 0, 19, 0.06, 3.6, 0x7b7f88);
    for (const s of [-1, 1]) {
      g.box(0, 13.05, s * 2.35, 19, 0.12, 0.12, CREAM).box(0, 12.65, s * 2.35, 19, 0.08, 0.08, CREAM);
      for (let k = 0; k < 7; k++) g.box(-9 + k * 3, 12.25, s * 2.35, 0.14, 0.85, 0.14, CREAM);
    }
    for (const x of [-6, 0, 6]) g.box(x, 10.9, 2.3, 0.7, 0.35, 0.3, LIGHT, 0, ALWAYS);
  },
  // Steps up to the wall, which is behind it.
  buttress: (g) => {
    g.box(0, 0, 0, 2.4, 3, 5, WHITE, T).box(0, 3, -0.8, 2.2, 3, 3.4, WHITE, T).box(0, 6, -1.65, 2, 2.7, 1.7, WHITE, T).box(0, 8.7, -1.65, 2.3, 0.3, 1.7, JOINT);
    g.box(0, 2.95, 1.8, 2.3, 0.12, 1.3, JOINT).box(0, 0.7, 2.47, 1.1, 1.1, 0.06, YELLOW).box(0, 1.05, 2.5, 0.7, 0.2, 0.05, DARK);
  },
  winchhouse: (g) => {
    g.box(0, 0, 0, 4.2, 0.4, 4.2, JOINT).box(0, 0.4, 0, 3.6, 2.7, 3.6, WHITE, T).box(0, 3.1, 0, 4.4, 0.3, 4.4, ROOF).box(0, 3.4, 0, 3.4, 0.7, 3.4, ROOF, 0, 0, 0.45);
    g.box(-0.8, 0.4, 1.83, 1, 1.9, 0.08, WOOD).box(0.8, 1.3, 1.83, 1, 1, 0.08, GLASS, 0, LAMP);
    for (const s of [-1, 1]) g.box(s * 1.83, 1.3, 0, 0.08, 1, 1.4, GLASS, 0, LAMP);
    // The wheel that opens the gate: large, and yellow, so that nobody misses it.
    g.box(0, 4.1, 0, 0.5, 0.5, 0.5, STEEL).roll(0, 4.6, 0.1, 1, 0.22, 10, YELLOW).roll(0, 4.6, 0.12, 0.66, 0.24, 10, DARK).box(0, 3.95, 0.14, 0.18, 1.3, 0.26, YELLOW).box(0, 4.51, 0.14, 1.3, 0.18, 0.26, YELLOW);
  },
  powerhouse: (g) => {
    g.box(0, 0, 0.4, 13.6, 5.2, 6.8, WHITE, T).box(0, 0, 0.4, 14, 0.8, 7.1, JOINT).box(0, 5.2, 0.4, 14, 0.4, 7.2, CREAM).box(0, 5.6, 0.4, 12, 0.9, 5, STEEL, 0, 0, 0.9, 0.5);
    for (let k = 0; k < 4; k++) g.box(-4.9 + k * 3.26, 1.6, 3.83, 2, 2.6, 0.1, GLASS, 0, LAMP);
    for (const s of [-1, 1]) g.box(s * 6.83, 0.8, 0.4, 0.1, 2.8, 2.2, 0x6f7883);
    // The pipes that come out of the wall.
    for (const x of [-3.8, 0, 3.8]) g.cyl(x, 0, -3.3, 0.7, 0.7, 6.4, 9, STEEL).cyl(x, 6.4, -3.3, 0.85, 0.85, 0.3, 9, RUST);
    g.box(4.6, 6.5, 0.4, 1, 0.8, 1, JOINT).box(-4.6, 6.5, 0.4, 0.14, 0.9, 0.14, STEEL);
  },
  sirenmast: (g) => {
    g.box(0, 0, 0, 1, 0.3, 1, JOINT).cyl(0, 0.3, 0, 0.12, 0.08, 6, 6, STEEL, 0, 0, false).box(0, 5.3, 0, 1, 0.16, 0.16, STEEL);
    for (const s of [-1, 1]) g.box(s * 0.44, 5.36, 0.1, 0.46, 0.5, 0.7, RED, 0, 0, 0.8).box(s * 0.44, 5.42, 0.47, 0.34, 0.34, 0.06, DARK);
    g.box(0, 6.3, 0, 0.36, 0.1, 0.36, DARK).box(0, 6.4, 0, 0.28, 0.4, 0.28, 0xffa32e, 0, ALWAYS).box(0, 1.6, 0.14, 0.7, 0.5, 0.06, YELLOW);
  },
  spyglass: (g) => {
    g.cyl(0, 0, 0, 0.32, 0.26, 0.1, 8, DARK).cyl(0, 0.1, 0, 0.1, 0.08, 1, 6, STEEL, 0, 0, false).box(0, 1.08, 0, 0.2, 0.16, 0.24, DARK);
    g.box(0, 1.2, 0, 0.44, 0.38, 0.6, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 0.12, 1.29, 0.38, 0.16, 0.16, 0.16, DARK).box(s * 0.12, 1.29, -0.36, 0.12, 0.12, 0.12, DARK);
    g.box(0.24, 1.3, 0, 0.04, 0.12, 0.12, YELLOW);
  },
  // Most of it stands under water, and that part shows it.
  steeple: (g) => {
    g.box(0, 0, 0, 3.8, 3.4, 3.8, 0x7d8a72).box(0, 3.4, 0, 3.7, 4.4, 3.7, 0xd8cdb8).box(0, 7.8, 0, 4.2, 0.35, 4.2, 0xb8ad98);
    for (const [x, z] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      const [w, d] = x === 0 ? [1.1, 0.08] : [0.08, 1.1];
      g.box(x * 1.86, 5.2, z * 1.86, w, 1.7, d, DARK).box(x * 1.86, 4.1, z * 1.86, w * 0.6 + 0.02, 0.7, d * 0.6 + 0.02, DARK);
    }
    g.cyl(0, 8.15, 0, 2.75, 0, 3.1, 4, 0x6a7f86).box(0, 11, 0, 0.1, 1, 0.1, DARK).box(0, 11.45, 0, 0.6, 0.1, 0.1, DARK);
  },
  damblock: (g) => {
    g.box(0, 0, 0, 2.6, 1.7, 2.2, CONCRETE, 0, 0, 0.86, 0.8).box(-0.5, 0.2, 0.4, 1.5, 1.6, 1.4, JOINT, 0, 0, 0.7);
    for (const [x, z] of [[-0.7, -0.4], [0.1, 0.3], [0.8, -0.2]] as const) g.box(x, 1.6, z, 0.08, 0.6, 0.08, RUST);
  },
};
