/**
 * The pages behind the title: every tab of them fits, can be tapped, and says more about a card
 * at the edge of the screen. SHOTS=1 also takes pictures to shots/page-*.png, and SCREEN, TONGUE
 * and SCENE=day,night pick some of them, as in title.spec.ts.
 */
import { expect, test, type Locator } from '@playwright/test';
import { PERMITS } from '../src/permits';
import { eaten } from './eaten';
import { BROAD, t } from './words';
import { WORLD } from '../src/save';

const SCREENS: Record<string, { width: number; height: number; scale?: number; big?: boolean; huge?: boolean }> = {
  phone: { width: 390, height: 844, scale: 2 },
  huge: { width: 390, height: 844, scale: 2, huge: true },
  sidehuge: { width: 844, height: 390, scale: 2, huge: true },
  small: { width: 320, height: 568, scale: 2, big: true },
  narrow: { width: 320, height: 568, scale: 2 },
  usual: { width: 360, height: 740, scale: 2, big: true },
  side: { width: 844, height: 390, scale: 2 },
  pc: { width: 1600, height: 900 },
};
const pick = (name: string, all: string[]): string[] => process.env[name]?.split(',') ?? all;
const shots = process.env['SHOTS'] !== undefined;

const SAVE = {
  version: 1,
  world: WORLD,
  taught: true,
  records: [
    { score: 482_310, time: 900, radius: 21, city: 'Gravelton', world: WORLD },
    { score: 120_400, time: 610, radius: 9, city: 'Lower Subsidence-on-Sea', world: 3 },
    { score: 9_310, time: 90, radius: 2, city: '', world: WORLD },
  ],
  relaxed: [{ score: 96_400, time: 1500, radius: 12, city: '', world: WORLD }],
  totals: { runs: 41, time: 30_000, meals: 60, downs: 3, corks: 1, bestRadius: 21, bestDay: 6, swallowed: { street: 900, people: 1400, animals: 60, nature: 500, vehicles: 300, rail: 4, buildings: 80, civic: 9 } },
  feats: { mutations: ['legs', 'dish', 'lungs', 'jaw', 'crowd'] },
  permits: Object.fromEntries(PERMITS.filter((_, k) => k % 3).map((p, k) => [p.id, 1 + (k % p.steps.length)])),
};

/** Runs in the page. */
function trouble(): string[] {
  const out: string[] = [];
  const more = document.querySelector('.more')?.getBoundingClientRect();
  // With doubled text on a phone on its side it begins below the tabs, and all of it is there once the cards go by.
  const low = document.documentElement.classList.contains('huge-text') && innerWidth > innerHeight;
  if (more && ((low ? more.height > innerHeight : more.bottom > innerHeight + 1) || more.top < 0 || more.right > innerWidth + 1)) out.push(`the slip is not in sight: ${Math.round(more.top)} to ${Math.round(more.bottom)}`);
  if (more && innerHeight > innerWidth && more.height > innerHeight * (document.documentElement.classList.contains('huge-text') ? 0.5 : 0.45)) out.push(`the slip takes ${Math.round(more.height)} of ${innerHeight}`);
  const words = document.querySelector('.more > div')?.getBoundingClientRect();
  if (more && words && (words.bottom > (low ? more.bottom : Math.min(more.bottom, innerHeight)) + 1 || words.top < more.top - 1)) out.push('the slip is cut off');
  const about = document.querySelector('.placard:not([hidden])')?.getBoundingClientRect();
  if (about && (about.top < 0 || about.bottom > innerHeight + 1 || about.left < -1 || about.right > innerWidth + 1)) out.push(`the sheet is not in sight: ${Math.round(about.top)} to ${Math.round(about.bottom)}`);
  for (const e of document.querySelectorAll<HTMLElement>('.screen button, .screen .choice, .screen .choice label, .records li, .facts > div, .more *, .count')) {
    const b = e.getBoundingClientRect();
    if (b.width === 0) continue;
    const name = `${e.className} ${e.textContent}`.trim();
    // The names of the rooms go by sideways, if there are many.
    if ((b.left < -0.5 || b.right > innerWidth + 0.5) && !e.closest('.names.many')) out.push(`off the screen: ${name}`);
    if (e.matches('button, label') && (b.width < 44 || b.height < 44)) out.push(`too small: ${name} ${b.width}x${b.height}`);
    if (e.tagName !== 'SPAN' && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`cut off: ${name}`);
  }
  return out;
}

const PAGES = ['permits', 'mutations', 'looks', 'records', 'museum', 'settings'];
/** Every picture at the size of a computer takes long without a graphics card, so its pages are shared out. */
const partsOf = (screen: string): string[][] => (screen === 'pc' ? [PAGES.slice(0, 3), ['records', 'settings'], ['museum']] : [PAGES]);
/** Not scrollIntoViewIfNeeded: that waits for pictures every time. */
const scrollTo = (row: Locator): Promise<void> => row.evaluate((e) => e.scrollIntoView({ block: 'center' }));

