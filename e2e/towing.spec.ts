/**
 * A car with a caravan in a turn, one picture after the other. Output goes to shots/towing-<way>-<n>.png.
 * SCENE=left,right picks one, SEED=3 another city, NAME=before another file name.
 */
import { expect, test } from '@playwright/test';
import { places } from './places';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 4);
const NAME = process.env['NAME'] ?? 'towing';
const only = process.env['SCENE']?.split(',');
const FRAMES = 6;

interface Obj {
  x: number;
  z: number;
  arch: { key: string };
}
interface Hook {
  game: {
    hunger: number;
    attention: number;
    choice: object[] | null;
    choose(o: object): void;
    hole: { x: number; z: number };
    traffic: { cars: { active: boolean; way: number; turn: number; turnLen: number; v: number; obj: Obj; tow?: object | null }[] };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

for (const [name, way] of [['left', -1], ['right', 1]] as const) {
  if (only && !only.includes(name)) continue;
  test(`a caravan turns ${name}`, async ({ browser }) => {
    test.setTimeout(420_000);
    const context = await browser.newContext({ viewport: { width: 900, height: 700 } });
    await context.addInitScript(() => localStorage.clear());
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`./?debug&nosw&fixed&seed=${SEED}`);
    const at = await places(page, ['meadow', 'fields', 'suburbs']);
    let found = false;
    for (const [x, z] of Object.values(at)) {
      await page.goto(`./?debug&nosw&fixed&seed=${SEED}&at=${x},${z}&mass=30&season=summer`);
      await page.waitForFunction(() => 'abyss' in window);
      await page.getByRole('button', { name: t('title.start') }).click();
      found = await page.evaluate((w) => {
        const a = (window as never as { abyss: Hook }).abyss;
        const { game } = a;
        for (let k = 0; k < 4000; k++) {
          a.advance(0.1, 1 / 30, false);
          [game.hunger, game.attention] = [90, 0];
          if (game.choice) game.choose(game.choice[0]!);
          const c = game.traffic.cars.find((q) => q.active && (q.tow || q.obj.arch.key === 'tourer') && q.way === w && q.turn > 0 && q.turn < 2 && q.turnLen > 7 && q.v > 2);
          if (!c) continue;
          // Beside the bend, out of its way.
          const [dx, dz] = [game.hole.x - c.obj.x, game.hole.z - c.obj.z];
          const far = Math.hypot(dx, dz) || 1;
          [game.hole.x, game.hole.z] = [c.obj.x + (dx / far) * 11, c.obj.z + (dz / far) * 11];
          a.advance(0.04, 1 / 30, true);
          return true;
        }
        return false;
      }, way);
      if (found) break;
    }
    expect(found, 'a pair came').toBe(true);
    for (let k = 0; k < FRAMES; k++) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `shots/${NAME}-${name}-${k}.png` });
      await page.evaluate(() => (window as never as { abyss: Hook }).abyss.advance(0.6, 1 / 30, true));
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}
