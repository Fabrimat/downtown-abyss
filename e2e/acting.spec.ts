/**
 * Steering is shown over the running game to whoever is new. SHOTS=1 takes rows of pictures to shots/acting-*.png,
 * and WHO=touch,keys picks some of them.
 */
import { expect, test, type Page } from '@playwright/test';
import { STEPS } from '../src/guide';
import { t } from './words';

interface Hook {
  mode: string;
  advance(seconds: number, dt?: number, draw?: boolean): void;
  game: { score: number; hunger: number; hole: { x: number; z: number }; chain: { count: number; mask: number; timer: number; span: number } };
}
interface Win {
  abyss: Hook;
  /** The clock and the next picture of the game, while a test hands them out. */
  at: number;
  next?: FrameRequestCallback;
  requestAnimationFrame(draw: FrameRequestCallback): number;
}

const shots = process.env['SHOTS'] !== undefined;
const who = process.env['WHO']?.split(',');
const UPRIGHT = { width: 390, height: 844 };

interface Start {
  size: { width: number; height: number };
  touch: boolean;
  settings?: Record<string, unknown>;
}

const SCENES: Record<string, Start> = {
  touch: { size: UPRIGHT, touch: true },
  side: { size: { width: 844, height: 390 }, touch: true },
  small: { size: { width: 320, height: 568 }, touch: true, settings: { theme: 'dark' } },
  left: { size: UPRIGHT, touch: true, settings: { leftHand: true } },
  calm: { size: UPRIGHT, touch: true, settings: { motion: 'reduced' } },
  keys: { size: { width: 1280, height: 800 }, touch: false },
  keyscalm: { size: { width: 1280, height: 800 }, touch: false, settings: { motion: 'reduced' } },
};

/** The first run of somebody who has never played. */
async function begin(page: Page, settings: Record<string, unknown> = {}): Promise<void> {
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, settings: { season: 'spring', ...s } })), settings);
  await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en');
  await page.getByRole('button', { name: t('title.start') }).click();
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
  // It begins some seconds into the game, which are many more where the picture is slow.
  await expect
    .poll(async () => {
      const seen = await page.locator('.acting').isVisible();
      if (!seen) await page.evaluate(() => (window as never as Win).abyss.advance(0.5, 1 / 30, false));
      return seen;
    }, { timeout: 60_000 })
    .toBe(true);
}

/** From now on the game only draws when the test calls `next`. */
const holdFrames = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const w = window as never as Win;
    w.at = performance.now();
    w.requestAnimationFrame = (draw) => {
      w.next = draw;
      return 0;
    };
  });

const place = (page: Page): Promise<{ x: number; z: number }> => page.evaluate(() => ({ x: (window as never as Win).abyss.game.hole.x, z: (window as never as Win).abyss.game.hole.z }));

