/**
 * The rare places: their page in the menu, a brown sign beside a road, and the question mark on the map. Output goes to
 * shots/finds-*.png. SEED=11 takes another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { FINDS, isListed } from '../src/sim/plan/finds';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 1);
const SMALL = { width: 320, height: 568 };
const WIDE = { width: 1280, height: 800 };

interface Hook {
  chart: { stats: { pending: boolean }; locate(x: number, z: number): { x: number; y: number } };
  game: {
    time: number;
    hole: { x: number; z: number; vx: number; vz: number };
    world: { cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } } };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

function listen(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  return errors;
}

/** The nearest thing of a kind to the start, or to a place. */
const nearest = (page: Page, key: string, from: readonly [number, number] = [0, 0]): Promise<[number, number] | null> =>
  page.evaluate(
    ([k, [x, z]]) => {
      const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
      const [a, b] = [Math.floor(x / 56), Math.floor(z / 56)];
      for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const it of cutter.cut(a + i, b + j).items) if (it.arch.key === k) return [it.x, it.z] as [number, number];
      return null;
    },
    [key, from] as const,
  );

for (const [name, size, areas, big] of [
  ['none', SMALL, [], false],
  ['some', SMALL, ['dam', 'mall'], true],
  ['all', WIDE, [...FINDS], false],
] as const) {
  test(`finds page ${name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const errors = listen(page);
    await page.addInitScript((s) => localStorage.setItem('downtown-abyss', JSON.stringify(s)), { version: 1, settings: { bigText: big }, taught: true, feats: { n: { dams: 2, malls: 1 }, areas, mutations: [] } });
    await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=${name === 'some' ? 'it' : 'en'}`);
    await page.waitForFunction(() => 'abyss' in window);
    const link = page.getByRole('button', { name: name === 'some' ? 'Attrazioni' : t('page.finds') });
    await page.locator('.files .dossier', { hasText: name === 'some' ? 'Record' : t('page.records') }).click();
    await link.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `shots/finds-menu-${name}.png` });
    await link.click();
    await expect(page.locator('.card')).toHaveCount(FINDS.length);
    await expect(page.locator('.card .sticker.unknown')).toHaveCount(FINDS.length - areas.length);
    await page.waitForTimeout(300);
    // Nothing sticks out on the right.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `shots/finds-page-${name}.png` });
    await context.close();
    expect(errors).toEqual([]);
  });
}

test('finds sign', async ({ browser }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ viewport: WIDE });
  const page = await context.newPage();
  const errors = listen(page);
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=en`);
  await page.waitForFunction(() => 'abyss' in window);
  const gate = await nearest(page, 'mallgate');
  expect(gate, 'there is a shopping centre').not.toBeNull();
  const sign = await nearest(page, 'sightsign', gate!);
  expect(sign, 'there is a sign').not.toBeNull();
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=en&at=${sign![0].toFixed(1)},${(sign![1] + 5).toFixed(1)}&mass=3`);
  await page.getByRole('button', { name: t('title.start') }).click();
  const [x, z] = sign!;
  for (const clock of [30, 135]) {
    await page.evaluate(
      ([px, pz, c]) => {
        const { abyss } = window as never as { abyss: Hook };
        abyss.game.time = c;
        for (let k = 0; k < 20; k++) {
          Object.assign(abyss.game.hole, { x: px, z: pz, vx: 0, vz: 0 });
          abyss.advance(1 / 15);
        }
      },
      [x, z + 5, clock] as const,
    );
    await page.waitForTimeout(400);
    await page.screenshot({ path: `shots/finds-sign-${clock}.png` });
  }
  await context.close();
  expect(errors).toEqual([]);
});

test('finds map', async ({ browser }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ viewport: SMALL, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = listen(page);
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=en`);
  await page.waitForFunction(() => 'abyss' in window);
  const gate = await nearest(page, 'mallgate');
  expect(gate, 'there is a shopping centre').not.toBeNull();
  for (const [name, off] of [['near', 260], ['far', 700]] as const) {
    await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=en&at=${(gate![0] + off).toFixed(0)},${gate![1].toFixed(0)}&mass=60`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector<HTMLElement>('.chart')!.click());
    await page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 60_000 });
    if (name === 'far') {
      for (let k = 0; k < 2; k++) await page.getByRole('button', { name: t('map.out') }).click();
      await page.waitForTimeout(500);
      await page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 60_000 });
    }
    await page.screenshot({ path: `shots/finds-map-${name}.png` });
    // A little way into the place, from whichever side its gate is on.
    const at = await page.evaluate(([gx, gz]) => (window as never as { abyss: Hook }).abyss.chart.locate(gx, gz), gate!);
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `shots/finds-map-${name}-tap.png` });
    // The map says that there is something only from close by, and never what.
    const chart = page.getByRole('dialog').filter({ has: page.locator('.map-go') });
    await expect(chart).toContainText(t(name === 'near' ? 'map.rumour' : 'area.fields'));
    await page.getByRole('button', { name: t('map.legend'), exact: true }).click();
    await expect(chart).toContainText(t('map.rumour'));
    for (const k of FINDS.filter((f) => !isListed(f))) await expect(chart).not.toContainText(t(`area.${k}`));
    await page.screenshot({ path: `shots/finds-map-${name}-legend.png` });
  }
  await context.close();
  expect(errors).toEqual([]);
});
