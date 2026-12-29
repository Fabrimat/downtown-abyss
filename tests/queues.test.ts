/** Nobody waits for ever at a junction, also not where many cyclists ride and the hole lies right beside it. TELL=1 prints the longest waits. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { State } from '../src/sim/world';
import { empty, massFor } from './places';

const DT = 1 / 30;
const SEEDS = (process.env['SEEDS'] ?? '3,5,6,7,8,11').split(',').map(Number);
/** Three rounds of the lights at the most, 25.8 s each. */
const LONGEST = 78;

test.each(SEEDS)('queues in city %i move on', { timeout: 120_000 }, (seed) => {
  const game = new Game({ seed, mass: massFor(0.85), mode: 'sated' });
  const look = (dt: number): void => {
    game.lens.follow(game.hole, dt, 390 / 844);
    game.range = game.lens.range;
  };
  look(0);
  game.prepare();
  const still = new Map<object, number>();
  const long = new Map<object, string>();
  let worst = 0;
  for (let time = 0; time < 110; time += DT) {
    game.update(DT, 0, 0);
    look(DT);
    if (game.choice) game.choose(game.choice[0]!);
    game.attention = 0;
    for (const c of game.traffic.cars) {
      // Not those in a yard: they park there, and the tests of the yards have their own limits.
      const t = c.active && c.v <= 0.05 && !c.hunter && !c.inside ? (still.get(c) ?? 0) + DT : 0;
      still.set(c, t);
      worst = Math.max(worst, t);
      if (t > 45) long.set(c, `${t.toFixed(0)} s until ${time.toFixed(0)} s ${c.obj.arch.key} at ${c.obj.x.toFixed(1)}, ${c.obj.z.toFixed(1)}`);
    }
  }
  if (process.env['TELL']) console.log(`QUEUES city ${seed}: longest ${worst.toFixed(0)} s, over 45 s: ${[...long.values()].join('; ') || 'nobody'}`);
  expect(worst, [...long.values()].join('; ')).toBeLessThan(LONGEST);
  // One long queue that has moved on is no jam.
  expect(long.size).toBeLessThan(10);
});

test('what is too large for the hole comes to rest beside it', () => {
  const game = empty({ seed: 18 });
  game.mass = massFor(0.6);
  const o = game.world.spawn(ARCH.cargobike, game.hole.x + 2.6, game.hole.z, 0, 1, 1, 1, 0, State.Still);
  expect(o.need).toBeGreaterThan(game.hole.r);
  game.bodies.add(o, 0.3, 0);
  for (let t = 0; t < 4; t += DT) {
    game.mass = massFor(0.6);
    game.update(DT, 0, 0);
  }
  // Only then does a driver push it aside.
  expect(o.state).toBe(State.Still);
});
