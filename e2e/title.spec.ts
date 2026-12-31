/**
 * The title screen on all kinds of screens: the hole can be seen, the way into the game is in
 * reach, and nothing runs off the side. SHOTS=1 also takes pictures to shots/title-*.png, and
 * SCREEN=phone,side, SCENE=day,night,snow and TONGUE=en,it pick some of them.
 */
import { expect, test } from '@playwright/test';
import { WORLD } from '../src/save';
import { t } from './words';

interface Hook {
  mode: string;
  advance(seconds: number, dt?: number, draw?: boolean): void;
  game: { time: number; score: number; hole: { x: number; z: number; r: number } };
  view: { project(x: number, y: number, z: number, out: { x: number; y: number }): boolean };
}

const SCREENS: Record<string, { width: number; height: number; scale?: number; big?: boolean; huge?: boolean }> = {
  phone: { width: 390, height: 844, scale: 2 },
  huge: { width: 390, height: 844, scale: 2, huge: true },
  sidehuge: { width: 844, height: 390, scale: 2, huge: true },
  small: { width: 320, height: 568, scale: 2, big: true },
  side: { width: 844, height: 390, scale: 2 },
  sidebig: { width: 667, height: 375, scale: 2, big: true },
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1366, height: 768 },
  pc: { width: 1600, height: 900 },
  window: { width: 720, height: 600 },
  turned: { width: 1200, height: 1920 },
};
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const SCENES: Record<string, { season: string; clock?: number; world?: number; agent?: string }> = {
  day: { season: 'spring' },
  // Whoever played on the old map finds a slip with news.
  news: { season: 'summer', world: 1 },
  // On Android there is a card that offers to install the game.
  offer: { season: 'spring', agent: ANDROID },
  night: { season: 'autumn', clock: 135 },
  snow: { season: 'winter' },
};

const pick = (name: string, all: string[]): string[] => process.env[name]?.split(',') ?? all;
const shots = process.env['SHOTS'] !== undefined;

const SAVE = {
  version: 1,
  world: WORLD,
  taught: true,
  records: [{ score: 482_310, time: 900, radius: 21, city: 'Gravelton', world: WORLD }],
  relaxed: [{ score: 96_400, time: 1500, radius: 12, city: '', world: WORLD }],
  totals: { runs: 41, time: 30_000, meals: 9000, bestRadius: 21, bestDay: 6 },
  feats: { mutations: ['legs', 'dish', 'lungs'] },
  // What these sums have earned, or there would be news about it.
  permits: { size: 4, giant: 1, days: 2, hours: 2, score: 2, meal: 3 },
};

