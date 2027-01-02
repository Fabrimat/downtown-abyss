/** Long things go down piece by piece: the rest stays, and all of it counts as one and is worth no more than that. */
import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { saw, sliced } from '../src/render/saw';
import { ARCH, ARCHETYPES, type ArchKey } from '../src/sim/archetypes';
import type { Game } from '../src/sim/game';
import { radiusForMass } from '../src/sim/rules';
import { SLICES, slicesOf } from '../src/sim/slices';
import { State, type Obj } from '../src/sim/world';
import { DT, empty } from './places';

const KINDS = [...new Set(SLICES.map((s) => s.key))];

interface Bites {
  whole: ArchKey[];
  pieces: ArchKey[];
  points: number;
}

/** A hole that is large enough for this, on an empty street, and what it eats. */
function table(key: ArchKey, r = ARCH[key].need * 1.15): { game: Game; bites: Bites } {
  const bites: Bites = { whole: [], pieces: [], points: 0 };
  const game = empty({
    r,
    mode: 'sated',
    hooks: {
      swallowed: (o, points) => {
        bites.whole.push(o.arch.key);
        bites.points += points;
      },
      morsel: (o, points) => {
        bites.pieces.push(o.arch.key);
        bites.points += points;
      },
    },
  });
  for (const c of game.world.chunks.values()) for (const o of [...c.objs]) if (o) game.world.destroy(o);
  for (const o of [...game.world.strays]) game.world.destroy(o);
  return { game, bites };
}

/** Puts it with one end over the hole, or with its middle. */
function put(game: Game, key: ArchKey, yaw: number, by = 0.5): Obj {
  const { w, d } = ARCH[key];
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const [dx, dz] = w > d ? [cos * w, -sin * w] : [sin * d, cos * d];
  const o = game.world.spawn(ARCH[key], game.hole.x + dx * by, game.hole.z + dz * by, yaw, 1, 1, 1, 0xffffff, State.Still);
  game.world.abandon(o);
  return o;
}

/** Lets the hole eat what is over it, without anything else going on in the city. */
function eat(game: Game, seconds: number): void {
  const { hole } = game;
  for (let t = 0; t < seconds; t += DT) {
    hole.vx = hole.vz = 0;
    game.time += DT;
    (game as unknown as { capture(): void }).capture();
    game.bodies.step(DT, hole, 1);
  }
}

test('a stone wall is stone inside as well, and does not look as if it had a door there', () => {
  /** How bright the ends are that a cut has left, compared with the large sides of the whole thing. */
  const ends = (key: ArchKey): number => {
    const { geometry } = buildModel(key);
    const at = ARCH[key].w > ARCH[key].d ? 0 : 2;
    /** Whatever covers more counts for more. */
    const bright = (g: typeof geometry, only: (i: number) => boolean): number => {
      const [place, colour] = [g.getAttribute('position'), g.getAttribute('color')];
      const found = new Map<string, number>();
      for (let i = 0; i < colour.count; i += 3) {
        if (!only(i)) continue;
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(place, i + k)) as [Vector3, Vector3, Vector3];
        const light = (colour.getX(i) + colour.getY(i) + colour.getZ(i)).toFixed(2);
        found.set(light, (found.get(light) ?? 0) + b.sub(a).cross(c.sub(a)).length());
      }
      const all = [...found.values()].reduce((s, v) => s + v, 0);
      // The sides have one colour that covers most of them, the end has several.
      return g === geometry ? Number([...found].sort((a, b) => b[1] - a[1])[0]![0]) : [...found].reduce((s, [light, v]) => s + Number(light) * v, 0) / all;
    };
    const { geometry: g } = sliced(geometry, slicesOf(ARCH[key])!)[0]!;
    g.computeBoundingBox();
    const edge = g.boundingBox!.max.getComponent(at);
    const [place, normal, side] = [g.getAttribute('position'), g.getAttribute('normal'), geometry.getAttribute('normal')];
    return bright(g, (i) => place.getComponent(i, at) > edge - 1e-3 && normal.getComponent(i, at) > 0.99) / bright(geometry, (i) => side.getComponent(i, 2 - at) > 0.99);
  };
  for (const key of ['townwall', 'prisonwall'] as const) {
    expect(ends(key), key).toBeGreaterThan(0.72);
    expect(ends(key), key).toBeLessThan(0.88);
  }
  // Its stones have several shades, and together they cover what the plain end of it would.
  for (const key of ['townwall', 'prisonwall'] as const) {
    const { geometry } = buildModel(key);
    const cut = { x: [-Infinity, slicesOf(ARCH[key])![0]!.to] as [number, number], cut: true as const };
    const [plain, stone] = [false, true].map((massive) => {
      const { geometry: g } = saw(geometry, [cut], massive)[0]!;
      const [p, normal, colour] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('color')];
      const shades = new Set<string>();
      let area = 0;
      for (let i = 0; i < p.count; i += 3) {
        if (normal.getX(i) < 0.99 || Math.abs(p.getX(i) - cut.x[1]) > 1e-3) continue;
        const [a, b, c] = [i, i + 1, i + 2].map((k) => [p.getY(k), p.getZ(k)] as const) as [readonly [number, number], readonly [number, number], readonly [number, number]];
        // Seen from outside, each of them runs against the clock.
        const twice = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        expect(twice).toBeGreaterThan(-1e-6);
        area += twice / 2;
        shades.add(colour.getX(i).toFixed(3));
      }
      return { area, shades: shades.size };
    });
    expect(stone!.area, key).toBeCloseTo(plain!.area, 2);
    expect(stone!.shades, key).toBeGreaterThan(3);
  }
  // A ship is hollow.
  expect(ends('containership')).toBeLessThan(0.55);
});

