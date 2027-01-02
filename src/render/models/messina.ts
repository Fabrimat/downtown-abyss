/**
 * Messina: the cathedral with its bell tower, the fountain of Orion, the church of the Catalans and the houses along
 * the harbour. Farther out: the Madonna at the mouth of the harbour, the lighthouse, both churches on the hill, the
 * fountain of Neptune, theatre, stations and forts. The cathedral comes in parts, because nothing could swallow it whole. The recipe in
 * tools/cities/messina.json puts them together. All of them look along z.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ANTONELLO } from './antonello';
import { GALLERY } from './gallery';

type Key = Extract<
  ArchKey,
  | 'duomofront' | 'duomonave' | 'duomoaisle' | 'duomotransept' | 'duomoapse' | 'duomoarch' | 'duomowing' | 'duomogate' | 'duomotreasury' | 'duomotower' | 'immacolata' | 'orion' | 'pierstatue' | 'senatefountain'
  | 'catalani' | 'palazzo' | 'palazzata' | 'zanca' | 'zancafront' | 'zancawing' | 'zancaglass' | 'zancaend' | 'zancaside' | 'harbourtower' | 'quaybay' | 'quaydoor'
  | 'lettera' | 'fortwall' | 'montaltofront' | 'montaltobody' | 'nettuno'
  | 'sanraineri' | 'teatrofront' | 'travertine' | 'galleriafront' | 'gallerywest' | 'galleryeast' | 'gallerydome' | 'galleryarm' | 'galleryhouse' | 'leonifront' | 'leonibay' | 'leoniside' | 'leonirear' | 'leonimid' | 'leoniglass' | 'leoninorth' | 'leoniend' | 'leonistub' | 'postefront' | 'postebay' | 'posteblock' | 'postewing' | 'postecourt' | 'zancacurve' | 'masotto' | 'seafountain' | 'archwing'
>;

const WHITE = 0xffffff;
const STONE = 0xf2e4c8;
const PALE = 0xfaf2e0;
const ROSE = 0xdba896;
/** The pink red stone of a foot course. */
const BLUSH = 0xbd8a82;
const LEAF = 0x5d8a4a;
const SMOKE = 0x9a938c;
const OCHRE = 0xd9b07c;
/** The pale stone of the apse. */
const APSIS = 0xeee8da;
const TILE = 0xc06a48;
const MARBLE = 0xfbf7ee;
const VEIN = 0xe4dccb;
/** The grey stone of the cathedral, the smooth stone along its edges, and its battlements. */
const ASHLAR = 0xd3c6ac;
const COPING = 0xe3cd9e;
const WORN = 0x9c8b72;
const DARK = 0x3a3638;
/** The town hall: its grey foot, smooth bands and the darker fields above the windows. */
const PLINTH = 0xcfc9bf;
const SAND = 0xe3c7a2;
const CREAM = 0xecd8b8;
const CLAY = 0xb98d6c;
const LEAD = 0x5b6470;
const BRONZE = 0x4c6b5c;
const PATINA_DARK = 0x35493f;
/** The warm pink brown granite of a pedestal, and the dark iron of old guns. */
const GRANITE = 0xb58c7c;
const IRON = 0x42444a;
const COBBLE = 0xa59c8e;
const WORN_CONCRETE = 0xbdb6a8;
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

/** The same with a point at the top, `rise` metres above the straight part. */
function pointed(g: Geo, x: number, y: number, z0: number, z1: number, w: number, h: number, rise: number, hex: number): void {
  const a = w / 2;
  prism(g, [[x - a, y], [x + a, y], [x + a, y + h], [x + a * 0.72, y + h + rise * 0.55], [x, y + h + rise], [x - a * 0.72, y + h + rise * 0.55], [x - a, y + h]], z0, z1, hex);
}

/** Small teeth below an edge, from one end of it to the other. */
function teeth(g: Geo, n: number, [x0, y0, z0]: readonly number[], [x1, y1, z1]: readonly number[], size: number, hex: number): void {
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    g.box(x0! + (x1! - x0!) * t, y0! + (y1! - y0!) * t, z0! + (z1! - z0!) * t, size, size, size, hex);
  }
}

/** A point between two points of a plan. */
type Spot = readonly [x: number, z: number];
const within = ([ax, az]: Spot, [bx, bz]: Spot, t: number): Spot => [ax + (bx - ax) * t, az + (bz - az) * t];
/** The four faces of a square tower, `half` metres from its middle, each from left to right as seen from outside. */
const faces = (x: number, z: number, half: number): [Spot, Spot][] => {
  const [a, b, c, d]: Spot[] = [[x - half, z + half], [x + half, z + half], [x + half, z - half], [x - half, z - half]];
  return [[a!, b!], [b!, c!], [c!, d!], [d!, a!]];
};

/**
 * Arches flat on a wall, `n` side by side from `a` to `b` (left to right as seen from outside): a row under a cornice, or
 * the windows of a tower. `share` of each step is open, the upper `top` of the height is the arch, and `climb` metres
 * higher the row ends, for one that goes up under a gable.
 */
export function arcade(g: Geo, a: Spot, b: Spot, y: number, n: number, h: number, hex: number, share = 0.7, top = 0.3, climb = 0, glow = 0): void {
  const shape = [[-0.5, 0], [0.5, 0], [0.5, 1 - top], [0.3, 1 - top * 0.3], [0, 1], [-0.3, 1 - top * 0.3], [-0.5, 1 - top]] as const;
  for (let k = 0; k < n; k++) {
    const base = y + (climb * (k + 0.5)) / n;
    const p = shape.map(([u, v]) => {
      const [x, z] = within(a, b, (k + 0.5 + u * share) / n);
      return [x, base + v * h, z];
    });
    for (let i = 1; i + 1 < p.length; i++) g.tri3(p[0]!, p[i]!, p[i + 1]!, hex, glow);
  }
}

/** The strokes of the letters A, V, E, M, A, R, I, A, each in a square of one by one. */
const LETTERS: readonly (readonly (readonly [number, number, number, number])[])[] = (() => {
  const a = [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.22, 0.4, 0.78, 0.4]] as const;
  const v = [[0, 1, 0.5, 0], [0.5, 0, 1, 1]] as const;
  const e = [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.5, 0.7, 0.5], [0, 0, 0.9, 0]] as const;
  const m = [[0, 0, 0, 1], [0, 1, 0.5, 0.4], [0.5, 0.4, 1, 1], [1, 1, 1, 0]] as const;
  const r = [[0, 0, 0, 1], [0, 1, 0.8, 0.85], [0.8, 0.85, 0, 0.5], [0.2, 0.5, 0.9, 0]] as const;
  const i = [[0.5, 0, 0.5, 1]] as const;
  return [a, v, e, m, a, r, i, a];
})();

/** An animal of stone that sits and looks away from the middle. */
function beast(g: Geo, a: number, r: number, y: number, hex: number): void {
  const p = (out: number, up: number, side = 0): [number, number, number] => [Math.cos(a) * (r + out) - Math.sin(a) * side, y + up, Math.sin(a) * (r + out) + Math.cos(a) * side];
  g.ball(...p(-0.22, 0.32), 0.36, 0.36, 0.36, hex).ball(...p(0.08, 0.66), 0.28, 0.42, 0.28, hex).ball(...p(0.2, 1.14), 0.27, 0.29, 0.27, hex).ball(...p(0.42, 1.06), 0.14, 0.13, 0.14, hex);
  for (const side of [-0.15, 0.15]) g.limb(...p(0.2, 0.7, side), ...p(0.34, 0, side), 0.1, hex, 0.09);
}

/** A panel with a round top on a wall that looks along `a`, `out` metres in front of the point on the wall. */
function bay(g: Geo, [cx, cz]: readonly [number, number], a: number, y: number, w: number, h: number, out: number, hex: number, glow = 0): void {
  const p = (u: number, v: number): [number, number, number] => [cx + Math.cos(a) * out - Math.sin(a) * u, v, cz + Math.sin(a) * out + Math.cos(a) * u];
  const [r, s] = [w / 2, y + h - w / 2];
  g.tri3(p(r, y), p(-r, y), p(-r, s), hex, glow).tri3(p(r, y), p(-r, s), p(r, s), hex, glow);
  for (let k = 0; k < 4; k++) {
    const [b, c] = [(k * Math.PI) / 4, ((k + 1) * Math.PI) / 4];
    g.tri3(p(0, s), p(Math.cos(c) * r, s + Math.sin(c) * r), p(Math.cos(b) * r, s + Math.sin(b) * r), hex, glow);
  }
}

/** A light square on its tip, for the bands of two colours of stone. */
function tip(g: Geo, [cx, cz]: readonly [number, number], a: number, y: number, r: number, out: number, hex: number): void {
  const p = (u: number, v: number): [number, number, number] => [cx + Math.cos(a) * out - Math.sin(a) * u, y + v, cz + Math.sin(a) * out + Math.cos(a) * u];
  g.tri3(p(r, 0), p(-r, 0), p(0, r), hex, 0).tri3(p(-r, 0), p(r, 0), p(0, -r), hex, 0);
}

/** Somebody who stands, `h` metres high. */
export function figure(g: Geo, x: number, y: number, z: number, h: number, hex: number): void {
  g.box(x, y, z, h * 0.26, h * 0.8, h * 0.2, hex, 0, 0, 0.75).ball(x, y + h * 0.9, z, h * 0.1, h * 0.11, h * 0.1, hex);
}

/** A large wheel with spokes that stands along z: the rim in eight pieces. */
function wheel(g: Geo, x: number, y: number, z: number, r: number, hex: number): void {
  const at = (k: number): [number, number] => [y + Math.sin((k * Math.PI) / 4) * r, z + Math.cos((k * Math.PI) / 4) * r];
  for (let k = 0; k < 8; k++) g.limb(x, ...at(k), x, ...at(k + 1), 0.11, hex, 0.11);
  for (let k = 0; k < 4; k++) g.limb(x, ...at(k), x, ...at(k + 4), 0.07, hex, 0.07);
}

/**
 * A pointed shell of stone, like half of the husk of an almond: its points at both ends of z, and in each cross section
 * a curve down to a keel. Tilted by `rise` metres from end to end, and hollow from above if `hollow` is a colour.
 */
function shell(g: Geo, y: number, z: number, long: number, wide: number, deep: number, rise: number, hex: number, speck: number, hollow: number): void {
  const N = 6;
  const at = (k: number): { z: number; y: number; w: number; d: number } => {
    const t = k / N;
    const full = Math.sin(Math.PI * t) ** 0.7;
    return { z: z - long / 2 + long * t, y: y + rise * t, w: (wide / 2) * full, d: deep * full };
  };
  for (let k = 0; k < N; k++) {
    const [a, b] = [at(k), at(k + 1)];
    const other = k % 2 ? speck : hex;
    for (const s of [-1, 1]) {
      // The rim, the round of the side and the keel.
      const ring = (p: typeof a): number[][] => [[s * p.w, p.y, p.z], [s * p.w * 0.75, p.y - p.d * 0.65, p.z], [0, p.y - p.d, p.z]];
      const lip = (p: typeof a): number[] => [s * p.w * 0.72, p.y + 0.02, p.z];
      const bed = (p: typeof a): number[] => [0, p.y - p.d * 0.5, p.z];
      const [p, q] = [ring(a), ring(b)];
      const quad = (c: number[], d: number[], e: number[], f: number[], colour: number): void => void (s < 0 ? g.quad(c, d, e, f, colour) : g.quad(f, e, d, c, colour));
      quad(p[0]!, p[1]!, q[1]!, q[0]!, other);
      quad(p[1]!, p[2]!, q[2]!, q[1]!, k % 2 ? hex : speck);
      quad(q[0]!, lip(b), lip(a), p[0]!, speck);
      quad(lip(b), bed(b), bed(a), lip(a), hollow);
    }
  }
}

/** Two floors of the town hall with foot, bands, cornice and parapet. The cornice turns round the corners by `round` metres. */
function hallBody(g: Geo, w: number, d: number, round: number): void {
  g.box(0, 0, 0, w + round / 4 - 0.05, 1.9, d + 0.2, PLINTH).box(0, 1.9, 0, w, 14.1, d, WHITE, T);
  g.box(0, 7.5, 0, w + round / 4 - 0.05, 0.35, d + 0.24, SAND).box(0, 14.4, 0, w + round / 4 - 0.05, 0.25, d + 0.24, SAND).box(0, 16, 0, w + round, 0.45, d + 0.8, SAND);
  for (const s of [-1, 1]) g.box(0, 16.45, s * (d / 2 - 0.25), w, 0.95, 0.5, WHITE, T);
  if (round > 0) for (const s of [-1, 1]) g.box(s * (w / 2 - 0.25), 16.45, 0, 0.5, 0.95, d - 1, WHITE, T);
  g.box(0, 16.45, 0, w - round, 0.4, d - 1, 0xb9b0a0);
  for (const s of [-1, 1]) teeth(g, Math.round(w / 1.2), [-w / 2, 15.62, s * (d / 2 + 0.12)], [w / 2, 15.62, s * (d / 2 + 0.12)], 0.36, CREAM);
}

