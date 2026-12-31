/** The things that must work on a phone before anything ships. */
import { expect, test as base, type Page } from '@playwright/test';
import { en } from '../src/lang/en';
import { card, choose, chosen, either, like, t } from './words';

interface Hook {
  mode: string;
  goal: { x: number; z: number; area: string } | null;
  chart: { on: boolean; stats: { tiles: number; x: number; z: number; scale: number; pending: boolean } };
  game: { hole: { x: number; z: number; vx: number; vz: number }; season: string; hunger: number; closing: number; mass: number; score: number; gulpWait: number; time: number; attention: number; attentionLevel: number; downs: number; corks: number; crews: { lid: { phase: string }; air: { siege: { phase: string; hits: number }; strain: number } } };
  save: { totals: { downs: number; corks: number } };
  useAutoplayer(): void;
  advance(seconds: number, dt?: number, draw?: boolean): void;
  view: { renderer: { getContext(): WebGL2RenderingContext } };
  stats(): { calls: number; frames: number; triangles: number };
}

/** The part of a run that deals cards. */
interface Dealer {
  level: number;
  owned: Map<string, number>;
  choice: { id: string; kind: string }[] | null;
  hooks: { levelUp(n: number): void };
  deal(): { id: string; kind: string }[];
  wear(worn: [string, number][]): void;
}

const PHONE = { width: 390, height: 844 };

const test = base.extend<{ errors: string[] }>({
  viewport: PHONE,
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1,
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const read = <T>(page: Page, f: (a: Hook) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.abyss)`);

/** Behaviour is what counts here, so it is drawn at the level a machine without a graphics card would settle on. */
async function start(page: Page, query = ''): Promise<void> {
  await page.goto(`./?debug&nosw&fixed=low&seed=7${query}`);
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
}

/**
 * Moves on until the hole has eaten something, which is when a new level counts. Run ahead of the
 * picture, so that it depends neither on the speed of the machine nor on what lies along one street.
 */
async function grow(page: Page): Promise<void> {
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'] as const) {
    await page.keyboard.down(key);
    await read(page, (a) => a.advance(4, 1 / 30, false));
    await page.keyboard.up(key);
    if ((await page.locator('.copy').count()) > 0) return;
  }
}

/** Drags one finger, holds it, then runs a check before letting go. */
async function drag(page: Page, dx: number, dy: number, during: () => Promise<void>): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const { width, height } = page.viewportSize()!;
  const x = width / 2;
  const y = height * 0.62;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let k = 1; k <= 5; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * k) / 5, y: y + (dy * k) / 5 }] });
  await during();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

for (const [name, size] of [
  ['portrait', PHONE],
  ['landscape', { width: 844, height: 390 }],
] as const) {
  test(`one thumb is enough, ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await start(page);
    const from = await read(page, (a) => ({ x: a.game.hole.x, z: a.game.hole.z }));
    await drag(page, 90, 0, async () => {
      await expect.poll(() => read(page, (a) => a.game.hole.x), { timeout: 30_000 }).toBeGreaterThan(from.x + 3);
    });
    await expect.poll(() => read(page, (a) => a.game.gulpWait), { message: 'a drag is not a gulp' }).toBe(0);
    const { width, height } = page.viewportSize()!;
    await page.touchscreen.tap(width / 2, height * 0.6);
    await expect.poll(() => read(page, (a) => a.game.gulpWait)).toBeGreaterThan(0);
    // The page itself never scrolls or zooms.
    expect(await page.evaluate(() => [scrollX, scrollY, visualViewport?.scale, document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight])).toEqual([0, 0, 1, true, true]);
    const stats = await read(page, (a) => a.stats());
    expect(stats.calls).toBeGreaterThan(20);
    expect(stats.calls).toBeLessThan(200);
  });
}

test('keyboard: arrows move, space gulps, escape pauses', async ({ page }) => {
  await start(page);
  const z = await read(page, (a) => a.game.hole.z);
  await page.keyboard.down('ArrowDown');
  await expect.poll(() => read(page, (a) => a.game.hole.z), { timeout: 30_000 }).toBeGreaterThan(z + 2);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.press('Space');
  await expect.poll(() => read(page, (a) => a.game.gulpWait)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: t('pause.resume') })).toBeVisible();
  const time = await read(page, (a) => a.game.time);
  await page.waitForTimeout(400);
  expect(await read(page, (a) => a.game.time)).toBe(time);
  await page.getByRole('button', { name: t('pause.resume') }).click();
  await expect.poll(() => read(page, (a) => a.game.time)).toBeGreaterThan(time);
});

test('the sounds arrive after the start and are played, and the volumes are remembered', async ({ page }) => {
  await start(page);
  const sound = (): Promise<{ ready: string[]; started: number }> => page.evaluate(() => {
    const { sound } = (window as never as { abyss: { sound: { ready: string[]; started: number } } }).abyss;
    return { ready: [...sound.ready], started: sound.started };
  });
  await expect.poll(async () => (await sound()).ready, { timeout: 60_000 }).toEqual(['effects', 'places', 'music']);
  const before = (await sound()).started;
  await page.keyboard.press('Space');
  await expect.poll(async () => (await sound()).started).toBeGreaterThan(before);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: t('page.settings') }).tap();
  for (const [name, value] of [[t('settings.effects'), '30'], [t('settings.music'), '0'], [t('settings.ambience'), '85']] as const) await page.getByLabel(name).fill(value);
  await page.reload();
  await page.getByRole('button', { name: t('page.settings') }).tap();
  for (const [name, value] of [[t('settings.effects'), '30'], [t('settings.music'), '0'], [t('settings.ambience'), '85']] as const) await expect(page.getByLabel(name)).toHaveValue(value);
});

test('hiding the tab pauses the run', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('button', { name: t('pause.resume') })).toBeVisible();
  expect(await read(page, (a) => a.mode)).toBe('paused');
});

