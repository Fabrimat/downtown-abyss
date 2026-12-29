/** The launch site: a rocket in three pieces, what holds it, what fills it, and where people look at it from. */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import { THICK } from '../../sim/plan/launch';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, LIGHT, RED, STEEL, T, TEAL, TYRE, WHITE, WINDOWS, WOOD, YELLOW } from './parts';

type Key = Extract<
  ArchKey,
  'rocket' | 'fallenrocket' | 'stagedrop' | 'rocketstage' | 'launchtower' | 'launcharm' | 'fueltank' | 'fuelhose' | 'launchbutton' | 'assemblyhall' | 'rocketcarrier' | 'bunker' | 'launchboard' | 'radardish'
>;

const PLINTH = 0xb8b3a6;
const ORANGE = 0xe8763a;

/** The rocket, straight up. */
function rocket(g: Geo): void {
  // Engines, and a skirt over them.
  for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]] as const) g.cyl(x, 0.12, z, 0.62, 0.3, 1.1, 8, DARK);
  g.cyl(0, 1, 0, THICK + 0.24, THICK, 1.6, 14, STEEL);
  g.cyl(0, 2.6, 0, THICK, THICK, 7.4, 14, CREAM);
  g.cyl(0, 10, 0, THICK + 0.06, THICK + 0.06, 0.7, 14, ORANGE);
  g.cyl(0, 10.7, 0, THICK, THICK, 5.3, 14, CREAM);
  // Squares, as on everything that somebody has to measure from far away.
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * TAU;
    g.box(Math.cos(a) * (THICK - 0.05), 8 + (k % 2) * 0.9, Math.sin(a) * (THICK - 0.05), 0.5, 0.9, 0.5, DARK);
  }
  g.cyl(0, 16, 0, THICK, 1.24, 0.9, 14, TEAL);
  g.cyl(0, 16.9, 0, 1.24, 1.24, 3.4, 14, CREAM);
  g.cyl(0, 20.3, 0, 1.34, 1.24, 0.4, 14, ORANGE);
  g.cyl(0, 20.7, 0, 1.24, 0.72, 2.2, 14, CREAM).cyl(0, 22.9, 0, 0.72, 0, 1.7, 14, RED);
  // A window, for whoever is brave enough.
  for (const s of [-1, 1]) g.roll(0, 18.9, s * 1.18, 0.44, 0.2, 10, YELLOW).roll(0, 18.9, s * 1.22, 0.3, 0.22, 10, GLASS);
  // Fins, between the axes, so that it can lie on two of them.
  for (let k = 0; k < 4; k++) {
    const a = ((k + 0.5) / 4) * TAU;
    const at = (r: number, y: number): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
    g.sheet(at(THICK - 0.1, 1.4), at(2.7, 0.5), at(2.7, 2.1), RED).sheet(at(THICK - 0.1, 1.4), at(2.7, 2.1), at(THICK - 0.1, 5.6), RED);
  }
}

/** Where a dropped piece was cut off, and the engine of the upper stage. */
function stage(g: Geo): void {
  g.cyl(0, 0, 0, 0.5, 0.26, 0.5, 8, DARK).cyl(0, 0.45, 0, 1, 1, 1.9, 12, CREAM).cyl(0, 2.35, 0, 1.06, 1, 0.24, 12, ORANGE).cyl(0, 2.59, 0, 0.94, 0.36, 0.7, 12, TEAL);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU;
    g.limb(Math.cos(a) * 0.9, 0.9, Math.sin(a) * 0.9, Math.cos(a) * 1.35, 0, Math.sin(a) * 1.35, 0.07, STEEL, 0.07);
  }
}

