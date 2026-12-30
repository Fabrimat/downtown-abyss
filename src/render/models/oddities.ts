/** What a small town is proud of: a ball of wool with a roof of its own, a clock as large as a house, and a row of stones. */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import { NEST, ROUND } from '../../sim/plan/oddities';
import type { Geo } from '../geometry';
import { PART } from '../rides';
import { ALWAYS, CREAM, DARK, LAMP, LIGHT, RED, STEEL, T, TEAL, WHITE, YELLOW } from './parts';

type Key = Extract<ArchKey, 'woolball' | 'woolroof' | 'yarn' | 'cuckoohouse' | 'cuckoobird' | 'domino' | 'prideboard'>;

const BEAM = 0x5d3f2c;
const PLINTH = 0xb8b3a6;
const SHINGLE = 0x6e4c37;
const LEAF = 0x4b8a55;
const BROWN = 0x7a4a2e;
const IVORY = 0xf6efe0;
const INK = 0x33302e;

/** Shades of the same wool, for threads that lie next to each other. */
const SHADES = [0xffffff, 0xd9d9d9, 0xefefef, 0xc9c9c9] as const;

/** A thread around the ball, as long as it gets: `lean` from upright, turned by `turn`. */
function wrap(g: Geo, lean: number, turn: number, hex: number): void {
  const n = 14;
  const r = ROUND - 0.14;
  const at = (k: number): [number, number, number] => {
    const a = (k / n) * TAU;
    const [u, v, w] = [Math.cos(a), Math.sin(a) * Math.cos(lean), Math.sin(a) * Math.sin(lean)];
    return [(u * Math.cos(turn) - w * Math.sin(turn)) * r, ROUND + v * r, (u * Math.sin(turn) + w * Math.cos(turn)) * r];
  };
  for (let k = 0; k < n; k++) g.limb(...at(k), ...at(k + 1), 0.13, hex, 0.13, T);
}

