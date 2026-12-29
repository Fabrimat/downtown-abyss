/** The developer tools: nobody meets them by accident, they change the game while it runs, and nothing they do counts. */
import { expect, test, type Page } from '@playwright/test';

interface Hook {
  mode: string;
  advance(seconds: number, dt?: number, draw?: boolean): void;
  game: { seed: number; season: string; hole: { x: number; z: number; r: number }; mass: number; level: number; score: number; time: number; hunger: number; owned: Map<string, number> };
  save: { totals: { runs: number }; records: unknown[] };
}
const read = async <T>(page: Page, f: (a: Hook) => T): Promise<T> => {
  // The copy with the tools arrives after the page.
  await page.waitForFunction(() => 'abyss' in window);
  return page.evaluate(`(${f.toString()})(window.abyss)`);
};
const stored = (page: Page, key: string): Promise<string | null> => page.evaluate((k) => localStorage.getItem(k), key);

const OPTIONS = 'debug&nosw&fixed=low&seed=7';
/** Until a page is there, or a run has begun. A slow machine takes longer than for anything on a page that is there. */
const LOADING = { timeout: 60_000 };
const panel = (page: Page) => page.getByRole('region', { name: 'Developer tools' });
/** On a phone the panel waits folded, so that the title screen stays free. */
const unfold = async (page: Page): Promise<void> => {
  await expect(page.getByRole('button', { name: 'Open the developer tools' })).toBeVisible(LOADING);
  await expect(panel(page)).toBeHidden();
  await page.getByRole('button', { name: 'Open the developer tools' }).tap();
  await expect(panel(page)).toBeVisible();
};
const tab = (page: Page, name: string) => panel(page).getByRole('navigation').getByRole('button', { name }).tap();
const play = async (page: Page): Promise<void> => {
  // With the keyboard: on a phone the open panel lies over the button.
  await page.getByRole('button', { name: 'Open up' }).press('Enter');
  await expect.poll(() => read(page, (a) => a.mode), LOADING).toBe('play');
};

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

test('whoever does not ask for the tools never gets them', async ({ page }) => {
  const files: string[] = [];
  page.on('request', (r) => files.push(r.url()));
  await page.goto(`./?${OPTIONS}`);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.locator('.sheet .form')).toBeVisible();
  await expect(page.getByText('Developer tools')).toHaveCount(0);
  await page.keyboard.press('F2');
  await expect(page.locator('#dev-tools')).toHaveCount(0);
  expect(files.filter((f) => f.includes('/assets/dev-'))).toEqual([]);
});

test('a number is found, changed, kept and put back, and the game stays in sight', async ({ page }) => {
  const faults: string[] = [];
  page.on('pageerror', (e) => faults.push(e.message));
  await page.goto(`./?dev&${OPTIONS}`);
  await unfold(page);
  // The hole is in the middle of the picture, and the panel leaves it alone.
  const box = (await panel(page).boundingBox())!;
  expect(box.y).toBeGreaterThan(844 / 2 + 20);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await play(page);

  await panel(page).getByRole('searchbox').fill('start radius');
  const field = panel(page).getByRole('spinbutton', { name: 'Start radius' });
  await field.fill('3');
  await field.press('Enter');
  await field.blur();
  await read(page, (a) => a.advance(3, 1 / 30, false));
  expect(await read(page, (a) => a.game.hole.r)).toBeGreaterThan(2.8);
  await expect(panel(page)).toContainText('1 changed');
  await expect(panel(page)).toContainText('does not count');

  await tab(page, 'Presets');
  await expect(panel(page)).toContainText('sim/rules START_RADIUS: 0.85 -> 3');
  await tab(page, 'Report');
  await expect(panel(page)).toContainText('number 7');

  // The address does not say it any more, and the tools are still there.
  await page.reload();
  await unfold(page);
  await expect(panel(page)).toContainText('1 changed');
  await panel(page).getByRole('button', { name: 'All normal' }).first().tap();
  await expect(panel(page)).not.toContainText('1 changed');
  expect(await stored(page, 'downtown-abyss dev values')).toBeNull();
  expect(faults).toEqual([]);
});

