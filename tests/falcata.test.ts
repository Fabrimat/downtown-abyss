import { expect, test } from 'vitest';
import { en } from '../src/lang/en';
import { it } from '../src/lang/it';
import { buildModel } from '../src/render/geometry';
import { FALCATA } from '../src/render/models/falcata';
import { ARCH, type ArchKey } from '../src/sim/archetypes';

const keys: ArchKey[] = [...Object.keys(FALCATA) as (keyof typeof FALCATA)[], 'lettera', 'sanraineri'];

test.each(keys)('%s stands on the quay and fits its footprint', (key) => {
  const { w, h, d, need } = ARCH[key];
  const { geometry, triangles } = buildModel(key);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  expect(min.y).toBeCloseTo(0, 4);
  expect(max.y).toBeCloseTo(h, 0);
  expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(w / 2 + 0.001);
  expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual(d / 2 + 0.001);
  expect(max.x - min.x).toBeGreaterThan(w * 0.94);
  expect(max.z - min.z).toBeGreaterThan(d * 0.94);
  expect(need).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(key === 'sanraineri' ? 900 : 450);
  expect(en.thing[key]).toMatch(/\S/);
  expect(it.thing[key]).toMatch(/\S/);
  geometry.dispose();
});
