/** The plan of the world has to hold together everywhere, in every world, however it is explored. */
import { describe, expect, test } from 'vitest';
import type { Face } from '../src/sim/plan/face';
import { TERMINAL } from '../src/sim/plan/macro';
import { ROADS, type Line, type Node } from '../src/sim/plan/net';
import { faults } from '../src/sim/plan/check';
import { Plan } from '../src/sim/plan/plan';
import { along, away, cross, dist, inside, tightest } from '../src/sim/plan/shape';

const SEEDS = (process.env.SEEDS ?? '1,2,3,4,5,6').split(',').map(Number);
/** Around the start, and far away in two directions. */
const PLACES = [
  [0, 0],
  [-1200, 800],
  [9000, -7000],
] as const;
const R = Number(process.env.SPAN ?? 3);

function around(plan: Plan, ci: number, cj: number, r = R): Face[] {
  const out: Face[] = [];
  for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) out.push(plan.face(i, j));
  return out;
}

const linesOf = (f: Face): Line[] => {
  const s = new Set<Line>();
  for (const b of f.net.blocks) for (const r of b.ring) s.add(r.line);
  return [...s];
};

const where = (f: Face, x: number, z: number): string => `face ${f.i},${f.j} at ${x.toFixed(0)},${z.toFixed(0)}`;

