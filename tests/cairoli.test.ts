import { describe, expect, it } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { inBusWay, type Item } from '../src/sim/plan/fill';
import type { Line } from '../src/sim/plan/net';
import { topOf } from '../src/sim/plan/paving';
import { FLOORS } from '../src/sim/plan/floors';
import { RealPlan } from '../src/sim/plan/real';
import { junction } from '../src/sim/plan/streets';
import { buildModel } from '../src/render/geometry';
import { everything, messina, parts } from './cities';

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

  it('has no dark triangles: where only ways for people meet, in any square, the middle is paved like them', () => {
    const plan = new RealPlan(messina, 7, false, parts());
    const whole = everything(plan);
    let [looked, near] = [0, 0];
    const dark: string[] = [];
    for (const n of whole.net.nodes) {
      const j = junction(n);
      if (j.arms.length < 3 || j.rail || !j.arms.every((a) => a.line.foot)) continue;
      looked++;
      if (j.outer?.some((a) => !a.line.foot)) near++;
      if (topOf(j, plan.areaOf)?.foot === false) dark.push(`${n.x.toFixed(0)},${n.z.toFixed(0)}`);
    }
    expect(looked).toBeGreaterThan(10);
    // Those beside a crossing for cars are where it went wrong.
    expect(near).toBeGreaterThan(0);
    expect(dark).toEqual([]);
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
