/** Motorways and expressways: where they run, what crosses them, who drives there, and what falls when a pier goes. */
import { beforeAll, describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Box, depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { HIGH, PLATFORM, SPAN, crosser, opens, valley } from '../src/sim/plan/earth';
import { Land } from '../src/sim/plan/land';
import type { Line, Node } from '../src/sim/plan/net';
import { ROADS, rampEnd } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { rankOf } from '../src/sim/plan/ranks';
import { LEAVES, THROUGH, at, gantry, places, swapped, toll, visit } from '../src/sim/plan/rest';
import { along, away, lengthOf } from '../src/sim/plan/shape';
import { DECK, TALL, bridged, extras, half, spans } from '../src/sim/plan/spans';
import { CH } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';
import { massFor } from './places';

const SEEDS = (process.env.SEEDS ?? '4,13').split(',').map(Number);
const R = 6;
const DT = 1 / 30;

/** The closest place where a motorway passes over a road and has ramps to it. */
function overpass(seed: number): Node {
  const plan = new Plan(seed);
  for (let r = 1; r < 9; r++) {
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        for (const south of [false, true]) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const l = plan.macro.link(i, j, south);
          if (!l.fast?.joined || l.fast.ends) continue;
          const b = plan.border(i, j, south);
          return b.nodes[b.link.slots.findIndex((s) => s.what === 'fast') + 1]!;
        }
      }
    }
  }
  throw new Error('no motorway');
}

/** The highest step of the land at the borders of the chunks around a place, in metres. */
function steps(n: Node): number {
  const land = new Land(new Plan(4));
  let most = 0;
  const from = (v: number): number => Math.floor(v / CH) * CH;
  for (let a = -308; a <= 308; a += CH) {
    for (let b = -308; b <= 308; b += 14) {
      for (const [x, z, dx, dz] of [[from(n.x) + a, n.z + b, 1e-6, 0], [n.x + b, from(n.z) + a, 0, 1e-6]] as const) {
        most = Math.max(most, Math.abs(land.height(x - dx, z - dz) - land.height(x + dx, z + dz)));
      }
    }
  }
  return most;
}

/** A game beside a crossing, with the hole `dx`, `dz` metres from its middle. */
function beside(seed: number, dx: number, dz: number, r = 0.85): { g: Game; n: Node } {
  const n = overpass(seed);
  const g = new Game({ seed, x: n.x + dx, z: n.z + dz, mass: massFor(r), mode: 'sated' });
  g.range = 200;
  g.prepare();
  return { g, n };
}

/** The closest node of a motorway that is what one looks for. */
function closest(seed: number, is: (n: Node) => boolean): Node {
  const plan = new Plan(seed);
  for (let r = 1; r < 9; r++) {
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || plan.macro.highways.passes(i, j).length === 0) continue;
        for (const l of plan.face(i, j).net.lines) if (l.kind === 'fast') for (const n of [l.a, l.b]) if (is(n)) return n;
      }
    }
  }
  throw new Error('none');
}

/** A game beside such a place. */
function around(n: Node, aside: number, r = 0.85): Game {
  const l = n.lines.find((q) => q.kind === 'fast')!;
  const [, , dx, dz] = along(l.pts, n === l.a ? 0 : l.length);
  const g = new Game({ seed: 4, x: n.x - dz * aside, z: n.z + dx * aside, mass: massFor(r), mode: 'sated' });
  g.range = 220;
  g.prepare();
  return g;
}

/** All service areas of a city, as far as these tests look. */
const known = new Map<number, Line[]>();
function stations(seed: number): Line[] {
  let all = known.get(seed);
  if (!all) {
    const plan = new Plan(seed);
    all = [];
    for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) if (plan.macro.highways.passes(i, j).length > 0) all.push(...plan.face(i, j).net.lines.filter((l) => l.service));
    known.set(seed, all);
  }
  return all;
}

/** A game beside a service area, with a small hole behind its house. */
function beforeStation(seed: number, l: Line): Game {
  const [x, z] = at(l, 1, 0, 66);
  const g = new Game({ seed, x, z, mass: massFor(0.85), mode: 'sated' });
  g.range = 200;
  g.prepare();
  return g;
}

const standing = (g: Game, key: 'roadpier' | 'roadspan' | 'gallery' | 'servicehouse'): Obj[] => [...g.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o?.arch === ARCH[key]);

const ends = new Set<string>();

