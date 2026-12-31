/**
 * Names, pictures and leaderboards. They need a build with an address, as in online.spec.ts, and the
 * service is played by the test. SHOTS=1 also takes pictures to shots/boards-*.png.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { WORDS } from '../src/online/words';
import { WORLD } from '../src/save';
import { t } from './words';

const BASE = process.env['ONLINE_ADDRESS'] ?? '';
const shots = process.env['SHOTS'] !== undefined;
const PATIENT = { timeout: 60_000 };
const { en } = WORDS;
const SAVE = { version: 1, taught: true, totals: { runs: 3, time: 900, meals: 90, bestRadius: 5, bestDay: 2 } };
declare const window: { abyss: { mode: string; game: { seed: number; season: string; mode: string; score: number; time: number } } };

test.skip(BASE === '', 'needs a build with ONLINE_ADDRESS');

/** An invented service with a few players. What it was told stands in `state`. */
async function service(page: Page) {
  const state = { there: true, name: 'Quiet Pigeon', avatar: 'avatar-pigeon', used: false, results: [] as Record<string, unknown>[], reported: [] as string[] };
  const place = (rank: number, id: string, name: string, avatar: string) => ({ rank, profile: { id, name, avatar }, score: 1_234_567 - rank * 1000, time: 754.2, world: WORLD });
  await page.route(`${BASE}/**`, async (route) => {
    const r = route.request();
    const { pathname } = new URL(r.url());
    if (!state.there) return route.abort();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PATCH' };
    const say = (json: unknown, status = 200): Promise<void> => route.fulfill({ status, headers, json });
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const signedIn = r.headers()['authorization'] === 'Bearer token';
    const me = () => ({ id: 'p1', name: state.name, avatar: state.avatar, waitingName: null, createdAt: '2026-12-29T10:00:00.000Z', identities: [] });
    if (pathname === '/v1/meta') return say({ api: 1, signIn: ['google'], playClientId: 'fake', worlds: [WORLD], keys: [] });
    if (pathname.startsWith('/v1/boards/')) {
      const mine = signedIn ? place(3, 'p1', state.name, state.avatar) : null;
      if (pathname.endsWith('/yesterday')) return say({ entries: [], me: null });
      return say({ entries: [place(1, 'p2', 'WWWWWWWWWWWWWWWW', 'avatar-new'), place(2, 'p3', 'Ben', 'avatar-cat'), ...(mine ? [mine] : [])], me: mine });
    }
    if (!signedIn) return say({ error: { code: 'signed_out' } }, 401);
    if (pathname === '/v1/me/names') return say({ names: ['Busy Lamp', 'Municipal Duck', 'Late Tram', 'Round Kiosk', 'Polite Hydrant'] });
    if (pathname === '/v1/me' && r.method() === 'PATCH') {
      const change = r.postDataJSON() as { name?: string; avatar?: string };
      if (change.name === 'Bad') return say({ error: { code: 'bad_name', reason: 'refused' } }, 422);
      Object.assign(state, change);
    }
    if (pathname === '/v1/me') return say(me());
    // Progress on other devices is in saves.spec.ts.
    if (pathname === '/v1/me/save') return say({ error: { code: 'not_found' } }, 404);
    if (pathname === '/v1/runs/tickets') return say({ ticket: 't1', board: 'day', mode: 'hungry', world: WORLD, seed: 7, season: 'autumn', submitBy: '2099-01-01T00:00:00.000Z', used: state.used });
    if (pathname === '/v1/runs') {
      state.results.push(r.postDataJSON() as Record<string, unknown>);
      state.used = true;
      return say({ state: 'accepted', ranks: { day: 3 } });
    }
    state.reported.push(pathname);
    return route.fulfill({ status: 204, headers });
  });
  return state;
}

