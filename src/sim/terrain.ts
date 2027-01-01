/**
 * The land as everybody uses it. What shape it has is decided by the plan, see `plan/land.ts`.
 *
 * `height` is the design: a smooth function. What everybody uses is `ground`: the same land
 * measured at nodes every NODE metres and flat in between, two triangles to a square. The
 * renderer draws exactly these triangles, so whatever stands on `ground` stands on the picture.
 *
 * The rest of the simulation works in ground space: `y` is always the height above the land
 * right there. Only what is drawn, or seen by the camera, is lifted.
 */
import { hypot } from '../core/exact';
import { clamp, mod } from '../core/math';

/** Side of a chunk in metres. */
export const CH = 56;
/** Metres between two nodes. A chunk has a whole number of them. */
export const NODE = 7;
/** Nodes along the side of a chunk. */
export const NODES = CH / NODE;
/**
 * No land is steeper than this. Whoever follows a line of sight to the ground can take steps
 * that never miss it.
 */
export const STEEPEST = 0.68;
/** In a real city the banks behind the pavements may be this steep: its streets are level from one side to the other. */
export const BANK = 1.02;
/** Level of all open water, beside a dam aside. A little below the level land, so that every shore has a beach. */
export const WATER = -1.2;
/** So many metres from the shore one is out on the sea of a real city, where shoals are all there is. */
export const ROADS = 40;

/**
 * Water with levels of its own, one on each side of a dam. The dam stands at (x, z) across the direction
 * (ux, uz), which points upstream. It all lies in a rectangle whose edges are on dry land, so nobody ever
 * sees where one level ends and the other begins, but for the wall itself.
 */
export interface Pool {
  readonly x: number;
  readonly z: number;
  readonly ux: number;
  readonly uz: number;
  /** Half of the width, and how far it reaches up and down from the dam. */
  readonly half: number;
  readonly up: number;
  readonly down: number;
  /** Level above the dam and below it. A place without any water has one far below its ground. */
  high: number;
  low: number;
}

/** On which side of the dam a place lies: 1 above it, -1 below it, 0 where it does not matter. The same as `poolSide` in materials.ts. */
export function poolSide(p: Pool, x: number, z: number): -1 | 0 | 1 {
  const dx = x - p.x;
  const dz = z - p.z;
  const a = dx * p.ux + dz * p.uz;
  if (Math.abs(dx * p.uz - dz * p.ux) > p.half || a > p.up || a < -p.down) return 0;
  return a > 0 ? 1 : -1;
}

/** A yard below the streets around it, or a terrace above them, with upright walls: its floor, and its corners, x and z in turn, clockwise as seen from above. No corner points inwards. */
export interface Yard {
  readonly floor: number;
  readonly pts: readonly number[];
}

/** Is this place in the yard, or closer to it than `reach`? */
export function inYard({ pts }: Pick<Yard, 'pts'>, x: number, z: number, reach = 0): boolean {
  let [ax, az] = [pts[pts.length - 2]!, pts[pts.length - 1]!];
  for (let k = 0; k < pts.length; k += 2) {
    const [bx, bz] = [pts[k]!, pts[k + 1]!];
    const [dx, dz] = [bx - ax, bz - az];
    if (dx * (z - az) - dz * (x - ax) < -reach * hypot(dx, dz)) return false;
    [ax, az] = [bx, bz];
  }
  return true;
}

/**
 * A flat triangle of a street that has upright walls beside it, because the land falls or rises too much from one of its sides
 * to the other. Its corners lie clockwise as seen from above, each with a height, and `walls` says along which of its three
 * sides there is a wall: 1 from the first corner to the second, 2 from there to the third, and 4 back again.
 */
export interface Strip {
  readonly pts: readonly number[];
  /** Height of the first corner, and metres up per metre east and south. */
  readonly floor: number;
  readonly gx: number;
  readonly gz: number;
  readonly walls: number;
}

/** Reads a strip from the numbers of a map: its walls, then x, z and height of each corner. */
export function stripOf([walls, ax, az, a, bx, bz, b, cx, cz, c]: readonly number[]): Strip {
  const [ux, uz, u, vx, vz, v] = [bx! - ax!, bz! - az!, b! - a!, cx! - ax!, cz! - az!, c! - a!];
  const all = ux * vz - uz * vx;
  return { pts: [ax!, az!, bx!, bz!, cx!, cz!], floor: a!, gx: (u * vz - v * uz) / all, gz: (v * ux - u * vx) / all, walls: walls! };
}

/** Height of a strip at a place. */
export const onStrip = (s: Strip, x: number, z: number): number => s.floor + s.gx * (x - s.pts[0]!) + s.gz * (z - s.pts[1]!);

/** Two strips that touch leave no gap between them. */
const SEAM = 1e-4;

