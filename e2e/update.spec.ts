/**
 * New versions have to reach players by themselves. Real builds are served one after the
 * other from one address, by a host that says nothing about caching. And whatever happens
 * on the way, the game has to go on without a connection.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { either, like, t } from './words';

/** The game lives in a folder of its host, not at the top. Everything outside is missing. */
const BASE = '/downtown-abyss/';
/** A folder below it with a copy of its own, which is always the second build. */
const FRIEND = '/friend/';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

let work = '';
let server: Server;
let home = '';
/** What the host does with a request, instead of just answering it. */
let trouble: (path: string) => 'fail' | 'cut' | 'page' | 'damaged' | number | string | undefined = () => undefined;
let current = '';
/** The host is gone. Browsers told to be offline still let their own requests for the worker through. */
let down = false;
/** Everything the host has been asked for. */
const asked: string[] = [];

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
    const asks = full.slice(BASE.length - 1);
    const below = asks.startsWith(FRIEND);
    const path = below ? asks.slice(FRIEND.length - 1) : asks;
    asked.push(asks);
    if (down) return void req.socket.destroy();
    const answer = async (): Promise<void> => {
      let from = below ? folder('beta') : current;
      const t = trouble(path);
      if (typeof t === 'number') await new Promise((r) => setTimeout(r, t));
      else if (t === 'fail') return void res.writeHead(500).end();
      else if (t && t !== 'cut' && t !== 'page' && t !== 'damaged') from = folder(t);
      const file = join(from, t === 'page' ? 'index.html' : path.endsWith('/') ? `${path}index.html` : path);
      if (!existsSync(file)) return void res.writeHead(404).end();
      const body = readFileSync(file);
      // The right length, and nonsense in the second half.
      if (t === 'damaged') body.fill(0, body.length >> 1);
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
  down = false;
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
const saved = (page: Page): Promise<{ modes: { hungry: { records: { score: number }[] } }; settings: { sound: number } }> => page.evaluate(() => JSON.parse(localStorage.getItem('downtown-abyss')!) as never);
const caches_ = (page: Page): Promise<number> => page.evaluate(async () => (await caches.keys()).length);
/** Loaded to the end, however slow the machine, and then long enough for a second reload to show. */
const quiet = async (page: Page): Promise<void> => {
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
};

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

/** Begins a run, or goes on with the one that was left. */
async function play(page: Page): Promise<void> {
  await page.getByRole('button', { name: either('title.start', 'title.go_on') }).tap();
  await expect(page.getByRole('button', { name: t('hud.pause') })).toBeVisible();
}

async function version(page: Page): Promise<void> {
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await expect(page.getByRole('button', { name: t('settings.check') })).toBeVisible();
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
  expect(await saved(page)).toMatchObject({ modes: { hungry: { records: [{ score: 4321 }] } }, settings: { sound: 0.3 } });
  await version(page);
  await expect(page.getByText(t('settings.version_is', { version: 'beta' }))).toBeVisible();
  await page.getByRole('button', { name: t('settings.check') }).tap();
  await expect(page.getByText(t('settings.check_current', { version: 'beta' }))).toBeVisible();
});

test('a second copy in a folder below opens as itself, and both go on without the host', async ({ page, context }) => {
  const seen = await install(page, 'alpha');
  await page.goto(`${home}friend/`);
  expect(await running(page)).toBe(buildOf('beta'));
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? ''), { timeout: 40_000 }).toBe(`${home}friend/sw.js`);
  await quiet(page);
  // The worker of the other copy has another version. That is no reason to load this page again.
  expect(seen.loads).toBe(1);
  down = true;
  await context.setOffline(true);
  for (const [path, name] of [['friend/', 'beta'], ['', 'alpha'], ['index.html', 'alpha']] as const) {
    await page.goto(`${home}${path}`);
    expect(await running(page), path).toBe(buildOf(name));
  }
  await page.goto(`${home}licences.txt`);
  await expect(page.locator('body')).toContainText('MIT');
  // What nobody has is missing, and not the game under another address.
  await expect(page.goto(`${home}nowhere/`)).rejects.toThrow();
  await context.setOffline(false);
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
  await page.getByRole('button', { name: t('settings.check') }).tap();
  await becomes(page, 'beta');
  await quiet(page);
  expect(seen.loads).toBe(1);
});

