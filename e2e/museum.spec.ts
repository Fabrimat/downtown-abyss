/**
 * The museum: what was eaten stands there and can be turned, what is missing is only a shape, and
 * all of it comes from the one connection to the graphics card that the city has. SHOTS=1 also takes
 * pictures to shots/museum-*.png, and SCREEN, TONGUE, THEME and ROOM pick some of them.
 */
import { expect, test, type Page } from '@playwright/test';
import { COUNTED, MUSEUM_KEY, PIECES, ROOMS, type Room } from '../src/museum';
import { WORLD } from '../src/save';
import type { ArchKey } from '../src/sim/archetypes';
import { t } from './words';

const shots = process.env['SHOTS'] !== undefined;
const pick = (name: string, all: readonly string[]): readonly string[] => process.env[name]?.split(',') ?? all;

const SCREENS: Record<string, { width: number; height: number; scale?: number; text?: number }> = {
  phone: { width: 390, height: 844, scale: 2 },
  small: { width: 320, height: 568, scale: 2 },
  side: { width: 844, height: 390, scale: 2 },
  pc: { width: 1600, height: 900 },
};

const SAVE = { version: 1, world: WORLD, taught: true, totals: { runs: 9, time: 9000 } };
/** Two of three kinds of every room, some of them new. */
const some = PIECES.filter((_, k) => k % 3 !== 1);
const kinds = Object.fromEntries(some.map((p, k) => [p.key, [1 + ((k * 37) % 240), '2026-12-28', 'Lower Subsidence', k % 7 === 0 ? 1 : 0]]));
const MUSEUM = { v: 1, opened: '2026-12-01', late: true, kinds };

async function open(page: Page, query = '', settings: object = {}, museum: object | null = MUSEUM): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // A run that plays by itself shakes the phone before anybody has touched it, which the browser does not allow.
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('navigator.vibrate') && errors.push(m.text()));
  await page.addInitScript(
    ([key, save, own]) => {
      localStorage['downtown-abyss'] ??= JSON.stringify(save);
      if (own) localStorage[key as string] ??= JSON.stringify(own);
      const was = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
      const seen = new Set<unknown>();
      Object.assign(window, { cards: seen });
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
        if (String(a[0]).startsWith('webgl')) seen.add(this);
        return was.apply(this, a);
      } as never;
    },
    [MUSEUM_KEY, { ...SAVE, settings }, museum] as const,
  );
  await page.goto(`./?debug&nosw&fixed=low&seed=7${query}`);
  // A run that plays by itself also begins by itself.
  if (query.includes('&auto')) await expect(page.locator('.hud')).toBeVisible({ timeout: 60_000 });
  else await expect(page.locator('.title .dossier')).toHaveCount(6, { timeout: 60_000 });
  return errors;
}

/** Waits until every picture that can be seen has something in it. */
const drawn = (page: Page): Promise<void> =>
  expect
    .poll(
      () =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLCanvasElement>('.museum-page canvas')].every((c) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 200)),
        ),
      { timeout: 90_000 },
    )
    .toBe(true);

const enter = (page: Page, room: Room): Promise<void> => page.getByRole('tab', { name: t(`museum.tab_${room}`) }).click();
const large = (page: Page): Promise<string> => page.locator('.more canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());

test('what was eaten can be turned, and what is missing keeps its name to itself', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: t('page.museum') }).click();
  await expect(page.locator('.museum-page .count')).toContainText(t('museum.of', { all: COUNTED.length }));
  await enter(page, 'vehicles');
  await drawn(page);
  const here = PIECES.filter((p) => p.room === 'vehicles');
  await expect(page.locator('.card')).toHaveCount(here.length);
  await expect(page.locator('.leaf small')).toHaveText(t('permits.of', { n: here.filter((p) => p.key in kinds).length, all: here.length }));

  const eaten = here.find((p) => p.key in kinds)!;
  await page.locator('.card:not(.unknown)').first().click();
  await expect(page.locator('.more')).toContainText(t(`thing.${eaten.key}`));
  await expect(page.locator('.more')).toContainText(t(`piece.${eaten.key}`));
  await expect(page.locator('.more')).toContainText('Lower Subsidence');
  await drawn(page);

  // With a key and with the pointer.
  const front = await large(page);
  const stand = page.getByRole('slider', { name: t('museum.turn') });
  await stand.focus();
  await page.keyboard.press('ArrowRight');
  await expect(stand).toHaveAttribute('aria-valuenow', '15');
  await expect.poll(() => large(page)).not.toBe(front);
  await page.keyboard.press('Home');
  await expect.poll(() => large(page)).toBe(front);
  const box = (await stand.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => large(page)).not.toBe(front);

  await page.locator('.card.unknown').first().click();
  const missing = here.find((p) => !(p.key in kinds))!;
  await expect(page.locator('.more')).toContainText(t('museum.unknown'));
  await expect(page.locator('.more')).toContainText(t(`museum.hint_${missing.hint}`));
  // As a whole: a bicycle is missing while one with a child seat stands beside it.
  const named = (key: ArchKey) => page.locator('.museum-page').getByText(t(`thing.${key}`), { exact: true });
  await expect(named(eaten.key)).not.toHaveCount(0);
  await expect(named(missing.key)).toHaveCount(0);
  await expect(stand).toHaveCount(0);

  // The city has the only one.
  expect(await page.evaluate(() => (window as never as { cards: Set<unknown> }).cards.size)).toBe(1);
  expect(errors).toEqual([]);
});

