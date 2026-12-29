/** Full screen: a button where the browser has it, the way to the home screen on an iPhone, nothing in an installed game. */
import { expect, test, type Page } from '@playwright/test';
import { WORLD } from '../src/save';
import { t } from './words';

declare const window: { abyss: { mode: string; save: { settings: { fullscreen: boolean } } } };

const shots = process.env['SHOTS'] !== undefined;
const mode = (page: Page): Promise<string> => page.evaluate(() => window.abyss.mode);
const whole = (page: Page): Promise<boolean> => page.evaluate(() => document.fullscreenElement !== null);

async function open(page: Page, settings: Record<string, unknown> = {}): Promise<void> {
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true, settings });
  await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en');
  await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
}

test('full screen goes on and off in the pause menu and with F, and leaving it by hand pauses the run', async ({ page }) => {
  await open(page);
  await page.locator('.title .primary').click();
  await expect.poll(() => mode(page)).toBe('play');
  expect(await whole(page), 'not without being asked').toBe(false);
  await page.keyboard.press('Escape');
  const tile = page.getByRole('switch', { name: t('full.name') });
  await expect(tile).toHaveAttribute('aria-checked', 'false');
  if (shots) await page.screenshot({ path: 'shots/full-pause.png' });
  await tile.click();
  await expect.poll(() => whole(page)).toBe(true);
  await expect(tile).toHaveAttribute('aria-checked', 'true');
  await expect(tile).toContainText(t('full.on'));
  await page.getByRole('button', { name: t('pause.resume') }).click();
  await expect.poll(() => mode(page)).toBe('play');
  // With the key the run goes on.
  await page.keyboard.press('f');
  await expect.poll(() => whole(page)).toBe(false);
  expect(await mode(page)).toBe('play');
  await page.keyboard.press('f');
  await expect.poll(() => whole(page)).toBe(true);
  // What the back key and the gestures do.
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => mode(page)).toBe('paused');
  await expect(tile).toHaveAttribute('aria-checked', 'false');
});

test('a run fills the screen by itself once that is chosen, and the choice survives leaving it', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: t('page.settings') }).click();
  await page.getByText(t('full.runs'), { exact: true }).click();
  await page.keyboard.press('Escape');
  expect(await whole(page)).toBe(false);
  await page.locator('.title .primary').click();
  await expect.poll(() => whole(page)).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => mode(page)).toBe('paused');
  expect(await page.evaluate(() => window.abyss.save.settings.fullscreen)).toBe(true);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

  for (const own of [false, true]) {
    test(own ? 'nothing is shown from the home screen' : 'the way to the home screen is shown', async ({ page }) => {
      await page.addInitScript((standalone) => {
        // Also under the old names, which this browser still knows.
        for (const name of ['fullscreenEnabled', 'webkitFullscreenEnabled']) Object.defineProperty(document, name, { value: undefined });
        for (const name of ['requestFullscreen', 'webkitRequestFullscreen']) Object.defineProperty(Element.prototype, name, { value: undefined });
        Object.defineProperty(navigator, 'standalone', { value: standalone });
      }, own);
      await open(page);
      await page.locator('.title .primary').tap();
      await expect.poll(() => mode(page)).toBe('play');
      await page.locator('.round.pause').tap();
      await expect(page.locator('.doors .tile')).toHaveCount(own ? 4 : 5);
      if (own) return;
      await page.locator('.doors').getByRole('button', { name: t('full.name') }).tap();
      await expect(page.locator('.steps li')).toHaveCount(3);
      if (shots) await page.screenshot({ path: 'shots/full-home.png' });
      await page.getByRole('button', { name: t('full.home_done') }).tap();
      await expect(page.locator('.pause-slip')).toBeVisible();
      if (shots) await page.screenshot({ path: 'shots/full-pause-phone.png' });
    });
  }
});
