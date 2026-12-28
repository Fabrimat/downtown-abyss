/**
 * Life on the water: where boats go, that nobody gets stuck, and what happens when the hole comes.
 * SEEDS and MINUTES make the runs longer.
 */
import { describe, expect, test } from 'vitest';
import { AFLOAT, ARCH, BIRDS, FLAT, type ArchKey } from '../src/sim/archetypes';
import type { Boat } from '../src/sim/boats';
import { Game, NO_HOOKS } from '../src/sim/game';
import { WATER } from '../src/sim/terrain';
import { State, type Chunk, type Obj } from '../src/sim/world';
import { massFor, waters, type Waters } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [7, 2, 11];
const MINUTES = Number(process.env['MINUTES'] ?? 4);
const STEP = 1 / 30;
const KINDS: readonly Waters[] = ['port', 'coast', 'offing', 'lake', 'river'];

function afloat(seed: number, x: number, z: number, r = 6, hooks = {}): Game {
  const game = new Game({ seed, x, z, mass: massFor(r), mode: 'sated', hooks: { ...NO_HOOKS, ...hooks } });
  look(game, 0);
  game.range = game.lens.range;
  game.prepare();
  return game;
}

/** Sends all boats away. */
function calm(game: Game): void {
  for (const b of game.boats.list) {
    if (!b.active) continue;
    game.world.destroy(b.obj);
    game.boats.release(b);
  }
}

function look(game: Game, dt: number): void {
  game.lens.follow(game.hole, dt, 390 / 844);
}

type Box = [x: number, z: number, sin: number, cos: number, w: number, d: number];

const box = (o: Obj): Box => {
  const sin = 2 * (o.qx * o.qz + o.qw * o.qy);
  const cos = 1 - 2 * (o.qy * o.qy + o.qz * o.qz);
  const n = Math.hypot(sin, cos) || 1;
  return [o.x, o.z, sin / n, cos / n, (o.arch.w * o.sx) / 2, (o.arch.d * o.sz) / 2];
};

/** Metres between two rectangles along the axis that separates them best. Negative when they overlap. */
function between(a: Box, b: Box): number {
  let best = -Infinity;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  for (const q of [a, b]) {
    for (const [ux, uz] of [[q[2], q[3]], [q[3], -q[2]]] as const) {
      const half = (p: Box): number => Math.abs(p[2] * ux + p[3] * uz) * p[5] + Math.abs(p[3] * ux - p[2] * uz) * p[4];
      best = Math.max(best, Math.abs(dx * ux + dz * uz) - half(a) - half(b));
    }
  }
  return best;
}

/** What is wrong with where a boat is, checked without any of its own rules. */
function trouble(game: Game, b: Boat): string {
  const { land } = game.world;
  const me = box(b.obj);
  for (const f of [-1, 0, 1]) {
    for (const s of [-1, 1]) {
      const x = me[0] + me[2] * f * me[5] + me[3] * s * me[4];
      const z = me[1] + me[3] * f * me[5] - me[2] * s * me[4];
      if (land.ground(x, z) > WATER) return 'on land';
      if (land.deck(x, z)) return 'below a bridge';
    }
  }
  if (b.obj.y < -0.1 || b.obj.y > 0.1) return '';
  for (const o of game.boats.list) if (o !== b && o.active && Math.abs(o.obj.y) < 0.1 && between(me, box(o.obj)) < 0) return `in a ${o.obj.arch.key}`;
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const c = game.world.chunkAt(me[0] + i * 20, me[1] + j * 20);
      if (!c) continue;
      for (const k of c.data.floats) {
        const o = c.objs[k];
        if (o && o.state === State.Still && !BIRDS.has(o.arch.key) && !FLAT.has(o.arch.key) && between(me, box(o)) < 0) return `in a moored ${o.arch.key}`;
      }
    }
  }
  return '';
}

const sailed = new Map<Waters, Set<ArchKey>>();

