/**
 * Who drives and parks where. TABLE=<file> counts the vehicles of several cities, by area.
 */
import { appendFileSync } from 'node:fs';
import type { BufferAttribute } from 'three';
import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { en } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { KIT, buildModel } from '../src/render/geometry';
import { AFLOAT, ARCH, type ArchKey, type Archetype } from '../src/sim/archetypes';
import { GROWLS, KINDS, MIXES, PARKED, paint, parked, shareOf, topOf, weight, type Climate, type Kind } from '../src/sim/fleet';
import { Game } from '../src/sim/game';
import type { Area } from '../src/sim/plan/face';
import { CH } from '../src/sim/terrain';
import { World } from '../src/sim/world';

const TABLE = process.env['TABLE'];

const SPRING: Climate = { snow: 0, heat: 0, cold: 0, litter: 0 };
const SUMMER: Climate = { snow: 0, heat: 1, cold: 0, litter: 0 };
const AUTUMN: Climate = { snow: 0, heat: 0, cold: 0.2, litter: 1 };
const WINTER: Climate = { snow: 1, heat: 0, cold: 1, litter: 0 };
const AREAS = Object.keys(MIXES) as Area[];

/** What belongs to an area, and what would be a surprise there. */
const EXPECTED: Partial<Record<Area, { must: Kind[]; never: Kind[] }>> = {
  suburbs: { must: ['estate', 'suv', 'schoolbus', 'refuse'], never: ['tanker', 'tractor', 'transporter'] },
  oldtown: { must: ['mini', 'classic', 'coach', 'taxi'], never: ['tanker', 'transporter', 'tractor', 'tipper', 'truck'] },
  downtown: { must: ['taxi', 'electric', 'sports', 'coach'], never: ['tractor', 'tanker', 'transporter'] },
  park: { must: ['cabrio', 'estate'], never: ['tanker', 'transporter', 'tractor', 'truck'] },
  harbour: { must: ['truck', 'tanker', 'transporter'], never: ['tractor', 'schoolbus', 'sports'] },
  industrial: { must: ['truck', 'tipper', 'tanker', 'towtruck'], never: ['tractor', 'cabrio', 'coach', 'tourer'] },
  village: { must: ['tractor', 'pickup', 'schoolbus'], never: ['transporter', 'sports'] },
  fields: { must: ['tractor', 'pickup'], never: ['taxi', 'transporter', 'sports'] },
  forest: { must: ['suv', 'pickup'], never: ['taxi', 'transporter', 'sports'] },
  mountain: { must: ['suv', 'coach'], never: ['taxi', 'transporter', 'tanker', 'tractor'] },
  beach: { must: ['cabrio', 'tourer', 'motorhome', 'campervan'], never: ['truck', 'tanker', 'tipper', 'tractor'] },
  camping: { must: ['tourer', 'motorhome', 'campervan'], never: ['taxi', 'transporter', 'tanker'] },
};

