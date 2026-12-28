/**
 * The Department at home: motor pool, heliport, foundry for corks, and the headquarters with the two wings, the archive
 * and the tower. All of them are cream and navy with a yellow band, and wear on the roof what they are for, since that is
 * what one sees of them. Their fronts look at +z.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, ICE, LAMP, LIGHT, PANES, RED, STEEL, STONE, T, WHITE, WINDOWS, WOOD, YELLOW, cooler, nameboard, rim, vents } from './parts';

type Key = Extract<ArchKey, 'motorhall' | 'helihangar' | 'corkworks' | 'bigcork' | 'guardhut' | 'flagpole' | 'bigstamp' | 'hqwing' | 'hqarchive' | 'hqtower'>;

const NAVY = 0x3b4a6b;
const ROOF = 0xb4bac4;
const CORK = 0xd9a86c;
const DARKCORK = 0xb98552;
const ORANGE = 0xf08a2c;
const EMBER = 0xff9a3c;

/** Walls with a navy foot and a yellow band below the edge of the roof. */
function hall(g: Geo, w: number, h: number, d: number): void {
  g.box(0, 0, 0, w, 1.1, d, NAVY).box(0, 1.1, 0, w - 0.1, h - 2, d - 0.1, CREAM).box(0, h - 0.9, 0, w, 0.7, d, YELLOW).box(0, h - 0.2, 0, w - 0.1, 0.2, d - 0.1, ROOF);
  rim(g, 0, h, 0, w, d, WHITE, 0);
}

/** A gate that rolls up, with an orange lamp over it. */
function gate(g: Geo, x: number, z: number, w: number, h: number): void {
  g.box(x, 0, z, w, h, 0.14, STEEL);
  for (let y = 0.5; y < h - 0.2; y += 0.7) g.box(x, y, z + 0.05, w - 0.2, 0.12, 0.12, DARK);
  g.box(x, h + 0.15, z + 0.12, 0.5, 0.3, 0.3, ORANGE, 0, ALWAYS);
}

/** A cork with a painted band, a hoop, and an eye for the cable. `r` at its upper end. */
function cork(g: Geo, x: number, y: number, z: number, r: number, h: number): void {
  g.cyl(x, y, z, r * 0.8, r * 0.88, h * 0.45, 14, CORK).cyl(x, y + h * 0.45, z, r * 0.9, r * 0.93, h * 0.18, 14, RED).cyl(x, y + h * 0.63, z, r * 0.91, r, h * 0.37, 14, CORK);
  for (const [a, b] of [[0.5, 0.2], [-0.3, 0.5], [-0.5, -0.35], [0.25, -0.5]] as const) g.cyl(x + a * r, y + h - 0.02, z + b * r, r * 0.12, r * 0.1, 0.06, 5, DARKCORK);
  g.box(x, y + h, z, r * 0.34, r * 0.3, r * 0.12, STEEL);
}

/** The round seal of the Department, lying on a roof: a hole with a line through it. */
function seal(g: Geo, x: number, y: number, z: number, r: number): void {
  g.cyl(x, y, z, r, r, 0.18, 20, YELLOW).cyl(x, y + 0.18, z, r * 0.84, r * 0.84, 0.08, 20, CREAM).cyl(x, y + 0.26, z, r * 0.56, r * 0.56, 0.08, 18, NAVY);
  g.box(x, y + 0.34, z, r * 1.5, 0.12, r * 0.24, RED);
}

/** The handle of a stamp, and the wide foot with the ink below it. */
function stamp(g: Geo, y: number, s: number): void {
  g.box(0, y, 0, 3 * s, 0.35 * s, 2.5 * s, RED).box(0, y + 0.35 * s, 0, 3.2 * s, 0.9 * s, 2.7 * s, WOOD, 0, 0, 0.8);
  g.cyl(0, y + 1.25 * s, 0, 0.75 * s, 0.42 * s, 0.7 * s, 10, WOOD).cyl(0, y + 1.95 * s, 0, 0.42 * s, 0.6 * s, 0.9 * s, 10, WOOD).ball(0, y + 3.3 * s, 0, 0.82 * s, 0.75 * s, 0.82 * s, WOOD);
}

