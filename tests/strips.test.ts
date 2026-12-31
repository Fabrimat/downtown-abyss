/** Streets of Messina with walls beside them, where the land falls away so quickly that they would lean. */
import { describe, expect, it } from 'vitest';
import { LAYER, drape } from '../src/render/drape';
import { Cutter } from '../src/sim/plan/chunk';
import { LAYERS } from '../src/sim/plan/ground';
import { RealPlan } from '../src/sim/plan/real';
import { clamp } from '../src/core/math';
import { ARCH } from '../src/sim/archetypes';
import { CH, STEEPEST, inYard, onStrip, stripOf } from '../src/sim/terrain';
import { messina as map, parts } from './cities';

const plan = new RealPlan(map, 7, false, parts());
const land = plan.land();
const { strips } = land;

describe('a street with walls', () => {
  it('has its three heights at its three corners', () => {
    const s = stripOf([1, 0, 0, 2, 10, 0, 3, 10, 10, 5]);
    expect(onStrip(s, 0, 0)).toBeCloseTo(2);
    expect(onStrip(s, 10, 0)).toBeCloseTo(3);
    expect(onStrip(s, 10, 10)).toBeCloseTo(5);
    expect(inYard(s, 9, 1)).toBe(true);
    expect(inYard(s, 1, 9)).toBe(false);
  });

  it('is found at every place in it, and nowhere else', () => {
    expect(strips.length).toBeGreaterThan(30);
    let [all, much] = [0, 0];
    for (const s of strips) {
      const [x, z] = [0, 1].map((q) => (s.pts[q]! + s.pts[q + 2]! + s.pts[q + 4]!) / 3) as [number, number];
      expect(land.ground(x, z)).toBeCloseTo(onStrip(s, x, z));
      land.slope(x, z);
      // Everything that rolls or walks is told no more than that.
      expect([land.gx, land.gz]).toEqual([s.gx, s.gz].map((g) => clamp(g, -STEEPEST, STEEPEST)));
      const [ax, az, bx, bz, cx, cz] = s.pts as [number, number, number, number, number, number];
      const area = ((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
      const steep = Math.hypot(s.gx, s.gz);
      expect(steep, `${x}, ${z}`).toBeLessThan(0.9);
      all += area;
      if (steep > 0.25) much += area;
    }
    // Nobody drives up a wall. Only the inside of a hairpin bend and a few corners at the ends are steep.
    expect(much / all).toBeLessThan(0.04);
    expect(land.strip(0, 0)).toBeNull();
  });

  it('never lies on another one', () => {
    const twice: string[] = [];
    for (const s of strips) {
      const [ax, az, bx, bz, cx, cz] = s.pts as [number, number, number, number, number, number];
      for (const [u, v] of [[0.1, 0.1], [0.8, 0.1], [0.1, 0.8], [0.33, 0.33], [0.45, 0.45]] as const) {
        const [x, z] = [ax + (bx - ax) * u + (cx - ax) * v, az + (bz - az) * u + (cz - az) * v];
        const other = strips.find((q) => q !== s && inYard(q, x, z, -0.1));
        if (other) twice.push(`${x.toFixed(1)}, ${z.toFixed(1)}: ${onStrip(s, x, z).toFixed(1)} and ${onStrip(other, x, z).toFixed(1)}`);
      }
    }
    expect(twice).toEqual([]);
  });

  it('meets the land at both of its ends, and has a wall somewhere', () => {
    let deep = 0;
    const steps: number[] = [];
    for (const { pts, walls, ...s } of strips) {
      for (let k = 0; k < 3; k++) {
        if (!(walls & (1 << k))) continue;
        const [ax, az, bx, bz] = [pts[k * 2]!, pts[k * 2 + 1]!, pts[(k * 2 + 2) % 6]!, pts[(k * 2 + 3) % 6]!];
        for (const f of [0.25, 0.5, 0.75]) {
          const [x, z] = [ax + (bx - ax) * f, az + (bz - az) * f];
          const step = Math.abs(onStrip({ pts, walls, ...s }, x, z) - land.streets(x, z));
          if (k === 1) steps.push(step);
          else deep = Math.max(deep, step);
        }
      }
    }
    expect(deep).toBeGreaterThan(3);
    // Beside a junction the ground may fall away already below the outermost part of the pavement.
    steps.sort((a, b) => a - b);
    expect(steps[Math.floor(steps.length * 0.7)]).toBeLessThan(0.1);
  });

  it('is drawn without a gap, right where everybody walks', () => {
    const cutter = new Cutter(plan, land);
    const chunks = new Set(strips.map(({ pts }) => `${Math.floor((pts[0]! + pts[2]! + pts[4]!) / 3 / CH)},${Math.floor((pts[1]! + pts[3]! + pts[5]!) / 3 / CH)}`));
    for (const [cx, cz] of [...chunks].map((c) => c.split(',').map(Number) as [number, number])) {
      const tile = cutter.cut(cx, cz);
      const polys: number[] = [];
      for (let q = 0; q < tile.polys.length; q += 5 + tile.polys[q]! * 2) if (tile.polys[q + 1] === 0) polys.push(...tile.polys.slice(q, q + 5 + tile.polys[q]! * 2));
      drape.build({ ...tile, polys, walls: [], drifts: [] }, land, cx, cz);
      const { pos, index } = drape;
      let area = 0;
      for (let t = 0; t < drape.count; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => pos[index[t + k]! * 3 + q]!)) as [number[], number[], number[]];
        const flat = -((b[0]! - a[0]!) * (c[2]! - a[2]!) - (c[0]! - a[0]!) * (b[2]! - a[2]!)) / 2;
        const [mx, mz] = [(a[0]! + b[0]! + c[0]!) / 3 + cx * CH, (a[2]! + b[2]! + c[2]!) / 3 + cz * CH];
        if (Math.abs(flat) < 1e-2) continue;
        expect(flat).toBeGreaterThan(0);
        area += flat;
        const above = (a[1]! + b[1]! + c[1]!) / 3 - land.ground(mx, mz);
        expect(above, `${mx}, ${mz}`).toBeGreaterThan(-0.004);
        expect(above, `${mx}, ${mz}`).toBeLessThan(LAYER * LAYERS + 0.004);
      }
      expect(Math.abs(area - CH * CH)).toBeLessThan(3);
    }
  });
});

