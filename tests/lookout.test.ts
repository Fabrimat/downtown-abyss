/** The balloon of the crawler at level 4: it can be seen coming, outrun, hidden from and brought down. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { ZOOM } from '../src/sim/lens';
import { HOME, Lookout, NOTICE, type LookoutEvent } from '../src/sim/lookout';
import { speedFor } from '../src/sim/rules';
import { watchers } from '../src/sim/watch';
import { State } from '../src/sim/world';
import { herds, massFor } from './places';

const DT = 1 / 30;

class Trip {
  readonly game: Game;
  readonly said: { e: LookoutEvent; t: number; points: number }[] = [];
  readonly eaten: string[] = [];
  t = 0;
  /** Held at this level, or free to change. */
  attention: number | null;

  constructor(seed: number, readonly r = 3, attention = 4.5) {
    const { x, z } = herds(seed);
    this.attention = attention;
    this.game = new Game({ seed, x, z, mass: massFor(r), hooks: { ...NO_HOOKS, lookout: (e, _x, _z, points) => void this.said.push({ e, t: this.t, points }), swallowed: (o) => void this.eaten.push(o.arch.key) } });
    this.game.lens.follow(this.game.hole, 0, 390 / 844);
    this.game.range = this.game.lens.range;
    this.game.prepare();
  }

  get phase(): string {
    return this.game.lookout.balloon.phase;
  }

  step(ix = 0, iz = 0): void {
    const { game } = this;
    game.crews.air.truce = 0;
    game.crews.heli.active = false;
    game.mass = massFor(this.r);
    game.hunger = 90;
    if (this.attention !== null) game.attention = this.attention;
    game.update(DT, ix, iz);
    game.lens.follow(game.hole, DT, 390 / 844);
    if (game.choice) game.choose(game.choice[0]!);
    this.t += DT;
  }

  until(what: () => boolean, seconds: number, steer: () => readonly [number, number] = () => [0, 0]): boolean {
    for (const end = this.t + seconds; this.t < end; this.step(...steer())) if (what()) return true;
    return what();
  }

  /** No trees around, so that only the balloon matters. */
  bare(): void {
    const { world, hole } = this.game;
    for (const c of world.chunks.values()) for (const o of [...c.objs]) if (o && o.arch.cat === 'nature' && Math.hypot(o.x - hole.x, o.z - hole.z) < this.r + 8) world.destroy(o);
  }

  watched(): void {
    expect(this.until(() => this.phase === 'watch', 90), 'there is a balloon').toBe(true);
    this.bare();
    expect(this.until(() => this.game.lookout.sees, 60), 'it sees whoever waits').toBe(true);
  }
}

