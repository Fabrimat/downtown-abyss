/** Ambulances, police and fire engines: they come for a reason, get through, and never block the city. */
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { ARCH } from '../src/sim/archetypes';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS } from '../src/sim/rules';
import type { Service } from '../src/sim/services';
import type { Car } from '../src/sim/traffic';
import { State, type Obj } from '../src/sim/world';
import type { ModeId } from '../src/sim/modes';

const DT = 1 / 30;
const massFor = (r: number): number => GROWTH_BASE * (Math.pow(r / START_RADIUS, 1 / GROWTH_POWER) - 1);

function city(seed: number, r = 2, mode: ModeId = 'sated'): Game {
  const game = new Game({ seed, mass: massFor(r), mode });
  // Without a camera everything would be out of sight.
  const step = game.update.bind(game);
  game.update = (dt, x, z) => {
    step(dt, x, z);
    look(game, dt);
  };
  look(game, 0);
  game.prepare();
  return game;
}

function look(game: Game, dt: number): void {
  game.lens.follow(game.hole, dt, 390 / 844);
  game.range = game.lens.range;
}

/** A car that stands in the picture after an accident. */
function accident(game: Game): Car[] {
  const mid = game.traffic.cars.filter((c) => c.active && c.turn < 0 && !c.route && !c.duty && game.lens.sees(c.obj.x, c.obj.z, 0, 1) && Math.hypot(c.obj.x - game.hole.x, c.obj.z - game.hole.z) > 12);
  const a = mid[0];
  if (!a) return [];
  a.crash = 14;
  a.v = 0;
  return [a];
}

/** The same with whoever drives past next. */
function soon(game: Game): Car[] {
  for (let t = 0; t < 60; t += DT) {
    const wrecks = accident(game);
    if (wrecks.length > 0) return wrecks;
    game.update(DT, 0, 0);
  }
  throw new Error('nobody drives past');
}

describe.each([7, 21, 11, 5])('city %i', (seed) => {
  test('an ambulance gets to an accident, and the road is free again soon after', { timeout: 60_000 }, () => {
    const game = city(seed);
    for (let t = 0; t < 4; t += DT) game.update(DT, 0, 0);
    const called: Service[] = [];
    // Somebody else may have an accident of their own meanwhile, and gets an ambulance for it.
    let others = 0;
    game.hooks = { ...game.hooks, called: (w) => called.push(w), crashed: () => others++ };
    const wrecks = soon(game);
    const [x, z] = [wrecks[0]!.obj.x, wrecks[0]!.obj.z];
    let arrived = Infinity;
    let started = Infinity;
    for (let t = 0; t < 60 || (others > 0 && game.services.jobs.length > 0 && t < 150); t += DT) {
      game.attention = 0;
      game.update(DT, 0, 0);
      const c = game.traffic.cars.find((k) => k.active && k.obj.arch.key === 'ambulance' && k.duty);
      if (c && started === Infinity) started = t;
      if (c?.duty?.there && arrived === Infinity) {
        arrived = t;
        // As far as a crew walks at most, when the road is blocked.
        expect(Math.hypot(c.obj.x - x, c.obj.z - z)).toBeLessThan(49);
        const tell = (k: Car | null): string => (k ? `${k.obj.arch.key} on ${k.line.id % 1000} dir ${k.dir} at ${k.s.toFixed(1)} of ${k.line.length.toFixed(0)}, turn ${k.turn.toFixed(1)} of ${k.turnLen.toFixed(1)}, pull ${k.pull.toFixed(1)}, crash ${k.crash.toFixed(1)}` : 'nobody');
        // With the hole right in front of it, or half a lane beside its way, there is no way on, not even out of a junction.
        const barred = Math.hypot(c.obj.x - game.hole.x, c.obj.z - game.hole.z) < game.hole.r + c.len / 2 + 2;
        if (!barred) expect(c.turn, `it blocks the junction: ${tell(c)}, behind ${tell(c.foe)}, for ${tell(wrecks[0]!)}`).toBeLessThan(0);
      }
    }
    expect(new Set(called)).toEqual(new Set(['ambulance']));
    expect(called.length).toBeLessThanOrEqual(1 + others);
    if (process.env['TELL']) console.log(seed, 'started', started.toFixed(1), 'arrived', arrived.toFixed(1));
    expect(wrecks.every((c) => c.crash <= 0)).toBe(true);
    expect(game.services.jobs.length).toBe(0);
    expect(game.traffic.cars.some((c) => c.active && c.duty !== null)).toBe(false);
  });

  test('a fire is put out, by them or by the hole', { timeout: 60_000 }, () => {
    const game = city(seed, 6);
    const ends: string[] = [];
    game.hooks = { ...game.hooks, doused: (_f, by) => ends.push(by) };
    const burn = (): void => {
      const o = game.world.spawn(ARCH.factory, game.hole.x + 30, game.hole.z + 6, 0, 1, 1, 1, 0xffffff, State.Still);
      game.services.collapse(o);
      game.world.destroy(o);
    };
    burn();
    const f = game.services.fires.find((k) => k.active)!;
    for (let t = 0; t < 70 && f.active; t += DT) {
      game.attention = 0;
      game.update(DT, 0, 0);
    }
    expect(f.active).toBe(false);
    expect(ends).toEqual(['engine']);
    if (process.env['TELL']) console.log(seed, 'fire', ends.join());
    for (let t = 0; t < 25; t += DT) game.update(DT, 0, 0);
    burn();
    const g = game.services.fires.find((k) => k.active)!;
    for (let t = 0; t < 1; t += DT) game.update(DT, 0, 0);
    expect(g.lit).toBe(true);
    game.hole.x = g.x;
    game.hole.z = g.z;
    game.update(DT, 0, 0);
    expect(g.active).toBe(false);
    expect(ends.at(-1)).toBe('hole');
  });
});

