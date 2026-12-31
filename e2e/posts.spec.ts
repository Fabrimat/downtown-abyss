/** The Department on the city map: from the first second of a run, with its own signs. Pictures go to shots/posts-*.png. */
import { expect, test, type Page } from '@playwright/test';
import type { Game } from '../src/sim/game';
import type { Ui } from '../src/ui/ui';
import { CH } from '../src/sim/terrain';
import { TIP, footprint, meet } from '../src/ui/margin';
import { t } from './words';

type Rect = [number, number, number, number];
interface Sign {
  post: { x: number; z: number; name: string; left: number; office: { branch: string | null } };
  at: { x: number; y: number; to: number | null; text: Rect | null };
}
interface Hook {
  chart: { locate(x: number, z: number): { x: number; y: number }; stats: { x: number; z: number; scale: number; pending: boolean }; flight: object | null; goal: { x: number; z: number } | null; plaques: Sign[] };
  game: { plan: { postings: { work(budget: number, now: () => number): boolean } }; department: { thaw(c: { gone: string[]; parts: number; stand: number; asked: boolean }): void } };
}

// A large sheet takes a while where two browsers share a slow processor.
const settled = (page: Page): Promise<unknown> => page.waitForFunction('!window.abyss.chart.stats.pending && !window.abyss.chart.flight', undefined, { timeout: 120_000 });
const signs = (page: Page): Promise<Sign[]> =>
  page.evaluate(() => (window as never as { abyss: Hook }).abyss.chart.plaques.map(({ post, at }) => ({ post: { x: post.x, z: post.z, name: post.name, left: post.left, office: { branch: post.office.branch } }, at })));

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

const SIZES = [
  ['phone', { width: 360, height: 740 }, {}],
  ['small', { width: 320, height: 568 }, { bigText: true, theme: 'dark' }],
  ['side', { width: 740, height: 360 }, { theme: 'dark' }],
  ['pc', { width: 1280, height: 800 }, {}],
] as const;

const boxes = (at: Sign['at']): readonly (readonly [number, number, number, number])[] => [...footprint(at), ...(at.text ? [at.text] : [])];

/**
 * A place that can be seen has its sign exactly there. The sign of any other one is at the very edge, points to it, and is
 * not under a slip. Gives how many can be seen.
 */
async function clear(page: Page, { width, height }: { width: number; height: number }): Promise<number> {
  const { all, slips, view } = await page.evaluate(() => {
    const { chart } = (window as never as { abyss: Hook }).abyss;
    return {
      all: chart.plaques.map(({ post, at }) => ({ name: post.name, x: post.x, z: post.z, at })),
      slips: ['.map-title', '.map-close', '.map-card', '.map-tools'].map((c) => document.querySelector(c)!.getBoundingClientRect()).map((r): Rect => [r.left, r.top, r.right, r.bottom]),
      view: chart.stats,
    };
  });
  let seen = 0;
  for (const [k, { name, x, z, at }] of all.entries()) {
    const px = width / 2 + ((x - view.x) / CH) * view.scale;
    const py = height * (height > width ? 0.37 : 0.5) + ((z - view.z) / CH) * view.scale;
    if (px >= 0 && py >= 0 && px <= width && py <= height && !slips.some((r) => px >= r[0] && px <= r[2] && py >= r[1] && py <= r[3])) {
      seen++;
      expect(at.to, name).toBeNull();
      expect(Math.hypot(at.x - px, at.y - py), `${name} is on its place`).toBeLessThan(1);
      continue;
    }
    // Only where there is no room for any text they may stand in a second row.
    if (at.text) expect(Math.min(at.x, at.y, width - at.x, height - at.y), `${name} is at the edge`).toBeCloseTo(TIP, 0);
    else expect(width, name).toBe(320);
    expect(Math.cos(at.to! - Math.atan2(py - at.y, px - at.x)), `${name} points to its place`).toBeGreaterThan(0.999);
    for (const r of boxes(at)) {
      for (const q of slips) expect(meet(r, q), `${name} is under a slip`).toBe(false);
      for (const b of all.slice(k + 1)) for (const q of boxes(b.at)) expect(meet(r, q), `${name} and ${b.name} lie on each other`).toBe(false);
    }
  }
  return seen;
}

for (const [name, size, settings] of SIZES) {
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
    await clear(page, size);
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

    // Where it stood, a closed branch stays on the map, crossed out.
    await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.department.thaw({ gone: ['heliport'], parts: 1, stand: 0, asked: false }));
    for (let k = 0; k < 3; k++) await page.getByRole('button', { name: t('map.out') }).click();
    await page.waitForTimeout(500);
    await settled(page);
    const later = await signs(page);
    expect(later.map((s) => s.post.left).sort()).toEqual([0, 1, 1, 3]);
    await page.screenshot({ path: `shots/posts-${name}-far.png` });

    // A tap on a sign takes the office, not the ground under it.
    const open = later.find((s) => s.post.office.branch === 'foundry')!;
    await page.mouse.click(open.at.x, open.at.y);
    await expect(page.locator('.map-card')).toContainText(t('map.foundry'));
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
    const warning = page.locator('.office-warning');
    // A warning does not wait, the note does: the building is seen going down first.
    await expect(warning).toContainText('Lid');
    await expect(news).toContainText(lang === 'it' ? 'Sede distrutta' : 'Office destroyed');
    await expect(news).toContainText('3/4');
    await expect(news).toContainText(lang === 'it' ? 'Ora la sede centrale è aperta' : 'Headquarters are now open');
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

