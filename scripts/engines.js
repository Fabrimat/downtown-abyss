/**
 * Builds the same cities in the engine of Chrome (Node) and in that of Safari (Bun) and compares them square
 * by square. Eaten things are remembered by their number, so a run can only move to another phone when both are equal.
 *
 *   npm run engines                nine cities, the real ones, and four around a rare place
 *   npm run engines -- 5 gent zoo  only these
 *
 * It fetches Bun into a folder for this one time. `BUN=/usr/bin/bun npm run engines` takes one that is there already.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

const VERSION = '1.4.5';
const WINDOWS = process.platform === 'win32';
const given = process.argv.slice(2);
const cities = given.length > 0 ? given : ['1', '2', '3', '4', '5', '7', '11', '14', '23', 'messina', 'gent', 'zoo', 'wool', 'cuckoo', 'domino'];

/** The program itself. The package called bun only fetches it, with a script that not every machine lets run. */
function bunIn(folder) {
  const name = `@oven/bun-${WINDOWS ? 'windows' : process.platform}-${process.arch === 'arm64' ? 'aarch64' : process.arch}`;
  execFileSync('npm', ['install', '--prefix', folder, '--no-save', `${name}@${VERSION}`], { stdio: ['ignore', 'ignore', 'inherit'], shell: WINDOWS });
  return join(folder, 'node_modules', name, 'bin', WINDOWS ? 'bun.exe' : 'bun');
}

function run(command, args) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done(out.trim().split('\n')) : fail(new Error(`${command} ended with ${code}`))));
  });
}

const dir = mkdtempSync(join(tmpdir(), 'engines-'));
try {
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }');
  await build({ configFile: false, publicDir: false, logLevel: 'warn', build: { ssr: 'scripts/squares.ts', outDir: dir, emptyOutDir: false, minify: false } });
  const file = join(dir, 'squares.js');
  const bun = process.env.BUN || bunIn(dir);
  const [chrome, safari] = await Promise.all([run('node', [file, ...cities]), run(bun, [file, ...cities])]);
  // Without this, two empty lists would be equal as well.
  if (chrome.length !== cities.length * 576 || safari.length !== chrome.length) throw new Error(`${chrome.length} and ${safari.length} squares instead of ${cities.length * 576}`);
  const odd = chrome.flatMap((line, k) => (line === safari[k] ? [] : [`${line}\n  but ${safari[k]}`]));
  console.log(odd.length > 0 ? odd.join('\n') : 'All squares are the same.');
  console.log(`${odd.length} of ${chrome.length} squares differ in ${cities.length} cities`);
  if (odd.length > 0) process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true });
}
