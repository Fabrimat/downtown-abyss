/** What a small town is proud of: a ball of wool with a roof of its own, a clock as large as a house, a row of stones, and more of that kind. */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import { DISH, HOUSE_SIZE, NEST, PANCAKE, ROUND } from '../../sim/plan/oddities';
import type { Geo } from '../geometry';
import { PART } from '../rides';
import { ALWAYS, CREAM, DARK, LAMP, LIGHT, RED, STEEL, STONE, T, TEAL, WHITE, WOOD, YELLOW } from './parts';

type Key = Extract<ArchKey, 'woolball' | 'woolroof' | 'yarn' | 'cuckoohouse' | 'cuckoobird' | 'domino' | 'prideboard' | 'frypan' | 'pancake' | 'tallgnome' | 'gnome' | 'topsyhouse' | 'feethouse' | 'tinymuseum'>;

const BEAM = 0x5d3f2c;
const PLINTH = 0xb8b3a6;
const SHINGLE = 0x6e4c37;
const LEAF = 0x4b8a55;
const BROWN = 0x7a4a2e;
const SOIL = 0x7d5638;
const PIPE = 0x8d949c;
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

const IRON = 0x3a3d46;
const SEASONED = 0x2c2e36;
const CRUST = 0xc27a34;
const GOLDEN = 0xe9b660;
const PALE = 0xf3d79a;
const SKIN = 0xf0b58f;
const GINGER = 0xc96a35;
const PLUM = 0x7a4a7c;
const MOSS = 0x6f8f4a;
const MUSTARD = 0xe2a93b;
const BOOT = 0x4a382e;

/** A gnome of `s` times eight metres. `fine`: he is tall enough for buttons and dots. */
function gnome(g: Geo, s: number, n: number, hat: number, tint: number, fine: boolean): void {
  const y = (v: number): number => v * s;
  g.cyl(0, 0, 0, y(1.6), y(1.5), y(0.22), n, MOSS);
  for (const k of [-1, 1]) {
    g.box(y(k * 0.62), y(0.22), y(0.25), y(0.85), y(0.6), y(1.5), BOOT);
    g.limb(y(k * 1.15), y(3.1), 0, y(k * 1.38), y(1.95), y(0.7), y(0.36), MUSTARD, y(0.3));
    g.ball(y(k * 1.34), y(1.9), y(0.8), y(0.3), y(0.3), y(0.3), SKIN);
  }
  g.cyl(0, y(0.75), 0, y(1.2), y(1.35), y(0.9), n, PLUM).cyl(0, y(1.65), 0, y(1.35), y(0.85), y(1.95), n, MUSTARD);
  g.ball(0, y(4.05), 0, y(0.98), y(0.95), y(0.92), SKIN);
  // His beard is parted in the middle and ends in two tips.
  for (const k of [-1, 1]) g.cyl(y(k * 0.36), y(2.1), y(0.78), y(0.08), y(0.55), y(1.75), Math.max(5, n - 4), GINGER);
  g.ball(0, y(4.05), y(0.98), y(0.3), y(0.26), y(0.28), 0xe58f72);
  // The hat has slipped to one side, and its tip hangs down.
  g.cyl(0, y(4.5), 0, y(1.4), y(1.25), y(0.24), n, CREAM).cyl(0, y(4.74), 0, y(1.18), y(0.72), y(1.5), n, hat, tint);
  g.limb(0, y(6), 0, y(0.55), y(7.5), y(-0.1), y(0.86), hat, y(0.42), tint).limb(y(0.5), y(7.45), y(-0.1), y(1.35), y(7), y(-0.1), y(0.42), hat, y(0.12), tint);
  g.ball(y(1.4), y(6.85), y(-0.1), y(0.26), y(0.26), y(0.26), CREAM);
  if (!fine) return;
  for (const k of [-1, 1]) {
    g.ball(k * 0.36 * s, y(4.32), y(0.84), y(0.13), y(0.15), y(0.1), INK).box(k * 0.36 * s, y(4.47), y(0.88), y(0.36), y(0.09), y(0.12), GINGER);
    g.box(k * 0.62 * s, y(0.82), y(0.26), y(0.95), y(0.12), y(1.1), CREAM);
  }
  g.cyl(0, y(1.62), 0, y(1.4), y(1.38), y(0.26), n, BOOT).box(0, y(1.6), y(1.34), y(0.5), y(0.32), y(0.14), YELLOW);
  for (const [u, v] of [[-0.5, 5.2], [0.35, 5.5], [0.75, 5.05], [-0.15, 5.95]] as const) g.ball(u * s, y(v), y(1.02 - (v - 5) * 0.34), y(0.17), y(0.17), y(0.1), CREAM);
  // A lantern, for whoever is afraid of him at night.
  g.box(y(1.4), y(1.7), y(1.05), y(0.07), y(0.4), y(0.07), DARK).cyl(y(1.4), y(1.62), y(1.05), y(0.34), y(0.06), y(0.2), 6, DARK);
  g.box(y(1.4), y(1), y(1.05), y(0.42), y(0.62), y(0.42), LIGHT, 0, LAMP).box(y(1.4), y(0.9), y(1.05), y(0.56), y(0.1), y(0.56), DARK);
}