describe('the mix', () => {
  test('every area has a few kinds, and none of them takes it over', () => {
    for (const area of AREAS) {
      const here = KINDS.filter((k) => weight(k, area, SPRING) > 0);
      expect(here.length, area).toBeGreaterThanOrEqual(6);
      for (const k of here) expect(shareOf(k, area, SPRING), `${k} in ${area}`).toBeLessThan(0.36);
      expect(KINDS.reduce((n, k) => n + shareOf(k, area, SPRING), 0)).toBeCloseTo(1, 6);
    }
  });

  test('what belongs somewhere is there, and what does not never comes', () => {
    for (const [area, { must, never }] of Object.entries(EXPECTED) as [Area, { must: Kind[]; never: Kind[] }][]) {
      for (const k of must) expect(weight(k, area, SPRING), `${k} in ${area}`).toBeGreaterThan(0);
      for (const c of [SPRING, SUMMER, AUTUMN, WINTER]) for (const k of never) expect(weight(k, area, c), `${k} in ${area}`).toBe(0);
    }
  });

  test('small and old cars are for the old town, large ones for the suburbs', () => {
    for (const k of ['mini', 'classic'] as const) expect(shareOf(k, 'oldtown', SPRING)).toBeGreaterThan(2 * shareOf(k, 'suburbs', SPRING));
    for (const k of ['suv', 'estate'] as const) expect(shareOf(k, 'suburbs', SPRING)).toBeGreaterThan(2 * shareOf(k, 'oldtown', SPRING));
  });

  test('the seasons', () => {
    for (const area of AREAS) {
      for (const c of [SPRING, SUMMER, AUTUMN]) expect(weight('plough', area, c)).toBe(0);
      expect(weight('plough', area, WINTER)).toBeGreaterThan(0);
      for (const c of [SPRING, AUTUMN, WINTER]) expect(weight('icevan', area, c)).toBe(0);
      expect(weight('schoolbus', area, SUMMER)).toBe(0);
      expect(weight('sweeper', area, WINTER)).toBe(0);
    }
    for (const area of ['park', 'beach'] as const) expect(shareOf('icevan', area, SUMMER)).toBeGreaterThan(0.05);
    for (const area of ['harbour', 'industrial'] as const) expect(weight('icevan', area, SUMMER)).toBe(0);
    expect(weight('cabrio', 'beach', SUMMER)).toBeGreaterThan(3 * weight('cabrio', 'beach', WINTER));
    expect(weight('sweeper', 'oldtown', AUTUMN)).toBeGreaterThan(2 * weight('sweeper', 'oldtown', SPRING));
    for (const k of ['motorhome', 'campervan'] as const) {
      expect(weight(k, 'camping', SUMMER)).toBeGreaterThan(1.5 * weight(k, 'camping', SPRING));
      expect(weight(k, 'camping', WINTER)).toBeLessThan(0.2 * weight(k, 'camping', SPRING));
    }
  });

  test('homes on wheels are never more than the caravans of an area', () => {
    for (const area of AREAS) expect(weight('motorhome', area, SPRING) + weight('campervan', area, SPRING), area).toBeLessThanOrEqual(weight('tourer', area, SPRING) + 1e-9);
  });

  test('every kind is seen somewhere, and heavy ones are slower', () => {
    const still = new Set(Object.values(PARKED).flatMap((m) => Object.keys(m)));
    for (const k of KINDS) {
      const seen = AREAS.some((a) => [SPRING, SUMMER, WINTER].some((c) => weight(k, a, c) > 0));
      expect(seen || still.has(k), k).toBe(true);
    }
    for (const k of ['coach', 'mover', 'tipper', 'tanker', 'transporter', 'refuse', 'plough', 'sweeper', 'truck'] as const) expect(topOf(k), k).toBeLessThan(topOf('car'));
    // A scooter is slow as well, but it does not sound like a lorry.
    expect(GROWLS.has('truck') && !GROWLS.has('scooter')).toBe(true);
  });

  test('the same numbers park the same cars', () => {
    const row = (): [Kind, number][] => {
      const rng = new Rng(7);
      return Array.from({ length: 40 }, () => parked(rng, 'drive'));
    };
    expect(row()).toEqual(row());
    expect(new Set(row().map(String)).size).toBeGreaterThan(15);
  });
});

/** Everything on wheels that fleet.ts knows, and what charges it. */
const MODELS: readonly ArchKey[] = [...KINDS, 'charger'];
const LARGE: ReadonlySet<ArchKey> = new Set<ArchKey>(['coach', 'minibus', 'schoolbus', 'mover', 'tipper', 'tanker', 'transporter', 'refuse', 'sweeper', 'plough', 'towtruck', 'tourer', 'motorhome', 'campervan', 'icevan']);
/** Models that are older than this file or from cycles.ts, and were made to other measures. */
const BEFORE: ReadonlySet<ArchKey> = new Set<ArchKey>(['taxi', 'van', 'foodtruck', 'bus', 'truck', 'tractor', 'scooter', 'delivery', 'motorbike', 'cruiser']);

interface Shape {
  /** Corners of the plain model, without any kit. */
  low: number[];
  high: number[];
  triangles: number;
  /** Triangles of each kit. */
  kits: Map<number, number>;
  /** Corners that glow, in front of the middle and behind it. */
  front: number;
  back: number;
}

function shape(key: ArchKey): Shape {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const fx = geometry.getAttribute('aFx') as BufferAttribute;
  // What lies on it in winter is drawn with it, but does not belong to it.
  const { cold } = geometry.userData as { cold: number };
  const s: Shape = { low: [9, 9, 9], high: [-9, -9, -9], triangles: 0, kits: new Map(), front: 0, back: 0 };
  for (let i = cold; i < pos.count; i++) {
    const kit = Math.floor((fx.getY(i) + 0.5) / KIT);
    if (kit > 0) {
      s.kits.set(kit, (s.kits.get(kit) ?? 0) + 1 / 3);
      continue;
    }
    const at = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    for (let k = 0; k < 3; k++) {
      s.low[k] = Math.min(s.low[k]!, at[k]!);
      s.high[k] = Math.max(s.high[k]!, at[k]!);
    }
    s.triangles += 1 / 3;
    if (fx.getY(i) > 0.5) s[at[2]! > 0 ? 'front' : 'back']++;
  }
  return s;
}

