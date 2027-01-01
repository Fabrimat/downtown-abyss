/**
 * Those who bring things to a door: from the road to the kerb, to the door and back, and what is left when the hole
 * takes one of them. TELL=1 prints how many there were, SEEDS=1,2 takes other cities.
 */
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { vacant } from '../src/render/stage';
import { INSIDE, Round } from '../src/sim/deliveries';
import { Game } from '../src/sim/game';
import { HOLD } from '../src/sim/folk';
import { DROPPED, type Walker } from '../src/sim/people';
import { locate, type Car, type TrafficEnv } from '../src/sim/traffic';
import type { Visit } from '../src/sim/visits';
import { State, type Obj } from '../src/sim/world';
import { massFor } from './places';
import { yardsOf } from './yards';

const DT = 1 / 30;
const TELL = process.env['TELL'] === '1';
const SEEDS = (process.env['SEEDS'] ?? '3,5,8').split(',').map(Number);

function start(seed: number, r = 0.85): Game {
  const game = new Game({ seed, mass: massFor(r), mode: 'sated', cards: false });
  game.range = 90;
  game.prepare();
  return game;
}

/** On two wheels, and all of them. */
const WHEELS: readonly ArchKey[] = ['delivery', 'cycle', 'cargobike'];
const ALL: readonly ArchKey[] = [...WHEELS, 'car', 'van', 'postvan'];

/** Metres by which the ground under a vehicle reaches over the kerb. Below zero it is all on the road. */
function over(r: Round): number {
  const { obj, ride } = r;
  const [, off] = locate(ride.line, obj.x, obj.z);
  return Math.abs(off) + obj.arch.w / 2 - ride.line.half;
}

/** What is wrong with a round right now, or null. */
function wrong(game: Game, r: Round): string | null {
  const { obj, ride, who } = r;
  const { solids, cutter } = game.world;
  const on = game.traffic.saddles.riders.filter((p) => p.carrier === obj).length;
  if (!r.away) return ride.active && ride.obj === obj && WHEELS.includes(obj.arch.key) && on !== 1 ? `${on} people on it` : null;
  if (r.yard) return ride.active && !obj.idle ? 'drives off without anybody in it' : null;
  if (obj.state !== State.Still || !who) return null;
  if (!r.open && r.out > 25) return 'stands at the kerb for too long';
  if (on > 0) return 'somebody sits on it, and it stands there alone';
  if (ride.active || !ride.kept || !obj.idle) return 'its place is not kept, or its lamps are on';
  if (!obj.awaited) return 'others may push it away, and somebody comes back for it';
  if (over(r) > 0.03) return `stands ${over(r).toFixed(2)} m on the pavement`;
  if (!who.active || who.n !== r.n || !who.sent) return null;
  const { x, z } = who.obj;
  if (r.phase !== 'off' && r.phase !== 'on') {
    if (cutter.onRoad(x, z)) return `${r.phase}: walks on the road`;
    const wall = solids.hit(x, z, 0.1);
    if (wall) return `${r.phase}: inside ${wall.o.arch.key}`;
  }
  return null;
}