async function open(page: Page, settings: object = {}, lang = 'en', signedIn = true): Promise<void> {
  await page.addInitScript(
    ([save, session]) => {
      localStorage['downtown-abyss'] ??= save;
      if (session) localStorage['downtown-abyss session'] ??= session;
    },
    [JSON.stringify({ ...SAVE, settings: { motion: 'reduced', ...settings } }), signedIn ? JSON.stringify({ session: 'token', since: '2026-12-29', test: true, id: 'p1' }) : ''] as const,
  );
  await page.goto(`./?debug&nosw&fixed=low&lang=${lang}`);
  await expect(page.locator('.title .primary')).toBeVisible(PATIENT);
}
const status = (page: Page) => page.locator('.account-page [role=status]').first();
const press = (page: Page, name: string): Promise<void> => page.locator('.screen').getByRole('button', { name, exact: true }).click();
const mode = (page: Page): Promise<string> => page.evaluate(() => window.abyss.mode);

test('a name and a picture are chosen, and a bad name is refused', async ({ page }) => {
  const state = await service(page);
  await open(page);
  await page.locator('.account').click();
  await press(page, `${en.profile_open}: ${en.profile}`);
  const field = page.getByLabel(en.name_new);
  await field.fill('Bad');
  await press(page, en.save);
  await expect(status(page)).toHaveText(en.name_refused);
  await expect(field).toHaveValue('Bad');
  await press(page, 'Municipal Duck');
  await expect(field).toHaveValue('Municipal Duck');
  await field.press('Enter');
  await expect(status(page)).toHaveText(en.saved);
  await expect(page.locator('.who b')).toHaveText('Municipal Duck');
  await page.locator('.choice label:has(input[value="avatar-duck"])').click();
  await expect.poll(() => state.avatar).toBe('avatar-duck');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ways')).toContainText('Municipal Duck');
});

test('a name on a board is reported', async ({ page }) => {
  const state = await service(page);
  await open(page);
  await page.locator('.account').click();
  await press(page, `${en.boards_open}: ${en.boards}`);
  await expect(page.locator('.board li')).toHaveCount(3);
  await expect(page.locator('.board .own')).toContainText(en.you);
  await expect(page.locator('.board .btn')).toHaveCount(2);
  await press(page, en.report.replace('{name}', 'Ben'));
  await expect(page.locator('.screen')).toContainText('Ben');
  expect(state.reported).toEqual([]);
  await press(page, en.report_do);
  await expect(status(page)).toHaveText(en.reported);
  expect(state.reported).toEqual(['/v1/profiles/p3/report']);
  await page.getByRole('tab', { name: en.board_yesterday }).click();
  await expect(page.locator('.board-page')).toHaveText(en.nobody);
});

test('whoever is not signed in sees the boards, and can neither play for them nor report', async ({ page }) => {
  await service(page);
  await open(page, {}, 'en', false);
  await page.locator('.account').click();
  await press(page, `${en.boards_open}: ${en.boards}`);
  await expect(page.locator('.board li')).toHaveCount(2);
  await expect(page.locator('.board .btn')).toHaveCount(0);
  await expect(page.getByText(en.sign_in_to_play)).toBeVisible();
});

