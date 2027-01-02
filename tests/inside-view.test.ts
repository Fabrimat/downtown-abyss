import { Box3, InstancedBufferGeometry, InstancedMesh, Mesh, PerspectiveCamera, Raycaster, Vector2, type Scene, type Vector3, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { ACROSS, distance, FOV, place, PITCH, reach, target } from '../src/render/inside/camera';
import { LOOKS } from '../src/render/inside/looks';
import { model, MODELS } from '../src/render/inside/models';
import { InsideView } from '../src/render/inside/scene';
import { FOUNDRY, type ThingKind } from '../src/sim/inside/layout';
import { INSIDE, THINGS } from '../src/sim/inside/numbers';
import { SHELL, keepIn, within } from '../src/sim/inside/plan';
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
  for (let i = 0; i < 180 && !view.step(); i++) await Promise.resolve();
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
    triangles += ((g.index?.count ?? g.getAttribute('position').count) / 3) * (o instanceof InstancedMesh ? o.count : g instanceof InstancedBufferGeometry ? g.instanceCount : 1);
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

  it('has one row of colours for every area, its own floor and wall', () => {
    const ids = floor.areas!.map((a) => a.id);
    expect(Object.keys(LOOKS).sort()).toEqual([...ids].sort());
    expect(new Set(ids.map((id) => LOOKS[id].floor)).size).toBe(ids.length);
    expect(new Set(ids.map((id) => LOOKS[id].wall)).size).toBe(ids.length);
  });

  it('draws what is in sight with few meshes and triangles, wherever the hole is', async () => {
    const { view } = paper();
    await ready(view);
    const room = new Room(FOUNDRY, 0);
    const me = room.admit();
    const most = { draws: 0, triangles: 0 };
    for (const aspect of [390 / 844, 844 / 390, 16 / 9]) {
      for (const r of [INSIDE.r, INSIDE.most]) {
        for (let x = -80; x <= 80; x += 8) {
          for (let z = -56; z <= 56; z += 8) {
            Object.assign(me, { x, z, r });
            view.render(room, me, 1 / 60, false, aspect);
            const now = count(view.scene);
            most.draws = Math.max(most.draws, now.draws);
            most.triangles = Math.max(most.triangles, now.triangles);
          }
        }
      }
    }
    console.log(`draws ${most.draws}, triangles ${most.triangles}`);
    // The eyes in the hole draw three more, and with them there are at most sixty, and eight for the people.
    expect(most.draws).toBeLessThanOrEqual(65);
    expect(most.triangles).toBeLessThanOrEqual(140_000);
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

  it('follows the hole, stops at the walls with little black, and never loses it or jumps', () => {
    const sides = SHELL.flat();
    const indoors = (x: number, z: number): boolean => SHELL.filter((o) => within(o.map((s) => s.a), x, z)).length % 2 === 1;
    const plain = { ...floor, shell: undefined };
    for (const aspect of [390 / 844, 844 / 390]) {
      for (const r of [INSIDE.r, INSIDE.most]) {
        const seen = reach(aspect, r);
        expect(target(floor, 3, -2, aspect, r)).toEqual({ x: 3, z: -2 });
        // In a plain hall: half a metre beyond the side walls, two and a half below the door.
        const at = target(plain, 82, 59, aspect, r);
        expect(at.x + seen.half).toBeLessThanOrEqual(Math.max(floor.w / 2 + 0.51, 82 + r * 1.1 + 0.01));
        expect(at.z + seen.near).toBeLessThanOrEqual(Math.max(floor.d / 2 + 2.51, 59 + r * 1.1 + 0.01));
        let [black, all] = [0, 0];
        for (let x = -82; x <= 82; x += 4) {
          for (let z = -59; z <= 59; z += 4) {
            const p = { x, z, vx: 0, vz: 0 };
            keepIn(sides, p, r * 0.6);
            const eye = target(floor, p.x, p.z, aspect, r);
            const what = `${aspect} ${r} ${x} ${z}`;
            expect(Math.abs(p.x - eye.x), what).toBeLessThanOrEqual(seen.half - r);
            expect(p.z - eye.z, what).toBeLessThanOrEqual(seen.near - r);
            expect(p.z - eye.z, what).toBeGreaterThanOrEqual(seen.far + r);
            for (const [dx, dz] of [[0.5, 0], [0, 0.5]] as const) {
              const next = target(floor, p.x + dx, p.z + dz, aspect, r);
              expect(Math.hypot(next.x - eye.x, next.z - eye.z), what).toBeLessThan(1.3);
            }
            for (let i = 0; i < 10; i++) {
              for (let j = 0; j < 10; j++) {
                all++;
                if (!indoors(eye.x + (i / 4.5 - 1) * seen.half, eye.z + seen.far + ((j + 0.5) / 10) * (seen.near - seen.far))) black++;
              }
            }
          }
        }
        console.log(`outside in the picture, on average: ${((100 * black) / all).toFixed(1)} percent at ${aspect.toFixed(2)}, ${r} m`);
        expect(black / all).toBeLessThan(0.2);
      }
    }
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
    expect(count(view.scene).draws).toBeLessThan(before.draws);
    for (const o of view.scene.children) if (o instanceof InstancedMesh && o.name in THINGS) expect(o.count, o.name).toBe(0);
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

describe('what is left on the floor, and the look ahead', () => {
  const litter = (view: InsideView): InstancedMesh => view.scene.getObjectByName('hall-litter') as InstancedMesh;
  const laid = (view: InsideView): number[] => [...litter(view).instanceMatrix.array.slice(0, litter(view).count * 16)];

  it('lies only where something has been eaten, in one draw, and the same after coming back', async () => {
    const { view } = paper();
    await ready(view);
    const room = new Room(FOUNDRY, 0);
    const me = room.admit();
    view.render(room, me, 1, false, 1);
    expect(litter(view).count).toBe(0);
    for (const kind of ['desk', 'wall'] as const) {
      const i = floor.things.findIndex((t) => t.kind === kind);
      const t = floor.things[i]!;
      Object.assign(me, { x: t.x, z: t.z });
      room.gone.fill(0);
      view.render(room, me, 1, false, 1);
      room.gone[i] = 1;
      view.render(room, me, 1, false, 1);
      const before = laid(view);
      expect(litter(view).count).toBeGreaterThan(0);
      expect(litter(view).count).toBeLessThanOrEqual(5);
      // Near where it stood.
      for (let k = 0; k < before.length; k += 16) expect(Math.hypot(before[k + 12]! - t.x, before[k + 14]! - t.z)).toBeLessThan(6);
      view.render(new Room(FOUNDRY, 0, room.freeze()), me, 1 / 60, false, 1);
      expect(laid(view)).toEqual(before);
    }
  });

  it('keeps within the budget with all of it eaten', async () => {
    const { view } = paper();
    await ready(view);
    const room = new Room(FOUNDRY, 0);
    const me = room.admit();
    room.open = true;
    room.gone.fill(1);
    let most = 0;
    for (const aspect of [390 / 844, 844 / 390]) {
      for (let x = -80; x <= 80; x += 16) {
        for (let z = -56; z <= 56; z += 16) {
          Object.assign(me, { x, z, r: INSIDE.most });
          view.render(room, me, 1, false, aspect);
          most = Math.max(most, count(view.scene).triangles);
        }
      }
    }
    console.log(`all eaten: triangles ${most}`);
    expect(most).toBeLessThanOrEqual(90_000);
  });

  it('looks a little ahead of a moving hole, without swinging, and not with reduced motion', async () => {
    const { view } = paper();
    await ready(view);
    const room = new Room(FOUNDRY, 0);
    const me = room.admit();
    Object.assign(me, { x: 0, z: 0, vx: INSIDE.speed, vz: 0 });
    let last = 0;
    for (let k = 0; k < 180; k++) {
      view.render(room, me, 1 / 60, false, 844 / 390);
      expect(view.camera.position.x).toBeGreaterThanOrEqual(last);
      last = view.camera.position.x;
    }
    expect(last).toBeGreaterThan(2);
    expect(last).toBeLessThan(reach(844 / 390).half * 0.3);
    view.render(room, me, 1 / 60, true, 844 / 390);
    expect(view.camera.position.x).toBe(0);
  });
});
