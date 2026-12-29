/**
 * The offer to install the game: a card on the title at every visit with Android, a line on the report, and
 * nothing anywhere else. The event of the browser is a made up one. How the card fits on all kinds of screens
 * is in title.spec.ts. SHOTS=1 takes pictures to shots/install-*.png.
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { WORLD } from '../src/save';
import { t } from './words';

const BUILT = 'AppleWebKit/537.36 (KHTML, like Gecko)';
const CHROME = `Mozilla/5.0 (Linux; Android 10; K) ${BUILT} Chrome/143.0.0.0 Mobile Safari/537.36`;
const SAMSUNG = `Mozilla/5.0 (Linux; Android 10; K) ${BUILT} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`;
const FIREFOX = 'Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0';
const INSTAGRAM = `${CHROME} Instagram 400.0.0.0 Android`;
const PC = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${BUILT} Chrome/143.0.0.0 Safari/537.36`;

const shots = process.env['SHOTS'] !== undefined;
const UPRIGHT = { width: 390, height: 844 };
const card = (page: Page): Locator => page.locator('.get');

interface Open {
  agent?: string;
  size?: { width: number; height: number };
  settings?: Record<string, unknown>;
  lang?: string;
  /** Runs before the game does. */
  before?: () => void;
}

async function open(browser: Browser, { agent = CHROME, size = UPRIGHT, settings = {}, lang = 'en', before }: Open = {}): Promise<Page> {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: shots ? 2 : 1, hasTouch: true, isMobile: true, userAgent: agent });
  const page = await context.newPage();
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true, settings: { season: 'spring', ...settings } });
  if (before) await page.addInitScript(before);
  await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}`);
  await ready(page);
  return page;
}

const ready = (page: Page): Promise<void> => expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });

/** The same place in another tab. The first one is closed: it would go on drawing the city, and take half of a slow machine. */
async function another(page: Page): Promise<Page> {
  const next = await page.context().newPage();
  const url = page.url();
  await page.close();
  await next.goto(url);
  await ready(next);
  return next;
}

/** What browsers send when they are ready for it. */
const offer = (page: Page, outcome: 'accepted' | 'dismissed'): Promise<void> =>
  page.evaluate((outcome) => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    window.dispatchEvent(
      Object.assign(e, {
        prompt: () => {
          document.body.dataset['asked'] = String(Number(document.body.dataset['asked'] ?? 0) + 1);
          return Promise.resolve();
        },
        userChoice: Promise.resolve({ outcome }),
      }),
    );
  }, outcome);
const asked = (page: Page): Promise<string | undefined> => page.evaluate(() => document.body.dataset['asked']);

test('the card opens the window of the browser, and is gone once the game is installed', async ({ browser }) => {
  const page = await open(browser);
  await offer(page, 'accepted');
  await expect(card(page)).toBeVisible();
  await expect(page.getByRole('region', { name: t('offline.install') })).toContainText(t('offline.install_card'));
  // On the first visit as well, all of the title is still on the screen.
  for (const e of await page.locator('.title .dossier').all()) await expect(e).toBeInViewport({ ratio: 1 });
  await card(page).getByRole('button', { name: t('offline.install_do') }).tap();
  expect(await asked(page)).toBe('1');
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(card(page)).toBeHidden();
  // The page in the browser remembers it, although nothing tells it any more.
  const next = await another(page);
  await expect(card(next)).toBeHidden();
  // Browsers only send this when the game is not there.
  await offer(next, 'accepted');
  await expect(card(next)).toBeVisible();
  await next.context().close();
});

test('not now lasts for this visit', async ({ browser }) => {
  const page = await open(browser);
  await offer(page, 'dismissed');
  const shut = card(page).getByRole('button', { name: t('home.later') });
  await shut.focus();
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeHidden();
  await expect(page.locator('.title .primary')).toBeFocused();
  // A new version loads the page again, and that is not another visit.
  await page.reload();
  await ready(page);
  await offer(page, 'dismissed');
  await expect(card(page)).toBeHidden();
  // Another tab is one.
  const next = await another(page);
  await expect(card(next)).toBeVisible();
  // To say no to the browser is the same as not now.
  await offer(next, 'dismissed');
  await card(next).getByRole('button', { name: t('offline.install_do') }).tap();
  await expect(card(next)).toBeHidden();
  await next.context().close();
});

for (const [name, agent, steps] of [
  ['Chrome', CHROME, ['offline.install_menu', 'offline.install_chrome']],
  ['Samsung', SAMSUNG, ['offline.install_menu_samsung', 'offline.install_samsung']],
  ['Firefox', FIREFOX, ['offline.install_menu', 'offline.install_firefox']],
] as const) {
  test(`without the event ${name} gets two steps with pictures`, async ({ browser }) => {
    const page = await open(browser, { agent });
    await card(page).getByRole('button', { name: t('offline.install_do') }).tap();
    const lines = page.locator('.drawn-steps li');
    await expect(lines).toHaveText(steps.map((key) => t(key)));
    await expect(lines.locator('svg')).toHaveCount(2);
    await page.waitForTimeout(600);
    if (shots) await page.screenshot({ path: `shots/install-steps-${name}.png` });
    await page.getByRole('button', { name: t('full.home_done') }).tap();
    await expect(page.locator('.title .primary')).toBeVisible();
    await page.context().close();
  });
}

test('the browser inside another app only says where it works', async ({ browser }) => {
  const page = await open(browser, { agent: INSTAGRAM });
  await expect(card(page)).toContainText(t('offline.install_inside'));
  await expect(card(page).getByRole('button', { name: t('offline.install_do') })).toBeHidden();
  if (shots) await page.screenshot({ path: 'shots/install-inside.png' });
  await page.context().close();
});

const quiet: [string, Open][] = [
  ['on a computer', { agent: PC }],
  [
    'in the installed game',
    {
      before: () => {
        const real = window.matchMedia.bind(window);
        window.matchMedia = (q) => (q === '(display-mode: standalone)' ? ({ ...real(q), matches: true, addEventListener: () => undefined } as MediaQueryList) : real(q));
      },
    },
  ],
  ['in the app for Android', { before: () => void Object.assign(window, { Capacitor: {} }) }],
];
for (const [where, how] of quiet) {
  test(`there is no card ${where}`, async ({ browser }) => {
    const page = await open(browser, how);
    await expect(card(page)).toHaveCount(0);
    if (where === 'on a computer') await offer(page, 'accepted');
    await expect(card(page)).toHaveCount(0);
    await page.context().close();
  });
}

test('nothing of it during a run, and one line on the report', async ({ browser }) => {
  const page = await open(browser);
  await offer(page, 'accepted');
  await page.locator('.title .primary').tap();
  await expect(page.locator('.round.pause')).toBeVisible();
  await offer(page, 'accepted');
  await expect(card(page)).toHaveCount(0);
  await expect(page.locator('.get-line')).toHaveCount(0);
  await page.evaluate(() => ((window as never as { abyss: { game: { score: number } } }).abyss.game.score = 4200));
  await page.locator('.round.pause').tap();
  await expect(page.locator('.pause-slip')).toBeVisible();
  await expect(page.locator('.get-line')).toHaveCount(0);
  await page.locator('.doors .tile').last().tap();
  await expect(page.locator('.report')).toBeVisible();
  await page.waitForTimeout(1500);
  if (shots) await page.screenshot({ path: 'shots/install-report.png' });
  await page.locator('.get-line').getByRole('button', { name: t('offline.install_do') }).tap();
  expect(await asked(page)).toBe('1');
  await expect(page.locator('.get-line')).toBeHidden();
  await page.context().close();
});

if (shots)
  for (const [name, how] of Object.entries<Open>({
    upright: {},
    side: { size: { width: 844, height: 390 } },
    small: { size: { width: 320, height: 568 } },
    dark: { settings: { theme: 'dark' } },
    italian: { lang: 'it' },
    small_italian: { size: { width: 320, height: 568 }, lang: 'it' },
  }))
    test(`picture of the card, ${name}`, async ({ browser }) => {
      const page = await open(browser, how);
      await offer(page, 'accepted');
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `shots/install-${name}.png` });
      await page.context().close();
    });
