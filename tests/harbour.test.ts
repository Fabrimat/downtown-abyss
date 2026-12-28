/** Harbours, fishing villages and beaches of many cities: complete, by the water, and with a ferry that comes and goes. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Item } from '../src/sim/plan/fill';
import type { Quay } from '../src/sim/plan/macro';
import { away } from '../src/sim/plan/shape';
import { dress } from '../src/sim/seasonal';
import { CH, WATER } from '../src/sim/terrain';
import { World } from '../src/sim/world';
import { massFor } from './places';

const SEEDS = (process.env['SEEDS'] ?? '1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number);

/** Do two things stand in each other, as rectangles? Their edges may touch. */
function overlap(a: Item, b: Item): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  for (const q of [a, b]) {
    for (const [ux, uz] of [[Math.sin(q.yaw), Math.cos(q.yaw)], [Math.cos(q.yaw), -Math.sin(q.yaw)]] as const) {
      const half = (p: Item): number => (Math.abs(Math.sin(p.yaw) * ux + Math.cos(p.yaw) * uz) * p.arch.d * p.sz + Math.abs(Math.cos(p.yaw) * ux - Math.sin(p.yaw) * uz) * p.arch.w * p.sx) / 2;
      if (Math.abs(dx * ux + dz * uz) > half(a) + half(b) - 0.05) return false;
    }
  }
  return true;
}

/** The harbour of the first town. */
function quayOf(world: World): Quay {
  const { macro } = world.cutter.plan;
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      for (const south of [false, true]) {
        const l = macro.link(i, j, south);
        const land = l.a.sea ? l.b : l.a;
        if (l.port && land.i >= 0 && land.i <= 1 && land.j >= 0 && land.j <= 1) {
          const [x, z] = macro.at(l, l.coast);
          return macro.quay(x, z)!;
        }
      }
    }
  }
  throw new Error('the first town has no harbour');
}

/** Everything around it. */
function port(seed: number): { world: World; items: Item[] } {
  const world = new World(seed);
  const { cutter } = world;
  const q = quayOf(world);
  const items: Item[] = [];
  const n = 7;
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      for (const it of cutter.cut(Math.floor((q.x + q.vx * 80) / CH) + i, Math.floor((q.z + q.vz * 80) / CH) + j).items) {
        const u = (it.x - q.x) * q.ux + (it.z - q.z) * q.uz;
        const v = (it.x - q.x) * q.vx + (it.z - q.z) * q.vz;
        if (Math.abs(u) < 330 && v > -36 && v < 215) items.push(it);
      }
    }
  }
  return { world, items };
}

