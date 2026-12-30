/**
 * Gent: the three towers, the castle of the counts, the guild houses along the Graslei and what else makes the old
 * port. The churches and the castle come in parts, because nothing could swallow them whole. The recipe in
 * tools/cities/gent.json puts them together. All of them look along z.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { arch, figure, prism } from './messina';

type Key = Extract<
  ArchKey,
  | 'stepgable' | 'bellgable' | 'longhouse' | 'tilehouse' | 'gothicnave' | 'gothicaisle' | 'gothicapse' | 'gothicgable' | 'gothicstump'
  | 'niklaasfront' | 'niklaastower' | 'baafstower' | 'gentbelfry' | 'clothhall' | 'meathall' | 'meatgable'
  | 'countskeep' | 'countshouse' | 'countswall' | 'countsgate' | 'masonhouse' | 'grainhouse' | 'spijker' | 'tollhouse'
  | 'measurers' | 'skippers' | 'unfreeskippers' | 'cityhall' | 'cityhallbay' | 'postwing' | 'posttower' | 'openhall'
  | 'fishgate' | 'bridgelantern'
>;

const WHITE = 0xffffff;
const PALE = 0xf3ead6;
const STONE = 0xcfc4ac;
const GREY = 0xb4ada0;
const SMOKE = 0x8f8a82;
const SLATE = 0x4d5563;
const TILE = 0xa8523c;
const BRICK = 0xa9553f;
const DARK = 0x34343a;
const GLASS = 0x43566a;
const GOLD = 0xe8ab35;
const RED = 0xa83a30;
const GREEN = 0x3f6b57;
const WOOD = 0x7a5a40;
/** Glow kinds, as in geometry.ts, which imports this file. */
const LAMP = 3;
const T = 1;

type P = [x: number, y: number];

/** An opening with a point at the top, in a wall that looks along z, or along x if `side` is given. */
function lancet(g: Geo, x: number, y: number, z: number, w: number, h: number, hex: number, side = false, deep = 0.2, glow = 0): void {
  g.box(x, y, z, side ? deep : w, h, side ? w : deep, hex, 0, glow);
  const e = deep / 2 - 0.004;
  const pts: P[] = [[-w / 2, y + h], [w / 2, y + h], [w * 0.3, y + h + w * 0.45], [0, y + h + w * 0.8], [-w * 0.3, y + h + w * 0.45]];
  if (!side) return prism(g, pts.map(([u, v]): P => [x + u, v]), z - e, z + e, hex);
  const at = ([u, v]: P, d: number): number[] => [x + d, v, z - u];
  for (let k = 1; k + 1 < pts.length; k++) g.tri3(at(pts[0]!, e), at(pts[k]!, e), at(pts[k + 1]!, e), hex, 0).tri3(at(pts[0]!, -e), at(pts[k + 1]!, -e), at(pts[k]!, -e), hex, 0);
}

/** A window with a stone frame that sticks out, on whichever wall. */
function framed(g: Geo, x: number, y: number, z: number, w: number, h: number, side = false, out = 0.1): void {
  const [a, b] = side ? [Math.sign(x) * out, 0] : [0, Math.sign(z) * out];
  lancet(g, x, y - 0.3, z, w + 0.7, h + 0.3, PALE, side, 0.2);
  lancet(g, x + a, y, z + b, w, h - 0.03, GLASS, side, 0.2, LAMP);
}

/** A gable that goes up in steps: `n` of them on each side. */
function steps(g: Geo, w: number, y: number, h: number, n: number, z: number, d: number, hex: number, tint = 0, cap = 0): void {
  const up = h / n;
  for (let k = 0; k < n; k++) {
    const wide = w * (1 - k / (n + 0.35));
    g.box(0, y + k * up, z, wide, up, d, hex, tint);
    if (cap) for (const s of [-1, 1]) g.box(s * (wide / 2 - (w / (n + 0.35)) * 0.25), y + (k + 1) * up, z, (w / (n + 0.35)) * 0.56, 0.16, d + 0.14, cap);
  }
}

/** Rows of windows on the front: height of the sill, how many, metres between them, width and height. */
function rows(g: Geo, z: number, list: readonly (readonly [y: number, n: number, gap: number, w: number, h: number])[], frame: number, cross = true): void {
  for (const [y, n, gap, w, h] of list) {
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * gap;
      g.box(x, y, z, w, h, 0.12, GLASS, 0, LAMP);
      if (cross) g.box(x, y + h * 0.58, z + 0.04, w + 0.1, 0.12, 0.12, frame).box(x, y, z + 0.05, 0.12, h - 0.05, 0.08, frame);
    }
    g.box(0, y - 0.2, z + 0.03, (n - 1) * gap + w + 0.5, 0.2, 0.18, frame);
  }
}

/** Round, with a pointed roof. */
function turret(g: Geo, x: number, y: number, z: number, r: number, h: number, roof: number, hex: number, tint = 0, n = 8, top = SLATE): void {
  g.cyl(x, y, z, r, r, h, n, hex, tint, 0, false).cyl(x, y + h, z, r + 0.16, r + 0.16, 0.3, n, PALE).cyl(x, y + h + 0.3, z, r + 0.1, 0, roof, n, top);
}

/** Teeth along the edge of a wall that runs along x or z. */
function teeth(g: Geo, x: number, y: number, z: number, long: number, hex: number, alongZ = false, deep = 0.7, h = 1.3): void {
  const n = Math.max(2, Math.round(long / 2.2));
  for (let k = 0; k < n; k++) {
    const o = ((k + 0.5) / n - 0.5) * long;
    g.box(alongZ ? x : x + o, y, alongZ ? z + o : z, alongZ ? deep : (long / n) * 0.55, h, alongZ ? (long / n) * 0.55 : deep, hex);
  }
}

/** The faces of a clock on a square tower, `r` from its middle. */
function clocks(g: Geo, y: number, r: number, size: number): void {
  for (const s of [-1, 1]) {
    g.roll(0, y, s * r, size, 0.3, 16, GOLD).roll(0, y, s * (r + 0.1), size * 0.82, 0.3, 16, DARK).box(0, y, s * (r + 0.27), 0.2, size * 0.62, 0.1, GOLD).box(size * 0.24, y - 0.1, s * (r + 0.3), size * 0.5, 0.2, 0.1, GOLD);
    g.roll(s * r, y, 0, size, 0.3, 16, GOLD, 0, true).roll(s * (r + 0.1), y, 0, size * 0.82, 0.3, 16, DARK, 0, true).box(s * (r + 0.27), y, 0, 0.1, size * 0.62, 0.2, GOLD).box(s * (r + 0.3), y - 0.1, size * 0.24, 0.1, 0.2, size * 0.5, GOLD);
  }
}

