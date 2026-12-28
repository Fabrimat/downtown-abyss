/**
 * The eye on the folder of the Department, and the marks at the rim of the hole: they open for
 * whoever sees it, point the right way and move nothing. SHOTS=1 also takes pictures to
 * shots/gaze-*.png.
 */
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/lang/en';
import { it } from '../src/lang/it';
import { WORLD } from '../src/save';
import { t } from './words';

interface Spot { x: number; z: number }
interface Win {
  abyss: {
    mode: string;
    game: {
      attention: number;
      hole: Spot & { r: number };
      services: { lookingOn(): Spot[] };
      crews: { inReach(): { obj: Spot }[] };
    };
  };
}

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'small', width: 320, height: 568 },
  { name: 'side', width: 844, height: 390 },
  { name: 'desk', width: 1280, height: 800 },
] as const;

async function play(page: Page, settings: Record<string, unknown>, lang: 'en' | 'it' = 'en'): Promise<void> {
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true, settings });
  await page.goto(`./?debug&nosw&fixed=low&seed=7&mass=60&lang=${lang}`);
  await page.getByRole('button', { name: String({ en, it }[lang].title.start) }).click();
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
}

/** Puts patrols that look on, and mixers in reach, on these sides of the hole. */
const around = (page: Page, patrols: [number, number][], mixers: [number, number][] = [], attention = 0): Promise<void> =>
  page.evaluate(
    ([p, m, a]) => {
      const { game } = (window as never as Win).abyss;
      const at = ([dx, dz]: [number, number]): Spot => ({ x: game.hole.x + dx, z: game.hole.z + dz });
      game.attention = a;
      game.services.lookingOn = () => p.map(at);
      game.crews.inReach = () => m.map((s) => ({ obj: at(s) }));
    },
    [patrols, mixers, attention] as const,
  );

const box = (page: Page, q: string): Promise<string> =>
  page.locator(q).evaluate((e) => {
    const b = e.getBoundingClientRect();
    return [b.x, b.y, b.width, b.height].map((n) => n.toFixed(1)).join(' ');
  });

/** Which way the marks point on the screen, in degrees: 0 is right, 90 is down. */
const ways = (page: Page): Promise<number[]> =>
  page.locator('.gazes i.on').evaluateAll((all) =>
    all.map((e) => {
      const m = new DOMMatrix(getComputedStyle(e).transform);
      return Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI);
    }),
  );

test('the eye opens for whoever sees the hole, points to them and moves nothing', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await play(page, { motion: 'reduced' });
  const eye = page.locator('.watch');
  const file = page.locator('.file');
  await around(page, []);
  await expect(eye).not.toHaveClass(/open/);
  await expect(file).toHaveAttribute('aria-label', new RegExp(t('eye.nobody')));
  await expect(page.locator('.gazes i.on')).toHaveCount(0);
  const [flag, folder] = [await box(page, '.watch'), await box(page, '.file')];
  const lid = await eye.locator('.watch-eye').innerHTML();

  await around(page, [[12, 0]]);
  await expect(eye).toHaveClass(/open/);
  await expect(file).toHaveAttribute('aria-label', new RegExp(t('eye.patrol')));
  // Another shape, not only another colour, and room for it from the start.
  expect(await eye.locator('.watch-eye').innerHTML()).not.toBe(lid);
  await expect(eye.locator('.watch-who svg')).toHaveCount(1);
  expect(await box(page, '.watch')).toBe(flag);
  expect(await box(page, '.file')).toBe(folder);
  expect(Math.abs((await ways(page))[0]!)).toBeLessThan(8);

  // The mixer is the more dangerous one, and there are never more than three marks.
  await around(page, [[12, 0], [0, 14]], [[-12, 0], [0, -15]]);
  await expect(file).toHaveAttribute('aria-label', new RegExp(t('eye.mixer')));
  await expect(page.locator('.gazes i.on')).toHaveCount(3);
  const [left, up] = await ways(page);
  expect(Math.abs(left!)).toBeGreaterThan(172);
  expect(Math.abs(up! + 90)).toBeLessThan(8);

  await around(page, []);
  await expect(eye).not.toHaveClass(/open/);
  await expect(page.locator('.gazes i.on')).toHaveCount(0);
});

test('the eye has room at every size, with large text and for the left hand', async ({ page }) => {
  await play(page, { text: 2, motion: 'reduced', leftHand: true }, 'it');
  await around(page, [[12, 0]], [], 2.4);
  await expect(page.locator('.watch')).toHaveClass(/open/);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const cut = await page.evaluate(() => {
      const at = (q: string): DOMRect => document.querySelector(q)!.getBoundingClientRect();
      const [file, eye, state] = [at('.file'), at('.watch'), at('.case-state')];
      const out: string[] = [];
      if (eye.right > file.right + 1 || eye.left < file.left - 1) out.push('beside the folder');
      if (state.right > eye.left + 1) out.push('over the word');
      if (eye.right > innerWidth || eye.left < 0 || eye.bottom > innerHeight) out.push('outside');
      const word = document.querySelector('.case-state')!;
      if (word.scrollWidth > word.clientWidth + 1) out.push('word cut');
      return out;
    });
    expect(cut, size.name).toEqual([]);
  }
});

if (process.env['SHOTS']) {
  for (const [name, settings, lang] of [
    ['day', {}, 'it'],
    ['dark', { theme: 'dark' }, 'it'],
    ['stark', { contrast: 'more', text: 1.5 }, 'en'],
    ['left', { leftHand: true }, 'en'],
  ] as const) {
    test(`pictures, ${name}`, async ({ page }) => {
      await page.setViewportSize(SIZES[0]);
      await play(page, { motion: 'reduced', ...settings }, lang);
      for (const size of SIZES.filter((s) => name === 'day' || s.name === 'phone' || s.name === 'desk')) {
        await page.setViewportSize(size);
        await around(page, []);
        await page.waitForTimeout(1600);
        await page.screenshot({ path: `shots/gaze-${name}-${size.name}-shut.png` });
        await around(page, [[13, 6]], [[-12, 3], [2, -14]], 2.4);
        await page.waitForTimeout(1600);
        await page.screenshot({ path: `shots/gaze-${name}-${size.name}-open.png` });
      }
    });
  }
}
