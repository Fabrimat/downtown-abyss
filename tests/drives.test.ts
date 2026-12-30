/** Whatever vehicles use is connected to the road: a car park without a way in is a fault. */
import { expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { ISLE, SWING } from '../src/sim/plan/bays';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { CROSSING, FLARE, nearest, room, spot, type Drive } from '../src/sim/plan/drives';
import { Land } from '../src/sim/plan/land';
import { ROADS, type Block, type Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along, away, inside } from '../src/sim/plan/shape';
import { WALK, clearance } from '../src/sim/plan/streets';
import { boxAt } from '../src/sim/plan/waiting';
import { CH } from '../src/sim/terrain';

/** So many ways in or out each of them has. */
const NEEDS: Readonly<Record<string, readonly Drive['way'][]>> = { petrol: ['in', 'out'], supermarket: ['both'], retail: ['both'] };
/** Small car parks have one for both, and the bay of a coach one at each end. */
const SMALL: readonly (readonly Drive['way'][])[] = [['both'], ['in', 'out'], ['both', 'in', 'out']];
/** So many small car parks of each kind of quarter in each city. */
const FEW = 3;
const LARGE: Readonly<Record<string, ArchKey>> = { petrol: 'fuelroof', supermarket: 'supermarket', retail: 'mall' };

interface Yard {
  seed: number;
  block: Block;
  drives: Drive[];
  items: Item[];
  cutter: Cutter;
}

function yards(seed: number): Yard[] {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  /** Does it lead to a yard with spaces? The docks for lorries have a test of their own. */
  const parks = (d: Drive): boolean => (cutter.yard(d)?.stands[0]?.kind ?? 'dock') !== 'dock';
  const out: Yard[] = [];
  const lines = new Map<number, Line>();
  const blocks = new Set<Block>();
  const few = new Map<string, number>();
  for (const f of plan.around(-1000, -1000, 1000, 1000)) {
    for (const l of plan.lines(f)) lines.set(l.id, l);
    for (const b of f.net.blocks) {
      if (b.use && NEEDS[b.use]) blocks.add(b);
      // Schools, camp sites and others have ways in as well, but no yard with spaces. The shopping centre, the offices of the Department and the odd places are tested on their own.
      if (b.use || b.mall || b.office || b.odd || !b.ring.some((s) => cutter.drives(s.line).some((d) => d.block === b.id && parks(d)))) continue;
      const area = plan.areaOf(b);
      const n = few.get(area) ?? 0;
      few.set(area, n + 1);
      if (n < FEW) blocks.add(b);
    }
  }
  for (const block of blocks) {
    const near = new Map<string, Item[]>();
    const items: Item[] = [];
    const xs = block.pts.filter((_, k) => k % 2 === 0);
    const zs = block.pts.filter((_, k) => k % 2 === 1);
    for (let i = Math.floor((Math.min(...xs) - 12) / CH); i <= (Math.max(...xs) + 12) / CH; i++) {
      for (let j = Math.floor((Math.min(...zs) - 12) / CH); j <= (Math.max(...zs) + 12) / CH; j++) {
        const key = `${i} ${j}`;
        if (!near.has(key)) near.set(key, cutter.cut(i, j).items);
        items.push(...near.get(key)!);
      }
    }
    // Not every block that was chosen has the room in the end. Then nothing of it is there.
    if (block.use && !items.some((it) => (it.arch.key === LARGE[block.use!] || (block.use === 'retail' && it.arch.key === 'supermarket')) && inside(block.pts, it.x, it.z))) continue;
    const drives = block.ring.flatMap((s) => cutter.drives(s.line)).filter((d) => d.block === block.id && parks(d));
    out.push({ seed, block, drives: [...new Set(drives)], items, cutter });
  }
  return out;
}

const all = [1, 2, 3, 5, 7, 11, 23, 42].flatMap(yards);
const useOf = (y: Yard): string => y.block.use ?? 'car park';
const name = (y: Yard): string => `${useOf(y)} of city ${y.seed}, block ${y.block.id}`;

/** Metres between a place and the ground under a thing. */
function gap(it: Item, x: number, z: number): number {
  const [s, c] = [Math.sin(it.yaw), Math.cos(it.yaw)];
  const [dx, dz] = [x - it.x, z - it.z];
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - (it.arch.w * it.sx) / 2), Math.max(0, Math.abs(dx * s + dz * c) - (it.arch.d * it.sz) / 2));
}

