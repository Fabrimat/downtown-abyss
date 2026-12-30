/**
 * Houses of a real city that stand wall to wall, see src/render/models/terraces.ts. The map has them in pieces. This
 * looks at all pieces of a block, and tells each of them what it is a part of: which of its sides are open, whether it
 * stands at a corner, and what colour and roof its house has.
 */
import { cos, sin } from '../../core/exact';
import { hash01 } from '../../core/rng';
import type { ArchKey } from '../archetypes';

/**
 * How they are built, in metres. The models are `size` wide and deep and `high` high. Their floor at the street is
 * `street` high, and `attic` is what the cornice and the wall around the terrace need. The height of a house is
 * measured, so its other floors share what is left: as many as come closest to `floor` each, or to `later` in a plain
 * block. The shader counts them in the same way.
 */
export const TERRACE = { size: 11, high: 13, street: 4.2, floor: 4, later: 3.1, attic: 1 } as const;

/** Metres that are missing at a cut corner, on either street. */
export const NOTCH = 2.2;

/** Floors of a house of that height. */
export const floorsOf = (high: number, modern = false): number => Math.max(1, Math.floor((high - TERRACE.street - TERRACE.attic) / (modern ? TERRACE.later : TERRACE.floor) + 1.5));

/** What a piece has, in the last bits of its colour: sides that nobody has built against, and tiles instead of a terrace. */
export const OPEN = { left: 1, right: 2, back: 4, tiles: 8 } as const;
/** The same for the parts of a model. A part with several of them needs all of them. */
export const SIDE = { left: 1, right: 2, back: 4, tiles: 8, flat: 16 } as const;

/** Higher than this it is a plain block, whatever the map says. */
const MODERN = 31;
/** Two walls that differ by less than this are as high as each other. */
const EVEN = 0.8;
/** Pieces reach so far into each other that no light falls through between them. */
const LAP = 0.1;
/** They differ by up to so much in their width: from its size the shader knows one piece from the next, and what stands on its roof. */
const ODD = 0.05;
/** Pieces closer than this touch. */
const GAP = 0.6;
/** Narrower than this no corner is cut off. */
const NARROW = 6;

/** Rose, ochre, sand, yellow and pale stone, and the lighter ones of later years. The last four bits are free. */
const PLASTER = [0xe3a8a0, 0xf0c060, 0xefd9b0, 0xd99c80, 0xf0e2c0, 0xd9c8a0, 0xe8c880, 0xe8b8a0, 0xcfc4b0, 0xf4ead0] as const;
const LATER = [0xf0ece0, 0xe6dcc0, 0xd9d4c8, 0xeee0c0, 0xe0c8b0] as const;

/** A piece as the map has it: x, z, direction of its front in radians, width, depth, height, which colour, and whether it is a plain block of later years. */
export interface Part {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  high: number;
  tint: number;
  modern?: boolean;
}

/** What it becomes. */
export interface Terrace extends Part {
  key: Extract<ArchKey, 'casa' | 'canto' | 'condominio'>;
  colour: number;
}

/** `street` says whether a place is in front of a wall at a street, and at which one. */
export function terraces(parts: readonly Part[], street: (x: number, z: number) => number | null): Terrace[] {
  const all = parts.map((p) => ({ ...p, high: Math.max(TERRACE.street + TERRACE.attic, p.high), fx: sin(p.yaw), fz: cos(p.yaw) }));
  type One = (typeof all)[number];
  const holds = (o: One, x: number, z: number): boolean => {
    const [dx, dz] = [x - o.x, z - o.z];
    return Math.abs(dx * o.fz - dz * o.fx) < o.w / 2 && Math.abs(dx * o.fx + dz * o.fz) < o.d / 2;
  };
  const near = all.map((a) => all.filter((b) => b !== a && Math.abs(a.x - b.x) + Math.abs(a.z - b.z) < a.w + a.d + b.w + b.d));
  /** Those behind a wall: nx and nz lead out of it, `half` is how far it is from the middle, `wide` how long it is. */
  const behind = (k: number, nx: number, nz: number, half: number, wide: number): (One | undefined)[] =>
    [-0.36, 0, 0.36].map((u) => {
      const a = all[k]!;
      const [x, z] = [a.x + nx * (half + GAP) + nz * u * wide, a.z + nz * (half + GAP) - nx * u * wide];
      return near[k]!.find((b) => holds(b, x, z));
    });

  // Pieces of one house touch each other, and have the same colour and height.
  const house = all.map((_, k) => k);
  const root = (k: number): number => {
    while (house[k] !== k) k = house[k]!;
    return k;
  };
  const at = new Map(all.map((o, k) => [o, k]));
  const sides = all.map((a, k) => {
    // Front, right, back, left.
    const list = ([[a.fx, a.fz, a.d, a.w], [a.fz, -a.fx, a.w, a.d], [-a.fx, -a.fz, a.d, a.w], [-a.fz, a.fx, a.w, a.d]] as const).map(([nx, nz, deep, wide]) => {
      const others = behind(k, nx, nz, deep / 2, wide);
      for (const o of others) {
        if (!o || o.tint !== a.tint || Math.abs(o.high - a.high) > 0.05) continue;
        const [p, q] = [root(k), root(at.get(o)!)];
        house[Math.max(p, q)] = Math.min(p, q);
      }
      const closed = others.filter((o) => o && o.high > a.high - EVEN).length > 1;
      return { closed, street: closed ? null : street(a.x + (nx * deep) / 2, a.z + (nz * deep) / 2) };
    });
    return list as [Side, Side, Side, Side];
  });

  return all.map((a, k) => {
    const { x, z, high, tint } = a;
    const first = all[root(k)]!;
    const luck = (n: number): number => hash01(tint, Math.round(first.x * 4), Math.round(first.z * 4), n);
    const [front, right, back, left] = sides[k]!;
    const modern = a.modern === true || high > MODERN;
    const paint = modern ? LATER : PLASTER;
    // No two houses have quite the same colour. Nobody can see that, but the shader knows by it which house it is.
    const base = paint[Math.floor(luck(881) * paint.length)]! + (Math.floor(luck(884) * 8) << 16) + (Math.floor(luck(885) * 8) << 8);
    const roof = !modern && luck(882) < 0.25 ? OPEN.tiles : 0;
    const done = (key: Terrace['key'], yaw: number, w: number, d: number, open: number): Terrace => ({ x, z, yaw, w: w + LAP + ODD * hash01(Math.round(x * 4), Math.round(z * 4), 883), d: d + LAP, high, tint, key, colour: (base & 0xfffff0) | open | roof });
    if (!modern && floorsOf(high) > 1 && Math.min(a.w, a.d) >= NARROW && front.street !== null) {
      const other = (s: Side): boolean => s.street !== null && s.street !== front.street;
      // The cut one is between its front and its right side. Turned by a quarter, its left side is the front.
      if (other(right)) return done('canto', a.yaw, a.w, a.d, OPEN.right | (left.closed ? 0 : OPEN.left) | (back.closed ? 0 : OPEN.back));
      if (other(left)) return done('canto', a.yaw - Math.PI / 2, a.d, a.w, OPEN.right | (back.closed ? 0 : OPEN.left) | (right.closed ? 0 : OPEN.back));
    }
    return done(modern ? 'condominio' : 'casa', a.yaw, a.w, a.d, (left.closed ? 0 : OPEN.left) | (right.closed ? 0 : OPEN.right) | (back.closed ? 0 : OPEN.back));
  });
}

interface Side {
  readonly closed: boolean;
  /** Number of the street in front of it. */
  readonly street: number | null;
}
