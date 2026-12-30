/** The Department on the city map: from the first second of a run, with its own signs. Pictures go to shots/posts-*.png. */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

interface Sign {
  post: { x: number; z: number; name: string; left: number; office: { branch: string | null } };
  at: { x: number; y: number; to: number | null };
  extent: { side: number; up: number; down: number };
}
interface Hook {
  chart: { stats: { pending: boolean }; plaques: Sign[] };
  game: { department: { thaw(c: { gone: string[]; parts: number; stand: number; asked: boolean }): void } };
}

const settled = (page: Page): Promise<unknown> => page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 60_000 });
const signs = (page: Page): Promise<Sign[]> =>
  page.evaluate(() => (window as never as { abyss: Hook }).abyss.chart.plaques.map(({ post, at, extent }) => ({ post: { x: post.x, z: post.z, name: post.name, left: post.left, office: { branch: post.office.branch } }, at, extent })));

test('in a real city the map shows them as well, before their streets have arrived', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, settings: {}, taught: true })));
  await page.goto('./?debug&nosw&fixed&seed=7&lang=en&place=messina');
  await page.getByRole('button', { name: t('title.start') }).click();
  // Its map comes first.
  await page.waitForFunction("window.abyss.stats().mode === 'play'", undefined, { timeout: 60_000 });
  await page.evaluate(() => document.querySelector<HTMLElement>('.chart')!.click());
  await settled(page);
  expect((await signs(page)).map((s) => s.post.office.branch).sort()).toEqual(['foundry', 'heliport', 'motorpool', null].sort());
  await page.screenshot({ path: 'shots/posts-messina.png' });
  // The ground under it belongs to an ordinary block, and the card still speaks of the office.
  await page.getByRole('button', { name: t('map.legend'), exact: true }).click();
  await page.getByRole('button', { name: t('area.bureau') }).click();
  await settled(page);
  await expect(page.locator('.map-card')).toContainText(t('area.bureau'));
  await expect(page.locator('.map-card')).toContainText('4');
  await context.close();
});

for (const [name, size, settings] of [
  ['phone', { width: 360, height: 740 }, {}],
  ['small', { width: 320, height: 568 }, { bigText: true, theme: 'dark' }],
  ['side', { width: 740, height: 360 }, { theme: 'dark' }],
  ['pc', { width: 1280, height: 800 }, {}],
] as const) {
  test(`the map shows the Department at once, ${name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, hasTouch: name !== 'pc' });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((s) => localStorage.setItem('downtown-abyss', JSON.stringify(s)), { version: 1, settings, taught: true });
    await page.goto('./?debug&nosw&fixed&seed=7&lang=en');
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate(() => document.querySelector<HTMLElement>('.chart')!.click());
    await settled(page);

    // Nobody has been anywhere yet, and all four are there, each to be read and none under a slip.
    const all = await signs(page);
    expect(all.map((s) => s.post.office.branch).sort()).toEqual(['foundry', 'heliport', 'motorpool', null].sort());
    const slips = await page.evaluate(() => ['.map-title', '.map-close', '.map-card', '.map-tools'].map((c) => document.querySelector(c)!.getBoundingClientRect().toJSON() as DOMRect));
    for (const { at, extent: e, post } of all) {
      expect(at.x - e.side, post.name).toBeGreaterThanOrEqual(0);
      expect(at.x + e.side, post.name).toBeLessThanOrEqual(size.width);
      expect(at.y - e.up, post.name).toBeGreaterThanOrEqual(0);
      expect(at.y + e.down, post.name).toBeLessThanOrEqual(size.height);
      for (const r of slips) expect(at.x + e.side <= r.left || at.x - e.side >= r.right || at.y + e.down <= r.top || at.y - e.up >= r.bottom, `${post.name} is under a slip`).toBe(true);
    }
    for (const [k, a] of all.entries()) {
      for (const b of all.slice(k + 1)) {
        const clear = Math.abs(a.at.x - b.at.x) >= a.extent.side + b.extent.side || a.at.y + a.extent.down <= b.at.y - b.extent.up || b.at.y + b.extent.down <= a.at.y - a.extent.up;
        expect(clear, `${a.post.name} and ${b.post.name} lie on each other`).toBe(true);
      }
    }
    await page.screenshot({ path: `shots/posts-${name}.png` });

    // The list says the same, and sets a course.
    await page.getByRole('button', { name: t('map.legend'), exact: true }).click();
    await expect(page.locator('.map-office')).toHaveCount(4);
    expect(await page.evaluate(() => { const l = document.querySelector('.map-legend')!; return l.scrollWidth - l.clientWidth; })).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `shots/posts-${name}-legend.png` });
    await page.getByRole('button', { name: t('area.bureau') }).click();
    await settled(page);
    await expect(page.locator('.map-card')).toContainText(t('area.bureau'));
    await expect(page.locator('.map-card')).toContainText('4');

    // What is closed stays on the map.
    await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.department.thaw({ gone: ['heliport'], parts: 1, stand: 0, asked: false }));
    for (let k = 0; k < 3; k++) await page.getByRole('button', { name: t('map.out') }).click();
    await page.waitForTimeout(500);
    await settled(page);
    const later = await signs(page);
    expect(later.map((s) => s.post.left).sort()).toEqual([0, 1, 1, 3]);
    await page.screenshot({ path: `shots/posts-${name}-far.png` });

    // A tap on a sign takes the office, not the ground under it.
    const shut = later.find((s) => s.post.left === 0)!;
    await page.mouse.click(shut.at.x, shut.at.y);
    await expect(page.locator('.map-card')).toContainText(t('map.heliport'));
    await expect(page.locator('.map-card')).toContainText(t('map.post_closed'));
    expect(errors).toEqual([]);
    await context.close();
  });
}
