/**
 * One sheet of water for everything in view, made of rings around the hole: narrow ones at the
 * rim, where the water sinks into it, and wide ones far out, where it is level. A few more rings
 * hang into the shaft. Where there really is water is decided per pixel in materials.ts.
 */
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import { waterMaterial } from './materials';

const AROUND = 72;
const RINGS = 22;
const HANGING = 5;

export class Water {
  readonly mesh: Mesh;
  private readonly rows = HANGING + RINGS + 1;
  private readonly pos = new BufferAttribute(new Float32Array(this.rows * AROUND * 3), 3);
  private r = 0;
  private far = 0;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', this.pos);
    const nor = new Float32Array(this.rows * AROUND * 3);
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    const index: number[] = [];
    // From the shaft outwards, so that the sheet is painted over what hangs behind it.
    for (let j = 0; j < this.rows - 1; j++) {
      for (let i = 0; i < AROUND; i++) {
        const a = j * AROUND + i;
        const b = j * AROUND + ((i + 1) % AROUND);
        index.push(a, a + AROUND, b, b, a + AROUND, b + AROUND);
      }
    }
    g.setIndex(index);
    this.mesh = new Mesh(g, waterMaterial());
    // The shader works in the scene, not around the mesh.
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.mesh.matrixAutoUpdate = false;
  }

  /** `rich`: several layers of waves, and shadows on the water. Slow devices go without. */
  detail(rich: boolean): void {
    const m = this.mesh.material as Material;
    if (this.mesh.receiveShadow === rich && m.defines) return;
    m.defines = rich ? { RICH: '' } : {};
    m.needsUpdate = true;
    this.mesh.receiveShadow = rich;
  }

  /** Fits the rings to the hole and the view. `wet`: is there any water around? */
  place(r: number, range: number, wet: boolean): void {
    this.mesh.visible = wet;
    if (!wet) return;
    const far = Math.min(430, range * 1.3);
    if (Math.abs(r - this.r) < r * 0.001 && Math.abs(far - this.far) < far * 0.03) return;
    this.r = r;
    this.far = far;
    for (let j = 0; j < this.rows; j++) {
      const k = j - HANGING;
      // Below 0: how far down the shaft. Above 0: the radius of the ring in metres.
      const y = k <= 0 ? k / HANGING : r * Math.pow(far / r, k / RINGS);
      for (let i = 0; i < AROUND; i++) {
        const a = (-i / AROUND) * Math.PI * 2;
        this.pos.setXYZ(j * AROUND + i, Math.cos(a), y, Math.sin(a));
      }
    }
    this.pos.needsUpdate = true;
  }
}
