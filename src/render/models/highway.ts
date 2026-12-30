/** What stands along the roads between the towns. All of it looks at +z, at those who arrive. */
import type { ArchKey } from '../../sim/archetypes';
import { GLOW, type Geo } from '../geometry';
import { DARK, RED, STEEL, STONE, T, WHITE } from './parts';

type Key = Extract<ArchKey, 'roadpost' | 'routesign' | 'roadpier' | 'roadspan' | 'crashrail' | 'jersey' | 'gallery'>;

const CONCRETE = 0xbcb6aa;
const SHADED = 0xa39c8f;
const ROAD = 0x5c606c;
const GRASS = 0x86a565;
const YELLOW = 0xf0b63c;
const NIGHT = 0x120d1c;

export const HIGHWAY: Record<Key, (g: Geo) => void> = {
  // White, with a dark band near the top and something in it that shines back.
  roadpost: (g) => {
    g.box(0, 0, 0, 0.14, 1.0, 0.09, WHITE).box(0, 0.7, 0, 0.16, 0.2, 0.11, DARK).box(0, 0.74, 0.055, 0.07, 0.12, 0.02, RED);
  },
  // A board on two posts: two places and how to get there.
  routesign: (g) => {
    for (const x of [-0.6, 0.6]) g.cyl(x, 0, -0.04, 0.05, 0.05, 2.5, 6, STEEL, 0, 0, false);
    g.box(0, 1.6, 0.04, 1.9, 1.1, 0.06, WHITE).box(0, 1.66, 0.06, 1.78, 0.98, 0.06, WHITE, T);
    // Lines of writing that nobody reads in time, and the arrows beside them.
    for (const [y, w, s] of [[2.28, 0.9, 1], [1.88, 0.7, -1]] as const) {
      g.box(s * 0.18, y, 0.095, w, 0.13, 0.02, WHITE);
      g.box(s * -0.62, y, 0.095, 0.34, 0.07, 0.02, WHITE).box(s * -0.72, y - 0.05, 0.095, 0.09, 0.17, 0.02, WHITE);
    }
  },
  // One leg, and a beam across its top like the letter T.
  roadpier: (g) => {
    g.box(0, 0, 0, 3.4, 4.5, 1.3, CONCRETE).box(0, 3.7, 0, 6.2, 0.8, 1.4, SHADED).box(0, 4.45, 0, 9.6, 0.85, 1.5, CONCRETE);
  },
  // The deck of one carriageway, with a wall at both edges and the lines that go on from the dam. +x is the outer edge.
  roadspan: (g) => {
    g.box(0, 0, 0, 11.4, 0.9, 20, CONCRETE).box(0, 0.86, 0, 10.9, 0.06, 20, ROAD);
    for (const x of [-5.6, 5.6]) g.box(x, 0.3, 0, 0.32, 1.45, 20, SHADED);
    for (const x of [-5.2, 2.2]) g.box(x, 0.9, 0, 0.2, 0.04, 20, WHITE);
    for (const z of [-6, 6]) g.box(-1.55, 0.9, z, 0.16, 0.04, 4, WHITE);
  },
  // A steel rail on posts. It looks at the road.
  crashrail: (g) => {
    for (const z of [-3, -1, 1, 3]) g.box(0.06, 0, z, 0.12, 0.7, 0.14, STEEL);
    g.box(-0.04, 0.42, 0, 0.12, 0.34, 8, WHITE).box(-0.1, 0.54, 0, 0.06, 0.1, 8, STEEL);
  },
  // The mouth of a tunnel, for one carriageway. Earth lies on it further back, and the dark begins a few metres behind the front.
  gallery: (g) => {
    for (const x of [-6.3, 6.3]) g.box(x, 0, 0, 0.7, 5.9, 25, CONCRETE);
    g.box(0, 5.9, 0, 13.3, 0.7, 25, SHADED).box(0, 6.6, -2, 13.3, 0.3, 21, GRASS);
    // The front stands a little proud of it.
    for (const x of [-6.25, 6.25]) g.box(x, 0, 12.4, 0.9, 5.9, 1.2, STONE);
    g.box(0, 5.7, 12.4, 13.4, 1.7, 1.2, STONE).box(0, 7.4, 12.4, 13.4, 0.3, 1.2, WHITE).box(0, 5.8, 13.02, 11.4, 0.24, 0.04, YELLOW);
    // A row of lamps on each side, up to where it gets dark.
    for (const x of [-4.4, 4.4]) g.box(x, 5.72, 9.4, 0.3, 0.14, 4.6, WHITE, 0, GLOW.lamp);
    g.box(0, 0, 6.4, 12, 5.9, 0.1, NIGHT);
  },
  // Concrete, wide at its foot.
  jersey: (g) => {
    g.box(0, 0, 0, 0.6, 0.28, 8, SHADED).box(0, 0.26, 0, 0.3, 0.64, 8, CONCRETE);
  },
};
