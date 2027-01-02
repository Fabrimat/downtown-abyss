/**
 * The city behind the title is the one that the next run begins in: it follows the name while somebody types, real
 * cities as well, and changes nothing else. With SHOTS=1 it takes a few pictures.
 */
import { expect, test, type Page } from '@playwright/test';
import { seedOfCity } from '../src/core/rng';
import { en } from '../src/lang/en';
import { it } from '../src/lang/it';
import { t } from './words';

interface Hook {
  mode: string;
  game: { seed: number; startX: number; startZ: number };
  save: object;
  museum: object;
}

const SHOTS = process.env['SHOTS'] !== undefined;
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const SLOW = { timeout: 120_000 };
test.describe.configure({ timeout: 400_000 });
test.use(PHONE);

const shot = async (page: Page, name: string): Promise<void> => void (SHOTS && (await page.screenshot({ path: `shots/titlecity-${name}.png` })));
const seed = (page: Page): Promise<number> => page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.seed);
const place = (page: Page): Promise<number[]> => page.evaluate(() => (({ seed, startX, startZ }) => [seed, startX, startZ])((window as never as { abyss: Hook }).abyss.game));
const books = (page: Page): Promise<string> => page.evaluate(() => (({ save, museum }) => JSON.stringify([save, museum, { ...localStorage }]))((window as never as { abyss: Hook }).abyss));

/** Opens the title, and writes down every city that is behind it from now on. */
async function open(page: Page, more = ''): Promise<{ errors: string[]; seen: () => Promise<number[]> }> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`./?debug&nosw&fixed=low&lang=en${more}`);
  await expect(page.locator('.title .primary')).toBeVisible(SLOW);
  await page.evaluate(() => {
    const all: number[] = ((window as never as { cities: number[] }).cities = []);
    const look = (): void => {
      const { seed } = (window as never as { abyss: Hook }).abyss.game;
      if (all.at(-1) !== seed) all.push(seed);
      requestAnimationFrame(look);
    };
    look();
  });
  return { errors, seen: () => page.evaluate(() => (window as never as { cities: number[] }).cities) };
}

test('it follows the name that is typed, and the run begins in it', async ({ page }) => {
  const { errors, seen } = await open(page);
  const first = await seed(page);
  const before = await books(page);
  await page.locator('.title .city').tap();
  await page.locator('#city-name').pressSequentially('Gravelton', { delay: 120 });
  await expect.poll(() => seed(page), SLOW).toBe(seedOfCity('Gravelton'));
  // Not one for every letter, and the slip is still open with what was written.
  expect(await seen()).toEqual([first, seedOfCity('Gravelton')]);
  await expect(page.locator('#city-name')).toHaveValue('Gravelton');
  expect(await books(page)).toBe(before);
  await expect(page.locator('.city-before')).toHaveCount(0);
  await shot(page, 'typed');

  // Who leaves without taking it over has the city from before again.
  await page.locator('.picker .shut').tap();
  await expect.poll(() => seed(page), SLOW).toBe(first);

  await page.locator('.title .city').tap();
  await page.locator('#city-name').fill('Gravelton');
  await page.locator('#city-name').press('Enter');
  await expect.poll(() => seed(page), SLOW).toBe(seedOfCity('Gravelton'));
  const there = await place(page);
  await page.locator('.title .primary').tap();
  await expect.poll(() => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode), SLOW).toBe('play');
  expect(await place(page)).toEqual(there);
  expect(errors).toEqual([]);
});

test('without a name it is the city that comes next, and taking the name away brings it back', async ({ page }) => {
  const { errors } = await open(page);
  const first = await place(page);
  await page.locator('.title .city').tap();
  await page.locator('#city-name').fill('Gravelton');
  await page.locator('#city-name').press('Enter');
  await expect.poll(() => seed(page), SLOW).toBe(seedOfCity('Gravelton'));
  await page.locator('.title .city').tap();
  await page.locator('.picker .stamp-card').filter({ has: page.locator('b').getByText(t('title.city_new'), { exact: true }) }).tap();
  await expect.poll(() => seed(page), SLOW).toBe(first[0]);
  await page.locator('.title .primary').tap();
  await expect.poll(() => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode), SLOW).toBe('play');
  expect(await place(page)).toEqual(first);
  expect(errors).toEqual([]);
});

test('a real city is there with its sources, once its map has come', async ({ page }) => {
  let offline = true;
  let asked = 0;
  await page.route(/messina-[^/]*\.json$/, (r) => {
    asked++;
    return offline ? r.abort() : r.continue();
  });
  const { errors } = await open(page);
  const first = await seed(page);
  await page.locator('.title .city').tap();
  await page.locator('#city-name').fill('Messina');
  await expect.poll(() => asked).toBe(1);
  await page.waitForTimeout(1500);
  // Without a connection the old one stays, and nothing is said about it here.
  expect([await seed(page), asked]).toEqual([first, 1]);
  await expect(page.locator('.picker')).toHaveCount(1);
  await expect(page.locator('.picker .cities')).toBeVisible();
  await expect(page.locator('.source')).toBeHidden();

  offline = false;
  await page.locator('#city-name').press('Enter');
  await expect.poll(() => seed(page), SLOW).toBe(seedOfCity('messina'));
  await expect(page.locator('.source')).toContainText('OpenStreetMap');
  // No paper lies under that line.
  const [papers, line] = await Promise.all(['.title', '.source'].map((q) => page.locator(q).boundingBox()));
  expect(papers!.y + papers!.height).toBeLessThanOrEqual(line!.y);
  await expect(page.locator('.city-before')).toHaveCount(0);
  // It begins in front of the cathedral, where everybody knows which city it is.
  const [, x, z] = await place(page);
  expect(Math.hypot(x! - 28, z! - 17)).toBeLessThan(45);
  await page.waitForTimeout(1000);
  await shot(page, 'messina');
  await page.locator('.title .primary').tap();
  // Messina is large: one says where to begin.
  await page.getByRole('radio', { name: t('title.at_duomo') }).tap();
  await expect.poll(() => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode), SLOW).toBe('play');
  expect(await seed(page)).toBe(seedOfCity('messina'));
  expect(errors).toEqual([]);
});

