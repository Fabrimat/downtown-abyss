/**
 * Messina: the cathedral with its bell tower, the fountain of Orion, the church of the Catalans and the houses along
 * the harbour. Farther out: the Madonna at the mouth of the harbour, the lighthouse, both churches on the hill, the
 * fountain of Neptune, theatre, stations and forts. The cathedral comes in parts, because nothing could swallow it whole. The recipe in
 * tools/cities/messina.json puts them together. All of them look along z.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<
  ArchKey,
  | 'duomofront' | 'duomonave' | 'duomoaisle' | 'duomotransept' | 'duomoapse' | 'duomotower' | 'orion'
  | 'catalani' | 'palazzo' | 'palazzata' | 'zanca' | 'zancafront' | 'harbourtower'
  | 'lettera' | 'fortwall' | 'cristore' | 'matagrifone' | 'montaltofront' | 'montaltobody' | 'nettuno'
  | 'sanraineri' | 'teatrofront' | 'travertine' | 'galleriafront' | 'masotto'
>;

const WHITE = 0xffffff;
const STONE = 0xf2e4c8;
const PALE = 0xfaf2e0;
const ROSE = 0xdba896;
const SMOKE = 0x9a938c;
const OCHRE = 0xd9b07c;
const TILE = 0xc06a48;
const MARBLE = 0xfbf7ee;
const VEIN = 0xe4dccb;
const DARK = 0x3a3638;
const LEAD = 0x5b6470;
const BRONZE = 0x4c6b5c;
const GOLD = 0xe8ab35;
const NIGHT = 0x2c3f66;
const GLASS = 0x46596a;
const WATER = 0x7fc4d6;
/** Glow kinds, as in geometry.ts, which imports this file. */
const WINDOWS = 1;
const LAMP = 3;
const SHOP = 5;
const T = 1;

type Outline = readonly (readonly [x: number, y: number])[];

/** An outline, counter-clockwise as seen from the front, between two depths. */
export function prism(g: Geo, pts: Outline, z0: number, z1: number, hex: number): void {
  const at = (k: number, z: number): number[] => [...pts[k % pts.length]!, z];
  for (let k = 1; k + 1 < pts.length; k++) g.tri3(at(0, z1), at(k, z1), at(k + 1, z1), hex, 0).tri3(at(0, z0), at(k + 1, z0), at(k, z0), hex, 0);
  for (let k = 0; k < pts.length; k++) g.quad(at(k, z1), at(k, z0), at(k + 1, z0), at(k + 1, z1), hex);
}

/** An opening with a round top in a wall that looks along z, or along x if `side` is given. */
export function arch(g: Geo, x: number, y: number, z: number, w: number, h: number, hex: number, side = false, deep = 0.16, glow = 0): void {
  g.box(x, y, z, side ? deep : w, h, side ? w : deep, hex, 0, glow).roll(x, y + h, z, w / 2, glow ? deep - 0.05 : deep, 10, hex, 0, side);
}

/** Somebody who stands, `h` metres high. */
export function figure(g: Geo, x: number, y: number, z: number, h: number, hex: number): void {
  g.box(x, y, z, h * 0.26, h * 0.8, h * 0.2, hex, 0, 0, 0.75).ball(x, y + h * 0.9, z, h * 0.1, h * 0.11, h * 0.1, hex);
}

/** Strokes of the letters that are needed, on a field that is 2 wide and 4 high. */
const LETTERS: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  M: [[0, 0, 0, 4], [0, 4, 1, 2], [1, 2, 2, 4], [2, 4, 2, 0]],
  V: [[0, 4, 1, 0], [1, 0, 2, 4]],
  N: [[0, 0, 0, 4], [0, 4, 2, 0], [2, 0, 2, 4]],
  I: [[1, 0, 1, 4]],
  C: [[2, 4, 0, 4], [0, 4, 0, 0], [0, 0, 2, 0]],
  P: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 2], [2, 2, 0, 2]],
  O: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 0], [2, 0, 0, 0]],
};

/** A word on a wall that looks along z, with its middle at x = 0. */
function inscription(g: Geo, word: string, y: number, z: number, h: number, hex: number): void {
  const f = h / 4;
  [...word].forEach((c, k) => {
    const x = (k - (word.length - 1) / 2) * h * 0.86 - f;
    for (const [x0, y0, x1, y1] of LETTERS[c] ?? []) {
      const d = Math.hypot(x1 - x0, y1 - y0);
      const [nx, ny] = [((y1 - y0) / d) * 0.28, (-(x1 - x0) / d) * 0.28];
      const at = (px: number, py: number): number[] => [x + px * f, y + py * f, z];
      g.quad(at(x0 + nx, y0 + ny), at(x1 + nx, y1 + ny), at(x1 - nx, y1 - ny), at(x0 - nx, y0 - ny), hex);
    }
  });
}