test('the filter keeps the focus, and a new piece is new until somebody has looked at it', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: t('page.museum') }).click();
  await enter(page, 'vehicles');
  const here = PIECES.filter((p) => p.room === 'vehicles');
  const have = here.filter((p) => p.key in kinds).length;
  const show = page.getByRole('radiogroup', { name: t('museum.show') });
  await show.locator('input[value="all"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.card')).toHaveCount(have);
  await expect(show.locator('input[value="eaten"]')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.card.unknown')).toHaveCount(here.length - have);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.card')).toHaveCount(here.length);

  const tab = page.getByRole('tab', { name: t('museum.tab_street') });
  await expect(tab.locator('.fresh-mark')).toHaveCount(1);
  await tab.click();
  const mark = page.locator('.card .new');
  while ((await mark.count()) > 0) await page.locator('.card:has(.new)').first().click();
  await expect(tab.locator('.fresh-mark')).toHaveCount(0);
  // Also after a look into another room.
  await enter(page, 'farm');
  await tab.click();
  await expect(mark).toHaveCount(0);
  const left = await page.evaluate((key) => (JSON.parse(localStorage[key] as string) as typeof MUSEUM).kinds, MUSEUM_KEY);
  for (const p of PIECES.filter((q) => q.room === 'street' && q.key in kinds)) expect(left[p.key]![3], p.key).toBe(0);
  expect(errors).toEqual([]);
});

test('a run fills it, and the pause leads there and back', async ({ page }) => {
  const errors = await open(page, '&auto&mass=60', {}, null);
  const known = (): Promise<string[]> => page.evaluate(() => Object.keys((window as never as { abyss: { museum: { kinds: object } } }).abyss.museum.kinds));
  await expect.poll(async () => (await known()).length, { timeout: 120_000 }).toBeGreaterThan(2);
  await page.getByRole('button', { name: t('hud.pause'), exact: true }).click();
  const eaten = await known();
  await page.getByRole('button', { name: t('page.museum') }).click();
  await expect(page.locator('.museum-page .count')).toContainText(String(COUNTED.filter((p) => eaten.includes(p.key)).length));
  await page.getByRole('button', { name: t('page.back') }).click();
  await expect(page.locator('.pause-slip')).toBeVisible();
  // Written together with the run.
  expect(Object.keys(await page.evaluate((key) => (JSON.parse(localStorage[key] as string) as typeof MUSEUM).kinds, MUSEUM_KEY)).sort()).toEqual((await known()).sort());
  expect(errors).toEqual([]);
});

if (shots)
  for (const screen of pick('SCREEN', Object.keys(SCREENS)))
    for (const lang of pick('TONGUE', ['en']))
      for (const theme of pick('THEME', ['light', 'dark']))
        test(`pictures, ${screen} ${lang} ${theme}`, async ({ browser }) => {
          test.setTimeout(400_000);
          const { width, height, scale = 1, text = 1 } = SCREENS[screen]!;
          const touch = width < 1000;
          const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
          const page = await context.newPage();
          await open(page, `&lang=${lang}`, { theme, text });
          await page.screenshot({ path: `shots/museum-${screen}-${lang}-${theme}-title.png` });
          await page.locator('.title .dossier').nth(4).click();
          await drawn(page);
          await page.screenshot({ path: `shots/museum-${screen}-${lang}-${theme}-rooms.png` });
          for (const room of pick('ROOM', ROOMS)) {
            await page.getByRole('tab').nth(ROOMS.indexOf(room as Room)).click();
            await drawn(page);
            await page.locator('.card:not(.unknown)').nth(2).click();
            await drawn(page);
            await page.screenshot({ path: `shots/museum-${screen}-${lang}-${theme}-${room}.png` });
          }
          await page.locator('.card.unknown').first().click();
          await drawn(page);
          await page.screenshot({ path: `shots/museum-${screen}-${lang}-${theme}-missing.png` });
          await context.close();
        });
