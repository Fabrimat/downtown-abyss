/** Life behind the wall: who is there, whether they have room for it, and what happens to them. */
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Act, JOB } from '../src/sim/folk';
import type { Game } from '../src/sim/game';
import { fillBlock, type Item } from '../src/sim/plan/fill';
import { Plan } from '../src/sim/plan/plan';
import { centroid } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';
import { DT, empty } from './places';

interface Prison {
  seed: number;
  items: readonly Item[];
  x: number;
  z: number;
  /** Pieces of wall, which tell how large it is. */
  walls: number;
}

const prisons: Prison[] = [];
for (const seed of [2, 7, 11]) {
  const plan = new Plan(seed);
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const f = plan.face(i, j);
    for (const block of f.net.blocks) {
      if (f.area.get(block.id) !== 'prison') continue;
      const [x, z] = centroid(block.pts);
      const { items } = fillBlock(block, 'prison', seed, plan.macro.density(x, z), []);
      const gate = items.find((it) => it.arch.key === 'prisongate');
      if (gate) prisons.push({ seed, items, x: gate.x, z: gate.z, walls: items.filter((it) => it.arch.key === 'prisonwall').length });
    }
  }
}

const people = (p: Prison): Item[] => p.items.filter((it) => it.arch.cat === 'people');
/** Things that somebody may touch: they sit on them, reach into them or stand up on them. */
const SOFT: ReadonlySet<ArchKey> = new Set<ArchKey>(['bench', 'cabbage', 'sunflower', 'basketball', 'washline']);

describe('the plan of a prison', () => {
  test('there are some, of more than one size', () => {
    const sizes = new Map<number, number>();
    for (const p of prisons) sizes.set(p.walls, (sizes.get(p.walls) ?? 0) + 1);
    console.info([...sizes].map(([w, n]) => `${n} with ${w} pieces of wall`).join(', '));
    expect(prisons.length).toBeGreaterThan(10);
    expect(sizes.size).toBeGreaterThan(1);
  });

  test('every one of them is full of life', () => {
    for (const p of prisons) {
      const all = people(p);
      const up = all.filter((it) => it.on);
      expect(up.length, 'guards on the towers and the gate').toBeGreaterThanOrEqual(4);
      for (const it of up) expect(it.folk?.role).toBe('police');
      expect(all.filter((it) => it.folk?.role === 'prisoner').length, `prisoners in city ${p.seed}`).toBeGreaterThanOrEqual(7);
      expect(p.items.filter((it) => it.arch.key === 'hoop').length, `hoops in city ${p.seed}, ${p.walls} walls`).toBe(2);
      expect(p.items.some((it) => it.arch.key === 'campbar')).toBe(true);
    }
    const share = (key: ArchKey): number => prisons.filter((p) => p.items.some((it) => it.arch.key === key)).length / prisons.length;
    console.info(['weights', 'cabbage', 'washline', 'bin', 'visitors', 'shed', 'floodlight', 'van', 'bench'].map((k) => `${k} ${share(k as ArchKey).toFixed(2)}`).join(', '));
    const rings = prisons.filter((p) => p.items.some((it) => it.round && it.roam! > 2)).length / prisons.length;
    expect(rings, 'prisons where they walk in a circle').toBe(1);
    console.info(`people ${Math.min(...prisons.map((p) => people(p).length))} to ${Math.max(...prisons.map((p) => people(p).length))}`);
    expect(share('visitors')).toBeGreaterThan(0.9);
    expect(share('washline')).toBeGreaterThan(0.6);
  });

  test('nobody stands inside of a thing, and nobody walks through one', () => {
    const wrong: string[] = [];
    for (const p of prisons) {
      const things = p.items.filter((it) => it.arch.cat !== 'people' && !SOFT.has(it.arch.key));
      const check = (it: Item, x: number, z: number, body: number): void => {
        for (const q of things) {
          const [s, c] = [Math.sin(q.yaw), Math.cos(q.yaw)];
          const [dx, dz] = [x - q.x, z - q.z];
          if (Math.abs(dx * c - dz * s) < (q.arch.w * q.sx) / 2 + body && Math.abs(dx * s + dz * c) < (q.arch.d * q.sz) / 2 + body) wrong.push(`${it.folk?.role ?? 'somebody'} (${it.round ? 'round' : it.folk?.act}) in ${q.arch.key}, city ${p.seed}, ${p.walls} walls`);
        }
      };
      for (const it of people(p)) {
        if (it.on) continue;
        if (!it.round) check(it, it.x, it.z, 0.05);
        else for (let k = 0; k < 24; k++) check(it, it.round[0] + Math.cos(k * 0.2618) * it.roam!, it.round[1] + Math.sin(k * 0.2618) * it.roam!, 0.25);
      }
    }
    expect([...new Set(wrong)]).toEqual([]);
  });
});

