/**
 * Draws single things out of a scene, without touching the picture on the screen. Some drivers finish
 * a program only when something is drawn with it for the first time, and that can take a tenth of a
 * second or more. So whoever brings new programs draws once with each of them ahead of time.
 */
import { InstancedBufferGeometry, InstancedMesh, Light, Mesh, type Camera, type Object3D, type Scene, type WebGLRenderer, type WebGLRenderTarget } from 'three';

/** Nothing else in the game uses layers. */
const ALONE = 5;

/** Things with the same signature and the same material are drawn by the same programs. */
export function signature(m: Mesh): string {
  const { attributes } = m.geometry;
  const layout = Object.keys(attributes).sort().map((k) => `${k}${attributes[k]!.itemSize}${attributes[k]!.array.constructor.name}`);
  return [m instanceof InstancedMesh ? (m.instanceColor ? 'tinted' : 'many') : 'one', m.receiveShadow, ...layout].join(' ');
}

/** Draws only this mesh, at least one of it, even if it is out of sight. Afterwards everything is as it was. */
export function drawAlone(renderer: WebGLRenderer, scene: Scene, camera: Camera, m: Mesh, to: WebGLRenderTarget | null): void {
  const undo: (() => void)[] = [];
  const set = <T extends object, K extends keyof T>(o: T, k: K, v: T[K]): void => {
    const was = o[k];
    undo.push(() => void (o[k] = was));
    o[k] = v;
  };
  const { geometry } = m;
  for (let o: Object3D | null = m; o; o = o.parent) set(o, 'visible', true);
  set(m, 'frustumCulled', false);
  if (m instanceof InstancedMesh) set(m, 'count', Math.max(1, m.count));
  if (geometry instanceof InstancedBufferGeometry) set(geometry, 'instanceCount', Math.max(1, geometry.instanceCount));
  if (geometry.drawRange.count === 0) set(geometry.drawRange, 'count', 3);
  // The shadows are drawn with programs of their own, which are not new.
  set(renderer.shadowMap, 'autoUpdate', false);
  set(renderer.shadowMap, 'needsUpdate', false);
  // The lights are a part of the programs.
  scene.traverse((o) => {
    if (o !== m && !(o instanceof Light)) return;
    set(o.layers, 'mask', o.layers.mask);
    o.layers.enable(ALONE);
  });
  set(camera.layers, 'mask', camera.layers.mask);
  camera.layers.set(ALONE);
  const target = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(to);
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(target);
    while (undo.length > 0) undo.pop()!();
  }
}

/** One mesh for every way in which a material is used. */
export function samples(scene: Object3D): Map<Mesh['material'], Mesh[]> {
  const out = new Map<Mesh['material'], Mesh[]>();
  const seen = new Map<Mesh['material'], Set<string>>();
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.geometry.getAttribute('position')?.count > 0)) return;
    const known = seen.get(o.material) ?? new Set();
    seen.set(o.material, known);
    const s = signature(o);
    if (known.has(s)) return;
    known.add(s);
    out.set(o.material, [...(out.get(o.material) ?? []), o]);
  });
  return out;
}
