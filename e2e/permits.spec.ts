/** Permits: earned while playing, found on their page, and taken along to another device. */
import { expect, test, type Page } from '@playwright/test';
import { WORLD } from '../src/save';

interface Hook {
  mode: string;
  advance(seconds: number, dt?: number, draw?: boolean): void;
  game: { hole: { r: number }; mass: number; hunger: number; score: number; counts: Record<string, number> };
  save: { permits: Record<string, number>; totals: { runs: number }; settings: { city: string } };
}

const read = <T>(page: Page, f: (a: Hook) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.abyss)`);

/** As an older version left it, but in the world of today: a new map would be the first thing to tell. */
const OLD = {
  version: 1,
  settings: { city: 'Gravelton' },
  records: [],
  relaxed: [{ score: 4_078_243, time: 7300, radius: 14.4, city: '', world: WORLD }],
  totals: { runs: 9, time: 9000, meals: 30, bestRadius: 4, bestDay: 3, downs: 2, corks: 1, swallowed: { people: 2108, vehicles: 700 } },
  world: WORLD,
  taught: true,
};

/** Only the first time: later loads find what the game has written itself. */
const seed = (page: Page): Promise<unknown> =>
  page.addInitScript((s) => {
    if (localStorage.getItem('downtown-abyss') === null) localStorage.setItem('downtown-abyss', JSON.stringify(s));
  }, OLD);

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

const OTHERS = ['.gulp', '.round.pause', '.round.chart', '.file', '.tally', '.notices > div:first-child', '.diet', '.course'];

const total = (page: Page) => page.locator('.permit-total b');

/** Every system has its own letters. These are wider and taller than most. */
const BROAD = `
  @font-face { font-family: Broad; src: local('Liberation Sans'), local('DejaVu Sans'); size-adjust: 112%; ascent-override: 105%; descent-override: 32%; }
  :root { --font: Broad, sans-serif; }`;

for (const [name, size] of [
  ['portrait', { width: 390, height: 844 }],
  ['landscape', { width: 844, height: 390 }],
  ['a small phone with larger text', { width: 360, height: 640 }],
  ['a small phone on its side with larger text', { width: 667, height: 375 }],
  ['a small phone with larger, broad text', { width: 360, height: 640 }],
  ['a small phone on its side with larger, broad text', { width: 667, height: 375 }],
] as const) {
  test(`a new stamp shows at the edge and covers nothing, ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    if (name.includes('larger')) await page.addInitScript(() => localStorage.getItem('downtown-abyss') ?? localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, settings: { bigText: true } })));
    await page.goto('./?debug&nosw&fixed=low&seed=7');
    if (name.includes('broad')) await page.addStyleTag({ content: BROAD });
    await page.getByRole('button', { name: 'Open up' }).tap();
    await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
    // With a course set there is one more button.
    await page.evaluate(() => (document.querySelector<HTMLElement>('.course')!.hidden = false));
    await read(page, (a) => {
      a.game.counts['vehicles'] = 25;
      a.game.counts['people'] = 60;
      // Does not depend on how fast this machine draws.
      a.advance(0.7, 1 / 30, false);
    });
    const slip = page.locator('.grant');
    await expect(slip).toContainText('permits stamped');
    // All in one moment, once the slips have come to rest: they do not stay for long.
    const boxes = await page.evaluate(async (others) => {
      const e = document.querySelector('.grant')!;
      await Promise.all(document.querySelector('.notices')!.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
      const box = (n: Element): { x: number; y: number; right: number; bottom: number } => {
        const { x, y, right, bottom } = n.getBoundingClientRect();
        return { x, y, right, bottom };
      };
      return { slip: box(e), others: others.map((o) => box(document.querySelector(o)!)) };
    }, OTHERS);
    const { slip: a } = boxes;
    expect(a.right, 'the slip is on the screen').toBeGreaterThan(a.x);
    expect(a.x).toBeGreaterThanOrEqual(0);
    boxes.others.forEach((b, k) => expect(a.x >= b.right || b.x >= a.right || a.y >= b.bottom || b.y >= a.bottom, `the slip covers ${OTHERS[k]}`).toBe(true));
    // The hole sits a little below the middle, and its rim reaches up to here when it is large.
    expect(a.right < size.width / 2 - 90 || a.bottom < size.height * 0.45, `the slip ends at ${a.right}, ${a.bottom}`).toBe(true);
    await page.screenshot({ path: `shots/permit-slip-${name.replace(/\W+/g, '-')}.png` });
    await expect(slip).toBeHidden();
    expect(await read(page, (a) => [a.save.permits['vehicles'], a.save.permits['people']])).toEqual([1, 1]);
    // They are on the page behind the pause button too, and survive a reload in the middle of the run.
    await page.getByRole('button', { name: 'Pause' }).tap();
    await page.getByRole('button', { name: 'Permits' }).tap();
    await expect(page.locator('.permit', { hasText: 'Free parking' })).toContainText('25 of 500');
    const before = await total(page).textContent();
    await page.getByRole('button', { name: 'Back' }).tap();
    await expect(page.getByRole('button', { name: 'Keep eating' })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Permits' }).tap();
    await expect(total(page)).toHaveText(before!);
  });
}

