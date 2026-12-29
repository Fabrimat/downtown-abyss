/**
 * The eye on the folder of the Department, and the marks at the rim of the hole: they open for
 * whoever sees it, point the right way and move nothing. SHOTS=1 also takes pictures to
 * shots/gaze-*.png.
 */
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/lang/en';
import { it } from '../src/lang/it';
import { WORLD } from '../src/save';
import { STATES } from '../src/ui/casefile';
import { BROAD, t } from './words';

interface Spot { x: number; z: number }
interface Win {
  abyss: {
    mode: string;
    game: {
      attention: number;
      hole: Spot & { r: number };
      services: { lookingOn(): Spot[] };
      crews: { inReach(): { obj: Spot }[] };
      witnesses: { list: unknown[]; update(): boolean };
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

/** Puts patrols that look on, and mixers in reach, on these sides of the hole. Nobody else looks, whoever walks past. */
const around = (page: Page, patrols: [number, number][], mixers: [number, number][] = [], attention = 0): Promise<void> =>
  page.evaluate(
    ([p, m, a]) => {
      const { game } = (window as never as Win).abyss;
      const at = ([dx, dz]: [number, number]): Spot => ({ x: game.hole.x + dx, z: game.hole.z + dz });
      game.attention = a;
      game.services.lookingOn = () => p.map(at);
      game.crews.inReach = () => m.map((s) => ({ obj: at(s) }));
      game.witnesses.list = [];
      game.witnesses.update = () => true;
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

/** How light a colour of the page is, from 0 to 1. */
const light = (color: string): number => {
  const [r, g, b] = color.match(/[0-9.]+/g)!.slice(0, 3).map((n) => {
    const v = Number(n) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

test('the open eye stands out from its flag, in every theme', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await play(page, { motion: 'reduced' });
  await around(page, [[12, 0]]);
  await expect(page.locator('.watch')).toHaveClass(/open/);
  for (const theme of ['', 'dark', 'contrast', 'dark contrast', 'night', 'night dark']) {
    const [ink, paper] = await page.evaluate((names) => {
      const { classList } = document.documentElement;
      for (const n of ['dark', 'contrast', 'night']) classList.toggle(n, names.split(' ').includes(n));
      const flag = document.querySelector<HTMLElement>('.watch')!;
      flag.style.transition = 'none';
      return [getComputedStyle(flag.querySelector('svg')!).stroke, getComputedStyle(flag).backgroundColor] as const;
    }, theme);
    const [a, b] = [light(ink), light(paper)].sort((x, y) => y - x);
    expect((a! + 0.05) / (b! + 0.05), `${theme}: ${ink} on ${paper}`).toBeGreaterThan(4.5);
  }
});

test('the eye leaves room for every word, at every size', async ({ page }) => {
  await play(page, { text: 1, motion: 'reduced' });
  await around(page, [[12, 0]], [], 2.4);
  await expect(page.locator('.watch')).toHaveClass(/open/);
  const words = [en, it].flatMap((l) => [...STATES, 'closed' as const].map((k) => String(l.casefile[k])));
  const wrong: string[] = [];
  // Every system has its own letters, so once more with much wider ones.
  const wider = BROAD.replace('112%', '130%');
  for (const [text, letters] of ['', ', wide letters'].flatMap((l) => [1, 1.25, 1.5, 2].map((n) => [n, l] as const)))
    for (const size of SIZES) {
      if (letters && text === 1 && size === SIZES[0]) {
        await page.addStyleTag({ content: wider });
        await page.evaluate(() => document.fonts.load('800 16px Broad'));
      }
      await page.setViewportSize(size);
      const cut = await page.evaluate(
        ([all, scale]) => {
          const { abyss } = window as never as { abyss: { save: { settings: { text: number } }; ui: { applySettings(): void } } };
          abyss.save.settings.text = scale;
          abyss.ui.applySettings();
          const at = (q: string): DOMRect => document.querySelector(q)!.getBoundingClientRect();
          const word = document.querySelector('.case-state')!;
          const before = word.firstChild!.textContent;
          const out: string[] = [];
          for (const w of all) {
            word.firstChild!.textContent = w;
            const [file, eye, state] = [at('.file'), at('.watch'), at('.case-state')];
            const range = document.createRange();
            range.selectNodeContents(word);
            const over = range.getBoundingClientRect().right - state.right;
            if (over > 0) out.push(`${w} is cut by ${over.toFixed(0)}`);
            if (state.right > eye.left + 1 && eye.bottom > state.top + 1) out.push(`${w} is under the eye`);
            if (eye.right > file.right + 1 || eye.right > innerWidth || eye.left < 0 || eye.bottom > innerHeight) out.push(`${w}: the eye is outside`);
          }
          word.firstChild!.textContent = before;
          return out;
        },
        [words, text] as const,
      );
      wrong.push(...cut.map((c) => `${size.name}, text ${text}${letters}: ${c}`));
    }
  expect(wrong).toEqual([]);
});

for (const lang of ['en', 'it'] as const) {
  test(`the word on the round button stays inside it, at every size, ${lang}`, async ({ page }) => {
    await play(page, { text: 1, motion: 'reduced' }, lang);
    const wrong: string[] = [];
    for (const letters of ['', ', wide letters']) {
      if (letters) {
        await page.addStyleTag({ content: BROAD });
        await page.evaluate(() => document.fonts.load('800 16px Broad'));
      }
      for (const text of [1, 1.25, 1.5, 2])
        for (const size of SIZES) {
          await page.setViewportSize(size);
          const room = await page.evaluate((scale) => {
            const { abyss } = window as never as { abyss: { save: { settings: { text: number } }; ui: { applySettings(): void } } };
            abyss.save.settings.text = scale;
            abyss.ui.applySettings();
            const button = document.querySelector('.gulp')!.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(document.querySelector('.gulp-label')!);
            const word = range.getBoundingClientRect();
            const [x, y] = [button.x + button.width / 2, button.y + button.height / 2];
            // The lower corners of the word are the closest to the edge. Its box is a little taller than the letters.
            const low = word.bottom - word.height * 0.2 - y;
            return button.width / 2 - Math.max(Math.hypot(word.left - x, low), Math.hypot(word.right - x, low));
          }, text);
          if (room < 2) wrong.push(`${size.name}, text ${text}${letters}: ${room.toFixed(1)} left`);
        }
    }
    expect(wrong).toEqual([]);
  });
}

if (process.env['SHOTS']) {
  for (const [name, settings, lang] of [
    ['day', {}, 'it'],
    ['dark', { theme: 'dark' }, 'it'],
    ['stark', { contrast: 'more', text: 1.5 }, 'en'],
    ['left', { leftHand: true }, 'en'],
    ['huge', { text: 2 }, 'it'],
  ] as const) {
    test(`pictures, ${name}`, async ({ page }) => {
      await page.setViewportSize(SIZES[0]);
      await play(page, { motion: 'reduced', ...settings }, lang);
      for (const size of SIZES.filter((s) => name === 'day' || s.name === 'phone' || s.name === 'desk')) {
        await page.setViewportSize(size);
        await around(page, []);
        await expect(page.locator('.watch')).not.toHaveClass(/open/);
        await page.waitForTimeout(800);
        await page.screenshot({ path: `shots/gaze-${name}-${size.name}-shut.png` });
        await around(page, [[13, 6]], [[-12, 3], [2, -14]], 2.4);
        await expect(page.locator('.watch')).toHaveClass(/open/);
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `shots/gaze-${name}-${size.name}-open.png` });
      }
    });
  }
}
