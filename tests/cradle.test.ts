/** A run begins where nothing goes down by itself: the first bite is the choice of the player. PART=0-200 looks at more cities. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Autoplayer, CALM_TITLE } from '../src/sim/autoplayer';
import { cradle } from '../src/sim/cradle';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Cutter, Item, Tile } from '../src/sim/plan/chunk';
import { Plan } from '../src/sim/plan/plan';
import { away } from '../src/sim/plan/shape';
import type { Site } from '../src/sim/plan/site';
import { canSwallow } from '../src/sim/rules';
import { SEASONS } from '../src/sim/seasons';
import { CH } from '../src/sim/terrain';

const DT = 1 / 30;
const [FROM, TO] = (process.env['PART'] ?? '0-24').split('-').map(Number) as [number, number];
const seedOf = (k: number): number => k * 7919 + 1;

/** A run, or the city behind the title page, as the page of the game makes it for a phone. */
function start(k: number, mass: number, eaten: string[] = []): Game {
  const game = new Game({ seed: seedOf(k), mass, season: SEASONS[k % 4]!, mode: k % 2 ? 'sated' : 'hungry', hooks: { ...NO_HOOKS, swallowed: (o) => void eaten.push(o.arch.key) } });
  game.lens.cut(game.hole);
  game.lens.follow(game.hole, 0, 390 / 844);
  game.range = game.lens.range;
  game.prepare();
  return game;
}

const cities = Array.from({ length: TO - FROM }, (_, k) => FROM + k);

describe.each([['a run', 0], ['behind the title', 30]] as const)('%s', (_, mass) => {
  test('nobody and nothing goes down in the first two seconds', { timeout: 600_000 }, () => {
    for (const k of cities) {
      const eaten: string[] = [];
      const game = start(k, mass, eaten);
      const { world, hole } = game;
      const destroy = world.destroy.bind(world);
      // Crumbs vanish without a word.
      world.destroy = (o) => {
        if (Math.hypot(o.x - hole.x, o.z - hole.z) < hole.r + 0.5) eaten.push(`${o.arch.key}, a crumb`);
        destroy(o);
      };
      // Behind the title nobody has a hand on it, but it plays by itself.
      const auto = mass > 0 ? new Autoplayer(game) : null;
      if (auto) auto.rest = CALM_TITLE;
      for (let t = 0; t < 2; t += DT) {
        auto?.update(DT);
        game.update(DT, auto?.ix ?? 0, auto?.iz ?? 0);
      }
      if (auto) expect(auto.rest).toBeGreaterThan(0);
      // Somewhere else a car may push a cone aside.
      expect(game.bodies.list.filter((b) => b.active && Math.hypot(b.obj!.x - hole.x, b.obj!.z - hole.z) < 4).map((b) => b.obj!.arch.key), `city ${k}`).toEqual([]);
      expect(eaten, `city ${k}`).toEqual([]);
    }
  });
});

test.each([0, 30])('nothing large stands half over it, and no road leads through it, with a mass of %i', { timeout: 600_000 }, (mass) => {
  for (const k of cities) {
    const game = start(k, mass);
    const { hole, world } = game;
    for (const c of world.chunks.values()) for (const o of c.objs) if (o) expect(game.under(o, hole.r), `${o.arch.key} in city ${k}`).toBe(false);
    for (const l of world.cutter.lines(hole.x, hole.z)) expect(away(l.pts, hole.x, hole.z), `city ${k}`).toBeGreaterThan(l.half + hole.r);
  }
});

test('something small to eat lies a short way off', { timeout: 600_000 }, () => {
  for (const k of cities) {
    const { hole, world } = start(k, 0);
    const near = world.strays.filter((o) => canSwallow(o.need, hole.r, 1) && Math.hypot(o.x - hole.x, o.z - hole.z) < 6);
    expect(near.length, `city ${k}`).toBeGreaterThan(1);
    // And none of it in a wall or on the road.
    for (const o of world.strays) expect(world.cutter.onRoad(o.x, o.z), `${o.arch.key} in city ${k}`).toBe(false);
  }
});

