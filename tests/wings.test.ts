/** Birds fold their wings when they sit and use them when they are in the air. */
import type { BufferAttribute } from 'three';
import { describe, expect, test } from 'vitest';
import { WINGS, wing } from '../src/core/wings';
import { buildModel } from '../src/render/geometry';
import { MOVES } from '../src/render/models/parts';
import { Animals } from '../src/sim/animals';
import { ARCH, BIRDS, type ArchKey } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { Obj, State, type World } from '../src/sim/world';
import { massFor, waters } from './places';

const STEP = 1 / 30;

/** What the shader reads from the scale. */
const read = (o: Obj): { open: number; up: number } => ({ open: (o.sy / o.sz - 1) / WINGS, up: (o.sx / o.sz - 1) / WINGS });

function near(kind: 'coast' | 'lake', key: ArchKey, hooks = {}): { game: Game; birds: Obj[] } {
  for (const seed of [7, 2, 11]) {
    const at = waters(seed)[kind];
    if (!at) continue;
    const game = new Game({ seed, x: at[0], z: at[1], mass: massFor(2), relaxed: true, hooks: { ...NO_HOOKS, ...hooks } });
    game.lens.follow(game.hole, 0, 390 / 844);
    game.range = game.lens.range;
    game.prepare();
    for (const b of game.boats.list) {
      if (!b.active) continue;
      game.world.destroy(b.obj);
      game.boats.release(b);
    }
    const birds: Obj[] = [];
    for (const c of game.world.chunks.values()) for (const k of c.data.floats) if (c.objs[k]?.arch === ARCH[key]) birds.push(c.objs[k]);
    if (birds.length > 2) return { game, birds };
  }
  throw new Error(`no ${key}`);
}

interface Moment {
  t: number;
  y: number;
  open: number;
  up: number;
  state: State;
}

/** Frightens a bird, goes away again after four seconds, and writes down what it does. */
function flight(game: Game, o: Obj, seconds = 22): Moment[] {
  const env = { x: o.x + 2.2, z: o.z, r: 2 };
  const list: Moment[] = [];
  for (let k = 0; k < seconds / STEP; k++) {
    if (k === 120) env.x += 500;
    game.birds.update(STEP, env);
    list.push({ t: k * STEP, y: o.y, ...read(o), state: o.state });
  }
  return list;
}

/** How often the wings change between up and down. */
const beats = (list: readonly Moment[]): number => list.filter((m, k) => k > 0 && Math.sign(m.up) !== Math.sign(list[k - 1]!.up)).length;

