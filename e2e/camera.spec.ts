/** Pictures of the same place at every distance of the camera, and what each of them costs to draw. */
import { test } from '@playwright/test';
import { t } from './words';

interface Hooks {
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, number>;
  game: { lens: { dist: number }; hole: { r: number } };
}

const SCREENS = { portrait: { width: 390, height: 844 }, landscape: { width: 844, height: 390 } };
/** Mass of a hole at the start, in the middle of a run, and as large as they get. */
const SIZES = { small: 0, medium: 700, large: 600000 };

for (const [screen, viewport] of Object.entries(SCREENS)) {
  for (const [size, mass] of Object.entries(SIZES)) {
    test(`camera ${size} ${screen}`, async ({ browser }) => {
      for (const distance of [0.9, 1, 1.15, 1.6]) {
        const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
        const page = await context.newPage();
        await page.addInitScript((d) => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, taught: true, settings: { distance: d } })), distance);
        await page.goto(`./?debug&nosw&fixed=high&seed=7&mass=${mass}`);
        await page.waitForFunction(() => 'abyss' in window);
        await page.getByRole('button', { name: t('title.start') }).click();
        const cost = await page.evaluate(() => {
          const a = (window as never as { abyss: Hooks }).abyss;
          window.requestAnimationFrame = () => 0;
          a.advance(1);
          const { calls, triangles, chunks, range, instances } = a.stats();
          const { lens, hole } = a.game;
          return { calls, triangles, chunks, range: Math.round(range!), instances, dist: Math.round(lens.dist), radius: Number(hole.r.toFixed(1)) };
        });
        console.log(size, screen, distance, JSON.stringify(cost));
        await page.screenshot({ path: `shots/camera-${size}-${screen}-${distance}.png` });
        await context.close();
      }
    });
  }
}
