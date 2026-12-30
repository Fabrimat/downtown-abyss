/** Public buildings and villages with a character: every kind exists, stands complete, and leaves alone what is not its own. */
import { describe, expect, test } from 'vitest';
import { ARCHETYPES, type ArchKey } from '../src/sim/archetypes';
import { Cutter } from '../src/sim/plan/chunk';
import { CIVIC, type Civic } from '../src/sim/plan/civic';
import { Land } from '../src/sim/plan/land';
import { CH } from '../src/sim/terrain';
import type { Area } from '../src/sim/plan/face';
import { fillBlock, type Item } from '../src/sim/plan/fill';
import type { Block } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { away, centroid, inside } from '../src/sim/plan/shape';
import { VILLAGES } from '../src/sim/plan/villages';
import { lengthOf, onRound } from '../src/sim/rounds';

const SEEDS = [1, 7, 11];
const SPAN = 4;

/** What nobody would recognise a place without. */
const HEART: Readonly<Record<Civic, readonly ArchKey[]>> = {
  power: ['reactor', 'turbinehall', 'coolingtower', 'transformer', 'powerpylon'],
  wind: ['windturbine', 'inverter'],
  solar: ['solarrow', 'inverter', 'sheep'],
  landfill: ['trashheap', 'compactor'],
  site: ['towercrane', 'shellhouse'],
  hospital: ['hospital', 'ambulance'],
  precinct: ['policestation', 'police'],
  firestation: ['firehouse', 'engine'],
  prison: ['cellblock', 'prisonwall', 'prisongate', 'watchpost'],
  school: ['school', 'schoolbus'],
  sports: ['goal', 'grandstand', 'floodlight'],
  cemetery: ['grave', 'crypt'],
  airfield: ['hangar', 'controltower', 'lightplane'],
};

interface Found {
  plan: Plan;
  block: Block;
  items: readonly Item[];
  keys: Map<ArchKey, number>;
}

const found = new Map<Area, Found[]>();
let faces = 0;
for (const seed of SEEDS) {
  const plan = new Plan(seed, true);
  const cutter = new Cutter(plan, new Land(plan));
  for (let i = -SPAN; i <= SPAN; i++) {
    for (let j = -SPAN; j <= SPAN; j++) {
      const f = plan.face(i, j);
      faces++;
      for (const block of f.net.blocks) {
        const area = f.area.get(block.id);
        if (!area || !([...CIVIC, ...VILLAGES] as Area[]).includes(area)) continue;
        expect(block, 'the block that is kept free').not.toBe(f.room?.block);
        expect(block.ring.some((s) => s.line.kind === 'shore'), `${area} at the water`).toBe(false);
        const keys = new Map<ArchKey, number>();
        const [x, z] = centroid(block.pts);
        const { items } = fillBlock(block, area, seed, plan.macro.density(x, z), [], null, undefined, { heart: area === 'walled' || block.festive ? cutter.heart(block) : null });
        for (const it of items) {
          // Whoever joins a group or a queue may put a foot over the line to the next field, but not onto a road.
          const step = it.arch.cat === 'people' && block.ring.some((s) => s.line.kind === 'edge' && away(s.line.pts, it.x, it.z) < 1);
          expect(step || inside(block.pts, it.x, it.z), `${it.arch.key} in its block`).toBe(true);
          keys.set(it.arch.key, (keys.get(it.arch.key) ?? 0) + 1);
        }
        let list = found.get(area);
        if (!list) found.set(area, (list = []));
        list.push({ plan, block, items, keys });
      }
    }
  }
}