test('the city of the day is played once, also with a break, and an ordinary run is never sent', async ({ page }) => {
  test.setTimeout(300_000);
  const state = await service(page);
  await open(page);
  const end = async (): Promise<void> => {
    await page.keyboard.press('Escape');
    await press(page, t('pause.end'));
  };
  await page.locator('.title .primary').click();
  await expect.poll(() => mode(page), PATIENT).toBe('play');
  await page.evaluate(() => (window.abyss.game.score = 400));
  await end();
  await expect(page.locator('.report')).toBeVisible(PATIENT);
  await expect(page.locator('.sent')).toHaveCount(0);
  await press(page, t('over.quit'));

  await page.locator('.account').click();
  await press(page, `${en.boards_open}: ${en.boards}`);
  await press(page, `${en.play}: ${en.day_city}`);
  await expect(page.locator('.screen')).toContainText(en.day_rules);
  await press(page, en.begin);
  await expect.poll(() => mode(page), PATIENT).toBe('play');
  expect(await page.evaluate(() => ((window.abyss.game.score = 500), [window.abyss.game.season, window.abyss.game.mode]))).toEqual(['autumn', 'hungry']);
  // The page closes in the middle of the run, and is opened again.
  await page.reload();
  await expect(page.locator('.title .primary')).toBeVisible(PATIENT);
  await page.waitForTimeout(1500);
  expect(state.results).toEqual([]);
  // The city of today cannot be begun a second time, only gone on with.
  await page.locator('.account').click();
  await press(page, `${en.boards_open}: ${en.boards}`);
  await press(page, `${en.play}: ${en.day_city}`);
  await expect(status(page)).toHaveText(en.day_left);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.title .primary').click();
  await expect.poll(() => mode(page), PATIENT).toBe('play');
  // Away at the wrong moment.
  state.there = false;
  await end();
  await expect(page.locator('.sent')).toHaveText(en.sent_later, PATIENT);
  state.there = true;
  await page.reload();
  await expect.poll(() => state.results.length, PATIENT).toBe(1);
  expect(state.results[0]).toMatchObject({ ticket: 't1', world: WORLD });
  expect(state.results[0]!['score']).toBeGreaterThanOrEqual(500);
  await expect(page.locator('.title .primary')).toBeVisible(PATIENT);
  expect(await page.evaluate(() => localStorage['downtown-abyss ranked'] as unknown)).toBeUndefined();

  await page.locator('.account').click();
  await press(page, `${en.boards_open}: ${en.boards}`);
  await press(page, `${en.play}: ${en.day_city}`);
  await expect(status(page)).toHaveText(en.used);
});

test('the city of the day is the same under the name of a real city, and a visit there counts nowhere', async ({ page }) => {
  test.setTimeout(300_000);
  const state = await service(page);
  await open(page, { city: 'Gent' });
  const end = async (): Promise<void> => {
    await page.evaluate(() => (window.abyss.game.score = 500));
    await page.keyboard.press('Escape');
    await press(page, t('pause.end'));
    await expect(page.locator('.report')).toBeVisible(PATIENT);
  };
  const kept = (): Promise<unknown> => page.evaluate(() => (JSON.parse(localStorage['downtown-abyss'] as string) as { filed: unknown }).filed);
  await page.locator('.account').click();
  await press(page, `${en.boards_open}: ${en.boards}`);
  await press(page, `${en.play}: ${en.day_city}`);
  await press(page, en.begin);
  await expect.poll(() => mode(page), PATIENT).toBe('play');
  expect(await page.evaluate(() => window.abyss.game.seed)).toBe(7);
  await expect(page.locator('.source')).toBeHidden();
  await end();
  await expect.poll(() => state.results.length, PATIENT).toBe(1);
  await press(page, t('over.quit'));

  const before = await kept();
  await page.locator('.title .primary').click();
  await expect.poll(() => mode(page), PATIENT).toBe('play');
  // The city of the settings is Messina: its line is not to be seen during a run.
  await expect(page.locator('.source')).toContainText('OpenStreetMap');
  await expect(page.locator('.source')).toBeHidden();
  await end();
  await expect(page.locator('.sent')).toHaveCount(0);
  expect(await kept()).toEqual(before);
  expect(state.results).toHaveLength(1);
});

test('the report says the place', async ({ page }) => {
  await service(page);
  await open(page);
  await page.locator('.account').click();
  await press(page, `${en.boards_open}: ${en.boards}`);
  await press(page, `${en.play}: ${en.open_city}`);
  await press(page, en.begin);
  await expect.poll(() => mode(page), PATIENT).toBe('play');
  await page.evaluate(() => (window.abyss.game.score = 500));
  await page.keyboard.press('Escape');
  await press(page, t('pause.end'));
  await expect(page.locator('.sent')).toHaveText(en.sent_day.replace('{n}', '3'), PATIENT);
  if (shots) await page.screenshot({ path: 'shots/boards-result.png' });
});