/** Remembered nodes and chunks along each axis. Powers of two. */
const MEMO = 256;
const CHUNK_MEMO = 64;
const NO_STRIPS: readonly Strip[] = [];

export abstract class Terrain {
  private readonly nodes = new Float32Array(MEMO * MEMO);
  private readonly nodeKeys = new Float64Array(MEMO * MEMO).fill(NaN);
  private readonly lows = new Float32Array(CHUNK_MEMO * CHUNK_MEMO);
  private readonly highs = new Float32Array(CHUNK_MEMO * CHUNK_MEMO);
  private readonly chunkKeys = new Float64Array(CHUNK_MEMO * CHUNK_MEMO).fill(NaN);
  /** Grows whenever the land is measured again. */
  measures = 0;
  /** Results of `slope`: metres up per metre east and south. */
  gx = 0;
  gz = 0;
  /** No land here is steeper than this. */
  steepest = STEEPEST;
  /** Yards below the streets and terraces above them. There are few of them, and most land has none. */
  yards: readonly Yard[] = [];
  /** All strips, and those in each chunk. */
  strips: readonly Strip[] = [];
  private readonly stripsIn = new Map<number, Strip[]>();
  /** The same for each square between four nodes: a city has thousands of strips, and every step asks for one. */
  private readonly stripsBy = new Map<number, Strip[]>();
  /** The dam nearby, if there is one. */
  pool: Pool | null = null;

  constructor(readonly seed: number) {}

  /** Level of the water at a place, whether there is any or not. */
  tide(x: number, z: number): number {
    const { pool } = this;
    if (!pool) return WATER;
    const side = poolSide(pool, x, z);
    return side > 0 ? pool.high : side < 0 ? pool.low : WATER;
  }

  /** Height that a mountain adds here. */
  abstract rise(x: number, z: number): number;

  /** The land as designed. Use `ground` for anything that is drawn or stands on it. */
  abstract height(x: number, z: number): number;

  /** Is this level ground where a run may begin? */
  firm(x: number, z: number): boolean {
    return Math.abs(this.height(x, z)) <= 0.5;
  }

  /** Measures everything again. */
  forget(): void {
    this.measures++;
    this.nodeKeys.fill(NaN);
    this.chunkKeys.fill(NaN);
  }

  /** Height of node (i, j), which lies at (i * NODE, j * NODE). */
  node(i: number, j: number): number {
    const at = (i & (MEMO - 1)) * MEMO + (j & (MEMO - 1));
    const key = i * 67108864 + j;
    if (this.nodeKeys[at] === key) return this.nodes[at]!;
    this.nodeKeys[at] = key;
    // Read back, so that the first answer is rounded like all later ones.
    this.nodes[at] = this.height(i * NODE, j * NODE);
    return this.nodes[at]!;
  }

  /** The yard at a place, if there is one. */
  yard(x: number, z: number): Yard | null {
    for (const y of this.yards) if (inYard(y, x, z)) return y;
    return null;
  }

  /** Lays strips on the land. */
  protected pave(strips: readonly Strip[]): void {
    this.strips = strips;
    this.stripsIn.clear();
    this.stripsBy.clear();
    for (const s of strips) {
      const [xs, zs] = [s.pts.filter((_, k) => k % 2 === 0), s.pts.filter((_, k) => k % 2 === 1)];
      for (const [into, size] of [[this.stripsIn, CH], [this.stripsBy, NODE]] as const) {
        // One that ends right at the edge of a square is found from both sides.
        for (let cx = Math.floor(Math.min(...xs) / size - SEAM); cx <= Math.floor(Math.max(...xs) / size + SEAM); cx++) {
          for (let cz = Math.floor(Math.min(...zs) / size - SEAM); cz <= Math.floor(Math.max(...zs) / size + SEAM); cz++) {
            const key = cx * 67108864 + cz;
            const all = into.get(key);
            if (all) all.push(s);
            else into.set(key, [s]);
          }
        }
      }
    }
  }

  /** The strips that may reach into a chunk. */
  stripsAt(cx: number, cz: number): readonly Strip[] {
    return this.stripsIn.get(cx * 67108864 + cz) ?? NO_STRIPS;
  }

  /** Is a yard or a strip closer to a place than `reach`? */
  walled(x: number, z: number, reach: number): boolean {
    if (this.yards.some((y) => inYard(y, x, z, reach))) return true;
    if (this.strips.length === 0) return false;
    for (let cx = Math.floor((x - reach) / CH); cx <= Math.floor((x + reach) / CH); cx++) {
      for (let cz = Math.floor((z - reach) / CH); cz <= Math.floor((z + reach) / CH); cz++) if (this.stripsAt(cx, cz).some((s) => inYard(s, x, z, reach))) return true;
    }
    return false;
  }

