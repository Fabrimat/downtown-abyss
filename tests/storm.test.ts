/** A thunderstorm: when it comes, where lightning strikes, what that does, and that the sky clears again. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Season } from '../src/sim/seasons';
import { CLEAR, GATHER, MARKED, RAGE, type StormEvent } from '../src/sim/storm';
import { State } from '../src/sim/world';
import { massFor } from './places';

const DT = 1 / 30;

interface Said {
  e: StormEvent;
  t: number;
  points: number;
}

function run(seed: number, r: number, mode: 'hungry' | 'sated' = 'hungry', season: Season = 'summer'): { game: Game; said: Said[]; dark: () => number; step: (seconds: number, at?: () => [number, number], each?: () => void) => void } {
  const said: Said[] = [];
  let dark = 0;
  let now = 0;
  const game = new Game({ seed, mass: massFor(r), mode, season, cards: false, density: 0.5, hooks: { ...NO_HOOKS, storm: (e, _x, _z, points) => void said.push({ e, t: now, points }), aftermath: (what) => void (what === 'blackout' && dark++) } });
  game.prepare();
  const still: [number, number] = [game.hole.x, game.hole.z];
  const step = (seconds: number, at: () => [number, number] = () => still, each: () => void = () => undefined): void => {
    for (let t = 0; t < seconds; t += DT) {
      now += DT;
      game.mass = massFor(r);
      game.hunger = 40;
      game.attention = 0;
      [game.hole.x, game.hole.z] = at();
      game.hole.vx = game.hole.vz = 0;
      game.update(DT, 0, 0);
      each();
    }
  };
  return { game, said, dark: () => dark, step };
}

test.each([[7, 0.6, 0.46], [7, 2.3, 1.6], [21, 5, 0.46], [3, 14, 1.6]] as const)('lightning strikes where one sees it, in city %i, for a hole of %f m, in a picture of %f', { timeout: 60_000 }, (seed, r, aspect) => {
  const { game, step } = run(seed, r);
  const look = (): void => game.lens.follow(game.hole, DT, aspect);
  look();
  step(1, undefined, look);
  const { storm } = game.occasions;
  expect(game.occasions.start('storm', game.hole)).toBe(true);
  let marks = 0;
  let seen = 0;
  let was = 0;
  step(GATHER + RAGE, undefined, () => {
    look();
    if (storm.soon > 0 && was === 0) {
      marks++;
      if (game.world.shown(storm.x, storm.z)) seen++;
    }
    was = storm.soon;
  });
  expect(marks).toBeGreaterThan(5);
  expect(seen).toBe(marks);
});

describe.each([[7, 0.6], [11, 1.5], [21, 5], [3, 14]] as const)('city %i, a hole of %f m', { timeout: 120_000 }, (seed, r) => {
  test('it gathers, strikes beside the hole with a mark before, and clears', () => {
    const { game, said, step } = run(seed, r);
    step(1);
    const { occasions } = game;
    const { storm } = occasions;
    expect(occasions.start('storm', game.hole)).toBe(true);
    step(GATHER - 0.5);
    expect(said.map((s) => s.e)).toEqual(['sign']);
    expect(storm.gloom).toBeGreaterThan(0.9);
    let marked = 0;
    let least = Infinity;
    let nearest = Infinity;
    let bolts = 0;
    step(RAGE + 6, undefined, () => {
      if (storm.soon > 0) {
        marked += DT;
        nearest = Math.min(nearest, Math.hypot(storm.x - game.hole.x, storm.z - game.hole.z) - game.hole.r);
      }
      if (said.filter((s) => s.e === 'bolt').length > bolts) {
        bolts++;
        least = Math.min(least, marked);
        marked = 0;
      }
    });
    expect(said.some((s) => s.e === 'charged')).toBe(false);
    expect(bolts).toBeGreaterThan(5);
    // Long enough to get there, or away, and never two flashes close together.
    expect(least).toBeGreaterThan(MARKED[0] - 0.1);
    expect(nearest).toBeGreaterThan(0);
    const at = said.filter((s) => s.e === 'bolt').map((s) => s.t);
    for (let k = 1; k < at.length; k++) expect(at[k]! - at[k - 1]!).toBeGreaterThan(4);
    step(CLEAR + 2);
    expect(said.at(-1)!.e).toBe('over');
    expect(occasions.now).toBeNull();
    step(CLEAR);
    expect(storm.gloom).toBe(0);
    // The streets are still wet, and dry in the end.
    expect(storm.damp).toBeGreaterThan(0.3);
    step(60);
    expect(storm.damp).toBe(0);
  });

  test('a hole that is right below is full', () => {
    const { game, said, step } = run(seed, r);
    step(1);
    const { storm } = game.occasions;
    game.occasions.start('storm', game.hole);
    let full = 0;
    step(GATHER + 20, () => (storm.soon > 0.6 ? [storm.x, storm.z] : [game.hole.x, game.hole.z]), () => (full = Math.max(full, game.hunger)));
    const struck = said.filter((s) => s.e === 'charged');
    expect(struck.length).toBeGreaterThan(0);
    expect(struck[0]!.points).toBeGreaterThan(0);
    expect(full).toBeGreaterThan(90);
  });
});

test('what carries current takes the lights of the streets along', { timeout: 60_000 }, () => {
  const { game, dark, step } = run(7, 2);
  step(1);
  const { storm } = game.occasions;
  game.occasions.start('storm', game.hole);
  // Whatever it was going to strike: here stands a transformer.
  let box = game.world.spawn(ARCH.transformer, game.hole.x, game.hole.z + 12, 0, 1, 1, 1, 0xffffff, State.Still);
  game.world.abandon(box);
  let done = false;
  step(GATHER + 6, undefined, () => {
    if (done || storm.soon <= 0) return;
    done = true;
    box = game.world.strays.find((o) => o.arch === ARCH.transformer) ?? box;
    Object.assign(storm, { x: box.x, z: box.z, mark: box });
  });
  expect(done).toBe(true);
  // The object itself is used again for something else, so its place tells.
  expect(game.world.strays.some((o) => o.arch === ARCH.transformer)).toBe(false);
  expect(dark()).toBe(1);
  expect(game.world.dark.t).toBeGreaterThan(0);
});

test('there is none when snow falls, and more time in a relaxed run', { timeout: 60_000 }, () => {
  const cold = run(7, 2, 'hungry', 'winter');
  cold.step(1);
  expect(cold.game.occasions.start('storm', cold.game.hole)).toBe(false);
  expect(cold.game.occasions.now).toBeNull();
  const { game, said, step } = run(7, 2, 'sated');
  step(1);
  expect(game.occasions.start('storm', game.hole)).toBe(true);
  step(GATHER + 5);
  expect(said.map((s) => s.e)).toEqual(['sign']);
  const { storm } = game.occasions;
  let marked = 0;
  step(8, undefined, () => {
    if (said.length < 2 && storm.soon > 0) marked += DT;
  });
  expect(marked).toBeGreaterThan(MARKED[1] - 0.1);
});
