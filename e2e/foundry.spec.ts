/** Going into the cork foundry in a real browser: the ring, the hall, eating in it, and out through the door. */
import { expect, test } from '@playwright/test';
import { PARTS } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { siteOf } from '../src/sim/plan/site';
import { massFor } from '../tests/places';
import { t } from './words';

const SEED = 3;

interface Hooks {
  game: {
    hunger: number;
    time: number;
    hole: { x: number; z: number; r: number; vx: number; vz: number };
    insides: {
      room: { gone: Uint8Array; share: number } | null;
      me: { x: number; z: number; vx: number; vz: number } | null;
      ring: { kind: string; t: number } | null;
    };
  };
  save: { taught: boolean; settings: { cards: boolean } };
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
declare const window: { abyss: Hooks };

/** Where the foundry around the start stands. */
function foundry(): [number, number] {
  const plan = new Plan(SEED);
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const q = plan.face(i, j).net.blocks.find((b) => b.office?.branch === 'foundry')?.office;
      if (q) return siteOf(q, ...PARTS.branch);
    }
  }
  throw new Error('no foundry');
}

test('one can go into the foundry, eat and leave', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  const [x, z] = foundry();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}&mass=${Math.ceil(massFor(8))}&at=${x},${z}`);
  await page.waitForFunction(() => 'abyss' in window);
  await page.evaluate(() => {
    window.abyss.save.taught = true;
    window.abyss.save.settings.cards = false;
  });
  await page.getByRole('button', { name: t('title.start') }).click();

  // Under it until the ring has closed.
  const before = await page.evaluate(
    ([px, pz]) => {
      const { abyss } = window;
      const { game } = abyss;
      for (let k = 0; k < 150 && !game.insides.room; k++) {
        game.hunger = 90;
        Object.assign(game.hole, { x: px, z: pz, vx: 0, vz: 0 });
        abyss.advance(1 / 30, 1 / 30, false);
      }
      abyss.advance(0.5);
      return { x: game.hole.x, z: game.hole.z, time: game.time };
    },
    [x, z],
  );
  await expect(page.locator('.hud.within .inside-share')).toHaveText(t('inside.destroyed', { n: 0 }));
  await expect(page.locator('.hud .tally')).toBeHidden();

  // Over the nearest thing, until it is gone.
  const eaten = await page.evaluate(() => {
    const { abyss } = window;
    const { insides } = abyss.game;
    const { me, room } = insides;
    for (let k = 0; k < 400 && !room!.share; k++) {
      Object.assign(me!, { x: -6, z: me!.z - 0.1, vx: 0, vz: 0 });
      abyss.advance(1 / 30, 1 / 30, false);
    }
    abyss.advance(1 / 30);
    return room!.share;
  });
  expect(eaten).toBeGreaterThan(0);

  // Out through the door, with the keys.
  await page.evaluate(() => Object.assign(window.abyss.game.insides.me!, { x: 0, z: 52, vx: 0, vz: 0 }));
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(() => !window.abyss.game.insides.room, null, { timeout: 60_000 });
  await page.keyboard.up('ArrowDown');
  const after = await page.evaluate(() => ({ x: window.abyss.game.hole.x, z: window.abyss.game.hole.z }));
  // The city stood still, and the hole is where it was, but for what the key moved it since.
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(6);
  await expect(page.locator('.hud .tally')).toBeVisible();
  expect(errors).toEqual([]);
});
