/**
 * Messina: the Galleria Vittorio Emanuele III. A curved front around the round square, with the great arch in its
 * middle and an arcade on either side, and behind it the glass dome with its three glazed arms. The inside is not built.
 * It comes in parts, which tools/cities/messina.json puts together. The floor is level all along, and the steps in
 * front of it grow where the square falls away to the east.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<ArchKey, 'galleryhouse' | 'galleriafront' | 'gallerywest' | 'galleryeast' | 'gallerydome' | 'galleryarm'>;

const WALL = 0xf0e2c4;
const TRIM = 0xfbf4e2;
const SHADE = 0xd6c3a0;
const STEP = 0xd9d3c4;
const RISE = 0xaca595;
const TILE = 0xc06a48;
const WARM = 0xe3b566;
const DARK = 0x3a3638;
const PANE = 0x46596a;
const GLASS = 0x9fc0cd;
const RIB = 0xe9eeee;
/** Glow kinds, as in geometry.ts. */
const LAMP = 3;

/** The radius of the front, in metres. Its middle point is where the model has z = 0, and the square lies towards +z. */
const R = 31;
/** A step is so high and so deep. */
export const RISER = 0.17;
const TREAD = 0.32;

export type P = [number, number, number];
/** A place on the curve: `a` in radians from the middle, `r` metres from the middle of the square, `z0` the middle of the model. */
export type Curve = (a: number, r: number, y: number) => P;
export const curve = (z0: number): Curve => (a, r, y) => [r * Math.sin(a), y, R - r * Math.cos(a) - z0];
export const rad = (deg: number): number => (deg * Math.PI) / 180;
/** The angle that so many metres of the front take. */
export const span = (metres: number): number => metres / R;

/** A piece of a ring around the square: between two angles, two radii (`r0` in front) and two heights. */
export function sector(g: Geo, c: Curve, a0: number, a1: number, r0: number, r1: number, y0: number, y1: number, hex: number, glow = 0, parts = 1): void {
  for (let k = 0; k < parts; k++) {
    const [b0, b1] = [a0 + ((a1 - a0) * k) / parts, a0 + ((a1 - a0) * (k + 1)) / parts];
    g.quad(c(b0, r0, y0), c(b1, r0, y0), c(b1, r0, y1), c(b0, r0, y1), hex, 0, glow);
    g.quad(c(b1, r1, y0), c(b0, r1, y0), c(b0, r1, y1), c(b1, r1, y1), hex);
    g.quad(c(b0, r0, y1), c(b1, r0, y1), c(b1, r1, y1), c(b0, r1, y1), hex);
    g.quad(c(b0, r1, y0), c(b1, r1, y0), c(b1, r0, y0), c(b0, r0, y0), SHADE);
    if (k === 0) g.quad(c(b0, r1, y0), c(b0, r0, y0), c(b0, r0, y1), c(b0, r1, y1), hex);
    if (k === parts - 1) g.quad(c(b1, r0, y0), c(b1, r1, y0), c(b1, r1, y1), c(b1, r0, y1), hex);
  }
}

/** Something flat on the front: one face only. */
export function flat(g: Geo, c: Curve, a0: number, a1: number, r: number, y0: number, y1: number, hex: number, glow = 0): void {
  g.quad(c(a0, r, y0), c(a1, r, y0), c(a1, r, y1), c(a0, r, y1), hex, 0, glow);
}

/** A flat shape with a round top on the front. */
export function archFace(g: Geo, c: Curve, a: number, r: number, y: number, w: number, spring: number, hex: number, glow = 0): void {
  const h = span(w / 2);
  flat(g, c, a - h, a + h, r, y, spring, hex, glow);
  for (let k = 0; k < 6; k++) {
    const [p, q] = [(k * Math.PI) / 6, ((k + 1) * Math.PI) / 6];
    g.tri3(c(a, r, spring), c(a + h * Math.cos(p), r, spring + (w / 2) * Math.sin(p)), c(a + h * Math.cos(q), r, spring + (w / 2) * Math.sin(q)), hex, glow);
  }
}