export const MESSINA: Record<Key, (g: Geo) => void> = {
  // A high gable between two low ones. Stripes below, three windows and a rose above.
  duomofront: (g) => {
    prism(g, [[-17.85, 0], [17.85, 0], [17.85, 14.6], [8.3, 20], [-8.3, 20], [-17.85, 14.6]], -2.2, 1.8, STONE);
    prism(g, [[-8.4, 14], [8.4, 14], [8.4, 26.6], [0, 30.6], [-8.4, 26.6]], -2.2, 2, STONE);
    g.box(0, 0, 0, 35.9, 0.7, 4.3, VEIN);
    for (let k = 0; k < 6; k++) g.box(0, 1.3 + k * 1.6, 1.82, 35.8, 0.8, 0.12, ROSE).box(0, 2.1 + k * 1.6, 1.82, 35.8, 0.24, 0.16, SMOKE);
    g.box(0, 11.1, 1.8, 35.9, 0.4, 0.5, PALE);
    // Along the slopes.
    for (const s of [-1, 1]) {
      const roof: [number, number][] = [[s * 18, 14.4], [s * 18, 14.64], [s * 8.3, 20.12], [s * 8.3, 19.88]];
      prism(g, s > 0 ? roof : roof.reverse(), -2.3, 2.3, TILE);
      for (let k = 0; k < 5; k++) g.box(s * (0.95 + k * 1.75), 29.9 - k * 0.83, -0.1, 0.95, 1.9, 1, STONE);
      g.limb(s * 8.6, 26.2, 2.1, 0, 30.3, 2.1, 0.3, PALE, 0.3).limb(s * 17.9, 14.12, 1.9, s * 8.4, 19.49, 1.9, 0.3, PALE, 0.3);
      arch(g, s * 4.6, 18.6, 2.05, 1.7, 3.2, PALE);
      arch(g, s * 4.6, 18.8, 2.12, 1.1, 2.9, GLASS, false, 0.16, LAMP);
      arch(g, s * 12.4, 13, 1.85, 1, 1.8, GLASS, false, 0.16, LAMP);
      // The doors at the sides.
      arch(g, s * 12.2, 0, 1.95, 5.4, 4.4, ROSE, false, 0.6);
      arch(g, s * 12.2, 0, 2.05, 4.3, 4.3, PALE, false, 0.6);
      arch(g, s * 12.2, 0, 2.15, 3.1, 4.1, SMOKE, false, 0.6);
      g.box(s * 12.2, 0, 2.3, 2.1, 4.1, 0.5, DARK).ball(s * 12.2, 5, 2.4, 0.7, 0.7, 0.2, MARBLE);
    }
    arch(g, 0, 18.8, 2.05, 2.4, 4.3, PALE);
    arch(g, 0, 19, 2.12, 1.7, 4, GLASS, false, 0.16, LAMP);
    g.roll(0, 27.1, 2.05, 1.35, 0.2, 14, PALE).roll(0, 27.1, 2.12, 0.95, 0.2, 14, GLASS);
    for (let k = 0; k < 3; k++) g.box(0, 27.02, 2.2, k === 0 ? 1.8 : 0.14, 0.14, 0.1, PALE);
    // The one in the middle reaches up to the windows, all of it marble.
    prism(g, [[-3.7, 0], [3.7, 0], [3.7, 9.4], [0, 18.2], [-3.7, 9.4]], 1.8, 2.4, MARBLE);
    arch(g, 0, 0, 2.4, 5, 6.6, VEIN, false, 0.3);
    arch(g, 0, 0, 2.5, 3.9, 6.5, ROSE, false, 0.3);
    g.box(0, 0, 2.62, 2.9, 5.9, 0.2, BRONZE).ball(0, 7.2, 2.6, 0.8, 0.9, 0.25, GOLD).ball(0, 12.2, 2.45, 0.9, 1.1, 0.25, VEIN);
    for (const s of [-1, 1]) {
      g.box(s * 3.9, 0, 2.3, 0.9, 11.6, 0.9, MARBLE).box(s * 3.9, 11.6, 2.3, 0.9, 3, 0.9, MARBLE, 0, 0, 0.05);
      figure(g, s * 3.9, 7.6, 2.75, 1.7, VEIN);
    }
    // The cross of the patriarch has two bars.
    g.box(0, 31, 0, 0.26, 4, 0.26, LEAD).box(0, 33.6, 0, 2, 0.26, 0.26, LEAD).box(0, 32.5, 0, 1.3, 0.26, 0.26, LEAD);
  },
  // Its walls are only seen above the roofs of the aisles.
  duomonave: (g) => {
    g.box(0, 0, 0, 16.4, 25.4, 11.62, OCHRE).box(0, 25.4, 0, 16.7, 0.5, 11.62, STONE).roofz(0, 25.9, 0, 15.4, 1.5, 11.62, TILE);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 5; k++) g.box(s * 8, 25.9, -4.65 + k * 2.32, 0.7, 1.2, 1.2, STONE);
      for (const z of [-2.9, 2.9]) {
        arch(g, s * 8.2, 20.7, z, 1.8, 1.9, PALE, true, 0.2);
        arch(g, s * 8.27, 20.8, z, 1.2, 1.8, GLASS, true, 0.2, LAMP);
      }
      g.box(s * 8.25, 20, 5.55, 0.2, 5.4, 0.4, STONE);
    }
  },
  // Its outer wall is at +x. The one on the other side stands the other way round.
  duomoaisle: (g) => {
    prism(g, [[-4.7, 0], [4.5, 0], [4.5, 13.6], [-4.7, 18.8]], -5.81, 5.81, OCHRE);
    prism(g, [[-4.75, 18.8], [4.8, 13.4], [4.8, 13.8], [-4.75, 19.2]], -5.85, 5.85, TILE);
    g.box(4.45, 12.7, 0, 0.6, 0.7, 11.5, STONE).box(4.5, 0, 0, 0.3, 1, 11.5, STONE).box(4.5, 0, 5.42, 0.4, 12.7, 0.6, STONE);
    for (const z of [-2.9, 2.9]) {
      arch(g, 4.5, 6.6, z, 2.1, 2.7, PALE, true, 0.2);
      arch(g, 4.55, 6.7, z, 1.4, 2.6, GLASS, true, 0.2, LAMP);
    }
  },
  // Half of it: the gable is at +x.
  duomotransept: (g) => {
    g.box(0, 0, 0, 21.6, 22.6, 19.8, OCHRE).box(0, 0, 0, 21.7, 1.2, 20, STONE).box(0, 22.6, 0, 21.7, 0.6, 20, STONE).roof(0, 23.2, 0, 21.7, 5, 20, TILE, 0, OCHRE);
    for (const z of [-5.5, 0, 5.5]) {
      arch(g, 10.8, 9, z, 2.4, 6, PALE, true, 0.2);
      arch(g, 10.87, 9.2, z, 1.6, 5.8, GLASS, true, 0.2, LAMP);
    }
    g.roll(10.8, 20, 0, 1.4, 0.24, 14, GLASS, 0, true);
    for (const s of [-1, 1]) {
      for (const x of [-5.4, 5.4]) {
        arch(g, x, 11, s * 9.9, 3, 5, PALE, false, 0.2);
        arch(g, x, 11.2, s * 9.97, 2.2, 4.8, GLASS, false, 0.2, LAMP);
      }
      g.box(10.4, 0, s * 9.6, 1, 22.6, 1, STONE);
    }
  },
  duomoapse: (g) => {
    g.cyl(0, 0, 0, 8.6, 8.4, 15, 16, OCHRE, 0, 0, false).cyl(0, 0, 0, 8.7, 8.7, 1.2, 16, STONE).cyl(0, 15, 0, 8.7, 8.7, 0.7, 16, STONE).cyl(0, 15.7, 0, 8.6, 0.3, 3.8, 16, TILE);
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI;
      g.box(Math.cos(a) * 8.35, 6, Math.sin(a) * 8.35, 0.9 + Math.abs(Math.cos(a)) * 0.3, 5.6, 0.9 + Math.abs(Math.sin(a)) * 0.3, k % 2 ? GLASS : STONE);
    }
  },
  /**
   * Six floors of a machine that plays at noon: a lion that roars, a cock that crows, and the two women who strike
   * the hours. On the side of the church are the calendar and the planets.
   */
  duomotower: (g) => {
    g.box(0, 0, 0, 10.8, 16, 10.8, STONE, 0, 0, 0.94).box(0, 0, 0, 11.1, 0.9, 11.1, VEIN).box(0, 16, 0, 10.4, 0.6, 10.4, SMOKE).box(0, 16.6, 0, 9.9, 23.6, 9.9, PALE, 0, 0, 0.97);
    for (const y of [25.2, 33.2]) g.box(0, y, 0, 10.2, 0.5, 10.2, STONE);
    // Where the upper part stands out, with small arches below.
    g.box(0, 39.4, 0, 10.2, 0.5, 10.2, STONE).box(0, 41.4, 0, 11.2, 1.6, 11.2, PALE);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const u = -4.5 + k * 1.5;
        g.box(u, 40, s * 5.1, 0.55, 1.4, 0.9, STONE).box(s * 5.1, 40, u, 0.9, 1.4, 0.55, STONE);
        if (k < 6) g.box(u + 0.75, 43, s * 5.35, 0.85, 0.9, 0.4, PALE).box(s * 5.35, 43, u + 0.75, 0.4, 0.9, 0.85, PALE);
      }
      // Windows for the bells, on all sides.
      for (const u of [-1.6, 1.6]) {
        arch(g, u, 34.8, s * 4.85, 2.1, 2.3, DARK, false, 0.2);
        arch(g, s * 4.85, 34.8, u, 2.1, 2.3, DARK, true, 0.2);
        arch(g, u, 27.2, -4.95, 1.7, 2.4, DARK, false, 0.2);
        arch(g, s * 4.95, 27.2, u, 1.7, 2.4, DARK, true, 0.2);
        g.cyl(u, 35.4, s * 4.75, 0.72, 0.35, 1.3, 8, BRONZE).cyl(s * 4.75, 35.4, u, 0.72, 0.35, 1.3, 8, BRONZE);
      }
    }
    // The room of the clock, four turrets and the spire.
    g.box(0, 43, 0, 6.6, 5.4, 6.6, STONE).box(0, 48.4, 0, 6.9, 0.4, 6.9, PALE).box(0, 48.8, 0, 6, 9.4, 6, STONE, 0, 0, 0.04);
    for (const x of [-3.3, 3.3]) for (const z of [-3.3, 3.3]) g.cyl(x, 43, z, 1.05, 1.05, 5.8, 8, STONE, 0, 0, false).cyl(x, 48.6, z, 1.25, 1.25, 0.4, 8, PALE).cyl(x, 49, z, 1.1, 0.06, 4.8, 8, STONE).box(x, 53.6, z, 0.08, 1.2, 0.08, LEAD);
    g.ball(0, 58.3, 0, 0.35, 0.35, 0.35, BRONZE).box(0, 58.4, 0, 0.12, 2.4, 0.12, LEAD).box(0.55, 59.9, 0, 1, 0.6, 0.06, BRONZE);
    for (const s of [-1, 1]) {
      g.roll(0, 46.1, s * 3.34, 1.45, 0.2, 16, VEIN).roll(0, 46.1, s * 3.4, 1.2, 0.2, 16, WHITE).box(0, 46.1, s * 3.52, 0.14, 0.95, 0.06, DARK).box(0.32, 46.05, s * 3.52, 0.7, 0.14, 0.06, DARK);
      g.roll(s * 3.34, 46.1, 0, 1.45, 0.2, 16, VEIN, 0, true).roll(s * 3.4, 46.1, 0, 1.2, 0.2, 16, WHITE, 0, true).box(s * 3.52, 46.1, 0, 0.06, 0.95, 0.14, DARK).box(s * 3.52, 46.05, 0.32, 0.06, 0.14, 0.7, DARK);
    }
    // The stages, from below: the days of the week, the ages of man, the church of Montalto, two scenes, the letter.
    for (const [y, w, h] of [[8.2, 3.8, 1.9], [11, 3.8, 3.2], [18.2, 3.9, 2.2]] as const) {
      const z = y < 16 ? 5.42 - y * 0.02 : 5;
      g.box(0, y - 0.35, z, w + 0.8, h + 0.7, 0.3, MARBLE).box(0, y, z + 0.1, w, h, 0.2, DARK, 0, 0);
      for (const x of [-1, 0, 1]) figure(g, x * 1.1, y, z + 0.3, h * 0.72, x === 0 ? GOLD : MARBLE);
    }
    for (const [y, h] of [[21.4, 3.2], [26.3, 2.8]] as const) {
      g.box(0, y, 5, 4.4, h, 0.3, DARK).box(0, y - 0.9, 5.5, 5, 1.2, 1.5, MARBLE).box(0, y + h, 5.35, 5, 0.45, 1.2, MARBLE);
      for (const x of [-1.5, -0.5, 0.5, 1.5]) figure(g, x, y + 0.3, 5.5, h * 0.62, GOLD);
      for (const x of [-2.3, 2.3]) g.box(x, y, 5.5, 0.3, h, 0.4, MARBLE);
    }
    prism(g, [[-2.6, 29.6], [2.6, 29.6], [0, 31.6]], 4.9, 5.7, MARBLE);
    for (const s of [-1, 1]) {
      arch(g, s * 1.3, 30, 4.95, 1.6, 1.7, DARK, false, 0.2);
      g.cyl(s * 1.3, 30.3, 4.95, 0.62, 0.3, 1.1, 8, BRONZE);
      // Dina and Clarenza strike the bells.
      g.box(s * 3.7, 26.9, 5.4, 1.5, 0.7, 1.4, MARBLE, 0, 0, 1.15).limb(s * 3.7, 29.6, 5.5, s * 2.5, 30.3, 5.5, 0.16, GOLD, 0.12);
      figure(g, s * 3.7, 27.6, 5.5, 2.7, GOLD);
    }
    // The cock between them, and the lion with its flag at the top.
    g.ball(0, 32.2, 5.4, 0.4, 0.55, 0.7, GOLD).ball(0, 32.8, 5.8, 0.24, 0.32, 0.24, GOLD);
    g.box(0, 34, 5.5, 3.6, 0.7, 1.5, MARBLE).ball(0.1, 36, 5.6, 0.75, 1.2, 0.65, GOLD).ball(-0.3, 37.3, 5.8, 0.72, 0.75, 0.65, GOLD).limb(-0.4, 36.4, 5.9, -1.5, 37.1, 6, 0.2, GOLD, 0.14).limb(0.5, 35.2, 5.6, 1.3, 34.7, 5.7, 0.26, GOLD, 0.2).limb(-0.3, 35.2, 5.6, -0.6, 34.7, 5.7, 0.26, GOLD, 0.2);
    g.limb(0.7, 35.6, 5.4, 1.7, 37, 5.4, 0.12, GOLD, 0.08);
    // Towards the church: the calendar below, the planets above.
    for (const [x, y, r] of [[5.2, 9.6, 1.9], [4.95, 20.8, 2.6]] as const) {
      g.roll(x, y, 0, r, 0.3, 20, GOLD, 0, true).roll(x + 0.08, y, 0, r * 0.86, 0.3, 20, NIGHT, 0, true).roll(x + 0.14, y, 0, r * 0.36, 0.3, 12, GOLD, 0, true);
      for (let k = 0; k < 8; k++) g.ball(x + 0.24, y + Math.sin(k * 0.785) * r * 0.64, Math.cos(k * 0.785) * r * 0.64, 0.08, 0.16, 0.16, GOLD);
    }
    arch(g, 5.3, 0, 0, 1.6, 2.6, DARK, true, 0.3);
  },
  // Three steps, a basin with twelve corners and four rivers lying on its edge, two bowls, and the hunter with his dog.
  orion: (g) => {
    g.cyl(0, 0, 0, 6.5, 6.5, 0.34, 12, VEIN).cyl(0, 0.34, 0, 6.05, 6.05, 0.34, 12, MARBLE).cyl(0, 0.68, 0, 5.6, 5.6, 0.34, 12, VEIN);
    g.cyl(0, 1.02, 0, 4.5, 4.9, 0.4, 12, MARBLE, 0, 0, false).cyl(0, 1.42, 0, 4.6, 4.6, 1.2, 12, VEIN, 0, 0, false).cyl(0, 2.62, 0, 4.95, 4.95, 0.3, 12, MARBLE).cyl(0, 2.9, 0, 4.4, 4.4, 0.06, 12, WATER);
    for (let k = 0; k < 12; k++) {
      const a = ((k + 0.5) / 12) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      if (k % 3 !== 1) g.ball(c * 4.42, 2.02, s * 4.42, 0.3 + 0.5 * Math.abs(s), 0.4, 0.3 + 0.5 * Math.abs(c), MARBLE);
      // Monsters of dark stone that spit into small basins on the steps.
      else g.ball(c * 5.35, 1.45, s * 5.35, 0.42, 0.5, 0.42, SMOKE);
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.79;
      const at = (along: number, out: number): [number, number] => [Math.cos(a) * out - Math.sin(a) * along, Math.sin(a) * out + Math.cos(a) * along];
      const p = (u: number, y: number, o = 4.5): [number, number, number] => { const [x, z] = at(u, o); return [x, y, z]; };
      // The Nile, the Ebro, the Tiber, and the Camaro from round the corner.
      g.ball(...p(0.75, 3.55), 0.5, 0.62, 0.5, MARBLE).ball(...p(0.95, 4.35), 0.28, 0.33, 0.28, MARBLE).ball(...p(0.2, 3.2), 0.55, 0.36, 0.5, MARBLE);
      g.limb(...p(0, 3.2), ...p(-0.8, 3.75), 0.24, MARBLE, 0.18).limb(...p(-0.8, 3.75), ...p(-1.35, 3.05), 0.18, MARBLE, 0.12).limb(...p(0, 3.15, 4.3), ...p(-1.6, 3.1, 4.2), 0.24, MARBLE, 0.14);
      g.limb(...p(0.9, 3.8), ...p(1.55, 3.15), 0.16, MARBLE, 0.12).ball(...p(1.6, 3.15), 0.32, 0.26, 0.32, VEIN);
    }
    // Tritons carry the first bowl, nymphs the second, and children the hunter.
    const ring = (y: number, h: number, r: number, n: number, turn: number): void => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + turn;
        const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
        g.box(x, y, z, h * 0.26, h * 0.72, h * 0.26, MARBLE, 0, 0, 0.8).ball(x, y + h * 0.78, z, h * 0.11, h * 0.12, h * 0.11, MARBLE);
      }
    };
    g.cyl(0, 2.9, 0, 0.9, 0.55, 2.5, 8, VEIN);
    ring(2.9, 2.4, 0.72, 4, 0);
    g.cyl(0, 5.2, 0, 0.8, 2.3, 0.55, 14, MARBLE, 0, 0, false).cyl(0, 5.75, 0, 2.4, 2.4, 0.2, 14, VEIN).cyl(0, 5.92, 0, 2.1, 2.1, 0.06, 14, WATER);
    g.cyl(0, 5.9, 0, 0.5, 0.34, 1.9, 8, VEIN);
    ring(5.95, 1.8, 0.5, 4, 0.79);
    g.cyl(0, 7.6, 0, 0.5, 1.4, 0.4, 14, MARBLE, 0, 0, false).cyl(0, 8, 0, 1.48, 1.48, 0.15, 14, VEIN).cyl(0, 8.12, 0, 1.28, 1.28, 0.05, 14, WATER);
    ring(8.1, 1.2, 0.28, 4, 0);
    g.cyl(0, 8.1, 0, 0.26, 0.4, 1.15, 8, MARBLE);
    g.box(-0.14, 9.25, 0, 0.2, 0.95, 0.24, MARBLE).box(0.16, 9.25, 0.05, 0.2, 0.95, 0.24, MARBLE).box(0, 10.15, 0, 0.52, 0.8, 0.34, MARBLE, 0, 0, 1.15).ball(0, 11.15, 0, 0.17, 0.21, 0.17, MARBLE);
    g.limb(0.25, 10.8, 0, 0.75, 11.6, 0.05, 0.1, MARBLE, 0.07).limb(-0.25, 10.8, 0, -0.5, 10.1, 0.15, 0.1, MARBLE, 0.07).ball(-0.42, 9.5, 0.1, 0.16, 0.26, 0.22, MARBLE);
  },
  // Small and very old: a drum with a low dome over the middle, and rows of blind arches.
  catalani: (g) => {
    g.box(0, 0, 0, 17.4, 7.4, 23, STONE).box(0, 0, 0, 17.6, 0.7, 23.2, SMOKE).box(0, 7.4, 0, 17.6, 0.3, 23.2, PALE).box(0, 7.7, 0, 17.4, 1.6, 23, TILE, 0, 0, 0.45, 1);
    g.box(0, 0, 0.6, 7.6, 11, 22.2, STONE).roofz(0, 11, 0.6, 8, 2.2, 22.4, TILE).box(0, 0, -6, 16.8, 10.4, 7, STONE).roof(0, 10.4, -6, 17, 2, 7.4, TILE, 0, STONE);
    for (let k = 0; k < 5; k++) g.box(0, 1.6 + k * 1.2, 0, 17.5, 0.35, 23.1, k % 2 ? ROSE : SMOKE);
    g.cyl(0, 11, -6, 3.5, 3.5, 5.4, 14, STONE, 0, 0, false).cyl(0, 16.4, -6, 3.75, 3.75, 0.4, 14, PALE).cyl(0, 16.8, -6, 3.6, 2.4, 1.2, 14, TILE, 0, 0, false).cyl(0, 18, -6, 2.4, 0.2, 0.8, 14, TILE);
    for (let k = 0; k < 14; k++) g.box(Math.cos((k + 0.5) * 0.4488) * 3.42, 12.2, Math.sin((k + 0.5) * 0.4488) * 3.42 - 6, 0.55, 3, 0.55, k % 2 ? DARK : PALE);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        arch(g, s * 8.72, 2.4, -9.2 + k * 3.7, 2.4, 2.4, PALE, true, 0.2);
        arch(g, s * 8.78, 2.8, -9.2 + k * 3.7, 0.9, 1.9, DARK, true, 0.2);
      }
      arch(g, s * 6, 0, 11.6, 2.4, 3, PALE, false, 0.3);
      arch(g, s * 6, 0, 11.7, 1.6, 2.9, DARK, false, 0.3);
    }
    arch(g, 0, 0, 11.75, 3.8, 4, PALE, false, 0.3);
    arch(g, 0, 0, 11.85, 2.6, 3.9, DARK, false, 0.3);
    arch(g, 0, 7.4, 11.72, 1.2, 1.8, GLASS, false, 0.2, LAMP);
  },
  // What the city was built up again with after 1908: plaster, a cornice and a flat roof.
  palazzo: (g) => {
    g.box(0, 0, 0, 11.7, 3.6, 9.7, 0xd9ccb4, 0, SHOP).box(0, 3.6, 0, 11.7, 10.6, 9.7, WHITE, T, WINDOWS).box(0, 3.45, 0, 11.9, 0.3, 9.9, PALE).box(0, 14.1, 0, 12, 0.5, 10, PALE).box(0, 14.6, 0, 11.3, 0.5, 9.3, 0xc9bfae);
    g.box(3.4, 15.1, -1.8, 2.6, 1.3, 2.2, WHITE, T).box(3.4, 16.4, -1.8, 2.8, 0.2, 2.4, TILE);
    // One long balcony, and a line under the next floor.
    g.box(0, 6.5, 4.9, 6.4, 0.9, 0.2, MARBLE).box(0, 10.4, 4.87, 11.6, 0.2, 0.1, PALE);
  },
  // One long front of eleven blocks: high openings below, then rows of square windows. No gap to the next piece.
  palazzata: (g) => {
    g.box(0, 0, 0, 12, 19, 9.8, WHITE, T).box(0, 0, 0, 11.94, 0.7, 9.9, SMOKE);
    g.box(0, 5, 0, 11.94, 0.45, 10, MARBLE).box(0, 19, 0, 12, 0.5, 10, MARBLE).box(0, 19.5, 0, 11.6, 0.4, 9, 0xb9b0a0);
    for (const s of [-1, 1]) {
      for (const x of [-4, 0, 4]) {
        g.box(x, 0.7, s * 4.9, 2.4, 3.7, 0.14, DARK, 0, LAMP);
        for (const y of [6.7, 10.2, 13.7]) g.box(x, y - 0.2, s * 4.9, 2.1, 2.5, 0.12, MARBLE).box(x, y, s * 4.94, 1.6, 2.1, 0.12, GLASS, 0, LAMP);
        g.box(x, 17, s * 4.92, 1.5, 0.9, 0.12, GLASS, 0, LAMP);
      }
      for (const z of [-2.4, 2.4]) for (const y of [6.7, 10.2, 13.7]) g.box(s * 5.99, y, z, 0.1, 2.1, 1.6, GLASS, 0, LAMP);
    }
  },
  // Two high floors between pilasters, with marble tablets, under a flat roof.
  zanca: (g) => {
    g.box(0, 0, 0, 12, 16.6, 9.7, WHITE, T).box(0, 0, 0, 11.94, 1.4, 9.9, SMOKE).box(0, 8, 0, 12, 0.35, 9.86, WHITE, T);
    g.box(0, 14.4, 0, 11.94, 0.3, 9.9, MARBLE).box(0, 16.6, 0, 12, 0.6, 10, WHITE, T).box(0, 17.2, 0, 11.4, 1, 9.2, WHITE, T, 0, 0.98);
    for (const s of [-1, 1]) {
      for (const x of [-5.6, -1.9, 1.9, 5.6]) g.box(x, 1.4, s * 4.86, 0.7, 13, 0.2, WHITE, T).box(x, 13.2, s * 4.9, 0.9, 1, 0.2, MARBLE);
      for (const x of [-3.75, 3.75]) for (const y of [2.4, 9]) g.box(x, y, s * 4.88, 1.7, 4, 0.12, DARK, 0, LAMP).box(x, y + 4.1, s * 4.88, 2, 0.3, 0.2, MARBLE);
      for (const y of [2.6, 9.2]) g.box(0, y, s * 4.88, 1.8, 3.8, 0.12, MARBLE);
      for (const z of [-2.4, 2.4]) for (const y of [2.4, 9]) g.box(s * 5.99, y, z, 0.1, 4, 1.7, DARK, 0, LAMP);
    }
  },
  // Six pillars over both floors, the word above them, and a gable with figures.
  zancafront: (g) => {
    const o = 0xe8c690;
    g.box(0, 0, -1.2, 25, 17, 9.6, o).box(0, 0, 0.6, 26, 0.5, 11.2, SMOKE).box(0, 0.5, 0.4, 25.4, 0.5, 10.6, SMOKE);
    g.box(0, 1, 3.62, 22, 7, 0.1, DARK).box(0, 9.4, 3.62, 22, 4.6, 0.1, DARK).box(0, 8, 4.1, 23, 1.4, 0.9, o);
    for (let k = 0; k < 6; k++) {
      const x = (k - 2.5) * 4.4;
      g.box(x, 1, 4.8, 1.9, 2.2, 1.9, PALE).box(x, 3.2, 4.8, 1.4, 11, 1.4, o).box(x, 13.4, 4.8, 1.8, 1.2, 1.8, MARBLE);
      if (k < 5) {
        for (const y of [1.2, 9.6]) g.box(x + 2.2, y, 3.7, 1.7, y < 5 ? 5.6 : 3.8, 0.12, GLASS, 0, LAMP);
        for (let j = -2; j <= 2; j++) g.box(x + 2.2 + j * 0.5, 9.4, 4.7, 0.16, 0.8, 0.16, PALE);
        g.box(x + 2.2, 10.2, 4.7, 2.9, 0.14, 0.3, PALE);
      }
    }
    g.box(0, 14.6, 0, 25.6, 2.6, 11.6, o).box(0, 17.2, 0, 26, 0.5, 12.3, MARBLE);
    inscription(g, 'MVNICIPIO', 15.2, 5.86, 1.25, DARK);
    prism(g, [[-12.6, 17.7], [12.6, 17.7], [0, 22.6]], -5.6, 5.2, o);
    // Raised edges of the gable, and who sits in it and on top of it.
    prism(g, [[-13, 17.7], [-11.4, 17.7], [0, 22.1], [0, 22.9]], -6, 6, MARBLE);
    prism(g, [[13, 17.7], [0, 22.9], [0, 22.1], [11.4, 17.7]], -6, 6, MARBLE);
    figure(g, 0, 17.8, 5.4, 3, MARBLE);
    for (const s of [-1, 1]) {
      g.ball(s * 3.4, 18.4, 5.4, 1.5, 0.6, 0.3, MARBLE).ball(s * 2.2, 19, 5.4, 0.4, 0.45, 0.3, MARBLE);
      g.box(s * 12.2, 17.7, 4.8, 1.2, 1.8, 1.2, PALE).ball(s * 12.2, 19.9, 4.8, 0.55, 0.6, 0.55, MARBLE);
    }
    g.box(0, 22.7, 5, 1.2, 1.1, 1.2, PALE).ball(0, 24.2, 5, 0.6, 0.75, 0.6, MARBLE);
    for (const [x, hex] of [[-4.4, 0x2f4f9a], [0, 0x3f8f5a], [4.4, 0xd9483b]] as const) g.box(x, 10.4, 6, 0.08, 2.8, 0.08, SMOKE).box(x + 0.5, 11.7, 6, 0.9, 1.4, 0.05, hex);
  },
  // The square tower at the corner of the piazza in front of the town hall.
  harbourtower: (g) => {
    g.box(0, 0, 0, 15.6, 29, 11.6, PALE).box(0, 0, 0, 15.8, 0.8, 11.8, SMOKE).box(0, 29, 0, 16, 0.6, 12, MARBLE).box(0, 29.6, 0, 14.8, 0.4, 10.8, 0xb9b0a0);
    for (const s of [-1, 1]) {
      for (const x of [-3, 0, 3]) g.box(x, 22, s * 5.82, 1.7, 4.6, 0.14, DARK).box(x, 24.2, s * 5.86, 1.6, 0.2, 0.14, PALE);
      for (const z of [-2.4, 2.4]) g.box(s * 7.82, 22, z, 0.14, 4.6, 1.7, DARK);
      g.box(0, 0.8, s * 5.82, 4, 6.4, 0.16, DARK, 0, LAMP).box(0, 7.2, s * 5.86, 5, 0.5, 0.3, MARBLE);
    }
  },
  // The Madonna who blesses whoever sails in: gilded, on half a globe, on a column with eight sides.
  lettera: (g) => {
    g.cyl(0, 0, 0, 5.9, 5.6, 7, 16, STONE, 0, 0, false).cyl(0, 7, 0, 5.9, 5.9, 0.6, 16, PALE).cyl(0, 7.6, 0, 4.4, 3.6, 2.4, 8, PALE);
    g.cyl(0, 10, 0, 2.5, 2, 31, 8, PALE, 0, 0, false);
    for (const y of [11, 25, 39.6]) g.cyl(0, y, 0, 2.75 - (y - 11) * 0.015, 2.75 - (y - 11) * 0.015, 0.5, 8, MARBLE);
    g.cyl(0, 41, 0, 2.2, 2.9, 1, 8, MARBLE).cyl(0, 42, 0, 2.9, 2.9, 0.4, 8, PALE).ball(0, 42.4, 0, 1.9, 1.7, 1.9, BRONZE);
    // Her cloak, the hand that blesses and the one with the letter.
    g.cyl(0, 43.9, 0, 1.15, 0.72, 3.9, 10, GOLD).box(0, 47.4, 0, 1.75, 1.5, 0.95, GOLD, 0, 0, 0.7).ball(0, 49.6, 0, 0.48, 0.58, 0.5, GOLD);
    g.limb(0.75, 48.5, 0, 1.35, 48.2, 0.9, 0.24, GOLD, 0.18).limb(1.35, 48.2, 0.9, 1.25, 49.5, 1.3, 0.18, GOLD, 0.13).limb(-0.75, 48.5, 0, -1, 47.4, 0.9, 0.24, GOLD, 0.18).box(-0.95, 47.1, 1.05, 0.5, 0.75, 0.12, MARBLE);
    g.roll(0, 50, 0, 0.85, 0.08, 14, GOLD);
  },
  // A wall that leans back, with a rounded edge. No windows, only holes to shoot from.
  fortwall: (g) => {
    g.box(0, 0, 0, 12, 7.4, 10, WHITE, T, 0, 0.97).box(0, 0, 0, 12, 1, 10, SMOKE).box(0, 7.4, 0, 11.9, 0.45, 9.95, PALE).box(0, 7.85, 0, 11.7, 1.35, 9.7, WHITE, T).box(0, 9.2, 0, 11.8, 0.2, 9.8, 0xa99c80);
    for (const s of [-1, 1]) for (const x of [-3, 3]) g.box(x, 4, s * 4.86, 0.45, 1.5, 0.16, DARK).box(x, 3.7, s * 4.88, 1.1, 0.25, 0.16, PALE);
  },
  // On the hill: eight sides, a dome with eight ribs, and a lantern on top.
  cristore: (g) => {
    const turn = Math.PI / 8;
    const rib = (r: number, y: number, k: number): [number, number, number] => [Math.cos(k * 2 * turn) * r, y, Math.sin(k * 2 * turn) * r];
    g.cyl(0, 0, 0, 13.6, 13.6, 1.6, 16, SMOKE).cyl(0, 1.6, 0, 12.6, 12.6, 14, 16, PALE, 0, 0, false).cyl(0, 15.6, 0, 13.3, 13.3, 0.8, 16, MARBLE).cyl(0, 16.4, 0, 11.4, 11.4, 5, 16, PALE, 0, 0, false).cyl(0, 21.4, 0, 12, 12, 0.6, 16, MARBLE);
    for (const [y, r, up, h] of [[22, 11.4, 10.5, 3.6], [25.6, 10.5, 8.3, 3.5], [29.1, 8.3, 5, 2.8], [31.9, 5, 2.2, 1.3]] as const) g.cyl(0, y, 0, r, up, h, 16, LEAD, 0, 0, false);
    for (let k = 0; k < 8; k++) {
      g.limb(...rib(11.4, 22, k), ...rib(10.5, 25.6, k), 0.4, MARBLE, 0.4).limb(...rib(10.5, 25.6, k), ...rib(8.3, 29.1, k), 0.4, MARBLE, 0.36).limb(...rib(8.3, 29.1, k), ...rib(5, 31.9, k), 0.36, MARBLE, 0.32).limb(...rib(5, 31.9, k), ...rib(2.2, 33.2, k), 0.32, MARBLE, 0.28);
      const [x, , z] = rib(12.7, 0, k);
      g.box(x, 1.6, z, 1.5, 14, 1.5, MARBLE).ball(x, 17.4, z, 0.6, 1.1, 0.6, MARBLE);
      const [wx, , wz] = rib(11.1, 0, k + 0.5);
      g.ball(wx, 18.9, wz, 1, 1.5, 1, GLASS, 0, LAMP);
    }
    g.cyl(0, 33.2, 0, 2.2, 2, 3.6, 8, PALE, 0, 0, false).cyl(0, 36.8, 0, 2.5, 2.5, 0.4, 8, MARBLE).cyl(0, 37.2, 0, 2.1, 0.3, 2.2, 8, LEAD).box(0, 39.4, 0, 0.24, 2.8, 0.24, GOLD).box(0, 40.9, 0, 1.5, 0.24, 0.24, GOLD);
    // A porch on all four sides, the way in with steps.
    for (const s of [-1, 1]) {
      g.box(0, 0, s * 13, 9, 11, 5, PALE).box(0, 11, s * 13, 9.6, 0.6, 5.4, MARBLE).box(s * 13, 0, 0, 5, 11, 9, PALE).box(s * 13, 11, 0, 5.4, 0.6, 9.6, MARBLE);
      prism(g, [[-4.6, 11.6], [4.6, 11.6], [0, 14.2]], s * 13 - 2.5, s * 13 + 2.5, MARBLE);
      arch(g, 0, 0, s * 15.5, 4, 5.4, DARK, false, 0.2);
      arch(g, s * 15.5, 2.4, 0, 2.4, 4, GLASS, true, 0.2, LAMP);
      for (const x of [-3.4, 3.4]) g.box(x, 0, s * 15.5, 0.9, 11, 0.4, MARBLE).box(s * 15.5, 0, x, 0.4, 11, 0.9, MARBLE);
    }
  },
  // What is left of the castle of Richard the Lionheart. A bell from the guns of the war hangs in it.
  matagrifone: (g) => {
    g.cyl(0, 0, 0, 5.4, 5.1, 17, 8, STONE, 0, 0, false).cyl(0, 0, 0, 5.6, 5.5, 1.6, 8, SMOKE).cyl(0, 11, 0, 5.4, 5.4, 0.4, 8, SMOKE).cyl(0, 17, 0, 5.6, 5.6, 0.7, 8, PALE);
    for (let k = 0; k < 8; k++) g.box(Math.cos(k * 0.7854) * 4.7, 17.7, Math.sin(k * 0.7854) * 4.7, 1.3, 1.5, 1.3, STONE);
    for (const s of [-1, 1]) {
      arch(g, 0, 12.2, s * 4.85, 1.9, 2.4, DARK, false, 0.3);
      arch(g, s * 4.85, 12.2, 0, 1.9, 2.4, DARK, true, 0.3);
      g.box(s * 1.9, 17.7, 0, 0.35, 4.2, 0.35, LEAD);
    }
    g.box(0, 21.7, 0, 4.2, 0.35, 0.4, LEAD).cyl(0, 18.9, 0, 1.45, 0.8, 2.6, 12, BRONZE);
  },
  // Two towers with a point, and a rose between them. One sees it from the whole harbour.
  montaltofront: (g) => {
    g.box(0, 0, -0.6, 9.4, 15.4, 6.4, PALE).box(0, 0, 0, 19.9, 0.9, 7.8, SMOKE);
    prism(g, [[-4.9, 15.4], [4.9, 15.4], [0, 19.8]], -3.6, 2.8, PALE);
    arch(g, 0, 0.6, 2.7, 4.2, 4.6, MARBLE, false, 0.3);
    arch(g, 0, 0.6, 2.85, 2.9, 4.5, DARK, false, 0.3);
    g.roll(0, 11.6, 2.65, 2, 0.24, 16, MARBLE).roll(0, 11.6, 2.76, 1.55, 0.24, 16, GLASS, 0, false);
    g.box(0, 19.6, 0, 0.2, 2, 0.2, LEAD).box(0, 20.7, 0, 1, 0.2, 0.2, LEAD);
    for (const s of [-1, 1]) {
      g.box(s * 7.1, 0, 0, 5, 23, 5, PALE);
      for (const y of [8, 15.2, 22.6]) g.box(s * 7.1, y, 0, 5.4, 0.45, 5.4, MARBLE);
      for (const [y, h] of [[9.6, 2.6], [16.8, 3.2]] as const) for (const u of [-1, 1]) {
        arch(g, s * 7.1, y, u * 2.52, 1.7, h, y > 12 ? DARK : GLASS, false, 0.16);
        arch(g, s * 7.1 + u * 2.52, y, 0, 1.7, h, y > 12 ? DARK : GLASS, true, 0.16);
      }
      g.cyl(s * 7.1, 23, 0, 3.1, 0.1, 9, 8, TILE).box(s * 7.1, 31.8, 0, 0.14, 1.6, 0.14, LEAD);
      for (const x of [-2.2, 2.2]) for (const z of [-2.2, 2.2]) g.cyl(s * 7.1 + x, 23, z, 0.45, 0.05, 2.2, 6, MARBLE);
    }
  },
  montaltobody: (g) => {
    g.box(0, 0, 8.5, 10, 13, 19, PALE).roofz(0, 13, 8.5, 10.6, 4, 19, TILE).box(0, 0, -9, 19.6, 12, 18, PALE).box(0, 12, -9, 20, 0.5, 18.4, MARBLE).roof(0, 12.5, -9, 20, 4.4, 18.4, TILE, 0, PALE);
    g.box(0, 0, 0, 10.2, 0.9, 36, SMOKE);
    for (const s of [-1, 1]) {
      for (const z of [3, 8.5, 14]) arch(g, s * 5, 6.4, z, 1.5, 3, GLASS, true, 0.2, LAMP);
      for (const z of [-13.5, -4.5]) arch(g, s * 9.8, 5, z, 1.7, 3.6, GLASS, true, 0.2, LAMP);
    }
  },
  // Neptune holds his hand over the sea. Scylla and Charybdis are chained on both sides of him.
  nettuno: (g) => {
    g.cyl(0, 0, 0, 7.8, 7.8, 0.35, 8, VEIN).cyl(0, 0.35, 0, 7.1, 7.1, 0.35, 8, MARBLE).cyl(0, 0.7, 0, 6.3, 6.5, 1.5, 8, VEIN, 0, 0, false).cyl(0, 2.2, 0, 6.7, 6.7, 0.25, 8, MARBLE).cyl(0, 2.42, 0, 6, 6, 0.06, 8, WATER);
    g.box(0, 2.3, 0, 3, 2.6, 3, MARBLE, 0, 0, 0.92).box(0, 4.9, 0, 3.3, 0.35, 3.3, VEIN).box(0, 5.25, 0, 1.7, 1.1, 1.7, MARBLE);
    g.box(-0.36, 6.35, 0, 0.5, 1.9, 0.55, MARBLE).box(0.36, 6.35, 0.15, 0.5, 1.9, 0.55, MARBLE).box(0, 8.1, 0, 1.15, 1.6, 0.7, MARBLE, 0, 0, 1.2).ball(0, 10.15, 0, 0.36, 0.45, 0.4, MARBLE).ball(0, 9.85, 0.25, 0.28, 0.4, 0.22, VEIN);
    g.limb(0.65, 9.4, 0, 1.5, 9.2, 1, 0.22, MARBLE, 0.15).limb(-0.65, 9.4, 0, -1.3, 8.6, 0.3, 0.22, MARBLE, 0.16).box(-1.3, 5.4, 0.35, 0.18, 6.1, 0.18, BRONZE);
    for (const x of [-0.35, 0, 0.35]) g.box(-1.3 + x, 11.4, 0.35, 0.1, 0.9, 0.1, BRONZE);
    g.box(-1.3, 11.35, 0.35, 0.8, 0.12, 0.12, BRONZE);
    for (const s of [-1, 1]) {
      g.box(s * 4, 2.3, 0, 1.9, 1.7, 1.9, MARBLE).ball(s * 4, 4.5, 0, 0.8, 0.85, 0.7, VEIN).ball(s * 4, 5.6, 0.1, 0.62, 0.8, 0.5, VEIN).ball(s * 4, 6.7, 0.2, 0.34, 0.42, 0.36, VEIN);
      g.limb(s * 4.4, 6, 0.1, s * 5, 7, 0.2, 0.18, VEIN, 0.13).limb(s * 3.6, 6, 0.1, s * 2.6, 5.4, 0.1, 0.16, VEIN, 0.1).limb(s * 4.3, 4.3, 0.4, s * 4.9, 3, 1.5, 0.32, VEIN, 0.12).limb(s * 3.7, 4.3, 0.4, s * 3.3, 3, 1.5, 0.32, VEIN, 0.12);
      for (const z of [-3.6, 3.6]) g.ball(s * 3.4, 2.9, z, 0.6, 0.5, 0.8, VEIN);
    }
  },
  // Rough stone below, smooth above, and the light in a small house on top.
  sanraineri: (g) => {
    g.box(0, 0, 0, 17, 5, 17, STONE, 0, 0, 0.94).box(0, 5, 0, 16.3, 0.6, 16.3, PALE).box(0, 5.6, 0, 15.2, 13.4, 15.2, STONE).box(0, 19, 0, 16, 0.9, 16, PALE).box(0, 19.9, 0, 15.2, 1.1, 15.2, STONE);
    for (let k = 0; k < 6; k++) g.box(0, 6.6 + k * 2.1, 0, 15.5, 0.9, 15.5, OCHRE);
    g.box(0, 21, 0, 8.6, 10, 8.6, STONE).box(0, 31, 0, 9.4, 0.6, 9.4, PALE);
    for (const s of [-1, 1]) {
      for (const u of [-4, 0, 4]) g.box(u, 14.2, s * 7.72, 1.3, 2.4, 0.2, DARK).box(s * 7.72, 14.2, u, 0.2, 2.4, 1.3, DARK);
      g.box(0, 25, s * 4.32, 1.2, 2.2, 0.2, DARK).box(s * 4.32, 25, 0, 0.2, 2.2, 1.2, DARK);
      for (const u of [-1, 1]) g.box(s * 4.3, 31.6, u * 4.3, 0.3, 1.1, 0.3, LEAD);
      g.box(0, 32.5, s * 4.3, 8.8, 0.16, 0.16, LEAD).box(s * 4.3, 32.5, 0, 0.16, 0.16, 8.8, LEAD);
    }
    arch(g, 0, 0, 8.3, 2.6, 3.2, DARK, false, 0.5);
    g.cyl(0, 31.6, 0, 1.9, 1.7, 4.2, 12, WHITE, 0, 0, false).cyl(0, 35.8, 0, 2.3, 2.3, 0.3, 12, LEAD).cyl(0, 36.1, 0, 1.4, 1.4, 1.9, 12, GLASS, 0, LAMP, false).cyl(0, 38, 0, 1.8, 0.2, 1.3, 12, LEAD).box(0, 39.3, 0, 0.1, 1.4, 0.1, LEAD);
  },
  // Three arches to drive through, and Time who uncovers Messina above the clock.
  teatrofront: (g) => {
    const wall = 0xf0e2c4;
    g.box(0, 0, -1.6, 27, 17.4, 8.6, wall).box(0, 0, 0, 27.6, 0.8, 11.4, SMOKE).box(0, 0.8, 2.6, 17, 7.6, 5.4, wall).box(0, 8.4, 2.6, 17.8, 0.6, 6, MARBLE).box(0, 17.4, -1.6, 27.8, 0.7, 9.4, MARBLE);
    for (const x of [-5.4, 0, 5.4]) {
      arch(g, x, 0.8, 5.3, 3.4, 4.6, DARK, false, 0.24);
      arch(g, x, 9.8, 2.7, 2.2, 3.6, GLASS, false, 0.2, LAMP);
    }
    for (const x of [-8.1, -2.7, 2.7, 8.1]) g.box(x, 0.8, 5.4, 1.1, 7.6, 0.5, MARBLE).box(x, 9, 2.75, 0.9, 8.2, 0.4, MARBLE);
    for (const s of [-1, 1]) {
      g.box(s * 11.2, 2, 2.72, 1.9, 3.8, 0.2, GLASS, 0, LAMP).box(s * 11.2, 10, 2.72, 1.9, 3.8, 0.2, GLASS, 0, LAMP).box(s * 13.2, 0.8, 2.7, 0.8, 16.6, 0.4, MARBLE);
      for (let k = 0; k < 6; k++) g.box(s * (1.2 + k * 1.4), 9, 5.3, 0.22, 0.9, 0.22, PALE);
    }
    g.box(0, 9.9, 5.3, 17, 0.18, 0.4, PALE);
    prism(g, [[-9.4, 18.1], [9.4, 18.1], [6, 20], [-6, 20]], -2, 2.6, wall);
    g.roll(0, 19, 2.6, 0.75, 0.2, 14, WHITE).box(0, 20, 0.6, 5.4, 0.5, 2, MARBLE);
    figure(g, 0, 20.5, 0.8, 3.4, MARBLE);
    for (const s of [-1, 1]) g.ball(s * 1.6, 21, 0.8, 1, 0.65, 0.5, MARBLE).ball(s * 2.4, 21.8, 0.8, 0.32, 0.38, 0.32, MARBLE);
  },
  // Low and long, of travertine: one row of high windows, and a roof that stands out.
  travertine: (g) => {
    g.box(0, 0, 0, 12, 8.6, 9.6, WHITE, T).box(0, 0, 0, 11.95, 0.5, 9.8, SMOKE).box(0, 8.6, 0, 12, 0.4, 10, MARBLE);
    for (const s of [-1, 1]) {
      for (const x of [-4.5, -1.5, 1.5, 4.5]) g.box(x, 0.8, s * 4.8, 1.9, 4.7, 0.12, GLASS, 0, LAMP).box(x, 6.4, s * 4.8, 1.9, 1.2, 0.12, GLASS, 0, LAMP);
      g.box(0, 5.7, s * 4.86, 12, 0.3, 0.28, MARBLE);
      for (const z of [-2.4, 2.4]) g.box(s * 5.98, 0.8, z, 0.08, 4.7, 1.9, GLASS, 0, LAMP);
    }
  },
  // The way into the gallery: an arch over two floors in a front that curves around the round piazza.
  galleriafront: (g) => {
    const wall = 0xecd2a4;
    g.box(0, 0, -1, 26, 19, 7.8, wall).box(0, 0, -0.8, 26.4, 0.9, 8.4, SMOKE).box(0, 19, -1, 27, 0.8, 9, MARBLE).box(0, 19.8, -1, 14, 2.4, 6, wall).box(0, 22.2, -1, 14.6, 0.5, 6.6, MARBLE);
    arch(g, 0, 0, 2.95, 9.2, 9.4, MARBLE, false, 0.3);
    arch(g, 0, 0, 3.1, 7.6, 9.2, DARK, false, 0.3);
    g.box(0, 9.2, 3.3, 7.4, 0.4, 0.16, PALE);
    for (const x of [-1.9, 1.9]) g.box(x, 0, 3.3, 0.3, 9.4, 0.16, PALE);
    for (const s of [-1, 1]) {
      for (const x of [5.6, 12.2]) g.box(s * x, 0.9, 3.1, 1.1, 16.6, 0.8, MARBLE).box(s * x, 17.5, 3.1, 1.4, 1.1, 1, MARBLE);
      g.box(s * 8.9, 0.9, 2.94, 3.6, 4.2, 0.16, GLASS, 0, SHOP).box(s * 8.9, 7, 2.94, 2.2, 3.8, 0.16, GLASS, 0, LAMP).box(s * 8.9, 13, 2.94, 2.2, 3, 0.16, GLASS, 0, LAMP).box(s * 8.9, 6.2, 3.2, 3.4, 0.8, 0.5, PALE);
      figure(g, s * 4.6, 22.7, 1, 2.8, MARBLE);
    }
    g.box(0, 22.7, 0.4, 4.6, 1.8, 1, PALE).ball(0, 24.6, 0.4, 1, 0.9, 0.4, MARBLE);
  },
  // The gunners of the battery of Masotto, who stayed with their cannon at Adua.
  masotto: (g) => {
    g.box(0, 0, 0, 11.6, 0.5, 9.4, VEIN).box(0, 0.5, 0, 9.4, 0.5, 7.4, SMOKE).box(0, 1, 0, 6.4, 1.9, 4.4, STONE, 0, 0, 0.9);
    for (const s of [-1, 1]) g.roll(s * 0.8, 3.8, -0.3, 0.9, 0.2, 12, BRONZE, 0, true);
    g.limb(0, 3.9, -1, 0, 4.4, 2.2, 0.32, BRONZE, 0.24).limb(0, 3.8, -0.5, 0, 3, -2, 0.18, BRONZE, 0.14);
    figure(g, -1.7, 2.9, 0.5, 2.6, BRONZE);
    figure(g, 1.8, 2.9, -0.5, 2.4, BRONZE);
    g.box(-0.6, 2.9, -1.5, 0.7, 1.4, 0.7, BRONZE).ball(-0.6, 4.6, -1.4, 0.26, 0.3, 0.26, BRONZE).box(1.7, 2.9, 1, 1.5, 0.45, 0.6, BRONZE);
  },
};
