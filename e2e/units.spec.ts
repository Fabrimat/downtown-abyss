/**
 * Metres or feet, as chosen in the settings: on the play view, on the map and on the sheets of the museum, in both
 * languages and on two small screens. With SHOTS=1 it takes pictures of all of them, and TONGUE picks a language.
 */
import { expect, test, type Page } from '@playwright/test';
import { holeSize, measureIn, speak, t, thingSize } from '../src/lang';
import type { Lang } from '../src/lang/early';
import { SYSTEMS } from '../src/measures';
import { MUSEUM_KEY } from '../src/museum';
import { WORLD } from '../src/save';
import { ARCH } from '../src/sim/archetypes';
import { choose, chosen } from './words';

const SHOTS = process.env['SHOTS'] !== undefined;
const TONGUES = (process.env['TONGUE']?.split(',') ?? ['en', 'it']) as Lang[];
const SCREENS = { side: { width: 844, height: 390 }, small: { width: 360, height: 640 } };
const PIECES = ['person', 'giraffe'] as const;
const SAVE = { version: 1, world: WORLD, taught: true, totals: { runs: 9, time: 9000 } };
const MUSEUM = { v: 1, opened: '2026-12-01', late: true, kinds: Object.fromEntries(PIECES.map((k) => [k, [3, '2026-12-28', 'Lower Subsidence', 0]])) };

/** What does not fit on the screen, or is cut off in its own box, once everything lies where it belongs: a stamp falls from above and is larger until then. */
const lost = (page: Page, inside: string): Promise<string[]> =>
  page.locator(inside).evaluate((all) => {
    for (const a of all.getAnimations({ subtree: true })) if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
    return [...all.querySelectorAll<HTMLElement>('*')].flatMap((e) => {
      const b = e.getBoundingClientRect();
      // A thing seen from the side is in the middle of a square picture. Only the empty part of that may reach over the edge.
      if (b.width < 2 || e.closest('.sr-only, svg, .aside-view') || !e.checkVisibility()) return [];
      if (b.right > innerWidth + 1 || b.left < -1) return [`${e.className} goes from ${Math.round(b.left)} to ${Math.round(b.right)}`];
      return e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' ? [`${e.className} cuts off ${e.textContent}`] : [];
    });
  });

for (const lang of TONGUES)
  for (const [name, viewport] of Object.entries(SCREENS))
    test(`${lang}: lengths follow the choice of the units, ${name}`, async ({ browser }) => {
      await speak(lang);
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(
        ([key, save, museum]) => {
          localStorage['downtown-abyss'] ??= JSON.stringify(save);
          localStorage[key] ??= JSON.stringify(museum);
        },
        [MUSEUM_KEY, SAVE, MUSEUM] as const,
      );
      const shot = async (what: string): Promise<void> => void (SHOTS && (await page.screenshot({ path: `shots/units-${lang}-${name}-${what}.png` })));
      for (const system of SYSTEMS) {
        measureIn(system);
        await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}&mass=2500`);
        await page.getByRole('button', { name: t('page.settings') }).tap();
        // It starts with metres.
        if (system === 'metric') await expect(chosen(page, t('settings.units'))).toHaveValue('metric');
        await choose(page, t('settings.units'), system);
        await expect(chosen(page, t('settings.units'))).toHaveValue(system);
        await page.getByRole('radiogroup', { name: t('settings.units') }).scrollIntoViewIfNeeded();
        expect(await lost(page, '.screen')).toEqual([]);
        await shot(`setting-${system}`);
        await page.getByRole('button', { name: t('page.back') }).tap();

        await page.getByRole('button', { name: t('page.museum') }).tap();
        await page.locator('.hall').filter({ hasText: t('museum.hall_living') }).tap();
        for (const key of PIECES) {
          await page.locator('.card').filter({ has: page.locator('b').getByText(t(`thing.${key}`), { exact: true }) }).tap();
          const sheet = page.locator('.placard');
          await expect(sheet.locator('strong')).toHaveText(t(`thing.${key}`));
          const { w, h, d } = ARCH[key];
          expect(await sheet.ariaSnapshot()).toContain(key === 'person' ? t('museum.tall', { high: thingSize(h) }) : t('museum.size', { long: thingSize(Math.max(w, d)), high: thingSize(h) }));
          await expect(sheet.locator('.metres b').first()).toHaveText(system === 'metric' ? 'm' : 'ft');
          expect(await lost(page, '.placard')).toEqual([]);
          if (SHOTS) await page.waitForTimeout(1200);
          await shot(`sheet-${key}-${system}`);
          await page.keyboard.press('Escape');
        }

        // The choice is kept.
        await page.reload();
        await page.locator('.title .primary').tap();
        const hud = page.locator('.hud');
        await expect(hud).toContainText(new RegExp(`[0-9] ${system === 'metric' ? 'm' : 'ft'}`));
        const r = await page.evaluate(() => (window as never as { abyss: { game: { hole: { r: number } } } }).abyss.game.hole.r);
        if (system === 'imperial') expect(await hud.innerText()).toContain(holeSize(r));
        // Slips and signs over the city come and go, but the size stays where it is.
        expect(await lost(page, '.hud .tally')).toEqual([]);
        await shot(`hole-${system}`);
        await page.keyboard.press('m');
        await expect(page.locator('.map-scale')).toHaveText(system === 'metric' ? /\d k?m$/ : /\d (ft|mi)$/);
        if (SHOTS) await page.waitForTimeout(2500);
        await shot(`map-${system}`);
      }
      expect(errors).toEqual([]);
      measureIn('metric');
      await context.close();
    });
