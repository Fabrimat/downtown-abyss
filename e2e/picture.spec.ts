/** The graphics card can stop at any time. The run must survive it, and the player must read what to do. */
import { expect, test, type Page } from '@playwright/test';

interface Abyss {
  mode: string;
  advance(seconds: number): void;
  game: { score: number };
  stats(): { quality: string };
  view: { renderer: { getContext(): WebGL2RenderingContext } };
}

const abyss = <T>(page: Page, f: (a: Abyss) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.abyss)`);

/** Breaks the picture as a fault of the card would. Only `restoreContext` brings it back. */
async function lose(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { abyss, box } = window as unknown as { abyss: Abyss; box: { lost?: WEBGL_lose_context } };
    const ext = abyss.view.renderer.getContext().getExtension('WEBGL_lose_context')!;
    (window as unknown as { box: { lost: WEBGL_lose_context } }).box = { ...box, lost: ext };
    ext.loseContext();
  });
}

async function play(page: Page): Promise<void> {
  await page.goto('./?debug&nosw&seed=1&season=summer&mass=600');
  await page.waitForFunction(() => 'abyss' in window);
  await page.getByRole('button', { name: 'Open up' }).click();
  await expect.poll(() => abyss(page, (a) => a.mode)).toBe('play');
}

test('the run goes on when the picture comes back', async ({ page }) => {
  await play(page);
  await lose(page);
  await expect(page.getByRole('alert')).toContainText('The picture is gone');
  expect(await abyss(page, (a) => a.mode)).toBe('paused');
  await page.evaluate(() => (window as unknown as { box: { lost: WEBGL_lose_context } }).box.lost.restoreContext());
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await abyss(page, (a) => a.mode)).toBe('paused');
  // The city is back, not one flat colour.
  const colours = await page.evaluate(() => {
    const { abyss } = window as unknown as { abyss: Abyss };
    abyss.advance(0);
    const gl = abyss.view.renderer.getContext();
    const seen = new Set<string>();
    const dot = new Uint8Array(4);
    for (let i = 1; i < 12; i++) {
      for (let j = 1; j < 12; j++) {
        gl.readPixels((gl.drawingBufferWidth * i) / 12, (gl.drawingBufferHeight * j) / 12, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
        seen.add(dot.join());
      }
    }
    return seen.size;
  });
  expect(colours).toBeGreaterThan(12);
  await page.keyboard.press('KeyP');
  await expect.poll(() => abyss(page, (a) => a.mode)).toBe('play');
});

test('says what to do when it does not, and begins lower after that', async ({ page }) => {
  await play(page);
  await lose(page);
  const again = page.getByRole('button', { name: 'Load again' });
  await expect(again).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('alert')).not.toContainText('Close the browser');
  await again.click();
  await page.waitForFunction(() => 'abyss' in window && (window as unknown as { abyss: Abyss }).abyss.mode === 'title');
  expect(await abyss(page, (a) => a.stats().quality)).toBe('low');
  // A second time in a row a reload is not enough.
  await lose(page);
  await expect(page.getByRole('alert')).toContainText('Close the browser completely', { timeout: 15_000 });
});

test('nothing behind the message can be used with keys', async ({ page }) => {
  const back = (): Promise<void> => page.evaluate(() => (window as unknown as { box: { lost: WEBGL_lose_context } }).box.lost.restoreContext());
  await play(page);
  await page.evaluate(() => {
    const { game } = (window as unknown as { abyss: { game: { mass: number; checkLevel(): void } } }).abyss;
    game.mass *= 3;
    game.checkLevel();
  });
  await expect(page.locator('.copy')).toHaveCount(3);
  // The cards can be picked now.
  await page.waitForTimeout(800);
  await lose(page);
  await expect(page.getByRole('alert')).toBeVisible();
  for (const key of ['Digit1', 'Enter', 'Space', 'KeyP', 'Escape']) await page.keyboard.press(key);
  await back();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.copy')).toHaveCount(3);
  await page.locator('.copy').first().click();
  await expect.poll(() => abyss(page, (a) => a.mode)).toBe('play');

  await page.goto('./?debug&nosw&seed=1&season=summer');
  await page.waitForFunction(() => 'abyss' in window);
  await page.getByRole('button', { name: 'Open up' }).focus();
  await lose(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await page.keyboard.press('Enter');
  expect(await abyss(page, (a) => a.mode)).toBe('title');
  await back();
  await expect(page.getByRole('button', { name: 'Open up' })).toBeFocused();
});

test('says so when the browser gives no picture at all', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : (get as (...a: unknown[]) => RenderingContext | null).call(this, kind, ...rest);
    } as typeof get;
  });
  await page.goto('./?nosw');
  await expect(page.getByRole('alert')).toContainText('The browser has switched off 3D graphics');
  await page.addInitScript(() => Reflect.deleteProperty(window, 'WebGL2RenderingContext'));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('This browser cannot draw the city');
});
