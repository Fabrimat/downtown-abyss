/**
 * The looks of streets and railways: every piece knows where it is, no two roads with a look of their
 * own cover the same place, and what belongs on the open road is there and nowhere else.
 */
import { describe, expect, test } from 'vitest';
import { GRAIN, drape } from '../src/render/drape';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import { LAYER, REPEAT } from '../src/sim/plan/ground';
import { Land } from '../src/sim/plan/land';
import { LOOK, LOOKS, makeOf, pave, type Frame } from '../src/sim/plan/paving';
import { Plan } from '../src/sim/plan/plan';
import { away } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';

const SEEDS = [1, 3, 7];
const PLACES = [
  [0, 0],
  [150, 40],
] as const;
const R = 7;

interface Piece {
  layer: number;
  look: number;
  pts: number[];
}

/** Pieces with a look, from the corner of their chunk. */
function dressed(t: Tile): Piece[] {
  const out: Piece[] = [];
  for (let k = 0; k < t.frames.length; k += 9) {
    const q = t.frames[k]!;
    out.push({ layer: t.polys[q + 1]!, look: t.frames[k + 8]! % LOOKS, pts: t.polys.slice(q + 5, q + 5 + t.polys[q]! * 2) });
  }
  return out;
}

/** Square metres that two convex pieces share. Their corners run the same way round. */
function shared(a: Piece, b: Piece): number {
  let p = a.pts;
  const c = b.pts;
  for (let k = 0; k < c.length && p.length > 0; k += 2) {
    const j = (k + 2) % c.length;
    const ex = c[j]! - c[k]!;
    const ez = c[j + 1]! - c[k + 1]!;
    const side = (x: number, z: number): number => (z - c[k + 1]!) * ex - (x - c[k]!) * ez;
    const out: number[] = [];
    for (let i = 0; i < p.length; i += 2) {
      const n = (i + 2) % p.length;
      const u = side(p[i]!, p[i + 1]!);
      const v = side(p[n]!, p[n + 1]!);
      if (u <= 0) out.push(p[i]!, p[i + 1]!);
      if (u <= 0 !== v <= 0) out.push(p[i]! + ((p[n]! - p[i]!) * u) / (u - v), p[i + 1]! + ((p[n + 1]! - p[i + 1]!) * u) / (u - v));
    }
    p = out;
  }
  let area = 0;
  for (let i = 0; i < p.length; i += 2) {
    const n = (i + 2) % p.length;
    area += p[i]! * p[n + 1]! - p[n]! * p[i + 1]!;
  }
  return Math.abs(area) / 2;
}

