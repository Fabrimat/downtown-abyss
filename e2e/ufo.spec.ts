/**
 * Visitors from far away, from the first shadow to the last. Output goes to shots/ufo-*.png. SCENE=day,night picks some of
 * them, SEED=11 another city.
 */
import { expect, test } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 1);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  mass: number;
  clock: number;
  season: string;
  size: { width: number; height: number };
  /** Seconds after they were called at which there is a picture. */
  at: number[];
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'day', mass: 20, clock: 30, season: 'summer', size: WIDE, at: [6, 13, 19, 27, 34] },
  { name: 'night', mass: 20, clock: 135, season: 'summer', size: WIDE, at: [13, 27, 34] },
  { name: 'large', mass: 3000, clock: 30, season: 'autumn', size: WIDE, at: [13, 30] },
  { name: 'phone', mass: 20, clock: 30, season: 'summer', size: { width: 320, height: 568 }, at: [13, 30] },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    spectacle: number;
    lens: { event: number; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number; vx: number; vz: number };
    ufo: { phase: string; crew: unknown[]; begin(h: object, shown?: boolean): boolean };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`visitors ${s.name}`, async ({ browser }) => {
    test.setTimeout(400_000);
    const context = await browser.newContext({ viewport: s.size, deviceScaleFactor: s.size === WIDE ? 1 : 2 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=en&mass=${s.mass}&season=${s.season}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: 'Open up' }).click();
    /** Goes on for so many seconds with the hole held in its place. */
    const go = (seconds: number): Promise<string> =>
      page.evaluate(
        ([time, clock]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          const { x, z } = game.hole;
          for (let t = 0; t <= time; t += 1 / 15) {
            Object.assign(game.hole, { x, z, vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.attention = Math.min(game.attention, 1);
            game.hunger = 90;
            abyss.advance(1 / 15, 1 / 30, false);
            // The camera goes along as if every step were drawn.
            game.lens.event = game.spectacle;
            game.lens.follow(game.hole, 1 / 15, innerWidth / innerHeight);
          }
          abyss.advance(0.05);
          return `${game.ufo.phase} crew ${game.ufo.crew.length} calls ${abyss.stats()['calls']}`;
        },
        [seconds, s.clock] as const,
      );
    await page.evaluate((clock) => void ((window as never as { abyss: Hook }).abyss.game.time = clock), s.clock);
    await go(1);
    // As in a run they look again when there is no place in the picture, and by then the hole is somewhere else.
    let there = false;
    for (let k = 0; k < 14 && !there; k++) {
      there = await page.evaluate(() => {
        const { game } = (window as never as { abyss: Hook }).abyss;
        if (game.ufo.begin(game.hole, true)) return true;
        game.hole.x += 10;
        return false;
      });
      if (!there) await go(0.5);
    }
    expect(there, 'there is room for them').toBe(true);
    let now = 0;
    for (const t of s.at) {
      const what = await go(t - now);
      now = t;
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/ufo-${s.name}-${t}.png` });
      console.log(s.name, t, what);
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}
