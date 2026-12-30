import { expect, test } from '@playwright/test';
import { WORLD } from '../src/save';

for (const [width, height, lang] of [[320, 568, 'it'], [390, 844, 'en'], [1280, 800, 'it']] as const) {
  test(`difficulty at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(world => {
      localStorage['downtown-abyss'] = JSON.stringify({ world, taught: true, settings: { text: 1.25 } });
    }, WORLD);
    await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}`);
    await page.locator('.title .primary').click({ timeout: 60000 });
    await page.locator('.round.pause').click();
    const box = page.locator('.pause-slip .difficulty');
    await box.locator('[value=normal]').focus();
    await page.keyboard.press('ArrowDown');
    await expect(box.locator('[value=hard]')).toBeChecked();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage['downtown-abyss']).settings.difficulty)).toBe('hard');
    await box.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    if (process.env['SHOTS']) await page.screenshot({ path: `difficulty-${width}.png` });
    expect(await box.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
    await page.getByRole('button', { name: lang === 'it' ? 'Impostazioni' : 'Settings' }).click();
    const settings = page.locator('.form .difficulty');
    await expect(settings.locator('[value=hard]')).toBeChecked();
    await settings.locator('[value=calm]').check();
    await settings.scrollIntoViewIfNeeded();
    if (process.env['SHOTS']) await page.screenshot({ path: `settings-${width}.png` });
    const run = await page.evaluate(() => {
      const { game } = (window as unknown as { abyss: { game: { difficulty: string; lowest: string } } }).abyss;
      return [game.difficulty, game.lowest];
    });
    expect(run).toEqual(['calm', 'calm']);
  });
}
