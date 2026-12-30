/** No wire of the trams hangs in the air without a mast: not when the hole takes one, not on the way back there, and not in a run that is taken up again. */
import { describe, expect, test } from 'vitest';
import { ARCH, type Archetype } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import type { Item } from '../src/sim/plan/fill';
import { scoreFor } from '../src/sim/rules';
import { junction } from '../src/sim/plan/streets';
import { railed, tramArms } from '../src/sim/plan/tracks';
import { mixed } from '../src/sim/plan/profile';
import { HELD, WIRE } from '../src/sim/wires';
import { World, type Obj } from '../src/sim/world';
import { DT, linesAround, massFor } from './places';

const SEEDS = (process.env['SEEDS'] ?? '1,7,31').split(',').map(Number);
/** Sites around the first town that are looked at. */
const R = 5;

/** Those between the tracks and those on the pavement, and the place where one holds its wires. */
const isMast = (o: { arch: Archetype } | null): boolean => o?.arch === ARCH.trammast || o?.arch === ARCH.wirepole;
const grip = (m: Obj): readonly [number, number] => m.chunk?.data.items[m.index]?.holds ?? [m.x, m.z];

/** The middle of the first street that trams share with cars, or null. */
function lane(seed: number): [number, number] | null {
  const world = new World(seed);
  const { macro } = world.plan;
  for (let i = -R; i <= R; i++) {
    for (let j = -R; j <= R; j++) {
      for (const south of [false, true]) {
        const kind = macro.profile(i, j, south);
        if (kind !== 'setts') continue;
        const { pts } = macro.link(i, j, south);
        const m = 2 * Math.floor(pts.length / 4);
        return [pts[m]!, pts[m + 1]!];
      }
    }
  }
  return null;
}

/** The middle of a street with tracks of their own, and a junction where they branch or bend, in the first town that has any. */
function trams(seed: number): { street: [number, number]; knot: [number, number] | null; lane: [number, number] | null } {
  const world = new World(seed);
  const { macro } = world.plan;
  for (let ring = 0; ring <= R; ring++) {
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring || !macro.trams(i, j)) continue;
        const { a } = macro.link(i, j, false);
        const lines = [...linesAround(world, a.x, a.z, 6)].filter((k) => railed(k) && !mixed(k));
        const l = lines.find((k) => k.length > 60) ?? lines[0];
        if (!l) continue;
        const p = l.pts;
        const m = 2 * Math.floor(p.length / 4);
        const n = lines.flatMap((k) => [k.a, k.b]).find((k) => tramArms(junction(k)).length > 1);
        return { street: [p[m]!, p[m + 1]!], knot: n ? [n.x, n.z] : null, lane: lane(seed) };
      }
    }
  }
  throw new Error('no trams');
}

function start(seed: number, x: number, z: number, r = 0.4): Game {
  const game = new Game({ seed, x, z, mass: massFor(r), mode: 'sated' });
  game.range = 110;
  game.prepare();
  return game;
}

interface Piece {
  o: Obj;
  it: Item;
  /** Does the mast at each end still stand? */
  up: [boolean, boolean];
}

/** Every wire whose masts are all loaded. */
function pieces(game: Game): Piece[] {
  const masts: (readonly [number, number])[] = [];
  const all: (readonly [number, number])[] = [];
  const { chunks } = game.world;
  for (const c of chunks.values()) {
    for (const o of c.objs) if (o && isMast(o)) masts.push(grip(o));
    for (const it of c.data.items) if (isMast(it)) all.push(it.holds ?? [it.x, it.z]);
  }
  const near = (list: readonly (readonly [number, number])[], x: number, z: number): boolean => list.some((m) => Math.hypot(m[0] - x, m[1] - z) < HELD);
  const out: Piece[] = [];
  for (const c of chunks.values()) {
    c.data.items.forEach((it, i) => {
      const o = c.objs[i];
      if (!it.hung || !o) return;
      const [ax, az, bx, bz] = it.hung;
      if (!near(all, ax, az) || !near(all, bx, bz)) return;
      out.push({ o, it, up: [near(masts, ax, az), near(masts, bx, bz)] });
    });
  }
  return out;
}