test('a run ends, is recorded and can be played again', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const { game } = (window as never as { abyss: Hook }).abyss;
    game.score = 1234;
    game.hunger = 0;
    game.closing = 0.1;
  });
  await expect(page.getByRole('button', { name: t('over.again') })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: t('over.quit') }).tap();
  await page.getByRole('button', { name: t('page.records') }).tap();
  await expect(page.locator('.screen').getByText(/1,2\d\d/).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(like('title.best', { n: '1,2[0-9][0-9]' }))).toBeVisible();
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
});

test('a save from the old map says so once and keeps its records', async ({ page }) => {
  const old = {
    version: 1,
    // From a game that was ahead of this one, like the last record.
    world: 99,
    taught: true,
    records: [
      { score: 4321, time: 90, radius: 3, city: 'Gravelton' },
      { score: 1234, time: 60, radius: 2, city: '' },
      { score: 321, time: 60, radius: 2, city: 'Upper Hollow', world: 99 },
    ],
  };
  // Once only: what the game stores afterwards has to survive the reloads.
  await page.addInitScript((save) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('downtown-abyss', JSON.stringify(save));
  }, old);
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await expect(page.locator('.news')).toHaveCount(1);
  await expect(page.locator('.news')).toContainText(like('title.news'));
  await expect(page.getByText(t('title.best', { n: 4321 }))).toBeVisible();
  await page.getByRole('button', { name: t('page.records') }).tap();
  const records = page.locator('.records li');
  await expect(records).toHaveCount(3);
  await expect(records.first()).toContainText(like('records.row_old', { city: 'Gravelton' }));
  await expect(records.nth(2)).toContainText(like('records.row_old', { city: 'Upper Hollow' }));
  await expect(records.nth(1)).not.toContainText(like('records.row_old'));
  await page.getByRole('button', { name: t('page.back') }).tap();
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  await page.reload();
  await expect(page.getByRole('button', { name: either('title.start', 'title.go_on') })).toBeVisible();
  await expect(page.locator('.news')).toHaveCount(0);
  await expect(page.getByText(t('title.best', { n: 4321 }))).toBeVisible();
});

test('a run goes on after the page was closed, and counts once', async ({ page }) => {
  interface Run {
    mode: string;
    game: { score: number; mass: number; time: number; hole: { x: number; z: number }; world: { missing(): Iterable<unknown> } };
    save: { totals: { runs: number }; modes: { hungry: { records: { score: number }[] } }; open: unknown };
  }
  const look = (): Promise<{ score: number; mass: number; time: number; x: number; z: number; eaten: number }> =>
    page.evaluate(() => {
      const { game } = (window as never as { abyss: Run }).abyss;
      return { score: game.score, mass: game.mass, time: game.time, x: game.hole.x, z: game.hole.z, eaten: [...game.world.missing()].length };
    });
  const totals = (): Promise<[number, number]> =>
    page.evaluate(() => {
      const { save } = (window as never as { abyss: Run }).abyss;
      return [save.totals.runs, save.modes.hungry.records.length] as [number, number];
    });
  await start(page);
  await read(page, (a) => {
    a.useAutoplayer();
    a.advance(20, 1 / 30, false);
  });
  await page.keyboard.press('KeyP');
  const before = await look();
  expect(before.score).toBeGreaterThan(0);
  expect(before.eaten).toBeGreaterThan(0);
  await page.reload();
  const go = page.getByRole('button', { name: t('title.go_on') });
  await expect(go).toBeVisible();
  await expect(page.locator('.left')).toContainText(t('title.left_points', { n: before.score }));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'shots/continue.png' });
  expect(await totals()).toEqual([0, 0]);
  await go.tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  await page.keyboard.press('KeyP');
  const after = await look();
  expect(after.score).toBeGreaterThanOrEqual(before.score);
  expect(after.time - before.time).toBeLessThan(8);
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(30);
  expect(after.eaten).toBeGreaterThanOrEqual(before.eaten);
  // Ended here, it is in the records and cannot be continued.
  await page.getByRole('button', { name: t('pause.end') }).tap();
  await expect(page.getByRole('button', { name: t('over.again') })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: t('title.start') })).toBeVisible();
  expect(await totals()).toEqual([1, 1]);
});

test('a new run asks first when another one was left, and one from an older city leaves its score', async ({ page }) => {
  await start(page);
  await read(page, (a) => {
    a.useAutoplayer();
    a.advance(12, 1 / 30, false);
  });
  await page.reload();
  await page.getByRole('button', { name: t('title.anew') }).tap();
  await expect(page.locator('.ask')).toContainText(like('title.anew_what'));
  await page.getByRole('button', { name: t('progress.keep') }).tap();
  await expect(page.getByRole('button', { name: t('title.go_on') })).toBeVisible();
  await page.getByRole('button', { name: t('title.anew') }).tap();
  await page.getByRole('button', { name: t('title.anew_do') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  const runs = (): Promise<number> => page.evaluate(() => (window as never as { abyss: { save: { totals: { runs: number } } } }).abyss.save.totals.runs);
  expect(await runs()).toBe(1);

  await read(page, (a) => {
    a.useAutoplayer();
    a.advance(12, 1 / 30, false);
  });
  // On the way out the page writes it once more, so it is changed on a page without the game.
  await page.goto('./licences.txt');
  await page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem('downtown-abyss run')!) as { run: { world: number } };
    kept.run.world--;
    localStorage.setItem('downtown-abyss run', JSON.stringify(kept));
    const save = JSON.parse(localStorage.getItem('downtown-abyss')!) as { world: number };
    save.world--;
    localStorage.setItem('downtown-abyss', JSON.stringify(save));
  });
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await expect(page.locator('.news')).toContainText(like('title.spoilt_city'));
  // One after the other, and none is lost.
  await page.locator('.news-close').tap();
  await expect(page.locator('.news')).toContainText(like('title.news'));
  await expect(page.getByRole('button', { name: t('title.start') })).toBeVisible();
  expect(await runs()).toBe(2);
});