describe('the harbour of the first town', () => {
  const least: Partial<Record<ArchKey, number>> = { gantry: 6, stacker: 2, containers: 30, freighter: 3, lighthouse: 1, beacon: 2, ferryhall: 1, linkspan: 1, harbourmaster: 1, fishhall: 1, icehouse: 1, trawler: 4, pontoon: 9, yacht: 7, mole: 14, bollard: 20 };
  const missing: string[] = [];
  let cities = 0;

  test.each(SEEDS)('city %i', (seed) => {
    const { world, items } = port(seed);
    const count = new Map<string, number>();
    for (const it of items) count.set(it.arch.key, (count.get(it.arch.key) ?? 0) + 1);
    const gone = Object.entries(least).filter(([k, n]) => (count.get(k) ?? 0) < n!);
    cities++;
    if (gone.length > 0) missing.push(`${seed}: ${gone.map(([k]) => `${k} ${count.get(k) ?? 0}`).join(', ')}`);
    // Whatever stands there stands on dry land, and not in anything else of its size.
    const wrong: string[] = [];
    const large = items.filter((it) => it.arch.cat === 'buildings' || it.arch.key === 'container' || it.arch.key === 'containers' || it.arch.key === 'linkspan');
    for (const it of large) {
      if (world.land.surface(it.x, it.z) < -0.3) wrong.push(`${it.arch.key} is in the water`);
      for (const o of large) {
        if (o === it) continue;
        if (overlap(it, o)) wrong.push(`${it.arch.key} is in a ${o.arch.key}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test('has everything a harbour needs, nearly everywhere', () => {
    // A river mouth or a bend may cost a part of it, but not often.
    expect(missing.length / cities, missing.join('\n')).toBeLessThan(0.2);
  });
});

test('fishing villages and beaches lie by the water, and there are enough of them', () => {
  const inland: string[] = [];
  const count = { fishing: 0, beach: 0 };
  for (const seed of SEEDS.slice(0, 6)) {
    const { plan } = new World(seed).cutter;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const f = plan.face(i, j);
        const shores = f.net.lines.filter((l) => l.kind === 'shore');
        for (const b of f.net.blocks) {
          const area = f.area.get(b.id);
          if (area !== 'fishing' && area !== 'beach') continue;
          count[area]++;
          let d = Infinity;
          for (let k = 0; k < b.pts.length; k += 2) for (const l of shores) d = Math.min(d, away(l.pts, b.pts[k]!, b.pts[k + 1]!));
          if (d > (area === 'beach' ? 1 : 300)) inland.push(`${area} in ${seed}: ${d.toFixed(0)} m from the shore`);
        }
      }
    }
  }
  expect(inland).toEqual([]);
  expect(count.fishing, 'blocks of fishing villages').toBeGreaterThan(30);
  expect(count.beach, 'beaches').toBeGreaterThan(8);
});

test('a beach has the same places in every season', () => {
  let places = 0;
  for (const seed of SEEDS.slice(0, 4)) {
    const { cutter } = new World(seed);
    const { plan } = cutter;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const f = plan.face(i, j);
        for (const b of f.net.blocks) {
          if (f.area.get(b.id) !== 'beach') continue;
          for (let k = 0; k < b.pts.length; k += 12) {
            const tile = cutter.cut(Math.floor(b.pts[k]! / CH), Math.floor(b.pts[k + 1]! / CH));
            const [summer, ...rest] = (['summer', 'autumn', 'winter', 'spring'] as const).map((s) => dress(tile, cutter, s));
            // Both things of a place lie close to its middle.
            for (const other of rest) {
              expect(other.length).toBe(summer!.length);
              other.forEach((it, n) => expect(Math.hypot(it.x - summer![n]!.x, it.z - summer![n]!.z)).toBeLessThan(1));
            }
            places += summer!.length;
          }
        }
      }
    }
  }
  expect(places).toBeGreaterThan(200);
});

describe('the ferry', () => {
  const STEP = 1 / 30;
  const open = (seed: number, out: number, r = 4): Game => {
    const world = new World(seed);
    const { berth } = world.cutter.ports.get(quayOf(world));
    const game = new Game({ seed, x: berth.x + berth.dx * out + berth.dz * 25, z: berth.z + berth.dz * out - berth.dx * 25, mass: massFor(r), mode: 'sated', hooks: NO_HOOKS });
    game.lens.follow(game.hole, 0, 390 / 844);
    game.range = game.lens.range;
    game.prepare();
    return game;
  };
  const find = (game: Game) => game.boats.list.find((b) => b.active && b.kind.habit === 'call');

  test.each([1, 2, 5])('lies at its berth, sails, and another one comes in: city %i', { timeout: 120_000 }, (seed) => {
    const game = open(seed, 20);
    const { berth } = game.world.cutter.ports.get(game.world.plan.macro.quay(game.hole.x, game.hole.z)!);
    const env = { x: game.hole.x, z: game.hole.z, r: 0.1, range: game.range };
    const far = (): number | null => {
      const b = find(game);
      return b ? Math.hypot(b.obj.x - berth.x, b.obj.z - berth.z) : null;
    };
    expect(far()).toBeLessThan(0.1);
    let sailed = -1;
    let gone = -1;
    let back = -1;
    let jump = 0;
    let last = far();
    for (let t = 0; t < 420 && back < 0; t += STEP) {
      game.boats.update(STEP, env);
      const d = far();
      if (d !== null && last !== null) jump = Math.max(jump, Math.abs(d - last));
      last = d;
      if (sailed < 0 && d !== null && d > 60) sailed = t;
      if (sailed >= 0 && gone < 0 && d === null) gone = t;
      if (gone >= 0 && d !== null && d < 0.1) back = t;
    }
    expect(sailed).toBeGreaterThan(0);
    expect(gone).toBeGreaterThan(sailed);
    expect(back).toBeGreaterThan(gone);
    // It never leaps.
    expect(jump).toBeLessThan(5.5 * STEP * 1.05);
  });

  test('is followed by another one, whoever takes its place in the list', { timeout: 120_000 }, () => {
    const game = open(2, 20);
    const env = { x: game.hole.x, z: game.hole.z, r: 0.1, range: game.range };
    const { boats } = game;
    const first = find(game)!;
    game.world.destroy(first.obj);
    boats.release(first);
    expect(boats.ferry).toBeNull();
    // Somebody else sails in its place at once, and stays.
    const other = boats.put('rowboat', env.x, env.z, 0)!;
    expect(other).toBe(first);
    let next = -1;
    for (let t = 0; t < 120 && next < 0; t += STEP) {
      boats.update(STEP, env);
      if (find(game)) next = t;
    }
    expect(next).toBeGreaterThan(20);
  });

  test('waits when the hole is in its way', () => {
    const game = open(1, 40);
    const { berth } = game.world.cutter.ports.get(game.world.plan.macro.quay(game.hole.x, game.hole.z)!);
    const env = { x: berth.x + berth.dx * 40, z: berth.z + berth.dz * 40, r: 5, range: game.range };
    let near = Infinity;
    for (let t = 0; t < 90; t += STEP) {
      game.boats.update(STEP, env);
      const b = find(game);
      if (b) near = Math.min(near, Math.hypot(b.obj.x - env.x, b.obj.z - env.z) - b.obj.arch.d / 2);
    }
    expect(find(game)).toBeDefined();
    expect(near).toBeGreaterThan(env.r);
    expect(game.world.land.ground(berth.x, berth.z)).toBeLessThan(WATER - 2);
  });
});
