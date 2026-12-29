/** What happens when a dam loses its parts: warnings first, then the water, whatever the order and however large the hole. */
import { beforeAll, describe, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import { ARCH, BIRDS } from '../src/sim/archetypes';
import { FILLING,WARNING, WEAK, type DamEvent } from '../src/sim/dam';
import { Act, DEEP } from '../src/sim/folk';
import type { Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { DRY, FLOOR, HEAD, RIM, THICK, frameOf, partsOf, spotOf, type Dam, type Part } from '../src/sim/plan/dam';
import { Plan } from '../src/sim/plan/plan';
import { WATER } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';
import { clear, empty, live, massFor, walker } from './places';

const DT = 1 / 30;
const SEEDS = (process.env['SEEDS'] ?? '5,11').split(',').map(Number);

/** The dam closest to the birthplace. */
function nearest(seed: number): Dam {
  const plan = new Plan(seed);
  let best: Dam | null = null;
  for (let i = -3; i <= 2; i++) {
    for (let j = -3; j <= 2; j++) {
      if (!plan.macro.flow(i, j).lake) continue;
      for (const { dam } of plan.face(i, j).net.blocks) if (dam && (!best || Math.hypot(dam.x, dam.z) < Math.hypot(best.x, best.z))) best = dam;
    }
  }
  return best!;
}

class Visit {
  readonly game: Game;
  readonly said: { e: DamEvent; t: number }[] = [];
  t = 0;

  constructor(readonly seed: number, readonly q: Dam, readonly r = 1, relaxed = false, readonly a = 0, readonly d = q.deep - 40, from?: Frozen) {
    const [x, z] = spotOf(q, a, d);
    this.game = new Game({ seed, x, z, mass: massFor(r), mode: relaxed ? 'sated' : 'hungry', from, hooks: { ...NO_HOOKS, dam: (e) => void this.said.push({ e, t: this.t }) } });
    this.game.range = 150;
    this.game.prepare();
  }

  /** The hole stays where it is put, unless it is let go. */
  step(free = false, ix = 0, iz = 0): void {
    const { game } = this;
    game.mass = massFor(this.r);
    game.hunger = 90;
    game.attention = Math.min(game.attention, 1);
    if (!free) {
      [game.hole.x, game.hole.z] = spotOf(this.q, this.a, this.d);
      game.hole.vx = game.hole.vz = 0;
    }
    game.update(DT, ix, iz);
    if (game.choice) game.choose(game.choice[0]!);
    this.t += DT;
  }

  wait(seconds: number): void {
    for (const end = this.t + seconds; this.t < end; ) this.step();
  }

  until(e: DamEvent, seconds: number): boolean {
    for (const end = this.t + seconds; this.t < end && !this.heard(e); ) this.step();
    return this.heard(e);
  }

  heard(e: DamEvent): boolean {
    return this.said.some((s) => s.e === e);
  }

  at(e: DamEvent): number {
    return this.said.find((s) => s.e === e)!.t;
  }

  part([key, a, d]: Part): Obj | undefined {
    const [x, z] = spotOf(this.q, a, d);
    return this.game.world.chunkAt(x, z)?.objs.find((o) => o?.arch.key === key && Math.hypot(o.x - x, o.z - z) < 0.1) ?? undefined;
  }

  take(p: Part): void {
    const o = this.part(p);
    expect(o, `${p[0]} at ${p[1]},${p[2]}`).toBeDefined();
    this.game.world.destroy(o!);
  }

  /** What is below the wall and should not be there once the gorge is full. */
  under(): string[] {
    const out: string[] = [];
    const { world } = this.game;
    const look = (o: Obj | null): void => {
      // Swans swim on it.
      if (!o || BIRDS.has(o.arch.key)) return;
      const [a, d] = frameOf(this.q, o.x, o.z);
      if (Math.abs(a) > RIM || d < HEAD || d > this.q.deep - THICK) return;
      const over = WATER - world.land.ground(o.x, o.z);
      if (o.arch.cat === 'people' ? over > 0.4 && o.act !== undefined && !this.flies(o) : over > o.arch.h * o.sy + 0.6) out.push(`${o.arch.key} at ${a.toFixed(0)},${d.toFixed(0)}, ${over.toFixed(1)} m deep`);
    };
    for (const c of world.chunks.values()) c.objs.forEach(look);
    world.strays.forEach(look);
    for (const w of this.game.people.list) if (w.active) look(w.obj);
    return out;
  }

  private flies(o: Obj): boolean {
    return this.game.people.list.some((w) => w.active && w.obj === o && w.mode === 'fly');
  }
}

const props = (q: Dam): Part[] => partsOf(q).filter(([key]) => key === 'buttress');
const wall = (q: Dam): Part[] => partsOf(q).filter(([key]) => key === 'damwall');
const rest = (q: Dam): Part[] => partsOf(q).filter(([key]) => key === 'winchhouse' || key === 'powerhouse');

describe.each(SEEDS)('the dam of city %i', (seed) => {
  let q: Dam;
  beforeAll(() => {
    q = nearest(seed);
  }, 120_000);

  test('holds as long as nobody touches it, with a dry gorge', () => {
    const v = new Visit(seed, q, 0.6);
    v.wait(5);
    expect(v.said).toEqual([]);
    expect(v.game.reservoir.phase).toBe('whole');
    expect(v.game.world.land.pool!.low).toBe(DRY);
    expect(v.game.world.land.tide(...spotOf(q, 0, q.deep + 8))).toBe(WATER);
  });

  test.each([
    ['buttresses only', (): Part[] => props(q).slice(0, 3)],
    ['everything else first', (): Part[] => [...rest(q), ...props(q).slice(0, 2)]],
    ['the other way round', (): Part[] => [...props(q).slice(3), ...rest(q)]],
  ])('warns first and then gives way: %s', { timeout: 120_000 }, (_name, list) => {
    const v = new Visit(seed, q);
    v.wait(1);
    const parts = list();
    parts.forEach((p, k) => {
      v.take(p);
      v.wait(0.5);
      if (k < parts.length - 1) expect(v.heard('siren'), `after ${k + 1}`).toBe(false);
    });
    expect(v.said.filter((s) => s.e === 'crack').length).toBe(parts.length - 1);
    expect(v.heard('siren')).toBe(true);
    expect(v.heard('break')).toBe(false);
    expect(v.until('break', WARNING + 1)).toBe(true);
    expect(v.at('break') - v.at('siren')).toBeCloseTo(WARNING, 0);
    expect(v.until('full', FILLING + 5)).toBe(true);
    expect(v.game.world.land.pool!.low).toBe(WATER);
    v.wait(6);
    expect(v.under()).toEqual([]);
    expect(v.said.filter((s) => s.e === 'break' || s.e === 'siren' || s.e === 'full').length).toBe(3);
  });

  test('gives way at once without a piece of its wall', { timeout: 120_000 }, () => {
    for (const p of wall(q)) {
      const v = new Visit(seed, q);
      v.wait(1);
      v.take(p);
      v.wait(0.5);
      expect(v.said.map((s) => s.e)).toEqual(['break']);
      // Whatever goes next, it happens only once.
      for (const k of partsOf(q)) if (v.part(k)) v.take(k);
      v.wait(3);
      expect(v.said.length).toBe(1);
    }
  });

  test('gives a relaxed run more time', { timeout: 120_000 }, () => {
    const v = new Visit(seed, q, 1, true);
    v.wait(1);
    for (const p of props(q).slice(0, 3)) v.take(p);
    expect(v.until('break', 20)).toBe(true);
    expect(v.at('break') - v.at('siren')).toBeGreaterThan(WARNING + 3);
  });

  test.each([0.6, 3, 9, 20])('a hole of %f m stays on its side as long as the water is higher on the other', { timeout: 240_000 }, (r) => {
    for (const d of [q.deep - 30, q.deep + 40]) {
      const v = new Visit(seed, q, r, false, 0, d);
      const { hole, reservoir } = v.game;
      const sign = Math.sign(d - q.deep);
      const [tx, tz] = spotOf(q, 0, q.deep - sign * 60);
      for (let t = 0; t < 40; t += DT) {
        const far = Math.hypot(tx - hole.x, tz - hole.z) || 1;
        v.step(true, (tx - hole.x) / far, (tz - hole.z) / far);
        const [a, at] = frameOf(q, hole.x, hole.z);
        expect(Number.isFinite(hole.x + hole.z)).toBe(true);
        if (!reservoir.closed) break;
        if (Math.abs(a) < RIM) expect((at - q.deep) * sign, `${reservoir.phase} at ${t.toFixed(1)} s`).toBeGreaterThan(0);
      }
    }
  });

  test.each([1, 9, 20])('the water carries a hole of %f m that lies at the wall, and does not throw it', { timeout: 120_000 }, (r) => {
    for (const sign of [-1, 1]) {
      const v = new Visit(seed, q, r, false, 0, q.deep + sign * (THICK + r * 0.6));
      const { hole, reservoir } = v.game;
      v.step();
      if (reservoir.phase === 'whole') reservoir.breach();
      const [tx, tz] = spotOf(q, 0, q.deep);
      let most = 0;
      for (let t = 0; t < WARNING + 5; t += DT) {
        const [x, z] = [hole.x, hole.z];
        const far = Math.hypot(tx - x, tz - z) || 1;
        v.step(true, (tx - x) / far, (tz - z) / far);
        most = Math.max(most, Math.hypot(hole.x - x, hole.z - z));
      }
      expect(v.heard('break')).toBe(true);
      // 14 m/s is as fast as the water.
      expect(most).toBeLessThan(1.2);
    }
  });

  test('a wall that would break while nobody is there waits until somebody is, and pays once', { timeout: 120_000 }, () => {
    const v = new Visit(seed, q);
    v.wait(1);
    for (const p of props(q).slice(0, 3)) v.take(p);
    v.wait(1);
    expect(v.heard('siren')).toBe(true);
    const [x, z] = spotOf(q, 0, q.deep);
    const { game } = v;
    const go = (seconds: number, px: number, pz: number): void => {
      for (let t = 0; t < seconds; t += DT) {
        [game.hole.x, game.hole.z] = [px, pz];
        game.hole.vx = game.hole.vz = 0;
        game.hunger = 90;
        game.update(DT, 0, 0);
      }
    };
    go(15, x + 700, z);
    expect(game.world.chunkAt(x, z)).toBeUndefined();
    expect(v.heard('break')).toBe(false);
    go(3, ...spotOf(q, 0, q.deep - 40));
    expect(v.said.filter((s) => s.e === 'break').length).toBe(1);
    expect(game.world.gone('damwall', x, z)).toBe(true);
  });

  test('the water right behind the wall is as still as the lake', () => {
    const { land } = new Visit(seed, q).game.world;
    for (const a of [-6, 0, 6]) for (let d = q.deep + 4; d < q.deep + 9; d++) expect(land.still(...spotOf(q, a, d))).toBe(1);
  });

  test('a run that is put away goes on where the dam was', { timeout: 240_000 }, () => {
    const again = (v: Visit): Visit => new Visit(seed, q, 1, false, 0, v.d, JSON.parse(JSON.stringify(v.game.freeze(WORLD))) as Frozen);
    const v = new Visit(seed, q);
    v.wait(1);
    v.take(props(q)[0]!);
    v.wait(0.5);
    // What was gone before is no news.
    const one = again(v);
    one.wait(2);
    expect(one.said).toEqual([]);
    expect(one.game.reservoir.weak).toBe(1);
    // The warning starts anew.
    for (const p of props(q).slice(1, 3)) v.take(p);
    v.wait(1);
    expect(v.heard('siren')).toBe(true);
    const two = again(v);
    expect(two.until('break', WARNING + 2)).toBe(true);
    // The water has come in while nobody looked.
    v.until('break', 10);
    v.wait(5);
    const three = again(v);
    three.wait(3);
    expect(three.said).toEqual([]);
    expect(three.game.reservoir.phase).toBe('full');
    expect(three.game.world.land.pool!.low).toBe(WATER);
    expect(three.under()).toEqual([]);
  });

  test('is still broken for one who comes back', { timeout: 120_000 }, () => {
    const v = new Visit(seed, q);
    v.wait(1);
    v.take(wall(q)[1]!);
    v.wait(2);
    const { world } = v.game;
    world.stream(q.x + 3000, q.z, 110, Infinity);
    world.stream(q.x, q.z, 150, Infinity);
    v.wait(2);
    expect(v.said.filter((s) => s.e === 'break').length).toBe(1);
    expect(v.game.reservoir.phase === 'full' || v.game.reservoir.phase === 'flow').toBe(true);
  });

  test('gives way after so many steps', () => {
    expect(partsOf(q).filter(([key]) => key !== 'damwall').length).toBeGreaterThanOrEqual(WEAK);
  });
});

test('in a gorge that is half full things float and people swim at that level', { timeout: 120_000 }, () => {
  const seed = SEEDS[0]!;
  const q = nearest(seed);
  const [x, z] = spotOf(q, 0, q.deep - 40);
  const game = empty({ seed, x, z });
  const { world } = game;
  const { land } = world;
  clear(game);
  for (const c of world.chunks.values()) for (const o of [...c.objs]) if (o) world.destroy(o);
  const level = FLOOR + 5;
  land.pool!.low = level;
  expect(land.surface(x, z)).toBe(level);
  expect(world.open(x, z)).toBe(true);
  const tree = world.spawn(ARCH.tree, x + 6, z, 0, 1, 1, 1, 0xffffff, State.Still);
  tree.y = 2;
  game.bodies.add(tree);
  const w = walker(game, x, z);
  let swam = 0;
  live(game, 12, () => {
    const { obj } = w;
    if (w.mode !== 'swim' || level - land.ground(obj.x, obj.z) < 1.4) return;
    swam += DT;
    expect(obj.act).toBe(Act.Swim);
    if (swam > 2) expect(Math.abs(obj.y + DEEP)).toBeLessThan(0.6);
  }, ['people']);
  expect(swam).toBeGreaterThan(4);
  expect(tree.state).not.toBe(State.Gone);
  expect(Math.abs(tree.y)).toBeLessThan(2);
  expect(Math.abs(land.surface(tree.x, tree.z) - level)).toBeLessThan(0.01);
});