describe.each(SEEDS)('boats of city %i', (seed) => {
  const places = waters(seed);
  test.each(KINDS.filter((k) => places[k]))('keep to the water and keep going: %s', { timeout: 240_000 }, (kind) => {
    const [x, z] = places[kind]!;
    const game = afloat(seed, x, z, 8);
    const env = { x, z, r: 0.1, range: 100 };
    const found = new Map<string, number>();
    const seen = new Map<Obj, { x: number; z: number; way: number; since: number }>();
    let worst = 0;
    let who = '';
    let boats = 0;
    let n = 0;
    let way = 0;
    game.world.stream(x, z, 110, Infinity);
    for (let k = 0; k * STEP < MINUTES * 60; k++) {
      game.boats.update(STEP, env);
      game.birds.update(STEP, env);
      if (k % 6 !== 0) continue;
      n++;
      for (const b of game.boats.list) {
        if (!b.active) continue;
        boats++;
        const what = trouble(game, b);
        if (what) found.set(`${b.obj.arch.key} ${what}`, (found.get(`${b.obj.arch.key} ${what}`) ?? 0) + 1);
        const p = seen.get(b.obj) ?? { x: b.obj.x, z: b.obj.z, way: 0, since: k * STEP };
        const d = Math.hypot(b.obj.x - p.x, b.obj.z - p.z);
        // Three metres away from where it was: it got somewhere.
        if (d > 3) {
          way += d;
          Object.assign(p, { x: b.obj.x, z: b.obj.z, since: k * STEP });
          (sailed.get(kind) ?? sailed.set(kind, new Set()).get(kind)!).add(b.obj.arch.key);
        } else if (k * STEP - p.since > worst) {
          worst = k * STEP - p.since;
          who = `${b.obj.arch.key} at ${b.obj.x.toFixed(0)}, ${b.obj.z.toFixed(0)}`;
        }
        seen.set(b.obj, p);
      }
      for (const o of seen.keys()) if (o.state === State.Gone) seen.delete(o);
    }
    if (process.env['REPORT']) console.log(seed, kind, `boats ${(boats / n).toFixed(1)} of ${game.boats.target}, longest wait ${worst.toFixed(0)} s (${who}),${(way / boats * n / (MINUTES * 60)).toFixed(2)} m/s`, [...found]);
    expect([...found]).toEqual([]);
    expect(boats / n, 'boats on average').toBeGreaterThan(kind === 'river' ? 1 : 2);
    expect(worst, `longest time in one place: ${who}`).toBeLessThan(45);
    expect(way).toBeGreaterThan(100);
  });
});

test('sea, lakes and rivers have boats of their own', () => {
  const at = (...k: Waters[]): ArchKey[] => k.flatMap((w) => [...(sailed.get(w) ?? [])]);
  expect(at('port', 'coast', 'offing')).toEqual(expect.arrayContaining(['trawler', 'sailboat', 'ferry', 'freighter', 'tug', 'dolphin']));
  expect(at('lake')).toEqual(expect.arrayContaining(['rowboat', 'pedalo', 'sailboat']));
  expect(at('river')).toEqual(expect.arrayContaining(['barge', 'boat']));
  expect(at('lake')).not.toContain('freighter');
});

describe('the hole on the water', () => {
  const SEA = waters(7).offing!;

  test('swallows a boat with everybody aboard', () => {
    let people = 0;
    const game = afloat(7, ...SEA, 12, { swallowed: (o: Obj, _p: number, _m: number, _r: number, n: number) => void (o.arch.key === 'ferry' && (people += n)) });
    calm(game);
    const b = game.boats.put('ferry', game.hole.x + 6, game.hole.z, 0)!;
    const { riders } = b.obj;
    expect(riders).toBeGreaterThan(10);
    let k = 0;
    for (; k < 60 * 6 && people === 0; k++) {
      game.update(1 / 60, 0, 0);
      game.choice = null;
    }
    expect(people, `after ${k} steps`).toBeGreaterThan(0);
    expect(people).toBe(riders);
    expect(game.aboard).toBeGreaterThanOrEqual(riders);
  });

  test('needs its size: small ones for a small hole, ships for a huge one', () => {
    const need = (k: ArchKey): number => ARCH[k].need;
    expect(Math.max(need('gull'), need('buoy'), need('swan'))).toBeLessThan(0.85);
    expect(need('rowboat')).toBeLessThan(2);
    expect(need('sailboat')).toBeLessThan(need('trawler'));
    expect(Math.min(need('ferry'), need('freighter'))).toBeGreaterThan(8);
  });

  test('does not empty the sea by standing there', { timeout: 60_000 }, () => {
    const eaten = new Map<string, number>();
    const game = afloat(7, ...waters(7).coast!, 3.5, { swallowed: (o: Obj) => void eaten.set(o.arch.key, (eaten.get(o.arch.key) ?? 0) + 1) });
    for (let k = 0; k < 30 * 120; k++) {
      game.update(STEP, 0, 0);
      look(game, STEP);
      game.mass = massFor(3.5);
      game.choice = null;
    }
    const boats = [...eaten].filter(([k]) => AFLOAT.has(k as ArchKey) && ARCH[k as ArchKey].cat === 'vehicles').reduce((n, [, v]) => n + v, 0);
    expect(boats, JSON.stringify([...eaten])).toBeLessThan(4);
  });

  test('makes boats turn away', () => {
    const game = afloat(7, ...SEA, 5);
    calm(game);
    const { hole } = game;
    // Straight at the hole.
    const b = game.boats.put('sailboat', hole.x, hole.z + 26, Math.PI)!;
    let closest = Infinity;
    for (let k = 0; k < 30 * 25 && b.active; k++) {
      game.boats.update(STEP, { x: hole.x, z: hole.z, r: hole.r, range: 90 });
      closest = Math.min(closest, Math.hypot(b.obj.x - hole.x, b.obj.z - hole.z));
    }
    expect(closest).toBeGreaterThan(hole.r + b.r);
  });
});

