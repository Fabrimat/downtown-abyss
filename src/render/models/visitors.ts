/** Visitors from far away: a craft like a soup tureen that somebody has fitted with legs, and those who measure cities with it. */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import { FLOOR } from '../../sim/ufo';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, LIGHT, STEEL, T, TEAL, WHITE, WOOD } from './parts';

type Key = Extract<ArchKey, 'ufo' | 'alien'>;

export const VISITORS: Record<Key, (g: Geo) => void> = {
  ufo: (g) => {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.52;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      g.cyl(x * 2.1, 0, z * 2.1, 0.46, 0.4, 0.14, 8, TEAL).limb(x * 2.1, 0.12, z * 2.1, x * 1.7, FLOOR + 0.3, z * 1.7, 0.15, STEEL, 0.15);
    }
    // The bowl, its rim with round windows that are always lit, and the lid with a knob to lift it by.
    g.cyl(0, FLOOR, 0, 1.9, 3.0, 0.75, 14, CREAM, 0, 0, false).cyl(0, FLOOR + 0.75, 0, 3.2, 3.2, 0.44, 14, TEAL);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      g.box(Math.cos(a) * 3.14, FLOOR + 0.84, Math.sin(a) * 3.14, 0.34, 0.26, 0.34, LIGHT, 0, ALWAYS);
    }
    g.cyl(0, FLOOR + 1.19, 0, 2.9, 2.2, 0.55, 14, CREAM, 0, 0, false).cyl(0, FLOOR + 1.74, 0, 2.2, 0.8, 0.42, 14, CREAM);
    g.cyl(0, FLOOR + 2.16, 0, 0.16, 0.16, 0.12, 6, TEAL).ball(0, FLOOR + 2.4, 0, 0.32, 0.2, 0.32, TEAL);
    // Two handles, each on two stubs that reach into the rim.
    for (const s of [-1, 1]) {
      g.box(s * 3.42, FLOOR + 0.9, 0, 0.16, 0.16, 1.1, CREAM);
      for (const z of [-0.42, 0.42]) g.box(s * 3.185, FLOOR + 0.92, z, 0.37, 0.12, 0.14, CREAM);
    }
  },
  // As round as a pear, one stalk for each eye, and never without a clipboard.
  alien: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.13, 0, 0.03, 0.15, 0.16, 0.24, WHITE, T);
    g.ball(0, 0.42, 0, 0.34, 0.37, 0.3, WHITE, T).ball(0, 0.7, 0, 0.23, 0.3, 0.21, WHITE, T);
    for (const s of [-1, 1]) {
      g.limb(s * 0.07, 0.86, 0, s * 0.13, 1.02, 0.03, 0.03, WHITE, 0.03, T).ball(s * 0.13, 1.05, 0.04, 0.09, 0.09, 0.09, WHITE).box(s * 0.13, 1.01, 0.12, 0.07, 0.08, 0.04, DARK);
      g.limb(s * 0.24, 0.55, 0.06, s * 0.13, 0.46, 0.33, 0.04, WHITE, 0.04, T);
    }
    g.box(0, 0.4, 0.34, 0.3, 0.32, 0.04, WOOD).box(0, 0.42, 0.37, 0.24, 0.27, 0.03, CREAM);
  },
};