test('Enter counts as well while the first try for the map is still failing', async ({ page }) => {
  let fail = (): void => {};
  let asked = 0;
  await page.route(/gent-[^/]*\.json$/, async (r) => {
    if (++asked > 1) return r.continue();
    await new Promise<void>((done) => (fail = done));
    return r.abort();
  });
  const { errors } = await open(page);
  await page.locator('.title .city').tap();
  await page.locator('#city-name').fill('Gent');
  await expect.poll(() => asked, SLOW).toBe(1);
  await page.locator('#city-name').press('Enter');
  await expect(page.locator('.picker')).toHaveCount(0);
  fail();
  await expect.poll(() => asked, SLOW).toBe(2);
  await expect.poll(() => seed(page), SLOW).toBe(seedOfCity('gent'));
  expect(errors).toEqual([]);
});

test('with less movement it changes at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { errors } = await open(page);
  await page.evaluate(() => {
    new MutationObserver((all) => {
      if (all.some((m) => [...m.addedNodes].some((n) => n instanceof Element && n.matches('.city-before')))) document.body.dataset['faded'] = '';
    }).observe(document.getElementById('app')!, { childList: true });
  });
  await page.locator('.title .city').tap();
  await page.locator('#city-name').fill('Gravelton');
  await expect.poll(() => seed(page), SLOW).toBe(seedOfCity('Gravelton'));
  await expect(page.locator('body')).not.toHaveAttribute('data-faded');
  expect(errors).toEqual([]);
});

/** An address written out, as no text of a menu may show one. */
const ADDRESS = /https?:|www\.|\b[\w-]+\.(com|org|net|it|be|work|dev)\b/i;
/** What a source says, and the short line of it. */
const SOURCE = /OpenStreetMap|CC BY|ODbL|Regione Siciliana|Digitaal Vlaanderen/;
/** Everything that can be seen, or only the current page. */
const seen = (page: Page, what = 'body'): Promise<string> => page.locator(what).innerText();

for (const city of ['messina', 'gent'] as const) {
  for (const lang of ['en', 'it'] as const) {
    test(`in ${city} the sources are in the menu only, as links (${lang})`, async ({ page }) => {
      // Without a graphics card a real city takes long.
      test.setTimeout(900_000);
      const words = { en, it }[lang];
      const sheet = page.locator('.screen.on .sources');
      const links = sheet.locator('a');
      const all = async (): Promise<void> => {
        await expect(links.first()).toBeVisible();
        for (const a of await links.all()) {
          await expect(a).toHaveAttribute('href', /^https:/);
          await expect(a).toHaveAttribute('target', '_blank');
          expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
        }
        for (const licence of city === 'messina' ? [/odbl/, /licenses\/by\/4/, /openstreetmap\.org\/copyright/, /downtown-abyss\/issues/] : [/odbl/, /modellicentie/, /openstreetmap\.org\/copyright/]) {
          expect((await links.evaluateAll((l) => l.map((a) => (a as HTMLAnchorElement).href))).join(' ')).toMatch(licence);
        }
        expect(await seen(page, '.screen.on')).not.toMatch(ADDRESS);
        await links.first().focus();
        await expect(links.first()).toBeFocused();
      };
      await page.setViewportSize({ width: 640, height: 360 });
      await page.goto(`./?debug&nosw&fixed=low&lang=${lang}&place=${city}`);

      // From the title.
      await expect(page.locator('.source')).toContainText('OpenStreetMap', SLOW);
      await page.locator('.title .settings').tap();
      expect(await seen(page, '.screen.on')).not.toMatch(ADDRESS);
      await page.locator('.to-sources button').tap();
      await all();
      await shot(page, `sources-${city}-${lang}`);
      await page.locator('.screen.on .back').tap();
      await page.locator('.screen.on .back').tap();

      // During the run: no line, no title of the city, no source, neither on the map.
      await page.locator('.title .primary').tap(SLOW);
      // Messina is large: one says where to begin.
      if (city === 'messina') await page.getByRole('radio', { name: words.title.at_duomo as string }).tap(SLOW);
      await expect.poll(() => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode), SLOW).toBe('play');
      await page.waitForTimeout(3000);
      await expect(page.locator('.source')).toBeHidden();
      expect(await seen(page)).not.toMatch(SOURCE);
      await expect(page.locator('.notice', { hasText: city === 'messina' ? 'Messina' : /Gent|Gand/ })).toHaveCount(0);
      await page.locator(`[aria-label="${words.hud.map}"]`).first().tap();
      await page.locator('.map-key').tap();
      await expect(page.locator('.source')).toBeHidden();
      expect(await seen(page)).not.toMatch(SOURCE);
      await page.locator('.map-legend header button').tap();
      await page.locator('.map-close').tap();
      await page.keyboard.press('Escape');

      // From the pause.
      await expect(page.locator('.screen.on')).toBeVisible();
      await expect(page.locator('.source')).toBeHidden();
      await page.locator('.screen.on').getByRole('button', { name: words.sources.title as string }).tap();
      await all();
      await expect(sheet.locator('section')).toHaveCount(1);
    });
  }
}
