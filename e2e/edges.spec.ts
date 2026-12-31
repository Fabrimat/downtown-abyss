/** A field and the button beside it are one line: the same upper and lower edge, in every size of the text and in both languages. SHOTS=1 takes pictures to shots/edges-*.png. */
import { expect, test, type Page } from '@playwright/test';
import { TEXT_SIZES } from '../src/save';

const SHOTS = process.env['SHOTS'] !== undefined;

/** The way the settings do it, without a new page for each size. */
const grow = (page: Page, text: number): Promise<void> =>
  page.evaluate((n) => {
    const { classList, style } = document.documentElement;
    classList.toggle('big-text', n > 1);
    classList.toggle('huge-text', n > 1.25);
    style.setProperty('--grow', String(Math.max(1, n / 1.25)));
  }, text);

/** The outer edges of some things on the page. */
const edges = (page: Page, ...what: string[]): Promise<{ left: number; right: number; top: number; bottom: number }[]> =>
  page.evaluate((all) => all.map((s) => (({ left, right, top, bottom }) => ({ left, right, top, bottom }))(document.querySelector(s)!.getBoundingClientRect())), what);

for (const lang of ['en', 'it'])
  test(`the name of the city and its button, ${lang}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript(() => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, taught: true, settings: { theme: 'dark', motion: 'reduced' } })));
    await page.setViewportSize({ width: 420, height: 800 });
    await page.goto(`./?debug&nosw&fixed=low&lang=${lang}`);
    await page.locator('.title .city').click({ timeout: 60_000 });
    for (const width of [420, 320, 900]) {
      await page.setViewportSize({ width, height: 800 });
      for (const text of TEXT_SIZES) {
        await grow(page, text);
        const [field, done, card, shut] = await edges(page, '#city-name', '.typed .btn', '.cities .stamp-cards', '.cities .shut');
        const at = `text ${text}, ${width} wide`;
        expect(Math.abs(field!.top - done!.top), `upper edges, ${at}`).toBeLessThan(0.5);
        expect(Math.abs(field!.bottom - done!.bottom), `lower edges, ${at}`).toBeLessThan(0.5);
        expect(field!.bottom - field!.top, `high enough for a finger, ${at}`).toBeGreaterThan(43);
        // And both end where the cards above them do.
        expect(Math.abs(field!.left - card!.left), `left edges, ${at}`).toBeLessThan(0.5);
        expect(Math.abs(done!.right - card!.right), `right edges, ${at}`).toBeLessThan(0.5);
        expect(Math.abs(shut!.right - card!.right), `right edge of the cross, ${at}`).toBeLessThan(0.5);
        expect(done!.left - field!.right, `room between them, ${at}`).toBeGreaterThan(4);
        if (SHOTS && width < 900) await page.locator('.picker .ask').screenshot({ path: `shots/edges-${lang}-${width}-${text}.png` });
      }
    }
  });
