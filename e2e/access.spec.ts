/**
 * Accessibility: every screen is checked against the rules of WCAG 2.2 A and AA that a program can
 * check, and can be walked through with the keyboard. What only a person can judge is listed in
 * docs/accessibility.md.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { WORLD } from '../src/save';
import { eaten } from './eaten';
import { t } from './words';

interface Hook {
  mode: string;
  game: {
    score: number;
    choice: unknown;
    hole: { x: number; z: number; vx: number; vz: number };
    deal(): unknown;
    wear(worn: [string, number][]): void;
    hooks: Record<string, (...given: unknown[]) => void>;
  };
  save: { settings: { keys: Record<string, string>; stays: boolean } };
}
declare const window: { abyss: Hook };

const SAVE = {
  version: 1,
  world: WORLD,
  taught: true,
  records: [{ score: 482_310, time: 900, radius: 21, city: 'Gravelton', world: WORLD }],
  relaxed: [{ score: 96_400, time: 1500, radius: 12, city: '', world: WORLD }],
  totals: { runs: 41, time: 30_000, meals: 9000, bestRadius: 21, bestDay: 6 },
  feats: { mutations: ['legs', 'dish', 'lungs'] },
  permits: { size: 4, days: 2, hours: 2, score: 2, meal: 3 },
};
type Settings = Record<string, unknown>;
/** For a page that loads, a run that begins, and a hole that has to get somewhere: a slow machine takes its time for those. */
const PATIENT = { timeout: 60_000 };

async function open(page: Page, settings: Settings = {}): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { ...SAVE, settings: { motion: 'reduced', ...settings } });
  await eaten(page);
  await page.goto('./?debug&nosw&fixed=low&seed=7&mass=900&lang=en');
  await expect(page.locator('.title .primary')).toBeVisible(PATIENT);
}

const mode = (page: Page): Promise<string> => page.evaluate(() => window.abyss.mode);

async function play(page: Page): Promise<void> {
  await page.locator('.title .primary').click();
  await expect.poll(() => mode(page), PATIENT).toBe('play');
}

/** Rules a program can check. What stands on the moving city cannot be measured, and tests/interface.test.ts has the colours. */
async function rules(page: Page, where: string): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).disableRules(['region']).analyze();
  const out: string[] = [];
  for (const v of violations) {
    let targets = v.nodes.map((n) => n.target.join(' '));
    // A form longer than the screen goes by under its button. What lies half under it is measured again in full sight.
    if (v.id === 'target-size') {
      const small: string[] = [];
      for (const target of targets) {
        await page.locator(target).evaluate((e) => e.scrollIntoView({ block: 'center' }));
        const again = await new AxeBuilder({ page }).include(target).withRules(['target-size']).analyze();
        if (again.violations.length) small.push(target);
      }
      targets = small;
    }
    if (targets.length) out.push(`${where}: ${v.id}, ${v.help}: ${targets.join(' | ')}`);
  }
  return out;
}

