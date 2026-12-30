/**
 * The heights of the land around the camera in a small texture, one texel per node, for the
 * few things that a shader lays over the ground. The second number tells how still the water is
 * there (`Land.still`), or -1 on dry land. It wraps around: a node always has the same texel, so
 * moving only changes the rows and columns that come into reach.
 *
 * To know the land means to know the streets on it, so all of it at once would stop the game
 * when a run begins. What can be seen is there at once, the rest follows tile by tile.
 */
import { DataTexture, FloatType, NearestFilter, RGFormat } from 'three';
import { CH, NODE, WATER, type Terrain } from '../sim/terrain';
import { RELIEF, shared } from './materials';

/** Nodes the camera may move before the texture follows. */
const STEP = 4;
/** Nodes along the side of a tile. */
const TILE = 8;
/** How far a tile is from the middle of the texture. */
const off = ([a, b]: readonly [number, number]): number => Math.hypot(a + (TILE - RELIEF) / 2, b + (TILE - RELIEF) / 2);
/** Corners of all tiles, counted from the corner of the texture. The closest to its middle come first. */
const TILES = Array.from({ length: (RELIEF / TILE) ** 2 }, (_, k) => [(k % (RELIEF / TILE)) * TILE, Math.floor(k / (RELIEF / TILE)) * TILE] as const).sort((a, b) => off(a) - off(b));

const keyOf = (i: number, j: number): number => i * 67108864 + j;
const texel = (i: number, j: number): number => (j & (RELIEF - 1)) * RELIEF + (i & (RELIEF - 1));

export class Relief {
  readonly data = new Float32Array(RELIEF * RELIEF * 2);
  readonly texture = new DataTexture(this.data, RELIEF, RELIEF, RGFormat, FloatType);
  /** Which node each texel holds. */
  private readonly keys = new Float64Array(RELIEF * RELIEF).fill(NaN);
  private land: Terrain | null = null;
  private measures = 0;
  /** Is there any open water around? */
  wet = false;
  private i = NaN;
  private j = NaN;
  /** So many nodes to each side of the middle are there. */
  private near = 0;
  /** The next tile to look at. */
  private tile = 0;

  constructor() {
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
    shared.uRelief.value = this.texture;
  }

  begin(land: Terrain): void {
    this.land = land;
    this.measures = land.measures;
    this.i = this.j = NaN;
    this.keys.fill(NaN);
  }

  /**
   * Makes sure that everything within `reach` metres of (x, z) is there, though never more than about
   * 400. Each call adds one tile further out, once the streets there are known. Returns whether anything changed.
   */
  follow(x: number, z: number, reach = Infinity): boolean {
    const { land } = this;
    if (!land) return false;
    if (land.measures !== this.measures) this.begin(land);
    const i = Math.round(x / NODE / STEP) * STEP - RELIEF / 2;
    const j = Math.round(z / NODE / STEP) * STEP - RELIEF / 2;
    const near = Math.min(RELIEF / 2, Math.ceil(reach / NODE) + STEP);
    const moved = i !== this.i || j !== this.j;
    let changed = false;
    if (moved) {
      this.i = i;
      this.j = j;
      this.tile = 0;
      this.wet = this.lowest() < WATER;
    }
    if (moved || near > this.near) {
      this.near = near;
      changed = this.fill(land, i + RELIEF / 2 - near, j + RELIEF / 2 - near, near * 2);
    }
    for (; this.tile < TILES.length; this.tile++) {
      const [a, b] = TILES[this.tile]!;
      if (this.has(i + a, j + b)) continue;
      if (land.known((i + a) * NODE, (j + b) * NODE, TILE * NODE)) changed = this.fill(land, i + a, j + b, TILE) || changed;
      break;
    }
    // Nothing to do on level land.
    if (changed) this.texture.needsUpdate = true;
    return changed;
  }

  /** The lowest of all nodes that are there. */
  private lowest(): number {
    let y = Infinity;
    for (let b = this.j; b < this.j + RELIEF; b++) {
      for (let a = this.i; a < this.i + RELIEF; a++) {
        const at = texel(a, b);
        if (this.keys[at] === keyOf(a, b)) y = Math.min(y, this.data[at * 2]!);
      }
    }
    return y;
  }

  /** Is this tile complete? */
  private has(i: number, j: number): boolean {
    for (let b = j; b < j + TILE; b++) {
      for (let a = i; a < i + TILE; a++) if (this.keys[texel(a, b)] !== keyOf(a, b)) return false;
    }
    return true;
  }

  /** Looks up what is missing in a square. Returns whether anything changed. */
  private fill(land: Terrain, i: number, j: number, size: number): boolean {
    let changed = false;
    for (let b = j; b < j + size; b++) {
      for (let a = i; a < i + size; a++) {
        const at = texel(a, b);
        if (this.keys[at] === keyOf(a, b)) continue;
        this.keys[at] = keyOf(a, b);
        // At the edge of a yard this is a slope. What a shader lays there is seen from above.
        const y = land.ground(a * NODE, b * NODE);
        if (y < WATER) this.wet = true;
        // Only shores and water ask for more: everything else is dry, and most of it level.
        const still = y < 0 ? land.still(a * NODE, b * NODE) : -1;
        if (this.data[at * 2] === y && this.data[at * 2 + 1] === still) continue;
        this.data[at * 2] = y;
        this.data[at * 2 + 1] = still;
        changed = true;
      }
    }
    return changed;
  }

  /** Tells the shaders where the scene lies in the world. The origin is a corner of a chunk. */
  static moveOrigin(x: number, z: number): void {
    shared.uNodes.value.set((Math.round(x / CH) * (CH / NODE)) & (RELIEF - 1), (Math.round(z / CH) * (CH / NODE)) & (RELIEF - 1));
  }
}
