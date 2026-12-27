/**
 * Shops with a building of their own, and what stands around them. Like the places to eat, the
 * large ones carry what they are about on the roof, so that they are known from far above.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, LIGHT, PANES, RED, STEEL, STONE, T, TYRE, WHITE, WOOD, YELLOW, awning, pitch } from './parts';

type Key = Extract<
  ArchKey,
  'supermarket' | 'mall' | 'cinema' | 'fuelroof' | 'fuelshop' | 'pump' | 'priceboard' | 'trolley' | 'icekiosk' | 'flowerkiosk' | 'marketstall' | 'chestnuts' | 'xmasstall'
>;

const SHOP = 5;
const GREEN = 0x5f9e4a;
const ORANGE = 0xf08a2c;
const PINK = 0xf2a7b8;
const BLUE = 0x3d7fc0;
const BROWN = 0x7a4f35;
const PALE = 0xece7da;
const INK = 0x2f3c4f;
const SNOW = 0xf4f7fb;

/** A low wall around a flat roof. The long sides run past the short ones, so that no two tops meet in one face. */
function rim(g: Geo, y: number, w: number, d: number, hex: number, tint = 0): void {
  const t = 0.35;
  g.box(0, y, d / 2 - t / 2, w, 0.6, t, hex, tint).box(0, y, -d / 2 + t / 2, w, 0.6, t, hex, tint);
  g.box(w / 2 - t / 2 - 0.03, y, 0, t, 0.55, d - t * 2, hex, tint).box(-w / 2 + t / 2 + 0.03, y, 0, t, 0.55, d - t * 2, hex, tint);
}

/** A drop of fuel, standing, seen from the front and the back. */
function drop(g: Geo, x: number, y: number, z: number, r: number): void {
  g.ball(x, y + r, z, r, r, r * 0.45, ORANGE).ball(x - r * 0.28, y + r * 1.1, z + r * 0.4, r * 0.24, r * 0.3, r * 0.12, WHITE);
  g.cyl(x, y + r * 1.5, z, r * 0.62, 0.02, r * 1.25, 6, ORANGE);
}

/** A shopping trolley, as large as `s` says, standing at y. Its handle is at the back. */
function cart(g: Geo, x: number, y: number, z: number, s: number, grip: number, tint: number): void {
  const bar = 0.05 * s;
  for (const a of [-0.29, 0.29]) {
    for (const b of [-0.34, 0.36]) g.roll(x + a * s, y + 0.09 * s, z + b * s, 0.09 * s, 0.07 * s, 6, TYRE, 0, true);
    // Basket sides as three rails and their posts.
    for (const [h, lo, hi] of [[0.5, -0.36, 0.44], [0.68, -0.4, 0.5], [0.86, -0.44, 0.56]] as const) g.box(x + a * s, y + h * s, z + ((lo + hi) / 2) * s, bar, bar, (hi - lo) * s, STEEL);
    for (const b of [-0.38, 0.02, 0.44]) g.box(x + a * s, y + 0.14 * s, z + b * s, bar * 0.9, 0.73 * s, bar * 0.9, STEEL);
  }
  for (const h of [0.51, 0.87]) g.box(x, y + h * s, z + 0.52 * s, 0.53 * s, bar, bar, STEEL);
  g.box(x, y + 0.45 * s, z + 0.02 * s, 0.53 * s, bar, 0.76 * s, 0xc4ccd4).box(x, y + 0.96 * s, z - 0.5 * s, 0.66 * s, 0.09 * s, 0.09 * s, grip, tint);
  for (const a of [-0.29, 0.29]) g.limb(x + a * s, y + 0.86 * s, z - 0.4 * s, x + a * s, y + 1.0 * s, z - 0.5 * s, bar * 0.5, STEEL, bar * 0.5);
}