test('a city has one place to start, in every season and every mode', { timeout: 600_000 }, () => {
  for (const k of cities.slice(0, 6)) {
    const places = SEASONS.flatMap((season) => (['hungry', 'sated'] as const).map((mode) => new Game({ seed: seedOf(k), season, mode }).hole)).map((h) => `${h.x} ${h.z}`);
    expect(new Set(places).size).toBe(1);
  }
});

test('a rare place is noticed as well where the start has cut the city before', { timeout: 600_000 }, () => {
  const seen = { dam: 0, fair: 0, pad: 0, mall: 0, office: 0, arena: 0, zoo: 0 };
  for (const seed of [1, 2, 3, 5]) {
    const plan = new Plan(seed);
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        for (const b of plan.face(i, j).net.blocks) {
          for (const what of ['dam', 'fair', 'pad', 'mall', 'office', 'arena', 'zoo'] as const) {
            const q = b[what];
            if (!q) continue;
            const { world } = new Game({ seed, plan, x: q.x, z: q.z });
            const { cut } = cradle(world.cutter, q.x, q.z);
            expect(cut.length).toBeGreaterThan(0);
            world.keep(cut);
            world.stream(q.x, q.z, 40, Infinity);
            const found = what === 'office' ? world.offices.get(q.id) : world[what];
            expect(found?.id, `${what} of city ${seed}`).toBe(q.id);
            seen[what]++;
            if (what === 'dam' || what === 'office') continue;
            // As if another one had come into the picture since. All streets are there, so none of them is made again.
            world[what] = { ...(q as Site), id: -7, x: q.x + 900 };
            world.stream(q.x, q.z, 35, Infinity);
            expect(world[what]?.id, `back at the ${what} of city ${seed}`).toBe(q.id);
          }
        }
      }
    }
  }
  for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0);
});

describe('where there is no room', () => {
  /** A real city, but with something on every square metre. */
  function full(what: (x: number, z: number) => Item['arch']): { cutter: Cutter; x: number; z: number } {
    const { world, startX, startZ } = new Game({ seed: 1 });
    const { cutter } = world;
    const cut = (cx: number, cz: number): Tile => {
      const items: Item[] = [];
      for (let i = 0.5; i < CH; i++) for (let j = 0.5; j < CH; j++) items.push({ arch: what(cx * CH + i, cz * CH + j), x: cx * CH + i, z: cz * CH + j, yaw: 0, sx: 1, sy: 1, sz: 1, tint: 0 });
      return { ...cutter.cut(cx, cz), items };
    };
    return { cutter: new Proxy(cutter, { get: (c, key) => (key === 'cut' ? cut : Reflect.get(c, key, c) as unknown) }), x: startX, z: startZ };
  }

  test('the few small things there are left out, the same ones each time', () => {
    const { cutter, x, z } = full(() => ARCH.cone);
    const a = cradle(cutter, x, z);
    expect(cradle(cutter, x, z)).toEqual(a);
    const { world } = new Game({ seed: 1, x, z });
    world.keep(a.cut);
    world.miss(a.without);
    world.stream(a.x, a.z, 40, Infinity);
    let left = 0;
    for (const c of world.chunks.values()) {
      for (const o of c.objs) {
        if (o?.arch !== ARCH.cone) continue;
        left++;
        expect(Math.hypot(o.x - a.x, o.z - a.z)).toBeGreaterThan(1.7);
      }
    }
    expect(left).toBeGreaterThan(1000);
    // What is eaten next to it later is remembered as well.
    const chunk = world.chunkAt(a.x, a.z)!;
    const last = chunk.objs.filter((o) => o !== null).at(-1)!;
    const { index } = last;
    world.destroy(last);
    const bits = [...world.missing()].find(([cx, cz]) => cx === chunk.cx && cz === chunk.cz)![2];
    expect(bits[index >> 3]! & (1 << (index & 7))).not.toBe(0);
  });

  test('large things stay, and the run starts where it was planned', () => {
    const { cutter, x, z } = full(() => ARCH.house);
    expect(cradle(cutter, x, z)).toMatchObject({ x, z, without: [] });
  });
});
