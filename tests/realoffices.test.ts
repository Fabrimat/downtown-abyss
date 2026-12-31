/** The offices of the Department in the real cities: all four are there, nothing that matters gives way, and a run can end. */
import { describe, expect, test } from 'vitest';
import { realCityOf } from '../src/cities/names';
import { OFFICES } from '../src/cities/offices';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Box, depth } from '../src/sim/boxes';
import type { DepartmentEvent } from '../src/sim/department';
import { Game, NO_HOOKS } from '../src/sim/game';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { room } from '../src/sim/plan/drives';
import type { Block } from '../src/sim/plan/net';
import { BRANCHES, KEYS, PARTS, sizeOf, type Office } from '../src/sim/plan/offices';
import { RealPlan, type CityMap } from '../src/sim/plan/real';
import { EASE, wanted } from '../src/sim/plan/realoffices';
import { away, inside, type Pts } from '../src/sim/plan/shape';
import { localOf, siteOf } from '../src/sim/plan/site';
import { CH, STEEPEST } from '../src/sim/terrain';
import { everything, gent, messina, parts } from './cities';
import { massFor } from './places';

const SEED = 7;
const MAPS: Record<string, CityMap> = { messina, gent };
/** These cities have none yet. */
const LATER = ['gent'];

const plan = new RealPlan(messina, SEED, false, parts());
const land = plan.land();
const cutter = new Cutter(plan, land);
const blocks: Block[] = everything(plan).net.blocks;
const all = blocks.flatMap((b) => (b.office ? [{ b, q: b.office }] : []));
const name = (q: Office): string => `${q.branch ?? 'headquarters'} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

type Placed = Item & { a: number; b: number };

/** Everything around an office, with its place in the frame of it. */
function things(q: Office): Placed[] {
  const { half, deep } = sizeOf(q);
  const seen = new Set<string>();
  const out: Placed[] = [];
  for (let a = -half - 4; a <= half + 4; a += 9) {
    for (let b = -q.verge - 4; b <= deep + 4; b += 9) {
      const [x, z] = siteOf(q, a, b);
      const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
      if (seen.has(`${cx},${cz}`)) continue;
      seen.add(`${cx},${cz}`);
      for (const it of cutter.cut(cx, cz).items) {
        const [u, v] = localOf(q, it.x, it.z);
        out.push({ ...it, a: u, b: v });
      }
    }
  }
  return out;
}

/** The corners, sides and middle of an office. */
function* spots(q: Office, by = 0): Generator<[x: number, z: number]> {
  const { half, deep } = sizeOf(q);
  for (let k = -6; k <= 6; k++) for (let n = 0; n <= 10; n++) yield siteOf(q, (k / 6) * (half + by), -by + (n / 10) * (deep + 2 * by));
}

describe('the offices in real cities', () => {
  test('every city has all four, or is on the list of those that wait', () => {
    for (const [city, map] of Object.entries(MAPS)) {
      expect(realCityOf(city)).toBe(city);
      const own = new RealPlan(map, SEED);
      const four = LATER.includes(city) ? [] : [...BRANCHES, 'bureau'].sort();
      expect((OFFICES[city] ?? []).map((q) => q.branch ?? 'bureau').sort(), city).toEqual(four);
      // Known before any sheet of the map has arrived.
      expect(own.postings.any, city).toBe(four.length > 0);
      expect(own.postings.offices).toHaveLength(four.length);
      expect(own.postings.work(0, () => 0)).toBe(true);
    }
  });

  test('each of them stands in a block, where the map says', () => {
    expect(all.map(({ q }) => q.branch ?? 'bureau').sort()).toEqual([...BRANCHES, 'bureau'].sort());
    for (const { b, q } of all) {
      expect(plan.postings.offices.some((p) => p.branch === q.branch && p.x === q.x && p.z === q.z), name(q)).toBe(true);
      expect(plan.around(q.x, q.z, q.x, q.z).some((f) => f.net.blocks.includes(b)), name(q)).toBe(true);
      expect(cutter.areaAt(...siteOf(q, 0, 5)), name(q)).toBe(q.branch ? 'branch' : 'bureau');
    }
  });

  test('on dry and level ground, clear of the roads, and where the hole can get to it', () => {
    for (const { b, q } of all) {
      const heights = [...spots(q)].map(([x, z]) => {
        expect(inside(b.pts, x, z), name(q)).toBe(true);
        for (const { line } of b.ring) expect(away(line.pts, x, z), name(q)).toBeGreaterThan(line.half + 2.6);
        return land.ground(x, z);
      });
      expect(Math.min(...heights), name(q)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...heights) - Math.min(...heights), name(q)).toBeLessThan(0.06);
      const of = q.branch ? [[KEYS[q.branch], ...PARTS.branch] as const] : PARTS.bureau;
      for (const [key, u, v] of of) expect(plan.fence.within(...siteOf(q, u, v), ARCH[key].need), `${name(q)}: ${key}`).toBe(true);
    }
  });

  test('nowhere around them is there a wall, or a step higher than a person', () => {
    for (const { q } of all) {
      const { half, deep } = sizeOf(q);
      for (let a = -half - EASE - 4; a <= half + EASE + 4; a += 2) {
        for (let b = -EASE - 4; b <= deep + EASE + 4; b += 2) {
          const [x, z] = siteOf(q, a, b);
          expect(land.steepness(x, z), `${name(q)}: ${a},${b}`).toBeLessThan(STEEPEST);
          const [u, v] = siteOf(q, a + 2, b);
          // Beside the motor pool the city's own ground has a bank, which a hole goes up and down.
          expect(Math.abs(land.ground(x, z) - land.ground(u, v)), `${name(q)}: ${a},${b}`).toBeLessThan(1);
        }
      }
    }
  });

  test('a way in from a road, with nothing on it', () => {
    const box = new Box();
    for (const { q } of all) {
      const { half, way } = sizeOf(q);
      expect(q.line.foot ?? false, name(q)).toBe(false);
      expect(q.verge, name(q)).toBeLessThan(35);
      expect(room(q.line, q.side, q.s, way), name(q)).toBe(true);
      expect(cutter.drives(q.line).filter((d) => d.block === q.id && d.s === q.s).length, name(q)).toBe(1);
      const list = things(q).filter((it) => it.arch.cat !== 'people' && !it.y);
      const free = (a0: number, a1: number, b0: number, b1: number): void => {
        const [x, z] = siteOf(q, (a0 + a1) / 2, (b0 + b1) / 2);
        const lane = Object.assign(new Box(), { x, z, fx: -q.dz, fz: q.dx, hw: (a1 - a0) / 2, hd: (b1 - b0) / 2 });
        for (const it of list) {
          Object.assign(box, { x: it.x, z: it.z, fx: Math.sin(it.yaw), fz: Math.cos(it.yaw), hw: (it.arch.w * it.sx) / 2, hd: (it.arch.d * it.sz) / 2 });
          expect(depth(lane, box), `${name(q)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBeLessThan(0.02);
        }
      };
      free(-way / 2 + 0.2, way / 2 - 0.2, -q.verge, 7.4);
      free(-half + 2.6, half - 2.6, 4.4, 10.4);
    }
  });

  test('they are complete, and no house of the city stands on their ground', () => {
    for (const { b, q } of all) {
      const list = things(q);
      const of = q.branch ? [[KEYS[q.branch], ...PARTS.branch] as const] : PARTS.bureau;
      for (const [key, u, v] of of as readonly (readonly [ArchKey, number, number])[]) expect(list.filter((it) => it.arch.key === key && Math.hypot(it.a - u, it.b - v) < 0.1).length, `${name(q)}: ${key}`).toBe(1);
      expect(list.filter((it) => it.arch.cat === 'vehicles' || it.arch.key === 'mixer').length, name(q)).toBeGreaterThan(1);
      const { houses } = b.given!;
      for (let k = 0; k < houses.length; k += 7) expect(wanted(q, houses[k]!, houses[k + 1]!, 0), name(q)).toBe(false);
      for (const [key, x, z] of messina.landmarks) expect(wanted(q, x, z, 20), `${name(q)}: ${key}`).toBe(false);
    }
  });

  test('hardly any house of the city gives way', () => {
    let gone = 0;
    for (const { b, q } of all) {
      const own = sheetOf(b);
      gone += (own - b.given!.houses.length) / 7;
      expect((own - b.given!.houses.length) / 7, name(q)).toBeLessThanOrEqual(1);
    }
    expect(gone).toBeLessThanOrEqual(1);
  });

  test('the clinic beside the heliport and the way in to it stay as they are', () => {
    const { q } = all.find((f) => f.q.branch === 'heliport')!;
    /** The road from Viale Principe Umberto past the clinic, as it is in the source. */
    const road: Pts = [-465, -357, -485, -372, -488, -387, -484, -398, -492, -428, -490, -436, -486, -443, -483, -462];
    for (const [x, z] of spots(q)) expect(away(road, x, z), name(q)).toBeGreaterThan(3);
    for (const it of things(q)) if (away(road, it.x, it.z) < 2 && it.arch.cat !== 'people') expect(it.arch.key, `${it.x.toFixed(0)},${it.z.toFixed(0)}`).not.toMatch(/fence|hall|hangar|silo|guardhut|chopper/);
  });

  test('the ending can be reached', { timeout: 240_000 }, () => {
    const places = new Map(all.map(({ q }) => [q.branch, q]));
    const said: DepartmentEvent[] = [];
    let asked = 0;
    const mass = massFor(2);
    const start = siteOf(places.get(BRANCHES[0])!, 0, -4);
    const game = new Game({ seed: SEED, plan, x: start[0], z: start[1], mass, hooks: { ...NO_HOOKS, department: (e) => void said.push(e), verdict: () => void asked++ } });
    game.range = 120;
    game.prepare();
    const wait = (q: Office, seconds: number): void => {
      const [x, z] = siteOf(q, 0, -4);
      for (let t = 0; t < seconds; t += 1 / 30) {
        game.mass = mass;
        game.hunger = 90;
        game.attention = Math.min(game.attention, 1);
        Object.assign(game.hole, { x, z, vx: 0, vz: 0 });
        game.update(1 / 30, 0, 0);
        if (game.choice) game.choose(game.choice[0]!);
      }
    };
    const take = (q: Office, key: ArchKey, a: number, b: number): void => {
      const [x, z] = siteOf(q, a, b);
      const o = game.world.chunkAt(x, z)?.objs.find((p) => p?.arch.key === key && Math.hypot(p.x - x, p.z - z) < 0.1);
      expect(o, `${name(q)}: ${key}`).toBeTruthy();
      game.world.destroy(o!);
    };
    for (const branch of BRANCHES) {
      const q = places.get(branch)!;
      wait(q, 1.5);
      take(q, KEYS[branch], ...PARTS.branch);
      wait(q, 0.5);
      expect(game.department.without(branch), branch).toBe(true);
    }
    const home = places.get(null)!;
    wait(home, 1.5);
    for (const [key, a, b] of PARTS.bureau) {
      take(home, key, a, b);
      wait(home, 0.5);
    }
    expect(game.department.closed).toBe(true);
    expect(said.filter((e) => e === 'closed')).toHaveLength(1);
    for (let k = 0; k < 40 && !asked; k++) wait(home, 1);
    expect(asked).toBe(1);
  });
});

/** Numbers about the houses of a block in the file, seven for each. */
function sheetOf(b: Block): number {
  const [x, z] = siteOf(b.office!, 0, sizeOf(b.office!).deep / 2);
  for (const { sheet, tiles } of parts().held.values()) {
    for (const { bounds: [w, n, e, s], blocks: own } of tiles) {
      if (x < w || x > e || z < n || z > s) continue;
      for (const k of own) {
        const q = sheet.blocks[k]!;
        const pts = q.ring.flatMap((r): number[] => {
          const [, p, t, , ...between] = sheet.lines[Math.abs(r) - 1]!;
          const at = (i: number): number[] => [sheet.nodes[i * 2]!, sheet.nodes[i * 2 + 1]!];
          const way = [...at(p), ...between, ...at(t)];
          const ahead = r > 0 ? way : Array.from({ length: way.length / 2 }, (_, i) => way.slice(way.length - 2 - i * 2, way.length - i * 2)).flat();
          return ahead.slice(0, -2);
        });
        if (inside(pts, x, z)) return q.houses?.length ?? 0;
      }
    }
  }
  throw new Error('no block');
}
