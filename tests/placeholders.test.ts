/**
 * Before something has a model, a plain box stands for its size. Nobody should ever see one.
 */
import type { BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { CityStage } from '../src/render/stage';
import { ARCHETYPES, type ArchKey } from '../src/sim/archetypes';

/** Is this model one upright box and nothing else, of whatever size and colour? */
function plain(key: ArchKey): boolean {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  for (let i = 0; i < pos.count; i++) {
    // Every corner of every triangle is a corner of the whole.
    for (const [v, a, b] of [[pos.getX(i), min.x, max.x], [pos.getY(i), min.y, max.y], [pos.getZ(i), min.z, max.z]] as const) if (Math.min(v - a, b - v) > 1e-4) return false;
  }
  return true;
}

test('nothing in the city is drawn as a plain box', () => {
  // The stage knows best what it draws: people and what they drop come from folk.ts instead.
  const drawn = new CityStage().pools.filter((p) => !p.ghost).map((p) => p.arch.key);
  expect(drawn.length).toBeGreaterThan(ARCHETYPES.length / 2);
  expect(drawn.filter(plain)).toEqual([]);
});

test('the check knows a plain box when it sees one', () => {
  expect(plain('person')).toBe(true);
  expect(plain('crate')).toBe(false);
});