/** The wall between two angles with a round opening in it, the band around the opening, and its inside of depth `deep`. */
export function opening(g: Geo, c: Curve, a: number, side: number, r: number, w: number, y: number, spring: number, top: number, band: number, deep: number, [wall, trim, shade] = [WALL, TRIM, SHADE]): void {
  const h = span(w / 2);
  const at = (p: number, out: number, rr: number): P => c(a + span((w / 2 + out) * Math.cos(p)), rr, spring + (w / 2 + out) * Math.sin(p));
  for (const e of [-1, 1]) {
    const [i, o] = [a + e * h, a + e * side];
    flat(g, c, Math.min(i, o), Math.max(i, o), r, y, spring, wall);
  }
  const n = 8;
  for (let k = 0; k < n; k++) {
    const [p, q] = [(k * Math.PI) / n, ((k + 1) * Math.PI) / n];
    const up = (t: number): P => c(a + side * Math.cos(t), r, top);
    g.quad(at(p, 0, r), up(p), up(q), at(q, 0, r), wall);
    // The band stands a little in front of the wall.
    g.quad(at(p, 0, r - 0.15), at(p, band, r - 0.15), at(q, band, r - 0.15), at(q, 0, r - 0.15), trim);
    g.quad(at(p, band, r - 0.15), at(p, band, r), at(q, band, r), at(q, band, r - 0.15), shade);
    // The vault.
    g.quad(at(q, 0, r + deep), at(p, 0, r + deep), at(p, 0, r - 0.15), at(q, 0, r - 0.15), k % 2 ? shade : wall);
  }
  // The sides of the opening, seen from inside.
  g.quad(c(a - h, r, y), c(a - h, r + deep, y), c(a - h, r + deep, spring), c(a - h, r, spring), shade);
  g.quad(c(a + h, r + deep, y), c(a + h, r, y), c(a + h, r, spring), c(a + h, r + deep, spring), shade);
}

/** A column with its foot and the two rolls of an Ionic capital. */
export function column(g: Geo, c: Curve, a: number, r: number, y: number, top: number, thick: number): void {
  const [x, , z] = c(a, r, y);
  g.box(x, y, z, thick * 2.8, 0.45, thick * 2.8, TRIM).cyl(x, y + 0.45, z, thick, thick * 0.84, top - y - 0.9, 8, TRIM, 0, 0, false);
  g.box(x, top - 0.45, z, thick * 3.1, 0.2, thick * 2.4, SHADE).box(x, top - 0.25, z, thick * 2.8, 0.25, thick * 2.8, TRIM);
}

/** A stone railing: a rail on small posts, with a block at each end of every stretch. */
export function railing(g: Geo, c: Curve, a0: number, a1: number, r: number, y: number, posts: number, parts: number): void {
  sector(g, c, a0, a1, r, r + 0.24, y + 0.78, y + 1.02, TRIM, 0, parts);
  for (let k = 0; k <= posts; k++) {
    const a = a0 + ((a1 - a0) * k) / posts;
    flat(g, c, a - span(0.11), a + span(0.11), r + 0.1, y, y + 0.78, TRIM);
  }
}

/** The flight in front of the floor at `floor`: `n` steps down, each further out than the one above. */
export function steps(g: Geo, c: Curve, a: number, edge: number, floor: number, n: number, parts: number): void {
  for (let k = 0; k < n; k++) {
    const [r0, r1, level] = [edge - TREAD * (k + 1), edge - TREAD * k, floor - RISER * (k + 1)];
    // No tread at the height of the soft patches on the ground.
    const top = level > 0.068 && level < 0.126 ? (level < 0.09 ? 0.065 : 0.13) : level;
    sector(g, c, -a, a, r0, r1, -1, top, STEP, 0, parts);
    flat(g, c, -a, a, r0 - 0.005, top - RISER, top - 0.03, RISE);
  }
}

/** Letters of straight strokes, on a field of 2 wide and 4 high. */
const LETTERS: Record<string, readonly string[]> = {
  A: ['0014', '1424', '2420', '0222'],
  E: ['0004', '0424', '0212', '0020'],
  G: ['2404', '0400', '0020', '2022', '2212'],
  I: ['1014'],
  L: ['0400', '0020'],
  M: ['0004', '0412', '1224', '2420'],
  N: ['0004', '0420', '2024'],
  O: ['0004', '0424', '2420', '2000'],
  R: ['0004', '0424', '2422', '2202', '0220'],
  T: ['0424', '1410'],
  U: ['0400', '0020', '2024'],
  V: ['0410', '1024'],
};