describe('wings', () => {
  test.each([['gull', 'coast'], ['swan', 'lake']] as const)('a %s beats them in the air and folds them on the water', (key, kind) => {
    const { game, birds } = near(kind, key);
    expect(read(birds[0]!)).toEqual({ open: 0, up: 0 });
    const list = birds.slice(0, 3).map((o) => flight(game, o)).find((l) => l.some((m) => m.y > 1))!;
    const air = list.filter((m) => m.t > 0.4 && m.y > list.at(-1)!.y + 0.5);
    expect(air.length).toBeGreaterThan(90);
    for (const m of air) expect(m.open).toBeGreaterThan(0.95);
    expect(Math.max(...air.map((m) => m.up))).toBeGreaterThan(0.8);
    expect(Math.min(...air.map((m) => m.up))).toBeLessThan(-0.8);
    expect(beats(air.slice(0, 90))).toBeGreaterThan(5);
    // Down again: folded within a moment, and not before it has landed.
    const end = list.at(-1)!;
    expect(end.state).toBe(State.Still);
    expect([end.open, end.up]).toEqual([0, 0]);
    // No step from one frame to the next, neither with the wings nor in height.
    for (let k = 1; k < list.length; k++) {
      expect(Math.abs(list[k]!.open - list[k - 1]!.open)).toBeLessThan(0.13);
      expect(Math.abs(list[k]!.up * list[k]!.open - list[k - 1]!.up * list[k - 1]!.open)).toBeLessThan(0.5);
      expect(Math.abs(list[k]!.y - list[k - 1]!.y)).toBeLessThan(0.45);
    }
  });

  test('a swan runs over the water first, and splashes when it leaves it and when it comes back', () => {
    const splashes: number[] = [];
    const { game, birds } = near('lake', 'swan', { splash: () => splashes.push(1) });
    const list = birds.slice(0, 3).map((o) => flight(game, o)).find((l) => l.some((m) => m.y > 1))!;
    expect(Math.max(...list.filter((m) => m.t < 0.7).map((m) => m.y))).toBeLessThan(0.25);
    expect(splashes.length).toBeGreaterThanOrEqual(2);
    expect(splashes.length % 2).toBe(0);
  });

  test('with little motion they are spread, but still', () => {
    const { game, birds } = near('coast', 'gull');
    game.birds.still = true;
    const list = birds.slice(0, 3).map((o) => flight(game, o)).find((l) => l.some((m) => m.y > 1))!;
    const air = list.filter((m) => m.t > 0.4 && m.y > list.at(-1)!.y + 0.5);
    for (const m of air) expect(m.open).toBeGreaterThan(0.95);
    expect(beats(air)).toBe(0);
  });

  test('a hole that comes back while a gull folds its wings frightens it again, without a jump', () => {
    const { game, birds } = near('coast', 'gull');
    let tried = false;
    for (const o of birds.slice(0, 3)) {
      const far = { x: o.x + 500, z: o.z, r: 2 };
      const close = { x: o.x + 2.2, z: o.z, r: 2 };
      let open = 0;
      let back = false;
      let again = false;
      for (let k = 0; k < 1500 && !again; k++) {
        const { y } = o;
        const now = read(o).open;
        back ||= k > 200 && now < open - 0.01 && now > 0.1;
        open = now;
        game.birds.update(STEP, k < 120 || back ? close : far);
        expect(Math.abs(read(o).open - open)).toBeLessThan(0.13);
        expect(Math.abs(o.y - y), `step ${k}`).toBeLessThan(0.45);
        again = back && read(o).open > 0.95 && o.y > y;
      }
      if (!back) continue;
      tried = true;
      expect(again).toBe(true);
    }
    expect(tried).toBe(true);
  });

  test('a hen flaps while it runs or jumps, and folds its wings when it stands', () => {
    for (const roam of [8, 0.5]) {
      const o = new Obj();
      Object.assign(o, { arch: ARCH.hen, state: State.Still });
      const drawn = { open: 0, up: 0 };
      const chunk = { cx: 0, cz: 0, herd: [0], objs: [o], data: { items: [{ x: 0, z: 0, yaw: 0, roam }] } };
      const world = { seed: 5, open: () => false, solids: { hit: () => null }, chunks: new Map([['0', chunk]]), stage: { moved: () => Object.assign(drawn, read(o)) } };
      const animals = new Animals(world as unknown as World);
      const near = { x: 4, z: 0, r: 2 };
      let [flew, most, least] = [0, 0, 0];
      for (let k = 0; k < 120; k++) {
        animals.update(STEP, near, 200);
        // What is drawn is what the hen does.
        expect(drawn).toEqual(read(o));
        if (drawn.open > 0) flew++;
        most = Math.max(most, drawn.up);
        least = Math.min(least, drawn.up);
      }
      expect(flew).toBeGreaterThan(40);
      expect(most).toBeGreaterThan(0.8);
      expect(least).toBeLessThan(-0.8);
      Object.assign(near, { x: 400 });
      for (let k = 0; k < 150; k++) animals.update(STEP, near, 900);
      expect(drawn).toEqual({ open: 0, up: 0 });
      expect([o.sx, o.sy]).toEqual([o.sz, o.sz]);
    }
  });

  test('the size of a bird is what is left of its scale', () => {
    const o = { sx: 1.3, sy: 1.3, sz: 1.3 };
    wing(o, 1, -1);
    expect(o.sz).toBe(1.3);
    expect(o.sy / o.sz - 1).toBeCloseTo(WINGS, 9);
    expect(o.sx / o.sz - 1).toBeCloseTo(-WINGS, 9);
    wing(o, 0, 1);
    expect(o).toEqual({ sx: 1.3, sy: 1.3, sz: 1.3 });
  });

  test.each([...BIRDS, 'hen'] as ArchKey[])('the model of a %s has two wings, and all of it knows that it is a bird', (key) => {
    const { geometry } = buildModel(key);
    const pos = geometry.getAttribute('position') as BufferAttribute;
    const fx = geometry.getAttribute('aFx') as BufferAttribute;
    const sides = [0, 0];
    for (let i = 0; i < pos.count; i++) {
      // Everything else would be stretched together with the wings.
      expect(fx.getZ(i)).toBeGreaterThanOrEqual(MOVES.bird);
      if (fx.getZ(i) !== MOVES.wing) continue;
      sides[pos.getX(i) > 0 ? 1 : 0]!++;
      const shoulder = fx.getW(i) / 100;
      expect(Math.abs(pos.getY(i) - shoulder)).toBeLessThan(0.2);
      expect(pos.getZ(i)).toBeLessThanOrEqual(shoulder * 0.45 + 1e-6);
    }
    expect(sides[0]).toBeGreaterThan(8);
    expect(sides[0]).toBe(sides[1]);
  });
});