describe('birds on the water', () => {
  test('fly up when the hole comes, and sit down again where they were', () => {
    let flights = 0;
    const [x, z] = waters(7).coast!;
    const game = afloat(7, x, z, 2, { flight: () => flights++ });
    calm(game);
    const birds: Obj[] = [];
    for (const c of game.world.chunks.values()) for (const k of c.data.floats) if (BIRDS.has(c.objs[k]!.arch.key)) birds.push(c.objs[k]!);
    expect(birds.length).toBeGreaterThan(5);
    let flown = 0;
    for (const o of birds.slice(0, 12)) {
      const home = [o.x, o.y, o.z, o.sx, o.sy];
      const env = { x: o.x + 2.2, z: o.z, r: 2 };
      let up = 0;
      for (let k = 0; k < 90; k++) {
        game.birds.update(STEP, env);
        up = Math.max(up, o.y);
      }
      if (o.state !== State.Driven) continue;
      flown++;
      expect(up).toBeGreaterThan(1.2);
      expect(Math.hypot(o.x - env.x, o.z - env.z)).toBeGreaterThan(env.r);
      env.x += 500;
      let last = o.y;
      for (let k = 0; k < 30 * 30; k++) {
        game.birds.update(STEP, env);
        expect(Math.abs(o.y - last)).toBeLessThan(0.7);
        last = o.y;
      }
      expect([o.x, o.y, o.z, o.sx, o.sy]).toEqual(home);
      expect(o.state).toBe(State.Still);
      expect(o.chunk!.objs[o.index]).toBe(o);
    }
    expect(flown).toBeGreaterThan(5);
    expect(flights).toBeGreaterThan(0);
  });

  /** Gulls on a post, as pairs of post and bird. */
  const perched = (game: Game): { c: Chunk; k: number }[] => [...game.world.chunks.values()].flatMap((c) => c.data.floats.filter((k) => c.objs[k] && c.objs[k].arch === ARCH.gull && c.objs[k].y > 0).map((k) => ({ c, k })));

  test('do not hang in the air when their post has been eaten', () => {
    const places = [7, 2, 11].flatMap((seed) => Object.values(waters(seed)).map((at) => ({ seed, at })));
    const place = places.find(({ seed, at }) => perched(afloat(seed, ...at, 2)).length > 1)!;
    const [x, z] = place.at;
    const game = afloat(place.seed, x, z, 2);
    calm(game);
    const [first, second] = perched(game);
    // The one is disturbed, and comes down to the water without a jump.
    const o = first!.c.objs[first!.k]!;
    game.world.destroy(first!.c.objs[first!.k - 1]!);
    const env = { x: o.x + 2.2, z: o.z, r: 2 };
    for (let k = 0; k < 90; k++) game.birds.update(STEP, env);
    env.x += 25;
    let last = o.y;
    for (let k = 0; k < 30 * 30; k++) {
      game.birds.update(STEP, env);
      expect(Math.abs(o.y - last)).toBeLessThan(0.5);
      last = o.y;
    }
    expect(o.y).toBe(0);
    // The other comes back together with its chunk.
    const { c, k } = second!;
    game.world.destroy(c.objs[k - 1]!);
    // Chunks stay for as long as the camera sees them.
    const go = (to: number): void => {
      game.hole.x = to;
      for (let i = 0; i < 90; i++) look(game, STEP);
      game.world.stream(to, z, 110, Infinity);
    };
    go(x + 1000);
    expect(game.world.chunks.has(c.key)).toBe(false);
    go(x);
    const back = game.world.chunks.get(c.key)!;
    expect(back.objs[k - 1]).toBeNull();
    expect(back.objs[k]!.y).toBe(0);
  });

  test('can be caught by a hole that is quick', () => {
    let birds = 0;
    const [x, z] = waters(7).coast!;
    const game = afloat(7, x, z, 2.5, { swallowed: (o: Obj) => void (BIRDS.has(o.arch.key) && birds++) });
    for (let k = 0; k < 30 * 60; k++) {
      let best: Obj | null = null;
      let near = 60;
      for (const c of game.world.chunks.values()) {
        for (const i of c.data.floats) {
          const o = c.objs[i];
          const d = o && o.state === State.Still && BIRDS.has(o.arch.key) ? Math.hypot(o.x - game.hole.x, o.z - game.hole.z) : Infinity;
          if (d >= near) continue;
          near = d;
          best = o;
        }
      }
      const dx = best ? (best.x - game.hole.x) / near : 1;
      const dz = best ? (best.z - game.hole.z) / near : 0;
      game.gulp();
      game.update(STEP, dx, dz);
      look(game, STEP);
      game.mass = massFor(2.5);
      game.choice = null;
    }
    expect(birds).toBeGreaterThan(3);
  });
});

test('the same run gives the same boats', () => {
  const run = (): number[] => {
    const game = afloat(7, ...waters(7).coast!, 6);
    for (let k = 0; k < 300; k++) game.update(STEP, 0.4, 0.2);
    return game.boats.list.filter((b) => b.active).flatMap((b) => [b.obj.x, b.obj.z, b.yaw]);
  };
  const first = run();
  expect(first.length).toBeGreaterThan(5);
  expect(run()).toEqual(first);
});