describe.each(SEEDS)('motorways of world %i', (seed) => {
  const nodes = new Set<Node>();
  const lines = new Set<Line>();
  const bad: string[] = [];
  /** Where they leave the part that this test looks at. The next field is missing there. */
  const rim = new Set<Node>();
  beforeAll(() => {
    const plan = new Plan(seed);
    for (let j = -R; j < R; j++) {
      for (let i = -R; i < R; i++) {
        const f = plan.face(i, j);
        for (const l of plan.lines(f)) if (l.kind === 'fast' || l.kind === 'ramp') lines.add(l);
        bad.push(...f.failed.filter((w) => /motorway|expressway|ramp|stop/.test(w)).map((w) => `${i},${j}: ${w}`));
      }
    }
    for (const l of lines) nodes.add(l.a).add(l.b);
    for (let k = -R; k < R; k++) for (const b of [plan.border(k, -R, false), plan.border(k, R, false), plan.border(-R, k, true), plan.border(R, k, true)]) for (const n of b.nodes) rim.add(n);
  }, 120_000);

  test('nothing joins them but ramps, and only roads that go on cross them', () => {
    expect([...lines].filter((l) => l.kind === 'fast').length).toBeGreaterThan(10);
    for (const n of nodes) {
      const fast = n.lines.filter((l) => l.kind === 'fast');
      if (fast.length === 0) continue;
      const under = n.lines.filter((l) => l.kind !== 'fast' && l.kind !== 'ramp' && l.kind !== 'edge' && l.kind !== 'open');
      const kinds = under.map((l) => l.kind).join();
      expect(under.length === 0 || under.length === 2, `${n.x} ${n.z}: ${kinds}`).toBe(true);
    }
  });

  test('every ramp leads from a road to a motorway', () => {
    const ramps = [...lines].filter((l) => l.kind === 'ramp');
    expect(ramps.length).toBeGreaterThan(3);
    for (const r of ramps) {
      expect(rampEnd(r, 'link'), `${r.a.x} ${r.a.z}`).not.toBeNull();
      expect(rampEnd(r, 'fast'), `${r.a.x} ${r.a.z}`).not.toBeNull();
      // On its way it crosses nothing but the borders of fields.
      for (const n of [r.a, r.b]) if (!n.lines.some((l) => l.kind === 'link' || l.kind === 'fast')) expect(n.lines.every((l) => l.kind === 'ramp' || l.kind === 'edge' || l.kind === 'open')).toBe(true);
    }
  });

  test('they end only at a large road, where two ramps lead down to it', () => {
    expect(bad).toEqual([]);
    const inner = (n: Node): boolean => n.lines.some((l) => l.kind === 'edge') || n.lines.length === 1;
    for (const n of nodes) {
      const fast = n.lines.filter((l) => l.kind === 'fast');
      if (fast.length !== 1 || rim.has(n) || !(fast[0]!.last || inner(n))) continue;
      const [l] = fast as [Line];
      expect(l.last, `${n.x} ${n.z}`).toBe(true);
      ends.add(`${seed} ${n.x} ${n.z}`);
      // Back to the ramps, a border of a field may cross in between.
      let [from, length, on] = [n, 0, l as Line | undefined];
      while (on) {
        const line: Line = on;
        length += line.length;
        from = line.a === from ? line.b : line.a;
        on = from.lines.find((q) => q !== line && q.last);
      }
      expect(length).toBeGreaterThan(80);
      const ramps = from.lines.filter((q) => q.kind === 'ramp');
      expect(ramps.length, `${n.x} ${n.z}`).toBe(2);
      for (const r of ramps) expect(rampEnd(r, 'link')!.lines.some((q) => ['state', 'main'].includes(rankOf(q) ?? ''))).toBe(true);
    }
  });

  test('none of them is short', () => {
    // Along the borders of fields, as far as this test looks. Those that leave it may be of any length.
    const plan = new Plan(seed);
    const far = (i: number, j: number): boolean => Math.max(Math.abs(i), Math.abs(j)) > 14;
    const seen = new Set<string>();
    for (const rank of ['motorway', 'expressway'] as const) {
      for (let j = -14; j <= 14; j++) {
        for (let i = -14; i <= 14; i++) {
          const todo = [[i, j]];
          let n = 0;
          let open = false;
          while (todo.length > 0) {
            const [a, b] = todo.pop() as [number, number];
            const p = plan.macro.highways.passes(a, b).find((q) => q.rank === rank);
            if (!p || seen.has(`${rank} ${a} ${b}`)) continue;
            seen.add(`${rank} ${a} ${b}`);
            n++;
            if (far(a, b)) {
              open = true;
              continue;
            }
            todo.push([a, b - 1], [a + 1, b], [a, b + 1], [a - 1, b]);
          }
          if (n > 0 && !open) expect(n, `${rank} at ${i},${j}`).toBeGreaterThan(4);
        }
      }
    }
  });

  test('they go on from field to field', () => {
    const plan = new Plan(seed);
    let on = 0;
    for (let j = -R + 1; j < R - 1; j++) {
      for (let i = -R + 1; i < R - 1; i++) {
        for (const south of [false, true]) {
          const l = plan.macro.link(i, j, south);
          if (!l.fast || l.fast.ends) continue;
          const b = plan.border(i, j, south);
          const n = b.nodes[b.link.slots.findIndex((s) => s.what === 'fast') + 1]!;
          // Both fields know the same place, and the line goes on in each of them.
          for (const [fi, fj] of south ? [[i - 1, j], [i, j]] : [[i, j - 1], [i, j]]) plan.face(fi!, fj!);
          expect(n.lines.filter((q) => q.kind === 'fast').length, `${i},${j},${south}`).toBeGreaterThan(1);
          on++;
        }
      }
    }
    expect(on).toBeGreaterThan(1);
  });
});

test('some of them do end where these tests look', () => {
  if (!process.env.SEEDS) expect(ends.size).toBeGreaterThan(0);
});

