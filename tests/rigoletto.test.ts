/** The wreck off the Cittadella: when the hole gets at its hull, the old cars of its load come up, once. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { State } from '../src/sim/world';
import { DT, empty } from './places';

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
