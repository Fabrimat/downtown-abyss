/**
 * How hard the end of a run without hunger is. Nothing here runs by itself:
 * PLUG=beginner,busy,good plays single operations, PLUG_RUNS=beginner whole runs; SEEDS=1,2 and MINUTES=20 set how many and how long.
 */
import { describe, test } from 'vitest';
import { damp } from '../src/core/math';
import { LID_AIM } from '../src/sim/airlift';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game, NO_HOOKS } from '../src/sim/game';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS } from '../src/sim/rules';

const DT = 1 / 30;
const massFor = (r: number): number => GROWTH_BASE * ((r / START_RADIUS) ** (1 / GROWTH_POWER) - 1);
const list = (name: string): string[] => (process.env[name] ?? '').split(',').filter(Boolean);
const SEEDS = (process.env['SEEDS'] ?? '1,2').split(',').map(Number);
const MINUTES = Number(process.env['MINUTES'] ?? 20);

/**
 * idle: only eats. beginner: takes a second to see the circle, misses every other one, and does not know about biting.
 * busy: gets out of the way only half of the time, but bites and pulls. good: does all of it.
 */
type Kind = 'idle' | 'beginner' | 'busy' | 'good';

function player(kind: Kind, game: Game): () => void {
  const auto = new Autoplayer(game);
  auto.careless = kind === 'busy';
  let circles = 0;
  let last = '';
  // Somebody new steers in long bows, and does not turn on the spot like the automatic player.
  const slow = kind === 'idle' || kind === 'beginner' ? 1.4 : 60;
  let [x, z] = [0, 0];
  return () => {
    const { lid } = game.crews;
    const real = lid.phase;
    if (real === 'aim' && last !== 'aim') circles++;
    last = real;
    const coming = real === 'aim' || real === 'fall';
    const unseen = coming && (circles % 2 === 0 || (real === 'aim' && lid.t > LID_AIM - 1));
    // Somebody who does not see it goes on eating.
    if (kind === 'idle' || (kind === 'beginner' && (unseen || real === 'rest' || real === 'tug'))) lid.phase = 'idle';
    auto.update(DT);
    lid.phase = real;
    x += (auto.ix - x) * damp(slow, DT);
    z += (auto.iz - z) * damp(slow, DT);
    game.update(DT, x, z);
  };
}

describe.runIf(process.env['PLUG'])('one operation', () => {
  test.each(list('PLUG') as Kind[])('%s', { timeout: 1_800_000 }, (kind) => {
    for (const wave of [0, 1, 2]) {
      const seen: string[] = [];
      for (const r of [2.5, 6, 20])
        for (const seed of SEEDS) {
          let end = '';
          const game: Game = new Game({ seed, mode: 'sated', mass: massFor(r), hooks: { ...NO_HOOKS, siege: (e) => void (end = e) } });
          game.range = 70 + 8.5 * r;
          game.prepare();
          game.crews.air.siege.wave = wave;
          game.attention = 5;
          const step = player(kind, game);
          for (let t = 0; t < 200 && !game.over && end !== 'won' && end !== 'held'; t += DT) step();
          const { hits, limit } = game.crews.air.siege;
          seen.push(`${end} ${hits}/${limit}`);
        }
      console.log(`${kind}, operation ${wave + 1}: ${seen.join(', ')}`);
    }
  });
});

describe.runIf(process.env['PLUG_RUNS'])('a whole run', () => {
  test.each(list('PLUG_RUNS').flatMap((kind) => SEEDS.map((seed) => ({ kind: kind as Kind, seed }))))('$kind, city $seed', { timeout: 1_800_000 }, ({ kind, seed }) => {
    const diary: string[] = [];
    const game: Game = new Game({ seed, mode: 'sated', hooks: { ...NO_HOOKS, siege: (e) => void diary.push(`${e} ${game.time.toFixed(0)} s (${game.crews.air.siege.hits})`) } });
    game.range = 78;
    game.prepare();
    const step = player(kind, game);
    for (let i = 0; i < 1800 * MINUTES && !game.over; i++) {
      game.range = 70 + 8.5 * game.hole.r;
      step();
    }
    console.log(`${kind}, city ${seed}: ${game.over ? 'plugged' : 'still open'} at ${game.time.toFixed(0)} s, r ${game.hole.r.toFixed(1)}, ${game.corks} won\n  ${diary.join(', ')}`);
  });
});
