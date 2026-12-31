/** Near a landmark: the button, the way around it, and how it ends. How the camera steps back is in tests/sights.test.ts. */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

interface Hooks {
  mode: string;
  game: { hole: { x: number; z: number }; time: number; lens: { sight: object | null; suits: boolean; dist: number } };
  view: { tour: { pose: { yaw: number } } | null; render(game: object, dt: number): void };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const abyss = <T>(page: Page, read: (a: Hooks) => T): Promise<T> => page.evaluate(`(${read.toString()})(window.abyss)`);

/** Begins in the square in front of the cathedral. */
async function begin(page: Page, motion: 'auto' | 'reduced'): Promise<void> {
  await page.addInitScript((m) => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, taught: true, settings: { motion: m } })), motion);
  await page.goto('./?debug&nosw&fixed=low&place=messina&season=summer&mass=5');
  await page.waitForFunction(() => 'abyss' in window);
  await page.getByRole('button', { name: t('title.start') }).click();
  // Messina is large: one says where to begin.
  await page.getByRole('radio', { name: t('title.at_duomo') }).click();
  await expect.poll(() => abyss(page, (a) => a.mode)).toBe('play');
  await abyss(page, (a) => {
    Object.assign(a.game.hole, { x: 8, z: 20 });
    a.advance(0.5);
  });
}

/** Draws a picture of the way around, and says where the game is. On a slow machine the way there and back would take a minute by itself. */
const drawn = (page: Page): Promise<{ mode: string; yaw: number }> => abyss(page, (a) => (a.view.render(a.game, 0.5), { mode: a.mode, yaw: Math.abs(a.view.tour?.pose.yaw ?? 0) }));

const button = (page: Page) => page.getByRole('button', { name: t('hud.sight', { building: t('sight.duomo') }) });

test('the camera goes around a landmark while the run stands still, and any key ends it', async ({ page }) => {
  await begin(page, 'auto');
  expect(await abyss(page, (a) => a.game.lens.sight !== null)).toBe(true);
  // All of it does not fit beside a hole this small: the camera stays, and the button says what there is to see.
  expect(await abyss(page, (a) => a.game.lens.suits)).toBe(false);
  await expect(page.locator('.sight-label')).toHaveText(t('sight.duomo'));
  await expect(page.locator('.sight-label')).toBeVisible();
  await button(page).click();
  await expect(page.locator('.tour-name')).toHaveText(t('sight.duomo'));
  const time = await abyss(page, (a) => a.game.time);
  // The turn begins after a second of the way.
  await expect.poll(async () => (await drawn(page)).yaw, { timeout: 60_000 }).toBeGreaterThan(0.01);
  expect(await abyss(page, (a) => a.game.time)).toBe(time);
  // The key of the pause does not open its menu here.
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await drawn(page)).mode, { timeout: 60_000 }).toBe('play');
  await expect(page.locator('.tour-name')).toBeHidden();
  // By its key, and out again with a touch.
  await page.keyboard.press('KeyV');
  await expect.poll(() => abyss(page, (a) => a.mode)).toBe('tour');
  await page.mouse.click(100, 300);
  await expect.poll(async () => (await drawn(page)).mode, { timeout: 60_000 }).toBe('play');
});

test('with less motion it is a still picture of the front, and nothing moves by itself', async ({ page }) => {
  await begin(page, 'reduced');
  expect(await abyss(page, (a) => a.game.lens.sight)).toBeNull();
  await button(page).click();
  await expect.poll(() => abyss(page, (a) => a.view.tour?.pose.yaw ?? 0)).toBeGreaterThan(1);
  const yaw = await abyss(page, (a) => a.view.tour!.pose.yaw);
  await page.waitForTimeout(1500);
  expect(await abyss(page, (a) => a.view.tour!.pose.yaw)).toBe(yaw);
  await page.keyboard.press('Enter');
  await expect.poll(() => abyss(page, (a) => a.mode)).toBe('play');
});
