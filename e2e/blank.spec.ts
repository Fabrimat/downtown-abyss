/**
 * The page behind the city is never seen. A canvas that gets another size is empty until the next
 * picture, so the size may only change right before one.
 */
import { expect, test, type Page } from '@playwright/test';

interface Hook {
  mode: string;
  stats(): { quality: string };
}
interface Probe {
  /** Milliseconds between two pictures, as the game is told. */
  pace: number;
  /** Pictures that were shown, those of them without anything in them, and how often the canvas got another size. */
  shown: number;
  empty: number;
  sizes: number;
}

test.use({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

/** Looks at the canvas after everything that belongs to a frame, right when it is shown. */
const watch = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    // Neither slow nor quick, so that the level stays until a test wants another one.
    const probe: Probe = { pace: 20, shown: 0, empty: 0, sizes: 0 };
    Object.assign(window, { probe });
    let blank = false;
    for (const side of ['width', 'height'] as const) {
      const was = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side)!;
      Object.defineProperty(HTMLCanvasElement.prototype, side, {
        ...was,
        set(this: HTMLCanvasElement, v: number) {
          if (this.id === 'scene') {
            blank = true;
            probe.sizes++;
          }
          was.set!.call(this, v);
        },
      });
    }
    const gl = WebGL2RenderingContext.prototype;
    for (const draw of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const) {
      const was = gl[draw] as (...a: unknown[]) => void;
      (gl as unknown as Record<string, unknown>)[draw] = function (this: WebGL2RenderingContext, ...a: unknown[]) {
        if (blank && (this.canvas as HTMLCanvasElement).id === 'scene' && this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null) blank = false;
        was.apply(this, a);
      };
    }
    // A phone begins one level higher than a processor that draws, so there is a lower one to go to.
    const ask = gl.getParameter;
    gl.getParameter = function (this: WebGL2RenderingContext, what: number) {
      return what === 0x9246 ? 'ANGLE (Qualcomm, Adreno (TM) 710, OpenGL ES 3.2)' : (ask.call(this, what) as unknown);
    };
    const next = window.requestAnimationFrame.bind(window);
    let told = 0;
    let before = 0;
    let after = false;
    window.requestAnimationFrame = (f) =>
      next((now) => {
        if (now !== before) told += probe.pace;
        before = now;
        f(told);
        if (after) return;
        after = true;
        // Comes after layout, observers and painting.
        const { port1, port2 } = new MessageChannel();
        port2.onmessage = () => {
          after = false;
          probe.shown++;
          if (blank) probe.empty++;
        };
        port1.postMessage(0);
      });
  });

const probe = (page: Page): Promise<Probe> => page.evaluate(() => ({ ...(window as never as { probe: Probe }).probe }));
const pace = (page: Page, ms: number): Promise<void> => page.evaluate((v) => void ((window as never as { probe: Probe }).probe.pace = v), ms);
const quality = (page: Page): Promise<string> => page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats().quality);

/** Waits for a few more pictures, so that an empty one among them has been counted. */
async function more(page: Page): Promise<void> {
  const { shown } = await probe(page);
  // A slow machine without a graphics card needs several seconds for each.
  await expect.poll(async () => (await probe(page)).shown, { timeout: 60_000 }).toBeGreaterThan(shown + 3);
}

test.beforeEach(async ({ page }) => {
  await watch(page);
  await page.goto('./?debug&nosw&seed=7&mass=14&auto');
  await page.waitForFunction(() => 'abyss' in window);
  await expect.poll(() => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode)).toBe('play');
});

test('another level of graphics never shows an empty canvas', async ({ page }) => {
  // It takes some 36 pictures to give in, and a slow machine without a graphics card needs seconds for each.
  test.setTimeout(360_000);
  const from = await quality(page);
  const before = await probe(page);
  // Slow pictures, for as long as it takes to give in.
  await pace(page, 100);
  await expect.poll(() => quality(page), { timeout: 240_000 }).not.toBe(from);
  // The canvas follows with the next picture.
  await expect.poll(async () => (await probe(page)).sizes).toBeGreaterThan(before.sizes);
  await more(page);
  expect((await probe(page)).empty).toBe(before.empty);
});

test('a window that changes its size never shows an empty canvas', async ({ page }) => {
  const before = await probe(page);
  // The bar of the browser goes and comes.
  for (const height of [756, 700, 756, 700]) {
    const { sizes } = await probe(page);
    await page.setViewportSize({ width: 390, height });
    await expect.poll(async () => (await probe(page)).sizes).toBeGreaterThan(sizes);
  }
  await more(page);
  expect((await probe(page)).empty).toBe(before.empty);
});
