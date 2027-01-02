/** Where a street of Messina cuts the tracks beside the people on foot: one light for cars, people and the tram. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { fillNode } from '../src/sim/plan/fill';
import { Land } from '../src/sim/plan/land';
import { RealPlan } from '../src/sim/plan/real';
import { along } from '../src/sim/plan/shape';
import { railed } from '../src/sim/plan/tracks';
import { signalPhase } from '../src/sim/signals';
import type { Obj } from '../src/sim/world';
import { everything, messina, parts } from './cities';
const all = parts();
const plan = new RealPlan(messina, 7, false, all);
const nodes = [...new Set(everything(plan).net.lines.filter(railed).flatMap((l) => [l.a, l.b]))];
/** The crossing of the viale south of Piazza Cairoli that the tests look at. */
const at = nodes.find((n) => Math.hypot(n.x - 33, n.z - 869) < 3)!;

/** One car post and one tram post of the crossing, swallowed. */
function swallow(game: Game): void {
  const world = game.world;
  const j = world.cutter.junction(at);
  const lamps = (world as unknown as { lamps: Map<number, { chunk: { objs: (Obj | null)[] }; item: number }> }).lamps;
  for (const foot of [false, true]) {
    const k = j.arms.findIndex((a) => !!a.line.foot === foot);
    const l = lamps.get(at.id * 8 + k)!;
    world.destroy(l.chunk.objs[l.item]!);
    expect(world.lit(at, k)).toBe(false);
  }
}

/** Six minutes at the crossing, the first of them to fill the streets. */
function run(broken: boolean) {
  const way = at.lines.find((l) => l.profile === 'promenade')!;
  const [, , ux, uz] = along(way.pts, way.a === at ? 1 : way.length - 1);
  const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [at.x + 45, at.z], mode: 'sated' });
  game.range = 220;
  game.prepare();
  const home = { x: game.hole.x, z: game.hole.z };
  if (broken) swallow(game);
  /** Along the tracks and across them, from the middle of the crossing. */
  const local = (x: number, z: number): [number, number] => [(x - at.x) * ux + (z - at.z) * uz, (z - at.z) * ux - (x - at.x) * uz];
  const sides = new Map<object, number>();
  const passed = (who: object, side: number): boolean => {
    const old = sides.get(who);
    sides.set(who, Math.sign(side));
    return old !== undefined && old !== Math.sign(side);
  };
  /** Seconds that somebody has been at the same place. */
  const still = new Map<object, { x: number; z: number; since: number }>();
  const stood = (who: object, x: number, z: number): number => {
    const old = still.get(who);
    if (!old || Math.hypot(x - old.x, z - old.z) > 1.5) {
      still.set(who, { x, z, since: game.time });
      return 0;
    }
    return game.time - old.since;
  };
  let [onTracks, late, passing, cars, trams, hits, ran, walked, stoodCar, stoodTram, stoodWalker] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const flown = new Set<object>();
  const junction = game.world.cutter.junction(at);
  const tramGroup = junction.arms.find((a) => a.line.foot)!.group;
  for (let k = 0; k < 360 * 30; k++) {
    Object.assign(game.hole, home);
    game.hole.vx = game.hole.vz = 0;
    game.attention = 0;
    game.update(1 / 30, 0, 0);
    if (game.choice) game.decline();
    if (k < 60 * 30) continue;
    const coaches = game.trams.list.filter((q) => q.active).flatMap((q) => q.coaches.map((c) => ({ q, c })));
    let now = false;
    for (const { q, c } of coaches) {
      const [s, v] = local(c.box.x, c.box.z);
      // Near the crossing, and not at a stop.
      if (Math.abs(v) < 6 && Math.abs(s) < 30 && q.dwell < 0) stoodTram = Math.max(stoodTram, stood(c, c.box.x, c.box.z));
      else still.delete(c);
      if (Math.abs(v) > 6) continue;
      // Over the street. One that only comes up to its light brakes in front of it.
      if (q.v > 0.3 && Math.abs(s) - c.box.hd < 3.6) now = true;
      if (Math.abs(s) < 20 && passed(c, s)) trams++;
    }
    if (now) passing++;
    for (const c of game.traffic.cars) {
      if (!c.active) continue;
      const [s, v] = local(c.box.x, c.box.z);
      if (Math.abs(s) > 12 || Math.abs(v) > 25) {
        still.delete(c);
        continue;
      }
      if (Math.abs(v) < 12 && passed(c, v)) cars++;
      stoodCar = Math.max(stoodCar, stood(c, c.box.x, c.box.z));
      const reach = Math.abs(c.box.fz * ux - c.box.fx * uz) * c.box.hd + c.box.hw;
      if (now && Math.abs(v) - reach < 3.6) onTracks++;
      // Nor is anybody still there when the tram has its white bar, also when none has come yet.
      if (signalPhase(game.seed, junction.clock, game.time) === tramGroup && Math.abs(v) - reach < 3) late++;
      for (const { c: coach } of coaches) if (depth(c.box, coach.box) > 0.05) hits++;
    }
    for (const w of game.people.list) {
      if (!w.active || w.mode === 'fly' || w.over?.id !== at.id) still.delete(w);
      else {
        const [s, v] = local(w.obj.x, w.obj.z);
        // Over the tracks.
        if (Math.abs(v) < 4 && Math.abs(s) < 20 && passed(w, v)) walked++;
        stoodWalker = Math.max(stoodWalker, stood(w, w.obj.x, w.obj.z));
      }
      // Whoever a vehicle runs into flies.
      if (!w.active || w.mode !== 'fly' || flown.has(w)) continue;
      flown.add(w);
      const [s, v] = local(w.obj.x, w.obj.z);
      if (Math.abs(s) < 20 && Math.abs(v) < 25) ran++;
    }
  }
  return { onTracks, late, hits, ran, passing, trams, cars, walked, stoodCar, stoodTram, stoodWalker };
}