test('every car park and every petrol station has its way in, from a road that others can reach', () => {
  const kinds = new Map<string, number>();
  for (const y of all) {
    kinds.set(useOf(y), (kinds.get(useOf(y)) ?? 0) + 1);
    const ways = y.drives.map((d) => d.way).sort();
    if (y.block.use) expect(ways, name(y)).toEqual([...NEEDS[y.block.use]!].sort());
    else expect(SMALL, name(y)).toContainEqual(ways);
    for (const { line } of y.drives) {
      expect(ROADS[line.kind], name(y)).toBe(true);
      // The road goes on into the net at one end at least.
      expect([line.a, line.b].some((n) => n.lines.filter((l) => ROADS[l.kind]).length > 1), name(y)).toBe(true);
    }
  }
  for (const use of [...Object.keys(NEEDS), 'car park']) expect(kinds.get(use) ?? 0, use).toBeGreaterThan(4);
});

test('a way in keeps clear of crossings and stops, and runs from the kerb into the yard', () => {
  for (const y of all) {
    for (const d of y.drives) {
      const { line, s, wide, side } = d;
      // Where cyclists wait in a box in front of the cars nobody turns in either.
      expect(s - wide / 2, name(y)).toBeGreaterThan(clearance(line, true) + boxAt(line, true) + CROSSING);
      expect(s + wide / 2, name(y)).toBeLessThan(line.length - clearance(line, false) - boxAt(line, false) - CROSSING);
      // Behind an island the cycle path swings to the side.
      for (const b of y.cutter.bays(line)) if (b.side === side && b.island) expect(Math.abs(b.s - s), name(y)).toBeGreaterThan(wide / 2 + ISLE + SWING);
      for (const h of y.cutter.halts(line)) if (h.side === side) expect(Math.abs(h.s - s), name(y)).toBeGreaterThan(wide / 2 + 6.2);
      const [ax, az, bx, bz] = d.to as [number, number, number, number];
      expect(Math.hypot(ax - bx, az - bz), name(y)).toBeCloseTo(wide, 1);
      // Both corners lie in the block, right behind the pavement, and on the same side as the drive.
      for (const [x, z, u] of [[ax, az, -wide / 2], [bx, bz, wide / 2]] as const) {
        expect(inside(y.block.pts, x, z), name(y)).toBe(true);
        expect(away(line.pts, x, z) - line.half - WALK, name(y)).toBeLessThan(3);
        const [px, pz] = spot(d, u, WALK);
        expect(Math.hypot(x - px, z - pz), name(y)).toBeLessThan(3.5);
      }
    }
  }
});

test('nothing stands in a way in or in the lane behind it', () => {
  const wrong: string[] = [];
  for (const y of all) {
    const still = y.items.filter((it) => it.arch.cat !== 'people' && it.arch.key !== 'fuelroof');
    for (const d of y.drives) {
      for (let v = 0; v <= WALK; v += 0.4) {
        for (let u = -d.wide / 2; u <= d.wide / 2; u += 0.5) {
          const [x, z] = spot(d, u, v);
          for (const it of still) if (gap(it, x, z) <= 0) wrong.push(`${name(y)}: ${it.arch.key} in the way in`);
        }
      }
      let length = 0;
      for (let k = 2; k < d.aisle.length; k += 2) length += Math.hypot(d.aisle[k]! - d.aisle[k - 2]!, d.aisle[k + 1]! - d.aisle[k - 1]!);
      expect(length, name(y)).toBeGreaterThan(5);
      for (let s = 0; s <= length; s += 0.5) {
        const [x, z] = along(d.aisle, s);
        for (const it of still) if (gap(it, x, z) < 1.2) wrong.push(`${name(y)}: ${it.arch.key} in the lane`);
      }
    }
  }
  expect([...new Set(wrong)]).toEqual([]);
});

