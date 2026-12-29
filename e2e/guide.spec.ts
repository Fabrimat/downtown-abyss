/** How a step of the tutorial is drawn: away from the hole, always with a way out, with a ring around its part. */
import { expect, test, type Page } from '@playwright/test';
import type { GuideNote, Pointer } from '../src/ui/guide';
import { t } from './words';

interface Hook {
  mode: string;
  game: { time: number; hunger: number; attention: number; chain: { count: number; mask: number; timer: number; span: number }; choice: unknown; deal(): unknown; hooks: { levelUp?(n: number): void } };
  ui: { guide(note: GuideNote | null, skip?: () => void): void; guideAt(x: number | null, y?: number, r?: number): void; hush(): void; notice?: (title: string, note: string) => void };
}
type Win = { abyss: Hook; skipped: number };

/** As long as they may be, see docs/interface.md. */
const LONG = { text: 'Risucchia ciò che non raggiungi.', note: 'Una volta ogni tanto, quando il cerchio è su' };

/** The parts that can be found on the page, and what is around each. */
const PARTS: [Pointer, string][] = [
  ['fullness', '.tally .hunger'],
  ['level', '.tally .bite'],
  ['gulp', '.gulp'],
  ['map', '.chart'],
  ['chain', '.diet'],
  ['stamps', '.file'],
];

const show = (page: Page, note: GuideNote): Promise<void> =>
  page.evaluate((n) => {
    const w = window as never as Win;
    w.abyss.ui.hush();
    w.abyss.ui.guide(n, () => {
      w.skipped = (w.skipped ?? 0) + 1;
      w.abyss.ui.guide(null);
    });
  }, note);

test('the play view drawn ahead behind the title cannot be reached or heard', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = { ahead: 0, open: 0 };
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const hud = document.querySelector<HTMLElement>('.hud');
      if (!hud || hud.hidden || !document.querySelector('.title')) return;
      seen.ahead++;
      if (!hud.inert || hud.getAttribute('aria-hidden') !== 'true') seen.open++;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.goto('./?debug&nosw&fixed=low&seed=7&mass=60');
  await expect.poll(() => page.evaluate(() => (window as never as { seen: { ahead: number } }).seen.ahead)).toBeGreaterThan(0);
  const hud = page.locator('.hud');
  await expect(hud).toBeHidden();
  expect(await page.evaluate(() => (window as never as { seen: { open: number } }).seen.open)).toBe(0);
  await page.getByRole('button', { name: t('title.start') }).click();
  await expect(hud).toBeVisible();
  await expect(hud).not.toHaveAttribute('inert', /.*/);
  await expect(hud).not.toHaveAttribute('aria-hidden', /.*/);
});

test('the focus shows in both of its colours on every button of a run', async ({ page }) => {
  await page.addInitScript(() => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, taught: true, settings: { motion: 'reduced' } })));
  await page.goto('./?debug&nosw&fixed=low&seed=7&mass=60');
  await page.getByRole('button', { name: t('title.start') }).click();
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
  // Names and values come with the first picture of the run.
  await expect(page.locator('.file')).toHaveAttribute('aria-label', /./);
  // Only a key that moves the focus shows it. Shift alone does not count for that.
  await page.keyboard.press('Tab');
  const plain = await page.evaluate(() => {
    const yellow = document.body.appendChild(document.createElement('i'));
    yellow.style.color = 'var(--yellow)';
    const want = getComputedStyle(yellow).color;
    yellow.remove();
    return [...document.querySelectorAll<HTMLElement>('.hud button')]
      .filter((b) => b.checkVisibility())
      .map((b) => {
        b.focus();
        // The ring of the folder fades in, and what counts is how it ends.
        for (const a of b.getAnimations()) a.finish();
        const s = getComputedStyle(b);
        return { name: b.className, focused: document.activeElement === b, outline: s.outlineStyle, shadow: s.boxShadow, yellow: s.boxShadow.includes(want) };
      })
      .filter((b) => !b.focused || b.outline !== 'solid' || !b.yellow);
  });
  expect(plain).toEqual([]);
});

test('a tap on the way out of the tutorial counts, also when news takes its place meanwhile', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.addInitScript(() => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, taught: true, settings: { motion: 'reduced' } })));
  await page.goto('./?debug&nosw&fixed=low&seed=7&mass=60');
  await page.getByRole('button', { name: t('title.start') }).tap();
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
  for (const when of ['never', 'pointerdown', 'pointerup']) {
    const at = await page.evaluate((type) => {
      const w = window as never as Win & { abyss: { ui: { update(): void } } };
      // Only the test decides when the slip goes: right after the button has heard of the finger.
      w.abyss.ui.update = () => undefined;
      w.skipped = 0;
      w.abyss.ui.guide(null);
      w.abyss.ui.guide({ at: 'hole', how: 'drag', text: 'Drag to move' }, () => w.skipped++);
      const slip = document.querySelector<HTMLElement>('.guide')!;
      slip.hidden = false;
      if (type !== 'never') document.addEventListener(type, () => (slip.hidden = true), { once: true });
      const b = slip.querySelector('.guide-skip')!.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, when);
    await page.touchscreen.tap(at.x, at.y);
    await expect.poll(() => page.evaluate(() => (window as never as Win).skipped), `the slip goes at ${when}`).toBe(1);
    // The click that comes after the finger does not count again.
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => (window as never as Win).skipped)).toBe(1);
  }
  await context.close();
});