/** A line of text, `high` metres tall, centred on the front. */
function writing(g: Geo, c: Curve, r: number, y: number, high: number, text: string): void {
  const u = high / 4;
  const [advance, gap] = [u * 3.1, u * 2];
  let x = -[...text].reduce((n, l) => n + (l === ' ' ? gap : l === 'I' ? u * 1.9 : advance), -u * 1.1) / 2;
  for (const letter of text) {
    if (letter === ' ') {
      x += gap;
      continue;
    }
    const shift = letter === 'I' ? -u * 0.6 : 0;
    for (const s of LETTERS[letter]!) {
      const [x0, y0, x1, y1] = [...s].map((d) => Number(d) * u) as [number, number, number, number];
      const len = Math.hypot(x1 - x0, y1 - y0);
      const [nx, ny] = [(-(y1 - y0) / len) * u * 0.42, ((x1 - x0) / len) * u * 0.42];
      const at = (px: number, py: number): P => c(span(x + shift + px), r, y + py);
      g.quad(at(x0 - nx, y0 - ny), at(x1 - nx, y1 - ny), at(x1 + nx, y1 + ny), at(x0 + nx, y0 + ny), DARK);
    }
    x += letter === 'I' ? u * 1.9 : advance;
  }
}

/** The middle of the floor of each part above its own ground, see the test: all three floors are level with each other. */
export const FLOOR = { gallerywest: 0.28, galleriafront: 0.42, galleryeast: 0.83 } as const;
/** The middle of each part behind the middle of the front, in metres. */
export const MIDDLE = { galleriafront: 2.5, wing: 1.73 } as const;