describe.each(KINDS)('%s', (key) => {
  const slices = slicesOf(ARCH[key])!;

  test('has a model for each piece, and nothing is lost between them', () => {
    const { geometry } = buildModel(key);
    const pieces = sliced(geometry, slices);
    expect(pieces.length).toBe(slices.length);
    geometry.computeBoundingBox();
    const whole = geometry.boundingBox!;
    pieces.forEach(({ geometry: g }, k) => {
      const { axis, from, to } = slices[k]!;
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      const [lo, hi] = [min[axis] + (from + to) / 2, max[axis] + (from + to) / 2];
      // Between two planks there is nothing to cut, so a piece may end a little before that.
      const [first, last] = [k === 0, k === slices.length - 1];
      const gap = key === 'jetty' || key === 'pontoon' ? 0.1 : 1e-3;
      expect(lo).toBeGreaterThan((first ? whole.min[axis] : from) - 1e-3);
      expect(lo).toBeLessThan(first ? whole.min[axis] + 1e-3 : from + gap);
      expect(hi).toBeLessThan((last ? whole.max[axis] : to) + 1e-3);
      expect(hi).toBeGreaterThan(last ? whole.max[axis] - 1e-3 : to - gap);
    });
  });

  test.each([0, 0.7, 2.6])('loses what is over the hole, and the rest stays where it was, turned by %f', (yaw) => {
    const { game, bites } = table(key);
    const { x, z } = put(game, key, yaw);
    eat(game, 5);
    const rest = game.world.strays.filter((q) => q.stands);
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.length).toBeLessThan(slices.length);
    expect(bites.whole).toEqual([key]);
    expect(bites.pieces.length).toBe(slices.length - rest.length - 1);
    expect(game.bodies.count).toBe(0);
    for (const q of rest) {
      const { axis, from, to } = slices.find((s) => s === q.arch)!;
      const by = (from + to) / 2;
      const [dx, dz] = axis === 'x' ? [Math.cos(yaw), -Math.sin(yaw)] : [Math.sin(yaw), Math.cos(yaw)];
      expect(Math.hypot(q.x - x - dx * by, q.z - z - dz * by)).toBeLessThan(1e-6);
      expect(q.y).toBe(0);
    }
  });

  test('carries people where it is left, and nowhere else', () => {
    const { game } = table(key);
    put(game, key, 0.7);
    eat(game, 5);
    const { hole, world } = game;
    if (key !== 'platform') return expect(world.ledge(hole.x, hole.z)).toBe(false);
    for (const q of world.strays) {
      expect(world.ledge(q.x, q.z)).toBe(true);
      expect(world.ledge(q.x, q.z + 40)).toBe(false);
    }
    expect(world.ledge(hole.x, hole.z)).toBe(false);
  });

  test('every piece has one owner, also out of sight and with too much lying around already', () => {
    const { game } = table(key);
    const { world, hole } = game;
    // Rubbish that is in the picture, so that only the pieces could be cleared away.
    for (let k = 0; k < 120; k++) world.abandon(world.spawn(ARCH.cone, hole.x + 200 + (k % 12) * 2, hole.z + Math.floor(k / 12) * 2, 0, 1, 1, 1, 0xffffff, State.Still));
    world.hidden = (x) => x < hole.x + 150;
    const o = put(game, key, 0.7);
    if (!world.strays.includes(o)) throw new Error('it is gone before anything has happened');
    (game as unknown as { capture(): void }).capture();
    const falling = game.bodies.list.filter((b) => b.active).map((b) => b.obj);
    expect(falling.length).toBeGreaterThan(0);
    expect(falling.length + world.strays.filter((q) => q.stands).length).toBe(slices.length);
    world.tidy();
    expect(world.strays.filter((q) => q.stands).length, 'nobody sees the rest go').toBe(0);
    const later = Array.from({ length: 400 }, () => world.spawn(ARCH.cone, hole.x, hole.z, 0, 1, 1, 1, 0xffffff, State.Still));
    expect(new Set([...later, ...falling]).size, 'nothing is two things at once').toBe(later.length + falling.length);
  });

  test('all pieces that a wide gulp has caught are pulled in', () => {
    const { game } = table(key);
    const { r } = game.hole;
    // Its middle is just behind where such a gulp ends, so one half of it is caught and the other one is not.
    put(game, key, 0.4, (r * 0.93 + (r * 1.3 + 3) * 1.5 + 0.1) / Math.max(ARCH[key].w, ARCH[key].d));
    Object.defineProperty(game.organs, 'breadth', { value: 1.5 });
    game.gulpTime = 1;
    (game as unknown as { capture(): void }).capture();
    const falling = game.bodies.list.filter((b) => b.active);
    expect(falling.length).toBeGreaterThanOrEqual(Math.min(2, slices.length - 1));
    expect(game.world.strays.filter((q) => q.stands).length).toBe(slices.length - falling.length);
    for (const b of falling) expect(slices.some((s) => s === b.obj.arch)).toBe(true);
    for (const b of falling) expect(b.tow).toBeGreaterThan(0);
  });

  test.each([1, 1.5, 0.7])('counts once, and its pieces are worth as much as all of it, at %f times the points', (times) => {
    const { game: one, bites: all } = table(key);
    (one as unknown as { traits: { score: number } }).traits.score = times;
    const before = one.mass;
    expect((one as unknown as { fell(o: Obj): boolean }).fell(put(one, key, 0.4, 0))).toBe(true);
    for (let t = 0; t < 5; t += DT) one.bodies.step(DT, one.hole, 1);
    expect(all.whole).toEqual([key]);

    const { game, bites } = table(key);
    (game as unknown as { traits: { score: number } }).traits.score = times;
    const { mass } = game;
    const { r } = game.hole;
    put(game, key, 0.4);
    // Something may only have begun to slide when the hole went on. It is fetched as well.
    const left = (): Obj | undefined => game.world.strays[0] ?? game.bodies.list.find((b) => b.active)?.obj;
    for (let k = 0; k < 16 && (k === 0 || left()); k++) {
      const next = k > 0 ? left() : null;
      if (next) [game.hole.x, game.hole.z] = [next.x, next.z];
      game.hole.r = r;
      eat(game, 4);
    }
    expect(game.world.strays).toEqual([]);
    expect(bites.whole).toEqual([key]);
    expect(bites.pieces.length).toBe(slices.length - 1);
    expect(bites.points).toBeGreaterThan(0);
    expect(bites.points).toBe(all.points);
    expect(game.mass - mass).toBeCloseTo(one.mass - before, 3);
  });

  test('only the wreck breaks apart even when the hole covers it or dwarfs it', () => {
    const { d, w, need } = ARCH[key];
    const most = radiusForMass(1e12);
    if (Math.max(w, d) / 2 > most) {
      // No hole ever gets as wide as a large ship is long.
      const { game, bites } = table(key, most);
      put(game, key, 0.4, 0);
      eat(game, 6);
      expect(bites.whole).toEqual([key]);
      return expect(bites.pieces.length).toBeGreaterThan(0);
    }
    for (const r of [Math.max(Math.hypot(w, d) * 0.7, need * 1.1), (need / 0.25) * 1.05]) {
      const { game, bites } = table(key, r);
      put(game, key, 0.4, 0);
      eat(game, 6);
      expect(bites.whole).toEqual([key]);
      expect(bites.pieces).toHaveLength(key === 'rigopoppa' || key === 'rigoletto' ? slices.length - 1 : 0);
    }
  });
});

test('the pieces are numbered on from the kinds, and are what the whole thing is', () => {
  SLICES.forEach((s, k) => {
    expect(s.id).toBe(ARCHETYPES.length + k);
    expect([s.key, s.cat, s.need, s.worth, s.h]).toEqual([s.of.key, s.of.cat, s.of.need, s.of.worth, s.of.h]);
  });
});