/** Blocks with a factory or a farmhouse in the middle of a city and around it, and the ways into them. */
function plain(seed: number): { yard: Yard; kind: 'factory' | 'farm' }[] {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const out: { yard: Yard; kind: 'factory' | 'farm' }[] = [];
  for (const f of plan.around(-1500, -1500, 1500, 1500)) {
    plan.lines(f);
    for (const block of f.net.blocks) {
      const area = plan.areaOf(block);
      const kind = area === 'industrial' ? 'factory' : area === 'fields' || area === 'meadow' ? 'farm' : null;
      if (!kind || block.use) continue;
      const { items, drives } = cutter.fill(block, area);
      if (items.some((it) => it.arch.key === (kind === 'farm' ? 'house' : 'factory') || (kind === 'factory' && it.arch.key === 'warehouse'))) out.push({ yard: { seed, block, drives: [...drives], items: [...items], cutter }, kind });
    }
  }
  return out;
}

test('nearly every factory and every farm has its way in, and nothing stands in it', () => {
  const wrong: string[] = [];
  const count = { factory: [0, 0], farm: [0, 0] };
  /** Farms whose track leads past a house, and those of them with the large barn at its other side. */
  let tracks = 0;
  let barns = 0;
  for (const { yard: y, kind } of [1, 2, 3, 5, 7, 11].flatMap(plain)) {
    count[kind][0]!++;
    if (y.drives.length > 0) count[kind][1]!++;
    const still = y.items.filter((it) => it.arch.cat !== 'people' && it.arch.cat !== 'animals');
    if (kind === 'farm' && y.drives.length > 0) {
      tracks++;
      if (still.some((it) => it.arch.key === 'barn' && it.sx > 0.85)) barns++;
    }
    for (const d of y.drives) {
      const at = `${kind} of city ${y.seed}, block ${y.block.id}`;
      // The road knows about it, or nobody would paint it.
      expect(y.cutter.drives(d.line).some((q) => q.block === d.block && q.s === d.s), at).toBe(true);
      const [ax, az, bx, bz] = d.to as [number, number, number, number];
      expect(inside(y.block.pts, ax, az) && inside(y.block.pts, bx, bz), at).toBe(true);
      const length = Math.hypot(d.aisle[2]! - d.aisle[0]!, d.aisle[3]! - d.aisle[1]!);
      // It goes on behind the edge of the yard, on ground that is seen from above.
      const [px, pz] = along(d.aisle, length - 1);
      const pad = y.cutter.fill(y.block, y.cutter.plan.areaOf(y.block)).pads.find((q) => inside(q.pts, px, pz));
      expect(pad, at).toBeDefined();
      let twice = 0;
      for (let k = 0, p = pad!.pts; k < p.length; k += 2) twice += p[k]! * p[(k + 3) % p.length]! - p[(k + 2) % p.length]! * p[k + 1]!;
      expect(twice, at).toBeGreaterThan(0);
      for (let s = 0; s <= length; s += 0.5) {
        const [x, z] = along(d.aisle, s);
        for (const it of still) if (gap(it, x, z) < 1.2) wrong.push(`${at}: ${it.arch.key}`);
      }
    }
  }
  if (process.env['TELL']) console.log(JSON.stringify(count), wrong.slice(0, 20));
  expect([...new Set(wrong)]).toEqual([]);
  for (const [all, open] of [count.factory, count.farm] as [number, number][]) {
    expect(all).toBeGreaterThan(10);
    expect(open / all).toBeGreaterThan(0.85);
  }
  // The track does not take the place of the barn.
  expect(barns / tracks, `${barns} barns at ${tracks} tracks`).toBeGreaterThan(0.6);
});

