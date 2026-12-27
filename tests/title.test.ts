import { expect, test } from 'vitest';
import { inSafari } from '../src/ui/home';

test('Safari is told apart from the other browsers on an iPhone', () => {
  const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  expect(inSafari(`${phone} Version/18.5 Mobile/15E148 Safari/604.1`)).toBe(true);
  expect(inSafari(`${phone} CriOS/137.0.7151.79 Mobile/15E148 Safari/604.1`)).toBe(false);
  expect(inSafari(`${phone} FxiOS/139.0 Mobile/15E148 Safari/605.1.15`)).toBe(false);
  // The browser inside another app.
  expect(inSafari(`${phone} Mobile/15E148`)).toBe(false);
});