for (const lang of ['en', 'it'] as const) {
  for (const [name, size, settings] of SIZES) {
    test(`the signs of the offices stay on their places while the map is moved, ${name} ${lang}`, async ({ browser }) => {
      test.slow();
      const context = await browser.newContext({ viewport: size, hasTouch: name !== 'pc' });
      const page = await context.newPage();
      // Each size in the light and in the dark.
      const theme = 'theme' in settings === (lang === 'en') ? 'dark' : 'light';
      await page.addInitScript((s) => localStorage.setItem('downtown-abyss', JSON.stringify(s)), { version: 1, settings: { ...settings, theme }, taught: true });
      await page.goto(`./?debug&nosw&fixed&seed=7&lang=${lang}`);
      await page.locator('.title .primary').click();
      await expect(page.locator('.chart')).toBeVisible();
      // As on a quick device: all offices are known before the map is drawn for the first time.
      await page.evaluate(() => {
        const { postings } = (window as never as { abyss: Hook }).abyss.game.plan;
        while (!postings.work(1000, () => performance.now()));
        document.querySelector<HTMLElement>('.chart')!.click();
      });
      await settled(page);
      expect(await signs(page)).toHaveLength(4);
      const seen = [await clear(page, size)];
      const drag = async (x: number, y: number, dx: number, dy: number): Promise<void> => {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 4 });
        // Held still at the end, so that it does not glide on.
        await page.waitForTimeout(200);
        await page.mouse.move(x + dx, y + dy);
        await page.mouse.up();
        await settled(page);
        seen.push(await clear(page, size));
      };
      // Takes hold of a small sheet where most of it is open, and pulls an office there, a part of the way at a time.
      const pull = async (post: Sign['post']): Promise<void> => {
        const { hold, at } = await page.evaluate(({ x, z }) => {
          const slips = ['.map-title', '.map-close', '.map-card', '.map-tools'].map((c) => document.querySelector(c)!.getBoundingClientRect());
          let hold = { x: 0, y: 0 };
          let most = -1;
          for (let px = 4; px < innerWidth; px += 4) for (let py = 4; py < innerHeight; py += 4) {
            const room = Math.min(px, py, innerWidth - px, innerHeight - py, ...slips.map((r) => Math.hypot(Math.max(r.left - px, px - r.right, 0), Math.max(r.top - py, py - r.bottom, 0))));
            if (room > most) [most, hold] = [room, { x: px, y: py }];
          }
          return { hold, at: (window as never as { abyss: Hook }).abyss.chart.locate(x, z) };
        }, { x: post.x, z: post.z });
        const part = (way: number, whole: number): number => Math.max(-whole * 0.3, Math.min(whole * 0.3, way));
        const [dx, dy] = [part(hold.x - at.x, size.width), part(hold.y - at.y, size.height)];
        if (Math.hypot(dx, dy) >= 8) await drag(hold.x, hold.y, dx, dy);
      };
      // The sign at the edge leads to the office, and the map goes there until it can be seen.
      const far = (await signs(page)).find((s) => s.at.to !== null)!;
      await page.mouse.click(far.at.x, far.at.y);
      await settled(page);
      const goal = (): Promise<object | null> => page.evaluate(() => (({ goal }) => goal && { x: goal.x, z: goal.z })((window as never as { abyss: Hook }).abyss.chart));
      expect(await goal()).toEqual({ x: far.post.x, z: far.post.z });
      seen.push(await clear(page, size));
      const to = far.at.to!;
      for (let k = 0; k < 3; k++) {
        // The middle of a large sheet is always open.
        if (name === 'pc') await drag(size.width * 0.5, size.height * 0.45, -Math.cos(to) * size.width * 0.3, -Math.sin(to) * size.height * 0.3);
        else await pull(far.post);
      }
      for (let k = 0; k < 2; k++) {
        await page.locator('.map-tools button').nth(2).click();
        await settled(page);
        seen.push(await clear(page, size));
      }
      // On a small sheet it may still be under a slip. From further out the way to the open part is shorter.
      for (let k = 0; k < 4 && Math.max(...seen) === 0; k++) await pull(far.post);
      if (name === 'pc') await page.screenshot({ path: `shots/posts-moved-${lang}.png` });
      await page.locator('.map-tools button').nth(1).click();
      await settled(page);
      seen.push(await clear(page, size));
      expect(Math.max(...seen), seen.join()).toBeGreaterThan(0);
      expect(Math.min(...seen), seen.join()).toBeLessThan(4);
      await context.close();
    });
  }
}
