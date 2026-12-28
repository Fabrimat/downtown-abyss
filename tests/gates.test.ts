/** Container terminals, their goods yards and the ferries are connected to the road. SEEDS=30 looks at more cities. */
import { expect, test } from 'vitest';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { atEnd, spot, type Drive } from '../src/sim/plan/drives';
import { GOODS_LANE } from '../src/sim/plan/goods';
import { Land } from '../src/sim/plan/land';
import { TERMINAL, type Quay } from '../src/sim/plan/macro';
import { ROADS, type Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { Ports, STACKS } from '../src/sim/plan/port';
import { along, away, inside } from '../src/sim/plan/shape';
import { WALK, turning } from '../src/sim/plan/streets';
import { CH } from '../src/sim/terrain';

const SEEDS = Number(process.env['SEEDS'] ?? 12);

interface Place {
  name: string;
  quay: Quay;
  drives: Drive[];
  plan: Plan;
  cutter: Cutter;
}

const terminals: Place[] = [];
const landings: (Place & { apron: readonly number[] })[] = [];

for (let seed = 1; seed <= SEEDS; seed++) {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const ports = new Ports(plan);
  const { macro } = plan;
  /** Every way in within a rectangle around a place. */
  const drives = (x: number, z: number, r: number): Drive[] => {
    const lines = new Set<Line>();
    for (const f of plan.around(x - r, z - r, x + r, z + r)) for (const l of plan.lines(f)) if (ROADS[l.kind]) lines.add(l);
    return [...lines].flatMap((l) => cutter.drives(l));
  };
  let [large, small] = [2, 3];
  for (let j = -6; j <= 6; j++) {
    for (let i = -6; i <= 6; i++) {
      for (const south of [false, true]) {
        const l = macro.link(i, j, south);
        const [cx, cz] = macro.at(l, l.coast);
        const name = `city ${seed}, field ${i},${j} ${south ? 'south' : 'east'}`;
        if (l.large && large-- > 0) {
          const quay = macro.quay(cx, cz)!;
          terminals.push({ name, quay, plan, cutter, drives: drives(...ground(quay, 200, -TERMINAL.deep), 260) });
        }
        const pier = macro.pier(l);
        if (pier && small-- > 0) {
          const quay = macro.quay(cx, cz) ?? macro.jetty(cx, cz)!;
          const { apron } = ports.get(quay);
          landings.push({ name: `${name}, ferry`, quay, plan, cutter, apron, drives: drives(apron[0]!, apron[1]!, 60) });
        }
      }
    }
  }
}

/** A place in the frame of a terminal. */
function ground(q: Quay, a: number, v: number): [number, number] {
  return [q.x + q.ux * a * q.large + q.vx * v, q.z + q.uz * a * q.large + q.vz * v];
}

function frame(q: Quay, x: number, z: number): [number, number] {
  return [((x - q.x) * q.ux + (z - q.z) * q.uz) * q.large, (x - q.x) * q.vx + (z - q.z) * q.vz];
}

/** The gates in the land side of a terminal: into the stacks, and behind the buffers of the goods yard. */
function gates(p: Place): Drive[] {
  return p.drives.filter((d) => {
    const [a, v] = frame(p.quay, ...spot(d, 0, WALK));
    return a > 0 && a < TERMINAL.quay && v > -TERMINAL.deep && v < 12 - TERMINAL.deep;
  });
}

/** The ways on from the end of the street to a ferry. */
function mouths(p: Place & { apron: readonly number[] }): Drive[] {
  return p.drives.filter((d) => atEnd(d) && Math.hypot(spot(d, 0, 0)[0] - p.apron[0]!, spot(d, 0, 0)[1] - p.apron[1]!) < 6);
}

function lengthOf(p: readonly number[]): number {
  let n = 0;
  for (let k = 2; k < p.length; k += 2) n += Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
  return n;
}

/** Metres between a place and the ground under a thing. A crane over the lane only has its legs there. */
function gap(it: Item, x: number, z: number): number {
  const [s, c] = [Math.sin(it.yaw), Math.cos(it.yaw)];
  const [dx, dz] = [x - it.x, z - it.z];
  const u = Math.max(0, Math.abs(dx * c - dz * s) - (it.arch.w * it.sx) / 2);
  const w = Math.abs(dx * s + dz * c);
  if (it.arch.key === 'yardcrane') return Math.hypot(u, Math.max(0, 10.25 - w, w - 12));
  return Math.hypot(u, Math.max(0, w - (it.arch.d * it.sz) / 2));
}

const tiles = new WeakMap<Cutter, Map<string, Item[]>>();

/** What stands in a chunk, without the people. */
function tile(p: Place, i: number, j: number): Item[] {
  let all = tiles.get(p.cutter);
  if (!all) tiles.set(p.cutter, (all = new Map()));
  let out = all.get(`${i} ${j}`);
  if (!out) all.set(`${i} ${j}`, (out = p.cutter.cut(i, j).items.filter((it) => it.arch.cat !== 'people')));
  return out;
}

/** What stands in a way in, or in the lane behind it. */
function blocked(p: Place, d: Drive): string[] {
  const wrong = new Set<string>();
  const known = new Map<string, Item[]>();
  /** Everything in the chunk of a place and in those around it. */
  const near = (x: number, z: number): Item[] => {
    const [i, j] = [Math.floor(x / CH), Math.floor(z / CH)];
    let out = known.get(`${i} ${j}`);
    if (out) return out;
    out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push(...tile(p, i + a, j + b));
    known.set(`${i} ${j}`, out);
    return out;
  };
  for (let v = 0; v <= WALK; v += 0.4) {
    for (let u = -d.wide / 2; u <= d.wide / 2; u += 0.5) {
      const [x, z] = spot(d, u, v);
      for (const it of near(x, z)) if (gap(it, x, z) <= 0) wrong.add(`${p.name}: ${it.arch.key} in the way in`);
    }
  }
  const [a, v0] = frame(p.quay, ...spot(d, 0, 0));
  const long = lengthOf(d.aisle);
  for (let s = 0; s <= long; s += 0.6) {
    const [x, z] = along(d.aisle, s);
    for (const it of near(x, z)) if (gap(it, x, z) < 1.2) wrong.add(`${p.name}, gate at ${a.toFixed(0)},${v0.toFixed(0)}: ${it.arch.key} in the lane at ${frame(p.quay, x, z).map((k) => k.toFixed(1)).join()}`);
  }
  return [...wrong];
}

/** Is there paved ground of the harbour all along the lane, from the back of the pavement on? */
function holes(p: Place, d: Drive): string[] {
  const wrong = new Set<string>();
  const long = lengthOf(d.aisle);
  for (let s = d.line.half + WALK + 5; s <= long; s += 2) {
    const [x, z] = along(d.aisle, s);
    const area = p.cutter.areaAt(x, z);
    if (area !== 'harbour') wrong.add(`${p.name}: ${area} under the lane`);
  }
  return [...wrong];
}

test('every terminal and its goods yard have gates to a road that leads on', () => {
  expect(terminals.length).toBeGreaterThanOrEqual(SEEDS);
  const wrong: string[] = [];
  let second = 0;
  for (const p of terminals) {
    const all = gates(p);
    const at = all.map((d) => frame(p.quay, ...spot(d, 0, WALK))[0]);
    if (at.filter((a) => a < 78).length !== 1) wrong.push(`${p.name}: gates at ${at.map((a) => a.toFixed(0)).join()}`);
    if (at.some((a) => a > 300)) second++;
    for (const { line } of all) if (!ROADS[line.kind] || ![line.a, line.b].some((n) => n.lines.filter((l) => ROADS[l.kind]).length > 1)) wrong.push(`${p.name}: the road leads nowhere`);
  }
  expect(wrong).toEqual([]);
  // The one behind the buffers needs a stretch of street without a crossing.
  expect(second / terminals.length).toBeGreaterThan(0.8);
});

test('the lanes of a terminal reach all containers, are free and cross no track', { timeout: 240_000 }, () => {
  const wrong: string[] = [];
  for (const p of terminals) {
    const goods = ground(p.quay, 270, -TERMINAL.siding + GOODS_LANE);
    for (const d of gates(p)) {
      wrong.push(...blocked(p, d), ...holes(p, d));
      if (away(d.aisle, ...goods) > 0.5) wrong.push(`${p.name}: a gate that does not lead to the goods yard`);
      if (frame(p.quay, ...spot(d, 0, 0))[0] < 78) for (const v of STACKS) for (const a of [40, 200, 360]) if (away(d.aisle, ...ground(p.quay, a, v)) > 9) wrong.push(`${p.name}: no lane at the stack ${v}`);
      const [mx, mz] = ground(p.quay, 200, -TERMINAL.siding);
      const rails = p.plan.around(mx - 250, mz - 250, mx + 250, mz + 250).flatMap((f) => p.plan.lines(f)).filter((l) => l.kind === 'rail');
      for (let s = 0; s <= lengthOf(d.aisle); s += 1) {
        const [x, z] = along(d.aisle, s);
        for (const r of rails) if (away(r.pts, x, z) < 4.5) wrong.push(`${p.name}: a track in the lane`);
      }
    }
  }
  expect([...new Set(wrong)]).toEqual([]);
});

test('the street to a ferry goes on to the place where cars wait, with a free lane to the ramp', { timeout: 240_000 }, () => {
  expect(landings.length).toBeGreaterThan(SEEDS);
  const wrong: string[] = [];
  for (const p of landings) {
    const [d, ...more] = mouths(p);
    if (more.length > 0) wrong.push(`${p.name}: more than one way in`);
    if (!d) {
      wrong.push(`${p.name}: no way in`);
      continue;
    }
    const n = d.s <= 0 ? d.line.a : d.line.b;
    if (!turning(n)) wrong.push(`${p.name}: not the end of a street`);
    const [bx, bz] = [p.apron[2]!, p.apron[3]!];
    const [ex, ez] = d.aisle.slice(-2) as [number, number];
    if (Math.hypot(ex - bx, ez - bz) > 13) wrong.push(`${p.name}: the lane ends far from the ramp`);
    wrong.push(...blocked(p, d), ...holes(p, d));
    // Both edges lie on the pier, right behind the pavement of the circle.
    const [ax, az, cx, cz] = d.to as [number, number, number, number];
    const block = p.plan.around(ax, az, ax, az).flatMap((f) => f.net.blocks).find((b) => b.id === d.block)!;
    if (!inside(block.pts, ax, az) || !inside(block.pts, cx, cz) || Math.abs(Math.hypot(ax - cx, az - cz) - d.wide) > 0.1) wrong.push(`${p.name}: its edge does not lie on the pier`);
  }
  expect([...new Set(wrong)]).toEqual([]);
});