describe('a round', () => {
  const served = new Map<ArchKey, number>();
  const phases = new Set<string>();

  test.each(SEEDS)('in city %i everybody keeps to the kerb, the pavement and their own feet', { timeout: 240_000 }, (seed) => {
    const game = start(seed);
    const bad = new Map<string, number>();
    const done = new Map<Round, number>();
    for (let k = 0; k < 240 * 30; k++) {
      game.update(DT, 0, 0);
      for (const r of game.deliveries.rounds) {
        const w = wrong(game, r);
        if (w) bad.set(`${r.obj.arch.key}: ${w}`, (bad.get(`${r.obj.arch.key}: ${w}`) ?? 0) + 1);
        phases.add(r.phase);
        // Nobody is at the same door for ever.
        expect(r.away && r.t > 40, `${r.phase} for ${r.t} s`).toBe(false);
        if (r.done > (done.get(r) ?? 0)) served.set(r.obj.arch.key, (served.get(r.obj.arch.key) ?? 0) + 1);
        done.set(r, r.done);
      }
    }
    if (TELL) console.log(seed, game.deliveries.begun, 'rounds', game.deliveries.served, 'doors', [...served], [...bad]);
    expect([...bad]).toEqual([]);
    expect(game.deliveries.served).toBeGreaterThan(3);
    expect(game.deliveries.hosts.length).toBeLessThan(6);
  });

  test('has been seen from the road to the door and back, with every kind of vehicle', () => {
    expect([...phases].sort()).toEqual(['back', 'door', 'go', 'off', 'on', 'ride', 'stop', 'wait']);
    expect([...served.keys()].sort()).toEqual([...ALL].sort());
  });

  test('at the kerb the lamps go dark, and they are on again for the ride', () => {
    const game = start(SEEDS[0]!);
    const { world, deliveries } = game;
    // The renderer only looks at something when it hears that it has moved.
    const dark = new Map<Obj, boolean>();
    const moved = world.stage.moved.bind(world.stage);
    world.stage.moved = (o) => {
      dark.set(o, vacant(o));
      moved(o);
    };
    const seen = new Set<ArchKey>();
    let back = 0;
    let company = 0;
    const out = new Set<Round>();
    for (let k = 0; k < 150 * 30; k++) {
      game.update(DT, 0, 0);
      for (const r of deliveries.rounds) {
        // Somebody stays in the car now and then, and that makes no difference.
        if (r.phase === 'stop' && !r.open) r.obj.riders = 2;
        if (r.away && !r.yard && r.obj.state === State.Still) {
          if (r.obj.riders > 0) company++;
          expect(dark.get(r.obj), `${r.obj.arch.key} ${r.phase}: its lamps are on`).toBe(true);
          seen.add(r.obj.arch.key);
          out.add(r);
        } else if (!r.away && out.delete(r) && r.ride.active) {
          expect(dark.get(r.obj), 'it drives in the dark').toBe(false);
          back++;
        }
      }
    }
    expect(seen.size).toBeGreaterThan(1);
    expect(back).toBeGreaterThan(1);
    expect(company, 'nobody stayed in the car').toBeGreaterThan(0);
  });

  test('goes on after a door: the same person rides on, on the same vehicle', () => {
    const game = start(SEEDS[0]!);
    let one: Round | null = null;
    let who = null;
    for (let k = 0; k < 240 * 30 && !(one && one.phase === 'ride'); k++) {
      game.update(DT, 0, 0);
      one ??= game.deliveries.rounds.find((r) => r.phase === 'go' && r.open) ?? null;
      if (one?.phase === 'go') who = one.who!.obj;
    }
    expect(one).not.toBeNull();
    const { obj, ride } = one!;
    expect(ride.active && !ride.kept && !obj.idle && obj.state === State.Driven).toBe(true);
    expect(game.traffic.saddles.riders.find((p) => p.carrier === obj)).toBe(who);
    expect(game.world.strays).not.toContain(obj);
    const { x, z } = obj;
    // A lorry may stand right beside it at the lights, and nobody waits longer than 14 seconds for a gap.
    for (let k = 0; k < 17 * 30 && Math.hypot(obj.x - x, obj.z - z) <= 3; k++) game.update(DT, 0, 0);
    expect(Math.hypot(obj.x - x, obj.z - z)).toBeGreaterThan(3);
  });
});

