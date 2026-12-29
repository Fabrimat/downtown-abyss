/** Container terminals, their goods yards, the piers and stores of every harbour, and the ferries are connected to the road. SEEDS=30 looks at more cities, FIRST=13 at others. */
import { expect, test } from 'vitest';
import { Cutter, type Item, type Tile } from '../src/sim/plan/chunk';
import { atEnd, spot, type Drive } from '../src/sim/plan/drives';
import { GOODS_LANE } from '../src/sim/plan/goods';
import { SURFACE } from '../src/sim/plan/ground';
import { Land } from '../src/sim/plan/land';
import { TERMINAL, type Quay } from '../src/sim/plan/macro';
import { ROADS, type Block, type Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { PIERS, Ports, STACKS } from '../src/sim/plan/port';
import { along, away, centroid, inside } from '../src/sim/plan/shape';
import { WALK, turning } from '../src/sim/plan/streets';
import { CH } from '../src/sim/terrain';

/** Metres from a quay to the road along it. */
const ROAD = 40;
const SEEDS = Number(process.env['SEEDS'] ?? 12);
const FIRST = Number(process.env['FIRST'] ?? 1);

interface Place {
  name: string;
  quay: Quay;
  drives: Drive[];
  plan: Plan;
  cutter: Cutter;
}

const terminals: Place[] = [];
/** Harbours of towns, with and without a terminal. */
const harbours: Place[] = [];
const landings: (Place & { apron: readonly number[] })[] = [];

for (let seed = FIRST; seed < FIRST + SEEDS; seed++) {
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
  let [large, small, towns] = [2, 3, 2];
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
        if (l.port && macro.density(cx, cz) > 0.2 && towns-- > 0) harbours.push({ name: `${name}, harbour`, quay: macro.quay(cx, cz)!, plan, cutter, drives: drives(cx, cz, 330) });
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

const tiles = new WeakMap<Cutter, Map<string, Pick<Tile, 'items' | 'polys'>>>();

/** What stands in a chunk, without the people, and its painted ground. */
function tile(p: Place, i: number, j: number): Pick<Tile, 'items' | 'polys'> {
  let all = tiles.get(p.cutter);
  if (!all) tiles.set(p.cutter, (all = new Map()));
  let out = all.get(`${i} ${j}`);
  if (!out) {
    const { items, polys } = p.cutter.cut(i, j);
    all.set(`${i} ${j}`, (out = { items: items.filter((it) => it.arch.cat !== 'people'), polys }));
  }
  return out;
}

/** The surface that is seen at a place, and whether a white mark lies there. */
function seen(p: Place, x: number, z: number): { surface: number; mark: boolean } {
  const [i, j] = [Math.floor(x / CH), Math.floor(z / CH)];
  const { polys } = tile(p, i, j);
  const [px, pz] = [x - i * CH, z - j * CH];
  let [top, surface, mark] = [-1, -1, false];
  for (let k = 0; k < polys.length; ) {
    const n = polys[k]!;
    const layer = polys[k + 1]!;
    let [left, right] = [false, false];
    for (let c = 0; c < n; c++) {
      const a = k + 5 + c * 2;
      const b = k + 5 + ((c + 1) % n) * 2;
      const side = (polys[b]! - polys[a]!) * (pz - polys[a + 1]!) - (polys[b + 1]! - polys[a + 1]!) * (px - polys[a]!);
      if (side > 1e-6) left = true;
      if (side < -1e-6) right = true;
    }
    if (!(left && right)) {
      // Marks are plain, and lie on what counts.
      if (polys[k + 2] === SURFACE.plain) mark = true;
      else if (layer >= top) [top, surface] = [layer, polys[k + 2]!];
    }
    k += 5 + n * 2;
  }
  return { surface, mark };
}

/** What is wrong with the painted ground of a way in: asphalt over the pavement with the marks of a crossing, and asphalt or concrete all along the lane. With `lane` nothing but asphalt, so many metres to both sides of its middle. */
function unpainted(p: Place, d: Drive, lane = 0): string[] {
  const wrong = new Set<string>();
  const w = d.wide / 2 - 0.2;
  for (let v = 0.1; v < WALK; v += 0.4) for (const u of [-w, -w / 2, 0, w / 2, w]) if (seen(p, ...spot(d, u, v)).surface !== SURFACE.asphalt) wrong.add(`${p.name}: no asphalt over the pavement at ${u.toFixed(1)},${v.toFixed(1)}`);
  for (const v of [0.65, WALK - 0.3]) {
    let marks = 0;
    for (let u = -w; u <= w; u += 0.1) if (seen(p, ...spot(d, u, v)).mark) marks++;
    if (marks < w * 5) wrong.add(`${p.name}: no marks where people walk across, at ${v.toFixed(1)}`);
  }
  const hard: number[] = lane > 0 ? [SURFACE.asphalt] : [SURFACE.asphalt, SURFACE.concrete];
  const long = lengthOf(d.aisle);
  for (let s = atEnd(d) ? d.line.half + 0.2 : 0; s <= long; s += 1) {
    const [x, z, dx, dz] = along(d.aisle, s);
    for (const o of lane > 0 ? [-lane, 0, lane] : [0]) {
      const { surface } = seen(p, x - dz * o, z + dx * o);
      if (!hard.includes(surface)) wrong.add(`${p.name}: surface ${surface} in the lane ${s.toFixed(0)} m from the street, ${o} aside`);
    }
  }
  return [...wrong];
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
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push(...tile(p, i + a, j + b).items);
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
  for (let s = atEnd(d) ? d.line.half + WALK + 5 : 3; s <= long; s += 2) {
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

/** A place in the frame of a harbour, with `a` towards the containers. */
function berth(q: Quay, x: number, z: number): [number, number] {
  return [((x - q.x) * q.ux + (z - q.z) * q.uz) * q.hand, (x - q.x) * q.vx + (z - q.z) * q.vz];
}

test('lorries get to every pier that has containers or fish', { timeout: 240_000 }, () => {
  expect(harbours.length).toBeGreaterThanOrEqual(SEEDS);
  const wrong: string[] = [];
  for (const p of harbours) {
    for (const m of [PIERS.fish, ...(p.quay.large ? [] : PIERS.containers)]) {
      const all = p.drives.filter((d) => {
        const [a, v] = berth(p.quay, ...(d.aisle.slice(-2) as [number, number]));
        // From the road along the quay. On the other side of the water there may be a farm with a track of its own.
        return Math.abs(a - m) < 3 && v > 60 && !atEnd(d) && Math.abs(berth(p.quay, ...spot(d, 0, 0))[1] + ROAD) < 12;
      });
      if (all.length !== 1) wrong.push(`${p.name}: ${all.length} ways to the pier at ${m}`);
      for (const d of all) {
        wrong.push(...blocked(p, d), ...holes(p, d), ...unpainted(p, d, 1.8));
        if (!ROADS[d.line.kind] || ![d.line.a, d.line.b].some((n) => n.lines.filter((l) => ROADS[l.kind]).length > 1)) wrong.push(`${p.name}: the road leads nowhere`);
      }
    }
  }
  expect([...new Set(wrong)]).toEqual([]);
});

test('every block where goods are stored has a way in, with lorries beside it and nowhere else', { timeout: 240_000 }, () => {
  const wrong: string[] = [];
  let [found, looked] = [0, 0];
  /** Everything in the chunks that a block touches. */
  const within = (p: Place, b: Block): Item[] => {
    const [xs, zs] = [0, 1].map((o) => b.pts.filter((_, k) => k % 2 === o).map((c) => Math.floor(c / CH))) as [number[], number[]];
    const out: Item[] = [];
    for (let i = Math.min(...xs); i <= Math.max(...xs); i++) for (let j = Math.min(...zs); j <= Math.max(...zs); j++) out.push(...tile(p, i, j).items.filter((it) => inside(b.pts, it.x, it.z)));
    return out;
  };
  for (const p of harbours) {
    const { x, z } = p.quay;
    const blocks = new Set<Block>(p.plan.around(x - 300, z - 300, x + 300, z + 300).flatMap((f) => f.net.blocks));
    for (const b of blocks) {
      const [mx, mz] = centroid(b.pts);
      const [a, v] = frame(p.quay, mx, mz);
      // Further away there may be another harbour. Those with a shop have ways of their own, and so have terminals.
      if (Math.hypot(mx - x, mz - z) > 420 || b.use || b.area < 2500 || p.plan.areaOf(b) !== 'harbour' || (p.quay.large && a > 0 && v > -TERMINAL.deep)) continue;
      const own = b.ring.flatMap(({ line }) => p.cutter.drives(line)).filter((d) => d.block === b.id);
      const [bx, bz] = berth(p.quay, mx, mz);
      if (own.length === 0) wrong.push(`${p.name}: no way into the block at ${bx.toFixed(0)},${bz.toFixed(0)}, ${b.area.toFixed(0)} square metres`);
      // Along the quay nobody has to park. The way to a ferry has a test of its own.
      const store = bz < -ROAD;
      let lorries = 0;
      for (const d of own) if (!atEnd(d)) wrong.push(...blocked(p, d), ...holes(p, d), ...unpainted(p, d, 1.8));
      for (const it of within(p, b)) {
        if (it.arch.key !== 'truck' || b.ring.some(({ line }) => away(line.pts, it.x, it.z) < line.half + WALK)) continue;
        const [o, w] = berth(p.quay, it.x, it.z);
        // Those in the lanes at the ferry wait for the ship.
        if (Math.abs(o + 73) < 8 && w > 0) continue;
        lorries++;
        if (!own.some((d) => away(d.aisle, it.x, it.z) < 9)) wrong.push(`${p.name}: a lorry far from every lane at ${o.toFixed(0)},${w.toFixed(0)}`);
      }
      if (!store) continue;
      looked++;
      if (lorries > 0) found++;
    }
  }
  expect([...new Set(wrong)]).toEqual([]);
  expect(looked).toBeGreaterThan(SEEDS * 5);
  expect(found / looked, 'stores with a lorry').toBeGreaterThan(0.95);
});

test('the ground of every way in is made: over the pavement, with a crossing, and all along the lane', { timeout: 240_000 }, () => {
  const wrong: string[] = [];
  for (const p of terminals) for (const d of gates(p)) wrong.push(...unpainted(p, d));
  for (const p of landings) for (const d of mouths(p)) wrong.push(...unpainted(p, d));
  expect([...new Set(wrong)]).toEqual([]);
});