  /** The strip at a place, if there is one. */
  strip(x: number, z: number): Strip | null {
    if (this.strips.length > 0) for (const s of this.stripsBy.get(Math.floor(x / NODE) * 67108864 + Math.floor(z / NODE)) ?? NO_STRIPS) if (inYard(s, x, z, SEAM)) return s;
    return null;
  }

  /** Height of the land that is drawn. */
  ground(x: number, z: number): number {
    if (this.yards.length > 0) {
      const y = this.yard(x, z);
      if (y) return y.floor;
    }
    const s = this.strip(x, z);
    return s ? onStrip(s, x, z) : this.streets(x, z);
  }

  /** The same without the yards and the strips. Squares are split from their north west to their south east corner. */
  streets(x: number, z: number): number {
    const u = x / NODE;
    const v = z / NODE;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = this.node(i, j);
    const d = this.node(i + 1, j + 1);
    const fx = u - i;
    const fz = v - j;
    if (fx > fz) {
      const b = this.node(i + 1, j);
      return a + (b - a) * fx + (d - b) * fz;
    }
    const c = this.node(i, j + 1);
    return a + (d - c) * fx + (c - a) * fz;
  }

  /** How still the water is here or right beside, 0 to 1. Still water freezes. */
  abstract still(x: number, z: number): number;

  /** Can everything about a square be told right away, without building streets first? */
  abstract known(x: number, z: number, size: number): boolean;

  /** What things and the hole stand on: the land, or the water that covers it. */
  surface(x: number, z: number): number {
    return Math.max(this.ground(x, z), this.tide(x, z));
  }

  /** Sets `gx` and `gz` to the slope of the surface here, averaged over a node so that it changes smoothly. */
  slope(x: number, z: number): void {
    const h = NODE / 2;
    if (this.yards.length > 0 && this.yard(x, z)) {
      this.gx = this.gz = 0;
      return;
    }
    const s = this.strip(x, z);
    if (s) {
      this.gx = s.gx;
      this.gz = s.gz;
      return;
    }
    // The edge of a yard or a strip is a wall, and not a slope.
    this.gx = (this.beside(x + h, z) - this.beside(x - h, z)) / NODE;
    this.gz = (this.beside(x, z + h) - this.beside(x, z - h)) / NODE;
  }

  /** The surface as if there were neither yards nor strips. */
  private beside(x: number, z: number): number {
    return Math.max(this.streets(x, z), this.tide(x, z));
  }

  /** May a part of the yard lie in this chunk? */
  touches({ pts }: Yard, cx: number, cz: number): boolean {
    let [w, n, e, s] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < pts.length; k += 2) {
      w = Math.min(w, pts[k]!);
      e = Math.max(e, pts[k]!);
      n = Math.min(n, pts[k + 1]!);
      s = Math.max(s, pts[k + 1]!);
    }
    return w < (cx + 1) * CH && e > cx * CH && n < (cz + 1) * CH && s > cz * CH;
  }

  private chunkSlot(cx: number, cz: number): number {
    const at = mod(cx, CHUNK_MEMO) * CHUNK_MEMO + mod(cz, CHUNK_MEMO);
    const key = cx * 67108864 + cz;
    if (this.chunkKeys[at] === key) return at;
    let lo = Infinity;
    let hi = -Infinity;
    // Flat triangles are highest and lowest at their corners.
    for (let i = 0; i <= NODES; i++) {
      for (let j = 0; j <= NODES; j++) {
        const y = this.node(cx * NODES + i, cz * NODES + j);
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    }
    for (const y of this.yards) {
      if (!this.touches(y, cx, cz)) continue;
      lo = Math.min(lo, y.floor);
      hi = Math.max(hi, y.floor);
    }
    for (const s of this.stripsAt(cx, cz)) {
      for (let k = 0; k < 6; k += 2) {
        const y = onStrip(s, s.pts[k]!, s.pts[k + 1]!);
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    }
    this.chunkKeys[at] = key;
    this.lows[at] = lo;
    this.highs[at] = hi;
    return at;
  }

  /** Lowest point of the ground in a chunk. */
  low(cx: number, cz: number): number {
    return this.lows[this.chunkSlot(cx, cz)]!;
  }

  /** Highest point of the ground in a chunk. */
  high(cx: number, cz: number): number {
    return this.highs[this.chunkSlot(cx, cz)]!;
  }

  /** Is this chunk completely level? */
  level(cx: number, cz: number): boolean {
    const at = this.chunkSlot(cx, cz);
    return this.lows[at] === this.highs[at];
  }

  /** The steepest way up at a place, as metres per metre. */
  steepness(x: number, z: number): number {
    this.slope(x, z);
    return clamp(hypot(this.gx, this.gz), 0, 9);
  }
}

/** Land without any hills or water. */
export class Level extends Terrain {
  rise(): number {
    return 0;
  }

  height(): number {
    return 0;
  }

  known(): boolean {
    return true;
  }

  still(): number {
    return 0;
  }
}