/** What is wrong with how the wires hang. */
function wrong(list: readonly Piece[]): string[] {
  const out: string[] = [];
  for (const { o, it, up } of list) {
    const [ax, az, bx, bz] = it.hung!;
    const at = `${o.arch.key} at ${o.x.toFixed(0)},${o.z.toFixed(0)}, masts ${up.join()}`;
    if (up[0] && up[1]) {
      if (o.arch !== ARCH.tramwire) out.push(`${at}: should be up`);
      continue;
    }
    if (o.arch === ARCH.tramwire) out.push(`${at}: hangs in the air`);
    if (o.arch !== ARCH.wirehang) continue;
    // The end at the back is the one that is up.
    const half = (o.sz * o.arch.d) / 2;
    const yaw = 2 * Math.atan2(o.qy, o.qw);
    const [x, z] = [o.x - Math.sin(yaw) * half, o.z - Math.cos(yaw) * half];
    const holds = (up[0] && Math.hypot(ax - x, az - z) < 0.1) || (up[1] && Math.hypot(bx - x, bz - z) < 0.1);
    if (!holds) out.push(`${at}: hangs from nothing`);
  }
  return out;
}

const wait = (game: Game, seconds: number): void => {
  for (let t = 0; t < seconds; t += DT) game.world.wires.update(DT);
};

test('some of these cities have streets that trams share with cars', () => {
  expect(SEEDS.some((seed) => lane(seed) !== null)).toBe(true);
});

