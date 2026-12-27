/**
 * Making a program ahead of time is not enough: Direct3D finishes it when something is drawn with it
 * for the first time, because only then it knows what the vertices look like. That takes a tenth of a
 * second or two, in the middle of a run, for instance when the first level crossing comes into view.
 *
 * So whatever waits hidden is drawn once in the first pictures, one thing in each, far too small to be seen.
 */
import { InstancedBufferGeometry, InstancedMesh, Mesh, type InterleavedBufferAttribute, type BufferAttribute, type Material, type Object3D } from 'three';

/** Not zero: some shaders divide by it. */
const TINY = 1e-5;

const layoutOf = (a: BufferAttribute | InterleavedBufferAttribute): string => `${a.array.constructor.name}${a.itemSize}${a.normalized ? 'n' : ''}${'isInstancedBufferAttribute' in a ? 'i' : ''}`;

/** Two things with the same signature are drawn by the same finished programs. */
export function signature(m: Mesh): string {
  const { attributes } = m.geometry;
  const layout = Object.keys(attributes).sort().map((k) => `${k}:${layoutOf(attributes[k]!)}`);
  const many = m instanceof InstancedMesh ? (m.instanceColor ? 'tinted' : 'many') : 'one';
  return [(m.material as Material).uuid, many, m.castShadow ? (m.customDepthMaterial?.uuid ?? 'shadow') : '', ...layout].join(' ');
}

const shown = (o: Object3D | null): boolean => !o || (o.visible && shown(o.parent));

export class Rehearsal {
  private readonly done = new Set<string>();
  private readonly undo: (() => void)[] = [];
  private open = true;

  /** Looks once more for things that were never drawn. */
  again(): void {
    this.open = true;
  }

  /** The programs are made anew, so everything starts over. */
  forget(): void {
    this.done.clear();
    this.open = true;
  }

  /** Call right before a picture is drawn: takes one thing along that was never drawn. Tells whether there was one. */
  begin(scene: Object3D): boolean {
    if (!this.open) return false;
    let next: Mesh | null = null;
    scene.traverse((o) => {
      if (next || !(o instanceof Mesh) || !(o.geometry.getAttribute('position')?.count > 0) || this.done.has(signature(o))) return;
      if (!shown(o) || (o instanceof InstancedMesh && o.count === 0) || (o.geometry instanceof InstancedBufferGeometry && o.geometry.instanceCount === 0)) next = o;
    });
    this.open = next !== null;
    if (next) this.bring(next);
    return this.open;
  }

  /** Call right after the picture: everything is as it was. */
  end(): void {
    while (this.undo.length > 0) this.undo.pop()!();
  }

  private set<T extends object, K extends keyof T>(o: T, k: K, v: T[K]): void {
    const was = o[k];
    this.undo.push(() => void (o[k] = was));
    o[k] = v;
  }

  private bring(m: Mesh): void {
    this.done.add(signature(m));
    const { geometry } = m;
    // Nothing else that is hidden together with it may show.
    for (let o: Object3D = m; o.parent; o = o.parent) {
      if (!o.parent.visible) for (const other of o.parent.children) if (other !== o) this.set(other, 'visible', false);
      this.set(o, 'visible', true);
    }
    this.set(m, 'frustumCulled', false);
    if (m instanceof InstancedMesh) this.set(m, 'count', Math.max(1, m.count));
    if (geometry instanceof InstancedBufferGeometry) this.set(geometry, 'instanceCount', Math.max(1, geometry.instanceCount));
    if (geometry.drawRange.count === 0) this.set(geometry.drawRange, 'count', 3);
    this.undo.push(() => void (m.matrixWorldNeedsUpdate = true));
    this.set(m, 'matrixWorldAutoUpdate', false);
    m.matrixWorld.makeScale(TINY, TINY, TINY);
  }
}
