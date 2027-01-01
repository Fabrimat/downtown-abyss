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
import { everything, messina, parts } from './cities';
const all = parts();
const plan = new RealPlan(messina, 7, false, all);
const nodes = [...new Set(everything(plan).net.lines.filter(railed).flatMap((l) => [l.a, l.b]))];
/** The crossing of the viale south of Piazza Cairoli that the tests look at. */
const at = nodes.find((n) => Math.hypot(n.x - 33, n.z - 869) < 3)!;

describe('the light where a street cuts the tracks', () => {
  test('stands at every such crossing: one for the tram on each side, beside its tracks', () => {
    const cutter = new Cutter(plan, new Land(plan));
    let crossings = 0;
    for (const n of nodes) {
      const j = cutter.junction(n);
      const ways = j.arms.filter((a) => a.line.foot && railed(a.line));
      if (!j.signal || ways.length === 0) continue;
      crossings++;
      const posts = fillNode(j);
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

  test('keeps cars off the tracks while a tram passes, and lets both through', { timeout: 600_000 }, () => {
    const way = at.lines.find((l) => l.profile === 'promenade')!;
    const [, , ux, uz] = along(way.pts, way.a === at ? 1 : way.length - 1);
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [at.x + 45, at.z], mode: 'sated' });
    game.range = 220;
    game.prepare();
    const home = { x: game.hole.x, z: game.hole.z };
    /** Along the tracks and across them, from the middle of the crossing. */
    const local = (x: number, z: number): [number, number] => [(x - at.x) * ux + (z - at.z) * uz, (z - at.z) * ux - (x - at.x) * uz];
    const sides = new Map<object, number>();
    const passed = (who: object, side: number): boolean => {
      const old = sides.get(who);
      sides.set(who, Math.sign(side));
      return old !== undefined && old !== Math.sign(side);
    };
    let [onTracks, passing, cars, trams, hits, run] = [0, 0, 0, 0, 0, 0];
    const flown = new Set<object>();
    const junction = game.world.cutter.junction(at);
    const tramGroup = junction.arms.find((a) => a.line.foot)!.group;
    let late = 0;
    for (let k = 0; k < 360 * 30; k++) {
      Object.assign(game.hole, home);
      game.hole.vx = game.hole.vz = 0;
      game.attention = 0;
      game.update(1 / 30, 0, 0);
      if (game.choice) game.decline();
      // The first minute for the traffic to fill the streets, then five to look.
      if (k < 60 * 30) continue;
      const coaches = game.trams.list.filter((q) => q.active).flatMap((q) => q.coaches.map((c) => ({ q, c })));
      let now = false;
      for (const { q, c } of coaches) {
        const [s, v] = local(c.box.x, c.box.z);
        if (Math.abs(v) > 6) continue;
        // Over the street. One that only comes up to its light brakes in front of it.
        if (q.v > 0.3 && Math.abs(s) - c.box.hd < 3.6) now = true;
        if (Math.abs(s) < 20 && passed(c, s)) trams++;
      }
      if (now) passing++;
      for (const c of game.traffic.cars) {
        if (!c.active) continue;
        const [s, v] = local(c.box.x, c.box.z);
        if (Math.abs(s) > 12 || Math.abs(v) > 25) continue;
        if (Math.abs(v) < 12 && passed(c, v)) cars++;
        const reach = Math.abs(c.box.fz * ux - c.box.fx * uz) * c.box.hd + c.box.hw;
        if (now && Math.abs(v) - reach < 3.6) onTracks++;
        // Nor is anybody still there when the tram has its white bar, also when none has come yet.
        if (signalPhase(game.seed, junction.clock, game.time) === tramGroup && Math.abs(v) - reach < 3) late++;        for (const { c: coach } of coaches) if (depth(c.box, coach.box) > 0.05) hits++;
      }
      // Whoever a vehicle runs into flies.
      for (const w of game.people.list) {
        if (!w.active || w.mode !== 'fly' || flown.has(w)) continue;
        flown.add(w);
        const [s, v] = local(w.obj.x, w.obj.z);
        if (Math.abs(s) < 20 && Math.abs(v) < 25) run++;
      }
    }
    console.log({ onTracks, late, hits, run, passing, trams, cars });
    expect({ onTracks, late, hits, run }).toEqual({ onTracks: 0, late: 0, hits: 0, run: 0 });
    expect(passing).toBeGreaterThan(100);
    expect(trams).toBeGreaterThan(10);
    expect(cars).toBeGreaterThan(15);
  });
});
