/** The Department on the city map: from the first second of a run, with its own signs. Pictures go to shots/posts-*.png. */
import { expect, test, type Page } from '@playwright/test';
import type { Game } from '../src/sim/game';
import type { Ui } from '../src/ui/ui';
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
  await page.getByRole('radio', { name: t('title.at_cairoli') }).click();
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

for (const lang of ['en', 'it']) {
  test(`an office has five seconds to itself in ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 480 });
    await page.addInitScript((motion) => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, settings: { motion }, taught: true })), lang === 'it' ? 'reduced' : 'auto');
    await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=${lang}&place=messina&at=763,858`);
    await page.getByRole('button', { name: lang === 'it' ? 'Apri i lavori' : t('title.start') }).click();
    await page.waitForFunction("window.abyss.mode === 'play'");
    const result = await page.evaluate(() => {
      const { game, ui, view } = (window as never as { abyss: {
        game: Game;
        ui: Ui;
        view: { debris(): void; crumble(): void };
      } }).abyss;
      ui.hush(true);
      game.department.thaw({ gone: ['heliport', 'motorpool'], parts: 0, stand: 0, asked: false });
      let calls = 0;
      const { debris, crumble } = view;
      view.debris = view.crumble = () => calls++;
      const foundry = [...game.department.targets()].find((o) => o.arch.key === 'corkworks')!;
      game.world.destroy(foundry);
      game.department.update(1);
      game.department.update(1);
      Object.assign(view, { debris, crumble });
      ui.notice('Waiting', 'Next');
      ui.shout('Later');
      ui.notice('Third', 'Last');
      ui.hush();
      ui.notice('Lid', 'Move', 'pink', true);
      const state = ui as unknown as { offices: unknown[]; queue: unknown[]; officeTime: number };
      return { calls, notices: state.offices.length, waiting: state.queue.length, seconds: state.officeTime };
    });
    expect(result).toEqual({ calls: lang === 'it' ? 0 : 2, notices: 1, waiting: 2, seconds: 5 });
    const news = page.locator('.office-news[role=status]');
    await expect(news).toContainText(lang === 'it' ? 'Sede distrutta' : 'Office destroyed');
    await expect(news).toContainText('3/4');
    await expect(news).toContainText(lang === 'it' ? 'Ora la sede centrale è aperta' : 'Headquarters are now open');
    const warning = page.locator('.office-warning');
    await expect(warning).toContainText('Lid');
    await page.evaluate(() => {
      const { ui } = (window as never as { abyss: { ui: Ui } }).abyss;
      ui.shout('5', '', 'now');
      ui.shout('4', '', 'now');
    });
    await expect(warning).toHaveText('4');
    expect(await page.evaluate(() => (window as never as { abyss: { ui: { queue: unknown[] } } }).abyss.ui.queue)).not.toContainEqual(expect.objectContaining({ title: '5' }));
    await page.screenshot({ path: `shots/office-${lang}.png` });
    await page.waitForTimeout(3000);
    await expect(news).toBeVisible();
    await expect(page.locator('.banner')).toBeHidden();
    // Advance the reading clock independently of the frame rate.
    const shown = await page.evaluate(() => {
      const { ui, game } = (window as never as { abyss: { ui: Ui; game: Game } }).abyss;
      const slips = new Set<string>();
      for (let frame = 0; frame < 60; frame++) {
        Object.assign(ui, { slipClock: performance.now() - 250 });
        ui.update(game, { active: false, ox: 0, oy: 0, x: 0, y: 0 }, () => false);
        const slip = document.querySelector('.slot .notice');
        if (slip && !document.querySelector('.office-news')!.textContent) slips.add(slip.textContent!);
      }
      return [...slips];
    });
    await expect(warning).toBeEmpty();
    await expect(news).toBeEmpty();
    expect(shown[0]).toContain('Waiting');
    expect(shown[1]).toContain('Later');
    expect(shown[1]).toContain('Third');
    expect(shown).not.toContain('4');
    expect(shown).not.toContain('5');
    await page.evaluate(() => document.querySelector<HTMLElement>('.chart')!.click());
    await settled(page);
    expect((await signs(page)).map((s) => s.post.left).sort()).toEqual([0, 0, 0, 4]);
    await page.screenshot({ path: `shots/open-${lang}.png` });
  });
}

for (const lang of ['en', 'it']) for (const text of [1, 1.5]) {
  test(`office messages clear the instruments in ${lang} at ${text}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript((text) => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, settings: { text, motion: 'reduced' }, taught: true })), text);
    await page.goto(`./?debug&nosw&fixed=low&lang=${lang}&place=messina&at=584,-1591`);
    await page.getByRole('button', { name: lang === 'it' ? 'Apri i lavori' : t('title.start') }).click();
    await expect(page.locator('.office-lock')).toBeVisible();
    await page.evaluate(() => {
      const { game } = (window as never as { abyss: { game: Game } }).abyss;
      game.update = () => undefined;
      game.hunger = 0;
      Object.assign(game.crews.air.siege, { phase: 'on', need: 4, limit: 3, t: 60 });
    });
    await expect(page.locator('.alarm.on')).toBeVisible();
    await expect(page.locator('.plan')).toBeVisible();
    for (const kind of ['lock', 'news']) {
      if (kind === 'news') await page.evaluate(() => {
        const { game, ui } = (window as never as { abyss: { game: Game; ui: Ui } }).abyss;
        game.department.thaw({ gone: ['heliport', 'foundry', 'motorpool'], parts: 0, stand: 0, asked: false });
        game.hooks.department('branch', game.hole.x, game.hole.z, 100, 'foundry');
        Object.assign(ui, { officeTime: 120 });
      });
      for (const [width, height] of [[320, 568], [390, 740], [640, 360], [844, 390]] as const) {
        await page.setViewportSize({ width, height });
        const sign = page.locator(`.office-${kind}`);
        await expect(sign).toBeVisible();
        const clashes = await sign.evaluate((node) => {
          const a = node.getBoundingClientRect();
          const issues = a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight ? ['screen'] : [];
          for (const name of ['.tally', '.fullness', '.plan', '.alarm.on']) {
            const b = document.querySelector(name)!.getBoundingClientRect();
            if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) issues.push(name);
          }
          return issues;
        });
        await page.screenshot({ path: `shots/office-${kind}-${lang}-${text}-${width}.png` });
        expect.soft(clashes, `${kind} ${width}`).toEqual([]);
      }
    }
  });
}
