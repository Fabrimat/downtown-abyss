/**
 * The looks of streets and railways: every piece knows where it is, no two roads with a look of their
 * own cover the same place, and what belongs on the open road is there and nowhere else.
 */
import { describe, expect, test } from 'vitest';
import { GRAIN, drape } from '../src/render/drape';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import { LAYER, REPEAT } from '../src/sim/plan/ground';
import { Land } from '../src/sim/plan/land';
import { LOOK, LOOKS, makeOf, pave, surfaceOf, thresholds, topOf, type Frame } from '../src/sim/plan/paving';
import { Plan } from '../src/sim/plan/plan';
import { WALK, clearance, junction, turning } from '../src/sim/plan/streets';
import type { Line, Node } from '../src/sim/plan/net';
import { along, away } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';

const SEEDS = [1, 3, 7];
const PLACES = [
  [0, 0],
  [150, 40],
] as const;
const R = 7;

interface Piece {
  layer: number;
  look: number;
  pts: number[];
}

/** Pieces with a look, from the corner of their chunk. */
function dressed(t: Tile): Piece[] {
  const out: Piece[] = [];
  for (let k = 0; k < t.frames.length; k += 9) {
    const q = t.frames[k]!;
    out.push({ layer: t.polys[q + 1]!, look: t.frames[k + 8]! % LOOKS, pts: t.polys.slice(q + 5, q + 5 + t.polys[q]! * 2) });
  }
  return out;
}

/** Square metres that two convex pieces share. Their corners run the same way round. */
function shared(a: Piece, b: Piece): number {
  let p = a.pts;
  const c = b.pts;
  for (let k = 0; k < c.length && p.length > 0; k += 2) {
    const j = (k + 2) % c.length;
    const ex = c[j]! - c[k]!;
    const ez = c[j + 1]! - c[k + 1]!;
    const side = (x: number, z: number): number => (z - c[k + 1]!) * ex - (x - c[k]!) * ez;
    const out: number[] = [];
    for (let i = 0; i < p.length; i += 2) {
      const n = (i + 2) % p.length;
      const u = side(p[i]!, p[i + 1]!);
      const v = side(p[n]!, p[n + 1]!);
      if (u <= 0) out.push(p[i]!, p[i + 1]!);
      if (u <= 0 !== v <= 0) out.push(p[i]! + ((p[n]! - p[i]!) * u) / (u - v), p[i + 1]! + ((p[n + 1]! - p[i + 1]!) * u) / (u - v));
    }
    p = out;
  }
  let area = 0;
  for (let i = 0; i < p.length; i += 2) {
    const n = (i + 2) % p.length;
    area += p[i]! * p[n + 1]! - p[n]! * p[i + 1]!;
  }
  return Math.abs(area) / 2;
}