test('two windows do not undo what the other one saved', async ({ page, context }) => {
  // Loads the game four times, which takes most of the usual time on a slow machine.
  test.setTimeout(360_000);
  const totals = (p: Page): Promise<[number, string | undefined]> =>
    p.evaluate(() => {
      const { totals, open } = JSON.parse(localStorage.getItem('downtown-abyss')!) as { totals: { runs: number }; open: { id: string } | null };
      return [totals.runs, open?.id] as [number, string | undefined];
    });
  const eat = (p: Page): Promise<void> =>
    read(p, (a) => {
      a.useAutoplayer();
      a.advance(12, 1 / 30, false);
    });
  await start(page);
  await eat(page);
  await page.reload();
  const go = (p: Page) => p.getByRole('button', { name: t('title.go_on') });
  await expect(go(page)).toBeVisible();
  // The other window ends the run, and leaves a new one.
  const other = await context.newPage();
  await other.goto('./?debug&nosw&fixed=low&seed=7');
  await go(other).tap();
  await expect.poll(() => read(other, (a) => a.mode)).toBe('play');
  await other.keyboard.press('KeyP');
  await other.getByRole('button', { name: t('pause.end') }).tap();
  await other.getByRole('button', { name: t('over.again') }).tap();
  await expect.poll(() => read(other, (a) => a.mode)).toBe('play');
  await eat(other);
  await other.close({ runBeforeUnload: true });
  await expect.poll(() => context.pages().length).toBe(1);
  const [runs, open] = await totals(page);
  expect(runs).toBe(1);
  expect(open).toBeTruthy();
  // This one still offers the old run. It loads again instead, and then has the new one.
  await page.evaluate(() => ((window as never as { old: boolean }).old = true));
  await go(page).tap();
  await page.waitForFunction(() => !('old' in window) && 'abyss' in window);
  await expect(go(page)).toBeVisible();
  expect(await totals(page)).toEqual([runs, open]);
});

