/** A usual run of five minutes, played by itself on the screen of a phone: what does somebody get to see of the traffic? */
import { afterAll, expect, test } from 'vitest';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 3, 4, 5, 6, 7, 8, 11, 12];
const TELL = process.env['TELL'] === '1';
const LONG = 300;
const DT = 1 / 30;
const PHONE = 390 / 844;

/** How many were seen on their way in from the road, in each city. */
const seen = new Map<number, number>();

test.each(SEEDS)('five minutes in city %i', { timeout: 120_000 }, (seed) => {
  const game = new Game({ seed, mode: 'sated' });
  const auto = new Autoplayer(game);
  const { lens } = game;
  lens.cut(game.hole);
  lens.follow(game.hole, 0, PHONE);
  game.range = lens.range;
  game.prepare();
  const turned = new Set<object>();
  for (let k = 0; k < LONG / DT && !game.over; k++) {
    auto.update(DT);
    game.update(DT, auto.ix, auto.iz);
    lens.follow(game.hole, DT, PHONE);
    game.range += (lens.range - game.range) * 0.05;
    for (const c of game.traffic.cars) if (c.active && c.visit?.phase === 'in' && lens.sees(c.obj.x, c.obj.z, 0, 1)) turned.add(c.visit);
  }
  expect(game.over).toBe(false);
  seen.set(seed, turned.size);
});

test('in most cities somebody is seen turning in', () => {
  const n = [...seen.values()];
  expect(n.length).toBe(SEEDS.length);
  // Which cities these are is chance, and changes with everything that drives. So all of them together count as well.
  expect(n.filter((k) => k > 0).length, [...seen].join(' | ')).toBeGreaterThan(n.length / 2);
  expect(n.reduce((a, b) => a + b, 0), [...seen].join(' | ')).toBeGreaterThan(n.length);
});

afterAll(() => {
  if (TELL) console.log(`seen turning in: ${[...seen].map(([seed, k]) => `city ${seed} ${k}`).join(', ')}`);
});
