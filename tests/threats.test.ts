/** The survey crawler in the country and the harbour tender on the water: a warning, a way out, a way to win. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { MARK_TIME, TAPE, type FieldEvent } from '../src/sim/field';
import { Game, NO_HOOKS } from '../src/sim/game';
import { AIM_TIME, type PlugEvent } from '../src/sim/tender';
import { WATER } from '../src/sim/terrain';
import type { ModeId } from '../src/sim/modes';
import { herds, massFor, mountain, waters } from './places';

const DT = 1 / 30;

interface Said<E> {
  e: E;
  t: number;
  x: number;
  z: number;
}

class Trip {
  readonly game: Game;
  readonly field: Said<FieldEvent>[] = [];
  readonly plug: Said<PlugEvent>[] = [];
  t = 0;

  constructor(
    readonly seed: number,
    [x, z]: readonly [number, number],
    readonly r: number,
    mode: ModeId = 'hungry',
    public attention = 3,
  ) {
    this.game = new Game({
      seed,
      x,
      z,
      mass: massFor(r),
      mode,
      hooks: {
        ...NO_HOOKS,
        field: (e, px, pz) => void this.field.push({ e, t: this.t, x: px, z: pz }),
        plug: (e, px, pz) => void this.plug.push({ e, t: this.t, x: px, z: pz }),
      },
    });
    this.game.lens.follow(this.game.hole, 0, 390 / 844);
    this.game.range = this.game.lens.range;
    this.game.prepare();
  }

  step(ix = 0, iz = 0): void {
    const { game } = this;
    // Only what this is about: no lids, no mixers, no growing, no hunger.
    game.crews.air.truce = 0;
    game.mass = massFor(this.r);
    game.hunger = 90;
    game.attention = this.attention;
    game.crews.heli.active = false;
    game.update(DT, ix, iz);
    game.lens.follow(game.hole, DT, 390 / 844);
    if (game.choice) game.choose(game.choice[0]!);
    game.stun = Math.min(game.stun, 1);
    this.t += DT;
  }

  /** Until it is true, or the time is up. */
  until(what: () => boolean, seconds: number, steer: () => readonly [number, number] = () => [0, 0]): boolean {
    for (const end = this.t + seconds; this.t < end; ) {
      if (what()) return true;
      this.step(...steer());
    }
    return what();
  }

  /** Full speed towards a point, or away from it. */
  towards(x: number, z: number, way = 1): readonly [number, number] {
    const dx = x - this.game.hole.x;
    const dz = z - this.game.hole.z;
    const d = Math.hypot(dx, dz);
    // Right on top of it, any way out is as good as another.
    return d < 0.1 ? [0, 1] : [(dx / d) * way, (dz / d) * way];
  }
}

const country = (seed: number): readonly [number, number] => {
  const p = herds(seed);
  return [p.x, p.z];
};
const open = (seed: number): readonly [number, number] => waters(seed).offing ?? waters(seed).coast!;

