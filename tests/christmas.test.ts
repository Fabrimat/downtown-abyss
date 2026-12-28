/** Christmas comes on 10 December and goes after 6 January, and nothing else in the city notices. */
import { describe, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import { PERMITS, VISITS } from '../src/permits';
import { CHRISTMAS_ONLY, christmasOn, monthAndDay } from '../src/sim/calendar';
import type { ArchKey } from '../src/sim/archetypes';
import { parseFrozen, type Frozen } from '../src/sim/frozen';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import type { Item } from '../src/sim/plan/fill';
import { SNOWED, THAW, paved } from '../src/sim/plan/ground';
import { Land } from '../src/sim/plan/land';
import type { Block } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { away, centroid, inside } from '../src/sim/plan/shape';
import { dress } from '../src/sim/seasonal';
import { CH } from '../src/sim/terrain';

const ONLY: ReadonlySet<ArchKey> = new Set(CHRISTMAS_ONLY);
const SEED = 1;

const city = (christmas: boolean): { plan: Plan; cutter: Cutter } => {
  const plan = new Plan(SEED, christmas);
  return { plan, cutter: new Cutter(plan, new Land(plan)) };
};
const on = city(true);
const off = city(false);

/** The blocks of the villages that keep Christmas around one of them. */
const fair: Block[] = [];
for (let i = -1; i <= 3; i++) for (let j = 3; j <= 7; j++) for (const b of off.plan.face(i, j).net.blocks) if (b.festive) fair.push(b);
/** Chunks in and around it. */
const chunks: [number, number][] = [];
{
  const { x, z } = off.plan.macro.site(1, 5);
  for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) chunks.push([Math.floor(x / CH) + a, Math.floor(z / CH) + b]);
}

describe('the date', () => {
  test('the first and the last day belong to it', () => {
    const days: [number, number, boolean][] = [[12, 9, false], [12, 10, true], [12, 24, true], [12, 31, true], [1, 1, true], [1, 6, true], [1, 7, false], [1, 10, false], [2, 1, false], [6, 24, false], [11, 30, false]];
    for (const [month, day, there] of days) expect(christmasOn(month, day), `${day}.${month}.`).toBe(there);
  });

  test('can be asked for by hand', () => {
    expect(monthAndDay('12-24')).toEqual([12, 24]);
    expect(monthAndDay('2027-01-06')).toEqual([1, 6]);
    for (const wrong of ['', '24', '13-01', '12-32', '0-5', 'christmas']) expect(monthAndDay(wrong), wrong).toBeNull();
  });
});