/** A house with a door, four windows and a roof that is flat on top. On its head it is the same house, turned by half a turn. */
function cottage(g: Geo, feet: boolean): void {
  const H = HOUSE_SIZE.h;
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, hex: number, tint = 0, glow = 0, top = 1): void => {
    if (feet) g.box(x, y, z, w, h, d, hex, tint, glow, top);
    else g.box(-x, H - y - h, z, w * top, h, d * top, hex, tint, glow, 1 / top);
  };
  box(0, 0, 0, 7.4, 0.4, 6.4, PLINTH);
  box(0, 0.4, 0, 7, 4.4, 6, WHITE, T);
  box(0, 4.66, 0, 7.5, 0.2, 6.5, CREAM);
  box(0, 4.86, 0, 8, 2.9, 7, SHINGLE, 0, 0, 0.7);
  box(0, 7.76, 0, 5.8, 0.84, 5.1, 0x5c3f2f, 0, 0, 0.82);
  // The door, its step, and a lamp beside it.
  box(0, 0.4, 3.04, 1.5, 2.6, 0.12, CREAM);
  box(0, 0.4, 3.1, 1.2, 2.4, 0.12, TEAL);
  box(0.4, 1.5, 3.2, 0.14, 0.14, 0.1, YELLOW);
  box(0, 0, 3.32, 1.8, 0.26, 0.36, PLINTH);
  box(1.05, 2.3, 3.1, 0.24, 0.4, 0.24, LIGHT, 0, LAMP);
  for (const s of [-1, 1]) {
    box(s * 2.2, 1.6, 3.03, 1.6, 1.8, 0.1, CREAM);
    box(s * 2.2, 1.75, 3.08, 1.3, 1.5, 0.1, LIGHT, 0, LAMP);
    box(s * 2.2, 2.45, 3.14, 1.3, 0.09, 0.06, CREAM);
    box(s * 2.2, 1.24, 3.24, 1.7, 0.34, 0.44, WOOD);
    for (const u of [-0.5, 0, 0.5]) box(s * 2.2 + u, 1.56, 3.24, 0.32, 0.3, 0.32, u === 0 ? YELLOW : RED);
    // One on each side of the house, and one in the roof.
    box(s * 3.52, 1.7, 0, 0.1, 1.6, 1.5, CREAM);
    box(s * 3.57, 1.85, 0, 0.1, 1.3, 1.2, LIGHT, 0, LAMP);
  }
  box(0, 5.2, 2.7, 1.9, 1.7, 1.3, WHITE, T);
  box(0, 5.45, 3.34, 1.2, 1.15, 0.1, LIGHT, 0, LAMP);
  box(0, 6.86, 2.7, 2.2, 0.2, 1.6, 0x5c3f2f);
  if (feet) return;
  // From above one sees what it was built on: soil that came along with it, and the pipes that led to the street.
  g.box(0, H, 0, 6.7, 0.22, 5.7, SOIL, 0, 0, 0.94);
  for (const [x, z, r, h] of [[-2.1, 1.3, 0.85, 0.6], [1.7, 1.6, 0.7, 0.45], [2.2, -1.5, 0.9, 0.7], [-0.5, -1.7, 0.65, 0.4]] as const) g.cyl(x, H + 0.2, z, r, r * 0.3, h, 6, SOIL);
  g.limb(-2.2, H, -1.1, -2.2, H + 1.1, -1.1, 0.17, PIPE, 0.17).limb(-2.2, H + 1.05, -1.1, -1.4, H + 1.05, -1.1, 0.17, PIPE, 0.17);
  g.limb(0.5, H, 0.4, 0.5, H + 0.8, 0.4, 0.24, RED, 0.24).cyl(0.5, H + 0.75, 0.4, 0.36, 0.36, 0.16, 8, RED);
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
  // It stands on three feet over a fire that has gone out, and its handle points at +z.
  frypan: (g) => {
    const n = 20;
    for (const a of [0.5, 2.6, 4.7]) g.cyl(Math.cos(a) * 2.5, 0, Math.sin(a) * 2.5 - DISH, 0.2, 0.3, 0.5, 6, IRON);
    g.cyl(0, 0.4, -DISH, 2.9, 3.05, 0.5, n, SEASONED).cyl(0, 0.4, -DISH, 3, 3.5, 1, n, IRON, 0, 0, false);
    for (let k = 0; k < n; k++) {
      const [a, b] = [(k / n) * TAU, ((k + 1) / n) * TAU];
      const at = (c: number, r: number, y: number): [number, number, number] => [Math.cos(c) * r, y, Math.sin(c) * r - DISH];
      g.sheet(at(a, 3.04, 0.9), at(b, 3.04, 0.9), at(b, 3.4, 1.4), SEASONED).sheet(at(a, 3.04, 0.9), at(b, 3.4, 1.4), at(a, 3.4, 1.4), SEASONED);
      g.sheet(at(a, 3.4, 1.4), at(b, 3.4, 1.4), at(b, 3.58, 1.36), 0x5a5e69).sheet(at(a, 3.4, 1.4), at(b, 3.58, 1.36), at(a, 3.58, 1.36), 0x5a5e69);
    }
    g.box(0, 0.98, 1.6, 1.1, 0.3, 1.6, IRON).box(0, 0.94, 4, 0.94, 0.42, 3.6, RED, 0, 0, 0.86, 1);
    for (const z of [2.5, 5.5]) g.roll(0, 1.36, z, 0.13, 0.06, 6, CREAM);
    // To hang it up. Nobody has found a nail for that.
    g.box(0, 1, 5.94, 0.8, 0.26, 0.3, IRON).box(0, 1.02, 5.95, 0.36, 0.28, 0.31, STEEL);
  },
  // With butter and a little syrup.
  pancake: (g) => {
    g.cyl(0, 0, 0, PANCAKE - 0.22, PANCAKE, 0.16, 18, CRUST).cyl(0, 0.16, 0, PANCAKE, PANCAKE - 0.06, 0.1, 18, PALE).cyl(0, 0.26, 0, PANCAKE - 0.06, PANCAKE - 0.34, 0.08, 18, GOLDEN);
    g.cyl(0, 0.34, 0, 2.3, 2.2, 0.03, 16, CRUST);
    g.cyl(0.3, 0.37, 0.2, 1.35, 1.25, 0.04, 9, 0x8a4a1e).cyl(1.2, 0.37, 0.9, 0.5, 0.42, 0.035, 7, 0x8a4a1e);
    g.box(0.1, 0.41, 0, 0.9, 0.18, 0.8, 0xfbe38a, 0, 0, 0.92);
  },
  tallgnome: (g) => gnome(g, 1, 14, PLUM, 0, true),
  gnome: (g) => gnome(g, 0.146, 7, WHITE, T, false),
  topsyhouse: (g) => cottage(g, false),
  feethouse: (g) => cottage(g, true),
  // A temple of the arts, with room for one. The lamp above the door goes on when somebody has touched the exhibit.
  tinymuseum: (g) => {
    g.box(0, 0, 0, 2.8, 0.16, 2.8, PLINTH).box(0, 0.16, 0, 2.5, 0.16, 2.5, 0xcac5b8);
    g.box(0, 0.32, -0.3, 1.9, 2.1, 1.7, CREAM).box(0, 2.42, 0, 2.5, 0.3, 2.4, 0xe8e0cd).box(0, 2.66, 0, 2.62, 0.08, 2.52, STONE);
    for (const x of [-0.98, -0.42, 0.42, 0.98]) g.cyl(x, 0.32, 0.95, 0.13, 0.11, 2.1, 7, 0xfaf6ea);
    g.roofz(0, 2.74, 0, 2.6, 0.62, 2.5, TEAL).box(0, 2.74, 1.2, 2.1, 0.44, 0.12, 0xf6efdc, 0, 0, 0.05, 1);
    g.box(0, 0.32, 0.58, 0.62, 1.4, 0.06, WOOD).box(0, 0.4, 0.62, 0.44, 1.2, 0.05, LIGHT, 0, LAMP);
    for (const s of [-1, 1]) g.box(s * 0.7, 0.8, 0.6, 0.26, 1.2, 0.05, RED).box(s * 0.7, 1.55, 0.64, 0.16, 0.16, 0.03, CREAM);
    g.box(0, 2.47, 1.23, 1.5, 0.17, 0.05, 0x8a7338).box(0, 1.84, 0.64, 0.2, 0.16, 0.14, RED, 0, ALWAYS);
    g.cyl(0, 3.2, -0.2, 0.42, 0.42, 0.18, 10, CREAM).ball(0, 3.4, -0.2, 0.42, 0.4, 0.42, YELLOW).cyl(0, 3.74, -0.2, 0.04, 0.02, 0.26, 5, YELLOW);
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
