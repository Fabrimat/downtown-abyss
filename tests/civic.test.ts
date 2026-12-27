/** Public buildings and villages with a character: every kind exists, stands complete, and leaves alone what is not its own. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { CIVIC, type Civic } from '../src/sim/plan/civic';
import type { Area } from '../src/sim/plan/face';
import { fillBlock, type Item } from '../src/sim/plan/fill';
import type { Block } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { away, centroid, inside } from '../src/sim/plan/shape';
import { VILLAGES } from '../src/sim/plan/villages';

const SEEDS = [1, 7, 11];
const SPAN = 4;

/** What nobody would recognise a place without. */
const HEART: Readonly<Record<Civic, readonly ArchKey[]>> = {
  power: ['turbinehall', 'coolingtower', 'pylon'],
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
  const plan = new Plan(seed);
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
        const { items } = fillBlock(block, area, seed, plan.macro.density(x, z), []);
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

  test('a prison has a wall all around, with one gate', () => {
    for (const { items, keys } of found.get('prison')!) {
      expect(keys.get('prisongate')).toBe(1);
      const parts = items.filter((it) => it.arch.key === 'prisonwall' || it.arch.key === 'prisongate');
      const ends = parts.map((it) => [-1, 1].map((s): [number, number] => [it.x + (s * Math.cos(it.yaw) * it.arch.w) / 2, it.z - (s * Math.sin(it.yaw) * it.arch.w) / 2]));
      const open = ends.flatMap((own, k) => own.filter(([x, z]) => !ends.some((other, n) => n !== k && other.some(([u, v]) => Math.hypot(u - x, v - z) < 1))));
      expect(open, 'ends of the wall that meet nothing').toEqual([]);
    }
  });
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