/** Goes once around with Tab. Everything has to be reached, be in sight and say what it is. */
async function walk(page: Page, where: string): Promise<string[]> {
  const out: string[] = [];
  const count = await page.evaluate(() => {
    const layer = document.querySelector('.map:not([hidden])') ?? document.querySelector('.screen.on')!;
    // Of a group of radio buttons or tabs only one is a stop, the arrows do the rest.
    const all = [...layer.querySelectorAll<HTMLElement>('a[href]:not([href=""])[target="_blank"], button, input:not([type=radio]), input[type=radio]:checked, select, textarea, summary, canvas[tabindex], [role=slider]')];
    const stops = all.filter((e) => e.tabIndex >= 0 && e.checkVisibility({ visibilityProperty: true }) && !e.closest('[inert]') && !e.matches(':disabled'));
    stops.forEach((e, k) => (e.dataset['stop'] = String(k)));
    (document.activeElement as HTMLElement | null)?.blur();
    return stops.length;
  });
  const seen = new Set<string>();
  // The browser itself is a stop as well, before it begins again.
  for (let k = 0; k < count + 3 && seen.size < count; k++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement | null;
      if (!e || e === document.body) return null;
      const shown = e.matches('.sr-only') ? (e.closest('label') ?? e) : e;
      const b = shown.getBoundingClientRect();
      const x = Math.min(Math.max(b.left + b.width / 2, 0), innerWidth - 1);
      // The map has its middle higher up, above the card.
      const y = Math.min(Math.max(b.top + b.height * (e.matches('.map-paper') ? 0.37 : 0.5), 0), innerHeight - 1);
      const top = document.elementFromPoint(x, y);
      const s = getComputedStyle(shown);
      return {
        stop: e.dataset['stop'] ?? '',
        name: `${e.className} ${e.getAttribute('aria-label') ?? e.textContent}`.trim().slice(0, 60),
        inSight: b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth,
        covered: !(top && (shown.contains(top) || top.contains(shown))),
        ring: s.outlineStyle !== 'none' || s.boxShadow !== 'none',
        // Words that are longer than their place: the browser stops there by itself, so that the arrow keys can scroll them.
        scrolls: e.scrollHeight > e.clientHeight && /auto|scroll/.test(s.overflowY),
      };
    });
    if (!at) continue;
    if (!at.stop && at.scrolls) {
      if (!at.ring) out.push(`${where}: no ring around the words that scroll, "${at.name}"`);
      continue;
    }
    if (!at.stop) {
      out.push(`${where}: the focus leaves the page for "${at.name}"`);
      continue;
    }
    seen.add(at.stop);
    if (!at.inSight) out.push(`${where}: "${at.name}" has the focus and is out of sight`);
    else if (at.covered) out.push(`${where}: "${at.name}" has the focus under something else`);
    if (!at.ring) out.push(`${where}: nothing shows that "${at.name}" has the focus`);
  }
  if (seen.size < count) out.push(`${where}: Tab reaches ${seen.size} of ${count}`);
  return out;
}

for (const bigText of [false, true]) {
  test(`the title and its pages follow the rules and the keyboard${bigText ? ', with larger text' : ''}`, async ({ page }) => {
    test.setTimeout(400_000);
    await open(page, { text: bigText ? 2 : 1 });
    const found: string[] = [];
    const look = async (where: string): Promise<void> => {
      found.push(...(await rules(page, where)), ...(await walk(page, where)));
    };
    await look('title');
    for (const [k, where] of ['permits', 'mutations', 'looks', 'records', 'museum', 'settings'].entries()) {
      await page.locator('.title .files .dossier').nth(k).click();
      await expect(page.locator('header .back')).toBeVisible();
      await look(where);
      if (where === 'museum') {
        await page.locator('.hall').first().click();
        await look('hall');
        await page.locator('.card:not(.unknown)').first().click();
        await look('sheet');
        await page.keyboard.press('Escape');
        await expect(page.locator('.placard')).toBeHidden();
        await page.keyboard.press('Escape');
        await page.locator('.seek').click();
        await look('search');
        await page.keyboard.press('Escape');
        await expect(page.locator('.hall')).toHaveCount(6);
      }
      if (where === 'records') {
        await page.getByRole('button', { name: t('page.finds') }).click();
        await expect(page.getByRole('heading', { name: t('page.finds') })).toBeVisible();
        await look('finds');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('heading', { name: t('page.records') })).toBeVisible();
      }
      if (where === 'settings') {
        await page.getByRole('button', { name: t('page.keys') }).click();
        await look('keys');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('heading', { name: t('page.settings') })).toBeVisible();
        await page.getByRole('button', { name: t('page.effects') }).click();
        await look('effects');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('heading', { name: t('page.settings') })).toBeVisible();
        await page.getByRole('button', { name: t('settings.progress_open') }).click();
        await expect(page.getByRole('heading', { name: t('page.progress') })).toBeVisible();
        await look('progress');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('heading', { name: t('page.settings') })).toBeVisible();
      }
      await page.keyboard.press('Escape');
      await expect(page.locator('.title .primary')).toBeVisible();
    }
    await page.locator('.title .city').click();
    await look('city');
    expect(found).toEqual([]);
  });

  test(`a run and its papers follow the rules and the keyboard${bigText ? ', with larger text' : ''}`, async ({ page }) => {
    test.setTimeout(400_000);
    await open(page, { text: bigText ? 2 : 1 });
    await play(page);
    const found: string[] = [];
    const look = async (where: string): Promise<void> => {
      found.push(...(await rules(page, where)), ...(await walk(page, where)));
    };
    // Names and values come with the first picture of the run.
    await expect(page.locator('.file')).toHaveAttribute('aria-label', /./);
    found.push(...(await rules(page, 'run')));
    await page.evaluate(() => {
      const { game } = window.abyss;
      game.score = 1_204_300;
      game.wear([['legs', 1], ['jaw', 1]]);
      game.choice = game.deal();
      game.hooks['levelUp']!(2);
    });
    await expect(page.locator('.copy')).toHaveCount(3);
    await expect(page.locator('.table')).not.toHaveAttribute('inert', /.*/);
    await look('cards');
    await page.locator('.copy').first().click();
    await expect.poll(() => mode(page)).toBe('play');
    await page.keyboard.press('m');
    await expect.poll(() => mode(page)).toBe('map');
    await look('map');
    await page.keyboard.press('Escape');
    await page.keyboard.press('c');
    await expect(page.locator('.casefile')).toBeVisible();
    await look('case file');
    await page.keyboard.press('Escape');
    await expect.poll(() => mode(page)).toBe('play');
    await page.keyboard.press('Escape');
    await expect(page.locator('.pause-slip')).toBeVisible();
    await look('pause');
    await page.locator('.doors .tile').last().click();
    await expect(page.locator('.report')).toBeVisible();
    await look('report');
    expect(found).toEqual([]);
  });
}