describe('the survey crawler', () => {
  const met = (seed: number, r: number, mode: ModeId = 'hungry'): Trip => {
    const trip = new Trip(seed, country(seed), r, mode, mode === 'sated' ? 2.1 : 3);
    expect(trip.until(() => trip.game.field.rover.active, 60), 'it comes').toBe(true);
    return trip;
  };

  test.each([7, 21, 11])('comes from out of sight and only when it has a reason, city %i', { timeout: 60_000 }, (seed) => {
    for (const [attention, r, mode] of [
      [1.9, 3, 'hungry'],
      [5, 1, 'hungry'],
      [1.9, 3, 'sated'],
    ] as const) {
      const none = new Trip(seed, country(seed), r, mode, attention);
      expect(none.until(() => none.game.field.rover.active, 25), `attention ${attention}, ${r} m`).toBe(false);
    }
    const trip = met(seed, 3);
    const o = trip.game.field.rover.obj!;
    expect(trip.game.world.hidden(o.x, o.z, o.reach, 1)).toBe(true);
    expect(trip.t).toBeGreaterThan(6);
  });

  test.each([1.4, 3, 8, 14])('warns in time: whoever leaves at once is never held, %f m', { timeout: 60_000 }, (r) => {
    let marks = 0;
    // Around a very large hole it does not find a good place in every city.
    for (const seed of [7, 21, 11]) {
      const trip = met(seed, r);
      for (let k = 0; k < 2; k++) {
        const n = trip.field.length;
        if (!trip.until(() => trip.game.field.ring.phase === 'mark', 60)) break;
        marks++;
        const { ring } = trip.game.field;
        // Half a second to notice it.
        trip.until(() => false, 0.5);
        trip.until(() => ring.phase === 'none' || ring.phase === 'taped', 8, () => trip.towards(ring.x, ring.z, -1));
        expect(trip.field.slice(n).map((s) => s.e)).not.toContain('taped');
      }
    }
    expect(marks).toBeGreaterThan(1);
  });

  test.each([1.4, 3, 8, 14])('a stake in the hole ends it, and pulling long enough does too, %f m', { timeout: 60_000 }, (r) => {
    const trip = met(7, r);
    const { ring } = trip.game.field;
    const held = (): boolean => trip.until(() => ring.phase === 'taped', 120);
    expect(held(), 'whoever waits is held').toBe(true);
    const mark = trip.field.filter((s) => s.e === 'mark').at(-1)!;
    const taped = trip.field.filter((s) => s.e === 'taped').at(-1)!;
    expect(taped.t - mark.t).toBeGreaterThan(MARK_TIME);
    const s = ring.stakes[0]!;
    const score = trip.game.score;
    expect(trip.until(() => ring.phase === 'none', 6, () => trip.towards(s.x, s.z)), 'the stake is within reach').toBe(true);
    expect(trip.field.at(-1)!.e).toBe('cut');
    expect(trip.game.score).toBeGreaterThan(score);

    expect(held()).toBe(true);
    // Between two stakes, where there is nothing to eat.
    const [a, b] = [ring.stakes[0]!, ring.stakes[1]!];
    const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
    const far = [ring.x + (x - ring.x) * 9, ring.z + (z - ring.z) * 9] as const;
    const from = trip.t;
    expect(trip.until(() => ring.phase === 'none', TAPE + 1, () => trip.towards(...far))).toBe(true);
    expect(trip.t - from).toBeLessThan(6);
    // Two sites, then it has no stakes left and goes home.
    // A very large hole that is pulled along may have caught the crawler itself on the way.
    if (r > 8 && !trip.game.field.rover.active) return;
    expect(trip.field.map((k) => k.e)).toContain('empty');
    expect(trip.game.field.rover.leaving).toBe(true);
  });

  test('nobody is held for longer than the tape lasts, with hunger or without', { timeout: 60_000 }, () => {
    for (const mode of ['hungry', 'sated'] as const) {
      const trip = met(7, 3, mode);
      const { ring } = trip.game.field;
      expect(trip.until(() => ring.phase === 'taped', 120)).toBe(true);
      expect(trip.until(() => ring.phase !== 'taped', TAPE + 0.5)).toBe(true);
    }
  });

  test('goes down a hole that is large enough', { timeout: 60_000 }, () => {
    const trip = met(7, 9);
    const { rover } = trip.game.field;
    const down: string[] = [];
    trip.game.hooks = { ...trip.game.hooks, swallowed: (o) => void down.push(o.arch.key) };
    trip.until(() => !rover.active, 90, () => trip.towards(rover.obj!.x, rover.obj!.z));
    trip.until(() => false, 3);
    expect(down).toContain('crawler');
    // The next one takes its time.
    expect(trip.until(() => rover.active, 30)).toBe(false);
  });

  test('gets around on a mountain without standing still for ever', { timeout: 60_000 }, () => {
    let came = 0;
    for (const seed of [7, 21]) {
      const p = mountain(seed);
      const trip = new Trip(seed, [p.x, p.z], 3);
      if (!trip.until(() => trip.game.field.rover.active, 90)) continue;
      came++;
      expect(trip.until(() => trip.field.some((s) => s.e === 'mark') || !trip.game.field.rover.active, 90)).toBe(true);
    }
    expect(came).toBeGreaterThan(0);
  });
});

