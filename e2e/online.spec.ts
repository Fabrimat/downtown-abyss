/**
 * The account. An ordinary build has none, and asks nobody but its own host. The other tests need a
 * build with an address: `ONLINE_ADDRESS=https://online.example npm run build`, and the same setting
 * for the tests. The service is played by the test. SHOTS=1 also takes pictures to shots/online-*.png.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Request } from '@playwright/test';
import { WORDS } from '../src/online/words';
import { t } from './words';

const BASE = process.env['ONLINE_ADDRESS'] ?? '';
const shots = process.env['SHOTS'] !== undefined;
const PATIENT = { timeout: 60_000 };
const TOKEN = 'token-that-nobody-may-see';
const { en } = WORDS;
declare const window: { abyss: { mode: string } };

const SAVE = { version: 1, taught: true, totals: { runs: 3, time: 900, meals: 90, bestRadius: 5, bestDay: 2 }, settings: { motion: 'reduced' } };

async function open(page: Page, query = 'debug&nosw&fixed=low&seed=7&lang=en', settings: object = {}): Promise<void> {
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { ...SAVE, settings: { ...SAVE.settings, ...settings } });
  await page.goto(`./?${query}`);
  await expect(page.locator('.title .primary')).toBeVisible(PATIENT);
}

/** Everything the page asks somebody else. */
function abroad(page: Page): Request[] {
  const all: Request[] = [];
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== 'localhost') all.push(r);
  });
  return all;
}

