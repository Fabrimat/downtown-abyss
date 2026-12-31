/**
 * What the hole fancies has a tag with the factor over it, and an arrow at the edge when it is out of
 * sight. No eye grows on the rim unless the settings ask for it. SHOTS=1 also takes pictures to
 * shots/craving-*.png.
 */
import { expect, test, type Page } from '@playwright/test';
import { WORLD } from '../src/save';
import { t } from './words';

interface Thing { x: number; z: number; need: number; reach: number; state: number; arch: { key: string; h: number } }
interface Win {
  abyss: {
    mode: string;
    game: {
      hole: { x: number; z: number; r: number };
      time: number;
      organs: { gaze: Thing | null; stare: number };
      wear(worn: [string, number][]): void;
      world: { chunkAt(x: number, z: number): { objs: (Thing | null)[] } | null };
    };
    view: { charms: { pupil: { visible: boolean } } };
  };
}

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'side', width: 844, height: 390 },
  { name: 'low', width: 568, height: 320 },
  { name: 'desk', width: 1280, height: 800 },
  { name: 'large', width: 1500, height: 890 },
] as const;

async function play(page: Page, settings: Record<string, unknown>, query = ''): Promise<void> {
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true, settings });
  await page.goto(`./?debug&nosw&fixed=low&seed=7&mass=60${query}`);
  await page.getByRole('button', { name: t('title.start') }).click();
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
  await page.evaluate(() => (window as never as Win).abyss.game.wear([['eye', 1]]));
}

/** Lets it fancy the nearest thing of this height and this far away, for as long as the test needs. */
const fancy = (page: Page, from: number, to: number, low: number, high: number): Promise<string> =>
  page.evaluate(
    ([a, b, c, d]) => {
      const { game } = (window as never as Win).abyss;
      const { hole, organs, world } = game;
      let best: Thing | null = null;
      let near = Infinity;
      for (let x = -120; x <= 120; x += 12)
        for (let z = -120; z <= 120; z += 12)
          for (const o of world.chunkAt(hole.x + x, hole.z + z)?.objs ?? []) {
            if (!o || o.state !== 0 || o.arch.h < c || o.arch.h > d) continue;
            const far = Math.hypot(o.x - hole.x, o.z - hole.z);
            if (far < a || far > b || far >= near) continue;
            near = far;
            best = o;
          }
      if (!best) throw new Error('nothing like that here');
      // It picks for itself in the game. Here it is told, and keeps to it.
      Object.defineProperty(organs, 'gaze', { configurable: true, get: () => best, set: () => undefined });
      return (best as Thing).arch.key;
    },
    [from, to, low, high] as const,
  );

const bored = (page: Page): Promise<void> => page.evaluate(() => void Object.defineProperty((window as never as Win).abyss.game.organs, 'gaze', { configurable: true, writable: true, value: null }));

test('a tag with the factor stands over it, waits at the edge when it is out of sight, and fades', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await play(page, { motion: 'reduced' });
  await fancy(page, 4, 14, 0.5, 4);
  const tag = page.locator('.craving.on');
  await expect(tag).toHaveCount(1);
  await expect(tag).toHaveText('x2.5');
  await expect(tag).not.toHaveClass(/far/);
  // No eye on the rim: that is one of the looks that have to be asked for.
  expect(await page.evaluate(() => (window as never as Win).abyss.view.charms.pupil.visible)).toBe(false);

  await bored(page);
  await expect(tag).toHaveCount(0);
  await expect.poll(() => page.locator('.craving').evaluateAll((all) => all.every((e) => getComputedStyle(e).opacity === '0'))).toBe(true);

  await fancy(page, 60, 110, 0.5, 30);
  await expect(tag).toHaveClass(/far/);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const a = document.querySelector('.craving.on .craving-tag')!.getBoundingClientRect();
          const over = [...document.querySelectorAll('.tally, .file, .hands button, .round.pause')].filter((e) => {
            const b = e.getBoundingClientRect();
            return b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          });
          return a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight && over.length === 0;
        }),
      )
      .toBe(true);
    if (size.height < 600 || size.width < 600) continue;
    // Not in the middle, where it would seem to belong to something there.
    const { x, y, width, height } = (await page.locator('.craving.on .craving-tag').boundingBox())!;
    expect(Math.max(Math.abs((x + width / 2) / size.width - 0.5), Math.abs((y + height / 2) / size.height - 0.5)), size.name).toBeGreaterThan(0.25);
  }
});

test('something in plain sight has its tag over it on a phone on its side as well, and the factor follows what is worn', async ({ page }) => {
  await play(page, { motion: 'reduced' });
  await fancy(page, 3, 9, 0.4, 3);
  const tag = page.locator('.craving.on');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expect(tag, size.name).not.toHaveClass(/far/);
  }
  // Another level while it is marked.
  await page.evaluate(() => (window as never as Win).abyss.game.wear([['eye', 2]]));
  await expect(tag).toHaveText('x4');
});

test('it stands still with less movement, and grows an eye only with the looks of mutations', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await play(page, { motion: 'reduced', charms: true });
  await fancy(page, 4, 14, 0.5, 4);
  await expect(page.locator('.craving.on')).toHaveCount(1);
  expect(await page.locator('.craving.on .craving-tag').evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.view.charms.pupil.visible)).toBe(true);
});

if (process.env['SHOTS']) {
  for (const [name, settings, query] of [
    ['day', {}, ''],
    ['night', {}, ''],
    ['rim', { charms: true }, ''],
  ] as const)
    for (const [what, from, to, low, high] of [
      ['small', 4, 14, 0.4, 2],
      ['large', 8, 40, 7, 60],
      ['far', 60, 110, 0.5, 30],
    ] as const)
      for (const size of [SIZES[0], SIZES[1], SIZES[3], SIZES[4]])
        test(`picture, ${name}, ${what}, ${size.name}`, async ({ page }) => {
          await page.setViewportSize(size);
          await play(page, { motion: 'reduced', ...settings }, query);
          if (name === 'night') await page.evaluate(() => void ((window as never as Win).abyss.game.time = 135));
          await fancy(page, from, to, low, high);
          await expect(page.locator('.craving.on')).toHaveCount(1);
          await page.waitForTimeout(2500);
          await page.screenshot({ path: `shots/craving-${name}-${what}-${size.name}.png` });
        });
}