describe('public buildings', () => {
  test.each(CIVIC)('%s: there are some, and they are complete', (area) => {
    const list = found.get(area) ?? [];
    console.info(`${area}: ${list.length} in ${faces} faces`);
    expect(list.length).toBeGreaterThan(faces / 60);
    for (const key of HEART[area]) {
      const with_ = list.filter((f) => f.keys.has(key)).length;
      expect(with_ / list.length, `${key} at ${area}`).toBeGreaterThan(0.93);
    }
  });

  test('the machine on a landfill goes round without touching anything, and never backwards', () => {
    /** Half of the length of a box along an axis. */
    const half = (it: { yaw: number }, w: number, d: number, x: number, z: number): number => (Math.abs(Math.cos(it.yaw) * x - Math.sin(it.yaw) * z) * w + Math.abs(Math.sin(it.yaw) * x + Math.cos(it.yaw) * z) * d) / 2;
    const faults: string[] = [];
    let still = 0;
    const list = found.get('landfill')!;
    for (const { items, block } of list) {
      for (const c of items.filter((it) => it.arch.key === 'compactor')) {
        if (!c.round) {
          expect(c.roam, 'it stands').toBeUndefined();
          still++;
          continue;
        }
        const { w, d } = c.arch;
        for (let s = 0; s < lengthOf(c.round); s += 0.5) {
          const at = onRound({ x: 0, z: 0, yaw: 0, bend: false }, 'compactor', c.round, c.x, c.z, c.yaw, s);
          expect(Math.hypot(at.x - c.x, at.z - c.z)).toBeLessThanOrEqual(c.roam! + 0.1);
          if (!inside(block.pts, at.x, at.z)) faults.push(`out of block ${block.id}`);
          for (const it of items) {
            if (it === c) continue;
            const apart = [at.yaw, at.yaw + Math.PI / 2, it.yaw, it.yaw + Math.PI / 2].some((yaw) => {
              const [x, z] = [Math.sin(yaw), Math.cos(yaw)];
              return Math.abs((it.x - at.x) * x + (it.z - at.z) * z) > half(at, w, d, x, z) + half(it, it.arch.w * it.sx, it.arch.d * it.sz, x, z);
            });
            if (!apart) faults.push(`${it.arch.key} in block ${block.id}`);
          }
        }
      }
    }
    console.info(`${list.length} landfills, ${still} machines stand still`);
    expect([...new Set(faults)]).toEqual([]);
    expect(still).toBeLessThan(list.length / 4);
  });

  test('a prison has a wall all around, with one gate', () => {
    for (const { items, keys } of found.get('prison')!) {
      expect(keys.get('prisongate')).toBe(1);
      const parts = items.filter((it) => it.arch.key === 'prisonwall' || it.arch.key === 'prisongate');
      const ends = parts.map((it) => [-1, 1].map((s): [number, number] => [it.x + (s * Math.cos(it.yaw) * it.arch.w) / 2, it.z - (s * Math.sin(it.yaw) * it.arch.w) / 2]));
      const open = ends.flatMap((own, k) => own.filter(([x, z]) => !ends.some((other, n) => n !== k && other.some(([u, v]) => Math.hypot(u - x, v - z) < 1))));
      expect(open, 'ends of the wall that meet nothing').toEqual([]);
    }
  });

  test('the hedge of a cemetery stays in its row', () => {
    const { plan, block, items } = found.get('cemetery')![0]!;
    const cutter = new Cutter(plan, new Land(plan));
    const there = new Map<string, readonly Item[]>();
    let moved = 0;
    const hedge = items.filter((it) => it.arch.key === 'hedge');
    for (const it of hedge) {
      const [cx, cz] = [Math.floor(it.x / CH), Math.floor(it.z / CH)];
      const key = `${cx},${cz}`;
      if (!there.has(key)) there.set(key, cutter.cut(cx, cz).items);
      if (!there.get(key)!.some((o) => o.arch === it.arch && Math.hypot(o.x - it.x, o.z - it.z) < 0.05)) moved++;
    }
    expect(hedge.length, `block ${block.id}`).toBeGreaterThan(20);
    // One of them may make room for a lamp or a tree.
    expect(moved).toBeLessThanOrEqual(1);
  });
});

test('only what the Department drives, throws and works in belongs to it', () => {
  // The permit for its property and the attention it pays go by this.
  expect(ARCHETYPES.filter((a) => a.cat === 'civic').map((a) => a.key).sort()).toEqual([
    'balloon', 'bigcork', 'bigstamp', 'carrier', 'chopper', 'corkworks', 'crawler', 'guardhut', 'helihangar', 'hqarchive', 'hqtower', 'hqwing', 'lid', 'mixer', 'motorhall', 'official', 'riser', 'stake', 'tender', 'trestle', 'zonepost',
  ]);
});

describe('villages', () => {
  test.each(VILLAGES)('%s: whole villages of it, some with a middle', (area) => {
    const list = found.get(area) ?? [];
    const house = { walled: 'timberhouse', alpine: 'chalet', yule: 'gingerhouse' } as const;
    const middle = { walled: 'towngate', alpine: 'onionchurch', yule: 'yuletree' } as const;
    console.info(`${area}: ${list.length} blocks, ${list.filter((f) => f.keys.has(middle[area])).length} with a middle`);
    expect(list.length).toBeGreaterThan(3);
    expect(list.filter((f) => f.keys.has(house[area])).length / list.length).toBeGreaterThan(0.9);
    expect(list.some((f) => f.keys.has(middle[area]))).toBe(true);
  });
});

test('the same city has the same places', () => {
  const a = new Plan(7).face(1, 1);
  const b = new Plan(7).face(1, 1);
  expect([...b.area]).toEqual([...a.area]);
});