/** The centre: two round piers with fluted pilasters, the great arch on two columns, the balcony, three windows, the gable with the name. */
function centre(g: Geo): void {
  const f = FLOOR.galleriafront;
  const c = curve(-MIDDLE.galleriafront);
  const z = (v: number): number => v + MIDDLE.galleriafront;
  const half = span(6.6);
  const inner = span(3.6);
  // Behind the porch the house goes back to the glass.
  g.box(0, -1, z(-7.1), 12.6, f + 18.6, 2.2, WALL).box(0, f + 17.6, z(-3.4), 7.6, 0.3, 5.4, SHADE);
  // Its sides, which the porch runs between, and the vault over the porch.
  for (const e of [-1, 1]) g.box(e * 4.95, -1, z(-3.4), 2.7, f + 18.6, 5.3, WALL);
  for (let k = 0; k < 8; k++) {
    const at = (n: number, v: number): P => [3.6 * Math.cos((n * Math.PI) / 8), f + 7 + 3.6 * Math.sin((n * Math.PI) / 8), z(v)];
    g.quad(at(k + 1, -6), at(k, -6), at(k, -0.6), at(k + 1, -0.6), k % 2 ? SHADE : WALL);
  }
  // The porch: its floor, two inner columns and the lit arch into the gallery.
  sector(g, c, -inner, inner, R - 0.5, R + 6, -1, f, STEP, 0, 4);
  const back = z(-5.98);
  g.box(0, f, back, 7.4, 10.4, 0.04, SHADE);
  g.box(0, f, back + 0.04, 3.6, 5, 0.04, WARM, 0, LAMP).roll(0, f + 5, back + 0.02, 1.8, 0.04, 16, WARM);
  g.box(0, f, back + 0.09, 0.14, 6.8, 0.04, DARK).box(0, f + 5, back + 0.09, 3.6, 0.14, 0.04, DARK);
  for (const e of [-1, 1]) {
    for (const d of [2.4, 4.6]) g.cyl(e * 2.75, f, z(-d), 0.3, 0.26, 6.6, 8, TRIM, 0, 0, false).box(e * 2.75, f + 6.6, z(-d), 0.8, 0.5, 0.8, TRIM);
  }
  // The iron gate, standing open against the sides of the porch, and the flagpole on the balcony.
  for (const e of [-1, 1]) {
    for (let k = 0; k < 6; k++) g.box(e * 3.2, f, z(-0.9 - k * 0.3), 0.08, 4.6, 0.08, DARK);
    for (const y of [0.5, 4.4]) g.box(e * 3.2, f + y, z(-1.65), 0.09, 0.14, 1.7, DARK);
  }
  g.limb(0.9, f + 12, z(1), 1.3, f + 15.6, z(2.1), 0.06, DARK, 0.04);
  // The great arch and the wall above it, up to the cornice.
  opening(g, c, 0, inner, R, 6, f, f + 7, f + 11, 0.65, 5.9);
  // In short pieces: one straight across would stand in front of the curve and hide the windows.
  for (let k = 0; k < 6; k++) flat(g, c, -inner + (inner * k) / 3, -inner + (inner * (k + 1)) / 3, R, f + 11, f + 17, WALL);
  for (const e of [-1, 1]) {
    column(g, c, e * span(2.75), R - 0.75, f, f + 7, 0.36);
    sector(g, c, e * span(2.4) - span(0.55), e * span(2.4) + span(0.55) + e * span(0.3), R - 1.15, R, f + 7, f + 7.55, TRIM);
    // A round ornament beside the arch.
    const [x, , at] = c(e * span(3), R - 0.1, 0);
    g.roll(x, f + 10.2, at, 0.42, 0.18, 8, TRIM);
  }
  // The head on the keystone.
  const [, , key] = c(0, R - 0.35, 0);
  g.box(0, f + 9.6, key, 0.75, 1.1, 0.35, TRIM).ball(0, f + 10.15, key + 0.22, 0.32, 0.4, 0.25, SHADE);
  // The balcony, which bows out over the arch.
  const bow = curve(-MIDDLE.galleriafront);
  sector(g, bow, -span(3.3), span(3.3), R - 1.3, R, f + 11, f + 11.55, TRIM, 0, 3);
  for (const e of [-1, 0, 1]) sector(g, c, e * span(2.4) - span(0.22), e * span(2.4) + span(0.22), R - 0.9, R, f + 10.4, f + 11, SHADE);
  railing(g, c, -span(3.2), span(3.2), R - 1.25, f + 11.55, 11, 3);
  // Three windows between flat pillars, a frieze and the cornice on its blocks.
  for (const e of [-1, 0, 1]) {
    const a = e * span(2.15);
    flat(g, c, a - span(0.8), a + span(0.8), R - 0.06, f + 11.6, f + 15.3, TRIM);
    flat(g, c, a - span(0.58), a + span(0.58), R - 0.1, f + 11.6, f + 15, PANE, LAMP);
  }
  for (const e of [-3.25, -1.08, 1.08, 3.25]) sector(g, c, span(e - 0.2), span(e + 0.2), R - 0.2, R, f + 11.55, f + 15.6, TRIM);
  sector(g, c, -inner, inner, R - 0.22, R, f + 15.6, f + 16, TRIM, 0, 4);
  for (let k = -3; k <= 3; k++) sector(g, c, span(k - 0.18), span(k + 0.18), R - 0.55, R, f + 16.55, f + 17, TRIM);
  sector(g, c, -inner, inner, R - 0.75, R + 0.6, f + 17, f + 17.55, TRIM, 0, 4);
  sector(g, c, -inner, inner, R - 0.85, R + 0.3, f + 17.55, f + 17.85, TILE, 0, 4);
  // The gable with its curved crest and the name of the house.
  sector(g, c, -span(3.4), span(3.4), R - 0.1, R + 0.55, f + 17.85, f + 20.4, WALL, 0, 4);
  for (const [from, to, high] of [[-3.4, -2.5, 0.15], [-2.5, -1.5, 0.55], [-1.5, 1.5, 0.95], [1.5, 2.5, 0.55], [2.5, 3.4, 0.15]] as const) {
    sector(g, c, span(from), span(to), R - 0.1, R + 0.55, f + 20.4, f + 20.4 + high, WALL);
    sector(g, c, span(from), span(to), R - 0.25, R + 0.65, f + 20.4 + high, f + 20.65 + high, SHADE);
  }
  writing(g, c, R - 0.16, f + 19.9, 0.55, 'GALLERIA');
  writing(g, c, R - 0.16, f + 19.1, 0.55, 'VITTORIO');
  writing(g, c, R - 0.16, f + 18.3, 0.55, 'EMANUELE III');
  // The two piers, round in front, with the giant pilasters.
  for (const e of [-1, 1]) {
    const a = e * span(5);
    const [x, , at] = c(a, R + 0.35, 0);
    g.cyl(x, -1, at, 1.6, 1.6, f + 2.2, 12, SHADE).cyl(x, f + 1.2, at, 1.45, 1.4, 15.8, 12, WALL, 0, 0, false);
    sector(g, c, a - span(0.85), a + span(0.85), R - 1.22, R - 0.75, f + 1.2, f + 15.9, WALL);
    for (const u of [-0.5, -0.17, 0.17, 0.5]) flat(g, c, a + span(u - 0.07), a + span(u + 0.07), R - 1.25, f + 2.4, f + 15, SHADE);
    sector(g, c, a - span(1), a + span(1), R - 1.32, R - 0.75, f + 15.9, f + 16.5, TRIM);
    g.cyl(x, f + 16.5, at, 1.6, 1.95, 1.05, 12, TRIM).cyl(x, f + 17.55, at, 2.05, 1.8, 0.3, 12, TILE).cyl(x, f + 17.85, at, 1.35, 1.35, 1.9, 12, WALL).cyl(x, f + 19.75, at, 1.55, 1.55, 0.3, 12, TRIM);
  }
  // The end of the glass vault, a round red roof behind the gable.
  const n = 8;
  for (let k = 0; k < n; k++) {
    const [p, q] = [(k * Math.PI) / n, ((k + 1) * Math.PI) / n];
    const at = (t: number, depth: number): P => [4.6 * Math.cos(t), f + 17.85 + 4.4 * Math.sin(t), z(depth)];
    g.quad(at(p, -1), at(p, -6), at(q, -6), at(q, -1), k % 2 ? TILE : 0xb45c3c);
    g.tri3([0, f + 17.85, z(-1)], at(p, -1), at(q, -1), WALL, 0);
    g.tri3([0, f + 17.85, z(-6)], at(q, -6), at(p, -6), GLASS, 0);
  }
  steps(g, c, half, R - 1.4, f, 5, 4);
  // What is left between the floor of the porch and the top step, in front of the piers.
  sector(g, c, -half, half, R - 1.4, R - 0.5, -1, f, STEP, 0, 4);
}

