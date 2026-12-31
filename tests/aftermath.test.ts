/** What the city does without its power, its police or the wall of its prison. Every bit of it has to end. */
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { SPILL, type Aftermath } from '../src/sim/aftermath';
import { JOB } from '../src/sim/folk';
import { Game } from '../src/sim/game';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS } from '../src/sim/rules';
import { State } from '../src/sim/world';

const DT = 1 / 30;
const massFor = (r: number): number => GROWTH_BASE * (Math.pow(r / START_RADIUS, 1 / GROWTH_POWER) - 1);

function city(seed: number, r: number): { game: Game; told: Aftermath[]; run: (seconds: number, each?: () => void, stir?: number) => void } {
  const game = new Game({ seed, mass: massFor(r), mode: 'sated' });
  const look = (dt: number): void => {
    game.lens.follow(game.hole, dt, 390 / 844);
    game.range = game.lens.range;
  };
  look(0);
  game.prepare();
  const told: Aftermath[] = [];
  game.hooks = { ...game.hooks, aftermath: (what) => told.push(what) };
  // An idle hole opens no case, so where the Department has to hear of it the hole stirs a little.
  const run = (seconds: number, each?: () => void, stir = 0): void => {
    for (let t = 0; t < seconds; t += DT) {
      game.update(DT, stir * Math.cos(t * 3), stir * Math.sin(t * 3));
      look(DT);
      if (game.choice) game.choose(game.choice[0]!);
      each?.();
    }
  };
  return { game, told, run };
}

/** Puts something over the hole, where it goes down at once. */
function feed(game: Game, key: ArchKey): void {
  const { x, z } = game.hole;
  const o = game.world.spawn(ARCH[key], x, z, 0, 1, 1, 1, 0xffffff, State.Still);
  expect(game.claim(o, 0, 0), key).toBe(true);
}

const lights = (game: Game): boolean[] => [...game.world.chunks.values()].flatMap((c) => c.data.signals.map((s) => game.world.lit(s.node, s.arm)));

