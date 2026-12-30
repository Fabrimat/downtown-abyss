/**
 * Divides the browser tests among several machines by the time that they take, see `e2e/times.json`.
 *
 *   node scripts/parts.ts 3/12 > part.txt             what the third of twelve machines has to run
 *   npm run e2e -- --test-list=part.txt               runs it
 *   node scripts/parts.ts --measure e2e/times.json *.txt   new times, from the logs of all machines of a run
 *   node scripts/parts.ts --units tests/times.json *.txt   the same for the unit tests, see units.ts
 *
 * Every machine divides all tests in the same way and takes its own part, so none is left out and none
 * runs twice. A test that nobody has measured yet counts as much as the others of its file.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Seconds: of a test in a file on average, and of single tests that take much longer. */
export type Times = Readonly<Record<string, number>>;

/** Between the names in the list of Playwright. */
const SEP = ' › ';
/** Seconds of a test in a file that is not known. */
const NEW = 60;
/** A test has an entry of its own when it takes so many seconds, and so many times as long as the others of its file. */
const LONG = 100;
const MUCH = 2;
/** How many tests a machine runs at the same time, see `workers` in playwright.config.ts. */
export const WORKERS = 2;

/** Files that build something for all of their tests first. They stay on one machine, or each would build it again. */
export const WHOLE: ReadonlySet<string> = new Set(['parts.spec.ts', 'update.spec.ts']);

const fileOf = (test: string): string => test.split(SEP)[0]!;

export const secondsOf = (test: string, times: Times): number => times[test] ?? times[fileOf(test)] ?? NEW;

/**
 * The longest first, each to the machine that has the least to do so far. A whole file counts as one. Its tests run
 * one after the other, so it takes as long as if all workers of the machine were busy with it.
 */
export function divide(tests: readonly string[], parts: number, times: Times): string[][] {
  const out = Array.from({ length: parts }, () => ({ load: 0, list: [] as string[] }));
  const all = new Map<string, { s: number; list: string[] }>();
  for (const test of [...tests].sort()) {
    const whole = WHOLE.has(fileOf(test));
    const name = whole ? fileOf(test) : test;
    const one = all.get(name) ?? { s: 0, list: [] };
    one.s += secondsOf(test, times) * (whole ? WORKERS : 1);
    one.list.push(test);
    all.set(name, one);
  }
  // Those that take the same time stay in the order of their names, so every machine gets the same result.
  for (const { s, list } of [...all.values()].sort((a, b) => b.s - a.s)) {
    const least = out.reduce((a, b) => (b.load < a.load ? b : a));
    least.load += s;
    least.list.push(...list);
  }
  return out.map((p) => p.list);
}

/** The tests in what `playwright test --list` prints, without the line at which they start. */
export const testsIn = (list: string): string[] => [...list.matchAll(/^\s*\[smoke\] › (\S+?\.ts):\d+:\d+ › (.+)$/gm)].map((m) => m[1]! + SEP + m[2]!.trim());

/** How many tests Playwright says that it has listed. */
export const totalOf = (list: string): number => Number(/^Total: (\d+) tests?\b/m.exec(list)?.[1] ?? 0);

/** What is in one list and not in the other, or there more often. */
export function differing(a: readonly string[], b: readonly string[]): string[] {
  const n = new Map<string, number>();
  for (const t of a) n.set(t, (n.get(t) ?? 0) + 1);
  for (const t of b) n.set(t, (n.get(t) ?? 0) - 1);
  return [...n].filter(([, k]) => k !== 0).map(([t]) => t);
}

const listed = (...args: string[]): string => execFileSync('npx', ['playwright', 'test', '--project=smoke', '--list', '--reporter=list', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });

/** What Playwright runs when it gets this list. It says nothing about a title that it does not find. */
function taken(tests: readonly string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'part-'));
  try {
    const file = join(dir, 'part.txt');
    writeFileSync(file, `${tests.join('\n')}\n`);
    return listed(`--test-list=${file}`);
  } finally {
    rmSync(dir, { recursive: true });
  }
}

/** What the tests in these logs have taken. */
export function measure(logs: string): Times {
  const files = new Map<string, Map<string, number>>();
  // eslint-disable-next-line no-control-regex
  for (const m of logs.replace(/\x1b\[[0-9;]*m/g, '').matchAll(/✓ +\d+ \[smoke\] › (?:e2e\/)?(\S+?\.ts):\d+:\d+ › (.+) \(([\d.]+)(ms|s|m)\)\s*$/gm)) {
    const tests = files.get(m[1]!) ?? new Map<string, number>();
    files.set(m[1]!, tests.set(m[2]!, Number(m[3]) * { ms: 0.001, s: 1, m: 60 }[m[4] as 'ms' | 's' | 'm']));
  }
  const out: Record<string, number> = {};
  const mean = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
  for (const [file, tests] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const usual = mean([...tests.values()]);
    const slow = [...tests].filter(([, s]) => s > LONG && s > usual * MUCH);
    const rest = [...tests.values()].filter((s) => !(s > LONG && s > usual * MUCH));
    out[file] = Math.max(1, Math.round(mean(rest)));
    for (const [name, s] of slow) out[file + SEP + name] = Math.round(s);
  }
  return out;
}

/** Seconds of each file with unit tests in these logs, one for those that are left out there. Where there is more than one, the most: machines and branches differ. */
export function unitsIn(logs: string): Times {
  const files = new Map<string, number>();
  // eslint-disable-next-line no-control-regex
  for (const m of logs.replace(/\x1b\[[0-9;]*m/g, '').matchAll(/[✓↓] tests\/(\S+\.test\.ts) \(.*?\)(?: (\d+)ms)?\s*$/gm)) files.set(m[1]!, Math.max(files.get(m[1]!) ?? 1, Math.round(Number(m[2] ?? 0) / 1000)));
  return Object.fromEntries([...files].sort(([a], [b]) => (a < b ? -1 : 1)));
}

if (import.meta.main) {
  const [what = '', ...files] = process.argv.slice(2);
  if (what === '--measure' || what === '--units') {
    const [to, ...logs] = files;
    const times = (what === '--units' ? unitsIn : measure)(logs.map((f) => readFileSync(f, 'utf8')).join('\n'));
    writeFileSync(to!, `${JSON.stringify(times, null, 2)}\n`);
  } else {
    const [part, parts] = what.split('/').map(Number);
    if (!part || !parts || part > parts) throw new Error(`Which part? "${what}" is none, 3/12 would be one.`);
    const all = listed();
    const tests = testsIn(all);
    if (tests.length !== totalOf(all)) throw new Error(`Playwright has ${totalOf(all)} tests, and ${tests.length} of them can be read here.`);
    const times = JSON.parse(readFileSync(new URL('../e2e/times.json', import.meta.url), 'utf8')) as Times;
    const mine = divide(tests, parts, times)[part - 1]!;
    // Without a single test Playwright would have nothing to say against this part.
    if (mine.length === 0) throw new Error('There is nothing to run in this part.');
    const odd = differing(mine, testsIn(taken(mine)));
    if (odd.length > 0) throw new Error(`Playwright would leave these out, or run them twice. Is there a "›" or a line break in a title, or a group with the name of a test?\n${odd.join('\n')}`);
    const minutes = mine.reduce((n, t) => n + secondsOf(t, times), 0) / 60;
    console.error(`${mine.length} of ${tests.length} tests, about ${minutes.toFixed(0)} minutes of work`);
    console.log(mine.join('\n'));
  }
}