/** Runs in the page. What is in the way, or cannot be reached. */
function trouble(small: boolean): string[] {
  const { game, view } = (window as never as { abyss: Hook }).abyss;
  const { x, z, r } = game.hole;
  const at = { x: 0, y: 0 };
  const edge = { x: 0, y: 0 };
  view.project(x, 0, z, at);
  view.project(x + r, 0, z, edge);
  const wide = edge.x - at.x;
  const out: string[] = [];
  for (const e of document.querySelectorAll('.title .paper, .title .dossier, .title .logo, .title .byline')) {
    const b = e.getBoundingClientRect();
    const name = e.className;
    if (b.left < 0 || b.right > innerWidth + 0.5) out.push(`off the screen: ${name}`);
    // The hole is flatter than wide, seen from the side.
    if (at.x + wide > b.left && at.x - wide < b.right && at.y + wide * 0.8 > b.top && at.y - wide * 0.8 < b.bottom) out.push(`on the hole: ${name}`);
  }
  const buttons = [...document.querySelectorAll('.title .dossier, .title .logo')].map((e) => ({ name: e.textContent, b: e.getBoundingClientRect() }));
  buttons.forEach(({ name, b }, i) => {
    for (const o of buttons.slice(i + 1)) if (b.left < o.b.right && b.right > o.b.left && b.top < o.b.bottom && b.bottom > o.b.top) out.push(`${name} lies on ${o.name}`);
  });
  // The tiles that stand side by side have their icon, their name and their value on the same lines.
  const tiles = [...document.querySelectorAll('.options .tile')].map((e) => ({
    name: e.querySelector('b')!.textContent,
    top: Math.round(e.getBoundingClientRect().top),
    lines: ['.icon svg', 'b', 'small'].flatMap((q) => {
      const b = e.querySelector(q)!.getBoundingClientRect();
      return [b.top, b.bottom];
    }),
  }));
  for (const [k, o] of tiles.entries()) {
    const first = tiles.find((p) => p.top === o.top)!;
    if (first !== tiles[k] && o.lines.some((y, n) => Math.abs(y - first.lines[n]!) > 0.6)) out.push(`${o.name} is not level with ${first.name}: ${o.lines.map(Math.round).join()} and ${first.lines.map(Math.round).join()}`);
  }
  const stamp = document.querySelector('.title .byline')!.getBoundingClientRect();
  const form = document.querySelector('.title .run')!.getBoundingClientRect();
  if (stamp.width && stamp.left < form.right - 1 && stamp.right > form.left + 1 && stamp.top < form.bottom - 1 && stamp.bottom > form.top + 1) out.push('the form is on the name of who made it');
  const go = document.querySelector('.title .primary')!.getBoundingClientRect();
  if (go.bottom > innerHeight || go.top < 0) out.push('the way in is out of sight');
  for (const e of document.querySelectorAll('.title .mode, .title .left')) {
    const b = e.getBoundingClientRect();
    // Doubled text scrolls by under the button that stays.
    if (b.bottom > go.top + 1 && !document.documentElement.classList.contains('huge-text')) out.push(`under the button by ${Math.round(b.bottom - go.top)}: ${e.textContent}`);
  }
  for (const e of document.querySelectorAll('.title .mode')) {
    // The letters, which can be wider than their box.
    const letters = document.createRange();
    letters.selectNodeContents(e.querySelector('b')!);
    const [name, best] = [letters.getBoundingClientRect(), e.querySelector('.best')?.getBoundingClientRect()];
    if (best?.width && best.left < name.right && best.top < name.bottom) out.push(`the record is before or on the name: ${e.textContent}`);
  }
  // On the smallest phone and with doubled text one has to scroll to the files.
  if (!small) {
    for (const e of document.querySelectorAll('.title .dossier')) {
      const b = e.getBoundingClientRect();
      if (b.bottom > innerHeight) out.push(`below the screen by ${Math.round(b.bottom - innerHeight)}: ${e.textContent}`);
    }
  }
  return out;
}

