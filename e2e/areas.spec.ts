/**
 * Areas with a character of their own, seen by holes of several sizes. Output goes to
 * shots/areas-*.png. SCENE=food,camp picks some of them, SEED=3 another city,
 * AT=657,988 a place of your own instead of the one that is looked for.
 */
import { expect, test, type Page } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** What to look for, and which one of them. */
  find: string;
  nth?: number;
  /** Metres to the east and south of it. */
  by?: [number, number];
  mass: number;
  clock?: number;
  size?: { width: number; height: number };
  map?: number;
  /** Metres between the camera and the hole, for a picture of the place as a whole. Otherwise as in the game. */
  far?: number;
  /** Another city than the others, for what is not close to the start there. */
  seed?: number;
  season?: string;
  /** What day it is. The place is always looked for at Christmas, so that both pictures show the same one. */
  date?: string;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'food', find: 'garland', nth: 4, mass: 200, clock: 60 },
  { name: 'food-wide', find: 'garland', nth: 4, mass: 9000, size: WIDE, clock: 30 },
  { name: 'food-evening', find: 'garland', nth: 4, mass: 900, clock: 103 },
  { name: 'food-evening-wide', find: 'garland', nth: 4, mass: 3000, clock: 103, size: WIDE },
  { name: 'camp', find: 'pitchsign', nth: 5, mass: 200, clock: 30 },
  { name: 'camp-wide', find: 'pitchsign', nth: 9, mass: 5000, size: WIDE, clock: 30 },
  { name: 'camp-night', find: 'pitchsign', nth: 9, mass: 1200, clock: 135 },
  { name: 'wild-night', find: 'campfire', nth: 1, by: [5, 5], mass: 60, clock: 135 },
  { name: 'inn', find: 'inn', by: [0, 12], mass: 200, clock: 30 },
  { name: 'fish', find: 'fishgrill', by: [0, 12], mass: 200, clock: 30 },
  { name: 'diner', find: 'diner', by: [0, 12], mass: 200, clock: 30 },
  { name: 'food-map', find: 'garland', nth: 4, mass: 300, map: 1 },
  { name: 'power', seed: 10, find: 'reactor', mass: 6000, size: WIDE, clock: 30 },
  { name: 'landfill', find: 'compactor', by: [8, 8], mass: 4000, size: WIDE, clock: 30 },
  { name: 'site', find: 'towercrane', mass: 2000, size: WIDE, clock: 30 },
  { name: 'hospital', find: 'hospital', by: [0, 8], mass: 2500, size: WIDE, clock: 30 },
  { name: 'precinct', find: 'policestation', by: [0, 8], mass: 2000, size: WIDE, clock: 30 },
  { name: 'firestation', find: 'firehouse', by: [0, 8], mass: 2000, size: WIDE, clock: 30 },
  { name: 'prison', find: 'prisongate', mass: 6000, size: WIDE, clock: 30 },
  { name: 'school', find: 'school', by: [0, 8], mass: 2500, size: WIDE, clock: 30 },
  { name: 'sports', find: 'scoreboard', by: [-20, 0], mass: 5000, size: WIDE, clock: 30 },
  { name: 'cemetery', find: 'crypt', mass: 2500, size: WIDE, clock: 30 },
  { name: 'airfield', find: 'controltower', mass: 7000, size: WIDE, clock: 30 },
  { name: 'walled', find: 'keep', mass: 3000, size: WIDE, clock: 30 },
  { name: 'alpine', find: 'onionchurch', mass: 3000, size: WIDE, clock: 30 },
  // The whole of a place, with a hole that has not eaten any of it yet.
  { name: 'whole-prison', find: 'prisongate', mass: 60, size: WIDE, clock: 30, far: 105 },
  { name: 'whole-prison-night', find: 'prisongate', mass: 60, size: WIDE, clock: 135, far: 105 },
  { name: 'whole-airfield', find: 'controltower', mass: 60, size: WIDE, clock: 30, far: 110 },
  { name: 'whole-power', seed: 10, find: 'reactor', mass: 60, size: WIDE, clock: 30, far: 115 },
  { name: 'whole-power-night', seed: 10, find: 'reactor', mass: 60, size: WIDE, clock: 135, far: 115 },
  { name: 'whole-wind', find: 'windturbine', mass: 60, size: WIDE, clock: 30, far: 130 },
  { name: 'wind-phone', find: 'windturbine', by: [-4, 14], mass: 900, clock: 30 },
  { name: 'whole-solar', find: 'solarrow', mass: 60, size: WIDE, clock: 30, far: 110 },
  { name: 'near-solar', find: 'solarrow', mass: 60, size: WIDE, clock: 30 },
  { name: 'power-phone', seed: 10, find: 'reactor', by: [0, 16], mass: 150, clock: 30 },
  { name: 'whole-landfill', find: 'compactor', by: [8, 8], mass: 60, size: WIDE, clock: 30, far: 90 },
  { name: 'whole-site', find: 'towercrane', mass: 60, size: WIDE, clock: 30, far: 60 },
  { name: 'whole-hospital', find: 'hospital', mass: 60, size: WIDE, clock: 30, far: 60 },
  { name: 'whole-school', find: 'school', mass: 60, size: WIDE, clock: 30, far: 60 },
  { name: 'whole-precinct', find: 'policestation', mass: 60, size: WIDE, clock: 30, far: 50 },
  { name: 'whole-firestation', find: 'firehouse', mass: 60, size: WIDE, clock: 30, far: 50 },
  { name: 'whole-sports', find: 'scoreboard', by: [-26, 14], mass: 60, size: WIDE, clock: 30, far: 85 },
  { name: 'whole-cemetery', find: 'crypt', mass: 60, size: WIDE, clock: 30, far: 60 },
  { name: 'whole-walled', find: 'keep', mass: 60, size: WIDE, clock: 30, far: 75 },
  { name: 'whole-walled-night', find: 'keep', mass: 60, size: WIDE, clock: 135, far: 75 },
  { name: 'high-walled', find: 'keep', mass: 60, size: WIDE, clock: 30, far: 190 },
  { name: 'gate-walled', find: 'towngate', mass: 60, size: WIDE, clock: 30, far: 42 },
  { name: 'near-walled', find: 'well', mass: 60, size: WIDE, clock: 30 },
  { name: 'square-walled', find: 'belfry', mass: 60, size: WIDE, clock: 30, far: 60 },
  { name: 'walled-phone', find: 'towngate', mass: 150, clock: 30 },
  // On a phone, as it is played.
  { name: 'prison-phone', find: 'cellblock', by: [6, 14], mass: 150, clock: 30 },
  { name: 'yule', find: 'yuletree', by: [2, 13], mass: 700, size: WIDE, clock: 30, season: 'winter' },
  { name: 'yule-autumn', find: 'yuletree', by: [2, 13], mass: 700, size: WIDE, clock: 30, season: 'autumn' },
  { name: 'yule-phone', find: 'yuletree', by: [2, 13], mass: 300, clock: 30, season: 'winter' },
  { name: 'yule-autumn-phone', find: 'yuletree', by: [2, 13], mass: 300, clock: 30, season: 'autumn' },
  { name: 'yule-night', find: 'yuletree', by: [2, 13], mass: 300, clock: 135, season: 'winter' },
  { name: 'yule-over', find: 'yuletree', by: [2, 13], mass: 700, size: WIDE, clock: 30, season: 'winter', date: '01-07' },
  { name: 'yule-over-autumn', find: 'yuletree', by: [2, 13], mass: 700, size: WIDE, clock: 30, season: 'autumn', date: '12-09' },
  { name: 'yule-over-phone', find: 'yuletree', by: [2, 13], mass: 300, clock: 30, season: 'winter', date: '01-07' },
  { name: 'yule-over-autumn-phone', find: 'yuletree', by: [2, 13], mass: 300, clock: 30, season: 'autumn', date: '12-09' },
  { name: 'yule-high', find: 'yuletree', mass: 9000, by: [2, 30], size: WIDE, clock: 30, season: 'autumn' },
  { name: 'yule-high-winter', find: 'yuletree', mass: 9000, by: [2, 30], size: WIDE, clock: 30, season: 'winter' },
  { name: 'yule-corner', find: 'well', mass: 700, by: [1, 7], size: WIDE, clock: 30, season: 'winter' },
  { name: 'yule-corner-over', find: 'well', mass: 700, by: [1, 7], size: WIDE, clock: 30, season: 'autumn', date: '12-09' },
];