describe('the models', () => {
  const shapes = new Map(MODELS.map((k) => [k, shape(k)]));

  test('every kind has a name in both languages', () => {
    for (const k of MODELS) {
      expect(en.thing[k], k).toBeTruthy();
      expect(italian.thing[k], k).toBeTruthy();
    }
  });

  test('each fills its row and stands on the ground', () => {
    const wrong: string[] = [];
    for (const [key, { low, high }] of shapes) {
      if (BEFORE.has(key)) continue;
      const { w, h, d } = ARCH[key];
      const off = [high[0]! - low[0]! - w, high[1]! - h, high[2]! - low[2]! - d];
      // Wheels have flat sides, so the lowest of them is a little above the ground.
      if (low[1]! < 0 || low[1]! > 0.08 || off.some((o) => Math.abs(o) > 0.08)) wrong.push(`${key}: ground ${low[1]!.toFixed(2)}, off by ${off.map((o) => o.toFixed(2)).join(' ')}`);
    }
    expect(wrong).toEqual([]);
  });

  test('light enough for a phone', () => {
    const all = (s: Shape): number => s.triangles + [...s.kits.values()].reduce((a, b) => a + b, 0);
    if (TABLE) appendFileSync(TABLE, `Triangles, and with all kits: ${[...shapes].map(([k, s]) => `${k} ${Math.round(s.triangles)}/${Math.round(all(s))}`).join(', ')}\n`);
    // With some room for undersides.
    const heavy = [...shapes].filter(([k, s]) => !BEFORE.has(k) && s.triangles > (LARGE.has(k) ? 390 : 260)).map(([k, s]) => `${k} ${Math.round(s.triangles)}`);
    expect(heavy).toEqual([]);
    // Every vehicle carries all its kits, folded up when they are not shown. That costs corners, but no pixels.
    expect([...shapes].filter(([, s]) => all(s) > 640).map(([k, s]) => `${k} ${Math.round(all(s))}`)).toEqual([]);
  });

  test('lamps in front and behind', () => {
    for (const [key, s] of shapes) {
      if (BEFORE.has(key) || key === 'charger') continue;
      expect(s.front, key).toBeGreaterThan(0);
      expect(s.back, key).toBeGreaterThan(0);
    }
  });

  test('a colour only carries kits that the model has, and each of them is worn', () => {
    const rng = new Rng(3);
    for (const key of KINDS) {
      const seen = new Set<number>();
      for (let n = 0; n < 400; n++) seen.add(paint(rng, key) & 7);
      seen.delete(0);
      expect([...seen].sort(), key).toEqual([...shapes.get(key)!.kits.keys()].sort());
    }
  });
});

type Count = Map<string, Map<string, number>>;

const onWheels = (a: Archetype): boolean => (a.cat === 'vehicles' && !AFLOAT.has(a.key) && a.key !== 'cradle') || a.key === 'charger';

function add(to: Count, area: string, key: ArchKey): void {
  let row = to.get(area);
  if (!row) to.set(area, (row = new Map()));
  row.set(key, (row.get(key) ?? 0) + 1);
}

function show(title: string, from: Count, note: (area: string, all: number) => string): void {
  const lines = [...from].sort().map(([area, row]) => {
    const all = [...row.values()].reduce((a, b) => a + b, 0);
    return `${area} (${note(area, all)}): ${[...row].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${((n / all) * 100).toFixed(n / all < 0.02 ? 1 : 0)}`).join(', ')}`;
  });
  appendFileSync(TABLE!, `${title}, in percent\n${lines.join('\n')}\n`);
}

test.runIf(TABLE)('the table', { timeout: 400_000 }, () => {
  const driving: Count = new Map();
  const still: Count = new Map();
  const chunks = new Map<string, number>();
  for (const seed of [1, 2, 3, 5]) {
    const { cutter } = new World(seed);
    for (let i = -24; i <= 24; i += 2) {
      for (let j = -24; j <= 24; j += 2) {
        const { area, items } = cutter.cut(i, j);
        chunks.set(area, (chunks.get(area) ?? 0) + 1);
        for (const it of items) if (onWheels(it.arch)) add(still, area, it.arch.key);
      }
    }
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const game = new Game({ seed, x: i * 8 * CH, z: j * 8 * CH });
        game.prepare();
        for (const c of game.traffic.cars) if (c.active) add(driving, game.world.cutter.areaAt(c.obj.x, c.obj.z) ?? 'elsewhere', c.obj.arch.key);
      }
    }
  }
  show('Driving', driving, (_, all) => `${all} seen`);
  show('Parked', still, (area, all) => `${(all / chunks.get(area)!).toFixed(2)} in each of ${chunks.get(area)} chunks`);
  expect(driving.size).toBeGreaterThan(5);
});