describe('a bridge of a motorway', () => {
  test('lies high above a road that stays level, on piers of its own', () => {
    const { g, n } = beside(4, 24, 30);
    const { land } = g.world;
    const spans = standing(g, 'roadspan');
    expect(spans.length).toBeGreaterThan(3);
    for (const s of spans) {
      expect(s.base?.arch).toBe(ARCH.roadpier);
      expect(land.surface(s.x, s.z) + s.y + s.arch.h * s.sy).toBeGreaterThan(HIGH - 0.2);
    }
    expect(new Set(spans.map((s) => s.base)).size).toBe(spans.length);
    const road = crosser(n, 'motorway')!;
    expect(ROADS[road.kind]).toBe(true);
    expect(land.ground(n.x, n.z)).toBeLessThan(HIGH - 5);
  });

  test('falls when its pier goes, with whoever drives there, and the others stay', () => {
    const { g, n } = beside(4, 24, 30);
    for (let t = 0; t < 60 && !g.highway.list.some((c) => c.active && c.high); t += DT) g.update(DT, 0, 0);
    const c = g.highway.list.find((k) => k.active && k.high)!;
    expect(c).toBeDefined();
    const before = standing(g, 'roadspan');
    const near = (list: Obj[]): Obj => list.reduce((a, b) => (Math.hypot(a.x - c.obj.x, a.z - c.obj.z) < Math.hypot(b.x - c.obj.x, b.z - c.obj.z) ? a : b));
    const span = near(before);
    const car = c.obj;
    g.bodies.add(span.base!);
    const alone = g.highway.list.filter((k) => k.active && k.high && Math.hypot(k.obj.x - span.x, k.obj.z - span.z) > 5).map((k) => k.obj);
    expect(standing(g, 'roadspan').length).toBe(before.length - 1);
    expect(standing(g, 'roadspan')).not.toContain(span);
    for (let t = 0; t < 1; t += DT) g.update(DT, 0, 0);
    expect(car.state, `${n.x} ${n.z}`).not.toBe(State.Driven);
    if (process.env.TELL) console.log(`${alone.length} others were on the bridge`);
    // Nobody drives onto what is no longer there.
    // Those who were too close to stop have found out by now.
    for (let t = 0; t < 20; t += DT) {
      g.update(DT, 0, 0);
      for (const k of g.highway.list) if (t > 4 && k.active && k.high) expect(Math.hypot(k.obj.x - span.x, k.obj.z - span.z)).toBeGreaterThan(5);
    }
  });
});

test('the land around a crossing, a viaduct and a tunnel has no step where two chunks meet', () => {
  for (const n of [overpass(4), closest(4, (k) => valley(k) > 0), closest(4, opens), stations(4)[0]!.a]) expect(steps(n)).toBeLessThan(0.05);
});

/** Both sides of every end of a bridge around here. */
const ending = (g: Game): [Line, (d: number, o: number) => [number, number]][] =>
  [...g.highway.around(g.hole.x, g.hole.z, 150)].flatMap((l) =>
    l.kind !== 'fast' || l.tunnel
      ? []
      : [true, false].flatMap((start): [Line, (d: number, o: number) => [number, number]][] => {
          const h = half(l, start);
          if (!h || h.end === h.deck || h.end + 6 > l.length / 2) return [];
          return [[l, (d, o) => {
            const [x, z, dx, dz] = along(l.pts, start ? h.end + d : l.length - h.end - d);
            return [x - dz * o, z + dx * o];
          }]];
        }),
  );

test('the road goes from the dam onto a bridge without a step, over its whole width', () => {
  let n = 0;
  for (const g of [beside(4, 24, 30).g, around(closest(4, (q) => valley(q) > 0), 30)]) {
    for (const [l, at] of ending(g)) {
      n++;
      for (const o of [-12, -9, -4, 0, 4, 9, 12]) expect(Math.abs(g.world.land.surface(...at(0, o)) - HIGH), `${l.fast} ${at(0, 0)}, ${o} m aside`).toBeLessThan(0.3);
      const [x, z] = at(-7, 0);
      const end = [...g.world.chunks.values()].flatMap((c) => c.objs).find((q) => q?.arch === ARCH.abutment && Math.hypot(q.x - x, q.z - z) < 4);
      expect(end, `abutment near ${at(0, 0)}`).toBeDefined();
      expect(g.world.land.surface(end!.x, end!.z) + end!.y + TALL).toBeCloseTo(HIGH, 1);
    }
  }
  expect(n).toBeGreaterThan(2);
});

test.each(SEEDS)('behind every bridge of world %i the road is as level as the slab that lies on it', (seed) => {
  const plan = new Plan(seed);
  const land = plan.land();
  const bad: string[] = [];
  let n = 0;
  for (let j = -4; j < 4; j++) {
    for (let i = -4; i < 4; i++) {
      if (plan.macro.highways.passes(i, j).length === 0) continue;
      for (const l of plan.face(i, j).net.lines) {
        for (const start of l.kind === 'fast' && !l.tunnel ? [true, false] : []) {
          const h = half(l, start);
          if (!h || h.end === h.deck) continue;
          n++;
          for (const o of [-12, 0, 12]) {
            const [x, z, dx, dz] = along(l.pts, start ? h.end : l.length - h.end);
            const step = land.surface(x - dz * o, z + dx * o) - HIGH;
            // Below its edges the slab is a block of concrete, and behind the rail nobody drives.
            if (Math.abs(step) > (o === 0 ? 0.3 : 0.4)) bad.push(`${l.fast} ${x.toFixed(0)},${z.toFixed(0)}, ${o} m aside: ${step.toFixed(2)}`);
          }
        }
      }
    }
  }
  expect(n).toBeGreaterThan(8);
  expect(bad).toEqual([]);
});