describe.each(SEEDS)('tram wires in city %i', (seed) => {
  const { street, knot, lane } = trams(seed);

  test('are held by a mast at both ends', () => {
    for (const p of [street, knot, lane]) {
      if (!p) continue;
      const list = pieces(start(seed, ...p));
      expect(list.length).toBeGreaterThan(5);
      expect(list.filter((k) => !k.up[0] || !k.up[1])).toEqual([]);
      expect(wrong(list)).toEqual([]);
      // Every wire that is far enough from the edge of what is loaded has been looked at.
      const game = start(seed, ...p);
      let bare = 0;
      for (const c of game.world.chunks.values()) for (const it of c.data.items) if (it.hung && Math.hypot(it.x - p[0], it.z - p[1]) < 50) bare++;
      expect(list.filter((k) => Math.hypot(k.it.x - p[0], k.it.z - p[1]) < 50).length).toBe(bare);
    }
  });

  test('come down with the masts, one after the other, in no time', () => {
    for (const p of [street, knot, lane]) {
      if (!p) continue;
      const game = start(seed, ...p);
      const { world } = game;
      const masts = [...world.chunks.values()].flatMap((c) => c.objs.filter((o): o is Obj => isMast(o))).filter((o) => Math.hypot(o.x - p[0], o.z - p[1]) < 45);
      expect(masts.length).toBeGreaterThan(1);
      const kinds = new Set<string>();
      for (const m of masts) {
        world.destroy(m);
        // On the way down it goes neither below the ground nor up.
        let high = WIRE;
        for (let t = 0; t < 1.2; t += DT) {
          world.wires.update(DT);
          for (const { o } of pieces(game)) expect(o.y).toBeGreaterThan(-WIRE - 0.01);
          high = Math.min(high, ...pieces(game).map((k) => k.o.y));
        }
        expect(high).toBeLessThan(-1);
        const list = pieces(game);
        expect(wrong(list)).toEqual([]);
        for (const k of list) kinds.add(k.o.arch.key);
      }
      expect(kinds).toContain('wirehang');
      expect(kinds).toContain('wireflat');
      expect(world.wires.busy).toBe(0);
    }
  }, 60_000);

  test('swing down first and fall then, when the second mast goes while they are on their way', () => {
    const game = start(seed, ...street);
    const { world } = game;
    const between = pieces(game).filter(({ it }) => it.hung && Math.hypot(it.x - street[0], it.z - street[1]) < 45);
    const masts = [...world.chunks.values()].flatMap((c) => c.objs.filter((o): o is Obj => o?.arch === ARCH.trammast));
    let seen = 0;
    for (const { it, o } of between) {
      const [a, b] = [0, 2].map((k) => masts.find((m) => m.chunk && m.arch === ARCH.trammast && Math.hypot(m.x - it.hung![k]!, m.z - it.hung![k + 1]!) < HELD));
      if (!a || !b || a === b || o.arch !== ARCH.tramwire || !o.chunk) continue;
      const { chunk, index } = o;
      world.destroy(a);
      for (let t = 0; t < 0.8; t += DT) world.wires.update(DT);
      world.destroy(b);
      // The object itself is used again for the next shape.
      let { arch, y } = chunk.objs[index]!;
      for (let t = 0; t < 2.4; t += DT) {
        world.wires.update(DT);
        const now = chunk.objs[index]!;
        // It only lies there once all of it has come down.
        if (now.arch !== arch && now.arch === ARCH.wireflat) {
          expect(y).toBeLessThan(-4);
          seen++;
        }
        ({ arch, y } = now);
      }
      expect(arch).toBe(ARCH.wireflat);
      expect(world.wires.busy).toBe(0);
    }
    expect(seen).toBeGreaterThan(0);
  }, 60_000);

  test('are the same after coming back and in a run that is taken up again', () => {
    const game = start(seed, ...street);
    const masts = [...game.world.chunks.values()].flatMap((c) => c.objs.filter((o): o is Obj => o?.arch === ARCH.trammast)).sort((a, b) => Math.hypot(a.x - street[0], a.z - street[1]) - Math.hypot(b.x - street[0], b.z - street[1]));
    for (const m of [masts[0]!, masts[1]!, masts[3]!]) game.world.destroy(m);
    // One that has lost both masts swings down and falls after that.
    wait(game, 3);
    const look = (g: Game): string[] => pieces(g).filter((k) => Math.hypot(k.it.x - street[0], k.it.z - street[1]) < 60).map((k) => `${k.o.arch.key} ${k.o.x.toFixed(2)} ${k.o.z.toFixed(2)} ${k.o.qy.toFixed(3)}`).sort();
    const before = look(game);
    expect(before.some((q) => q.startsWith('wirehang'))).toBe(true);
    expect(before.some((q) => q.startsWith('wireflat'))).toBe(true);
    const world = game.world;
    world.stream(street[0] + 3000, street[1], 110, Infinity);
    world.stream(street[0], street[1], 110, Infinity);
    expect(wrong(pieces(game))).toEqual([]);
    expect(look(game)).toEqual(before);

    const again = new World(seed);
    again.miss([...world.missing()]);
    again.stream(street[0], street[1], 110, Infinity);
    expect(look({ world: again } as Game)).toEqual(before);
  });

  test('are high above the street, in nobody\'s way', () => {
    const game = start(seed, ...street);
    const list = pieces(game);
    expect(list.length).toBeGreaterThan(3);
    expect(list.filter(({ o }) => game.world.solids.of(o))).toEqual([]);
  });

  test('tear above a hole, and the ends hang from the masts, get shorter and come down with them', () => {
    const far = ({ it }: Piece): number => Math.hypot(it.x - street[0], it.z - street[1]);
    const { it } = pieces(start(seed, ...street)).filter((k) => k.it.sz > 1.5).sort((a, b) => far(a) - far(b))[0]!;
    const [sin, cos] = [Math.sin(it.yaw), Math.cos(it.yaw)];
    const r = it.sz;
    const game = start(seed, it.x, it.z, r);
    const { world, hole } = game;
    const look = (): void => {
      hole.vx = hole.vz = 0;
      hole.r = r;
      (game as unknown as { capture(): void }).capture();
      game.bodies.step(DT, hole, 1);
      world.wires.update(DT);
    };
    // Nothing else is there to be eaten.
    for (const c of world.chunks.values()) for (const o of [...c.objs]) if (o && o.arch !== ARCH.trammast && o.arch !== ARCH.tramwire) world.destroy(o);
    // What each wire is worth, and what was paid for it.
    const paid = new Map<unknown, { times: number; worth: number; points: number }>();
    game.hooks = {
      ...game.hooks,
      swallowed: (o, p, mult) => {
        if (!o.whole) return;
        expect(paid.has(o.whole)).toBe(false);
        paid.set(o.whole, { times: 1, worth: Math.round(scoreFor(o.need, o.arch.worth, mult)), points: p });
      },
      morsel: (o, p) => {
        const bill = paid.get(o.whole)!;
        bill.times++;
        bill.points += p;
      },
    };
    look();
    const ends = (): Obj[] => world.strays.filter((o) => o.stands && Math.hypot(o.x - it.x, o.z - it.z) < 30 && Math.abs((o.x - it.x) * cos - (o.z - it.z) * sin) < 0.1);
    expect(ends().map((o) => o.arch.key)).toEqual(['tramwire', 'tramwire']);
    expect(world.wires.live(it)).toBe(false);
    const { whole } = ends()[0]!;
    for (let t = 0; t < 4; t += DT) look();
    expect(whole!.bitten).toBe(true);
    expect(world.wires.busy).toBe(0);
    expect(ends().map((o) => o.arch.key)).toEqual(['wirehang', 'wirehang']);
    // Each one hangs from its mast, and reaches no further than to the hole.
    const half = (o: Obj): number => (o.sz * o.arch.d) / 2;
    const heading = (o: Obj): readonly [number, number] => [2 * o.qw * o.qy, 1 - 2 * o.qy * o.qy];
    const held = (o: Obj): number => {
      const [s, c] = heading(o);
      const [x, z] = [o.x - s * half(o), o.z - c * half(o)];
      return Math.min(Math.hypot(x - it.hung![0], z - it.hung![1]), Math.hypot(x - it.hung![2], z - it.hung![3]));
    };
    for (const o of ends()) {
      expect(held(o)).toBeLessThan(0.1);
      const [s, c] = heading(o);
      expect(Math.hypot(o.x + s * half(o) - it.x, o.z + c * half(o) - it.z)).toBeGreaterThan(r * 0.9);
    }
    // The hole goes along the wire, and the end in front of it gets shorter.
    const long = Math.max(...ends().map(half));
    [hole.x, hole.z] = [it.x + sin * 1.5, it.z + cos * 1.5];
    look();
    expect(ends().length).toBe(2);
    expect(Math.min(...ends().map(half))).toBeLessThan(long - 0.5);
    for (const o of ends()) expect(held(o)).toBeLessThan(0.1);
    // Without its mast it lies there.
    [hole.x, hole.z] = [it.x + 500, it.z];
    world.destroy([...world.chunks.values()].flatMap((c) => c.objs).find((o) => o?.arch === ARCH.trammast && Math.hypot(o.x - it.hung![0], o.z - it.hung![1]) < HELD)!);
    for (let t = 0; t < 2; t += DT) world.wires.update(DT);
    expect(ends().map((o) => o.arch.key).sort()).toEqual(['wireflat', 'wirehang']);
    // All of it together is worth one wire. The other wires that go down on the way count for themselves.
    for (const o of ends()) {
      for (let t = 0; t < 4; t += DT) {
        [hole.x, hole.z] = [o.x, o.z];
        look();
      }
    }
    expect(ends().filter((o) => o.whole === whole)).toEqual([]);
    const bill = paid.get(whole)!;
    expect(bill.times).toBe(3);
    expect(bill.points).toBeGreaterThan(0);
    expect(bill.points).toBe(bill.worth);
    // It does not come back, and there is no power in it.
    expect(world.wires.live(it)).toBe(false);
    expect(pieces(game).some((k) => Math.hypot(k.it.x - it.x, k.it.z - it.z) < 0.01)).toBe(false);
  }, 60_000);

  test('in a curve come down on both sides when one piece of it is gone', () => {
    if (!knot) return;
    const game = start(seed, ...knot);
    const list = pieces(game);
    const pairs = list.flatMap((a) => list.filter((b) => a.o !== b.o && a.it.hung!.every((v, k) => v === b.it.hung![k])).map((b) => [a, b] as const));
    let looked = 0;
    for (const [a, b] of pairs) {
      if (a.o.arch !== ARCH.tramwire || b.o.arch !== ARCH.tramwire || !a.o.chunk || !b.o.chunk) continue;
      looked++;
      const { chunk, index } = b.o;
      game.world.destroy(a.o);
      wait(game, 1.5);
      expect(chunk.objs[index]!.arch).toBe(ARCH.wirehang);
      expect(game.world.wires.live(b.it)).toBe(false);
    }
    expect(looked).toBeGreaterThan(0);
  });

  test('can be eaten from the ground, and a hole that takes the mast leaves none in the air', () => {
    const at = pieces(start(seed, ...street)).map((k) => k.it.hung!).sort((a, b) => Math.hypot(a[0] - street[0], a[1] - street[1]) - Math.hypot(b[0] - street[0], b[1] - street[1]))[0]!;
    const game = start(seed, at[0], at[1], 2.4);
    game.mass = massFor(2.4);
    for (let t = 0; t < 4; t += DT) game.update(DT, 0, 0);
    const list = pieces(game);
    expect(list.some((k) => !k.up[0] || !k.up[1])).toBe(true);
    expect(wrong(list)).toEqual([]);
    const lying = list.find((k) => k.o.arch !== ARCH.tramwire);
    if (!lying) return;
    const { o } = lying;
    for (let t = 0; t < 5 && o.chunk; t += DT) {
      [game.hole.x, game.hole.z] = [o.x, o.z];
      game.update(DT, 0, 0);
    }
    expect(o.chunk).toBe(null);
  }, 60_000);
});