/** A hole that wanders through town, with an accident every now and then. */
function* trip(seed: number, seconds: number): Generator<{ game: Game; t: number; before: ReadonlySet<Car> }> {
  const game = city(seed, 2.4);
  let next = 3;
  for (let t = 0; t < seconds; t += DT) {
    if (t > next && t < seconds - 45 && accident(game).length > 0) next += 20;
    game.attention = 0;
    game.mass = massFor(2.4);
    const before = new Set(game.traffic.cars.filter((c) => c.active));
    game.update(DT, 0.35 * Math.sin(t / 7 + seed), 0.35 * Math.cos(t / 9 + seed * 2));
    if (game.choice) game.choose(game.choice[0]!);
    yield { game, t, before };
  }
}

/** Is a siren right beside a car on the same road, or nose to nose with it? */
function passed(game: Game, c: Car): boolean {
  return game.traffic.cars.some((s) => {
    if (!s.active || !s.rushing || s.line !== c.line) return false;
    if (s === c.foe && s.dir !== c.dir) return true;
    const d = s.dir === c.dir ? c.s - s.s : c.line.length - c.s - s.s;
    const half = (c.len + s.len) / 2 + 2;
    return d > -half - 1 && d < half + 6;
  });
}

test('they get through, never come out of nothing, and nobody stands aside for long', { timeout: 240_000 }, () => {
  const ends = { calls: 0, there: 0, lost: 0, late: 0 };
  let longest = 0;
  for (const seed of [3, 7, 8, 11, 14, 21, 42, 77]) {
    const calls = new Map<object, { car: Car; there: boolean; still: number }>();
    const aside = new Map<Car, number>();
    const alone = new Map<Car, number>();
    for (const { game, before } of trip(seed, 110)) {
      for (const c of game.traffic.cars) {
        if (c.active && c.aside && c.v < 0.05) aside.set(c, (aside.get(c) ?? 0) + DT);
        else aside.delete(c);
        const long = aside.get(c) ?? 0;
        // After nine seconds only until the siren that is coming past has gone, for whoever drives off then gets in its way.
        if (long > 9.5 && !passed(game, c)) {
          const gone = (alone.get(c) ?? 0) + DT;
          alone.set(c, gone);
          // It takes them a moment to see that it has gone.
          expect(gone, `city ${seed}: a ${c.obj.arch.key} stands aside for ${long.toFixed(1)} s, and nobody comes past`).toBeLessThan(0.2);
        } else alone.delete(c);
        expect(long).toBeLessThan(20);
        if (!c.active || !c.duty) continue;
        if (!before.has(c)) expect(game.world.hidden(c.obj.x, c.obj.z, 0, 1)).toBe(true);
        const call = calls.get(c.duty) ?? { car: c, there: false, still: 0 };
        calls.set(c.duty, call);
        call.there ||= c.duty.there;
        call.still = c.v < 0.3 && !call.there ? call.still + DT : 0;
        longest = Math.max(longest, call.still);
      }
      for (const [duty, call] of calls) {
        // On the road until it is there, unless the hole gets it or leaves it behind.
        if (call.car.active && call.car.duty === duty) continue;
        calls.delete(duty);
        ends.calls++;
        if (call.there) ends.there++;
        else if (!call.car.active || call.car.duty) ends.lost++;
        else ends.late++;
      }
    }
  }
  if (process.env['TELL']) console.log(ends, 'longest stop', longest.toFixed(1));
  expect(ends.calls).toBeGreaterThan(15);
  expect(ends.there).toBeGreaterThan(ends.calls * 0.65);
  expect(ends.late).toBeLessThanOrEqual(ends.calls * 0.12);
});