for (const screen of ['phone', 'side']) {
  test(`the first visit, a run that was left, and the pages before a run, ${screen}`, async ({ browser }) => {
    const { width, height, scale = 1 } = SCREENS[screen]!;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? scale : 1, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name: string): Promise<void> => {
      if (shots) await page.screenshot({ path: `shots/title-${screen}-${name}.png` });
    };
    const primary = page.locator('.title .primary');
    await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en');
    await expect(page.locator('.pitch')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(2500);
    await shot('first');
    expect(await page.evaluate(trouble, false)).toEqual([]);
    await page.locator('.title .city').tap();
    // The keyboard of the phone only comes when somebody wants to write.
    await expect(page.locator('#city-name')).not.toBeFocused();
    await page.locator('#city-name').fill('Lower Subsidence-on-Sea');
    await shot('city');
    await page.locator('#city-name').press('Enter');
    await expect(page.locator('.title .city small')).toHaveText('Lower Subsidence-on-Sea');
    await primary.tap();
    await expect.poll(() => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode)).toBe('play');
    await page.evaluate(() => {
      const { abyss } = window as never as { abyss: Hook };
      abyss.advance(12, 1 / 30, false);
      abyss.game.score = 48_310;
    });
    await page.reload();
    await expect(page.locator('.title .left')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(2500);
    await shot('left');
    expect(await page.evaluate(trouble, false)).toEqual([]);
    await page.locator('.title .anew').tap();
    await expect(page.locator('.ask .modes')).toBeVisible();
    await shot('anew');
    const box = (await page.locator('.ask .primary').boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('news stays until it is put away, and a keyboard goes on where it was', async ({ page }) => {
  // Older runs that earned stamps before there were any.
  await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), { ...SAVE, permits: {} });
  await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en');
  const slip = page.locator('.news');
  await expect(slip).toHaveCount(1, { timeout: 60_000 });
  const line = await slip.locator('summary').textContent();
  await page.keyboard.press('Tab');
  await page.locator('.title .city').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.picker')).toBeVisible();
  await page.locator('#city-name').focus();
  await page.keyboard.type('Gravelton');
  await page.keyboard.press('Enter');
  await expect(page.locator('.title .city')).toBeFocused();
  await expect(slip.locator('summary')).toHaveText(line!);
  // The city behind the title begins again, and the page that is open stays.
  await page.keyboard.press('Enter');
  await page.evaluate(() => ((window as never as { abyss: { game: { over: boolean } } }).abyss.game.over = true));
  await expect.poll(() => page.evaluate(() => (window as never as { abyss: { game: { over: boolean } } }).abyss.game.over)).toBe(false);
  await expect(page.locator('#city-name')).toBeVisible();
  // The name used last is a card now, and the chosen one.
  await expect(page.getByRole('radio', { name: 'Gravelton' })).toBeFocused();
  await page.keyboard.press('Enter');
  await slip.locator('.news-close').focus();
  // Held for too long, it does not press the button that comes next.
  for (let k = 0; k < 4; k++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(slip).toHaveCount(0);
  await expect(page.locator('.title .primary')).toBeFocused();
  await page.locator('.title .dossier').nth(3).click();
  await page.locator('header .back').click();
  await expect(page.locator('.title .primary')).toBeVisible();
  await expect(slip).toHaveCount(0);
});

for (const [name, size] of [['phone', { width: 390, height: 844 }], ['small', { width: 320, height: 568 }], ['side', { width: 844, height: 390 }], ['pc', { width: 1600, height: 900 }]] as const) {
  test(`every tile opens its own slip, ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), { ...SAVE, settings: { bigText: name === 'small', motion: 'reduced' } });
    await page.goto('./?debug&nosw&fixed=low&seed=7&lang=it');
    await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
    const found: string[] = [];
    const look = async (where: string): Promise<void> => {
      for (const line of await page.evaluate(() => {
        const out: string[] = [];
        const paper = document.querySelector('.ask, .sheet .form')!.getBoundingClientRect();
        if (paper.left < -0.5 || paper.right > innerWidth + 0.5) out.push('over the side');
        if (document.querySelector('.picker') && (paper.top < -0.5 || paper.bottom > innerHeight + 0.5)) out.push(`from ${Math.round(paper.top)} to ${Math.round(paper.bottom)} of ${innerHeight}`);
        // In the hand it comes up from below, where the thumb is.
        if (document.querySelector('.picker') && innerWidth <= 640 && innerHeight > innerWidth && Math.abs(paper.bottom - innerHeight) > 1) out.push(`ends at ${Math.round(paper.bottom)}, not at the lower edge`);
        for (const e of document.querySelectorAll<HTMLElement>('.ask button, .choice label, .switch, input[type=range]')) {
          const b = e.getBoundingClientRect();
          if (b.height < 43.5 && !e.matches('.switch')) out.push(`too small: ${e.textContent} ${b.height}`);
          if (e.scrollWidth > e.clientWidth + 1 && !e.matches('input')) out.push(`cut off: ${e.textContent}`);
        }
        // Whatever the browser would draw by itself.
        for (const e of document.querySelectorAll<HTMLElement>('select, input, textarea, progress, meter')) {
          const s = getComputedStyle(e);
          if (e.matches('select, progress, meter') || (!e.matches('.sr-only, [type=text], textarea') && s.appearance !== 'none')) out.push(`plain control: ${e.outerHTML.slice(0, 80)}`);
        }
        return out;
      })) found.push(`${where}: ${line}`);
      if (shots) await page.screenshot({ path: `shots/pick-${name}-${where}.png` });
    };
    for (const which of ['cards', 'season', 'city'] as const) {
      await page.locator(`.tile.${which}`).click();
      await expect(page.locator('.picker')).toBeVisible();
      await look(which);
      await page.keyboard.press('Escape');
      await expect(page.locator('.title .primary')).toBeVisible();
    }
    // From the cards to all mutations, and back to the slip.
    await page.locator('.tile.cards').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.locator('.picker .btn').last().click();
    await page.locator('header .back').click();
    await expect(page.locator('.picker.dialog .with-cards')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.title .primary')).toBeVisible();
    // With the keyboard: arrows go around, Enter takes, and the focus is back on the tile.
    await page.locator('.tile.season').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.stamp-card').first()).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.in-winter')).toBeFocused();
    await look('season-keys');
    await page.keyboard.press('Enter');
    await expect(page.locator('.tile.season')).toBeFocused();
    await expect(page.locator('.tile.season')).toHaveClass(/set/);
    await page.locator('.title .dossier.settings').click();
    await expect(page.locator('.form')).toBeVisible();
    await look('settings');
    if (shots) {
      await page.locator('.form .choice').last().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `shots/pick-${name}-settings-end.png` });
    }
    expect(found).toEqual([]);
  });
}

test('news about progress goes with the progress', async ({ page }) => {
  await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), { ...SAVE, permits: {} });
  await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en');
  await expect(page.locator('.news')).toHaveCount(1, { timeout: 60_000 });
  await page.getByRole('button', { name: t('page.settings') }).click();
  await page.getByRole('button', { name: t('settings.progress_open') }).click();
  await page.getByRole('button', { name: t('progress.wipe') }).click();
  await page.getByRole('button', { name: t('progress.wipe_do') }).click();
  await expect(page.locator('.title .primary')).toBeVisible();
  await expect(page.locator('.news')).toHaveCount(0);
});

test('the papers dim at night, on the title and in a run', async ({ page }) => {
  const clock = (at: number): Promise<number> => page.evaluate((time) => ((window as never as { abyss: Hook }).abyss.game.time = time), at);
  const root = page.locator('html');
  await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), SAVE);
  await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en');
  await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
  await clock(135);
  await expect(root).toHaveClass(/\bnight\b/);
  await page.locator('.title .primary').click();
  await expect(page.locator('.hud')).toBeVisible();
  await clock(30);
  await expect(root).not.toHaveClass(/\bnight\b/);
  await clock(135);
  await expect(root).toHaveClass(/\bnight\b/);
});

for (const screen of pick('SCREEN', Object.keys(SCREENS))) {
  for (const scene of pick('SCENE', shots ? Object.keys(SCENES) : ['day', 'news', 'offer'])) {
    if (SCENES[scene]!.agent && SCREENS[screen]!.width >= 1000) continue;
    for (const lang of pick('TONGUE', ['en', 'it'])) {
      test(`the title leaves the hole in sight, ${screen} ${scene} ${lang}`, async ({ browser }) => {
        // A large screen can take seconds for one picture when the processor draws it.
        test.setTimeout(600_000);
        const { width, height, scale = 1, big = false, huge = false } = SCREENS[screen]!;
        const { season, clock, world = SAVE.world, agent } = SCENES[scene]!;
        const touch = width < 1000;
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? scale : 1, hasTouch: touch, isMobile: touch, ...(agent && { userAgent: agent }) });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), { ...SAVE, world, settings: { bigText: big, ...(huge && { text: 2 }), season } });
        await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}`);
        await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
        if (clock) await page.evaluate((at) => ((window as never as { abyss: Hook }).abyss.game.time = at), clock);
        await page.waitForTimeout(2500);
        // The camera goes a part of its way in every picture. After this many it is at rest, also on a slow machine.
        await page.evaluate(async () => {
          for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
        });
        const found = await page.evaluate(trouble, screen === 'small' || huge);
        if (shots) await page.screenshot({ path: `shots/title-${screen}-${scene}-${lang}.png` });
        expect(found).toEqual([]);
        await expect(page.locator('.get')).toHaveCount(agent ? 1 : 0);
        const slip = page.locator('.news');
        await expect(slip).toHaveCount(scene === 'news' ? 1 : 0);
        if (scene === 'news') {
          await expect(slip.locator('p')).toBeHidden();
          await slip.locator('summary').click();
          await expect(slip.locator('p')).toBeVisible();
          if (shots) await page.screenshot({ path: `shots/title-${screen}-open-${lang}.png` });
          await slip.locator('.news-close').click();
          await expect(slip).toHaveCount(0);
          await expect(page.locator('.title .primary')).toBeFocused();
          // Put away for good.
          await page.reload();
          await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
          await expect(slip).toHaveCount(0);
        }
        expect(errors).toEqual([]);
        await context.close();
      });
    }
  }
}

