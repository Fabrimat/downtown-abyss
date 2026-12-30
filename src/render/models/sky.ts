/** What falls from the sky. */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS } from './parts';

type Key = Extract<ArchKey, 'meteor' | 'meteorite'>;

const STONE = 0x4a3f52;
const PALE = 0x6b5a70;
const EMBER = 0xff9a3c;
const EARTH = 0x7d5a3c;

/** A lump with others in it, and what still glows between them. */
function stone(g: Geo, y: number): void {
  g.ball(0, y, 0, 0.92, 0.84, 0.9, STONE);
  g.ball(0.36, y + 0.28, 0.34, 0.56, 0.54, 0.56, PALE).ball(-0.44, y - 0.1, 0.4, 0.5, 0.5, 0.5, PALE).ball(0.1, y - 0.3, -0.44, 0.54, 0.5, 0.52, PALE);
  for (const [x, up, z, r] of [[-0.5, 0.52, -0.28, 0.3], [0.72, -0.24, -0.2, 0.27], [-0.14, 0.02, 0.84, 0.24], [0.3, 0.76, -0.2, 0.22], [-0.82, 0.12, 0.02, 0.22]] as const) g.ball(x, y + up, z, r, r, r, EMBER, 0, ALWAYS);
}

export const FALLEN: Record<Key, (g: Geo) => void> = {
  meteor: (g) => stone(g, 0.95),
  // Half in the ground, with a rim of what was there before.
  meteorite: (g) => {
    stone(g, 0.72);
    const n = 9;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const [r, s] = [1.28 + (k % 2) * 0.06, 0.34 + ((k * 5) % 3) * 0.04];
      g.ball(Math.cos(a) * r, 0.08 + (k % 3) * 0.03, Math.sin(a) * r, s, s * 0.7, s, EARTH);
    }
  },
};