/** A board over an entrance with the sign of a shop on it: a thing that everybody knows. */
function plaque(g: Geo, x: number, y: number, z: number, what: number): void {
  g.box(x, y, z, 2.7, 2.1, 0.16, DARK).box(x, y + 0.12, z + 0.07, 2.46, 1.86, 0.08, CREAM);
  const f = z + 0.15;
  if (what === 0) {
    // A shirt.
    g.box(x, y + 0.45, f, 0.8, 1.05, 0.08, BLUE).box(x - 0.6, y + 1.1, f + 0.02, 0.45, 0.4, 0.08, BLUE).box(x + 0.6, y + 1.1, f + 0.02, 0.45, 0.4, 0.08, BLUE);
  } else if (what === 1) {
    // A shoe.
    g.box(x - 0.1, y + 0.65, f, 1.5, 0.42, 0.08, BROWN).box(x - 0.55, y + 1.0, f + 0.02, 0.6, 0.55, 0.08, BROWN).box(x, y + 0.48, f + 0.04, 1.75, 0.2, 0.08, DARK);
  } else if (what === 2) {
    // A ball.
    g.ball(x, y + 1.05, f, 0.7, 0.7, 0.12, ORANGE).box(x, y + 0.4, f + 0.11, 0.07, 1.3, 0.04, DARK).box(x, y + 1.01, f + 0.14, 1.28, 0.07, 0.04, DARK);
  } else if (what === 3) {
    // A book.
    g.box(x - 0.45, y + 0.55, f, 0.82, 1.05, 0.08, RED).box(x + 0.45, y + 0.55, f, 0.82, 1.05, 0.08, RED).box(x, y + 0.66, f + 0.04, 1.5, 0.86, 0.08, WHITE).box(x, y + 0.66, f + 0.09, 0.07, 0.86, 0.04, DARK);
  } else {
    // A flower.
    for (let k = 0; k < 5; k++) g.ball(x + Math.cos(k * 1.257) * 0.42, y + 1.25 + Math.sin(k * 1.257) * 0.42, f, 0.3, 0.3, 0.1, PINK);
    g.ball(x, y + 1.25, f + 0.08, 0.26, 0.26, 0.12, YELLOW).box(x, y + 0.25, f + 0.02, 0.1, 0.72, 0.06, GREEN);
  }
}

/** A shopping bag with its handles. */
function bag(g: Geo, x: number, y: number, z: number, s: number, hex: number): void {
  g.box(x, y, z, 1.7 * s, 2 * s, 0.95 * s, hex, 0, 0, 1.12, 1.05);
  for (const b of [-0.3, 0.3]) {
    for (const a of [-0.4, 0.4]) g.box(x + a * s, y + 2 * s, z + b * s, 0.13 * s, 0.6 * s, 0.13 * s, DARK);
    g.box(x, y + 2.58 * s, z + b * s, 0.93 * s, 0.13 * s, 0.15 * s, DARK);
  }
}

