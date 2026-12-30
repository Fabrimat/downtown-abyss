/** Lightning and rain go together: in every city and season, and with every setting. That it is in the picture is looked at in e2e/rich.spec.ts. */
import { PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import { SPLENDOUR } from '../src/render/extras';
import { LEVELS } from '../src/render/quality';
import { PLAIN, Shower, dropsOf, pourOf } from '../src/render/shower';
import { Game, NO_HOOKS } from '../src/sim/game';
import { SEASON_LENGTH, newWeather, weatherAt } from '../src/sim/seasons';
import { CLEAR, GATHER, RAGE } from '../src/sim/storm';
import { massFor } from './places';

const DT = 1 / 20;
/** Somebody with a slow device, less motion and showers switched off sees at least so many drops at a bolt. */
const LEAST = 800;
/** Share of all drops in every light there is. */
const SHARES = [...LEVELS.map((l) => PLAIN * l.effects), SPLENDOUR[1].rain, SPLENDOUR[2].rain];

test.each([...Array(12).keys()].map((k) => k + 1))('there is no bolt without rain in city %i, whenever in the year the storm comes', { timeout: 60_000 }, (seed) => {
  const game = new Game({ seed, mass: massFor(1.5), mode: seed % 2 ? 'hungry' : 'sated', cards: false, density: 0.3, hooks: NO_HOOKS });
  game.prepare();
  const { storm } = game.occasions;
  let storms = 0;
  for (let k = 0; k < 16; k++) {
    const year = (k + seed / 13) / 4;
    const weather = weatherAt(year, game.world.weather);
    if (!storm.begin(game.hole)) {
      expect(weather.cold).toBeGreaterThan(0.4);
      continue;
    }
    storms++;
    let [bolts, first, last, from, to] = [0, 0, 0, Infinity, 0];
    for (let t = 0; t < GATHER + RAGE + 4 * CLEAR; t += DT) {
      weatherAt(year + t / SEASON_LENGTH, weather);
      const was = storm.since;
      storm.sky(DT);
      storm.update(DT, game.hole);
      const rain = pourOf(storm.gloom);
      if (rain > 0.05) {
        from = Math.min(from, t);
        to = t;
      }
      if (storm.since >= was) continue;
      bolts++;
      first ||= t;
      last = t;
      // Dark, and really raining, before any snow.
      expect(storm.gloom).toBeGreaterThan(0.95);
      expect(weather.air[2]).toBe(0);
      for (const share of SHARES) for (const calm of [false, true]) for (const few of [false, true]) expect(dropsOf(rain, share, calm, few)).toBeGreaterThan(LEAST);
    }
    expect(bolts).toBeGreaterThan(5);
    expect(from).toBeLessThan(first - 3);
    expect(to).toBeGreaterThan(last + 2);
    expect(storm.on).toBe(false);
    expect(pourOf(storm.gloom)).toBe(0);
  }
  expect(storms).toBeGreaterThan(5);
});

test('the rain of a storm falls whatever keeps showers away, and under the red sky of the Department', () => {
  const shower = new Shower();
  const camera = new PerspectiveCamera(40, 0.5, 1, 100);
  const fall = (): number => {
    shower.update(DT, camera, 0, 0, 0, 0, 0, 20, 30, PLAIN, false, true, [0.3, 0.3, 0.4]);
    return shower.mesh.visible ? shower.geometry.instanceCount : 0;
  };
  const cold = newWeather(3.4).cold;
  expect(cold).toBe(1);
  for (let time = 0; time < 900; time += 5) {
    shower.tell(3, time, cold);
    expect(fall()).toBe(0);
    // The red sky takes its clouds, not its rain.
    const sky = shower.tell(3, time, cold, 0, 1, 1);
    expect(sky).toEqual({ rain: 1, wet: 1, cover: 0 });
    expect(fall()).toBeGreaterThan(LEAST);
  }
});
