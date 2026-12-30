/** The technical school at Via Ugo Bassi in Messina: the brick hall with its entrance, and the wings beside it. The front is towards +z. */
import type { Geo } from '../geometry';
import { DARK, GLASS, LAMP, STEEL } from './parts';

const BRICK = 0x9a4a37;
/** The joints between the thin, flat rows of bricks. */
const JOINT = 0x86402f;
const BAND = 0xf0e6cd;
const RIB = 0xe9dfc4;
const SHADE = 0xcfc3a4;
const GREEN = 0x1f4d42;
const RUST = 0xcf5533;
const PILLAR = 0xe9a93c;
const UPRIGHT = 0xe8e6e0;
const ROOF = 0xb9b1a4;
const INK = 0x2b3040;

/** The letters of the name as strokes on a net of 4 by 6. */
const LETTERS: Record<string, readonly (readonly [number, number, number, number])[]> = {
  I: [[2, 0, 2, 6], [1.2, 0, 2.8, 0], [1.2, 6, 2.8, 6]],
  '.': [[1.7, 0.2, 2.3, 0.2]],
  S: [[4, 5.2, 3, 6], [3, 6, 1, 6], [1, 6, 0, 5], [0, 5, 0, 4], [0, 4, 4, 2.2], [4, 2.2, 4, 1], [4, 1, 3, 0], [3, 0, 1, 0], [1, 0, 0, 0.8]],
  V: [[0, 6, 2, 0], [2, 0, 4, 6]],
  E: [[0, 0, 0, 6], [0, 6, 3.6, 6], [0, 3.1, 3, 3.1], [0, 0, 3.6, 0]],
  R: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 4, 5], [4, 5, 3, 3], [3, 3, 0, 3], [2, 3, 4, 0]],
  O: [[1.2, 0, 0, 1.4], [0, 1.4, 0, 4.6], [0, 4.6, 1.2, 6], [1.2, 6, 2.8, 6], [2.8, 6, 4, 4.6], [4, 4.6, 4, 1.4], [4, 1.4, 2.8, 0], [2.8, 0, 1.2, 0]],
  N: [[0, 0, 0, 6], [0, 6, 4, 0], [4, 0, 4, 6]],
  A: [[0, 0, 2, 6], [2, 6, 4, 0], [0.8, 2, 3.2, 2]],
  T: [[2, 0, 2, 6], [0, 6, 4, 6]],
};

/** Words with their middle at `x`, so many metres high, flat on a wall at `z`. */
function write(g: Geo, text: string, x: number, y: number, z: number, high: number): void {
  const unit = high / 6;
  const step = (c: string): number => (c === '.' ? 2 : c === ' ' ? 3.6 : c === 'I' ? 3.6 : 5.6) * unit;
  let at = x - [...text].reduce((n, c) => n + step(c), 0) / 2;
  for (const c of text) {
    for (const [ax, ay, bx, by] of LETTERS[c] ?? []) {
      const d = Math.hypot(bx - ax, by - ay);
      // Along the stroke and across it, a little longer than the stroke so that corners close.
      const [ux, uy] = [((bx - ax) / d) * 0.35, ((by - ay) / d) * 0.35];
      const p = (u: number, v: number, s: number, q: number): number[] => [at + (u + ux * s - uy * q + (c === 'I' || c === '.' ? -0.6 : 0.4)) * unit, y + (v + uy * s + ux * q) * unit, z];
      g.quad(p(ax, ay, -1, -1), p(bx, by, 1, -1), p(bx, by, 1, 1), p(ax, ay, -1, 1), INK);
    }
    at += step(c);
  }
}

/** Flat on a wall that looks at +z, or at -z. */
function pane(g: Geo, x: number, y: number, z: number, w: number, h: number, hex: number, glow = 0, f: 1 | -1 = 1): void {
  g.quad([x - (w / 2) * f, y, z], [x + (w / 2) * f, y, z], [x + (w / 2) * f, y + h, z], [x - (w / 2) * f, y + h, z], hex, 0, glow);
}

/** Rows of bricks from one side to the other. */
function rows(g: Geo, x0: number, x1: number, z: number, from: number, to: number): void {
  for (let y = from; y < to; y += 0.62) pane(g, (x0 + x1) / 2, y, z + 0.025, x1 - x0, 0.09, JOINT);
}

