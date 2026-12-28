/**
 * The large shopping centre in its pieces: shops that open to a hall, the glass above it on posts, the way in and the two
 * ends, and what one finds inside. A shop has its windows towards +z, where the hall is, and a plain back.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, ICE, LAMP, LIGHT, PANES, RED, STEEL, STONE, T, TEAL, WHITE, WOOD, YELLOW, cooler, nameboard, rim, vents } from './parts';

type Key = Extract<
  ArchKey,
  'fashionshop' | 'toyshop' | 'soundshop' | 'gardenshop' | 'stockroom' | 'mallgate' | 'mallend' | 'glassroof' | 'glasspost' | 'mallfountain' | 'saleboard' | 'escalator' | 'podium' | 'palmpot' | 'clothesrack'
>;

const SHOP = 5;
const WALL = 0xece7da;
const ROOF = 0xc7ccd1;
const LEAF = 0x5f9e4a;
const ORANGE = 0xf08a2c;
const PINK = 0xf2a7b8;
const BLUE = 0x3d7fc0;
const WATER = 0x6fc3d6;

/** What all shops have: walls, a roof, a lit front with a door, and a band in the colour of the shop. */
function shop(g: Geo): void {
  g.box(0, 0, -0.15, 11.9, 6.6, 8.6, WALL).box(0, 6.6, -0.15, 11.5, 0.2, 8.2, ROOF);
  rim(g, 0, 6.6, -0.15, 11.9, 8.6, WHITE, T);
  g.box(0, 4.2, 4.2, 11.7, 1.7, 0.16, WHITE, T);
  g.box(-3.3, 0.4, 4.18, 4.4, 3.3, 0.1, GLASS, 0, SHOP).box(3.3, 0.4, 4.18, 4.4, 3.3, 0.1, GLASS, 0, SHOP);
  g.box(0, 0, 4.18, 1.9, 3.4, 0.12, LIGHT, 0, LAMP);
  for (const x of [-1, 1]) g.box(x, 0, 4.24, 0.14, 3.5, 0.12, STEEL);
  // The outer wall is not only a wall.
  for (const x of [-4, 0, 4]) g.box(x, 0.6, -4.48, 2.8, 4.4, 0.06, STONE);
  g.box(0, 5.3, -4.5, 11.4, 0.7, 0.08, WHITE, T);
}

/** A field of the roof with the thing on it that the shop sells, large enough to be read from above. */
function badge(g: Geo, y = 6.8): void {
  g.box(2.8, y, 0.2, 4.4, 0.24, 4.4, WHITE, T).box(2.8, y + 0.24, 0.2, 3.9, 0.12, 3.9, CREAM);
}

