/** Messina. Vehicles face +z and the platform edge faces the track. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { lineBoard } from './lineboard';
import { CREAM, DARK, GLASS, LAMP, LIGHT, STEEL, TYRE, WOOD, YELLOW } from './parts';
import { tramCab, tramCar } from './trams';

type Key = Extract<ArchKey, 'straitbus' | 'straittramcab' | 'straittramcar' | 'straittramdeck' | 'straittramshelter'>;

const CORAL = 0xe66342;
const SEA = 0x167b80;
const INK = 0x203f56;
const TRAM = { body: SEA, cap: CORAL, door: CREAM, board: (g: Geo) => lineBoard(g, 2.43, 3.08) };

export const MESSINA_TRANSIT: Record<Key, (g: Geo) => void> = {
  straitbus: (g) => {
    // The usual wheelbase and window band, with a dark skirt and pale paired doors.
    g.box(0, 0.4, 0, 2.55, 0.33, 9.5, INK).box(0, 0.73, 0, 2.55, 0.82, 9.5, CORAL);
    g.box(0, 1.55, 0, 2.5, 0.95, 9.35, GLASS).box(0, 2.5, 0, 2.55, 0.42, 9.5, SEA);
    g.box(0, 2.92, 0, 2.44, 0.05, 9.3, CREAM).box(0, 2.97, -1.5, 1.6, 0.13, 2.4, STEEL);
    for (const z of [-3.6, -1.8, 0, 1.8, 3.6]) for (const s of [-1, 1]) {
      const x = s * 1.26;
      g.quad([x, 1.55, z + s * 0.07], [x, 1.55, z - s * 0.07], [x, 2.5, z - s * 0.07], [x, 2.5, z + s * 0.07], INK);
    }
    for (const z of [-3.1, 3.1]) for (const s of [-1, 1]) g.roll(s * 1.18, 0.48, z, 0.48, 0.24, 8, TYRE, 0, true);
    for (const z of [-0.6, 3.4]) {
      g.box(-1.27, 0.46, z, 0.04, 2.08, 1.34, CREAM);
      for (const d of [-0.31, 0.31]) g.quad([-1.3, 1.02, z + d - 0.24], [-1.3, 1.02, z + d + 0.24],
        [-1.3, 2.41, z + d + 0.24], [-1.3, 2.41, z + d - 0.24], GLASS);
    }
    for (const x of [-0.9, 0.9]) g.box(x, 0.8, 4.76, 0.36, 0.2, 0.04, LIGHT, 0, LAMP);
    for (const x of [-1, 1]) g.quad([x + 0.15, 0.84, -4.77], [x - 0.15, 0.84, -4.77], [x - 0.15, 1.1, -4.77], [x + 0.15, 1.1, -4.77], 0xbb2c24, 0, LAMP);
    lineBoard(g, 2.52, 4.79);
  },
  straittramcab: (g) => tramCab(g, TRAM),
  straittramcar: (g) => tramCar(g, TRAM),
  straittramdeck: (g) => {
    // Identical cross section at both ends, including the tactile strip.
    for (const [from, to, colour] of [[-1, 0.48, 0xd3c6b1], [0.48, 0.71, YELLOW], [0.71, 0.86, STEEL], [0.86, 1, CREAM]] as const) {
      g.box(0, 0, (from + to) / 2, 3.9, 0.15, to - from, colour);
    }
  },
  straittramshelter: (g) => {
    for (const x of [-2.32, 2.32]) g.box(x, 0, -0.41, 0.14, 2.59, 0.16, SEA);
    g.box(0, 0.35, -0.41, 4.5, 2.24, 0.06, 0xa5cdd0).box(0, 1.36, -0.37, 4.5, 0.12, 0.04, CREAM);
    g.box(0, 2.59, 0, 5.4, 0.16, 1.1, SEA).box(0, 2.75, 0, 5.24, 0.15, 1.02, CREAM);
    g.box(0, 2.54, 0.32, 3.8, 0.05, 0.14, LIGHT, 0, LAMP);
    for (const x of [-1.4, 1.4]) g.box(x, 0, -0.08, 0.14, 0.43, 0.4, DARK);
    for (const z of [-0.22, 0.05]) g.box(0, 0.43, z, 3.5, 0.08, 0.23, WOOD);
  },
};
