/** The golden train: that it comes where there are rails, what each wagon says, and that it is over in the end. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { SMALLEST, TIME, WAGONS, type GoldEvent } from '../src/sim/goldrun';
import { State, type Obj } from '../src/sim/world';
import { findHalt, massFor } from './places';

const DT = 1 / 30;

interface Said {
  e: GoldEvent;
  n: number;
  points: number;
}

/** A game with the hole beside a station, where rails are near for certain. */
function run(r: number, mode: 'hungry' | 'sated' = 'hungry'): { game: Game; said: Said[]; step: (seconds: number, at?: () => Obj | null) => void } {
  const { game: found, halt } = findHalt('rail', (h) => h.line.length < 80);
  const said: Said[] = [];
  const game = new Game({ seed: found.seed, mass: massFor(r), mode, cards: false, density: 0.5, hooks: { ...NO_HOOKS, gold: (e, _x, _z, n, points) => void said.push({ e, n, points }) } });
  const still = { x: halt.x + 14, z: halt.z + 14 };
  const step = (seconds: number, at: () => Obj | null = () => null): void => {
    for (let t = 0; t < seconds; t += DT) {
      game.mass = massFor(r);
      game.hunger = 90;
      game.attention = 0;
      const to = at() ?? still;
      game.hole.x = to.x;
      game.hole.z = to.z;
      game.hole.vx = game.hole.vz = 0;
      game.update(DT, 0, 0);
    }
  };
  game.hole.x = still.x;
  game.hole.z = still.z;
  game.prepare();
  step(1);
  return { game, said, step };
}

/** Other trains may be on the way just then, so it is asked for more than once, as in a run. */
function send(game: Game, step: (seconds: number) => void): boolean {
  for (let k = 0; k < 30; k++) {
    if (game.occasions.start('gold', game.hole)) return true;
    step(2);
  }
  return false;
}

const wagons = (game: Game): Obj[] => game.trains.list.filter((t) => t.active && t.kind === 'golden').flatMap((t) => t.cars.filter((o) => o.arch === ARCH.goldwagon));

describe('the golden train', { timeout: 120_000 }, () => {
  test('it has five wagons, shows the way and comes once', () => {
    const { game, said, step } = run(5);
    expect(send(game, step)).toBe(true);
    expect(wagons(game)).toHaveLength(WAGONS);
    expect(said).toEqual([{ e: 'sign', n: 0, points: 0 }]);
    expect(game.beacon.active).toBe(true);
    expect(game.beacon.follow?.arch).toBe(ARCH.goldwagon);
    expect(game.occasions.start('meteor', game.hole)).toBe(false);
    expect(game.occasions.gold.been).toBe(true);
  });

  test('a hole that is too small does not get it, and it can still come later', () => {
    const { game, said } = run(SMALLEST - 0.4);
    expect(game.occasions.start('gold', game.hole)).toBe(false);
    expect(said).toEqual([]);
    expect(game.occasions.gold.been).toBe(false);
    expect(game.occasions.now).toBeNull();
  });

  test('the smallest hole that gets it can take the wagons', () => {
    const { game, said, step } = run(SMALLEST + 0.05);
    expect(send(game, step)).toBe(true);
    const all = wagons(game);
    step(TIME - 5, () => all.find((o) => o.arch === ARCH.goldwagon && o.state !== State.Gone) ?? null);
    expect(said.filter((s) => s.e === 'wagon').length).toBeGreaterThan(0);
  });

  test('each wagon counts once, and all five bring points', () => {
    const { game, said, step } = run(6);
    expect(send(game, step)).toBe(true);
    const all = wagons(game);
    step(TIME - 5, () => all.find((o) => o.arch === ARCH.goldwagon && o.state !== State.Gone) ?? null);
    expect(said.map((s) => s.e)).toEqual(['sign', 'wagon', 'wagon', 'wagon', 'wagon', 'all']);
    expect(said.map((s) => s.n)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(said.map((s) => s.points > 0)).toEqual([false, false, false, false, false, true]);
    expect(game.occasions.now).toBeNull();
    expect(game.occasions.calm).toBeGreaterThan(100);
  });

  test.each(['hungry', 'sated'] as const)('whoever lets it pass hears that it is gone, %s', (mode) => {
    const { game, said, step } = run(5, mode);
    expect(send(game, step)).toBe(true);
    const patience = game.occasions.gold.t;
    expect(patience > TIME).toBe(mode === 'sated');
    const { hole } = game;
    const eaten = (): number => said.filter((s) => s.e === 'wagon').length;
    step(patience + 8, () => ({ x: hole.x, z: hole.z }) as Obj);
    expect(said.at(-1)).toEqual({ e: 'missed', n: eaten(), points: 0 });
    expect(said.filter((s) => s.e === 'missed')).toHaveLength(1);
    expect(game.occasions.now).toBeNull();
  });
});
