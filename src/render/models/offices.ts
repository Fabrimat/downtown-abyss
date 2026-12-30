/**
 * The Department at home: motor pool, heliport, foundry for corks, and the headquarters with the two wings, the archive
 * and the tower. All of them are cream and navy with a yellow band, and wear on the roof what they are for, since that is
 * what one sees of them. Their fronts look at +z.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, ICE, LAMP, LIGHT, PANES, RED, STEEL, STONE, T, WHITE, WINDOWS, WOOD, YELLOW, cooler, nameboard, rim, vents, type P } from './parts';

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

/** Where something flat is put: `u` to the right, `v` up, and `h` out of the wall or the roof. */
type Onto = (u: number, v: number, h: number) => P;
/** On a wall that looks at +z, or on one that is turned by quarters. */
const wall = (y: number, z: number, turn: -1 | 0 | 1 = 0): Onto => (turn ? (u, v, h) => [turn * (z + h), y + v, -turn * u] : (u, v, h) => [u, y + v, z + h]);
const roof = (x: number, y: number, z: number): Onto => (u, v, h) => [x + u, y + h, z - v];

/** A flat drum of `n` corners with its face at `h`. */
function drum(g: Geo, on: Onto, r: number, h: number, n: number, hex: number, glow = 0): void {
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * TAU, ((k + 1) / n) * TAU];
    const [p, q] = [[Math.cos(a) * r, Math.sin(a) * r], [Math.cos(b) * r, Math.sin(b) * r]] as const;
    g.tri3(on(0, 0, h), on(p[0], p[1], h), on(q[0], q[1], h), hex, glow);
    g.tri3(on(p[0], p[1], h), on(p[0], p[1], 0), on(q[0], q[1], 0), hex, 0).tri3(on(p[0], p[1], h), on(q[0], q[1], 0), on(q[0], q[1], h), hex, 0);
  }
}

/** Flat pieces with corners against the clock. */
function flat(g: Geo, on: Onto, h: number, hex: number, ...corners: readonly (readonly [u: number, v: number])[]): void {
  for (let k = 1; k + 1 < corners.length; k++) g.tri3(on(...corners[0]!, h), on(...corners[k]!, h), on(...corners[k + 1]!, h), hex, 0);
}

/** The emblem of the Department: a house on its way down. */
function emblem(g: Geo, on: Onto, r: number): void {
  drum(g, on, r, 0.3, 24, YELLOW);
  drum(g, on, r * 0.86, 0.4, 24, LIGHT, LAMP);
  const [c, s] = [Math.cos(0.36), Math.sin(0.36)];
  const at = (u: number, v: number): [number, number] => [(u * c - v * s + 0.04) * r, (u * s + v * c + 0.02) * r];
  flat(g, on, 0.44, WHITE, at(-0.33, -0.4), at(0.33, -0.4), at(0.33, 0.16), at(-0.33, 0.16));
  flat(g, on, 0.48, RED, at(-0.46, 0.14), at(0.46, 0.14), at(0, 0.6));
  flat(g, on, 0.48, NAVY, at(-0.12, -0.24), at(0.12, -0.24), at(0.12, 0.04), at(-0.12, 0.04));
  // The ground, which gives way in the middle.
  const ground = Array.from({ length: 11 }, (_, k): [number, number] => [Math.cos(Math.PI + 0.2 + (k / 10) * (Math.PI - 0.4)) * r * 0.86, Math.sin(Math.PI + 0.2 + (k / 10) * (Math.PI - 0.4)) * r * 0.86]);
  flat(g, on, 0.52, NAVY, [0, -0.36 * r], ...ground);
}

/** It shows five to five. */
function clock(g: Geo, on: Onto, r: number): void {
  drum(g, on, r, 0.4, 24, NAVY);
  drum(g, on, r * 0.9, 0.5, 24, LIGHT, LAMP);
  const hand = (turn: number, from: number, to: number, wide: number, h: number, hex: number): void => {
    const [c, s] = [Math.sin(turn) * r, Math.cos(turn) * r];
    flat(g, on, h, hex, [c * from + s * wide, s * from - c * wide], [c * to + s * wide, s * to - c * wide], [c * to - s * wide, s * to + c * wide], [c * from - s * wide, s * from + c * wide]);
  };
  for (let k = 0; k < 12; k++) hand((k / 12) * TAU, k % 3 ? 0.76 : 0.66, 0.84, k % 3 ? 0.025 : 0.045, 0.54, NAVY);
  hand((4.92 / 12) * TAU, -0.08, 0.5, 0.055, 0.58, NAVY);
  hand((55 / 60) * TAU, -0.12, 0.74, 0.035, 0.62, RED);
}

