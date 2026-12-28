/**
 * Pictures of the play view and the case file on all kinds of screens and grounds. Output goes
 * to shots/ui-*.png. SCREEN=phone,side picks some of the screens, SCENE=night,snow some of the grounds.
 */
import { expect, test, type Page } from '@playwright/test';

interface Hook {
  mode: string;
  game: {
    time: number;
    score: number;
    hunger: number;
    attention: number;
    counts: Record<string, number>;
    chain: { count: number; mask: number; timer: number; span: number };
    hooks: Record<string, (...given: unknown[]) => void>;
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

interface Scene {
  query: string;
  /** Second of the day. */
  clock?: number;
}

const SCREENS: Record<string, { width: number; height: number; scale: number; big?: boolean; huge?: boolean }> = {
  phone: { width: 390, height: 844, scale: 2 },
  huge: { width: 390, height: 844, scale: 2, huge: true },
  sidehuge: { width: 844, height: 390, scale: 2, huge: true },
  small: { width: 320, height: 568, scale: 2, big: true },
  side: { width: 844, height: 390, scale: 2 },
  sidebig: { width: 667, height: 375, scale: 2, big: true },
  pc: { width: 1600, height: 900, scale: 1 },
};

const SCENES: Record<string, Scene> = {
  day: { query: 'at=-420,-420&mass=260&season=summer' },
  night: { query: 'at=252,-196&mass=200&season=autumn', clock: 135 },
  snow: { query: 'at=252,-196&mass=400&season=winter' },
  roof: { query: 'at=-196,-28&mass=6000&season=summer' },
};

const screens = process.env['SCREEN']?.split(',') ?? Object.keys(SCREENS);
const scenes = process.env['SCENE']?.split(',') ?? Object.keys(SCENES);
const langs = process.env['TONGUE']?.split(',') ?? ['en', 'it'];

const act = <T>(page: Page, run: (a: Hook) => T): Promise<T> => page.evaluate(`(${run.toString()})(window.abyss)`);

for (const [screen, s] of Object.entries(SCREENS)) {
  for (const [scene, place] of Object.entries(SCENES)) {
    for (const lang of langs) {
      if (!screens.includes(screen) || !scenes.includes(scene)) continue;
      test(`play view ${screen} ${scene} ${lang}`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale, hasTouch: screen !== 'pc', isMobile: screen !== 'pc' });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.addInitScript((text) => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, taught: true, settings: { text } })), s.huge ? 2 : s.big ? 1.25 : 1);
        await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}&${place.query}`);
        await page.locator('.title .primary').click({ timeout: 60_000 });
        await expect.poll(() => act(page, (a) => a.mode)).toBe('play');
        const shoot = async (name: string): Promise<void> => {
          await page.waitForTimeout(500);
          await page.screenshot({ path: `shots/ui-${screen}-${scene}-${lang}-${name}.png` });
        };
        await page.evaluate((clock) => {
          const { game } = (window as never as { abyss: Hook }).abyss;
          if (clock) game.time = clock;
        }, place.clock);
        await act(page, (a) => a.advance(2, 1 / 30, false));
        if (scene === 'day') await shoot('1-calm');
        await act(page, (a) => {
          const { game } = a;
          game.attention = 2.55;
          game.score = 418_512;
          game.hunger = 64;
          Object.assign(game.counts, { people: 12, vehicles: 7, nature: 31, street: 9 });
          a.advance(0.1, 1 / 30, false);
          Object.assign(game.chain, { count: 4, mask: 0b1011, timer: 60, span: 100 });
          game.hooks['lidAim']!({ x: 0, z: 0, r: 1, big: false });
        });
        await shoot('2-watched');
        if (scene === 'day' || scene === 'night') {
          await page.keyboard.press('c');
          await expect(page.locator('.casefile')).toBeVisible();
          await shoot('3-case');
          await page.locator('.casefile .primary').click();
        }
        if (scene === 'day') {
          await act(page, (a) => (a.game.hunger = 0));
          await shoot('4-closing');
          await act(page, (a) => {
            a.game.hunger = 20;
            a.game.attention = 5;
            a.advance(8);
          });
          await page.waitForTimeout(1800);
          await shoot('5-cork');
        }
        expect(errors).toEqual([]);
        await context.close();
      });
    }
  }
}