test('the mode is chosen before a run and remembered, has no trace of hunger without it, and results of its own',async ({ page }) => {
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  const mode = (id: 'hungry' | 'sated') => page.getByRole('radio', { name: t(`mode.${id}`) });
  await expect(mode('hungry')).toBeChecked();
  await page.getByText(t('mode.sated')).tap();
  await expect(mode('sated')).toBeChecked();
  await page.reload();
  await expect(mode('sated')).toBeChecked();
  await expect(mode('hungry')).not.toBeChecked();
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  await expect(page.getByRole('meter', { name: t('hud.fullness') })).toBeHidden();
  // A person right under the hole: seen, counted and announced.
  await page.evaluate(() => {
    const { game } = (window as never as { abyss: { game: Hook['game'] & { score: number; people: { party(x: number, z: number, n: number): void; list: { active: boolean; mode: string; obj: { x: number; z: number } }[] } } } }).abyss;
    game.hunger = 3;
    game.people.party(game.hole.x, game.hole.z, 1);
    // Guests spread out over a few metres: put this one right in the middle.
    for (const w of game.people.list) if (w.active && w.mode === 'idle') Object.assign(w.obj, { x: game.hole.x, z: game.hole.z });
  });
  await expect(page.locator('.folk.go')).toHaveText(like('hud.people'), { timeout: 30_000 });
  await expect(page.getByRole('img', { name: like('hud.swallowed', { n: '[1-9]' }) })).toBeVisible();
  expect(await read(page, (a) => a.game.hunger)).toBe(100);
  // The ring on the ground is a gauge too.
  expect(await page.evaluate(() => (window as never as { abyss: { view: { ring: { visible: boolean } } } }).abyss.view.ring.visible)).toBe(false);
  await page.getByRole('button', { name: t('hud.pause') }).tap();
  await expect(page.getByText(t('pause.endless'))).toBeVisible();
  // The run keeps its mode, whatever is chosen for the next one.
  await page.reload();
  await expect(page.locator('.left')).toContainText(t('mode.sated'));
  await page.getByRole('button', { name: t('title.anew') }).tap();
  await page.getByText(t('mode.hungry')).tap();
  await page.getByRole('button', { name: t('progress.keep') }).tap();
  await expect(page.locator('.left')).toContainText(t('mode.sated'));
  await page.getByRole('button', { name: t('title.go_on') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  await expect(page.getByRole('meter', { name: t('hud.fullness') })).toBeHidden();
  await page.getByRole('button', { name: t('hud.pause') }).tap();
  await page.getByRole('button', { name: t('pause.end') }).tap();
  await expect(page.getByText(t('over.first'))).toBeVisible();
  await page.getByRole('button', { name: t('over.quit') }).tap();
  await expect(mode('hungry')).toBeChecked();
  const line = (id: 'hungry' | 'sated') => page.locator('.mode').filter({ hasText: t(`mode.${id}`) });
  await expect(line('sated')).toContainText(like('title.best'));
  // The other list has not heard of it.
  await expect(line('hungry')).not.toContainText(like('title.best'));
  await page.getByRole('button', { name: t('page.records') }).tap();
  await expect(page.getByRole('tab', { name: t('mode.sated'), selected: true })).toBeVisible();
  await expect(page.locator('.records li')).toHaveCount(1);
});

test('levelling up offers three cards', async ({ page }) => {
  await start(page, '&mass=14');
  await page.evaluate(() => void ((window as never as { abyss: Hook }).abyss.game.mass = 60));
  await grow(page);
  await expect(page.locator('.copy')).toHaveCount(3);
  await page.locator('.copy').nth(1).tap();
  await expect(page.locator('.copy')).toHaveCount(0);
  expect(await read(page, (a) => a.mode)).toBe('play');
});

for (const [name, size] of [
  ['portrait', PHONE],
  ['landscape', { width: 844, height: 390 }],
] as const) {
  test(`cards can be dealt again once, are kept in the collection and listed in the pause, ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    // A save from before there was a collection.
    await page.addInitScript(() => {
      localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, runs: [], totals: { runs: 3 }, taught: true });
    });
    await start(page, '&mass=14');
    // Restless ground is worn already, and one card is always the next level of something.
    const levelUp = (): Promise<void> =>
      page.evaluate(() => {
        const { game } = (window as never as { abyss: { game: Dealer } }).abyss;
        if (game.owned.size === 0) game.wear([['legs', 1]]);
        for (let k = 0; k < 500 && !game.choice?.some((m) => m.id === 'legs'); k++) game.choice = game.deal();
        game.hooks.levelUp(game.level);
      });
    await levelUp();
    const cards = page.locator('.copy');
    await expect(cards).toHaveCount(3);
    await expect(cards.filter({ hasText: t('mutation.legs') })).toContainText(t('cards.upgrade', { n: 2 }));
    const kinds = await read(page, (a) => (a.game as unknown as Dealer).choice!.map((m) => m.kind));
    expect(new Set(kinds).size).toBe(3);
    const names = await cards.locator('strong').allTextContents();

    const again = page.getByRole('button', { name: t('cards.again') });
    const box = (await again.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    // For a moment nothing can be picked, so that nothing is picked by accident.
    await expect(page.locator('.table')).toHaveJSProperty('inert', false);
    if (name === 'portrait') await again.tap();
    else await page.keyboard.press('r');
    await expect(again).toHaveCount(0);
    await expect(cards).toHaveCount(3);
    expect(await cards.locator('strong').allTextContents()).not.toEqual(names);
    await page.keyboard.press('r');
    await expect(cards).toHaveCount(3);
    const picked = (await cards.first().locator('strong').textContent())!;
    await cards.first().tap();
    await expect(cards).toHaveCount(0);

    // It stays used for the rest of the run.
    await levelUp();
    await expect(cards).toHaveCount(3);
    await expect(again).toHaveCount(0);
    await cards.first().tap();
    await expect(cards).toHaveCount(0);

    await page.getByRole('button', { name: t('hud.pause') }).tap();
    const worn = page.locator('.worn');
    await expect(worn).toContainText(t('mutation.legs'));
    await expect(worn).toContainText(like('mutation.legs_effect'));
    await expect(worn).toContainText(picked);
    await page.getByRole('button', { name: t('pause.end') }).tap();
    await page.reload();
    await page.locator('.files .dossier', { hasText: t('page.mutations') }).tap();
    await expect(page.locator('.count')).toHaveText(/^[123] /);
    // It lies under one of the tabs.
    let found = 0;
    for (const tab of await page.getByRole('tab').all()) {
      await tab.tap();
      found += await page.locator('.card.known', { hasText: picked }).count();
    }
    expect(found).toBe(1);
    await page.getByRole('button', { name: t('page.back') }).tap();
    await expect(page.getByRole('button', { name: t('title.start') })).toBeVisible();
  });
}

test('tapping a key while the cards come up does not pick one', async ({ page }) => {
  await start(page, '&mass=14');
  await page.evaluate(() => {
    // Press the moment the cards appear, which is when a tapping player would.
    new MutationObserver((_, o) => {
      const row = document.querySelector<HTMLElement>('.copies');
      if (!row) return;
      o.disconnect();
      document.body.dataset['inert'] = String(row.closest('[inert]') !== null);
      // Space presses what has the focus, also in a part of the page that was switched off a moment ago.
      document.body.dataset['held'] = String(row.contains(document.activeElement));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', bubbles: true }));
    }).observe(document.body, { childList: true, subtree: true });
    (window as never as { abyss: Hook }).abyss.game.mass = 60;
  });
  await grow(page);
  // The first card has the focus from the beginning. On a slow machine it is only taken away for the moment in which nothing can be picked when the next picture comes.
  await expect(page.locator('.table')).toHaveJSProperty('inert', false);
  await expect(page.locator('.copy').first()).toBeFocused();
  expect(await page.evaluate(() => document.body.dataset['inert'])).toBe('true');
  expect(await page.evaluate(() => document.body.dataset['held'])).toBe('false');
  await expect(page.locator('.copy')).toHaveCount(3);
  await page.keyboard.press('Space');
  await expect(page.locator('.copy')).toHaveCount(0);
});

test('a run paused behind the cards goes on after picking one', async ({ page }) => {
  await start(page, '&mass=14');
  await page.evaluate(() => void ((window as never as { abyss: Hook }).abyss.game.mass = 60));
  await grow(page);
  await expect(page.locator('.copy')).toHaveCount(3);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await read(page, (a) => a.mode)).toBe('paused');
  await page.locator('.copy').first().tap();
  await expect(page.locator('.copy')).toHaveCount(0);
  expect(await read(page, (a) => a.mode)).toBe('play');
  const time = await read(page, (a) => a.game.time);
  await expect.poll(() => read(page, (a) => a.game.time)).toBeGreaterThan(time);
});

test('nobody has to mutate: leave the cards, or switch them off for this run or the next', async ({ page }) => {
  const worn = (): Promise<number> => page.evaluate(() => (window as never as { abyss: { game: Dealer } }).abyss.game.owned.size);
  /** Two levels at once, so that a second set of cards would follow the first. */
  const levelUp = (): Promise<void> =>
    page.evaluate(() => {
      const { game } = (window as never as { abyss: { game: { mass: number; level: number; checkLevel(): void } } }).abyss;
      game.mass = 15 * (game.level + 0.5) ** 3;
      game.checkLevel();
    });
  await start(page, '&mass=14');
  await levelUp();
  await expect(page.locator('.copy')).toHaveCount(3);
  // The key that deals again does nothing more when that is used up. It must not send the cards away.
  await expect(async () => {
    // Fresh cards take no keys for a moment, and that moment is long on a slow machine.
    await page.keyboard.press('r');
    await expect(page.getByRole('button', { name: t('cards.again') })).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await page.waitForTimeout(800);
  await page.keyboard.press('r');
  await page.waitForTimeout(200);
  await expect(page.locator('.copy')).toHaveCount(3);
  await page.getByRole('button', { name: t('cards.stay') }).tap();
  await expect(page.locator('.copy')).toHaveCount(0);
  expect(await read(page, (a) => a.mode)).toBe('play');
  await levelUp();
  await page.getByRole('button', { name: t('cards.enough') }).tap();
  await expect(page.locator('.copy')).toHaveCount(0);
  await levelUp();
  await page.waitForTimeout(300);
  await expect(page.locator('.copy')).toHaveCount(0);
  await page.getByRole('button', { name: t('hud.pause') }).tap();
  await expect(page.getByText(t('pause.cards_pure'))).toBeVisible();
  await expect(page.getByRole('switch', { name: t('pause.cards') })).not.toBeChecked();
  expect(await worn()).toBe(0);
  // Only for that run: the title still deals them, until they are switched off there.
  await page.goto('./?debug&nosw&fixed=low&seed=7&mass=14');
  await expect(page.locator('.tile.cards small')).toHaveText(t('title.cards_on'));
  await card(page, 'cards', t('title.cards_off'));
  await expect(page.locator('.tile.cards small')).toHaveText(t('title.cards_off'));
  await page.getByRole('button', { name: t('title.start') }).tap();
  await levelUp();
  await page.waitForTimeout(300);
  await expect(page.locator('.copy')).toHaveCount(0);
  expect(await worn()).toBe(0);
});

test('a season can be chosen, and the run begins in it', async ({ page }) => {
  await page.goto('./?debug&nosw&seed=7');
  const tile = page.locator('.tile.season');
  await expect(tile).not.toHaveClass(/set/);
  await card(page, 'season', t('season.winter'));
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  expect(await read(page, (a) => a.game.season)).toBe('winter');
  await page.goto('./?debug&nosw&seed=7');
  await page.getByRole('button', { name: either('title.start', 'title.go_on') }).waitFor();
  if (await page.locator('.title .anew').isVisible()) await page.locator('.title .anew').tap();
  await expect(tile).toHaveClass(/set/);
  await expect(tile.locator('small')).toHaveText(t('season.winter'));
});

test('nothing stands on the rim until somebody asks for it, whatever was saved before', async ({ page }) => {
  await page.addInitScript(() => localStorage.getItem('downtown-abyss') ?? localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, taught: true, settings: { marks: true, shake: true } })));
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  const shown = (): Promise<boolean> => page.evaluate(() => (window as never as { abyss: { view: { charmsOn: boolean } } }).abyss.view.charmsOn);
  expect(await shown()).toBe(false);
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await expect(page.getByLabel(t('settings.charms'))).not.toBeChecked();
  await page.getByText(t('settings.charms')).tap();
  expect(await shown()).toBe(true);
  await page.getByRole('button', { name: t('page.back') }).tap();
  await page.reload();
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await expect(page.getByLabel(t('settings.charms'))).toBeChecked();
  expect(await shown()).toBe(true);
});

test('settings are kept', async ({ page }) => {
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await choose(page, t('settings.big'), '1.25');
  await choose(page, t('settings.quality'), 'low');
  await page.getByRole('button', { name: t('page.back') }).tap();
  await page.reload();
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await expect(chosen(page, t('settings.quality'))).toHaveValue('low');
  await expect(chosen(page, t('settings.big'))).toHaveValue('1.25');
});

test('the camera moves at once while its distance is chosen, and stays there', async ({ page }) => {
  await start(page);
  const dist = (): Promise<number> => page.evaluate(() => (window as never as { abyss: { game: { lens: { dist: number } } } }).abyss.game.lens.dist);
  // The title screen looks from further away: wait for the first frame of the run.
  await expect.poll(dist).toBeLessThan(37);
  const usual = await dist();
  await page.getByRole('button', { name: t('hud.pause') }).tap();
  await page.getByRole('button', { name: t('page.settings') }).tap();
  const slider = page.getByLabel(t('settings.distance'));
  await expect(slider).toHaveValue('115');
  // The lowest graphics have a limit of their own.
  await expect(slider).toHaveAttribute('max', '125');
  await slider.fill('125');
  await page.screenshot({ path: 'test-results/camera-slider.png' });
  await expect.poll(dist).toBeGreaterThan(usual * 1.07);
  await slider.fill('90');
  await expect.poll(dist).toBeLessThan(usual * 0.8);
  // The rest of the page comes back once the slider is left alone.
  await expect(page.getByRole('radiogroup', { name: t('settings.quality') })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: t('page.settings') }).tap();
  await expect(slider).toHaveValue('90');
});

test('the slider for the camera follows the graphics', async ({ page }) => {
  await page.goto('./?debug&nosw&seed=7');
  await page.getByRole('button', { name: t('page.settings') }).tap();
  const slider = page.getByLabel(t('settings.distance'));
  const line = page.locator('.line', { hasText: t('settings.distance') });
  await choose(page, t('settings.quality'), 'low');
  await expect(slider).toHaveAttribute('max', '125');
  await expect(line).toContainText(t('settings.distance_low'));
  await choose(page, t('settings.quality'), 'high');
  await expect(slider).toHaveAttribute('max', '160');
  await expect(line).toContainText(t('settings.distance_note'));
  await slider.fill('160');
  await expect(page.locator('.sheet')).not.toHaveClass(/peek/);
  await choose(page, t('settings.quality'), 'low');
  await expect(slider).toHaveValue('125');
  await expect(slider).toHaveAttribute('aria-valuetext', t('settings.distance_said', { n: 125 }));
  // The wish itself is kept for better times.
  await choose(page, t('settings.quality'), 'high');
  await expect(slider).toHaveValue('160');
});

test('the game offers to be installed, where the browser can do it', async ({ page }) => {
  const line = page.locator('.line', { hasText: t('offline.install') });
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await page.getByRole('button', { name: t('page.settings') }).tap();
  // What browsers send when they are ready for it.
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => {
        document.body.dataset['asked'] = 'yes';
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(offer);
    document.body.dataset['kept'] = String(offer.defaultPrevented);
  });
  expect(await page.evaluate(() => document.body.dataset['kept'])).toBe('true');
  await line.getByRole('button', { name: t('offline.install_do') }).tap();
  await expect(line).toBeHidden();
  expect(await page.evaluate(() => document.body.dataset['asked'])).toBe('yes');
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
  test('the settings say how to install the game, unless it is installed', async ({ page }) => {
    const line = page.locator('.line', { hasText: t('offline.install') });
    await page.goto('./?debug&nosw&fixed=low&seed=7');
    await page.getByRole('button', { name: t('page.settings') }).tap();
    await expect(line).toContainText(t('offline.install_apple'));
    await expect(line.getByRole('button')).toBeHidden();
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
    await page.reload();
    await page.getByRole('button', { name: t('page.settings') }).tap();
    await expect(page.getByText(t('offline.label'))).toBeVisible();
    await expect(line).toBeHidden();
  });
});

test('a lost graphics context comes back',async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const gl = (window as never as { abyss: Hook }).abyss.view.renderer.getContext();
    const ext = gl.getExtension('WEBGL_lose_context')!;
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 300);
  });
  const resume = page.getByRole('button', { name: t('pause.resume') });
  await expect(resume).toBeVisible();
  await page.waitForTimeout(600);
  await resume.tap();
  const before = await read(page, (a) => a.stats().frames);
  await expect.poll(() => read(page, (a) => a.stats().frames), { timeout: 30_000 }).toBeGreaterThan(before + 2);
  expect((await read(page, (a) => a.stats())).triangles).toBeGreaterThan(1000);
});

test('plays offline and never talks to another host', async ({ page, context, baseURL }) => {
  const foreign: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL!) && !/^(data|blob):/.test(r.url())) foreign.push(r.url());
  });
  await page.goto('./?debug');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect(page.getByRole('button', { name: t('hud.pause') })).toBeVisible();
  // With all of its sounds.
  await expect.poll(() => page.evaluate(() => (window as never as { abyss: { sound: { ready: string[] } } }).abyss.sound.ready.length), { timeout: 60_000 }).toBe(3);
  await context.setOffline(false);
  const manifest = (await (await page.request.get('./manifest.webmanifest')).json()) as { icons: { src: string }[] };
  for (const i of manifest.icons) expect((await page.request.get(`./${i.src}`)).ok()).toBe(true);
  expect(foreign).toEqual([]);
});

/** Moves one or two fingers from one place to another. */
async function fingers(page: Page, from: [number, number][], to: [number, number][], release = true): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: from.map(([x, y], id) => ({ x, y, id })) });
  for (let k = 1; k <= 6; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: from.map(([x, y], id) => ({ x: x + ((to[id]![0] - x) * k) / 6, y: y + ((to[id]![1] - y) * k) / 6, id })) });
  }
  if (release) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

for (const [name, size] of [
  ['portrait', PHONE],
  ['landscape', { width: 844, height: 390 }],
] as const) {
  test(`the map: look around, pick a place, go there, ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await start(page);
    const { width, height } = size;
    await page.getByRole('button', { name: t('hud.map') }).tap();
    await expect.poll(() => read(page, (a) => a.mode)).toBe('map');
    const run = (): Promise<unknown> => read(page, (a) => [a.game.time, a.game.hole.x, a.game.hole.z, a.game.gulpWait]);
    const before = await run();
    const view = (): Promise<{ tiles: number; x: number; z: number; scale: number; pending: boolean }> => read(page, (a) => a.chart.stats);
    const home = await view();
    const spot: [number, number] = [width * 0.55, height * 0.32];

    // One finger moves the paper with it.
    await fingers(page, [spot], [[spot[0] - 120, spot[1] + 40]]);
    await expect.poll(async () => (await view()).x - home.x).toBeGreaterThan(300);
    expect((await view()).z).toBeLessThan(home.z - 60);
    // Two fingers zoom, within limits.
    await fingers(page, [[spot[0] - 20, spot[1]], [spot[0] + 20, spot[1]]], [[spot[0] - 80, spot[1]], [spot[0] + 80, spot[1]]]);
    await expect.poll(async () => (await view()).scale).toBeGreaterThan(home.scale * 2.5);
    for (let k = 0; k < 3; k++) await fingers(page, [[spot[0] - 90, spot[1]], [spot[0] + 90, spot[1]]], [[spot[0] - 15, spot[1]], [spot[0] + 15, spot[1]]]);
    const far = (await view()).scale;
    expect(far).toBeLessThan(home.scale);
    expect((width / far) * 56, 'a view that is wide, but not endless').toBeLessThan(8000);
    // Dragging and pinching never pick anything.
    expect(await read(page, (a) => a.goal)).toBeNull();

    await page.getByRole('button', { name: t('map.home') }).tap();
    await expect.poll(async () => Math.abs((await view()).x - home.x)).toBeLessThan(0.01);
    await page.touchscreen.tap(...spot);
    await expect.poll(() => read(page, (a) => a.goal !== null)).toBe(true);
    await expect(page.locator('.map-card')).toContainText(/(\d+0 m|km) (north|south|east|west)/);
    expect(await run(), 'the run stands still').toEqual(before);

    await page.getByRole('button', { name: t('map.go'), exact: true }).tap();
    await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
    const course = page.locator('.course');
    await expect(course).toContainText(/\d+0 m|km/);
    expect(await page.evaluate('document.querySelector(".map canvas").width'), 'memory is given back').toBe(0);
    expect((await view()).tiles).toBe(0);
    // Nothing that happened on the map steers the hole or makes it gulp.
    await page.waitForTimeout(700);
    expect(await read(page, (a) => [a.game.hole.vx, a.game.hole.vz, a.game.gulpWait])).toEqual([0, 0, 0]);

    // Arriving ends the course.
    await page.evaluate('Object.assign(window.abyss.game.hole, { x: window.abyss.goal.x + 3, z: window.abyss.goal.z })');
    await expect.poll(() => read(page, (a) => a.goal && { goal: a.goal, mode: a.mode, x: a.game.hole.x, z: a.game.hole.z, time: a.game.time }), { timeout: 90_000 }).toBeNull();
    await expect(course).toBeHidden();
  });
}

test('the map names the restaurants of a food quarter, in the ink of its theme', async ({ page }) => {
  // Every name that is written on the paper, with its colour.
  await page.addInitScript(() => {
    const written: [string, string][] = [];
    Object.assign(window, { written });
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, most?: number) {
      written.push([text, String(this.fillStyle)]);
      if (most === undefined) fillText.call(this, text, x, y);
      else fillText.call(this, text, x, y, most);
    };
  });
  await start(page);
  const at = await page.evaluate(() => {
    interface Block { id: number }
    interface Face { area: Map<number, string>; net: { blocks: Block[] } }
    const { cutter } = (window as never as { abyss: { game: { world: { cutter: { plan: { around(...box: number[]): Face[] }; signs(b: Block, area: string): Iterable<{ x: number; z: number }> } } } } }).abyss.game.world;
    for (const r of [600, 1500, 3000]) for (const f of cutter.plan.around(-r, -r, r, r)) for (const b of f.net.blocks) {
      if (f.area.get(b.id) === 'food') for (const sign of cutter.signs(b, 'food')) return `${sign.x.toFixed(0)},${sign.z.toFixed(0)}`;
    }
    throw new Error('no food quarter');
  });
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await start(page, `&at=${at}`);
    await page.getByRole('button', { name: t('hud.map') }).tap();
    await expect.poll(() => read(page, (a) => a.mode)).toBe('map');
    for (let k = 0; k < 6; k++) await page.getByRole('button', { name: t('map.in') }).tap();
    await expect.poll(() => read(page, (a) => a.chart.stats.scale)).toBeGreaterThan(48);
    const names = Object.values(en.eateries).flatMap((s) => s.split(' | '));
    const inks = (): Promise<string[]> => page.evaluate((all) => [...new Set((window as never as { written: [string, string][] }).written.filter(([n]) => all.includes(n)).map(([, c]) => c))], names);
    await expect.poll(inks).toEqual([theme === 'dark' ? '#efe4cd' : '#261a3f']);
    if (process.env['SHOTS']) await page.screenshot({ path: `shots/map-names-${theme}.png` });
  }
});