describe.each(SEEDS)('streets of world %i', (seed) => {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  const tiles = PLACES.flatMap(([px, pz]) => Array.from({ length: R * R * 4 }, (_, k) => cutter.cut(px - R + (k % (R * 2)), pz - R + Math.floor(k / (R * 2)))));

  test('every frame belongs to a piece, in their order', () => {
    let n = 0;
    for (const t of tiles) {
      const starts = new Set<number>();
      for (let q = 0; q < t.polys.length; q += 5 + t.polys[q]! * 2) starts.add(q);
      let last = -1;
      for (let k = 0; k < t.frames.length; k += 9) {
        const f = t.frames.slice(k, k + 9);
        expect(f.every(Number.isFinite)).toBe(true);
        expect(starts.has(f[0]!)).toBe(true);
        expect(f[0]).toBeGreaterThan(last);
        expect(Math.hypot(f[3]!, f[4]!)).toBeCloseTo(1, 5);
        last = f[0]!;
        n++;
      }
    }
    expect(n).toBeGreaterThan(5000);
  });

  test('the coordinates fit into their numbers and agree with the place', () => {
    for (const t of tiles.filter((_, k) => k % 5 === 0)) {
      drape.build(t, land, t.cx, t.cz);
      for (let v = 0; v < drape.verts; v++) {
        // Paint is worn by place, it does not ask where it lies on its road.
        if (drape.look[v * 4 + 3]! % LOOKS === LOOK.none || drape.look[v * 4 + 3]! % LOOKS === LOOK.mark) continue;
        const [u, w] = [drape.look[v * 4]! / GRAIN, drape.look[v * 4 + 1]! / GRAIN];
        expect(Math.abs(u)).toBeLessThan(320);
        expect(Math.abs(w)).toBeLessThan(CH);
        // These are drawn around their own middle.
        const kind = drape.look[v * 4 + 3]! % LOOKS;
        if (kind === LOOK.cover || kind === LOOK.drain || kind === LOOK.patch || kind === LOOK.sleeper || kind === LOOK.lid || kind === LOOK.drop || kind === LOOK.pit) expect(Math.abs(u), `look ${kind}`).toBeLessThan(12);
      }
    }
  });

  test('no two pieces with a look of the same layer lie on each other', () => {
    const bad: string[] = [];
    // Yards, railways that end, and switches with one curve and with two: there tracks part and become one.
    const rails = plan.around(-6500, -6500, 6500, 6500).flatMap((f) => plan.lines(f)).filter((l) => l.kind === 'rail');
    const arms = (l: Line): number[] => [l.a, l.b].map((n) => n.lines.filter((o) => o.kind === 'rail').length);
    const some = [...rails.filter((l) => l.layout).slice(0, 5), ...rails.filter((l) => !l.layout && arms(l).includes(1)).slice(0, 5), ...rails.filter((l) => Math.max(...arms(l)) === 3).slice(0, 5), ...rails.filter((l) => Math.max(...arms(l)) > 3).slice(0, 5)];
    const more = new Map<string, Tile>();
    for (const l of some) {
      for (let s = 0; s <= l.length; s += 30) {
        const [x, z] = along(l.pts, s);
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
          const [cx, cz] = [Math.floor(x / CH) + i, Math.floor(z / CH) + j];
          if (!more.has(`${cx},${cz}`)) more.set(`${cx},${cz}`, cutter.cut(cx, cz));
        }
      }
    }
    expect(more.size).toBeGreaterThan(20);
    expect(some.some((l) => arms(l).includes(4))).toBe(true);
    expect([...more.values()].some((t) => dressed(t).some((p) => p.layer === LAYER.turnout))).toBe(true);
    for (const t of [...tiles, ...more.values()]) {
      const all = dressed(t);
      // Ballast looks the same wherever its frame begins, so its layers are not asked.
      for (const [layer, most] of [[LAYER.top, 0.25], [LAYER.slab, 0.25], [LAYER.rut, 0.25], [LAYER.drop, 0.02], [LAYER.pit, 0.02], [LAYER.mark, 0.02], [LAYER.weeds, 0.02], [LAYER.sleeper, 0.02], [LAYER.turnout, 0.02], [LAYER.patch, 0.02], [LAYER.strip, 0.02], [LAYER.stamp, 0.02]] as const) {
        // The short pieces of a line touch each other in a bend, and are of one colour.
        const mine = all.filter((p) => p.layer === layer && p.look !== LOOK.mark);
        for (let a = 0; a < mine.length; a++) {
          for (let b = a + 1; b < mine.length; b++) {
            const s = shared(mine[a]!, mine[b]!);
            if (s > most) bad.push(`layer ${layer} looks ${mine[a]!.look} ${mine[b]!.look}:${s.toFixed(2)} m2 at ${(t.cx * CH + mine[a]!.pts[0]!).toFixed(0)},${(t.cz * CH + mine[a]!.pts[1]!).toFixed(0)}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  test('there is asphalt all around the middle of every junction', () => {
    const holes: string[] = [];
    let n = 0;
    for (const t of tiles) {
      const all: Piece[] = [];
      for (let q = 0; q < t.polys.length; q += 5 + t.polys[q]! * 2) if (t.polys[q + 1] === LAYER.road || t.polys[q + 1] === LAYER.top) all.push({ layer: t.polys[q + 1]!, look: 0, pts: t.polys.slice(q + 5, q + 5 + t.polys[q]! * 2) });
      const [x0, z0] = [t.cx * CH, t.cz * CH];
      const nodes = new Set(plan.around(x0, z0, x0 + CH, z0 + CH).flatMap((f) => plan.lines(f)).filter((l) => l.kind === 'street' || l.kind === 'link').flatMap((l) => [l.a, l.b]));
      for (const node of nodes) {
        const j = junction(node);
        if (j.rail || j.arms.some((a) => a.line.kind === 'lane')) continue;
        const r = Math.min(...j.arms.map((a) => a.half)) * 0.9;
        for (let k = 0; k < 16; k++) {
          const [x, z] = [node.x + Math.cos((k * Math.PI) / 8) * r - x0, node.z + Math.sin((k * Math.PI) / 8) * r - z0];
          if (x < 0 || z < 0 || x > CH || z > CH) continue;
          n++;
          const spot = { layer: 0, look: 0, pts: [x - 0.05, z - 0.05, x - 0.05, z + 0.05, x + 0.05, z + 0.05, x + 0.05, z - 0.05] };
          if (all.reduce((sum, p) => sum + shared(p, spot), 0) < 0.004) holes.push(`${(x + x0).toFixed(1)},${(z + z0).toFixed(1)} at the junction ${node.x.toFixed(0)},${node.z.toFixed(0)}`);
        }
      }
    }
    expect(n).toBeGreaterThan(500);
    expect(holes).toEqual([]);
  });

  test('there is a tree in every pit', () => {
    let n = 0;
    for (const t of tiles) {
      for (const p of dressed(t)) {
        if (p.look !== LOOK.pit) continue;
        const x = t.cx * CH + (p.pts[0]! + p.pts[4]!) / 2;
        const z = t.cz * CH + (p.pts[1]! + p.pts[5]!) / 2;
        expect(t.items.some((it) => it.arch.key === 'tree' && Math.hypot(it.x - x, it.z - z) < 0.01), `${x.toFixed(0)},${z.toFixed(0)}`).toBe(true);
        n++;
      }
    }
    expect(n).toBeGreaterThan(10);
  });

  test('covers and drains lie between the kerbs of one street, away from its junctions', () => {
    const roads = new Map(plan.around(-R * CH, -R * CH, R * CH, R * CH).flatMap((f) => plan.lines(f)).filter((l) => l.kind === 'street' || l.kind === 'link').map((l) => [l.id, l]));
    let n = 0;
    for (const t of tiles.slice(0, R * R * 4)) {
      for (const p of dressed(t)) {
        if (p.look !== LOOK.cover && p.look !== LOOK.drain) continue;
        let [x, z] = [t.cx * CH, t.cz * CH];
        for (let k = 0; k < p.pts.length; k += 2) {
          x += p.pts[k]! / (p.pts.length / 2);
          z += p.pts[k + 1]! / (p.pts.length / 2);
        }
        const on = [...roads.values()].filter((l) => away(l.pts, x, z) < l.half);
        expect(on.length, `${x.toFixed(0)},${z.toFixed(0)}`).toBe(1);
        n++;
      }
    }
    expect(n).toBeGreaterThan(40);
  });
});

test('cracks and slabs begin elsewhere on every road and never jump on their way', () => {
  const plan = new Plan(1);
  const seen = new Set<number>();
  let n = 0;
  for (const f of plan.around(-600, -600, 600, 600)) {
    for (const l of plan.lines(f)) {
      if ((l.kind !== 'street' && l.kind !== 'link') || l.length > 240) continue;
      const starts: number[] = [];
      // The verge of a road in the open has no pattern, nor has the tar of a joint.
      const note = (frame: unknown): void => void (frame && starts.push((frame as Frame).u));
      const painter = { near: () => true, ribbon: (...a: unknown[]) => note(a[6]), piece: (...a: unknown[]) => note(a[4]) };
      if (!pave(painter as never, l, plan.areaOf, () => undefined)) continue;
      n++;
      seen.add(Math.floor(starts[0]!));
      expect(Math.min(...starts)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...starts)).toBeLessThan(REPEAT - 11);
    }
  }
  expect(n).toBeGreaterThan(40);
  expect(seen.size).toBeGreaterThan(100);
});

test('a junction has the surface of its most important road, and the others begin behind their stop line with a worn edge', () => {
  const plan = new Plan(1);
  let [n, joints, ranked] = [0, 0, 0];
  const seen = new Set<Node>();
  for (const f of plan.around(-1200, -1200, 1200, 1200)) for (const l of plan.lines(f)) if (l.kind === 'street' || l.kind === 'link') for (const node of [l.a, l.b]) seen.add(node);
  for (const node of seen) {
    const j = junction(node);
    const roads = j.arms.filter((a) => a.line.kind !== 'lane');
    if (j.rail || roads.length < 3) continue;
    const top = topOf(j, plan.areaOf)!;
    const makes = roads.map((a) => makeOf(a.line, plan.areaOf));
    expect(makes).toContain(top);
    if (new Set(makes).size === 1) continue;
    n++;
    const wide = Math.max(...roads.map((a) => a.line.half));
    const alike = roads.every((a) => a.line.kind === roads[0]!.line.kind && a.line.half === wide);
    // The surface of a country road never comes into town.
    expect(top.look, `${node.x.toFixed(0)},${node.z.toFixed(0)}`).not.toBe(LOOK.country);
    // It is that of a main road, if there is one, and of one of the widest.
    const town = roads.filter((_, k) => makes[k]!.look !== LOOK.country).map((a) => a.line);
    const main = town.filter((l) => l.kind === 'link');
    const chief = main.length > 0 ? main : town;
    const first = chief.filter((l) => l.half === Math.max(...chief.map((q) => q.half))).map((l) => makeOf(l, plan.areaOf));
    expect(first).toContain(top);
    if (first.length < town.length && town.some((l) => makeOf(l, plan.areaOf) !== top)) ranked++;
    // Where all are equal, no other surface is there more often.
    if (alike) for (const m of makes.filter((q) => q.look !== LOOK.country)) expect(makes.filter((q) => q === m).length).toBeLessThanOrEqual(makes.filter((q) => q === top).length);
    for (const [k, a] of roads.entries()) {
      const { line: l } = a;
      if (makes[k] === top || l.length < 60) continue;
      const own: number[] = [];
      let teeth = 0;
      const place = (x: number, z: number): number => Math.hypot(x - node.x, z - node.z);
      const painter = {
        near: () => true,
        ribbon: (p: number[], _a: number, _b: number, layer: number, _s: number, colour: number) => layer === LAYER.top && colour === makes[k]!.colour && own.push(Math.min(place(p[0]!, p[1]!), place(p.at(-2)!, p.at(-1)!))),
        piece: (p: number[], layer: number) => layer === LAYER.patch && place(p[0]!, p[1]!) < 40 && teeth++,
      };
      expect(pave(painter as never, l, plan.areaOf, () => undefined)).toBe(true);
      // The stop line is up to a metre behind the crossing.
      expect(Math.min(...own), `${node.x.toFixed(0)},${node.z.toFixed(0)}`).toBeGreaterThan(a.clear + 0.8);
      expect(teeth).toBeGreaterThan(8);
      joints++;
    }
  }
  console.info(`${n} junctions of different roads, ${ranked} where one counts more, ${joints} joints`);
  expect(ranked).toBeGreaterThan(5);
  expect(n).toBeGreaterThan(30);
  expect(joints).toBeGreaterThan(30);
});

test('a road that is too short for two joints has no straight cut either', () => {
  const plan = new Plan(1);
  let [n, short, cut, far] = [0, 0, 0, 0];
  const lines = new Set(plan.around(-1200, -1200, 1200, 1200).flatMap((f) => plan.lines(f)).filter((l) => l.kind === 'street' || l.kind === 'link'));
  for (const l of lines) {
    const { make, joints } = surfaceOf(l, plan.areaOf);
    if (junction(l.a).rail || junction(l.b).rail) continue;
    const ends = [l.a, l.b].map((node) => (junction(node).arms.length < 2 || turning(node) ? null : topOf(junction(node), plan.areaOf)));
    if (ends.every((top) => !top || top === makeOf(l, plan.areaOf))) continue;
    n++;
    if (make !== makeOf(l, plan.areaOf)) short++;
    // What begins at each end is the surface of the junction there.
    if (ends.some((top, k) => top && (joints[k]?.make ?? make) !== top)) cut++;
    joints.forEach((j, k) => j && (far = Math.max(far, j.s - clearance(l, k === 0))));
  }
  console.info(`${n} roads that meet another surface, ${short} of them carry it on, ${cut} with a straight cut, joints up to ${far.toFixed(1)} m behind the crossing`);
  expect(n).toBeGreaterThan(50);
  expect(cut).toBeLessThan(n * 0.03);
  expect(far).toBeLessThan(14);
});

test('where one kind of pavement ends at another one there is a row of stones, and none within one part of the city', () => {
  const plan = new Plan(1);
  const seen = new Set<Node>();
  let [n, none] = [0, 0];
  for (const f of plan.around(-1200, -1200, 1200, 1200)) for (const l of plan.lines(f)) if (l.kind === 'street' || l.kind === 'link') for (const node of [l.a, l.b]) seen.add(node);
  for (const node of seen) {
    const rows: number[][] = [];
    thresholds({ piece: (p: number[]) => rows.push(p) } as never, junction(node), plan.areaOf);
    if (rows.length === 0) none++;
    else expect(new Set(junction(node).arms.flatMap((a) => [a.line.left, a.line.right]).map((b) => (b ? plan.areaOf(b) : 'fields'))).size).toBeGreaterThan(1);
    for (const p of rows) {
      n++;
      expect(p.every(Number.isFinite)).toBe(true);
      // Across the pavement, and close to the node.
      const long = Math.hypot(p[2]! - p[0]!, p[3]! - p[1]!);
      expect(long).toBeGreaterThan(WALK - 0.01);
      expect(long).toBeLessThan(WALK * 2);
      expect(Math.hypot(p[0]! - node.x, p[1]! - node.z)).toBeLessThan(25);
    }
  }
  console.info(`${n} rows of stones, ${none} junctions without one`);
  expect(n).toBeGreaterThan(5);
  expect(none).toBeGreaterThan(n * 5);
});

test('there is more than one kind of street', () => {
  const makes = new Set<number>();
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    for (const f of plan.around(-1500, -1500, 1500, 1500)) for (const l of plan.lines(f)) if (l.kind === 'street' || l.kind === 'link') makes.add(makeOf(l, plan.areaOf).look);
  }
  expect([...makes].sort((a, b) => a - b)).toEqual([LOOK.city, LOOK.setts, LOOK.suburb, LOOK.slabs, LOOK.country]);
});
