import { OrthographicCamera, type InstancedBufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { CityStage } from '../src/render/stage';
import { ARCH } from '../src/sim/archetypes';
import { State, World } from '../src/sim/world';

const stage = new CityStage();
const world = new World(7, stage);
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
  world.destroy(a);
  world.destroy(b);
});
