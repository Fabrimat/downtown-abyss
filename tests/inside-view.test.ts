import { Box3, InstancedMesh, Mesh, PerspectiveCamera, Raycaster, Vector2, type Scene, type Vector3, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { ACROSS, distance, FOV, place, PITCH, target } from '../src/render/inside/camera';
import { model, MODELS } from '../src/render/inside/models';
import { InsideView } from '../src/render/inside/scene';
import { FOUNDRY, type ThingKind } from '../src/sim/inside/layout';
import { THINGS } from '../src/sim/inside/numbers';
import { Room } from '../src/sim/inside/room';

const KINDS = Object.keys(THINGS) as ThingKind[];
const floor = FOUNDRY.floors[0]!;

/** A renderer that draws nothing. */
function paper(): { view: InsideView; drawn: Scene[] } {
  const drawn: Scene[] = [];
  const renderer = {
    render: (s: Scene) => drawn.push(s),
    compileAsync: () => Promise.resolve(),
    getSize: (v: Vector2) => v.set(390, 844),
  } as unknown as WebGLRenderer;
  return { view: new InsideView(renderer), drawn };
}

async function ready(view: InsideView): Promise<void> {
  view.prepare(FOUNDRY);
  for (let i = 0; i < 40 && !view.step(); i++) await Promise.resolve();
  expect(view.step()).toBe(true);
}

/** Draws and triangles of what is visible in the scene. */
function count(scene: Scene): { draws: number; triangles: number } {
  let draws = 0;
  let triangles = 0;
  scene.traverseVisible((o) => {
    if (!(o instanceof Mesh)) return;
    const g = o.geometry;
    draws++;
    triangles += ((g.index?.count ?? g.getAttribute('position').count) / 3) * (o instanceof InstancedMesh ? o.count : 1);
  });
  return { draws, triangles };
}

describe('the picture of the foundry', () => {
  it('has a model for every kind, standing on the floor, within its size and its triangles', () => {
    expect(Object.keys(MODELS).sort()).toEqual([...KINDS].sort());
    for (const kind of KINDS) {
      const g = model(kind);
      const box = new Box3().setFromBufferAttribute(g.getAttribute('position') as never);
      const { a, b } = THINGS[kind];
      expect(box.min.y, kind).toBeCloseTo(0, 5);
      expect(Math.max(-box.min.x, box.max.x), kind).toBeLessThanOrEqual(a + 0.11);
      expect(Math.max(-box.min.z, box.max.z), kind).toBeLessThanOrEqual(b + 0.11);
      expect(g.getAttribute('position').count / 3, kind).toBeLessThanOrEqual(kind === 'furnace' ? 900 : 400);
    }
  });

  it('draws the whole hall with few meshes and triangles', async () => {
    const { view, drawn } = paper();
    await ready(view);
    const room = new Room(FOUNDRY, 0);
    view.render(room, room.admit(), 1 / 60, false, 390 / 844);
    expect(drawn).toHaveLength(1);
    const all = count(view.scene);
    console.log(`draws ${all.draws}, triangles ${all.triangles}`);
    expect(all.draws).toBeLessThanOrEqual(40);
    expect(all.triangles).toBeLessThanOrEqual(60_000);
  });

  it('shows at least 20 m across the middle and from front to back', () => {
    const camera = new PerspectiveCamera();
    const ray = new Raycaster();
    const hit = (x: number, y: number): Vector3 => {
      ray.setFromCamera(new Vector2(x, y), camera);
      const { origin, direction } = ray.ray;
      return origin.clone().addScaledVector(direction, -origin.y / direction.y);
    };
    for (const aspect of [0.46, 1, 2.16]) {
      place(camera, { x: 0, z: 0 }, aspect);
      expect(hit(1, 0).x - hit(-1, 0).x, `${aspect}`).toBeGreaterThanOrEqual(ACROSS - 0.01);
      expect(hit(0, -1).z - hit(0, 1).z, `${aspect}`).toBeGreaterThanOrEqual(ACROSS - 0.1);
      expect(camera.position.y / distance(aspect)).toBeCloseTo(Math.sin((PITCH * Math.PI) / 180), 6);
      expect(camera.fov).toBe(FOV);
    }
  });

  it('follows the hole and stops before the walls', () => {
    expect(target(floor, 3, -2)).toEqual({ x: 3, z: -2 });
    expect(target(floor, 40, -40)).toEqual({ x: 26, z: -16 });
  });

  it('takes away what has gone, and opens the office', async () => {
    const { view } = paper();
    await ready(view);
    const room = new Room(FOUNDRY, 0);
    const me = room.admit();
    view.render(room, me, 0.1, false, 1);
    const before = count(view.scene);
    room.open = true;
    room.gone.fill(1);
    for (let i = 0; i < 10; i++) view.render(room, me, 0.1, false, 1);
    // Shutter and glass are gone, and every thing has been scaled away.
    expect(count(view.scene).draws).toBe(before.draws - 2);
    for (const o of view.scene.children) {
      if (!(o instanceof InstancedMesh)) continue;
      for (let i = 0; i < o.count; i++) expect(o.instanceMatrix.array[i * 16]).toBeCloseTo(0, 6);
    }
  });

  it('turns a place of the hall into a place on the screen', async () => {
    const { view } = paper();
    await ready(view);
    const room = new Room(FOUNDRY, 0);
    const me = room.admit();
    view.render(room, me, 1 / 60, false, 390 / 844);
    const out = { x: 0, y: 0 };
    expect(view.project(me.x, 0, me.z, out)).toBe(true);
    expect(out.x).toBeCloseTo(195, 0);
    expect(out.y).toBeGreaterThan(0);
    expect(out.y).toBeLessThan(844);
  });
});