/** Whoever is on an errand, and every place that is kept, belongs to somebody. */
function loose(game: Game): string | null {
  const { rounds, hosts } = game.deliveries;
  const { cars, saddles } = game.traffic;
  for (const w of game.people.list) if (w.active && w.sent && !rounds.some((r) => r.who === w && r.n === w.n) && !hosts.some((h) => h.who === w)) return 'somebody waits for ever';
  for (const o of game.world.strays) if (o.awaited && !rounds.some((r) => r.obj === o && r.away)) return 'it waits for nobody';
  for (const c of [...cars, ...game.cycles.list]) {
    if (c.active && c.obj.awaited) return 'it drives, and is still waited for';
    if (c.kept && !rounds.some((r) => r.ride === c && r.away)) return 'a place is kept for nobody';
    if (c.kept && c.active) return 'it drives and stands there';
    if (c.active && c.obj.idle && !('visit' in c && c.visit)) return 'drives without lamps';
    if (c.active && WHEELS.includes(c.obj.arch.key) && !saddles.riders.some((p) => p.carrier === c.obj)) return 'drives without a rider';
  }
  return null;
}

test('a vehicle that somebody comes back for is not cleared away, however much lies around', { timeout: 120_000 }, () => {
  const game = start(1);
  const { world, deliveries } = game;
  let r: Round | undefined;
  for (let k = 0; k < 120 * 30 && !r; k++) {
    game.update(DT, 0, 0);
    r = deliveries.rounds.find((q) => q.away && q.obj.awaited && world.strays.includes(q.obj));
  }
  const { obj } = r!;
  const { x, z } = obj;
  for (let k = 0; k < 120; k++) world.abandon(world.spawn(ARCH.cone, x + 300 + k, z, 0, 1, 1, 1, 0xffffff, State.Still));
  // Nobody sees any of it. First the vehicle is the only one that could go.
  world.hidden = () => true;
  world.tidy((o) => o !== obj);
  expect(world.strays).toContain(obj);
  world.tidy();
  expect(world.strays.length).toBeLessThanOrEqual(80);
  expect(obj.state).toBe(State.Still);
  expect(world.strays).toContain(obj);
  // Once nobody waits for it any more it is like anything else.
  obj.awaited = false;
  world.abandon(world.spawn(ARCH.cone, x + 300, z, 0, 1, 1, 1, 0xffffff, State.Still));
  world.tidy((o) => o !== obj);
  expect(world.strays).not.toContain(obj);
});

type Blow = 'vehicle' | 'rider' | 'fright' | 'landing' | 'pushed';

