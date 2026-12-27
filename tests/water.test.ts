/** What stands and floats on the water, in many cities: enough of it, in its place, and always the same. */
import { describe, expect, test } from 'vitest';
import { AFLOAT, ARCH, BIRDS, FLAT, type ArchKey } from '../src/sim/archetypes';
import { FAIRWAY } from '../src/sim/plan/afloat';
import type { Item } from '../src/sim/plan/fill';
import { CH, WATER } from '../src/sim/terrain';
import { World } from '../src/sim/world';
import { waters } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? Array.from({ length: 12 }, (_, k) => k + 1);
/** Chunks on each side of the middle of a place. */
const REACH = 3;
/** What a phone shows of the water around a hole of about six metres. */
const VIEW = [24, 40] as const;

const reach = (i: Item): number => (Math.hypot(i.arch.w * i.sx, i.arch.d * i.sz) / 2) * 0.9;

describe('there is always something on the water', () => {
  test.each(SEEDS)('city %i', { timeout: 60_000 }, (seed) => {
    const { land, cutter } = new World(seed);
    const places = Object.entries(waters(seed)).filter(([k]) => k !== 'river');
    expect(places.length).toBeGreaterThan(1);
    const kinds = new Set<ArchKey>();
    for (const [kind, [x, z]] of places) {
      const cx = Math.floor(x / CH);
      const cz = Math.floor(z / CH);
      const all: Item[] = [];
      const empty: string[] = [];
      let open = 0;
      for (let i = -REACH; i <= REACH; i++) {
        for (let j = -REACH; j <= REACH; j++) {
          const t = cutter.cut(cx + i, cz + j);
          for (const k of t.floats) all.push(t.items[k]!);
          if (land.high(cx + i, cz + j) > WATER - 2) continue;
          open++;
          if (t.floats.length === 0) empty.push(`${cx + i}, ${cz + j}`);
        }
      }
      if (open === 0) continue;
      expect(empty, `${kind}: chunks of nothing but water`).toEqual([]);
      const out = all.filter((o) => land.ground(o.x, o.z) < WATER);
      const at = (a: number, b: number): boolean => land.ground(a, b) < WATER - 1.5;
      let views = 0;
      let dull = 0;
      const lim = REACH * CH - VIEW[1];
      for (let a = -lim; a <= lim; a += 13) {
        for (let b = -lim; b <= lim; b += 13) {
          const [w, d] = [VIEW[0] / 2, VIEW[1] / 2];
          if (![[-w, -d], [w, -d], [w, d], [-w, d], [0, 0]].every(([p, q]) => at(x + a + p!, z + b + q!))) continue;
          views++;
          if (!out.some((o) => Math.abs(o.x - x - a) < w && Math.abs(o.z - z - b) < d)) dull++;
        }
      }
      if (process.env['REPORT']) console.log(seed, kind, `${open} open chunks, ${(out.length / open).toFixed(1)} each, ${((100 * dull) / Math.max(1, views)).toFixed(1)} % of ${views} views empty`);
      if (views > 40) expect(dull / views, `${kind}: share of views without anything`).toBeLessThan(0.08);
      for (const o of all) kinds.add(o.arch.key);
    }
    // Plenty of different things, birds always among them.
    expect(kinds.size).toBeGreaterThan(6);
    expect([...BIRDS].some((b) => kinds.has(b))).toBe(true);
  });
});

test('everything on the water is in the water, and in nobody else\'s way', () => {
  const wrong: string[] = [];
  let n = 0;
  for (const seed of SEEDS.slice(0, 6)) {
    const { land, cutter } = new World(seed);
    for (const [kind, [x, z]] of Object.entries(waters(seed))) {
      const all: Item[] = [];
      for (let i = -REACH; i <= REACH; i++) for (let j = -REACH; j <= REACH; j++) for (const o of cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).items) if (AFLOAT.has(o.arch.key)) all.push(o);
      for (const o of all) {
        n++;
        const name = `${seed} ${kind}: ${o.arch.key} at ${o.x.toFixed(1)}, ${o.z.toFixed(1)}`;
        // Jetties begin on the bank.
        if (land.ground(o.x, o.z) > WATER - 0.2) wrong.push(`${name} is dry`);
        if (land.deck(o.x, o.z)) wrong.push(`${name} is below a bridge`);
        if (BIRDS.has(o.arch.key) || FLAT.has(o.arch.key)) continue;
        // Quays had their moorings before there were fairways, and no ship comes that close to them.
        if (kind === 'offing' && land.offshore(o.x, o.z) > 40 && o.arch.key !== 'buoy' && cutter.fairways.gap(o.x, o.z) < FAIRWAY) wrong.push(`${name} is in the way of ships`);
        for (const q of all) {
          if (q === o || BIRDS.has(q.arch.key) || FLAT.has(q.arch.key) || (q.arch === ARCH.jetty) !== (o.arch === ARCH.jetty)) continue;
          // Moored side by side they may be close.
          const d = Math.hypot(o.x - q.x, o.z - q.z);
          if (d < Math.min(o.arch.w * o.sx + q.arch.w * q.sx, reach(o) + reach(q)) / 2) wrong.push(`${name} is in a ${q.arch.key}`);
        }
      }
    }
  }
  expect(n).toBeGreaterThan(1500);
  expect(wrong).toEqual([]);
});

test('the water does not depend on where one came from', () => {
  for (const seed of [3, 8]) {
    const [x, z] = waters(seed).coast ?? waters(seed).lake!;
    const cx = Math.floor(x / CH);
    const cz = Math.floor(z / CH);
    const spots: [number, number][] = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) spots.push([cx + i, cz + j]);
    const list = (order: readonly [number, number][], first?: [number, number]): string[] => {
      const { cutter } = new World(seed);
      if (first) cutter.cut(...first);
      return order.map((s) => `${s}: ${cutter.cut(...s).items.map((o) => `${o.arch.key} ${o.x} ${o.z} ${o.yaw} ${o.y ?? 0} ${o.riders ?? 0} ${o.sx} ${o.tint}`).join('; ')}`).sort();
    };
    const there = list(spots);
    expect(list([...spots].reverse(), [cx - 60, cz + 40])).toEqual(there);
  }
});
