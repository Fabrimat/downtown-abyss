/**
 * The heights of the land around the camera in a small texture, one texel per node, for the
 * few things that a shader lays over the ground. The second number tells how still the water is
 * there (`Land.still`), or -1 on dry land. It wraps around: a node always has the same texel, so
 * moving only changes the rows and columns that come into reach.
 */
import { DataTexture, FloatType, NearestFilter, RGFormat } from 'three';
import { CH, NODE, WATER, type Terrain } from '../sim/terrain';
import { RELIEF, shared } from './materials';

/** Nodes the camera may move before the texture follows. */
const STEP = 4;

export class Relief {
  readonly data = new Float32Array(RELIEF * RELIEF * 2);
  readonly texture = new DataTexture(this.data, RELIEF, RELIEF, RGFormat, FloatType);
  private land: Terrain | null = null;
  /** Is there any open water around? */
  wet = false;
  private i = NaN;
  private j = NaN;

  constructor() {
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
    shared.uRelief.value = this.texture;
  }

  begin(land: Terrain): void {
    this.land = land;
    this.i = this.j = NaN;
  }

  /** Makes sure that everything within about 400 m of (x, z) is there. Returns whether anything changed. */
  follow(x: number, z: number): boolean {
    const i = Math.round(x / NODE / STEP) * STEP - RELIEF / 2;
    const j = Math.round(z / NODE / STEP) * STEP - RELIEF / 2;
    const { land } = this;
    if (!land || (i === this.i && j === this.j)) return false;
    const had = (a: number, from: number): boolean => a >= from && a < from + RELIEF;
    const i0 = this.i;
    const j0 = this.j;
    this.i = i;
    this.j = j;
    let changed = false;
    let lowest = Infinity;
    for (let b = j; b < j + RELIEF; b++) {
      const row = (b & (RELIEF - 1)) * RELIEF;
      const old = had(b, j0);
      for (let a = i; a < i + RELIEF; a++) {
        if (old && had(a, i0)) {
          lowest = Math.min(lowest, this.data[(row + (a & (RELIEF - 1))) * 2]!);
          continue;
        }
        const at = (row + (a & (RELIEF - 1))) * 2;
        const y = land.node(a, b);
        if (y < lowest) lowest = y;
        // Only shores and water ask for more: everything else is dry, and most of it level.
        const still = y < 0 ? land.still(a * NODE, b * NODE) : -1;
        if (this.data[at] === y && this.data[at + 1] === still) continue;
        this.data[at] = y;
        this.data[at + 1] = still;
        changed = true;
      }
    }
    this.wet = lowest < WATER;
    // Nothing to do on level land.
    if (changed) this.texture.needsUpdate = true;
    return changed;
  }

  /** Tells the shaders where the scene lies in the world. The origin is a corner of a chunk. */
  static moveOrigin(x: number, z: number): void {
    shared.uNodes.value.set((Math.round(x / CH) * (CH / NODE)) & (RELIEF - 1), (Math.round(z / CH) * (CH / NODE)) & (RELIEF - 1));
  }
}
