import { expect, test } from 'vitest';
import { en } from '../src/lang/en';
import { it } from '../src/lang/it';
import { buildModel } from '../src/render/geometry';
import { JOINTS } from '../src/render/joints';
import { ARCH } from '../src/sim/archetypes';
import { slicesOf } from '../src/sim/slices';
import { clash, facesOf, seen } from './planes';

test('a covered bay at Messina Centrale stands on the ground and falls as one', () => {
  const arch = ARCH.centralebay;
  const { geometry, triangles } = buildModel(arch.key);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  expect(min.y).toBe(0);
  expect(max.y).toBeCloseTo(arch.h);
  expect(min.z).toBeCloseTo(-arch.d / 2);
  expect(max.z).toBeCloseTo(arch.d / 2);
  expect(triangles).toBeLessThan(180);
  expect(slicesOf(arch)).toBeUndefined();
  expect(JOINTS.centralebay).toBeUndefined();
  expect(en.thing.centralebay).toMatch(/platform/);
  expect(it.thing.centralebay).toMatch(/Banchina/);
  geometry.dispose();
});

test('the deck, warning strips and canopy continue at the next pier', () => {
  const { geometry } = buildModel('centralebay');
  const p = geometry.getAttribute('position');
  const half = ARCH.centralebay.w / 2;
  const ends = [new Set<string>(), new Set<string>()];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    expect(Math.abs(x)).toBeLessThanOrEqual(half);
    if (Math.abs(x) === half) ends[x < 0 ? 0 : 1]!.add([p.getY(i).toFixed(2), p.getZ(i).toFixed(2)].join());
  }
  expect(ends[0]).toEqual(ends[1]);
  for (const corner of ['0.80,3.60', '0.83,-3.17', '5.10,-3.60', '5.20,3.53']) expect(ends[0]).toContain(corner);
  geometry.dispose();
});

test('the platform has no visible overlapping finishes', () => {
  const all = facesOf('centralebay');
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
    if (a.paint === b.paint || a.n[1] < -0.1) continue;
    const c = clash(a, b, 0.019, 0.004);
    if (c) expect(seen(c.at, a.n, all)).toBe(false);
  }
});
