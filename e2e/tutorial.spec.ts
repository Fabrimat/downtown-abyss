/** The tutorial in a real first run: it goes on when something was done, can be skipped with one tap, and stays away afterwards. */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

interface Hook {
  mode: string;
  game: { time: number; hunger: number };
  save: { taught: boolean; learned: Record<string, number> };
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
type Win = { abyss: Hook };

const KEY = 'downtown-abyss';
const slip = (page: Page) => page.locator('.guide');
const stored = (page: Page): Promise<{ taught: boolean; learned: Record<string, number> }> => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as never, KEY);

async function begin(page: Page): Promise<void> {
  await page.getByRole('button', { name: t('title.start') }).click();
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
}

for (const mode of ['hungry', 'sated'] as const) {
  test(`a first run explains itself, ${mode}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.addInitScript(([key, m]) => (localStorage[key!] ??= JSON.stringify({ version: 1, settings: { mode: m, motion: 'reduced' } })), [KEY, mode]);
    await page.goto('./?debug&nosw&fixed=low&seed=7');
    await begin(page);
    // The first step comes after a moment of the run, which takes long where drawing is slow.
    await page.evaluate(() => (window as never as Win).abyss.advance(2, 1 / 30, false));
    await expect(slip(page)).toContainText(t('lesson.move_touch'), { timeout: 20_000 });
    if (process.env['SHOTS']) await page.screenshot({ path: `shots/tutorial-${mode}-move.png` });
    // Standing still ends nothing, neither the step nor the run.
    await page.waitForTimeout(3000);
    await expect(slip(page)).toContainText(t('lesson.move_touch'));
    // Steering does. The keyboard steers as well as a finger, and then the words are for the keyboard.
    await page.keyboard.down('ArrowRight');
    // As much time as a run needs for it, however slowly this machine draws.
    await page.evaluate(() => (window as never as Win).abyss.advance(3, 1 / 30, false));
    await expect(slip(page)).toContainText(t('lesson.eat'), { timeout: 20_000 });
    await page.keyboard.up('ArrowRight');
    if (process.env['SHOTS']) await page.screenshot({ path: `shots/tutorial-${mode}-eat.png` });
    expect((await page.evaluate(() => (window as never as Win).abyss.save.learned))['move']).toBeGreaterThan(1);
    // One tap ends all of it, for good.
    await page.getByRole('button', { name: t('hud.skip') }).tap();
    await expect(slip(page)).toBeHidden();
    expect((await stored(page)).taught).toBe(true);
    await page.reload();
    await begin(page);
    await page.waitForTimeout(2500);
    await expect(slip(page)).toBeHidden();
    await context.close();
  });
}

test('whoever has played before is left alone', async ({ page }) => {
  await page.addInitScript((key) => (localStorage[key] ??= JSON.stringify({ version: 1, totals: { runs: 3 } })), KEY);
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await begin(page);
  await page.waitForTimeout(2500);
  await expect(slip(page)).toBeHidden();
});