test('the map with a keyboard, and keys that stay down', async ({ page }) => {
  await start(page);
  await page.keyboard.press('KeyM');
  await expect.poll(() => read(page, (a) => a.mode)).toBe('map');
  const x = await read(page, (a) => a.chart.stats.x);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await expect.poll(() => read(page, (a) => a.chart.stats.x)).toBeGreaterThan(x + 300);
  await page.keyboard.press('Enter');
  expect(await read(page, (a) => a.goal)).not.toBeNull();
  await page.keyboard.press('Equal');
  await page.keyboard.press('KeyM');
  // The arrow key is still down and repeating, without a pause, but it belonged to the map.
  for (let k = 0; k < 5; k++) await page.keyboard.down('ArrowRight');
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  await page.waitForTimeout(400);
  expect(await read(page, (a) => a.game.hole.vx)).toBe(0);
  await page.keyboard.up('ArrowRight');
  const from = await read(page, (a) => a.game.hole.x);
  await page.keyboard.down('ArrowRight');
  await expect.poll(() => read(page, (a) => a.game.hole.x), { timeout: 30_000 }).toBeGreaterThan(from + 1);
  await page.keyboard.up('ArrowRight');
  // Changing your mind: Escape closes the legend first, then the map.
  await page.keyboard.press('KeyM');
  await page.getByRole('button', { name: t('map.legend'), exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.map-legend')).toBeHidden();
  await page.getByRole('button', { name: t('map.clear') }).click();
  expect(await read(page, (a) => a.goal)).toBeNull();
  await page.keyboard.press('Escape');
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
});

test('the map gives back what it uses, however often it is opened', async ({ page }) => {
  test.setTimeout(300_000);
  await start(page);
  const heap = async (): Promise<number> => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage');
    return ((await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }).usedSize;
  };
  const cycle = async (): Promise<void> => {
    await page.getByRole('button', { name: t('hud.map') }).tap();
    for (let k = 0; k < 3; k++) await fingers(page, [[330, 260]], [[60, 420]]);
    await expect.poll(() => read(page, (a) => a.chart.stats.pending)).toBe(false);
    expect((await read(page, (a) => a.chart.stats)).tiles).toBeLessThan(80);
    await page.getByRole('button', { name: t('map.close') }).tap();
    await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  };
  // The run plans and builds the city around the hole a little per frame. That is not the map's memory, so it comes first.
  await page.evaluate('((g) => g.world.prepare(g.hole.x, g.hole.z, 1, () => 0))(window.abyss.game)');
  await cycle();
  await cycle();
  // The city behind it lives and takes some memory at times. What the map loses, it loses in every round.
  const rounds: number[] = [];
  let before = await heap();
  while (rounds.length < 3 && !rounds.some((grown) => grown < 1.5e6)) {
    for (let k = 0; k < 4; k++) await cycle();
    const now = await heap();
    rounds.push(now - before);
    before = now;
  }
  expect(Math.min(...rounds), `grown by ${rounds.join(', ')}`).toBeLessThan(1.5e6);
});

test('the map survives turning the phone and a hidden tab', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: t('hud.map') }).tap();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => page.evaluate('document.querySelector(".map canvas").width')).toBe(844);
  await page.evaluate("Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))");
  await page.evaluate("Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))");
  expect(await read(page, (a) => a.mode)).toBe('map');
  await page.getByRole('button', { name: t('map.close') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  const time = await read(page, (a) => a.game.time);
  await expect.poll(() => read(page, (a) => a.game.time)).toBeGreaterThan(time);
});

