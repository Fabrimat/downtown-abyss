/** The beams of searchlights in the air, from the lamp to the ground. Two cones, one in the other, so that the edge is soft. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, InstancedMesh, MeshBasicMaterial, Object3D } from 'three';
import { TAU } from '../core/math';

const MOST = 12;
const SIDES = 14;
/** Metres across at the lamp, as a share of the patch on the ground. */
const LAMP = 0.07;
/** How bright the air is at the lamp, from 0 to 1. Always darker than a street lamp. It fades on the way down. */
const AIR = 0.17;

function cones(): BufferGeometry {
  const at: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  for (const r of [1, 0.55]) {
    const from = at.length / 3;
    for (let k = 0; k <= SIDES; k++) {
      const a = (k / SIDES) * TAU;
      for (const z of [0, 1]) {
        const w = r * (z ? 1 : LAMP);
        at.push(Math.cos(a) * w, Math.sin(a) * w, z);
        const c = z ? 0 : AIR / 2;
        colour.push(c, c * 0.88, c * 0.62);
      }
    }
    for (let k = 0; k < SIDES; k++) {
      const n = from + k * 2;
      index.push(n, n + 2, n + 1, n + 2, n + 3, n + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  g.setIndex(index);
  return g;
}

export class Beams {
  private readonly paint = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
  readonly mesh = new InstancedMesh(cones(), this.paint, MOST);
  private readonly aim = new Object3D();

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    this.mesh.count = 0;
  }

  /** Call before the first one of a picture. `night` goes from 0 to 1. */
  begin(night: number): void {
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.paint.opacity = night;
  }

  /** From the lamp at the first point to a patch of the radius `r` around the second one, in the scene. */
  add(x: number, y: number, z: number, tx: number, ty: number, tz: number, r: number): void {
    const { mesh, aim } = this;
    if (mesh.count === MOST || this.paint.opacity <= 0) return;
    aim.position.set(x, y, z);
    aim.lookAt(tx, ty, tz);
    aim.scale.set(r, r, Math.hypot(tx - x, ty - y, tz - z));
    aim.updateMatrix();
    mesh.setMatrixAt(mesh.count++, aim.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = true;
  }
}
