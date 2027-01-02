import { describe, expect, it } from 'vitest';
import { behind, fronts } from '../tools/cities/fronts';
import { Graph, inside, type Knot, type XZ } from '../tools/cities/graph';
import { area2, triangles } from '../src/sim/plan/shape';
import { sheets } from './cities';

/** A quarter of a ring of houses around the origin, from 40 to 55 metres, with its hollow side to the middle. */
const arc = (r: number, from: number, to: number): XZ[] => Array.from({ length: 13 }, (_, k): XZ => {
  const a = from + ((to - from) * k) / 12;
  return [Math.cos(a) * r, Math.sin(a) * r];
});
const curved: XZ[] = [...arc(40, 0.2, 1.4), ...arc(55, 1.4, 0.2)];
/** Metres to the edge of the street that runs round inside of it. */
const ringRoad = (x: number, z: number): number => Math.hypot(x, z) - 38;

describe('houses at a bend', () => {
  it('have pieces that look at the street all along the curve, and do not run into each other', () => {
    const all = fronts(curved, [1, 0], (x, z) => inside(curved, x, z), ringRoad);
    expect(all.length).toBeGreaterThanOrEqual(3);
    for (const f of all) {
      const d = Math.hypot(f.x, f.z);
      // Out is towards the middle of the ring, and the wall stands close to the street.
      expect((f.out[0] * -f.x + f.out[1] * -f.z) / d).toBeGreaterThan(0.97);
      expect(d - f.deep / 2).toBeLessThan(42);
      expect(d - f.deep / 2).toBeGreaterThan(38);
      expect(all.some((q) => q !== f && behind(q, f.x, f.z))).toBe(false);
    }
  });

  it('have none where all walls stand at right angles, and none away from the street', () => {
    const square: XZ[] = [[0, 0], [20, 0], [20, 12], [0, 12]];
    expect(fronts(square, [1, 0], () => true, () => 1)).toEqual([]);
    expect(fronts(curved, [1, 0], (x, z) => inside(curved, x, z), () => 30)).toEqual([]);
  });

  it('move back from a street that is wider than the real one', () => {
    const all = fronts(curved, [1, 0], (x, z) => inside(curved, x, z) && Math.hypot(x, z) > 42, ringRoad);
    expect(all.length).toBeGreaterThan(0);
    for (const f of all) expect(Math.hypot(f.x, f.z) - f.deep / 2).toBeGreaterThan(41);
  });
});

describe('streets that stay as they are in the map', () => {
  /** A square of streets with a loop that hangs on it by one end, like a road around a hill. */
  const town = (kept: boolean): Graph => {
    const g = new Graph(() => true, false, () => kept, true);
    const k = (x: number, z: number, fixed = 2): Knot => ({ x, z, fixed });
    const [a, b, c, d] = [k(0, 0), k(300, 0), k(300, 300), k(0, 300)];
    for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]] as const) g.add(p, q, [[0, 0], [0, 0]], 'edge', 9);
    const [side, end] = [k(0, 150), k(150, 150, 0)];
    g.add(side, end, [[0, 150], [150, 150]], 'street', 2);
    g.tidy();
    return g;
  };

  it('may end somewhere, and are dropped with a word about it where they may not', () => {
    expect(town(true).edges.filter((e) => e.kind === 'street')).toHaveLength(1);
    const g = town(false);
    expect(g.edges.filter((e) => e.kind === 'street')).toHaveLength(0);
    expect(g.log.join()).toContain('dead end');
  });
});

describe('the ground of a block with a dead end in it', () => {
  it('is covered once, and nothing of it twice', () => {
    // A street runs in from the edge and ends, so the outline goes there and back on the same line.
    const p = [-147, -268.7, -152.7, -253.6, -183.7, -263.8, -302.3, -299.8, -183.7, -263.8, -196.5, -224.8, -293.7, -261.7, -291.9, -270.5, -292.2, -274.8, -295.5, -280.6, -298.6, -281.9, -306.5, -281.2, -310.7, -279.3, -317.5, -271.4, -320.4, -275.2, -321.1, -279.1, -316.4, -322.2, -253.3, -324.7, -199.1, -329.8, -194.8, -332, -173.2, -354.3, -172, -357.6, -166.5, -434.3, -136.2, -431.3, -131.7, -443.4, -114.3, -539.6, -112.6, -557.3, -156.4, -572.3, -154.7, -600.3, -108.1, -597.3, -100, -638.7, -16.9, -615, -47.4, -536.5, -68.2, -479.3, -85.5, -432.5, -116.4, -348.8];
    const t = triangles(p);
    let sum = 0;
    for (let k = 0; k < t.length; k += 3) sum += area2(t.slice(k, k + 3).flatMap((q) => [p[q * 2]!, p[q * 2 + 1]!]));
    expect(Math.abs(sum - area2(p))).toBeLessThan(1);
  });
});

describe('Messina outside of its centre', () => {
  const lines = sheets.flatMap((s) => s.lines.map((l) => ({ kind: l[0], pts: [s.nodes[l[1] * 2]!, s.nodes[l[1] * 2 + 1]!, ...l.slice(4) as number[], s.nodes[l[2] * 2]!, s.nodes[l[2] * 2 + 1]!] }))).filter((l) => l.kind === 'street');
  const street = (x: number, z: number): number => {
    let best = Infinity;
    for (const { pts } of lines) {
      for (let k = 2; k < pts.length; k += 2) {
        const [ax, az, bx, bz] = pts.slice(k - 2, k + 2) as [number, number, number, number];
        const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
        best = Math.min(best, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
      }
    }
    return best;
  };

  it.each([
    ['the bend of Viale Principe Umberto round Cristo Re', -211, -460],
    ['Via Giovanni Saccano at Montalto', -248, -130],
    ['Piazza Pugliatti in front of the university', -120, 390],
  ])('has %s', (_, x, z) => {
    expect(street(x, z)).toBeLessThan(15);
  });

  it('has two walks across the round of Piazza del Popolo, and no road', () => {
    const inner = sheets.flatMap((s) => s.lines.flatMap((l, k) => {
      if (l[0] !== 'street') return [];
      const p = [s.nodes[l[1] * 2]!, s.nodes[l[1] * 2 + 1]!, ...(l.slice(4) as number[]), s.nodes[l[2] * 2]!, s.nodes[l[2] * 2 + 1]!];
      const at = [0, 1].map((c) => (p[c]! + p[p.length - 2 + c]!) / 2) as [number, number];
      return Math.hypot(at[0] + 334, at[1] - 673) < 22 && Math.hypot(p[0]! - p[p.length - 2]!, p[1]! - p[p.length - 1]!) > 25 && p.length < 10 ? [s.foot?.includes(k) ?? false] : [];
    }));
    expect(inner.length).toBeGreaterThanOrEqual(4);
    expect(inner).not.toContain(false);
  });

  it('has no meadow between the houses west of Piazza San Vincenzo', () => {
    const block = sheets.flatMap((s) => s.blocks).find((b) => {
      const h = b.houses ?? [];
      return h.some((v, k) => k % 7 === 0 && Math.hypot(v - 22, h[k + 1]! + 1010) < 25);
    })!;
    expect(block.area).not.toBe('park');
  });
});
