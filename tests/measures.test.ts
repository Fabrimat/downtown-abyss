/** Lengths in metres and in feet: which unit, how many digits, and that no goal promises too much. */
import { afterEach, describe, expect, test } from 'vitest';
import { distance, goalLength, goalWritten, holeSize, measureIn, onLanguage, reached, thingSize } from '../src/lang';
import { LOOKS } from '../src/looks';
import { BARS, FOOT, LENGTHS, MILE, SYSTEMS } from '../src/measures';
import { ASKED, PERMITS } from '../src/permits';
import { defaultSave, parseSave } from '../src/save';

afterEach(() => {
  onLanguage(() => undefined);
  measureIn('metric');
});

describe('imperial units', () => {
  test('go by the size: inches, feet with a tenth, feet, miles', () => {
    measureIn('imperial');
    expect([0.02, 0.15, 0.6, 0.61, 1.8, 3.03, 3.04, 3.6, 51].map(thingSize)).toEqual(['0.8 in', '6 in', '2.0 ft', '2.0 ft', '5.9 ft', '9.9 ft', '10 ft', '12 ft', '167 ft']);
    expect([4, 14, 280, 300, 320, 1234, 15_900, 16_100, 40_000].map(distance)).toEqual(['0 ft', '50 ft', '900 ft', '0.2 mi', '0.2 mi', '0.8 mi', '9.9 mi', '10 mi', '25 mi']);
  });

  test('are told to whoever shows a text, once', () => {
    let n = 0;
    onLanguage(() => n++);
    measureIn('imperial');
    measureIn('imperial');
    expect(n).toBe(1);
    measureIn('metric');
    expect([n, holeSize(3)]).toEqual([2, '3.0 m']);
  });
});

test('a goal is a round number, and whoever has got that far has reached it', () => {
  const goals = [...PERMITS.flatMap((p) => (p.unit === 'metres' ? p.steps : p.asks ? [p.asks] : [])), 6];
  expect(goals).toEqual(expect.arrayContaining([2, 18, 100, 500, ...Object.values(ASKED)]));
  for (const m of goals) {
    const { n, unit } = LENGTHS.goal.imperial(m);
    const really = n * (unit === 'mile' ? MILE : FOOT);
    expect(really, `${m} m`).toBeGreaterThanOrEqual(m - 1e-6);
    expect(really - m, `${m} m`).toBeLessThan(Math.max(FOOT, m * 0.04));
    expect(LENGTHS.goal.metric(m).n * (m < 1000 ? 1 : 1000)).toBe(m);
  }
  measureIn('imperial');
  expect([2, 6, 13, 16, 100, 500].map(goalLength)).toEqual(['7 ft', '20 ft', '43 ft', '53 ft', '330 ft', '1,650 ft']);
  expect([reached(1.99), reached(5.99)]).toEqual(['6.5 ft', '19 ft']);
  measureIn('metric');
  expect([goalWritten(ASKED.nogulp), goalWritten(ASKED.far), goalLength(500)]).toEqual(['5 metres', '3 kilometres', '500 m']);
});

test('the look that asks for a size counts metres', () => {
  expect(LOOKS.filter((l) => l.unit === 'metres').map((l) => l.id)).toEqual(['boiler']);
});

test.each(SYSTEMS)('the bar of the scale is as long as it says, %s', (system) => {
  measureIn(system);
  const said = BARS[system].map(distance);
  expect(said).toEqual(system === 'metric' ? ['50 m', '100 m', '200 m', '500 m', '1.0 km', '2.0 km'] : ['200 ft', '500 ft', '0.2 mi', '0.5 mi', '1.0 mi', '2.0 mi']);
  for (const [k, m] of BARS[system].entries()) if (k > 0) expect(m / BARS[system][k - 1]!).toBeLessThan(2.6);
});

test('the choice is kept with the settings, and metric is the usual one', () => {
  expect(defaultSave().settings.units).toBe('metric');
  const kept = (units: unknown): string => parseSave(JSON.stringify({ version: 1, settings: { units } })).settings.units;
  expect(['imperial', 'metric', 'cubits', undefined].map(kept)).toEqual(['imperial', 'metric', 'metric', 'metric']);
});