test('what lies on the end of a dam stays there, and those who drive there see it', () => {
  const g = around(closest(4, (q) => valley(q) > 0), 30);
  const [l, at] = ending(g)[0]!;
  // On the slab, in the lane of the lorries.
  const [x, z] = at(-5, 6.9);
  expect(g.world.solids.hit(x, z, 0.5)).toBeNull();
  const o = g.world.spawn(ARCH.car, x, z, 0, 1, 1, 1, 0xffffff, State.Still);
  g.world.abandon(o);
  expect(Math.hypot(o.x - x, o.z - z)).toBeLessThan(0.5);
  const past = new Set<Obj>();
  for (let t = 0; t < 60; t += DT) {
    g.update(DT, 0, 0);
    for (const c of g.highway.list) {
      if (!c.active || c.line !== l) continue;
      const d = Math.hypot(c.obj.x - o.x, c.obj.z - o.z);
      // Those who were too close to stop have passed by then.
      if (t > 6) expect(d, `${c.obj.arch.key} after ${t.toFixed(1)} s, dir ${c.dir}, ${c.s.toFixed(0)} of ${l.length.toFixed(0)} m, lane ${c.off.toFixed(1)} to ${c.want.toFixed(1)}, ${c.v.toFixed(1)} m/s`).toBeGreaterThan(1.2);
      if (d < 12) past.add(c.obj);
    }
  }
  expect(past.size).toBeGreaterThan(0);
});

describe('a viaduct', () => {
  test('stands on a row of piers, and the ground stays low all the way below it', () => {
    const n = closest(4, (k) => valley(k) > 0);
    const g = around(n, 30);
    const { land } = g.world;
    for (const l of n.lines.filter((q) => q.kind === 'fast')) {
      const h = half(l, l.a.id === n.id)!;
      expect(h.parts.length).toBeGreaterThan(1);
      expect(h.deck).toBeCloseTo(valley(n), 3);
      for (const [k, p] of h.parts.entries()) {
        expect(p.from).toBeCloseTo(k === 0 ? 0 : h.parts[k - 1]!.to, 6);
        expect(p.pier).toBeGreaterThan(p.from);
        expect(p.pier).toBeLessThan(p.to);
        if (k > 0) expect(p.to - p.from).toBeLessThan(SPAN * 1.5);
      }
      for (let s = 0; s < h.deck - 14; s += 4) {
        const [x, z] = along(l.pts, l.a.id === n.id ? s : l.length - s);
        expect(land.surface(x, z), `${s} m from the middle`).toBeLessThan(0.5);
      }
      const [x, z] = along(l.pts, l.a.id === n.id ? h.deck + 3 : l.length - h.deck - 3);
      expect(Math.abs(land.surface(x, z) - HIGH)).toBeLessThan(0.7);
    }
    const spans = standing(g, 'roadspan');
    for (const s of spans) expect(s.base?.arch).toBe(ARCH.roadpier);
  });

  test('loses one part with one pier, and nobody drives on', () => {
    const n = closest(4, (k) => valley(k) > 0);
    const g = around(n, 30);
    const before = standing(g, 'roadspan');
    const last = before.reduce((a, b) => (Math.hypot(a.x - n.x, a.z - n.z) > Math.hypot(b.x - n.x, b.z - n.z) ? a : b));
    g.bodies.add(last.base!);
    expect(standing(g, 'roadspan').length).toBe(before.length - 1);
    for (let t = 0; t < 40; t += DT) {
      g.update(DT, 0, 0);
      // Those who were too close to stop have found out by now.
      for (const k of g.highway.list) if (t > 4 && k.active && k.high) expect(Math.hypot(k.obj.x - last.x, k.obj.z - last.z)).toBeGreaterThan(5);
    }
  });
});

