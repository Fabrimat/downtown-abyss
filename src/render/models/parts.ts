/** What the port and the shore share: colours, and shapes made of a few primitives. */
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
