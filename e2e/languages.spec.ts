/**
 * Every page in Italian and in a language that is longer than most, on small screens with larger
 * text: nothing may be cut off and no buttons may lie on each other. And how a language is chosen.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { EARLY } from '../src/lang/early';
import { en as english } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { PERMITS } from '../src/permits';
import { WORLD } from '../src/save';
import { MUTATIONS } from '../src/sim/mutations';
import { choose, chosen, t } from './words';

interface Hook {
  mode: string;
  game: {
    time: number;
    attention: number;
    corks: number;
    hunger: number;
    score: number;
    biggest: string;
    hooks: Record<string, (...given: unknown[]) => void>;
    choice: unknown;
    deal(): unknown;
    wear(worn: [string, number][]): void;
    crews: { air: { siege: { phase: string } } };
  };
  save: { settings: { lang: string } };
  view: { renderer: { getContext(): WebGL2RenderingContext } };
  advance(s: number, dt?: number, draw?: boolean): void;
}
declare const window: { abyss: Hook };

const RECORDS = [{ score: 14_078_243, time: 7300, radius: 14.4, city: 'Wolverhampton-by-the-Sea', world: 0 }];
/** Somebody who has seen everything, so that every page is full. */
const SAVE = {
  version: 1,
  records: RECORDS,
  relaxed: RECORDS,
  totals: { runs: 900, time: 9000, meals: 30, bestRadius: 4, bestDay: 3, downs: 2, corks: 1, swallowed: { people: 210_800 } },
  permits: Object.fromEntries(PERMITS.filter((_, k) => k % 3).map((p) => [p.id, 1])),
  feats: { mutations: MUTATIONS.filter((_, k) => k % 4).map((m) => m.id) },
  // Without motion nothing is halfway in when it is measured.
  settings: { bigText: true, motion: 'reduced' },
  world: WORLD,
  taught: true,
};

/** The thing with the longest word in its name, for the largest meal in the report. */
function longest(lang: string): string {
  const things = Object.entries((lang === 'it' ? italian : english).thing as Record<string, string>);
  const size = (name: string): number => Math.max(...name.split(/[\s-]/).map((w) => w.length));
  return things.reduce((a, b) => (size(b[1]) > size(a[1]) ? b : a))[0];
}