describe('the balloon', () => {
  test('only at level 4', { timeout: 60_000 }, () => {
    const t = new Trip(7, 3, 3.8);
    let crawler = false;
    expect(t.until(() => ((crawler ||= t.game.field.rover.active), t.phase !== 'none'), 45)).toBe(false);
    expect(crawler, 'there was one, and it had no balloon').toBe(true);
  });

  // Farms that the crawler gets close to. Between fences it may get stuck, and then it gives up.
  test.each([7, 21, 5])('rises, looks for a while before it sees, and the file stays thick, city %i', { timeout: 90_000 }, (seed) => {
    const t = new Trip(seed);
    t.watched();
    const at = (e: LookoutEvent): number => t.said.find((s) => s.e === e)!.t;
    expect(at('seen') - at('up')).toBeGreaterThan(NOTICE + 2);
    expect(t.game.field.told).toBe(true);
    expect(watchers(t.game).map((w) => w.who), 'the eye on the folder is open').toContain('balloon');
    t.attention = null;
    t.game.attention = 4.5;
    for (let k = 0; k < 30 && t.game.lookout.sees; k++) t.step(k % 2 ? 1 : -1);
    expect(t.game.attention).toBeGreaterThanOrEqual(4.5);
  });

  test.each([1.5, 3, 7])('is slower than the hole, %f m', (r) => {
    expect(2.6 + r * 0.35).toBeLessThan(speedFor(r, 1) * 0.8);
  });

  test('loses whoever gets under trees', { timeout: 90_000 }, () => {
    const t = new Trip(7);
    t.watched();
    const { world, hole } = t.game;
    for (const a of [0, 2, 4]) world.chunkAt(hole.x, hole.z)!.objs.push(world.spawn(ARCH.pine, hole.x + Math.cos(a) * (t.r + 1.5), hole.z + Math.sin(a) * (t.r + 1.5), 0, 1, 1, 1, 0xffffff, State.Still));
    expect(t.until(() => t.said.some((s) => s.e === 'lost'), 6)).toBe(true);
    expect(t.game.field.told).toBe(false);
  });

  test.each([1.5, 3, 7])('a gulp under it brings it down and swallows it, %f m', { timeout: 90_000 }, (r) => {
    const t = new Trip(7, r);
    t.watched();
    const { balloon } = t.game.lookout;
    const near = (): boolean => Math.hypot(balloon.x - t.game.hole.x, balloon.z - t.game.hole.z) < r + 1;
    expect(t.until(near, 30)).toBe(true);
    t.game.gulp();
    expect(t.until(() => t.said.some((s) => s.e === 'down'), 1)).toBe(true);
    expect(t.said.find((s) => s.e === 'down')!.points).toBeGreaterThan(0);
    expect(t.until(() => t.eaten.includes('balloon'), 5)).toBe(true);
    expect(t.phase).toBe('none');
    // The next one takes its time.
    expect(t.until(() => t.phase !== 'none', 20)).toBe(false);
  });

  test('drifts away without its crawler', { timeout: 90_000 }, () => {
    const t = new Trip(7);
    t.watched();
    const { rover } = t.game.field;
    t.game.world.destroy(rover.obj!);
    t.game.field.release(true);
    t.step();
    expect(t.phase).toBe('free');
    expect(t.game.lookout.sees).toBe(false);
    expect(t.until(() => t.phase === 'none', 40)).toBe(true);
  });

  test('only leaves over the camera of a very large hole', { timeout: 90_000 }, () => {
    const t = new Trip(7, 16);
    t.watched();
    const { world, lens, field, lookout, hole } = t.game;
    lens.wish = ZOOM.max;
    lens.cut(hole);
    lens.follow(hole, 0, 844 / 390);
    world.destroy(field.rover.obj!);
    field.release(true);
    const o = lookout.balloon.obj!;
    let last = { x: o.x, y: o.y, z: o.z, h: 0 };
    for (let k = 0; k < 30 * 60 && t.phase !== 'none'; k++) {
      last = { x: o.x, y: o.y, z: o.z, h: o.arch.h * o.sy };
      t.step();
    }
    expect(t.phase).toBe('none');
    const y = world.land.surface(last.x, last.z) + last.y;
    expect(lens.seesBox(last.x, last.z, last.x, last.z, y, y + last.h, 0)).toBe(false);
  });

  test('is wound in when the file gets thinner, and takes its time to come back', { timeout: 90_000 }, () => {
    const t = new Trip(7);
    t.watched();
    const { lookout, field } = t.game;
    const o = lookout.balloon.obj!;
    t.attention = 2.5;
    t.step();
    expect(t.phase).toBe('home');
    expect(lookout.sees || field.told).toBe(false);
    let last = { x: 0, z: 0, sy: 0 };
    for (let k = 0; k < 30 * (HOME + 1) && t.phase === 'home'; k++) {
      last = { x: o.x, z: o.z, sy: o.sy };
      t.step();
    }
    expect(t.phase).toBe('none');
    const rover = field.rover.obj!;
    expect(Math.hypot(last.x - rover.x, last.z - rover.z), 'right above the crawler').toBeLessThan(1);
    expect(last.sy, 'as small as it came out').toBeLessThan(0.1);
    expect(t.said.some((s) => s.e === 'free')).toBe(false);
    t.attention = 4.5;
    expect(t.until(() => t.phase !== 'none', 20)).toBe(false);
  });

  test('the circle fits the hole and the basket hangs well above it', () => {
    for (const r of [1.3, 3, 8, 15]) {
      expect(Lookout.wide(r)).toBeGreaterThan(r);
      expect(Lookout.high(r)).toBeGreaterThan(8);
    }
  });
});