/** Its windows on one side, `out` metres from the middle: plain ones below, tall ones with a field above them on the main floor. */
function hallWindows(g: Geo, side: 'front' | 'back' | 'right' | 'left', out: number, at: readonly number[]): void {
  const s = side === 'front' || side === 'right' ? 1 : -1;
  const wide = side === 'front' || side === 'back';
  const put = (u: number, y: number, w: number, h: number, deep: number, hex: number, glow = 0): void => {
    if (wide) g.box(u, y, s * out, w, h, deep, hex, 0, glow);
    else g.box(s * out, y, u, deep, h, w, hex, 0, glow);
  };
  for (const u of at) {
    put(u, 3.4, 1.9, 3, 0.1, CREAM);
    put(u, 3.6, 1.5, 2.6, 0.18, GLASS, LAMP);
    put(u, 3.15, 2.2, 0.25, 0.4, CREAM);
    put(u, 8.5, 2, 4.5, 0.1, CREAM);
    put(u, 8.8, 1.5, 3.9, 0.18, GLASS, LAMP);
    put(u, 8.25, 2.3, 0.25, 0.4, CREAM);
    // One bar down the middle and one across.
    put(u, 3.6, 0.12, 2.6, 0.24, CREAM);
    put(u, 8.8, 0.12, 3.9, 0.24, CREAM);
    put(u, 11.5, 1.56, 0.12, 0.23, CREAM);
    put(u, 13.3, 1.7, 0.75, 0.12, CLAY);
  }
}

type Joint = readonly [side: number, up: number, ahead: number];
interface Pose {
  /** Where the feet are, left and right: to the side and ahead. */
  feet: readonly [readonly [number, number], readonly [number, number]];
  /** Elbow and hand of both arms. */
  arms: readonly [readonly [Joint, Joint], readonly [Joint, Joint]];
  cloak?: boolean;
}

/** Somebody of metal, `h` metres high, with shoulders, a waist, and knees that bend. All of the pose is in shares of the height. */
function bronze(g: Geo, x: number, y: number, z: number, h: number, turn: number, pose: Pose, hex: number): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const p = ([u, v, w]: Joint): [number, number, number] => [x + (u * c + w * s) * h, y + v * h, z + (w * c - u * s) * h];
  const bone = (a: Joint, b: Joint, r0: number, r1: number): void => void g.limb(...p(a), ...p(b), r0 * h, hex, r1 * h);
  const lump = (a: Joint, rx: number, ry: number, rz: number): void => void g.ball(...p(a), rx * h, ry * h, rz * h, hex);
  for (const k of [0, 1] as const) {
    const e = k ? 1 : -1;
    const [u, w] = pose.feet[k];
    const [hip, knee]: Joint[] = [[e * 0.055, 0.5, 0], [(e * 0.055 + u) / 2, 0.27, w / 2 + 0.05]];
    bone(hip!, knee!, 0.066, 0.05);
    lump(knee!, 0.042, 0.045, 0.045);
    bone(knee!, [u, 0.04, w], 0.052, 0.034);
    lump([u, 0.03, w + 0.03], 0.04, 0.032, 0.065);
    const [elbow, hand] = pose.arms[k];
    lump([e * 0.135, 0.785, 0.01], 0.055, 0.05, 0.052);
    bone([e * 0.14, 0.785, 0.01], elbow, 0.045, 0.036);
    bone(elbow, hand, 0.037, 0.026);
    lump(hand, 0.03, 0.034, 0.03);
  }
  // Coat, waist and chest. A limb cannot stand upright, so these are round.
  g.cyl(x, y + 0.36 * h, z, 0.145 * h, 0.086 * h, 0.2 * h, 9, hex).cyl(x, y + 0.55 * h, z, 0.092 * h, 0.092 * h, 0.025 * h, 9, hex).cyl(x, y + 0.57 * h, z, 0.084 * h, 0.118 * h, 0.2 * h, 9, hex);
  lump([0, 0.765, 0.015], 0.135, 0.075, 0.085);
  bone([0, 0.81, 0.01], [0, 0.88, 0.025], 0.04, 0.034);
  lump([0, 0.925, 0.035], 0.048, 0.062, 0.055);
  lump([0, 0.95, 0.012], 0.055, 0.045, 0.058);
  if (pose.cloak) {
    bone([-0.13, 0.82, 0], [0.12, 0.6, 0.06], 0.045, 0.05);
    lump([0.02, 0.62, -0.09], 0.15, 0.21, 0.05);
    bone([0.05, 0.6, -0.1], [0.12, 0.3, -0.16], 0.1, 0.05);
  }
}

/** A stretch of the harbour front, `w` metres long, without its openings: foot, shops, the coloured wall, gallery and flat roof. */
function quayBody(g: Geo, w: number): void {
  g.box(0, 0, 0, w, 5.3, 16.7, PALE).box(0, 0, 0, w - 0.05, 0.9, 16.9, SMOKE).box(0, 5.3, 0, w, 0.4, 17.1, MARBLE).box(0, 5.7, 0, w, 10, 16.6, WHITE, T);
  g.box(0, 15.7, 0, w, 0.5, 17.1, MARBLE).box(0, 16.2, 0, w, 3, 16.7, PALE).box(0, 19.2, 0, w, 0.5, 17.3, MARBLE).box(0, 19.7, 0, w, 0.3, 15.6, 0xb9b0a0);
  // What shows at the ends of a block.
  for (const z of [-5, 0, 5]) for (const y of [6.4, 9.8, 13.2]) for (const s of [-1, 1]) g.box(s * (w / 2 - 0.03), y, z, 0.12, 1.8, 1.3, GLASS, 0, LAMP);
}

/** A piece of the low wing beside the cathedral, 11.6 m long, with windows at these places of its outer wall. */
function wing(g: Geo, windows: readonly number[]): void {
  g.box(0, 0, 0, 8, 8, 11.62, OCHRE).box(0.02, 0, 0, 8.1, 0.9, 11.7, STONE).box(0.1, 8, 0, 8.3, 0.4, 11.62, STONE);
  prism(g, [[-4.1, 8.4], [4.3, 8.4], [4.3, 8.6], [-4.1, 9.8]], -5.81, 5.81, TILE);
  for (const z of windows) {
    g.box(4.02, 3.4, z, 0.1, 1.9, 1.3, MARBLE).box(4.06, 3.6, z, 0.1, 1.5, 0.9, GLASS, 0, WINDOWS);
    g.box(4.1, 5.3, z, 0.2, 0.22, 1.5, STONE).box(4.1, 3.2, z, 0.2, 0.2, 1.4, STONE);
  }
}

