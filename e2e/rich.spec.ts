/** The new graphics are only on when somebody wants them, and never leave a broken picture behind. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { choose, t } from './words';

interface Abyss {
  mode: string;
  advance(seconds: number, dt?: number, draw?: boolean): void;
  save: { settings: { rich: boolean; quality: string } };
  view: { glow: string; extras: Record<string, boolean | number>; renderer: { getContext(): WebGL2RenderingContext } };
}

const abyss = <T>(page: Page, f: (a: Abyss) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.abyss)`);
const glow = (page: Page): Promise<string> => abyss(page, (a) => a.view.glow);

/**
 * Milliseconds until the new graphics are on. They need about seventy programs, and get a little further with every picture.
 * Without a graphics card that takes half a minute, and several times as long where two tests share a slow machine.
 */
const COMING = 180_000;

async function open(page: Page, more = ''): Promise<void> {
  // Small, because the strong levels are slow without a graphics card.
  await page.setViewportSize({ width: 480, height: 640 });
  await page.goto(`./?debug&nosw&seed=7&season=summer&mass=150${more}`);
  await page.waitForFunction(() => 'abyss' in window);
}

/** Different colours in the picture. One flat colour is no city. */
const colours = (page: Page): Promise<number> =>
  page.evaluate(() => {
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

test('a switch puts the new graphics on and off, Automatic leaves them alone, and the times can be saved', async ({ page }) => {
  test.setTimeout(480_000);
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await open(page);
  const heavy = (): boolean => asked.some((u) => /lustre|meter/.test(u));
  await page.getByRole('button', { name: t('page.settings') }).click();
  const rich = page.getByRole('switch', { name: t('settings.rich') });
  await expect(rich).not.toBeChecked();
  await rich.check();
  await page.waitForTimeout(500);
  expect(await glow(page)).toBe('off');
  expect(heavy(), 'nothing heavy is loaded for the others').toBe(false);
  await choose(page, t('settings.quality'), 'high');
  await expect(page.getByText(t('settings.rich_on'))).toBeVisible({ timeout: COMING });
  expect(await colours(page)).toBeGreaterThan(12);
  await page.getByRole('switch', { name: t('settings.meter') }).check();
  await page.getByRole('button', { name: t('progress.file') }).click();
  await expect(page.getByText(t('settings.report_empty'))).toBeVisible();
  await rich.uncheck();
  await expect.poll(() => glow(page)).toBe('off');
  expect(await colours(page)).toBeGreaterThan(12);

  // Pictures that take longer than a second do not count, and without a graphics card that is easily so: also on Low where
  // two tests share a slow machine. A smaller window has half as much to draw.
  await choose(page, t('settings.quality'), 'low');
  await page.setViewportSize({ width: 320, height: 480 });
  await page.getByRole('button', { name: t('page.back') }).click();
  await page.getByRole('button', { name: t('title.start') }).click();
  await expect.poll(() => abyss(page, (a) => a.mode)).toBe('play');
  // The report leaves out the first three seconds, and on a slow machine a run begins with several pictures that do not count.
  await page.evaluate(() => new Promise<void>((done) => {
    let [last, counted] = [performance.now(), 0];
    const next = (now: number): void => {
      if (now - last < 900) counted += Math.max(0, now - last);
      last = now;
      if (counted > 6000) done();
      else requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  }));
  await page.keyboard.press('KeyP');
  await page.getByRole('button', { name: t('page.settings') }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: t('progress.file') }).click();
  const text = readFileSync(await (await file).path(), 'utf8');
  expect(text).toContain('low, plain light');
  expect(text).toMatch(/Between pictures: [\d.]+ ms/);
});

test('they come back whole after a while on a lower level', async ({ page }) => {
  test.setTimeout(480_000);
  await open(page);
  // High is drawn twice here, and a smaller window has half as much to draw.
  await page.setViewportSize({ width: 320, height: 480 });
  const faults: string[] = [];
  page.on('console', (m) => m.type() !== 'log' && /WebGL|GL_|rich light/.test(m.text()) && !m.text().includes('GPU stall') && faults.push(m.text()));
  await page.getByRole('button', { name: t('page.settings') }).click();
  await choose(page, t('settings.quality'), 'high');
  await page.getByRole('switch', { name: t('settings.rich') }).check();
  await expect.poll(() => glow(page), { timeout: COMING }).toBe('on');
  await choose(page, t('settings.quality'), 'low');
  await expect.poll(() => glow(page)).toBe('off');
  await colours(page);
  await choose(page, t('settings.quality'), 'high');
  await expect.poll(() => glow(page), { timeout: COMING }).toBe('on');
  expect(await colours(page)).toBeGreaterThan(12);
  const bare = await page.evaluate(() => {
    const { view } = (window as unknown as { abyss: { view: { scene: { traverse(f: (o: { material?: object }) => void): void }; renderer: { properties: { get(m: object): { currentProgram?: { cacheKey: string }; uniforms?: object } } } } } }).abyss;
    const out: string[] = [];
    view.scene.traverse(({ material }) => {
      const p = material && !Array.isArray(material) ? view.renderer.properties.get(material) : null;
      const key = p?.currentProgram?.cacheKey ?? '';
      if (/ rich /.test(key) && !('uPools' in (p!.uniforms ?? {}))) out.push(key.slice(0, 40));
    });
    return out;
  });
  expect(bare).toEqual([]);
  expect(faults).toEqual([]);
});

test('single effects can be left out, and stay out', async ({ page }) => {
  await open(page);
  const extras = (): Promise<Record<string, boolean | number>> => abyss(page, (a) => ({ ...a.view.extras }));
  const all = { corners: true, glow: true, mirror: true, rain: true, pictures: 0 };
  expect(await extras()).toEqual(all);
  await page.getByRole('button', { name: t('page.settings') }).click();
  await page.getByRole('button', { name: t('page.effects') }).click();
  await page.getByRole('switch', { name: t('settings.glow') }).uncheck();
  await page.getByRole('switch', { name: t('settings.rain') }).uncheck();
  await choose(page, t('settings.pictures'), '30');
  const less = { ...all, glow: false, rain: false, pictures: 30 };
  expect(await extras()).toEqual(less);
  await page.reload();
  await page.waitForFunction(() => 'abyss' in window);
  expect(await extras()).toEqual(less);
  await page.getByRole('button', { name: t('page.settings') }).click();
  await page.getByRole('button', { name: t('page.effects') }).click();
  await expect(page.getByRole('switch', { name: t('settings.glow') })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: t('settings.corners') })).toBeChecked();
});

test('a shader that fails leaves the simple graphics on, and says so', async ({ page }) => {
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const source = gl.shaderSource;
    gl.shaderSource = function (s, code) {
      source.call(this, s, code.includes('vec3 pools(') ? `${code}\nthis is no shader` : code);
    };
  });
  await open(page, '&fixed=high&light=1');
  await expect.poll(() => glow(page), { timeout: 90_000 }).toBe('failed');
  expect(await colours(page)).toBeGreaterThan(12);
});

test('a page that died while they started begins without them', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { save } = (window as unknown as { abyss: Abyss }).abyss;
    save.settings.rich = true;
    save.settings.quality = 'high';
    // Written when this page goes. What follows is what a page that dies leaves behind.
    window.addEventListener('pagehide', () => localStorage.setItem('downtown-abyss picture', '{"drawn":true,"faults":0,"good":0,"trial":true}'));
  });
  await page.reload();
  await page.waitForFunction(() => 'abyss' in window);
  expect(await abyss(page, (a) => [a.save.settings.quality, a.save.settings.rich, a.view.glow])).toEqual(['high', false, 'off']);
  await page.getByRole('button', { name: t('page.settings') }).click();
  await expect(page.getByText(t('settings.rich_failed'))).toBeVisible();
});