export const ODDITIES: Record<Key, (g: Geo) => void> = {
  // It turns around its middle, see rides.ts. Wound to all sides, so that one sees it roll.
  woolball: (g) => {
    g.ride(PART.ball, () => {
      const n = 10;
      const r = ROUND - 0.14;
      for (let k = 0; k < n; k++) {
        const [a, b] = [(k / n - 0.5) * Math.PI, ((k + 1) / n - 0.5) * Math.PI];
        const y = ROUND + Math.sin(a) * r;
        g.cyl(0, y, 0, Math.cos(a) * r, k === n - 1 ? 0 : Math.cos(b) * r, ROUND + Math.sin(b) * r - y, 14, SHADES[k % 4]!, T, 0, false);
      }
      for (let k = 0; k < 6; k++) wrap(g, 0.25 + (k % 3) * 0.28, k * 0.62, SHADES[(k + 1) % 4]!);
      for (const lean of [1.15, 1.4]) wrap(g, lean, 0.9, SHADES[3]);
    });
  },
  // Four posts and a roof all around, open in the middle: who comes to see the ball looks from above.
  woolroof: (g) => {
    for (const x of [-4.1, 4.1]) {
      for (const z of [-4.1, 4.1]) {
        g.box(x, 0, z, 0.7, 0.5, 0.7, PLINTH).box(x, 0.5, z, 0.36, 5.4, 0.36, BEAM);
        g.limb(x, 4.6, z, x - Math.sign(x) * 1.3, 5.9, z, 0.12, BEAM, 0.12).limb(x, 4.6, z, x, 5.9, z - Math.sign(z) * 1.3, 0.12, BEAM, 0.12);
      }
    }
    const [out, into, low, high] = [4.62, 3.4, 6.26, 6.9];
    for (const s of [-1, 1]) {
      g.box(0, 5.9, s * 4.1, 8.6, 0.26, 0.4, BEAM).box(s * 4.1, 5.9, 0, 0.4, 0.26, 7.8, BEAM);
      g.box(0, 6.16, s * 4.6, 9.4, 0.14, 0.2, CREAM).box(s * 4.6, 6.16, 0, 0.2, 0.14, 9, CREAM);
      g.box(0, 6.82, s * into, 7, 0.16, 0.2, CREAM).box(s * into, 6.82, 0, 0.2, 0.16, 6.6, CREAM);
      const front = [[-out, low, s * out], [out, low, s * out], [into, high, s * into], [-into, high, s * into]] as const;
      const side = [[s * out, low, -out], [s * out, low, out], [s * into, high, into], [s * into, high, -into]] as const;
      for (const [a, b, c, d] of [front, side]) g.sheet(a, b, c, WHITE, T).sheet(a, c, d, WHITE, T);
      for (const x of [-1, 1]) g.ball(x * 4.5, 6.5, s * 4.5, 0.26, 0.26, 0.26, RED);
      // Two lamps under it, for whoever comes at night.
      g.box(s * 3.7, 5.86, 0, 0.5, 0.14, 0.5, LIGHT, 0, LAMP);
    }
  },
  yarn: (g) => void g.box(0, 0, 0, 0.1, 0.14, 3.9, WHITE, T, 0, 0.6, 1),

  // The dial, a door above it for the bird, and two weights. Its pendulum is being repaired, as it has been for years.
  cuckoohouse: (g) => {
    g.box(0, 0, 0, 7.4, 0.7, 6.4, PLINTH).box(0, 0.7, 0, 7, 6.9, 6, WHITE, T).box(0, 7.6, 0, 7.3, 0.24, 6.3, BEAM).box(0, 7.84, 0, 7, 4.2, 6, WHITE, T, 0, 0.02, 1);
    for (const s of [-1, 1]) {
      g.sheet([0, 12.5, 3.7], [s * 4.6, 6.9, 3.7], [s * 4.6, 6.9, -3.7], SHINGLE).sheet([0, 12.5, 3.7], [s * 4.6, 6.9, -3.7], [0, 12.5, -3.7], SHINGLE);
      // Carved leaves along the gable, and one more on top of each side.
      g.limb(s * 4.5, 6.95, 3.62, 0, 12.4, 3.62, 0.2, BEAM, 0.2);
      for (let k = 0; k < 4; k++) g.ball(s * (3.9 - k * 1.05), 7.7 + k * 1.27, 3.72, 0.42, 0.3, 0.16, LEAF);
      g.box(s * 3.2, 0.7, 3.04, 0.4, 6.9, 0.14, BEAM);
      g.box(s * 3.54, 3, 0, 0.12, 1.7, 1.5, CREAM).box(s * 3.6, 3.15, 0, 0.1, 1.4, 1.2, LIGHT, 0, LAMP);
      // The weights look like cones of a spruce.
      g.limb(s * 1.5, 3.4, 3.5, s * 1.5, 1.6 + s * 0.3, 3.5, 0.05, STEEL, 0.05);
      g.cyl(s * 1.5, 0.75 + s * 0.3, 3.5, 0.06, 0.3, 0.35, 6, BROWN).cyl(s * 1.5, 1.1 + s * 0.3, 3.5, 0.3, 0.1, 0.6, 6, BROWN);
    }
    // The dial. It is ten past ten, as on every clock that is for sale.
    g.roll(0, 5.3, 3.06, 2, 0.3, 20, BEAM).roll(0, 5.3, 3.1, 1.75, 0.34, 20, CREAM);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      const r = k % 3 === 0 ? 0.24 : 0.15;
      g.box(Math.cos(a) * 1.42, 5.3 + Math.sin(a) * 1.42 - r / 2, 3.28, r, r, 0.08, INK);
    }
    const hand = (a: number, long: number, r: number): Geo => g.limb(0, 5.3, 3.36, Math.sin(a) * long, 5.3 + Math.cos(a) * long, 3.36, r, INK, r * 0.5);
    hand((10.17 / 12) * TAU, 0.9, 0.11);
    hand((10 / 60) * TAU, 1.3, 0.08);
    g.roll(0, 5.3, 3.36, 0.16, 0.24, 8, RED);
    // The way out for the bird, and one for people.
    g.box(0, NEST[1] - 0.1, 3.04, 2.1, 2.1, 0.1, INK).box(0, NEST[1] - 0.34, 3.2, 2.4, 0.2, 0.5, BEAM);
    for (const s of [-1, 1]) g.box(s * 1.24, NEST[1] - 0.14, 3.2, 0.2, 1.9, 0.42, YELLOW);
    g.box(0, 0.7, 3.03, 1.2, 2.1, 0.1, BEAM).box(0, 0, 3.5, 1.7, 0.4, 0.8, PLINTH);
    // A pair of carved birds that never say anything.
    for (const s of [-1, 1]) g.ball(s * 0.46, 12.85, 3.5, 0.34, 0.4, 0.3, BROWN).box(s * 0.46, 13.2, 3.5, 0.2, 0.4, 0.2, BROWN);
    g.box(2, 10.4, -1.6, 0.8, 2.4, 0.8, 0x9c6b52);
  },
  // On its board, with its beak open.
  cuckoobird: (g) => {
    g.box(0, 0, -0.1, 1, 0.14, 2.4, BEAM).box(0, 0.14, 0.1, 0.16, 0.3, 0.16, STEEL);
    g.ball(0, 0.85, 0, 0.56, 0.52, 0.8, TEAL).ball(0, 1.45, 0.55, 0.42, 0.42, 0.42, TEAL).ball(0, 0.74, 0.24, 0.44, 0.4, 0.62, CREAM);
    for (const s of [-1, 1]) g.box(s * 0.62, 0.66, -0.15, 0.4, 0.5, 0.9, 0x2f6f7c, 0, 0, 0.7).box(s * 0.36, 1.5, 0.76, 0.12, 0.16, 0.12, INK);
    g.box(0, 1.52, 1, 0.26, 0.12, 0.56, YELLOW).box(0, 1.24, 0.96, 0.22, 0.1, 0.44, YELLOW).box(0, 0.95, -0.9, 0.44, 0.14, 0.7, 0x2f6f7c);
  },

  // Six and three. Its front is where it falls.
  domino: (g) => {
    g.box(0, 0, 0, 2, 4, 0.5, IVORY).box(0, 1.94, 0, 1.7, 0.12, 0.56, INK);
    const pip = (x: number, y: number): Geo => g.roll(x, y, 0, 0.2, 0.56, 8, INK);
    for (const s of [-1, 1]) for (const y of [0.45, 1, 1.55]) pip(s * 0.55, y);
    for (const k of [-1, 0, 1]) pip(k * 0.55, 3 + k * 0.55);
  },
  // Brown, as all signs are that lead to something worth a detour. The rosette is gold for the largest in the world.
  prideboard: (g) => {
    for (const s of [-1, 1]) g.box(s * 1.3, 0, 0, 0.16, 3.1, 0.16, STEEL);
    g.box(0, 1.1, 0.06, 3.2, 1.9, 0.14, CREAM).box(0, 1.2, 0.1, 3, 1.7, 0.14, BROWN);
    // A cup, and what the town has to say about it.
    g.box(-0.9, 1.4, 0.19, 0.6, 0.12, 0.06, CREAM).box(-0.9, 1.52, 0.19, 0.14, 0.34, 0.06, CREAM).box(-0.9, 1.86, 0.19, 0.4, 0.62, 0.06, CREAM, 0, 0, 1.7, 1);
    for (const [y, w] of [[2.3, 1.5], [1.9, 1.3], [1.5, 1.6]] as const) g.box(0.55, y, 0.19, w, 0.17, 0.06, CREAM);
    g.box(0, 3, 0.08, 0.12, 0.3, 0.08, STEEL);
    for (const s of [-1, 1]) g.box(s * 0.16, 2.76, 0.2, 0.2, 0.5, 0.05, RED);
    g.roll(0, 3.44, 0.1, 0.46, 0.2, 10, WHITE, T).roll(0, 3.44, 0.14, 0.28, 0.24, 10, CREAM);
    // A lamp above, so that nobody can say at night that they had not known.
    g.box(0, 3.06, 0.34, 1.2, 0.08, 0.14, DARK).box(0, 3.0, 0.34, 1, 0.06, 0.1, LIGHT, 0, ALWAYS);
  },
};