describe('the village', () => {
  const name = (it: Item): string => `${it.arch.key} ${it.x.toFixed(2)} ${it.z.toFixed(2)} ${it.yaw.toFixed(2)} ${it.tint}`;
  /** Metres to the village: 0 inside, and the pavement in front of its houses belongs to it. */
  const near = (it: Item): boolean => fair.some((b) => inside(b.pts, it.x, it.z) || away([...b.pts, b.pts[0]!, b.pts[1]!], it.x, it.z) < 1.5);

  test('is there, and in the rest of the year it is one like all the others', () => {
    expect(fair.length).toBeGreaterThan(10);
    for (const b of fair) {
      expect(on.plan.areaOf(on.plan.at(...centroid(b.pts)).net.blocks.find((q) => q.id === b.id) ?? null)).toBe('yule');
      expect(off.plan.areaOf(b)).toBe('village');
    }
  });

  test('has one square with one great tree, in the same block all year', { timeout: 240_000 }, () => {
    let villages = 0;
    let large = 0;
    const bare: string[] = [];
    for (const seed of [1, 3, 5]) {
      const plans = [new Plan(seed, true), new Plan(seed)] as const;
      const [winter, rest] = plans.map((plan) => new Cutter(plan, new Land(plan))) as [Cutter, Cutter];
      const { macro } = plans[0];
      // Whole villages: all four faces that meet at their site are looked at.
      const sites = new Map<string, { b: Block; quiet: Block }[]>();
      for (let i = -3; i <= 3; i++) {
        for (let j = -3; j <= 3; j++) {
          const quiet = new Map(plans[1].face(i, j).net.blocks.map((b) => [b.id, b]));
          for (const b of plans[0].face(i, j).net.blocks) {
            if (!b.festive) continue;
            const [u, v] = macro.nearest(...centroid(b.pts));
            if (u < -2 || u > 3 || v < -2 || v > 3) continue;
            const key = `${u},${v}`;
            sites.set(key, [...(sites.get(key) ?? []), { b, quiet: quiet.get(b.id)! }]);
          }
        }
      }
      for (const [key, blocks] of sites) {
        const fairs = blocks.filter(({ b }) => winter.heart(b));
        const label = `city ${seed}, village ${key} with ${blocks.length} blocks`;
        expect(fairs.map(({ b }) => b.id), label).toEqual(blocks.filter(({ quiet }) => rest.heart(quiet)).map(({ b }) => b.id));
        villages++;
        if (fairs.length === 0) {
          bare.push(label);
          continue;
        }
        expect(fairs.length, label).toBe(1);
        const seen = new Set<string>();
        const count = { yuletree: 0, fountain: 0 };
        for (const { b } of blocks) {
          for (let k = 0; k < b.pts.length; k += 2) for (const [dx, dz] of [[0, 0], [CH / 2, 0], [-CH / 2, 0], [0, CH / 2], [0, -CH / 2]] as const) seen.add(`${Math.floor((b.pts[k]! + dx) / CH)},${Math.floor((b.pts[k + 1]! + dz) / CH)}`);
          const [x, z] = centroid(b.pts);
          seen.add(`${Math.floor(x / CH)},${Math.floor(z / CH)}`);
        }
        const own = (it: Item): boolean => blocks.some(({ b }) => inside(b.pts, it.x, it.z));
        for (const c of seen) {
          const [cx, cz] = c.split(',').map(Number) as [number, number];
          for (const it of winter.cut(cx, cz).items) {
            if (it.arch.key !== 'yuletree' || !own(it)) continue;
            count.yuletree++;
            if (it.sx > 1.1) large++;
          }
          for (const it of rest.cut(cx, cz).items) if (it.arch.key === 'fountain' && own(it)) count.fountain++;
        }
        expect(count, label).toEqual({ yuletree: 1, fountain: 1 });
      }
    }
    console.info(`${villages} villages keep Christmas, ${large} with a large square, no room in ${bare.join('; ') || 'none'}`);
    expect(villages).toBeGreaterThan(5);
    expect(large).toBeGreaterThan(villages / 2);
    expect(bare.length).toBeLessThan(villages / 4);
  });

  test('has a square in the same places, and nothing of Christmas is left', () => {
    let trees = 0;
    let fountains = 0;
    for (const [cx, cz] of chunks) {
      const a = on.cutter.cut(cx, cz);
      const b = off.cutter.cut(cx, cz);
      for (const it of a.items) if (it.arch.key === 'yuletree') trees++;
      for (const it of b.items) if (it.arch.key === 'fountain' && near(it)) fountains++;
      expect(b.items.filter((it) => ONLY.has(it.arch.key)).map(name)).toEqual([]);
      for (let q = 0; q < b.polys.length; q += 5 + b.polys[q]! * 2) expect(b.polys[q + 2]).toBeLessThan(SNOWED);
      for (const date of ['spring', 'summer', 'autumn', 'winter'] as const) expect(dress(b, off.cutter, date).filter((it) => ONLY.has(it.arch.key))).toEqual([]);
    }
    expect(trees).toBeGreaterThan(0);
    expect(fountains).toBe(trees);
  });

  test('lets its snow run out at the last hedge, and only there', () => {
    /** Pieces of ground where that snow thins out, with how much of it is gone at every corner. */
    const thawed = (cutter: Cutter, cx: number, cz: number): { x: number; z: number; gone: number }[][] => {
      const { drifts } = cutter.cut(cx, cz);
      const out: { x: number; z: number; gone: number }[][] = [];
      for (let q = 0; q < drifts.length; ) {
        const n = drifts[q]! % SNOWED;
        const [a, b, c] = [drifts[q + 1]!, drifts[q + 2]!, drifts[q + 3]!];
        if (drifts[q]! > THAW) out.push(Array.from({ length: n }, (_, k) => [drifts[q + 4 + k * 2]!, drifts[q + 5 + k * 2]!] as const).map(([x, z]) => ({ x: x + cx * CH, z: z + cz * CH, gone: a * x + b * z + c })));
        q += 4 + n * 2;
      }
      return out;
    };
    let bare = 0;
    for (const [cx, cz] of chunks) {
      expect(thawed(off.cutter, cx, cz)).toEqual([]);
      for (const piece of thawed(on.cutter, cx, cz)) {
        const [x, z] = [0, 1].map((k) => piece.reduce((s, p) => s + (k ? p.z : p.x), 0) / piece.length) as [number, number];
        expect(on.plan.at(x, z).net.blocks.some((b) => b.festive && inside(b.pts, x, z)), `${x.toFixed(0)},${z.toFixed(0)}`).toBe(true);
        for (const p of piece) {
          expect(p.gone).toBeGreaterThan(-0.01);
          expect(p.gone).toBeLessThan(1.01);
          if (p.gone > 0.99) bare++;
        }
      }
    }
    expect(bare).toBeGreaterThan(20);
  });

  test('changes nothing around it', () => {
    let same = 0;
    for (const [cx, cz] of chunks) {
      const a = on.cutter.cut(cx, cz).items.filter((it) => !near(it)).map(name);
      const b = off.cutter.cut(cx, cz).items.filter((it) => !near(it)).map(name);
      expect(b).toEqual(a);
      same += a.length;
    }
    expect(same).toBeGreaterThan(500);
  });

  test('has the same roads, stops and buses', () => {
    for (const [i, j] of [[1, 5], [1, 4], [0, 4], [0, 5]] as const) {
      const [f, g] = [on.plan.face(i, j), off.plan.face(i, j)];
      expect(g.net.lines.map((l) => [l.id, ...l.pts])).toEqual(f.net.lines.map((l) => [l.id, ...l.pts]));
      f.net.lines.forEach((l, k) => {
        if (paved(l)) expect(off.cutter.halts(g.net.lines[k]!)).toEqual(on.cutter.halts(l));
      });
    }
  });
});

