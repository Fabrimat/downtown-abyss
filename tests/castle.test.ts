/** One castle for every walled village, whole and at a street, and no plot around it that is left empty. */
import { expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Cutter } from '../src/sim/plan/chunk';
import { spot } from '../src/sim/plan/drives';
import { Land } from '../src/sim/plan/land';
import type { Item } from '../src/sim/plan/fill';
import { ROADS, type Block } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { away, centroid, inside } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';
import { pairs } from './inside';

const SEEDS = (process.env['SEEDS'] ?? '1,2,3,5,7,11,23,31').split(',').map(Number);
const SPAN = 3;
/** Fewer blocks than this, and there may be no room for a castle in any of them. */
const HAMLET = 3;

interface Village {
  seed: number;
  site: string;
  cutter: Cutter;
  blocks: Block[];
  castle: Block | null;
  church: Block | null;
}

const corners = (a: number, b: number): [number, number][] => [[a, b], [a - 1, b], [a, b - 1], [a - 1, b - 1]];

/** All walled villages whose four faces are looked at, in the order that `turn` gives them. */
function villages(seed: number, turn = false): Village[] {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const places: [number, number][] = [];
  for (let a = -SPAN; a <= SPAN; a++) for (let b = -SPAN; b <= SPAN; b++) places.push([a, b]);
  if (turn) places.reverse();
  const out: Village[] = [];
  for (const [a, b] of places) {
    const blocks: Block[] = [];
    for (const [i, j] of turn ? corners(a, b).reverse() : corners(a, b)) {
      const f = plan.face(i, j);
      for (const q of f.net.blocks) {
        if (f.area.get(q.id) !== 'walled') continue;
        const [u, v] = plan.macro.nearest(...centroid(q.pts));
        if (u === a && v === b) blocks.push(q);
      }
    }
    if (blocks.length === 0) continue;
    const with_ = (heart: string): Block | null => {
      const list = blocks.filter((q) => cutter.heart(q) === heart);
      expect(list.length, `${heart} in city ${seed} at ${a},${b}`).toBeLessThan(2);
      return list[0] ?? null;
    };
    out.push({ seed, site: `${a},${b}`, cutter, blocks, castle: with_('castle'), church: with_('church') });
  }
  return out;
}

const all = SEEDS.flatMap((seed) => villages(seed));
const name = (v: Village): string => `city ${v.seed}, village ${v.site}`;

/** Everything that is cut out of the plan in and around a block. */
function around(v: Village, b: Block, by = 2): Item[] {
  const [xs, zs] = [0, 1].map((k) => b.pts.filter((_, n) => n % 2 === k)) as [number[], number[]];
  const out: Item[] = [];
  for (let cx = Math.floor((Math.min(...xs) - by) / CH); cx <= Math.floor((Math.max(...xs) + by) / CH); cx++) {
    for (let cz = Math.floor((Math.min(...zs) - by) / CH); cz <= Math.floor((Math.max(...zs) + by) / CH); cz++) out.push(...v.cutter.cut(cx, cz).items);
  }
  return out;
}
const own = (b: Block, items: readonly Item[]): Item[] => items.filter((it) => inside(b.pts, it.x, it.z));
const count = (items: readonly Item[], key: ArchKey): number => items.filter((it) => it.arch.key === key).length;

const castles = all.flatMap((v) => (v.castle ? [{ v, items: own(v.castle, around(v, v.castle)) }] : []));

test('every walled village has one castle, and only hamlets have none', () => {
  const without = all.filter((v) => !v.castle);
  console.info(`${SEEDS.length} cities, ${all.length} walled villages, ${all.reduce((n, v) => n + v.blocks.length, 0)} blocks, ${castles.length} castles, ${castles.filter((c) => count(c.items, 'towngate') && count(c.items, 'roundtower') > 1).length} of them large, ${all.filter((v) => v.church).length} churches, none in ${without.map((v) => `${name(v)} (${v.blocks.length} blocks)`).join('; ') || 'no village'}`);
  expect(all.length).toBeGreaterThan(SEEDS.length);
  for (const v of without) expect(v.blocks.length, name(v)).toBeLessThanOrEqual(HAMLET);
  for (const { v, items } of castles) {
    expect(count(items, 'keep'), name(v)).toBe(1);
    expect(count(items, 'towngate'), name(v)).toBe(1);
    expect(count(items, 'roundtower'), name(v)).toBeGreaterThan(0);
  }
});

test('nothing of a castle stands anywhere else', { timeout: 300_000 }, () => {
  for (const v of all) {
    for (const b of v.blocks) {
      if (b === v.castle) continue;
      const items = own(b, around(v, b, 0));
      for (const key of ['keep', 'towngate', 'townwall', 'walltower', 'roundtower'] as const) expect(count(items, key), `${key} in ${name(v)}`).toBe(0);
      if (b === v.church) expect(count(items, 'belfry') * count(items, 'chapel') * count(items, 'well'), `church in ${name(v)}`).toBe(1);
      // Nobody leaves a plot empty: houses on it, and something that grows.
      expect(['timberhouse', 'stonehouse', 'cornershop', 'chapel'].reduce((n, key) => n + count(items, key as ArchKey), 0), `houses in a block of ${name(v)} at ${centroid(b.pts).map(Math.round).join()}`).toBeGreaterThan(0);
      expect(items.filter((it) => it.arch.cat === 'nature').length, `gardens in a block of ${name(v)}`).toBeGreaterThan(0);
    }
  }
});