describe.each(SEEDS)('world %i', (seed) => {
  const plan = new Plan(seed);
  const faces = PLACES.flatMap(([i, j]) => around(plan, i, j));

  test('every line finds its way', () => {
    expect(faces.flatMap((f) => f.failed.map((e) => `${f.i},${f.j} ${e}`))).toEqual([]);
  });

  test('blocks fill every face exactly, and none is a sliver', () => {
    const bad: string[] = [];
    for (const f of faces) {
      for (const b of f.net.blocks) if (b.area < 40) bad.push(`${where(f, b.pts[0]!, b.pts[1]!)} area ${b.area.toFixed(0)}`);
      const sum = f.net.blocks.reduce((n, b) => n + b.area, 0);
      let ring = 0;
      const pts = [0, 1, 2, 3].flatMap((k) => {
        const l = plan.macro.link(k === 1 ? f.i + 1 : f.i, k === 2 ? f.j + 1 : f.j, k === 1 || k === 3);
        const p: [number, number][] = [];
        for (let q = 0; q < l.pts.length; q += 2) p.push([l.pts[q]!, l.pts[q + 1]!]);
        if (k > 1) p.reverse();
        return p;
      });
      const [ox, oz] = pts[0]!;
      pts.forEach((p, k) => {
        const n = pts[(k + 1) % pts.length]!;
        ring += (p[0] - ox) * (n[1] - oz) - (n[0] - ox) * (p[1] - oz);
      });
      if (Math.abs(ring / 2 - sum) > 60) bad.push(`${where(f, ox, oz)} filled ${sum.toFixed(0)} of ${(ring / 2).toFixed(0)}`);
    }
    expect(bad).toEqual([]);
  });

  test('keeps open places free for something special', () => {
    const rooms = faces.flatMap((f) => (f.room ? [{ f, ...f.room }] : []));
    expect(rooms.length).toBeGreaterThan(faces.length * 0.15);
    for (const { f, block, x, z, r } of rooms) {
      expect(r).toBeGreaterThanOrEqual(24);
      expect(inside(block.pts, x, z)).toBe(true);
      expect(['downtown', 'suburbs', 'oldtown', 'industrial', 'harbour', 'village'], where(f, x, z)).not.toContain(f.area.get(block.id));
      for (const s of block.ring) expect(away(s.line.pts, x, z), where(f, x, z)).toBeGreaterThan(r + s.line.half);
    }
  });

  test('lines only meet at nodes', () => {
    const bad: string[] = [];
    for (const f of faces) {
      const segs: [number, number, number, number, Line][] = [];
      for (const l of linesOf(f)) for (let k = 2; k < l.pts.length; k += 2) segs.push([l.pts[k - 2]!, l.pts[k - 1]!, l.pts[k]!, l.pts[k + 1]!, l]);
      const cells = new Map<string, number[]>();
      segs.forEach((s, n) => {
        for (let x = Math.floor(Math.min(s[0], s[2]) / 60); x <= Math.floor(Math.max(s[0], s[2]) / 60); x++)
          for (let z = Math.floor(Math.min(s[1], s[3]) / 60); z <= Math.floor(Math.max(s[1], s[3]) / 60); z++) {
            const k = `${x},${z}`;
            const c = cells.get(k);
            if (c) c.push(n);
            else cells.set(k, [n]);
          }
      });
      for (const c of cells.values()) {
        for (let p = 0; p < c.length; p++) {
          for (let q = p + 1; q < c.length; q++) {
            const a = segs[c[p]!]!;
            const b = segs[c[q]!]!;
            if (a[4] === b[4]) continue;
            const hit = cross(a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]);
            if (!hit) continue;
            const x = a[0] + (a[2] - a[0]) * hit[0];
            const z = a[1] + (a[3] - a[1]) * hit[0];
            const ends = [a[4].a, a[4].b, b[4].a, b[4].b];
            if (!ends.some((n) => dist(n.x, n.z, x, z) < 0.05)) bad.push(`${where(f, x, z)} ${a[4].kind} crosses ${b[4].kind}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  test('streets meet at open angles, not too close together, never more than four', () => {
    const bad: string[] = [];
    // Only faces with all their neighbours: a node on a link needs both sides.
    for (const f of faces) {
      const nodes = new Set<Node>();
      for (const l of linesOf(f)) {
        if (!ROADS[l.kind]) continue;
        nodes.add(l.a).add(l.b);
        if (l.length < 9) bad.push(`${where(f, l.a.x, l.a.z)} ${l.kind} of ${l.length.toFixed(1)} m`);
      }
      for (const n of nodes) {
        const roads = n.lines.filter((l) => ROADS[l.kind]);
        if (roads.length > 4) bad.push(`${where(f, n.x, n.z)} ${roads.length} roads`);
        const ways = roads.map((l) => {
          const [, , dx, dz] = along(l.pts, l.a === n ? 0 : l.length);
          return l.a === n ? [dx, dz] : [-dx, -dz];
        });
        for (let p = 0; p < ways.length; p++)
          for (let q = p + 1; q < ways.length; q++) {
            const c = ways[p]![0]! * ways[q]![0]! + ways[p]![1]! * ways[q]![1]!;
            if (c > 0.975) bad.push(`${where(f, n.x, n.z)} roads ${roads[p]!.kind}, ${roads[q]!.kind} at cos ${c.toFixed(2)}`);
          }
      }
    }
    expect(bad).toEqual([]);
  });

  test('water ends in water', () => {
    const bad: string[] = [];
    for (const f of faces) {
      const border = Math.max(...PLACES.map(([i, j]) => (Math.abs(f.i - i) < R && Math.abs(f.j - j) < R ? 1 : 0)));
      if (!border) continue;
      for (const l of linesOf(f)) {
        if (l.kind !== 'river') continue;
        // Downstream there is more river, a lake or the sea. Upstream it may begin.
        for (const n of [l.a, l.b]) {
          const more = n.lines.some((q) => q !== l && q.kind === 'river') || n.lines.some((q) => q.kind === 'shore');
          const spring = n.lines.some((q) => q.kind === 'edge');
          if (!more && !spring) bad.push(where(f, n.x, n.z));
        }
      }
      for (const b of f.net.blocks) {
        if (f.area.get(b.id) !== 'water') continue;
        for (const s of b.ring) if (!['shore', 'open'].includes(s.line.kind)) bad.push(`${where(f, s.line.a.x, s.line.a.z)} water at a ${s.line.kind}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('railways bend gently and stay connected', () => {
    const bad: string[] = [];
    for (const f of faces) {
      for (const l of [plan.macro.link(f.i, f.j, false), plan.macro.link(f.i, f.j, true)]) {
        if (!l.rail) continue;
        const r = tightest(plan.macro.railPath(l));
        if (r < 90) bad.push(`${f.i},${f.j} radius ${r.toFixed(0)}`);
      }
      for (const l of linesOf(f)) {
        if (l.kind !== 'rail') continue;
        for (const n of [l.a, l.b]) {
          const last = n.lines.filter((q) => q.kind === 'rail').length < 2;
          const inner = PLACES.some(([i, j]) => Math.abs(f.i - i) < R && Math.abs(f.j - j) < R);
          const hub = (i: number, j: number): number => {
            const [x, z] = plan.macro.junction(plan.macro.site(i, j));
            return dist(n.x, n.z, x, z);
          };
          // The siding of a container terminal ends beside its containers.
          const q = plan.macro.quay(n.x, n.z);
          const siding = !!q?.large && Math.abs((n.x - q.x) * q.vx + (n.z - q.z) * q.vz + TERMINAL.siding) < 2 && Math.abs(((n.x - q.x) * q.ux + (n.z - q.z) * q.uz) * q.large - TERMINAL.quay) < 60;
          // A line may only end at its buffers, a little before the middle of a place or before its road.
          if (inner && last && !siding &&hub(f.i, f.j) > 40 && Math.min(hub(f.i + 1, f.j), hub(f.i, f.j + 1)) > 120) bad.push(`${where(f, n.x, n.z)} loose end`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

test('no face of many worlds has a fault, near the start or far away', () => {
  // Seeds that once had faults, and a spread of others. More with SURVEY=1000.
  const seeds = [46, 126, 201, 208, 321, 325, 331, 334, 335];
  for (let k = 0; k < Number(process.env.SURVEY ?? 12); k++) seeds.push(1000 + k);
  const bad: string[] = [];
  for (const seed of seeds) {
    const plan = new Plan(seed);
    const far = [((seed * 7919) % 20001) - 10000, ((seed * 104729) % 20001) - 10000] as const;
    for (const [i0, j0] of [[0, 0], far] as const) {
      for (let j = -2; j < 2; j++) for (let i = -2; i < 2; i++) {
        for (const fault of faults(plan.face(i0 + i, j0 + j))) bad.push(`seed ${seed} face ${i0 + i},${j0 + j}: ${fault}`);
      }
    }
  }
  expect(bad.slice(0, 20)).toEqual([]);
}, 600_000);

test('the order of discovery changes nothing', () => {
  const tell = (p: Plan): string => {
    const f = p.face(0, 0);
    p.face(1, 0);
    p.face(0, 1);
    p.face(-1, 0);
    p.face(0, -1);
    return JSON.stringify([f.net.blocks.map((b) => [b.id, f.area.get(b.id), b.pts]), f.net.lines.map((l) => [l.id, l.kind, l.a.id, l.b.id])]);
  };
  const a = new Plan(7);
  const b = new Plan(7);
  for (let k = 6; k >= -6; k--) b.face(k, -k);
  b.face(1, 0);
  b.face(-1, 0);
  expect(tell(b)).toBe(tell(a));
});