/** Runs in the page. What keeps the name of who made the game from being read or pressed. */
function hidden(): string[] {
  const out: string[] = [];
  const line = document.querySelector<HTMLElement>('.logo .byline')!;
  const link = line.querySelector('a')!;
  const box = line.getBoundingClientRect();
  if (box.left < 0 || box.right > innerWidth + 0.5 || box.top < 0 || box.bottom > innerHeight + 0.5) out.push('off the screen');
  for (const e of [line, ...line.querySelectorAll<HTMLElement>('*')]) if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1) out.push(`cut off: ${e.textContent}`);
  const b = link.getBoundingClientRect();
  if (b.height < 43.5) out.push(`too small: ${b.height}`);
  if (parseFloat(getComputedStyle(link).fontSize) < 15.5) out.push('small print');
  for (const [x, y] of [[0.5, 0.5], [0.05, 0.2], [0.95, 0.8]] as const) {
    if (document.elementFromPoint(b.left + b.width * x, b.top + b.height * y) !== link) out.push(`covered at ${x} ${y}`);
  }
  // Nothing lies on it, and it lies on nothing.
  for (const e of document.querySelectorAll('.title button, .title .mode, .title .paper, .title h1, .title .sink, .title .whereabouts')) {
    const o = e.getBoundingClientRect();
    if (box.left < o.right - 1 && box.right > o.left + 1 && box.top < o.bottom - 1 && box.bottom > o.top + 1) out.push(`on ${e.textContent}`);
  }
  return out;
}

