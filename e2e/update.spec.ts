/**
 * New versions have to reach players by themselves. Real builds are served one after the
 * other from one address, by a host that says nothing about caching.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/** The game lives in a folder of its host, not at the top. Everything outside is missing. */
const BASE = '/downtown-abyss/';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

let work = '';
let server: Server;
let home = '';
/** What the host does with a request, instead of just answering it. */
let trouble: (path: string) => 'fail' | 'cut' | 'page' | number | string | undefined = () => undefined;
let current = '';

const folder = (name: string): string => join(work, name);
const serve = (name: string): void => void (current = folder(name));
const buildOf = (name: string): string => /name="build" content="(\w+)"/.exec(readFileSync(join(folder(name), 'index.html'), 'utf8'))?.[1] ?? '';
const vite = resolve('node_modules/vite/bin/vite.js');

// One after the other: they share the host.
test.describe.configure({ mode: 'default' });
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  work = mkdtempSync(join(tmpdir(), 'abyss-'));
  for (const name of ['alpha', 'beta']) execFileSync(process.execPath, [vite, 'build', '--outDir', folder(name), '--emptyOutDir'], { env: { ...process.env, BUILD_LABEL: name }, stdio: 'ignore' });
  server = createServer((req, res) => {
    const full = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
    if (!full.startsWith(BASE)) return void res.writeHead(404).end();
    const path = full.slice(BASE.length - 1);
    const answer = async (): Promise<void> => {
      let from = current;
      const t = trouble(path);
      if (typeof t === 'number') await new Promise((r) => setTimeout(r, t));
      else if (t === 'fail') return void res.writeHead(500).end();
      else if (t && t !== 'cut' && t !== 'page') from = folder(t);
      const file = join(from, path === '/' || t === 'page' ? 'index.html' : path);
      if (!existsSync(file)) return void res.writeHead(404).end();
      const body = readFileSync(file);
      // An old date and nothing else: browsers may keep such files for days.
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain', 'content-length': body.length, 'last-modified': 'Mon, 01 Jan 2024 00:00:00 GMT' });
      if (t !== 'cut') return void res.end(body);
      res.write(body.subarray(0, body.length >> 1));
      setTimeout(() => res.destroy(), 50);
    };
    void answer();
  });
  await new Promise<void>((r) => server.listen(0, 'localhost', r));
  home = `http://localhost:${(server.address() as AddressInfo).port}${BASE}`;
});

test.afterAll(() => {
  server?.closeAllConnections();
  server?.close();
  if (work) rmSync(work, { recursive: true, force: true });
});

test.beforeEach(() => {
  trouble = () => undefined;
});

/** Opens a version for the first time and waits until it works without the host. */
async function install(page: Page, name: string): Promise<{ loads: number }> {
  serve(name);
  const seen = { loads: 0 };
  page.on('load', () => seen.loads++);
  // Somebody who has played before.
  await page.addInitScript(() => {
    if (localStorage.getItem('downtown-abyss')) return;
    localStorage.setItem('downtown-abyss', JSON.stringify({ taught: true, settings: { sound: 0.3, quality: 'low' }, records: [{ score: 4321, time: 60, radius: 2, city: 'Gravelton' }] }));
  });
  await page.goto(home);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  seen.loads = 0;
  return seen;
}

/** A page can be gone in the middle of a question while it reloads. */
const running = (page: Page): Promise<string> => page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content ?? '').catch(() => 'loading');
const becomes = (page: Page, name: string): Promise<void> => expect.poll(() => running(page), { timeout: 40_000 }).toBe(buildOf(name));
const saved = (page: Page): Promise<{ records: { score: number }[]; settings: { sound: number } }> => page.evaluate(() => JSON.parse(localStorage.getItem('downtown-abyss')!) as never);
const caches_ = (page: Page): Promise<number> => page.evaluate(async () => (await caches.keys()).length);
const quiet = (page: Page): Promise<void> => page.waitForTimeout(1500);

async function background(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

/** Far enough from the last look for the page to look again. */
async function resume(page: Page): Promise<void> {
  await background(page, true);
  await page.waitForTimeout(5200);
  await background(page, false);
}

async function play(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open up' }).tap();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
}

async function version(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByRole('button', { name: 'Check for updates' })).toBeVisible();
}

test('a new version starts by itself on the title screen, once, with everything saved', async ({ page }) => {
  const seen = await install(page, 'alpha');
  serve('beta');
  await page.goto(home);
  await becomes(page, 'beta');
  await quiet(page);
  // The page that was asked for, and one reload.
  expect(seen.loads).toBeLessThanOrEqual(2);
  expect(await caches_(page)).toBe(1);
  expect(await saved(page)).toMatchObject({ records: [{ score: 4321 }], settings: { sound: 0.3 } });
  await version(page);
  await expect(page.getByText('This is beta')).toBeVisible();
  await page.getByRole('button', { name: 'Check for updates' }).tap();
  await expect(page.getByText('Up to date. This is beta')).toBeVisible();
});