interface Hook {
  game: {
    time: number;
    lens: { wish: number; dist: number; jump(): void };
    world: { cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } } };
  };
  chart: { stats: { pending: boolean } };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

const load = async (page: Page, seed = SEED, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&seed=${seed}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** Where the closest things of a kind are, in rings around the start. */
const find = (page: Page, key: string, nth: number): Promise<[number, number] | null> =>
  page.evaluate(
    ([want, n]) => {
      const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
      let k = 0;
      for (let r = 0; r < 60; r++) {
        for (let i = -r; i <= r; i++) {
          for (let j = -r; j <= r; j++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
            for (const it of cutter.cut(i, j).items) if (it.arch.key === want && k++ === n) return [it.x, it.z] as [number, number];
          }
        }
      }
      return null;
    },
    [key, nth] as const,
  );

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`area ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size ?? { width: 390, height: 844 }, deviceScaleFactor: s.size ? 1 : 2, hasTouch: !s.size, isMobile: !s.size });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await load(page, s.seed, '&date=12-24');
    const at = process.env['AT']?.split(',').map(Number) ?? (await find(page, s.find, s.nth ?? 0));
    expect(at, s.find).not.toBeNull();
    const [x, z] = [at![0] + (s.by?.[0] ?? 0), at![1] + (s.by?.[1] ?? 0)];
    await load(page, s.seed, `&at=${x.toFixed(0)},${z.toFixed(0)}&mass=${s.mass}&season=${s.season ?? 'summer'}&date=${s.date ?? '12-24'}`);
    await page.getByRole('button', { name: 'Open up' }).click();
    await page.evaluate((clock) => {
      const a = (window as never as { abyss: Hook }).abyss;
      if (clock !== undefined) a.game.time = clock;
      for (let t = 0; t < 4; t++) a.advance(1, 1 / 30, false);
      a.advance(0.05);
    }, s.clock);
    if (s.far) {
      await page.evaluate((far) => {
        const a = (window as never as { abyss: Hook }).abyss;
        a.game.lens.wish *= far / a.game.lens.dist;
        a.game.lens.jump();
        for (let t = 0; t < 2; t++) a.advance(1, 1 / 30, false);
        a.advance(0.05);
      }, s.far);
    }
    if (s.map) {
      await page.getByRole('button', { name: 'Map' }).click();
      for (let k = 0; k < 9; k++) await page.keyboard.press('+');
      await page.waitForFunction(() => !(window as never as { abyss: Hook }).abyss.chart.stats.pending, undefined, { timeout: 90_000 });
    }
    await page.waitForTimeout(900);
    await page.screenshot({ path: `shots/areas-${s.name}.png` });
    const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
    console.log(s.name, x.toFixed(0), z.toFixed(0), JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], instances: stats['instances'] }));
    await context.close();
    expect(errors).toEqual([]);
  });
}