/** Runs in the page. What is cut off, runs out of its box or lies on something else. */
function trouble(width: number): string[] {
  const out = new Set<string>();
  const app = document.getElementById('app')!;
  const seen = (e: Element): boolean => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('.sr-only, .pop, .folk') && getComputedStyle(e).clipPath !== 'inset(50%)';
  const name = (e: Element): string => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''}`;
  const texts = document.createTreeWalker(app, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const check = (e: Element, r: DOMRect, text: string): void => {
    if (r.width === 0) return;
    // A phone makes the page wider instead of cutting it off, so its own width says nothing.
    if (r.left < -1 || r.right > width + 1) out.add(`off the screen: ${text}`);
    for (let a: Element | null = e; a && a !== app; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.display === 'inline') continue;
      const b = a.getBoundingClientRect();
      const paper = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || a.tagName === 'BUTTON';
      if ((paper || s.overflowX !== 'visible') && (r.left < b.left - 1 || r.right > b.right + 1)) out.add(`too wide for ${name(a)}, ${Math.round(r.width)} in ${Math.round(b.width)}: ${text}`);
      // Whatever is further down a page that scrolls is not lost. Above its top nobody gets to.
      if (s.overflowY === 'auto' || s.overflowY === 'scroll') {
        if (r.top - b.top + a.scrollTop < -5) out.add(`out of reach in ${name(a)}: ${text}`);
        break;
      }
      // Letters may stand a little out of a tight line.
      if ((paper || s.overflowY === 'hidden') && (r.top < b.top - 5 || r.bottom > b.bottom + 5)) out.add(`too high for ${name(a)}: ${text}`);
      if (s.position === 'fixed') break;
    }
  };
  while (texts.nextNode()) {
    const e = texts.currentNode.parentElement!;
    if (!texts.currentNode.textContent!.trim() || !seen(e) || e.closest('option')) continue;
    range.selectNodeContents(texts.currentNode);
    check(e, range.getBoundingClientRect(), texts.currentNode.textContent!);
  }
  for (const s of app.querySelectorAll('svg.lettering')) if (seen(s)) check(s.parentElement!, s.getBoundingClientRect(), s.getAttribute('aria-label')!);
  for (const e of app.querySelectorAll('button, input:not(.sr-only), select')) if (seen(e)) check(e.parentElement!, e.getBoundingClientRect(), name(e));
  const pen = document.createElement('canvas').getContext('2d')!;
  for (const e of app.querySelectorAll<HTMLSelectElement | HTMLInputElement>('select, input[type=text]')) {
    if (!seen(e)) continue;
    const s = getComputedStyle(e);
    pen.font = s.font;
    const room = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const text = e instanceof HTMLSelectElement ? e.selectedOptions[0]!.text : e.placeholder;
    if (pen.measureText(text).width > room + 1) out.add(`too long for ${name(e)}: ${text}`);
  }
  // Only what lies on top can be in the way of something else.
  const layer = app.querySelector('.map:not([hidden])') ?? app.querySelector('.screen.on') ?? app.querySelector('.hud')!;
  const things = [...layer.querySelectorAll('button, input, select, .tally, .diet.on, .plan, .tug.on, .today, .notice, .grant, .alarm.on')].filter((e) => seen(e) && !e.closest('.map-legend, .leaving'));
  things.forEach((a, i) => {
    const p = a.getBoundingClientRect();
    for (const b of things.slice(i + 1)) {
      if (a.contains(b) || b.contains(a)) continue;
      // The offer of a new version lies over the gauges for a few seconds, on purpose.
      if (b.classList.contains('fresh') || a.classList.contains('fresh')) continue;
      // The way into the game stays at the edge while the form goes by under it, see title.spec.ts.
      if (!a.closest('.paper .go') !== !b.closest('.paper .go')) continue;
      const q = b.getBoundingClientRect();
      if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) out.add(`${name(a)} lies on ${name(b)}`);
    }
  });
  return [...out];
}

const act = (page: Page, run: (a: Hook) => unknown): Promise<unknown> => page.evaluate(`void (${run.toString()})(window.abyss)`);

let last = '';
test.afterEach(({ browserName }, info) => {
  if (info.status === 'timedOut') console.log(`${browserName}: the last page looked at was "${last}"`);
});

/** The letters of some systems are this much wider than those of others. */
const WIDE = `@font-face { font-family: Wide; src: local('Liberation Sans'), local('Arial'), local('DejaVu Sans'); size-adjust: 110%; }
  :root { --font: Wide, sans-serif !important; }`;

for (const [width, height] of [[320, 568], [390, 844], [844, 390]] as const) {
  for (const lang of ['it', 'xx']) {
    /** Opens the game there and does something. Every page it looks at must be in order. */
    const inspect = async (browser: Browser, run: (page: Page, look: (where: string) => Promise<void>) => Promise<void>): Promise<void> => {
      test.setTimeout(400_000);
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), SAVE);
      await page.goto(`./?debug&nosw&fixed=low&seed=7&mass=900&lang=${lang}`);
      await expect(page.locator('html')).toHaveAttribute('lang', lang === 'xx' ? 'en-XA' : lang);
      if (lang === 'xx') await page.addStyleTag({ content: WIDE });
      const found: string[] = [];
      const look = async (where: string): Promise<void> => {
        last = where;
        await page.evaluate(() => {
          // A slip that has just been made still stands beside the screen.
          for (const a of document.getAnimations()) if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
        });
        for (const line of await page.evaluate(trouble, width)) found.push(`${where}: ${line}`);
        if (process.env['SHOTS']) await page.screenshot({ path: `shots/lang-${lang}-${width}-${where}.png` });
      };
      await run(page, look);
      expect(errors).toEqual([]);
      expect(found).toEqual([]);
      await context.close();
    };

    test(`no text is cut off on the pages at ${width}x${height}, ${lang}`, ({ browser }) => inspect(browser, async (page, look) => {
      const back = page.locator('header .back');
      const links = page.locator('.title .files .dossier');
      await expect(links).toHaveCount(6);
      await look('title');
      for (const [k, where] of ['permits', 'mutations', 'looks', 'records'].entries()) {
        await links.nth(k).tap();
        await look(where);
        if (where === 'records') {
          await page.locator('.records-page .line > .link').tap();
          await expect(page.locator('.finds-page')).toBeVisible();
          await look('finds');
          await back.tap();
          await expect(page.locator('.records-page')).toBeVisible();
        }
        await back.tap();
      }
      await links.nth(5).tap();
      await look('settings');
      await page.locator('.form .line:not(.whole) > button.link[aria-label]').first().tap();
      await look('keys');
      await back.tap();
      await page.locator('.form .to-progress > button').tap();
      await expect(page.locator('.links.start')).not.toHaveCount(0);
      await look('progress');
      await page.locator('.links.start .link').last().tap();
      await look('question');
      await page.locator('.slip .primary').tap();
    }));

    test(`no text is cut off in a run at ${width}x${height}, ${lang}`, ({ browser }) => inspect(browser, async (page, look) => {
      await page.locator('.title .primary').tap();
      await expect.poll(() => page.evaluate(() => window.abyss.mode)).toBe('play');
      await page.waitForTimeout(500);
      await look('run');
      await page.evaluate(() => {
        document.querySelector<HTMLElement>('.fresh')!.hidden = false;
      });
      await look('new-version');
      await page.evaluate(() => {
        document.querySelector<HTMLElement>('.fresh')!.hidden = true;
      });
      const lid = '{ x: 0, z: 0, r: 1, big: false }';
      for (const [where, run] of [
        ['lid', `lidAim(${lid})`],
        ['cable', 'hooked(true)'],
        ['corked', `lidLanded({ ...${lid}, big: true }, 'hit')`],
        ['stake', "field('taped', 0, 0, 0)"],
        ['plugged', "plug('caught', 0, 0, 900)"],
        ['won', "siege('won', 90000)"],
        ['meal', 'squareMeal(12345)'],
      ] as const) {
        await page.evaluate(`window.abyss.game.hooks.${run}`);
        await page.waitForTimeout(450);
        await look(where);
      }
      await act(page, (a) => (a.game.hunger = 0));
      await page.waitForTimeout(250);
      await look('closing');
      await act(page, (a) => {
        a.game.hunger = 90;
        a.game.wear([['legs', 1], ['dish', 1], ['lungs', 1]]);
      });
      await page.locator('.chart').tap();
      await expect(page.locator('.map')).toBeVisible();
      await look('map');
      // Where the buttons are depends on how many lines the text of the card takes with the letters of this system.
      const free = await page.evaluate(() => {
        const paper = document.querySelector('.map canvas')!;
        const [w, h] = [innerWidth, innerHeight];
        for (let y = 12; y < h; y += 8) {
          for (let x = 24; x < w - 24; x += 8) {
            // Whoever points at the hole in the middle is not going anywhere.
            if (Math.hypot(x - w / 2, y - h / 2) < 70) continue;
            if ([[0, 0], [-12, 0], [12, 0], [0, -10], [0, 10]].every(([i, j]) => document.elementFromPoint(x + i!, y + j!) === paper)) return { x, y };
          }
        }
        return null;
      });
      expect(free, 'a free place on the map').not.toBeNull();
      await page.touchscreen.tap(free!.x, free!.y);
      await expect(page.locator('.map-go')).toBeVisible();
      await look('map-course');
      await page.locator('.map-key').dispatchEvent('click');
      await expect(page.locator('.map-legend')).toBeVisible();
      await look('legend');
      await page.locator('.map-legend .btn').tap();
      await page.locator('.map-go').tap();
      await page.waitForTimeout(300);
      await look('course');
      await page.locator('.course').tap();
      await page.locator('.map-clear').tap();
      await page.locator('.map-close').tap();

      await act(page, (a) => {
        a.game.attention = 5;
        a.advance(8);
      });
      await expect(page.locator('.plan:not(.leaving)')).toBeVisible();
      await page.waitForTimeout(2200);
      await look('cork');
      // The same where the operation can end the run: one hit before the end, with the longest advice.
      await act(page, (a) => Object.assign(a.game.crews.air.siege, { limit: 5, hits: 4 }));
      await expect(page.locator('.plan:not(.leaving) .plan-do')).toBeVisible();
      await look('cork-decisive');
      await act(page, (a) => Object.assign(a.game.crews.air.siege, { limit: 0, hits: 0 }));
      await page.keyboard.press('c');
      await expect(page.locator('.casefile')).toBeVisible();
      await look('casefile');
      await page.locator('.casefile .primary').tap();
      await act(page, (a) => {
        // Without a point there is no report at the end.
        a.game.score ||= 14_078_243;
        a.game.choice = a.game.deal();
        a.game.hooks['levelUp']!(2);
      });
      await expect(page.locator('.copy')).toHaveCount(3);
      await look('cards');
      await page.waitForTimeout(700);
      await page.locator('.copy').first().tap();
      await page.locator('.round.pause').tap();
      await look('pause');
      // The page is closed and opened again: the run is still there.
      await page.reload();
      await expect(page.locator('.left')).toBeVisible();
      if (lang === 'xx') await page.addStyleTag({ content: WIDE });
      await look('left');
      await page.locator('.title .anew').tap();
      await expect(page.locator('.ask')).toBeVisible();
      await look('anew');
      await page.locator('.ask .go .btn').last().tap();
      await page.locator('.title .primary').tap();
      await expect.poll(() => page.evaluate(() => window.abyss.mode)).toBe('play');
      await page.evaluate((thing) => (window.abyss.game.biggest = thing), longest(lang));
      await page.locator('.round.pause').tap();
      await page.locator('.doors .tile').last().tap();
      await expect(page.locator('.report')).toBeVisible();
      await look('over');
      await page.evaluate(() => window.abyss.view.renderer.getContext().getExtension('WEBGL_lose_context')!.loseContext());
      await expect(page.getByRole('alert')).toBeVisible();
      await look('gone');
    }));
  }
}

test.describe('choosing a language', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('changes everything at once, keeps the run, and is remembered', async ({ page }) => {
    await page.goto('./?debug&nosw&fixed=low&seed=7');
    await page.getByRole('button', { name: t('title.start') }).tap();
    await expect.poll(() => page.evaluate(() => window.abyss.mode)).toBe('play');
    await page.getByRole('button', { name: t('hud.pause') }).tap();
    await page.getByRole('button', { name: t('page.settings') }).tap();
    const time = await page.evaluate(() => window.abyss.game.time);
    await choose(page, t('settings.language'), 'it');
    await expect(page.getByRole('heading', { name: italian.page.settings as string })).toBeVisible();
    await expect(chosen(page, italian.settings.language as string)).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('lang', 'it');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', EARLY.it.description);
    await expect(page.locator('canvas#scene')).toHaveAttribute('aria-label', EARLY.it.scene);
    await expect(page.locator('.round.pause')).toHaveAttribute('aria-label', italian.hud.pause as string);
    await expect(page.locator('.map')).toHaveAttribute('aria-label', italian.hud.map as string);
    await page.getByRole('button', { name: italian.page.back as string }).tap();
    await page.getByRole('button', { name: italian.pause.resume as string }).tap();
    await expect.poll(() => page.evaluate(() => window.abyss.mode)).toBe('play');
    expect(await page.evaluate(() => window.abyss.game.time)).toBeGreaterThanOrEqual(time);
    await expect(page.locator('.gulp-label')).toHaveText(italian.hud.gulp as string);
    await page.reload();
    await expect(page.getByRole('button', { name: italian.title.start as string })).toBeVisible();
  });

  test('that cannot be loaded says so and leaves everything as it was', async ({ page }) => {
    await page.route(/assets\/it-/, (r) => r.abort());
    await page.goto('./?debug&nosw&fixed=low&seed=7');
    await page.getByRole('button', { name: t('page.settings') }).tap();
    await choose(page, t('settings.language'), 'it');
    await expect(page.getByText(t('settings.language_failed'))).toBeVisible();
    await expect(chosen(page, t('settings.language'))).toHaveValue('');
    expect(await page.evaluate(() => window.abyss.save.settings.lang)).toBe('');
  });

  test.describe('on an Italian device', () => {
    test.use({ locale: 'it-IT' });

    test('is not needed', async ({ page }) => {
      await page.goto('./?debug&nosw&fixed=low&seed=7');
      await expect(page.getByRole('button', { name: italian.title.start as string })).toBeVisible();
      await expect(page).toHaveTitle(EARLY.it.title);
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', './manifest.it.webmanifest');
    });

    test('nor for the page that is there without a picture', async ({ page }) => {
      await page.addInitScript(() => {
        HTMLCanvasElement.prototype.getContext = () => null;
      });
      await page.goto('./?nosw');
      await expect(page.getByRole('alert')).toContainText(italian.gone.off as string);
    });

    test('nor for the line about files that are gone', async ({ page }) => {
      await page.route(/assets\/index-.*\.js/, (r) => r.fulfill({ status: 404 }));
      await page.goto('./?nosw');
      await expect(page.locator('#boot')).toContainText(EARLY.it.stale);
    });
  });
});
