/**
 * Nothing is put up on ground that has been there without it. Walks away from a place while the year goes on and comes
 * back, and has a street party begin.
 */
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { seasonAt, weatherAt, yearOf, SEASONS, type Season } from '../src/sim/seasons';
import { CH } from '../src/sim/terrain';
import { World, type Obj, type Stage } from '../src/sim/world';

const FAR = 40 * CH;
const R = 3 * CH;

/** What stands in the chunks around the start that the plan has not put there. */
function extras(world: World): Set<string> {
  const out = new Set<string>();
  for (const c of world.chunks.values()) {
    for (const o of c.objs.slice(c.data.items.length)) if (o) out.add(`${o.arch.key} ${o.x.toFixed(1)} ${o.z.toFixed(1)}`);
  }
  return out;
}

const walk = (world: World, x: number): void => world.stream(x, 0, R, Infinity);

describe('coming back to a place', () => {
  for (const first of SEASONS) {
    for (const later of SEASONS.filter((s): s is Season => s !== first)) {
      test(`seen in ${first}, back in ${later}: nothing new stands there`, () => {
        const world = new World(7);
        weatherAt(yearOf(first), world.weather);
        walk(world, 0);
        const before = extras(world);
        expect(before.size).toBeGreaterThan(0);
        walk(world, FAR);
        weatherAt(yearOf(later), world.weather);
        expect(seasonAt(world.weather.year)).toBe(later);
        walk(world, 0);
        expect([...extras(world)].filter((k) => !before.has(k))).toEqual([]);
      });
    }
  }

  test('after a run has been put away and taken up again', () => {
    const game = new Game({ seed: 7, mode: 'sated', season: 'spring' });
    game.prepare();
    const before = extras(game.world);
    const kept = game.freeze(1);
    weatherAt(yearOf('winter'), game.weather);
    const again = new Game({ seed: 7, mode: 'sated', season: 'spring', from: { ...kept, year: yearOf('winter') } });
    again.prepare();
    expect([...extras(again.world)].filter((k) => !before.has(k))).toEqual([]);
  });
});

describe('a street party', () => {
  test('its guests come walking: none of them appears in the picture, and they are not all there at once', () => {
    const appeared: Obj[] = [];
    const stage: Stage = { begin: () => undefined, chunkAdded: () => undefined, chunkRemoved: () => undefined, added: (o) => void appeared.push(o), moved: () => undefined, removed: () => undefined };
    let parties = 0;
    for (const seed of [4, 7, 11, 13]) {
      const game = new Game({ seed, stage, mode: 'sated' });
      // A phone on its side: held upright one sees so far that a crossing out of sight is seldom near enough.
      game.lens.follow(game.hole, 0, 844 / 390);
      game.range = game.lens.range;
      game.prepare();
      let found = false;
      for (let k = 0; k < 40 && !found; k++) {
        appeared.length = 0;
        found = (game as unknown as { party(): boolean }).party();
      }
      if (!found) continue;
      parties++;
      const guests = appeared.filter((o) => o.arch.key === 'reveller');
      expect(guests.length).toBeGreaterThan(8);
      for (const o of guests) expect(game.lens.sees(o.x, o.z, 0.5, 2)).toBe(false);
      const { x, z } = game.beacon;
      const there = (): number => guests.filter((o) => Math.hypot(o.x - x, o.z - z) < 8).length;
      expect(there()).toBeLessThan(guests.length / 3);
      for (let t = 0; t < 20; t += 1 / 30) game.update(1 / 30, 0, 0);
      expect(there()).toBeGreaterThan(guests.length / 2);
    }
    expect(parties).toBeGreaterThan(1);
  });
});
