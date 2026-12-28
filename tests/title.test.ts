import { expect, test } from 'vitest';
import { parseSave } from '../src/save';
import { inSafari } from '../src/ui/home';
import { lastCities } from '../src/ui/title';

test('a city chosen before there were cards for it is one of them', () => {
  const runs = ['One', 'Two', 'Three', 'Four'].map((city, k) => ({ score: 900 - k, city }));
  expect(lastCities(parseSave(JSON.stringify({ version: 1, settings: { city: 'Gravelton' }, records: runs })))).toEqual(['Gravelton', 'One', 'Two', 'Three']);
  expect(lastCities(parseSave(JSON.stringify({ version: 1 })))).toEqual([]);
});

test('Safari is told apart from the other browsers on an iPhone', () => {
  const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  expect(inSafari(`${phone} Version/18.5 Mobile/15E148 Safari/604.1`)).toBe(true);
  expect(inSafari(`${phone} CriOS/137.0.7151.79 Mobile/15E148 Safari/604.1`)).toBe(false);
  expect(inSafari(`${phone} FxiOS/139.0 Mobile/15E148 Safari/605.1.15`)).toBe(false);
  // The browser inside another app.
  expect(inSafari(`${phone} Mobile/15E148`)).toBe(false);
});