/** A side of the front: three arches of the arcade on columns, the long balcony, two floors of windows, the railing on the roof. */
function wing(g: Geo, f: number, n: number, outer: -1 | 1): void {
  const c = curve(-MIDDLE.wing);
  const half = rad(9.3);
  const bay = (half * 2) / 3;
  const top = f + 13.6;
  sector(g, c, -half, half, R - 0.5, R + 7, -1, f, STEP, 0, 3);
  steps(g, c, half, R - 0.5, f, n, 3);
  // The house above the arcade, and its wall at the back of the porch.
  sector(g, c, -half, half, R, R + 7, f + 6.2, top, WALL, 0, 3);
  sector(g, c, -half, half, R + 2.6, R + 7, f, f + 6.2, SHADE, 0, 3);
  for (let k = 0; k < 3; k++) {
    const a = -half + bay * (k + 0.5);
    opening(g, c, a, bay / 2, R, 2.55, f + 3.7, f + 4.1, f + 6.2, 0.28, 0.5);
    archFace(g, c, a, R + 2.52, f, 1.9, f + 3.4, DARK);
    flat(g, c, a - span(0.55), a + span(0.55), R + 2.48, f + 0.1, f + 2.6, PANE, LAMP);
    // The first floor: a tall arched window under its carved hood, a small iron balcony, a window above.
    archFace(g, c, a, R - 0.09, f + 7.3, 1.75, f + 9.3, TRIM);
    archFace(g, c, a, R - 0.12, f + 7.3, 1.2, f + 9.3, PANE, LAMP);
    sector(g, c, a - span(0.3), a + span(0.3), R - 0.3, R, f + 10.05, f + 10.55, SHADE);
    sector(g, c, a - span(0.95), a + span(0.95), R - 0.55, R, f + 10.6, f + 10.85, TRIM);
    flat(g, c, a - span(0.9), a + span(0.9), R - 0.52, f + 11.35, f + 11.45, DARK);
    flat(g, c, a - span(0.7), a + span(0.7), R - 0.09, f + 10.85, f + 12.95, TRIM);
    flat(g, c, a - span(0.48), a + span(0.48), R - 0.12, f + 10.85, f + 12.7, DARK);
  }
  for (let k = 0; k <= 3; k++) {
    // At the ends half a pillar, so that nothing reaches into the centre.
    const a = -half + bay * k + (k === 0 ? span(0.3) : k === 3 ? -span(0.3) : 0);
    column(g, c, a, R - 0.2, f, f + 4.2, 0.27);
    sector(g, c, a - span(0.3), a + span(0.3), R - 0.17, R, f + 7.2, f + 12.95, TRIM);
    for (const u of [-0.1, 0.1]) flat(g, c, a + span(u - 0.035), a + span(u + 0.035), R - 0.2, f + 7.6, f + 12.5, SHADE);
  }
  // The balcony all along the first floor.
  sector(g, c, -half, half, R - 0.7, R, f + 6.2, f + 6.65, TRIM, 0, 3);
  railing(g, c, -half + span(0.15), half - span(0.15), R - 0.65, f + 6.65, 18, 3);
  // Cornice with its edge of tiles, the railing above and the tiled roof behind.
  sector(g, c, -half, half, R - 0.35, R, f + 13, top, TRIM, 0, 3);
  sector(g, c, -half, half, R - 0.6, R + 0.2, top, f + 14, TRIM, 0, 3);
  sector(g, c, -half, half, R - 0.7, R + 0.3, f + 14, f + 14.3, TILE, 0, 3);
  railing(g, c, -half + span(0.1), half - span(0.1), R - 0.3, f + 14.3, 14, 3);
  for (let k = 0; k < 3; k++) {
    const [a0, a1] = [-half + bay * k, -half + bay * (k + 1)];
    g.quad(c(a0, R + 1, f + 14), c(a1, R + 1, f + 14), c(a1, R + 4, f + 15.6), c(a0, R + 4, f + 15.6), TILE);
    g.quad(c(a0, R + 4, f + 15.6), c(a1, R + 4, f + 15.6), c(a1, R + 7, f + 14), c(a0, R + 7, f + 14), 0xb45c3c);
  }
  for (const e of [-1, 1]) g.tri3(c(e * half, R + (e > 0 ? 1 : 7), f + 14), c(e * half, R + (e > 0 ? 7 : 1), f + 14), c(e * half, R + 4, f + 15.6), WALL, 0);
  sector(g, c, -half, half, R + 0.2, R + 7, top, f + 14, SHADE, 0, 3);
  // Windows in the end that turns the corner.
  const end = outer * half;
  for (const d of [1.6, 4.6]) {
    for (const [y, h] of [[1, 3], [7.4, 2.6], [10.9, 1.9]] as const) {
      const at = (r: number, v: number): P => c(end + outer * span(0.04), r, v);
      const [r0, r1] = outer > 0 ? [R + d, R + d + 1.2] : [R + d + 1.2, R + d];
      g.quad(at(r0, f + y), at(r1, f + y), at(r1, f + y + h), at(r0, f + y + h), PANE, 0, LAMP);
    }
  }
}