test('an old page with the new copy already in place says so and starts it', async ({ page }) => {
  const seen = await install(page, 'alpha');
  // A reload has just been tried and brought the old page again.
  await page.evaluate((b) => sessionStorage.setItem('downtown-abyss reload', `${b} ${Date.now()}`), buildOf('beta'));
  serve('beta');
  await version(page);
  const says = page.getByText(t('settings.check_held', { version: 'alpha' }));
  await page.getByRole('button', { name: t('settings.check') }).tap();
  await expect(says).toBeVisible({ timeout: 40_000 });
  // The same once the new worker has taken over, while the page is still the old one.
  await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    const over = new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
    r.waiting!.postMessage('switch');
    await over;
  });
  await page.getByRole('button', { name: t('page.back') }).tap();
  await version(page);
  await page.getByRole('button', { name: t('settings.check') }).tap();
  await expect(says).toBeVisible();
  expect(await running(page)).toBe(buildOf('alpha'));
  expect(seen.loads).toBe(0);
  await page.getByRole('button', { name: t('settings.check_start') }).tap();
  await becomes(page, 'beta');
  await quiet(page);
  expect(seen.loads).toBe(1);
});

test('a new version that does not arrive whole is not taken for a host that is gone', async ({ page }) => {
  await install(page, 'alpha');
  serve('beta');
  trouble = (p) => (p.endsWith('.js') && p.includes('assets') ? 'fail' : undefined);
  await version(page);
  await page.getByRole('button', { name: t('settings.check') }).tap();
  await expect(page.getByText(t('settings.check_broken', { version: 'alpha' }))).toBeVisible({ timeout: 40_000 });
});

test('a host that answers is never called out of reach, and this version is not taken for a new one', async ({ page }) => {
  serve('alpha');
  // The copy of this very version breaks off.
  trouble = (p) => (p.includes('music') ? 'fail' : undefined);
  await page.goto(`${home}?debug&seed=7&fixed=low`);
  await version(page);
  await expect(offlineLine(page)).toContainText(t('offline.failed_host'));
  const check = page.getByRole('button', { name: t('settings.check') });
  await check.tap();
  await expect(page.getByText(t('settings.check_current', { version: 'alpha' }))).toBeVisible({ timeout: 40_000 });
  // In the middle of an upload.
  trouble = (p) => (p === '/sw.js' || p === '/version.json' ? 'fail' : undefined);
  await check.tap();
  await expect(page.getByText(t('settings.check_mute', { version: 'alpha' }))).toBeVisible({ timeout: 40_000 });
  trouble = (p) => (p === '/version.json' ? 'page' : p === '/sw.js' ? 'fail' : undefined);
  await check.tap();
  await expect(page.getByText(t('settings.check_mute', { version: 'alpha' }))).toBeVisible({ timeout: 40_000 });
  down = true;
  await check.tap();
  await expect(page.getByText(like('settings.check_failed'))).toBeVisible({ timeout: 40_000 });
});

test('a run is never interrupted: the switch comes after it', async ({ page }) => {
  const seen = await install(page, 'alpha');
  await page.reload();
  seen.loads = 0;
  await play(page);
  serve('beta');
  await resume(page);
  // Coming back finds the run paused, as always.
  await page.getByRole('button', { name: t('pause.resume') }).tap();
  await expect(page.getByRole('button', { name: like('hud.fresh') })).toBeVisible({ timeout: 40_000 });
  await quiet(page);
  expect(seen.loads).toBe(0);
  expect(await running(page)).toBe(buildOf('alpha'));
  await page.getByRole('button', { name: t('hud.pause') }).tap();
  await expect(page.getByRole('button', { name: t('pause.update_do') })).toBeVisible();
  await page.getByRole('button', { name: t('pause.end') }).tap();
  const title = page.getByRole('button', { name: t('over.quit') });
  if (await title.isVisible()) await title.tap();
  await becomes(page, 'beta');
  await quiet(page);
  expect(seen.loads).toBe(1);
  expect((await saved(page)).modes.hungry.records.map((r) => r.score)).toContain(4321);
});

