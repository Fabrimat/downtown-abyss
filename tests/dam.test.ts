/** The dam: a gorge that fits, a wall that closes it, a way in from the road, and everything in its place. */
import { describe, expect, test } from 'vitest';
import { PARKED } from '../src/sim/fleet';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { BED, FLOOR, FOOT, HEAD, REALM, RIM, frameOf, spotOf, type Dam } from '../src/sim/plan/dam';
import { room } from '../src/sim/plan/drives';
import { TRACK_WIDE } from '../src/sim/plan/farm';
import { Land } from '../src/sim/plan/land';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { inside } from '../src/sim/plan/shape';
import { CH, NODE, STEEPEST, WATER } from '../src/sim/terrain';

const SEEDS = (process.env.SEEDS ?? '1,2,3,5,7,8,9,11,13,14,21,25').split(',').map(Number);
/** Faces around the birthplace that are looked at. */
const N = 3;

interface Found {
  seed: number;
  far: number;
  q: Dam;
  plan: Plan;
  land: Land;
  cutter: Cutter;
}

const all: Found[] = [];
for (const seed of SEEDS) {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  for (let i = -N - 1; i <= N; i++) {
    for (let j = -N - 1; j <= N; j++) {
      if (!plan.macro.flow(i, j).lake) continue;
      for (const b of plan.face(i, j).net.blocks) if (b.dam) all.push({ seed, far: Math.hypot(b.dam.x, b.dam.z), q: b.dam, plan, land, cutter });
    }
  }
}
const name = ({ seed, q }: Found): string => `city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

/** Everything in the chunks that the dam reaches, with its place in the frame of the dam. */
function things({ q, cutter }: Found): (Item & { a: number; d: number })[] {
  const out: (Item & { a: number; d: number })[] = [];
  const done = new Set<string>();
  for (let a = -REALM - 6; a <= REALM + 6; a += 10) {
    for (let d = -10; d <= q.deep + 62; d += 10) {
      const [x, z] = spotOf(q, a, d);
      const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
      if (done.has(`${cx},${cz}`)) continue;
      done.add(`${cx},${cz}`);
      for (const it of cutter.cut(cx, cz).items) {
        const [u, v] = frameOf(q, it.x, it.z);
        out.push({ ...it, a: u, d: v });
      }
    }
  }
  return out;
}

describe('the dam', () => {
  test('there are some, and never two next to each other', () => {
    const near = SEEDS.map((seed) => Math.min(Infinity, ...all.filter((f) => f.seed === seed).map((f) => f.far)));
    console.info(`${all.length} dams in ${SEEDS.length} cities, the nearest at ${near.map((d) => (d < Infinity ? d.toFixed(0) : '-')).join(', ')} m`);
    expect(near.filter((d) => d < 4000).length).toBeGreaterThanOrEqual(SEEDS.length / 3);
    for (const f of all) for (const g of all) if (f !== g && f.seed === g.seed) expect(Math.hypot(f.q.x - g.q.x, f.q.z - g.q.z), name(f)).toBeGreaterThan(700);
  });

  test('the gorge is dry land all the way, as deep as it should be, and nowhere too steep', () => {
    for (const f of all) {
      const { q, land } = f;
      for (let d = FOOT + 6; d < q.deep - 4; d += 4) {
        const y = land.ground(...spotOf(q, 0, d));
        expect(y, name(f)).toBeGreaterThan(FLOOR - 0.05);
        // The sides are round at the foot of the way down, and the land is only known every 7 m.
        expect(y, name(f)).toBeLessThan(FLOOR + (d < FOOT + 12 ? 0.3 : 0.05));
      }
      for (const a of [-RIM - 4, RIM + 4]) for (let d = 14; d < q.deep - 4; d += 4) expect(Math.abs(land.ground(...spotOf(q, a, d))), `${name(f)}, beside the gorge at ${a},${d}`).toBeLessThan(0.75);
      let worst = 0;
      for (let a = -90; a < 90; a += 3) {
        for (let d = -60; d < q.deep + 60; d += 3) {
          const [x, z] = spotOf(q, a, d);
          const [i, j] = [Math.floor(x / NODE), Math.floor(z / NODE)];
          const y = land.node(i, j);
          worst = Math.max(worst, Math.hypot(land.node(i + 1, j) - y, land.node(i, j + 1) - y) / NODE);
        }
      }
      expect(worst, name(f)).toBeLessThan(STEEPEST + 0.05);
    }
  });

  test('the lake reaches the wall, and the wall closes the gorge', () => {
    for (const f of all) {
      const { q, land, plan } = f;
      // Behind it there is water along the whole of the floor, connected with the lake.
      for (let a = -BED; a <= BED; a += 2) for (let d = q.deep + 1; d < q.deep + 9; d += 2) expect(land.ground(...spotOf(q, a, d)), name(f)).toBeLessThan(WATER - 3);
      const lakes = plan.around(q.x - 400, q.z - 400, q.x + 400, q.z + 400).flatMap((k) => k.net.blocks.filter((b) => k.area.get(b.id) === 'water'));
      let d = q.deep;
      while (d < q.deep + 60 && !lakes.some((b) => inside(b.pts, ...spotOf(q, 0, d)))) {
        expect(land.ground(...spotOf(q, 0, d)), `${name(f)}, ${(d - q.deep).toFixed(0)} m behind the wall`).toBeLessThan(WATER - 0.5);
        d += 2;
      }
      expect(d, name(f)).toBeLessThan(q.deep + 40);
      // Beside it the land is above the water.
      for (const s of [-1, 1]) expect(land.ground(...spotOf(q, s * (RIM + 2), q.deep - 1)), name(f)).toBeGreaterThan(-0.9);
    }
  });

  test('has a way in from a road that is there, clear of crossings and stops', () => {
    for (const f of all) {
      const { q, cutter } = f;
      expect(ROADS[q.line.kind], name(f)).toBe(true);
      expect(room(q.line, q.side, q.s, 6), name(f)).toBe(true);
      const own = cutter.drives(q.line).filter((d) => d.block === q.id && d.wide !== TRACK_WIDE);
      expect(own.length, name(f)).toBe(1);
      for (const h of cutter.halts(q.line)) if (h.side === q.side) expect(Math.abs(h.s - q.s), name(f)).toBeGreaterThan(10);
    }
  });

  test('is complete', () => {
    for (const f of all) {
      const list = things(f);
      const count = (key: string): number => list.filter((it) => it.arch.key === key).length;
      expect(count('damwall'), name(f)).toBe(3);
      expect(count('buttress'), name(f)).toBe(5);
      expect(count('winchhouse'), name(f)).toBe(2);
      expect(count('powerhouse'), name(f)).toBe(1);
      expect(count('sirenmast'), name(f)).toBe(4);
      expect(count('spyglass'), name(f)).toBeGreaterThan(2);
      expect(Object.keys(PARKED.visit).reduce((n, key) => n + count(key), 0), name(f)).toBeGreaterThan(3);
      expect(count('steeple'), name(f)).toBe(f.q.steeple ? 1 : 0);
    }
    expect(all.filter((f) => f.q.steeple).length).toBeGreaterThan(all.length / 2);
  });

  test('nothing that swims or floats lies in the dry gorge, and nothing stands in the way down', () => {
    for (const f of all) {
      for (const it of things(f)) {
        const inside = Math.abs(it.a) < RIM && it.d > HEAD && it.d < f.q.deep;
        if (inside) expect(['shoal', 'lilies', 'weed', 'swan', 'gull', 'boat', 'rowboat', 'buoy', 'post', 'jetty'], `${name(f)}: ${it.arch.key}`).not.toContain(it.arch.key);
        const lane = Math.abs(it.a) + Math.min(it.arch.w, it.arch.d) / 2 < 3 && it.d > 8 && it.d < f.q.deep - 24;
        if (lane && it.arch.cat !== 'people') expect.fail(`${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.d.toFixed(1)}`);
      }
    }
  });
});
