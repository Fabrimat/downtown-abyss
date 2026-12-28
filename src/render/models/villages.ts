/** Three villages: the old walled town, the one below the mountains, and the one where it is always Christmas. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<
  ArchKey,
  | 'timberhouse' | 'townwall' | 'walltower' | 'towngate' | 'belfry' | 'keep' | 'roundtower' | 'chapel' | 'stonehouse' | 'banner' | 'well' | 'pretzelcart' | 'pretzel'
  | 'chalet' | 'onionchurch' | 'woodpile' | 'maypole' | 'cheesestand' | 'cheesewheel'
  | 'gingerhouse' | 'yuletree' | 'sleigh' | 'giftpile' | 'gift' | 'candycane' | 'reindeer' | 'cocoastand' | 'nutcracker'
>;

const WHITE = 0xffffff;
const CREAM = 0xf6efe0;
const DARK = 0x3b4252;
const BEAM = 0x5d3f2c;
const WOOD = 0xb98556;
const HONEY = 0xa9713f;
const STONE = 0xcbbfa6;
const ROCK = 0xb3a78f;
const TILE = 0xa8503c;
const SLATE = 0x5f6f80;
const GLASS = 0x35506b;
const LIGHT = 0xffe3a0;
const RED = 0xd9382e;
const GREEN = 0x3f7d4f;
const GOLD = 0xf0b23a;
const SNOW = 0xf6fafc;
const STEEL = 0x9aa3ad;
/** Glow kinds, as in geometry.ts, which imports this file. */
const LAMP = 3;
const ALWAYS = 4;
const T = 1;

/** A small window with shutters in a wall that looks along z. */
function window(g: Geo, x: number, y: number, z: number, w: number, h: number, shutter: number, s = 1): void {
  g.box(x, y, z, w, h, 0.08, LIGHT, 0, LAMP).box(x, y + h / 2 - 0.03, z + 0.05 * s, w, 0.06, 0.04, BEAM).box(x, y, z + 0.05 * s, 0.06, h, 0.04, BEAM);
  for (const k of [-1, 1]) g.box(x + k * (w * 0.75), y, z, w * 0.44, h, 0.1, shutter);
}

/** Merlons along x. */
function merlons(g: Geo, y: number, z: number, w: number, n: number, hex: number): void {
  for (let k = 0; k < n; k++) g.box(-w / 2 + ((k + 0.5) * w) / n, y, z, (w / n) * 0.55, 0.8, 0.45, hex);
}

/** Coloured lamps in a row between two points at the same height. */
function lights(g: Geo, x0: number, x1: number, y: number, z: number, n: number): void {
  for (let k = 0; k < n; k++) g.box(x0 + ((x1 - x0) * k) / (n - 1), y - 0.12 * Math.sin((k / (n - 1)) * Math.PI), z, 0.16, 0.16, 0.12, [0xff5a4a, 0xffd23f, 0x58c46a, 0x4aa8ff][k % 4]!, 0, ALWAYS);
}