test('an open game that comes back to the front switches on the title screen', async ({ page }) => {
  const seen = await install(page, 'alpha');
  serve('beta');
  await resume(page);
  await becomes(page, 'beta');
  await quiet(page);
  expect(seen.loads).toBe(1);
});

test('the button in the settings finds it too', async ({ page }) => {
  const seen = await install(page, 'alpha');
  serve('beta');
  await version(page);
  await page.getByRole('button', { name: 'Check for updates' }).tap();
  await becomes(page, 'beta');
  await quiet(page);
  expect(seen.loads).toBe(1);
});

test('a run is never interrupted: the switch comes after it', async ({ page }) => {
  const seen = await install(page, 'alpha');
  await page.reload();
  seen.loads = 0;
  await play(page);
  serve('beta');
  await resume(page);
  // Coming back finds the run paused, as always.
  await page.getByRole('button', { name: 'Keep eating' }).tap();
  await expect(page.getByRole('button', { name: /New version/ })).toBeVisible({ timeout: 40_000 });
  await quiet(page);
  expect(seen.loads).toBe(0);
  expect(await running(page)).toBe(buildOf('alpha'));
  await page.getByRole('button', { name: 'Pause' }).tap();
  await expect(page.getByRole('button', { name: 'Switch to the new version' })).toBeVisible();
  await page.getByRole('button', { name: 'End this run' }).tap();
  const title = page.getByRole('button', { name: 'Title screen' });
  if (await title.isVisible()) await title.tap();
  await becomes(page, 'beta');
  await quiet(page);
  expect(seen.loads).toBe(1);
  expect((await saved(page)).records.map((r) => r.score)).toContain(4321);
});

test('a tap switches during a run, and the score so far is filed', async ({ page }) => {
  const seen = await install(page, 'alpha');
  await page.goto(`${home}?debug&seed=7&fixed`);
  seen.loads = 0;
  await play(page);
  await page.evaluate(() => ((window as never as { abyss: { game: { score: number } } }).abyss.game.score = 9999));
  serve('beta');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 5200)));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByRole('button', { name: /New version/ }).tap({ timeout: 40_000 });
  await becomes(page, 'beta');
  await quiet(page);
  expect(seen.loads).toBe(1);
  const scores = (await saved(page)).records.map((r) => r.score);
  expect(scores[0]).toBeGreaterThanOrEqual(9999);
  expect(scores).toContain(4321);
});

test('without a connection everything goes on, and says so', async ({ page, context }) => {
  await install(page, 'alpha');
  serve('beta');
  await context.setOffline(true);
  await page.reload();
  await version(page);
  await page.getByRole('button', { name: 'Check for updates' }).tap();
  await expect(page.getByText(/Could not reach the host/)).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).tap();
  await play(page);
  expect(await running(page)).toBe(buildOf('alpha'));
  await page.reload();
  await context.setOffline(false);
  await becomes(page, 'beta');
});

for (const [what, how] of [
  ['an error', 'fail'],
  ['half a file', 'cut'],
  // Hosts for single page apps do that when a file is not there yet.
  ['a page instead of a file', 'page'],
] as const) {
  test(`a download that ends in ${what} changes nothing until it works`, async ({ page }) => {
    const seen = await install(page, 'alpha');
    serve('beta');
    trouble = (p) => (p.endsWith('.js') && p.includes('assets') ? how : undefined);
    await page.reload();
    await quiet(page);
    await quiet(page);
    expect(await running(page)).toBe(buildOf('alpha'));
    expect(seen.loads).toBe(1);
    expect(await caches_(page)).toBe(1);
    await play(page);
    trouble = () => undefined;
    await page.goto(home);
    await becomes(page, 'beta');
  });
}

test('half an upload is not mixed with old files', async ({ page }) => {
  await install(page, 'alpha');
  serve('beta');
  trouble = (p) => (p === '/' ? 'alpha' : undefined);
  await page.reload();
  await quiet(page);
  await quiet(page);
  expect(await running(page)).toBe(buildOf('alpha'));
  await play(page);
  trouble = () => undefined;
  await page.goto(home);
  await becomes(page, 'beta');
});

test('a host that keeps handing out an old page causes one reload, not a loop', async ({ browser }) => {
  // No worker here, as on a plain HTTP address.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  serve('alpha');
  let loads = 0;
  page.on('load', () => loads++);
  trouble = (p) => (p === '/version.json' ? 'beta' : undefined);
  await page.goto(home);
  await page.waitForTimeout(4000);
  expect(loads).toBeLessThanOrEqual(2);
  expect(await running(page)).toBe(buildOf('alpha'));
  serve('beta');
  // Some time later.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(home);
  await becomes(page, 'beta');
  await context.close();
});
