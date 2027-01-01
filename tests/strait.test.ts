/** The harbour of the real Messina: its ferries land at real quays and sail out into the Strait. */
import { describe, expect, it } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { QUEUE, type Mover } from '../src/sim/boarding';
import { Box, cover, depth } from '../src/sim/boxes';
import { Ferries, LAY } from '../src/sim/ferries';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Item } from '../src/sim/plan/fill';
import type { Route } from '../src/sim/plan/ferries';
import { RealPlan } from '../src/sim/plan/real';
import { along, away, inside, lengthOf } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';
import { State } from '../src/sim/world';
import { messina as map, parts, sheets } from './cities';
import { massFor } from './places';

const SEED = 7;
const STEP = 1 / 30;
const all = parts();
const city = (of = all): RealPlan => new RealPlan(map, SEED, false, of);
const plan = city();
const routes = plan.macro.routes(0, 0);

/** What stands within so many metres of a place. */
function around(game: Game, x: number, z: number, by: number): Item[] {
  const out: Item[] = [];
  for (let i = Math.floor((x - by) / CH); i <= (x + by) / CH; i++) for (let j = Math.floor((z - by) / CH); j <= (z + by) / CH; j++) out.push(...game.world.cutter.cut(i, j).items);
  return out.filter((q) => Math.hypot(q.x - x, q.z - z) < by);
}

/** A small hole on the water beside a berth, so many seconds before its ferry lands. */
function open({ id, from: b, to, pts }: Route, before: number, of = all): Game {
  const clock = new Ferries(SEED);
  const lies = (t: number): boolean => clock.call({ id, from: b.id, to: to.id, pts }, t, 0)!.berth === b.id;
  let t = 100;
  while (lies(t)) t++;
  while (!lies(t)) t++;
  const game = new Game({ seed: SEED, plan: city(of), x: b.x + b.dx * 45 + b.dz * 40, z: b.z + b.dz * 45 - b.dx * 40, mass: massFor(1), mode: 'sated', hooks: NO_HOOKS });
  game.time = t - before;
  game.lens.follow(game.hole, 0, 390 / 844);
  game.range = game.lens.range;
  game.prepare();
  return game;
}

function run(game: Game, seconds: number, each: () => unknown): void {
  const env = { x: game.hole.x, z: game.hole.z, r: 0.1, range: game.range, time: game.time };
  for (let t = 0; t < seconds; t += STEP) {
    env.time += STEP;
    game.ferries.update(STEP, env);
    game.boats.update(STEP, env);
    if (each() === true) break;
  }
  game.time = env.time;
}

describe('the ways over the Strait', () => {
  const { world } = new Game({ seed: SEED, plan });

  it('there are two, from the harbour out to the open sea', () => {
    expect(routes.map((r) => r.from.id)).toEqual([1, 2]);
    for (const { from, to } of routes) {
      expect(inside(map.fence, from.x + from.dx * 20, from.z + from.dz * 20)).toBe(true);
      expect(to.sea).toBe(true);
      expect(away([...map.fence, map.fence[0]!, map.fence[1]!], to.x, to.z), 'far behind the border').toBeGreaterThan(350);
    }
  });

  it('a ship has deep water below all of it, on the whole way', () => {
    const dry: string[] = [];
    for (const { id, pts } of routes) {
      const long = lengthOf(pts);
      for (let s = 5; s < long - 5; s += 4) {
        const [x, z, dx, dz] = along(pts, s);
        for (const w of [-1, 0, 1]) {
          // The slip is made for the bow, which touches its sides.
          const by = w * (ARCH.carferry.w / 2 - (s < 12 ? 1 : 0));
          const [px, pz] = [x - dz * by, z + dx * by];
          if (world.land.ground(px, pz) > (s < 40 ? -0.1 : -1.2)) dry.push(`${id} after ${s} m at ${px.toFixed()},${pz.toFixed()}`);
        }
      }
    }
    expect(dry).toEqual([]);
  });

  it('two ferries that meet pass each other', () => {
    const [a, b] = routes as [Route, Route];
    for (let s = 0; s < lengthOf(b.pts); s += 5) {
      const [x, z] = along(b.pts, s);
      expect(away(a.pts, x, z), `after ${s} m`).toBeGreaterThan(ARCH.carferry.w * 2 + 6);
    }
  });

  it('there are no buoys in it, neither those of the border nor others', () => {
    const buoys = plan.fence.posts.filter((p) => p.arch === ARCH.buoy);
    expect(buoys.length).toBeGreaterThan(50);
    for (const { pts } of routes) for (const p of buoys) expect(away(pts, p.x, p.z)).toBeGreaterThan(ARCH.carferry.w / 2 + 2);
  });
});