for (const screen of pick('SCREEN', Object.keys(SCREENS))) {
  for (const lang of pick('TONGUE', screen === 'pc' ? ['it'] : ['en', 'it'])) {
    for (const [scene, part] of pick('SCENE', ['day']).flatMap((s) => partsOf(screen).map((p) => [s, p] as const))) {
      test(`the pages fit, ${screen} ${scene} ${lang}${part === PAGES ? '' : `, ${part.join(' and ')}`}`, async ({ browser }) => {
        // Large pictures take long without a graphics card.
        test.setTimeout(400_000);
        const { width, height, scale = 1, big = false, huge = false } = SCREENS[screen]!;
        const touch = width < 1000;
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? scale : 1, hasTouch: touch, isMobile: touch });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { ...SAVE, settings: { bigText: big, ...(huge && { text: 2 }) } });
        await eaten(page);
        await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}`);
        if (process.env['LETTERS']) await page.addStyleTag({ content: BROAD });
        const files = page.locator('.title .dossier');
        await expect(files).toHaveCount(6, { timeout: 60_000 });
        if (scene === 'night') await page.evaluate(() => ((window as never as { abyss: { game: { time: number } } }).abyss.game.time = 135));
        await page.waitForTimeout(800);
        const found: string[] = [];
        const look = async (where: string, picture = true): Promise<void> => {
          for (const line of await page.evaluate(trouble)) found.push(`${where}: ${line}`);
          if (shots && picture) await page.screenshot({ path: `shots/page-${screen}-${scene}-${lang}-${where}.png` });
        };
        for (const where of part) {
          await files.nth(PAGES.indexOf(where)).click();
          await expect(page.locator('.sheet')).toBeVisible();
          await look(where);
          for (const [n, tab] of (await page.getByRole('tab').all()).entries()) {
            await tab.click();
            await look(`${where}-${n}`, false);
          }
          if (where === 'museum') {
            for (const n of [0, 1, 2, 3, 4, 5]) {
              await page.locator('.hall').nth(n).click();
              await expect(page.locator('.names')).toBeVisible();
              await look(`${where}-${n}`, false);
              // Somebody, with a button for all the others, and something that is missing.
              for (const [k, one] of (n === 0 ? ['.card:not(.unknown)', '.card.unknown'] : []).entries()) {
                await page.locator(one).first().click();
                await look(`${where}-sheet-${k}`);
                if (screen !== 'pc') await page.locator('.placard .shut').click();
              }
              await page.locator('header .back').click();
            }
            await page.locator('.seek').click();
            await page.locator('.find').fill('a');
            await look(`${where}-search`);
            await page.locator('header .back').click();
          }
          // The last card tells about itself, and stays chosen.
          const last = page.locator('.card').last();
          if (await last.count()) {
            await last.click();
            await expect(last).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('.more strong')).toHaveText((await last.locator('b').textContent())!);
            await look(`${where}-end`);
          }
          if (where === 'records') {
            await page.getByRole('button', { name: lang === 'it' ? 'Attrazioni' : t('page.finds') }).click();
            await expect(page.locator('.finds-page')).toBeVisible();
            await look('finds');
            await page.locator('header .back').click();
            await expect(page.locator('.records-page')).toBeVisible();
          }
          if (where === 'settings') {
            // Every choice is a row of buttons, and every one of them can be tapped.
            await expect(page.locator('.screen select')).toHaveCount(0);
            for (const [n, row] of (await page.locator('.form .choice').all()).entries()) {
              await scrollTo(row);
              await look(`${where}-choice-${n}`);
            }
            await scrollTo(page.locator('.form .line').last());
            await look(`${where}-end`);
          }
          await page.locator('header .back').click();
        }
        expect(found).toEqual([]);
        expect(errors).toEqual([]);
        await context.close();
      });
    }
  }
}

test('a look is put on with a tap, and a locked one says what it takes', async ({ page }) => {
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), SAVE);
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await page.getByRole('button', { name: t('page.looks') }).click();
  const worn = (): Promise<string> => page.evaluate(() => (window as never as { abyss: { save: { look: string } } }).abyss.save.look);
  const before = await worn();
  await page.locator('.card.look.locked').first().click();
  expect(await worn()).toBe(before);
  await expect(page.locator('.more .measure')).toBeVisible();
  await page.locator('.card.look:not(.locked):not(.on)').first().click();
  expect(await worn()).not.toBe(before);
  await expect(page.locator('.card.look.on')).toHaveCount(1);
  await expect(page.locator('.more')).toContainText(t('looks.worn'));
});
