/** The loose seam: the trail behind the hole has to be worth the card. */
import { describe, expect, test } from 'vitest';
import { Game, NO_HOOKS } from '../src/sim/game';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS, massOf, speedFor } from '../src/sim/rules';
import { ARCH } from '../src/sim/archetypes';
import { State, type Obj } from '../src/sim/world';

const DT = 1 / 30;
const massFor = (r: number): number => GROWTH_BASE * (Math.pow(r / START_RADIUS, 1 / GROWTH_POWER) - 1);

/** A hole of 5 m going round for half a minute. Returns the mass that the trail took, as a share of what the hole took itself. */
function share(level: number, seed: number): number {
  const r = 5;
  let trail = 0;
  let own = 0;
  const game: Game = new Game({
    seed,
    x: 28,
    z: 28,
    mass: massFor(r),
    mode: 'hungry',
    hooks: {
      ...NO_HOOKS,
      swallowed: (o: Obj) => {
        const mass = massOf(o.need, o.arch.worth);
        if (game.bodies.list.find((b) => b.active && b.obj === o)?.home) trail += mass;
        else own += mass;
      },
    },
  });
  game.range = 70 + 8.5 * r;
  game.prepare();
  game.wear([['seam', level]]);
  for (let i = 0; i < 30 / DT; i++) {
    game.choice = null;
    game.mass = massFor(r);
    game.hunger = 90;
    game.attention = Math.min(game.attention, 1);
    const a = (i * DT * speedFor(r)) / (3 * r + 4);
    game.update(DT, Math.cos(a), Math.sin(a));
  }
  return trail / own;
}

describe('loose seam', () => {
  test.each([
    // With the old narrow trail it was 0.10 and 0.13.
    [1, 0.18],
    [2, 0.25],
  ])('level %i takes a share of at least %f of what the hole takes, and less than the hole', (level, least) => {
    const mean = [1, 2, 3].reduce((sum, seed) => sum + share(level, seed) / 3, 0);
    expect(mean).toBeGreaterThan(least);
    expect(mean).toBeLessThan(0.6);
  });

  test('what stands beside the trail, well within the width of the hole, tips in', () => {
    // 0.45 radii to the side: the old trail of 0.34 did not reach that far.
    const r = 5;
    const eaten = new Set<Obj>();
    const game = new Game({ seed: 1, x: 28, z: 28, mass: massFor(r), mode: 'hungry', hooks: { ...NO_HOOKS, swallowed: (o) => void eaten.add(o) } });
    game.range = 78;
    game.prepare();
    game.wear([['seam', 1]]);
    const run = (seconds: number): void => {
      for (let t = 0; t < seconds; t += DT) {
        game.choice = null;
        game.mass = massFor(r);
        game.update(DT, 1, 0);
      }
    };
    run(2);
    // Behind the hole, out of its reach.
    const o = game.world.spawn(ARCH.hydrant, game.hole.x - r * 1.6, game.hole.z + r * 0.45,0, 1, 1, 1, 0xffffff, State.Still);
    game.world.strays.push(o);
    run(1.5);
    expect(eaten.has(o)).toBe(true);
  });
});
