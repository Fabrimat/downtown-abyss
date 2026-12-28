/** The hole is filled in all the time in the mode without hunger. The numbers behind it are in docs/tuning.md. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { parseFrozen } from '../src/sim/frozen';
import { Game } from '../src/sim/game';
import { DIG, DIG_LEAST, FILL_TIME, SHUT, filledRadius } from '../src/sim/rules';
import type { ModeId } from '../src/sim/modes';
import { State } from '../src/sim/world';
import { epitaph } from '../src/ui/texts';

const DT = 1 / 30;

function start(mode: ModeId, mass = 0): Game {
  const game = new Game({ seed: 5, mode, mass, cards: false });
  game.range = 60;
  game.prepare();
  return game;
}

function play(game: Game, seconds: number, ix = 0): void {
  const until = game.time + seconds;
  while (game.time < until && !game.over) game.update(DT, ix, 0);
}

test('takes as long at any size, and leaves nothing to speak of', () => {
  for (const r of [0.85, 4, 16]) {
    expect(filledRadius(r, 0)).toBe(r);
    expect(filledRadius(r, 1)).toBeCloseTo(SHUT);
  }
  expect(FILL_TIME).toBeGreaterThanOrEqual(480);
  expect(FILL_TIME).toBeLessThanOrEqual(600);
});

test('whoever is away for good is closed, once, and the report says by whom', () => {
  const game = start('sated');
  let overs = 0;
  game.hooks = { ...game.hooks, over: () => void overs++ };
  const wide = game.widest;
  game.filled = 1 - 4 / FILL_TIME;
  play(game, 1);
  expect([game.over, game.end]).toEqual([false, null]);
  play(game, 10);
  expect([game.over, game.corked, game.end, overs]).toEqual([true, false, 'filled', 1]);
  expect(game.hole.r).toBeLessThan(wide);
  // What it had grown to stays in the records.
  expect(game.widest).toBeGreaterThanOrEqual(wide);
  expect(epitaph({ time: 20, radius: 1, people: 0, buildings: 0, nature: 0, meals: 0, day: 1 }, false, game.end)).toBe('over.end_filled');
});

test('a run with hunger knows nothing of it', () => {
  const game = start('hungry');
  play(game, 3);
  expect([game.filled, game.end]).toEqual([0, null]);
});

test('a bite digs out again, more when the hole went for it', () => {
  const game = start('sated');
  play(game, 0.1);
  game.filled = 0.5;
  game.feed(1);
  expect(game.filled).toBeCloseTo(0.5 - DIG);
  game.update(DT, 1, 0);
  game.filled = 0.5;
  game.feed(1);
  expect(game.filled).toBeCloseTo(0.5 - DIG_LEAST);
  game.feed(100);
  expect(game.filled).toBe(0);
  // Moving alone is no answer to it: here nothing that is met feeds.
  game.feed = () => undefined;
  game.filled = 0.5;
  game.update(DT, 1, 0);
  expect(game.filled).toBeGreaterThan(0.5);
});

test('the menu does not promise what a half shovelled hole cannot take', () => {
  const told = (filled: number): number => {
    const game = start('sated');
    let news = 0;
    game.hooks = { ...game.hooks, menu: () => void news++ };
    game.feed = () => undefined;
    game.mass = 3000;
    game.filled = filled;
    game['swallow'](game.world.spawn(ARCH.can, 0, 0, 0, 1, 1, 1, 0, State.Still));
    return news;
  };
  expect(told(0)).toBe(1);
  expect(told(0.98)).toBe(0);
});

test('what a mutation does by itself is not the player going for a bite', () => {
  const game = start('sated');
  game.puff(1);
  game.update(DT, 0, 0);
  game.filled = 0.5;
  game.feed(1);
  expect(game.filled).toBeCloseTo(0.5 - DIG);
  // The gulp of the player is.
  game.gulp();
  game.feed(1);
  expect(game.filled).toBeCloseTo(0.5 - DIG - DIG_LEAST);
});

test('everybody stands back during Operation Cork', () => {
  const game = start('sated');
  game.filled = 0.3;
  game.attention = 5;
  let on = 0;
  for (let k = 0; k < 20 / DT && on < 30; k++) {
    game.attention = 5;
    const before = game.filled;
    const calm = game.crews.air.siege.phase === 'none';
    game.update(DT, 0, 0);
    if (calm || game.crews.air.siege.phase === 'none') continue;
    on++;
    expect(game.filled).toBeLessThanOrEqual(before);
  }
  expect(on).toBe(30);
});

test('whoever is still learning is spared for two minutes, and not for ever', () => {
  const game = start('sated');
  game.gentle = true;
  game.update(DT, 0, 0);
  expect(game.filled).toBe(0);
  game.time = 121;
  game.update(DT, 0, 0);
  expect(game.filled).toBeGreaterThan(0);
});

test('leaving the run is no way out, and older runs have nothing of it', () => {
  const game = start('sated');
  game.filled = 0.6;
  const kept = game.freeze(1);
  expect(kept.filled).toBe(0.6);
  const back = new Game({ seed: 5, mode: 'sated', from: kept });
  expect([back.filled, back.widest > back.hole.r]).toEqual([0.6, true]);
  expect(parseFrozen({ ...kept, filled: undefined }, 1)?.filled).toBe(0);
  for (const filled of [-0.1, 1.1, NaN, 'half']) expect(parseFrozen({ ...kept, filled }, 1)).toBeNull();
  // The other mode takes no notice of it.
  expect(new Game({ seed: 5, mode: 'hungry', from: { ...kept, mode: 'hungry' } }).filled).toBe(0);
});