describe('the quays', () => {
  const game = new Game({ seed: SEED, plan });

  it.each(routes.map((r) => r.from))('berth $id has its bridge, cars that wait and a place to buy a ticket, and nothing stands in anything else', (b) => {
    const all = around(game, b.x - b.dx * 35, b.z - b.dz * 35, 70);
    const at = (q: Item): [number, number] => [(q.x - b.x) * b.dx + (q.z - b.z) * b.dz, (q.z - b.z) * b.dx - (q.x - b.x) * b.dz];
    const here = all.filter((q) => at(q)[0] > -60 && Math.abs(at(q)[1]) < 15);
    expect(here.filter((q) => q.arch === ARCH.linkspan).length).toBe(1);
    expect(here.filter((q) => QUEUE.has(q.arch.key)).length).toBeGreaterThan(5);
    expect(here.filter((q) => q.arch === ARCH.kiosk).length).toBeGreaterThan(0);
    expect(here.filter((q) => q.folk && !q.folk.day).length).toBeGreaterThan(1);
    const box = (q: Item): Box => {
      const o = new Box();
      Object.assign(o, { x: q.x, z: q.z, fx: Math.sin(q.yaw), fz: Math.cos(q.yaw), hw: (q.arch.w * q.sx) / 2, hd: (q.arch.d * q.sz) / 2 });
      return o;
    };
    const bad: string[] = [];
    const solid = all.filter((q) => q.arch.cat !== 'people' && !q.on && q.arch.w * q.arch.d > 0.5);
    for (const p of here) for (const q of solid) if (p !== q && solid.includes(p) && depth(box(p), box(q)) > 0.05) bad.push(`${p.arch.key} in ${q.arch.key} at ${at(p).map((v) => v.toFixed(1)).join()}`);
    expect(bad).toEqual([]);
  });

  it('they are the same whether their neighbours are there or not', () => {
    const whole = city();
    whole.around(-3000, -3000, 3000, 3000);
    const { cutter } = new Game({ seed: SEED, plan: whole }).world;
    for (const { from: b } of routes) {
      for (const u of [4, 30, 64]) {
        const [i, j] = [Math.floor((b.x - b.dx * u) / CH), Math.floor((b.z - b.dz * u) / CH)];
        const show = (c: typeof cutter): string => JSON.stringify([c.cut(i, j).items.map((q) => [q.arch.key, q.x, q.z, q.yaw, q.tint]), c.lines(b.x - b.dx * u, b.z - b.dz * u).flatMap((l) => c.drives(l)).map((d) => [d.line.id, d.side, d.s])]);
        expect(show(new Game({ seed: SEED, plan: city() }).world.cutter), `berth ${b.id}, ${u} m inland`).toBe(show(cutter));
      }
    }
  });

  it('the way in from the road lies right behind the long quay', () => {
    const b = routes[0]!.from;
    const block = plan.around(b.x, b.z, b.x, b.z).flatMap((f) => f.net.blocks).find((q) => inside(q.pts, b.x - b.dx * 20, b.z - b.dz * 20))!;
    const { drives } = game.world.cutter.fill(block, plan.areaOf(block));
    expect(drives.some((d) => Math.hypot((d.to[0]! + d.to[2]!) / 2 - (b.x - b.dx * 62), (d.to[1]! + d.to[3]!) / 2 - (b.z - b.dz * 62)) < 5)).toBe(true);
  });
});

