import { OrthographicCamera, PerspectiveCamera, type InstancedBufferAttribute } from 'three';
import { beforeEach, expect, test } from 'vitest';
import { CityStage } from '../src/render/stage';
import { ARCH } from '../src/sim/archetypes';
import { State, World } from '../src/sim/world';

const stage = new CityStage();
let world: World;
beforeEach(() => {
  stage.clear();
  world = new World(7, stage);
});
const pool = stage.pools[ARCH.lamp.id]!;
const put = (x: number) => world.spawn(ARCH.lamp, x, 0, 0, 1, 1, 1, 0xffffff, State.Still);
const camera = new OrthographicCamera(-5, 5, 100, -100, 1, 200);
function frame(x: number): boolean {
  camera.position.set(x, 0, 50);
  stage.flush(1, true);
  stage.cull(camera);
  return pool.mesh.visible;
}

test('edits in successive hidden frames reach the next draw together', () => {
  const a = put(0);
  const b = put(1);
  expect(frame(0)).toBe(true);
  const matrix = pool.mesh.instanceMatrix;
  const land = pool.mesh.geometry.getAttribute('aLand') as InstancedBufferAttribute;
  matrix.clearUpdateRanges();
  land.clearUpdateRanges();
  for (const o of [a, b]) {
    o.y = -1;
    o.x += 2;
    stage.moved(o);
    expect(frame(500)).toBe(false);
  }
  expect(frame(0)).toBe(true);
  expect(matrix.updateRanges).toEqual([{ start: 0, count: 32 }]);
  expect(land.updateRanges).toEqual([{ start: 0, count: 8 }]);
});

test('a lamp outside the picture stays drawn for its shadow at the edge', () => {
  put(0);
  const reach = ARCH.lamp.h * 3 + 4 + Math.hypot(ARCH.lamp.w, ARCH.lamp.d) / 2;
  // The left edge is five metres to the left of the camera centre.
  expect(frame(5 + reach - 0.01)).toBe(true);
  expect(frame(5 + reach + 0.01)).toBe(false);
});

test('the cutoff follows additions, compaction, camera jumps and a fresh stage', () => {
  const lamps = Array.from({ length: 16 }, () => put(0));
  expect(frame(500)).toBe(false);
  const last = put(10);
  expect(frame(500)).toBe(true);
  world.destroy(lamps[0]!);
  expect(last.slot).toBe(0);
  expect(frame(500)).toBe(false);
  expect(frame(10)).toBe(true);
  stage.clear();
  expect(frame(10)).toBe(false);
  put(500);
  expect(frame(500)).toBe(true);
});

test('the current projection, scale and origin decide visibility without shadows', () => {
  const lamp = put(32);
  const lens = new PerspectiveCamera(60, 0.5, 1, 200);
  lens.position.set(0, 0, 30);
  function visible(): boolean {
    lens.updateProjectionMatrix();
    stage.flush(1, false);
    stage.cull(lens);
    return pool.mesh.visible;
  }
  expect(visible()).toBe(false);
  lens.aspect = 2;
  expect(visible()).toBe(true);
  lens.aspect = 0.5;
  lamp.sy = 7;
  lamp.qz = lamp.qw = Math.SQRT1_2;
  stage.moved(lamp);
  expect(visible()).toBe(true);
  stage.rebase(100, 0);
  lens.position.x -= 100;
  expect(visible()).toBe(true);
  stage.rebase(0, 0);
});
