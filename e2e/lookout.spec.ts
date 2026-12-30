/** Pictures of the balloon that the survey crawler lets up at level 4, to be looked at by a person. SCENE=day,night,winter picks some of them. */
import { expect, test } from '@playwright/test';
import { places } from './places';
import { t } from './words';

interface Hooks {
  game: {
    attention: number;
    hunger: number;
    time: number;
    mass: number;
    hole: { x: number; z: number; r: number };
    choice: unknown[] | null;
    choose(m: unknown): void;
    gulp(): void;
    crews: { heli: { active: boolean }; air: { truce: number } };
    lookout: { sees: boolean; balloon: { phase: string; x: number; z: number; t: number } };
  };
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
declare const window: { abyss: Hooks };

const SCENES: Record<string, { width: number; height: number; mass: number; clock: number; season: string }> = {
  day: { width: 390, height: 844, mass: 200, clock: 20, season: 'summer' },
  night: { width: 844, height: 390, mass: 900, clock: 135, season: 'autumn' },
  winter: { width: 320, height: 568, mass: 60, clock: 40, season: 'winter' },
};

for (const name of process.env['SCENE']?.split(',') ?? Object.keys(SCENES)) {
  test(`lookout ${name}`, async ({ browser }) => {
    const s = SCENES[name]!;
    const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((season) => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, taught: true, settings: { season } })), s.season);
    await page.goto('./?debug&nosw&fixed=low&seed=7');
    const at = (await places(page, ['fields']))['fields']!;
    await page.goto(`./?debug&nosw&fixed&seed=7&mass=${s.mass}&at=${at.map((v) => v.toFixed(0)).join(',')}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((clock) => (window.abyss.game.time = clock), s.clock);
    /** Goes on until `what` (the text of a function) says so, and takes a picture. */
    const until = async (what: string, seconds: number, shot: string): Promise<void> => {
      const found = await page.evaluate(
        ([test, time, mass, clock]) => {
          const { abyss } = window;
          const { game } = abyss;
          const ready = (0, eval)(`(${test})`) as (g: Hooks['game']) => boolean;
          for (let k = 0; k < time * 30; k++) {
            if (ready(game)) {
              for (let n = 0; n < 3; n++) abyss.advance(0.034, 0.033);
              return true;
            }
            game.attention = 4.5;
            game.hunger = 90;
            // It takes a while until it comes, and the night would be over.
            game.time = Math.min(game.time, clock + 10);
            game.mass = mass;
            game.crews.air.truce = 0;
            game.crews.heli.active = false;
            if (game.choice) game.choose(game.choice[0]);
            abyss.advance(0.033, 0.033, false);
          }
          return false;
        },
        [what, seconds, s.mass, s.clock] as const,
      );
      await page.screenshot({ path: `shots/lookout-${name}-${shot}.png` });
      expect(found, shot).toBe(true);
    };
    const near = '(k) => (g) => g.lookout.balloon.phase === "watch" && Math.hypot(g.lookout.balloon.x - g.hole.x, g.lookout.balloon.z - g.hole.z) < g.hole.r * k + 4';
    await until(`(${near})(2.2)`, 120, '1-comes');
    await until('(g) => g.lookout.sees', 60, '2-sees');
    await until(`(${near})(0)`, 60, '3-over');
    await page.evaluate(() => window.abyss.game.gulp());
    await until('(g) => g.lookout.balloon.phase === "fall" && g.lookout.balloon.t < 0.4', 2, '4-falls');
    expect(errors).toEqual([]);
    await context.close();
  });
}
