/**
 * Runs without mutations: nothing is lost by taking none, and nothing in the game asks for one.
 * PLAIN=1 plays whole runs without any, with and without hunger, PLAIN=hunger only the hungry ones; SEEDS=1,2 and MINUTES=20 set how many and how long.
 */
import { describe, expect, test } from 'vitest';
import { Ledger } from '../src/ledger';
import { LOOKS } from '../src/looks';
import { defaultSave, parseSave } from '../src/save';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { ModeId } from '../src/sim/modes';
import { massForLevel } from '../src/sim/rules';
import { empty } from './places';

type Inner = { checkLevel(): void; unwrap(): void; gifts: number };
const inner = (g: Game): Inner => g as unknown as Inner;

/** A quiet game that has just grown to this level. */
function grown(level: number, cards = true): Game {
  const game = empty({ seed: 3, x: 0, z: 0 });
  game.cards = cards;
  game.hunger = 50;
  game.mass = massForLevel(level);
  inner(game).checkLevel();
  return game;
}

describe('taking no mutation', () => {
  test('brings the same meal as taking one, and keeps the second deal', () => {
    const a = grown(2);
    const b = grown(2);
    a.choose(a.choice!.find((m) => !m.treat)!);
    b.decline();
    expect(b.choice).toBeNull();
    expect(b.hunger).toBe(a.hunger);
    expect(b.rerolls).toBe(1);
    expect(b.owned.size).toBe(0);
    expect([a.pure, b.pure]).toEqual([false, true]);
  });

  test('is asked again at the next level, one level at a time', () => {
    const game = grown(4);
    expect(game.level).toBe(2);
    game.decline();
    expect([game.level, game.choice?.length]).toEqual([3, 3]);
  });

  test('without cards every level and every present still brings its meal, and nothing waits', () => {
    const game = grown(4, false);
    expect([game.level, game.choice, game.hunger]).toEqual([4, null, 86]);
    game.hunger = 50;
    inner(game).gifts = 1;
    inner(game).unwrap();
    expect([game.choice, game.hunger, inner(game).gifts]).toEqual([null, 62, 0]);
    expect(game.pure).toBe(true);
  });

  test('the cards can be put away in the middle of a run and come back', () => {
    const game = grown(3);
    game.deals(false);
    expect([game.level, game.choice]).toEqual([3, null]);
    game.deals(true);
    game.mass = massForLevel(4);
    inner(game).checkLevel();
    expect(game.choice).toHaveLength(3);
  });

  test('the permit asks for a big operation won, and for nothing ever worn', () => {
    const earned = (corks: number, change: (g: Game) => void): number => {
      const game = grown(2);
      const save = defaultSave();
      change(game);
      game.corks = corks;
      new Ledger(game, save, () => {}).close();
      expect(LOOKS.find((l) => l.id === 'blueprint')!.unlocked(save)).toBe(save.permits['pure'] === 1);
      return save.permits['pure'] ?? 0;
    };
    expect(earned(1, (g) => g.decline())).toBe(1);
    expect(earned(0, (g) => g.decline())).toBe(0);
    expect(earned(1, (g) => g.choose(g.choice!.find((m) => !m.treat)!))).toBe(0);
  });

  test('older saves keep their cards', () => {
    expect(parseSave('{"settings":{}}').settings.cards).toBe(true);
    expect(parseSave('{"settings":{"cards":false}}').settings.cards).toBe(false);
  });
});

const SEEDS = (process.env['SEEDS'] ?? '1,2,3').split(',').map(Number);
const MINUTES = Number(process.env['MINUTES'] ?? 20);

describe.runIf(process.env['PLAIN'])('a whole run without mutations', () => {
  test.each(SEEDS.flatMap((seed) => ((process.env['PLAIN'] === 'hunger' ? ['hungry'] : ['hungry', 'sated']) as ModeId[]).map((mode) => ({ seed, mode }))))('city $seed, $mode', { timeout: 1_800_000 }, ({ seed, mode }) => {
    const diary: string[] = [];
    const at = (): string => `${game.time.toFixed(0)} s`;
    const game: Game = new Game({
      seed,
      mode,
      cards: false,
      hooks: { ...NO_HOOKS, siege: (e) => void diary.push(`${e} ${at()}`), downed: (big) => void diary.push(`${big ? 'carrier' : 'helicopter'} down ${at()}`) },
    });
    const auto = new Autoplayer(game);
    game.range = 78;
    game.prepare();
    let top = 0;
    let still = 0;
    let best = 0;
    let longest = 0;
    const sizes: string[] = [];
    for (let i = 0; i < 1800 * MINUTES && !game.over; i++) {
      game.range = 70 + 8.5 * game.hole.r;
      auto.update(1 / 30);
      game.update(1 / 30, auto.ix, auto.iz);
      for (; top < game.attentionLevel; ) diary.push(`file ${++top} ${at()}`);
      // Stuck: nothing gained for a long time.
      if (game.score > best) [best, still] = [game.score, 0];
      else longest = Math.max(longest, (still += 1 / 30));
      if (i % 5400 === 5399) sizes.push(game.hole.r.toFixed(1));
    }
    console.log(`city ${seed}${mode === 'sated' ? ' run without hunger' : ''}: ends ${game.over} at ${at()}, r ${game.hole.r.toFixed(1)} (${sizes.join(' ')}), level ${game.level}, ${game.corks} won, ${game.downs} down, longest wait ${longest.toFixed(0)} s\n  ${diary.join(', ')}`);
    expect(game.pure).toBe(true);
    expect(top).toBe(5);
    expect(longest).toBeLessThan(60);
  });
});