test('the map works for one hand while the other keeps steering', async ({ page }) => {
  await start(page);
  const cdp = await page.context().newCDPSession(page);
  const thumb = { x: 90, y: 560, id: 0 };
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]): Promise<unknown> => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const press = async (name: string): Promise<void> => {
    // The protocol cannot lift one finger while another stays, so the second one is made up.
    await page.getByRole('button', { name, exact: true }).evaluate((b) => {
      const { x, y, width, height } = b.getBoundingClientRect();
      const at = { bubbles: true, pointerId: 99, isPrimary: false, pointerType: 'touch', clientX: x + width / 2, clientY: y + height / 2 };
      for (const type of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(type, at));
    });
  };
  await touch('touchStart', [thumb]);
  thumb.x += 40;
  await touch('touchMove', [thumb]);
  await press(t('hud.map'));
  await expect.poll(() => read(page, (a) => a.mode)).toBe('map');
  const { scale } = await read(page, (a) => a.chart.stats);
  await press(t('map.in'));
  await expect.poll(() => read(page, (a) => a.chart.stats.scale)).toBeCloseTo(scale * 1.7, 1);
  await press(t('map.legend'));
  await expect(page.locator('.map-legend')).toBeVisible();
  await press(t('map.legend_close'));
  await expect(page.locator('.map-legend')).toBeHidden();
  await press(t('map.close'));
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  // The thumb that never left the glass has to start over.
  thumb.x += 30;
  await touch('touchMove', [thumb]);
  await expect.poll(() => read(page, (a) => Math.abs(a.game.hole.vx)), { message: 'only the last of its momentum is left', timeout: 30_000 }).toBeLessThan(0.01);
  await touch('touchEnd', []);
});