describe('the harbour tender', () => {
  const met = (seed: number, r: number, mode: ModeId = 'hungry'): Trip => {
    const trip = new Trip(seed, open(seed), r, mode, mode === 'sated' ? 2.1 : 3);
    expect(trip.until(() => trip.game.tender.boat !== null, 90), 'it comes').toBe(true);
    return trip;
  };
  const aimed = (trip: Trip): boolean => trip.until(() => trip.game.tender.plug.phase === 'aim', 90);

  test.each([7, 2, 11])('comes from out of sight, only on water and only when it has a reason, city %i', { timeout: 60_000 }, (seed) => {
    for (const [attention, r, mode] of [
      [1.9, 3, 'hungry'],
      [5, 1, 'hungry'],
      [1.9, 3, 'sated'],
    ] as const) {
      const none = new Trip(seed, open(seed), r, mode, attention);
      expect(none.until(() => none.game.tender.boat !== null, 25), `attention ${attention}, ${r} m`).toBe(false);
    }
    const trip = met(seed, 3);
    const o = trip.game.tender.boat!.obj;
    expect(trip.game.world.hidden(o.x, o.z, o.reach, 1)).toBe(true);
    trip.until(() => {
      const b = trip.game.tender.boat;
      if (b) expect(trip.game.world.land.ground(b.obj.x, b.obj.z)).toBeLessThan(WATER);
      return false;
    }, 40);
  });

  test.each([1.4, 3, 8, 14])('hits whoever stays, and misses whoever leaves the arc, %f m', { timeout: 60_000 }, (r) => {
    for (const how of ['stay', 'away', 'towards'] as const) {
      const trip = met(7, r);
      expect(aimed(trip)).toBe(true);
      const from = trip.t;
      const o = trip.game.tender.boat!.obj;
      trip.until(() => false, 0.5);
      const ended = (): boolean => trip.plug.some((s) => s.e === 'hit' || s.e === 'miss') || trip.game.tender.boat === null;
      expect(trip.until(ended, 8, () => (how === 'stay' ? [0, 0] : trip.towards(o.x, o.z, how === 'away' ? -1 : 1)))).toBe(true);
      const said = trip.plug.map((s) => s.e);
      if (how === 'stay') {
        expect(said).toContain('hit');
        expect(trip.plug.find((s) => s.e === 'hit')!.t - from).toBeGreaterThan(AIM_TIME);
      } else expect(said, how).not.toContain('hit');
    }
  });

  test.each([[1.4], [3], [8], [8, 'cone', 2], [8, 'horizon', 1], [12, 'horizon', 1], [12, 'pup', 2]] as [number, string?, number?][])('a breath at the right moment pulls the boat in, %f m %s', { timeout: 60_000 }, (r, worn, n) => {
    const trip = met(7, r);
    if (worn) trip.game.wear([[worn, n!]]);
    expect(aimed(trip)).toBe(true);
    const { plug } = trip.game.tender;
    const { hole } = trip.game;
    const close = (): boolean => plug.phase === 'swing' && Math.hypot(plug.x - hole.x, plug.z - hole.z) < hole.r * 2.6;
    expect(trip.until(close, 8)).toBe(true);
    trip.game.gulp();
    expect(trip.until(() => trip.plug.some((s) => s.e === 'sunk'), 4)).toBe(true);
    expect(trip.plug.map((s) => s.e)).not.toContain('hit');
    expect(trip.game.plugs).toBe(1);
    expect(trip.game.tender.boat).toBe(null);
    trip.until(() => false, 3);
    expect(trip.game.world.strays.some((o) => o.arch === ARCH.tender)).toBe(false);
    expect(trip.game.counts.civic).toBeGreaterThan(0);
    expect(trip.until(() => trip.game.tender.boat !== null, 30), 'the next one takes its time').toBe(false);
  });

  test('gives up when the hole is back on land or the file is closed', { timeout: 60_000 }, () => {
    const trip = met(7, 3);
    trip.attention = 0.5;
    expect(trip.until(() => trip.game.tender.leaving, 2)).toBe(true);
    trip.until(() => trip.game.tender.boat === null, 90);
    expect(trip.game.tender.boat).toBe(null);
  });
});

test('the shortest stake and harbour warnings allow a half-second reaction', { timeout: 120_000 }, () => {
  const land = new Trip(7, country(7), 3);
  land.game.difficulty = 'merciless';
  const { ring } = land.game.field;
  expect(land.until(() => ring.phase === 'mark', 90)).toBe(true);
  // The field advances the site in the same step that posted the warning.
  expect(ring.t + DT).toBeCloseTo(MARK_TIME * 0.72);
  expect(ring.notice).toBeCloseTo(MARK_TIME * 0.72);
  land.game.difficulty = 'calm';
  land.until(() => false, 0.5);
  land.game.difficulty = 'merciless';
  land.until(() => ring.phase === 'none' || ring.phase === 'taped', 8, () => land.towards(ring.x, ring.z, -1));
  expect(ring.phase).toBe('none');

  const sea = new Trip(7, open(7), 3);
  sea.game.difficulty = 'merciless';
  const { tender } = sea.game;
  expect(sea.until(() => tender.plug.phase === 'aim', 120)).toBe(true);
  expect(tender.plug.t).toBeCloseTo(AIM_TIME * 0.72);
  expect(tender.plug.notice).toBeCloseTo(AIM_TIME * 0.72);
  const boat = tender.boat!.obj;
  sea.until(() => false, 0.5);
  expect(sea.until(() => sea.plug.some(e => e.e === 'miss'), 8, () => sea.towards(boat.x, boat.z, -1))).toBe(true);
});