test('the stick moves by itself, the hole follows it, and both make room for the player', async ({ browser }) => {
  const context = await browser.newContext({ viewport: UPRIGHT, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await begin(page);
  const from = await place(page);
  await expect(page.locator('.stick')).toHaveClass(/on/);
  // It first touches the glass. That takes a second of the game, and much longer where the picture is slow.
  await expect.poll(async () => Math.hypot((await place(page)).x - from.x, (await place(page)).z - from.z), { timeout: 60_000 }).toBeGreaterThan(0.5);
  // The ring of the touch is around the knob.
  const middles = await page.evaluate(() =>
    ['.stick i', '.touch'].map((q) => {
      const b = document.querySelector(q)!.getBoundingClientRect();
      return [b.left + b.width / 2, b.top + b.height / 2];
    }),
  );
  expect(Math.hypot(middles[0]![0]! - middles[1]![0]!, middles[0]![1]! - middles[1]![1]!)).toBeLessThan(3);
  // Nobody has learned anything by watching.
  await expect(page.locator('.guide')).toContainText(t('lesson.move_touch'));
  // Nor has anybody got anything for it.
  expect(await page.evaluate(() => (window as never as Win).abyss.game.score)).toBe(0);
  // It is only a picture: a touch goes through it, to the city.
  const box = (await page.locator('.stick').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 4 });
  await expect(page.locator('.acting')).toBeHidden();
  await expect(page.locator('.guide')).not.toContainText(t('lesson.move_touch'));
  await page.mouse.up();
  await expect(page.locator('.acting')).toBeHidden();
  await context.close();
});

for (const motion of ['full', 'reduced'])
  test(`the ring of the touch is never seen without the knob, motion ${motion}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: UPRIGHT, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await begin(page, { motion });
    await holdFrames(page);
    await expect.poll(() => page.evaluate(() => (window as never as Win).next !== undefined)).toBe(true);
    // One whole showing, with its beginning and its end.
    const seen = await page.evaluate(() => {
      const w = window as never as Win;
      const all: { ring: number; knob: number }[] = [];
      for (let k = 0; k < 50; k++) {
        w.abyss.advance(0.15, 1 / 30, false);
        w.next!((w.at += 50));
        const acting = document.querySelector<HTMLElement>('.acting')!;
        all.push({
          ring: acting.hidden ? 0 : Number(acting.style.getPropertyValue('--here')),
          knob: Number(getComputedStyle(document.querySelector('.stick')!).opacity),
        });
      }
      return all;
    });
    expect(seen.some(({ ring }) => ring > 0.9)).toBe(true);
    for (const { ring, knob } of seen) expect(knob).toBeCloseTo(ring, 2);
    await context.close();
  });

test('drawn keys go down with those of the player', async ({ page }) => {
  await begin(page);
  // Every key has a place of its own.
  const caps = await page.locator('.cap').evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map(({ left, top, right, bottom }) => ({ left, top, right, bottom })));
  expect(caps).toHaveLength(8);
  for (const a of caps) {
    expect(a.right - a.left).toBeGreaterThan(40);
    for (const b of caps) if (a !== b) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
  }
  // The show has both ways to the right go down at once, the player only presses one.
  await page.keyboard.down('w');
  await expect(page.locator('.cap.pressed')).toHaveText(['W']);
  // The player steers, so the step is done. A slow machine needs long for these seconds.
  await page.evaluate(() => (window as never as Win).abyss.advance(4, 1 / 30, false));
  await expect(page.locator('.acting')).toBeHidden();
  await page.keyboard.up('w');
});

test('the chain waits while the drawn keys are in its place', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await begin(page);
  // The next real bite gives it the usual few seconds again.
  const eat = () =>
    page.evaluate(() => {
      const { chain } = (window as never as Win).abyss.game;
      chain.count = 4;
      chain.mask = 7;
      chain.timer = chain.span = 600;
    });
  await eat();
  const chain = page.locator('.diet');
  await expect(chain).toHaveClass(/\bon\b/);
  await expect(page.locator('.acting')).toBeVisible();
  await expect(chain).toHaveCSS('opacity', '0');
  if (shots) await page.screenshot({ path: 'shots/acting-chain-waits.png' });
  // The player steers, the step is done, and the chain is there again.
  await page.keyboard.down('w');
  await expect(page.locator('.cap.pressed')).toHaveText(['W']);
  await expect(chain).toHaveClass(/\baside\b/);
  await page.evaluate(() => (window as never as Win).abyss.advance(4, 1 / 30, false));
  await page.keyboard.up('w');
  await expect(page.locator('.acting')).toBeHidden();
  await eat();
  await expect(chain).toHaveCSS('opacity', '1');
  if (shots) await page.screenshot({ path: 'shots/acting-chain-back.png' });
});

if (shots)
  for (const [name, { size, touch, settings }] of Object.entries(SCENES)) {
    if (who && !who.includes(name)) continue;
    test(`pictures of steering, ${name}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      await begin(page, settings);
      if (touch && settings?.['motion'] !== 'reduced') {
        // The stick at each of its four stops. The game stands still between two looks, so a slow machine misses none of them.
        await holdFrames(page);
        for (const [k, side] of (['up', 'right', 'down', 'left'] as const).entries()) {
          await expect
            .poll(
              async () => {
                await page.evaluate(() => {
                  const w = window as never as Win;
                  for (let k = 0; k < 2; k++) w.next?.((w.at += 50));
                });
                return page.evaluate(() => {
                  const middle = (e: Element) => {
                    const b = e.getBoundingClientRect();
                    return [b.x + b.width / 2, b.y + b.height / 2] as const;
                  };
                  const [x, y] = middle(document.querySelector('.stick.shown i')!);
                  const [cx, cy] = middle(document.querySelector('.stick.shown')!);
                  const [dx, dy] = [x - cx, y - cy];
                  if (Math.hypot(dx, dy) < 20 || Math.min(Math.abs(dx), Math.abs(dy)) > 2) return '';
                  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
                });
              },
              { timeout: 60_000, intervals: [30] },
            )
            .toBe(side);
          await page.screenshot({ path: `shots/acting-${name}-${k}.png` });
        }
        await context.close();
        return;
      }
      const calm = settings?.['motion'] === 'reduced';
      for (let k = 0; k < 8; k++) {
        await page.screenshot({ path: `shots/acting-${name}-${k}.png` });
        await page.evaluate((s) => (window as never as Win).abyss.advance(s), calm ? 1.7 : 0.75);
        await page.waitForTimeout(150);
      }
      await context.close();
    });
  }

/** The later steps, each with everything else already learned. */
if (shots)
  for (const name of ['small', 'side', 'keys'] as const)
    for (const step of ['eat', 'gulp', 'map']) {
      if (who && !who.includes(`${name}-${step}`)) continue;
      const { size, touch, settings } = SCENES[name]!;
      test(`picture of a step, ${name} ${step}`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch });
        const page = await context.newPage();
        const learned = Object.fromEntries(STEPS.filter((s) => s.id !== step).map((s) => [s.id, 9]));
        await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, learned, settings: { season: 'spring', ...settings } });
        await page.goto('./?debug&nosw&fixed=low&seed=7&lang=en');
        await page.getByRole('button', { name: t('title.start') }).click();
        await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
        // The map comes after 70 seconds. Without food a warning would take its place, and the news of that minute go by first.
        await page.evaluate((seconds) => {
          const { abyss } = window as never as Win;
          for (let k = 0; k < seconds; k++) {
            abyss.game.hunger = 95;
            abyss.advance(1, 1 / 30, false);
          }
        }, step === 'map' ? 82 : 4);
        await expect(page.locator('.reel')).toBeVisible();
        for (let k = 0; k < 2; k++) {
          await page.waitForTimeout(700);
          await page.screenshot({ path: `shots/step-${name}-${step}-${k}.png` });
        }
        // The hole is in the middle of the screen, and the slip never lies on it.
        const slip = (await page.locator('.guide').boundingBox())!;
        const [x, y] = [size.width / 2, size.height / 2];
        expect(x > slip.x && x < slip.x + slip.width && y > slip.y && y < slip.y + slip.height).toBe(false);
        await context.close();
      });
    }
