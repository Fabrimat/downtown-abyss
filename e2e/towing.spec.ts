/**
 * A car with a caravan in a turn, one picture after the other, from straight above. Output goes to shots/towing-<way>-<n>.png.
 * SCENE=left,right picks one, SEED=3 another city, NAME=before another file name.
 */
import { expect, test } from '@playwright/test';
import { places } from './places';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 4);
const NAME = process.env['NAME'] ?? 'towing';
const only = process.env['SCENE']?.split(',');
const FRAMES = 6;
/** Metres that the car drives from one picture to the next. */
const STEP = 2.6;
/** Metres above the road. */
const HEIGHT = 36;

interface Obj {
  x: number;
  z: number;
  arch: { key: string };
}
interface Hook {
  view: {
    marksOn: boolean;
    camera: { position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void }; rotation: { set(x: number, y: number, z: number): void }; near: number; far: number; updateProjectionMatrix(): void; updateMatrixWorld(): void };
    eye: ((g: Hook['game']) => void) | null;
  };
  game: {
    time: number;
    dayPhase: number;
    hunger: number;
    attention: number;
    choice: object[] | null;
    choose(o: object): void;
    hole: { x: number; z: number };
    lens: { x: number; z: number };
    world: { land: { height(x: number, z: number): number } };
    traffic: { cars: { active: boolean; way: number; turn: number; turnLen: number; path: Float64Array; v: number; obj: Obj; tow?: object | null }[] };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  /** The car in the pictures. */
  pulls?: { v: number };
}

for (const [name, way] of [['left', -1], ['right', 1]] as const) {
  if (only && !only.includes(name)) continue;
  test(`a caravan turns ${name}`, async ({ browser }) => {
    test.setTimeout(420_000);
    const context = await browser.newContext({ viewport: { width: 720, height: 600 } });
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
      await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' });
      found = await page.evaluate(([w, high]) => {
        const a = (window as never as { abyss: Hook }).abyss;
        const { game } = a;
        for (let k = 0; k < 7000; k++) {
          a.advance(0.1, 1 / 30, false);
          [game.hunger, game.attention] = [90, 0];
          if (game.choice) game.choose(game.choice[0]!);
          const c = game.traffic.cars.find((q) => q.active && (q.tow || q.obj.arch.key === 'tourer') && q.way === w && q.turn > 0 && q.turn < 1 && q.turnLen > 7 && q.v > 2);
          if (!c) continue;
          // Out of the picture, on the outer side of the bend, and by day.
          const [ax, az, mx, mz, bx, bz] = [c.path[0]!, c.path[1]!, c.path[10]!, c.path[11]!, c.path[18]!, c.path[19]!];
          const [dx, dz] = [mx - (ax + bx) / 2, mz - (az + bz) / 2];
          const far = Math.hypot(dx, dz) || 1;
          [game.hole.x, game.hole.z] = [mx + (dx / far) * 16, mz + (dz / far) * 16];
          game.time += ((0.25 - game.dayPhase + 1) % 1) * 180;
          a.pulls = c;
          a.view.marksOn = false;
          a.view.eye = (g) => {
            const { camera: cam } = a.view;
            cam.position.set(cam.position.x - g.lens.x + mx, g.world.land.height(mx, mz) + high, cam.position.z - g.lens.z + mz);
            cam.rotation.set(-Math.PI / 2, 0, 0);
            [cam.near, cam.far] = [2, 200];
            cam.updateProjectionMatrix();
            cam.updateMatrixWorld();
          };
          a.advance(0.04, 1 / 30, true);
          return true;
        }
        return false;
      }, [way, HEIGHT] as const);
      if (found) break;
    }
    expect(found, 'a pair came').toBe(true);
    for (let k = 0; k < FRAMES; k++) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `shots/${NAME}-${name}-${k}.png` });
      // It may have to wait for somebody in between.
      await page.evaluate((by) => {
        const a = (window as never as { abyss: Hook }).abyss;
        for (let t = 0, gone = 0; t < 40 && gone < by; t += 1 / 30) {
          a.advance(0.03, 1 / 30, false);
          gone += a.pulls!.v / 30;
        }
        a.advance(0.03, 1 / 30, true);
      }, STEP);
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}
