/** The scenes of the tutorial, each as a row of moments and without a word, to shots/scene-*.png. */
import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

const PORT = Number(process.env['PARTS_PORT'] ?? 4461);
let server: ViteDevServer;
test.beforeAll(async () => {
  server = await createServer({ server: { port: PORT, strictPort: true, hmr: false }, logLevel: 'error' });
  await server.listen();
});
test.afterAll(() => server.close());

for (const look of ['', 'dark', 'calm'])
  test(`scenes ${look || 'light'}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1120, height: 900 });
    await page.goto(`http://localhost:${PORT}/e2e/parts/scenes.html?${look}`);
    await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 60_000 });
    await page.locator('main').screenshot({ path: `shots/scenes-${look || 'light'}.png` });
    if (look === '') for (const row of await page.locator('.row').all()) await row.screenshot({ path: `shots/scene-${await row.getAttribute('id')}.png` });
    expect(errors).toEqual([]);
  });
