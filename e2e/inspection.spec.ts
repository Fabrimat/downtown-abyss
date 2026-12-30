/** Pictures of the inspection at level 4, to be looked at by a person. SCENE=day,night,winter picks some of them. */
import { expect, test } from '@playwright/test';
import { t } from './words';

interface Obj {
  x: number;
  z: number;
}
interface Hooks {
  game: {
    attention: number;
    hunger: number;
    time: number;
    hole: Obj & { vx: number; vz: number; r: number };
    choice: unknown[] | null;
    choose(m: unknown): void;
    crews: { heli: { active: boolean }; air: { truce: number } };
    inspection: { blocks: { phase: string; t: number; x: number; z: number; ux: number; uz: number }[]; visit: { obj: Obj | null; there: boolean } };
  };
  mode: string;
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
declare const window: { abyss: Hooks };

const SCENES: Record<string, { seed: number; width: number; height: number; mass: number; clock: number; season: string }> = {
  day: { seed: 11, width: 390, height: 844, mass: 260, clock: 20, season: 'summer' },
  night: { seed: 7, width: 390, height: 844, mass: 900, clock: 135, season: 'autumn' },
  winter: { seed: 7, width: 320, height: 568, mass: 60, clock: 40, season: 'winter' },
};

for (const name of process.env['SCENE']?.split(',') ?? Object.keys(SCENES)) {
  test(`inspection ${name}`, async ({ browser }) => {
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
    /** Goes on until a street is in this phase, then stands close to it: a picture of something out of sight is of no use. */
    const until = async (shot: string, phase: 'mark' | 'shut' | 'car', below = 99): Promise<void> => {
      const found = await page.evaluate(
        ([w, least]) => {
          const { abyss } = window;
          const { game } = abyss;
          for (let k = 0; k < 4000; k++) {
            game.attention = 4.5;
            game.hunger = 90;
            game.crews.air.truce = 0;
            game.crews.heli.active = false;
            if (game.choice) game.choose(game.choice[0]);
            abyss.advance(0.033, 0.033, false);
            const { blocks, visit } = game.inspection;
            if (w === 'car' ? visit.there : blocks.some((b) => b.phase === w && b.t < least)) return true;
          }
          return false;
        },
        [phase, below] as const,
      );
      expect(found, shot).toBe(true);
      await page.evaluate(() => window.abyss.advance(0.001, 0.001, true));
      await page.screenshot({ path: `shots/inspection-${name}-${shot}.png` });
    };
    await until('1-car', 'car');
    await until('2-mark', 'mark', 1);
    await until('3-shut', 'shut', 13);
    // Close to it, as somebody who tries to get through.
    await page.evaluate(() => {
      const { hole, inspection } = window.abyss.game;
      const b = inspection.blocks.find((k) => k.phase === 'shut')!;
      const way = (hole.x - b.x) * b.ux + (hole.z - b.z) * b.uz < 0 ? -1 : 1;
      hole.x = b.x + b.ux * way * (hole.r + 3);
      hole.z = b.z + b.uz * way * (hole.r + 3);
      hole.vx = hole.vz = 0;
      for (let k = 0; k < 20; k++) window.abyss.advance(0.033, 0.033, false);
      window.abyss.advance(0.001, 0.001, true);
    });
    // The camera follows the hole with the pictures.
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `shots/inspection-${name}-4-close.png` });
    if (name === 'day') {
      await page.keyboard.press('c');
      await expect(page.getByRole('heading', { name: t('page.casefile') })).toBeVisible();
      await page.screenshot({ path: `shots/inspection-${name}-5-case.png` });
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}
