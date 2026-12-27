/**
 * The slips over a run: the choice of a mutation, the map, the pause and the report. What one does next is in
 * sight without scrolling, and nothing runs off the side. SHOTS=1 also takes pictures to
 * shots/slip-*.png, and SCREEN, TONGUE and SCENE=day,night pick some of them, as in title.spec.ts. LETTERS=broad has wider letters.
 */
import { expect, test } from '@playwright/test';
import { WORLD } from '../src/save';
import { BROAD } from './words';

interface Hook {
  mode: string;
  game: {
    time: number;
    score: number;
    choice: unknown;
    deal(): unknown;
    wear(worn: [string, number][]): void;
    hooks: Record<string, (...given: unknown[]) => void>;
  };
}

const SCREENS: Record<string, { width: number; height: number; scale?: number; big?: boolean; huge?: boolean }> = {
  phone: { width: 390, height: 844, scale: 2 },
  huge: { width: 390, height: 844, scale: 2, huge: true },
  sidehuge: { width: 844, height: 390, scale: 2, huge: true },
  small: { width: 320, height: 568, scale: 2, big: true },
  side: { width: 844, height: 390, scale: 2 },
  sidebig: { width: 667, height: 375, scale: 2, big: true },
  pc: { width: 1600, height: 900 },
};
const pick = (name: string, all: string[]): string[] => process.env[name]?.split(',') ?? all;
const shots = process.env['SHOTS'] !== undefined;

/** Runs in the page. */
function trouble(): string[] {
  const out: string[] = [];
  const go = document.querySelector('.slip .primary')?.getBoundingClientRect();
  if (go && (go.top < 0 || go.bottom > innerHeight + 0.5)) out.push(`the main button ends at ${Math.round(go.bottom)} of ${innerHeight}`);
  for (const e of document.querySelectorAll<HTMLElement>('.screen button, .map:not(.keyed) button, .map-legend button, .map-card, .slip, .slip li, .slip .facts > div, .total')) {
    const b = e.getBoundingClientRect();
    if (b.width === 0) continue;
    const name = `${e.className} ${e.textContent}`.trim();
    if (b.left < -0.5 || b.right > innerWidth + 0.5) out.push(`off the screen: ${name}`);
    if (e.tagName === 'BUTTON' && (b.width < 44 || b.height < 44)) out.push(`too small: ${name} ${b.width}x${b.height}`);
    if (e.scrollWidth > e.clientWidth + 1) out.push(`cut off: ${name}`);
  }
  return out;
}

for (const screen of pick('SCREEN', Object.keys(SCREENS))) {
  for (const lang of pick('TONGUE', ['en', 'it'])) {
    for (const scene of pick('SCENE', ['day'])) {
      test(`the slips fit, ${screen} ${scene} ${lang}`, async ({ browser }) => {
        const { width, height, scale = 1, big = false, huge = false } = SCREENS[screen]!;
        const touch = width < 1000;
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? scale : 1, hasTouch: touch, isMobile: touch });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), {
          version: 1,
          world: WORLD,
          taught: true,
          records: [{ score: 482_310, time: 900, radius: 21, city: '', world: WORLD }],
          settings: { bigText: big, ...(huge && { text: 2 }), city: 'Lower Subsidence-on-Sea' },
        });
        await page.goto(`./?debug&nosw&fixed=low&seed=7&mass=900&lang=${lang}`);
        if (process.env['LETTERS']) await page.addStyleTag({ content: BROAD });
        await page.locator('.title .primary').click({ timeout: 60_000 });
        await expect.poll(() => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode)).toBe('play');
        const found: string[] = [];
        const look = async (where: string): Promise<void> => {
          await page.waitForTimeout(700);
          await page.evaluate(() => {
            // A stamp that is still falling is larger than its paper.
            for (const m of document.getAnimations()) if (Number.isFinite(m.effect?.getComputedTiming().endTime)) m.finish();
          });
          for (const line of await page.evaluate(trouble)) found.push(`${where}: ${line}`);
          if (shots) await page.screenshot({ path: `shots/slip-${screen}-${scene}-${lang}-${where}.png` });
        };
        await page.evaluate((night) => {
          const { game } = (window as never as { abyss: Hook }).abyss;
          if (night) game.time = 135;
          game.score = 1_204_300;
          game.wear([['legs', 1], ['jaw', 1], ['crowd', 2]]);
          game.choice = game.deal();
          game.hooks['levelUp']!(2);
        }, scene === 'night');
        await expect(page.locator('.copy')).toHaveCount(3);
        await look('cards');
        await page.locator('.copy').first().click();
        await expect(page.locator('.copy')).toHaveCount(0);
        await page.locator('.chart').click();
        await expect(page.locator('.map')).toBeVisible();
        // The arrows move the sheet, and Enter sets the course to its middle.
        await page.locator('.map canvas').focus();
        for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Enter');
        await expect(page.locator('.map-go')).toBeVisible();
        await look('map');
        await page.locator('.map-key').click();
        await look('legend');
        await page.locator('.map-legend .btn').click();
        await page.locator('.map-close').click();
        await page.locator('.round.pause').click();
        await expect(page.locator('.pause-slip')).toBeVisible();
        await look('pause');
        await page.locator('.doors .tile').last().click();
        await expect(page.locator('.report')).toBeVisible();
        await expect(page.locator('.rank')).toHaveClass(/stamped/);
        await look('report');
        await page.locator('.slip .go .btn').last().click();
        await expect(page.locator('.title')).toBeVisible();
        expect(errors).toEqual([]);
        expect(found).toEqual([]);
        await context.close();
      });
    }
  }
}