/** A block on a corner that ends in a yellow point. */
function pylon(g: Geo, x: number, y: number, z: number, w: number, h: number): void {
  g.box(x, y, z, w, h, w, CREAM).box(x, y + h, z, w + 0.3, 0.3, w + 0.3, NAVY).box(x, y + h + 0.3, z, w, w * 0.9, w, YELLOW, 0, 0, 0.04);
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
    g.box(0, 0, -6.1, 17, 5.6, 0.34, CREAM);
    for (const s of [-1, 1]) g.box(s * 8.3, 0, 0, 0.4, 5.6, 12.6, CREAM).box(s * 6.6, 0, 6.2, 3.4, 5, 0.24, STEEL).box(s * 8.52, 0, 0, 0.06, 1.1, 12.5, NAVY);
    g.box(0, 0.02, 0, 16.2, 0.18, 12, 0x8b8f96).box(0, 5.6, 0, 17.2, 0.8, 12.8, YELLOW).box(0, 6.4, 0, 16.6, 0.2, 12.2, 0x6a6e78);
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
      g.box(x - 1.56, 6.2, 0, 0.1, 1.8, 11.1, ICE, 0, WINDOWS);
    }
    g.cyl(6, 6, -4, 1.35, 0.95, 10.4, 10, 0xb5654a).cyl(6, 14, -4, 1.12, 1.08, 0.9, 10, CREAM).cyl(6, 16.4, -4, 1.1, 1.1, 0.5, 10, DARK);
    cork(g, 5.6, 6.2, 2.4, 2.3, 3.6);
    g.box(-4, 0, 6.3, 4.6, 4, 0.2, DARK).box(-4, 0.2, 6.36, 3.8, 3.2, 0.14, EMBER, 0, ALWAYS);
    gate(g, 3.6, 6.32, 4.6, 4.2);
    nameboard(g, 0, 5.12, 6.4, 7, NAVY, YELLOW);
  },
  bigcork: (g) => cork(g, 0, 0, 0, 1.95, 3),
  // A window on every side, for whoever looks at papers, and a barrier that is up as long as nobody has a complaint.
  guardhut: (g) => {
    g.box(0, 0, 0, 2.1, 1.1, 2, NAVY).box(0, 1.1, 0, 2, 1.2, 1.9, GLASS, 0, LAMP).box(0, 2.3, 0, 2.4, 0.25, 2.2, YELLOW).box(0, 2.55, 0, 2, 0.12, 1.8, CREAM);
    g.box(0, 2.67, 0, 0.36, 0.3, 0.36, ORANGE, 0, ALWAYS);
    for (const x of [-1, 1]) for (const z of [-0.95, 0.95]) g.box(x, 1.1, z, 0.12, 1.2, 0.12, CREAM);
    g.box(1.5, 0, 0.6, 0.44, 1, 0.44, YELLOW);
    for (let k = 0; k < 6; k++) g.box(1.5, 1 + k * 0.75, 0.6, 0.16, 0.75, 0.12, k % 2 ? WHITE : RED);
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
  // Rows of windows with somebody behind each, a storey more on the roof, and banners at the end that looks at the square.
  hqwing: (g) => {
    g.box(0, 0, 0, 14.8, 1.8, 26, NAVY);
    for (let k = 0; k < 4; k++) g.box(0, 1.8 + k * 3.1, 0, 14.2, 1.2, 25.4, CREAM).box(0, 3 + k * 3.1, 0, 13.8, 1.9, 25, GLASS, 0, WINDOWS);
    // Piers from top to bottom hold it together.
    for (const s of [-1, 1]) {
      for (const x of [-3.4, 3.4]) g.box(x, 1.8, s * 12.62, 1.2, 12.4, 0.5, CREAM);
      for (let k = 0; k < 5; k++) g.box(s * 7.02, 1.8, -8.4 + k * 4.2, 0.5, 12.4, 1.1, CREAM);
      for (const z of [-11.5, 11.5]) g.box(s * 6.1, 1.8, z, 2.5, 12.4, 2.9, CREAM);
    }
    g.box(0, 14.1, 0, 14.96, 0.4, 26.2, LIGHT, 0, LAMP).box(0, 14.5, 0, 15, 0.8, 26.4, YELLOW).box(0, 15.3, 0, 14.6, 0.1, 26, ROOF);
    for (const s of [-1, 1]) for (const z of [-11.6, 11.6]) pylon(g, s * 6, 15.4, z, 2, 1);
    g.box(0, 15.4, -0.4, 10.6, 2.2, 19.6, 0x5b6c90, 0, WINDOWS).box(0, 17.6, -0.4, 11.2, 0.5, 20.2, CREAM);
    emblem(g, roof(0, 18.1, 3.6), 4.6);
    for (const x of [-2.8, 2.8]) cooler(g, x, 18.1, -7.4, 1.9);
    vents(g, -1, 18.1, -4, 4);
    g.box(0, 0, 13, 4.2, 5.2, 0.24, CREAM).box(0, 0, 13.06, 3, 4.6, 0.24, LIGHT, 0, LAMP).box(0, 0, 13.14, 0.2, 4.5, 0.16, NAVY);
    for (const s of [-1, 1]) g.box(s * 5.6, 4.4, 13.02, 2, 9, 0.14, RED).box(s * 5.6, 5.4, 13.08, 1.1, 0.5, 0.14, YELLOW).box(s * 5.6, 10.6, 13.08, 1.1, 1.1, 0.14, YELLOW);
  },
  // Broad stairs, a row of columns, and behind it paper up to the ceiling, under a glass roof so that one sees it.
  hqarchive: (g) => {
    for (let k = 0; k < 5; k++) g.box(0, k * 0.5, -k * 0.375, 23.9 - k * 0.1, 0.5, 12 - k * 0.75, k % 2 ? CREAM : STONE);
    // Whoever comes up here has read the opening hours.
    for (const s of [-1, 1]) g.box(s * 11.12, 0, 4.2, 1.6, 3.4, 3.7, NAVY).box(s * 11.1, 3.4, 4.2, 1.9, 0.3, 3.9, YELLOW).ball(s * 11.1, 4.5, 4.2, 0.85, 0.85, 0.85, LIGHT, 0, LAMP);
    g.box(0, 2.5, -2.7, 23, 8.6, 6.4, CREAM);
    for (const x of [-5.85, 0, 5.85]) g.box(x, 2.5, 0.52, 2.6, 6.2, 0.2, LIGHT, 0, LAMP).box(x, 2.5, 0.6, 0.18, 6.1, 0.16, NAVY).box(x, 6, 0.6, 2.5, 0.18, 0.12, NAVY);
    for (const x of [-10.2, -7.3, -4.4, -1.5, 1.5, 4.4, 7.3, 10.2]) g.box(x, 2.5, 1.9, 1.8, 0.4, 1.8, STONE).cyl(x, 2.9, 1.9, 0.74, 0.62, 7.6, 10, WHITE, 0, 0, false).box(x, 10.5, 1.9, 1.7, 0.6, 1.7, STONE);
    g.box(0, 11.1, -1.5, 23.8, 1.5, 8.9, CREAM).box(0, 12.6, -1.5, 24.1, 0.4, 9, YELLOW).box(0, 13, -1.5, 23.4, 0.1, 8.4, STONE);
    // The name, for those who doubt.
    g.box(0, 11.25, 2.96, 17, 1.15, 0.14, NAVY);
    for (let k = 0; k < 20; k++) if (k !== 10 && k !== 13) g.box(-7.98 + k * 0.84, 11.5, 3.02, 0.5, k % 4 === 0 ? 0.72 : 0.56, 0.12, YELLOW, 0, ALWAYS);
    for (let k = 0; k < 7; k++) {
      const x = -9.6 + k * 3.2;
      g.box(x, 13.1, -1.5, 1.9, 1, 6.8, WOOD);
      for (let i = 0; i < 3; i++) g.box(x + (i % 2 ? 0.25 : -0.2), 14.1, -3.7 + i * 2.2, 1.2, 0.26 + ((i * 7 + k * 3) % 4) * 0.14, 1.5, WHITE);
    }
    for (const s of [-1, 1]) g.box(0, 13, -1.5 + s * 4.25, 23.6, 1.9, 0.2, ICE, 0, PANES).box(s * 11.75, 13, -1.5, 0.2, 1.9, 8.2, ICE, 0, PANES);
    // Of the roof itself only the frame, or nobody would see what is below.
    for (let k = 0; k <= 7; k++) g.box(-11.6 + k * 3.314, 14.9, -1.5, 0.18, 0.2, 8.6, WHITE);
    for (const z of [-5.7, -1.5, 2.7]) g.box(0, 15, z, 23.7, 0.2, 0.22, WHITE);
  },
  // Every floor a little smaller, the emblem and a clock that both can be read from the next district, and on top the
  // stamp that everything here is about.
  hqtower: (g) => {
    g.box(0, 0, 0, 24, 2.4, 18, NAVY).box(0, 2.4, 0, 23.2, 10.2, 17.2, CREAM);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) g.box(s * 11.6, 4, -5.1 + k * 3.4, 0.24, 7.2, 1.7, GLASS, 0, WINDOWS);
      for (let k = 0; k < 6; k++) g.box(-8.5 + k * 3.4, 4, s * 8.6, 1.7, 7.2, 0.24, GLASS, 0, WINDOWS);
    }
    g.box(0, 12.2, 0, 23.7, 0.4, 17.7, LIGHT, 0, LAMP).box(0, 12.6, 0, 24.2, 1, 18.2, YELLOW).box(0, 13.6, 0, 23.8, 0.1, 17.8, ROOF);
    for (const x of [-10.2, 10.2]) for (const z of [-7.2, 7.2]) pylon(g, x, 13.7, z, 3, 3.4);
    const steps = [[13.7, 18.5, 19.4, 14.4, 5, 4], [32.2, 13, 15.6, 11.4, 4, 3], [45.2, 8, 12, 8.8, 3, 3]] as const;
    for (const [y, h, w, d, n, m] of steps) {
      g.box(0, y, 0, w, h - 1.5, d, 0x5b6c90, 0, WINDOWS);
      // Heavy piers, with the windows between them, and the heaviest on the corners.
      for (const s of [-1, 1]) {
        for (let k = 1; k < n; k++) g.box(-w / 2 + (k * w) / n, y, s * (d / 2), 1.3, h - 1.5, 0.7, CREAM);
        for (let k = 1; k < m; k++) g.box(s * (w / 2), y, -d / 2 + (k * d) / m, 0.7, h - 1.5, 1.3, CREAM);
        for (const z of [-1, 1]) g.box(s * (w / 2 - 0.7), y, z * (d / 2 - 0.7), 2.4, h - 1.5, 2.4, CREAM);
      }
      g.box(0, y + h - 1.5, 0, w + 1.2, 0.5, d + 1.2, LIGHT, 0, LAMP).box(0, y + h - 1, 0, w + 1.8, 0.9, d + 1.8, YELLOW).box(0, y + h - 0.1, 0, w + 1.4, 0.1, d + 1.4, ROOF);
    }
    for (const [y, x, z, w] of [[32.2, 9.1, 6.6, 1.9], [45.2, 7.3, 5.2, 1.6]] as const) for (const s of [-1, 1]) for (const t of [-1, 1]) pylon(g, s * x, y, t * z, w, 2);
    for (const turn of [-1, 0, 1] as const) {
      clock(g, wall(24.6, turn ? 10 : 7.5, turn), 5.4);
      emblem(g, wall(38.3, turn ? 8.1 : 6, turn), 4.6);
    }
    g.box(0, 53.25, 0, 12.8, 1, 10, STONE);
    stamp(g, 54.25, 3.4);
    g.box(0, 67.9, 0, 0.4, 0.5, 0.4, RED, 0, ALWAYS);
  },
};
