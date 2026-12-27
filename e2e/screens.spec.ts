/** Pictures of every menu, in portrait and landscape. Output goes to shots/. */
import { expect, test } from '@playwright/test';
import { t } from './words';

const SAVE = {
  version: 1,
  settings: {},
  records: [
    { score: 482_310, time: 512, radius: 11.4, city: 'Gravelton' },
    { score: 120_455, time: 301, radius: 6.2, city: '' },
  ],
  totals: { runs: 14, time: 4210, meals: 13, bestRadius: 11.4, bestDay: 3, swallowed: { street: 2210, people: 841, nature: 700, vehicles: 212, rail: 12, buildings: 90, civic: 20 } },
  look: 'cake',
  taught: true,
};

for (const [mode, size] of [
  ['p', { width: 360, height: 740 }],
  ['l', { width: 740, height: 360 }],
] as const) {
  test(`screens ${mode}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((s) => localStorage.setItem('downtown-abyss', JSON.stringify(s)), SAVE);
    await page.goto('./?debug&nosw&fixed&seed=7&mass=40');
    const shot = (name: string): Promise<Buffer> => page.screenshot({ path: `shots/ui-${mode}-${name}.png` });
    await shot('title');
    for (const name of ['permits', 'looks', 'records', 'settings'] as const) {
      await page.getByRole('button', { name: t(`page.${name}`), exact: true }).click();
      await shot(name);
      await page.getByRole('button', { name: t('page.back') }).click();
    }
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: t('hud.pause') }).click();
    await shot('paused');
    await page.getByRole('button', { name: t('pause.resume') }).click();
    await page.evaluate(() => {
      const a = (window as never as { abyss: { game: { mass: number; hunger: number; checkLevel(): void } } }).abyss;
      a.game.mass = 130;
      a.game.checkLevel();
    });
    await page.waitForTimeout(700);
    await shot('mutate');
    await page.locator('.copy').first().click();
    await page.evaluate(() => {
      const a = (window as never as { abyss: { game: { hunger: number; closing: number; score: number; time: number } } }).abyss;
      a.game.hunger = 0;
      a.game.closing = 2.6;
      a.game.score = 200_000;
      a.game.time = 333;
    });
    await page.waitForTimeout(500);
    await shot('closing');
    await page.getByRole('button', { name: t('over.again') }).waitFor({ timeout: 60_000 });
    await shot('over');
    expect(errors).toEqual([]);
    await context.close();
  });
}
