/**
 * The dark theme: chosen in the settings or by the device, there from the first picture, and with enough
 * contrast on every page. SHOTS=1 also takes pictures to shots/dark-*.png, and TONGUE=it and THEME=light
 * take them in Italian and of the light theme, to compare.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { it as italian } from '../src/lang/it';
import { MUTATIONS } from '../src/sim/mutations';
import { WORLD } from '../src/save';
import { eaten } from './eaten';
import { t } from './words';

interface Hook {
  mode: string;
  game: {
    time: number;
    score: number;
    choice: unknown;
    deal(): unknown;
    wear(worn: [string, number][]): void;
    hooks: Record<string, (...given: unknown[]) => void>;
  };
}
declare const window: { abyss: Hook };

const shots = process.env['SHOTS'] !== undefined;
const lang = process.env['TONGUE'] ?? 'en';
const theme = process.env['THEME'] ?? 'dark';
const SAVE = {
  version: 1,
  world: WORLD,
  taught: true,
  records: [{ score: 482_310, time: 900, radius: 21, city: 'Gravelton', world: WORLD }, { score: 96_400, time: 700, radius: 12, city: '', world: WORLD }],
  totals: { runs: 41, time: 30_000, meals: 9000, bestRadius: 21, bestDay: 6 },
  feats: { mutations: ['legs', 'dish', 'lungs', 'jaw'] },
  permits: { size: 4, days: 2, hours: 2, score: 2, meal: 3 },
};

async function open(page: Page, settings: Record<string, unknown>, more: Record<string, unknown> = {}): Promise<void> {
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { ...SAVE, ...more, settings: { motion: 'reduced', ...settings } });
  await eaten(page);
  await page.goto(`./?debug&nosw&fixed=low&seed=7&mass=900&lang=${lang}`);
  await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
}

/** What the page and the bar of the browser look like. */
const look = (page: Page): Promise<{ dark: boolean; bar: string | null }> =>
  page.evaluate(() => ({ dark: document.documentElement.classList.contains('dark'), bar: document.querySelector('meta[name=theme-color]')!.getAttribute('content') }));
const DARK = { dark: true, bar: '#17102a' };
const LIGHT = { dark: false, bar: '#e2f1df' };

test('is there from the first picture, follows the device, and a choice changes it at once and stays', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  // Before any script of the game: only the page itself.
  await page.route('**/assets/*.js', (r) => r.abort());
  await page.goto('./?debug&nosw&lang=en');
  expect(await look(page)).toEqual(DARK);
  await expect(page.locator('#boot')).toHaveCSS('background-color', 'rgb(23, 16, 42)');
  await page.unroute('**/assets/*.js');

  await open(page, {});
  expect(await look(page)).toEqual(DARK);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => look(page)).toEqual(LIGHT);
  await page.locator('.title .dossier.settings').click();
  const choose = async (name: string): Promise<void> => page.getByRole('radiogroup', { name: t('settings.theme') }).getByText(name, { exact: true }).click();
  await choose(t('settings.theme_dark'));
  expect(await look(page)).toEqual(DARK);
  await page.route('**/assets/*.js', (r) => r.abort());
  await page.reload();
  expect(await look(page)).toEqual(DARK);
  await page.unroute('**/assets/*.js');
  await page.reload();
  await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
  expect(await look(page)).toEqual(DARK);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('.title .dossier.settings').click();
  await choose(t('settings.theme_light'));
  expect(await look(page)).toEqual(LIGHT);
});

