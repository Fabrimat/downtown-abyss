import { expect, test } from 'vitest';
import { golden } from '../src/render/hours';

test('the light is golden at dawn and at dusk, and at no other time', () => {
  expect(golden(0)).toBe(1);
  expect(golden(0.52)).toBe(1);
  for (const p of [0.15, 0.25, 0.35, 0.7, 0.8, 0.95]) expect(golden(p), String(p)).toBe(0);
});

test('it comes and goes slowly, also from one day to the next', () => {
  // Four pictures in a second of a day of 180 seconds.
  for (let i = 0; i < 720; i++) {
    const step = Math.abs(golden(((i + 1) / 720) % 1) - golden(i / 720));
    expect(step, String(i)).toBeLessThan(0.06);
  }
});
