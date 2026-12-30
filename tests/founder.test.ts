/** A large ship is one thing until the hole bites. Then what is left takes in water and goes down as one body, slowly, and stays food. */
import { beforeAll, describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Ferries, type Call } from '../src/sim/ferries';
import { Founder, type Wreck } from '../src/sim/founder';
import type { Game } from '../src/sim/game';
import { slicesOf } from '../src/sim/slices';
import { CH } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';
import { DT, empty, waters } from './places';

const SHIP = ARCH.containership;

interface Seen {
  whole: string[];
  pieces: string[];
  splashes: number;
  bubbles: number;
}

/** A hole beside a ship at its quay, in a city without anybody else. `by` is where along the ship, in metres from its middle. */
function berth(r: number, by: number, seed = 1): { game: Game; ship: Obj; seen: Seen } {
  const seen: Seen = { whole: [], pieces: [], splashes: 0, bubbles: 0 };
  const [x, z] = at(seed);
  const game = empty({
    seed,
    x,
    z,
    r,
    mode: 'sated',
    hooks: {
      swallowed: (o) => void seen.whole.push(o.arch.key),
      morsel: (o) => void seen.pieces.push(o.arch.key),
      splash: () => void seen.splashes++,
      bubbles: () => void seen.bubbles++,
    },
  });
  const ship = game.world.liners.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b));
  const [sin, cos] = [2 * ship.qw * ship.qy, 1 - 2 * ship.qy * ship.qy];
  game.hole.x = ship.x + sin * by;
  game.hole.z = ship.z + cos * by;
  return { game, ship, seen };
}

const known = new Map<number, [number, number]>();

/** A place in front of a terminal of this city, with a ship close by. */
function at(seed: number): [number, number] {
  let p = known.get(seed);
  if (p) return p;
  const probe = empty({ seed, x: 0, z: 0 });
  const { macro } = probe.world.plan;
  for (let ring = 1; ring < 7 && !p; ring++) {
    for (let i = -ring; i <= ring && !p; i++) {
      for (let j = -ring; j <= ring && !p; j++) {
        for (const south of [false, true]) {
          const l = macro.link(i, j, south);
          if (!l.large) continue;
          const [px, pz] = macro.at(l, l.coast);
          const q = macro.quay(px, pz)!;
          // The first ship is always there.
          p ??= [q.x + q.ux * 122 * q.large + q.vx * 13, q.z + q.uz * 122 * q.large + q.vz * 13];
        }
      }
    }
  }
  known.set(seed, p!);
  return p!;
}

/** Only what has to do with the ship: the hole takes what is over it, and the wreck goes on. The hole stays as large as it is. */
function pass(game: Game, seconds: number, each?: (t: number) => void): void {
  const { r } = game.hole;
  const g = game as unknown as { capture(): void };
  for (let t = 0; t < seconds; t += DT) {
    game.hole.r = r;
    game.hole.vx = game.hole.vz = 0;
    g.capture();
    game.bodies.step(DT, game.hole, 1);
    game.founder.update(DT);
    each?.(t);
  }
}

const away = (game: Game): void => {
  game.hole.x += 400;
};
const depth = (w: Wreck): number => (w.ends[0].sunk + w.ends[1].sunk) / 2;
/** Where the two ends of a piece are, from its place and the way it is turned. */
function ends(o: Obj): [number, number, number][] {
  const s = o.arch as unknown as { from: number; to: number };
  const half = (s.to - s.from) / 2;
  const [x, y, z] = [2 * (o.qx * o.qz + o.qw * o.qy), 2 * (o.qy * o.qz - o.qw * o.qx), 1 - 2 * (o.qx * o.qx + o.qy * o.qy)];
  return [-half, half].map((by) => [o.x + x * by, o.y + y * by, o.z + z * by]);
}

beforeAll(() => void at(1), 120_000);

test('a ship at a terminal is one thing, and a hole that is too small leaves it alone', { timeout: 120_000 }, () => {
  const { game, ship, seen } = berth(SHIP.need * 0.9, 40);
  expect([ship.arch.key, ship.arch.d, ship.need]).toEqual(['containership', 120, SHIP.need]);
  const place = [ship.x, ship.y, ship.z, ship.qx, ship.qy, ship.qz, ship.qw];
  pass(game, 3);
  expect(ship.state).toBe(State.Still);
  expect([ship.x, ship.y, ship.z, ship.qx, ship.qy, ship.qz, ship.qw]).toEqual(place);
  expect(game.founder.wrecks).toEqual([]);
  expect(seen).toEqual({ whole: [], pieces: [], splashes: 0, bubbles: 0 });
});

