/** What stands along the roads between the towns. All of it looks at +z, at those who arrive. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { DARK, RED, STEEL, T, WHITE } from './parts';

type Key = Extract<ArchKey, 'roadpost' | 'routesign'>;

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
};