test('earlier runs count, and sealed files keep their secret', async ({ page }) => {
  await seed(page);
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await expect(page.locator('.news')).toContainText('for your earlier runs');
  await page.getByRole('button', { name: 'Permits' }).tap();
  await expect(page.locator('.permit', { hasText: 'Rateable value' })).toContainText('4,078,243 of 20,000,000');
  await expect(page.locator('.permit', { hasText: 'Rateable value' }).getByLabel('3 of 4 stamps')).toBeVisible();
  await expect(page.locator('.permit.shut')).toHaveCount(7);
  await expect(page.locator('.screen')).not.toContainText('Meat-free Monday');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'shots/permit-page.png' });
  // Said once.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open up' })).toBeVisible();
  await expect(page.locator('.news')).toHaveCount(0);
});

test('all progress moves to another device as a text, and can be thrown away', async ({ page, browser, baseURL }) => {
  await seed(page);
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  const progress = async (p: Page): Promise<void> => {
    await p.getByRole('button', { name: 'Settings' }).tap();
    await p.locator('.line', { hasText: 'Progress' }).getByRole('button', { name: 'Open' }).tap();
  };
  await progress(page);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as file' }).tap()]);
  const path = await file.path();
  await page.screenshot({ path: 'shots/permit-progress.png' });
  // One city at a time is enough for a machine without a graphics card. This one still holds the file.
  await page.goto('about:blank');

  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const there = await other.newPage();
  await there.goto(`${baseURL}?debug&nosw&fixed=low&seed=7`);
  await progress(there);
  const text = there.getByLabel('Text with your progress');
  await text.fill('ABYSS1:half');
  await there.getByRole('button', { name: 'Use this text' }).tap();
  await expect(there.getByRole('status')).toContainText('not a complete copy');
  await there.locator('input[type=file]').setInputFiles(path);
  await expect(there.locator('.slip')).toContainText('9 runs, best 4,078,243');
  await there.screenshot({ path: 'shots/permit-replace.png' });
  // The safe answer changes nothing.
  await there.getByRole('button', { name: 'Keep what I have' }).tap();
  expect(await read(there, (a) => a.save.totals.runs)).toBe(0);
  await there.locator('input[type=file]').setInputFiles(path);
  await there.getByRole('button', { name: 'Replace it' }).tap();
  await expect(there.locator('.permit', { hasText: 'Rateable value' })).toContainText('4,078,243');
  await there.reload();
  expect(await read(there, (a) => [a.save.totals.runs, a.save.permits['score'], a.save.settings.city])).toEqual([9, 3, 'Gravelton']);

  await progress(there);
  await there.getByRole('button', { name: 'Delete all progress' }).tap();
  await there.getByRole('button', { name: 'Delete it' }).tap();
  await expect(there.getByRole('button', { name: 'Open up' })).toBeVisible();
  await there.reload();
  expect(await read(there, (a) => [a.save.totals.runs, Object.keys(a.save.permits).length, a.save.settings.city])).toEqual([0, 0, 'Gravelton']);
  await other.close();
});