test('the stamps of the Department explain themselves and stop the run', async ({ page }) => {
  // In a first run the Department looks away for as long as the tutorial explains how to move and to eat.
  await page.addInitScript(() => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, totals: { runs: 3 } })));
  await start(page);
  await page.evaluate(() => void ((window as never as { abyss: Hook }).abyss.game.attention = 2.5));
  const stamps = page.getByRole('button', { name: t('hud.attention', { state: t('casefile.watched'), n: 2 }) });
  await expect(stamps).toBeVisible();
  const box = (await stamps.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('heading', { name: t('page.casefile') })).toBeVisible();
  await expect(page.locator('[aria-current="true"]')).toContainText(t('casefile.step_2'));
  expect(await read(page, (a) => a.mode)).toBe('paused');
  const time = await read(page, (a) => a.game.time);
  await page.waitForTimeout(400);
  expect(await read(page, (a) => a.game.time)).toBe(time);
  await page.getByRole('button', { name: t('pause.resume') }).tap();
  expect(await read(page, (a) => a.mode)).toBe('play');
  // The same with a keyboard.
  await page.keyboard.press('c');
  await expect(page.getByRole('heading', { name: t('page.casefile') })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await read(page, (a) => a.mode)).toBe('play');
});

test('without hunger Operation Cork says how far it is and what to do, and plugs whoever stays', async ({ page }) => {
  await page.goto('./?debug&nosw&fixed=low&seed=7&mass=900');
  await page.getByText(t('mode.sated')).tap();
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  /** Runs ahead of the picture until this many corks have hit. */
  const hit = (n: number): Promise<void> =>
    page.evaluate((hits) => {
      const { abyss } = window as never as { abyss: Hook };
      const { siege } = abyss.game.crews.air;
      abyss.game.score ||= 100;
      if (siege.phase === 'none') abyss.game.attention = 5;
      for (let k = 0; k < 600 && siege.hits < hits; k++) abyss.advance(0.2, 1 / 30, false);
    }, n);
  await hit(1);
  const panel = page.locator('.plan:not(.leaving)');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(t('hud.corked', { n: 1, all: 5 }).replaceAll('*', ''));
  await expect(panel.locator('.plan-do')).toHaveText(either('hud.do_move', 'hud.do_dodge'));
  await hit(5);
  await expect(page.getByRole('heading', { name: t('over.title_corked') })).toBeVisible();
  await expect(page.getByText(t('over.end_corked'))).toBeVisible();
  // It is over: there is nothing to go on with.
  await page.getByRole('button', { name: t('over.quit') }).tap();
  await expect(page.locator('.left')).toBeHidden();
  await expect(page.getByText(like('title.best'))).toBeVisible();
});