test('a hole below its bow finds it, also when nobody would look into the chunk of its middle', { timeout: 120_000 }, () => {
  const { game, ship } = berth(SHIP.need * 1.1, 0);
  const [sin, cos] = [2 * ship.qw * ship.qy, 1 - 2 * ship.qy * ship.qy];
  const { r } = game.hole;
  const chunk = (v: number): number => Math.floor(v / CH);
  // As far as the hole looks through chunks, see capture.
  const span = r * 0.93 + 12;
  const past = (h: number, o: number): boolean => chunk(o) < chunk(h - span) || chunk(o) > chunk(h + span);
  let far = 0;
  for (const by of [-1, 1]) for (let k = 40; k <= 69; k++) if (past(ship.x + sin * k * by, ship.x) || past(ship.z + cos * k * by, ship.z)) far ||= k * by;
  expect(far, 'a place that is far enough').not.toBe(0);
  game.hole.x = ship.x + sin * far;
  game.hole.z = ship.z + cos * far;
  pass(game, 0.2);
  expect(game.world.liners).not.toContain(ship);
  expect(game.founder.wrecks).toHaveLength(1);
});

test('nothing but the hole itself takes it, and never in one piece', { timeout: 120_000 }, () => {
  const { game, ship } = berth(21, 0);
  expect(game.claim(ship, 0, 0)).toBe(false);
  expect(ship.state).toBe(State.Still);
  // A stone as large as they get comes down right on it.
  const { meteor } = game.occasions;
  const stone = game.world.spawn(ARCH.meteor, ship.x, ship.z, 0, 1, 1, 1, 0xffffff, State.Driven);
  Object.assign(meteor, { x: ship.x, z: ship.z, r: 13 });
  (meteor as unknown as { strike(stone: Obj): void }).strike(stone);
  game.world.destroy(stone);
  expect(ship.state).toBe(State.Still);
  pass(game, 1.5);
  expect(game.founder.wrecks.length).toBeGreaterThan(0);
  // What is left of it can be pulled in like anything else.
  expect(game.claim(game.founder.wrecks[0]!.parts[0]!, 0, 0)).toBe(true);
});

