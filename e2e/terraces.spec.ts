/** Houses of a real city that stand wall to wall. Output goes to shots/terraces-*.png. SCENE=corner,night picks some. */
import { expect, test } from '@playwright/test';
import { t } from './words';

const only = process.env['SCENE']?.split(',');
const WIDE = { width: 1280, height: 800 };
const TALL = { width: 412, height: 860 };

/** The larger the hole, the farther away is the camera. */
const SCENES = [
  { name: 'street', at: [40, -110], mass: 400, size: WIDE, level: '' },
  { name: 'corner', at: [130, 700], mass: 2500, size: WIDE, level: '' },
  { name: 'roofs', at: [60, 120], mass: 60000, size: WIDE, level: '' },
  { name: 'phone', at: [40, -110], mass: 2500, size: TALL, level: '=low' },
  { name: 'night', at: [130, 700], mass: 2500, size: WIDE, level: '', clock: 135 },
] as const;

interface Hook {
  game: { time: number };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`terraces ${s.name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await page.setViewportSize(s.size);
    await page.goto(`./?debug&nosw&fixed${s.level}&place=messina&at=${s.at.join(',')}&mass=${s.mass}&season=summer`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: t('title.start') }).click();
    // Its map comes first.
    await page.waitForFunction(() => (window as never as { abyss: Hook }).abyss.stats()['mode'] === 'play', undefined, { timeout: 60_000 });
    await page.evaluate((clock) => {
      const a = (window as never as { abyss: Hook }).abyss;
      if (clock !== undefined) a.game.time = clock;
      a.advance(2, 1 / 30, false);
      a.advance(0.05);
    }, 'clock' in s ? s.clock : undefined);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `shots/terraces-${s.name}.png` });
    const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
    console.log(s.name, JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], instances: stats['instances'], quality: stats['quality'] }));
    expect(errors).toEqual([]);
  });
}
