/**
 * The same places in every season, next to each other. Output goes to shots/season2-*.png, one
 * picture per season and a sheet with all of them. SCENE=city,night picks some of the scenes,
 * SEASON=winter some of the seasons.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { t } from './words';

const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

interface Scene {
  name: string;
  /** Places in city 7. */
  at: [number, number];
  mass: number;
  size?: { width: number; height: number };
  /** Second of the day. */
  clock?: number;
  attention?: number;
  seconds?: number;
  /** Year positions instead of the four seasons. */
  years?: number[];
  calm?: boolean;
  /** With the rich water of the fast devices. */
  rich?: boolean;
  /** Opens the city map, and zooms out so many times. */
  map?: number;
}

const SCENES: Scene[] = [
  { name: 'city', at: [28, 28], mass: 150 },
  { name: 'suburbs', at: [252, -196], mass: 40 },
  { name: 'park', at: [-420, -420], mass: 260 },
  { name: 'downtown', at: [-196, -28], mass: 6000 },
  { name: 'village', at: [-196, -588], mass: 500 },
  { name: 'fields', at: [644, 588], mass: 900 },
  { name: 'river', at: [-84, -500], mass: 300 },
  { name: 'river-rich', at: [-84, -500], mass: 300, rich: true },
  { name: 'lake', at: [60, 3590], mass: 900 },
  { name: 'lake-in', at: [60, 3500], mass: 300 },
  { name: 'lake-rich', at: [60, 3500], mass: 300, rich: true },
  { name: 'sea', at: [-868, -756], mass: 900 },
  { name: 'summit', at: [258, 2490], mass: 900 },
  { name: 'mountain', at: [330, 2640], mass: 900 },
  { name: 'mountain-wide', at: [330, 2700], mass: 6000, size: LANDSCAPE },
  { name: 'foot', at: [258, 2860], mass: 6000 },
  { name: 'huge', at: [252, -196], mass: 60000 },
  { name: 'night', at: [252, -196], mass: 200, clock: 135 },
  { name: 'dusk', at: [-420, -420], mass: 700, clock: 76 },
  { name: 'landscape', at: [252, -196], mass: 400, size: LANDSCAPE },
  { name: 'emergency', at: [252, 140], mass: 2500, attention: 4.6, seconds: 14 },
  { name: 'between', at: [-420, -420], mass: 260, years: [0.85, 1.95, 2.72, 3.86] },
  { name: 'thaw', at: [60, 3500], mass: 300, years: [2.92, 2.98, 3.72, 3.8] },
  { name: 'calm', at: [-420, -420], mass: 260, calm: true },
  { name: 'map', at: [28, 28], mass: 150, map: 0 },
  { name: 'map-far', at: [28, 1200], mass: 150, map: 2 },
];

interface Hook {
  game: { time: number; attention: number; weather: { year: number }; setYear(y: number): void };
  view: { reducedMotion: boolean; quality: object; applyQuality(q: object): void };
  chart: { stats: { pending: boolean } };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

const only = process.env['SCENE']?.split(',');
const some = process.env['SEASON']?.split(',');

async function open(browser: Browser, size: { width: number; height: number }): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  return { page, errors, close: () => context.close() };
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`season ${s.name}`, async ({ browser }) => {
    const size = s.size ?? PORTRAIT;
    const { page, errors, close } = await open(browser, size);
    const cells: string[] = [];
    for (const [k, season] of (s.years ? s.years.map(String) : SEASONS).entries()) {
      if (some && !some.includes(season)) continue;
      await page.goto(`./?debug&nosw&fixed&seed=7&at=${s.at.join(',')}&mass=${s.mass}&season=${s.years ? SEASONS[Math.floor(s.years[k]!)]! : season}`);
      await page.waitForFunction(() => 'abyss' in window);
      await page.getByRole('button', { name: t('title.start') }).click();
      await page.evaluate((o) => {
        const a = (window as never as { abyss: Hook }).abyss;
        a.view.reducedMotion = o.calm ?? false;
        if (o.rich) a.view.applyQuality({ ...a.view.quality, waves: true });
        if (o.clock !== undefined) a.game.time = o.clock;
        const { year } = a.game.weather;
        a.game.setYear(o.years ? o.years[o.k]! : year);
        for (let t = 0; t < (o.seconds ?? 3); t++) {
          if (o.attention) a.game.attention = o.attention;
          a.advance(1, 1 / 30, false);
        }
        a.advance(0.05);
      }, { ...s, k });
      if (s.map !== undefined) {
        await page.evaluate(() => document.querySelector<HTMLElement>('.chart')!.click());
        for (let n = 0; n < s.map; n++) await page.getByRole('button', { name: t('map.out') }).click();
        await page.waitForTimeout(500);
        await page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 150_000 });
      } else await page.waitForTimeout(900);
      const png = await page.screenshot({ path: `shots/season2-${s.name}-${s.years ? k : season}.png` });
      cells.push(`<img src="data:image/png;base64,${png.toString('base64')}" width="${size.width}">`);
      const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
      console.log(s.name, season, JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], instances: stats['instances'] }));
    }
    // The game gives back its memory first.
    await page.goto('about:blank');
    const flat = await browser.newContext();
    const sheet = await flat.newPage();
    await sheet.setViewportSize({ width: s.size ? size.width * 2 + 6 : size.width * cells.length + 6 * (cells.length - 1), height: s.size ? size.height * 2 + 6 : size.height });
    await sheet.setContent(`<style>body{margin:0;display:flex;flex-wrap:wrap;gap:6px}</style>${cells.join('')}`);
    await sheet.screenshot({ path: `shots/season2-${s.name}.png` });
    await flat.close();
    await close();
    expect(errors).toEqual([]);
  });
}

test('season title', async ({ browser }) => {
  test.skip(only !== undefined && !only.includes('title'));
  for (const [name, size] of [['portrait', PORTRAIT], ['small', { width: 360, height: 640 }], ['landscape', LANDSCAPE]] as const) {
    const { page, errors, close } = await open(browser, size);
    await page.goto('./?debug&nosw&fixed&seed=7');
    await expect(page.getByText(t('season.spring_next'))).toBeVisible();
    if (name === 'portrait') {
      // Everybody in the picture has to change, not only the trees.
      await page.getByRole('radio', { name: t('season.summer') }).check({ force: true });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: 'shots/season2-title-before.png' });
      await page.getByRole('radio', { name: t('season.winter') }).check({ force: true });
    }
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `shots/season2-title-${name}.png` });
    await close();
    expect(errors).toEqual([]);
  }
});
