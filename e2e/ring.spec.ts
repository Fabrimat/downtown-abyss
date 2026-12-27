/**
 * The button that stays at the lower edge of a paper. Its focus ring is complete, lies inside the paper and only
 * shows to those who go from button to button with the keys, and the list that goes by under it ends in a fade.
 * SHOTS=1 also takes pictures to shots/ring-*.png.
 */
import { expect, test, type Page } from '@playwright/test';
import { MUTATIONS } from '../src/sim/mutations';
import { WORLD } from '../src/save';

interface Hook {
  mode: string;
  game: { wear(worn: [string, number][]): void };
}

const shots = process.env['SHOTS'] !== undefined;
const mode = (page: Page): Promise<string> => page.evaluate(() => (window as never as { abyss: Hook }).abyss.mode);

/** What shows of the focus, and what is wrong with the button at the edge. Runs in the page. */
function edge(): { ring: boolean; wrong: string[] } {
  const wrong: string[] = [];
  const go = document.querySelector<HTMLElement>('.paper .go')!;
  const paper = go.closest('.paper')!.getBoundingClientRect();
  const bar = go.getBoundingClientRect();
  if (bar.bottom > innerHeight || bar.top < 0) wrong.push('the buttons are out of sight');
  const fade = getComputedStyle(go, '::before');
  const room = bar.top - go.previousElementSibling!.getBoundingClientRect().bottom;
  if (!fade.backgroundImage.includes('gradient') || parseFloat(fade.height) < 8) wrong.push('the list is cut off hard');
  const scroller = document.querySelector('.screen')!;
  const end = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
  if (end && room < parseFloat(fade.height) - 0.5) wrong.push(`the fade of ${fade.height} covers the end of the list, ${room} above the buttons`);
  const at = document.activeElement as HTMLElement;
  const style = getComputedStyle(at);
  const ring = at.matches(':focus-visible') && style.outlineStyle !== 'none';
  if (ring && go.contains(at)) {
    // How far everything that is drawn for the focus stands out.
    const out = Math.max(parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth), style.boxShadow === 'none' ? 0 : 8);
    const b = at.getBoundingClientRect();
    if (b.left - out < paper.left || b.right + out > paper.right || b.bottom + out > paper.bottom) wrong.push('the ring leaves the paper');
    if (out > 0) wrong.push(`the ring lies ${out} over what is around the button`);
  }
  return { ring, wrong };
}

for (const [name, width, height] of [['pc', 1920, 1080], ['laptop', 1366, 768]] as const) {
  test(`the ring of the button at the edge, ${name}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height });
    await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true });
    await page.goto('./?debug&nosw&fixed=low&seed=7&mass=900&lang=en');
    await page.locator('.title .primary').click({ timeout: 60_000 });
    await expect.poll(() => mode(page)).toBe('play');
    await page.evaluate((all) => (window as never as { abyss: Hook }).abyss.game.wear(all), MUTATIONS.slice(0, 12).map((m) => [m.id, 1] as [string, number]));
    const main = page.locator('.slip .primary');
    const look = async (where: string, ring: boolean): Promise<void> => {
      if (shots) await page.screenshot({ path: `shots/ring-${name}-${where}.png` });
      expect.soft({ where, ...(await page.evaluate(edge)) }).toEqual({ where, ring, wrong: [] });
    };

    // The page opens after a key that steers or pauses: nothing is marked, and Enter still goes on.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(main).toBeVisible();
    await look('opened', false);
    await page.keyboard.press('Enter');
    await expect.poll(() => mode(page)).toBe('play');

    // With the mouse.
    await page.locator('.round.pause').click();
    await expect(main).toBeVisible();
    await look('mouse', false);

    // With Tab the ring is there, also halfway down the list and at its end.
    for (let k = 0; k < 12 && !(await main.evaluate((e) => e === document.activeElement)); k++) await page.keyboard.press('Tab');
    await expect(main).toBeFocused();
    for (const part of [0, 0.5, 1]) {
      await page.locator('.screen').evaluate((e, p) => (e.scrollTop = p * e.scrollHeight), part);
      await look(`tab-${part * 100}`, true);
    }

    // The next page was opened with the keys, so it shows where they are.
    await page.locator('.doors .tile').last().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.report')).toBeVisible();
    await expect(main).toBeFocused();
    await look('report', true);
  });
}