describe('a day in prison', () => {
  const p = prisons.find((q) => q.seed === 7 && q.items.some((it) => it.round && it.roam! > 3)) ?? prisons.find((q) => q.items.some((it) => it.round && it.roam! > 3))!;
  const open = (x: number, z: number): { game: Game; run: (s: number, each?: () => void) => void } => {
    const game = empty({ seed: p.seed, r: 0.8, x, z });
    game.time = 30;
    const run = (s: number, each?: () => void): void => {
      for (let t = 0; t < s; t += DT) {
        Object.assign(game.hole, { x, z, vx: 0, vz: 0 });
        game.hunger = 90;
        game.update(DT, 0, 0);
        each?.();
      }
    };
    return { game, run };
  };
  const all = (game: Game): Obj[] => [...game.world.chunks.values()].flatMap((c) => c.objs.filter((o): o is Obj => o !== null));

  test('they go round and round, and never meet', () => {
    const ring = p.items.find((it) => it.round && it.roam! > 3)!;
    const [x, z] = ring.round!;
    const { game, run } = open(x + 24, z + 24);
    run(1);
    const those = all(game).filter((o) => o.job === JOB.prisoner && o.arch.cat === 'people' && Math.abs(Math.hypot(o.x - x, o.z - z) - ring.roam!) < 0.05);
    expect(those.length).toBeGreaterThan(5);
    const was = those.map((o) => [o.x, o.z] as const);
    const way = those.map(() => 0);
    let near = Infinity;
    run(10, () => {
      for (const [k, o] of those.entries()) {
        const [ox, oz] = was[k]!;
        const step = Math.hypot(o.x - ox, o.z - oz);
        expect(step).toBeLessThan(0.1);
        way[k]! += step;
        was[k] = [o.x, o.z];
        for (const q of those) if (q !== o) near = Math.min(near, Math.hypot(q.x - o.x, q.z - o.z));
      }
    });
    for (const d of way) expect(d).toBeCloseTo(9, 0);
    expect(near).toBeGreaterThan(1.5);
  });

  test('a guard comes down with the tower, and is not afraid before', () => {
    const post = p.items.find((it) => it.arch.key === 'watchpost')!;
    const { game, run } = open(post.x, post.z);
    const tower = all(game).filter((o) => o.arch === ARCH.watchpost).sort((a, b) => Math.hypot(a.x - post.x, a.z - post.z) - Math.hypot(b.x - post.x, b.z - post.z))[0]!;
    const up = tower.top!;
    expect(up.arch.cat).toBe('people');
    run(2);
    expect(up.state).toBe(State.Aloft);
    expect(up.y).toBeGreaterThan(6);
    expect(game.claim(tower, 0, 0)).toBe(true);
    expect(tower.top).toBeNull();
    let low = up.y;
    run(4, () => (low = Math.min(low, up.y)));
    expect(low).toBeLessThan(1.5);
  });

  test('the guards run after those who get away', () => {
    const { game, run } = open(p.x + CH * 0.6, p.z);
    run(1);
    // In the yard, right behind the gate.
    const ring = p.items.find((it) => it.round && it.roam! > 3)!.round!;
    const [x, z] = [(p.x + ring[0]) / 2, (p.z + ring[1]) / 2];
    expect(game.people.escape(x, z, 1, 4)).toBeGreaterThan(0);
    expect(game.people.chase(x, z)).toBeGreaterThan(0);
    const hunters = game.people.list.filter((w) => w.active && w.obj.job === JOB.police && w.friend);
    expect(hunters.length).toBeGreaterThan(0);
    let caught = false;
    run(20, () => {
      caught ||= hunters.some((w) => w.active && w.mode === 'stare' && w.obj.act === Act.Point);
    });
    expect(caught, 'they caught somebody').toBe(true);
    // It ends by itself, whether they are quick enough or not.
    expect(hunters.filter((w) => w.active && w.mode === 'flee' && w.friend).length).toBe(0);
  });
});
