/** How the browser tests are divided among the machines, see scripts/parts.ts. */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { TestSpecification, Vitest } from 'vitest/node';
import { differing, divide, measure, secondsOf, testsIn, totalOf, unitsIn, WHOLE, WORKERS, type Times } from '../scripts/parts';
import { ByTime, nameOf } from '../scripts/units';

const times = JSON.parse(readFileSync('e2e/times.json', 'utf8')) as Times;
const LIST = `
Listing tests:
  [smoke] › a.spec.ts:12:1 › one of them
  [smoke] › a.spec.ts:20:3 › a group › one of them (really)
  [smoke] › b.spec.ts:7:1 › something else, 390x844
Total: 3 tests in 2 files
`;

test('every test is in one part, whatever is known about it', () => {
  const tests = [...Object.keys(times).filter((k) => k.includes(' › ')), ...Array.from({ length: 200 }, (_, k) => `new${k % 7}.spec.ts › number ${k}`), ...Array.from({ length: 40 }, (_, k) => `title.spec.ts › number ${k}`)];
  const parts = divide(tests, 12, times);
  expect(parts).toHaveLength(12);
  expect(parts.flat().sort()).toEqual([...tests].sort());
  // Each machine does this for itself, and the order in which they are listed must not matter.
  expect(divide([...tests].reverse(), 12, times)).toEqual(parts);
  const load = parts.map((p) => p.reduce((n, t) => n + secondsOf(t, times), 0));
  expect(Math.max(...load) - Math.min(...load)).toBeLessThanOrEqual(Math.max(...tests.map((t) => secondsOf(t, times))));
});

test('files that build something first are not divided', () => {
  const builds = readdirSync('e2e').filter((f) => f.endsWith('.spec.ts') && readFileSync(`e2e/${f}`, 'utf8').includes('beforeAll('));
  const smoke = readFileSync('playwright.config.ts', 'utf8').split('\n').find((l) => l.startsWith('const SMOKE'))!;
  expect([...WHOLE].sort()).toEqual(builds.filter((f) => smoke.includes(`'${f}'`)).sort());
  const tests = [...Array.from({ length: 20 }, (_, k) => `update.spec.ts › number ${k}`), ...Array.from({ length: 60 }, (_, k) => `title.spec.ts › number ${k}`)];
  const parts = divide(tests, 5, times);
  expect(parts.flat().sort()).toEqual([...tests].sort());
  expect(parts.filter((p) => p.some((t) => t.startsWith('update')))).toHaveLength(1);
});

test('a file whose tests run one after the other gets the time of the whole machine', () => {
  expect(readFileSync('playwright.config.ts', 'utf8')).toContain(`workers: process.env['CI'] ? ${WORKERS} :`);
  const known: Times = { 'update.spec.ts': 10, 'a.spec.ts': 10 };
  const tests = [...Array.from({ length: 10 }, (_, k) => `update.spec.ts › number ${k}`), ...Array.from({ length: 40 }, (_, k) => `a.spec.ts › number ${k}`)];
  const parts = divide(tests, 3, known);
  // Ten of them keep one worker busy for as long as twenty others keep two.
  expect(parts.map((p) => p.length).sort((a, b) => a - b)).toEqual([10, 20, 20]);
});

test('one that has not been measured counts like the others of its file', () => {
  const known: Times = { 'a.spec.ts': 20, 'a.spec.ts › the long one': 300 };
  expect(secondsOf('a.spec.ts › the long one', known)).toBe(300);
  expect(secondsOf('a.spec.ts › another', known)).toBe(20);
  expect(secondsOf('c.spec.ts › another', known)).toBeGreaterThan(0);
});

test('it notices a test that is left out or would run twice', () => {
  expect(differing(['a', 'b'], ['b', 'a'])).toEqual([]);
  expect(differing(['a', 'b'], ['a'])).toEqual(['b']);
  expect(differing(['a'], ['a', 'a › in a group'])).toEqual(['a › in a group']);
  expect(differing(['a'], ['a', 'a'])).toEqual(['a']);
});

test('it reads what Playwright prints', () => {
  expect(totalOf(LIST)).toBe(3);
  expect(totalOf('Total: 1 test in 1 file')).toBe(1);
  expect(testsIn(LIST)).toEqual(['a.spec.ts › one of them', 'a.spec.ts › a group › one of them (really)', 'b.spec.ts › something else, 390x844']);
  const log = [
    '2026-01-01T10:00:00.0000000Z   \x1b[32m✓\x1b[39m   2 [smoke] › e2e/a.spec.ts:12:1 › one of them (500ms)',
    '2026-01-01T10:00:00.0000000Z   ✓  11 [smoke] › e2e/a.spec.ts:13:1 › two of them (19.5s)',
    '2026-01-01T10:00:00.0000000Z   ✓  12 [smoke] › e2e/a.spec.ts:14:1 › a long one (really) (5.0m)',
    '2026-01-01T10:00:00.0000000Z   ✘  13 [smoke] › e2e/b.spec.ts:14:1 › a red one (3.0m)',
  ].join('\n');
  expect(measure(log)).toEqual({ 'a.spec.ts': 10, 'a.spec.ts › a long one (really)': 300 });
});

test('every file with unit tests runs on one machine', async () => {
  const names = readdirSync('tests', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.test.ts')).map((f) => f.replaceAll('\\', '/'));
  expect(names.length).toBeGreaterThan(100);
  const files = [...names, 'new.test.ts', 'deep/new.test.ts'].map((f) => ({ moduleId: `/somewhere/tests/of/the/game/tests/${f}` }) as TestSpecification);
  const part = (index: number, all: TestSpecification[]): TestSpecification[] => new ByTime({ config: { shard: { index, count: 5 } } } as Vitest).shard(all);
  const parts = [1, 2, 3, 4, 5].map((k) => part(k, files));
  expect(parts.flat().map((f) => nameOf(f.moduleId)).sort()).toEqual(files.map((f) => nameOf(f.moduleId)).sort());
  // Each machine finds the files in an order of its own.
  for (const k of [1, 2, 3, 4, 5]) expect(new Set(part(k, [...files].reverse()))).toEqual(new Set(parts[k - 1]));
  expect(new ByTime({ config: {} } as Vitest).shard(files)).toHaveLength(files.length);
  expect(new ByTime({ config: {} } as Vitest).sort(files)).toHaveLength(files.length);
});

test('it reads how long the files with unit tests have taken', () => {
  const log = [
    '2026-01-01T10:00:00.0000000Z  \x1b[32m✓\x1b[39m tests/a.test.ts (55 tests) 63668ms',
    '2026-01-01T10:00:00.0000000Z  ✓ tests/b.test.ts (16 tests | 5 skipped) 30ms',
    '2026-01-01T10:00:00.0000000Z  ✓ tests/a.test.ts (55 tests) 70100ms',
    '2026-01-01T10:00:00.0000000Z  ↓ tests/d.test.ts (1 test | 1 skipped)',
    '2026-01-01T10:00:00.0000000Z  ❯ tests/c.test.ts (3 tests | 1 failed) 9000ms',
  ].join('\n');
  expect(unitsIn(log)).toEqual({ 'a.test.ts': 70, 'b.test.ts': 1, 'd.test.ts': 1 });
});
