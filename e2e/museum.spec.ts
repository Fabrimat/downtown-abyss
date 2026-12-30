/**
 * The museum: six halls, what was eaten stands in them and can be turned, what is missing is only a
 * shape, and all of it comes from the one connection to the graphics card that the city has. Back
 * always leads to where one was. SHOTS=1 also takes pictures to shots/museum-*.png, and SCREEN,
 * TONGUE, THEME and HALL pick some of them.
 */
import { expect, test, type Page } from '@playwright/test';
import { thingSize } from '../src/lang';
import { COUNTED, HALLS, MUSEUM_KEY, PIECES, ROOMS, type Hall } from '../src/museum';
import { WORLD } from '../src/save';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { t } from './words';

const shots = process.env['SHOTS'] !== undefined;
const pick = (name: string, all: readonly string[]): readonly string[] => process.env[name]?.split(',') ?? all;

const SCREENS: Record<string, { width: number; height: number; scale?: number; text?: number }> = {
  phone: { width: 390, height: 740, scale: 2 },
  small: { width: 320, height: 568, scale: 2 },
  side: { width: 844, height: 390, scale: 2 },
  huge: { width: 390, height: 844, scale: 2, text: 2 },
  pc: { width: 1440, height: 860 },
};

const SAVE = { version: 1, world: WORLD, taught: true, totals: { runs: 9, time: 9000 } };
/** Two of three kinds of every room, some of them new. */
const some = PIECES.filter((_, k) => k % 3 !== 1);
const kinds = Object.fromEntries(some.map((p, k) => [p.key, [1 + ((k * 37) % 240), '2026-12-28', 'Lower Subsidence', k % 40 === 7 ? 1 : 0]]));
const MUSEUM = { v: 1, opened: '2026-12-01', late: true, kinds };
const NEW = PIECES.filter((p) => kinds[p.key]?.[3] === 1);
const of = (hall: Hall) => PIECES.filter((p) => HALLS[hall].rooms.includes(p.room));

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
          [...document.querySelectorAll<HTMLCanvasElement>('.museum-page canvas')]
            .filter((c) => {
              const b = c.getBoundingClientRect();
              return b.width > 0 && b.bottom > 0 && b.top < innerHeight;
            })
            .every((c) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 200)),
        ),
      { timeout: 90_000 },
    )
    .toBe(true);