export const MALL: Record<Key, (g: Geo) => void> = {
  // A shirt, on the front and on the roof.
  fashionshop: (g) => {
    shop(g);
    badge(g);
    g.box(2.8, 7.16, 0.4, 1.5, 0.3, 2.2, BLUE);
    for (const s of [-1, 1]) g.box(2.8 + s * 1.15, 7.16, -0.3, 0.8, 0.26, 0.9, BLUE);
    g.box(0, 4.45, 4.34, 1, 1.1, 0.1, CREAM);
    for (const s of [-1, 1]) g.box(s * 0.72, 5, 4.34, 0.5, 0.5, 0.1, CREAM);
    cooler(g, -3.6, 6.8, -1.6, 1.4);
    // Two people who never move.
    for (const x of [-4.2, -2.6]) g.cyl(x, 0.5, 4.36, 0.22, 0.14, 1.2, 6, x < -3 ? RED : TEAL).ball(x, 1.95, 4.36, 0.16, 0.2, 0.12, CREAM);
  },
  // Bricks in three colours.
  toyshop: (g) => {
    shop(g);
    badge(g);
    for (const [x, z, hex] of [[2, 0.9, RED], [3.6, 0.9, YELLOW], [2.8, -0.7, BLUE]] as const) {
      g.box(x, 7.16, z, 1.3, 0.7, 1.3, hex).cyl(x, 7.86, z, 0.36, 0.36, 0.2, 8, hex);
    }
    for (const [x, hex] of [[-1.2, RED], [0, YELLOW], [1.2, BLUE]] as const) g.box(x, 4.5, 4.36, 0.9, 0.9, 0.14, hex);
    vents(g, -4.4, 6.8, -2, 3);
    cooler(g, -3, 6.8, 1.4, 1.2);
  },
  // Two loudspeakers: whoever sells sound shows it.
  soundshop: (g) => {
    shop(g);
    badge(g);
    for (const [r, h, hex] of [[1.7, 0.2, DARK], [1.15, 0.34, STEEL], [0.5, 0.5, DARK]] as const) g.cyl(2.8, 7.16, 0.2, r, r, h, 14, hex);
    for (const s of [-1, 1]) g.box(s * 1, 4.4, 4.36, 1.1, 1.3, 0.14, DARK).roll(s, 4.86, 4.46, 0.36, 0.1, 10, CREAM).roll(s, 5.42, 4.46, 0.17, 0.1, 8, CREAM);
    cooler(g, -3.6, 6.8, 1.2, 1.3);
    cooler(g, -3.6, 6.8, -2, 1.3);
  },
  // A flower, and beds along the edge of the roof.
  gardenshop: (g) => {
    shop(g);
    badge(g);
    for (let k = 0; k < 5; k++) g.ball(2.8 + Math.cos((k / 5) * TAU) * 1, 7.4, 0.2 + Math.sin((k / 5) * TAU) * 1, 0.62, 0.3, 0.62, PINK);
    g.ball(2.8, 7.6, 0.2, 0.55, 0.4, 0.55, YELLOW);
    for (let k = 0; k < 5; k++) g.ball(Math.cos((k / 5) * TAU) * 0.4, 5.05 + Math.sin((k / 5) * TAU) * 0.4, 4.36, 0.26, 0.26, 0.1, PINK);
    g.ball(0, 5.05, 4.44, 0.22, 0.22, 0.1, YELLOW);
    for (const z of [-2.6, 1.8]) {
      g.box(-3.4, 6.8, z, 3.6, 0.5, 1.2, WOOD);
      for (let k = 0; k < 4; k++) g.ball(-4.7 + k * 0.86, 7.55, z, 0.52, 0.42, 0.5, k % 2 ? LEAF : 0x79b052);
    }
  },
  // Behind the hall, with a gate at its side for whatever comes by truck.
  stockroom: (g) => {
    g.box(0, 0, -0.15, 11.9, 6, 8.6, ROOF).box(0, 6, -0.15, 11.5, 0.2, 8.2, 0xb4bac0);
    rim(g, 0, 6, -0.15, 11.9, 8.6, WHITE, T);
    // It looks towards the hall, so the yard is on its left.
    g.box(0, 0, 4.18, 3, 3, 0.1, STEEL).box(0, 4.3, 4.2, 11.7, 1.2, 0.14, WHITE, T);
    for (const s of [-1, 1]) {
      g.box(s * 5.97, 0.5, 0, 0.08, 3.6, 6.4, DARK);
      for (let k = 0; k < 5; k++) g.box(s * 6.01, 0.7 + k * 0.66, 0, 0.06, 0.12, 6.2, STEEL);
    }
    for (const x of [-3.6, 0, 3.6]) cooler(g, x, 6.2, -1, 1.7);
    vents(g, -2, 6.2, 2.4, 4);
  },
  // Two towers with a board across, and doors that are always open.
  mallgate: (g) => {
    for (const s of [-1, 1]) {
      g.box(s * 4.75, 0, 0, 2.4, 9.4, 8.8, WHITE, T).box(s * 4.75, 9.4, 0, 2.6, 0.4, 9, CREAM);
      g.box(s * 4.75, 1, 4.42, 1.5, 6.6, 0.08, GLASS, 0, SHOP);
      g.box(s * 1.9, 0, 3.9, 0.16, 4.2, 0.16, STEEL);
    }
    g.box(0, 4.4, 0, 7.1, 2.4, 8.4, WALL).box(0, 6.8, 0, 6.9, 0.2, 8, ROOF);
    g.box(0, 4.2, 0, 7, 0.18, 8.2, LIGHT, 0, ALWAYS);
    // A bag as large as a house, and the name of the place.
    g.box(0, 7, 1.4, 3, 3.2, 1.3, RED);
    for (const s of [-1, 1]) g.box(s * 0.7, 10.2, 1.4, 0.18, 1, 0.18, CREAM);
    g.box(0, 11.2, 1.4, 1.58, 0.18, 0.18, CREAM).box(0, 7.7, 2.08, 1.7, 1.7, 0.1, CREAM);
    nameboard(g, 0, 5, 4.36, 6.4, DARK, YELLOW);
    nameboard(g, 0, 5, -4.36, 6.4, DARK, YELLOW);
  },
  // A wall of glass between two pillars.
  mallend: (g) => {
    for (const s of [-1, 1]) g.box(s * 6.6, 0, 0, 0.7, 8, 0.56, WHITE, T);
    g.box(0, 7, 0, 12.5, 1, 0.5, WHITE, T).box(0, 0, 0, 12.5, 7, 0.16, ICE, 0, PANES);
    for (const x of [-3.9, -1.3, 1.3, 3.9]) g.box(x, 0, 0, 0.16, 7, 0.34, STEEL);
    g.box(0, 3.3, 0, 12.5, 0.2, 0.3, STEEL);
    for (const s of [-1, 1]) nameboard(g, s * 3, 7.2, 0.3, 3.4, DARK, YELLOW);
  },
  // One field: two slopes in a white frame. The panes are only what shines on them, or nobody would see the hall below.
  glassroof: (g) => {
    for (const s of [-1, 1]) g.box(0, 0, s * 6.7, 11.9, 0.36, 0.4, CREAM).box(s * 5.8, 0, 0, 0.3, 0.32, 13, CREAM);
    g.box(0, 2.62, 0, 11.8, 0.2, 0.5, WHITE);
    for (const x of [-5.8, -2.9, 0, 2.9, 5.8]) for (const s of [-1, 1]) g.limb(x, 0.3, s * 6.6, x, 2.7, s * 0.2, 0.1, WHITE, 0.1);
    for (const s of [-1, 1]) {
      g.box(0, 1.4, s * 3.62, 11.7, 0.14, 0.16, WHITE);
      /** A place on the slope: 0 at the eaves, 1 at the ridge. */
      const at = (x: number, t: number): number[] => [x, 0.3 + 2.4 * t, s * (6.6 - 6.4 * t)];
      for (const [x, wide, from, to] of [[-5.3, 0.55, 0.08, 0.44], [-4.5, 0.2, 0.08, 0.44], [-1.9, 0.6, 0.52, 0.94], [0.6, 0.55, 0.08, 0.44], [1.4, 0.2, 0.08, 0.44], [3.7, 0.6, 0.52, 0.94]] as const) {
        const [a, b, c, d] = [at(x, from), at(x + wide, from), at(x + wide + 0.8, to), at(x + 0.8, to)];
        g.sheet(a, b, c, ICE).sheet(a, c, d, ICE);
      }
    }
  },
  glasspost: (g) => {
    g.box(0, 0, 0, 0.6, 0.4, 0.6, DARK).box(0, 0.4, 0, 0.34, 5.6, 0.34, WHITE);
    g.box(0, 6, 0, 0.26, 0.9, 0.26, STEEL).box(0, 6.9, 0, 0.58, 0.26, 0.58, WHITE);
  },
  // Three bowls, and water that always runs.
  mallfountain: (g) => {
    g.cyl(0, 0, 0, 2.6, 2.5, 0.6, 14, STONE).cyl(0, 0.6, 0, 2.2, 2.2, 0.06, 14, WATER);
    g.cyl(0, 0.66, 0, 0.34, 0.28, 1.1, 8, STONE).cyl(0, 1.7, 0, 0.5, 1.3, 0.34, 12, STONE).cyl(0, 2.04, 0, 1.12, 1.12, 0.06, 12, WATER);
    g.cyl(0, 2.1, 0, 0.2, 0.16, 0.8, 8, STONE).cyl(0, 2.84, 0, 0.26, 0.66, 0.24, 10, STONE).ball(0, 3.3, 0, 0.3, 0.42, 0.3, ICE);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      g.limb(Math.cos(a) * 1.2, 2.06, Math.sin(a) * 1.2, Math.cos(a) * 1.75, 0.6, Math.sin(a) * 1.75, 0.07, ICE, 0.1);
    }
  },
  // Everything has to go.
  saleboard: (g) => {
    for (const s of [-1, 1]) g.box(s * 1.1, 0, 0, 0.18, 1.2, 0.7, STEEL);
    g.box(0, 1.1, 0, 3, 2.6, 0.4, RED).box(0, 3.7, 0, 3.2, 0.2, 0.6, YELLOW);
    // A sign that is the same in every language, on both sides.
    for (const f of [-1, 1]) {
      const z = f * 0.24;
      g.roll(-0.7 * f, 2.95, z, 0.36, 0.1, 10, CREAM).roll(0.7 * f, 1.85, z, 0.36, 0.1, 10, CREAM);
      g.limb(-0.8 * f, 1.5, z + f * 0.02, 0.8 * f, 3.3, z + f * 0.02, 0.13, YELLOW, 0.13);
    }
    g.ball(0, 4.15, 0, 0.28, 0.28, 0.28, YELLOW, 0, ALWAYS);
  },
  // Up to a gallery over the doors, that is held by two legs.
  escalator: (g) => {
    const [z0, z1, top] = [-4.4, 2.2, 4];
    for (const s of [-1, 1]) {
      g.limb(s * 0.75, 0.75, z0, s * 0.75, top + 0.75, z1, 0.14, DARK, 0.14).limb(s * 0.75, 0.3, z0, s * 0.75, top + 0.2, z1, 0.3, WHITE, 0.3);
      g.box(s * 0.75, 0, z0 - 0.3, 0.24, 0.9, 0.9, WHITE);
      g.box(s * 0.7, 0, 4.1, 0.22, top - 0.1, 0.22, STEEL);
    }
    const n = 13;
    for (let k = 0; k < n; k++) g.box(0, (k / n) * top, z0 + ((k + 0.5) / n) * (z1 - z0), 1.3, 0.32, (z1 - z0) / n + 0.02, k % 2 ? STEEL : 0x9aa2af);
    g.box(0, top - 0.1, 3.4, 1.9, 0.24, 2.5, CREAM);
    for (const s of [-1, 1]) g.box(s * 0.86, top + 0.14, 3.4, 0.08, 0.8, 2.4, ICE, 0, PANES);
    g.box(0, top + 0.14, 4.56, 1.66, 0.8, 0.08, ICE, 0, PANES);
  },
  // First prize: whoever guesses how many balls are in it.
  podium: (g) => {
    g.cyl(0, 0, 0, 2.5, 2.4, 0.36, 16, CREAM).cyl(0, 0.36, 0, 2.2, 2.2, 0.14, 16, RED);
    g.box(0, 0.5, 0, 1.7, 0.2, 1.7, DARK).box(0, 0.7, 0, 1.6, 1.9, 1.6, ICE, 0, PANES).box(0, 2.6, 0, 1.75, 0.2, 1.75, YELLOW);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU;
      g.ball(Math.cos(a) * 0.62, 0.95 + (k % 3) * 0.5, Math.sin(a) * 0.62, 0.3, 0.3, 0.3, [RED, YELLOW, BLUE, ORANGE][k % 4]!);
    }
    for (const s of [-1, 1]) g.cyl(s * 1.75, 0.5, 0, 0.07, 0.07, 0.9, 6, STEEL).ball(s * 1.75, 1.5, 0, 0.13, 0.13, 0.13, YELLOW);
  },
  palmpot: (g) => {
    g.cyl(0, 0, 0, 0.42, 0.56, 0.7, 10, STONE).limb(0, 0.6, 0, 0.1, 2.3, 0, 0.12, WOOD, 0.08);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [x, z] = [0.1 + c * 0.6, s * 0.6];
      g.sheet([0.1, 2.3, 0], [x - s * 0.2, 2.62, z + c * 0.2], [x + s * 0.2, 2.62, z - c * 0.2], WHITE, T).sheet([x - s * 0.2, 2.62, z + c * 0.2], [0.1 + c * 1.05, 2.1, s * 1.05], [x + s * 0.2, 2.62, z - c * 0.2], WHITE, T);
    }
  },
  clothesrack: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.8, 0, 0, 0.07, 1.5, 0.07, STEEL).box(s * 0.8, 0, 0, 0.09, 0.13, 0.6, STEEL);
    g.box(0, 1.5, 0, 1.7, 0.07, 0.07, STEEL);
    for (let k = 0; k < 6; k++) g.box(-0.62 + k * 0.25, 0.55 + (k % 2) * 0.12, 0, 0.17, 0.92 - (k % 2) * 0.12, 0.5, k % 3 ? [CREAM, RED, TEAL, YELLOW][k % 4]! : WHITE, k % 3 ? 0 : T, 0, 0.8);
  },
};
