/** Ten minutes in eight cities for one mode and level, see docs/tuning.md. */
import { test } from 'vitest';
import { Rng } from '../src/core/rng';
import { Autoplayer } from '../src/sim/autoplayer';
import { LEVELS, type Difficulty } from '../src/sim/difficulty';
import { Game, NO_HOOKS } from '../src/sim/game';
import { MODE_IDS, type ModeId } from '../src/sim/modes';

const cities = Array.from({ length: 8 }, (_, i) => i + 1);

function run(mode: ModeId, difficulty: Difficulty, seed: number, late: boolean) {
  let hits = 0, cement = 0, attention = 0, frames = 0;
  const hit = (how: string) => { if (how === 'hit') hits++; };
  const game = new Game({ seed, mode, difficulty, hooks: { ...NO_HOOKS, lidLanded: (_, how) => hit(how), plug: hit } });
  const auto = new Autoplayer(game);
  if (late) auto.reflex = { delay: 0.6, chance: 0.7, rng: new Rng(seed) };
  game.range = 78;
  game.prepare();
  const dt = 1 / 10;
  while (frames < 6000 && !game.over) {
    game.range = 70 + 8.5 * game.hole.r;
    auto.update(dt);
    game.update(dt, auto.ix, auto.iz);
    if (game.stuck > 0) cement += dt;
    attention += game.attention;
    frames++;
  }
  return { time: game.time, hits, cement, attention: attention / frames, r: game.hole.r, wins: game.corks, open: game.over ? 0 : 1 };
}

/** `DIFFICULTY_RUNS=1` plays on sight, `DIFFICULTY_RUNS=late` plays 0.6 s late and dodges 7 times in 10. */
export function table(part: number): void {
  const all = MODE_IDS.flatMap((mode) => LEVELS.map((level) => [mode, level] as const));
  const [mode, level] = all[part]!;
  test.skipIf(!process.env['DIFFICULTY_RUNS'])(`${mode} ${level}`, { timeout: 900_000 }, () => {
    const runs = cities.map((seed) => run(mode, level, seed, process.env['DIFFICULTY_RUNS'] === 'late'));
    const mean = (key: 'time' | 'hits' | 'cement' | 'attention' | 'r') => runs.reduce((n, r) => n + r[key], 0) / runs.length;
    const sum = (key: 'wins' | 'open') => runs.reduce((n, r) => n + r[key], 0);
    console.log(`| ${mode} | ${level} | ${mean('time').toFixed(1)} | ${mean('hits').toFixed(2)} | ${mean('cement').toFixed(1)} | ${mean('attention').toFixed(2)} | ${mean('r').toFixed(2)} | ${sum('wins')} | ${sum('open')} |`);
  });
}