describe('a tunnel', () => {
  const mouth = closest(4, opens);

  test('has enough earth above it, and one gallery for both carriageways', () => {
    const g = around(mouth, 40);
    const { land } = g.world;
    const l = mouth.lines.find((q) => q.tunnel)!;
    const at = (s: number, o: number): number => {
      const [x, z, dx, dz] = along(l.pts, l.a === mouth ? s : l.length - s);
      return land.ground(x - dz * o, z + dx * o);
    };
    const road = land.ground(mouth.x, mouth.z);
    // The dark begins six metres behind the mouth, so nobody sees what the ground does there.
    for (const o of [-7, 7]) for (let s = 0; s < 5; s++) expect(Math.abs(at(s, o) - road)).toBeLessThan(1.8);
    for (const o of [-10, 0, 10]) for (let s = 28; s < 45; s += 4) expect(at(s, o) - road, `${s} ${o}`).toBeGreaterThan(5.5);
    const fronts = standing(g, 'gallery').filter((o) => Math.hypot(o.x - mouth.x, o.z - mouth.z) < 20);
    expect(fronts.length).toBe(1);
    for (const o of fronts) expect(Math.abs(land.ground(o.x, o.z) + o.y - road)).toBeLessThan(0.1);
  });

  test('lies in a hill, with rocks and trees on both sides', () => {
    const g = around(mouth, 40);
    const { land } = g.world;
    const l = mouth.lines.find((q) => q.tunnel)!;
    const road = land.ground(mouth.x, mouth.z);
    const [mx, mz, ax, az] = along(l.pts, l.a === mouth ? 0 : l.length);
    const [ix, iz] = l.a === mouth ? [ax, az] : [-ax, -az];
    for (const side of [-1, 1]) {
      // The land is higher there than the road, but the lanes stay free.
      const at = (u: number, v: number): number => land.height(mx + ix * u - iz * side * v, mz + iz * u + ix * side * v);
      expect(at(12, 33) - road).toBeGreaterThan(4);
      // No ditch beside the roof of the tunnel, which ends 24 m aside, and no step where the hill begins.
      expect(at(8, 22) - road).toBeGreaterThan(5);
      for (const v of [16, 24, 33, 45, 58, 68]) for (let u = -30; u < 60; u++) expect(Math.abs(at(u + 1, v) - at(u, v)), `${u} m in, ${v} m aside`).toBeLessThan(2.5);
      const wild = [...g.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => !!o && ['crag', 'rock', 'pine'].includes(o.arch.key) && Math.hypot(o.x - mx, o.z - mz) < 45 && side * ((o.z - mz) * ix - (o.x - mx) * iz) > 10);
      // All that belongs to the tunnel, wherever the border of a chunk runs.
      const own = spans(l).filter((q) => q.size && Math.hypot(q.x - mx, q.z - mz) < 45);
      const found = own.filter((q) => wild.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 0.1));
      expect(found.length, `side ${side}`).toBeGreaterThanOrEqual(own.filter((q) => side * ((q.z - mz) * ix - (q.x - mx) * iz) > 10).length - 1);
      expect(wild.length, `side ${side}`).toBeGreaterThan(5);
    }
    // The road is level as far as one can see it. The dark begins between four and five metres behind the mouth.
    for (let s = -20; s < 5; s += 1) for (const o of [-9, -5, 5, 9]) expect(Math.abs(land.ground(mx + ix * s - iz * o, mz + iz * s + ix * o) - land.ground(mx + ix * s, mz + iz * s))).toBeLessThan(1);
  });

  test('goes into a mountain that is there: the land covers its roof and never falls again behind it', () => {
    const { land } = around(mouth, 40).world;
    const l = mouth.lines.find((q) => q.tunnel)!;
    const road = land.ground(mouth.x, mouth.z);
    const at = (u: number, v: number): number => {
      const [x, z, dx, dz] = along(l.pts, l.a === mouth ? u : l.length - u);
      return land.ground(x - dz * v, z + dx * v) - road;
    };
    // The model ends 22 m behind the mouth, lower than this.
    for (let v = -20; v <= 20; v += 2) expect(at(22, v), `${v} m aside`).toBeGreaterThan(6.5);
    let top = 0;
    for (let u = 24; u < 130; u += 2) {
      const y = at(u, 0);
      expect(y, `${u} m in`).toBeGreaterThan(9);
      expect(y, `${u} m in`).toBeGreaterThan(top - 2);
      top = Math.max(top, y);
    }
    expect(top).toBeGreaterThan(18);
  });

  test('takes in who drives there and lets others out, far below the hole', { timeout: 60_000 }, () => {
    const g = around(mouth, 40);
    let [ins, outs] = [0, 0];
    const was = new Map<Obj, boolean>();
    for (let t = 0; t < 90 && (ins < 2 || outs < 2); t += DT) {
      g.update(DT, 0, 0);
      for (const c of g.highway.list) {
        if (!c.active) continue;
        const inside = c.line.tunnel === true;
        const before = was.get(c.obj);
        if (before === false && inside) ins++;
        if (before === true && !inside) outs++;
        was.set(c.obj, inside);
        if (inside && c.s > 26 && c.s < c.line.length - 26) expect(c.obj.y + c.obj.arch.h).toBeLessThan(-1);
      }
    }
    expect(ins).toBeGreaterThan(1);
    expect(outs).toBeGreaterThan(1);
  });
});

