/** The report about frame times has to be right, because decisions are made with it. */
import { expect, test } from 'vitest';
import { Timing, type Scene } from '../src/timing';

const DEVICE = { version: 'version 1', card: 'a card', browser: 'a browser', screen: '10 x 10', cores: 8, memory: null };
const HIGH: Scene = { level: 'high', light: 'rich', width: 1920, height: 1080, ratio: 1.5, by: 'fixed' };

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
  expect(text).toContain('high (fixed), rich light, 1920 x 1080, pixel ratio 1.50, 0:30 played');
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

test('tells steady from uneven, however fast the screen is', () => {
  // Half as fast as the screen, but always the same: no stutter.
  const steady = new Timing();
  play(steady, 20, 1000 / 60);
  expect(steady.report(DEVICE)).toContain('Uneven: 0.0 %');
  expect(steady.report(DEVICE)).toContain('up to 13.5 ms 0.0 %, up to 19.5 ms 100.0 %');
  // Every fourth picture misses its step on a screen with 120.
  const uneven = new Timing();
  play(uneven, 3, 1000 / 120);
  for (let k = 0; k < 4000; k++) uneven.add((k % 4 === 0 ? 2000 : 1000) / 120, 2, HIGH);
  expect(uneven.report(DEVICE)).toMatch(/Uneven: (49\.\d|50\.0) %/);
  expect(uneven.report(DEVICE)).toMatch(/up to 9\.7 ms 75\.\d %, up to 13\.5 ms 0\.0 %, up to 19\.5 ms (24\.\d|25\.0) %/);
});

test('blames saving only for the pictures after it', () => {
  const t = new Timing();
  play(t, 5, 10);
  t.did('saving');
  // The time before it, the two after it, and one that has nothing to do with it.
  for (const ms of [90, 30, 20, 80]) t.add(ms, 2, HIGH);
  play(t, 1, 10);
  const text = t.report({ ...DEVICE, host: ['Web view: 1'] });
  expect(text).toContain('Right after saving (1 times): 25.0 ms on average, 30.0 ms at the longest');
  expect(text).not.toContain('vibration');
  expect(text).toContain('Web view: 1');
});