/** Glass over iron: a half round of `w` metres from `y` up by `rise`, `long` metres along z, with ribs and glazed ends. */
function vault(g: Geo, y: number, w: number, rise: number, long: number): void {
  const n = 8;
  const at = (k: number, z: number, out = 0): P => [-Math.cos((k * Math.PI) / n) * (w / 2 + out), y + Math.sin((k * Math.PI) / n) * (rise + out), z];
  for (let k = 0; k < n; k++) {
    g.quad(at(k, long / 2), at(k + 1, long / 2), at(k + 1, -long / 2), at(k, -long / 2), k % 2 ? GLASS : 0xb3d0da);
    for (const z of [-long / 2 + 0.15, -long / 6, long / 6, long / 2 - 0.15]) g.quad(at(k, z + 0.13, 0.06), at(k + 1, z + 0.13, 0.06), at(k + 1, z - 0.13, 0.06), at(k, z - 0.13, 0.06), RIB);
    g.tri3([0, y, long / 2], at(k + 1, long / 2), at(k, long / 2), GLASS, 0);
    g.tri3([0, y, -long / 2], at(k, -long / 2), at(k + 1, -long / 2), GLASS, 0);
  }
  g.box(0, y + rise, 0, 0.5, 0.3, long, RIB);
}

export const GALLERY: Record<Key, (g: Geo) => void> = {
  // The rest of the block, in pieces: cream walls, three rows of windows, a cornice and a roof of red tiles.
  galleryhouse: (g) => {
    g.box(0, 0, 0, 12, 13.6, 10, 0xffffff, 1).box(0, 13.6, 0, 12, 0.5, 10.3, TRIM).roof(0, 14.1, 0, 12, 2.9, 10.4, TILE, 0, TILE);
    for (const e of [-1, 1]) {
      for (const y of [1, 5.6, 10]) {
        for (const x of [-4, 0, 4]) g.box(x, y, e * 4.98, 1.4, y < 5 ? 3.2 : 2.6, 0.1, PANE, 0, LAMP);
        g.box(e * 5.98, y, 0, 0.08, 2.6, 1.6, PANE, 0, LAMP);
      }
      g.box(0, 4.7, e * 5, 12.08, 0.35, 0.2, TRIM);
    }
  },
  galleriafront: centre,
  gallerywest: (g) => wing(g, FLOOR.gallerywest, 3, -1),
  galleryeast: (g) => wing(g, FLOOR.galleryeast, 8, 1),
  // The hall in the middle: six sides, and the dome of glass with its lantern.
  gallerydome: (g) => {
    g.cyl(0, -1, 0, 8.4, 8.4, 17, 6, WALL).cyl(0, 16, 0, 8.7, 8.7, 0.6, 6, TRIM).cyl(0, 16.6, 0, 7.8, 7.8, 0.5, 12, TILE).cyl(0, 17.1, 0, 7.3, 7.3, 1, 12, GLASS);
    const rings = [[7.3, 18.1], [6.3, 20.2], [4.3, 21.9], [1.7, 22.9]] as const;
    for (let k = 0; k + 1 < rings.length; k++) g.cyl(0, rings[k]![1], 0, rings[k]![0], rings[k + 1]![0], rings[k + 1]![1] - rings[k]![1], 12, k % 2 ? 0xb3d0da : GLASS, 0, 0, false);
    for (let s = 0; s < 12; s++) {
      const a = (s / 12) * Math.PI * 2;
      const p = (k: number): P => [Math.cos(a) * (rings[k]![0] + 0.07), rings[k]![1] + 0.07, Math.sin(a) * (rings[k]![0] + 0.07)];
      g.limb(Math.cos(a) * 7.37, 17.1, Math.sin(a) * 7.37, ...p(0), 0.13, RIB, 0.13);
      for (let k = 0; k + 1 < rings.length; k++) g.limb(...p(k), ...p(k + 1), 0.13, RIB, 0.13);
    }
    g.cyl(0, 22.9, 0, 1.8, 1.8, 0.3, 12, RIB).cyl(0, 23.2, 0, 1.3, 1.3, 1, 8, GLASS).cyl(0, 24.2, 0, 1.6, 0, 0.9, 8, RIB).box(0, 24.9, 0, 0.15, 1, 0.15, DARK);
  },
  // A stretch of one of the three arms: walls, and the vault of glass along z.
  galleryarm: (g) => {
    g.box(0, -1, 0, 9.6, 16, 11.9, WALL).box(0, 15, 0, 10, 0.4, 12, TRIM);
    for (const e of [-1, 1]) for (const z of [-4, 0, 4]) for (const y of [8, 11.6]) g.box(e * 4.82, y, z, 0.06, 2.2, 1.4, PANE, 0, LAMP);
    vault(g, 15.4, 9, 3.4, 11.9);
  },
};