export const RETAIL: Record<Key, (g: Geo) => void> = {
  // Long and low, a glass front, and the largest trolley in the country.
  supermarket: (g) => {
    g.box(0, 0, 0, 21.8, 4.6, 12.4, PALE).box(0, 3.5, 6.25, 21.9, 1.3, 0.18, WHITE, T).box(0, 4.6, 0, 21.4, 0.2, 12, 0xc7ccd1);
    rim(g, 4.6, 22, 12.6, WHITE, T);
    for (const x of [-7.4, 5.4]) g.box(x, 0.35, 6.24, 6.4, 2.75, 0.1, GLASS, 0, SHOP);
    for (const x of [-10.2, -8.3, -6.4, -4.5, 2.6, 4.5, 6.4, 8.3]) g.box(x, 0.3, 6.32, 0.12, 2.85, 0.08, STEEL);
    // Doors in the middle, under a small roof.
    g.box(-1, 0, 6.24, 3.6, 2.9, 0.12, LIGHT, 0, LAMP).box(-1, 0, 6.33, 0.1, 2.9, 0.08, DARK).box(-1, 2.95, 7, 5, 0.22, 1.7, WHITE, T);
    // Fruit and bread on the fascia, so that nobody asks what is sold.
    for (let k = 0; k < 9; k++) g.ball(-9 + k * 2.25, 4.15, 6.42, 0.45, 0.45, 0.14, [RED, GREEN, ORANGE, YELLOW][k % 4]!);
    cart(g, -3, 5.6, 0, 4.6, RED, 0);
    g.box(-3, 4.7, -0.2, 3.6, 0.9, 4.4, DARK);
    for (const [x, y, z, r, hex] of [[-3.5, 9, -0.6, 0.85, RED], [-2.4, 9.1, 0.5, 0.8, GREEN], [-2.7, 9.4, -0.9, 0.7, ORANGE], [-3.7, 9.2, 0.9, 0.7, YELLOW]] as const) g.ball(x, y, z, r, r, r, hex);
    for (const x of [4.6, 7.8]) g.box(x, 4.8, -2.4, 2.2, 0.9, 2, STEEL);
  },
  // Flat and very large, with a door to every side of the car park and a shop behind each board.
  mall: (g) => {
    g.box(0, 0, -0.6, 33.6, 6.4, 16.4, PALE).box(0, 4.9, 7.62, 33.7, 1.4, 0.14, WHITE, T).box(0, 6.4, -0.6, 33, 0.2, 15.8, 0xc7ccd1);
    rim(g, 6.4, 33.8, 16.6, WHITE, T);
    for (const x of [-11, 0, 11]) {
      g.box(x, 0, 7.62, 4.4, 3.2, 0.12, LIGHT, 0, LAMP).box(x, 0, 7.72, 0.12, 3.2, 0.08, DARK).box(x, 3.3, 8.2, 5.8, 0.3, 1.5, x === 0 ? RED : BLUE);
      for (const s of [-1, 1]) g.box(x + s * 2.7, 0, 8.75, 0.18, 3.3, 0.18, STEEL);
    }
    for (const x of [-15, -6.6, -4.2, 4.2, 6.6, 15]) g.box(x, 0.5, 7.62, 2.2, 2.6, 0.1, GLASS, 0, SHOP);
    for (const [k, x] of [-14, -8, -3.2, 3.2, 8, 14].entries()) plaque(g, x, 3.9, 7.9, [0, 1, 2, 3, 4, 0][k]!);
    for (const s of [-1, 1]) g.box(s * 16.82, 0, 0, 0.12, 3, 3.6, LIGHT, 0, LAMP).box(s * 17.1, 3.1, 0, 0.8, 0.25, 4.6, RED);
    // Glass over the halls, and two bags as high as a house.
    for (const x of [-9, 0, 9]) g.box(x, 6.6, -2.6, 5.4, 1.2, 4.4, 0x9fd8e8, 0, PANES, 0.35, 0.35);
    bag(g, -13.2, 6.6, 3.2, 1.6, RED);
    bag(g, 12.6, 6.6, 2.8, 1.35, BLUE);
    bag(g, 15, 6.6, -4, 0.9, YELLOW);
  },
  // A dark box, a canopy full of bulbs, posters, and popcorn on the roof.
  cinema: (g) => {
    g.box(0, 0, -0.6, 15.6, 8, 11.4, WHITE, T).box(0, 8, -0.6, 15.9, 0.4, 11.7, 0xf0d9a8);
    const f = 5.1;
    g.box(0, 0, f + 0.03, 5.4, 3.1, 0.1, LIGHT, 0, LAMP);
    for (const x of [-1.35, 0, 1.35]) g.box(x, 0, f + 0.11, 0.1, 3.1, 0.06, DARK);
    // Posters, each a sky with somebody or something in front of it.
    for (const [k, x] of [-6.2, -4, 4, 6.2].entries()) {
      g.box(x, 0.6, f + 0.03, 1.8, 2.6, 0.1, LIGHT, 0, LAMP).box(x, 0.75, f + 0.09, 1.55, 2.3, 0.06, [BLUE, RED, 0x6a4c93, GREEN][k]!);
      g.ball(x, 2.35, f + 0.14, 0.4, 0.4, 0.06, [YELLOW, CREAM, PINK, ORANGE][k]!).box(x, 1.0, f + 0.14, 1.1, 0.75, 0.05, INK, 0, 0, 0.4);
    }
    g.box(0, 3.4, f + 1.1, 11, 1.3, 2.4, CREAM).box(0, 3.62, f + 2.33, 10.4, 0.86, 0.08, INK);
    for (let k = 0; k < 7; k++) g.box(-4.2 + k * 1.4, 3.85, f + 2.39, 0.8, 0.4, 0.06, k % 2 ? YELLOW : SNOW, 0, ALWAYS);
    for (let k = 0; k < 13; k++) {
      for (const y of [3.43, 4.75]) g.ball(-5.3 + k * 0.883, y, f + 2.36, 0.17, 0.17, 0.12, k % 2 ? 0xffd76a : 0xffffff, 0, ALWAYS);
    }
    // The popcorn: a striped box, and what rises out of it.
    for (let k = 0; k < 7; k++) g.box(-4.2 + (k - 3) * 0.66, 8.4, 0.6, 0.66, 2.9, k % 2 ? 3.4 : 3.5, k % 2 ? SNOW : RED);
    for (let k = 0; k < 18; k++) {
      const a = k * 2.4;
      const r = 0.45 + (k % 3) * 0.62;
      g.ball(-4.2 + Math.cos(a) * r, 11.55 + (2 - (k % 3)) * 0.42, 0.6 + Math.sin(a) * r * 0.8, 0.62, 0.55, 0.62, k % 4 ? 0xfff1cf : 0xffd76a);
    }
    // A reel of film, leaning against nothing.
    g.roll(3.6, 10.9, 0, 2.5, 0.5, 14, INK).box(3.6, 8.4, -0.4, 1.4, 0.5, 0.4, DARK);
    for (let k = 0; k < 5; k++) g.roll(3.6 + Math.cos(k * 1.257 + 0.3) * 1.45, 10.9 + Math.sin(k * 1.257 + 0.3) * 1.45, 0.29, 0.56, 0.08, 8, CREAM);
    g.roll(3.6, 10.9, 0.3, 0.38, 0.1, 8, STEEL);
  },
  // A roof on four posts, lit from below. The pumps stand by themselves.
  fuelroof: (g) => {
    for (const x of [-5.4, 5.4]) for (const z of [-1.6, 1.6]) g.box(x, 0, z, 0.3, 4.4, 0.3, STEEL);
    g.box(0, 4.4, 0, 13, 0.8, 5, WHITE, T).box(0, 5.2, 0, 12.4, 0.18, 4.4, SNOW);
    g.box(0, 4.62, 2.53, 13.05, 0.3, 0.08, SNOW).box(0, 4.62, -2.53, 13.05, 0.3, 0.08, SNOW);
    for (const x of [-3.6, 0, 3.6]) g.box(x, 4.32, 0, 1.8, 0.1, 0.7, LIGHT, 0, ALWAYS);
    g.box(-4.2, 5.38, 0, 0.3, 0.4, 0.3, DARK);
    drop(g, -4.2, 5.7, 0, 0.95);
  },
  fuelshop: (g) => {
    g.box(0, 0, 0, 7.8, 3.6, 5.2, PALE).box(0, 3.6, 0, 8.1, 0.7, 5.5, WHITE, T);
    g.box(-1.2, 0.6, 2.63, 4.4, 2.2, 0.1, GLASS, 0, SHOP).box(2.5, 0, 2.63, 1.4, 2.6, 0.1, LIGHT, 0, LAMP);
    for (const x of [-2.6, -1.2, 0.2]) g.box(x, 0.6, 2.71, 0.09, 2.2, 0.06, STEEL);
    g.box(-1.2, 4.3, 0, 1.6, 0.14, 1.6, DARK);
    drop(g, -1.2, 4.3, 0, 0.3);
    g.box(1.8, 4.3, -1, 1.6, 0.6, 1.4, STEEL);
  },
  pump: (g) => {
    g.box(0, 0, 0, 0.9, 0.16, 0.6, STONE).box(0, 0.16, 0, 0.66, 1.5, 0.4, WHITE, T).box(0, 1.66, 0, 0.74, 0.24, 0.48, SNOW);
    for (const s of [-1, 1]) g.box(0, 1.08, s * 0.21, 0.44, 0.4, 0.04, LIGHT, 0, ALWAYS).box(0, 0.55, s * 0.21, 0.3, 0.2, 0.04, DARK);
    g.box(0.38, 0.8, 0, 0.1, 0.34, 0.18, DARK).limb(0.36, 0.3, 0.06, 0.46, 0.85, 0.02, 0.035, DARK, 0.035);
  },
  // Three prices, lit all night, and a drop on top.
  priceboard: (g) => {
    for (const x of [-0.55, 0.55]) g.box(x, 0, 0, 0.18, 2, 0.18, STEEL);
    g.box(0, 2, 0, 1.9, 2.9, 0.4, WHITE, T).box(0, 4.9, 0, 2, 0.14, 0.5, SNOW);
    for (let k = 0; k < 3; k++) {
      for (const s of [-1, 1]) {
        g.box(0, 2.22 + k * 0.85, s * 0.22, 1.66, 0.68, 0.06, DARK);
        g.box(-0.55, 2.38 + k * 0.85, s * 0.26, 0.36, 0.36, 0.04, [GREEN, YELLOW, BLUE][k]!);
        for (let n = 0; n < 3; n++) g.box(-0.02 + n * 0.3, 2.34 + k * 0.85, s * 0.26, 0.2, 0.44, 0.04, 0xfff1cf, 0, ALWAYS);
      }
    }
    drop(g, 0, 5.02, 0, 0.42);
  },
  trolley: (g) => cart(g, 0, 0, 0, 1, WHITE, T),
  // A booth with the flavour of the day on top.
  icekiosk: (g) => {
    g.box(0, 0, -0.2, 2.4, 2.4, 1.8, WHITE, T).box(0, 1.0, 0.72, 1.8, 0.95, 0.08, LIGHT, 0, LAMP).box(0, 0.86, 0.9, 2.2, 0.1, 0.42, WOOD).box(0, 2.4, -0.2, 2.6, 0.16, 2, SNOW);
    awning(g, 0, 2.38, 0.74, 2.5, 0.5, 0.2, 5, PINK);
    g.cyl(0, 2.56, -0.2, 0.08, 0.5, 0.95, 8, 0xd99a4e).ball(0, 3.62, -0.2, 0.52, 0.45, 0.52, PINK).ball(0.05, 4.05, -0.2, 0.42, 0.38, 0.42, 0xfff1cf).ball(0, 4.4, -0.2, 0.28, 0.27, 0.28, 0x9fdcc0).ball(0, 4.66, -0.2, 0.11, 0.11, 0.11, RED);
    for (let k = 0; k < 3; k++) g.ball(-0.6 + k * 0.6, 0.52, 0.72, 0.2, 0.2, 0.08, [PINK, 0x9fdcc0, YELLOW][k]!);
  },
  // Buckets in front, and one flower that would not fit in any of them.
  flowerkiosk: (g) => {
    g.box(0, 0, -0.5, 2.4, 2.2, 1.5, WHITE, T).box(0, 1.0, 0.27, 1.9, 0.9, 0.08, LIGHT, 0, LAMP).box(0, 2.2, -0.3, 2.9, 0.16, 2.3, 0x3f7f5a);
    for (const [x, z, y] of [[-1.15, 0.6, 0], [-0.4, 0.62, 0], [0.4, 0.62, 0], [1.15, 0.6, 0], [-0.78, 0.98, 0], [0, 1.0, 0], [0.78, 0.98, 0]] as const) {
      g.cyl(x, y, z, 0.17, 0.22, 0.42, 7, STEEL).ball(x, 0.52, z, 0.24, 0.16, 0.24, GREEN);
      const hex = [RED, PINK, YELLOW, 0xb79be0, ORANGE][Math.abs(Math.round(x * 3 + z * 7)) % 5]!;
      for (let k = 0; k < 3; k++) g.ball(x + Math.cos(k * 2.1) * 0.13, 0.68 + k * 0.025, z + Math.sin(k * 2.1) * 0.13, 0.1, 0.09, 0.1, hex);
    }
    g.box(0, 2.36, -0.3, 0.12, 0.45, 0.12, GREEN);
    for (let k = 0; k < 6; k++) g.ball(Math.cos((k / 6) * TAU) * 0.5, 2.92, -0.3 + Math.sin((k / 6) * TAU) * 0.5, 0.38, 0.14, 0.38, k % 2 ? PINK : 0xf06a8a);
    g.ball(0, 3.0, -0.3, 0.3, 0.2, 0.3, YELLOW);
  },
  // Crates of everything under striped cloth.
  marketstall: (g) => {
    g.box(0, 0, 0, 2.9, 0.82, 1.5, WOOD).box(0, 0.82, 0, 3, 0.1, 1.6, BROWN);
    for (let k = 0; k < 4; k++) {
      const x = -1.08 + k * 0.72;
      const hex = [RED, ORANGE, GREEN, YELLOW][k]!;
      g.box(x, 0.92, 0.3, 0.62, 0.16, 0.8, 0xd9b27a);
      for (let n = 0; n < 6; n++) g.ball(x - 0.14 + (n % 2) * 0.28, 1.14, 0.04 + Math.floor(n / 2) * 0.26, 0.15, 0.13, 0.14, hex);
    }
    for (const x of [-1.45, 1.45]) for (const z of [-0.95, 0.95]) g.box(x, 0, z, 0.09, z > 0 ? 2.05 : 2.6, 0.09, WOOD);
    awning(g, 0, 2.66, -1.05, 3.2, 2.25, 0.6, 6, WHITE, T);
  },
  // A cart with a drum that glows, and a paper cone for whoever pays.
  chestnuts: (g) => {
    g.box(0, 0.4, 0, 1.5, 0.6, 0.9, 0x8a3b32).box(0, 1.0, 0, 1.6, 0.08, 1, DARK);
    for (const s of [-1, 1]) g.roll(s * 0.78, 0.36, -0.1, 0.36, 0.1, 9, TYRE, 0, true).box(s * 0.62, 0, 0.36, 0.08, 0.4, 0.08, DARK);
    g.cyl(-0.32, 1.08, 0, 0.36, 0.36, 0.4, 9, INK).cyl(-0.32, 1.48, 0, 0.4, 0.4, 0.05, 9, 0xff8a3c, 0, ALWAYS);
    for (let k = 0; k < 9; k++) g.ball(-0.32 + Math.cos(k * 2.4) * (0.08 + (k % 3) * 0.09), 1.58, Math.sin(k * 2.4) * (0.08 + (k % 3) * 0.09), 0.09, 0.07, 0.09, BROWN);
    for (const x of [0.25, 0.55]) g.cyl(x, 1.08, 0.2, 0.03, 0.13, 0.3, 6, CREAM).ball(x, 1.42, 0.2, 0.1, 0.07, 0.1, BROWN);
    g.box(0.7, 1.08, -0.35, 0.08, 1.05, 0.08, STEEL);
    g.cyl(0.35, 2.1, -0.1, 0.95, 0.06, 0.42, 8, RED);
    // A scalloped edge that no snow can cover.
    for (let k = 0; k < 12; k++) g.ball(0.35 + Math.cos((k / 12) * TAU) * 0.94, 2.06, -0.1 + Math.sin((k / 12) * TAU) * 0.94, 0.19, 0.14, 0.19, k % 2 ? CREAM : RED);
    g.ball(0.7, 1.95, 0.02, 0.11, 0.14, 0.11, LIGHT, 0, LAMP);
  },
  // A wooden hut with snow on its roof, lights along the eaves and a star.
  xmasstall: (g) => {
    g.box(0, 0, -0.2, 2.6, 1.0, 1.6, WOOD).box(0, 1.0, -0.9, 2.6, 1.3, 0.2, 0xa9744a);
    for (const x of [-1.22, 1.22]) g.box(x, 1.0, 0.5, 0.14, 1.3, 0.14, BROWN);
    g.box(0, 1.0, 0.62, 2.7, 0.1, 0.34, BROWN);
    pitch(g, 0, 2.3, -0.2, 2.9, 0.75, 2.1, RED);
    for (const s of [-1, 1]) g.box(s * 1.28, 2.28, -0.2, 0.4, 0.1, 2.2, SNOW);
    g.box(0, 2.99, -0.2, 0.24, 0.12, 2.2, SNOW);
    // A red front with a string of green, and a little fir on the ridge: told apart from any stall, snow or not.
    g.box(0, 0.12, 0.62, 2.3, 0.72, 0.04, RED);
    for (let k = 0; k < 9; k++) g.ball(-1.04 + k * 0.26, 0.74 - (k % 2) * 0.12, 0.69, 0.14, 0.11, 0.06, GREEN);
    g.cyl(0, 3.1, -0.3, 0.62, 0.3, 0.55, 7, GREEN).cyl(0, 3.65, -0.3, 0.45, 0.03, 0.75, 7, GREEN).ball(0, 4.5, -0.3, 0.2, 0.2, 0.2, 0xffd76a, 0, ALWAYS);
    for (let k = 0; k < 4; k++) g.ball(Math.cos(k * 1.7) * 0.44, 3.45, -0.3 + Math.sin(k * 1.7) * 0.44, 0.09, 0.09, 0.09, [0xffd76a, RED][k % 2]!, 0, ALWAYS);
    for (let k = 0; k < 7; k++) g.ball(-1.2 + k * 0.4, 2.2, 0.88, 0.08, 0.1, 0.08, [0xffd76a, 0xff7a6a, 0x8fe0a0][k % 3]!, 0, ALWAYS);
    for (let k = 0; k < 4; k++) g.ball(-0.75 + k * 0.5, 1.2, 0.15, 0.16, 0.18, 0.16, [RED, GREEN, YELLOW, BLUE][k]!);
    g.box(0, 1.35, -0.77, 1.9, 0.6, 0.06, LIGHT, 0, LAMP);
    g.ball(0, 3.3, 0.95, 0.2, 0.2, 0.08, 0xffd76a, 0, ALWAYS).box(0, 3.02, 0.95, 0.09, 0.56, 0.06, 0xffd76a, 0, ALWAYS).box(0, 3.26, 0.95, 0.56, 0.09, 0.06, 0xffd76a, 0, ALWAYS);
  },
};