describe('with its bow gone', () => {
  let game: Game;
  let seen: Seen;
  let whole: number;
  beforeAll(() => {
    const b = berth(SHIP.need * 1.1, 58);
    ({ game, seen } = b);
    whole = b.ship.riders;
    pass(game, 1.5);
    away(game);
  }, 120_000);

  test('the rest is one body, goes down over some seconds with its broken end first, and leans', () => {
    const { wrecks } = game.founder;
    expect(wrecks).toHaveLength(1);
    const w = wrecks[0]!;
    expect(w.open).toBe(false);
    expect(w.parts.length).toBeGreaterThan(2);
    expect(w.ends.map((e) => e.broken)).toEqual([false, true]);
    let last = depth(w);
    let steepest = 0;
    let done = -1;
    let leap = 0;
    let apart = 0;
    pass(game, 60, (t) => {
      const now = depth(game.founder.wrecks[0]!);
      expect(now).toBeGreaterThanOrEqual(last);
      leap = Math.max(leap, now - last);
      last = now;
      const [aft, fore] = game.founder.wrecks[0]!.ends;
      steepest = Math.max(steepest, fore.sunk - aft.sunk);
      if (done < 0 && aft.sunk > aft.bed - 0.01 && fore.sunk > fore.bed - 0.01) done = t;
      const { parts } = game.founder.wrecks[0]!;
      for (let k = 1; k < parts.length; k++) {
        const [a, b] = [ends(parts[k - 1]!)[1]!, ends(parts[k]!)[0]!];
        apart = Math.max(apart, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
      }
    });
    expect(steepest).toBeGreaterThan(1);
    // Slowly, never in a leap, and all of it stays in one line.
    expect(done).toBeGreaterThan(10);
    expect(done).toBeLessThan(50);
    expect(leap).toBeLessThan(0.05);
    expect(apart).toBeLessThan(0.02);
    expect(last).toBeGreaterThan(2);
  });

  test('it lies on the bed then, and not below it', () => {
    const { land } = game.world;
    for (const o of game.founder.wrecks[0]!.parts) {
      expect(o.state).toBe(State.Still);
      for (const [x, y, z] of ends(o)) expect(y - 1.4).toBeGreaterThan(-(land.tide(x, z) - land.ground(x, z)) - 1.6);
    }
  });

  test('air comes up, those aboard swim, and the ship is counted once', () => {
    expect(seen.bubbles).toBeGreaterThan(20);
    expect(seen.splashes).toBeGreaterThan(0);
    expect(whole).toBeGreaterThan(8);
    expect(game.people.list.filter((w) => w.active).length).toBeGreaterThan(5);
    expect(seen.whole.filter((k) => k === 'containership')).toEqual(['containership']);
  });

  test('it is still food, and no piece is left when the hole has been everywhere', () => {
    for (let k = 0; k < 12 && game.founder.wrecks.length > 0; k++) {
      const next = game.founder.wrecks[0]!.parts[0]!;
      [game.hole.x, game.hole.z] = [next.x, next.z];
      pass(game, 3);
    }
    expect(game.founder.wrecks).toEqual([]);
    expect(seen.whole.filter((k) => k === 'containership')).toEqual(['containership']);
    expect(seen.pieces.filter((k) => k === 'containership').length).toBe(slicesOf(SHIP)!.length - 1);
  });
});

test('bitten in the middle it breaks in two, and each part goes down with its broken end first', { timeout: 120_000 }, () => {
  const { game } = berth(SHIP.need * 1.02, 0);
  pass(game, 1.5);
  away(game);
  const { wrecks } = game.founder;
  expect(wrecks).toHaveLength(2);
  const [a, b] = [...wrecks].sort((p, q) => p.from - q.from) as [Wreck, Wreck];
  expect([a.ends[0].broken, a.ends[1].broken, b.ends[0].broken, b.ends[1].broken]).toEqual([false, true, true, false]);
  pass(game, 5);
  expect(a.ends[1].sunk).toBeGreaterThan(a.ends[0].sunk);
  expect(b.ends[0].sunk).toBeGreaterThan(b.ends[1].sunk);
});

test('the same bite always ends the same way', { timeout: 120_000 }, () => {
  const run = (): number[] => {
    const { game } = berth(SHIP.need * 1.1, 58);
    pass(game, 1.5);
    away(game);
    pass(game, 12);
    return game.founder.wrecks.flatMap((w) => w.parts.flatMap((o) => [o.x, o.y, o.z, o.qx, o.qy, o.qz, o.qw]));
  };
  expect(run()).toEqual(run());
});

test('a ferry at its berth lies at a quay, and half way across it does not', { timeout: 120_000 }, () => {
  let berths = 0;
  for (const seed of [1, 2, 3, 5, 7, 9]) {
    const { world } = empty({ seed, x: 0, z: 0 });
    const clock = new Ferries(seed);
    const { offing } = Founder.prototype as unknown as { offing(x: number, z: number, yaw: number, from: number, to: number, wide: number): boolean };
    const free = (c: Readonly<Call>): boolean => offing.call({ world }, c.x, c.z, c.yaw, -ARCH.carferry.d / 2 - 8, ARCH.carferry.d / 2 + 8, ARCH.carferry.w / 2 + 8);
    const seen = new Set<number>();
    for (let x = 0; x < 3000 && seen.size < 2; x += 800) {
      const [r] = world.plan.macro.routes(x, 0);
      if (!r || seen.size > 0) continue;
      let out = false;
      for (let t = 0; t < 900; t++) {
        const c = clock.call({ id: r.id, from: r.from.id, to: r.to.id, pts: r.pts }, t, 0)!;
        if (c.berth === null) out ||= free(c);
        else if (!seen.has(c.berth)) {
          seen.add(c.berth);
          expect(free(c), `berth ${c.berth} of city ${seed}`).toBe(false);
        }
      }
      expect(out, `open water on the way in city ${seed}`).toBe(true);
    }
    berths += seen.size;
  }
  expect(berths).toBeGreaterThan(3);
});

describe('a car ferry on its way', () => {
  test('stops for good, its broken end dives, and within forty seconds nothing of it is to be seen', { timeout: 120_000 }, () => {
    const [x, z] = waters(1).offing!;
    const game = empty({ seed: 1, x, z, r: ARCH.carferry.need * 1.05, mode: 'sated' });
    const { world, hole } = game;
    const ship = world.spawn(ARCH.carferry, hole.x, hole.z + 28, 0, 1, 1, 1, 0xffffff, State.Driven);
    ship.riders = 20;
    // The hole looks around once, and then it has the ship.
    pass(game, DT / 2);
    expect((game as unknown as { take(o: Obj, vx: number, vz: number): boolean }).take(ship, 0, 0)).toBe(true);
    pass(game, 1.5);
    away(game);
    expect(game.founder.wrecks).toHaveLength(1);
    const w = game.founder.wrecks[0]!;
    expect([w.adrift, w.open]).toEqual([true, true]);
    const { h } = ARCH.carferry;
    const broken = w.ends.findIndex((e) => e.broken);
    expect(w.ends[1 - broken]!.broken).toBe(false);
    let [last, slowest, steepest, awash, under] = [depth(w), Infinity, 0, 0, 0];
    pass(game, 60, (t) => {
      if (game.founder.wrecks.length === 0) return;
      const now = depth(w);
      if (t > 3) slowest = Math.min(slowest, (now - last) / DT);
      last = now;
      steepest = Math.max(steepest, (w.ends[broken]!.sunk - w.ends[1 - broken]!.sunk) / (w.to - w.from));
      if (!awash && w.ends[broken]!.sunk > h * 0.75) awash = t;
      if (!under && w.ends[1 - broken]!.sunk > h * 0.58) under = t;
      // All that can be seen of it is food.
      if (!under) for (const o of w.parts) expect([o.state, o.stands]).toEqual([State.Still, true]);
    });
    expect(awash, 'water over the deck at the broken end').toBeGreaterThan(4);
    expect(awash).toBeLessThan(10);
    expect(steepest).toBeGreaterThan(0.3);
    // It never rests on the way.
    expect(slowest).toBeGreaterThan(0.15);
    expect(under).toBeGreaterThan(28);
    expect(under).toBeLessThan(40);
    expect(game.founder.wrecks).toEqual([]);
    expect(world.strays.filter((o) => o.arch.key === 'carferry')).toEqual([]);
  });
});