for (const [name, width, height, contrast] of [['phone', 390, 844, 'usual'], ['pc', 1280, 900, 'usual'], ['stark', 390, 844, 'more']] as const) {
  test(`every page can be read, ${name}`, async ({ page }) => {
    test.setTimeout(700_000);
    await page.setViewportSize({ width, height });
    await open(page, { theme, contrast, season: 'spring' });
    const found: string[] = [];
    const see = async (where: string): Promise<void> => {
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        for (const m of document.getAnimations()) if (Number.isFinite(m.effect?.getComputedTiming().endTime)) m.finish();
      });
      if (shots) await page.screenshot({ path: `shots/${theme}-${name}-${lang}-${where}.png` });
      const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      for (const v of violations) for (const n of v.nodes) found.push(`${where}: ${n.target.join(' ')} ${n.any.map((a) => a.message).join(' ')}`);
    };

    await see('title');
    for (const [k, where] of ['permits', 'mutations', 'looks', 'records', 'museum', 'settings'].entries()) {
      await page.locator('.title .files .dossier').nth(k).click();
      await expect(page.locator('header .back')).toBeVisible();
      if (where === 'mutations' || where === 'permits') await page.locator('.card').first().click();
      await see(where);
      if (where === 'museum') {
        await page.locator('.hall').first().click();
        await see('hall');
        await page.locator('.card.unknown').first().click();
        await see('missing');
        await page.keyboard.press('Escape');
        // On a phone the sheet had to go first.
        if (name !== 'pc') await page.keyboard.press('Escape');
        await page.locator('.walk').click();
        await see('news');
        await page.locator('.placard .leaves button').last().click();
        await expect(page.locator('.hall')).toHaveCount(6);
      }
      if (where === 'records') {
        await page.locator('.records-page .line > .link').click();
        await expect(page.locator('.finds-page')).toBeVisible();
        await see('finds');
        await page.keyboard.press('Escape');
        await expect(page.locator('.records-page')).toBeVisible();
      }
      if (where === 'settings') {
        // Not scrollIntoViewIfNeeded: that waits for pictures, and large ones take long without a graphics card.
        await page.getByRole('radiogroup', { name: lang === 'it' ? (italian.settings.theme as string) : t('settings.theme') }).evaluate((e) => e.scrollIntoView({ block: 'center' }));
        await see('settings-theme');
      }
      await page.keyboard.press('Escape');
      await expect(page.locator('.title .primary')).toBeVisible();
    }
    await page.locator('.tile.season').click();
    await see('season');
    await page.keyboard.press('Escape');

    await page.locator('.title .primary').click();
    await expect.poll(() => page.evaluate(() => window.abyss.mode)).toBe('play');
    await see('play');
    await page.evaluate((all) => {
      const { game } = window.abyss;
      game.score = 1_204_300;
      game.wear(all);
      game.choice = game.deal();
      game.hooks['levelUp']!(2);
    }, MUTATIONS.slice(0, 8).map((m) => [m.id, 1] as [string, number]));
    await expect(page.locator('.copy')).toHaveCount(3);
    await see('cards');
    await page.locator('.copy').first().click();
    await expect(page.locator('.copy')).toHaveCount(0);
    await page.keyboard.press('KeyC');
    await expect(page.locator('.case-folder')).toBeVisible();
    await see('casefile');
    await page.keyboard.press('Escape');
    await page.locator('.chart').click();
    await expect(page.locator('.map')).toBeVisible();
    await page.locator('.map canvas').focus();
    for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(page.locator('.map-go')).toBeVisible();
    await page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 60_000 });
    await see('map');
    await page.locator('.map-key').click();
    await see('legend');
    await page.locator('.map-legend .btn').click();
    await page.locator('.map-close').click();
    await page.locator('.round.pause').click();
    await expect(page.locator('.pause-slip')).toBeVisible();
    await see('pause');
    await page.locator('.doors .tile').last().click();
    await expect(page.locator('.report')).toBeVisible();
    await see('report');
    expect(found).toEqual([]);
  });
}

test('the news can be read', async ({ page }) => {
  // Whoever played on an older map finds a slip with news.
  await open(page, { theme }, { world: 1 });
  await page.locator('.news summary').click();
  await page.waitForTimeout(500);
  if (shots) await page.screenshot({ path: `shots/${theme}-news-${lang}.png` });
  const { violations } = await new AxeBuilder({ page }).include('.news').withRules(['color-contrast']).analyze();
  expect(violations).toEqual([]);
});
