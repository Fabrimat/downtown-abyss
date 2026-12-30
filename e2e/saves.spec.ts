/**
 * Progress on several devices. They need a build with an address, as in online.spec.ts, and the
 * service is played by the test. SHOTS=1 also takes pictures to shots/saves-*.png.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { WORDS } from '../src/online/words';
import { t } from './words';

const BASE = process.env['ONLINE_ADDRESS'] ?? '';
const shots = process.env['SHOTS'] !== undefined;
const PATIENT = { timeout: 60_000 };
const { en } = WORDS;
interface Kept {
  save: { totals: { runs: number }; open: { id: string } | null; modes: { hungry: { records: { score: number }[] } } };
  run: { id: string } | null;
}
declare const window: { abyss: { mode: string; game: { score: number } } };

test.skip(BASE === '', 'needs a build with ONLINE_ADDRESS');
test.setTimeout(400_000);

interface State {
  there: boolean;
  /** Requests of this kind wait. */
  held?: string;
  revision: number;
  save: { format: number; progress: { totals: { runs: number } }; run: { open: { id: string } } | null } | null;
}

/** An invented service with one account, for every device that is given to it. */
async function service(...devices: BrowserContext[]): Promise<State> {
  const state: State = { there: true, revision: 0, save: null };
  for (const d of devices)
    await d.route(`${BASE}/**`, async (route) => {
      const r = route.request();
      const { pathname, searchParams } = new URL(r.url());
      if (!state.there) return route.abort();
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PATCH, PUT' };
      const say = (json: unknown, status = 200): Promise<void> => route.fulfill({ status, headers, json });
      while (state.held === r.method()) await new Promise((go) => setTimeout(go, 50));
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (pathname === '/v1/meta') return say({ api: 1, signIn: ['google'], playClientId: 'fake', keys: [] });
      if (r.headers()['authorization'] !== 'Bearer token') return say({ error: { code: 'signed_out' } }, 401);
      if (pathname === '/v1/me') return say({ id: 'p1', createdAt: '2026-12-29T10:00:00.000Z', identities: [] });
      if (pathname !== '/v1/me/save') return route.fulfill({ status: 204, headers });
      if (r.method() === 'GET') return say({ revision: state.revision, save: Number(searchParams.get('known')) === state.revision ? null : state.save, left: [], joined: [] });
      const { revision, format, progress, run } = r.postDataJSON() as { revision: number } & NonNullable<State['save']>;
      if (revision !== state.revision) return say({ error: { code: 'save_changed' } }, 409);
      Object.assign(state, { revision: revision + 1, save: { format, progress, run } });
      return say({ revision: state.revision });
    });
  return state;
}

/** Opens the game on a device that has played so many runs, with or without the account. */
async function open(page: Page, runs: number, signedIn = true): Promise<void> {
  const save = { version: 1, taught: runs > 0, totals: { runs, time: runs * 300, meals: runs * 30 }, settings: { motion: 'reduced' } };
  await page.addInitScript(
    ([save, session]) => {
      localStorage['downtown-abyss'] ??= save;
      if (session) localStorage['downtown-abyss session'] ??= session;
    },
    [JSON.stringify(save), signedIn ? JSON.stringify({ session: 'token', since: '2026-12-29', test: true, id: 'p1' }) : ''] as const,
  );
  await page.goto('./?debug&nosw&fixed=low&lang=en');
  await expect(page.locator('.title .primary')).toBeVisible(PATIENT);
}

const press = (page: Page, name: string | RegExp): Promise<void> => page.locator('.screen').getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).click();
const progress = (page: Page) => page.locator('.account-page .progress');
const kept = (page: Page): Promise<Kept> =>
  page.evaluate(() => ({ save: JSON.parse(localStorage['downtown-abyss'] as string) as Kept['save'], run: JSON.parse((localStorage['downtown-abyss run'] as string | undefined) ?? 'null') as Kept['run'] }));
const runs = async (page: Page): Promise<number> => (await kept(page)).save.totals.runs;