test('vehicles do not drive through each other, however urgent it is', { timeout: 240_000 }, () => {
  let worst = 0;
  let where = '';
  let driven = 0;
  let touching = 0;
  for (const seed of [3, 7, 9, 12, 15, 21, 42, 77]) {
    for (const { game, t } of trip(seed, 90)) {
      const on = game.traffic.cars.filter((c) => c.active);
      for (const c of on) {
        if (!c.duty) continue;
        driven += DT;
        const other = on.reduce<Car | null>((most, o) => (o !== c && overlap(c, o) > (most ? overlap(c, most) : 0) ? o : most), null);
        const deep = other ? overlap(c, other) : 0;
        // Mirrors may touch when a truck stands beside a siren in the middle of the road.
        if (deep > 0.6) touching += DT;
        if (deep > worst) {
          worst = deep;
          where = `city ${seed} at ${t.toFixed(1)} s: ${[c, other!].map((o) => `${o.obj.arch.key} v ${o.v.toFixed(1)} side ${o.side.toFixed(1)} turn ${o.turn} crash ${o.crash.toFixed(1)} at ${o.obj.x.toFixed(1)}, ${o.obj.z.toFixed(1)} to ${o.yaw.toFixed(2)}`).join(' and ')}`;
        }
      }
    }
  }
  if (process.env['TELL']) console.log('overlap', worst.toFixed(2), where, 'seconds', touching.toFixed(1), 'of', driven.toFixed(0));
  expect(worst, where).toBeLessThan(1.3);
  expect(touching / driven).toBeLessThan(0.01);
});

/** How far two vehicles are inside each other, in metres: the smallest way apart. */
function overlap(a: Car, b: Car): number {
  let least = Infinity;
  const dx = b.obj.x - a.obj.x;
  const dz = b.obj.z - a.obj.z;
  if (Math.hypot(dx, dz) > 9) return 0;
  for (const c of [a, b]) {
    for (const [ux, uz] of [[Math.sin(c.yaw), Math.cos(c.yaw)], [Math.cos(c.yaw), -Math.sin(c.yaw)]] as const) {
      const half = (k: Car): number => Math.abs(Math.sin(k.yaw) * ux + Math.cos(k.yaw) * uz) * (k.len / 2) + Math.abs(Math.cos(k.yaw) * ux - Math.sin(k.yaw) * uz) * (k.obj.arch.w / 2);
      least = Math.min(least, half(a) + half(b) - Math.abs(dx * ux + dz * uz));
    }
  }
  return Math.max(0, least);
}

// In about one city of thirty the hole closes the road to the fire, and the engine does not get past the queue in front of it.
test('the engine never waits for somebody who waits for it, and gets its fire out', { timeout: 120_000 }, () => {
  const ends = [4, 5, 6, 10, 14, 18, 21, 23].map(burn);
  const told = JSON.stringify(ends);
  expect(ends.filter((e) => e.end === 'engine').length, told).toBeGreaterThan(6);
  for (const e of ends) if (e.end === 'engine') expect(e.longest, told).toBeLessThan(10);
});

/** A house near the hole burns. Who put it out, and how long did the engine stand on its way? */
function burn(seed: number): { seed: number; end: string; longest: number } {
  const game = city(seed, 6);
  let end = '';
  game.hooks = { ...game.hooks, doused: (_f, who) => void (end = who) };
  const o = game.world.spawn(ARCH.factory, game.hole.x + 30, game.hole.z + 6, 0, 1, 1, 1, 0xffffff, State.Still);
  game.services.collapse(o);
  game.world.destroy(o);
  let still = 0;
  let longest = 0;
  for (let t = 0; t < 70 && !end; t += DT) {
    game.attention = 0;
    game.update(DT, 0, 0);
    const job = game.services.jobs.find((j) => j.what === 'engine');
    still = job && !job.duty.there && job.car.v < 0.3 ? still + DT : 0;
    longest = Math.max(longest, still);
  }
  return { seed, end, longest };
}