test('Operation Cork can be beaten, pays with a card and goes on file', async ({ page }) => {
  await start(page, '&mass=900');
  await page.evaluate(() => {
    const { abyss } = window as never as { abyss: Hook };
    abyss.useAutoplayer();
    abyss.game.attention = 5;
    abyss.advance(1);
  });
  expect(await read(page, (a) => [a.game.crews.air.siege.phase, a.game.attentionLevel])).toEqual(['warn', 5]);
  await expect(page.getByRole('img', { name: t('hud.cork') })).toBeVisible();
  await page.evaluate(() => {
    const { abyss } = window as never as { abyss: Hook };
    abyss.advance(7);
  });
  await expect(page.locator('.plan:not(.leaving)')).toBeVisible();
  const won = await page.evaluate(() => {
    const { abyss } = window as never as { abyss: Hook };
    for (let k = 0; k < 90 && abyss.game.corks === 0; k++) {
      abyss.game.hunger = 90;
      abyss.advance(1, 1 / 30, false);
    }
    return abyss.game.corks;
  });
  expect(won).toBe(1);
  await expect(page.locator('.plan:not(.leaving)')).toBeHidden();
  expect(await read(page, (a) => a.game.attentionLevel)).toBe(0);
  await page.getByRole('button', { name: t('hud.pause') }).tap();
  await page.getByRole('button', { name: t('pause.end') }).tap();
  await expect(page.getByText(t('over.corks'))).toBeVisible();
  await expect(page.getByText(t('over.look', { look: t('look.vintage') }))).toBeVisible();
  expect(await read(page, (a) => a.save.totals.corks)).toBe(1);
});