/** Long rows of windows with white uprights, one on each floor, on both sides. */
function floors(g: Geo, w: number, z: number, back: number, high: number): void {
  for (let k = 0; k < 4; k++) {
    const y = 1.5 + k * high;
    for (const [at, f] of [[z, 1], [back, -1]] as const) {
      pane(g, 0, y, at + 0.05 * f, w, 1.75, GLASS, LAMP, f);
      for (let q = 0; q <= Math.round(w / 1.45); q++) g.box(-w / 2 + (w * q) / Math.round(w / 1.45), y, at + 0.05 * f, 0.13, 1.75, 0.15, UPRIGHT);
      g.box(0, y - 0.14, at + 0.08 * f, w + 0.2, 0.14, 0.24, UPRIGHT);
    }
  }
}

/** A square pillar that leans: its foot stands further out than its head. */
function leaning(g: Geo, x: number, z0: number, z1: number, h: number): void {
  const r = 0.42;
  const at = (a: number, b: number, up: boolean): number[] => [x + a * r, up ? h : 0, (up ? z1 : z0) + b * r];
  for (const [a, b, c, d] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) g.quad(at(a, b, false), at(c, d, false), at(c, d, true), at(a, b, true), b === d ? RIB : SHADE);
}

/** A flag that hangs from a pole which leans out over the canopy: its colours from the pole outwards, or one above the other. */
function flag(g: Geo, x: number, y: number, z: number, lean: number, hexes: readonly number[], split = false): void {
  const [tx, ty, tz] = [x + lean, y + 3, z + 1.5];
  g.limb(x, y, z, tx, ty, tz, 0.04, UPRIGHT, 0.04);
  // It hangs down along the pole.
  const at = (u: number, v: number): number[] => [tx - lean * u * 0.55 + (v * 0.95) / 1, ty - 1.65 * u - v * 0.7, tz - 0.82 * u + v * 0.12];
  if (split) {
    g.sheet(at(0, 0), at(1, 0), at(1, 1), hexes[0]!).sheet(at(0, 0), at(1, 1), at(0, 1), hexes[1]!);
    return;
  }
  const n = hexes.length;
  hexes.forEach((hex, k) => g.sheet(at(0, k / n), at(1, k / n), at(1, (k + 1) / n), hex).sheet(at(0, k / n), at(1, (k + 1) / n), at(0, (k + 1) / n), hex));
}

