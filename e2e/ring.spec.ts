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
  advance(s: number, dt?: number, draw?: boolean): void;
  game: { score: number; mass: number; wear(worn: [string, number][]): void };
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
  if (!fade.backgroundImage.includes('gradient') || parseFloat(fade.height) < 4) wrong.push('the list is cut off hard');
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

for (const [name, width, height] of [['pc', 1920, 1080], ['laptop', 1366, 768], ['side', 844, 390], ['small', 320, 568]] as const) {
  test(`the ring of the button at the edge, ${name}`, async ({ page }) => {
    test.setTimeout(400_000);
    const main = page.locator('.slip .primary');
    const scroll = (part: number): Promise<void> => page.locator('.screen').evaluate((e, p) => void (e.scrollTop = p * e.scrollHeight), part);
    const look = async (where: string, ring: boolean): Promise<void> => {
      if (shots) await page.screenshot({ path: `shots/ring-${name}-${where}.png` });
      expect.soft({ where, ...(await page.evaluate(edge)) }).toEqual({ where, ring, wrong: [] });
    };
    await page.setViewportSize({ width, height });
    await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true });
    await page.goto('./?debug&nosw&fixed=low&seed=7&mass=900&lang=en');
    await expect(page.locator('.title .primary')).toBeVisible({ timeout: 60_000 });
    await scroll(1);
    await look('title', false);

    // A name typed for the city is not a walk from button to button, and neither is Escape after a click.
    await page.locator('.tile.city').click();
    await page.locator('.typed input').click();
    await page.keyboard.type('New Hole');
    await page.keyboard.press('Enter');
    await expect(page.locator('.tile.city')).toBeFocused();
    await look('named', false);
    await page.locator('.tile.season').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.tile.season')).toBeFocused();
    await look('handed-back', false);
    await page.keyboard.press('Shift+Tab');
    await look('walked', true);
    await page.locator('.title .primary').click();
    await expect.poll(() => mode(page)).toBe('play');
    await page.evaluate((all) => (window as never as { abyss: Hook }).abyss.game.wear(all), MUTATIONS.slice(0, 12).map((m) => [m.id, 1] as [string, number]));

    // After a key that steers or pauses the main button has the focus, for Enter and for screen readers, but nothing is marked.
    for (const key of ['Enter', 'NumpadEnter', 'Space']) {
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Escape');
      await expect(main).toBeFocused();
      await scroll(key === 'Enter' ? 0 : 1);
      await look(`opened-${key}`, false);
      await page.keyboard.press(key);
      await expect.poll(() => mode(page)).toBe('play');
    }

    // The cards come up while the mouse steers: the first arrow goes to a card, and has to show to which.
    const cards = page.locator('.copy');
    await page.evaluate(() => void ((window as never as { abyss: Hook }).abyss.game.mass *= 4));
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
      if ((await cards.count()) > 0) break;
      await page.keyboard.down(key);
      // The keys only bring the hole to its food here. From now on it is the mouse that was used last.
      await page.evaluate(() => {
        window.dispatchEvent(new PointerEvent('pointerdown'));
        (window as never as { abyss: Hook }).abyss.advance(4, 1 / 30, false);
      });
      await page.keyboard.up(key);
    }
    await expect(cards).toHaveCount(3);
    await page.waitForTimeout(600);
    const marked = (): Promise<boolean> => page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle !== 'none');
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await expect(page.locator('.screen')).toHaveClass(/still/);
    await page.keyboard.press('ArrowRight');
    await expect(cards.first()).toBeFocused();
    expect.soft(await marked(), 'the card that an arrow went to is marked').toBe(true);
    const first = await cards.first().elementHandle();
    await page.keyboard.press('Enter');
    await expect.poll(() => first!.evaluate((e) => e.isConnected), 'Enter took the card').toBe(false);
    // So much food is more than one growth, and each of them deals its cards.
    for (let k = 0; k < 12 && (await cards.count()) > 0; k++) {
      await page.waitForTimeout(600);
      await page.keyboard.press('Digit1');
    }
    await expect(cards).toHaveCount(0);

    // With the mouse.
    await page.locator('.round.pause').click();
    await expect(main).toBeVisible();
    await look('mouse', false);

    // With Tab the ring is there, also halfway down the list and at its end.
    await page.keyboard.press('Tab');
    for (let k = 0; k < 14 && !(await main.evaluate((e) => e === document.activeElement)); k++) await page.keyboard.press('Tab');
    await expect(main).toBeFocused();
    for (const part of [0, 0.5, 1]) {
      await scroll(part);
      await look(`tab-${part * 100}`, true);
    }

    // The next page was opened with the keys, so it shows where they are.
    // Only a run with a score ends in a report.
    await page.evaluate(() => ((window as never as { abyss: Hook }).abyss.game.score = 1234));
    await page.locator('.screen').dispatchEvent('pointerdown');
    await page.locator('.doors .tile').last().focus();
    await page.keyboard.press('NumpadEnter');
    await expect(page.locator('.report')).toBeVisible();
    await expect(main).toBeFocused();
    await look('report', true);
    await scroll(1);
    await look('report-end', true);
  });
}
