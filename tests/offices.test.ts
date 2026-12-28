/** The places of the Department: every city has all four, on level ground, with a way in from a real road, and complete. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { Box, depth } from '../src/sim/boxes';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { room } from '../src/sim/plan/drives';
import { Land } from '../src/sim/plan/land';
import type { Area } from '../src/sim/plan/face';
import { ROADS, type Block } from '../src/sim/plan/net';
import { BRANCHES, KEYS, PARTS, sizeOf, type Office } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import type { Pad } from '../src/sim/plan/plot';
import { inside, type Pts } from '../src/sim/plan/shape';
import { localOf, siteOf } from '../src/sim/plan/site';
import { CH } from '../src/sim/terrain';

/** 19 has the smallest blocks of the first eighty: there the headquarters stand in a clearing. */
const SEEDS = (process.env.SEEDS ?? '1,2,3,7,19').split(',').map(Number);

interface Found {
  seed: number;
  q: Office;
  pts: Pts;
  land: Land;
  cutter: Cutter;
  pads: readonly Pad[];
}
/** What the cutter knows about a block. */
interface Inside {
  fill(b: Block, area: Area): { pads: readonly Pad[] };
}

const all: Found[] = [];
for (const seed of SEEDS) {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of plan.face(i, j).net.blocks) if (b.office) all.push({ seed, q: b.office, pts: b.pts, land, cutter, pads: (cutter as unknown as Inside).fill(b, cutter.areaAt(b.office.x, b.office.z)!).pads });
}
const name = ({ seed, q }: Found): string => `${q.branch ?? 'headquarters'} of city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

type Placed = Item & { a: number; b: number };

/** Everything in the chunks that the place reaches, with its place in the frame of the site. */
function things({ q, cutter }: Found): Placed[] {
  const { half, deep } = sizeOf(q);
  const out: Placed[] = [];
  const done = new Set<string>();
  for (let a = -half - 4; a <= half + 4; a += 9) {
    for (let b = -10; b <= deep + 4; b += 9) {
      const [x, z] = siteOf(q, a, b);
      const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
      if (done.has(`${cx},${cz}`)) continue;
      done.add(`${cx},${cz}`);
      for (const it of cutter.cut(cx, cz).items) {
        const [u, v] = localOf(q, it.x, it.z);
        if (Math.abs(u) < half && v > -8 && v < deep) out.push({ ...it, a: u, b: v });
      }
    }
  }
  return out;
}

describe('the places of the Department', () => {
  test('every city has all four, and none of them at the start or beside another one', () => {
    for (const seed of SEEDS) {
      const mine = all.filter((f) => f.seed === seed);
      expect(mine.map((f) => f.q.branch ?? 'bureau').sort(), `city ${seed}`).toEqual([...BRANCHES, 'bureau'].sort());
      for (const f of mine) {
        expect(Math.hypot(f.q.x, f.q.z), name(f)).toBeGreaterThan(60);
        for (const g of mine) if (f !== g) expect(Math.hypot(f.q.x - g.q.x, f.q.z - g.q.z), `${name(f)} and ${name(g)}`).toBeGreaterThan(100);
      }
    }
  });

  test('they lie inside their block, on level ground', () => {
    for (const f of all) {
      const { half, deep } = sizeOf(f.q);
      for (let a = -half; a <= half; a += half / 6) {
        for (let b = 0; b <= deep; b += deep / 10) {
          const [x, z] = siteOf(f.q, a, b);
          expect(inside(f.pts, x, z), `${name(f)}: ${a},${b}`).toBe(true);
          expect(Math.abs(f.land.ground(x, z)), `${name(f)}: ${a},${b}`).toBeLessThan(0.05);
        }
      }
    }
  });

  test('a way in from a road that is there, clear of crossings and stops, with nothing on it', () => {
    const box = new Box();
    for (const f of all) {
      const { q, cutter } = f;
      const { half, way } = sizeOf(q);
      expect(ROADS[q.line.kind], name(f)).toBe(true);
      expect(room(q.line, q.side, q.s, way), name(f)).toBe(true);
      expect(cutter.drives(q.line).filter((d) => d.block === q.id).length, name(f)).toBe(1);
      for (const h of cutter.halts(q.line)) if (h.side === q.side) expect(Math.abs(h.s - q.s), name(f)).toBeGreaterThan(8);
      const list = things(f).filter((it) => it.arch.cat !== 'people' && !it.y);
      const free = (a0: number, a1: number, b0: number, b1: number): void => {
        const [x, z] = siteOf(q, (a0 + a1) / 2, (b0 + b1) / 2);
        const lane = Object.assign(new Box(), { x, z, fx: -q.dz, fz: q.dx, hw: (a1 - a0) / 2, hd: (b1 - b0) / 2 });
        for (const it of list) {
          Object.assign(box, { x: it.x, z: it.z, fx: Math.sin(it.yaw), fz: Math.cos(it.yaw), hw: (it.arch.w * it.sx) / 2, hd: (it.arch.d * it.sz) / 2 });
          expect(depth(lane, box), `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBeLessThan(0.02);
        }
      };
      // From the road to the lane, and along it to both ends.
      free(-way / 2 + 0.2, way / 2 - 0.2, -q.verge, 7.4);
      free(-half + 2.6, half - 2.6, 4.4, 10.4);
    }
  });

  test('no two pieces of ground lie at the same height', () => {
    for (const f of all) {
      const { half, deep } = sizeOf(f.q);
      for (let a = -half + 0.13; a < half; a += 0.47) {
        for (let b = 0.17; b < deep; b += 0.47) {
          const [x, z] = siteOf(f.q, a, b);
          const here = f.pads.filter((p) => inside(p.pts, x, z));
          for (const layer of [0, 1, 2]) expect(new Set(here.filter((p) => p.layer === layer).map((p) => p.colour)).size, name(f) + ': ' + a.toFixed(1) + ',' + b.toFixed(1)).toBeLessThan(2);
        }
      }
    }
  });

  test('they are complete', () => {
    for (const f of all) {
      const list = things(f);
      const wanted = f.q.branch ? ([[KEYS[f.q.branch], ...PARTS.branch]] as const) : PARTS.bureau;
      for (const [key, a, b] of wanted as readonly (readonly [ArchKey, number, number])[]) expect(list.filter((it) => it.arch.key === key && Math.hypot(it.a - a, it.b - b) < 0.1).length, `${name(f)}: ${key}`).toBe(1);
      expect(list.filter((it) => it.arch.cat === 'people').length, name(f)).toBeGreaterThan(3);
      expect(list.filter((it) => it.arch.cat === 'vehicles' || it.arch.key === 'mixer').length, name(f)).toBeGreaterThan(1);
    }
  });
});