describe('a service area', () => {
  const kinds = [true, false].map((grand) => ({ grand, seed: SEEDS.find((s) => stations(s).some((l) => (l.grand === true) === grand))! }));

  test('has a large kind and a small one, and both are common', () => {
    let [large, small] = [0, 0];
    for (const seed of SEEDS) for (const l of stations(seed)) if (l.grand) large++; else small++;
    if (process.env.TELL) console.log(`${large} large service areas, ${small} small ones in ${SEEDS.length} cities`);
    expect(large).toBeGreaterThan(0);
    expect(small).toBeGreaterThan(0);
    expect(large / (large + small)).toBeGreaterThan(0.2);
    expect(large / (large + small)).toBeLessThan(0.7);
  });

  test.each(SEEDS)('is complete wherever it lies in world %i: whatever belongs to it is built', (seed) => {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    const lost: string[] = [];
    let n = 0;
    for (const l of stations(seed).slice(0, 5)) {
      const all = extras(l).filter((s) => !['person', 'jersey'].includes(s.key));
      const tiles = new Map<string, Set<string>>();
      for (const s of all) {
        const [i, j] = [Math.floor(s.x / CH), Math.floor(s.z / CH)];
        let there = tiles.get(`${i},${j}`);
        if (!there) tiles.set(`${i},${j}`, (there = new Set(cutter.cut(i, j).items.map((it) => `${it.arch.key} ${it.x.toFixed(1)} ${it.z.toFixed(1)}`))));
        n++;
        if (!there.has(`${s.key} ${s.x.toFixed(1)} ${s.z.toFixed(1)}`)) lost.push(`${s.key} ${s.x.toFixed(0)},${s.z.toFixed(0)}`);
      }
    }
    expect(n).toBeGreaterThan(60);
    expect(lost).toEqual([]);
  });

  test.each(kinds)('has a house, pumps and a terrace on each side, and nothing in the way ($grand)', ({ grand, seed }) => {
    const l = stations(seed).find((q) => (q.grand === true) === grand)!;
    const g = beforeStation(seed, l);
    const { land } = g.world;
    const [x0, z0] = along(l.pts, l.length / 2);
    const here = [...g.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => !!o && o.state !== State.Driven && Math.hypot(o.x - x0, o.z - z0) < 95);
    const count = (key: ArchKey): number => here.filter((o) => o.arch === ARCH[key]).length;
    expect(count('fuelroof')).toBe(2);
    expect([count('grillhall'), count('grillwing'), count('roadmast'), count('servicehouse')]).toEqual(grand ? [2, 4, 2, 0] : [0, 0, 0, 2]);
    expect(count('table')).toBeGreaterThan(10);
    // Level, as far as something stands there.
    for (let u = -90; u <= 90; u += 9) for (const side of [-1, 1]) for (const o of [0, THROUGH, LEAVES, 47]) expect(Math.abs(land.ground(...(at(l, side, u, o).slice(0, 2) as [number, number])) - land.ground(x0, z0)), `${u} ${o}`).toBeLessThan(0.25);
    // Every way to every place, and out again, for the widest vehicle that goes there.
    const body = new Box();
    for (const side of [-1, 1]) {
      for (const p of [null, ...places(l, side)]) {
        if (p?.taken) continue;
        const [way] = visit(l, side, 10, 6.9, 10.3, p);
        const [long, wide] = p && p.kind !== 'car' && !(p.kind === 'fuel' && p.o === LEAVES) ? [ARCH.transporter.d, ARCH.transporter.w] : [ARCH.van.d, ARCH.van.w];
        for (let s = 34; s < lengthOf(way) - 34; s += 1) {
          const [x, z, fx, fz] = along(way, s);
          Object.assign(body, { x, z, fx, fz, hw: wide / 2, hd: long / 2 });
          for (const it of here) {
            if (it.arch.key === 'fuelroof') continue;
            const wall = g.world.solids.of(it);
            if (wall) expect(depth(body, wall), `${it.arch.key} on the way to ${p?.kind} at ${p?.u} after ${s} m`).toBeLessThan(0.05);
          }
        }
      }
    }
  });

  test('has two halves that do not look the same', () => {
    for (const seed of SEEDS) {
      for (const l of stations(seed)) {
        expect(swapped(l, 1)).not.toBe(swapped(l, -1));
        const roofs = extras(l).filter((s) => s.key === 'fuelroof').map((s) => s.tint);
        expect(roofs.length).toBe(2);
        expect(roofs[0]).not.toBe(roofs[1]);
      }
    }
  });

  test.each(kinds)('is where they stop, get out, queue, eat, and drive on again ($grand)', { timeout: 240_000 }, ({ grand, seed }) => {
    const l = stations(seed).find((q) => (q.grand === true) === grand)!;
    const g = beforeStation(seed, l);
    const been = new Set<Obj>();
    const on = new Set<Obj>();
    const seen = new Map<string, number>();
    const sat = new Map<object, number>();
    let [deepest, worst, longest] = [0, 0, 0];
    for (let t = 0; t < 260 && !(t > 150 && on.size > 3 && (seen.get('eats') ?? 0) > 30 && (seen.get('back') ?? 0) > 0); t += DT) {
      g.update(DT, 0, 0);
      const all = g.highway.list.filter((c) => c.active);
      let still = 0;
      for (const c of all) {
        if (c.rest === 'stay') been.add(c.obj);
        if (been.has(c.obj) && !c.way && c.off < 11) on.add(c.obj);
        if (c.way && c.rest !== 'stay' && c.v < 0.05) still++;
        if (c.way) longest = Math.max(longest, c.waits);
        for (const o of all) {
          if (o === c || o.high !== c.high) continue;
          const d = depth(c.box, o.box);
          if (d > deepest) deepest = d;
        }
      }
      worst = Math.max(worst, still);
      for (const q of g.highway.stopovers.guests) {
        seen.set(q.phase, (seen.get(q.phase) ?? 0) + DT);
        if (q.phase === 'eats') sat.set(q, q.t);
        // Nobody on foot is on the carriageways.
        if (q.who) expect(away(l.pts, q.who.obj.x, q.who.obj.z)).toBeGreaterThan(PLATFORM + 2);
      }
    }
    if (process.env.TELL) console.log(`${been.size} vehicles stood there, ${on.size} are on their way again, deepest ${deepest.toFixed(2)} m, at most ${worst} waited and ${longest.toFixed(0)} s, ${sat.size} sat down, ${JSON.stringify([...seen].map(([k, v]) => [k, Math.round(v)]))}`);
    expect(on.size).toBeGreaterThan(1);
    // Whoever has sat down eats up, and nobody is locked in between others.
    const guests = g.highway.stopovers.guests as readonly object[];
    expect(sat.size).toBeGreaterThan(1);
    for (const [q, s] of sat) if (!guests.includes(q)) expect(s).toBeGreaterThan(10.5);
    expect(longest).toBeLessThan(25);
    expect(seen.get('shops') ?? 0).toBeGreaterThan(1);
    expect(deepest).toBeLessThan(0.4);
  });

  test('without its house everybody goes back to their vehicles, and without a vehicle nobody waits for it', { timeout: 120_000 }, () => {
    const { seed } = kinds[1]!;
    const g = beforeStation(seed, stations(seed).find((q) => !q.grand)!);
    const { guests } = g.highway.stopovers;
    for (let t = 0; t < 120 && guests.filter((q) => q.who).length < 4; t += DT) g.update(DT, 0, 0);
    expect(guests.length).toBeGreaterThan(0);
    for (const o of standing(g, 'servicehouse')) g.bodies.add(o);
    const car = guests[0]!.car;
    const c = g.highway.list.find((q) => q.active && q.obj === car)!;
    g.highway.release(c);
    g.world.destroy(car);
    const { serial } = car;
    for (let t = 0; t < 8; t += DT) g.update(DT, 0, 0);
    // They do not go back to where it stood, also those who were inside just then.
    expect(guests.filter((q) => q.car === car && q.serial === serial && q.phase !== 'lost').map((q) => q.phase)).toEqual([]);
    for (let t = 0; t < 70; t += DT) {
      g.update(DT, 0, 0);
      expect(guests.some((q) => q.phase === 'shops' && q.t > 8)).toBe(false);
    }
  });
});

