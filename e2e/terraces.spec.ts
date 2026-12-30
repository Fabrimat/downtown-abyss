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
  // Up the hill, where the ground is not level.
  { name: 'slope', at: [-420, 60], mass: 25000, size: WIDE, level: '' },
  // Right in front of the nearest house with its corner cut off.
  { name: 'cut', at: [40, -110], mass: 400, size: WIDE, level: '', find: 'canto' },
  { name: 'phone', at: [40, -110], mass: 2500, size: TALL, level: '=low' },
  { name: 'night', at: [130, 700], mass: 2500, size: WIDE, level: '', clock: 135 },
] as const;

interface Obj {
  x: number;
  z: number;
  qy: number;
  qw: number;
  sy: number;
  arch: { key: string };
}

interface Hook {
  game: { time: number; hole: { x: number; z: number }; world: { chunks: Map<number, { objs: (Obj | null)[] }> } };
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
    const go = async (at: readonly number[]): Promise<void> => {
      await page.goto(`./?debug&nosw&fixed${s.level}&place=messina&at=${at.join(',')}&mass=${s.mass}&season=summer`);
      await page.waitForFunction(() => 'abyss' in window);
      await page.getByRole('button', { name: t('title.start') }).click();
      // Its map comes first.
      await page.waitForFunction(() => (window as never as { abyss: Hook }).abyss.stats()['mode'] === 'play', undefined, { timeout: 60_000 });
    };
    await go(s.at);
    if ('find' in s) {
      const at = await page.evaluate((key) => {
        const { hole, world } = (window as never as { abyss: Hook }).abyss.game;
        const all = [...world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o?.arch.key === key);
        if (all.length === 0) return [];
        // Its corner is on the right of its front, and the camera looks from the south.
        const way = (o: Obj): [number, number] => {
          const yaw = 2 * Math.atan2(o.qy, o.qw);
          return [Math.cos(yaw) + Math.sin(yaw), Math.cos(yaw) - Math.sin(yaw)];
        };
        const seen = all.filter((o) => way(o)[1] > 0.3);
        const best = (seen.length > 0 ? seen : all).sort((a, b) => Math.hypot(a.x - hole.x, a.z - hole.z) - Math.hypot(b.x - hole.x, b.z - hole.z))[0]!;
        const [x, z] = way(best);
        return [Math.round(best.x + x * 9), Math.round(best.z + z * 9)];
      }, s.find);
      console.log(s.name, at.join(',') || 'none');
      expect(at.length).toBe(2);
      await go(at);
    }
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