describe.each(SEEDS)('streets of world %i', (seed) => {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  const tiles = PLACES.flatMap(([px, pz]) => Array.from({ length: R * R * 4 }, (_, k) => cutter.cut(px - R + (k % (R * 2)), pz - R + Math.floor(k / (R * 2)))));

  test('every frame belongs to a piece, in their order', () => {
    let n = 0;
    for (const t of tiles) {
      const starts = new Set<number>();
      for (let q = 0; q < t.polys.length; q += 5 + t.polys[q]! * 2) starts.add(q);
      let last = -1;
      for (let k = 0; k < t.frames.length; k += 9) {
        const f = t.frames.slice(k, k + 9);
        expect(f.every(Number.isFinite)).toBe(true);
        expect(starts.has(f[0]!)).toBe(true);
        expect(f[0]).toBeGreaterThan(last);
        expect(Math.hypot(f[3]!, f[4]!)).toBeCloseTo(1, 5);
        last = f[0]!;
        n++;
      }
    }
    expect(n).toBeGreaterThan(5000);
  });

  test('the coordinates fit into their numbers and agree with the place', () => {
    for (const t of tiles.filter((_, k) => k % 5 === 0)) {
      drape.build(t, land, t.cx, t.cz);
      for (let v = 0; v < drape.verts; v++) {
        // Paint is worn by place, it does not ask where it lies on its road.
        if (drape.look[v * 4 + 3]! % LOOKS === LOOK.none || drape.look[v * 4 + 3]! % LOOKS === LOOK.mark) continue;
        const [u, w] = [drape.look[v * 4]! / GRAIN, drape.look[v * 4 + 1]! / GRAIN];
        expect(Math.abs(u)).toBeLessThan(320);
        expect(Math.abs(w)).toBeLessThan(CH);
        // These are drawn around their own middle.
        const kind = drape.look[v * 4 + 3]! % LOOKS;
        if (kind === LOOK.cover || kind === LOOK.drain || kind === LOOK.patch || kind === LOOK.sleeper || kind === LOOK.lid || kind === LOOK.drop || kind === LOOK.pit) expect(Math.abs(u), `look ${kind}`).toBeLessThan(12);
      }
    }
  });

  test('no two roads or pavements with a look lie on each other', () => {
    const bad: string[] = [];
    for (const t of tiles) {
      const all = dressed(t);
      for (const layer of [LAYER.top, LAYER.slab, LAYER.rut]) {
        const mine = all.filter((p) => p.layer === layer);
        for (let a = 0; a < mine.length; a++) {
          for (let b = a + 1; b < mine.length; b++) {
            const s = shared(mine[a]!, mine[b]!);
            if (s > 0.25) bad.push(`layer ${layer}: ${s.toFixed(2)} m2 at ${(t.cx * CH + mine[a]!.pts[0]!).toFixed(0)},${(t.cz * CH + mine[a]!.pts[1]!).toFixed(0)}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  test('covers and drains lie between the kerbs of one street, away from its junctions', () => {
    const roads = new Map(plan.around(-R * CH, -R * CH, R * CH, R * CH).flatMap((f) => plan.lines(f)).filter((l) => l.kind === 'street' || l.kind === 'link').map((l) => [l.id, l]));
    let n = 0;
    for (const t of tiles.slice(0, R * R * 4)) {
      for (const p of dressed(t)) {
        if (p.look !== LOOK.cover && p.look !== LOOK.drain) continue;
        let [x, z] = [t.cx * CH, t.cz * CH];
        for (let k = 0; k < p.pts.length; k += 2) {
          x += p.pts[k]! / (p.pts.length / 2);
          z += p.pts[k + 1]! / (p.pts.length / 2);
        }
        const on = [...roads.values()].filter((l) => away(l.pts, x, z) < l.half);
        expect(on.length, `${x.toFixed(0)},${z.toFixed(0)}`).toBe(1);
        n++;
      }
    }
    expect(n).toBeGreaterThan(40);
  });
});

test('cracks and slabs begin elsewhere on every road and never jump on their way', () => {
  const plan = new Plan(1);
  const seen = new Set<number>();
  let n = 0;
  for (const f of plan.around(-600, -600, 600, 600)) {
    for (const l of plan.lines(f)) {
      if ((l.kind !== 'street' && l.kind !== 'link') || l.length > 240) continue;
      const starts: number[] = [];
      const note = (frame: unknown): void => void starts.push((frame as Frame).u);
      const painter = { ribbon: (...a: unknown[]) => note(a[6]), piece: (...a: unknown[]) => note(a[4]) };
      if (!pave(painter as never, l, plan.areaOf, () => undefined)) continue;
      n++;
      seen.add(Math.floor(starts[0]!));
      expect(Math.min(...starts)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...starts)).toBeLessThan(REPEAT - 11);
    }
  }
  expect(n).toBeGreaterThan(40);
  expect(seen.size).toBeGreaterThan(100);
});

test('there is more than one kind of street', () => {
  const makes = new Set<number>();
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    for (const f of plan.around(-1500, -1500, 1500, 1500)) for (const l of plan.lines(f)) if (l.kind === 'street' || l.kind === 'link') makes.add(makeOf(l, plan.areaOf).look);
  }
  expect([...makes].sort((a, b) => a - b)).toEqual([LOOK.city, LOOK.setts, LOOK.suburb, LOOK.slabs, LOOK.country]);
});
