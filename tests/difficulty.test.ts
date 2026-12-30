import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { drainRate } from '../src/sim/rules';

test('normal keeps the original points and drain', () => {
  const game = new Game({ seed: 1 });
  expect(game.difficulty).toBe('normal');
  game.reward(123);
  expect(game.score).toBe(123);
  game.prepare();
  game.update(0.01, 0, 0);
  expect(game.hunger).toBeCloseTo(100 - 0.01 * drainRate(game.time, 1, game.night, game.larder.plenty));
});

import { Autoplayer } from '../src/sim/autoplayer';
import { LEVELS } from '../src/sim/difficulty';
import { NO_HOOKS } from '../src/sim/game';
import { MODE_IDS } from '../src/sim/modes';

test.skipIf(!process.env['BALANCE']).each(MODE_IDS.flatMap(mode => LEVELS.map(difficulty => ({ mode, difficulty }))))('$mode $difficulty', { timeout: 900000 }, ({ mode, difficulty }) => {
  for (let seed = 1; seed <= 8; seed++) {
    let hits = 0, attention = 0, frames = 0;
    const hit = (how: string) => { if (how === 'hit') hits++; };
    const game = new Game({ seed, mode, difficulty, hooks: { ...NO_HOOKS, lidLanded: (_, how) => hit(how), plug: hit } });
    const auto = new Autoplayer(game);
    game.range = 78;
    game.prepare();
    const dt = 1 / 10;
    while (frames < 6000 && !game.over) {
      game.range = 70 + 8.5 * game.hole.r;
      auto.update(dt);
      game.update(dt, auto.ix, auto.iz);
      attention += game.attention;
      frames++;
    }
    console.log('RUN', mode, difficulty, seed, game.time, hits, attention / frames, game.hole.r, game.corks);
  }
});

import { LID_AIM, WARNING as CORK } from '../src/sim/airlift';
import { POUR_TIME } from '../src/sim/crews';
import { NOTICE_TIME } from '../src/sim/inspection';
import { MARK_TIME } from '../src/sim/field';
import { AIM_TIME } from '../src/sim/tender';
import { GATHER, MARKED } from '../src/sim/storm';
import { WARNING as DAM } from '../src/sim/dam';
import { WARNING as FAIR } from '../src/sim/funfair';
import { WARNING as MALL } from '../src/sim/mall';
import { WARNING as METEOR } from '../src/sim/meteor';
import { COUNT } from '../src/sim/launch';

test.each(LEVELS)('minimum warnings on %s', difficulty => {
  const game = new Game({ seed: 1, difficulty });
  for (const [base, minimum] of [[POUR_TIME, .99], [LID_AIM, 1.71], [CORK, 5.4], [1.5, 1.35],
    [NOTICE_TIME, 1.8], [MARK_TIME, 1.62], [AIM_TIME, 1.71], [GATHER, 12.6], [MARKED[0], 1.8],
    [DAM, 5.4], [FAIR, 4.5], [MALL, 3.6], [METEOR, 10.8], [COUNT, 13.5]] as const) {
    expect(base * game.tuning.warning + 1e-9).toBeGreaterThanOrEqual(minimum);
  }
});