describe('the power', () => {
  test('goes out around a pylon, traffic lights too, and comes back', { timeout: 60_000 }, () => {
    const { game, told, run } = city(7, 6);
    run(2);
    const before = lights(game).filter(Boolean).length;
    expect(before).toBeGreaterThan(4);
    feed(game, 'powerpylon');
    run(4);
    expect(told).toEqual(['blackout']);
    const { dark } = game.world;
    expect(dark.t).toBeGreaterThan(20);
    for (const c of game.world.chunks.values()) for (const s of c.data.signals) if (Math.hypot(s.node.x - dark.x, s.node.z - dark.z) < dark.r) expect(game.world.lit(s.node, s.arm)).toBe(false);
    run(36);
    expect(dark.t).toBe(0);
    expect(lights(game).filter(Boolean).length).toBeGreaterThan(before / 2);
  });

  test('is not cut twice for the same place, but a larger cut wins', { timeout: 60_000 }, () => {
    const { game, told, run } = city(11, 14);
    feed(game, 'powerpylon');
    run(5);
    feed(game, 'transformer');
    run(5);
    expect(told).toEqual(['blackout']);
    expect(game.world.dark.r).toBe(170);
    feed(game, 'turbinehall');
    run(6);
    expect(told).toEqual(['blackout', 'blackout']);
    expect(game.world.dark.r).toBe(330);
    // A single turbine somewhere else does not bring the lights back.
    game.world.dark.x += 400;
    feed(game, 'windturbine');
    run(5);
    expect(game.world.dark.r).toBe(330);
  });

  test('goes out street by street, from the station towards the town', { timeout: 60_000 }, () => {
    const { game, told, run } = city(7, 14);
    const { dark, plan } = game.world;
    feed(game, 'windturbine');
    const { x, z } = game.hole;
    let last = 0;
    run(6, () => {
      expect(dark.r).toBeGreaterThanOrEqual(last);
      last = dark.r;
    });
    expect(told).toEqual(['windless']);
    expect(dark.r).toBe(140);
    const [dx, dz] = plan.macro.towards(x, z);
    expect((dark.x - x) * dx + (dark.z - z) * dz).toBeGreaterThan(dx || dz ? 80 : -10);
    // The station itself is dark as well, or nobody would know what has done it.
    expect(game.world.dimmed(x, z)).toBe(true);
    // The next turbine takes a few more streets with it, without another slip of paper.
    feed(game, 'windturbine');
    run(6);
    expect(told).toEqual(['windless']);
    expect(dark.r).toBe(175);
    run(40);
    expect(dark.t).toBe(0);
  });

  test('a mast or a transformer that went first does not hide whose lights they are', { timeout: 60_000 }, () => {
    for (const [first, then, what, reach] of [['powerpylon', 'windturbine', 'windless', 205], ['inverter', 'solarrow', 'sunless', 138]] as const) {
      const { game, told, run } = city(7, 14);
      feed(game, first);
      run(5);
      feed(game, then);
      run(5);
      expect(told).toEqual(['blackout', what]);
      expect(game.world.dark.r).toBe(reach);
      feed(game, then);
      run(1);
      expect(told).toEqual(['blackout', what]);
    }
  });

  test('a reactor empties everything around it, wakes up the Department, and ends as well', { timeout: 60_000 }, () => {
    const { game, told, run } = city(7, 14);
    run(1);
    feed(game, 'reactor');
    let runs = 0;
    let watched = 0;
    run(6, () => {
      runs = Math.max(runs, game.people.list.filter((w) => w.active && w.mode === 'flee').length);
      watched = Math.max(watched, game.attention);
    }, 0.02);
    expect(told).toEqual(['reactor']);
    expect(runs).toBeGreaterThan(5);
    expect(watched).toBeGreaterThan(2.9);
    expect(game.world.dark.r).toBe(480);
    run(95);
    expect(game.world.dark.t).toBe(0);
  });

  test.each([7, 21, 11, 5])('without lights nobody in city %i is stuck for good', { timeout: 120_000 }, (seed) => {
    const { game, run } = city(seed, 0.85);
    const still = new Map<object, number>();
    let worst = 0;
    let where = '';
    run(110, () => {
      game.attention = 0;
      // For much longer than it ever takes.
      Object.assign(game.world.dark, { x: game.hole.x, z: game.hole.z, r: 330, t: 5 });
      for (const c of game.traffic.cars) {
        // Whoever is parked may stay as long as they like, but not when they want to leave and find no way out.
        if (!c.active || c.v > 0.05 || c.hunter || (c.visit?.phase === 'stay' && !c.visit.refused)) still.delete(c);
        else still.set(c, (still.get(c) ?? 0) + DT);
        const now = still.get(c) ?? 0;
        if (now <= worst) continue;
        worst = now;
        where = `${c.obj.arch.key} at ${c.obj.x.toFixed(0)},${c.obj.z.toFixed(0)}`;
      }
    });
    expect(worst, where).toBeLessThan(85);
  });
});

describe('those who look after the city', () => {
  test('no police come while their station is gone, and attention falls', { timeout: 60_000 }, () => {
    const { game, told, run } = city(7, 14);
    const called: string[] = [];
    game.hooks = { ...game.hooks, called: (w) => called.push(w) };
    game.attention = 3;
    feed(game, 'policestation');
    let before = 0;
    run(8, () => {
      if (told.length === 0) before = game.attention;
    });
    expect(told).toEqual(['police']);
    expect(game.attention).toBeLessThan(before);
    called.length = 0;
    run(60, () => (game.attention = 3));
    expect(called).not.toContain('police');
    run(75, () => (game.attention = 3));
    expect(called).toContain('police');
  });

  test('prisoners get out once, in stripes, and the police hear of it', { timeout: 60_000 }, () => {
    const { game, told, run } = city(7, 6);
    run(2);
    feed(game, 'prisonwall');
    let most = 0;
    let looked = 0;
    run(6, () => {
      const out = game.people.list.filter((w) => w.active && w.obj.job === JOB.prisoner);
      most = Math.max(most, out.length);
      looked = Math.max(looked, game.attention);
    }, 0.02);
    expect(told).toEqual(['jailbreak']);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(4);
    expect(looked).toBeGreaterThan(2);
    feed(game, 'prisonwall');
    run(5);
    expect(told).toEqual(['jailbreak']);
  });
});

test.each(Object.entries(SPILL) as [ArchKey, ArchKey][])('%s throws out %s', (from, what) => {
  const { game, run } = city(7, 14);
  const seen = new Set<object>();
  const count = (): void => {
    for (const b of game.bodies.list) if (b.active && b.obj.arch.key === what) seen.add(b.obj);
  };
  feed(game, from);
  run(6, count);
  expect(seen.size).toBeGreaterThan(2);
});
