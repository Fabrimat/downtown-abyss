/** Which things may become see-through in front of the hole, for every kind of object. */
import { expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { ARCHETYPES, type ArchKey } from '../src/sim/archetypes';
import { START_RADIUS } from '../src/sim/rules';

const veils = Object.fromEntries(ARCHETYPES.map((a) => [a.key, buildModel(a.key).veil])) as Record<ArchKey, ReturnType<typeof buildModel>['veil']>;

if (process.env['VEILS']) console.table(Object.fromEntries(ARCHETYPES.map((a) => [a.key, { need: +a.need.toFixed(2), behind: +veils[a.key].behind.toFixed(2), over: +veils[a.key].over.toFixed(2), porthole: +veils[a.key].porthole.toFixed(2) }])));

const thin: ArchKey[] = ['lamp', 'signal', 'sign', 'gate', 'fence', 'swing', 'bike', 'hydrant', 'postbox', 'bin', 'bench', 'person', 'jogger', 'worker', 'reveller'];

test.each(thin)('%s never becomes see-through', (key) => {
  expect(veils[key].behind).toBeLessThan(START_RADIUS);
  expect(veils[key].over).toBeLessThan(START_RADIUS);
});

test('people, furniture and cars stay whole when the hole is behind them', () => {
  // A roof is flat as well, but it lies on walls and hides what is below. So does the deck of a bridge on its piers.
  for (const a of ARCHETYPES) if (a.h < 2 && a.key !== 'hallroof' && a.key !== 'roadspan')expect(veils[a.key].behind, a.key).toBe(0);
});

test('buildings open up for every hole that cannot swallow them yet', () => {
  for (const key of ['house', 'villa', 'rowhouse', 'cornershop', 'church', 'warehouse', 'factory', 'office', 'tower', 'spire', 'slab'] as const) {
    const need = ARCHETYPES.find((a) => a.key === key)!.need;
    expect(veils[key].behind, key).toBeGreaterThanOrEqual(need);
    expect(veils[key].porthole, key).toBe(Infinity);
  }
});

test('nothing smaller than the porthole is cut away completely', () => {
  for (const key of ['tree', 'pine', 'poplar', 'statue', 'table', 'kiosk', 'billboard'] as const) expect(veils[key].porthole, key).toBeLessThan(START_RADIUS);
});