/** Plain windows on both short sides of a house `w` wide: heights of the sill with the height of the window, and where along the side. */
function sides(g: Geo, w: number, list: readonly (readonly [y: number, h: number])[], at: readonly number[], wide = 1.8): void {
  for (const s of [-1, 1]) for (const [y, h] of list) for (const z of at) g.box(s * (w / 2 - 0.03), y, z, 0.06, h, wide, GLASS, 0, LAMP);
}

export const GENT: Record<Key, (g: Geo) => void> = {
  // Any house of the old town, with a gable in steps.
  stepgable: (g) => {
    g.box(0, 0, -0.25, 7.9, 8.4, 8.3, WHITE, T).roofz(0, 8.4, -0.3, 8, 4, 8.2, TILE).box(2.3, 9.6, -2.6, 0.8, 3, 0.8, BRICK);
    g.box(0, 0, 4.05, 7.96, 8.45, 0.5, WHITE, T);
    steps(g, 7.96, 8.45, 4.7, 5, 4.05, 0.5, WHITE, T, PALE);
    rows(g, 4.3, [[3.6, 3, 2.3, 1.3, 1.7], [6.3, 3, 2.3, 1.3, 1.6], [9, 2, 1.9, 1, 1.4]], PALE);
    g.box(0, 11.1, 4.3, 0.7, 0.9, 0.12, DARK).box(0, 2.9, 4.34, 7.7, 0.35, 0.16, PALE);
    g.box(-1.3, 0.5, 4.3, 4, 2.1, 0.14, GLASS, 0, LAMP).box(2.5, 0, 4.3, 1.3, 2.5, 0.16, GREEN);
  },
  // The same a hundred years later: curves instead of steps, and a small pediment.
  bellgable: (g) => {
    g.box(0, 0, -0.25, 7.9, 8.8, 8.3, WHITE, T).roofz(0, 8.8, -0.3, 8, 3.6, 8.2, SLATE).box(-2.3, 10, -2.6, 0.8, 2.6, 0.8, BRICK);
    g.box(0, 0, 4.05, 7.96, 8.8, 0.5, WHITE, T).box(0, 8.8, 4.05, 6.1, 1.3, 0.5, WHITE, T, 0, 0.78, 1).box(0, 10.1, 4.05, 4.5, 1.7, 0.5, WHITE, T, 0, 0.86, 1);
    for (const s of [-1, 1]) g.ball(s * 3.4, 9.1, 4.1, 0.5, 0.6, 0.3, PALE).box(s * 3.74, 3, 4.32, 0.4, 5.8, 0.12, PALE);
    g.box(0, 8.7, 4.1, 8, 0.25, 0.7, PALE).box(0, 11.8, 4.1, 4.4, 0.25, 0.7, PALE);
    prism(g, [[-2.1, 12.05], [2.1, 12.05], [0, 13.2]], 3.8, 4.35, PALE);
    rows(g, 4.3, [[3.7, 3, 2.2, 1.2, 2], [6.5, 3, 2.2, 1.2, 1.8], [9.4, 1, 1, 1.3, 1.6]], PALE);
    g.box(1.3, 0.5, 4.3, 4, 2.2, 0.14, GLASS, 0, LAMP).box(-2.5, 0, 4.3, 1.3, 2.6, 0.16, RED);
  },
  // One bay of a larger house, with its eaves to the street.
  tilehouse: (g) => {
    g.box(0, 0, 0, 11.96, 13.4, 9.7, WHITE, T).box(0, 13.4, 0, 12, 0.35, 10, PALE).roof(0, 13.75, 0, 11.98, 4, 9.9, TILE);
    for (const s of [-1, 1]) {
      g.box(0, 3.5, s * 4.87, 11.9, 0.35, 0.24, PALE);
      for (const x of [-3, 3]) g.box(x, 0.5, s * 4.86, 4.4, 2.5, 0.12, GLASS, 0, LAMP);
      g.box(0, 0, s * 4.86, 1.2, 2.7, 0.12, GREEN);
      for (const x of [-4.2, -1.4, 1.4, 4.2]) for (const [y, h] of [[4.6, 2], [7.7, 2], [10.7, 1.8]] as const) g.box(x, y, s * 4.86, 1.3, h, 0.12, GLASS, 0, LAMP).box(x, y - 0.2, s * 4.9, 1.7, 0.2, 0.2, PALE);
      for (const x of [-2.8, 2.8]) g.box(x, 14, s * 3.4, 1.5, 1.8, 1.6, WHITE, T).box(x, 15.8, s * 3.4, 1.8, 0.2, 1.9, PALE).box(x, 14.3, s * 4.22, 0.9, 1.2, 0.08, GLASS, 0, LAMP);
    }
    sides(g, 12, [[4.6, 2], [7.7, 2], [10.7, 1.8]], [-2.6, 2.6], 1.2);
    g.box(4.8, 15, 1.2, 0.9, 3.6, 0.9, BRICK);
  },
  // What lies behind such a front, and small houses without any.
  longhouse: (g) => {
    g.box(0, 0, 0, 7.96, 8.4, 8.92, WHITE, T).roofz(0, 8.4, 0, 8, 4.2, 9, TILE);
    for (const s of [-1, 1]) for (const y of [1, 3.9, 6.4]) for (const x of [-2, 2]) g.box(x, y, s * 4.46, 1.2, 1.6, 0.06, GLASS, 0, LAMP);
  },

  // Parts of all three churches.
  gothicnave: (g) => {
    g.box(0, 0, 0, 11.4, 20.4, 11.62, WHITE, T).box(0, 20.4, 0, 11.9, 0.4, 11.64, PALE).roofz(0, 20.8, 0, 11.7, 7, 11.62, SLATE);
    for (const s of [-1, 1]) {
      for (const z of [-2.9, 2.9]) framed(g, s * 5.7, 14.6, z, 1.6, 3.2, true);
      g.box(s * 5.85, 12, 5.5, 0.5, 8.4, 0.5, PALE);
    }
  },
  // Its outer wall is at +x. The one on the other side stands the other way round.
  gothicaisle: (g) => {
    g.box(-0.6, 0, 0, 8.6, 9.6, 11.62, WHITE, T);
    prism(g, [[-4.9, 9.6], [3.7, 9.6], [-4.9, 14.6]], -5.81, 5.81, STONE);
    prism(g, [[-4.95, 14.6], [3.95, 9.42], [3.95, 9.8], [-4.95, 15]], -5.83, 5.83, SLATE);
    for (const z of [-5.27, 0]) g.box(4.2, 0, z, 1.3, 9, 1, GREY).box(4.05, 9, z, 0.9, 2.2, 0.8, PALE, 0, 0, 0.1);
    for (const z of [-2.65, 2.75]) framed(g, 3.7, 2.4, z, 2.4, 4, true);
  },
  gothicapse: (g) => {
    g.cyl(0, 0, -0.6, 6.9, 6.9, 9.6, 10, WHITE, T, 0, false).cyl(0, 9.6, -0.6, 7.1, 5, 3, 10, SLATE, 0, 0, false);
    g.cyl(0, 0, -0.6, 5.2, 5.2, 19.4, 10, WHITE, T, 0, false).cyl(0, 19.4, -0.6, 5.5, 5.5, 0.5, 10, PALE).cyl(0, 19.9, -0.6, 5.4, 0, 6.8, 10, SLATE);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      g.box(c * 6.6, 0, s * 6.6 - 0.6, 0.8, 10.4, 0.8, GREY).box(c * 6.6, 10.4, s * 6.6 - 0.6, 0.7, 2, 0.7, PALE, 0, 0, 0.1);
      const [d, e] = [Math.cos(a + 0.314), Math.sin(a + 0.314)];
      g.box(d * 6.3, 3, e * 6.3 - 0.6, 1.3, 5, 1.3, GLASS, 0, LAMP).box(d * 4.7, 13.4, e * 4.7 - 0.6, 1, 4.6, 1, GLASS, 0, LAMP);
    }
    g.box(0, 26.2, -0.6, 0.18, 1.8, 0.18, GOLD).box(0, 27.1, -0.6, 0.9, 0.18, 0.18, GOLD);
  },
  // The end of a transept: one large window between two small towers.
  gothicgable: (g) => {
    g.box(0, 0, 0, 11.6, 20.2, 1.2, WHITE, T);
    prism(g, [[-5.8, 20.2], [5.8, 20.2], [0, 28.2]], -0.55, 0.55, STONE);
    framed(g, 0, 7.4, 0.6, 5, 7.6);
    for (const x of [-1.25, 0, 1.25]) g.box(x, 7.4, 0.84, 0.2, 8.4, 0.12, PALE);
    g.box(0, 12.2, 0.85, 5, 0.2, 0.12, PALE);
    lancet(g, 0, 0, 0.7, 3.4, 3.2, PALE, false, 0.3);
    lancet(g, 0, 0, 0.8, 2.4, 3, DARK, false, 0.3);
    g.roll(0, 22.6, 0.55, 1.2, 0.2, 12, PALE).roll(0, 22.6, 0.62, 0.8, 0.2, 12, GLASS);
    for (const s of [-1, 1]) turret(g, s * 5.6, 0, 0.1, 0.95, 22.4, 4.6, GREY);
  },
  // The tower that was never finished.
  gothicstump: (g) => {
    g.box(0, 0, 0, 14.4, 24, 13.4, WHITE, T).box(0, 24, 0, 15, 0.5, 14, PALE).box(0, 24.5, 0, 14.2, 0.4, 13.2, SLATE);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) g.box(s * 7, 0, t * 6.5, 2.2, 21, 2.2, GREY).box(s * 7, 21, t * 6.5, 1.8, 4.6, 1.8, PALE, 0, 0, 0.1);
      teeth(g, 0, 24.5, s * 6.8, 11.4, PALE, false, 0.3, 1);
      teeth(g, s * 7.3, 24.5, 0, 10.4, PALE, true, 0.3, 1);
      framed(g, s * 7.2, 11, 0, 3.6, 6, true);
    }
    framed(g, 0, 9.6, 6.7, 4.8, 7);
    for (const x of [-1.2, 0, 1.2]) g.box(x, 9.6, 6.94, 0.2, 7.8, 0.12, PALE);
    lancet(g, 0, 0, 6.8, 5, 4.4, PALE, false, 0.4);
    lancet(g, 0, 0, 6.95, 3.6, 4.2, DARK, false, 0.4);
  },

  // Saint Nicholas: blue stone, two round towers, and one window as high as the church.
  niklaasfront: (g) => {
    g.box(0, 0, -0.6, 12.6, 25.6, 6.6, GREY);
    prism(g, [[-5.4, 25.6], [5.4, 25.6], [0, 30.6]], -3.8, 2.6, GREY);
    lancet(g, 0, 6.6, 2.72, 7.4, 14.2, SMOKE, false, 0.3);
    lancet(g, 0, 7, 2.84, 6.2, 13.8, GLASS, false, 0.3, LAMP);
    for (let k = -2; k <= 2; k++) g.box(k * 1.05, 7, 3.03, 0.22, 14.6, 0.12, STONE);
    g.box(0, 5.8, 3, 7.6, 1, 0.8, STONE).roll(0, 27.4, 2.6, 0.8, 0.3, 10, DARK);
    lancet(g, 0, 0, 2.85, 3.6, 3.4, DARK, false, 0.3);
    for (const s of [-1, 1]) {
      turret(g, s * 6.9, 0, 1.6, 2.4, 27.6, 7.6, GREY, 0, 12);
      for (const y of [6.4, 13, 19.8]) g.cyl(s * 6.9, y, 1.6, 2.6, 2.6, 0.5, 12, STONE);
      for (let k = 0; k < 6; k++) g.box(s * 6.9 + Math.cos(k * 0.6 + 0.07) * 2.22, 21.6, 1.6 + Math.sin(k * 0.6 + 0.07) * 2.22, 0.5, 4.4, 0.5, DARK);
      prism(g, s > 0 ? [[6.2, 0], [16.6, 0], [16.6, 12.6], [6.2, 17]] : [[-16.6, 0], [-6.2, 0], [-6.2, 17], [-16.6, 12.6]], -3.9, 1.4, GREY);
      framed(g, s * 12.6, 3, 1.4, 3.6, 5.4);
      for (const x of [-0.6, 0.6]) g.box(s * 12.6 + x, 3, 1.64, 0.18, 6.4, 0.12, STONE);
      g.box(s * 16.14, 0, 1, 1, 14.4, 1.6, SMOKE).box(s * 16.1, 14.4, 1, 0.9, 2.2, 1.4, STONE, 0, 0, 0.1);
    }
  },
  niklaastower: (g) => {
    g.box(0, 0, 0, 11.2, 54, 11.2, GREY).box(0, 27.6, 0, 11.6, 0.5, 11.6, STONE).box(0, 40.4, 0, 11.6, 0.5, 11.6, STONE).box(0, 54, 0, 11.7, 0.5, 11.7, STONE).box(0, 54.5, 0, 10.6, 5.6, 10.6, SLATE, 0, 0, 0.04);
    g.box(0, 60, 0, 0.2, 2, 0.2, GOLD).box(0, 61, 0, 1, 0.2, 0.2, GOLD);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) turret(g, s * 5.3, 26, t * 5.3, 1.15, 29.4, 5.2, STONE);
      for (const x of [-1.9, 1.9]) {
        for (const [y, h] of [[30.4, 6], [43.2, 6.6]] as const) {
          lancet(g, x, y, s * 5.62, 2.4, h, PALE, false, 0.16);
          lancet(g, x, y, s * 5.7, 1.5, h, DARK, false, 0.16);
          lancet(g, s * 5.62, y, x, 2.4, h, PALE, true, 0.16);
          lancet(g, s * 5.7, y, x, 1.5, h, DARK, true, 0.16);
        }
      }
    }
  },
  // Saint Bavo: square below, eight sides above, four pinnacles and no spire since the lightning.
  baafstower: (g) => {
    const s0 = 0xd8ccb0;
    g.box(0, 0, 0, 14, 25, 14, s0).box(0, 25, 0, 14.4, 0.6, 14.4, PALE).box(0, 25.6, 0, 13.2, 25, 13.2, s0).box(0, 50.6, 0, 13.8, 0.7, 13.8, PALE);
    g.cyl(0, 51.3, 0, 6.2, 6, 30, 8, s0, 0, 0, false).cyl(0, 81.3, 0, 6.5, 6.5, 0.6, 8, PALE).cyl(0, 81.9, 0, 5.8, 5.8, 0.5, 8, SLATE);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      g.box(Math.cos(a) * 6.1, 81.9, Math.sin(a) * 6.1, 0.8, 3.4, 0.8, PALE, 0, 0, 0.2);
    }
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        g.box(s * 6.8, 0, t * 6.8, 2.2, 46, 2.2, STONE).box(s * 6.6, 46, t * 6.6, 1.8, 30, 1.8, s0).box(s * 6.6, 76, t * 6.6, 1.6, 12, 1.6, PALE, 0, 0, 0.06);
        for (const y of [58, 68]) g.box(s * 5.4, y, t * 5.4, 1.6, 0.8, 1.6, PALE);
      }
      framed(g, 0, 9.6, s * 7, 4.6, 8);
      framed(g, s * 7, 9.6, 0, 4.6, 8, true);
      for (const x of [-1.9, 1.9]) {
        framed(g, x, 30, s * 6.6, 2, 13);
        framed(g, s * 6.6, 30, x, 2, 13, true);
      }
      framed(g, 0, 56, s * 5.75, 2.6, 17, false, 0.14);
      framed(g, s * 6.1, 56, 0, 2.6, 17, true, 0.14);
    }
    lancet(g, 0, 0, 7.12, 5, 4.6, PALE, false, 0.4);
    lancet(g, 0, 0, 7.25, 3.6, 4.4, DARK, false, 0.4);
  },

  // The belfry, with a clock on each side and the dragon on top.
  gentbelfry: (g) => {
    const s0 = 0xc9c1b0;
    g.box(0, 0, 0, 12.2, 50, 12.2, s0).box(0, 0, 0, 12.8, 1.4, 12.8, GREY);
    for (const y of [13.6, 26.6, 38.8]) g.box(0, y, 0, 12.5, 0.45, 12.5, PALE);
    g.box(0, 50, 0, 13.6, 1.2, 13.6, PALE).box(0, 51.2, 0, 11.4, 15.6, 11.4, s0).box(0, 66.8, 0, 12, 0.7, 12, PALE);
    g.box(0, 67.5, 0, 9.4, 12.6, 9.4, SLATE, 0, 0, 0.36).box(0, 80.1, 0, 4, 0.5, 4, GOLD).box(0, 80.6, 0, 2.8, 4, 2.8, DARK).box(0, 84.6, 0, 3.4, 0.4, 3.4, GOLD).box(0, 85, 0, 2.6, 7.4, 2.6, SLATE, 0, 0, 0.06);
    // It looks to where the enemy might come from.
    g.ball(0, 92.9, 0, 0.45, 0.5, 0.95, GOLD).limb(0, 93, 0.6, 0, 94.3, 1.3, 0.24, GOLD, 0.14).ball(0, 94.4, 1.45, 0.2, 0.24, 0.42, GOLD).limb(0, 92.9, -0.7, 0, 94, -1.7, 0.24, GOLD);
    for (const s of [-1, 1]) g.tri3([s * 0.2, 93.2, 0.3], [s * 1.6, 94.6, -0.2], [s * 0.2, 93.2, -0.6], GOLD, 0).tri3([s * 0.2, 93.2, -0.6], [s * 1.6, 94.6, -0.2], [s * 0.2, 93.2, 0.3], GOLD, 0);
    clocks(g, 59.4, 5.8, 2.7);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) turret(g, s * 5.7, 51.2, t * 5.7, 1.15, 17.6, 5.4, s0);
      teeth(g, 0, 51.2, s * 6.5, 10.4, PALE, false, 0.3, 1.2);
      teeth(g, s * 6.5, 51.2, 0, 10.4, PALE, true, 0.3, 1.2);
      g.box(0, 72, s * 3.7, 1.2, 1.6, 0.8, GOLD, 0, 0, 0.4).box(s * 3.7, 72, 0, 0.8, 1.6, 1.2, GOLD, 0, 0, 0.4);
      for (const x of [-2.6, 2.6]) {
        for (const y of [16.4, 29.2, 41]) {
          framed(g, x, y, s * 6.1, 1.4, 5);
          framed(g, s * 6.1, y, x, 1.4, 5, true);
        }
      }
    }
    // Shutters of the city: black and white below, yellow above.
    for (const s of [-1, 1]) for (const x of [-2.6, 2.6]) for (let k = 0; k < 4; k++) g.box(x, 16.6 + k * 1.2, s * 6.34, 1.3, 0.5, 0.08, k % 2 ? DARK : WHITE).box(x, 29.4 + k * 1.2, s * 6.34, 1.3, 0.5, 0.08, k % 2 ? DARK : GOLD);
    lancet(g, 0, 1.4, 6.2, 3.4, 3.6, PALE, false, 0.3);
    lancet(g, 0, 1.4, 6.32, 2.4, 3.4, RED, false, 0.3);
  },
  // A third of the hall of the cloth merchants beside it.
  clothhall: (g) => {
    g.box(0, 0, 0, 14.16, 11.4, 12.4, STONE).box(0, 0, 0, 14.1, 0.9, 12.7, GREY).box(0, 5.6, 0, 14.1, 0.35, 12.7, PALE).box(0, 11.4, 0, 14.1, 0.4, 12.9, PALE).roof(0, 11.8, 0, 14.16, 8.8, 12.6, SLATE);
    for (const s of [-1, 1]) {
      for (const x of [-4.7, 0, 4.7]) {
        framed(g, x, 1.6, s * 6.2, 1.8, 2.2);
        g.box(x, 6.8, s * 6.24, 2.2, 3, 0.14, GLASS, 0, LAMP).box(x, 8.3, s * 6.3, 2.3, 0.18, 0.14, PALE).box(x, 6.8, s * 6.31, 0.18, 2.95, 0.1, PALE);
        g.box(x, 11.8, s * 5.2, 1.9, 2.4, 2, STONE).box(x, 14.2, s * 5.2, 1.3, 0.7, 2, STONE).box(x, 14.9, s * 5.2, 0.7, 0.7, 2, PALE).box(x, 12.3, s * 6.22, 1, 1.3, 0.1, DARK);
      }
      for (const x of [-6.9, -2.35, 2.35]) g.box(x, 0.9, s * 6.4, 0.6, 9.4, 0.6, GREY);
    }
  },

  // The meat hall: a very long roof with a dormer over every window.
  meathall: (g) => {
    const s0 = 0xd2c9b6;
    g.box(0, 0, 0, 12.06, 6.4, 11.8, s0).box(0, 0, 0, 12, 0.8, 12, GREY).roof(0, 6.4, 0, 12.06, 10.2, 12, SLATE);
    for (const s of [-1, 1]) {
      for (const x of [-4, 0, 4]) {
        g.box(x, 5.2, s * 5.75, 2.4, 3.6, 0.9, s0).box(x, 8.8, s * 5.75, 1.7, 0.8, 0.9, s0).box(x, 9.6, s * 5.75, 1, 0.8, 0.9, s0).box(x, 10.4, s * 5.75, 0.4, 0.6, 0.6, PALE);
        g.box(x, 6.3, s * 6.22, 1.1, 1.7, 0.08, DARK, 0, LAMP).box(x, 2.2, s * 5.92, 1.3, 1.7, 0.1, DARK, 0, LAMP);
      }
    }
  },
  meatgable: (g) => {
    const s0 = 0xd8cfbb;
    g.box(0, 0, 0, 13, 6.6, 1.2, s0);
    steps(g, 13, 6.6, 11.6, 9, 0, 1.2, s0, 0, PALE);
    g.box(0, 18.2, 0, 0.5, 1.6, 0.5, PALE);
    for (const s of [-1, 1]) {
      arch(g, s * 3.2, 0, 0.62, 2.2, 2.4, DARK, false, 0.16);
      for (const t of [-1, 1]) g.box(s * 3.2 + t * 1.75, 0, 0.68, 1.1, 3, 0.16, RED);
      lancet(g, s * 3, 7.4, 0.62, 2.2, 0.7, DARK, false, 0.16);
      g.box(s * 1.2, 12, 0.62, 0.3, 1.4, 0.12, DARK).box(s * 4.8, 4.6, 0.62, 0.6, 1.2, 0.12, DARK);
    }
    arch(g, 0, 5.6, 0.64, 1.4, 1.9, DARK, false, 0.16);
    figure(g, 0, 5.6, 0.86, 1.9, GOLD);
  },

  // The castle of the counts. The keep first.
  countskeep: (g) => {
    g.box(0, 0, 0, 19, 27, 14.6, STONE).box(0, 0, 0, 20, 2.6, 15.6, GREY).box(0, 25.4, 0, 20.2, 1.8, 15.8, GREY).box(0, 27.2, 0, 18.6, 0.3, 14.2, SMOKE);
    for (const s of [-1, 1]) {
      for (const x of [-6.6, -2.2, 2.2, 6.6]) g.box(x, 2.6, s * 7.5, 1.5, 22.8, 0.7, GREY);
      for (const z of [-3.6, 3.6]) g.box(s * 9.7, 2.6, z, 0.7, 22.8, 1.5, GREY);
      for (const x of [-4.4, 0, 4.4]) {
        arch(g, x, 17.4, s * 7.34, 1.5, 2.2, DARK, false, 0.12, LAMP);
        g.box(x, 9.6, s * 7.33, 0.6, 2, 0.12, DARK);
      }
      arch(g, s * 9.54, 17.4, 0, 1.5, 2.2, DARK, true, 0.12, LAMP);
      teeth(g, 0, 27.2, s * 7.5, 15.6, GREY);
      teeth(g, s * 9.7, 27.2, 0, 11, GREY, true);
      for (const t of [-1, 1]) g.cyl(s * 9.2, 21, t * 6.9, 0.4, 1.7, 2.6, 8, GREY, 0, 0, false).cyl(s * 9.2, 23.6, t * 6.9, 1.7, 1.7, 6, 8, STONE).cyl(s * 9.2, 29.6, t * 6.9, 1.95, 1.95, 0.4, 8, GREY).cyl(s * 9.2, 30, t * 6.9, 1.5, 0, 2.4, 8, SLATE);
    }
    g.box(6.6, 27.5, -3, 3.4, 4, 3.4, STONE).box(6.6, 31.5, -3, 3.8, 0.4, 3.8, GREY);
  },
  countshouse: (g) => {
    g.box(0, 0, 0, 15.4, 9.6, 11, STONE).box(0, 0, 0, 16, 1.4, 11.6, GREY).roof(0, 9.6, 0, 15.8, 5.6, 11.6, SLATE, 0, STONE);
    for (const s of [-1, 1]) {
      for (const x of [-5, 0, 5]) {
        arch(g, x, 5.6, s * 5.54, 1.4, 1.8, PALE, false, 0.12);
        arch(g, x, 5.6, s * 5.6, 0.9, 1.7, DARK, false, 0.12, LAMP);
        g.box(x + 2.5, 1.4, s * 5.6, 0.9, 7.4, 0.6, GREY);
      }
      steps(g, 11.4, 9.6, 6, 5, s * 5.2, 0.01, STONE);
    }
    arch(g, -2.5, 0, 5.9, 1.8, 2.2, DARK, false, 0.3);
  },
  // A piece of the ring wall, with one of its many small towers.
  countswall: (g) => {
    g.box(0, 0, -0.4, 9.9, 8, 1.5, STONE).box(0, 0, -0.4, 9.84, 1, 1.9, GREY).box(0, 8, -0.4, 9.9, 0.4, 1.9, GREY);
    teeth(g, 0, 8.4, 0.2, 9.6, STONE, false, 0.6, 1.2);
    g.box(0, 0, 0.7, 2.4, 3.4, 1.2, GREY).cyl(0, 3.4, 0.6, 1, 2, 1.4, 10, GREY, 0, 0, false).cyl(0, 4.8, 0.6, 2, 2, 6, 10, STONE).cyl(0, 10.8, 0.6, 2.15, 2.15, 0.4, 10, GREY);
    for (let k = 0; k < 5; k++) g.box(Math.cos(k * 1.257) * 1.7, 11.2, 0.6 + Math.sin(k * 1.257) * 1.7, 0.7, 1, 0.7, STONE);
    for (const x of [-1.1, 0, 1.1]) g.box(x, 7.2, 0.6 + Math.sqrt(4 - x * x) - 0.1, 0.24, 1.7, 0.4, DARK);
  },
  countsgate: (g) => {
    g.box(0, 0, -1.4, 9, 13.6, 9.4, STONE).box(0, 13.6, -1.4, 9.6, 0.5, 10, GREY);
    teeth(g, 0, 14.1, 3.2, 8.6, STONE);
    teeth(g, 0, 14.1, -6, 8.6, STONE);
    for (const s of [-1, 1]) {
      g.cyl(s * 4.4, 0, 3, 2.4, 2.3, 15.4, 8, STONE, 0, 0, false).cyl(s * 4.4, 0, 3, 2.7, 2.7, 1.6, 8, GREY).cyl(s * 4.4, 15.4, 3, 2.7, 2.7, 0.6, 8, GREY);
      for (let k = 0; k < 8; k++) g.box(s * 4.4 + Math.cos(k * 0.785) * 2.2, 16, 3 + Math.sin(k * 0.785) * 2.2, 0.8, 1.3, 0.8, STONE);
      for (const y of [5, 9.8]) g.box(s * 4.4, y, 5.24, 0.3, 1.8, 0.2, DARK);
      teeth(g, s * 4.4, 14.1, -2.4, 6, STONE, true);
    }
    arch(g, 0, 0, 3.34, 3.8, 3.8, GREY, false, 0.2);
    arch(g, 0, 0, 3.44, 2.9, 3.6, DARK, false, 0.2);
    // The opening in the shape of a cross that a count was allowed after his crusade.
    g.box(0, 8.4, 3.34, 0.7, 2.7, 0.16, DARK).box(0, 9.5, 3.38, 2.2, 0.7, 0.16, DARK);
  },

  // The guild houses along the Graslei, from north to south.
  masonhouse: (g) => {
    const s0 = 0xd9ceb4;
    g.box(0, 0, -0.3, 9.6, 14, 10.6, s0).roofz(0, 14, -0.4, 9.7, 6.4, 10.4, SLATE).box(0, 0, 5.1, 9.7, 14, 0.6, s0);
    steps(g, 9.7, 14, 7.2, 6, 5.1, 0.6, s0, 0, PALE);
    rows(g, 5.42, [[0.6, 3, 3, 2, 3], [5, 4, 2.2, 1.5, 3], [9.6, 4, 2.2, 1.5, 3], [14.4, 3, 2, 1.2, 2]], PALE);
    lancet(g, 0, 17.4, 5.42, 1, 1.3, GLASS, false, 0.12, LAMP);
    // They dance on the steps when the wind turns.
    for (const s of [-1, 1]) for (const [x, y] of [[4.3, 15.4], [2.8, 17.8], [1.4, 20.2]] as const) figure(g, s * x, y, 5.1, 1.2, DARK);
    figure(g, 0, 21.2, 5.1, 1.4, GOLD);
  },
  grainhouse: (g) => {
    g.box(0, 0, -0.3, 9.6, 11.4, 10.6, 0xd6b98c).roofz(0, 11.4, -0.4, 9.7, 6.4, 10.4, TILE).box(0, 0, 5.1, 9.7, 11.4, 0.6, 0xd6b98c);
    steps(g, 9.7, 11.4, 7.6, 7, 5.1, 0.6, 0xd6b98c, 0, PALE);
    rows(g, 5.42, [[4, 4, 2.2, 1.3, 2], [7.6, 4, 2.2, 1.3, 2], [11.8, 3, 1.9, 1, 1.6], [15, 1, 1, 0.9, 1.4]], PALE);
    arch(g, 0, 0, 5.44, 2, 2.2, GREEN, false, 0.16);
    for (const s of [-1, 1]) arch(g, s * 3, 0.6, 5.44, 1.8, 1.5, GLASS, false, 0.16, LAMP);
  },
  // The oldest of all: grain was kept here when the city was still small.
  spijker: (g) => {
    const s0 = 0xaaa294;
    g.box(0, 0, -0.3, 16, 10.6, 14.6, s0).roofz(0, 10.6, -0.4, 16.1, 8, 14.4, TILE).box(0, 0, 7.1, 16.1, 10.6, 0.7, s0);
    steps(g, 16.1, 10.6, 9, 7, 7.1, 0.7, s0, 0, STONE);
    for (const [y, n] of [[4.6, 6], [7.6, 6], [10.8, 4], [13.6, 2]] as const) {
      for (let k = 0; k < n; k++) {
        const x = (k - (n - 1) / 2) * 2.5;
        arch(g, x, y, 7.48, 1.4, 1.3, PALE, false, 0.1);
        arch(g, x, y, 7.54, 0.9, 1.2, DARK, false, 0.1, LAMP);
      }
      g.box(0, y - 0.4, 7.5, n * 2.5, 0.3, 0.2, STONE);
    }
    for (const x of [-5, 0, 5]) arch(g, x, 0, 7.5, 2.4, 2.1, x === 0 ? GREEN : GLASS, false, 0.16, x === 0 ? 0 : LAMP);
  },
  // Room for one man who counted what was brought in.
  tollhouse: (g) => {
    g.box(0, 0, -0.2, 2.8, 6.2, 6.4, BRICK).roofz(0, 6.2, -0.3, 2.86, 2, 6.2, TILE).box(0, 0, 3.1, 2.86, 6.2, 0.4, BRICK).box(0, 6.2, 3.1, 2, 1.5, 0.4, BRICK, 0, 0, 0.7, 1).box(0, 7.7, 3.1, 1.6, 0.2, 0.5, PALE);
    prism(g, [[-0.8, 7.9], [0.8, 7.9], [0, 8.6]], 2.9, 3.3, PALE);
    g.box(0, 3, 3.32, 1.6, 1.6, 0.1, GLASS, 0, LAMP).box(0, 2.6, 3.34, 2.6, 0.24, 0.16, PALE).box(0, 5.2, 3.34, 2.6, 0.24, 0.16, PALE).box(0, 0, 3.32, 1, 2.1, 0.12, GREEN).ball(0, 6.8, 3.34, 0.4, 0.4, 0.1, PALE);
  },
  measurers: (g) => {
    g.box(0, 0, -0.3, 12, 11.4, 10.6, BRICK).roofz(0, 11.4, -0.4, 12.1, 6.2, 10.4, TILE).box(0, 0, 5.1, 12.2, 11.4, 0.6, BRICK);
    g.box(0, 11.4, 5.1, 10, 2.6, 0.6, BRICK, 0, 0, 0.8, 1).box(0, 14, 5.1, 7, 2.6, 0.6, BRICK, 0, 0, 0.7, 1).box(0, 16.6, 5.1, 4.2, 0.3, 0.8, PALE);
    prism(g, [[-1.9, 16.9], [1.9, 16.9], [0, 18.6]], 4.85, 5.4, PALE);
    rows(g, 5.42, [[0.6, 3, 3.6, 2, 2.4], [4.4, 5, 2.2, 1.3, 2.4], [8.2, 5, 2.2, 1.3, 2.2], [11.9, 3, 2, 1.1, 1.7]], PALE);
    for (const y of [3.4, 7.3, 11]) g.box(0, y, 5.45, 12, 0.35, 0.2, PALE);
    for (const s of [-1, 1]) g.ball(s * 5.3, 12, 5.1, 0.7, 0.9, 0.35, PALE).ball(s * 3.9, 14.6, 5.1, 0.6, 0.8, 0.35, PALE);
    g.ball(0, 15.2, 5.42, 0.7, 0.8, 0.14, GOLD);
  },
  // Free skippers were rich: more glass than stone, and a ship over the door.
  skippers: (g) => {
    const s0 = 0xdccfae;
    g.box(0, 0, -0.3, 10.4, 12.4, 10.6, s0).roofz(0, 12.4, -0.4, 10.5, 7, 10.4, SLATE).box(0, 0, 5.1, 10.6, 12.4, 0.6, s0);
    prism(g, [[-5.3, 12.4], [5.3, 12.4], [4.4, 14.6], [2.9, 16], [2.3, 18.4], [1.1, 20], [0, 20.6], [-1.1, 20], [-2.3, 18.4], [-2.9, 16], [-4.4, 14.6]], 4.8, 5.4, s0);
    rows(g, 5.42, [[4.6, 5, 1.95, 1.4, 2.9], [8.6, 5, 1.95, 1.4, 2.9], [12.7, 4, 1.7, 1.2, 1.9]], PALE);
    for (const x of [-0.8, 0.8]) lancet(g, x, 15.9, 5.42, 0.9, 1.5, GLASS, false, 0.12, LAMP);
    for (let k = 0; k < 6; k++) g.box((k - 2.5) * 1.95, 4.2, 5.5, 0.28, 8.4, 0.24, PALE);
    arch(g, 0, 0, 5.46, 2.2, 2.3, WOOD, false, 0.2);
    for (const s of [-1, 1]) arch(g, s * 3.4, 0.5, 5.46, 2.2, 1.7, GLASS, false, 0.2, LAMP);
    g.box(0, 3.7, 5.7, 1.6, 0.3, 0.4, GOLD).box(0, 4, 5.7, 0.1, 1.3, 0.1, GOLD).box(0.3, 4.2, 5.7, 0.7, 0.8, 0.06, GOLD);
    for (const s of [-1, 1]) figure(g, s * 4.7, 13.7, 5.1, 1.4, PALE);
    figure(g, 0, 20.5, 5.1, 1.5, GOLD);
  },
  // Across the water, two hundred years later, those who were not free had the better architect.
  unfreeskippers: (g) => {
    const s0 = 0xf2ead4;
    g.box(0, 0, -0.3, 9.3, 12.6, 9.8, s0).roofz(0, 12.6, -0.4, 9.4, 5, 9.6, TILE).box(0, 0, 4.7, 9.4, 12.6, 0.6, s0).box(0, 12.6, 4.8, 9.7, 0.4, 0.9, PALE);
    g.box(0, 13, 4.7, 6.8, 3, 0.6, s0, 0, 0, 0.8, 1).box(0, 16, 4.8, 5.6, 0.35, 0.9, PALE);
    prism(g, [[-2.5, 16.35], [2.5, 16.35], [1.6, 17.3], [0, 17.8], [-1.6, 17.3]], 4.45, 5, s0);
    rows(g, 5.02, [[4.4, 3, 2.7, 1.5, 2.9], [8.8, 3, 2.7, 1.5, 2.7], [13.3, 1, 1, 1.5, 2.2]], PALE);
    for (const x of [-4.2, -1.36, 1.36, 4.2]) g.box(x, 3.8, 5.1, 0.55, 8.6, 0.24, WHITE).box(x, 12, 5.14, 0.8, 0.5, 0.3, GOLD);
    g.box(0, 3.4, 5.06, 9.5, 0.4, 0.4, PALE).box(0, 4.1, 5.6, 2.6, 0.2, 1, DARK).box(0, 4.3, 6.04, 2.6, 0.8, 0.08, DARK).box(0, 0, 5.04, 1.7, 3, 0.14, GREEN);
    for (const s of [-1, 1]) g.box(s * 3, 0.6, 5.04, 2, 2.4, 0.14, GLASS, 0, LAMP).ball(s * 3.6, 13.7, 4.8, 0.7, 0.8, 0.35, PALE);
    // The ship turns with the wind.
    g.box(0, 17.8, 4.7, 0.14, 0.8, 0.14, DARK).box(0, 18.5, 4.7, 1.7, 0.4, 0.4, GOLD, 0, 0, 1.2, 1).box(0, 18.9, 4.7, 0.1, 1.5, 0.1, GOLD).box(0.35, 19.1, 4.7, 0.8, 1, 0.06, GOLD);
  },

  // The town hall: black columns on one side, and lace of stone at the corner.
  cityhall: (g) => {
    g.box(0, 0, 0, 11.96, 14.6, 9.7, WHITE, T).box(0, 0, 0, 12, 1, 9.96, SMOKE).box(0, 14.6, 0, 12, 0.5, 10, PALE).box(0, 15.1, 0, 11.6, 2.4, 9.4, SLATE, 0, 0, 0.98, 0.5);
    for (const s of [-1, 1]) {
      for (const y of [5.2, 9.8]) g.box(0, y, s * 4.87, 11.9, 0.4, 0.24, PALE);
      for (const x of [-4, 0, 4]) for (const [y, h] of [[1.6, 3], [6.2, 3], [10.8, 2.8]] as const) g.box(x, y, s * 4.87, 2, h, 0.12, GLASS, 0, LAMP).box(x, y + h * 0.6, s * 4.92, 2.1, 0.16, 0.12, PALE).box(x, y, s * 4.93, 0.16, h - 0.05, 0.08, PALE);
      for (const x of [-2, 2]) for (const [y, h] of [[1, 4.2], [5.6, 4.2], [10.2, 4]] as const) g.box(x, y, s * 4.9, 0.5, h, 0.18, DARK).box(x, y + h, s * 4.9, 0.8, 0.2, 0.2, PALE);
    }
    sides(g, 12, [[1.6, 3], [6.2, 3], [10.8, 2.8]], [-2.8, 0, 2.8]);
  },
  cityhallbay: (g) => {
    const s0 = 0xdcd0b4;
    g.box(0, 0, -2, 10.6, 17.6, 6.4, s0).cyl(0, 0, 0.6, 4.6, 4.6, 17.6, 8, s0, 0, 0, false).cyl(0, 17.6, 0.6, 5, 5, 0.6, 8, PALE).cyl(0, 18.2, 0.6, 4.4, 0, 9.6, 8, SLATE).box(0, 17.6, -2.2, 10.4, 6.4, 6, SLATE, 0, 0, 0.86, 0.1);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      g.box(c * 4.6, 0, 0.6 + s * 4.6, 0.8, 18, 0.8, PALE).box(c * 4.7, 18.2, 0.6 + s * 4.7, 0.7, 3.4, 0.7, PALE, 0, 0, 0.1);
      const [d, e] = [Math.cos(a + 0.393), Math.sin(a + 0.393)];
      for (const y of [3, 10]) g.box(d * 3.86, y, 0.6 + e * 3.86, 1.3, 5, 1.3, GLASS, 0, LAMP);
      g.box(d * 4.4, 18.2, 0.6 + e * 4.4, 0.6, 1.2, 0.6, PALE);
    }
    g.box(0, 27.6, 0.6, 0.16, 1.8, 0.16, GOLD).box(0, 28.6, 0.6, 0.8, 0.5, 0.08, GOLD);
  },

  // The old post office on the Korenmarkt.
  postwing: (g) => {
    g.box(0, 0, 0, 11.96, 13.2, 9.7, WHITE, T).box(0, 0, 0, 12, 1, 9.94, SMOKE).box(0, 13.2, 0, 12, 0.5, 10, PALE).roof(0, 13.7, 0, 11.98, 4.8, 9.8, SLATE);
    for (const s of [-1, 1]) {
      g.box(0, 4.8, s * 4.87, 11.9, 0.35, 0.24, PALE);
      for (const x of [-4, 0, 4]) {
        arch(g, x, 1, s * 4.88, 2.4, 2.2, GLASS, false, 0.12, LAMP);
        for (const [y, h] of [[5.8, 2.8], [9.7, 2.6]] as const) g.box(x, y, s * 4.88, 1.9, h, 0.12, GLASS, 0, LAMP).box(x, y + h, s * 4.92, 2.3, 0.3, 0.2, PALE).box(x, y, s * 4.95, 0.16, h, 0.06, PALE);
      }
      g.box(0, 13.7, s * 4.4, 3, 2.2, 1, WHITE, T).box(0, 15.9, s * 4.4, 2, 0.9, 1, WHITE, T).box(0, 16.8, s * 4.4, 1, 0.9, 1, PALE).box(0, 14.1, s * 4.92, 1.3, 1.5, 0.08, DARK, 0, LAMP);
      for (const x of [-5.7, 5.7]) g.box(x, 1, s * 4.88, 0.5, 12, 0.24, PALE);
    }
    sides(g, 12, [[1.4, 2.8], [5.8, 2.8], [9.7, 2.6]], [-2.8, 0, 2.8]);
  },
  posttower: (g) => {
    const s0 = 0xd6c8a8;
    g.box(0, 0, 0, 7.8, 30, 7.8, s0).box(0, 0, 0, 8.4, 1.4, 8.4, SMOKE).box(0, 30, 0, 8.8, 0.8, 8.8, PALE).cyl(0, 30.8, 0, 3.5, 3.3, 9.4, 8, s0, 0, 0, false).cyl(0, 40.2, 0, 3.9, 3.9, 0.5, 8, PALE).cyl(0, 40.7, 0, 3.3, 0, 11.6, 8, SLATE).box(0, 51.6, 0, 0.18, 2, 0.18, GOLD).ball(0, 53.3, 0, 0.35, 0.35, 0.35, GOLD);
    for (const y of [8, 15, 22.4]) g.box(0, y, 0, 8.1, 0.4, 8.1, PALE);
    clocks(g, 26.4, 3.98, 1.7);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) turret(g, s * 3.8, 26, t * 3.8, 0.62, 7.4, 3.6, PALE);
      for (const x of [-1.6, 1.6]) for (const y of [9.6, 16.8]) {
        framed(g, x, y, s * 3.9, 1.3, 3);
        framed(g, s * 3.9, y, x, 1.3, 3, true);
      }
      lancet(g, 0, 33.4, s * 3.16, 1.4, 4, DARK, false, 0.2);
      lancet(g, s * 3.38, 33.4, 0, 1.4, 4, DARK, true, 0.2);
    }
    arch(g, 0, 1.4, 3.98, 3, 3.4, PALE, false, 0.2);
    arch(g, 0, 1.4, 4.06, 2.2, 3.3, DARK, false, 0.2);
  },

  // Only a roof to stand under when it rains. What really stands there belongs to its architects.
  openhall: (g) => {
    g.roof(0, 5.2, 0, 19.6, 3.6, 15.6, SMOKE, 0, WOOD).box(0, 4.8, 0, 19.2, 0.4, 15.2, WOOD);
    for (const x of [-8.6, 0, 8.6]) for (const s of [-1, 1]) g.box(x, 0, s * 6.6, 0.6, 4.8, 0.6, WOOD).box(x, 0, s * 6.6, 0.9, 0.5, 0.9, GREY).limb(x, 3.4, s * 6.4, x, 4.8, s * 5, 0.14, WOOD, 0.14);
  },
  // The gate of the old fish market, with Neptune over the Scheldt and the Leie.
  fishgate: (g) => {
    g.box(0, 0, -0.2, 9.4, 8.6, 2.2, PALE).box(0, 0, -0.1, 9.8, 0.9, 2.6, GREY).box(0, 8.6, 0, 10.2, 0.7, 3, STONE).box(0, 9.3, -0.2, 6, 1.6, 1.8, PALE);
    arch(g, 0, 0, 0.96, 4, 4, STONE, false, 0.2);
    arch(g, 0, 0, 1.04, 3.1, 3.8, DARK, false, 0.2);
    for (const s of [-1, 1]) {
      for (const x of [2.9, 4.2]) g.box(s * x, 0.9, 1.1, 0.7, 7.2, 0.5, WHITE).box(s * x, 8.1, 1.15, 0.9, 0.5, 0.7, STONE);
      g.ball(s * 3.2, 9.9, 0.3, 1.2, 0.5, 0.6, WHITE).ball(s * 2.2, 10.5, 0.4, 0.4, 0.5, 0.4, WHITE);
    }
    g.ball(0, 6.8, 1.1, 0.8, 0.8, 0.2, GOLD);
    figure(g, 0, 10.9, 0, 2.6, WHITE);
    g.limb(0.8, 10.9, 0.2, 0.8, 14, 0.2, 0.08, GOLD, 0.08).box(0.8, 13.9, 0.2, 0.7, 0.12, 0.12, GOLD);
  },
  // In the middle of the bridge: Saint Michael above a lantern.
  bridgelantern: (g) => {
    g.box(0, 0, 0, 1.4, 1.5, 1.4, GREY).box(0, 1.5, 0, 0.9, 2.2, 0.9, STONE, 0, 0, 0.7).box(0, 3.7, 0, 1.3, 0.25, 1.3, PALE);
    for (const s of [-1, 1]) g.box(s * 0.62, 3.2, 0, 0.36, 0.5, 0.36, 0xffe9b0, 0, 4).box(s * 0.62, 3.7, 0, 0.1, 0.3, 0.1, DARK);
    figure(g, 0, 3.95, 0, 2.1, GREEN);
    for (const s of [-1, 1]) g.limb(0, 5.3, -0.1, s * 0.6, 6.1, -0.35, 0.2, GREEN);
  },
};
