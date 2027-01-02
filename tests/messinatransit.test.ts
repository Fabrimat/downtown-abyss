import { expect, test } from 'vitest';
import { en } from '../src/lang/en';
import { it } from '../src/lang/it';
import { buildModel } from '../src/render/geometry';
import { JOINTS } from '../src/render/joints';
import { FIRST_LIGHT, lineLetter } from '../src/render/models/lineboard';
import { CityStage } from '../src/render/stage';
import { ARCH } from '../src/sim/archetypes';
import { State, World } from '../src/sim/world';

test('the tram of Messina has five sections that touch', () => {
  const [cab, mid, link] = [ARCH.straittramcab, ARCH.straittrammid, ARCH.straittramlink];
  expect((cab.d + link.d) / 2).toBeCloseTo(3.9, 6);
  expect((mid.d + link.d) / 2).toBeCloseTo(3.9, 6);
  for (const key of ['straittramcab', 'straittrammid', 'straittramlink'] as const) {
    const { geometry, triangles } = buildModel(key);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const { w, h, d, cat } = ARCH[key];
    expect(cat).toBe('rail');
    expect(en.thing[key]).toMatch(/\S/);
    expect(it.thing[key]).toMatch(/\S/);
    expect(min.y).toBeGreaterThanOrEqual(-0.001);
    expect(max.y).toBeLessThanOrEqual(h + 0.05);
    expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(w / 2 + 0.001);
    expect(max.z).toBeCloseTo(d / 2, 1);
    expect(min.z).toBeCloseTo(-d / 2, 2);
    expect(triangles).toBeLessThan(700);
    const fx = geometry.getAttribute('aFx');
    const lamps = Array.from({ length: fx.count }, (_, n) => fx.getX(n)).filter((v) => v >= FIRST_LIGHT);
    expect(new Set(lamps).size).toBe(key === 'straittramcab' ? 45 : 0);
    geometry.dispose();
  }
});

test.each(['bus', 'tramshelter', 'tramdeck'] as const)('Messina %s fits the same place', (original) => {
  const key = `strait${original}` as const;
  const { w, h, d, need, cat, upright } = ARCH[original];
  // The platform of Messina is higher than that of the endless city: it has to be seen on the paving.
  // And its shelter is another one: an open frame, higher and a little narrower, so a smaller hole takes it.
  const size = original === 'tramshelter' ? { w: 5.11, h: 3.73, d: 1.19, need: expect.closeTo(2.05, 1) } : { w, h: original === 'tramdeck' ? 0.28 : h, d, need };
  expect(ARCH[key]).toMatchObject({ ...size, cat, upright });
  expect(en.thing[key]).toMatch(/\S/);
  expect(it.thing[key]).toMatch(/\S/);
  const { geometry, triangles } = buildModel(key);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  expect(min.y).toBeCloseTo(0, 3);
  expect(Math.abs(max.y - ARCH[key].h)).toBeLessThan(0.1);
  expect(Math.abs(max.x - min.x - ARCH[key].w)).toBeLessThan(0.1);
  expect(Math.abs(max.z - min.z - ARCH[key].d)).toBeLessThan(0.1);
  if (original === 'tramdeck') expect(max.x - min.x).toBeCloseTo(w, 5);
  expect(triangles).toBeLessThan(original === 'bus' ? 480 : original === 'tramshelter' ? 1500 : 200);
  if (original !== 'tramshelter') expect(JOINTS[key]).toBeUndefined();
  const fx = geometry.getAttribute('aFx');
  const lamps = Array.from({ length: fx.count }, (_, n) => fx.getX(n)).filter((v) => v >= FIRST_LIGHT);
  expect(new Set(lamps).size).toBe(original === 'bus' ? 45 : 0);
  geometry.dispose();
});

test('the line board has a blank and distinct letters, numbers and slash', () => {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/';
  const masks = [...alphabet].map((c) => lineLetter(c, 1));
  expect(new Set(masks).size).toBe(alphabet.length);
  expect(masks.every((v) => v > 0 && v < 1)).toBe(true);
  expect(lineLetter('1', 0)).toBe(0);
  expect(lineLetter('', 1)).toBe(0);
});

test('routes can change after spawn and clear when the vehicle is reused', () => {
  const stage = new CityStage();
  const world = new World(1, stage);
  const spawn = () => world.spawn(ARCH.straitbus, 0, 0, 0, 1, 1, 1, 0xffffff, State.Driven);
  const bus = spawn();
  const tint = stage.pools[bus.arch.id]!.mesh.instanceColor!;
  for (const line of ['28', 'ST', '16/', '1', '']) {
    bus.line = line;
    stage.moved(bus);
    expect([tint.getX(0), tint.getY(0), tint.getZ(0)]).toEqual([0, 1, 2].map((i) => lineLetter(line, i)));
  }
  bus.line = 'ST';
  world.destroy(bus);
  expect(spawn()).toBe(bus);
  expect(bus.line).toBe('');
});