test('a tap switches during a run, and the run goes on afterwards', async ({ page }) => {
  const seen = await install(page, 'alpha');
  await page.goto(`${home}?debug&seed=7&fixed`);
  seen.loads = 0;
  await play(page);
  await page.evaluate(() => ((window as never as { abyss: { game: { score: number } } }).abyss.game.score = 9999));
  serve('beta');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 5200)));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByRole('button', { name: like('hud.fresh') }).tap({ timeout: 40_000 });
  await becomes(page, 'beta');
  await quiet(page);
  expect(seen.loads).toBe(1);
  expect((await saved(page)).modes.hungry.records.map((r) => r.score)).toEqual([4321]);
  await page.getByRole('button', { name: t('title.go_on') }).tap();
  await expect.poll(() => page.evaluate(() => (window as never as { abyss: { mode: string } }).abyss.mode)).toBe('play');
  expect(await page.evaluate(() => (window as never as { abyss: { game: { score: number } } }).abyss.game.score)).toBeGreaterThanOrEqual(9999);
});

test('without a connection everything goes on, and says so', async ({ page, context }) => {
  await install(page, 'alpha');
  serve('beta');
  await context.setOffline(true);
  await page.reload();
  await version(page);
  await page.getByRole('button', { name: t('settings.check') }).tap();
  await expect(page.getByText(like('settings.check_failed'))).toBeVisible();
  await page.getByRole('button', { name: t('page.back') }).tap();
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

interface Hook {
  mode: string;
  game: { time: number };
  sound: { ready: string[]; started: number };
  setLook(id: string): void;
  useAutoplayer(): void;
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
const read = <T>(page: Page, f: (a: Hook) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.abyss)`);
const offlineLine = (page: Page) => page.locator('.line', { hasText: t('offline.label') });

/** Opens the game without a connection, uses all of it for a while, and loads it again. */
async function withoutConnection(context: BrowserContext, name: string): Promise<void> {
  await context.setOffline(true);
  down = true;
  const before = asked.length;
  const failed: string[] = [];
  const outside: string[] = [];
  const errors: string[] = [];
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => failed.push(r.url()));
  page.on('response', (r) => {
    if (/^https?:/.test(r.url()) && !r.fromServiceWorker()) outside.push(r.url());
  });
  await page.goto(`${home}?debug&seed=7&fixed=low`);
  for (const again of [false, true]) {
    if (again) await page.reload();
    expect(await running(page)).toBe(buildOf(name));
    await play(page);
    await expect.poll(() => read(page, (a) => a.sound.ready.length), { timeout: 60_000 }).toBe(3);
    await read(page, (a) => a.useAutoplayer());
    const from = await read(page, (a) => ({ time: a.game.time, started: a.sound.started }));
    await read(page, (a) => a.advance(20, 1 / 30, false));
    await expect.poll(() => read(page, (a) => a.game.time), { timeout: 60_000 }).toBeGreaterThan(from.time + 21);
    await expect.poll(() => read(page, (a) => a.sound.started)).toBeGreaterThan(from.started);
    await page.getByRole('button', { name: t('hud.map') }).tap();
    await expect.poll(() => read(page, (a) => a.mode)).toBe('map');
    await page.keyboard.press('Escape');
    await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
    await page.getByRole('button', { name: t('hud.pause') }).tap();
    await page.getByRole('button', { name: t('page.settings') }).tap();
    await expect(offlineLine(page)).toContainText(t('offline.ready'));
    await expect(offlineLine(page)).not.toContainText(like('offline.silent'));
  }
  // The other languages are part of the copy.
  for (const [choice, lang] of [['it', 'it'], ['', 'en']] as const) {
    await page.locator(`.form .choice:has([value="it"]) label:has([value="${choice}"])`).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
  }
  expect(errors).toEqual([]);
  // The browser may look for a new version, and nothing else may even try.
  expect(failed.filter((u) => !u.endsWith('/sw.js'))).toEqual([]);
  expect(outside).toEqual([]);
  expect(asked.slice(before).filter((p) => p !== '/sw.js')).toEqual([]);
  await page.close();
  down = false;
  await context.setOffline(false);
}

/** Somebody with a history: records, a look that had to be earned, settings of their own. */
async function history(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (localStorage.getItem('downtown-abyss')) return;
    const swallowed = { vehicles: 80 };
    localStorage.setItem('downtown-abyss', JSON.stringify({ taught: true, look: 'basement', totals: { runs: 3, swallowed }, settings: { sound: 0.3, ambience: 0.15, quality: 'low' }, records: [{ score: 4321, time: 60, radius: 2, city: 'Gravelton' }] }));
  });
}
const HISTORY = { look: 'basement', settings: { sound: 0.3, ambience: 0.15 } };

test('after one visit everything works without a connection', async ({ page, context }) => {
  test.setTimeout(400_000);
  serve('alpha');
  await history(page);
  await page.goto(home);
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await expect(offlineLine(page)).toContainText(t('offline.ready'), { timeout: 40_000 });
  await expect(page.getByRole('button', { name: t('offline.retry') })).toBeHidden();
  const have = await page.evaluate(async () => {
    const [name] = await caches.keys();
    return (await (await caches.open(name!)).keys()).map((r) => new URL(r.url).pathname);
  });
  const built = readdirSync(folder('alpha'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(folder('alpha').length + 1).replaceAll('\\', '/'));
  // The developer tools are only fetched by those who open them, the pictures of the install window by the browser that shows it, and the maps of real cities by those who go there.
  const wanted = built.filter((f) => f !== 'sw.js' && f !== 'version.json' && !f.startsWith('assets/dev-') && !f.startsWith('store/') && !MAP.test(f)).map((f) => BASE + f.replace(/(^|\/)index\.html$/, '$1'));
  expect(have.sort()).toEqual(wanted.sort());
  await page.close();
  await withoutConnection(context, 'alpha');
  const after = await context.newPage();
  await after.goto(home);
  const now = await saved(after);
  expect(now).toMatchObject(HISTORY);
  // Nothing of what was there before has gone.
  expect(now.modes.hungry.records.map((r) => r.score)).toContain(4321);
  // Papers can be read offline too, and are not mistaken for the game.
  await context.setOffline(true);
  await after.goto(`${home}licences.txt`);
  await expect(after.getByText('three.js, https://threejs.org')).toBeVisible();
});

test('an update that was cut off leaves the old version to play offline', async ({ page, context }) => {
  test.setTimeout(400_000);
  await history(page);
  await install(page, 'alpha');
  serve('beta');
  trouble = (p) => (p.endsWith('.js') && p.includes('assets') ? 'cut' : undefined);
  await page.reload();
  await expect.poll(() => asked.filter((p) => p.includes('assets') && p.endsWith('.js')).length).toBeGreaterThan(1);
  await quiet(page);
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await expect(offlineLine(page)).toContainText(t('offline.ready'));
  await page.close();
  await withoutConnection(context, 'alpha');
  trouble = () => undefined;
  const after = await context.newPage();
  await after.goto(home);
  await becomes(after, 'beta');
  expect(await saved(after)).toMatchObject(HISTORY);
  expect(await caches_(after)).toBe(1);
});

/** The map of a real city. That of a large one comes in several files. */
const MAP = /assets\/(messina|gent)(_\d+|_around|_buses)?-[^/]*\.json$/;
const FILES = 8;

/** Writes the name of a city into the form of the title. */
async function name(page: Page, city: string): Promise<void> {
  await page.locator('.title .city').tap();
  await page.locator('#city-name').fill(city);
  await page.locator('#city-name').press('Enter');
  await expect(page.locator('.title .city small')).toHaveText(city.trim());
}

test('the map of a real city comes when it is opened, and is there without a connection from then on', async ({ page, context }) => {
  test.setTimeout(400_000);
  const from = asked.length;
  const maps = (): string[] => asked.slice(from).filter((p) => MAP.test(p));
  await history(page);
  await install(page, 'alpha');
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await expect(offlineLine(page)).toContainText(t('offline.ready'), { timeout: 40_000 });
  // A city that only sounds like one.
  await page.goto(`${home}?debug&fixed=low`);
  await name(page, 'Messina 2');
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  await expect(page.locator('.source')).toBeHidden();
  expect(maps()).toEqual([]);

  // Without a connection and never opened before: it says so, and the menu goes on.
  await page.goto(`${home}?debug&fixed=low`);
  down = true;
  await context.setOffline(true);
  await name(page, ' MESSINA ');
  await expect(page.locator('.title .city')).toContainText(t('title.city_real'));
  await page.getByRole('button', { name: t('title.start') }).tap();
  await page.getByRole('radio', { name: t('title.at_duomo') }).tap();
  await expect(page.getByText(t('title.map_lost'))).toBeVisible();
  await page.getByRole('button', { name: t('page.back') }).tap();
  await expect(page.locator('.title .city small')).toHaveText('MESSINA');
  await page.getByRole('button', { name: t('title.start') }).tap();
  await page.getByRole('radio', { name: t('title.at_duomo') }).tap();
  await expect(page.getByText(t('title.map_lost'))).toBeVisible();
  down = false;
  await context.setOffline(false);
  await page.getByRole('button', { name: t('offline.retry') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  // The line of the city is not to be seen during a run.
  await expect(page.locator('.source')).toContainText('OpenStreetMap');
  await expect(page.locator('.source')).toBeHidden();
  expect(maps().every((p) => p.includes('messina'))).toBe(true);
  const kept = (): Promise<string[]> => page.evaluate(async () => {
    const all = await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)));
    return all.flat().filter((u) => u.endsWith('.json'));
  });
  // Those that are far away follow during the run.
  await expect.poll(async () => (await kept()).length, { timeout: 60_000 }).toBe(FILES);

  // An update takes it along, and it opens without the host. Older versions had no timetable: it comes with the update.
  await page.evaluate(async () => {
    for (const k of await caches.keys()) {
      const cache = await caches.open(k);
      for (const r of await cache.keys()) if (r.url.includes('messina_buses')) await cache.delete(r);
    }
  });
  expect((await kept()).length).toBe(FILES - 1);
  serve('beta');
  await page.goto(`${home}?fixed=low`);
  await becomes(page, 'beta');
  expect((await kept()).length).toBe(FILES);
  down = true;
  await context.setOffline(true);
  await page.goto(`${home}?debug&fixed=low&place=messina`);
  await page.getByRole('button', { name: t('title.start') }).tap();
  await page.getByRole('radio', { name: t('title.at_cairoli') }).tap();
  await expect(page.locator('.source')).toContainText('OpenStreetMap');
  await expect(page.locator('.source')).toBeHidden();
  await page.goto(`${home}?debug&fixed=low&place=gent`);
  await expect(page.getByText(t('title.map_lost'))).toBeVisible();
  await page.getByRole('button', { name: t('page.back') }).tap();
  await expect(page.locator('.title .city')).toBeVisible();
  down = false;
  await context.setOffline(false);
});

test('an update only fetches what is new', async ({ page }) => {
  await install(page, 'alpha');
  serve('beta');
  const before = asked.length;
  await page.goto(home);
  await becomes(page, 'beta');
  const fetched = asked.slice(before);
  expect(fetched.some((p) => p.endsWith('.js') && p.includes('assets'))).toBe(true);
  expect(fetched.filter((p) => p.endsWith('.bin'))).toEqual([]);
  await version(page);
  await expect(offlineLine(page)).toContainText(t('offline.ready'));
});

test('a first download that fails says so, does not stop the game, and can be repeated', async ({ page }) => {
  serve('alpha');
  trouble = (p) => (p.includes('music') ? 'fail' : undefined);
  await page.goto(`${home}?debug&seed=7&fixed=low`);
  await version(page);
  await expect(offlineLine(page)).toContainText(t('offline.failed_host'));
  expect(await caches_(page)).toBe(0);
  await page.getByRole('button', { name: t('page.back') }).tap();
  await play(page);
  await expect.poll(() => read(page, (a) => [...a.sound.ready])).toEqual(['effects', 'places']);
  await page.getByRole('button', { name: t('hud.pause') }).tap();
  await version(page);
  await expect(offlineLine(page)).toContainText(like('offline.silent', { what: t('offline.music') }));
  trouble = () => undefined;
  await page.getByRole('button', { name: t('offline.retry') }).tap();
  await expect(offlineLine(page)).toContainText(t('offline.ready'), { timeout: 40_000 });
  await page.getByRole('button', { name: t('page.back') }).tap();
  await page.getByRole('button', { name: t('pause.resume') }).tap();
  await expect.poll(() => read(page, (a) => a.sound.ready.length), { timeout: 40_000 }).toBe(3);
});

test('a damaged file is never kept, and one that got damaged is fetched again', async ({ page }) => {
  serve('alpha');
  trouble = (p) => (p.includes('music') ? 'damaged' : undefined);
  await page.goto(home);
  await version(page);
  await expect(offlineLine(page)).toContainText(t('offline.failed_host'));
  expect(await caches_(page)).toBe(0);
  // Without a connection there is nothing to be sure about.
  down = true;
  await page.getByRole('button', { name: t('settings.check') }).tap();
  await expect(page.getByText(like('settings.check_failed'))).toBeVisible();
  down = false;
  trouble = () => undefined;
  await page.getByRole('button', { name: t('offline.retry') }).tap();
  await expect(offlineLine(page)).toContainText(t('offline.ready'), { timeout: 40_000 });
  const zeros = (): Promise<number> => page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]!);
    const r = (await cache.keys()).find((k) => k.url.includes('music'))!;
    return new Uint8Array(await (await cache.match(r))!.arrayBuffer()).slice(-1000).filter((b) => b === 0).length;
  });
  expect(await zeros()).toBeLessThan(900);
  await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]!);
    const r = (await cache.keys()).find((k) => k.url.includes('music'))!;
    await cache.put(r, new Response(new Uint8Array(5000)));
  });
  expect(await zeros()).toBe(1000);
  await page.reload();
  await expect.poll(zeros, { timeout: 40_000 }).toBeLessThan(900);
});

test('a copy that has lost a file is mended', async ({ page }) => {
  await install(page, 'alpha');
  const music = (): Promise<number> => page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]!);
    return (await cache.keys()).filter((r) => r.url.includes('music')).length;
  });
  await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]!);
    for (const r of await cache.keys()) if (r.url.includes('music')) await cache.delete(r);
  });
  expect(await music()).toBe(0);
  await page.reload();
  await expect.poll(music).toBe(1);
  await version(page);
  await expect(offlineLine(page)).toContainText(t('offline.ready'));
});

test('a host that keeps handing out an old page causes one reload, not a loop', async ({ browser }) => {
  // No worker here, as on a plain HTTP address.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  serve('alpha');
  let loads = 0;
  // A load that is cut short by the reload never ends, so its request counts.
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads++;
  });
  trouble = (p) => (p === '/version.json' ? 'beta' : undefined);
  const looks = (): number => asked.filter((p) => p === '/version.json').length;
  const before = looks();
  await page.goto(home, { waitUntil: 'commit' });
  // The second page has looked as well. If it wanted another reload, that would come now.
  await expect.poll(() => looks() - before, { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(4000);
  expect(loads).toBe(2);
  expect(await running(page)).toBe(buildOf('alpha'));
  serve('beta');
  // Some time later.
  // Without its mark the page may also reload by itself, so nothing here waits for one certain navigation.
  await page.evaluate(() => {
    sessionStorage.clear();
    location.reload();
  });
  await becomes(page, 'beta');
  await context.close();
});
