/** What the renderer makes of the fronts of businesses, checked without a graphics context. */
import { Group, type InstancedMesh } from 'three';
import { expect, test } from 'vitest';
import { Fronts, frontGeometry } from '../src/render/fronts';
import { ARCH } from '../src/sim/archetypes';
import { TRADES, tradeNumber } from '../src/sim/trades';
import type { Obj } from '../src/sim/world';

/** Height of the lowest balcony of a slab, see its model. */
const BALCONY = 4;

function show(sy: number, trade: number): { o: Obj; fronts: Fronts; mesh: InstancedMesh } {
  const group = new Group();
  const bed = { y: 0, ground: 0, gx: 0, gz: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  const fronts = new Fronts(group, () => bed, () => [0, 0, 0], { x: 0, z: 0 });
  const o = { arch: ARCH.slab, x: 12.3, y: 0, z: 45.6, qx: 0, qy: 0, qz: 0, qw: 1, sx: 1, sy, sz: 1, fronts: [{ trade, name: 0, x: 0, w: 5.8 }] } as unknown as Obj;
  fronts.add(o);
  return { o, fronts, mesh: group.children[0] as InstancedMesh };
}

test.each([0.55, 0.75, 0.9, 1, 1.3])('no balcony cuts through a sign: height %f', (sy) => {
  const { mesh } = show(sy, 0);
  const g = frontGeometry();
  g.computeBoundingBox();
  expect(g.boundingBox!.max.y * mesh.instanceMatrix.array[5]!).toBeLessThan(BALCONY * sy);
});

test('a business keeps its hours while its building slides away', () => {
  const { o, fronts, mesh } = show(1, tradeNumber('bakery'));
  const hours = (): number => mesh.geometry.getAttribute('aTrade').getW(0);
  const before = hours();
  o.x += 0.37;
  o.z -= 0.21;
  fronts.write(o);
  expect(mesh.instanceMatrix.array[12]).toBeCloseTo(12.67);
  expect(hours()).toBe(before);
});

test('some businesses stay open all night', () => {
  const late = TRADES.findIndex((t) => t.late);
  expect(show(1, late).mesh.geometry.getAttribute('aTrade').getW(0)).toBeGreaterThan(1);
});