export const OFFICES: Record<Key, (g: Geo) => void> = {
  // Three gates, and on the roof a drum in stripes that nobody can mistake.
  motorhall: (g) => {
    hall(g, 17, 6, 12.6);
    for (const x of [-5.4, 0, 5.4]) gate(g, x, 6.32, 4.2, 4);
    nameboard(g, 0, 5.12, 6.4, 7, NAVY, YELLOW);
    const r = [0.7, 1.15, 1.4, 1.35, 1, 0.6];
    g.box(-1.6, 6.2, -0.6, 7.4, 0.4, 2.6, NAVY);
    for (let k = 0; k < r.length; k++) g.roll(-4.4 + k * 1.1, 7.8, -0.6, r[k]!, 1.1, 10, k % 2 ? CREAM : ORANGE, 0, true);
    cooler(g, 5.6, 6.2, -3, 1.6);
    vents(g, 4.2, 6.2, 2.6, 4);
    for (const s of [-1, 1]) g.box(s * 8.5, 2, 0, 0.08, 2, 9, GLASS, 0, WINDOWS);
  },
  // Wide doors that stand open, a roof one could land on, and the cabin of those who say when.
  helihangar: (g) => {
    g.box(0, 0, -6.1, 17, 5.6, 0.4, CREAM);
    for (const s of [-1, 1]) g.box(s * 8.3, 0, 0, 0.4, 5.6, 12.6, CREAM).box(s * 6.6, 0, 6.2, 3.4, 5, 0.24, STEEL).box(s * 8.52, 0, 0, 0.06, 1.1, 12.6, NAVY);
    g.box(0, 0.02, 0, 16.2, 0.06, 12, 0x8b8f96).box(0, 5.6, 0, 17.2, 0.8, 12.8, YELLOW).box(0, 6.4, 0, 16.6, 0.2, 12.2, 0x6a6e78);
    // The one that is being repaired stands inside.
    g.box(0, 0.7, 0.6, 1.8, 1.7, 3.4, WHITE, T, 0, 0.8).box(0, 1.5, 2, 1.5, 0.8, 0.8, GLASS).box(0, 1.5, -2.4, 0.4, 0.5, 3, WHITE, T);
    // The letter.
    for (const s of [-1, 1]) g.box(s * 1.5 - 2.4, 6.6, 0.4, 0.9, 0.06, 6, WHITE);
    g.box(-2.4, 6.6, 0.4, 2.2, 0.06, 0.9, WHITE);
    for (const [x, z] of [[-7.9, 5.6], [2.9, 5.6], [-7.9, -5.6], [2.9, -5.6]] as const) g.box(x, 6.6, z, 0.3, 0.22, 0.3, RED, 0, ALWAYS);
    g.box(5.8, 6.6, -2, 4.4, 1.2, 4.4, CREAM).box(5.8, 7.8, -2, 4.7, 1.2, 4.7, 0x4f8c9c, 0, LAMP).box(5.8, 9, -2, 5, 0.3, 5, NAVY).box(5.8, 9.3, -2, 0.12, 1.3, 0.12, STEEL);
    nameboard(g, 0, 5.7, 6.44, 7, NAVY, YELLOW);
  },
  // A furnace that never goes out, a chimney, and the largest cork of all as a sign.
  corkworks: (g) => {
    hall(g, 16.6, 6, 12.6);
    // Light from the north, as every workshop wants it.
    for (const x of [-6.2, -2.6, 1]) {
      g.sheet([x - 1.6, 6.2, 5.6], [x + 1.6, 6.2, 5.6], [x - 1.6, 8, 5.6], CREAM).sheet([x - 1.6, 6.2, -5.6], [x - 1.6, 8, -5.6], [x + 1.6, 6.2, -5.6], CREAM);
      g.sheet([x - 1.6, 8, 5.6], [x + 1.6, 6.2, 5.6], [x + 1.6, 6.2, -5.6], ROOF).sheet([x - 1.6, 8, 5.6], [x + 1.6, 6.2, -5.6], [x - 1.6, 8, -5.6], ROOF);
      g.box(x - 1.56, 6.2, 0, 0.1, 1.8, 11.2, ICE, 0, WINDOWS);
    }
    g.cyl(6, 6, -4, 1.35, 0.95, 10.4, 10, 0xb5654a).cyl(6, 14, -4, 1.12, 1.08, 0.9, 10, CREAM).cyl(6, 16.4, -4, 1.1, 1.1, 0.5, 10, DARK);
    cork(g, 5.6, 6.2, 2.4, 2.3, 3.6);
    g.box(-4, 0, 6.3, 4.6, 4, 0.2, DARK).box(-4, 0.2, 6.36, 3.8, 3.2, 0.14, EMBER, 0, ALWAYS);
    gate(g, 3.6, 6.32, 4.6, 4.2);
    nameboard(g, 0, 5.12, 6.4, 7, NAVY, YELLOW);
  },
  bigcork: (g) => cork(g, 0, 0, 0, 1.95, 3),
  // A window on every side, for whoever looks at papers.
  guardhut: (g) => {
    g.box(0, 0, 0, 2.1, 1.1, 2, NAVY).box(0, 1.1, 0, 2, 1.2, 1.9, GLASS, 0, LAMP).box(0, 2.3, 0, 2.4, 0.25, 2.2, YELLOW).box(0, 2.55, 0, 2, 0.12, 1.8, CREAM);
    g.box(0, 2.67, 0, 0.36, 0.3, 0.36, ORANGE, 0, ALWAYS);
    for (const x of [-1, 1]) for (const z of [-0.95, 0.95]) g.box(x, 1.1, z, 0.12, 1.2, 0.12, CREAM);
  },
  flagpole: (g) => {
    g.cyl(0, 0, 0, 0.3, 0.24, 0.3, 8, STONE).cyl(0, 0.3, 0, 0.09, 0.06, 8.4, 6, CREAM).ball(0, 8.8, 0, 0.16, 0.16, 0.16, YELLOW);
    // It hangs in two folds, or it would be a board.
    for (const [x0, z0, x1, z1] of [[0.05, 0, 0.8, 0.22], [0.8, 0.22, 1.5, -0.1], [1.5, -0.1, 2.2, 0.14]] as const) g.sheet([x0, 7, z0], [x1, 7, z1], [x1, 8.5, z1], WHITE, T).sheet([x0, 7, z0], [x1, 8.5, z1], [x0, 8.5, z0], WHITE, T);
  },
  // In bronze it would have cost more than the building behind it.
  bigstamp: (g) => {
    g.box(0, 0, 0, 3.4, 0.5, 3, STONE).box(0, 0.5, 0, 3.1, 0.3, 2.7, CREAM);
    stamp(g, 0.8, 1);
  },
  // Rows of windows with somebody behind each, and coolers on the roof.
  hqwing: (g) => {
    g.box(0, 0, 0, 14.6, 1.6, 19.6, NAVY);
    for (let k = 0; k < 4; k++) g.box(0, 1.6 + k * 2.9, 0, 14.4, 1.1, 19.4, CREAM).box(0, 2.7 + k * 2.9, 0, 14, 1.8, 19, GLASS, 0, WINDOWS);
    // Piers from top to bottom hold it together.
    for (const s of [-1, 1]) {
      for (let k = 0; k <= 4; k++) g.box(-7 + k * 3.5, 1.6, s * 9.62, 0.6, 11.6, 0.24, CREAM);
      for (let k = 0; k <= 5; k++) g.box(s * 7.12, 1.6, -9.3 + k * 3.72, 0.24, 11.6, 0.6, CREAM);
    }
    g.box(0, 13.2, 0, 14.8, 0.7, 19.8, YELLOW).box(0, 13.9, 0, 14.3, 0.1, 19.3, ROOF);
    rim(g, 0, 14, 0, 14.8, 19.8, CREAM);
    cooler(g, -3.4, 14, -5, 2);
    cooler(g, 3.4, 14, -5, 2);
    vents(g, -4.6, 14, 6, 4);
    seal(g, 1.4, 14, 2.6, 3.2);
    g.box(0, 0, 9.86, 3, 2.6, 0.2, LIGHT, 0, LAMP);
  },
  // Paper up to the ceiling, and a glass roof so that one sees it.
  hqarchive: (g) => {
    g.box(0, 0, 0, 18, 1, 11, NAVY).box(0, 1, 0, 17.8, 5.2, 10.8, CREAM).box(0, 6.2, 0, 18.2, 0.6, 11.2, YELLOW);
    g.box(0, 6.8, 0, 17.4, 0.1, 10.4, STONE);
    for (let k = 0; k < 6; k++) {
      const x = -6.9 + k * 2.76;
      g.box(x, 6.9, 0, 1.7, 1, 8.8, WOOD);
      for (let i = 0; i < 4; i++) g.box(x + (i % 2 ? 0.25 : -0.2), 7.9, -3.3 + i * 2.2, 1.1, 0.24 + ((i * 7 + k * 3) % 4) * 0.14, 1.5, WHITE);
    }
    for (const s of [-1, 1]) g.box(0, 6.8, s * 5.3, 17.8, 1.7, 0.2, ICE, 0, PANES).box(s * 8.8, 6.8, 0, 0.2, 1.7, 10.4, ICE, 0, PANES);
    // Of the roof itself only the frame, or nobody would see what is below.
    for (let k = 0; k <= 6; k++) g.box(-8.8 + k * 2.93, 8.5, 0, 0.18, 0.2, 10.9, WHITE);
    for (const z of [-5.3, 0, 5.3]) g.box(0, 8.6, z, 17.9, 0.2, 0.22, WHITE);
    // The way in, between columns.
    for (const x of [-6, -3, 3, 6]) g.cyl(x, 0, 5.5, 0.4, 0.34, 6.2, 9, WHITE);
    g.box(0, 0, 5.46, 4, 4, 0.14, LIGHT, 0, LAMP).box(0, 0, 5.52, 0.16, 4, 0.12, NAVY);
    nameboard(g, 0, 4.7, 5.52, 8, NAVY, YELLOW);
  },
  // Every floor a little smaller, a stamp on top, and a face that is never satisfied.
  hqtower: (g) => {
    g.box(0, 0, 0, 19, 4, 18.6, NAVY).box(0, 0.4, 9.32, 9, 3.2, 0.1, LIGHT, 0, LAMP);
    const steps = [[4, 13.2, 17.4], [17.2, 9.6, 14.6], [26.8, 6, 11.6]] as const;
    for (const [y, h, w] of steps) {
      g.box(0, y, 0, w, h - 0.8, w - 0.4, 0x5b6c90, 0, WINDOWS);
      // Cream piers, with the windows between them.
      for (let k = 0; k <= 4; k++) {
        const x = -w / 2 + 0.3 + (k * (w - 0.6)) / 4;
        for (const s of [-1, 1]) g.box(x, y, s * (w / 2 - 0.1), 0.8, h - 0.8, 0.4, CREAM).box(s * (w / 2 + 0.06), y, x * ((w - 0.8) / w), 0.4, h - 0.8, 0.8, CREAM);
      }
      g.box(0, y + h - 0.8, 0, w + 0.8, 0.8, w + 0.4, YELLOW).box(0, y + h, 0, w + 0.2, 0.06, w - 0.2, ROOF);
    }
    for (const s of [-1, 1]) for (const z of [-7.6, 7.6]) cooler(g, s * 7.6, 17.26, z, 0.9);
    // The clock over the gate shows five to five.
    g.roll(0, 23, 7.3, 2, 0.24, 18, CREAM).roll(0, 23, 7.38, 1.7, 0.24, 18, WHITE);
    g.limb(0, 23, 7.56, Math.cos(TAU * 0.33) * 1.4, 23 + Math.sin(TAU * 0.33) * 1.4, 7.56, 0.12, DARK, 0.08).limb(0, 23, 7.58, 0.55, 22.2, 7.58, 0.14, DARK, 0.1);
    nameboard(g, 0, 15.2, 8.86, 11, NAVY, YELLOW);
    g.box(0, 32.8, 0, 8.6, 0.8, 8, STONE);
    stamp(g, 33.6, 1.8);
  },
};