/** An invented service. `state` can be changed while it runs. */
async function service(page: Page) {
  const state = { there: true, test: true, known: true, refuses: false };
  await page.route(`${BASE}/**`, async (route) => {
    const r = route.request();
    const { pathname, searchParams } = new URL(r.url());
    if (!state.there) return route.abort();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (pathname === '/v1/auth/google') {
      const back = `${searchParams.get('return')}#${state.refuses ? 'signin-error=cancelled' : 'signin=c0de'}`;
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>Who are you?</title><a href="${back}">anna</a>` });
    }
    const me = { id: 'p1', createdAt: '2026-12-29T10:00:00.000Z', identities: [] };
    if (pathname === '/v1/meta') return route.fulfill({ headers, json: { api: 1, signIn: ['google', 'play'], playClientId: state.test ? 'fake' : '1', keys: [] } });
    if (pathname === '/v1/auth/finish') {
      state.known = true;
      return route.fulfill({ headers, json: { session: TOKEN, expiresAt: '2027-03-29T10:00:00.000Z', isNew: true, me, mergeToken: null } });
    }
    if (!state.known || r.headers()['authorization'] !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, headers, json: { error: { code: 'signed_out' } } });
    if (pathname === '/v1/me') return route.fulfill({ headers, json: me });
    // This one does not keep progress.
    if (pathname === '/v1/me/save') return route.fulfill({ headers, json: { revision: 0, save: null, left: [], joined: [] } });
    state.known = false;
    return route.fulfill({ status: 204, headers });
  });
  return state;
}

const status = (page: Page) => page.locator('.account-page [role=status]').first();
const press = (page: Page, name: string): Promise<void> => page.locator('.screen').getByRole('button', { name, exact: true }).click();

test('a build without an address has no account and asks nobody else', async ({ page }) => {
  test.skip(BASE !== '', 'this build has an address');
  const asked = abroad(page);
  await open(page);
  await expect(page.locator('.files .dossier')).toHaveCount(6);
  await expect(page.locator('.account')).toHaveCount(0);
  await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en#signin=c0de');
  await expect(page.locator('.title .primary')).toBeVisible(PATIENT);
  await page.waitForTimeout(1500);
  await expect(page.locator('.title')).toBeVisible();
  expect(asked.map((r) => r.url())).toEqual([]);
});

test.describe('with an address', () => {
  test.skip(BASE === '', 'needs a build with ONLINE_ADDRESS');

  test('signing in, coming back, signing out and deleting, by keyboard, with the offline copy', async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const said: string[] = [];
    page.on('console', (m) => said.push(m.text()));
    page.on('pageerror', (e) => said.push(e.message));
    const asked = abroad(page);
    await service(page);
    // Without `nosw`: the worker is there, as for every player.
    await open(page, 'debug&fixed=low&seed=7&lang=en');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    // Nobody has opened the page, so nobody has been asked.
    expect(asked).toEqual([]);
    await expect(page.locator('.account small')).toHaveText(en.out);
    await page.locator('.account').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.test-mark')).toContainText(en.test_note);
    await expect(status(page)).toHaveText('');
    if (shots) await page.screenshot({ path: 'shots/online-signed-out.png' });
    const go = page.getByRole('button', { name: en.sign_in_test });
    await go.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('link', { name: 'anna' }).click();
    // The way back has no settings for tests behind it, so this is the game in the language of the browser.
    await expect(status(page)).toHaveText(en.signed_in, PATIENT);
    expect(new URL(page.url()).hash).toBe('');
    await expect(page.locator('.account-page .line').first()).toContainText('Dec 29, 2026');
    if (shots) await page.screenshot({ path: 'shots/online-signed-in.png' });

    await page.keyboard.press('Escape');
    await expect(page.locator('.account small')).toHaveText(en.in);
    if (shots) await page.screenshot({ path: 'shots/online-title.png' });
    await page.reload();
    await expect(page.locator('.account small')).toHaveText(en.in, PATIENT);

    // Nothing of it in what the browser keeps for playing offline, nor in the save.
    const stored = await page.evaluate(async () => {
      const all: string[] = [];
      for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) all.push(r.url, await (await caches.match(r))!.text());
      return { copies: all.join('\n'), save: Object.entries(localStorage).filter(([k]) => k !== 'downtown-abyss session').join('\n') };
    });
    expect(stored.copies.length).toBeGreaterThan(1000);
    for (const text of [stored.copies, stored.save, said.join('\n'), asked.map((r) => r.url()).join('\n'), page.url()]) expect(text.includes(TOKEN)).toBe(false);
    expect(await context.cookies()).toEqual([]);

    await page.locator('.account').click();
    await expect(status(page)).toHaveText('');
    await page.getByRole('button', { name: en.sign_out, exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText(en.signed_out);
    // Whoever uses a keyboard is not sent back to the top.
    await expect(page.getByRole('button', { name: en.sign_in_test })).toBeFocused();

    await page.keyboard.press('Enter');
    await page.getByRole('link', { name: 'anna' }).click();
    await expect(status(page)).toHaveText(en.signed_in, PATIENT);
    await press(page, en.remove);
    await expect(page.locator('.paper')).toContainText(en.remove_what);
    if (shots) await page.screenshot({ path: 'shots/online-delete.png' });
    await press(page, t('progress.keep'));
    await expect(status(page)).toHaveText('');
    await press(page, en.remove);
    await press(page, en.remove_do);
    await expect(status(page)).toHaveText(en.gone);
    expect(await page.evaluate(() => localStorage['downtown-abyss session'] as unknown)).toBeUndefined();
    expect(said).toEqual([]);
  });

  test('a sign-in that is broken off, or that somebody else began, changes nothing', async ({ page }) => {
    const state = await service(page);
    state.refuses = true;
    state.test = false;
    await open(page);
    await page.locator('.account').click();
    await expect(page.getByRole('button', { name: en.sign_in, exact: true })).toBeVisible();
    await expect(page.locator('.test-mark')).toBeHidden();
    await press(page, en.sign_in);
    await page.getByRole('link', { name: 'anna' }).click();
    await expect(status(page)).toHaveText(en.cancelled, PATIENT);
    await page.goto('./?debug&nosw&fixed=low&lang=en#signin=foreign');
    await expect(status(page)).toHaveText(en.late, PATIENT);
  });

  test('when only the service is away the game goes on, and says so', async ({ page }) => {
    const state = await service(page);
    state.there = false;
    await page.addInitScript((s) => (localStorage['downtown-abyss session'] ??= s), JSON.stringify({ session: TOKEN, since: '2026-12-29', test: true }));
    await open(page);
    await page.locator('.account').click();
    await expect(status(page)).toHaveText(en.away);
    // Still signed in, and still marked.
    await expect(page.locator('.test-mark')).toBeVisible();
    if (shots) await page.screenshot({ path: 'shots/online-away.png' });
    await press(page, en.remove);
    await press(page, en.remove_do);
    await expect(status(page)).toHaveText(en.kept);
    await expect(page.getByRole('button', { name: en.sign_out, exact: true })).toBeVisible();
    await press(page, en.sign_out);
    await expect(status(page)).toHaveText(en.signed_out_here);
    await press(page, en.again);
    await expect(status(page)).toHaveText(en.away);
    state.there = true;
    await press(page, en.again);
    await expect(page.getByRole('button', { name: en.sign_in_test })).toBeVisible();
    state.there = false;
    await page.keyboard.press('Escape');
    await page.locator('.title .primary').click();
    await expect.poll(() => page.evaluate(() => window.abyss.mode), PATIENT).toBe('play');
  });

  test('two windows know the same, and another language does not lose what is going on', async ({ context }) => {
    const [page, other] = [await context.newPage(), await context.newPage()];
    await service(page);
    await service(other);
    await open(page);
    await page.locator('.account').click();
    await expect(page.getByRole('button', { name: en.sign_in_test })).toBeVisible();
    // The other window signs in and out.
    await other.goto('./version.json');
    await other.evaluate((s) => (localStorage['downtown-abyss session'] = s), JSON.stringify({ session: TOKEN, since: '2026-12-29', test: true }));
    await expect(page.getByRole('button', { name: en.sign_out, exact: true })).toBeVisible();
    // Slow enough to change the language in between.
    let answer = (): void => undefined;
    const held = new Promise<void>((go) => (answer = go));
    await page.route(`${BASE}/v1/me/delete`, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      await held;
      return route.fallback();
    });
    await press(page, en.remove);
    await press(page, en.remove_do);
    await expect(status(page)).toHaveText(en.asking);
    await page.evaluate(() => (window as unknown as { abyss: { ui?: { words(): void } } }).abyss.ui?.words());
    await expect(status(page)).toHaveText(en.asking);
    await expect(page.locator('.account-page .form button')).toHaveCount(0);
    answer();
    await expect(status(page)).toHaveText(en.gone);
  });

  test('a session that has ended is forgotten', async ({ page }) => {
    (await service(page)).known = false;
    await page.addInitScript((s) => (localStorage['downtown-abyss session'] ??= s), JSON.stringify({ session: TOKEN, since: '', test: true }));
    await open(page);
    await page.locator('.account').click();
    await expect(status(page)).toHaveText(en.over);
    await expect(page.getByRole('button', { name: en.sign_in_test })).toBeVisible();
  });

  for (const [width, height] of [[320, 568], [390, 844], [844, 390]] as const) {
    for (const lang of ['en', 'it'] as const) {
      test(`nothing is cut off on ${width}x${height} in ${lang}, and the rules of accessibility hold`, async ({ page }) => {
        const words = WORDS[lang];
        await page.setViewportSize({ width, height });
        const state = await service(page);
        const cut = (where: string): Promise<string[]> =>
          page.evaluate((where) => {
            const out: string[] = [];
            const range = document.createRange();
            const texts = document.createTreeWalker(document.querySelector('.screen.on')!, NodeFilter.SHOW_TEXT);
            while (texts.nextNode()) {
              const e = texts.currentNode.parentElement!;
              if (!texts.currentNode.textContent!.trim() || !e.checkVisibility() || getComputedStyle(e).clipPath !== 'none') continue;
              range.selectNodeContents(texts.currentNode);
              const r = range.getBoundingClientRect();
              // A single word on two lines was broken in the middle. The other files do that upright with large text, with or without an account.
              const lines = new Set([...range.getClientRects()].map((q) => Math.round(q.top)));
              if (lines.size > 1 && (innerWidth > innerHeight || !e.closest('.dossier:not(.account)')) && !/[\s-]/.test(texts.currentNode.textContent!.trim())) out.push(`${where}, broken: ${texts.currentNode.textContent}`);
              const box = e.closest('button, .line, .paper, .test-mark, .screen')!;
              const b = box.getBoundingClientRect();
              if (r.left < -1 || r.right > innerWidth + 1 || r.left < b.left - 1 || r.right > b.right + 1 || (box.tagName === 'BUTTON' && (r.top < b.top - 3 || r.bottom > b.bottom + 3))) out.push(`${where}: ${texts.currentNode.textContent}`);
            }
            for (const b of document.querySelectorAll<HTMLElement>('.screen.on button')) if (b.checkVisibility() && Math.min(b.offsetHeight, b.offsetWidth) < 43.5) out.push(`${where}, too small: ${b.textContent}`);
            return out;
          }, where);
        const rules = async (where: string): Promise<string[]> => {
          const { violations } = await new AxeBuilder({ page }).include('.screen').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
          return violations.map((v) => `${where}: ${v.id}, ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
        };
        const found: string[] = [];
        for (const text of [1, 1.25, 2]) {
          await page.addInitScript((s) => (localStorage['downtown-abyss'] = JSON.stringify(s)), { ...SAVE, settings: { ...SAVE.settings, text } });
          await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}`);
          await expect(page.locator('.account')).toBeVisible(PATIENT);
          const at = `${text}`;
          state.there = true;
          found.push(...(await cut(`title ${at}`)));
          if (shots) await page.screenshot({ path: `shots/online-title-${width}-${lang}-${text}.png` });
          await page.locator('.account').click();
          await expect(page.getByRole('button', { name: words.sign_in_test })).toBeVisible();
          found.push(...(await cut(`signed out ${at}`)), ...(await rules(`signed out ${at}`)));
          if (shots) await page.screenshot({ path: `shots/online-out-${width}-${lang}-${text}.png`, fullPage: true });
          await page.evaluate((s) => (localStorage['downtown-abyss session'] = s), JSON.stringify({ session: TOKEN, since: '2026-12-29', test: true }));
          state.there = false;
          await page.keyboard.press('Escape');
          await page.locator('.account').click();
          await expect(status(page)).toHaveText(words.away);
          found.push(...(await cut(`signed in ${at}`)), ...(await rules(`signed in ${at}`)));
          if (shots) await page.screenshot({ path: `shots/online-in-${width}-${lang}-${text}.png` });
          await press(page, words.remove);
          found.push(...(await cut(`deleting ${at}`)), ...(await rules(`deleting ${at}`)));
          await page.evaluate(() => localStorage.removeItem('downtown-abyss session'));
        }
        expect(found).toEqual([]);
      });
    }
  }
});