describe('when something happens', () => {
  const PHASES = ['off', 'go', 'door', 'back', 'wait', 'on'] as const;

  test('to the vehicle or to the rider, on any part of the way, the other one does not wait', { timeout: 240_000 }, () => {
    const left = new Set((['vehicle', 'rider', 'fright', 'landing', 'pushed'] as Blow[]).flatMap((b) => PHASES.map((p) => `${b} ${p}`)));
    const fallen = new Set<string>();
    for (const seed of [1, 8, 11, 5]) {
      if (left.size === 0) break;
      const game = start(seed);
      const { world, people, bodies, deliveries } = game;
      const after: { r: Round; k: number; what: string }[] = [];
      for (let k = 0; k < 300 * 30 && left.size > 0; k++) {
        game.update(DT, 0, 0);
        expect(loose(game)).toBeNull();
        for (const a of after) {
          if (k !== a.k + 2) continue;
          expect(deliveries.rounds.includes(a.r), a.what).toBe(false);
          expect(a.r.ride.kept, a.what).toBe(false);
        }
        for (const r of deliveries.rounds) {
          const what = [...left].find((q) => q.endsWith(` ${r.phase}`));
          if (!what || r.yard || after.some((a) => a.r === r)) continue;
          const w = r.who!;
          left.delete(what);
          after.push({ r, k, what });
          const before = world.strays.length;
          const load = r.load;
          const had = r.carries;
          if (what.startsWith('vehicle')) {
            // The way the hole takes it.
            expect(bodies.add(r.obj)).not.toBeNull();
          } else if (what.startsWith('pushed')) game.traffic.shove(r.obj, 4, 1);
          else if (what.startsWith('rider')) {
            people.release(w);
            world.destroy(w.obj);
          } else if (what.startsWith('landing')) {
            // Something large comes down right there.
            people.shoo(w.obj.x, w.obj.z, 1);
            people.pad.r = 0;
          } else (people as unknown as { scare(w: Walker): void }).scare(w);
          const { obj } = r;
          const unseen = world.hidden(obj.x, obj.z, obj.reach, obj.arch.h * obj.sy);
          game.update(DT, 0, 0);
          const things = bodies.list.filter((b) => b.active && b.obj.arch.key === INSIDE[r.goods]).length;
          if ((what.startsWith('vehicle') || what.startsWith('pushed')) && load > 0) {
            expect(things, what).toBeGreaterThan(0);
            fallen.add(r.goods);
          }
          if (what.startsWith('vehicle')) expect(deliveries.eaten(r.obj)).toBe(load);
          if (what.startsWith('fright') || what.startsWith('landing')) {
            expect(w.mode).toBe('flee');
            // Nobody comes back for it: where nobody sees it, and too much lies around, it may be cleared away at once.
            if (unseen && world.strays.length >= 80 && r.obj.state === State.Gone) break;
            // Its lamps stay off, and the traffic may push it aside.
            expect(r.obj.state).toBe(State.Still);
            expect(r.obj.awaited).toBe(false);
            if (r.obj.riders === 0) expect(vacant(r.obj)).toBe(true);
            if (had && w.obj.held === 0) expect(world.strays.length + things).toBeGreaterThan(before);
          }
          break;
        }
      }
    }
    if (TELL) console.log('not tried', [...left], 'fell out', [...fallen]);
    expect([...left], 'nobody tried these').toEqual([]);
  });

  test.each(['ride', 'stop'] as const)('to one that is on the road (%s), its load falls out, also when another one takes its place in the list at once', (phase) => {
    const kinds = new Set<ArchKey>();
    for (const seed of [1, 8]) {
      const game = start(seed);
      const { traffic, cycles, deliveries, bodies } = game;
      const { envCache: env } = game as unknown as { envCache: TrafficEnv };
      for (let k = 0; k < 120 * 30 && kinds.size < 5; k++) {
        game.update(DT, 0, 0);
        const r = deliveries.rounds.find((q) => q.phase === phase && q.load > 0 && q.ride.active && !kinds.has(q.obj.arch.key) && !('visit' in q.ride && q.ride.visit));
        if (!r) continue;
        const { ride, obj, load, goods } = r;
        // The way the hole takes it.
        if (!bodies.add(obj)) continue;
        if ('lane' in ride) traffic.release(ride);
        else cycles.release(ride);
        // No other place is free, so the next one that comes gets this one.
        const others = [...traffic.cars, ...cycles.list].filter((c) => !c.active && !c.kept && c !== ride);
        for (const c of others) c.kept = true;
        for (let n = 0; n < 4000 && !ride.active; n++) {
          if ('lane' in ride) traffic.spawn(env, 0.12);
          else (cycles as unknown as { spawn(e: TrafficEnv, from: number): number }).spawn(env, 0.12);
        }
        for (const c of others) c.kept = false;
        if (!ride.active) continue;
        kinds.add(obj.arch.key);
        const lie = (): number => bodies.list.filter((b) => b.active && b.obj.arch.key === INSIDE[goods]).length;
        const had = lie();
        game.update(DT, 0, 0);
        expect(lie(), `${obj.arch.key} with ${load} ${goods}`).toBeGreaterThan(had);
        expect(deliveries.eaten(obj)).toBe(load);
        expect(deliveries.rounds).not.toContain(r);
      }
    }
    expect(kinds.size).toBeGreaterThan(2);
  });

  test('something else that gets the object of a vehicle that is gone does not belong to the round', () => {
    const game = start(1);
    const { world, deliveries } = game;
    let r: Round | undefined;
    for (let k = 0; k < 120 * 30 && !r; k++) {
      game.update(DT, 0, 0);
      r = deliveries.rounds.find((q) => q.phase === 'go' && !q.yard && q.load > 0);
    }
    const { obj, who, ride } = r!;
    const { arch, x, z } = obj;
    world.destroy(obj);
    // The next thing of the same kind, somewhere else.
    const next = world.spawn(arch, x + 6, z + 6, 0, 1, 1, 1, 0xffffff, State.Still);
    expect(next).toBe(obj);
    world.abandon(next);
    expect(deliveries.eaten(next)).toBe(0);
    game.update(DT, 0, 0);
    expect(deliveries.rounds).not.toContain(r);
    expect(ride.kept).toBe(false);
    expect(who!.sent).toBe(false);
    expect(deliveries.eaten(next)).toBe(0);
  });

  test('the place of a vehicle whose driver is at a door is not given to a car from a ferry', () => {
    const game = start(SEEDS[0]!);
    const { world, traffic, deliveries } = game;
    let r: Round | undefined;
    for (let k = 0; k < 240 * 30 && !r; k++) {
      game.update(DT, 0, 0);
      r = deliveries.rounds.find((q) => q.phase === 'go' && !q.yard && traffic.cars.some((c) => c === q.ride));
    }
    const { obj, ride } = r!;
    // Nobody else has a place to give.
    const free = traffic.cars.filter((c) => !c.active && !c.kept && c !== ride);
    for (const c of free) c.active = true;
    const comes = (): boolean => {
      for (const line of world.cutter.lines(obj.x, obj.z)) {
        if (line.kind !== 'street') continue;
        for (let s = 12; s < line.length - 12; s += 6) {
          const e = { line, dir: 1, s };
          const [x, z, dx, dz] = traffic.lane(e, ARCH.car.w);
          const o = world.spawn(ARCH.car, x, z, Math.atan2(dx, dz), 1, 1, 1, 0xffffff, State.Driven);
          if (traffic.join(o, e, 0)) return true;
          world.destroy(o);
        }
      }
      return false;
    };
    expect(comes(), 'it has taken the only place, which is not free').toBe(false);
    expect(ride.kept && !ride.active).toBe(true);
    // With another place there is a way in, so it was not for want of room on the road.
    const other = free[0] ?? traffic.cars.find((c) => c.active && c.obj !== obj)!;
    other.active = false;
    expect(comes()).toBe(true);
    expect(other.active).toBe(true);
    expect(ride.active).toBe(false);
  });

  /** Somebody with a parcel, in a city where so many things lie around already. */
  function laden(things: number): { game: Game; w: Walker; lying(): number } {
    const game = start(3);
    const { world, people } = game;
    const lying = (): number => world.strays.filter((o) => o.held > 0 && o.arch.cat === 'street').length;
    for (const o of world.strays.filter((q) => q.held > 0)) world.destroy(o);
    for (let k = 0; k < things; k++) {
      const o = world.spawn(ARCH.parcel, game.hole.x + 20 + k, game.hole.z + 20, 0, 1, 1, 1, 0xffffff, State.Still);
      o.held = HOLD.parcel;
      world.abandon(o);
    }
    const w = people.detail(world.spawn(ARCH.person, game.hole.x + 15, game.hole.z + 15, 0, 1, 1, 1, 0xffffff, State.Driven));
    w.obj.held = HOLD.parcel;
    return { game, w, lying };
  }

  test('a box that is put down lies there, however much people have dropped already', () => {
    const { game, w, lying } = laden(DROPPED);
    const n = lying();
    game.people.put(w);
    expect(w.obj.held).toBe(HOLD.none);
    expect(lying()).toBe(n + 1);
    for (let k = 0; k < 60; k++) game.update(DT, 0, 0);
    expect(lying()).toBe(n + 1);
    expect(game.world.strays.filter((o) => o.arch === ARCH.parcel && o.held > 0 && o.y > 0.01)).toEqual([]);
  });

  test('boxes at doors do not keep people from dropping things when they run', () => {
    const { game, w } = laden(0);
    const { people } = game;
    for (let k = 0; k < DROPPED + 4; k++) {
      w.obj.held = HOLD.parcel;
      people.put(w);
      // It has landed by the time the next one comes.
      for (const t of (people as unknown as { tosses: { obj: Obj | null }[] }).tosses) t.obj = null;
    }
    w.obj.held = HOLD.parcel;
    w.sent = false;
    (people as unknown as { fling(w: Walker, v: number): void }).fling(w, 1);
    expect(w.obj.held).toBe(HOLD.none);
  });

  test('a hole that hunts them leaves nobody behind who waits', () => {
    const game = start(1, 1.7);
    let caught = 0;
    let prey: Obj | null = null;
    let since = 0;
    const { hole, deliveries } = game;
    const eaten = deliveries.eaten.bind(deliveries);
    deliveries.eaten = (o) => {
      const n = eaten(o);
      if (n > 0) caught++;
      return n;
    };
    for (let k = 0; k < 150 * 30; k++) {
      // One of them until it is gone, also when its rider has run away.
      if (!prey || prey.state === State.Gone || (since += DT) > 12) {
        const far = (r: Round): number => Math.hypot(r.obj.x - hole.x, r.obj.z - hole.z);
        prey = [...deliveries.rounds].filter((r) => r.away && r.open).sort((p, q) => far(p) - far(q))[0]?.obj ?? null;
        since = 0;
      }
      const d = prey ? Math.max(1, Math.hypot(prey.x - hole.x, prey.z - hole.z)) : 1;
      game.update(DT, prey ? (prey.x - hole.x) / d : 0, prey ? (prey.z - hole.z) / d : 0);
      expect(loose(game)).toBeNull();
    }
    if (TELL) console.log('caught with something in the box', caught);
    expect(caught).toBeGreaterThan(0);
  });
});

