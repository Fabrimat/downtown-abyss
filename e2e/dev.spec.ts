/** The developer tools: nobody meets them by accident, they change the game while it runs, and nothing they do counts. */
import { expect, test, type Page } from '@playwright/test';

interface Hook {
  mode: string;
  advance(seconds: number, dt?: number, draw?: boolean): void;
  game: { seed: number; season: string; hole: { x: number; z: number; r: number }; mass: number; level: number; score: number; time: number; hunger: number; owned: Map<string, number> };
  save: { totals: { runs: number }; records: unknown[] };
}
const read = async <T>(page: Page, f: (a: Hook) => T): Promise<T> => {
  // The copy with the tools arrives after the page.
  await page.waitForFunction(() => 'abyss' in window);
  return page.evaluate(`(${f.toString()})(window.abyss)`);
};
const stored = (page: Page, key: string): Promise<string | null> => page.evaluate((k) => localStorage.getItem(k), key);

const OPTIONS = 'debug&nosw&fixed=low&seed=7';
const panel = (page: Page) => page.getByRole('region', { name: 'Developer tools' });
const tab = (page: Page, name: string) => panel(page).getByRole('navigation').getByRole('button', { name }).tap();
const play = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Open up' }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
};

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

test('whoever does not ask for the tools never gets them', async ({ page }) => {
  const files: string[] = [];
  page.on('request', (r) => files.push(r.url()));
  await page.goto(`./?${OPTIONS}`);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('City name')).toBeVisible();
  await expect(page.getByText('Developer tools')).toHaveCount(0);
  await page.keyboard.press('F2');
  await expect(page.locator('#dev-tools')).toHaveCount(0);
  expect(files.filter((f) => f.includes('/assets/dev-'))).toEqual([]);
});

test('a number is found, changed, kept and put back, and the game stays in sight', async ({ page }) => {
  const faults: string[] = [];
  page.on('pageerror', (e) => faults.push(e.message));
  await page.goto(`./?dev&${OPTIONS}`);
  await expect(panel(page)).toBeVisible();
  // The hole is in the middle of the picture, and the panel leaves it alone.
  const box = (await panel(page).boundingBox())!;
  expect(box.y).toBeGreaterThan(844 / 2 + 20);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await play(page);

  await panel(page).getByRole('searchbox').fill('start radius');
  const field = panel(page).getByRole('spinbutton', { name: 'Start radius' });
  await field.fill('3');
  await field.press('Enter');
  await field.blur();
  await read(page, (a) => a.advance(3, 1 / 30, false));
  expect(await read(page, (a) => a.game.hole.r)).toBeGreaterThan(2.8);
  await expect(panel(page)).toContainText('1 changed');
  await expect(panel(page)).toContainText('does not count');

  await tab(page, 'Presets');
  await expect(panel(page)).toContainText('sim/rules START_RADIUS: 0.85 -> 3');
  await tab(page, 'Report');
  await expect(panel(page)).toContainText('number 7');

  // The address does not say it any more, and the tools are still there.
  await page.reload();
  await expect(panel(page)).toContainText('1 changed');
  await panel(page).getByRole('button', { name: 'All normal' }).first().tap();
  await expect(panel(page)).not.toContainText('1 changed');
  expect(await stored(page, 'downtown-abyss dev values')).toBeNull();
  expect(faults).toEqual([]);
});

test('actions do something, and neither the records nor the run that was left notice', async ({ page }) => {
  // A run like any other, with something in it.
  await page.goto(`./?${OPTIONS}`);
  await play(page);
  await read(page, (a) => (a.game.score = 1234));
  await page.keyboard.press('Escape');
  await expect.poll(() => stored(page, 'downtown-abyss run')).not.toBeNull();
  await page.goto('about:blank');
  await page.goto(`./?dev&${OPTIONS}`);
  const run = await stored(page, 'downtown-abyss run');
  const totals = await read(page, (a) => a.save.totals.runs);

  await page.getByRole('button', { name: 'Continue' }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  await tab(page, 'Actions');
  const radius = panel(page).getByRole('spinbutton', { name: 'Radius in metres' });
  await radius.fill('8');
  await radius.press('Enter');
  await radius.blur();
  expect(await read(page, (a) => a.game.hole.r)).toBeCloseTo(8, 0);
  await panel(page).getByRole('button', { name: 'midnight' }).tap();
  await panel(page).getByRole('button', { name: 'winter' }).tap();
  expect(await read(page, (a) => a.game.season)).toBe('winter');
  await panel(page).getByRole('textbox', { name: 'Coordinates' }).fill('400, -300');
  await panel(page).getByRole('button', { name: 'Jump' }).tap();
  expect(await read(page, (a) => a.game.hole.x)).toBeCloseTo(400, -1);

  // Time stands still, and goes on by one step.
  await panel(page).getByRole('button', { name: 'Pause' }).tap();
  const still = await read(page, (a) => a.game.time);
  await page.waitForTimeout(400);
  expect(await read(page, (a) => a.game.time)).toBe(still);
  await panel(page).getByRole('button', { name: 'One step' }).tap();
  await expect.poll(() => read(page, (a) => a.game.time)).toBeCloseTo(still + 1 / 30, 3);

  // To its very end.
  const kept = await stored(page, 'downtown-abyss run');
  await panel(page).getByRole('button', { name: 'x1', exact: true }).tap();
  await panel(page).getByRole('button', { name: 'Fold' }).tap();
  await read(page, (a) => {
    for (let k = 0; k < 40; k++) {
      a.game.hunger = 0;
      a.advance(0.5, 1 / 30, false);
    }
  });
  await expect.poll(() => read(page, (a) => a.mode)).toBe('over');
  await page.reload();
  expect(await stored(page, 'downtown-abyss run')).toBe(kept);
  expect(JSON.parse(kept!).run.score).toBe(JSON.parse(run!).run.score);
  expect(await read(page, (a) => a.save.totals.runs)).toBe(totals);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('the settings turn the tools off and on where they are known', async ({ page }) => {
  await page.goto(`./?dev&${OPTIONS}`);
  await panel(page).getByRole('button', { name: 'Fold' }).tap();
  await expect(panel(page)).toBeHidden();
  await page.getByRole('button', { name: 'Settings' }).tap();
  const line = page.locator('.line', { hasText: 'Developer tools' });
  await line.getByRole('button', { name: 'Close' }).tap();
  await expect(page.locator('#dev-tools')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await line.getByRole('button', { name: 'Open' }).tap();
  await expect(page.locator('#dev-tools')).toHaveCount(1);
});
