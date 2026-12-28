/** The report about frame times has to be right, because decisions are made with it. */
import { expect, test } from 'vitest';
import { Timing, type Scene } from '../src/timing';

const DEVICE = { version: 'version 1', card: 'a card', browser: 'a browser', screen: '10 x 10', cores: 8, memory: null };
const HIGH: Scene = { level: 'high', light: 'rich', width: 1920, height: 1080 };

/** Plays for some seconds with pictures of the same length. */
function play(t: Timing, seconds: number, ms: number, scene = HIGH, card: number | null = null): void {
  for (let k = 0; k < (seconds * 1000) / ms; k++) {
    t.add(ms, 2, scene);
    if (card !== null) t.addCard(card);
  }
}

test('tells the average, the slow ones and the device', () => {
  const t = new Timing();
  expect(t.empty).toBe(true);
  play(t, 3, 20);
  // Whatever the start costs is not part of it.
  expect(t.empty).toBe(true);
  play(t, 20, 20);
  t.add(120, 2, HIGH);
  play(t, 10, 20);
  const text = t.report(DEVICE);
  expect(text).toContain('Card: a card');
  expect(text).toContain('high, rich light, 1920 x 1080, 0:30 played');
  expect(text).toMatch(/20\.1 ms on average \(50 per second\), 95 of 100 within 20\.3 ms/);
  expect(text).toMatch(/Slowest: 120\.0 ms at 0:20, 20\.0 ms/);
  expect(text).toContain('Graphics card: this browser does not tell');
  expect(text).toContain('too short to tell');
});

test('sees a device that gets slower, by its card if that can be asked', () => {
  const steady = new Timing();
  play(steady, 200, 16);
  expect(steady.report(DEVICE)).toContain('as fast at the end as at the beginning');
  const slower = new Timing();
  play(slower, 63, 16);
  play(slower, 60, 20);
  play(slower, 60, 24);
  expect(slower.report(DEVICE)).toContain('50 percent slower at the end');
  // The screen hides it: the pictures come as before, but each is more work.
  const hidden = new Timing();
  play(hidden, 63, 16, HIGH, 5);
  play(hidden, 60, 16, HIGH, 10);
  expect(hidden.report(DEVICE)).toContain('100 percent slower at the end');
  expect(hidden.report(DEVICE)).toMatch(/Minute by minute: 16\.0 \(card 5\.0\), 16\.0 \(card 10\.0\)/);
});

test('tells how long the rich light took to come, where there is one', () => {
  const t = new Timing();
  play(t, 10, 20, { ...HIGH, waited: 4.26 });
  play(t, 10, 20, { ...HIGH, light: 'plain', waited: 0 });
  expect(t.report(DEVICE).match(/The rich light took .*/g)).toEqual(['The rich light took 4.3 s to come']);
});

test('keeps levels apart and forgets pauses', () => {
  const t = new Timing();
  play(t, 10, 10);
  t.add(60_000, 2, HIGH);
  play(t, 10, 25, { ...HIGH, level: 'ultra' });
  t.stopped();
  play(t, 10, 25, { ...HIGH, level: 'ultra' });
  const text = t.report(DEVICE);
  expect(text.match(/played$/gm)).toHaveLength(3);
  expect(text).toContain('came back: 1');
  expect(text).not.toContain('60000');
});