test('a run that is put away in the middle of a delivery goes on without it', () => {
  const game = start(1);
  for (let k = 0; k < 120 * 30 && !game.deliveries.rounds.some((r) => r.phase === 'go'); k++) game.update(DT, 0, 0);
  expect(game.deliveries.rounds.some((r) => r.phase === 'go')).toBe(true);
  const again = new Game({ seed: 1, from: game.freeze(12) });
  again.range = 90;
  again.prepare();
  for (let k = 0; k < 40 * 30; k++) {
    again.update(DT, 0, 0);
    expect(loose(again)).toBeNull();
  }
  expect(again.deliveries.begun).toBeGreaterThan(0);
});

describe('a car park', () => {
  test('whoever stands in a space close to a door walks there and back, and the car waits for them', { timeout: 240_000 }, () => {
    const places = [1, 2].flatMap((seed) => yardsOf(seed).filter((k) => k.block.use === 'retail' && k.drives.length > 0).slice(0, 4).map((g) => ({ seed, g })));
    let one: Round | null = null;
    let visit: Visit | null = null;
    let riders = 0;
    const phases: string[] = [];
    let tried = 0;
    // Not every space has a free way to a door, so it may take more than one car park.
    for (const { seed, g } of places) {
      if (one && one.done > 0 && !one.away) break;
      tried++;
      one = null;
      const { yard } = g;
      const [gate] = g.drives;
      const f = Math.sign((yard.x - gate!.aisle[0]!) * -yard.uz + (yard.z - gate!.aisle[1]!) * yard.ux) || 1;
      const game = new Game({ seed, x: yard.x - yard.uz * f * 48, z: yard.z + yard.ux * f * 48, mass: massFor(0.85), mode: 'sated', cards: false });
      game.range = 110;
      game.prepare();
      for (let k = 0; k < 150 * 30 && !(one && one.done > 0 && !one.away); k++) {
        game.update(DT, 0, 0);
        const { rounds } = game.deliveries;
        // That one had no time for a door, or no way to one, or has not got in at all.
        if (one?.phase === 'ride' && one.done === 0 && (one.been || (one.ride as Car).visit !== visit)) one = null;
        const c = game.traffic.cars.find((q) => q.active && q.visit?.phase === 'in' && q.visit.stand?.kind === 'space' && !rounds.some((r) => r.ride === q));
        if (c && !one) {
          visit = c.visit;
          riders = c.obj.riders;
          c.errand = true;
          one = new Round(c, c.obj, 'pizza', 2, c.top, true);
          one.line = c.line;
          rounds.push(one);
          phases.length = 0;
        }
        if (!one) continue;
        if (phases[phases.length - 1] !== one.phase) phases.push(one.phase);
        expect(wrong(game, one)).toBeNull();
        if (one.away) {
          expect(one.yard).toBe(true);
          expect(one.ride.active && one.ride.v === 0).toBe(true);
          // Nobody else gets out for a stroll, and the car waits for the one with the box.
          expect(visit!.driver).toBeNull();
          expect(visit!.phase).toBe('stay');
          expect(visit!.aside).toBe(Math.max(0, riders - 1));
        }
      }
    }
    if (TELL) console.log('car parks tried', tried, 'of', places.length);
    expect(phases).toEqual(['ride', 'off', 'go', 'door', 'back', 'wait', 'on', 'ride']);
    expect(one!.load).toBe(1);
    // As many as have come.
    expect(visit!.aside + one!.obj.riders).toBe(Math.max(1, riders));
  });
});

