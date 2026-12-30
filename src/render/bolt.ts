/** Lightning: one jagged line from the clouds to the ground, seen from all sides. It fades and never flickers. */
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from 'three';
import { TAU, clamp, smoothstep } from '../core/math';
import { hash01 } from '../core/rng';

/** Metres from the ground to the clouds, and how thick it is there. It is thinner below. */
const HIGH = 70;
const THICK = 0.55;
const BENDS = 13;
/** Metres that it goes astray between two bends. */
const ASTRAY = 2.6;
/** Seconds that one sees it, and how long the clouds are lit by it. Up in a tenth of a second and slowly down again. */
const SEEN = 0.55;
const RISE = 0.1;
const GLOW = 0.6;

/** How bright the clouds are so many seconds after a bolt, from 0 to 1. */
export const glowOf = (since: number): number => (since > GLOW ? 0 : smoothstep(0, RISE, since) * (1 - smoothstep(RISE, GLOW, since)));

/** Two ribbons across each other, bent in the same places. The point on the ground is exactly where it struck. */
function line(): BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  for (let side = 0; side < 2; side++) {
    for (let k = 0; k <= BENDS; k++) {
      const up = k / BENDS;
      const w = THICK * (0.35 + 0.65 * up) * 0.5;
      const x = k === 0 ? 0 : (hash01(7, k, 1) - 0.5) * 2 * ASTRAY + up * 5;
      const z = k === 0 ? 0 : (hash01(7, k, 2) - 0.5) * 2 * ASTRAY;
      at.push(x - (side ? 0 : w), up * HIGH, z - (side ? w : 0), x + (side ? 0 : w), up * HIGH, z + (side ? w : 0));
      const n = (side * (BENDS + 1) + k) * 2;
      if (k < BENDS) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setIndex(index);
  return g;
}

export class Bolt {
  private readonly paint = new MeshBasicMaterial({ color: 0xf4f1ff, transparent: true, depthWrite: false, side: DoubleSide, fog: false });
  readonly mesh = new Mesh(line(), this.paint);

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
  }

  /** `since`: seconds since it struck at (x, z) in the scene, `y` the ground there. `r` is the size of its mark. */
  show(since: number, x: number, y: number, z: number, r: number): void {
    this.mesh.visible = since < SEEN;
    if (!this.mesh.visible) return;
    this.mesh.position.set(x, y, z);
    // Another one every time, and thick enough for a hole of any size.
    this.mesh.rotation.y = hash01(3, Math.round(x), Math.round(z)) * TAU;
    const wide = Math.max(1, r * 0.4);
    this.mesh.scale.set(wide, Math.max(1, wide * 0.6), wide);
    this.paint.opacity = clamp(1.15 - since / SEEN, 0, 1);
  }
}
