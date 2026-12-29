/**
 * One sheet of water for everything in view, made of rings around the hole: narrow ones at the
 * rim, where the water sinks into it, and wide ones far out, where it is level. A few more rings
 * hang into the shaft. Where there really is water is decided per pixel in materials.ts.
 *
 * Near a dam the same rings are drawn twice more, for the water above it and the water below it.
 */
import { BufferAttribute, BufferGeometry, Mesh, type MeshLambertMaterial } from 'three';
import { waterMaterial } from './materials';

const AROUND = 72;
const RINGS = 22;
const HANGING = 5;

export class Water {
  readonly mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  /** All of them: far from a dam, above it and below it. */
  private readonly sheets: readonly Mesh<BufferGeometry, MeshLambertMaterial>[];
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
    this.sheets = ([0, 1, -1] as const).map((side) => {
      const m = new Mesh(g, waterMaterial(side));
      // The shader works in the scene, not around the mesh.
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.renderOrder = 1;
      m.matrixAutoUpdate = false;
      m.visible = side === 0;
      return m;
    });
    this.mesh = this.sheets[0]!;
    this.mesh.add(...this.sheets.slice(1));
  }

  /** `rich`: several layers of waves, and shadows on the water. Slow devices go without. */
  detail(rich: boolean): void {
    if (this.mesh.receiveShadow === rich && this.mesh.material.defines) return;
    for (const s of this.sheets) {
      s.material.defines = rich ? { RICH: '' } : {};
      s.material.needsUpdate = true;
      s.receiveShadow = rich;
    }
  }

  /** Fits the rings to the hole and the view. `wet`: is there any water around? `dam`: is there one? */
  place(r: number, range: number, wet: boolean, dam: boolean): void {
    this.mesh.visible = wet;
    this.sheets[1]!.visible = this.sheets[2]!.visible = dam;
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
