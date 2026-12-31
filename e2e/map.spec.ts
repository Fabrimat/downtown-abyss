/** Pictures of the city map, in portrait and landscape. Output goes to shots/. */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

interface Hook {
  chart: { stats: { pending: boolean; scale: number }; locate(x: number, z: number): { x: number; y: number }; frame(now: number): void };
  game: { hole: { x: number; z: number; vx: number; vz: number }; beacon: { active: boolean; x: number; z: number }; attention: number; crews: { heli: { active: boolean; x: number; z: number } }; trail: { mark(x: number, z: number): void } };
  advance(s: number, dt?: number, draw?: boolean): void;
}

interface Far {
  game: {
    plan: { macro: { anchor(i: number, j: number): [number, number] }; postings: { offices: readonly { branch: string | null; id?: number }[]; work(budget: number, now: () => number): boolean } };
    department: { thaw(c: { gone: string[]; parts: number; stand: number; asked: boolean; sites: number[] }): void };
  };
}

const settled =(page: Page): Promise<unknown> => page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 30_000 });

for (const [mode, size, big] of [
  ['p', { width: 360, height: 740 }, false],
  ['l', { width: 740, height: 360 }, false],
  ['s', { width: 320, height: 568 }, true],
] as const) {
  test(`map ${mode}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((s) => localStorage.setItem('downtown-abyss', JSON.stringify(s)), { version: 1, settings: { bigText: big }, taught: true });
    const at = process.env['AT'];
    await page.goto(`./?debug&nosw&fixed&seed=${process.env['SEED'] ?? 7}&mass=${process.env['MASS'] ?? 60}${at ? `&at=${at}` : ''}`);
    const shot = (name: string): Promise<Buffer> => page.screenshot({ path: `shots/map-${mode}-${name}.png` });
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const { game } = (window as never as { abyss: Hook }).abyss;
      const cx = Math.floor(game.hole.x / 56);
      const cz = Math.floor(game.hole.z / 56);
      for (let k = 0; k < 9; k++) game.trail.mark(cx - k, cz);
      for (let k = 0; k < 6; k++) game.trail.mark(cx - 8, cz + k);
      Object.assign(game.beacon, { active: true, time: 60, x: game.hole.x + 95, z: game.hole.z + 120 });
      Object.assign(game.crews.heli, { active: true, x: game.hole.x - 100, z: game.hole.z - 60 });
    });
    await shot('run');
    await page.evaluate(() => {
      Object.assign((window as never as { abyss: Hook }).abyss.game.hole, { vx: 3, vz: -2 });
      document.querySelector<HTMLElement>('.chart')!.click();
    });
    await settled(page);
    await shot('open');
    await page.touchscreen.tap(size.width * 0.7, size.height * 0.3);
    await settled(page);
    await shot('course');
    await page.getByRole('button', { name: t('map.legend'), exact: true }).click();
    await page.waitForTimeout(150);
    await shot('legend');
    await page.getByRole('button', { name: t('map.legend_close') }).click();
    for (let k = 0; k < 4; k++) await page.getByRole('button', { name: t('map.out') }).click();
    await page.waitForTimeout(500);
    await settled(page);
    await shot('far');
    for (let k = 0; k < 7; k++) await page.getByRole('button', { name: t('map.in') }).click();
    await page.getByRole('button', { name: t('map.home') }).click();
    await page.waitForTimeout(500);
    await settled(page);
    await shot('near');
    await page.getByRole('button', { name: t('map.go'), exact: true }).click();
    await page.waitForTimeout(400);
    await shot('bound');
    expect(errors).toEqual([]);
    await context.close();
  });
}

for (const [screen, size, small] of [
  ['phone', { width: 320, height: 568 }, true],
  ['large', { width: 1440, height: 900 }, false],
] as const) {
  test(`map far from the start, ${screen}`, async ({ browser }) => {
    test.setTimeout(240_000);
    // A large sheet takes long to paint without a graphics card.
    const painted = (): Promise<unknown> => page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 120_000 });
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: small ? 2 : 1, hasTouch: small, isMobile: small });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, taught: true })));
    const open = './?debug&nosw&fixed&seed=7&mass=60';
    await page.goto(open);
    await page.waitForFunction('window.abyss?.game');
    // The middle of the next town to the east. A good walk from there its offices are around the hole.
    const [x, z] = await page.evaluate(() => (window as never as { abyss: Far }).abyss.game.plan.macro.anchor(16, 0));
    await page.goto(`${open}&at=${Math.round(x + 500)},${Math.round(z + 300)}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.waitForTimeout(400);
    // One branch of this town has fallen.
    await page.evaluate(() => {
      const { game } = (window as never as { abyss: Far }).abyss;
      const { postings } = game.plan;
      while (!postings.work(1000, () => performance.now()));
      const foundry = postings.offices.find((q) => q.branch === 'foundry')!;
      game.department.thaw({ gone: ['foundry'], parts: 0, stand: 0, asked: false, sites: [0, 0, foundry.id!] });
      document.querySelector<HTMLElement>('.chart')!.click();
    });
    await painted();
    // A large screen shows the whole town as it opens.
    for (let k = 0; small && k < 3; k++) await page.getByRole('button', { name: t('map.out') }).click();
    await page.waitForTimeout(500);
    await painted();
    if (small) await page.screenshot({ path: `shots/map-far-${screen}.png` });
    await page.getByRole('button', { name: t('map.legend'), exact: true }).click();
    // All of one town, and none of the one around the start, fifteen kilometres away.
    const rows = page.locator('.map-office');
    await expect(rows).toHaveCount(4);
    await expect(rows.filter({ hasText: t('map.post_closed') })).toHaveCount(1);
    for (const text of await rows.allInnerTexts()) expect(text).not.toMatch(/\d\d(\.\d+)? (km|mi)\b/);
    await page.waitForTimeout(150);
    if (!small) await page.screenshot({ path: `shots/map-far-${screen}.png` });
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('the map of a real city ends in grey, and nobody sets a course there', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((s) => localStorage.setItem('downtown-abyss', JSON.stringify(s)), { version: 1, taught: true });
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  const around = (): number => asked.filter((u) => /gent_around[^/]*\.json$/.test(u)).length;
  await page.goto('./?debug&nosw&fixed=low&place=gent');
  await page.getByRole('button', { name: t('title.start') }).click();
  await page.waitForFunction('window.abyss.mode === "play"');
  expect(around()).toBe(0);
  await page.evaluate(() => document.querySelector<HTMLElement>('.chart')!.click());
  await settled(page);
  for (let k = 0; k < 3; k++) await page.getByRole('button', { name: t('map.out') }).click();
  await page.waitForTimeout(500);
  await settled(page);
  expect(around()).toBe(1);
  await page.screenshot({ path: 'shots/map-gent.png' });
  await page.touchscreen.tap(330, 260);
  await expect(page.locator('.map-card')).toContainText(t('map.beyond'));
  await expect(page.locator('.map [aria-live]')).toHaveText(t('map.beyond'));
  await expect(page.locator('.map-go')).toBeHidden();
  // However far one pulls, the city stays in reach.
  for (let k = 0; k < 6; k++) {
    await page.mouse.move(330, 260);
    await page.mouse.down();
    await page.mouse.move(180, 260, { steps: 5 });
    await page.mouse.move(30, 260, { steps: 5 });
    await page.mouse.up();
  }
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as never as { abyss: { chart: { stats: { x: number } } } }).abyss.chart.stats.x)).toBeLessThan(900);
  expect(errors).toEqual([]);
  await context.close();
});