test('motorways have toll gates on their ramps, and expressways have none', () => {
  let [paid, free, signs] = [0, 0, 0];
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    for (let j = -R; j < R; j++) {
      for (let i = -R; i < R; i++) {
        if (plan.macro.highways.passes(i, j).length === 0) continue;
        for (const l of plan.face(i, j).net.lines) {
          if (l.kind === 'fast') for (const dir of [1, -1]) if (gantry(l, dir) >= 0) signs++;
          if (l.kind !== 'ramp' || !l.a.lines.concat(l.b.lines).some((q) => q.kind === 'link')) continue;
          const motorway = rampEnd(l, 'fast')!.lines.some((q) => q.fast === 'motorway');
          const s = toll(l);
          if (!motorway) expect(s).toBe(-1);
          else if (s >= 0) paid++;
          else free++;
          if (s >= 0) expect(Math.min(s, l.length - s)).toBeGreaterThan(19);
        }
      }
    }
  }
  if (process.env.TELL) console.log(`${paid} ramps with a toll gate, ${free} without, ${signs} large signs`);
  expect(paid).toBeGreaterThan(free * 5);
  expect(signs).toBeGreaterThan(4);
});

test('nothing stands on the asphalt', () => {
  const { g } = beside(4, 24, 30);
  const lines = [...g.highway.around(g.hole.x, g.hole.z, 190)];
  let n = 0;
  for (const o of [...g.world.chunks.values()].flatMap((c) => c.objs)) {
    if (!o || ['roadpier', 'roadspan', 'crashrail', 'jersey', 'gallery', 'abutment', 'signbridge'].includes(o.arch.key) || o.base) continue;
    for (const l of lines) {
      if (away(l.pts, o.x, o.z) > PLATFORM - 1) continue;
      // Low things below a bridge are fine: they stand beside the road down there.
      let near = Infinity;
      for (let s = 0; s <= l.length; s += 2) if (bridged(l, s)) near = Math.min(near, Math.hypot(along(l.pts, s)[0] - o.x, along(l.pts, s)[1] - o.z));
      expect(near < PLATFORM + 3 && o.arch.h * o.sy <= HIGH - DECK, `${o.arch.key} at ${o.x.toFixed(0)} ${o.z.toFixed(0)}`).toBe(true);
      n++;
    }
  }
  if (process.env.TELL) console.log(`${n} things below the bridges`);
});

test('the smallest hole gets over a motorway where it lies on its dam', () => {
  const { g: g0, n } = beside(4, 0, 60);
  const f = g0.highway.around(n.x, n.z, 5).find((l) => l.a.id === n.id || l.b.id === n.id)!;
  const [x, z, dx, dz] = along(f.pts, f.a.id === n.id ? 150 : f.length - 150);
  const g = new Game({ seed: 4, x: x - dz * 30, z: z + dx * 30, mass: massFor(0.85), mode: 'sated' });
  g.range = 200;
  g.prepare();
  expect(g.world.land.ground(x, z) - g.world.land.ground(x - dz * 40, z + dx * 40)).toBeGreaterThan(0.6);
  let far = 30;
  for (let t = 0; t < 60 && far > -30; t += DT) {
    g.update(DT, dz, -dx);
    if (g.choice) g.choose(g.choice[0]!);
    far = (g.hole.x - x) * -dz + (g.hole.z - z) * dx;
  }
  expect(far).toBeLessThan(-29);
});

test.each([[0, 1], [1, 0], [0.7, 0.7]])('the smallest hole gets past the bridge of a motorway, heading %f %f', (x, z) => {
  const { g, n } = beside(4, -x * 70, -z * 70);
  const from = [g.hole.x - n.x, g.hole.z - n.z] as const;
  expect(Math.hypot(...from)).toBeGreaterThan(40);
  let far = 0;
  for (let t = 0; t < 70 && far < 60; t += DT) {
    g.update(DT, x, z);
    if (g.choice) g.choose(g.choice[0]!);
    far = (g.hole.x - n.x) * x + (g.hole.z - n.z) * z;
  }
  expect(far).toBeGreaterThan(60);
});