test('a thumb that scrolls over a slider leaves the number alone', async ({ page }) => {
  await page.goto(`./?dev&${OPTIONS}`);
  await unfold(page);
  await panel(page).getByRole('searchbox').fill('hole');
  const name = 'Start radius';
  const slider = panel(page).getByRole('slider', { name });
  const field = panel(page).getByRole('spinbutton', { name });
  await slider.scrollIntoViewIfNeeded();
  const cdp = await page.context().newCDPSession(page);
  /** Puts a finger on the slider, away from its handle, moves it and lifts it. */
  const swipe = async (dx: number, dy: number): Promise<void> => {
    const box = (await slider.boundingBox())!;
    const [x, y] = [box.x + box.width * 0.8, box.y + box.height / 2];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let k = 1; k <= 10; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * k) / 10, y: y + (dy * k) / 10 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };

  const normal = await field.inputValue();
  await swipe(0, 0);
  await expect(field).toHaveValue(normal);
  const before = (await slider.boundingBox())!.y;
  await swipe(4, -90);
  await expect.poll(async () => (await slider.boundingBox())!.y).toBeLessThan(before - 30);
  await expect(field).toHaveValue(normal);
  await expect(panel(page)).not.toContainText('1 changed');

  // Sideways it moves from where it was, and does not jump to the finger.
  await slider.scrollIntoViewIfNeeded();
  await swipe(-30, 2);
  await expect(panel(page)).toContainText('1 changed');
  expect(Number(await field.inputValue())).toBeLessThan(Number(normal));

  // A number beyond the end of the slider is not pulled back to it.
  await field.fill('10');
  await field.press('Enter');
  await swipe(30, 2);
  await expect(field).toHaveValue('10');
});

test('values with which the game does not start are left out the next time', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => {
      // Asked every time: the tools put the values aside while the page is loading.
      if (localStorage.getItem('downtown-abyss dev values') !== null) throw new Error('no start');
      return real(f);
    };
  });
  await page.goto(`./?${OPTIONS}`);
  await page.evaluate(() => localStorage.setItem('downtown-abyss dev values', '{"sim/rules START_RADIUS":3}'));
  await page.goto('about:blank');
  await page.goto(`./?dev&${OPTIONS}`);
  await unfold(page);
  await expect(panel(page)).toContainText('1 changed value was not used');
  expect(await stored(page, 'downtown-abyss dev values')).toBeNull();
  await play(page);
});

test('actions do something, and neither the records nor the run that was left notice', async ({ page }) => {
  // A run like any other, with something in it.
  await page.goto(`./?${OPTIONS}`);
  await play(page);
  await read(page, (a) => (a.game.score = 1234));
  await page.keyboard.press('Escape');
  await expect.poll(() => stored(page, 'downtown-abyss run')).not.toBeNull();
  await page.goto('about:blank');
  await page.goto(`./?dev&${OPTIONS}`);
  const run = await stored(page, 'downtown-abyss run');
  const totals = await read(page, (a) => a.save.totals.runs);

  await page.getByRole('button', { name: 'Continue' }).tap();
  await expect.poll(() => read(page, (a) => a.mode), LOADING).toBe('play');
  await unfold(page);
  await tab(page, 'Actions');
  const radius = panel(page).getByRole('spinbutton', { name: 'Radius in metres' });
  await radius.fill('8');
  await radius.press('Enter');
  await radius.blur();
  expect(await read(page, (a) => a.game.hole.r)).toBeCloseTo(8, 0);
  await panel(page).getByRole('button', { name: 'midnight' }).tap();
  await panel(page).getByRole('button', { name: 'winter' }).tap();
  expect(await read(page, (a) => a.game.season)).toBe('winter');
  await panel(page).getByRole('textbox', { name: 'Coordinates' }).fill('400, -300');
  await panel(page).getByRole('button', { name: 'Jump' }).tap();
  expect(await read(page, (a) => a.game.hole.x)).toBeCloseTo(400, -1);

  // Time stands still, and goes on by one step.
  await panel(page).getByRole('button', { name: 'Pause' }).tap();
  const still = await read(page, (a) => a.game.time);
  await page.waitForTimeout(400);
  expect(await read(page, (a) => a.game.time)).toBe(still);
  await panel(page).getByRole('button', { name: 'One step' }).tap();
  await expect.poll(() => read(page, (a) => a.game.time)).toBeCloseTo(still + 1 / 30, 3);

  // To its very end.
  const kept = await stored(page, 'downtown-abyss run');
  await panel(page).getByRole('button', { name: 'x1', exact: true }).tap();
  await panel(page).getByRole('button', { name: 'Fold' }).tap();
  await read(page, (a) => {
    for (let k = 0; k < 40; k++) {
      a.game.hunger = 0;
      a.advance(0.5, 1 / 30, false);
    }
  });
  await expect.poll(() => read(page, (a) => a.mode)).toBe('over');
  await page.reload();
  expect(await stored(page, 'downtown-abyss run')).toBe(kept);
  expect(JSON.parse(kept!).run.score).toBe(JSON.parse(run!).run.score);
  expect(await read(page, (a) => a.save.totals.runs)).toBe(totals);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible(LOADING);
});

