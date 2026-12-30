/**
 * The pictures that Chrome shows when somebody installs the game, in public/store and the manifests.
 * Run it by hand after a change that can be seen: `npx playwright test --project=shots store.spec.ts`.
 */
import { expect, test } from '@playwright/test';
import { LANGS } from '../src/lang';
import { WORLD } from '../src/save';
import { places } from './places';

interface Hook {
  game: { time: number };
  ui: { hush(): void };
  useAutoplayer(): void;
  advance(seconds: number, dt?: number, draw?: boolean): void;
}

/** In the order of the manifest. */
const SCENES = [
  { area: 'downtown', mass: 9000, play: 5, clock: 20 },
  { area: 'oldtown', mass: 160, play: 5, clock: 20 },
  { area: 'downtown', mass: 3000, play: 5, clock: 78 },
];
/** Of somebody who has played, or the first permits would lie over the city. */
const SAVE = { version: 1, world: WORLD, taught: true, settings: { season: 'spring' }, permits: { size: 9, days: 9, hours: 9, score: 9, meal: 9 } };

for (const lang of LANGS) {
  for (const [k, { area, mass, play, clock }] of SCENES.entries()) {
    test(`picture ${k + 1} for the install window, ${lang}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      await page.addInitScript((save) => (localStorage['downtown-abyss'] ??= JSON.stringify(save)), SAVE);
      await page.goto('./?debug&nosw&fixed=low&seed=7');
      const at = (await places(page, [area]))[area]!;
      await page.goto(`./?debug&nosw&fixed&seed=7&lang=${lang}&at=${at.join(',')}&mass=${mass}`);
      await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
      await page.locator('.title .primary').click();
      await page.evaluate(
        ([clock, play]) => {
          const { abyss } = window as never as { abyss: Hook };
          abyss.useAutoplayer();
          abyss.game.time = clock;
          abyss.advance(play);
          abyss.ui.hush();
        },
        [clock, play] as const,
      );
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `public/store/${lang}/${k + 1}.jpg`, type: 'jpeg', quality: 78 });
      await context.close();
    });
  }
}
