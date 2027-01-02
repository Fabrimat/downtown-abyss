/** The wreck off the Cittadella: when the hole gets at its hull, the old cars of its load come up, once. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { RealPlan } from '../src/sim/plan/real';
import { State, type Obj } from '../src/sim/world';
import { messina, parts } from './cities';
import { DT, empty, massFor } from './places';

test('when one end founders, no cars stay parked over open water', () => {
  const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, parts()), x: 1253, z: 629, mass: massFor(7), mode: 'sated' });
  const parked = () => [...game.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o?.arch === ARCH.roundcar && o.state === State.Still);
  const afloat = () => [...parked(), ...game.world.strays].filter((o) => o.arch === ARCH.roundcar && o.y > -2 && game.world.land.ground(o.x, o.z) < -2);
  game.prepare();
  expect(afloat()).toHaveLength(3);
  for (let t = 0; t < 16; t += 1 / 30) game.update(1 / 30, 0, 0);
  expect(game.founder.wrecks.length).toBeGreaterThan(0);
  expect(afloat()).toHaveLength(0);
  expect(game.bodies.list.some((b) => b.active && b.obj.arch === ARCH.roundcar && b.obj.y > -2)).toBe(false);
  expect(parked()).toHaveLength(3);
});

test('a large hole takes four to five seconds to finish the hull', () => {
  let last = 0;
  let sections = 0;
  const eaten = (o: Obj) => {
    if (o.arch.key === 'rigopoppa') {
      last = game.time;
      sections++;
    }
  };
  const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, parts()), x: 1246, z: 612, mass: 15000, mode: 'sated', hooks: { ...NO_HOOKS, swallowed: eaten, morsel: eaten } });
  game.prepare();
  for (let t = 0; t < 8; t += DT) {
    game.hole.x = 1246 - 40 * t / 8;
    game.hole.z = 612 - 31 * t / 8;
    game.update(DT, 0, 0);
  }
  expect(sections).toBe(3);
  expect(last).toBeGreaterThanOrEqual(4);
  expect(last).toBeLessThanOrEqual(5);
});

test.each([
  ['a part of it over the hole', 7, 0.4],
  ['all of it over the hole', 22, 0],
])('%s: six cars come up', (_, r, by) => {
  let splashes = 0;
  const game = empty({ r, mode: 'sated', hooks: { splash: () => splashes++ } });
  for (const c of game.world.chunks.values()) for (const o of [...c.objs]) if (o) game.world.destroy(o);
  const o = game.world.spawn(ARCH.rigopoppa, game.hole.x, game.hole.z + ARCH.rigopoppa.d * by, 0, 1, 1, 1, 0xffffff, State.Still);
  game.world.abandon(o);
  const inner = game as unknown as { capture(): void; surface(dt: number): void; cargo: unknown[] };
  inner.capture();
  expect(inner.cargo.length).toBe(6);
  const before = game.bodies.list.filter((b) => b.active && b.obj.arch === ARCH.roundcar).length;
  for (let t = 0; t < 3; t += DT) inner.surface(DT);
  expect(inner.cargo.length).toBe(0);
  expect(game.bodies.list.filter((b) => b.active && b.obj.arch === ARCH.roundcar).length - before).toBe(6);
  expect(splashes).toBeGreaterThanOrEqual(6);
  // What is left of the hull brings no more of them.
  inner.capture();
  expect(inner.cargo.length).toBe(0);
});
