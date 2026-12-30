/** What the port and the shore share: colours, and shapes made of a few primitives. */
import { TAU } from '../../core/math';
import type { Geo } from '../geometry';

export const WHITE = 0xffffff;
export const CREAM = 0xf4efe2;
export const DARK = 0x3b4252;
export const STEEL = 0x8d95a3;
export const STONE = 0xd9d2c2;
export const WOOD = 0xb98556;
export const PLANK = 0xc9a273;
export const TYRE = 0x2b2f3a;
export const GLASS = 0x35506b;
export const LIGHT = 0xffe9b0;
export const SLATE = 0x54697c;
export const RED = 0xd9483b;
export const YELLOW = 0xf0b63c;
export const TEAL = 0x3f8f9d;
export const ICE = 0xcfe6ee;

/** Tint and glow kinds, as in geometry.ts, which imports the files with the models. */
export const T = 1;
/** Containers in one stack: the first of eight tints that each give a colour of their own, another one in every stack. See season.ts. */
export const BOXED = 9;
export const WINDOWS = 1;
export const PANES = 2;
export const LAMP = 3;
export const ALWAYS = 4;

/**
 * Moving parts, see SHAPE_BODY in season.ts: what runs along the arm of a container crane, what hangs
 * from it, and all that turns on a dock crane. All of a bird is one of the last four: what stays as it
 * is, a wing, and the neck and head of a swan.
 */
export const MOVES = { trolley: 1, load: 2, jib: 3, bird: 4, wing: 5, neck: 6, head: 7 } as const;
/**
 * Parts of a house whose size is up to the map, see models/terraces.ts and SHAPE_BODY in season.ts. Nothing is
 * stretched: what is close to an edge stays as far from it, and what is in the middle stays there. `modern` are the walls
 * of a plain block, `ridge` is that of a roof, and `some` have it and others do not. The others are measured from the
 * highest floor that they need: `storey` in a house, `level` in a plain block, `left` and `right` beside the windows on
 * either side of the middle of a house. `cut` are walls that end early, at a corner that is cut off.
 * From `tank` on they are small things on a flat roof, see `ONTOP`: only some houses have them, and none on a narrow roof.
 */
export const SLICE = { plain: 8, modern: 9, left: 10, right: 11, ridge: 12, some: 13, storey: 14, level: 15, cut: 16, tank: 17, aerial: 18, wash: 19, shade: 20 } as const;

/** Out of a hundred pieces with a flat roof, how many have it. */
export const ONTOP = { some: 35, tank: 45, aerial: 50, wash: 20, shade: 16 } as const;

export type P = readonly [number, number, number];

/** Four corners in one plane, seen from both sides. */
export function plate(g: Geo, a: P, b: P, c: P, d: P, hex: number, tint = 0): Geo {
  return g.sheet(a, b, c, hex, tint).sheet(a, c, d, hex, tint);
}

/** Pitched roof with its ridge along z that can take the tint. */
export function pitch(g: Geo, x: number, y: number, z: number, w: number, h: number, d: number, hex: number, tint = 0): Geo {
  return g.box(x, y, z, w, h, d, hex, tint, 0, 0.02, 1);
}

/** The same with pale boards along the edge, and the tinted wall in both gables. */
export function gable(g: Geo, x: number, y: number, z: number, w: number, h: number, d: number, hex: number): Geo {
  g.roofz(x, y, z, w, h, d, hex);
  pitch(g, x, y, z, w * 0.93, h * 0.93, d + 0.08, CREAM);
  return pitch(g, x, y, z, w * 0.78, h * 0.78, d + 0.14, WHITE, T);
}

/** Striped cloth that slopes down towards +z, with a hem at its lower edge. */
export function awning(g: Geo, x: number, y: number, z: number, w: number, out: number, drop: number, n: number, hex: number, tint = 0): Geo {
  const s = w / n;
  for (let k = 0; k < n; k++) {
    const a = x - w / 2 + k * s;
    const [paint, t] = k % 2 ? [CREAM, 0] : [hex, tint];
    plate(g, [a, y - drop, z + out], [a + s, y - drop, z + out], [a + s, y, z], [a, y, z], paint, t);
    plate(g, [a, y - drop - 0.3, z + out], [a + s, y - drop - 0.3, z + out], [a + s, y - drop, z + out], [a, y - drop, z + out], paint, t);
  }
  return g;
}

/** A ring to throw to people in the water, flat against a wall that looks at +z. */
export function lifebuoy(g: Geo, x: number, y: number, z: number, r: number): Geo {
  return g.roll(x, y, z, r, 0.14, 8, 0xe8643c).roll(x, y, z + 0.02, r * 0.5, 0.16, 8, CREAM);
}

/** A round face that looks at +z. */
export function disc(g: Geo, x: number, y: number, z: number, r: number, n: number, hex: number, glow = 0): Geo {
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * TAU, ((k + 1) / n) * TAU];
    g.tri3([x, y, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(b) * r, y + Math.sin(b) * r, z], hex, glow);
  }
  return g;
}