describe('the light where a street cuts the tracks', () => {
  test('stands at every such crossing: one for the tram on each side, beside its tracks', () => {
    const cutter = new Cutter(plan, new Land(plan));
    let crossings = 0;
    for (const n of nodes) {
      const j = cutter.junction(n);
      const ways = j.arms.filter((a) => a.line.foot && railed(a.line));
      if (!j.signal || ways.length === 0) continue;
      crossings++;
      const posts = fillNode(j).filter((p) => p.item.arch !== ARCH.walklight);
      for (const p of posts) {
        const arm = j.arms[p.arm]!;
        const tram = ways.includes(arm);
        expect(p.item.arch === ARCH.tramlight, `${n.x},${n.z}`).toBe(tram);
        if (!tram) continue;
        // Clear of the trams, and not on the street.
        const [x, z] = [p.item.x - n.x, p.item.z - n.z];
        expect(Math.abs(x * arm.dz - z * arm.dx)).toBeCloseTo(4.4);
        expect(x * arm.dx + z * arm.dz).toBeGreaterThan(3.6 + 0.5);
      }
      expect(posts.filter((p) => p.item.arch === ARCH.tramlight)).toHaveLength(ways.length);
    }
    expect(crossings).toBeGreaterThanOrEqual(10);
  });

  test('has a head for people at both ends of every zebra that the people of the avenue use', () => {
    const cutter = new Cutter(plan, new Land(plan));
    let crossings = 0;
    for (const n of nodes) {
      const j = cutter.junction(n);
      if (!j.signal || !j.arms.some((a) => a.line.profile === 'promenade' && railed(a.line))) continue;
      crossings++;
      const streets = j.arms.filter((a) => !a.inner && !a.line.foot);
      const heads = fillNode(j).filter((p) => p.item.arch === ARCH.walklight);
      expect(heads, `${n.x},${n.z}`).toHaveLength(2 * streets.length);
      for (const p of heads) {
        const a = j.arms[p.arm]!;
        const [x, z] = [p.item.x - n.x, p.item.z - n.z];
        // On the pavement, at the end of the stripes that cross the street in front of its stop line.
        expect(Math.abs(x * a.dz - z * a.dx)).toBeCloseTo(a.half + 0.6);
        expect(Math.abs(x * a.dx + z * a.dz - (a.clear - 1.3))).toBeLessThanOrEqual(1.01);
      }
    }
    expect(crossings).toBe(10);
  });

  test('keeps cars off the tracks while a tram passes, and lets all through', { timeout: 600_000 }, () => {
    const seen = run(false);
    console.log(seen);
    expect(seen).toMatchObject({ onTracks: 0, late: 0, hits: 0, ran: 0 });
    expect(seen.passing).toBeGreaterThan(100);
    expect(seen.trams).toBeGreaterThan(10);
    // Five minutes at one crossing: from one seed to the next 15 to 28 of them arrive. That none is held for ever is below.
    expect(seen.cars).toBeGreaterThan(10);
    expect(seen.walked).toBeGreaterThan(0);
    for (const s of [seen.stoodCar, seen.stoodTram, seen.stoodWalker]) expect(s).toBeLessThan(180);
  });

  test('goes on sensibly when a car post and a tram post have been swallowed', { timeout: 600_000 }, () => {
    const seen = run(true);
    console.log(seen);
    expect(seen.hits).toBe(0);
    expect(seen.trams).toBeGreaterThan(10);
    expect(seen.cars).toBeGreaterThan(15);
    for (const s of [seen.stoodCar, seen.stoodTram, seen.stoodWalker]) expect(s).toBeLessThan(180);
  });
});
