import { expect, test } from 'vitest';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game, NO_HOOKS } from '../src/sim/game';

const VERBOSE = process.env['BALANCE'] === '1';

/** Plays whole runs without drawing and checks that they are neither trivial nor hopeless. */
test('a simple player survives the opening and keeps growing', { timeout: 240_000 }, () => {
  const seeds = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2];
  for (const seed of seeds) {
    const diary: string[] = [];
    const game: Game = new Game({ seed, hooks: { ...NO_HOOKS, siege: (e) => void diary.push(`${e} ${game.time.toFixed(0)}`), downed: (big) => void diary.push(`${big ? 'carrier' : 'helicopter'} down ${game.time.toFixed(0)}`) } });
    const auto = new Autoplayer(game);
    game.range = 78;
    game.prepare();
    const lines: string[] = [];
    let lowest = 100;
    let worst = 0;
    let radiusAtTwo = 0;
    const begin = performance.now();
    for (let i = 0; i < 30 * (VERBOSE ? 1500 : 200) && !game.over; i++) {
      game.range = 70 + 8.5 * game.hole.r;
      auto.update(1 / 30);
      const a = performance.now();
      game.update(1 / 30, auto.ix, auto.iz);
      worst = Math.max(worst, performance.now() - a);
      lowest = Math.min(lowest, game.hunger);
      if (i === 30 * 120) radiusAtTwo = game.hole.r;
      if (VERBOSE && i % 2700 === 0) {
        lines.push(
          [
            `t ${Math.round(game.time)}`,
            `r ${game.hole.r.toFixed(1)}`,
            `level ${game.level}`,
            `hunger ${game.hunger.toFixed(0)} low ${lowest.toFixed(0)}`,
            `attention ${game.attention.toFixed(1)}`,
            `score ${game.score}`,
            `bodies ${game.bodies.count}`,
            `cars ${game.traffic.count} mixers ${game.crews.mixers} people ${game.people.count}`,
            `objects ${game.world.allocated} meals ${game.meals} ${game.district}`,
          ].join(' | '),
        );
        lowest = 100;
      }
    }
    if (VERBOSE) {
      const ms = (performance.now() - begin) / game.time / 30;
      console.log(`seed ${seed} ended ${game.over} at ${game.time.toFixed(0)} s, ${ms.toFixed(3)} ms per step, worst ${worst.toFixed(1)}`);
      console.log(`Department: ${diary.join(', ')}`);
      console.log(JSON.stringify(game.counts), '\n' + lines.join('\n'));
    }
    expect(game.time).toBeGreaterThan(120);
    expect(radiusAtTwo).toBeGreaterThan(1.6);
    expect(Number.isFinite(game.hole.x + game.hole.z + game.hole.r + game.score)).toBe(true);
  }
});