export const MESSINA: Record<Key, (g: Geo) => void> = {
  // A high gable between two low ones. Stripes below, three windows and a rose above.
  duomofront: (g) => {
    prism(g, [[-17.85, 0], [17.85, 0], [17.85, 14.2], [8.3, 19.6], [-8.3, 19.6], [-17.85, 14.2]], -2.2, 1.8, ASHLAR);
    prism(g, [[-8.4, 14], [8.4, 14], [8.4, 25.6], [0, 29.8], [-8.4, 25.6]], -2.2, 2, ASHLAR);
    g.box(0, 0, 0, 35.9, 0.4, 5, VEIN).box(0, 0.4, 0, 35.9, 0.7, 4.1, SMOKE);
    // Rose, white and dark in turn.
    for (let k = 0; k < 7; k++) g.box(0, 1.35 + k * 1.4, 1.82, 35.8, 0.78, 0.12, ROSE).box(0, 2.13 + k * 1.4, 1.82, 35.8, 0.2, 0.18, MARBLE).box(0, 2.33 + k * 1.4, 1.82, 35.8, 0.16, 0.14, SMOKE);
    g.box(0, 11.2, 1.8, 35.9, 0.35, 0.4, MARBLE);
    for (const s of [-1, 1]) {
      // A smooth band along the slopes, on small teeth.
      const slope: [number, number][] = [[s * 18, 13.7], [s * 18, 15.1], [s * 8.3, 20.6], [s * 8.3, 19.2]];
      prism(g, s > 0 ? slope : slope.reverse(), -2.3, 2.2, COPING);
      const gable: [number, number][] = [[s * 8.7, 25], [s * 8.7, 27], [0, 31.3], [0, 29.3]];
      prism(g, s > 0 ? gable : gable.reverse(), -2.3, 2.35, COPING);
      teeth(g, 13, [s * 17.9, 13.35, 1.9], [s * 8.6, 18.6, 1.9], 0.34, WORN);
      teeth(g, 12, [s * 8.6, 24.75, 2.1], [s * 0.2, 28.85, 2.1], 0.34, WORN);
      for (let k = 1; k < 5; k++) g.box(s * k * 2, 30.6 - k * 1.0, 0, 1, 2.1, 1.5, COPING);
      // Windows with a lattice of stone.
      arch(g, s * 4.6, 19.2, 2.05, 2.3, 3.5, COPING);
      arch(g, s * 4.6, 19.4, 2.12, 1.5, 3.3, GLASS, false, 0.16, LAMP);
      for (const u of [-0.38, 0, 0.38]) g.box(s * 4.6 + u, 19.4, 2.21, 0.12, 3.8, 0.06, PALE);
      for (let k = 0; k < 6; k++) g.box(s * 4.6, 19.75 + k * 0.6, 2.21, 1.4, 0.12, 0.06, PALE);
      arch(g, s * 12.4, 12.3, 1.85, 1.5, 1.9, COPING);
      arch(g, s * 12.4, 12.4, 1.92, 1, 1.8, GLASS, false, 0.16, LAMP);
      // The doors at the sides stand deep in a pointed arch with rows of slim pillars.
      pointed(g, s * 12.2, 0, 1.8, 2, 6.2, 5.3, 3.3, WORN);
      pointed(g, s * 12.2, 0, 2, 2.1, 5.6, 5.2, 2.9, ROSE);
      pointed(g, s * 12.2, 0, 2.1, 2.2, 4.8, 5.1, 2.5, VEIN);
      pointed(g, s * 12.2, 0, 2.2, 2.3, 4, 5, 2, ROSE);
      pointed(g, s * 12.2, 0, 2.3, 2.4, 3.2, 4.9, 1.6, MARBLE);
      g.box(s * 12.2, 0, 2.42, 2.3, 4.4, 0.1, LEAD).box(s * 12.2, 5, 2.42, 1.5, 0.6, 0.1, LEAD);
      for (const u of [-1, 1]) for (const v of [2.95, 2.45, 1.95]) g.box(s * 12.2 + u * v, 0.4, 2.38, 0.16, 4.8, 0.2, VEIN);
      for (const u of [-1, 1]) g.box(s * 12.2 + u * 2.4, 5.1, 2.36, 1.5, 0.35, 0.3, SMOKE);
    }
    g.box(0, 30.6, 0, 1.2, 2, 1.6, COPING);
    arch(g, 0, 19.2, 2.05, 3.1, 4.4, COPING);
    arch(g, 0, 19.4, 2.12, 2.2, 4.2, GLASS, false, 0.16, LAMP);
    for (const u of [-0.66, -0.22, 0.22, 0.66]) g.box(u, 19.4, 2.21, 0.12, 4.9, 0.06, PALE);
    for (let k = 0; k < 8; k++) g.box(0, 19.75 + k * 0.6, 2.21, 2.1, 0.12, 0.06, PALE);
    g.roll(0, 27.1, 2.05, 1.45, 0.2, 16, WORN).roll(0, 27.1, 2.14, 0.95, 0.2, 16, NIGHT);
    for (let k = 0; k < 3; k++) {
      const [c, d] = [Math.cos((k * Math.PI) / 3) * 0.95, Math.sin((k * Math.PI) / 3) * 0.95];
      g.limb(-c, 27.1 - d, 2.26, c, 27.1 + d, 2.26, 0.09, MARBLE, 0.09);
    }
    // The one in the middle reaches up to the windows, all of it marble, between two slim turrets with an angel.
    prism(g, [[-3.5, 0], [3.5, 0], [3.5, 10.2], [0, 18.4], [-3.5, 10.2]], 1.8, 2.25, MARBLE);
    prism(g, [[-2.6, 10.9], [2.6, 10.9], [0, 17]], 2.25, 2.33, VEIN);
    pointed(g, 0, 0, 2.25, 2.35, 5.8, 7, 3.5, VEIN);
    pointed(g, 0, 0, 2.35, 2.45, 4.9, 6.9, 3, SMOKE);
    pointed(g, 0, 0, 2.45, 2.55, 4.1, 6.8, 2.6, MARBLE);
    g.box(0, 0, 2.58, 3.2, 6.1, 0.1, DARK).box(0, 0.3, 2.62, 0.12, 5.8, 0.1, BRONZE).box(0, 6.2, 2.55, 4.4, 0.5, 0.3, VEIN);
    pointed(g, 0, 6.8, 2.55, 2.6, 3.2, 0.6, 1.6, ROSE);
    figure(g, 0, 6.8, 2.68, 1.7, MARBLE);
    g.roll(0, 12.9, 2.38, 1, 0.14, 12, MARBLE).roll(0, 12.9, 2.42, 0.78, 0.14, 12, GOLD).ball(0, 12.9, 2.5, 0.3, 0.5, 0.12, MARBLE);
    g.box(0, 18.1, 2.05, 0.7, 0.4, 0.5, MARBLE);
    figure(g, 0, 18.4, 2.1, 1.3, MARBLE);
    for (const s of [-1, 1]) {
      g.box(s * 3.9, 0, 2.15, 1, 4, 0.9, VEIN).box(s * 3.9, 4, 2.15, 0.8, 8.4, 0.75, MARBLE);
      for (const y of [4, 7.4, 10.8]) g.box(s * 3.9, y, 2.2, 1.05, 0.25, 0.9, VEIN);
      g.box(s * 3.9, 12.4, 2.15, 0.7, 1.6, 0.7, MARBLE, 0, 0, 0.5);
      figure(g, s * 3.9, 13.9, 2.15, 1.7, MARBLE);
      for (const y of [4.6, 8]) figure(g, s * 3.9, y, 2.6, 1.7, VEIN);
      // Flowers of stone climb the gable.
      for (let k = 0; k < 6; k++) g.box(s * (3.5 - k * 0.56), 10.3 + k * 1.31, 2.1, 0.34, 0.5, 0.34, VEIN);
    }
    // The cross of the patriarch has two bars.
    g.box(0, 32.4, 0, 0.22, 2.6, 0.22, LEAD).box(0, 34.2, 0, 1.3, 0.22, 0.22, LEAD).box(0, 33.4, 0, 1.9, 0.22, 0.22, LEAD);
  },
  // Its walls are only seen above the roofs of the aisles.
  duomonave: (g) => {
    g.box(0, 0, 0, 16.4, 25.2, 11.62, OCHRE).box(0, 25.2, 0, 16.7, 0.7, 11.62, WORN).roofz(0, 25.9, 0, 15.2, 1.5, 11.62, TILE);
    for (const s of [-1, 1]) {
      // Battlements all along, on a row of teeth.
      for (let k = 0; k < 6; k++) g.box(s * 8, 25.9, -4.84 + k * 1.937, 0.7, 1.4, 1.05, WORN);
      teeth(g, 12, [s * 8.25, 24.75, -5.81], [s * 8.25, 24.75, 5.81], 0.36, STONE);
      for (const z of [-3.87, 0, 3.87]) {
        arch(g, s * 8.16, 20.3, z, 2.1, 2.1, STONE, true, 0.2);
        for (let k = 1; k < 6; k += 2) g.box(s * 8.22, 22.3 + Math.sin((k * Math.PI) / 6) * 0.9, z + Math.cos((k * Math.PI) / 6) * 0.9, 0.14, 0.34, 0.34, SMOKE);
        arch(g, s * 8.24, 20.4, z, 1.3, 2, GLASS, true, 0.2, LAMP);
      }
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
    // The same foot as the apse has.
    g.box(0, -3.8, 0, 21.66, 3.8, 19.9, COPING).box(0, 0, 0, 21.6, 22.6, 19.8, OCHRE).box(0, 0, 0, 21.76, 1.2, 20, STONE).box(0, 22.6, 0, 21.7, 0.6, 20, STONE).roof(0, 23.2, 0, 21.7, 5, 20, TILE, 0, OCHRE);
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
  // Pale all over, almost white, the roof as well: from above it stands out against the red tiles.
  duomoapse: (g) => {
    // Its foot stands in the yard behind the church, on the ground of the old city. The small ones are not as high, so it reaches further down than it has to.
    g.cyl(0, -6, 0, 8.9, 8.75, 6, 16, PALE, 0, 0, false).cyl(0, -3.7, 0, 8.98, 8.98, 0.5, 16, VEIN).cyl(0, 0, 0, 8.6, 8.4, 15, 16, APSIS, 0, 0, false).cyl(0, 0, 0, 8.9, 8.7, 1.2, 16, VEIN).cyl(0, 15, 0, 8.7, 8.7, 0.7, 16, MARBLE).cyl(0, 15.7, 0, 8.6, 0.3, 3.8, 16, VEIN);
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI;
      g.box(Math.cos(a) * 8.35, 6, Math.sin(a) * 8.35, 0.9 + Math.abs(Math.cos(a)) * 0.3, 5.6, 0.9 + Math.abs(Math.sin(a)) * 0.3, k % 2 ? GLASS : PALE);
    }
  },
  // The treasury: one low body in bands of stone along the south aisle, under one flat roof. Its outer wall is at +x, its
  // west end at +z, the other two sides are inside the church.
  duomotreasury: (g) => {
    g.box(0, 0, 0, 7.2, 8.2, 36.55, ASHLAR).box(0, 0, 0, 7.34, 0.8, 36.65, SMOKE);
    for (let k = 0; k < 6; k++) g.box(0, 1.35 + k * 1.15, 0, 7.26, 0.4, 36.59, ROSE);
    // The cornice, the terrace and its parapet.
    g.box(0, 8.2, 0, 7.6, 0.35, 36.8, COPING).box(0, 8.55, 0, 7.1, 0.08, 36.3, PLINTH);
    for (const s of [-1, 1]) g.box(s * 3.6, 8.55, 0, 0.3, 0.45, 36.75, COPING).box(0, 8.55, s * 18.22, 6.9, 0.45, 0.3, COPING);
    // Two arches side by side under one frame, on a sill, with a round window above.
    for (const z of [13.6, 4.8, -4.4]) {
      arch(g, 3.6, 2.4, z, 2.2, 2.3, PALE, true, 0.2);
      arcade(g, [3.73, z + 0.96], [3.73, z - 0.96], 2.6, 2, 2.25, GLASS, 0.75, 0.3, 0, LAMP);
      g.box(3.7, 2.2, z, 0.3, 0.2, 2.5, STONE);
    }
    g.roll(3.62, 6.6, 13.6, 0.75, 0.2, 8, PALE, 0, true).roll(3.68, 6.6, 13.6, 0.52, 0.16, 8, GLASS, 0, true);
    // The door towards the street, at the far end.
    arch(g, 3.6, 0, -13, 2.2, 3.4, PALE, true, 0.24);
    arcade(g, [3.75, -12.25], [3.75, -13.75], 0, 1, 3.9, BRONZE, 1, 0.25);
    // The end towards the square: the pair of arches with its round window, and a narrow one next to the church.
    arch(g, 0.9, 2.4, 18.27, 2.2, 2.3, PALE, false, 0.2);
    arcade(g, [-0.06, 18.4], [1.86, 18.4], 2.6, 2, 2.25, GLASS, 0.75, 0.3, 0, LAMP);
    g.box(0.9, 2.2, 18.37, 2.5, 0.2, 0.3, STONE);
    g.roll(0.9, 6.6, 18.3, 0.75, 0.2, 8, PALE).roll(0.9, 6.6, 18.36, 0.52, 0.16, 8, GLASS);
    arcade(g, [-2.28, 18.33], [-1.52, 18.33], 2.4, 1, 2.55, GLASS, 1, 0.25, 0, LAMP);
  },
  // The long low wing on the north side: one floor of warm ochre with small framed windows, under its own tiles. Its outer wall is at +x.
  duomowing: (g) => wing(g, [-4.2, -1.4, 1.4, 4.2]),
  // The same with the side gate in the middle: an arch in black and white stripes.
  duomogate: (g) => {
    wing(g, [-4.4, 4.4]);
    for (let k = 0; k < 9; k++) {
      const [a, b] = [(k * Math.PI) / 9, ((k + 1) * Math.PI) / 9];
      const hex = k % 2 ? MARBLE : DARK;
      // Around the top of the door, in wedges.
      const p = (t: number, r: number): number[] => [4.34, 4.1 + Math.sin(t) * r, Math.cos(t) * r];
      g.quad(p(b, 1.5), p(b, 2.3), p(a, 2.3), p(a, 1.5), hex);
    }
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) g.box(4.2, k * 0.68, s * 1.9, 0.3, 0.68, 0.8, k % 2 ? MARBLE : DARK);
    g.box(4.16, 0, 0, 0.2, 4.1, 3, BRONZE).roll(4.14, 4.1, 0, 1.5, 0.2, 14, BRONZE, 0, true).box(4.3, 0, 0, 0.06, 4.1, 0.14, DARK);
  },
  // The Madonna of white marble on her tall pedestal, on two steps with eight sides: scrolls and tablets below, children with wings half way up, a crown on top.
  immacolata: (g) => {
    g.cyl(0, 0, 0, 4.6, 4.6, 0.25, 8, VEIN).cyl(0, 0.25, 0, 3.7, 3.7, 0.25, 8, MARBLE);
    g.box(0, 0.5, 0, 3.6, 0.45, 3.6, MARBLE).box(0, 0.95, 0, 3, 0.35, 3, VEIN).box(0, 1.3, 0, 2.4, 2.1, 2.4, MARBLE).box(0, 3.4, 0, 2.9, 0.25, 2.9, VEIN);
    for (const s of [-1, 1]) {
      // Tablets on all four sides.
      g.box(0, 1.6, s * 1.22, 1.5, 1.4, 0.08, VEIN).box(s * 1.22, 1.6, 0, 0.08, 1.4, 1.5, VEIN);
      g.box(0, 1.78, s * 1.27, 1.1, 1.0, 0.05, ASHLAR).box(s * 1.27, 1.78, 0, 0.05, 1.0, 1.1, ASHLAR);
      // Scrolls at the corners.
      for (const t of [-1, 1]) g.limb(s * 1.8, 0.95, t * 1.8, s * 1.55, 2.2, t * 1.55, 0.3, MARBLE, 0.18).limb(s * 1.55, 2.2, t * 1.55, s * 1.25, 3.3, t * 1.25, 0.18, MARBLE, 0.3).ball(s * 1.82, 1.15, t * 1.82, 0.34, 0.34, 0.34, VEIN);
    }
    g.box(0, 3.65, 0, 1.9, 1.7, 1.9, MARBLE).box(0, 5.35, 0, 2.3, 0.22, 2.3, VEIN);
    for (const s of [-1, 1]) for (const t of [-1, 1]) figure(g, s * 1.15, 3.65, t * 1.15, 1.35, MARBLE);
    g.box(0, 5.57, 0, 1.3, 2.9, 1.3, MARBLE, 0, 0, 0.8).box(0, 8.47, 0, 1.5, 0.2, 1.5, VEIN);
    for (let k = 0; k < 4; k++) {
      const [c, d] = [Math.cos(k * 1.571 + 0.785), Math.sin(k * 1.571 + 0.785)];
      g.ball(c * 0.72, 6.5, d * 0.72, 0.28, 0.32, 0.28, MARBLE).ball(c * 0.98, 6.55, d * 0.98, 0.3, 0.12, 0.3, VEIN);
    }
    // The clouds under her feet.
    for (const [x, y, z, r] of [[0, 8.95, 0, 0.72], [0.5, 8.85, 0.3, 0.42], [-0.45, 8.85, -0.35, 0.45], [-0.3, 8.9, 0.45, 0.38]] as const) g.ball(x, y, z, r, r * 0.7, r, VEIN);
    g.cyl(0, 9.3, 0, 0.55, 0.3, 1.55, 9, MARBLE).ball(0, 10.75, 0, 0.36, 0.34, 0.28, MARBLE).ball(0, 11.28, 0.04, 0.24, 0.28, 0.24, MARBLE);
    g.box(0, 9.5, -0.3, 0.85, 1.4, 0.12, VEIN, 0, 0, 0.7).limb(-0.3, 10.7, 0.05, -0.1, 10.45, 0.36, 0.09, MARBLE, 0.07).limb(0.3, 10.7, 0.05, 0.1, 10.45, 0.36, 0.09, MARBLE, 0.07);
    g.cyl(0, 11.55, 0, 0.24, 0.3, 0.22, 8, GOLD, 0, 0, false).box(0, 11.77, 0, 0.06, 0.4, 0.06, GOLD).box(0, 11.98, 0, 0.24, 0.06, 0.06, GOLD);
    for (let k = 0; k < 10; k++) g.ball(Math.cos(k * 0.628) * 0.5, 11.35 + Math.sin(k * 0.628) * 0.5, -0.08, 0.055, 0.055, 0.04, GOLD);
  },
  // The way through between the tower and the church.
  duomoarch: (g) => {
    for (const s of [-1, 1]) g.box(s * 1.75, 0, 0, 0.7, 9, 2.6, COPING);
    for (let k = 0; k < 8; k++) {
      const [a, b] = [(k * Math.PI) / 8, ((k + 1) * Math.PI) / 8];
      const [x0, y0, x1, y1] = [Math.cos(a) * 1.4, 9 + Math.sin(a) * 1.4, Math.cos(b) * 1.4, 9 + Math.sin(b) * 1.4];
      prism(g, [[x1, y1], [x0, y0], [x0, 13.8], [x1, 13.8]], -1.3, 1.3, COPING);
    }
    for (const s of [-1, 1]) g.box(s * 1.75, 9, 0, 0.7, 4.8, 2.6, COPING);
    g.box(0, 13.8, 0, 4.2, 0.5, 2.9, WORN).box(0, 14.3, 0, 4.2, 0.3, 2.7, COPING);
  },
  /**
   * Six floors of a machine that plays at noon: a lion that roars, a cock that crows, and the two women who strike
   * the hours. On the side of the church are the calendar and the planets.
   */
  duomotower: (g) => {
    g.box(0, 0, 0, 10.9, 16, 10.9, ASHLAR, 0, 0, 0.94).box(0, 0, 0, 11.2, 0.9, 11.2, VEIN).box(0, 15.7, 0, 10.5, 0.25, 10.5, MARBLE).box(0, 15.95, 0, 10.6, 0.7, 10.6, SMOKE).box(0, 16.65, 0, 9.9, 23.6, 9.9, STONE, 0, 0, 0.97);
    for (const y of [25.2, 33.2]) g.box(0, y, 0, 10.2, 0.28, 10.2, SMOKE).box(0, y + 0.28, 0, 10.35, 0.24, 10.35, PALE);
    // Pilasters at the corners.
    for (const x of [-4.55, 4.55]) for (const z of [-4.55, 4.55]) g.box(x, 16.65, z, 0.9, 22.6, 0.9, PALE);
    // The top stands out on two rows of small arches, and has battlements with two points.
    g.box(0, 39.2, 0, 10.2, 0.4, 10.2, PALE).box(0, 40.7, 0, 10.6, 0.3, 10.6, PALE).box(0, 41.9, 0, 11.4, 0.9, 11.4, PALE);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 9; k++) {
        const u = -4.64 + k * 1.16;
        g.box(u, 39.6, s * 5, 0.42, 1.1, 0.5, VEIN).box(s * 5, 39.6, u, 0.5, 1.1, 0.42, VEIN);
        g.box(u, 41, s * 5.25, 0.42, 0.9, 0.7, VEIN).box(s * 5.25, 41, u, 0.7, 0.9, 0.42, VEIN);
      }
      for (let k = 0; k < 8; k++) {
        const u = -4.9 + k * 1.4;
        // Two points on each: the middle is lower.
        prism(g, [[u - 0.45, 42.8], [u + 0.45, 42.8], [u + 0.45, 43.7], [u, 43.35]], s * 5.5 - 0.17, s * 5.5 + 0.17, ROSE);
        prism(g, [[u - 0.45, 42.8], [u, 43.35], [u - 0.45, 43.7]], s * 5.5 - 0.17, s * 5.5 + 0.17, ROSE);
        g.box(s * 5.5, 42.8, u - 0.25, 0.35, 0.8, 0.4, ROSE, 0, 0, 1, 0.5).box(s * 5.5, 42.8, u + 0.25, 0.35, 0.8, 0.4, ROSE, 0, 0, 1, 0.5);
      }
      // Windows in pairs, with a frame of rose stone: one row for the bells, and two below where no figures stand.
      const pairs = (x: number, z: number, side: boolean, y: number, w: number, h: number): void => {
        for (const u of [-1, 1]) {
          const [px, pz] = side ? [x, u * w * 0.62] : [u * w * 0.62, z];
          const f = side ? Math.sign(x) * 0.07 : 0;
          const e = side ? 0 : Math.sign(z) * 0.07;
          arch(g, px, y - 0.15, pz, w * 1.2, h + 0.1, ROSE, side, 0.2);
          arch(g, px + f, y, pz + e, w * 0.8, h, DARK, side, 0.2);
        }
        g.box(side ? x : 0, y - 0.45, side ? 0 : z, side ? 0.5 : w * 2.7, 0.3, side ? w * 2.7 : 0.5, ROSE);
      };
      pairs(0, s * 4.84, false, 34.9, 2.3, 2.2);
      pairs(s * 4.84, 0, true, 34.9, 2.3, 2.2);
      for (const y of [26.4, 29.9]) {
        pairs(s * 4.88, 0, true, y, 1.7, 1.6);
        if (s < 0) pairs(0, -4.88, false, y, 1.7, 1.6);
      }
      for (const u of [-1.43, 1.43]) g.cyl(u, 35.4, s * 4.85, 0.72, 0.35, 1.3, 8, BRONZE).cyl(s * 4.85, 35.4, u, 0.72, 0.35, 1.3, 8, BRONZE);
    }
    // The room of the clock between four turrets, each with a spire and a flag, and the great spire with eight sides.
    g.box(0, 42.8, 0, 7, 5.6, 7, STONE).box(0, 48.4, 0, 7.2, 0.35, 7.2, PALE);
    for (const s of [-1, 1]) for (const u of [-1.5, -0.5, 0.5, 1.5]) g.box(u, 48.7, s * 3.45, 0.55, 0.6, 0.3, PALE).box(s * 3.45, 48.7, u, 0.3, 0.6, 0.55, PALE);
    g.cyl(0, 48.7, 0, 3.4, 0.22, 9.6, 8, COPING).cyl(0, 58.1, 0, 0.5, 0.35, 0.3, 8, PALE);
    for (const x of [-3.4, 3.4]) {
      for (const z of [-3.4, 3.4]) {
        g.cyl(x, 42.8, z, 1.12, 1.12, 5.7, 8, STONE, 0, 0, false).cyl(x, 42.8, z, 1.25, 1.25, 0.4, 8, PALE).cyl(x, 48.4, z, 1.3, 1.3, 0.4, 8, PALE).cyl(x, 48.8, z, 0.95, 0.06, 4.7, 8, COPING);
        for (let k = 0; k < 6; k++) g.box(x + Math.cos(k * 1.047) * 1.12, 48.8, z + Math.sin(k * 1.047) * 1.12, 0.4, 0.55, 0.4, PALE);
        g.ball(x, 53.5, z, 0.13, 0.13, 0.13, BRONZE).box(x, 53.5, z, 0.06, 1.7, 0.06, LEAD).box(x + 0.35, 54.7, z, 0.7, 0.36, 0.14, BRONZE);
      }
    }
    g.ball(0, 58.7, 0, 0.42, 0.42, 0.42, LEAD).box(0, 58.8, 0, 0.1, 2, 0.1, LEAD).box(0.6, 60.1, 0, 1.1, 0.55, 0.06, BRONZE);
    for (const s of [-1, 1]) {
      g.roll(0, 45.8, s * 3.5, 1.6, 0.2, 20, VEIN).roll(0, 45.8, s * 3.57, 1.32, 0.2, 20, WHITE).box(0, 45.8, s * 3.7, 0.14, 1.05, 0.06, DARK).box(0.36, 45.75, s * 3.7, 0.78, 0.14, 0.06, DARK);
      g.roll(s * 3.5, 45.8, 0, 1.6, 0.2, 20, VEIN, 0, true).roll(s * 3.57, 45.8, 0, 1.32, 0.2, 20, WHITE, 0, true).box(s * 3.7, 45.8, 0, 0.06, 1.05, 0.14, DARK).box(s * 3.7, 45.75, 0.36, 0.06, 0.14, 0.78, DARK);
      for (let k = 0; k < 12; k += 3) {
        const [c, d] = [Math.cos((k * Math.PI) / 6) * 1.12, Math.sin((k * Math.PI) / 6) * 1.12];
        g.box(c, 45.72 + d, s * 3.69, 0.14, 0.16, 0.05, DARK).box(s * 3.69, 45.72 + d, c, 0.05, 0.16, 0.14, DARK);
      }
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
    for (let k = 0; k < 4; k++) g.cyl(0, k * 0.36, 0, 6.5 - k * 0.42, 6.5 - k * 0.42, 0.36, 12, k % 2 ? MARBLE : VEIN);
    g.cyl(0, 1.44, 0, 4.5, 4.9, 0.35, 12, MARBLE, 0, 0, false).cyl(0, 1.79, 0, 4.55, 4.55, 1.35, 12, VEIN, 0, 0, false).cyl(0, 3.14, 0, 4.95, 4.95, 0.32, 12, MARBLE).cyl(0, 3.42, 0, 4.35, 4.35, 0.06, 12, WATER);
    for (let k = 0; k < 12; k++) {
      const a = ((k + 0.5) / 12) * Math.PI * 2;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      // Pictures cut into the sides, and a pillar at every corner.
      g.ball(c * 4.4, 2.46, d * 4.4, 0.22 + 0.62 * Math.abs(d), 0.42, 0.22 + 0.62 * Math.abs(c), MARBLE);
      const e = (k / 12) * Math.PI * 2;
      g.box(Math.cos(e) * 4.62, 1.6, Math.sin(e) * 4.62, 0.5, 1.7, 0.5, MARBLE);
    }
    // Eight animals of dark stone sit on posts around it, and shells catch the water between them.
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      g.box(c * 5.7, 0.3, d * 5.7, 0.95, 1, 0.95, MARBLE).box(c * 5.7, 1.3, d * 5.7, 1.1, 0.16, 1.1, VEIN);
      beast(g, a, 5.68, 1.46, SMOKE);
      if (k % 2) continue;
      const b = (k / 8) * Math.PI * 2;
      g.cyl(Math.cos(b) * 5.6, 0.9, Math.sin(b) * 5.6, 0.35, 0.85, 0.5, 8, MARBLE).cyl(Math.cos(b) * 5.6, 1.36, Math.sin(b) * 5.6, 0.68, 0.68, 0.06, 8, WATER);
    }
    for (let k = 0; k < 4; k++) {
      // The Nile, the Ebro, the Tiber, and the Camaro from round the corner lie on the edge, one elbow on a jar.
      const a = (k / 4) * Math.PI * 2;
      const p = (u: number, y: number, o = 4.6): [number, number, number] => [Math.cos(a) * o - Math.sin(a) * u, y, Math.sin(a) * o + Math.cos(a) * u];
      g.box(...p(0, 3.42), 0.5 + 2.5 * Math.abs(Math.sin(a)), 0.16, 0.5 + 2.5 * Math.abs(Math.cos(a)), VEIN);
      g.ball(...p(0.15, 3.86), 0.42, 0.34, 0.42, MARBLE).limb(...p(0.15, 3.86), ...p(0.78, 4.6), 0.36, MARBLE, 0.42).ball(...p(0.72, 4.46), 0.42, 0.42, 0.42, MARBLE);
      g.ball(...p(0.98, 5.12), 0.23, 0.29, 0.23, MARBLE).ball(...p(0.9, 4.92, 4.8), 0.16, 0.24, 0.16, VEIN);
      g.limb(...p(0.05, 3.86, 4.75), ...p(-0.75, 4.42, 4.75), 0.24, MARBLE, 0.19).limb(...p(-0.75, 4.42, 4.75), ...p(-1.25, 3.62, 4.75), 0.18, MARBLE, 0.11);
      g.limb(...p(0.05, 3.8, 4.4), ...p(-0.8, 3.86, 4.4), 0.24, MARBLE, 0.18).limb(...p(-0.8, 3.86, 4.4), ...p(-1.6, 3.66, 4.4), 0.17, MARBLE, 0.1);
      g.limb(...p(0.95, 4.72), ...p(1.42, 4.15), 0.17, MARBLE, 0.13).limb(...p(0.6, 4.7, 4.9), ...p(-0.25, 4.35, 4.95), 0.15, MARBLE, 0.1).ball(...p(1.42, 3.84), 0.34, 0.32, 0.34, VEIN);
    }
    // Tritons carry the first bowl, nymphs the second, and children the hunter. All of them hold their arms up.
    const ring = (y: number, h: number, r: number, n: number, turn: number): void => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + turn;
        const [c, d] = [Math.cos(a), Math.sin(a)];
        g.box(c * r, y, d * r, h * 0.26, h * 0.42, h * 0.26, MARBLE, 0, 0, 0.7).box(c * r, y + h * 0.4, d * r, h * 0.19, h * 0.36, h * 0.19, MARBLE, 0, 0, 1.35).ball(c * r * 1.08, y + h * 0.86, d * r * 1.08, h * 0.1, h * 0.12, h * 0.1, MARBLE);
        for (const e of [-1, 1]) g.limb(c * r - d * e * h * 0.13, y + h * 0.72, d * r + c * e * h * 0.13, c * r - d * e * h * 0.2, y + h, d * r + c * e * h * 0.2, h * 0.045, MARBLE, h * 0.04);
      }
    };
    const bowl = (y: number, r: number): void => {
      g.cyl(0, y, 0, r * 0.32, r * 0.96, 0.48, 16, MARBLE, 0, 0, false).cyl(0, y + 0.48, 0, r, r, 0.22, 16, VEIN).cyl(0, y + 0.68, 0, r * 0.88, r * 0.88, 0.05, 16, WATER);
    };
    g.cyl(0, 3.4, 0, 1.25, 1.05, 0.5, 8, MARBLE).cyl(0, 3.4, 0, 0.6, 0.45, 2.5, 8, VEIN);
    ring(3.8, 2.05, 0.7, 4, 0.79);
    bowl(5.8, 2.05);
    g.cyl(0, 6.4, 0, 0.75, 0.6, 0.35, 8, MARBLE).cyl(0, 6.4, 0, 0.36, 0.28, 1.9, 8, VEIN);
    ring(6.7, 1.6, 0.44, 4, 0);
    bowl(8.2, 1.38);
    g.cyl(0, 8.8, 0, 0.5, 0.36, 0.25, 8, MARBLE).cyl(0, 8.8, 0, 0.22, 0.2, 1.2, 8, VEIN);
    ring(9, 1, 0.26, 4, 0.79);
    // Orion, one arm raised, with his dog beside him.
    g.cyl(0, 9.95, 0, 0.42, 0.36, 0.16, 8, VEIN);
    g.box(-0.11, 10.1, 0, 0.17, 0.72, 0.19, MARBLE).box(0.12, 10.1, 0.05, 0.17, 0.72, 0.19, MARBLE).box(0, 10.78, 0, 0.36, 0.52, 0.25, MARBLE, 0, 0, 1.25).ball(0, 11.46, 0, 0.13, 0.17, 0.13, MARBLE);
    g.limb(0.2, 11.22, 0, 0.5, 11.62, 0.05, 0.08, MARBLE, 0.05).limb(-0.2, 11.22, 0, -0.36, 10.72, 0.14, 0.08, MARBLE, 0.05).ball(-0.32, 10.3, 0.08, 0.12, 0.22, 0.18, MARBLE).ball(-0.32, 10.55, 0.18, 0.1, 0.1, 0.13, MARBLE);
  },
  // A broad base of dark stone, low walls to both sides, a tall pier, and in front of it three people in long coats.
  pierstatue: (g) => {
    const [granite, warm, black] = [0x6d7078, 0xb59c88, 0x34373c];
    const base: [number, number][] = [[-6.4, 3], [-4.6, -3.2], [4.6, -3.2], [6.4, 3]];
    g.box(0, 0, -0.4, 12.6, 2.2, 5.4, granite).box(0, 2.2, -0.4, 12.8, 0.25, 5.6, warm).box(0, 0, 2.9, 6, 2.2, 1.6, granite).box(0, 2.2, 2.9, 6.2, 1.1, 1.7, black);
    for (const [x, z] of base) g.box(x * 0.93, 0, z * 0.82, 0.5, 2.5, 0.5, black);
    for (const s of [-1, 1]) {
      g.box(s * 3.9, 2.45, -1.2, 4.6, 2.1, 1.1, warm).box(s * 3.9, 4.55, -1.2, 4.8, 0.25, 1.3, ASHLAR).box(s * 3.9, 2.9, -0.62, 3.8, 1.3, 0.1, ASHLAR);
      // Only a hint of people on the walls.
      for (let k = 0; k < 5; k++) g.box(s * (2.5 + k * 0.7), 2.95, -0.55, 0.34, 1.1, 0.1, warm, 0, 0, 0.6);
    }
    g.box(0, 2.45, -1.2, 3.4, 2.9, 2, warm).box(0, 5.35, -1.2, 2.5, 5.6, 1.5, warm, 0, 0, 0.97).box(0, 7.9, -1.2, 2.56, 0.1, 1.56, ASHLAR);
    g.box(0, 2.45, 0.6, 3.6, 3, 2, warm).cyl(0, 2.45, 1.3, 1.7, 1.7, 3, 10, warm).cyl(0, 5.45, 1.2, 1.85, 1.85, 0.25, 10, ASHLAR);
    // Three who walk on together: one looks out for the way, one leans on a staff, one carries the coat.
    bronze(g, -0.98, 5.7, 0.75, 3.5, -0.35, { feet: [[-0.09, -0.16], [0.08, 0.16]], arms: [[[-0.27, 0.66, 0.05], [-0.23, 0.55, 0.22]], [[0.24, 0.86, 0.1], [0.07, 0.95, 0.13]]] }, BRONZE);
    bronze(g, 1, 5.7, 0.7, 3.4, 0.4, { feet: [[-0.07, 0.14], [0.1, -0.14]], arms: [[[-0.22, 0.64, -0.06], [-0.13, 0.52, 0.06]], [[0.25, 0.68, 0.08], [0.24, 0.72, 0.26]]] }, BRONZE);
    g.limb(2.02, 5.7, 1.3, 2.02, 9, 1.05, 0.07, BRONZE, 0.055);
    bronze(g, 0, 5.7, 1.65, 3.9, 0.05, { feet: [[-0.08, 0.15], [0.09, -0.17]], arms: [[[-0.25, 0.63, 0], [-0.15, 0.53, 0.1]], [[0.27, 0.66, -0.05], [0.31, 0.5, 0.05]]], cloak: true }, BRONZE);
  },
  // Two steps, a round basin with a thick edge, a bowl on a foot, and a pine cone.
  senatefountain: (g) => {
    const n = 20;
    g.cyl(0, 0, 0, 4.8, 4.8, 0.16, n, VEIN).cyl(0, 0.16, 0, 4.5, 4.5, 0.16, n, ASHLAR);
    g.cyl(0, 0.32, 0, 4, 3.8, 0.3, n, STONE, 0, 0, false).cyl(0, 0.62, 0, 3.8, 4.15, 0.35, n, STONE, 0, 0, false).cyl(0, 0.97, 0, 4.15, 4.05, 0.18, n, PALE).cyl(0, 1.12, 0, 3.55, 3.55, 0.06, n, WATER);
    g.cyl(0, 1.1, 0, 1.15, 0.72, 0.6, 14, STONE).cyl(0, 1.7, 0, 0.75, 0.75, 0.24, 14, PALE).cyl(0, 1.94, 0, 0.6, 0.38, 0.7, 14, STONE).cyl(0, 2.6, 0, 0.5, 0.5, 0.14, 14, PALE);
    g.cyl(0, 2.7, 0, 0.55, 1.75, 0.55, 18, STONE, 0, 0, false).cyl(0, 3.25, 0, 1.9, 1.9, 0.15, 18, PALE).cyl(0, 3.38, 0, 1.65, 1.65, 0.05, 18, WATER);
    for (let k = 0; k < 4; k++) g.box(Math.cos(k * 1.571 + 0.4) * 1.45, 2.92, Math.sin(k * 1.571 + 0.4) * 1.45, 0.42, 0.34, 0.42, PALE);
    g.cyl(0, 3.4, 0, 0.2, 0.16, 0.12, 8, PALE).ball(0, 3.78, 0, 0.28, 0.34, 0.28, STONE);
  },
  /**
   * The oldest church of the city, on the ground of eight hundred years ago: low aisles, a nave, arms with round roofs, a
   * round apse with two rows of arches between bands of dark and light stone, and a flat dome on a drum. The apse is at -z.
   */
  catalani: (g) => {
    const [LAVA, GREY, RENDER] = [0x4d4246, 0xcbb898, 0xd9bfa0];
    const [BACK, MID, NORTH] = [-10.8, -6.15, -Math.PI / 2];
    // Aisles, nave and the arms.
    g.box(0, 0, 5.65, 17.6, 7.1, 14.3, GREY).box(0, 0, 5.65, 17.8, 0.6, 14.5, SMOKE).box(0, 7.1, 5.65, 17.9, 0.3, 14.6, WORN).box(0, 7.4, 5.65, 17.2, 0.7, 14, TILE, 0, 0, 0.5, 1);
    g.box(0, 7, 5.75, 7.8, 4.6, 14.3, RENDER).box(0, 11.6, 5.75, 8.1, 0.3, 14.6, WORN).roofz(0, 11.9, 5.75, 8, 0.8, 14.4, RENDER);
    g.box(0, 0, MID, 17.8, 9.7, 9.3, GREY).box(0, 0, MID, 18, 0.6, 9.5, SMOKE).box(0, 9.7, MID, 18.2, 0.3, 9.7, WORN);
    g.roll(0, 8.1, MID, 4.3, 17, 14, RENDER, 0, true);
    // Drum and dome.
    g.box(0, 9.9, MID, 8.8, 2.3, 8.8, RENDER).cyl(0, 12.1, MID, 4.15, 4.15, 0.5, 16, WORN).cyl(0, 12.6, MID, 3.95, 3.95, 2.9, 16, STONE, 0, 0, false).cyl(0, 15.4, MID, 4.2, 4.2, 0.3, 16, WORN);
    g.cyl(0, 15.7, MID, 3.6, 2.6, 0.65, 16, RENDER, 0, 0, false).cyl(0, 16.35, MID, 2.6, 0.02, 0.45, 16, RENDER);
    for (let k = 0; k < 16; k++) {
      const [a, b] = [((k + 0.5) / 16) * Math.PI * 2, (k / 16) * Math.PI * 2];
      const at = [Math.cos(a) * 3.874, MID + Math.sin(a) * 3.874] as const;
      bay(g, at, a, 12.75, 1.3, 2.5, 0.05, k % 2 ? COPING : ROSE);
      bay(g, at, a, 12.75, 0.98, 2.3, 0.09, k % 4 === 3 ? GLASS : RENDER, k % 4 === 3 ? LAMP : 0);
      g.cyl(Math.cos(b) * 4.02, 12.6, MID + Math.sin(b) * 4.02, 0.1, 0.1, 1.9, 5, MARBLE, 0, 0, false);
    }
    // The apse: eight sides that one sees, an arch in each of them on both floors.
    const AZ = -9.3;
    g.cyl(0, 0, AZ, 3.62, 3.62, 10, 16, GREY, 0, 0, false).cyl(0, 0, AZ, 3.72, 3.72, 0.6, 16, SMOKE).cyl(0, 10, AZ, 3.78, 3.78, 0.3, 16, WORN).cyl(0, 10.3, AZ, 3.5, 0.6, 1.1, 16, RENDER);
    for (const y of [4.35, 9.1]) {
      g.cyl(0, y, AZ, 3.72, 3.72, 0.55, 16, LAVA).box(0, y, MID, 18, 0.55, 9.5, LAVA);
    }
    g.cyl(0, 4.9, AZ, 3.86, 3.86, 0.2, 16, PALE).box(0, 4.9, MID, 18.2, 0.2, 9.7, PALE);
    for (let k = 8; k < 16; k++) {
      const [a, b] = [((k + 0.5) / 16) * Math.PI * 2, (k / 16) * Math.PI * 2];
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const at = [c * 3.55, AZ + d * 3.55] as const;
      bay(g, at, a, 0.7, 1.3, 3.4, 0.05, k % 2 ? LAVA : COPING);
      bay(g, at, a, 0.7, 0.96, 3.1, 0.09, WORN);
      bay(g, at, a, 5.1, 1.28, 3.6, 0.05, COPING);
      bay(g, at, a, 5.1, 0.94, 3.3, 0.09, k === 11 ? GLASS : 0xb9a888, k === 11 ? LAMP : 0);
      if (k !== 11) tip(g, at, a, 7.75, 0.32, 0.13, LAVA);
      for (const y of [4.62, 9.37]) for (const u of [-0.36, 0.36]) tip(g, [c * 3.648 - d * u, AZ + d * 3.648 + c * u], a, y, 0.24, 0.03, PALE);
      if (k > 8) for (const [y, h] of [[0.6, 2.4], [5.1, 2.6]] as const) g.cyl(Math.cos(b) * 3.68, y, AZ + Math.sin(b) * 3.68, 0.11, 0.11, h, 5, MARBLE, 0, 0, false);
    }
    // The same on the arms: three arches beside the apse, and four at each end.
    const wall = (x: number, z: number, a: number): void => {
      bay(g, [x, z], a, 5.1, 1.5, 3.6, 0.05, COPING);
      bay(g, [x, z], a, 5.1, 1.12, 3.3, 0.09, 0xb9a888);
      tip(g, [x, z], a, 7.7, 0.36, 0.13, LAVA);
      const [c, d] = [Math.cos(a), Math.sin(a)];
      for (const y of [4.62, 9.37]) for (const u of [-0.45, 0.45]) tip(g, [x + c * 0.1 - d * u, z + d * 0.1 + c * u], a, y, 0.25, 0.03, PALE);
    };
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        wall(s * (4.72 + k * 1.66), BACK, NORTH);
        g.cyl(s * (5.55 + k * 1.66), 5.1, BACK - 0.04, 0.11, 0.11, 2.6, 5, MARBLE, 0, 0, false);
      }
      const out = s > 0 ? 0 : Math.PI;
      for (let k = 0; k < 4; k++) wall(s * 8.9, -10 + k * 1.66, out);
      // Windows with a ring of dark and light stones, below in the aisle and small ones above.
      for (let k = 0; k < 4; k++) {
        const z = 0.4 + k * 3.5;
        bay(g, [s * 8.8, z], out, 2.5, 2.5, 3.3, 0.05, LAVA);
        bay(g, [s * 8.8, z], out, 2.5, 2.05, 3.05, 0.09, COPING);
        bay(g, [s * 8.8, z], out, 2.5, 1.1, 2.5, 0.13, GLASS, LAMP);
        bay(g, [s * 3.9, z], out, 8.7, 1.5, 1.7, 0.05, ROSE);
        bay(g, [s * 3.9, z], out, 8.7, 0.7, 1.25, 0.09, GLASS, LAMP);
      }
      g.box(s * 8.8, 2.05, 5.65, 0.2, 0.4, 14.2, LAVA);
      bay(g, [s * 6, 12.8], -NORTH, 0.7, 2.6, 3.6, 0.05, PALE);
      bay(g, [s * 6, 12.8], -NORTH, 0.7, 1.7, 3.1, 0.09, DARK);
    }
    // Three doors, and a window above the middle one.
    bay(g, [0, 12.8], -NORTH, 0.7, 3.8, 5, 0.05, PALE);
    bay(g, [0, 12.8], -NORTH, 0.7, 2.9, 4.5, 0.09, ROSE);
    bay(g, [0, 12.8], -NORTH, 0.7, 2.1, 4, 0.13, DARK);
    bay(g, [0, 12.9], -NORTH, 8.4, 1.6, 2.4, 0.05, COPING);
    bay(g, [0, 12.9], -NORTH, 8.4, 0.9, 1.9, 0.09, GLASS, LAMP);
    g.box(0, 0, 13, 4.4, 0.35, 0.6, SMOKE).box(0, 12.6, 12.6, 0.14, 1.7, 0.14, LEAD).box(0, 13.6, 12.6, 0.8, 0.14, 0.14, LEAD);
  },
  // What the city was built up again with after 1908: plaster, a cornice and a flat roof.
  palazzo: (g) => {
    g.box(0, 0, 0, 11.7, 3.6, 9.7, 0xd9ccb4, 0, SHOP).box(0, 3.6, 0, 11.7, 10.6, 9.7, WHITE, T, WINDOWS).box(0, 3.45, 0, 11.9, 0.3, 9.9, PALE).box(0, 14.1, 0, 12, 0.5, 10, PALE).box(0, 14.6, 0, 11.3, 0.5, 9.3, 0xc9bfae);
    g.box(3.4, 15.1, -1.8, 2.6, 1.3, 2.2, WHITE, T).box(3.4, 16.4, -1.8, 2.8, 0.2, 2.4, TILE);
    // One long balcony, and a line under the next floor.
    g.box(0, 6.5, 4.9, 6.4, 0.9, 0.2, MARBLE).box(0, 10.4, 4.87, 11.6, 0.2, 0.1, PALE);
  },
  // One long front of eleven blocks: a floor with wide openings, and three plain rows of windows. No gap to the next piece.
  palazzata: (g) => {
    g.box(0, 0, 0, 12, 19, 9.8, WHITE, T).box(0, 0, 0, 11.94, 0.7, 9.9, SMOKE);
    g.box(0, 4.6, 0, 11.94, 0.3, 10, MARBLE).box(0, 19, 0, 12, 0.5, 10, MARBLE).box(0, 19.5, 0, 11.6, 0.4, 9, 0xb9b0a0);
    for (const s of [-1, 1]) {
      for (const x of [-4.5, -1.5, 1.5, 4.5]) {
        g.box(x, 0.7, s * 4.9, 1.8, 3.2, 0.14, DARK, 0, LAMP);
        for (const y of [6.2, 10.4, 14.6]) g.box(x, y, s * 4.92, 1.2, 2.2, 0.12, GLASS, 0, LAMP);
      }
      for (const z of [-2.4, 2.4]) for (const y of [6.2, 10.4, 14.6]) g.box(s * 5.99, y, z, 0.1, 2.2, 1.2, GLASS, 0, LAMP);
    }
  },
  // Two high floors with tall windows, a line between them, under a flat roof.
  zanca: (g) => {
    g.box(0, 0, 0, 12, 16.6, 9.7, WHITE, T).box(0, 0, 0, 11.94, 1.2, 9.9, SMOKE).box(0, 8, 0, 11.94, 0.4, 9.9, MARBLE);
    g.box(0, 16.6, 0, 12, 0.6, 10, MARBLE).box(0, 17.2, 0, 11.4, 1, 9.2, WHITE, T, 0, 0.98);
    for (const s of [-1, 1]) {
      for (const x of [-4, 0, 4]) for (const y of [2.6, 10]) g.box(x, y, s * 4.88, 1.5, 3.6, 0.12, DARK, 0, LAMP);
      for (const z of [-2.4, 2.4]) for (const y of [2.6, 10]) g.box(s * 5.99, y, z, 0.1, 3.6, 1.5, DARK, 0, LAMP);
    }
  },
  // The town hall, in parts: the middle with six square pillars under a gable, up a flight of steps.
  zancafront: (g) => {
    for (let k = 0; k < 8; k++) g.box(0, 0, 5.4 + (3.5 - k * 0.42) / 2, 17.4 - k * 0.1, (k + 1) * 0.235, 3.5 - k * 0.42, k % 2 ? 0xa9a39a : 0xb5afa6);
    g.box(0, 0, -1.6, 20.9, 1.9, 14.2, PLINTH).box(0, 1.9, -2, 20.7, 14.1, 13.3, WHITE, T);
    for (let k = 0; k < 6; k++) {
      const x = -8.9 + k * 3.56;
      g.box(x, 1.9, 5, 1.6, 1.9, 1.05, PLINTH).box(x, 3.8, 5, 1.2, 9.6, 0.9, CREAM).box(x, 13.4, 5, 1.45, 0.6, 1.02, PALE);
    }
    for (let k = 0; k < 5; k++) {
      const x = -7.12 + k * 3.56;
      g.box(x, 1.9, 4.7, 2.2, 4.9, 0.12, DARK, 0, LAMP).box(x, 7.5, 4.85, 2.3, 1, 0.5, SAND);
      g.box(x, 8.8, 4.7, 1.8, 3.7, 0.12, GLASS, 0, LAMP).box(x, 13, 4.7, 1.8, 0.6, 0.1, CLAY);
      g.box(x, 8.8, 4.7, 0.12, 3.66, 0.24, CREAM).box(x, 11.4, 4.7, 1.86, 0.12, 0.18, CREAM).box(x, 5.4, 4.7, 2.26, 0.14, 0.2, SAND);
    }
    // A smooth beam without letters, a cornice, and the gable with a plain round shield.
    g.box(0, 14, 4.7, 20.8, 2.1, 1.7, WHITE, T).box(0, 16, -1.35, 21.6, 0.5, 14.8, SAND);
    prism(g, [[-10.4, 16.5], [10.4, 16.5], [0, 20.6]], 2, 5.4, SAND);
    prism(g, [[-10.8, 16.5], [-9.2, 16.5], [0, 20.1], [0, 20.95]], 1.9, 5.9, CREAM);
    prism(g, [[10.8, 16.5], [0, 20.95], [0, 20.1], [9.2, 16.5]], 1.9, 5.9, CREAM);
    g.roll(0, 18.1, 5.45, 1.05, 0.16, 14, CREAM).roll(0, 18.1, 5.52, 0.75, 0.16, 14, CLAY);
    g.box(0, 20.4, 4, 1.3, 1.6, 1.3, CREAM).box(0, 22, 4, 0.9, 0.8, 0.9, CREAM, 0, 0, 0.6);
    for (const s of [-1, 1]) g.box(s * 10.1, 16.5, 4.2, 0.9, 2.3, 0.9, CREAM);
    g.roofz(0, 16.5, -3.3, 19.6, 3.3, 10.6, TILE);
    hallWindows(g, 'back', 8.65, [-7.5, -2.5, 2.5, 7.5]);
    teeth(g, 17, [-10.4, 15.62, 5.68], [10.4, 15.62, 5.68], 0.36, CREAM);
    // Three flags on slanting poles.
    for (const [x, left, middle, right] of [[-3.56, 0x2f4f9d, 0x2f4f9d, 0x2f4f9d], [0, 0x2f8a4e, PALE, 0xc93a32], [3.56, 0xe0b33a, 0xe0b33a, 0xc93a32]] as const) {
      g.limb(x, 8.3, 5, x, 10.6, 7, 0.06, SMOKE, 0.05);
      [left, middle, right].forEach((hex, k) => g.box(x - 0.5 + k * 0.5, 8.7, 6.6, 0.5, 1.6, 0.06, hex));
    }
  },
  // What lies between: two rows of windows on both sides. No gap to the next piece.
  zancawing: (g) => {
    hallBody(g, 16.6, 11.6, 0);
    for (const side of ['front', 'back'] as const) hallWindows(g, side, 5.8, [-6.2, -2.07, 2.07, 6.2]);
    for (const side of ['right', 'left'] as const) hallWindows(g, side, 8.27, [-2.9, 2.9]);
    g.roof(0, 16.9, 0, 16.6, 1.9, 10.4, TILE);
  },
  // The same wing under a roof of dark glass and metal that falls to all four sides, on a pale flat one.
  zancaglass: (g) => {
    hallBody(g, 16.6, 11.6, 0);
    for (const side of ['front', 'back'] as const) hallWindows(g, side, 5.8, [-6.2, -2.07, 2.07, 6.2]);
    for (const side of ['right', 'left'] as const) hallWindows(g, side, 8.27, [-2.9, 2.9]);
    g.roof(0, 16.85, 0, 12.8, 2.6, 10.2, 0x585e66, 0, 0x585e66, 0, 4.6).box(0, 19.4, 0, 3.8, 0.16, 0.3, 0x9aa2aa);
  },
  // Its corners stand out a little, with a wide pillar on each edge.
  zancaend: (g) => {
    hallBody(g, 12.2, 13.8, 0.8);
    for (const u of [-1, 1]) for (const v of [-1, 1]) g.box(u * 5.35, 1.9, v * 6.15, 1.72, 14, 1.66, WHITE, T).box(u * 5.35, 13.3, v * 6.15, 1.8, 0.6, 1.8, SAND);
    for (const side of ['front', 'back'] as const) hallWindows(g, side, 6.9, [-2.9, 0, 2.9]);
    for (const side of ['right', 'left'] as const) hallWindows(g, side, 6.1, [-3.4, 0, 3.4]);
    g.roof(0, 16.9, 0, 11, 2, 12.6, TILE, 0, TILE, 0, 4.6);
  },
  // The side towards the old fountain: between two straight ends the wall draws back in a curve, and a round porch stands in it.
  zancaside: (g) => {
    const [r, cz] = [5.125, 4.925];
    /** Below, wall: a point on the curve, `k` sevenths along it, `out` metres in front of the wall. */
    const at = (k: number, out: number, y: number): number[] => {
      const a = (k / 7 - 0.5) * 2.7;
      return [Math.sin(a) * (r - out), y, cz - Math.cos(a) * (r - out)];
    };
    /** A band along the curve, with an upper and a lower side. */
    const band = (y: number, h: number, out: number, back: number, hex: number, tint = 0): void => {
      for (let k = 0; k < 7; k++) {
        g.quad(at(k, out, y), at(k + 1, out, y), at(k + 1, out, y + h), at(k, out, y + h), hex, tint);
        g.quad(at(k, out, y + h), at(k + 1, out, y + h), at(k + 1, back, y + h), at(k, back, y + h), hex, tint);
        g.quad(at(k, back, y), at(k + 1, back, y), at(k + 1, out, y), at(k, out, y), hex, tint);
      }
    };
    /** Something flat on one of the seven stretches of the curve. */
    const patch = (k: number, y: number, w: number, h: number, out: number, hex: number, glow = 0): void => {
      const [p, q] = [at(k, out, y), at(k + 1, out, y)];
      const u = [0.5 - w / 3.86, 0.5 + w / 3.86];
      const [[x0, z0], [x1, z1]] = u.map((v) => [p[0]! + (q[0]! - p[0]!) * v, p[2]! + (q[2]! - p[2]!) * v]) as [number[], number[]];
      g.tri3([x0!, y, z0!], [x1!, y, z1!], [x1!, y + h, z1!], hex, glow).tri3([x0!, y, z0!], [x1!, y + h, z1!], [x0!, y + h, z0!], hex, glow);
    };
    g.box(0, 0, -4.45, 10.1, 16.4, 7.9, WHITE, T);
    for (let k = 0; k < 7; k++) g.quad(at(k, -0.4, 16.5), at(k + 1, -0.4, 16.5), [at(k + 1, 0, 0)[0]!, 16.5, -0.6], [at(k, 0, 0)[0]!, 16.5, -0.6], 0xb9b0a0);
    g.box(0, 16.4, -4.4, 10.2, 0.1, 7.6, 0xb9b0a0);
    for (let k = 0; k < 7; k++) g.quad(at(k, 0, 1.9), at(k + 1, 0, 1.9), at(k + 1, 0, 16), at(k, 0, 16), WHITE, T);
    for (let k = 0; k < 7; k++) g.quad([at(k, 0, 0)[0]!, 0, -0.6], [at(k + 1, 0, 0)[0]!, 0, -0.6], at(k + 1, 0, 0), at(k, 0, 0), PLINTH);
    band(0, 1.9, 0.1, 0, PLINTH);
    band(7.5, 0.35, 0.12, 0, SAND);
    band(14.4, 0.25, 0.12, 0, SAND);
    band(16, 0.45, 0.4, 0, SAND);
    band(16.45, 0.95, 0, -0.45, WHITE, T);
    for (const k of [1, 3, 5]) {
      patch(k, 8.7, 1.66, 4.2, 0.06, CREAM);
      patch(k, 8.95, 1.3, 3.7, 0.1, GLASS, LAMP);
      patch(k, 8.95, 0.14, 3.7, 0.14, CREAM);
      patch(k, 11.5, 1.36, 0.14, 0.16, CREAM);
      patch(k, 13.3, 1.5, 0.75, 0.06, CLAY);
    }
    patch(3, 1.9, 1.5, 3.6, 0.1, DARK, LAMP);
    // The straight ends, each with one bay between two flat pillars.
    for (const s of [-1, 1]) {
      const x = s * 10.45;
      g.box(x, 0, -2.3, 11.1, 1.9, 12.4, PLINTH).box(x, 1.9, -2.3, 10.9, 14.1, 12.2, WHITE, T);
      g.box(x, 7.5, -2.3, 11.1, 0.35, 12.44, SAND).box(x, 14.4, -2.3, 11.1, 0.25, 12.44, SAND).box(x, 16, -2.3, 11.6, 0.45, 13, SAND);
      g.box(x, 16.45, -2.3, 10.9, 0.95, 12.2, WHITE, T).roof(x, 17.4, -2.3, 10.4, 2.2, 11.6, TILE, 0, TILE, 0, 4.6);
      for (const u of [6.1, 14.7]) g.box(s * u, 1.9, 3.75, 1.7, 13.3, 0.5, WHITE, T).box(s * u, 13, 3.8, 1.86, 0.7, 0.64, SAND).box(s * u, 1.9, 3.78, 1.84, 0.4, 0.6, SAND);
      for (const v of [2.9, -7.5]) g.box(s * 15.85, 1.9, v, 0.5, 13.3, 1.7, WHITE, T).box(s * 15.9, 13, v, 0.62, 0.7, 1.86, SAND);
      teeth(g, 9, [x - 5.4, 15.62, 3.95], [x + 5.4, 15.62, 3.95], 0.36, CREAM);
      teeth(g, 9, [s * 16, 15.62, -8.2], [s * 16, 15.62, 3.6], 0.36, CREAM);
      // Heads of stone on the edge of the roof.
      for (const u of [7, 13.9]) g.ball(s * u, 17.75, 3.6, 0.42, 0.55, 0.4, SAND);
    }
    hallWindows(g, 'front', 3.8, [-10.4, 10.4]);
    hallWindows(g, 'right', 15.9, [-5, -2.3, 0.4]);
    hallWindows(g, 'left', 15.9, [-5, -2.3, 0.4]);
    // The porch: two pairs of pillars in front, one at each side, and a balcony with plants above.
    g.cyl(0, 0, 4.0, 4.75, 4.75, 0.35, 20, 0xa9a39a).cyl(0, 0.35, 4.0, 4.5, 4.5, 0.35, 20, 0xb5afa6);
    for (const a of [-1.42, -0.62, -0.36, 0.36, 0.62, 1.42]) {
      const [x, z] = [Math.sin(a) * 3.95, 4.0 + Math.cos(a) * 3.95];
      g.cyl(x, 0.7, z, 0.66, 0.66, 1.4, 8, PLINTH).cyl(x, 2.1, z, 0.55, 0.55, 4.1, 8, WHITE, T);
    }
    g.cyl(0, 6.2, 4.0, 4.5, 4.5, 1.1, 20, WHITE, T).cyl(0, 7.3, 4.0, 4.75, 4.75, 0.35, 20, SAND).cyl(0, 7.65, 4.0, 4.4, 4.4, 0.8, 20, WHITE, T).cyl(0, 8.45, 4.0, 4.55, 4.55, 0.14, 20, CREAM).cyl(0, 8.59, 4.0, 4.2, 4.2, 0.08, 20, TILE);
    for (const [a, size] of [[-1.2, 0.6], [-0.75, 0.42], [-0.2, 0.55], [0.5, 0.4], [0.95, 0.62], [1.35, 0.45]] as const) g.ball(Math.sin(a) * 3.7, 8.6 + size * 0.7, 4.0 + Math.cos(a) * 3.7, size * 0.85, size, size * 0.85, size > 0.5 ? 0x5f9a4c : 0x7bae58);
    g.box(0, 5.7, 5, 0.5, 0.5, 0.5, 0xffe9b0, 0, LAMP);
  },
  // The square tower at the end of one block of the harbour front: plain walls, three slits, and a crown one can see through.
  harbourtower: (g) => {
    g.box(0, 0, 0, 15.6, 25.6, 11.6, WHITE, T).box(0, 0, 0, 15.8, 1, 11.8, SMOKE).box(0, 25.6, 0, 15.8, 0.35, 11.8, PALE).box(0, 25.95, 0, 14.4, 0.1, 10.4, 0xb9b0a0);
    // The joints between its slabs of stone.
    for (let k = 0; k < 6; k++) g.box(0, 6.2 + k * 3.1, 0, 15.66, 0.12, 11.66, VEIN);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 6; k++) g.box(-7.4 + k * 2.96, 25.95, s * 5.4, 0.8, 3.1, 0.8, PALE);
      for (const z of [-2.6, 0, 2.6]) g.box(s * 7.4, 25.95, z, 0.8, 3.1, 0.8, PALE);
      g.box(0, 29.05, s * 5.4, 15.8, 0.7, 1, PALE).box(s * 7.4, 29.05, 0, 1, 0.7, 9.8, PALE);
      for (const x of [-1.8, 0, 1.8]) g.box(x, 19.4, s * 5.82, 0.8, 4.4, 0.14, DARK, 0, LAMP);
    }
    // A wide window behind a balcony, above the way in.
    g.box(0, 1, 5.82, 6, 3.4, 0.16, DARK, 0, LAMP).box(0, 4.7, 5.8, 8, 0.4, 0.4, PALE).box(0, 7.4, 5.82, 6.4, 3.6, 0.16, GLASS, 0, LAMP);
  },
  // The harbour front stands in blocks with gaps between them. Shops below, three rows of windows between flat pillars,
  // and a gallery of square openings on top. The colour of the block lies between the pillars. No gap to the next piece.
  quaybay: (g) => {
    quayBody(g, 13.25);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const x = -4.97 + k * 3.313;
        g.box(x, 1, s * 8.36, 2.2, 3.7, 0.14, DARK, 0, SHOP);
        for (const [y, h] of [[6.4, 2.3], [9.8, 2.3], [13.2, 1.8]] as const) g.box(x, y, s * 8.36, 1.3, h, 0.14, GLASS, 0, LAMP).box(x, y - 0.25, s * 8.4, 1.6, 0.2, 0.2, PALE);
        g.box(x, 16.8, s * 8.36, 2.1, 1.9, 0.14, 0x5a5048);
      }
      for (const x of [-3.313, 0, 3.313]) g.box(x, 5.7, s * 8.36, 0.7, 10, 0.3, PALE);
      for (const x of [-6.41, 6.41]) g.box(x, 5.7, s * 8.36, 0.35, 10, 0.3, PALE);
    }
  },
  // The way in and the stairs of such a block, half as wide.
  quaydoor: (g) => {
    quayBody(g, 6.625);
    for (const s of [-1, 1]) {
      g.box(0, 0, s * 8.44, 5, 7.2, 0.3, PALE).box(0, 0.4, s * 8.56, 3.2, 5.8, 0.12, DARK, 0, LAMP).box(0, 4, s * 8.59, 3.26, 0.25, 0.12, PALE);
      g.box(0, 8.2, s * 8.36, 3, 6.8, 0.2, PALE).box(0, 8.5, s * 8.4, 2.4, 6.2, 0.2, GLASS, 0, LAMP);
      for (const y of [10.4, 12.5]) g.box(0, y, s * 8.46, 2.46, 0.22, 0.14, PALE);
      for (const x of [-1.5, 1.5]) g.box(x, 16.8, s * 8.36, 1.9, 1.9, 0.14, 0x5a5048);
      for (const x of [-3.1, 3.1]) g.box(x, 5.7, s * 8.36, 0.35, 10, 0.3, PALE);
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
  // Two bell towers with a point. Between them three windows side by side, and bells in arches that step up under the gable.
  montaltofront: (g) => {
    const [frame, shade, door] = [0xaab0bc, 0x9d958c, 0x4a332b];
    g.box(0, 0, 0, 19.9, 0.2, 7.8, SMOKE).box(0, 0, -0.6, 10, 14, 6.4, PALE).box(0, 0, -0.6, 10.3, 1.3, 6.5, BLUSH);
    prism(g, [[-5, 14], [5, 14], [5, 18.2], [0, 21.8], [-5, 18.2]], -3.8, 2.6, PALE);
    for (const s of [-1, 1]) g.limb(s * 5.1, 18.25, 2.6, 0, 21.9, 2.6, 0.2, MARBLE, 0.2);
    arcade(g, [-4.9, 2.66], [0, 2.66], 17.35, 6, 0.65, shade, 0.7, 0.5, 3.55);
    arcade(g, [0, 2.66], [4.9, 2.66], 20.9, 6, 0.65, shade, 0.7, 0.5, -3.55);
    // The door in its pink stone, the marble tablets and the pots beside it.
    pointed(g, 0, 0.2, 2.55, 2.78, 4.2, 3.6, 2.2, BLUSH);
    pointed(g, 0, 0.2, 2.6, 2.86, 3.3, 3.5, 1.8, 0xb98c80);
    pointed(g, 0, 0.2, 2.7, 2.94, 2.5, 3.4, 1.4, door);
    for (const s of [-1, 1]) {
      g.box(s * 3.5, 2.6, 2.62, 1.3, 1, 0.1, MARBLE).cyl(s * 2.9, 0.2, 3.3, 0.32, 0.45, 0.9, 6, CLAY).ball(s * 2.9, 1.45, 3.3, 0.55, 0.5, 0.55, LEAF);
    }
    // Three tall windows, the middle one a little taller.
    for (const [x, h] of [[-2.5, 3.1], [0, 3.5], [2.5, 3.1]] as const) {
      pointed(g, x, 7.4, 2.55, 2.68, 1.9, h, 1.5, frame);
      pointed(g, x, 7.6, 2.6, 2.76, 1.15, h - 0.2, 1, GLASS);
    }
    g.box(0, 7.1, 2.6, 10.05, 0.3, 0.24, frame);
    // The greeting to Mary, in letters on the wall.
    LETTERS.forEach((strokes, k) => {
      const x = -3.1 + k * 0.72 + (k > 2 ? 0.55 : 0);
      for (const [x0, y0, x1, y1] of strokes) g.limb(x + x0 * 0.45, 12.85 + y0 * 0.75, 2.66, x + x1 * 0.45 + 0.001, 12.85 + y1 * 0.75, 2.66, 0.07, DARK, 0.07);
    });
    for (const [x, y] of [[-3.9, 14.5], [-1.95, 15.7], [0, 16.9], [1.95, 15.7], [3.9, 14.5]] as const) {
      arcade(g, [x - 0.75, 2.64], [x + 0.75, 2.64], y - 0.15, 1, 2.45, MARBLE, 1, 0.3);
      arcade(g, [x - 0.55, 2.68], [x + 0.55, 2.68], y, 1, 2.1, DARK, 1, 0.3);
      g.cyl(x, y + 0.45, 2.78, 0.34, 0.16, 0.6, 6, BRONZE).box(x, y - 0.3, 2.7, 1.7, 0.2, 0.3, frame);
    }
    for (const x of [-2.93, -0.98, 0.98, 2.93]) g.box(x, 14, 2.65, 0.3, Math.abs(x) > 2 ? 2.6 : 3.8, 0.2, PALE);
    // Above the gable Mary, with an angel on each side.
    g.box(0, 21.3, 2.1, 2.4, 1.3, 1, PALE).box(0, 22.6, 2.1, 2.7, 0.25, 1.2, MARBLE);
    figure(g, 0, 22.85, 2.1, 1.9, MARBLE);
    for (const s of [-1, 1]) g.ball(s * 1, 23.2, 2.1, 0.3, 0.4, 0.3, MARBLE);
    for (const s of [-1, 1]) {
      const x = s * 7.35;
      g.box(x, 0, 0, 4.8, 23.4, 4.8, PALE).box(x, 0, 0, 5.1, 1.3, 5.1, BLUSH);
      // A tall window below, then two arches, then three: under each cornice a row of small arches.
      pointed(g, x, 4.2, 2.3, 2.48, 1.8, 4, 1.4, frame);
      pointed(g, x, 4.4, 2.4, 2.54, 1.05, 3.8, 1, GLASS);
      g.box(x, 2.2, 2.42, 1.4, 1.6, 0.1, MARBLE);
      for (const y of [11.6, 18.2, 22.8]) g.box(x, y, 0, 5.3, 0.45, 5.3, MARBLE);
      for (const [from, to] of faces(x, 0, 2.46)) {
        for (const y of [10.75, 17.35, 21.95]) arcade(g, from, to, y, 5, 0.75, shade, 0.7, 0.5);
      }
      for (const [from, to] of faces(x, 0, 2.43)) {
        arcade(g, within(from, to, 0.1), within(from, to, 0.9), 13.1, 2, 3.6, frame, 0.95);
        arcade(g, within(from, to, 0.16), within(from, to, 0.84), 19.1, 3, 2.3, frame, 0.95);
      }
      for (const [from, to] of faces(x, 0, 2.47)) {
        arcade(g, within(from, to, 0.13), within(from, to, 0.87), 13.3, 2, 3.1, DARK, 0.76);
        arcade(g, within(from, to, 0.19), within(from, to, 0.81), 19.3, 3, 1.9, DARK, 0.7);
      }
      // A roof with four sides, and small points at its corners.
      g.box(x, 23.4, 0, 4.5, 8, 4.5, TILE, 0, 0, 0).ball(x, 31.6, 0, 0.3, 0.3, 0.3, LEAD).box(x, 31.6, 0, 0.14, 1.8, 0.14, LEAD).box(x, 32.6, 0, 0.8, 0.14, 0.14, LEAD);
      for (const u of [-2.2, 2.2]) for (const v of [-2.2, 2.2]) g.box(x + u, 23.25, v, 0.5, 0.8, 0.5, MARBLE).box(x + u, 24.05, v, 0.5, 0.7, 0.5, MARBLE, 0, 0, 0);
    }
  },
  montaltobody: (g) => {
    g.box(0, 0, 8.5, 10, 13, 19, PALE).roofz(0, 13, 8.5, 10.6, 4, 19, TILE).box(0, 0, -9, 19.6, 12, 18, PALE).box(0, 12, -9, 20, 0.5, 18.4, MARBLE).roof(0, 12.5, -9, 20, 4.4, 18.4, TILE, 0, PALE);
    g.box(0, 0, 0, 10.2, 1.3, 36.2, BLUSH).box(0, 0, -9, 19.9, 1.3, 18.3, BLUSH);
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
    arch(g, 0, 0, 8.24, 2.6, 3.2, DARK, false, 0.5);
    g.cyl(0, 31.6, 0, 1.9, 1.7, 4.2, 12, WHITE, 0, 0, false).cyl(0, 35.8, 0, 2.3, 2.3, 0.3, 12, LEAD).cyl(0, 36.1, 0, 1.4, 1.4, 1.9, 12, GLASS, 0, LAMP, false).cyl(0, 38, 0, 1.8, 0.2, 1.3, 12, LEAD).box(0, 39.3, 0, 0.1, 1.4, 0.1, LEAD);
  },
  // Three arches to drive through, and Time who uncovers Messina above the clock.
  teatrofront: (g) => {
    const [wall, rough, line, door] = [0xe9d6b0, 0xdcc69c, 0xb9a27a, 0x8a4a2c];
    // Three floors on both sides, with a line between them, and a porch of two floors that stands out in the middle.
    g.box(0, 0, -2.2, 27.2, 6.7, 7.2, rough).box(0, 6.7, -2.2, 27, 12.9, 7, wall).box(0, 0, 0, 27.6, 0.7, 11.8, SMOKE);
    for (const [y, h] of [[6.5, 0.5], [13.4, 0.6]] as const) g.box(0, y, -2.2, 27.6, h, 7.6, line);
    teeth(g, 26, [-13.5, 19.1, 1.6], [13.5, 19.1, 1.6], 0.42, line);
    g.box(0, 19.5, -2.2, 27.8, 0.55, 8, line).box(0, 20.05, -2.6, 25.6, 0.9, 6, wall).box(0, 20.95, -2.6, 26, 0.25, 6.4, LEAD);
    g.box(0, 0.7, 3.1, 16.4, 5.8, 3.6, rough).box(0, 7, 3.1, 16.2, 6.6, 3.5, wall).box(0, 6.5, 3.1, 17, 0.5, 4.5, line).box(0, 13.4, 3.1, 17, 0.6, 4.5, line);
    // The roof of the porch has a low wall around it.
    g.box(0, 14, 5, 16.6, 1.1, 0.4, PALE);
    for (const e of [-1, 1]) g.box(e * 8.1, 14, 3.1, 0.4, 1.1, 3.6, PALE);
    for (const x of [-4.3, 0, 4.3]) {
      // Open arches below with the doors far inside, high round windows above them.
      arch(g, x, 0.7, 4.88, 3.1, 3.6, PALE, false, 0.2);
      arch(g, x, 0.7, 4.96, 2.5, 3.6, DARK, false, 0.2);
      g.box(x, 0.7, 5.04, 1.3, 3, 0.08, door);
      arch(g, x, 7.8, 4.83, 3.1, 2.9, PALE, false, 0.2);
      arch(g, x, 7.8, 4.9, 2.5, 2.9, GLASS, false, 0.2, LAMP);
      g.box(x, 7.8, 5.03, 0.14, 4, 0.08, door).box(x, 10.5, 5.03, 2.4, 0.16, 0.08, door).box(x, 8.6, 5.05, 2.7, 0.18, 0.3, PALE);
      for (const u of [-1, -0.5, 0, 0.5, 1]) g.box(x + u, 7.8, 5.05, 0.18, 0.8, 0.18, PALE);
    }
    // Round pillars between the arches, square ones at the corners.
    for (const x of [-6.45, -2.15, 2.15, 6.45]) {
      for (const [y, h] of [[0.7, 5.4], [7.1, 6]] as const) g.box(x, y, 5.15, 0.95, 0.6, 0.6, PALE).cyl(x, y + 0.6, 5.15, 0.36, 0.32, h - 1.1, 8, PALE).box(x, y + h - 0.5, 5.15, 0.95, 0.4, 0.6, PALE);
    }
    for (const e of [-1, 1]) {
      for (const y of [0.7, 7]) g.box(e * 7.9, y, 4.8, 0.7, y < 1 ? 5.8 : 6.4, 0.4, PALE);
      // At the sides of the porch as well.
      arch(g, e * 8.22, 0.7, 3, 2, 3.6, DARK, true, 0.16);
      arch(g, e * 8.14, 7.8, 3, 2.1, 2.8, GLASS, true, 0.16, LAMP);
      // The wings: a door with a relief above it, then windows in threes.
      g.box(e * 10.9, 0.7, 1.42, 2.3, 4, 0.16, PALE).box(e * 10.9, 0.7, 1.5, 1.7, 3.6, 0.16, door).box(e * 10.9, 5.1, 1.42, 3.2, 1, 0.14, MARBLE);
      for (const [y, h] of [[7.9, 3.7], [14.9, 3]] as const) {
        g.box(e * 10.9, y - 0.2, 1.33, 4.1, h + 0.6, 0.16, PALE).box(e * 10.9, y + h + 0.35, 1.4, 4.4, 0.3, 0.4, line);
        for (const u of [-1.25, 0, 1.25]) g.box(e * 10.9 + u, y, 1.4, 0.9, h, 0.14, GLASS, 0, LAMP);
      }
      g.box(e * 10.9, 7.9, 1.55, 3.7, 0.9, 0.14, PALE);
      for (const x of [8.7, 13.2]) g.box(e * x, 0.7, 1.4, 0.7, 5.8, 0.2, PALE).box(e * x, 7, 1.3, 0.7, 6.4, 0.24, PALE);
      for (const z of [-4, -2, 0]) for (const [y, h] of [[8, 3.4], [15, 2.6]] as const) g.box(e * 13.5, y, z, 0.14, h, 1, GLASS, 0, LAMP);
    }
    // Time, with wings, finds the truth. They stand on a block with the name of the house.
    g.box(0, 14, 4.3, 4.6, 3.3, 1.7, rough).box(0, 14.7, 5.2, 3.7, 2.1, 0.08, WHITE).box(0, 17.3, 4.3, 5, 0.4, 2.1, line).box(0, 17.7, 4.3, 3.2, 0.5, 1.6, rough);
    for (const [y, w] of [[16.05, 1.6], [15.45, 2.7]] as const) g.box(0, y, 5.25, w, 0.3, 0.05, DARK);
    figure(g, -0.55, 18.2, 4.3, 4.3, MARBLE);
    figure(g, 0.85, 18.2, 4.4, 3.3, MARBLE);
    g.limb(-0.2, 21.3, 4.4, 0.35, 22.2, 4.7, 0.16, MARBLE, 0.12).ball(0.4, 22.4, 4.7, 0.2, 0.28, 0.2, MARBLE).limb(1.2, 20.5, 4.4, 1.75, 19.6, 4.6, 0.13, MARBLE, 0.1);
    prism(g, [[-1, 19.8], [-0.8, 21.6], [-1, 23.3], [-1.65, 23.7], [-1.9, 22.2], [-1.5, 20.4]], 3.8, 4.05, MARBLE);
    prism(g, [[-0.35, 21.6], [0.05, 22.4], [0, 23.6], [-0.4, 23.3]], 3.8, 4.05, MARBLE);
  },
  // Low and long, of travertine: one row of high windows, and a roof that stands out.
  travertine: (g) => {
    g.box(0, 0, 0, 12, 8.6, 9.6, WHITE, T).box(0, 0, 0, 11.95, 0.5, 9.8, SMOKE).box(0, 8.6, 0, 12, 0.4, 10, MARBLE);
    for (const s of [-1, 1]) {
      for (const x of [-4.5, -1.5, 1.5, 4.5]) g.box(x, 0.8, s * 4.8, 1.9, 4.7, 0.12, GLASS, 0, LAMP).box(x, 6.4, s * 4.8, 1.9, 1.2, 0.12, GLASS, 0, LAMP);
      g.box(0, 5.7, s * 4.86, 11.9, 0.3, 0.28, MARBLE);
      for (const z of [-2.4, 2.4]) g.box(s * 5.98, 0.8, z, 0.08, 4.7, 1.9, GLASS, 0, LAMP);
    }
  },
  ...GALLERY,
  ...ANTONELLO,
  // A piece of a long low building of two floors: cream, a window with a round top after the other, dark red shutters and
  // pale heads over the upper ones, under a flat roof. Both long sides have their windows, and no gap to the next piece.
  archwing: (g) => {
    // The bands end a little short of the wall, so that no two faces lie in one plane.
    g.box(0, 0, 0, 12, 8.4, 10.6, 0xecdcb4, T).box(0, 0, 0, 11.94, 0.7, 10.8, PLINTH).box(0, 4.3, 0, 11.94, 0.25, 10.9, MARBLE);
    g.box(0, 8.4, 0, 12, 0.4, 11.2, MARBLE).box(0, 8.8, 0, 11.9, 0.06, 10, 0xc9bda8);
    for (const s of [-1, 1]) {
      const z = s * 5.34;
      for (const x of [-4.5, -1.5, 1.5, 4.5]) {
        for (const [y, high] of [[1.2, 1.9], [5, 2]] as const) {
          // Flat panes on the wall: the opening, its round head in three faces and a shutter to each side.
          const at = (dx: number, dy: number, out = 0): number[] => [x + s * dx, y + dy, z + s * out];
          g.quad(at(-0.55, 0), at(0.55, 0), at(0.55, high), at(-0.55, high), GLASS, 0, LAMP);
          g.quad(at(-0.55, high), at(0.55, high), at(0.35, high + 0.45), at(-0.35, high + 0.45), y > 4 ? MARBLE : GLASS);
          // From the smaller dx to the larger, so that both shutters face the same way as the pane.
          for (const [a, b] of [[-0.95, -0.58], [0.58, 0.95]] as const) g.quad(at(a, 0, 0.02), at(b, 0, 0.02), at(b, high, 0.02), at(a, high, 0.02), 0x7e3b34);
          if (y > 4) g.box(x, y - 0.22, s * 5.4, 1.5, 0.14, 0.22, MARBLE);
        }
      }
    }
  },
  // The gunners of the battery of Masotto, who stayed with their cannon at Adua: three of them on a high block of
  // warm granite, two old field guns beside it and two barrels crossed at its foot.
  masotto: (g) => {
    // The broad stepped foot, the narrower die with its plate, the frieze with five discs and the cornice.
    g.box(0, 0, 0, 5, 0.6, 4, GRANITE).box(0, 0.6, 0, 4.3, 0.5, 3.3, GRANITE).box(0, 1.1, 0, 2.9, 1.6, 2.2, GRANITE);
    g.box(0, 1.3, 1.11, 1.9, 1.15, 0.08, PATINA_DARK);
    for (const s of [-1, 1]) g.box(s * 1.46, 1.3, 0, 0.08, 1.15, 1.5, PATINA_DARK);
    g.box(0, 2.7, 0, 3.2, 0.55, 2.5, GRANITE);
    for (let k = -2; k <= 2; k++) g.roll(k * 0.56, 2.97, 1.27, 0.19, 0.08, 8, BRONZE);
    g.box(0, 3.25, 0, 3.6, 0.35, 2.9, GRANITE);
    // The rock that the group is on.
    g.box(0, 3.6, 0, 3, 0.5, 2.2, PATINA_DARK, 0, 0, 0.75);
    // One stands upright in his helmet, his rifle held low to his right.
    figure(g, -0.25, 4.1, 0.1, 2.5, BRONZE);
    g.ball(-0.25, 6.52, 0.1, 0.3, 0.2, 0.3, BRONZE).box(-0.25, 6.4, 0.1, 0.72, 0.07, 0.72, BRONZE);
    g.limb(-0.55, 5.5, 0.2, -1.25, 4.75, 0.5, 0.13, BRONZE, 0.1).limb(-0.6, 5.1, 0.4, -2.1, 4.15, 0.75, 0.11, PATINA_DARK, 0.08);
    // The second sits bent behind him, the third lies at his feet across the rock.
    g.box(0.75, 4.1, -0.5, 0.65, 0.5, 0.75, BRONZE).box(0.7, 4.55, -0.55, 0.55, 0.9, 0.45, BRONZE, 0, 0, 0.8).ball(0.55, 5.62, -0.4, 0.24, 0.25, 0.24, BRONZE);
    g.limb(-1.1, 4.3, 0.85, 0.5, 4.42, 0.9, 0.28, BRONZE, 0.25).limb(0.5, 4.42, 0.9, 1.5, 4.22, 0.75, 0.2, BRONZE, 0.13).ball(-1.3, 4.5, 0.85, 0.26, 0.24, 0.24, BRONZE);
    // The barrel of a gun points out to the right behind them.
    g.limb(0, 4.6, -0.75, 2.5, 5, -0.85, 0.3, PATINA_DARK, 0.2);
    // Two barrels crossed on a low pale stone.
    g.box(0, 0, 3.2, 2.3, 0.4, 1.7, VEIN);
    g.limb(-1.2, 0.62, 2.45, 1.2, 0.62, 3.95, 0.24, BRONZE, 0.17).limb(1.2, 0.86, 2.45, -1.2, 0.86, 3.95, 0.24, BRONZE, 0.17);
    // The field guns, each on its own small plate: two wheels with spokes, the barrel to the front, the trail behind.
    for (const s of [-1, 1]) {
      const x = s * 4.2;
      g.box(x, 0, 0.2, 2.2, 0.16, 3, VEIN);
      for (const side of [-1, 1]) wheel(g, x + side * 0.78, 1.18, 0.4, 1.02, IRON);
      g.roll(x, 1.18, 0.4, 0.09, 1.7, 6, IRON, 0, true);
      g.limb(x, 1.35, -0.2, x, 1.6, 2.4, 0.28, IRON, 0.17).limb(x, 1.15, 0.3, x, 0.2, -1.9, 0.2, IRON, 0.14);
    }
  },
  // A fountain of our day on the seafront: a pale shell tilted on a waisted stone foot, a larger brown one lying open like
  // a boat, their points nearly touching, on a floor of cobbles with a low curved wall and its bench step.
  seafountain: (g) => {
    g.cyl(0, 0, 0, 5.6, 5.5, 0.14, 14, COBBLE);
    // The wall of worn concrete, to the west.
    const at = (k: number, r: number): [number, number] => [-Math.cos((k - 3.5) * 0.3) * r, Math.sin((k - 3.5) * 0.3) * r];
    for (let k = 0; k < 7; k++) {
      for (const [r, high, deep, hex] of [[5.9, 0.95, 0.4, WORN_CONCRETE], [5.35, 0.42, 0.55, VEIN]] as const) {
        const [[ax, az], [bx, bz]] = [at(k, r), at(k + 1, r)];
        const len = Math.hypot(bx - ax, bz - az) / 2;
        const [mx, mz, ux, uz] = [(ax + bx) / 2, (az + bz) / 2, (bx - ax) / (2 * len), (bz - az) / (2 * len)];
        const c = (l: number, o: number, y: number): number[] => [mx + ux * l - uz * o, y, mz + uz * l + ux * o];
        const o = deep / 2;
        g.quad(c(-len, o, high), c(len, o, high), c(len, -o, high), c(-len, -o, high), hex);
        g.quad(c(-len, -o, 0), c(-len, -o, high), c(len, -o, high), c(len, -o, 0), hex);
        g.quad(c(len, o, 0), c(len, o, high), c(-len, o, high), c(-len, o, 0), hex);
        // Each stone has its ends: the wall is looked into at its two ends and at its bends.
        g.quad(c(-len, o, 0), c(-len, o, high), c(-len, -o, high), c(-len, -o, 0), hex);
        g.quad(c(len, -o, 0), c(len, -o, high), c(len, o, high), c(len, o, 0), hex);
        // And an underside, which is seen while it goes over the edge.
        g.quad(c(-len, -o, 0), c(len, -o, 0), c(len, o, 0), c(-len, o, 0), hex);
      }
    }
    // The lower shell, brown and pebbled, its hollow side up.
    shell(g, 1.5, 1.5, 8.6, 3.4, 1.4, 0.35, 0x8d6f55, 0xa2866a, 0x5e4a3a);
    // The rough foot, narrow in the middle, and the pale shell on it.
    g.cyl(0, 0.1, -3.4, 1.15, 0.6, 1.2, 8, 0x8f8578, 0, 0, false).cyl(0, 1.3, -3.4, 0.6, 1, 1.1, 8, 0x9a9083);
    shell(g, 4.6, -3.1, 5.6, 2.8, 2.1, -2.1, 0xcdcbc4, 0xb9b8b2, 0xa9a8a2);
  },
};
