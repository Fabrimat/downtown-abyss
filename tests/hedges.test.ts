/** What grows and grazes on fields, meadows and parks keeps off railways, streets, paths and water. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Cutter } from '../src/sim/plan/chunk';
import type { Item } from '../src/sim/plan/fill';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { away } from '../src/sim/plan/shape';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? Array.from({ length: 20 }, (_, k) => k + 1);
const COUNTRY = new Set(['meadow', 'fields', 'park']);
const TRUNKS = new Set(['tree', 'bigtree', 'pine', 'poplar', 'appletree']);

/** Places all over the ground of something, close enough that no path slips between them. */
function footprint(it: Item): [number, number][] {
  // Of a tree only the trunk stands on the ground, its crown may hang over a way.
  const trunk = TRUNKS.has(it.arch.key);
  const w = trunk ? 0.6 : it.arch.w * it.sx;
  const d = trunk ? 0.6 : it.arch.d * it.sz;
  const [c, s] = [Math.cos(it.yaw), Math.sin(it.yaw)];
  const out: [number, number][] = [];
  const [n, m] = [Math.ceil(w / 0.3), Math.ceil(d / 0.3)];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const u = (i / n - 0.5) * w;
      const v = (j / m - 0.5) * d;
      out.push([it.x + u * c + v * s, it.z - u * s + v * c]);
    }
  }
  return out;
}

describe('fields, meadows and parks', () => {
  test('nothing of theirs stands on a track, a way or in water', () => {
    const wrong: string[] = [];
    const tally = new Map<string, number>();
    let seen = 0;
    for (const seed of SEEDS) {
      const plan = new Plan(seed, true);
      const land = new Land(plan);
      const cutter = new Cutter(plan, land);
      for (let cx = -18; cx < 18; cx += 2) {
        for (let cz = -18; cz < 18; cz += 2) {
          for (const it of cutter.cut(cx, cz).items) {
            const { cat, key } = it.arch;
            if (cat !== 'nature' && cat !== 'animals' && it.arch !== ARCH.fence) continue;
            // Whoever lives on the water may well be there.
            if (key === 'swan' || key === 'gull' || key === 'lilies') continue;
            if (!COUNTRY.has(cutter.areaAt(it.x, it.z) ?? '')) continue;
            seen++;
            const lines = cutter.lines(it.x, it.z);
            const ways = lines.flatMap((l) => cutter.drives(l));
            let on = '';
            for (const [x, z] of footprint(it)) {
              const l = lines.find((q) => away(q.pts, x, z) < q.half - 0.05);
              if (l) on = l.kind;
              else if (ways.some((d) => d.aisle.length > 2 && away(d.aisle, x, z) < d.wide / 2)) on = 'drive';
              else if (land.ground(x, z) < land.tide(x, z) - 0.05 && !land.deck(x, z)) on = 'water';
              if (on) break;
            }
            if (!on) continue;
            tally.set(`${key} on ${on}`, (tally.get(`${key} on ${on}`) ?? 0) + 1);
            wrong.push(`${seed}: ${key} on ${on} at ${it.x.toFixed(0)},${it.z.toFixed(0)}`);
          }
        }
      }
    }
    if (wrong.length) console.log(seen, Object.fromEntries(tally), wrong.filter((_, k) => k % Math.ceil(wrong.length / 30) === 0));
    expect(seen).toBeGreaterThan(1000);
    expect(wrong.length).toBe(0);
  }, 600_000);
});
