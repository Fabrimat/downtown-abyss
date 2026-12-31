import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { drainRate } from '../src/sim/rules';
import { LEVELS } from '../src/sim/difficulty';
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
import { table } from './difficulty-runs';
import { parseSave, WORLD } from '../src/save';
import { parseFrozen } from '../src/sim/frozen';

test('normal keeps the original points and drain', () => {
  const game = new Game({ seed: 1 });
  expect(game.difficulty).toBe('normal');
  game.reward(123);
  expect(game.score).toBe(123);
  game.prepare();
  game.update(0.01, 0, 0);
  expect(game.hunger).toBeCloseTo(100 - 0.01 * drainRate(game.time, 1, game.night, game.larder.plenty));
});

for (let part = 0; part < 8; part++) table(part);

test.each(LEVELS)('minimum warnings on %s', difficulty => {
  const game = new Game({ seed: 1, difficulty });
  const { air } = game.crews;
  air.update(0.01, game.hole, 5, false);
  expect(air.siege.phase).toBe('warn');
  const promised = CORK * game.tuning.warning;
  expect(air.siege.t).toBeCloseTo(promised);
  game.difficulty = 'merciless';
  air.update(promised - 0.01, game.hole, 5, false);
  expect(air.siege.phase).toBe('warn');
  air.update(0.02, game.hole, 5, false);
  expect(air.siege.phase).toBe('on');
  game.difficulty = difficulty;
  const before = air.siege.t;
  air.update(0.1, game.hole, 5, false);
  expect(before - air.siege.t).toBeCloseTo(0.1 / game.tuning.force);
  for (const [base, minimum] of [[POUR_TIME, .79], [LID_AIM, 1.36], [CORK, 4.32], [1.5, 1.08],
    [NOTICE_TIME, 1.44], [MARK_TIME, 1.29], [AIM_TIME, 1.36], [GATHER, 10.08], [MARKED[0], 1.44],
    [DAM, 4.32], [FAIR, 3.6], [MALL, 2.88], [METEOR, 8.64], [COUNT, 10.8]] as const) {
    expect(base * game.tuning.warning + 1e-9).toBeGreaterThanOrEqual(minimum);
  }
});

test('a change keeps the lowest level through a reload and leaves a warning alone', () => {
  const g = new Game({ seed: 1, difficulty: 'hard' });
  g.prepare();
  g.crews.lid.phase = 'aim';
  g.crews.lid.t = 2;
  g.difficulty = 'calm';
  g.difficulty = 'merciless';
  expect(g.crews.lid.t).toBe(2);
  const frozen = g.freeze(WORLD);
  const again = new Game({ seed: 1, from: parseFrozen(frozen, WORLD)! });
  expect(again.difficulty).toBe('merciless');
  expect(again.lowest).toBe('calm');
  delete frozen.lowest;
  delete frozen.difficulty;
  const old = new Game({ seed: 1, from: parseFrozen(frozen, WORLD)! });
  expect(old.difficulty).toBe('normal');
  expect(old.lowest).toBe('normal');
});

test('older scores keep five places alongside five hard scores', () => {
  const records = Array.from({ length: 6 }, (_, i) => ({ score: i + 1 }));
  const save = parseSave(JSON.stringify({ records: [...records, ...records.map(r => ({ lowest: 'hard', score: r.score + 10 }))] }));
  expect(save.settings.difficulty).toBe('normal');
  expect(save.modes.hungry.records.map(r => r.score)).toEqual([16, 15, 14, 13, 12, 6, 5, 4, 3, 2]);
});

test.each(LEVELS)('standing still clears attention on %s', { timeout: 60000 }, difficulty => {
  const g = new Game({ seed: 3, difficulty, mode: 'sated', cards: false });
  g.range = 42;
  g.prepare();
  g.attention = 2.4;
  for (let i = 0; i < 1800 && g.attention > 0; i++) g.update(0.1, 0, 0);
  expect(g.attention).toBe(0);
});