test('the city can be looked at from elsewhere, and a thing that was put there tells what it is', async ({ page }) => {
  const faults: string[] = [];
  page.on('pageerror', (e) => faults.push(e.message));
  await page.goto(`./?dev&${OPTIONS}`);
  await play(page);
  await unfold(page);

  await tab(page, 'World');
  await panel(page).getByRole('combobox', { name: 'Thing to put here' }).selectOption('car');
  await panel(page).getByRole('button', { name: 'Put', exact: true }).tap();
  await expect(panel(page)).toContainText('does not count');

  await tab(page, 'Views');
  // Every drawing at once, and none of them fails.
  for (const name of ['Roads and lanes', 'Ways and aims', 'Railway sections', 'Collision shapes', 'Loaded squares', 'Food', 'Height', 'Camera check', 'Soft patches']) {
    await panel(page).getByRole('checkbox', { name }).check();
  }
  await page.waitForTimeout(500);
  await expect(panel(page)).not.toContainText('one of them failed');
  await expect(panel(page)).toContainText('draw calls');

  // A finger on the picture moves the free camera.
  const eye = (): Promise<number> => read(page, (a) => (a as unknown as { view: { camera: { position: { x: number } } } }).view.camera.position.x);
  const free = panel(page).getByRole('checkbox', { name: 'On', exact: true });
  await free.check();
  await page.waitForTimeout(300);
  const before = await eye();
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(100, 300, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await eye()) - before)).toBeGreaterThan(1);
  // Also while only the city is there, for a picture.
  await tab(page, 'Actions');
  await panel(page).getByRole('button', { name: 'Only the city' }).tap();
  await expect(page.locator('.round.pause')).toBeHidden();
  const bare = await eye();
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(100, 300, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await eye()) - bare)).toBeGreaterThan(1);
  await page.keyboard.press('F2');
  await expect(page.locator('.round.pause')).toBeVisible();
  await tab(page, 'Views');
  // The buttons of the game are not behind it.
  await page.locator('.round.pause').tap();
  await expect.poll(() => read(page, (a) => a.mode)).toBe('paused');
  // With the keyboard: the open panel lies over this one.
  await page.locator('.slip .primary').press('Enter');
  await expect.poll(() => read(page, (a) => a.mode)).toBe('play');
  await free.uncheck();

  // The car is where it was put, and a tap on it says so.
  await panel(page).getByRole('checkbox', { name: 'Tap to look' }).check();
  await expect(panel(page)).toContainText('Tap a thing in the city');
  await page.waitForTimeout(300);
  const [x, y] = await read(page, (a) => {
    const { game, view } = a as unknown as { game: { world: { strays: { x: number; y: number; z: number; arch: { key: string; h: number } }[] } }; view: { project(x: number, y: number, z: number, out: { x: number; y: number }): boolean } };
    const o = game.world.strays.filter((s) => s.arch.key === 'car').pop()!;
    const at = { x: 0, y: 0 };
    view.project(o.x, o.y + o.arch.h / 2, o.z, at);
    return [at.x, at.y];
  });
  await page.touchscreen.tap(x!, y!);
  await expect(panel(page)).toContainText('(car, vehicles)');
  await expect(panel(page)).toContainText('it was put or left here');

  // The answer to a jump can be read above a long page.
  await tab(page, 'World');
  await panel(page).getByRole('button', { name: 'Bus stop' }).tap();
  const note = panel(page).getByRole('status');
  await expect(note).toContainText('m away');
  await tab(page, 'Views');
  expect(await note.evaluate((e) => e.scrollHeight - e.clientHeight)).toBe(0);
  expect(faults).toEqual([]);
});

test('the settings turn the tools off and on where they are known', async ({ page }) => {
  await page.goto(`./?dev&${OPTIONS}`);
  await expect(page.locator('#dev-tools')).toHaveCount(1, LOADING);
  await page.getByRole('button', { name: 'Settings' }).tap();
  const line = page.locator('.line', { hasText: 'Developer tools' });
  await line.getByRole('button', { name: 'Close' }).tap();
  await expect(page.locator('#dev-tools')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await line.getByRole('button', { name: 'Open' }).tap();
  await expect(page.locator('#dev-tools')).toHaveCount(1, LOADING);

  // The button in the panel is for good: nothing is left that could bring them back.
  await unfold(page);
  await panel(page).getByRole('button', { name: 'Close tools' }).tap();
  await expect(page.locator('#dev-tools')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.locator('.sheet .form')).toBeVisible();
  await expect(line).toHaveCount(0);
  await page.keyboard.press('F2');
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.locator('.sheet .form')).toBeVisible();
  await expect(page.locator('#dev-tools')).toHaveCount(0);
});
