/** Snow on what drives: none on the glass, and little on trains. */
import { Color, type BufferAttribute } from 'three';
import { describe, expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { PANES, TRAINS } from '../src/render/snowed';
import { ARCHETYPES, type ArchKey } from '../src/sim/archetypes';
import { KINDS } from '../src/sim/fleet';
import { MAKES } from '../src/sim/trains';

interface Face {
  hex: number;
  /** The upward part of its normal, the forward part, and how high it lies as a part of the model. */
  up: number;
  ahead: number;
  y: number;
  snow: number;
}

function faces(key: ArchKey): Face[] {
  const { geometry } = buildModel(key);
  const at = (name: string): BufferAttribute => geometry.getAttribute(name) as BufferAttribute;
  const [pos, nor, col, see] = [at('position'), at('normal'), at('color'), at('aSee')];
  geometry.computeBoundingBox();
  const top = geometry.boundingBox!.max.y;
  const out: Face[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    expect(see.getW(i + 1) === see.getW(i) && see.getW(i + 2) === see.getW(i), 'the corners of a triangle agree').toBe(true);
    out.push({ hex: new Color(col.getX(i), col.getY(i), col.getZ(i)).getHex(), up: nor.getY(i), ahead: nor.getZ(i), y: pos.getY(i) / top, snow: see.getW(i) });
  }
  return out;
}

const DRIVEN = ARCHETYPES.filter((a) => a.cat === 'vehicles' || TRAINS.has(a.key) || ['tramcab', 'tramcar', 'oldtram', 'worktram'].includes(a.key)).map((a) => a.key);

describe('snow on what drives', () => {
  test.each(DRIVEN)('there is none on the glass of %s', (key) => {
    const glass = faces(key).filter((f) => (PANES as readonly number[]).includes(f.hex));
    expect(glass.filter((f) => f.snow > 0)).toEqual([]);
  });

  test('all that the traffic and the trains are made of is looked at, and a car, a bus and a tram have windows', () => {
    for (const make of Object.values(MAKES)) for (const key of [make.engine, ...make.cars]) expect(TRAINS.has(key), key).toBe(true);
    expect(Object.keys(KINDS).length).toBeGreaterThan(10);
    // Glass that leans back so far that snow would lie on it.
    for (const key of ['car', 'sports', 'coach', 'bus', 'tramcab', 'express', 'crimson'] as const) expect(faces(key).some((f) => (PANES as readonly number[]).includes(f.hex) && f.up > 0.3), key).toBe(true);
  });

  test.each([...TRAINS])('only the roof of %s has some, and less than a house', (key) => {
    const all = faces(key);
    for (const f of all) {
      if (f.snow === 0) continue;
      expect(f.snow).toBeLessThan(50);
      expect(f.up).toBeGreaterThan(0.9);
      expect(Math.abs(f.ahead)).toBeLessThan(0.05);
      expect(f.y).toBeGreaterThan(0.6);
    }
    expect(all.some((f) => f.snow > 0)).toBe(true);
  });

  test('a car keeps the snow on its roof and its bonnet', () => {
    const car = faces('car').filter((f) => f.up > 0.9 && f.snow > 0);
    expect(new Set(car.map((f) => f.snow))).toEqual(new Set([100]));
    expect(car.length).toBeGreaterThan(3);
  });
});