const museum = (page: Page): Promise<void> => page.getByRole('button', { name: t('page.museum') }).click();
const enter = (page: Page, hall: Hall): Promise<void> => page.locator('.hall').filter({ hasText: t(`museum.hall_${hall}`) }).click();
const back = (page: Page): Promise<void> => page.getByRole('button', { name: t('page.back') }).click();
const large = (page: Page): Promise<string> => page.locator('.placard .large canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
const spot = (page: Page): Promise<number> => page.locator('.list').evaluate((e) => e.scrollTop);
const card = (page: Page, key: ArchKey) => page.locator('.card').filter({ has: page.locator('b').getByText(t(`thing.${key}`), { exact: true }) });

test('what was eaten can be turned, and what is missing keeps its name to itself', async ({ page }) => {
  const errors = await open(page);
  await museum(page);
  await expect(page.locator('.museum-page .count')).toContainText(t('museum.of', { all: COUNTED.length }));
  await expect(page.locator('.hall')).toHaveCount(6);
  await enter(page, 'wheels');
  await drawn(page);
  const here = of('wheels');
  await expect(page.locator('.card')).toHaveCount(here.length);
  await expect(page.locator('.museum-page .count')).toHaveText(t('permits.of', { n: here.filter((p) => p.key in kinds).length, all: here.length }));

  const eaten = here.find((p) => p.key in kinds)!;
  await card(page, eaten.key).click();
  const about = page.locator('.placard');
  await expect(about).toContainText(t(`thing.${eaten.key}`));
  await expect(about).toContainText(t(`piece.${eaten.key}`));
  await expect(about).toContainText('Lower Subsidence');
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

  const missing = here.find((p) => !(p.key in kinds))!;
  await page.locator('.card.unknown').first().click();
  await expect(about).toContainText(t('museum.unknown'));
  await expect(about).toContainText(t(`museum.hint_${missing.hint}`));
  // As a whole: a bicycle is missing while one with a child seat stands beside it.
  const named = (key: ArchKey) => page.locator('.museum-page').getByText(t(`thing.${key}`), { exact: true });
  await expect(named(eaten.key)).not.toHaveCount(0);
  await expect(named(missing.key)).toHaveCount(0);
  await expect(stand).toHaveCount(0);

  // The city has the only one.
  expect(await page.evaluate(() => (window as never as { cards: Set<unknown> }).cards.size)).toBe(1);
  expect(errors).toEqual([]);
});

test('on a phone back leads from the sheet to the same place in the list, then to the entrance, and then out', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  const errors = await open(page);
  await museum(page);
  // All six halls are there at once, each with three whole things at its door.
  const high = page.viewportSize()!.height;
  for (const hall of await page.locator('.hall').all()) expect((await hall.boundingBox())!.y + (await hall.boundingBox())!.height).toBeLessThanOrEqual(high);
  expect(await page.locator('.hall').evaluateAll((all) => all.flatMap((h) => [...h.querySelectorAll('canvas')].filter((c) => c.getBoundingClientRect().left < h.getBoundingClientRect().left - 0.5 || c.getBoundingClientRect().right > h.getBoundingClientRect().right + 0.5)).length)).toBe(0);

  await enter(page, 'water');
  // Whatever helps to find the way takes at most a quarter of the screen, and three rows are in sight.
  const list = (await page.locator('.list').boundingBox())!;
  expect(list.height).toBeGreaterThan(high * 0.75);
  expect(await page.locator('.card').evaluateAll((all) => new Set(all.map((c) => c.getBoundingClientRect()).filter((b) => b.bottom <= innerHeight - 60).map((b) => Math.round(b.top))).size)).toBeGreaterThanOrEqual(3);

  const names = page.getByRole('navigation', { name: t('museum.rooms') });
  await names.getByRole('button', { name: t('museum.tab_port') }).click();
  await expect(names.locator('[aria-current]')).toContainText(t('museum.tab_port'));
  await expect(page.getByRole('heading', { name: t('museum.room_port') })).toBeInViewport();
  const at = await spot(page);
  expect(at).toBeGreaterThan(500);
  // The sheet lies over the list, and nothing below it moves or can be reached.
  await page.locator('.card').filter({ hasNotText: 'qqq' }).nth(PIECES.filter((p) => p.room === 'rail').length + 4).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.locator('.list').evaluate((e: HTMLElement) => e.inert)).toBe(true);
  expect(await spot(page)).toBe(at);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await spot(page)).toBe(at);
  // The list goes along with whoever leafs through it.
  await page.locator('.card').nth(PIECES.filter((p) => p.room === 'rail').length + 4).click();
  for (let k = 0; k < 9; k++) await page.getByRole('button', { name: t('museum.after') }).click();
  await page.getByRole('button', { name: t('museum.shut') }).click();
  await expect(page.locator('.card[aria-current]')).toBeInViewport();
  await expect(page.locator('.card[aria-current]')).toBeFocused();
  const later = await spot(page);
  await back(page);
  await expect(page.locator('.hall')).toHaveCount(6);
  await enter(page, 'water');
  expect(await spot(page)).toBe(later);
  await back(page);
  await back(page);
  await expect(page.locator('.title .dossier')).toHaveCount(6);
  expect(errors).toEqual([]);
});

test('the filter keeps the focus and the room', async ({ page }) => {
  const errors = await open(page);
  await museum(page);
  await enter(page, 'wheels');
  const here = of('wheels');
  const have = here.filter((p) => p.key in kinds).length;
  await page.getByRole('button', { name: t('museum.room_lorries') }).click();
  const show = page.getByRole('radiogroup', { name: t('museum.show') });
  await show.locator('input[value="all"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.card')).toHaveCount(have);
  await expect(show.locator('input[value="eaten"]')).toBeFocused();
  await expect(page.getByRole('heading', { name: t('museum.room_lorries') })).toBeInViewport();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.card.unknown')).toHaveCount(here.length - have);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.card')).toHaveCount(here.length);
  expect(errors).toEqual([]);
});