describe('the time of day', () => {
  test('there is most to do at noon and in the evening', () => {
    const game = start(SEEDS[0]!);
    const c = game.traffic.cars.find((q) => q.active && q.obj.arch.key === 'delivery') ?? game.traffic.cars.find((q) => q.active && q.obj.arch.key === 'car')!;
    const { deliveries, world } = game;
    const at = (hour: number): number => {
      world.hour = hour;
      const before = deliveries.begun;
      for (let k = 0; k < 300; k++) {
        c.fresh = true;
        deliveries.update(0, { x: 0, z: 0, r: 1, time: 0, range: 90, tick: 0, railClosed: () => false });
      }
      return deliveries.begun - before;
    };
    const [morning, noon, afternoon, evening, night] = [0.1, 0.25, 0.45, 0.6, 0.85].map(at) as [number, number, number, number, number];
    expect(Math.min(noon, evening)).toBeGreaterThan(Math.max(morning, afternoon, night) * 1.15);
    expect(night).toBeGreaterThan(0);
  });

  test('nobody brings a parcel in the dark', { timeout: 240_000 }, () => {
    const hours = (phase: number): Map<string, number> => {
      const goods = new Map<string, number>();
      for (const seed of SEEDS) {
        const game = start(seed);
        const known = new Set<Round>();
        for (let k = 0; k < 60 * 30; k++) {
          game.time += ((phase - game.dayPhase + 1) % 1) * 180;
          game.update(DT, 0, 0);
          for (const r of game.deliveries.rounds) {
            if (known.has(r)) continue;
            known.add(r);
            // Those of the first picture set out at another hour.
            if (k > 0) goods.set(r.goods, (goods.get(r.goods) ?? 0) + 1);
          }
        }
      }
      return goods;
    };
    const [day, dark] = [hours(0.4), hours(0.7)];
    if (TELL) console.log('by day', [...day], 'in the dark', [...dark]);
    expect(day.get('parcels') ?? 0, 'by day there are some').toBeGreaterThan(2);
    expect([...dark.values()].reduce((a, b) => a + b, 0), 'somebody is still out in the dark').toBeGreaterThan(5);
    expect(dark.get('parcels') ?? 0).toBe(0);
    expect(dark.get('bread') ?? 0).toBe(0);
  });
});