export const VILLAGES: Record<Key, (g: Geo) => void> = {
  // Every floor leans out a little further than the one below.
  timberhouse: (g) => {
    g.box(0, 0, 0, 7, 2.9, 7.6, ROCK).box(0, 2.9, 0, 7.4, 2.6, 8.1, WHITE, T).box(0, 5.5, 0, 7.9, 0.2, 8.6, BEAM);
    // The gable looks at the street.
    g.box(0, 5.7, 0, 7.9, 3.8, 8.6, WHITE, T, 0, 0.02, 1);
    for (const s of [-1, 1]) g.sheet([0, 9.75, 4.5], [s * 4.3, 5.45, 4.5], [s * 4.3, 5.45, -4.5], TILE).sheet([0, 9.75, 4.5], [s * 4.3, 5.45, -4.5], [0, 9.75, -4.5], TILE);
    for (const s of [-1, 1]) {
      const z = s * 4.07;
      for (const x of [-3.5, -1.2, 1.2, 3.5]) g.box(x, 2.9, z, 0.24, 2.6, 0.1, BEAM);
      g.box(0, 2.85, z, 7.46, 0.24, 0.14, BEAM).box(0, 4.0, z, 7.46, 0.18, 0.08, BEAM).box(0, 5.8, s * 4.32, 0.24, 3.3, 0.08, BEAM).box(0, 6.9, s * 4.32, 5, 0.2, 0.08, BEAM);
      for (const x of [-2.35, 2.35]) window(g, x, 4.25, z + s * 0.04, 0.9, 1, GREEN, s);
      window(g, -1.0, 7.2, s * 4.35, 0.6, 0.8, GREEN, s);
    }
    for (const s of [-1, 1]) for (const z of [-2.6, 0, 2.6]) g.box(s * 3.72, 2.9, z, 0.08, 2.6, 0.22, BEAM);
    g.box(1.6, 0, 3.84, 1.3, 2.3, 0.1, 0x6b4a34).box(-1.6, 0.9, 3.84, 1.9, 1.2, 0.08, LIGHT, 0, LAMP).box(-1.6, 0.6, 4.05, 2.1, 0.3, 0.35, BEAM);
    for (const x of [-2.2, -1.6, -1]) g.ball(x, 1.0, 4.05, 0.24, 0.18, 0.2, 0xe4574c);
    g.box(2.2, 6.6, -2, 0.8, 3.4, 0.8, 0x9c6b52);
  },
  townwall: (g) => {
    g.box(0, 0, 0, 8.1, 4.1, 1.3, STONE).box(0, 0, 0, 8.06, 0.7, 1.6, ROCK).box(0, 4.1, -0.1, 8.1, 0.25, 1.6, ROCK);
    for (let k = 0; k < 5; k++) g.box(-3.2 + k * 1.6, 4.35, 0.5, 0.9, 0.85, 0.5, STONE);
    for (const [x, y] of [[-2.7, 1.5], [0.4, 2.6], [2.6, 1.2], [-0.9, 3.2]] as const) g.box(x, y, 0.66, 0.7, 0.32, 0.05, ROCK).box(-x, y, -0.66, 0.7, 0.32, 0.05, ROCK);
    for (const x of [-2, 2]) g.box(x, 2.2, 0.66, 0.18, 0.9, 0.04, DARK);
  },
  walltower: (g) => {
    g.cyl(0, 0, 0, 2.6, 2.4, 6.6, 10, STONE, 0, 0, false).cyl(0, 0, 0, 2.7, 2.65, 0.8, 10, ROCK, 0, 0, false).cyl(0, 6.6, 0, 2.7, 2.7, 0.9, 10, ROCK).cyl(0, 7.5, 0, 2.95, 0, 3.4, 10, SLATE);
    g.box(0, 10.7, 0, 0.08, 0.9, 0.08, DARK).box(0.42, 11.05, 0, 0.8, 0.45, 0.04, WHITE, T);
    for (let k = 0; k < 4; k++) g.box(Math.cos(k * 1.571 + 0.4) * 2.46, 4.2, Math.sin(k * 1.571 + 0.4) * 2.46, 0.3, 1, 0.3, 0x4a3a32);
  },
  // Two round towers, and between them an open arch with a platform on top. The portcullis is up.
  towngate: (g) => {
    for (const s of [-1, 1]) {
      const x = s * 4.2;
      g.cyl(x, 0, 0, 2.15, 2, 9.2, 10, STONE, 0, 0, false).cyl(x, 0, 0, 2.3, 2.24, 0.9, 10, ROCK, 0, 0, false).cyl(x, 9.2, 0, 2.3, 2.3, 0.8, 10, ROCK).cyl(x, 10, 0, 2.4, 0, 3.6, 10, SLATE);
      g.box(x, 13.4, 0, 0.08, 1.2, 0.08, DARK).box(x + 0.42, 14.05, 0, 0.8, 0.45, 0.04, WHITE, T);
      for (const [y, z] of [[4.6, 2.08], [7, 2.03], [5.8, -2.05]] as const) g.box(x, y, z, 0.32, 1.1, 0.16, LIGHT, 0, LAMP);
      g.box(s * 1.85, 3.3, 0, 0.9, 1.15, 3.1, ROCK).box(s * 2.3, 2.5, 2.1, 0.34, 0.5, 0.34, 0xffc75a, 0, LAMP);
      merlons(g, 7.95, s * 1.7, 4.4, 4, STONE);
    }
    g.box(0, 4.4, 0, 4.7, 3.2, 3.4, STONE).box(0, 7.6, 0, 4.8, 0.35, 3.9, ROCK);
    for (const x of [-0.7, 0, 0.7]) g.box(x, 3.6, 0.9, 0.14, 0.85, 0.14, DARK);
    g.box(0, 3.95, 0.9, 2.8, 0.14, 0.16, DARK);
    for (const s of [-1, 1]) g.box(0, 4.9, s * 1.75, 1.5, 2.3, 0.1, WHITE, T).box(0, 5.7, s * 1.82, 0.7, 0.7, 0.05, GOLD);
  },
  // Four turrets, one of them higher than everything else, and stairs up to a door that nobody can kick in.
  keep: (g) => {
    const z = -1.5;
    g.box(0, 0, z, 10.4, 15.4, 10.4, STONE).box(0, 0, z, 11, 1.5, 11, ROCK).box(0, 8.3, z, 10.6, 0.35, 10.6, ROCK).box(0, 15.4, z, 11.2, 0.7, 11.2, ROCK);
    g.box(0, 16.1, z, 8.4, 5.2, 8.4, SLATE, 0, 0, 0.14);
    for (const s of [-1, 1]) {
      merlons(g, 16.1, z + s * 5.3, 8.4, 5, STONE);
      for (let k = 0; k < 5; k++) g.box(s * 5.3, 16.1, z - 3.36 + k * 1.68, 0.45, 0.8, 0.92, STONE);
      for (const e of [-1, 1]) {
        const [x, d, h] = [s * 4.9, z + e * 4.9, s < 0 && e < 0 ? 20.6 : 17.2];
        g.cyl(x, 0, d, 1.32, 1.2, h, 8, STONE, 0, 0, false).cyl(x, h, d, 1.42, 1.42, 0.6, 8, ROCK).cyl(x, h + 0.6, d, 1.55, 0, h > 18 ? 4.2 : 2.9, 8, SLATE);
      }
      for (const y of [5, 10, 12.7]) {
        for (const x of [-2.6, 2.6]) g.box(x, y, z + s * 5.21, 0.7, 1.6, 0.1, LIGHT, 0, LAMP);
        g.box(s * 5.21, y, z - 2, 0.1, 1.6, 0.7, LIGHT, 0, LAMP).box(s * 5.21, y, z + 2, 0.1, 1.6, 0.7, LIGHT, 0, LAMP);
      }
    }
    g.box(-4.9, 25.2, z - 4.9, 0.1, 1.4, 0.1, DARK).box(-4.3, 25.95, z - 4.9, 1.15, 0.6, 0.05, WHITE, T);
    // The colours of whoever lives here.
    g.box(0, 9.2, 3.86, 2, 5.4, 0.12, WHITE, T).box(0, 11.6, 3.94, 1, 1, 0.06, GOLD).box(0, 14.6, 3.9, 2.4, 0.16, 0.2, BEAM);
    g.box(0, 0, 4.7, 3, 3, 1.4, ROCK).box(0, 3, 3.76, 1.7, 2.8, 0.14, BEAM).box(0, 5.8, 3.78, 2.1, 0.3, 0.22, ROCK);
    for (let k = 0; k < 5; k++) g.box(0, 0, 5.6 + k * 0.45, k % 2 ? 2.52 : 2.6, 2.5 - k * 0.5, 0.46, k % 2 ? STONE : ROCK);
  },
  roundtower: (g) => {
    g.cyl(0, 0, 0, 2.6, 2.35, 12.6, 12, STONE, 0, 0, false).cyl(0, 0, 0, 2.75, 2.7, 1, 12, ROCK, 0, 0, false).cyl(0, 12.6, 0, 2.37, 2.9, 0.8, 12, ROCK, 0, 0, false).cyl(0, 13.4, 0, 2.9, 2.9, 0.5, 12, ROCK);
    for (let k = 0; k < 8; k++) g.box(Math.cos(k * 0.785 + 0.39) * 2.5, 13.9, Math.sin(k * 0.785 + 0.39) * 2.5, 0.72, 0.8, 0.72, STONE);
    g.cyl(0, 13.9, 0, 1.75, 1.75, 1.8, 10, STONE, 0, 0, false).cyl(0, 15.7, 0, 2.3, 0, 3.8, 10, SLATE);
    g.box(0, 19.3, 0, 0.08, 1.3, 0.08, DARK).box(0.5, 20.05, 0, 0.95, 0.5, 0.04, WHITE, T);
    for (const [a, y] of [[0.3, 4], [1.9, 7], [3.4, 5], [5, 9.4], [0.9, 10.4], [3.9, 10]] as const) g.box(Math.cos(a) * 2.42, y, Math.sin(a) * 2.42, 0.42, 1.2, 0.42, LIGHT, 0, LAMP);
  },
  // Stands in the castle, and beside the belfry in the village.
  chapel: (g) => {
    const PALE = 0xe2d8c3;
    g.box(0, 0, 0.9, 6.2, 5.2, 10.8, PALE).box(0, 0, 0.9, 6.6, 0.7, 11.2, ROCK).cyl(0, 0, -4.4, 2.35, 2.35, 4.4, 8, PALE, 0, 0, false).cyl(0, 4.4, -4.4, 2.6, 0, 2.6, 8, WHITE, T);
    // The gables look out from under the roof.
    g.box(0, 5.2, 0.9, 7.2, 4.6, 11.2, WHITE, T, 0, 0.02, 1).box(0, 5.2, 0.9, 6.2, 3.95, 11.4, PALE, 0, 0, 0.02, 1);
    for (const s of [-1, 1]) {
      for (const z of [-2.8, 0.1, 3]) g.box(s * 3.12, 1.7, z, 0.08, 2.7, 0.9, 0x8fc0cf, 0, LAMP);
      for (const z of [-4.2, -1.35, 1.55, 6]) g.box(s * 3.4, 0, z, 0.7, 4.3, 0.5, ROCK, 0, 0, 0.75, 1);
    }
    g.box(0, 0, 6.4, 1.9, 3.1, 0.24, ROCK).box(0, 0, 6.5, 1.3, 2.6, 0.12, 0x6b4a34);
    g.roll(0, 5.7, 6.62, 1.05, 0.16, 10, ROCK).box(0, 5.15, 6.68, 1.1, 1.1, 0.1, 0xffd98a, 0, LAMP);
    g.box(0, 9.3, 5.2, 0.9, 1.5, 0.9, PALE).cyl(0, 10.8, 5.2, 0.8, 0, 1.1, 4, WHITE, T).box(0, 11.6, 5.2, 0.09, 1, 0.09, GOLD).box(0, 12.1, 5.2, 0.5, 0.09, 0.09, GOLD);
  },
  stonehouse: (g) => {
    const BLUE = 0x4f7390;
    g.box(0, 0, 0, 7.4, 5.3, 7.2, WHITE, T).box(0, 0, 0, 7.6, 0.7, 7.4, ROCK).roof(0, 5.3, 0, 8.2, 3, 8.4, TILE, 0, WHITE, T);
    for (const s of [-1, 1]) {
      for (const z of [-3.45, 3.45]) for (const y of [0.7, 2.1, 3.5]) g.box(s * 3.55, y, z, 0.5, 0.8, 0.5, ROCK);
      for (const x of [-2.1, 0, 2.1]) window(g, x, 3.3, s * 3.66, 0.8, 1.1, BLUE, s);
      g.box(s * 3.72, 3.2, 0.4, 0.08, 1.1, 0.8, LIGHT, 0, LAMP);
    }
    g.box(-1.6, 0, 3.66, 1.9, 2.6, 0.16, ROCK).box(-1.6, 0, 3.74, 1.3, 2.25, 0.1, 0x6b4a34).box(-1.6, 0, 4, 1.7, 0.2, 0.6, ROCK);
    window(g, 1.5, 1.1, 3.66, 1, 1.1, BLUE);
    // Something climbs up the corner, and somebody has the best room in the house.
    for (const [x, y, r] of [[3.2, 1.2, 0.7], [3.4, 2.3, 0.6], [3, 3.1, 0.5]] as const) g.ball(x, y, 3.65, r, r * 0.9, 0.3, 0x5f8f4a);
    g.box(1.5, 5.9, 2.5, 1.4, 1.1, 1.7, WHITE, T).roof(1.5, 7, 2.5, 1.8, 0.7, 2, TILE).box(1.5, 6.1, 3.38, 0.8, 0.75, 0.08, LIGHT, 0, LAMP);
    g.box(-2.3, 6.4, -1.4, 0.9, 3, 0.9, ROCK).box(-2.3, 9.4, -1.4, 1.1, 0.2, 1.1, STONE);
  },
  banner: (g) => {
    g.cyl(0, 0, 0, 0.3, 0.24, 0.3, 6, ROCK).cyl(0, 0.3, 0, 0.07, 0.06, 4, 5, BEAM).ball(0, 4.35, 0, 0.13, 0.13, 0.13, GOLD);
    g.box(0, 3.9, 0.1, 1.15, 0.08, 0.08, BEAM).box(0, 1.7, 0.12, 0.95, 2.2, 0.05, WHITE, T).box(0, 2.7, 0.12, 0.42, 0.42, 0.1, GOLD);
  },
  belfry: (g) => {
    g.box(0, 0, 0, 6, 12.5, 6, STONE).box(0, 0, 0, 6.5, 1.2, 6.5, ROCK).box(0, 12.5, 0, 6.9, 0.7, 6.9, ROCK);
    for (const s of [-1, 1]) {
      merlons(g, 13.2, s * 3.2, 6.9, 5, STONE);
      for (let k = 0; k < 5; k++) g.box(s * 3.2, 13.2, -2.76 + k * 1.38, 0.45, 0.8, 0.76, STONE);
      g.box(0, 8.6, s * 3.03, 2.5, 2.5, 0.08, CREAM, 0, LAMP).box(0, 9.8, s * 3.09, 0.16, 1.05, 0.05, DARK).box(0.35, 9.75, s * 3.09, 0.8, 0.16, 0.05, DARK);
      g.box(s * 3.03, 8.6, 0, 0.08, 2.5, 2.5, CREAM, 0, LAMP).box(s * 3.09, 9.8, 0, 0.05, 1.05, 0.16, DARK).box(s * 3.09, 9.75, 0.35, 0.05, 0.16, 0.8, DARK);
      for (const y of [3, 5.8]) g.box(s * 1.4, y, 3.03, 0.6, 1.4, 0.06, GLASS, 0, LAMP).box(s * 1.4, y, -3.03, 0.6, 1.4, 0.06, GLASS, 0, LAMP);
      for (const z of [-1, 1]) g.box(s * 1.8, 13.2, z * 1.8, 0.4, 3, 0.4, BEAM);
    }
    // The bell hangs in the open.
    g.cyl(0, 14, 0, 1.05, 0.55, 1.3, 8, GOLD).cyl(0, 16.2, 0, 3.1, 0, 5, 4, SLATE).box(0, 21, 0, 0.1, 1.2, 0.1, DARK).box(0.4, 21.6, 0, 0.8, 0.4, 0.05, GOLD);
    g.box(0, 0, 3.1, 1.6, 2.8, 0.1, 0x6b4a34).box(0, 5, 3.12, 1.2, 2.6, 0.05, WHITE, T);
  },
  well: (g) => {
    g.cyl(0, 0, 0, 1, 1, 0.85, 9, STONE, 0, 0, false).cyl(0, 0.86, 0, 0.78, 0.78, 0.02, 9, 0x2f4454).cyl(0, 0.78, 0, 1.08, 1.08, 0.1, 9, ROCK, 0, 0, false);
    for (const s of [-1, 1]) g.box(s * 0.92, 0.8, 0, 0.14, 1.3, 0.14, BEAM);
    g.roof(0, 2.05, 0, 2.3, 0.75, 1.8, TILE).roll(0, 1.7, 0, 0.1, 1.8, 6, WOOD, 0, true).box(0.1, 1.05, 0, 0.3, 0.32, 0.3, HONEY);
  },
  pretzelcart: (g) => {
    g.box(0, 0.45, 0, 1.9, 0.75, 1, WHITE, T).box(0, 1.2, 0, 2.05, 0.08, 1.15, CREAM);
    for (const s of [-1, 1]) g.roll(s * 0.98, 0.4, 0, 0.4, 0.1, 10, BEAM, 0, true).box(s * 0.85, 1.28, -0.4, 0.08, 1, 0.08, BEAM).box(s * 0.85, 1.28, 0.4, 0.08, 1, 0.08, BEAM);
    g.roof(0, 2.2, 0, 2.3, 0.4, 1.5, RED);
    // A large one on top of it, so that it can be recognised from above.
    for (const s of [-1, 1]) g.cyl(s * 0.42, 2.62, 0, 0.44, 0.44, 0.16, 8, 0xb9713a).cyl(s * 0.42, 2.63, 0, 0.2, 0.2, 0.17, 7, RED);
    g.box(0, 2.62, 0.42, 0.9, 0.17, 0.2, 0xb9713a);
    for (const x of [-0.6, 0, 0.6]) g.cyl(x, 1.28, 0.2, 0.2, 0.2, 0.09, 6, 0xb9713a);
  },
  pretzel: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.44, 0, 0, 0.18, 0.2, 0.62, 0xb9713a).box(s * 0.25, 0, 0.33, 0.4, 0.2, 0.18, 0xb9713a).box(s * 0.26, 0, -0.33, 0.4, 0.2, 0.18, 0xb9713a).box(s * 0.1, 0.06, 0, 0.16, 0.18, 0.62, 0xc9834a).box(s * 0.3, 0.2, -0.32, 0.07, 0.05, 0.07, CREAM);
  },

  // Wide roof with stones on it, a balcony all along, and flowers.
  chalet: (g) => {
    g.box(0, 0, 0, 8, 2.6, 7.6, CREAM).box(0, 2.6, 0, 8.3, 3, 7.9, WHITE, T).box(0, 5.6, 0, 8.3, 1.9, 7.9, WHITE, T, 0, 0.02, 1);
    for (const s of [-1, 1]) g.sheet([0, 7.75, 4.7], [s * 5, 5.25, 4.7], [s * 5, 5.25, -4.7], 0x6e4c37).sheet([0, 7.75, 4.7], [s * 5, 5.25, -4.7], [0, 7.75, -4.7], 0x6e4c37);
    for (const s of [-1, 1]) for (const z of [-3, -0.4, 2.4]) g.box(s * 3.1, 6.25, z, 0.5, 0.26, 0.42, ROCK);
    g.box(0, 2.55, 4.45, 8.4, 0.16, 1.1, HONEY).box(0, 3.35, 4.95, 8.3, 0.12, 0.12, BEAM);
    for (let k = 0; k < 9; k++) g.box(-4 + k, 2.7, 4.95, 0.42, 0.66, 0.06, HONEY);
    for (let k = 0; k < 7; k++) g.ball(-3.6 + k * 1.2, 3.55, 5.02, 0.36, 0.22, 0.22, k % 2 ? 0xf2f0ea : RED);
    for (const x of [-2.6, 0, 2.6]) window(g, x, 3.4, 3.98, 0.9, 1.3, GREEN);
    window(g, 0, 5.95, 3.98, 0.7, 0.8, RED);
    for (const x of [-2.4, 2.4]) {
      window(g, x, 0.9, 3.83, 0.9, 1.1, GREEN);
      window(g, x, 3.4, -3.98, 0.9, 1.2, GREEN, -1);
    }
    g.box(0, 0, 3.84, 1.2, 2.2, 0.1, BEAM).box(2.4, 5.8, -1.8, 0.9, 2.2, 0.9, STONE);
  },
  onionchurch: (g) => {
    g.box(0, 0, -2.6, 6.6, 5.6, 8.4, CREAM).box(0, 0, -2.6, 6.9, 0.6, 8.7, STONE).box(0, 5.6, -2.6, 7.4, 3.4, 9, 0x8a4f3a, 0, 0, 0.03, 1);
    g.box(0, 0, 3.6, 3.8, 10.4, 3.8, CREAM).box(0, 10.4, 3.6, 4.2, 0.4, 4.2, WHITE, T);
    // The dome: narrow, wide, narrow, and a point.
    g.cyl(0, 10.8, 3.6, 1.5, 2.15, 1.3, 10, WHITE, T, 0, false).cyl(0, 12.1, 3.6, 2.15, 1.5, 1.3, 10, WHITE, T, 0, false).cyl(0, 13.4, 3.6, 1.5, 0.45, 1.2, 10, WHITE, T, 0, false).cyl(0, 14.6, 3.6, 0.45, 0.08, 1.9, 8, WHITE, T);
    g.ball(0, 16.7, 3.6, 0.26, 0.26, 0.26, GOLD).box(0, 16.9, 3.6, 0.1, 1.5, 0.1, GOLD).box(0, 17.7, 3.6, 0.75, 0.1, 0.1, GOLD);
    for (const s of [-1, 1]) {
      for (const z of [-5.4, -2.6, 0]) g.box(s * 3.32, 2, z, 0.08, 2.2, 0.9, 0x7fb6c9, 0, LAMP);
      g.box(s * 1.92, 8, 3.6, 0.08, 1.4, 1, DARK).box(0, 8, 3.6 + s * 1.92, 1, 1.4, 0.08, DARK);
    }
    g.box(0, 0, 5.52, 1.4, 2.6, 0.1, BEAM).box(0, 5.6, 5.52, 1.5, 1.5, 0.08, CREAM, 0, LAMP).box(0, 6.3, 5.58, 0.12, 0.6, 0.04, DARK).box(0.18, 6.3, 5.58, 0.46, 0.12, 0.04, DARK);
  },
  woodpile: (g) => {
    for (const s of [-1, 1]) g.box(s * 1.35, 0, 0, 0.12, 1.25, 0.8, BEAM);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7 - (r % 2); k++) g.roll(-1.1 + k * 0.36 + (r % 2) * 0.18, 0.17 + r * 0.27, 0, 0.16, 0.82, 5, (k + r) % 3 ? HONEY : 0xc99a63);
    g.box(0, 1.22, 0, 3, 0.1, 1.05, 0x6e4c37, 0, 0, 0.98);
  },
  maypole: (g) => {
    g.cyl(0, 0, 0, 0.2, 0.14, 11.4, 6, WHITE).cyl(0, 0, 0, 0.7, 0.6, 0.35, 8, STONE);
    for (let k = 0; k < 7; k++) g.cyl(0, 0.9 + k * 1.4, 0, 0.222 - k * 0.0074, 0.219 - k * 0.0074, 0.6, 6, 0x3a7ca5, 0, 0, false);
    // Wreaths, the signs of the trades, and a small tree at the top.
    for (const [y, r] of [[9.6, 1.35], [7.6, 1]] as const) for (let k = 0; k < 8; k++) g.box(Math.cos(k * 0.785) * r, y, Math.sin(k * 0.785) * r, 0.5, 0.3, 0.5, k % 2 ? GREEN : 0x5f9e4a);
    for (const [y, x, c] of [[6.2, 0.8, RED], [6.2, -0.8, GOLD], [4.8, 0.8, GREEN], [4.8, -0.8, 0x2f7fa8]] as const) g.box(x, y, 0, 0.8, 0.8, 0.08, c).box(x * 0.5, y + 0.2, 0, 0.9, 0.08, 0.13, BEAM);
    g.cyl(0, 11.2, 0, 0.75, 0, 1.8, 6, GREEN);
    for (let k = 0; k < 4; k++) g.sheet([Math.cos(k * 1.571) * 1.3, 9.5, Math.sin(k * 1.571) * 1.3], [Math.cos(k * 1.571) * 1.4, 7.2, Math.sin(k * 1.571) * 1.4], [Math.cos(k * 1.571 + 0.2) * 1.4, 7.2, Math.sin(k * 1.571 + 0.2) * 1.4], [RED, 0x3a7ca5, GOLD, CREAM][k]!);
  },
  cheesestand: (g) => {
    g.box(0, 0, 0, 2.3, 0.95, 1.1, HONEY).box(0, 0.95, 0, 2.5, 0.08, 1.3, WOOD);
    for (const x of [-1.15, 1.15]) for (const z of [-0.56, 0.56]) g.box(x, 0, z, 0.1, 2.2, 0.1, BEAM);
    g.roof(0, 2.2, 0, 2.7, 0.6, 1.8, WHITE, T, WHITE, T);
    for (const [x, z] of [[-0.7, 0.1], [0.1, -0.15], [0.8, 0.15]] as const) g.cyl(x, 1.03, z, 0.32, 0.32, 0.24, 9, GOLD);
    // One with a slice out of it, on the roof.
    g.cyl(0, 2.7, 0, 0.7, 0.7, 0.4, 10, 0xf4c95a).box(0.42, 2.72, 0.45, 0.5, 0.42, 0.5, 0xfbe7a8);
  },
  // Lies on its rim, or it would not roll.
  cheesewheel: (g) => void g.roll(0, 0.5, 0, 0.5, 0.4, 11, GOLD, 0, true).roll(0, 0.5, 0, 0.4, 0.45, 9, 0xfbe7a8, 0, true).roll(0, 0.5, 0, 0.2, 0.5, 6, RED, 0, true),

  gingerhouse: (g) => {
    g.box(0, 0, 0, 6.2, 3.4, 6, WHITE, T).box(0, 3.35, 0, 6.5, 0.24, 6.3, SNOW).box(0, 3.4, 0, 6.2, 3, 6, WHITE, T, 0, 0.02, 1);
    for (const s of [-1, 1]) {
      // Snow all over, thick at the eaves, with icing that has run down.
      g.sheet([0, 6.8, 3.6], [s * 3.8, 3.1, 3.6], [s * 3.8, 3.1, -3.6], SNOW).sheet([0, 6.8, 3.6], [s * 3.8, 3.1, -3.6], [0, 6.8, -3.6], SNOW);
      g.box(s * 3.65, 2.95, 0, 0.4, 0.3, 7.2, SNOW);
      for (const z of [-2.6, -0.9, 0.8, 2.4]) g.box(s * 3.68, 2.6, z, 0.22, 0.4, 0.3, SNOW);
      for (const z of [-3, -1, 1, 3]) g.ball(s * 1.9, 5.05, z, 0.24, 0.24, 0.24, z % 3 ? RED : 0x58c46a);
      g.cyl(s * 2.75, 0, 3.25, 0.16, 0.16, 2.9, 6, CREAM);
      for (const y of [0.6, 1.5, 2.3]) g.cyl(s * 2.75, y, 3.25, 0.19, 0.19, 0.4, 6, RED, 0, 0, false);
      window(g, s * 1.6, 1, 3.04, 0.9, 1.1, RED);
      g.box(s * 3.12, 1.1, 0.8, 0.08, 1, 0.9, LIGHT, 0, LAMP);
    }
    window(g, 0, 4.2, 3.04, 0.8, 0.8, GREEN);
    g.box(0, 0, 3.05, 1.1, 2, 0.1, 0x6b3a2a);
    for (let k = 0; k < 7; k++) g.box(Math.cos(k * 0.898) * 0.32, 1.3 + Math.sin(k * 0.898) * 0.32, 3.14, 0.18, 0.18, 0.1, k === 5 ? RED : GREEN);
    lights(g, -3.5, 0, 3.3, 3.68, 6);
    lights(g, 0.6, 3.5, 3.3, 3.68, 5);
    g.box(1.8, 4.6, -1.6, 0.9, 2.2, 0.9, 0x9c6b52).box(1.8, 6.8, -1.6, 1.1, 0.24, 1.1, SNOW);
  },
  // The one in the middle of the village. It is lit day and night.
  yuletree: (g) => {
    g.cyl(0, 0, 0, 0.6, 0.5, 1.6, 7, BEAM).cyl(0, 0, 0, 2.2, 2, 0.6, 10, RED).cyl(0, 0.6, 0, 2.05, 1.9, 0.1, 10, SNOW);
    for (const [y, r, h] of [[1.4, 4.3, 4.6], [4.3, 3.5, 4.4], [7.4, 2.6, 4], [10.4, 1.7, 3.6]] as const) g.cyl(0, y, 0, r, r * 0.16, h, 10, 0x2f7350).cyl(0, y + h * 0.52, 0, r * 0.6, r * 0.19, h * 0.49, 10, 0x3d8a60);
    let n = 0;
    for (const [y, r, m] of [[1.6, 4.25, 13], [3.1, 3.05, 9], [4.5, 3.45, 11], [6, 2.45, 8], [7.6, 2.55, 9], [10.6, 1.65, 6], [12, 1.1, 4]] as const) {
      for (let k = 0; k < m; k++, n++) {
        const a = (k / m) * 6.283 + y;
        const q = [0xffd23f, 0xff5a4a, 0x4aa8ff, 0xffffff][n % 4]!;
        if (n % 3) g.box(Math.cos(a) * r, y, Math.sin(a) * r, 0.26, 0.26, 0.26, q, 0, ALWAYS);
        else g.ball(Math.cos(a) * r, y, Math.sin(a) * r, 0.34, 0.34, 0.34, [RED, GOLD, 0x3a7ca5][k % 3]!);
      }
    }
    g.box(0, 13.9, 0, 0.3, 1.9, 0.3, 0xffe27a, 0, ALWAYS).box(0, 14.7, 0, 1.6, 0.34, 0.3, 0xffe27a, 0, ALWAYS).box(0, 14.7, 0, 0.3, 0.34, 1.6, 0xffe27a, 0, ALWAYS);
  },
  sleigh: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.6, 0.06, 0, 0.1, 0.1, 3.2, GOLD).box(s * 0.6, 0.1, 1.55, 0.1, 0.5, 0.12, GOLD).box(s * 0.6, 0.1, -0.7, 0.08, 0.4, 0.08, GOLD).box(s * 0.6, 0.1, 0.7, 0.08, 0.4, 0.08, GOLD);
    g.box(0, 0.45, -0.1, 1.35, 0.6, 2.5, RED, 0, 0, 1.08).box(0, 1.05, -1.2, 1.4, 0.6, 0.3, RED).box(0, 0.95, 0.2, 1.2, 0.16, 0.6, CREAM);
    for (const [x, y, z, c] of [[-0.3, 1.05, -0.7, 0x4aa38a], [0.3, 1.05, -0.65, GOLD], [0, 1.5, -0.7, 0x3a7ca5]] as const) g.box(x, y, z, 0.52, 0.44, 0.5, c).box(x, y, z, 0.12, 0.47, 0.56, CREAM);
  },
  giftpile: (g) => {
    for (const [x, y, z, s, c, d] of [[-0.55, 0, 0.3, 0.9, RED, GOLD], [0.5, 0, 0.35, 0.8, 0x3a7ca5, CREAM], [0.1, 0, -0.5, 0.95, GREEN, RED], [-0.15, 0.85, 0.05, 0.7, GOLD, RED], [0.75, 0, -0.45, 0.5, 0xf2a7b8, CREAM]] as const) {
      g.box(x, y, z, s, s * 0.85, s, c).box(x, y, z, s * 0.18, s * 0.85 + 0.025, s + 0.05, d).box(x, y, z, s + 0.05, s * 0.85 + 0.025, s * 0.18, d).box(x, y + s * 0.86, z, s * 0.4, s * 0.14, s * 0.16, d);
    }
  },
  gift: (g) => void g.box(0, 0, 0, 0.72, 0.6, 0.72, WHITE, T).box(0, 0, 0, 0.14, 0.625, 0.77, GOLD).box(0, 0, 0, 0.77, 0.625, 0.14, GOLD).box(0, 0.6, 0, 0.36, 0.16, 0.14, GOLD).box(0, 0.6, 0, 0.14, 0.16, 0.36, GOLD),
  candycane: (g) => {
    for (let k = 0; k < 8; k++) g.box(-0.25, k * 0.33, 0, 0.2, 0.33, 0.2, k % 2 ? RED : SNOW);
    g.box(-0.2, 2.64, 0, 0.2, 0.24, 0.2, SNOW).box(0.05, 2.78, 0, 0.3, 0.2, 0.2, RED).box(0.29, 2.64, 0, 0.18, 0.22, 0.2, SNOW).box(0.32, 2.36, 0, 0.2, 0.28, 0.2, RED);
    // A lantern hangs from it.
    g.box(0.32, 1.95, 0, 0.26, 0.34, 0.26, 0xffd98a, 0, ALWAYS).box(0.32, 2.29, 0, 0.32, 0.08, 0.32, GREEN);
  },
  reindeer: (g) => {
    for (const x of [-0.18, 0.18]) for (const z of [-0.55, 0.45]) g.box(x, 0, z, 0.12, 0.74, 0.12, 0x5d3f2c);
    g.box(0, 0.7, -0.05, 0.52, 0.54, 1.4, WHITE, T, 0, 0.9).box(0, 1.0, 0.72, 0.28, 0.55, 0.3, CREAM).box(0, 1.35, 0.92, 0.35, 0.3, 0.5, WHITE, T).box(0, 1.38, 1.2, 0.14, 0.14, 0.1, RED, 0, ALWAYS);
    for (const s of [-1, 1]) g.box(s * 0.2, 1.62, 0.78, 0.06, 0.55, 0.06, WOOD).box(s * 0.32, 1.95, 0.84, 0.3, 0.06, 0.06, WOOD).box(s * 0.3, 1.78, 0.68, 0.06, 0.06, 0.3, WOOD);
    g.box(0, 0.98, 0.5, 0.56, 0.12, 0.14, RED).box(0, 1.05, -0.78, 0.16, 0.2, 0.12, CREAM);
  },
  cocoastand: (g) => {
    g.box(0, 0, -0.1, 2.8, 1, 1.7, WHITE, T).box(0, 1, 0.75, 2.9, 0.1, 0.5, WOOD).box(0, 1, -0.85, 2.8, 1.3, 0.12, WHITE, T).box(0, 1.55, -0.76, 1.8, 0.5, 0.05, LIGHT, 0, LAMP);
    for (const x of [-1.32, 1.32]) for (const z of [-0.8, 0.65]) g.box(x, 1, z, 0.12, 1.35, 0.12, BEAM);
    g.roof(0, 2.3, -0.05, 3.2, 0.9, 2.4, SNOW, 0, RED, 0);
    // A mug with a cloud of cream.
    g.cyl(0, 3.0, 0, 0.42, 0.5, 0.75, 9, RED).ball(0, 3.8, 0, 0.5, 0.26, 0.5, SNOW).box(0.6, 3.2, 0, 0.14, 0.4, 0.12, RED);
    for (const x of [-0.8, -0.3, 0.3]) g.cyl(x, 1.1, 0.75, 0.1, 0.12, 0.2, 6, x < -0.5 ? GREEN : RED);
    lights(g, -1.5, 1.5, 2.3, 1.2, 9);
  },
  nutcracker: (g) => {
    g.box(0, 0, 0, 1, 0.24, 0.8, GREEN);
    for (const s of [-1, 1]) g.box(s * 0.17, 0.24, 0, 0.26, 0.42, 0.32, DARK).box(s * 0.17, 0.66, 0, 0.24, 0.6, 0.28, CREAM).box(s * 0.46, 1.3, 0, 0.18, 0.86, 0.24, RED).box(s * 0.46, 2.1, 0, 0.3, 0.16, 0.32, GOLD);
    g.box(0, 1.24, 0, 0.72, 0.98, 0.44, RED).box(0, 1.3, 0.23, 0.14, 0.86, 0.03, GOLD).box(0, 1.2, 0, 0.76, 0.12, 0.48, DARK);
    g.box(0, 2.22, 0, 0.5, 0.52, 0.44, 0xf0c9a4).box(0, 2.26, 0.2, 0.36, 0.2, 0.1, CREAM).box(0, 2.46, 0.24, 0.1, 0.12, 0.08, 0xe49a80).box(0, 2.74, 0, 0.6, 0.66, 0.5, DARK).box(0, 2.74, 0.04, 0.66, 0.1, 0.66, GOLD).box(0, 3.1, 0.27, 0.2, 0.2, 0.04, GOLD);
    g.box(0.6, 0.5, 0.2, 0.06, 1.6, 0.06, STEEL);
  },
};
