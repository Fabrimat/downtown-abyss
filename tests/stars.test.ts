/**
 * Junctions of a real city, where streets meet at any angle and more than four of them. Each is a little map of its own:
 * a star of streets, as they were measured in the middle of Messina, with a border around their far ends.
 */
import { describe, expect, test } from 'vitest';
import { Box, cover, depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import { LAYER } from '../src/sim/plan/ground';
import { along, away, inside } from '../src/sim/plan/shape';
import { RealPlan, type CityMap } from '../src/sim/plan/real';
import { loose } from '../src/sim/plan/paving';
import { inner, junction } from '../src/sim/plan/streets';
import { PHASE, signalPhase } from '../src/sim/signals';
import { CH } from '../src/sim/terrain';

/** Direction in degrees, 0 is east and 90 south, and half of the width. */
type Way = readonly [to: number, half: number];
const STARS: Record<string, readonly Way[]> = {
  'five arms': [[54, 3], [127, 3], [175, 3.6], [245, 3], [306, 3]],
  'six arms': [[26, 5], [102, 3.6], [186, 5], [210, 5], [272, 3.6], [313, 5]],
  'four arms with 16 degrees': [[6, 3.6], [22, 3.6], [186, 3.6], [272, 3.6]],
  'five arms with 9 degrees': [[35, 5], [114, 5], [123, 5], [216, 5], [302, 5]],
  'three arms with 10 degrees': [[81, 5], [91, 3.6], [260, 5]],
  'five arms, one of them an avenue': [[18, 3.6], [61, 7], [113, 3.6], [241, 7], [298, 3.6]],
  'four plain arms': [[0, 3.6], [90, 3.6], [180, 3.6], [270, 3.6]],
  'a flat cross': [[0, 3.6], [30, 3.6], [180, 3.6], [210, 3.6]],
  'an avenue with a bend, and a street close to it': [[0, 7], [10, 3], [150, 7]],
  'five even arms': [[52, 3.6], [113, 3.6], [181, 3.6], [274, 3.6], [350, 3.6]],
};
/** Where cars drive as well, which takes a while. */
const DRIVEN = new Set(['four plain arms', 'six arms', 'five arms with 9 degrees', 'five arms, one of them an avenue']);
const REACH = 150;

/** The middle is not at 0, because some junctions there are special, but in the middle of a chunk: its neighbours have to know the junction as well. */
const [X, Z] = [28, 28];
const place = (to: number, d: number): [number, number] => [X + Math.cos((to * Math.PI) / 180) * d, Z + Math.sin((to * Math.PI) / 180) * d];

function star(ways: readonly Way[], reach = REACH): CityMap {
  const n = ways.length;
  const ends = ways.map(([to]) => place(to, reach));
  return {
    name: 'star',
    notice: '',
    bounds: [X - reach, Z - reach, X + reach, Z + reach],
    nodes: [X, Z, ...ends.flat()],
    lines: [...ways.map(([, half], k): CityMap['lines'][number] => ['street', 0, k + 1, half]), ...ways.map((_, k): CityMap['lines'][number] => ['edge', k + 1, ((k + 1) % n) + 1, 0])],
    blocks: ways.map((_, k) => ({ area: 'oldtown', ring: [k + 1, n + k + 1, -(((k + 1) % n) + 1)] })),
    landmarks: [],
    fence: ends.flat(),
    wet: [0, 0],
    land: { x: X - 200, z: Z - 200, step: 400, wide: 2, heights: [0, 0, 0, 0] },
  };
}

/** The asphalt of a chunk: corners and the box around them. */
function asphalt(t: Tile): { p: number[]; x0: number; z0: number; x1: number; z1: number }[] {
  const out = [];
  for (let q = 0; q < t.polys.length; q += 5 + t.polys[q]! * 2) {
    if (t.polys[q + 1] !== LAYER.road && t.polys[q + 1] !== LAYER.top) continue;
    const p = t.polys.slice(q + 5, q + 5 + t.polys[q]! * 2).map((v, n) => v + (n % 2 ? t.cz : t.cx) * CH);
    const [xs, zs] = [p.filter((_, n) => n % 2 === 0), p.filter((_, n) => n % 2 === 1)];
    out.push({ p, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) });
  }
  return out;
}