export const LAUNCH: Record<Key, (g: Geo) => void> = {
  rocket,
  fallenrocket: (g) => {
    rocket(g);
    g.laid(12.5, 2);
  },
  // On its way down under a striped parachute.
  stagedrop: (g) => {
    stage(g);
    const n = 10;
    for (let k = 0; k < n; k++) {
      const [a, b] = [(k / n) * TAU, ((k + 1) / n) * TAU];
      const at = (t: number, r: number, y: number): [number, number, number] => [Math.cos(t) * r, y, Math.sin(t) * r];
      const paint = k % 2 ? CREAM : RED;
      g.sheet(at(a, 2.9, 7), at(b, 2.9, 7), at(b, 1.9, 8.4), paint).sheet(at(a, 2.9, 7), at(b, 1.9, 8.4), at(a, 1.9, 8.4), paint).sheet(at(a, 1.9, 8.4), at(b, 1.9, 8.4), [0, 8.9, 0], paint);
      if (k % 2 === 0) g.limb(Math.cos(a) * 0.3, 3.2, Math.sin(a) * 0.3, ...at(a, 2.86, 7), 0.03, STEEL, 0.03);
    }
  },
  rocketstage: stage,

  launchtower: (g) => {
    g.box(0, 0, 0, 5, 0.6, 5, PLINTH);
    for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) g.box(x, 0.6, z, 0.34, 21.4, 0.34, WHITE, T);
    for (let k = 0; k < 7; k++) {
      const y = 0.9 + k * 3;
      g.box(0, y + 2.6, 0, 3.7, 0.16, 3.7, CREAM);
      for (const s of [-1, 1]) {
        const turn = k % 2 ? 1 : -1;
        g.limb(-1.5 * turn, y, s * 1.52, 1.5 * turn, y + 2.7, s * 1.52, 0.1, WHITE, 0.1, T).limb(s * 1.52, y, -1.5 * turn, s * 1.52, y + 2.7, 1.5 * turn, 0.1, WHITE, 0.1, T);
      }
    }
    // The lift, and a lamp so that no aeroplane runs into it.
    g.box(0, 0.6, 0, 1.4, 20.6, 1.4, STEEL).box(0, 22, 0, 4, 0.3, 4, CREAM).box(0, 22.3, 0, 1.8, 1.5, 1.8, WHITE, T).box(0, 23.8, 0, 0.12, 2, 0.12, DARK).ball(0, 25.9, 0, 0.26, 0.26, 0.26, RED, 0, ALWAYS);
  },
  // Its front is where the rocket is.
  launcharm: (g) => {
    g.box(0, 0, 0, 1.3, 0.16, 5.4, CREAM);
    for (const s of [-1, 1]) g.box(s * 0.62, 0.16, 0, 0.1, 1, 5.3, WHITE, T).box(s * 0.75, 0.1, 2.5, 0.3, 1.1, 0.7, DARK);
    g.box(0, 1.22, -0.4, 1.4, 0.12, 4.4, WHITE, T);
  },
  fueltank: (g) => {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      g.limb(Math.cos(a) * 2.7, 0, Math.sin(a) * 2.7, Math.cos(a) * 2.4, 3.6, Math.sin(a) * 2.4, 0.16, STEEL, 0.16);
    }
    g.cyl(0, 0, 0, 3, 2.9, 0.3, 12, PLINTH);
    // A ball that is round enough for its size.
    const rings = [[0, 1.2], [1.6, 1.62], [2.5, 2.6], [2.8, 3.8], [2.5, 5], [1.6, 5.98], [0.5, 6.4]] as const;
    for (let k = 0; k < rings.length - 1; k++) g.cyl(0, rings[k]![1], 0, Math.max(0.02, rings[k]![0]), rings[k + 1]![0], rings[k + 1]![1] - rings[k]![1], 14, k === 3 ? ORANGE : CREAM, 0, 0, k === rings.length - 2);
    g.cyl(0, 6.4, 0, 0.3, 0.3, 0.5, 8, STEEL);
  },
  // From the tank at its back to the rocket, over two trestles.
  fuelhose: (g) => {
    const way = [[0.35, -5.6], [1, -3.6], [0.55, -1], [1, 1.6], [0.7, 3.8], [1.4, 5.7]] as const;
    for (let k = 0; k < way.length - 1; k++) g.limb(0, way[k]![0], way[k]![1], 0, way[k + 1]![0], way[k + 1]![1], 0.26, WHITE, 0.26, T);
    for (const z of [-3.6, 1.6]) for (const s of [-1, 1]) g.limb(s * 0.5, 0, z, 0, 0.9, z, 0.09, STEEL, 0.09);
    for (const z of [-5.4, 5.5]) g.box(0, z < 0 ? 0 : 1, z, 0.7, 0.7, 0.5, YELLOW);
    // A joint at every bend, where two pieces of the hose would show their open ends.
    for (const [y, z] of way.slice(1, -1)) g.box(0, y - 0.3, z, 0.62, 0.6, 0.42, STEEL);
  },
  // Large, red, and with a cover that is always open.
  launchbutton: (g) => {
    g.box(0, 0, 0, 1.3, 0.9, 1.1, YELLOW, 0, 0, 0.86);
    for (let k = -2; k <= 2; k += 2) g.box(k * 0.24, 0.2, 0.52, 0.2, 0.4, 0.1, DARK);
    g.cyl(0, 0.9, 0, 0.46, 0.46, 0.14, 12, DARK).cyl(0, 1.04, 0, 0.38, 0.32, 0.24, 12, RED, 0, ALWAYS);
    g.sheet([-0.5, 1, -0.5], [0.5, 1, -0.5], [0.5, 1.9, -0.76], GLASS).sheet([-0.5, 1, -0.5], [0.5, 1.9, -0.76], [-0.5, 1.9, -0.76], GLASS);
  },
  // The doors are as high as the hall.
  assemblyhall: (g) => {
    g.box(0, 0, 0, 16, 20, 15, CREAM).box(0, 20, 0, 16.6, 0.6, 15.6, STEEL).box(-4, 20.6, -3, 4, 1.6, 4, STEEL);
    g.box(0, 0, 7.55, 9, 18.4, 0.3, TEAL);
    for (let k = 0; k < 7; k++) g.box(0, 1.2 + k * 2.5, 7.74, 8.6, 0.24, 0.2, CREAM);
    g.box(0, 0, 7.8, 0.3, 18, 0.24, DARK);
    for (const s of [-1, 1]) {
      g.box(s * 6.2, 4, 7.56, 1.4, 11, 0.2, ORANGE);
      for (let k = 0; k < 3; k++) g.box(s * 8.06, 5 + k * 4.4, 0, 0.2, 1.6, 9, GLASS, 0, WINDOWS);
      g.box(s * 8.5, 0, -3, 1.2, 3.4, 5, CREAM);
    }
    // A round sign with a small rocket on it.
    g.roll(0, 19.1, 7.8, 0.62, 0.3, 12, YELLOW);
  },
  // Four chains, and a table as broad as a rocket.
  rocketcarrier: (g) => {
    for (const x of [-2.5, 2.5]) for (const z of [-2.6, 2.6]) {
      g.box(x, 0, z, 1.5, 1.3, 3.6, TYRE, 0, 0, 1, 0.8).box(x, 0.35, z, 1.62, 0.5, 2.4, STEEL);
    }
    g.box(0, 1.3, 0, 6.6, 0.9, 8.4, WHITE, T).box(0, 2.2, 0, 5.4, 0.3, 6.6, STEEL);
    for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]] as const) g.box(x, 2.5, z, 0.5, 0.6, 0.5, DARK);
    g.box(-2.5, 2.2, 3.9, 1.5, 1.4, 1.3, WHITE, T).box(-2.5, 2.6, 4.56, 1.2, 0.7, 0.08, GLASS);
    for (const s of [-1, 1]) g.box(s * 2.9, 1.6, 4.24, 0.4, 0.3, 0.1, LIGHT, 0, LAMP);
  },
  // Half in the ground, with a long and narrow window.
  bunker: (g) => {
    g.box(0, 0, 0, 9, 2.6, 6, PLINTH, 0, 0, 0.88).box(0, 2.6, 0, 7.4, 0.5, 4.8, 0x86a85e, 0, 0, 0.8);
    g.box(-0.8, 1.1, 2.83, 5.4, 0.8, 0.3, GLASS, 0, WINDOWS).box(-0.8, 1.94, 2.86, 5.8, 0.16, 0.6, WHITE, T).box(3.1, 0, 2.86, 1.2, 1.9, 0.3, WHITE, T);
    g.box(-2.6, 3.1, -0.6, 0.1, 2.4, 0.1, DARK).box(2, 3.1, 0, 0.8, 0.9, 0.8, STEEL, 0, 0, 0.7).ball(-2.6, 5.6, -0.6, 0.2, 0.2, 0.2, RED, 0, ALWAYS);
  },
  launchboard: (g) => {
    for (const s of [-1, 1]) g.box(s * 1.9, 0, 0, 0.24, 2, 0.24, STEEL);
    g.box(0, 2, 0, 5, 2.4, 0.4, DARK).box(0, 4.4, 0, 5.2, 0.2, 0.6, YELLOW);
    // Ten lamps, and a line below for whoever cannot count.
    for (let k = 0; k < 10; k++) g.box(-1.8 + (k % 5) * 0.9, 3.5 - Math.floor(k / 5) * 0.76, 0.22, 0.5, 0.5, 0.1, ORANGE, 0, ALWAYS);
    g.box(0, 2.2, 0.22, 4, 0.2, 0.08, LIGHT, 0, LAMP);
  },
  radardish: (g) => {
    g.box(0, 0, 0, 2.4, 0.5, 2.4, PLINTH).cyl(0, 0.5, 0, 0.7, 0.5, 2.6, 8, CREAM).box(0, 3, -0.2, 1.4, 0.9, 1, STEEL);
    const n = 10;
    // It looks up and to the front.
    const at = (a: number, r: number, out: number): [number, number, number] => {
      const [u, v] = [Math.cos(a) * r, Math.sin(a) * r];
      return [u, 4.1 + v * 0.77 + out * 0.64, 0.5 - v * 0.64 + out * 0.77];
    };
    for (let k = 0; k < n; k++) {
      const [a, b] = [(k / n) * TAU, ((k + 1) / n) * TAU];
      g.sheet(at(a, 1.1, 0.2), at(b, 1.1, 0.2), at(0, 0, 0), WHITE).sheet(at(a, 2.4, 0.95), at(b, 2.4, 0.95), at(b, 1.1, 0.2), CREAM).sheet(at(a, 2.4, 0.95), at(b, 1.1, 0.2), at(a, 1.1, 0.2), CREAM);
    }
    for (let k = 0; k < 3; k++) g.limb(...at((k / 3) * TAU, 1.9, 0.6), ...at(0, 0, 2.3), 0.06, STEEL, 0.06);
    g.ball(...at(0, 0, 2.4), 0.24, 0.24, 0.24, RED).box(-1.7, 0, 1.6, 0.6, 1, 0.5, WOOD);
  },
};