export const MESSINASCHOOL = {
  // The middle of the entrance is 5 m to the right of the middle. The right corner is round, and the wall goes on to the left.
  veronafront(g: Geo) {
    const [left, right, back, front, r, high] = [-15, 15, -8.2, 4.2, 2.6, 15.6];
    const mid = 5;
    g.box((left + right - r) / 2, 0, (back + front) / 2, right - r - left, high, front - back, BRICK).box(right - r / 2, 0, (back + front - r) / 2, r, high, front - back - r, BRICK);
    g.cyl(right - r, 0, front - r, r, r, high, 20, BRICK, 0, 0, false);
    rows(g, left, mid - 7, front, 0.5, high);
    rows(g, mid + 7, right - r, front, 0.5, high);
    // The band along the top goes around the corner as well.
    g.box((left + right - r) / 2, high, (back + front) / 2, right - r - left, 0.75, front - back + 0.24, BAND).box(right - r / 2 + 0.06, high, (back + front - r) / 2, r + 0.12, 0.75, front - back - r, BAND);
    g.cyl(right - r, high, front - r, r + 0.12, r + 0.12, 0.75, 20, BAND);
    g.box(-3, high + 0.75, -2, 18, 0.08, 9, ROOF);
    // A large field with a frame, and in it a net of ribs: small upright windows, 15 beside each other and 5 above each other.
    const [w, low, up] = [13, 7.4, 7.4];
    for (const s of [-1, 1]) g.box(mid + (s * w) / 2, low, front + 0.12, 0.42, up, 0.5, BAND);
    g.box(mid, low + up - 0.36, front + 0.12, w + 0.42, 0.42, 0.5, BAND);
    pane(g, mid, low, front + 0.025, w - 0.3, up - 0.3, RIB);
    for (let k = 0; k < 15; k++) {
      const x = mid - 6 + ((k + 0.5) * 12) / 15;
      for (let q = 0; q < 5; q++) {
        const y = low + 0.25 + q * 1.31;
        pane(g, x, y, front + 0.05, 0.53, 1.08, GREEN);
        pane(g, x + 0.03, y + 0.07, front + 0.075, 0.38, 0.94, GLASS, LAMP);
      }
      g.box(x + 0.4, low, front + 0.06, 0.1, up - 0.5, 0.16, RIB);
    }
    // The way in: a high wall of glass with bars, and doors below.
    pane(g, mid, 0, front + 0.025, 10.6, 5.3, SHADE);
    pane(g, mid, 0, front + 0.05, 10, 5.1, GLASS, LAMP);
    for (let k = 0; k <= 12; k++) g.box(mid - 5 + (k * 10) / 12, k % 4 === 0 ? 0 : 2.6, front + 0.08, k % 4 === 0 ? 0.16 : 0.09, k % 4 === 0 ? 5.1 : 2.5, 0.1, GREEN);
    for (const y of [2.45, 5]) g.box(mid, y, front + 0.09, 10.1, 0.17, 0.12, GREEN);
    for (let k = 0; k < 12; k++) g.box(mid - 5 + ((k + 0.5) * 10) / 12, 3.3 + ((k * 5) % 3) * 0.45, front + 0.08, 0.8, 0.08, 0.09, GREEN);
    for (let k = 0; k < 14; k++) g.box(mid - 4.7 + (k * 9.4) / 13, 0.15, front + 0.08, 0.05, 2.3, 0.07, GREEN);
    // The canopy lies on two pairs of pillars and carries the name.
    const edge = 7.9;
    g.box(mid, 5.7, (front + edge) / 2, 19, 1.35, edge - front, BAND).box(mid, 7.05, (front + edge) / 2, 19.2, 0.14, edge - front + 0.1, JOINT);
    for (const x of [-9, -5.6, -1.9, 1.9, 5.6, 9]) g.box(mid + x, 5.35, (front + edge) / 2, 0.32, 0.36, edge - front - 0.3, SHADE);
    for (const s of [-1, 1]) for (const x of [6.5, 8.3]) leaning(g, mid + s * x, 6.9, 6.1, 5.7);
    write(g, 'I.I.S. VERONA TRENTO', mid, 5.98, edge + 0.02, 0.8);
    for (const x of [-7.6, -5.2, -2.6, -0.6, 2.4, 4.8, 7.4, 9]) g.limb(mid + x, 7.15, edge - 0.5, mid + x - 0.25, 8, edge - 0.1, 0.03, STEEL, 0.03).box(mid + x - 0.27, 7.95, edge - 0.05, 0.34, 0.12, 0.3, STEEL, 0, LAMP);
    g.box(mid, 7.15, 5.3, 1.6, 0.25, 0.4, DARK);
    flag(g, mid - 0.7, 7.3, 5.3, -1, [0x2b4ea2]);
    flag(g, mid, 7.3, 5.3, 0, [0x2f8f4e, 0xf7f5ee, 0xcf3a34]);
    flag(g, mid + 0.7, 7.3, 5.3, 1, [0xf2c53d, 0xcf3a34], true);
    // The side to the yard.
    for (let k = 0; k < 4; k++) for (let q = 0; q < 9; q++) pane(g, left + 2 + q * 3.1, 1.6 + k * 3.6, back - 0.03, 2, 1.7, GLASS, LAMP, -1);
  },
  // The same bricks further along the street.
  veronabrick(g: Geo) {
    g.box(0, 0, 0, 17.7, 15.6, 12.4, BRICK).box(0, 15.6, 0, 17.7, 0.75, 12.64, BAND).box(0, 16.35, 0, 15, 0.08, 9, ROOF);
    rows(g, -8.85, 8.85, 6.2, 0.5, 15.6);
    floors(g, 14.6, 6.2, -6.2, 3.6);
  },
  // Orange walls, long rows of windows and a yellow pillar. No gap to the next one.
  veronawing(g: Geo) {
    g.box(0, 0, 0, 20, 14.6, 10, RUST).box(0, 14.6, 0, 20, 0.5, 10.2, 0xb0462a).box(0, 15.1, 0, 17, 0.08, 8, ROOF);
    floors(g, 17.8, 5, -5, 3.5);
    for (const f of [-1, 1]) g.box(-9.55, 0, f * 5.1, 0.75, 15.3, 0.6, PILLAR);
  },
} as const;