test('a fire is put out although the hole blocks the road', { timeout: 120_000 }, () => {
  // In all of these the engine once stood in front of the hole until the fire was out by itself.
  const cases: [seed: number, r: number][] = [[3, 3.8], [6, 3.8], [10, 3.8], [12, 3.8], [13, 3.8], [16, 3.8], [17, 3.8], [2, 7], [7, 7], [14, 7], [15, 7]];
  const by: string[] = [];
  for (const [seed, r] of cases) {
    const game = city(seed, r);
    let done = '';
    game.hooks = { ...game.hooks, doused: (_f, who) => void (done = who) };
    for (let t = 0; t < 4; t += DT) game.update(DT, 0, 0);
    let best: Obj | null = null;
    for (const c of game.world.chunks.values()) {
      for (const o of c.objs) {
        if (o?.arch.cat !== 'buildings') continue;
        const d = Math.hypot(o.x - game.hole.x, o.z - game.hole.z);
        if (d > r + 7 && d < 34 && game.lens.sees(o.x, o.z, 0, 0) && (!best || o.need > best.need)) best = o;
      }
    }
    // Some cities have nothing there that could burn.
    if (!best) continue;
    for (let k = 0; k < 60 && !game.services.fires.some((f) => f.active); k++) game.services.collapse(best);
    game.world.destroy(best);
    for (let t = 0; t < 70 && !done; t += DT) game.update(DT, 0, 0);
    by.push(done);
  }
  expect(by.filter((who) => who === 'engine').length, by.join(' ')).toBeGreaterThanOrEqual(by.length - 1);
  expect(by.length).toBeGreaterThanOrEqual(8);
});

test('the police come when the file grows, look on, and keep it open', { timeout: 60_000 }, () => {
  const game = city(7, 2.4, 'hungry');
  let watched = 0;
  let most = 0;
  for (let t = 0; t < 80; t += DT) {
    game.attention = 2.6;
    game.hunger = 100;
    game.update(DT, 0, 0);
    if (game.services.watched) watched += DT;
    most = Math.max(most, game.traffic.cars.filter((c) => c.active && c.obj.arch.key === 'police' && c.duty).length);
  }
  expect(most).toBe(1);
  expect(watched).toBeGreaterThan(8);
  game.attention = 0;
  for (let t = 0; t < 1; t += DT) game.update(DT, 0, 0);
  expect(game.services.watched).toBe(false);
});

test('a patrol that cannot get any nearer looks on from where it stands', { timeout: 60_000 }, () => {
  // In all of these it once stood behind a house or in a junction for as long as it lasted.
  for (const [seed, r] of [[2, 2.5], [11, 2.5], [9, 6], [16, 6]] as const) {
    const game = city(seed, r, 'hungry');
    let t = 0;
    for (; t < 90 && !game.services.watched; t += DT) {
      game.attention = 3;
      game.hunger = 90;
      game.update(DT, 0, 0);
      if (game.choice) game.choose(game.choice[0]!);
    }
    expect(t, `city ${seed}`).toBeLessThan(46);
  }
});

test('the same car can have an accident again and is helped again', { timeout: 60_000 }, () => {
  const game = city(7);
  let calls = 0;
  game.hooks = { ...game.hooks, called: (w) => void (w === 'ambulance' && calls++) };
  for (let t = 0; t < 4; t += DT) game.update(DT, 0, 0);
  const wreck = soon(game)[0]!;
  for (let k = 1; k <= 3; k++) {
    for (let t = 0; t < 12 && calls < k; t += DT) game.update(DT, 0, 0);
    expect(calls).toBe(k);
    wreck.crash = 0;
    // One that is still on its way would help it this time as well.
    const busy = (): boolean => game.traffic.cars.some((c) => c.active && c.duty && c.obj.arch.key === 'ambulance');
    for (let t = 0; t < 1 || (t < 60 && wreck.active && busy()); t += DT) game.update(DT, 0, 0);
    if (!wreck.active) break;
    wreck.crash = 14;
  }
});

test('a patrol that goes down while it looks on is known as a witness', { timeout: 60_000 }, () => {
  const game = city(7, 5, 'hungry');
  const seen: boolean[] = [];
  game.hooks = { ...game.hooks, swallowed: (o) => void (o.arch === ARCH.police && seen.push(game.services.witness(o))) };
  for (let t = 0; t < 90 && seen.length === 0; t += DT) {
    game.attention = 2.6;
    game.hunger = 100;
    const patrol = game.traffic.cars.find((c) => c.active && c.obj.arch.key === 'police' && c.duty?.there);
    if (patrol) {
      game.hole.x = patrol.obj.x;
      game.hole.z = patrol.obj.z;
    }
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
  }
  expect(seen).toEqual([true]);
});
