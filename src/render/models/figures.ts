/**
 * Signs that stand by themselves: solid figures on the edge of a roof, above the door, and a board on
 * posts beside a car park. Only a few places have one, see `FIGURE` in eateries.ts. They glow at night,
 * and since they are things of their own they fall by themselves when the building goes.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { bun, cornet, doughnut } from './food';
import { ALWAYS, CREAM, DARK, LAMP, LIGHT, RED, STEEL, T, WHITE, YELLOW, disc, trolleyIcon } from './parts';

type Key = Extract<ArchKey, 'burgersign' | 'conesign' | 'doughnutsign' | 'pizzasign' | 'pylon'>;

const CRUST = 0xd99a4e;

/** Lamps along the edge of a round base. */
function bulbs(g: Geo, y: number, r: number, n: number): void {
  for (let k = 0; k < n; k++) g.ball(Math.cos((k / n) * TAU) * r, y, Math.sin((k / n) * TAU) * r, 0.09, 0.09, 0.09, k % 2 ? 0xffd76a : WHITE, 0, ALWAYS);
}

export const FIGURES: Record<Key, (g: Geo) => void> = {
  // On four legs, with braces between them.
  burgersign: (g) => {
    for (const x of [-0.7, 0.7]) {
      for (const z of [-0.7, 0.7]) g.box(x, 0, z, 0.12, 0.9, 0.12, STEEL);
      g.limb(x, 0.1, -0.7, x, 0.85, 0.7, 0.04, STEEL, 0.04);
    }
    for (const z of [-0.7, 0.7]) g.limb(-0.7, 0.1, z, 0.7, 0.85, z, 0.04, STEEL, 0.04);
    g.cyl(0, 0.9, 0, 1.2, 1.2, 0.14, 12, DARK);
    bulbs(g, 0.98, 1.24, 14);
    bun(g, 0, 1.04, 0, 1.12, LAMP);
  },
  // The point stands in a foot, and three stays hold it by a ring.
  conesign: (g) => {
    g.cyl(0, 0, 0, 0.62, 0.55, 0.3, 10, DARK);
    bulbs(g, 0.33, 0.58, 9);
    cornet(g, 0, 0.3, 0, 0.6, LAMP);
    g.cyl(0, 1.2, 0, 0.5, 0.53, 0.12, 10, STEEL);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.5;
      g.limb(Math.cos(a) * 0.62, 0.05, Math.sin(a) * 0.62, Math.cos(a) * 0.5, 1.26, Math.sin(a) * 0.5, 0.045, STEEL, 0.045);
    }
  },
  // Upright between two posts, looking at the street.
  doughnutsign: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.8, 0, -0.39, 0.14, 2.9, 0.14, STEEL).box(s * 0.8, 0, 0, 0.2, 0.2, 1, DARK).limb(s * 0.8, 0.1, 0.42, s * 0.8, 0.95, -0.38, 0.05, STEEL, 0.05);
    for (const y of [0.95, 2.75]) g.box(0, y, -0.39, 1.7, 0.12, 0.08, STEEL);
    doughnut(g, 0, 1.85, 0.02, 1, true, LAMP);
  },
  // Flat, with a tube of light around it.
  pizzasign: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.75, 0, -0.16, 0.13, 2.2, 0.13, STEEL).box(s * 0.75, 0, 0, 0.18, 0.2, 0.6, DARK);
    g.roll(0, 1.8, 0, 1.2, 0.16, 16, DARK);
    disc(g, 0, 1.8, 0.1, 1.1, 14, CRUST, LAMP);
    disc(g, 0, 1.8, 0.13, 0.94, 14, 0xffd35c, LAMP);
    for (let k = 0; k < 6; k++) disc(g, Math.cos(k * 1.05 + 0.4) * 0.58, 1.8 + Math.sin(k * 1.05 + 0.4) * 0.58, 0.16, 0.17, 7, 0xe0483a, LAMP);
    disc(g, 0, 1.8, 0.16, 0.15, 7, 0x5f9e4a, LAMP);
    for (let k = 0; k < 24; k++) g.ball(Math.cos((k / 24) * TAU) * 1.27, 1.8 + Math.sin((k / 24) * TAU) * 1.27, 0.08, 0.19, 0.19, 0.07, 0xff5f6d, 0, ALWAYS);
  },
  // A board on two posts, the same from both sides.
  pylon: (g) => {
    g.box(0, 0, 0, 2.5, 0.25, 0.6, 0xd9d2c2);
    for (const x of [-0.85, 0.85]) g.box(x, 0.25, 0, 0.2, 3.7, 0.2, STEEL);
    g.box(0, 3.9, 0, 2.6, 2.4, 0.34, WHITE, T).box(0, 6.3, 0, 2.7, 0.12, 0.44, CREAM);
    for (const s of [-1, 1]) {
      g.box(0, 4.1, s * 0.17, 2.24, 2, 0.06, LIGHT, 0, LAMP);
      trolleyIcon(g, 0, 4.42, s * 0.23, 1.35, s > 0 ? 1 : -1, DARK);
      g.box(0, 3.55, s * 0.07, 2, 0.22, 0.14, [RED, YELLOW][s > 0 ? 0 : 1]!);
    }
  },
};