for (const [name, size, big] of [
  ['a phone', { width: 390, height: 844 }, false],
  ['a phone on its side', { width: 844, height: 390 }, false],
  ['a small phone with larger text', { width: 320, height: 568 }, true],
  ['a small phone on its side with larger text', { width: 667, height: 375 }, true],
] as const) {
  test(`a step of the tutorial never covers the hole, ${name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.addInitScript((bigText) => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, taught: true, settings: { bigText, motion: 'reduced' } })), big);
    await page.goto('./?debug&nosw&fixed=low&seed=7&mass=60');
    await page.getByRole('button', { name: t('title.start') }).tap();
    await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
    await page.evaluate(() => {
      const { game } = (window as never as Win).abyss;
      Object.assign(game.chain, { count: 3, mask: 0b11, timer: 500, span: 500 });
      game.attention = 1.5;
      game.hunger = 100;
      // The run goes on, and its own news would take turns with the steps.
      (window as never as Win).abyss.ui.notice = () => undefined;
    });
    const slip = page.locator('.guide:not(.leaving)');
    const ring = page.locator('.guide-ring');
    for (const [at, part] of PARTS) {
      await show(page, { at, how: 'tap', ...LONG });
      await expect(slip).toBeVisible();
      await expect(ring).toBeVisible();
      const [s, r, p] = await page.evaluate((sel) => ['.guide:not(.leaving)', '.guide-ring', sel].map((q) => {
        const b = document.querySelector(q)!.getBoundingClientRect();
        return { x: b.x, y: b.y, right: b.right, bottom: b.bottom };
      }), part);
      expect(s!.x).toBeGreaterThanOrEqual(0);
      expect(s!.right).toBeLessThanOrEqual(size.width);
      expect(s!.right < size.width / 2 - 90 || s!.bottom < size.height * 0.45, `${at}: the slip ends at ${s!.right}, ${s!.bottom}`).toBe(true);
      expect(r!.x < p!.x && r!.y < p!.y && r!.right > p!.right && r!.bottom > p!.bottom, `the ring is around ${at}: ${JSON.stringify({ ring: r, part: p })}`).toBe(true);
      if (process.env['SHOTS']) await page.screenshot({ path: `shots/guide-${size.width}-${at}.png` });
    }
    // What is in the city is placed by the game, and can be out of sight.
    await show(page, { at: 'hole', how: 'drag', text: 'Drag to move' });
    await expect(slip).toBeVisible();
    await expect(ring).toBeHidden();
    await page.evaluate(() => (window as never as Win).abyss.ui.guideAt(150, 200, 40));
    await expect(ring).toBeVisible();
    await page.evaluate(() => (window as never as Win).abyss.ui.guideAt(null));
    await expect(ring).toBeHidden();
    // News comes first, and the step comes back after it.
    await page.evaluate(() => {
      const { ui } = (window as never as Win).abyss;
      delete ui.notice;
      ui.notice!('News', 'Something happened');
    });
    await expect(page.locator('.notice:not(.leaving)')).toBeVisible();
    await expect(slip).toBeHidden();
    // News ages by a quarter of a second at most with every picture, and a machine without a graphics card draws few.
    await expect(slip).toBeVisible({ timeout: 90_000 });
    // The way out is a fingertip wide and does not steer.
    const out = page.getByRole('button', { name: t('hud.skip') });
    const box = (await out.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await out.tap();
    await expect.poll(() => page.evaluate(() => (window as never as Win).skipped)).toBe(1);
    await expect(slip).toBeHidden();
    // On the page with the cards it stands above them.
    await page.evaluate(() => {
      const { game } = (window as never as Win).abyss;
      game.choice = game.deal();
      game.hooks.levelUp!(2);
    });
    await expect(page.locator('.copy')).toHaveCount(3);
    await show(page, { at: 'cards', how: 'tap', text: 'Take one of the three' });
    await expect(page.locator('.mutate .guide')).toBeVisible();
    if (process.env['SHOTS']) await page.screenshot({ path: `shots/guide-${size.width}-cards.png` });
    await page.waitForTimeout(600);
    await page.locator('.copy').first().tap();
    await expect(page.locator('.notices .guide:not(.leaving)')).toHaveCount(1);
    await context.close();
  });
}