/** Begins a run or goes on with one, reaches so many points and goes away. */
async function play(page: Page, score: number): Promise<void> {
  await page.locator('.title .primary').click();
  await expect.poll(() => page.evaluate(() => window.abyss.mode), PATIENT).toBe('play');
  await page.evaluate((n) => (window.abyss.game.score = n), score);
  await page.keyboard.press('Escape');
  await expect(page.locator('.screen').getByRole('button', { name: t('pause.end') })).toBeVisible(PATIENT);
}

test('a run that was left on one device goes on on the other, and counts on both', async ({ page, browser }) => {
  const other = await browser.newContext();
  const state = await service(page.context(), other);
  await open(page, 3);
  await expect.poll(() => state.save?.progress.totals.runs, PATIENT).toBe(3);
  await play(page, 500);
  await expect.poll(() => state.save?.run?.open.id, PATIENT).toBeTruthy();

  const second = await other.newPage();
  await open(second, 0);
  // It appears by itself, on the title that is already there.
  await expect(second.getByRole('button', { name: t('title.go_on') })).toBeVisible(PATIENT);
  expect(await runs(second)).toBe(3);
  expect((await kept(second)).run!.id).toBe(state.save!.run!.open.id);
  await play(second, 900);
  await press(second, t('pause.end'));
  await expect(second.locator('.report')).toBeVisible(PATIENT);
  await expect.poll(() => [state.save!.progress.totals.runs, state.save!.run], PATIENT).toEqual([4, null]);

  // Two cities at once are too much for a slow machine.
  await other.close();
  await page.reload();
  await expect(page.locator('.title .primary')).toBeVisible(PATIENT);
  await expect
    .poll(async () => {
      const { save, run } = await kept(page);
      return [save.totals.runs, run];
    }, PATIENT)
    .toEqual([4, null]);
  await expect(page.getByRole('button', { name: t('title.start') })).toBeVisible();
});

test('whoever has played here before is asked once, and has it back after signing out', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const other = await browser.newContext();
  const state = await service(page.context(), other);
  const first = await other.newPage();
  await open(first, 5);
  await expect.poll(() => state.revision, PATIENT).toBe(1);
  await other.close();

  await open(page, 2);
  await expect(page.locator('.account small')).toHaveText(en.progress_question, PATIENT);
  expect([await runs(page), state.revision]).toEqual([2, 1]);
  await page.locator('.account').click();
  await expect(progress(page)).toContainText(en.progress_both_note);
  if (shots) await page.screenshot({ path: 'shots/saves-both.png' });
  expect((await new AxeBuilder({ page }).include('.screen').analyze()).violations.map((v) => v.id)).toEqual([]);
  await progress(page).getByRole('button', { name: en.progress_theirs }).focus();
  await page.keyboard.press('Enter');
  await expect(progress(page)).toContainText(en.progress_same, PATIENT);
  expect(await runs(page)).toBe(5);
  await press(page, en.sign_out);
  await expect(page.locator('.account-page').getByText(en.signed_out)).toBeVisible(PATIENT);
  await expect(progress(page)).toHaveText('');
  expect(await runs(page)).toBe(2);
  expect(state.save!.progress.totals.runs).toBe(5);
});

test('a window on the title takes nothing over while somebody plays in another one', async ({ page, context }) => {
  const state = await service(context);
  await open(page, 1);
  await expect.poll(() => state.revision, PATIENT).toBe(1);
  await play(page, 500);
  await expect.poll(() => state.save?.run, PATIENT).toBeTruthy();
  const before = await kept(page);
  // Another device has played meanwhile.
  state.save!.progress.totals.runs = 7;
  state.revision = 99;
  const title = await context.newPage();
  await title.goto('./?debug&nosw&fixed=low&lang=en');
  await expect(title.locator('.title .primary')).toBeVisible(PATIENT);
  await title.locator('.account').click();
  await expect(progress(title)).toContainText(en.progress_later, PATIENT);
  expect(await kept(title)).toEqual(before);
  expect(await page.evaluate(() => window.abyss.mode)).toBe('paused');
  await title.close();
  // Back on the title it comes by itself.
  await press(page, t('pause.end'));
  await expect(page.locator('.report')).toBeVisible(PATIENT);
  await press(page, t('over.quit'));
  await expect.poll(async () => (await runs(page)) >= 8, PATIENT).toBe(true);
});