/** A low wall around a flat roof. The long sides run past the short ones, so that no two tops meet in one face. */
export function rim(g: Geo, x: number, y: number, z: number, w: number, d: number, hex: number, tint = 0): Geo {
  const t = 0.3;
  g.box(x, y, z + d / 2 - t / 2, w, 0.5, t, hex, tint).box(x, y, z - d / 2 + t / 2, w, 0.5, t, hex, tint);
  return g.box(x + w / 2 - t / 2 - 0.03, y, z, t, 0.45, d - t * 2, hex, tint).box(x - w / 2 + t / 2 + 0.03, y, z, t, 0.45, d - t * 2, hex, tint);
}

/** Air conditioning: a box with a fan on top. */
export function cooler(g: Geo, x: number, y: number, z: number, s = 1): Geo {
  g.box(x, y, z, 1.5 * s, 0.16, 1.1 * s, DARK).box(x, y + 0.16, z, 1.6 * s, 0.85 * s, 1.2 * s, 0xc3cad1).cyl(x, y + 0.16 + 0.85 * s, z, 0.46 * s, 0.46 * s, 0.09, 9, DARK);
  return g.box(x + 0.81 * s, y + 0.34, z, 0.04, 0.5 * s, 0.85 * s, STEEL);
}

/** What draws the air out of a kitchen, with a hood over it. */
export function extractor(g: Geo, x: number, y: number, z: number, h = 1): Geo {
  return g.box(x, y, z, 0.9, 0.35, 0.9, STEEL).cyl(x, y + 0.35, z, 0.26, 0.26, h, 8, 0xb4bcc4).cyl(x, y + 0.45 + h, z, 0.46, 0.1, 0.26, 8, STEEL);
}

/** Pipes that end above a roof. */
export function vents(g: Geo, x: number, y: number, z: number, n = 2): Geo {
  for (let k = 0; k < n; k++) g.cyl(x + k * 0.55, y, z, 0.11, 0.11, 0.55 + (k % 2) * 0.2, 6, 0xb4bcc4);
  return g;
}

/** A small board with a name on it that is lit at night, looking at +z. */
export function nameboard(g: Geo, x: number, y: number, z: number, w: number, back: number, ink: number): Geo {
  g.box(x, y, z, w, 0.62, 0.12, back);
  const n = Math.max(4, Math.round((w - 0.5) / 0.42));
  const step = (w - 0.5) / n;
  // Strokes of different heights read as letters from afar.
  for (let k = 0; k < n; k++) g.box(x - w / 2 + 0.25 + step * (k + 0.5), y + 0.15, z + 0.08, step * 0.62, k % 3 === 0 ? 0.36 : 0.26, 0.05, ink, 0, ALWAYS);
  return g;
}

/** A sign that hangs from an arm over the pavement and is seen by whoever walks along the front at `z`. */
export function blade(g: Geo, x: number, y: number, z: number, hex: number, mark: number): Geo {
  g.box(x, y, z + 0.6, 0.07, 0.07, 1.2, DARK).box(x, y - 0.12, z + 0.72, 0.04, 0.12, 0.5, DARK);
  g.roll(x, y - 0.55, z + 0.72, 0.46, 0.1, 12, hex, 0, true);
  for (const s of [-1, 1]) g.ball(x + s * 0.06, y - 0.55, z + 0.72, 0.04, 0.24, 0.24, mark);
  return g;
}

/** A plant in a pot. */
export function pot(g: Geo, x: number, z: number, hex = 0x5f9e4a, r = 0.42): Geo {
  return g.cyl(x, 0, z, 0.22, 0.3, 0.45, 8, 0xb5654a).ball(x, 0.45 + r * 0.8, z, r, r, r, hex);
}

/** The outline of a trolley, `s` metres wide, on a wall that looks at +z or, turned round, at -z. */
export function trolleyIcon(g: Geo, x: number, y: number, z: number, s: number, f: 1 | -1, hex: number): Geo {
  const line = (x0: number, y0: number, x1: number, y1: number): void => void g.limb(x + x0 * s * f, y + y0 * s, z, x + x1 * s * f, y + y1 * s, z, 0.045 * s, hex, 0.045 * s);
  line(-0.55, 0.86, -0.36, 0.82);
  line(-0.36, 0.82, -0.2, 0.22);
  line(-0.2, 0.22, 0.4, 0.22);
  for (const [h, a, b] of [[0.72, -0.33, 0.52], [0.55, -0.29, 0.47], [0.38, -0.25, 0.42]] as const) line(a, h, b, h);
  line(0.52, 0.72, 0.42, 0.38);
  for (const u of [-0.12, 0.32]) g.roll(x + u * s * f, y + 0.08 * s, z, 0.09 * s, 0.06, 8, hex);
  return g;
}
