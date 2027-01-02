/** Crowns open around the hole so that it can be seen under them; trunks stay as they are. */
import type { BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { buildModel, CROWN, CROWNS, STEM } from '../src/render/geometry';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { leaves } from '../src/sim/lens';

test.each([1, 2, 3, 5, 8, 12])('the opening of a hole of %s m is wide enough, with a soft edge', (r) => {
  const [clear, end] = leaves(r);
  expect(clear).toBeGreaterThanOrEqual(2.5);
  expect(clear).toBeGreaterThanOrEqual(r * 1.6 - 1e-9);
  expect(end).toBeLessThanOrEqual(Math.max(3.5, r * 2) + 1e-9);
  expect(end - clear).toBeGreaterThanOrEqual(0.8 - 1e-9);
});

test('the opening grows with the hole without a step', () => {
  let last = leaves(0.5);
  for (let r = 0.51; r < 12; r += 0.01) {
    const now = leaves(r);
    for (const i of [0, 1] as const) {
      expect(now[i]).toBeGreaterThanOrEqual(last[i]);
      expect(now[i] - last[i]).toBeLessThan(0.03);
    }
    last = now;
  }
});

const trees = Object.keys(CROWNS) as (keyof typeof CROWNS)[];

test.each(trees)('the crown of a %s opens and its foot does not', (key) => {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const see = geometry.getAttribute('aSee') as BufferAttribute;
  let crown = 0;
  let above = 0;
  let top = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const marked = see.getW(i) === CROWN;
    const lowest = Math.min(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2));
    expect([see.getW(i + 1), see.getW(i + 2)]).toEqual([see.getW(i), see.getW(i)]);
    if (marked) crown++;
    // The banyan has roots that hang from its crown down to the ground.
    if (marked && key !== 'banyan') expect(lowest).toBeGreaterThanOrEqual(CROWNS[key]! - 1e-5);
    if (!marked) expect(see.getW(i)).toBe(STEM);
    top = Math.max(top, pos.getY(i));
    above += lowest >= CROWNS[key]! - 1e-5 ? 1 : 0;
  }
  if (key === 'banyan') expect(crown).toBeGreaterThan(above);
  else expect(crown).toBe(above);
  // Most of the upper half of it is crown.
  expect(crown).toBeGreaterThan(pos.count / 3 / 5);
  expect(CROWNS[key]!).toBeLessThan(top * 0.7);
});

test.each(['banyan', 'greatfig'] as const)('what stays of a %s is its trunk, and nothing thin that reaches up', (key) => {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const see = geometry.getAttribute('aSee') as BufferAttribute;
  let high = 0;
  for (let i = 0; i < pos.count; i++) if (see.getW(i) === STEM) high = Math.max(high, pos.getY(i));
  expect(high).toBeLessThan(4);
});

test('no kind of tree is left out', () => {
  // What is as high as a tree and has no crown.
  const bare = new Set<string>(['crag', 'sunflower', 'corn', 'whale', 'meteor', 'meteorite', 'boulders']);
  const high = (Object.keys(ARCH) as ArchKey[]).filter((key) => ARCH[key].cat === 'nature' && ARCH[key].h >= 3.5 && !bare.has(key));
  expect(high.filter((key) => CROWNS[key] === undefined)).toEqual([]);
});

test('nothing that is built is a crown', () => {
  for (const key of ['house', 'tower', 'church', 'hallroof', 'lamp', 'bench', 'car', 'hedge', 'corn'] as const) {
    const see = buildModel(key).geometry.getAttribute('aSee') as BufferAttribute;
    expect(see.getW(0), key).not.toBe(CROWN);
  }
});
