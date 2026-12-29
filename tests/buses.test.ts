/** Bus lines on the plan, and lights that only work while they stand. */
import { describe, expect, test } from 'vitest';
import { routeOf, stopsOn } from '../src/sim/plan/buses';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along } from '../src/sim/plan/shape';
import { ride } from '../src/sim/plan/streets';
import { signalPhase } from '../src/sim/signals';
import { World } from '../src/sim/world';
import { SHELTER, edge } from '../src/sim/plan/bays';
import { DT, driver, empty, signalJunctions, walker } from './places';

const SEEDS = (process.env.SEEDS ?? '7,11,1234,31').split(',').map(Number);

describe.each(SEEDS)('bus lines of world %i', (seed) => {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const routes = [];
  for (let j = -2; j < 2; j++) for (let i = -2; i < 2; i++) routes.push(routeOf(plan, plan.face(i, j)));
  const lines = routes.filter((r) => r !== null);

  test('are closed loops on real roads, without turning back', () => {
    expect(lines.length).toBeGreaterThan(3);
    for (const r of lines) {
      r.legs.forEach((l, k) => {
        const next = r.legs[(k + 1) % r.legs.length]!;
        expect(ROADS[l.line.kind] && l.line.kind !== 'lane').toBe(true);
        expect((l.dir > 0 ? l.line.b : l.line.a) === (next.dir > 0 ? next.line.a : next.line.b), `leg ${k}`).toBe(true);
        expect(l.line !== next.line, 'turns back').toBe(true);
      });
    }
  });

  test('have stops all along, not too close together', () => {
    let far = 0;
    for (const r of lines) {
      const stops: number[] = [];
      let s = 0;
      r.legs.forEach((l, k) => {
        for (const e of [l.line.a, l.line.b]) cutter.junction(e);
        if (r.calls.has(k) && stopsOn(plan, l.line).some((q) => q.side === l.dir)) stops.push(s + l.line.length / 2);
        s += l.line.length;
      });
      expect(stops.length, `line ${r.number} of ${Math.round(s)} m`).toBeGreaterThan(1);
      stops.forEach((p, k) => {
        if (k > 0) expect(p - stops[k - 1]!).toBeGreaterThan(70);
        far = Math.max(far, k > 0 ? p - stops[k - 1]! : 0);
      });
    }
    if (process.env.TELL) console.log(seed, lines.map((r) => `${r.number}: ${r.legs.length} legs ${Math.round(r.legs.reduce((n, l) => n + l.line.length, 0))} m ${r.calls.size} stops`).join('; '), 'widest gap', Math.round(far));
  });

  test('have every stop where the plan says, and none anywhere else', () => {
    let seen = 0;
    for (const r of lines.slice(0, 4)) {
      for (const k of [...r.calls].slice(0, 3)) {
        const { line } = r.legs[k]!;
        for (const e of [line.a, line.b]) cutter.junction(e);
        for (const q of stopsOn(plan, line)) {
          const [x, z, dx, dz] = along(line.pts, q.s);
          const island = cutter.bays(line).some((b) => b.side === q.side && b.island);
          const o = q.side * (island ? edge(line) + SHELTER : line.half + 2.15);
          const tile = cutter.cut(Math.floor((x - dz * o) / 56), Math.floor((z + dx * o) / 56));
          expect(tile.stops.some((t) => t.line === line && t.side === q.side), `line ${r.number}`).toBe(true);
          for (const t of tile.stops) if (!t.tram) expect(stopsOn(plan, t.line).some((p) => p.side === t.side)).toBe(true);
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(3);
  });
});

/** Follows one bus around its whole line, with the city loaded around it. */
function tour(seed: number): { calls: number; on: number; off: number; legs: number; of: number; stuck: number; skipped: boolean } {
  const world = new World(seed);
  let route = null;
  for (let r = 0; r < 4 && !route; r++) {
    for (let j = -r; j <= r && !route; j++) for (let i = -r; i <= r && !route; i++) {
      const q = routeOf(world.plan, world.plan.face(i, j));
      if (q && q.calls.size > 4 && q.calls.size < 12) route = q;
    }
  }
  if (!route) throw new Error('no short bus line here');
  const start = route.legs[0]!;
  const [x, z] = ride(start.line, start.dir, start.line.length / 2, 0);
  const game = empty({ seed, x: x + 60, z });
  // Its own plan has its own copies of the same lines.
  const line = game.world.cutter.lines(x, z).find((l) => l.id === start.line.id)!;
  const bus = driver(game, 'bus', line, start.dir, line.length / 2, line.lanes - 1);
  const own = game.world.cutter.buses(line).find((w) => w.route.number === route.number && w.route.legs[w.leg]!.dir === start.dir)!;
  // It has just chosen a way like any car. A bus with a line looks again.
  Object.assign(bus, own, { tint: 0, next: null });
  game.people.target = 0;
  game.traffic.target = 0;
  const out = { calls: 0, on: 0, off: 0, legs: 0, of: own.route.legs.length, stuck: 0, skipped: true };
  const served = new Set<unknown>();
  let still = 0;
  let gone: unknown = null;
  let riders = bus.obj.riders;
  let leg = bus.leg;
  for (let t = 0; t < 1500 && out.legs < out.of; t += DT * 2) {
    const o = bus.obj;
    game.hole.x = o.x + 60;
    game.hole.z = o.z + 10;
    game.world.stream(o.x, o.z, 130, 2);
    for (const c of game.world.chunks.values()) for (const h of c.halts) {
      if (h.kind !== 'bus' || served.has(h) || Math.hypot(h.x - o.x, h.z - o.z) > 90) continue;
      served.add(h);
      // The hole takes the third one, just before anybody comes.
      if (served.size === 9) {
        gone = h;
        game.world.destroy(h.chunk.objs[h.item]!);
        continue;
      }
      for (let k = 0; k < 2; k++) {
        const w = walker(game, h.x + k * h.ux, h.z + k * h.uz);
        w.halt = h;
        w.place = h.claim(k);
        w.tx = w.obj.x;
        w.tz = w.obj.z;
      }
    }
    const env = { x: game.hole.x, z: game.hole.z, r: 0.1, time: t, range: 170, tick: game.tick + Math.round(t / DT), railClosed: () => false };
    const was = bus.dwell;
    // Nobody loses patience here: this is about the bus.
    for (const w of game.people.list) if (w.active && w.mode === 'queue') w.timer = 60;
    game.traffic.update(DT * 2, env);
    game.people.update(DT * 2, env);
    expect(bus.active, 'the bus is still there').toBe(true);
    if (was < 0 && bus.dwell >= 0) {
      out.calls++;
      if (bus.halt === gone) out.skipped = false;
    }
    if (o.riders > riders) out.on += o.riders - riders;
    else out.off += riders - o.riders;
    ({ riders } = o);
    if (bus.doors > 0.05) expect(bus.v, 'stands while the doors are open').toBeLessThan(0.05);
    if (bus.leg !== leg) {
      if (bus.leg >= 0) out.legs++;
      ({ leg } = bus);
    }
    still = bus.v < 0.05 ? still + DT * 2 : 0;
    out.stuck = Math.max(out.stuck, still);
  }
  return out;
}

test.each([7, 1234])('a bus of world %i drives its whole line, with people getting on and off, and passes a stop that was eaten', (seed) => {
  const t = tour(seed);
  if (process.env.TELL) console.log(JSON.stringify(t));
  expect(t.legs).toBe(t.of);
  expect(t.calls).toBeGreaterThan(3);
  expect(t.on).toBeGreaterThan(5);
  expect(t.off).toBeGreaterThan(5);
  expect(t.skipped).toBe(true);
  expect(t.stuck).toBeLessThan(60);
}, 120_000);

describe('traffic lights', () => {
  /** A junction with lights and a steady stream of cars from every side. */
  const busy = (seed: number, dark: readonly number[], seconds: number): { crashes: number; red: number[]; through: number[]; longest: number } => {
    const [node] = signalJunctions(new World(seed), 1);
    const game = empty({ seed, x: node!.x + 45, z: node!.z + 45 });
    const { world, traffic } = game;
    const j = world.cutter.junction([...world.cutter.lines(node!.x, node!.z)].flatMap((l) => [l.a, l.b]).find((n) => n.id === node!.id)!);
    for (const c of [...world.chunks.values()]) for (const s of c.data.signals) if (s.node === j.node && dark.includes(s.arm)) world.destroy(c.objs[s.item]!);
    const red = j.arms.map(() => 0);
    const through = j.arms.map(() => 0);
    const was = new Map<unknown, boolean>();
    let longest = 0;
    const still = new Map<unknown, number>();
    for (let k = 0; k < seconds / DT / 2; k++) {
      const time = k * DT * 2;
      if (k % 45 === 0) {
        const a = j.arms[(k / 45) % j.arms.length]!;
        const dir = a.start ? -1 : 1;
        const s = Math.max(a.line.length - a.clear - 26, a.line.length * 0.3);
        if (traffic.cars.every((c) => !c.active || c.line !== a.line || c.dir !== dir || Math.abs(c.s - s) > 8)) driver(game, 'car', a.line, dir, s);
      }
      traffic.target = 0;
      traffic.update(DT * 2, { x: node!.x + 45, z: node!.z + 45, r: 0.1, time, range: 70, tick: k, railClosed: () => false });
      for (const c of traffic.cars) {
        if (!c.active) {
          was.delete(c);
          still.delete(c);
          continue;
        }
        // Whoever is parked in a yard does not wait.
        const wait = c.v < 0.05 && !c.inside ? (still.get(c) ?? 0) + DT * 2 : 0;
        still.set(c, wait);
        longest = Math.max(longest, wait);
        const inside = c.turn >= 0 && c.ahead === j.node;
        if (inside && was.get(c) === false) {
          const n = j.arms.findIndex((a) => a.line === c.line && a.start === c.dir < 0);
          through[n]!++;
          if (signalPhase(seed, j.node.id, time) !== j.arms[n]!.group && signalPhase(seed, j.node.id, time - 1.5) !== j.arms[n]!.group) red[n]!++;
        }
        was.set(c, inside);
      }
    }
    return { crashes: traffic.crashes, red, through, longest };
  };

  test('that stand are obeyed, and nobody crashes', () => {
    for (const seed of [3, 11]) {
      const r = busy(seed, [], 600);
      if (process.env.TELL) console.log('lit', JSON.stringify(r));
      expect(r.crashes).toBe(0);
      expect(r.red.every((n) => n === 0)).toBe(true);
      expect(Math.min(...r.through)).toBeGreaterThan(5);
    }
  }, 120_000);

  test('that are gone release only their own approach', () => {
    const r = busy(3, [0], 600);
    if (process.env.TELL) console.log('one gone', JSON.stringify(r));
    expect(r.red[0]).toBeGreaterThan(5);
    expect(Math.max(...r.red.slice(1))).toBe(0);
  }, 120_000);

  test('that are all gone lead to a crash now and then, and the junction clears again', () => {
    let crashes = 0;
    for (const seed of [3, 11]) {
      const r = busy(seed, [0, 1, 2, 3], 600);
      if (process.env.TELL) console.log('dark', JSON.stringify(r));
      crashes += r.crashes;
      // One accident takes a quarter of a minute, and now and then there are a few in a row.
      expect(r.longest).toBeLessThan(120);
      expect(Math.min(...r.through)).toBeGreaterThan(10);
    }
    // Twenty minutes at a crowded junction.
    expect(crashes).toBeGreaterThan(3);
    expect(crashes).toBeLessThan(60);
  }, 120_000);
});