describe('a plain wall between two streets', () => {
  const cutter = new Cutter(plan, land);
  // Where the rule builds one, see the conversion.
  const items = [-1022, -562].flatMap((x, n) => {
    const [i, j] = [Math.floor(x / CH), Math.floor([-90, 644][n]! / CH)];
    return [-2, -1, 0, 1, 2].flatMap((a) => [-2, -1, 0, 1, 2].flatMap((b) => cutter.cut(i + a, j + b).items));
  });
  const panels = items.filter((it) => it.arch === ARCH.plainwall);

  it('has the lower street before it and the higher one behind it', () => {
    expect(panels.length).toBeGreaterThan(8);
    let most = 0;
    for (const p of panels) {
      const at = (o: number): number => land.ground(p.x + Math.sin(p.yaw) * o, p.z + Math.cos(p.yaw) * o);
      const rise = at(-1) - at(0.5);
      expect(p.arch.h * p.sy, `${p.x}, ${p.z}`).toBeGreaterThan(rise);
      most = Math.max(most, rise);
    }
    expect(most).toBeGreaterThan(2);
  });
});

describe('the high wall of Via Monsignor D’Arrigo', () => {
  const cutter = new Cutter(plan, land);
  const items = [0, 1, 2].flatMap((i) => [-18, -17, -16, -15].flatMap((j) => cutter.cut(i, j).items));
  const panels = items.filter((it) => it.arch === ARCH.bankwall);

  it('stands upright between two streets that are level across', () => {
    expect(panels.length).toBeGreaterThan(35);
    let most = 0;
    for (const p of panels) {
      // Its front is +z of the piece: the low ground before it, the higher ground behind.
      const at = (o: number): number => land.ground(p.x + Math.sin(p.yaw) * o, p.z + Math.cos(p.yaw) * o);
      const rise = at(-1) - at(0.5);
      expect(Math.abs(at(0.5) - at(1.5)), `${p.x}, ${p.z}`).toBeLessThan(0.3);
      // The wall with its parapet stands above the ground that it holds.
      expect(p.arch.h * p.sy).toBeGreaterThan(rise);
      most = Math.max(most, rise);
    }
    expect(most).toBeGreaterThan(4.5);
  });

  it('has one double stair, and trees at its foot', () => {
    expect(items.filter((it) => it.arch === ARCH.bankstair)).toHaveLength(1);
    const feet = items.filter((it) => it.arch === ARCH.bigtree && panels.some((p) => Math.hypot(p.x - it.x, p.z - it.z) < 3));
    expect(feet.length).toBeGreaterThan(10);
  });
});
