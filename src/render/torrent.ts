/**
 * What runs out of a dam that did not hold: a sheet that falls from the level of the lake through the gap in the wall
 * and lies down on the water in the gorge. It is made anew in every frame as long as there is anything to see of it,
 * so nothing is allocated here either. Spray and what leaks before are puffs, see `view.ts`.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshLambertMaterial } from 'three';
import { TAU, clamp } from '../core/math';
import { GAP, RUN } from '../sim/dam';
import { spotOf, type Dam } from '../sim/plan/dam';
import { WATER } from '../sim/terrain';

const WIDE = 14;
const LONG = 13;
/** Part of its way after which it lies on the water below. */
const FALL = 0.5;
/** The sheet begins so far behind the middle of the wall. */
const BEHIND = 2.2;
/** Blue in the valleys, white on the crests. */
const DEEP = [0.36, 0.66, 0.76] as const;
const FOAM = [0.94, 0.98, 1] as const;
/** What the lake looks like where it is deep. */
const DARK = [0.03, 0.16, 0.2] as const;

export class Torrent {
  readonly mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly pos = new BufferAttribute(new Float32Array((WIDE + 1) * (LONG + 1) * 3), 3);
  private readonly col = new BufferAttribute(new Float32Array((WIDE + 1) * (LONG + 1) * 3), 3);

  constructor() {
    const g = new BufferGeometry();
    const nor = new Float32Array((WIDE + 1) * (LONG + 1) * 3);
    for (let k = 0; k < nor.length; k += 3) {
      nor[k + 1] = 0.9;
      nor[k + 2] = 0.44;
    }
    const index: number[] = [];
    for (let j = 0; j < LONG; j++) {
      for (let i = 0; i < WIDE; i++) {
        const a = j * (WIDE + 1) + i;
        index.push(a, a + WIDE + 1, a + 1, a + 1, a + WIDE + 1, a + WIDE + 2);
      }
    }
    g.setIndex(index);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('color', this.col);
    this.mesh = new Mesh(g, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  /** `front`: metres it has come so far. `low`: level below the wall. `x` and `z` are the origin of the scene. */
  place(q: Dam, front: number, low: number, clock: number, x: number, z: number): void {
    const height = WATER - low;
    // The last hand's breadth is no fall any more.
    this.mesh.visible = height > 0.15 && front > 0;
    if (!this.mesh.visible) return;
    const [px, pz] = spotOf(q, 0, q.deep + BEHIND);
    // Across the gap, up, and down the gorge.
    this.mesh.matrix.set(-q.dx, 0, q.dz, px - x, 0, 1, 0, 0, -q.dz, 0, -q.dx, pz - z, 0, 0, 0, 1);
    const far = Math.max(BEHIND + 1, front);
    const { pos, col } = this;
    // The first row hangs straight down below the second. One looks through the lake at it, and not at the fall behind.
    for (let i = 0; i <= WIDE; i++) {
      pos.setXYZ(i, ((i / WIDE) * 2 - 1) * (GAP + 0.6), low - 1, 0);
      col.setXYZ(i, ...DARK);
    }
    for (let j = 1; j <= LONG; j++) {
      const t = (j - 1) / (LONG - 1);
      const s = t * (far + BEHIND);
      // As far down as it would be by now if it had fallen freely.
      const down = clamp((s - BEHIND) / (RUN * FALL), 0, 1);
      const foam = 0.25 + 0.6 * down;
      for (let i = 0; i <= WIDE; i++) {
        const u = (i / WIDE) * 2 - 1;
        const wave = Math.sin(s * 0.9 - clock * 9 + i * 1.7) * 0.5 + Math.sin(s * 0.45 - clock * 6.5 - i * 2.3) * 0.5;
        const k = j * (WIDE + 1) + i;
        // It spreads out a little once it is through, and its edges lie lower than its middle.
        const w = GAP * (1 + 0.25 * down);
        const y = WATER + 0.05 - height * down * down * (3 - 2 * down) + wave * 0.28 * (0.3 + down) - 0.5 * u * u * u * u + (j === LONG ? -0.6 : 0.25 * down);
        pos.setXYZ(k, u * w, y, s);
        const c = clamp(foam + 0.45 * wave + (Math.abs(u) > 0.85 ? 0.35 : 0), 0, 1);
        col.setXYZ(k, DEEP[0] + (FOAM[0] - DEEP[0]) * c, DEEP[1] + (FOAM[1] - DEEP[1]) * c, DEEP[2] + (FOAM[2] - DEEP[2]) * c);
      }
    }
    pos.needsUpdate = col.needsUpdate = true;
  }
}

/** Where the wall leaks, in the frame of the dam: along the wall, and metres above its foot. One more for every step. */
export const LEAKS: readonly (readonly [a: number, y: number])[] = [[-3.4, 5.2], [6, 7.6], [-9.3, 6.4], [1.6, 3], [9.3, 4.4], [-6, 8]];

/** A direction for each drop, so that a leak looks like a fan and not like a hose. */
export const fan = (k: number): number => Math.sin((k * TAU) / 7.3) * 0.35;