for (const [width, height] of [[390, 740], [844, 390], [1000, 560]] as const)
  test(`however many rooms have something new, their names can be read and reached, ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const all = Object.fromEntries(PIECES.map((p) => [p.key, [1, '2026-12-28', 'Lower Subsidence', 1]]));
    const errors = await open(page, '', {}, { ...MUSEUM, kinds: all });
    await museum(page);
    await page.locator('.walk').click();
    if (width < 1000) await page.getByRole('button', { name: t('museum.shut') }).click();
    const names = page.getByRole('navigation', { name: t('museum.rooms') }).locator('.way:not(.of-hall)');
    await expect(names).toHaveCount(ROOMS.length);
    expect(await names.evaluateAll((row) => row.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent))).toEqual([]);
    // As somebody does it: a click would bring the name into sight by itself, also where nobody can scroll.
    await expect(names.last()).not.toBeInViewport();
    const row = (await page.locator('.names').boundingBox())!;
    await page.mouse.move(row.x + 40, row.y + 20);
    await page.mouse.wheel(width < height ? 4000 : 0, width < height ? 0 : 4000);
    await expect(names.last()).toBeInViewport({ ratio: 0.99 });
    const at = (await names.last().boundingBox())!;
    await names.last().click();
    await expect(names.last()).toHaveAttribute('aria-current', 'true');
    if (width > height) expect((await names.last().boundingBox())!.y).toBeCloseTo(at.y, 0);
    expect(errors).toEqual([]);
  });

test('on a wide screen the halls stay where they are when another one is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors = await open(page);
  await museum(page);
  await enter(page, 'living');
  const halls = page.locator('.way.of-hall');
  const tops = (): Promise<number[]> => halls.evaluateAll((row) => row.map((b) => Math.round(b.getBoundingClientRect().top)));
  await expect(halls).toHaveCount(6);
  const before = await tops();
  await halls.nth(3).click();
  await expect(halls.nth(3)).toHaveAttribute('aria-current', 'page');
  expect(await tops()).toEqual(before);
  expect(errors).toEqual([]);
});

test('one way leads through everything new, and it is new until somebody has looked at it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  const errors = await open(page);
  await museum(page);
  expect(NEW.length).toBeGreaterThan(2);
  await page.getByRole('button', { name: t('museum.news', { n: NEW.length }) }).click();
  const about = page.getByRole('dialog');
  const names: string[] = [];
  for (let k = 1; k <= NEW.length; k++) {
    await expect(about.locator('.where')).toContainText(t('permits.of', { n: k, all: NEW.length }));
    names.push((await about.locator('strong').textContent())!);
    if (k < NEW.length) await about.getByRole('button', { name: t('museum.after') }).click();
  }
  expect(names.sort()).toEqual(NEW.map((p) => t(`thing.${p.key}`)).sort());
  await about.getByRole('button', { name: t('museum.done') }).click();
  await expect(page.locator('.hall')).toHaveCount(6);
  await expect(page.locator('.tag.new, .walk')).toHaveCount(0);
  const left = await page.evaluate((key) => (JSON.parse(localStorage[key] as string) as typeof MUSEUM).kinds, MUSEUM_KEY);
  for (const p of NEW) expect(left[p.key]![3], p.key).toBe(0);
  expect(errors).toEqual([]);
});

test('the search finds what was eaten by its name, and says nothing about what was not', async ({ page }) => {
  const errors = await open(page);
  await museum(page);
  await page.getByRole('button', { name: t('museum.search') }).click();
  const field = page.getByRole('textbox', { name: t('museum.search') });
  await expect(field).toBeFocused();
  const eaten = PIECES.find((p) => p.key in kinds)!;
  const missing = PIECES.find((p) => !(p.key in kinds))!;
  await field.fill(t(`thing.${eaten.key}`).toUpperCase());
  await expect(card(page, eaten.key)).toHaveCount(1);
  await field.fill(t(`thing.${missing.key}`));
  await expect(card(page, missing.key)).toHaveCount(0);
  await field.fill('zzz');
  await expect(page.getByText(t('museum.search_none'))).toBeVisible();
  await back(page);
  await expect(page.locator('.hall')).toHaveCount(6);
  expect(errors).toEqual([]);
});

test('in Italian the kinds of people have names for anybody, and the older words still find them', async ({ page }) => {
  // Eaten for certain, whatever other pieces there are.
  const errors = await open(page, '&lang=it', {}, { ...MUSEUM, kinds: { ...kinds, worker: [3, '2026-12-28', 'Lower Subsidence', 0] } });
  await page.locator('.title .dossier').nth(4).click();
  await page.locator('.seek').click();
  for (const word of ['impiegato', 'Impiegata', 'ufficio']) {
    await page.locator('.find').fill(word);
    await expect(page.locator('.card b').getByText('In ufficio', { exact: true })).toHaveCount(1);
  }
  await expect(page.locator('.museum-page').getByText(/impiegat/i)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a kind of people has many faces', async ({ page }) => {
  const errors = await open(page, '', {}, { ...MUSEUM, kinds: { person: [3, '2026-12-28', 'Lower Subsidence', 0] } });
  await museum(page);
  await enter(page, 'living');
  await expect(page.getByText(t('museum.people_note'))).toBeVisible();
  await card(page, 'person').click();
  await drawn(page);
  const seen = new Set([await large(page)]);
  const count = await page.locator('.museum-page .count').textContent();
  for (let k = 2; k < 8; k++) {
    await page.getByRole('button', { name: t('museum.other') }).click();
    await expect.poll(async () => seen.has(await large(page))).toBe(false);
    await drawn(page);
    seen.add(await large(page));
    await expect(page.locator('.other [role=status]')).toHaveText(t('museum.other_now', { n: k }));
  }
  expect(seen.size).toBe(7);
  // Nobody has found more for it.
  await expect(page.locator('.museum-page .count')).toHaveText(count!);
  expect(errors).toEqual([]);
});

test('sizes and counts are drawn at the same place for everything, and said as plain sentences', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const day = '2026-12-28';
  const errors = await open(page, '', { motion: 'reduced' }, { ...MUSEUM, kinds: { person: [3, day, 'Lower Subsidence', 0], cow: [123456, day, 'Lower Subsidence', 0], tree: [1, '', '', 0] } });
  const unknown = page.locator('.card.unknown').first();
  await museum(page);
  await enter(page, 'living');
  const heights = new Set<number>();
  for (const key of ['person', 'cow', 'tree'] as const) {
    await card(page, key).click();
    const about = page.locator('.placard');
    await expect(about.locator('strong')).toHaveText(t(`thing.${key}`));
    heights.add(Math.round((await about.locator('strong').boundingBox())!.y));
    // The thing and what stands beside it are in the drawing, and nothing of it is read out.
    await expect(about.locator('.drawing canvas')).toHaveCount(2);
    await drawn(page);
    await expect(about.locator('.eaten-stamp')).toHaveCount(1);
    await expect(about.locator('.find-label')).toBeVisible({ visible: key !== 'tree' });
    for (const part of await about.locator('.measured, .eaten-stamp, .find-label').all()) await expect(part).toHaveAttribute('aria-hidden', 'true');
    // Whoever listens hears all of it.
    const { w, h, d } = ARCH[key];
    const heard = await about.ariaSnapshot();
    expect(heard).toContain(key === 'person' ? t('museum.tall', { high: thingSize(h) }) : t('museum.size', { long: thingSize(Math.max(w, d)), high: thingSize(h) }));
    expect(heard).toContain(t('museum.times', { n: { person: 3, cow: 123456, tree: 1 }[key] }));
    if (key !== 'tree') expect(heard).toContain('Lower Subsidence');
    // Nothing sticks out of the sheet at its sides.
    const sheet = (await about.boundingBox())!;
    for (const part of await about.locator('.metres:not(.none), .eaten-stamp, .find-label:not(.none)').all()) {
      const box = (await part.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(sheet.x);
      expect(box.x + box.width).toBeLessThanOrEqual(sheet.x + sheet.width);
    }
    await page.keyboard.press('Escape');
    await expect(about).toBeHidden();
  }
  // What is missing has a size as well, but nobody knows it yet.
  await unknown.click();
  await expect(page.locator('.placard strong')).toHaveText(t('museum.unknown'));
  heights.add(Math.round((await page.locator('.placard strong').boundingBox())!.y));
  await expect(page.locator('.placard .metres')).toHaveText(['?', '?']);
  expect(heights.size).toBe(1);

  // The drawing of something long reaches over it, and it can be turned nevertheless.
  await page.keyboard.press('Escape');
  await card(page, 'cow').click();
  const over = await page.locator('.placard [role=slider]').evaluate((e) => {
    const b = e.getBoundingClientRect();
    return [0.2, 0.5, 0.9].map((y) => e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height * y)));
  });
  expect(over).toEqual([true, true, true]);
  expect(errors).toEqual([]);
});

const LOW = [[568, 320], [640, 360], [844, 390]].flatMap(([width, height]) => [1, 1.25, 2].map((text) => ({ width: width!, height: height!, text })));
for (const { width, height, text } of LOW) {
  test(`on a low screen sideways nothing covers anything, ${width} x ${height}, letters ${text} times as large`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const day = '2026-12-28';
    const errors = await open(page, '', { motion: 'reduced', text }, { ...MUSEUM, kinds: { person: [3, day, 'Lower Subsidence', 0], cow: [12, day, 'Lower Subsidence', 0] } });
    await museum(page);
    await enter(page, 'living');
    const tops = new Set<number>();
    for (const key of ['person', 'cow'] as const) {
      await card(page, key).click();
      const about = page.locator('.placard');
      await expect(about.locator('strong')).toHaveText(t(`thing.${key}`));
      const picture = (await about.locator('.exhibit.large').boundingBox())!;
      tops.add(Math.round(picture.y));
      const room = (await about.locator('.where').boundingBox())!;
      const below = (await about.locator('.leaves').boundingBox())!;
      expect(picture.y).toBeGreaterThanOrEqual(room.y + room.height);
      expect(picture.y + picture.height).toBeLessThanOrEqual(below.y);
      // The name and at least one line of the joke.
      const words = (await about.locator('.telling').boundingBox())!;
      const joke = (await about.locator('.telling > :nth-child(2)').boundingBox())!;
      expect(Math.min(words.y + words.height, below.y)).toBeGreaterThanOrEqual(joke.y + 20);
      // What is not drawn is written.
      await expect(about.locator('.eaten-stamp')).toBeVisible({ visible: text === 1 });
      await expect(about.locator('.measured')).toBeVisible({ visible: text === 1 });
      const written = (await about.locator('.telling .large-as').boundingBox())!;
      if (text === 1) expect(written.height).toBeLessThan(2);
      else expect(written.height).toBeGreaterThan(10);
      for (const part of await about.locator('.metres:not(.none):visible, .sizes .btn').all()) {
        const box = (await part.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(picture.y + picture.height - 8);
        expect(box.y + box.height).toBeLessThanOrEqual(below.y);
        expect(box.x + box.width).toBeLessThanOrEqual(words.x);
      }
      // The height can be read beside the button for somebody else.
      if (key === 'person' && text === 1) {
        const high = (await about.locator('.metres.tall').boundingBox())!;
        const other = (await about.locator('.sizes .btn').boundingBox())!;
        expect(other.y).toBeGreaterThanOrEqual(high.y + high.height - 4);
      }
      await page.keyboard.press('Escape');
      await expect(about).toBeHidden();
    }
    expect(tops.size).toBe(1);
    expect(errors).toEqual([]);
  });
}

test('a run fills it, and the pause leads there and back', async ({ page }) => {
  const errors = await open(page, '&auto&mass=60', {}, null);
  const known = (): Promise<string[]> => page.evaluate(() => Object.keys((window as never as { abyss: { museum: { kinds: object } } }).abyss.museum.kinds));
  await expect.poll(async () => (await known()).length, { timeout: 120_000 }).toBeGreaterThan(2);
  await page.getByRole('button', { name: t('hud.pause'), exact: true }).click();
  const eaten = await known();
  await museum(page);
  await expect(page.locator('.museum-page .count')).toContainText(String(COUNTED.filter((p) => eaten.includes(p.key)).length));
  await back(page);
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
          const take = async (what: string): Promise<void> => {
            await drawn(page);
            await page.screenshot({ path: `shots/museum-${screen}-${lang}-${theme}-${what}.png` });
          };
          await page.locator('.title .dossier').nth(4).click();
          await take('entrance');
          for (const hall of pick('HALL', Object.keys(HALLS)) as Hall[]) {
            await page.locator('.hall').nth(Object.keys(HALLS).indexOf(hall)).click();
            await take(hall);
            await page.locator('.card:not(.unknown)').nth(hall === 'living' ? 0 : 5).click();
            await take(`${hall}-thing`);
            if (hall === 'living') {
              await page.locator('.other button').click();
              await page.locator('.other button').click();
              await take('someone');
            }
            await page.keyboard.press('Escape');
            if (touch) await page.keyboard.press('Escape');
          }
          await page.locator('.seek').click();
          await page.locator('.find').fill(lang === 'it' ? 'casa' : 'house');
          await take('search');
          await page.keyboard.press('Escape');
          await page.locator('.walk').click();
          await take('news');
          await context.close();
        });

test('no room was forgotten', () => {
  expect(Object.values(HALLS).flatMap((h) => h.rooms).length).toBe(ROOMS.length);
});