describe.each(Object.entries(STARS))('%s', (name, ways) => {
  const plan = new RealPlan(star(ways), 7);
  const cutter = new Cutter(plan, plan.land());
  const node = plan.face().net.nodes.find((q) => q.x === X && q.z === Z)!;
  const roads = new Map<string, ReturnType<typeof asphalt>>();
  const lamps: { arm: number; x: number; z: number }[] = [];
  for (let i = Math.floor((X - 100) / CH); i <= (X + 100) / CH; i++) for (let j = Math.floor((Z - 100) / CH); j <= (Z + 100) / CH; j++) {
    const tile = cutter.cut(i, j);
    roads.set(`${i},${j}`, asphalt(tile));
    for (const q of tile.signals) if (q.node === node) lamps.push({ arm: q.arm, x: tile.items[q.item]!.x, z: tile.items[q.item]!.z });
  }
  /** How far a place is from the middle of a street, or endless behind its beginning. */
  const off = ([to]: Way, x: number, z: number): number => {
    const [ux, uz] = [Math.cos((to * Math.PI) / 180), Math.sin((to * Math.PI) / 180)];
    return (x - X) * ux + (z - Z) * uz < 0 ? Infinity : Math.abs((z - Z) * ux - (x - X) * uz);
  };

  test('all of them are there, and go around in order', () => {
    const j = junction(node);
    // Clockwise, whichever is the first.
    const found = j.arms.map((a) => Math.round((Math.atan2(a.dz, a.dx) * 180) / Math.PI + 360) % 360);
    const first = found.indexOf(ways[0]![0]);
    expect([...found.slice(first), ...found.slice(0, first)]).toEqual(ways.map(([to]) => to));
    expect(j.through).toBe(false);
  });

  test('there is asphalt everywhere on the streets, and none behind their pavements', () => {
    const holes: string[] = [];
    const spots: string[] = [];
    const narrow = Math.min(...ways.map(([, half]) => half));
    for (let x = X - 80; x < X + 80; x += 1.31) {
      for (let z = Z - 80; z < Z + 80; z += 1.27) {
        const least = Math.min(...ways.map((w) => off(w, x, z) - w[1]));
        const near = Math.hypot(x - X, z - Z);
        const has = roads.get(`${Math.floor(x / CH)},${Math.floor(z / CH)}`)!.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && inside(q.p, x, z));
        // Close to the node a wide street ends at the corner of its narrow neighbours, but as wide as those it is everywhere.
        const inner = near > 9 ? least : Math.min(...ways.map((w) => off(w, x, z))) - narrow;
        if (inner < -0.1 && !has) holes.push(`${x.toFixed(1)},${z.toFixed(1)}`);
        // Beside the node the outer corner of a bend is asphalt as well.
        if (least > 0.1 && has && near > 9) spots.push(`${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    expect(holes).toEqual([]);
    expect(spots).toEqual([]);
  });

  test('no gutter runs across the junction', () => {
    const over: string[] = [];
    const j = junction(node);
    for (let i = Math.floor((X - 60) / CH); i <= (X + 60) / CH; i++) {
      for (let k = Math.floor((Z - 60) / CH); k <= (Z + 60) / CH; k++) {
        const t = cutter.cut(i, k);
        for (let f = 0; f < t.frames.length; f += 9) {
          const q = t.frames[f]!;
          // The surface of a road, with its gutters `wide` metres from the middle.
          if (t.polys[q + 1] !== LAYER.top || t.frames[f + 7] === 0) continue;
          const p = t.polys.slice(q + 5, q + 5 + t.polys[q]! * 2).map((v, n) => v + (n % 2 ? k : i) * CH);
          let [x, z] = [0, 0];
          for (let n = 0; n < p.length; n += 2) [x, z] = [x + (p[n]! * 2) / p.length, z + (p[n + 1]! * 2) / p.length];
          const along = Math.max(...j.arms.map((a) => (Math.abs((z - Z) * a.dx - (x - X) * a.dz) < a.half ? (x - X) * a.dx + (z - Z) * a.dz - a.clear : -Infinity)));
          if (loose(j) && along < 0) over.push(`${x.toFixed(1)},${z.toFixed(1)}`);
        }
      }
    }
    expect(over).toEqual([]);
  });

  test('a stop line is where its street has left the others', () => {
    for (const a of junction(node).arms) {
      const way = ways.find(([to]) => Math.abs(Math.cos((to * Math.PI) / 180) - a.dx) + Math.abs(Math.sin((to * Math.PI) / 180) - a.dz) < 0.01)!;
      for (const side of [-a.half, 0, a.half]) {
        const [x, z] = [X + a.dx * a.clear - a.dz * side, Z + a.dz * a.clear + a.dx * side];
        // Two wide ones with 9 degrees are together for longer than anybody should wait away from the junction.
        for (const w of ways) if (w !== way && (side === 0 || a.clear < 59.9)) expect(off(w, x, z), `on the way to ${way[0]}, beside that to ${w[0]}`).toBeGreaterThan(w[1]);
      }
      expect(a.clear).toBeLessThanOrEqual(REACH * 0.42);
    }
  });

  test('everybody has green at some time, and never two that cross each other at right angles', () => {
    const j = junction(node);
    const seen = new Set<number>();
    for (let t = 0; t < 120; t += 0.5) seen.add(signalPhase(7, node.id, t));
    expect(seen.has(PHASE.first) && seen.has(PHASE.second)).toBe(true);
    expect(new Set(j.arms.map((a) => a.group))).toEqual(new Set([PHASE.first, PHASE.second]));
    for (const a of j.arms) for (const b of j.arms) if (Math.abs(a.dx * b.dx + a.dz * b.dz) < 0.3) expect(a.group).not.toBe(b.group);
    // Two streets that go straight on over each other, however flat, never have it together.
    if (name === 'a flat cross') expect(j.arms.map((a) => a.group)).toEqual([0, 1, 0, 1]);
  });

  test('every street has its lamp, and none stands on a street', () => {
    const j = junction(node);
    if (!j.signal) return;
    expect(lamps.map((l) => l.arm).sort()).toEqual(j.arms.map((_, k) => k));
    for (const l of lamps) for (const w of ways) expect(off(w, l.x, l.z), `lamp of ${l.arm}, street to ${w[0]}`).toBeGreaterThan(w[1] + 0.2);
  });

  test.skipIf(!DRIVEN.has(name))('cars get through, from every street', { timeout: 120_000 }, () => {
    const game = new Game({ seed: 7, plan: new RealPlan(star(ways), 7), mass: 8, x: place((ways[0]![0] + ways[1]![0]) / 2, 45)[0], z: place((ways[0]![0] + ways[1]![0]) / 2, 45)[1] });
    const from = new Map<number, number>();
    const streets = new Set(junction(node).arms.map((a) => a.line.id));
    const last = new Map<object, { line: object | null }>();
    let [through, long] = [0, 0];
    for (let t = 0; t < 150; t += 1 / 30) {
      game.hunger = 100;
      if (game.choice) game.choose(game.choice[0]!);
      game.update(1 / 30, 0, 0);
      for (const c of game.traffic.cars) {
        if (!c.active) {
          last.delete(c);
          continue;
        }
        const old = last.get(c)?.line as { id: number } | null | undefined;
        if (old && old !== c.line && c.line) {
          through++;
          // Others come out of a car park.
          if (streets.has(old.id)) from.set(old.id, (from.get(old.id) ?? 0) + 1);
        }
        last.set(c, { line: c.line });
        long = Math.max(long, c.queued);
      }
    }
    console.info(`${ways.length} arms: ${through} cars went through, from each street ${[...from.values()].join(', ')}, nobody waited longer than ${long.toFixed(0)} s`);
    expect(game.over).toBe(false);
    expect(through).toBeGreaterThan(15);
    expect(from.size).toBe(ways.length);
    expect(long).toBeLessThan(150);
  });
});

/** Two junctions close together, each with two more streets. */
describe('two junctions side by side', () => {
  const FAR = 150;
  const map = (apart: number, bend: readonly number[] = [], [half, bent] = [3, 3]): CityMap => ({
    name: 'pair',
    notice: '',
    bounds: [X - FAR, Z - FAR, X + FAR, Z + FAR],
    nodes: [X, Z, X + apart, Z, X - FAR, Z - FAR, X - FAR, Z + FAR, X + FAR, Z + FAR, X + FAR, Z - FAR],
    lines: [
      ['street', 0, 1, 3], ['street', 0, 2, 3], ['street', 0, 3, 3], ['street', 1, 4, half], ['street', 1, 5, bent, ...bend],
      ['edge', 2, 3, 0], ['edge', 3, 4, 0], ['edge', 4, 5, 0], ['edge', 5, 2, 0],
    ],
    blocks: [
      { area: 'oldtown', ring: [3, -6, -2] },
      { area: 'oldtown', ring: [4, -7, -3, 1] },
      { area: 'oldtown', ring: [5, -8, -4] },
      { area: 'oldtown', ring: [2, -9, -5, -1] },
    ],
    landmarks: [],
    fence: [X - FAR, Z - FAR, X - FAR, Z + FAR, X + FAR, Z + FAR, X + FAR, Z - FAR],
    wet: [0, 0],
    land: { x: X - 200, z: Z - 200, step: 400, wide: 2, heights: [0, 0, 0, 0] },
  });

  test.each([10, 14, 20])('%i metres apart: asphalt from one to the other', (apart) => {
    const plan = new RealPlan(map(apart), 7);
    const line = plan.face().net.lines.find((l) => l.kind === 'street' && l.length < 21)!;
    expect(junction(line.a).arms.length).toBe(3);
    const cutter = new Cutter(plan, plan.land());
    const tiles = new Map([0, 1].map((i) => [i, asphalt(cutter.cut(i, 0))]));
    const holes: string[] = [];
    for (let x = X + 0.13; x < X + apart; x += 0.37) {
      for (let z = Z - 2.8; z < Z + 2.8; z += 0.41) if (!tiles.get(Math.floor(x / CH))!.some((q) => inside(q.p, x, z))) holes.push(`${x.toFixed(1)},${z.toFixed(1)}`);
    }
    expect(holes).toEqual([]);
  });

  test.each([[3, 3], [3, 7], [7, 3]])('a street that turns away early has its line where they part, half of the widths %i and %i', (half, bent) => {
    // It starts 14 degrees beside its neighbour and turns off after 9 m. Without the bend their kerbs would meet 24 or 41 m out.
    const [c, s] = [Math.cos((35 * Math.PI) / 180), Math.sin((35 * Math.PI) / 180)];
    const plan = new RealPlan(map(20, [X + 20 + 9 * c, Z + 9 * s], [half, bent]), 7);
    const node = plan.face().net.nodes.find((q) => q.x === X + 20 && q.z === Z)!;
    const j = junction(node);
    const close = j.arms.filter((a) => a.dx > 0 && a.dz > 0);
    expect(close.length).toBe(2);
    for (const a of close) {
      expect(a.clear).toBeLessThan(half === bent ? 20 : 32);
      const other = close.find((b) => b !== a)!;
      const [x, z, dx, dz] = along(a.line.pts, a.start ? a.clear : a.line.length - a.clear);
      for (const side of [-a.half, 0, a.half]) expect(away(other.line.pts, x - dz * side, z + dx * side)).toBeGreaterThan(other.half);
    }
  });
});

/** A street around a square with two more through its middle, like Piazza Antonello: five nodes 20 m apart are one junction. */
describe('a ring', () => {
  const [FAR, RING] = [150, 20];
  // The last street of the ring is long enough for arrows, if anybody painted them.
  const TO = [20, 95, 200, 290] as const;
  const WIDE = [7, 3.6, 7, 3.6] as const;
  const next = (k: number): number => (k + 1) % 4;
  const rim = TO.map((to) => place(to, RING));
  const ends = TO.map((to) => place(to, FAR));
  const map: CityMap = {
    name: 'ring',
    notice: '',
    bounds: [X - FAR, Z - FAR, X + FAR, Z + FAR],
    nodes: [X, Z, ...rim.flat(), ...ends.flat()],
    lines: [
      ...TO.map((_, k): CityMap['lines'][number] => ['street', 0, k + 1, WIDE[k]!]),
      ...TO.map((_, k): CityMap['lines'][number] => ['street', k + 1, k + 5, WIDE[k]!]),
      ...TO.map((to, k): CityMap['lines'][number] => ['street', k + 1, next(k) + 1, 3, ...place(to + 30, RING), ...place(to + 60, RING)]),
      ...TO.map((_, k): CityMap['lines'][number] => ['edge', k + 5, next(k) + 5, 0]),
    ],
    blocks: [
      ...TO.map((_, k) => ({ area: 'oldtown' as const, ring: [k + 1, k + 9, -(next(k) + 1)] })),
      ...TO.map((_, k) => ({ area: 'oldtown' as const, ring: [k + 5, k + 13, -(next(k) + 5), -(k + 9)] })),
    ],
    landmarks: [],
    fence: ends.flat(),
    wet: [0, 0],
    land: { x: X - 200, z: Z - 200, step: 400, wide: 2, heights: [0, 0, 0, 0] },
  };
  const plan = new RealPlan(map, 7);
  const { nodes, lines } = plan.face().net;
  const around = nodes.filter((n) => Math.hypot(n.x - X, n.z - Z) < RING + 1);
  const cutter = new Cutter(plan, plan.land());
  const tiles = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((k) => cutter.cut(i, k)));

  test('is one junction, whichever of its nodes one asks, and four streets come in', () => {
    expect(around.length).toBe(5);
    expect(new Set(around.map((n) => junction(n).clock)).size).toBe(1);
    const outer = around.flatMap((n) => junction(n).arms.filter((a) => !a.inner));
    expect(outer.length).toBe(4);
    expect(lines.filter((l) => l.kind === 'street' && inner(l)).length).toBe(8);
    // Those on one straight line have green together.
    for (const a of outer) for (const b of outer) expect(a.group === b.group).toBe(Math.abs(a.dx * b.dx + a.dz * b.dz) > 0.7);
  });

  test('has lines, crossings and lamps only where a street comes in from outside', () => {
    const lamps = tiles.flatMap((t) => t.signals.map((q) => t.items[q.item]!)).filter((it) => Math.hypot(it.x - X, it.z - Z) < 60);
    expect(lamps.length).toBe(4);
    for (const it of lamps) expect(Math.hypot(it.x - X, it.z - Z)).toBeGreaterThan(RING);
    const marks: string[] = [];
    for (const t of tiles) {
      for (let q = 0; q < t.polys.length; q += 5 + t.polys[q]! * 2) {
        if (t.polys[q + 1] !== LAYER.mark) continue;
        const [x, z] = [t.polys[q + 5]! + t.cx * CH, t.polys[q + 6]! + t.cz * CH];
        if (Math.hypot(x - X, z - Z) < RING) marks.push(`${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    expect(marks).toEqual([]);
  });

  test('is the same whichever part of it is seen first', () => {
    // Somebody comes from the far end of one street, so the chunks around a node of the ring are made before those of its middle.
    for (const from of [[3, 0], [-3, -3], [0, 3]] as const) {
      const other = new RealPlan(map, 7);
      const late = new Cutter(other, other.land());
      const order = tiles.map((q) => [q.cx, q.cz] as const).sort((a, b) => Math.hypot(a[0] - from[0], a[1] - from[1]) - Math.hypot(b[0] - from[0], b[1] - from[1]));
      late.cut(from[0], from[1]);
      for (const [cx, cz] of order) {
        const [a, b] = [late.cut(cx, cz), tiles.find((q) => q.cx === cx && q.cz === cz)!];
        expect(a.polys, `ground of ${cx},${cz}`).toEqual(b.polys);
        expect(a.items.length, `things in ${cx},${cz}`).toBe(b.items.length);
      }
    }
  });

  test('has one surface', () => {
    const seen = new Map<number, number>();
    const plain: string[] = [];
    const roads = lines.filter((l) => l.kind === 'street');
    for (let x = X - 26; x < X + 26; x += 0.83) {
      for (let z = Z - 26; z < Z + 26; z += 0.79) {
        if (Math.hypot(x - X, z - Z) > 26 || !roads.some((l) => away(l.pts, x, z) < l.half - 0.3)) continue;
        const t = tiles.find((q) => q.cx === Math.floor(x / CH) && q.cz === Math.floor(z / CH))!;
        let [layer, colour] = [-1, 0];
        for (let q = 0; q < t.polys.length; q += 5 + t.polys[q]! * 2) {
          const at = t.polys[q + 1]!;
          if (at > LAYER.top || at <= layer) continue;
          if (inside(t.polys.slice(q + 5, q + 5 + t.polys[q]! * 2), x - t.cx * CH, z - t.cz * CH)) [layer, colour] = [at, t.polys[q + 3]!];
        }
        if (layer !== LAYER.top) plain.push(`${x.toFixed(1)},${z.toFixed(1)}: ${layer}`);
        else seen.set(colour, (seen.get(colour) ?? 0) + 1);
      }
    }
    expect(plain).toEqual([]);
    expect([...seen.keys()].length).toBe(1);
  });

  test('cars get through, from every street', { timeout: 120_000 }, () => {
    const game = new Game({ seed: 7, plan: new RealPlan(map, 7), mass: 8, x: place(65, 60)[0], z: place(65, 60)[1] });
    const ids = new Set(lines.filter((l) => l.kind === 'street' && !inner(l)).map((l) => l.id));
    const from = new Map<number, number>();
    const came = new Map<object, number>();
    let [long, out] = [0, 0];
    const boxes = [new Box(), new Box()] as const;
    /** How deep a car was ever in somebody else in the ring, and who. Cyclists see each other in their own way. */
    const touches = new Map<string, number>();
    for (let t = 0; t < 150; t += 1 / 30) {
      game.hunger = 100;
      if (game.choice) game.choose(game.choice[0]!);
      game.update(1 / 30, 0, 0);
      for (const c of game.traffic.cars) {
        if (!c.active) {
          came.delete(c);
          continue;
        }
        long = Math.max(long, c.queued);
        const old = came.get(c);
        if (ids.has(c.line.id) && old !== c.line.id) {
          if (old !== undefined) {
            out++;
            from.set(old, (from.get(old) ?? 0) + 1);
          }
          came.set(c, c.line.id);
        }
      }
      const near = (c: { active: boolean; obj: { x: number; z: number } }): boolean => c.active && Math.hypot(c.obj.x - X, c.obj.z - Z) < RING + 12;
      const cars = game.traffic.cars.filter(near);
      const here = [...cars, ...game.cycles.list.filter(near)];
      for (let a = 0; a < cars.length; a++) {
        for (let b = a + 1; b < here.length; b++) {
          const [p, q] = [here[a]!.obj, here[b]!.obj];
          if (Math.hypot(p.x - q.x, p.z - q.z) > 14) continue;
          const d = depth(cover(p, boxes[0]), cover(q, boxes[1]));
          const who = `${p.arch.key} and ${q.arch.key}`;
          if (d > 0.35) touches.set(who, Math.max(touches.get(who) ?? 0, d));
        }
      }
    }
    console.info(`ring: ${out} cars got to another street, from each ${[...from.values()].join(', ')}, nobody waited longer than ${long.toFixed(0)} s`);
    expect(game.over).toBe(false);
    expect([...touches].map(([who, d]) => `${who}, ${d.toFixed(2)} m deep`)).toEqual([]);
    expect(from.size).toBe(4);
    expect(out).toBeGreaterThan(15);
    // Less than four rounds of the lights, 25.8 s each: whoever misses a green because the ring is full waits for the next.
    expect(long).toBeLessThan(100);
  });
});