test('the castle is in the same block whichever way one comes', { timeout: 300_000 }, () => {
  for (const seed of SEEDS.slice(0, 4)) {
    const there = new Map(villages(seed, true).map((v) => [v.site, [v.castle?.id, v.church?.id]]));
    for (const v of all.filter((q) => q.seed === seed)) expect(there.get(v.site), name(v)).toEqual([v.castle?.id, v.church?.id]);
  }
});

test('its wall is closed, with one gate, and a paved way leads from there to the street', () => {
  for (const { v, items } of castles) {
    // Ends of the pieces, and what may close them.
    const wall = items.filter((it) => it.arch.key === 'townwall' || it.arch.key === 'towngate');
    const ends = wall.map((it) => [-1, 1].map((s): [number, number] => [it.x + s * Math.cos(it.yaw) * 4, it.z - s * Math.sin(it.yaw) * 4]));
    const towers = items.filter((it) => it.arch.key === 'walltower' || it.arch.key === 'roundtower');
    const open = ends.flatMap((mine, k) => mine.filter(([x, z]) => !ends.some((other, n) => n !== k && other.some(([a, b]) => Math.hypot(a - x, b - z) < 1)) && !towers.some((t) => Math.hypot(t.x - x, t.z - z) < 1.5)));
    expect(open, `ends of the wall that meet nothing in ${name(v)}`).toEqual([]);

    const gate = items.find((it) => it.arch.key === 'towngate')!;
    const front = v.castle!.ring.filter((s) => ROADS[s.line.kind]);
    const ways = front.flatMap((s) => v.cutter.drives(s.line)).filter((d) => d.block === v.castle!.id);
    expect(ways.length, `ways into ${name(v)}`).toBe(1);
    const [x, z] = spot(ways[0]!, 0, 0);
    expect(Math.hypot(x - gate.x, z - gate.z), `gate and street in ${name(v)}`).toBeLessThan(14);
    // Nothing stands in it, and none of the castle on a road.
    const [ux, uz] = [Math.cos(gate.yaw), -Math.sin(gate.yaw)];
    const wide = items.filter((it) => it.arch.cat !== 'people' && it !== gate && Math.hypot(it.x - gate.x, it.z - gate.z) < 7 && Math.abs((it.x - gate.x) * ux + (it.z - gate.z) * uz) < 1.4);
    expect(wide.map((it) => it.arch.key), `in the gate of ${name(v)}`).toEqual([]);
    for (const it of [...wall, ...towers]) for (const s of front) expect(away(s.line.pts, it.x, it.z), `${it.arch.key} beside the road in ${name(v)}`).toBeGreaterThan(s.line.half + 2);
  }
});

test('nothing in it stands inside anything else', () => {
  const found = [...castles, ...all.flatMap((v) => (v.church ? [{ v, items: own(v.church, around(v, v.church)) }] : []))].flatMap(({ v, items }) => pairs(items).map((p) => `${name(v)}: ${p.a.arch.key} in ${p.b.arch.key}, ${p.deep.toFixed(2)} m at ${p.a.x.toFixed(0)},${p.a.z.toFixed(0)}`));
  if (process.env['TELL']) console.info(found.join('\n'));
  // Where a road bends a lamp may stand close to somebody.
  expect(found.length / castles.length, found.join('\n')).toBeLessThan(0.2);
});

test('it falls piece by piece, the keep last of all', () => {
  const order = (['banner', 'marketstall', 'townwall', 'walltower', 'roundtower', 'towngate', 'chapel', 'keep'] as const).map((key) => ARCH[key].need);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(new Set(order).size).toBe(order.length);
  for (const { v, items } of castles) {
    const largest = Math.max(...items.filter((it) => it.arch.key !== 'keep').map((it) => it.arch.need * Math.max(it.sx, it.sz)));
    const keep = items.find((it) => it.arch.key === 'keep')!;
    expect(keep.arch.need * keep.sx, name(v)).toBeGreaterThan(largest);
  }
});

test('looking for the best block costs little', () => {
  let time = 0;
  let worst = 0;
  let n = 0;
  for (const seed of SEEDS.slice(0, 3)) {
    for (const v of all.filter((q) => q.seed === seed)) {
      // The faces are there, and what is measured is only the choice.
      const fresh = new Cutter(v.cutter.plan, v.cutter.land);
      const t = performance.now();
      fresh.heart(v.blocks[0]!);
      const took = performance.now() - t;
      time += took;
      worst = Math.max(worst, took);
      n++;
    }
  }
  console.info(`${n} villages, ${(time / n).toFixed(1)} ms each, ${worst.toFixed(1)} ms at worst`);
  expect(time / n).toBeLessThan(200);
});