for (const [width, height] of [[320, 568], [390, 740], [640, 360], [844, 390], [1280, 800]] as const) {
  for (const lang of ['en', 'it']) {
    test(`the name of who made the game is in sight, ${width}x${height} ${lang}`, async ({ browser }) => {
      test.setTimeout(600_000);
      const found: string[] = [];
      for (const [theme, big] of [['light', false], ['dark', false], ['light', true]] as const) {
        const touch = width < 1000;
        const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
        const page = await context.newPage();
        await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), { ...SAVE, settings: { theme, bigText: big } });
        await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}`);
        await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
        await page.waitForTimeout(2500);
        // The camera is at rest after this many pictures, see above.
        await page.evaluate(async () => {
          for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
        });
        const name = `${width}x${height}-${lang}-${theme}${big ? '-big' : ''}`;
        const lines = [...(await page.evaluate(hidden)), ...(await page.evaluate(trouble, width === 320 || big))];
        if (shots) await page.screenshot({ path: `shots/byline-${name}.png` });
        // What is amiss without the line as well is not its doing.
        await page.addStyleTag({ content: '.byline { display: none !important }' });
        const before = await page.evaluate(trouble, width === 320 || big);
        for (const line of lines.filter((l) => !before.includes(l))) found.push(`${name}: ${line}`);
        await context.close();
      }
      expect(found).toEqual([]);
    });
  }
}

// With a real city chosen its name stands there as well: the two share the room. Large letters take more of it.
for (const [width, height, big] of [[320, 568, false], [640, 360, false], [640, 360, true], [844, 390, false], [844, 390, true], [1280, 800, false]] as const) {
  for (const lang of ['en', 'it']) {
    test(`the name of the city and that of who made the game, ${width}x${height} ${lang}${big ? ' large letters' : ''}`, async ({ browser }) => {
      test.setTimeout(600_000);
      const touch = width < 1000;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), { ...SAVE, settings: { city: 'Messina', bigText: big } });
      await page.goto(`./?debug&nosw&fixed=low&lang=${lang}`);
      await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('.source')).toContainText('OpenStreetMap', { timeout: 120_000 });
      await page.waitForTimeout(2500);
      await page.evaluate(async () => {
        for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
      });
      if (shots) await page.screenshot({ path: `shots/join-${width}x${height}-${lang}${big ? '-big' : ''}.png` });
      const city = page.locator('.title .whereabouts');
      await expect(city).toHaveText('Messina');
      const met = await city.evaluate((label) => {
        const b = label.getBoundingClientRect();
        const out = b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight || label.scrollWidth > label.clientWidth + 1 ? ['cut'] : [];
        for (const e of document.querySelectorAll('.title .byline, .title .run, .title .dossier, .title .news, .title h1, .source')) {
          const r = e.getBoundingClientRect();
          if (r.width > 0 && r.left < b.right - 1 && r.right > b.left + 1 && r.top < b.bottom - 1 && r.bottom > b.top + 1) out.push(e.className || e.tagName);
        }
        // The line under the name of the game, with its shadow of 4 pixels, does not cut into the letters.
        const sink = document.querySelector('.title .sink')!;
        const s = sink.getBoundingClientRect();
        if (s.left < b.right && s.right > b.left && s.bottom - parseFloat(getComputedStyle(sink).borderBottomWidth) < b.bottom - 0.5 && s.bottom + 4 > b.top + 0.5) out.push('under the line of the title');
        return out;
      });
      expect.soft(met, 'the name of the city').toEqual([]);
      expect.soft([...(await page.evaluate(hidden)), ...(await page.evaluate(trouble, width === 320 || big))]).toEqual([]);
      await context.close();
    });
  }
}

test('the name is a link for keyboard and screen reader, also after a run and in the settings', async ({ page }) => {
  await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), SAVE);
  await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en');
  const primary = page.locator('.title .primary');
  await expect(primary).toBeVisible({ timeout: 60_000 });
  const link = page.getByRole('link', { name: 'Fabrizio La Rosa' });
  await expect(link).toHaveAttribute('href', 'https://larosa.work');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener');
  await expect(page.locator('.logo .byline')).toHaveText('A game by Fabrizio La Rosa');
  await primary.focus();
  for (let k = 0; k < 20 && !(await link.evaluate((e) => e === document.activeElement)); k++) await page.keyboard.press('Shift+Tab');
  await expect(link).toBeFocused();
  await page.locator('.title .dossier.settings').click();
  await expect(link).toBeVisible();
  if (shots) {
    await link.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'shots/byline-settings.png' });
  }
  // Back with the keyboard, the way into the game has the focus and not the name, and one press starts it.
  await page.keyboard.press('Escape');
  await expect(primary).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode)).toBe('play');
  // A run without points ends without a report.
  await page.evaluate(() => {
    const { abyss } = window as never as { abyss: Hook };
    abyss.advance(12, 1 / 30, false);
    abyss.game.score = 48_310;
  });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: t('pause.end') }).click();
  await expect(page.locator('.report .byline')).toBeVisible();
  if (shots) {
    await link.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'shots/byline-report.png' });
  }
});
