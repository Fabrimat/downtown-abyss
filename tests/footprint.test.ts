/** The soft patch under a thing has the shape of the thing. */
import { BoxGeometry, CylinderGeometry } from 'three';
import { expect, test } from 'vitest';
import { ARCHETYPES, type ArchKey } from '../src/sim/archetypes';
import { footprintOf } from '../src/render/footprint';
import { buildModel } from '../src/render/geometry';

const of = (key: ArchKey) => footprintOf(buildModel(key).geometry);

test('a box fills its corners, a cylinder does not', () => {
  expect(footprintOf(new BoxGeometry(3, 1, 2))).toEqual({ round: 0, cover: 1 });
  const { round, cover } = footprintOf(new CylinderGeometry(2, 2, 1, 32));
  expect(round).toBeGreaterThan(0.95);
  expect(cover).toBeGreaterThan(0.7);
  expect(cover).toBeLessThan(0.86);
});

test('what is round has a round patch, and houses and cars do not', () => {
  if (process.env['LIST']) console.log(ARCHETYPES.map((a) => `F ${a.key} round ${of(a.key).round.toFixed(2)} cover ${of(a.key).cover.toFixed(2)}`).join('\n'));
  for (const key of ['lid', 'tank', 'silo', 'fountain', 'parasol', 'barrel', 'bin', 'chimney', 'gazebo'] as const) expect(of(key).round, key).toBeGreaterThan(0.6);
  for (const key of ['house', 'office', 'warehouse', 'container', 'bus', 'crate'] as const) expect(of(key).round, key).toBeLessThan(0.35);
});
