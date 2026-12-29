/**
 * Pictures of the new people, from the test page in e2e/people. Output goes to shots/.
 * The page is not part of the build, so this file starts a development server of its own.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

const PORT = Number(process.env['PEOPLE_PORT'] ?? 4279);
const PAGE = `http://localhost:${PORT}/e2e/people/index.html`;

interface Lab {
  shoot(steps: number, dt: number, ix?: number, iz?: number, type?: string): string;
  bench(kind: 'near' | 'far', n: number, frames: number): { frame: number; work: number; triangles: number; calls: number };
  numbers(): { triangles: number; corners: number; bytes: number }[];
  eaters(): number;
}
type Hook = { lab: Lab };

let server: ViteDevServer;
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  server = await createServer({ server: { port: PORT, strictPort: true, hmr: false }, logLevel: 'error' });
  await server.listen();
  mkdirSync('shots/people', { recursive: true });
});
test.afterAll(() => server.close());

/** Opens one scene of the page and fails on anything that the page complains about. */
async function open(page: Page, query: string, width: number, height: number): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /shader|webgl.*(error|invalid)/i.test(m.text())) errors.push(m.text());
  });
  await page.setViewportSize({ width, height });
  await page.goto(`${PAGE}?hold&${query}`);
  await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 120_000 });
  await page.addStyleTag({ content: 'nav { display: none !important }' });
  return errors;
}

for (const [name, query, width, height] of [
  ['people-sheet', 'scene=sheet&level=ultra', 1600, 1180],
  ['people-activities', 'scene=doing&level=ultra', 1600, 1330],
  ['people/street', 'scene=street&level=ultra', 720, 960],
  ['people/square', 'scene=square&level=ultra', 720, 960],
  ['people/phases', 'scene=phases&level=ultra', 1500, 1500],
  ['people/falls', 'scene=phases&level=ultra&who=6&clips=fall,fall,fall,fall,fall,rise', 1500, 1200],
  ['people/swims', 'scene=phases&level=ultra&who=6&clips=swim,tread,climb', 1500, 800],
  ['people/levels-near','scene=levels&force=near', 900, 700],
  ['people/levels-far', 'scene=levels&force=far', 900, 700],
  ['people/crowd-day', 'scene=crowd&level=ultra', 1600, 1100],
  ['people/crowd-night', 'scene=crowd&level=ultra&clock=135', 1600, 1100],
  ['people/crowd-snow', 'scene=crowd&level=ultra&season=winter', 1600, 1100],
  ['people/hair', 'scene=hair&level=ultra', 1400, 1300],
  ['people/faces', 'scene=faces&level=ultra', 1600, 1000],
  ['people/hair-close', 'scene=hair&level=ultra&only=afro,coils,cornrows,locs,braids,scarf,wrap,turban,kippah', 1600, 900],
  ['people/hats', 'scene=hats&level=ultra&rows=0,1,2,3,4&fov=4.6', 2000, 1000],
  ['people/hats-back', 'scene=hats&level=ultra&rows=0,1,2,3,4&fov=4.6&yaw=2.5', 2000, 1000],
  ['people/hats-more', 'scene=hats&level=ultra&rows=5,6,7,8&fov=4.2', 2000, 900],
  ['people/wheels', 'scene=wheels&level=ultra', 1600, 1000],
  ['people/shapes', 'scene=shapes&level=ultra', 1600, 900],
  ['people/food', 'scene=food&level=ultra', 1600, 1200],
] as const) {
  test(name, async ({ page }) => {
    const errors = await open(page, query, width, height);
    await page.screenshot({ path: `shots/${name}.png` });
    expect(errors).toEqual([]);
  });
}

test('people-game-view', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = await open(page, `scene=game&${process.env['WHERE'] ?? 'crowd=130&within=20&at=20,185'}`, 390, 844);
  await page.evaluate((n) => (window as never as Hook).lab.shoot(n, 1 / 30), Number(process.env['STEPS'] ?? 8));
  await page.screenshot({ path: 'shots/people-game-view.png' });
  expect(errors).toEqual([]);
  await context.close();
});

/** Of a few cities the one whose counters have the most people with food around them. */
test('people-market', async ({ browser }) => {
  test.setTimeout(900_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  let most = -1;
  for (const seed of (process.env['SEEDS'] ?? '1,2,3,4,5,7,8,9,11,12').split(',')) {
    const errors = await open(page, `scene=market&seed=${seed}&crowd=130`, 390, 844);
    const n = await page.evaluate((steps) => {
      const { lab } = window as never as Hook;
      lab.shoot(steps, 1 / 30);
      return lab.eaters();
    }, Number(process.env['STEPS'] ?? 20));
    expect(errors).toEqual([]);
    console.log(`seed ${seed}: ${n} with food in the picture`);
    if (n <= most) continue;
    most = n;
    await page.screenshot({ path: 'shots/people/market.png' });
  }
  expect(most).toBeGreaterThanOrEqual(3);
  await context.close();
});

for (const n of [0, 60, 150, 300]) {
  test(`people-numbers-${n}`, async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, 'scene=empty&level=medium', 390, 844);
    const out = await page.evaluate((count) => {
      const { lab } = window as never as Hook;
      const rows: unknown[] = [lab.numbers()];
      // One after the other and once more, because other programs on the machine disturb it.
      for (let k = 0; k < 2; k++) for (const kind of ['near', 'far'] as const) rows.push({ kind, n: count, ...lab.bench(kind, count, 9) });
      return rows;
    }, n);
    writeFileSync(`shots/people/numbers-${n}.json`, out.map((r) => JSON.stringify(r)).join('\n'));
  });
}

/** One part of the clip per test, so that a slow machine can make them one after the other. */
for (const [part, query, frames, ix, iz] of [
  ['1', 'scene=street&level=ultra', 120, 0, 0],
  ['2', 'scene=square&level=ultra', 90, 0, 0],
  ['3', `scene=game&level=ultra&${process.env['WHERE'] ?? 'crowd=130&within=20&at=50,18.6'}`, 120, Number(process.env['IX'] ?? 0.7), Number(process.env['IZ'] ?? 0.27)],
] as const) {
  test(`people-clip-${part}`, async ({ page }) => {
    test.setTimeout(900_000);
    mkdirSync(`shots/people/clip${part}`, { recursive: true });
    await open(page, query, 720, 960);
    for (let f = 0; f < frames; f++) {
      const url = await page.evaluate(([x, z]) => (window as never as Hook).lab.shoot(2, 1 / 60, x, z), [ix, iz] as const);
      writeFileSync(`shots/people/clip${part}/${String(f).padStart(4, '0')}.jpg`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    }
  });
}
