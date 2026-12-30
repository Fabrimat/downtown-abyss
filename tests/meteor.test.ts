/** Something falls from the sky: when, where, what it does to whom, and that nothing of it stays behind. */
import { describe, expect, test } from 'vitest';
import { Game, NO_HOOKS } from '../src/sim/game';
import { WARNING, type MeteorEvent } from '../src/sim/meteor';
import { CALM, FIRST } from '../src/sim/occasions';
import { away } from '../src/sim/plan/shape';
import { State } from '../src/sim/world';
import { massFor } from './places';

const DT = 1 / 30;

function run(seed: number, r: number, mode: 'hungry' | 'sated' = 'hungry'): { game: Game; said: { e: MeteorEvent; points: number }[]; step: (seconds: number, at?: () => [number, number]) => void } {
  const said: { e: MeteorEvent; points: number }[] = [];
  const game = new Game({ seed, mass: massFor(r), mode, cards: false, density: 0.5, hooks: { ...NO_HOOKS, meteor: (e, _x, _z, points) => void said.push({ e, points }) } });
  game.prepare();
  const still: [number, number] = [game.hole.x, game.hole.z];
  const step = (seconds: number, at = () => still): void => {
    for (let t = 0; t < seconds; t += DT) {
      game.mass = massFor(r);
      game.hunger = 90;
      game.attention = 0;
      [game.hole.x, game.hole.z] = at();
      game.hole.vx = game.hole.vz = 0;
      game.update(DT, 0, 0);
    }
  };
  return { game, said, step };
}

describe.each([[7, 0.6], [11, 1.5], [21, 5], [3, 14]] as const)('city %i, a hole of %f m', { timeout: 120_000 }, (seed, r) => {
  test('it comes down beside the hole, where nothing stands, and can be eaten', () => {
    const { game, said, step } = run(seed, r);
    step(1);
    const { occasions, world } = game;
    const { meteor } = occasions;
    if (!occasions.start('meteor', game.hole)) throw new Error('there is no room for it');
    const { x, z } = meteor;
    expect(Math.hypot(x - game.hole.x, z - game.hole.z)).toBeGreaterThan(game.hole.r + meteor.r);
    for (const l of world.cutter.lines(x, z)) expect(away(l.pts, x, z)).toBeGreaterThan(l.half + meteor.r);
    step(WARNING - 0.5);
    expect(said.map((s) => s.e)).toEqual(['sign']);
    // It is on its way down, and nearly there.
    expect(meteor.stone!.y).toBeLessThan(25);
    step(1);
    expect(said.map((s) => s.e)).toEqual(['sign', 'down']);
    const stone = world.strays.find((o) => o.arch.key === 'meteorite')!;
    expect(stone.state).toBe(State.Still);
    expect(stone.need).toBeLessThan(game.hole.r);
    step(6);
    expect(occasions.now).toBeNull();
    expect(meteor.stone).toBeNull();
    expect(game.spectacle).toBe(0);
    step(4, () => [stone.x, stone.z]);
    expect(world.strays.some((o) => o.arch.key === 'meteorite')).toBe(false);
  });

  test('whoever waits below it gets it whole', () => {
    const { game, said, step } = run(seed, r);
    step(1);
    expect(game.occasions.start('meteor', game.hole)).toBe(true);
    const { x, z } = game.occasions.meteor;
    step(WARNING + 4, () => [x, z]);
    expect(said.map((s) => s.e)).toEqual(['sign', 'caught']);
    expect(said[1]!.points).toBeGreaterThan(0);
    expect(game.world.strays.some((o) => o.arch.key === 'meteorite')).toBe(false);
  });
});

test('there is one at a time, after a long calm, and not while something else goes on', { timeout: 60_000 }, () => {
  const { game, said, step } = run(7, 2);
  step(1);
  const { occasions, hole } = game;
  expect(occasions.calm).toBeGreaterThan(FIRST[0] - 2);
  occasions.calm = 0.01;
  occasions.update(DT, hole, true);
  expect(occasions.now).toBeNull();
  expect(occasions.calm).toBeGreaterThan(5);
  occasions.calm = 0.01;
  occasions.update(DT, hole, false);
  expect(occasions.now).toBe('meteor');
  expect(occasions.start('meteor', hole)).toBe(false);
  step(WARNING + 6);
  expect(said.filter((s) => s.e === 'sign').length).toBe(1);
  expect(occasions.now).toBeNull();
  expect(occasions.calm).toBeGreaterThan(CALM[0] - 5);
});

test('the big operation waits until it is over', { timeout: 60_000 }, () => {
  const { game, step } = run(7, 2);
  step(1);
  expect(game.occasions.start('meteor', game.hole)).toBe(true);
  game.attention = 5;
  game.update(DT, 0, 0);
  step(WARNING - 1);
  expect(game.crews.air.siege.phase).toBe('none');
  step(8);
  expect(game.occasions.now).toBeNull();
  expect(game.crews.air.siege.phase).not.toBe('none');
});

test('none begins while a countdown runs or a shopping centre gives way, even if there is nothing to see of it', { timeout: 60_000 }, () => {
  const { game, step } = run(7, 2);
  step(1);
  const { occasions, launch, shopping } = game;
  launch.update = shopping.update = () => {};
  const tries = (): string | null => {
    occasions.calm = 0.01;
    step(DT);
    return occasions.now;
  };
  launch.phase = 'count';
  launch.t = 14;
  expect(tries()).toBeNull();
  launch.phase = 'none';
  shopping.phase = 'warn';
  expect(tries()).toBeNull();
  shopping.phase = 'done';
  expect(tries()).not.toBeNull();
});

test('a relaxed run is warned for longer',{ timeout: 60_000 }, () => {
  const { game, said, step } = run(7, 2, 'sated');
  step(1);
  expect(game.occasions.start('meteor', game.hole)).toBe(true);
  step(WARNING + 3);
  expect(said.map((s) => s.e)).toEqual(['sign']);
  step(4);
  expect(said.map((s) => s.e)).toEqual(['sign', 'down']);
});
