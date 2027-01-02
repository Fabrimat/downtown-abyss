/**
 * Surfaces of the ground that cover the same place have to lie on different layers. Two of them
 * on the same one would fight for every pixel, and the picture flickers there. The same goes for two pieces of
 * paint of one colour when one of them is more worn than the other.
 */
import { describe, expect, test } from 'vitest';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import { LAYER, SURFACE } from '../src/sim/plan/ground';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { RealPlan } from '../src/sim/plan/real';
import { CH } from '../src/sim/terrain';
import { everything, gent, messina, parts } from './cities';

const SEEDS = (process.env.SEEDS ?? '1,2,3,4,5,6').split(',').map(Number);
const PLACES = [
  [0, 0],
  [150, 40],
  [-260, 190],
] as const;
const R = 8;

interface Piece {
  layer: number;
  look: string;
  /** How much of the paint is worn off. Where it is, is told by the place alone. */
  wear: string;
  pts: number[];
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const NAMES = Object.fromEntries(Object.entries(SURFACE).map(([k, v]) => [v, k]));

function pieces(t: Tile): Piece[] {
  const out: Piece[] = [];
  const p = t.polys;
  const worn = new Map<number, string>();
  for (let k = 0; k < t.frames.length; k += 9) worn.set(t.frames[k]!, `${t.frames[k + 8]} ${t.frames[k + 7]!.toFixed(2)}`);
  for (let q = 0; q < p.length; q += 5 + p[q]! * 2) {
    const pts = p.slice(q + 5, q + 5 + p[q]! * 2);
    const xs = pts.filter((_, k) => k % 2 === 0);
    const zs = pts.filter((_, k) => k % 2 === 1);
    out.push({ layer: p[q + 1]!, look: `${NAMES[p[q + 2]!]} ${p[q + 3]!.toString(16)}`, wear: p[q + 1] === LAYER.mark ? (worn.get(q) ?? 'none') : '', pts, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) });
  }
  return out;
}

/** Square metres that two convex pieces share. Their corners run the same way round. */
function shared(a: Piece, b: Piece): number {
  if (a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0) return 0;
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

/** What fights in some chunks, one line for each kind, and how many pieces were looked at. */
function fights(plan: Plan, chunks: Iterable<readonly [number, number]>): [looked: number, found: string[]] {
  const cutter = new Cutter(plan, new Land(plan));
  const found = new Map<string, { n: number; most: number; at: string }>();
  let looked = 0;
  for (const [i, j] of chunks) {
    const all = pieces(cutter.cut(i, j));
    looked += all.length;
    all.sort((a, b) => a.layer - b.layer);
    for (let a = 0; a < all.length; a++) {
      const p = all[a]!;
      for (let b = a + 1; b < all.length && all[b]!.layer - p.layer < 0.99; b++) {
        const q = all[b]!;
        const same = p.look === q.look && p.wear === q.wear;
              if (same && p.layer !== LAYER.mark) continue;
        const s = shared(p, q);
        // Nobody sees where two equal pieces of paint touch, but a mark is not painted over another one.
              if (s < (same ? 0.1 : 0.02)) continue;
        const key = `layers ${p.layer} and ${q.layer}: ${[p.look, q.look].sort().join(' with ')}${p.look !== q.look ? '' : same ? ', painted twice' : ', worn differently'}`;
        const old = found.get(key) ?? { n: 0, most: 0, at: '' };
        old.n++;
        if (s > old.most) {
          old.most = s;
          old.at = `${(i * CH + (p.x0 + p.x1) / 2).toFixed(0)},${(j * CH + (p.z0 + p.z1) / 2).toFixed(0)}`;
        }
        found.set(key, old);
      }
    }
  }
  return [looked, [...found].map(([k, v]) => `${k}: ${v.n} times, up to ${v.most.toFixed(1)} m2 at ${v.at}`)];
}

function* around(px: number, pz: number, r: number): Generator<readonly [number, number]> {
  for (let i = px - r; i < px + r; i++) for (let j = pz - r; j < pz + r; j++) yield [i, j];
}

describe.each(SEEDS)('ground of world %i', (seed) => {
  test('never has two surfaces on one layer in the same place', () => {
    const plan = new Plan(seed);
    for (const [px, pz] of PLACES) plan.around((px - R) * CH, (pz - R) * CH, (px + R) * CH, (pz + R) * CH);
    const [looked, found] = fights(plan, PLACES.flatMap(([x, z]) => [...around(x, z, R)]));
    expect(looked).toBeGreaterThan(20000);
    expect(found).toEqual([]);
  });
});

/** Every so many chunks of a real city. WHOLE=1 looks at all of them. */
const EVERY = process.env['WHOLE'] ? 1 : 5;

describe('ground of a real city', () => {
  test.each([
    ['Messina', () => new RealPlan(messina, 7, false, parts())],
    ['Gent', () => new RealPlan(gent, 7)],
  ] as const)('never has two surfaces on one layer in the same place in %s', { timeout: 280_000 }, (_, make) => {
    const plan = make();
    everything(plan);
    const [x0, z0, x1, z1] = plan.map.bounds;
    const chunks: [number, number][] = [];
    for (let i = Math.floor(x0 / CH); i * CH < x1; i++) for (let j = Math.floor(z0 / CH); j * CH < z1; j++) if ((i * 2 + j) % EVERY === 0) chunks.push([i, j]);
    const [looked, found] = fights(plan, chunks);
    expect(looked).toBeGreaterThan(4000);
    expect(found).toEqual([]);
  });
});
