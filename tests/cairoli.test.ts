import { describe, expect, it } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { inBusWay, type Item } from '../src/sim/plan/fill';
import type { Line } from '../src/sim/plan/net';
import { FLOORS } from '../src/sim/plan/real';
import { buildModel } from '../src/render/geometry';

const NEW = ['pavbay', 'pavend', 'squarepav', 'oldkiosk', 'clipfig', 'stonebench'] as const satisfies readonly ArchKey[];

describe('Piazza Cairoli', () => {
  it.each(NEW)('has a model of %s that stays inside its place', (key) => {
    const { geometry } = buildModel(key);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const { w, h, d } = ARCH[key];
    expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(w / 2 + 0.2);
    expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual(d / 2 + 0.2);
    expect(max.y).toBeLessThanOrEqual(h + 0.2);
  });

  it('can be paved in grey stone by a map', () => {
    expect(FLOORS).toContain('grey');
  });

  it('keeps litter, lamps and small trees out of the middle of a bus street, and nothing else', () => {
    const street = { bused: true, half: 4.5, length: 100, pts: [0, 0, 100, 0] } as unknown as Line;
    const item = (key: ArchKey, x: number, z: number): Item => ({ arch: ARCH[key], x, z, yaw: 0, sx: 1, sy: 1, sz: 1, tint: 0xffffff });
    expect(inBusWay([street], item('can', 50, 0))).toBe(true);
    expect(inBusWay([street], item('lamp', 50, 0.5))).toBe(true);
    // On the pavement, at the junctions, and what is no loose thing.
    expect(inBusWay([street], item('can', 50, 5.2))).toBe(false);
    expect(inBusWay([street], item('can', 1, 0))).toBe(false);
    expect(inBusWay([street], item('car', 50, 0))).toBe(false);
    expect(inBusWay([{ ...street, bused: false }], item('can', 50, 0))).toBe(false);
  });
});
