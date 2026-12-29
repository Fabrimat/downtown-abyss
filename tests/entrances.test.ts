/** Public places and camp sites are connected to the road, like the car parks in drives.test.ts. */
import { expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { CROSSING, spot, walkOf, type Drive } from '../src/sim/plan/drives';
import { TRACK_WIDE } from '../src/sim/plan/farm';
import { Land } from '../src/sim/plan/land';
import { ROADS, type Block } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along, away, inside } from '../src/sim/plan/shape';
import { clearance } from '../src/sim/plan/streets';
import { CH } from '../src/sim/terrain';

/** What each of them is known by, and its ways in and out. */
const PLACES: Readonly<Record<string, readonly [heart: ArchKey, ways: readonly Drive['way'][]]>> = {
  power: ['reactor', ['both']],
  wind: ['windturbine', ['both']],
  solar: ['solarrow', ['both']],
  landfill: ['compactor', ['both']],
  site: ['towercrane', ['both']],
  hospital: ['hospital', ['in', 'out']],
  precinct: ['policestation', ['both']],
  firestation: ['firehouse', ['both']],
  prison: ['prisongate', ['both']],
  school: ['school', ['in', 'out']],
  sports: ['scoreboard', ['both']],
  cemetery: ['crypt', ['both']],
  airfield: ['controltower', ['both']],
  camping: ['campbar', ['both']],
};
/** Vehicles go through or under these. */
const OPEN: ReadonlySet<ArchKey> = new Set<ArchKey>(['prisongate', 'campbar', 'fuelroof', 'garland']);

interface Yard {
  name: string;
  area: string;
  block: Block;
  drives: Drive[];
  items: Item[];
  cutter: Cutter;
}

let planned = 0;

function yards(seed: number): Yard[] {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const out: Yard[] = [];
  for (const f of plan.around(-1700, -1700, 1700, 1700)) {
    for (const block of f.net.blocks) {
      const area = f.area.get(block.id) ?? '';
      const place = PLACES[area];
      if (!place) continue;
      planned++;
      const items: Item[] = [];
      const xs = block.pts.filter((_, k) => k % 2 === 0);
      const zs = block.pts.filter((_, k) => k % 2 === 1);
      for (let i = Math.floor((Math.min(...xs) - 12) / CH); i <= (Math.max(...xs) + 12) / CH; i++) {
        for (let j = Math.floor((Math.min(...zs) - 12) / CH); j <= (Math.max(...zs) + 12) / CH; j++) items.push(...cutter.cut(i, j).items);
      }
      // Not every block that was chosen has the room in the end. Then nothing of it is there.
      if (!items.some((it) => it.arch.key === place[0] && inside(block.pts, it.x, it.z))) continue;
      // What is left of the block may be a meadow, and a farmhouse there has a track of its own.
      const drives = [...new Set(block.ring.flatMap((s) => cutter.drives(s.line)))].filter((d) => d.block === block.id && d.wide !== TRACK_WIDE);
      out.push({ name: `${area} of city ${seed}, block ${block.id}`, area, block, drives, items: items.filter((it) => it.arch.cat !== 'people' && !OPEN.has(it.arch.key)), cutter });
    }
  }
  return out;
}

// There is one power station for a region, and three kinds of them, so it takes a few cities to see each more than once.
const all = [1, 2, 3, 5, 7, 11, 21, 31].flatMap(yards);

/** Metres between a place and the ground under a thing. */
function gap(it: Item, x: number, z: number): number {
  const [s, c] = [Math.sin(it.yaw), Math.cos(it.yaw)];
  const [dx, dz] = [x - it.x, z - it.z];
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - (it.arch.w * it.sx) / 2), Math.max(0, Math.abs(dx * s + dz * c) - (it.arch.d * it.sz) / 2));
}

test('every public place and every camp site opens onto a road that others can reach', () => {
  const kinds = new Map<string, number>();
  for (const y of all) {
    kinds.set(y.area, (kinds.get(y.area) ?? 0) + 1);
    expect(y.drives.map((d) => d.way).sort(), y.name).toEqual([...PLACES[y.area]![1]].sort());
    for (const { line } of y.drives) {
      expect(ROADS[line.kind], y.name).toBe(true);
      expect([line.a, line.b].some((n) => n.lines.filter((l) => ROADS[l.kind]).length > 1), y.name).toBe(true);
    }
  }
  for (const area of Object.keys(PLACES)) expect(kinds.get(area) ?? 0, area).toBeGreaterThan(1);
  // The plan asks for the way in before it picks a block, so hardly any is given up afterwards.
  expect(all.length / planned).toBeGreaterThan(0.85);
});

test('the ways keep clear of crossings and stops, and end at the yard without a gap', () => {
  for (const y of all) {
    for (const d of y.drives) {
      const { line, s, wide, side } = d;
      expect(s - wide / 2, y.name).toBeGreaterThan(clearance(line, true) + CROSSING);
      expect(s + wide / 2, y.name).toBeLessThan(line.length - clearance(line, false) - CROSSING);
      for (const h of [...y.cutter.halts(line), ...y.cutter.tramStops(line)]) if (h.side === side) expect(Math.abs(h.s - s), y.name).toBeGreaterThan(wide / 2 + 6.2);
      const [ax, az, bx, bz] = d.to as [number, number, number, number];
      expect(Math.hypot(ax - bx, az - bz), y.name).toBeCloseTo(wide, 1);
      for (const [x, z, u] of [[ax, az, -wide / 2], [bx, bz, wide / 2]] as const) {
        expect(inside(y.block.pts, x, z), y.name).toBe(true);
        const [px, pz] = spot(d, u, walkOf(line));
        // Where the road bends away from the yard it is a few metres longer.
        expect(Math.hypot(x - px, z - pz), y.name).toBeLessThan(6.5);
      }
    }
  }
});

test('nothing stands in the way in or in the lane behind it', () => {
  const wrong = new Set<string>();
  for (const y of all) {
    for (const d of y.drives) {
      // The street itself: only what is fixed there, the cars at the kerb come and go.
      for (let v = 0; v <= walkOf(d.line); v += 0.4) for (let u = -d.wide / 2; u <= d.wide / 2; u += 0.5) {
        const [x, z] = spot(d, u, v);
        for (const it of y.items) if (gap(it, x, z) <= 0) wrong.add(`${y.name}: ${it.arch.key} in the way in`);
      }
      let length = 0;
      for (let k = 2; k < d.aisle.length; k += 2) length += Math.hypot(d.aisle[k]! - d.aisle[k - 2]!, d.aisle[k + 1]! - d.aisle[k - 1]!);
      expect(length, y.name).toBeGreaterThan(5);
      for (let s = 0; s <= length; s += 0.5) {
        const [x, z] = along(d.aisle, s);
        for (const it of y.items) if (away(d.aisle, it.x, it.z) < 14 && gap(it, x, z) < 1.2) wrong.add(`${y.name}: ${it.arch.key} in the lane, ${s} m behind the pavement`);
      }
    }
  }
  expect([...wrong]).toEqual([]);
});