test('of two runs one is chosen, and without the service nothing changes', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const other = await browser.newContext();
  const state = await service(page.context(), other);
  await open(page, 1);
  await expect.poll(() => state.revision, PATIENT).toBe(1);
  // Both know the account. Then one of them has no connection for a while.
  const second = await other.newPage();
  await open(second, 0);
  await expect.poll(() => runs(second), PATIENT).toBe(1);
  await play(second, 700);
  await expect.poll(() => state.save?.run, PATIENT).toBeTruthy();
  await other.close();

  state.there = false;
  await play(page, 300);
  const { run } = await kept(page);
  await page.reload();
  await expect(page.getByRole('button', { name: t('title.go_on') })).toBeVisible(PATIENT);
  await page.locator('.account').click();
  await expect(progress(page)).toContainText(en.progress_away, PATIENT);
  expect((await kept(page)).run!.id).toBe(run!.id);
  state.there = true;
  await page.reload();
  await expect(page.locator('.account small')).toHaveText(en.progress_question, PATIENT);
  await page.locator('.account').click();
  await expect(progress(page)).toContainText(en.progress_runs_note);
  if (shots) await page.screenshot({ path: 'shots/saves-runs.png' });
  await progress(page).getByRole('button', { name: /^The other one/ }).click();
  await expect(progress(page)).toContainText(en.progress_same, PATIENT);
  expect((await kept(page)).run!.id).toBe(state.save!.run!.open.id);
  expect((await kept(page)).run!.id).not.toBe(run!.id);
  expect(await runs(page)).toBe(2);
});

test('deleting all progress is said to be about the account too, and is', async ({ page, context }) => {
  const state = await service(context);
  await open(page, 3);
  await expect.poll(() => state.save?.progress.totals.runs, PATIENT).toBe(3);
  await press(page, t('page.settings'));
  await press(page, t('settings.progress_open'));
  await expect(page.locator('.screen').getByText(en.progress_where)).toBeVisible();
  await press(page, t('progress.wipe'));
  await expect(page.locator('.question').getByText(en.progress_all)).toBeVisible();
  await press(page, t('progress.wipe_do'));
  await expect.poll(() => state.save!.progress.totals.runs, PATIENT).toBe(0);
  expect(await runs(page)).toBe(0);
});

test('deleting does nothing to an account that the question did not name', async ({ page, browser }) => {
  const other = await browser.newContext();
  const state = await service(page.context(), other);
  const first = await other.newPage();
  await open(first, 5);
  await expect.poll(() => state.revision, PATIENT).toBe(1);
  await other.close();

  await open(page, 2);
  await expect(page.locator('.account small')).toHaveText(en.progress_question, PATIENT);
  await page.locator('.account').click();
  // The answer waits for the service, first before anything is agreed and then after it.
  state.held = 'GET';
  await progress(page).getByRole('button', { name: en.progress_together }).click();
  await press(page, t('page.back'));
  await press(page, t('page.settings'));
  await press(page, t('settings.progress_open'));
  await press(page, t('progress.wipe'));
  await expect(page.locator('.question')).toBeVisible();
  await expect(page.locator('.question').getByText(en.progress_all)).toHaveCount(0);
  state.held = 'PUT';
  await expect.poll(() => page.evaluate(() => 'downtown-abyss sync' in localStorage), PATIENT).toBe(true);
  await press(page, t('progress.wipe_do'));
  delete state.held;
  await expect.poll(() => state.save!.progress.totals.runs, PATIENT).toBe(7);
  // It comes back from the account.
  await expect.poll(() => runs(page), PATIENT).toBe(7);
  expect(state.save!.progress.totals.runs).toBe(7);
});