describe('a ferry', () => {
  it.each(routes)('of route $id lands, others go aboard, and it sails out of the harbour', { timeout: 180_000 }, (r) => {
    const game = open(r, 40);
    const { boarding } = game.ferries;
    const seen = new Set<Mover>();
    const came = new Set<Mover>();
    const faults = new Set<string>();
    const [one, two] = [new Box(), new Box()];
    let [down, sailed] = [false, false];
    run(game, 200, () => {
      const s = game.ferries.ships.find((q) => q.route.id === r.id)!;
      if (s.obj && s.berth === r.from.id && s.ramp === 1) {
        down = true;
        // The far end of the ramp lies on the bridge, in the middle of it.
        const f = s.flaps[0]!;
        const { x, z, dx, dz } = r.from;
        expect((f.x - x) * dx + (f.z - z) * dz - f.arch.d / 2).toBeLessThan(-0.5);
        expect(Math.abs((f.x - x) * dz - (f.z - z) * dx)).toBeLessThan(0.2);
      }
      if (down && s.berth === null) sailed = true;
      for (const m of boarding.movers) {
        if (m.exit) {
          came.add(m);
          // The road goes past behind the yard. Nobody on foot goes further than the pavement on this side of it.
          const { line } = m.exit;
          if (m.walks && away(line.pts, m.obj.x, m.obj.z) < line.half) faults.add('walks on the road');
        }
        else if (m.on) seen.add(m);
        if (m.fall >= 0) faults.add('falls');
        for (const q of boarding.movers) if (q !== m && depth(cover(m.obj, one), cover(q.obj, two)) > 0.05) faults.add(`${m.obj.arch.key} in ${q.obj.arch.key}`);
      }
      return sailed;
    });
    expect([...faults]).toEqual([]);
    expect(down, 'its ramp was down').toBe(true);
    expect(sailed, 'it sailed').toBe(true);
    expect([...seen].filter((m) => !m.walks).length, 'cars aboard').toBeGreaterThan(3);
    expect([...seen].filter((m) => m.walks).length, 'people aboard').toBeGreaterThan(0);
    if (r.id !== 1) return;
    // The long quay has a road behind it.
    expect([...came].filter((m) => !m.walks).length, 'cars ashore').toBeGreaterThan(1);
    expect([...came].filter((m) => m.walks).length, 'people ashore').toBeGreaterThan(1);
    expect(boarding.movers.filter((m) => m.exit && !m.walks).length, 'all of them have found their way into the traffic').toBe(0);
  });

  it('comes and goes while the land at its berth has not arrived, and nobody boards until it has', { timeout: 180_000 }, () => {
    const r = routes[0]!;
    const b = r.from;
    const yard = [b.x - 100, b.z - 100, b.x + 100, b.z + 100] as const;
    const missing = sheets.flatMap((_, n) => (city(parts(sheets.flatMap((_, k) => (k === n ? [] : [k])))).here(...yard) ? [] : [n]));
    expect(missing.length).toBeGreaterThan(0);
    const some = parts(sheets.flatMap((_, k) => (missing.includes(k) ? [] : [k])));
    const game = open(r, 40, some);
    const { boarding, timetable } = game.ferries;
    const s = game.ferries.ships.find((q) => q.route.id === r.id)!;
    let [lay, most] = [0, 0];
    const visit = (seconds: number): void => run(game, seconds, () => {
      if (s.berth === b.id) lay += STEP;
      most = Math.max(most, boarding.movers.length);
      return lay > 0 && s.berth === null;
    });
    visit(150);
    expect(lay, 'it lay there').toBeGreaterThan(LAY / 2);
    expect(s.berth, 'and has sailed').toBeNull();
    expect(most).toBe(0);
    expect(timetable.closed(b.id), 'nobody has eaten its berth').toBe(false);
    for (const n of missing) some.take(n, sheets[n]!);
    game.prepare();
    // The next time.
    while (timetable.call(s.crossing, game.time + 40, 0)!.berth !== b.id) game.time++;
    lay = 0;
    visit(200);
    expect(most).toBeGreaterThan(3);
  });

  it.each(routes.map((r) => [r.from.id, r] as const))('lands at berth %i without waiting long, as no boat is caught between it and the quay', { timeout: 180_000 }, (_, { id, from: b, to, pts }) => {
    const clock = new Ferries(SEED);
    const lies = (t: number): boolean => clock.call({ id, from: b.id, to: to.id, pts }, t, 0)!.berth === b.id;
    let t = 100;
    for (let n = 0; n < 4; n++) {
      while (lies(t)) t++;
      while (!lies(t)) t++;
      // The whole city moves this time. The hole is on the quay, beside the way of the cars.
      const game = new Game({ seed: SEED, plan: city(), x: b.x - b.dx * 7 + b.dz * 17, z: b.z - b.dz * 7 - b.dx * 17, mass: massFor(3), mode: 'sated', hooks: NO_HOOKS });
      const { hole, mass } = game;
      const { x, z } = hole;
      game.time = t - 40;
      game.lens.follow(hole, 0, 1.5);
      game.range = game.lens.range;
      game.prepare();
      const ship = game.ferries.ships.find((s) => s.route.id === id)!;
      while (ship.berth !== b.id && game.time < t + 100) {
        Object.assign(hole, { x, z });
        game.mass = mass;
        if (game.choice) game.decline();
        game.update(STEP, 0, 0);
      }
      expect(game.time - t, `the landing at ${t}`).toBeLessThan(30);
    }
  });

  it('a passer-by beside the exit does not join the queue or keep passengers aboard', () => {
    const route = routes[0]!;
    const b = route.from;
    const game = open(route, 5);
    // Within walking distance of the ramp, well outside the lane used to disembark.
    const x = b.x - b.dx * 40 + b.dz * 19;
    const z = b.z - b.dz * 40 - b.dx * 19;
    const chunk = game.world.chunkAt(x, z)!;
    const walker = game.world.spawn(ARCH.person, x, z, 0, 1, 1, 1, 0, State.Still);
    walker.chunk = chunk;
    walker.index = chunk.data.items.push({ arch: ARCH.person, x, z, yaw: 0, sx: 1, sy: 1, sz: 1, tint: 0 }) - 1;
    chunk.objs[walker.index] = walker;
    const came = new Set<Mover>();
    run(game, 14, () => {
      for (const m of game.ferries.boarding.movers) {
        expect(m.obj === walker).toBe(false);
        if (m.exit) came.add(m);
      }
    });
    expect([...came].some((m) => m.walks)).toBe(true);
    expect([...came].some((m) => !m.walks)).toBe(true);
  });

  it.each([1, 3, 8, 10, 12])('they come ashore too when others stand about far behind the quay, seed %i', { timeout: 60_000 }, (seed) => {
    const { id, from: b, to, pts } = routes[0]!;
    const clock = new Ferries(seed);
    const lies = (at: number): boolean => clock.call({ id, from: b.id, to: to.id, pts }, at, 0)!.berth === b.id;
    let t = 200;
    // By day, when most of them are out.
    do {
      while (lies(t)) t++;
      while (!lies(t)) t++;
    } while (t % 180 > 60 || t % 180 < 5);
    const game = new Game({ seed, plan: new RealPlan(map, seed, false, all), x: b.x - b.dx * 7 + b.dz * 17, z: b.z - b.dz * 7 - b.dx * 17, mass: massFor(3), mode: 'sated', hooks: NO_HOOKS });
    game.time = t - 5;
    game.lens.follow(game.hole, 0, 1.5);
    game.range = game.lens.range;
    game.prepare();
    const came = new Set<Mover>();
    run(game, 14, () => {
      for (const m of game.ferries.boarding.movers) if (m.exit) came.add(m);
    });
    expect([...came].filter((m) => !m.walks).length, 'cars').toBeGreaterThan(1);
    expect([...came].filter((m) => m.walks).length, 'people').toBeGreaterThan(1);
  });

  it('stays out at sea for a while, without letting down its ramp, and comes back', () => {
    const r = routes[0]!;
    const game = open(r, 40);
    const s = game.ferries.ships.find((q) => q.route.id === r.id)!;
    const clock = game.ferries.timetable;
    let away = 0;
    for (let k = 0; k < 900; k++) {
      const c = clock.call(s.crossing, game.time + k, 1)!;
      if (c.berth === r.to.id) away++;
    }
    expect(away).toBeGreaterThan(LAY - 3);
    // Somebody who looks there sees a ship with both ramps up.
    const { ferries } = game;
    const lies = (t: number): boolean => new Ferries(SEED).call(s.crossing, t, 0)!.berth === r.to.id;
    let t = game.time;
    while (!lies(t)) t++;
    const env = { x: r.to.x, z: r.to.z, r: 0.1, range: 400, time: t + 10 };
    game.world.hidden = () => true;
    for (let k = 0; k < 60; k++) {
      env.time += STEP;
      ferries.update(STEP, env);
    }
    expect(s.obj).not.toBeNull();
    expect(s.berth).toBe(r.to.id);
    // Upright, the middle of a ramp is far above its hinge.
    for (const f of s.flaps) expect(f!.y).toBeGreaterThan(ARCH.ferryflap.d / 2);
  });
});
