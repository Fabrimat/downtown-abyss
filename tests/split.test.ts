/** Upright walls in the net of heights of a real city: first in a small net, then those of Messina. */
import { describe, expect, it } from 'vitest';
import { Split } from '../src/cities/split';
import { RealPlan } from '../src/sim/plan/real';
import { onStrip, stripOf } from '../src/sim/terrain';
import { messina as map, parts, sheets } from './cities';

const net = { x: 0, z: 0, step: 7, wide: 12, high: 12 };
const none = (): boolean => false;

describe('a wall in the net', () => {
  const split = new Split(net);
  // From west to east through the middle, with a little bend, and it ends inside.
  const walls = split.add([[17, 38], [40, 40], [60, 37]], none);
  split.finish();
  // Below the wall, in the south, it is 5 metres deeper.
  const heights = Array.from({ length: split.size }, (_, k) => {
    const node = k < 144 ? k : split.of[k - 144]!;
    const north = split.place(node)[1] < 39;
    // A place that has a second height has it for the other side.
    return north === k < 144 ? 5 : 0;
  });
  const strips = split.strips(heights).map(stripOf);
  const at = (x: number, z: number): number => split.height(heights, x, z);

  it('has two heights beside it, and one where it ends', () => {
    expect(walls).toHaveLength(1);
    expect(split.size).toBeGreaterThan(144);
    for (const x of [30, 36, 42, 48]) {
      expect(at(x, 37), `${x}`).toBeCloseTo(5);
      expect(at(x, 42), `${x}`).toBeCloseTo(0);
      expect(split.between([x, 36], [x, 43])).toBe(true);
    }
    // Beyond its end it is the slope that it was.
    expect(at(73, 38.5)).toBeCloseTo(2.5);
    expect(split.between([70, 36], [70, 43])).toBe(false);
  });

  it('leaves no gap: the parts fill their triangles and fit the ground around them', () => {
    const area = strips.reduce((sum, { pts: [ax, az, bx, bz, cx, cz] }) => sum + ((bx! - ax!) * (cz! - az!) - (bz! - az!) * (cx! - ax!)) / 2, 0);
    expect(area).toBeCloseTo((split.pieces.size * 49) / 2, 0);
    for (const s of strips) {
      const [x, z] = [0, 1].map((q) => (s.pts[q]! + s.pts[q + 2]! + s.pts[q + 4]!) / 3) as [number, number];
      expect(onStrip(s, x, z)).toBeCloseTo(at(x, z), 1);
    }
  });

  it('is the same again after it was packed', () => {
    const again = Split.unpack(net, JSON.parse(JSON.stringify(split.pack(heights))) as ReturnType<Split['pack']>);
    expect(again).toEqual(split.strips(heights));
  });

  it('keeps clear of another wall and of what is barred', () => {
    expect(split.add([[17, 38.2], [40, 40.2], [60, 37.2]], none).flat().length).toBeLessThan(4);
    expect(new Split(net).add([[17, 38], [60, 37]], () => true)).toEqual([]);
  });
});

describe('the upright walls of Messina', () => {
  const land = new RealPlan(map, 7, false, parts()).land();
  const panels = map.landmarks.filter(([key]) => key === 'plainwall') as [string, number, number, number, number, number, number][];
  const streets = sheets.flatMap((s) => s.lines.flatMap(([kind, a, b, half, ...between]) => {
    if (kind !== 'street') return [];
    const p = [s.nodes[a * 2]!, s.nodes[a * 2 + 1]!, ...between, s.nodes[b * 2]!, s.nodes[b * 2 + 1]!];
    return Array.from({ length: p.length / 2 - 1 }, (_, k) => ({ half, ax: p[k * 2]!, az: p[k * 2 + 1]!, bx: p[k * 2 + 2]!, bz: p[k * 2 + 3]! }));
  }));

  it('stand with the lower ground before them and the higher one behind', () => {
    expect(panels.length).toBeGreaterThan(500);
    let wrong = 0;
    for (const [, x, z, turn, , high] of panels) {
      const [dx, dz] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
      const rise = land.ground(x - dx * 0.7, z - dz * 0.7) - land.ground(x + dx * 0.3, z + dz * 0.3);
      if (rise < 0.1 || high * 5 < rise) wrong++;
    }
    expect(wrong / panels.length).toBeLessThan(0.03);
  });

  it('never stand on a carriageway', () => {
    const on = panels.filter(([, x, z]) => streets.some(({ half, ax, az, bx, bz }) => {
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(ax + dx * t - x, az + dz * t - z) < half;
    }));
    expect(on.map(([, x, z]) => `${x}, ${z}`)).toEqual([]);
  });

  it('leave no step on a carriageway, neither along it nor across', () => {
    const steps: string[] = [];
    // Those of streets that are cut out come first, see strips.test.ts. They end at the ground beside them, in a wall.
    const ruled = new Set(land.strips.slice(map.strips!.length));
    const cut = (x: number, z: number): boolean => ruled.has(land.strip(x, z)!);
    for (const { half, ax, az, bx, bz } of streets) {
      const long = Math.hypot(bx - ax, bz - az);
      const [ux, uz] = [(bx - ax) / (long || 1), (bz - az) / (long || 1)];
      for (const o of [-half * 0.9, 0, half * 0.9]) {
        for (let s = 0; s + 0.5 <= long; s += 0.5) {
          const [x, z] = [ax + ux * s - uz * o, az + uz * s + ux * o];
          if (!cut(x, z) && !cut(x + ux * 0.5, z + uz * 0.5)) continue;
          if (Math.abs(land.ground(x + ux * 0.5, z + uz * 0.5) - land.ground(x, z)) > 0.6) steps.push(`${Math.round(x)}, ${Math.round(z)}`);
        }
      }
    }
    expect(steps).toEqual([]);
  });
});