describe('a run', () => {
  const [x, z] = centroid(fair[0]!.pts);
  const copy = (f: Frozen): Frozen => parseFrozen(JSON.parse(JSON.stringify(f)), WORLD)!;

  test.each([true, false])('stays as it began, whatever the date is when it goes on: %s', (christmas) => {
    const g = new Game({ seed: SEED, x, z, christmas });
    expect(g.plan.christmas).toBe(christmas);
    expect(g.district).toBe(christmas ? 'yule' : 'village');
    const kept = copy(g.freeze(WORLD));
    // Whoever goes on says what day it is now, and may have begun with the plan of a new run.
    const back = new Game({ seed: 5, from: kept, christmas: !christmas, plan: new Plan(SEED, !christmas) });
    expect(back.plan.christmas).toBe(christmas);
    expect(back.district).toBe(g.district);
    expect(back.freeze(WORLD)).toEqual(kept);
  });

  test('from before there were dates still has its Christmas', () => {
    const { christmas, ...old } = new Game({ seed: SEED, x, z, christmas: true }).freeze(WORLD);
    expect(christmas).toBe(true);
    expect(parseFrozen(old, WORLD)!.christmas).toBe(true);
    expect(parseFrozen({ ...old, christmas: 'yes' }, WORLD)).toBeNull();
    // And one from an older world is not taken up at all.
    expect(parseFrozen({ ...old, world: WORLD - 1 }, WORLD)).toBeNull();
  });

  test('without a word about it has none', () => {
    expect(new Game({ seed: SEED }).plan.christmas).toBe(false);
  });
});

test('nobody needs Christmas for a permit', () => {
  const { steps } = PERMITS.find((p) => p.id === 'areas')!;
  expect(steps.at(-1)).toBeLessThanOrEqual(VISITS.filter((a) => a !== 'yule').length);
});