for (const [width, height] of [[320, 568], [390, 844], [844, 390]] as const) {
  for (const lang of ['en', 'it'] as const) {
    test(`nothing is cut off on ${width}x${height} in ${lang}, and the rules of accessibility hold`, async ({ page }) => {
      test.setTimeout(300_000);
      const words = WORDS[lang];
      await page.setViewportSize({ width, height });
      await service(page);
      const found: string[] = [];
      const check = async (where: string): Promise<void> => {
        found.push(
          ...(await page.evaluate((where) => {
            const out: string[] = [];
            const range = document.createRange();
            const texts = document.createTreeWalker(document.querySelector('.screen.on')!, NodeFilter.SHOW_TEXT);
            while (texts.nextNode()) {
              const text = texts.currentNode.textContent!.trim();
              const e = texts.currentNode.parentElement!;
              if (!text || !e.checkVisibility() || getComputedStyle(e).clipPath !== 'none') continue;
              range.selectNodeContents(texts.currentNode);
              const r = range.getBoundingClientRect();
              // A name can be one long word, and may break.
              if (new Set([...range.getClientRects()].map((q) => Math.round(q.top))).size > 1 && !/[\s-]/.test(text) && !/^W+$/.test(text)) out.push(`${where}, broken: ${text}`);
              const b = e.closest('button, .tab, li, .line, .screen')!.getBoundingClientRect();
              if (r.left < Math.max(0, b.left) - 1 || r.right > Math.min(innerWidth, b.right) + 1) out.push(`${where}, cut: ${text}`);
            }
            for (const b of document.querySelectorAll<HTMLElement>('.screen.on :is(button, .choice label)')) if (b.checkVisibility() && Math.min(b.offsetHeight, b.offsetWidth) < 43.5) out.push(`${where}, too small: ${b.textContent}`);
            // A field and the button beside it are one line.
            for (const row of document.querySelectorAll('.screen.on .typed')) {
              const [f, b] = [row.querySelector('input')!.getBoundingClientRect(), row.querySelector('button')!.getBoundingClientRect()];
              if (Math.abs(f.top - b.top) > 0.5 || Math.abs(f.bottom - b.bottom) > 0.5) out.push(`${where}, crooked: ${f.top} to ${f.bottom} beside ${b.top} to ${b.bottom}`);
            }
            return out;
          }, where)),
        );
        const { violations } = await new AxeBuilder({ page }).include('.screen').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        found.push(...violations.map((v) => `${where}: ${v.id}, ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`));
        if (shots) await page.screenshot({ path: `shots/boards-${where.replace(' ', '-')}-${width}-${lang}.png`, fullPage: true });
      };
      for (const text of [1, 2]) {
        await page.addInitScript((s) => (localStorage['downtown-abyss'] = s), JSON.stringify({ ...SAVE, settings: { motion: 'reduced', text } }));
        await open(page, { text }, lang);
        await page.locator('.account').click();
        await expect(page.locator('.ways .line')).toHaveCount(2);
        await check(`account ${text}`);
        await press(page, `${words.profile_open}: ${words.profile}`);
        await expect(page.locator('.ideas .btn')).toHaveCount(5);
        await check(`name ${text}`);
        await page.keyboard.press('Escape');
        await press(page, `${words.boards_open}: ${words.boards}`);
        await expect(page.locator('.board li')).toHaveCount(3);
        await check(`list ${text}`);
        await press(page, `${words.play}: ${words.day_city}`);
        await expect(page.locator('.answers')).toBeVisible();
        await check(`rules ${text}`);
      }
      expect(found).toEqual([]);
    });
  }
}