test('traffic flows on it: apart from each other, on the right, and with nothing on two wheels', { timeout: 120_000 }, () => {
  const { g } = beside(4, 24, 30);
  g.range = 240;
  const two = new Set(['cycle', 'racer', 'cargobike', 'motorbike', 'scooter', 'moped', 'tractor']);
  let metres = 0;
  let seconds = 0;
  let lorries = 0;
  let longest = 0;
  let queued = 0;
  let deepest = 0;
  const seen = new Set<Obj>();
  for (let t = 0; t < 90; t += DT) {
    g.update(DT, 0, 0);
    const on = g.highway.list.filter((c) => c.active);
    for (const c of on) {
      metres += c.v * DT;
      seconds += DT;
      // At the end of a ramp one gives way. On the motorway itself there is nothing to wait for.
      if (c.line.kind === 'ramp') queued = Math.max(queued, c.waits);
      else longest = Math.max(longest, c.waits);
      if (!seen.has(c.obj)) {
        seen.add(c.obj);
        expect(two.has(c.obj.arch.key), c.obj.arch.key).toBe(false);
        if (['truck', 'tanker', 'transporter'].includes(c.obj.arch.key)) lorries++;
      }
      if (c.line.kind === 'fast' && !c.bend) expect(c.off).toBeGreaterThan(2);
      for (const o of on) if (o !== c && o.high === c.high) deepest = Math.max(deepest, depth(c.box, o.box));
    }
  }
  if (process.env.TELL) console.log(`${seen.size} vehicles, ${lorries} lorries, ${((metres / seconds) * 3.6).toFixed(0)} km/h, longest wait ${longest.toFixed(1)} s, on a ramp ${queued.toFixed(1)} s, deepest ${deepest.toFixed(2)} m`);
  expect(seen.size).toBeGreaterThan(8);
  expect(lorries).toBeGreaterThan(1);
  expect(metres / seconds).toBeGreaterThan(12);
  expect(longest).toBeLessThan(5);
  expect(queued).toBeLessThan(40);
  expect(deepest).toBeLessThan(0.4);
});

test('there is traffic as well where a wide screen shows all that is close', { timeout: 120_000 }, () => {
  const { g } = beside(4, 81, 65, 6.5);
  g.range = 70;
  const late = new Set<Obj>();
  for (let t = 0; t < 60; t += DT) {
    g.lens.follow(g.hole, DT, 16 / 10);
    g.range = g.lens.range;
    g.update(DT, 0, 0);
    if (t > 30) for (const c of g.highway.list) if (c.active) late.add(c.obj);
  }
  expect(g.range).toBeLessThan(90);
  expect(late.size).toBeGreaterThan(3);
});

test('at rush hour they drive close together and slowly, and still not into each other', { timeout: 120_000 }, () => {
  const { g } = beside(4, 24, 30);
  g.range = 110;
  const mean = (rush: number): [number, number] => {
    let [n, v, steps] = [0, 0, 0];
    for (let t = 0; t < 40; t += DT) {
      g.rush = rush;
      g.update(DT, 0, 0);
      if (t < 20) continue;
      const on = g.highway.list.filter((c) => c.active);
      for (const c of on) for (const o of on) if (o !== c && o.high === c.high) expect(depth(c.box, o.box)).toBeLessThan(0.4);
      steps++;
      n += on.length;
      v += on.reduce((a, c) => a + c.v, 0) / Math.max(1, on.length);
    }
    return [n / steps, v / steps];
  };
  const [few, fast] = mean(0);
  const [many, slow] = mean(24);
  expect(many).toBeGreaterThan(few * 1.4);
  expect(slow).toBeLessThan(fast);
});

test('over the ramps vehicles leave for the road, and come from it', { timeout: 120_000 }, () => {
  const { g } = beside(4, 24, 30);
  g.range = 260;
  let left = 0;
  let came = 0;
  const known = new Set<Obj>(g.highway.list.filter((c) => c.active).map((c) => c.obj));
  for (let t = 0; t < 150 && (left < 1 || came < 1); t += DT) {
    const road = new Set(g.traffic.cars.filter((c) => c.active).map((c) => c.obj));
    g.update(DT, 0, 0);
    for (const c of g.highway.list) {
      if (!c.active || known.has(c.obj)) continue;
      known.add(c.obj);
      if (road.has(c.obj)) came++;
    }
    for (const c of g.traffic.cars) if (c.active && known.has(c.obj) && !road.has(c.obj)) left++;
  }
  expect(came).toBeGreaterThan(0);
  expect(left).toBeGreaterThan(0);
});

test('nobody walks or cycles on it', { timeout: 120_000 }, () => {
  const { g, n } = beside(4, 24, 30);
  const fast = [...g.highway.around(n.x, n.z, 260)];
  expect(fast.length).toBeGreaterThan(0);
  for (let t = 0; t < 60; t += DT) {
    g.update(DT, 0, 0);
    if (Math.round(t / DT) % 10 !== 0) continue;
    for (const o of [...g.people.list, ...g.cycles.list].filter((w) => w.active).map((w) => w.obj)) {
      for (const l of fast) {
        if (away(l.pts, o.x, o.z) > PLATFORM - 1) continue;
        // Below a bridge is the only place where they get to the other side.
        let near = Infinity;
        for (let s = 0; s <= l.length; s += 2) if (bridged(l, s)) near = Math.min(near, Math.hypot(along(l.pts, s)[0] - o.x, along(l.pts, s)[1] - o.z));
        expect(near, `${o.arch.key} at ${o.x.toFixed(0)} ${o.z.toFixed(0)}`).toBeLessThan(PLATFORM + 2);
      }
    }
  }
});
