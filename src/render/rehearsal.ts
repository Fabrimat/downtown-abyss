/**
 * Making a program ahead of time is not enough: Direct3D finishes it when something is drawn with it
 * for the first time, because only then it knows what the vertices look like. That takes a tenth of a
 * second or two, in the middle of a run, for instance when the first level crossing comes into view.
 *
 * So whatever waits hidden is drawn once before the first picture, which takes long anyway. Each thing
 * is alone in a picture of its own, and the real one is drawn over it before anybody can see it.
 */
import { InstancedBufferGeometry, InstancedMesh, Light, Mesh, type InterleavedBufferAttribute, type BufferAttribute, type Material, type Object3D } from 'three';

const layoutOf = (a: BufferAttribute | InterleavedBufferAttribute): string => `${a.array.constructor.name}${a.itemSize}${a.normalized ? 'n' : ''}${'isInstancedBufferAttribute' in a ? 'i' : ''}`;

/** Two things with the same signature are drawn by the same finished programs. */
function signature(m: Mesh): string {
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
  private atOnce = true;

  /** A run begins, and its first picture takes long anyway: whatever was never drawn is drawn before it. */
  begin(): void {
    this.open = this.atOnce = true;
  }

  /** The programs are made anew, so everything starts over. Perhaps in the middle of a run, so one thing at a time. */
  forget(): void {
    this.done.clear();
    this.open = true;
    this.atOnce = false;
  }

  /** Call right before a picture: draws what was never drawn. The real picture has to follow at once. */
  step(scene: Object3D, draw: () => void): void {
    while (this.open) {
      this.one(scene, draw);
      if (!this.atOnce) return;
    }
  }

  private one(scene: Object3D, draw: () => void): void {
    let next: Mesh | null = null;
    scene.traverse((o) => {
      if (next || !(o instanceof Mesh) || !(o.geometry.getAttribute('position')?.count > 0) || this.done.has(signature(o))) return;
      if (!shown(o) || (o instanceof InstancedMesh && o.count === 0) || (o.geometry instanceof InstancedBufferGeometry && o.geometry.instanceCount === 0)) next = o;
    });
    this.open = next !== null;
    if (!next) return;
    this.done.add(signature(next));
    try {
      this.alone(next);
      draw();
    } finally {
      while (this.undo.length > 0) this.undo.pop()!();
    }
  }

  private set<T extends object, K extends keyof T>(o: T, k: K, v: T[K]): void {
    const was = o[k];
    this.undo.push(() => void (o[k] = was));
    o[k] = v;
  }

  /** Hides everything else but the lights, which are part of the programs. */
  private alone(m: Mesh): void {
    for (let o: Object3D = m; ; o = o.parent) {
      this.set(o, 'visible', true);
      if (!o.parent) break;
      for (const other of o.parent.children) if (other !== o && other.visible && !(other instanceof Light)) this.set(other, 'visible', false);
    }
    const { geometry } = m;
    this.set(m, 'frustumCulled', false);
    if (m instanceof InstancedMesh) this.set(m, 'count', Math.max(1, m.count));
    if (geometry instanceof InstancedBufferGeometry) this.set(geometry, 'instanceCount', Math.max(1, geometry.instanceCount));
    if (geometry.drawRange.count === 0) this.set(geometry.drawRange, 'count', 3);
  }
}
