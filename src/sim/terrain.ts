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
/** Level of all open water. A little below the level land, so that every shore has a beach. */
export const WATER = -1.2;

/** Remembered nodes and chunks along each axis. Powers of two. */
const MEMO = 256;
const CHUNK_MEMO = 64;

export abstract class Terrain {
  private readonly nodes = new Float32Array(MEMO * MEMO);
  private readonly nodeKeys = new Float64Array(MEMO * MEMO).fill(NaN);
  private readonly lows = new Float32Array(CHUNK_MEMO * CHUNK_MEMO);
  private readonly highs = new Float32Array(CHUNK_MEMO * CHUNK_MEMO);
  private readonly chunkKeys = new Float64Array(CHUNK_MEMO * CHUNK_MEMO).fill(NaN);
  /** Results of `slope`: metres up per metre east and south. */
  gx = 0;
  gz = 0;

  constructor(readonly seed: number) {}

  /** Height that a mountain adds here. */
  abstract rise(x: number, z: number): number;

  /** The land as designed. Use `ground` for anything that is drawn or stands on it. */
  abstract height(x: number, z: number): number;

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

  /** Height of the land that is drawn. Squares are split from their north west to their south east corner. */
  ground(x: number, z: number): number {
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
    return Math.max(this.ground(x, z), WATER);
  }

  /** Sets `gx` and `gz` to the slope of the surface here, averaged over a node so that it changes smoothly. */
  slope(x: number, z: number): void {
    const h = NODE / 2;
    this.gx = (this.surface(x + h, z) - this.surface(x - h, z)) / NODE;
    this.gz = (this.surface(x, z + h) - this.surface(x, z - h)) / NODE;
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
    return clamp(Math.hypot(this.gx, this.gz), 0, 9);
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
