/** Pictures of a crossing that is closed for inspection, to be looked at by a person. SCENE=day,night,winter picks some of them. */
import { expect, test } from '@playwright/test';
import { t } from './words';

interface Hooks {
  game: {
    attention: number;
    hunger: number;
    time: number;
    hole: { x: number; z: number; vx: number; vz: number; r: number };
    choice: unknown[] | null;
    choose(m: unknown): void;
    crews: { heli: { active: boolean }; air: { truce: number } };
    quiet: { zone: { phase: string; x: number; z: number; t: number }; gates: { x: number; z: number }[] };
  };
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
declare const window: { abyss: Hooks };

const SCENES: Record<string, { seed: number; width: number; height: number; mass: number; clock: number; season: string }> = {
  day: { seed: 7, width: 390, height: 844, mass: 900, clock: 20, season: 'summer' },
  night: { seed: 11, width: 390, height: 844, mass: 900, clock: 135, season: 'autumn' },
  winter: { seed: 5, width: 320, height: 568, mass: 260, clock: 40, season: 'winter' },
};

for (const name of process.env['SCENE']?.split(',') ?? Object.keys(SCENES)) {
  test(`quiet ${name}`, async ({ browser }) => {
    const s = SCENES[name]!;
    const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((season) => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, taught: true, settings: { season } })), s.season);
    await page.goto(`./?debug&nosw&fixed&seed=${s.seed}&mass=${s.mass}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((clock) => (window.abyss.game.time = clock), s.clock);
    /** Goes on for so many steps, or until the crossing is closed, and draws the last moment. */
    const go = (steps: number, shut: boolean): Promise<boolean> =>
      page.evaluate(
        ([n, wait]) => {
          const { abyss } = window;
          const { game } = abyss;
          let found = false;
          for (let k = 0; k < n && !found; k++) {
            game.attention = 4.5;
            game.hunger = 90;
            game.crews.air.truce = 0;
            game.crews.heli.active = false;
            if (game.choice) game.choose(game.choice[0]);
            abyss.advance(0.033, 0.033, false);
            found = wait && game.quiet.zone.phase === 'shut';
          }
          abyss.advance(0.001, 0.001, true);
          return found;
        },
        [steps, shut] as const,
      );
    expect(await go(3000, true), 'a crossing is closed').toBe(true);
    await page.screenshot({ path: `shots/quiet-${name}-1-notice.png` });
    // To one of the ways in, from outside.
    await page.evaluate(() => {
      const { hole, quiet } = window.abyss.game;
      const { zone } = quiet;
      const g = quiet.gates[0]!;
      const d = Math.hypot(g.x - zone.x, g.z - zone.z) || 1;
      hole.x = g.x + ((g.x - zone.x) / d) * (hole.r + 5);
      hole.z = g.z + ((g.z - zone.z) / d) * (hole.r + 5);
      hole.vx = hole.vz = 0;
    });
    await go(60, false);
    // The camera follows the hole with the pictures.
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `shots/quiet-${name}-2-gate.png` });
    // In the middle, once it is empty.
    await page.evaluate(() => {
      const { hole, quiet } = window.abyss.game;
      hole.x = quiet.zone.x;
      hole.z = quiet.zone.z;
    });
    await go(300, false);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `shots/quiet-${name}-3-inside.png` });
    expect(errors).toEqual([]);
    await context.close();
  });
}