test('every parked car gets out into the lane, forwards or backwards', () => {
  let cars = 0;
  const wrong: string[] = [];
  for (const y of all) {
    if (y.block.use === 'petrol') continue;
    const way = y.drives.find((d) => d.way === 'both');
    if (!way) continue;
    const { aisle } = way;
    const { stands } = y.cutter.yard(way)!;
    for (const it of y.items) {
      if ((it.arch.key !== 'car' && it.arch.key !== 'sedan') || !stands.some((s) => Math.hypot(s.x - it.x, s.z - it.z) < 0.5)) continue;
      cars++;
      const others = y.items.filter((o) => o !== it && o.arch.cat !== 'people' && Math.hypot(o.x - it.x, o.z - it.z) < 30);
      const out = [1, -1].some((f) => {
        for (let d = it.arch.d / 2; d < it.arch.d / 2 + 5; d += 0.25) {
          const [x, z] = [it.x + Math.sin(it.yaw) * d * f, it.z + Math.cos(it.yaw) * d * f];
          if (away(aisle, x, z) < 1) return true;
          if (others.some((o) => gap(o, x, z) < 0.8)) return false;
        }
        return false;
      });
      if (!out) wrong.push(`${name(y)}, car at ${it.x.toFixed(0)}, ${it.z.toFixed(0)}`);
    }
  }
  expect(wrong).toEqual([]);
  expect(cars).toBeGreaterThan(60);
});

test('supermarkets, retail parks and car parks have their board beside the way in, clear of it', () => {
  for (const y of all) {
    const d = y.drives.find((q) => q.way === 'both');
    if (!d) continue;
    const boards = y.items.filter((it) => it.arch.key === (y.block.use ? 'pylon' : 'parksign') && inside(y.block.pts, it.x, it.z) && Math.hypot(it.x - d.to[0]!, it.z - d.to[1]!) < 12);
    expect(boards.length, name(y)).toBe(1);
    const [x, z] = spot(d, 0, 1);
    const far = Math.hypot(boards[0]!.x - x, boards[0]!.z - z);
    expect(far, name(y)).toBeGreaterThan(d.wide / 2);
    expect(far, name(y)).toBeLessThan(9);
  }
});

test('a way in is still there after its road was forgotten and laid out again', () => {
  for (const y of all) {
    for (const d of y.drives) {
      const line = { ...d.line };
      const again = y.cutter.drives(line).find((q) => q.block === d.block && q.s === d.s);
      expect(again, name(y)).toEqual({ ...d, line });
      expect(again!.line).toBe(line);
    }
  }
});

test('the question for a free place', () => {
  const { line, side, s, wide } = all[0]!.drives[0]!;
  expect(room(line, side, s, wide)).toBe(true);
  expect(room(line, side, 2, wide)).toBe(false);
  expect(room(line, side, s, wide, [{ side, s: s + 3, half: 7.5 }])).toBe(false);
  // A stop on the other side is in nobody's way.
  expect(room(line, side, s, wide, [{ side: -side, s: s + 3, half: 7.5 }])).toBe(true);
  expect(room(line, side, s, wide, [], all[0]!.drives)).toBe(false);
  const first = nearest(line, side, 0, wide, line.length)!;
  expect(first).toBeGreaterThanOrEqual(clearance(line, true) + boxAt(line, true) + CROSSING + wide / 2 + FLARE);
  expect(first).toBeLessThan(clearance(line, true) + boxAt(line, true) + CROSSING + wide / 2 + FLARE + 1.01);
  expect(nearest(line, side, 0, wide, 1)).toBe(null);
});
