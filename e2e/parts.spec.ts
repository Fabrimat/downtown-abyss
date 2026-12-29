/**
 * The parts of the interface on their test page: large enough for a finger, readable with twice
 * the text size in long languages, and usable with the keyboard alone.
 * The page is not part of the build, so this file starts a development server of its own.
 */
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

const PORT = Number(process.env['PARTS_PORT'] ?? 4461);

interface Lab {
  log: string[];
  figures: { set(text: string): void };
  stamps: { set(stamps: number, near: number, name: string): void };
}
declare const window: { lab: Lab };

let server: ViteDevServer;
// One after the other in one process, since they share the server. A failure does not stop the rest.
test.describe.configure({ mode: 'default' });
test.beforeAll(async () => {
  server = await createServer({ server: { port: PORT, strictPort: true, hmr: false }, logLevel: 'error' });
  await server.listen();
});
test.afterAll(() => server.close());

async function open(page: Page, query = ''): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/e2e/parts/index.html?${query}`);
  await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 60_000 });
  return errors;
}

const TARGETS = 'button, .choice label';

for (const [width, height] of [[320, 568], [844, 390]] as const) {
  for (const query of ['lang=en', 'lang=it&text=200', 'lang=xx&text=200']) {
    test(`everything fits at ${width}x${height}, ${query}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const errors = await open(page, query);
      const wrong = await page.evaluate((targets) => {
        const out: string[] = [];
        for (const e of document.querySelectorAll<HTMLElement>(targets)) {
          const r = e.getBoundingClientRect();
          const name = e.getAttribute('aria-label') || e.title || e.textContent;
          if (r.width < 44 || r.height < 44) out.push(`too small: ${name} ${r.width}x${r.height}`);
          if (r.left < 0 || r.right > innerWidth) out.push(`off the screen: ${name}`);
          if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push(`cut off: ${name}`);
        }
        return out;
      }, TARGETS);
      if (process.env['SHOTS']) await page.screenshot({ path: `shots/parts-${width}-${query.replace(/\W/g, '-')}.png` });
      expect(wrong).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

test('switches, choices and tabs work with the keyboard and say what they are', async ({ page }) => {
  const errors = await open(page);
  const log = (): Promise<string[]> => page.evaluate(() => window.lab.log.splice(0));
  await log();

  const hunger = page.getByRole('switch').first();
  await expect(hunger).toBeChecked();
  await hunger.focus();
  await page.keyboard.press('Space');
  await expect(hunger).not.toBeChecked();
  expect(await log()).toEqual(['hunger false']);

  await page.getByRole('radio').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio').nth(1)).toBeChecked();
  expect(await log()).toEqual(['season summer']);

  const all = page.getByRole('tab');
  await all.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(all.nth(1)).toBeFocused();
  await expect(all.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveText('Food');
  await page.keyboard.press('End');
  await expect(all.nth(2)).toBeFocused();
  expect(await log()).toEqual(['tab food', 'tab places']);
  expect(errors).toEqual([]);
});

test('only a stamp that is new falls, and the row says what it means', async ({ page }) => {
  await open(page);
  const row = page.getByRole('img', { name: 'Case file' });
  await expect(row.locator('.on')).toHaveCount(2);
  await expect(row.locator('.falls')).toHaveCount(0);
  await page.evaluate(() => window.lab.stamps.set(3, 0, 'Three'));
  await expect(page.getByRole('img', { name: 'Three' }).locator('.stamp-place').nth(2)).toHaveClass(/on.*falls/);
  await expect(page.locator('.falls')).toHaveCount(1);
  // One is taken back: nothing falls.
  await page.evaluate(() => window.lab.stamps.set(2, 0, 'Two'));
  await expect(page.locator('.falls')).toHaveCount(0);
});

test('a number is read out whole, and only what has changed is drawn again', async ({ page }) => {
  await open(page);
  const figures = page.locator('.figures');
  await expect(figures).toHaveText('1,907');
  const kept = await page.evaluate(() => {
    window.lab.figures.set('1,908');
    const paths = [...document.querySelectorAll('.figures path')];
    let changes = 0;
    const eye = new MutationObserver((list) => (changes += list.length));
    eye.observe(document.querySelector('.figures svg')!, { attributes: true, subtree: true, childList: true });
    window.lab.figures.set('1,909');
    changes += eye.takeRecords().length;
    return { same: [...document.querySelectorAll('.figures path')].every((p, k) => p === paths[k]), changes };
  });
  expect(kept).toEqual({ same: true, changes: 1 });
  await expect(figures).toHaveText('1,909');
});