test('keys can be changed, and a run listens to them', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: t('page.settings') }).click();
  await page.getByRole('button', { name: t('page.keys') }).click();
  const up = page.locator('.key').first();
  await up.click();
  await expect(up).toHaveText(t('keys.press'));
  // Not one that the browser needs.
  await page.keyboard.press('F2');
  await expect(page.getByRole('status')).toHaveText(t('keys.taken'));
  await page.keyboard.press('i');
  await expect(up).toHaveText('I');
  // One that is taken changes places.
  await page.locator('.key').nth(5).click();
  await page.keyboard.press('c');
  await expect(page.locator('.key').nth(6)).toHaveText('M');
  // Escape only ends the question.
  await up.click();
  await page.keyboard.press('Escape');
  await expect(up).toHaveText('I');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await play(page);
  const from = await page.evaluate(() => window.abyss.game.hole.z);
  await page.keyboard.down('i');
  // On a slow machine a metre can take more than twenty seconds.
  await expect.poll(() => page.evaluate(() => window.abyss.game.hole.z), PATIENT).toBeLessThan(from - 1);
  await page.keyboard.up('i');
  await page.keyboard.press('c');
  await expect.poll(() => mode(page)).toBe('map');
  await page.keyboard.press('c');
  await expect.poll(() => mode(page)).toBe('play');
});

test('without holding, the hole goes on until it is told to stop, and a window behind others pauses', async ({ page }) => {
  await open(page, { stays: true, leftHand: true });
  await play(page);
  const x = (): Promise<number> => page.evaluate(() => window.abyss.game.hole.x);
  const from = await x();
  await page.keyboard.press('ArrowRight');
  await expect.poll(x, PATIENT).toBeGreaterThan(from + 2);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.evaluate(() => Math.hypot(window.abyss.game.hole.vx, window.abyss.game.hole.vz)), PATIENT).toBeLessThan(0.2);
  const [gulp, file] = await Promise.all([page.locator('.gulp').boundingBox(), page.locator('.file').boundingBox()]);
  expect(gulp!.x).toBeLessThan(file!.x);
  await page.evaluate(() => (globalThis as never as { dispatchEvent(e: Event): void }).dispatchEvent(new Event('blur')));
  await expect(page.locator('.pause-slip')).toBeVisible();
});
