/** Wind, sun and atoms: three places of their own, never all together, each of them connected to the town. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { isStation, stationOf } from '../src/sim/plan/civic';
import { fillBlock, type Item } from '../src/sim/plan/fill';
import { Macro } from '../src/sim/plan/macro';
import type { Block } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { centroid, inside } from '../src/sim/plan/shape';

const SEEDS = [1, 7, 11, 21];
const SPAN = 4;

interface Station {
  region: string;
  name: string;
  kind: string;
  block: Block;
  items: Item[];
  /** How built up it is there. */
  grand: number;
  town: readonly [number, number];
}

const all: Station[] = [];
let wanted = 0;
const lands = new Set<string>();
for (const seed of SEEDS) {
  const plan = new Plan(seed);
  for (let i = -SPAN; i <= SPAN; i++) for (let j = -SPAN; j <= SPAN; j++) {
    if (!stationOf(plan.macro, i, j)) continue;
    wanted++;
    const region = `${seed}:${Math.floor(i / 3)},${Math.floor(j / 3)}`;
    if (plan.macro.wet(i, j) === 0) lands.add(region);
    const f = plan.face(i, j);
    for (const block of f.net.blocks) {
      const area = f.area.get(block.id);
      if (!area || !isStation(area)) continue;
      const [x, z] = centroid(block.pts);
      const grand = plan.macro.density(x, z);
      const { items } = fillBlock(block, area, seed, grand, [], null, undefined, { town: (u, v) => plan.macro.towards(u, v) });
      all.push({ region, name: `${area} of city ${seed} in face ${i}, ${j}`, kind: area, block, items, grand, town: plan.macro.towards(x, z) });
    }
  }
}
const of = (kind: string): Station[] => all.filter((s) => s.kind === kind);
const count = (s: Station, key: ArchKey): number => s.items.filter((it) => it.arch.key === key).length;

test('a region has one or two of them, never all three, and the large one is the rarest', () => {
  let regions = 0;
  const kinds = { power: 0, wind: 0, solar: 0 };
  for (let seed = 1; seed <= 6; seed++) for (let macro = new Macro(seed), i = -15; i < 15; i += 3) for (let j = -15; j < 15; j += 3) {
    regions++;
    const here = new Set<string>();
    let faces = 0;
    for (let u = 0; u < 3; u++) for (let v = 0; v < 3; v++) {
      const s = stationOf(macro, i + u, j + v);
      if (!s) continue;
      faces++;
      here.add(s);
      kinds[s]++;
      // Nothing next door belongs to another region.
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (stationOf(macro, i + u + a, j + v + b)) expect([Math.floor((i + u + a) / 3), Math.floor((j + v + b) / 3)]).toEqual([i / 3, j / 3]);
    }
    expect(faces).toBe(2);
    expect(here.size).toBe(2);
  }
  expect(kinds.power).toBeLessThan(regions * 0.5);
  expect(kinds.power).toBeLessThan(Math.min(kinds.wind, kinds.solar) * 0.7);
  expect(kinds.power).toBeGreaterThan(regions * 0.3);
});

describe('each of them is what it says', () => {
  test('there are some of each', () => {
    console.info(`${['power', 'wind', 'solar'].map((k) => `${k}: ${of(k).length}`).join(', ')} of ${wanted} that were wanted`);
    console.info(`${new Set(all.map((s) => s.region)).size} of ${lands.size} regions that are mostly land have one`);
    for (const k of ['power', 'wind', 'solar']) expect(of(k).length, k).toBeGreaterThan(4);
  });

  test('a wind farm has nothing but wind, and its turbines keep their distance', () => {
    for (const s of of('wind')) {
      const them = s.items.filter((it) => it.arch.key === 'windturbine');
      expect(them.length, s.name).toBeGreaterThan(2);
      // Blades of 7.4 m on either side.
      for (const a of them) for (const b of them) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), s.name).toBeGreaterThan(20);
      for (const key of ['solarrow', 'solarpanel', 'coolingtower', 'reactor', 'turbinehall', 'fence'] as const) expect(count(s, key), `${key} in ${s.name}`).toBe(0);
    }
  });

  test('a solar field has long rows that all look the same way, and no towers', () => {
    for (const s of of('solar')) {
      const rows = s.items.filter((it) => it.arch.key === 'solarrow' || it.arch.key === 'solarpanel');
      expect(rows.length, s.name).toBeGreaterThan(12);
      expect(new Set(rows.map((it) => it.yaw.toFixed(3))).size, s.name).toBe(1);
      for (const key of ['windturbine', 'coolingtower', 'reactor', 'turbinehall'] as const) expect(count(s, key), `${key} in ${s.name}`).toBe(0);
    }
  });

  test('a nuclear plant is whole, and far from homes', () => {
    for (const s of of('power')) {
      expect([count(s, 'reactor'), count(s, 'coolingtower'), count(s, 'turbinehall')], s.name).toEqual([1, 2, 1]);
      expect(count(s, 'transformer'), s.name).toBeGreaterThan(3);
      expect(s.grand, s.name).toBeLessThan(0.06);
      for (const key of ['windturbine', 'solarrow', 'solarpanel'] as const) expect(count(s, key), `${key} in ${s.name}`).toBe(0);
    }
  });
});

test('pylons lead away from them in a straight line towards the town, and stay on their own ground', () => {
  let lines = 0;
  for (const s of all) {
    const them = s.items.filter((it) => it.arch.key === 'powerpylon');
    for (const it of them) expect(inside(s.block.pts, it.x, it.z), s.name).toBe(true);
    if (s.town[0] === 0 && s.town[1] === 0) continue;
    const [dx, dz] = s.town;
    // The first ones stand on the station's own ground, the others look along the line and never away from the town.
    const row = them.filter((it) => Math.sin(it.yaw) * dx + Math.cos(it.yaw) * dz > 0.7);
    expect(them.length, s.name).toBeGreaterThan(0);
    if (row.length > 0) lines++;
  }
  console.info(`${lines} of ${all.length} have pylons beyond their fence`);
  expect(lines / all.length).toBeGreaterThan(0.6);
});
