/**
 * A dam from the first crack to the new lake. Output goes to shots/dam-*.png.
 * SCENE=day,night picks some of them, SEED=11 another city, LEVEL=low another level, and LIGHT=1 with LEVEL=high the rich light.
 */
import { expect, test } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 5);
const LEVEL = process.env['LEVEL'] ?? '';
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  mass: number;
  clock: number;
  season: string;
  size: { width: number; height: number };
  /** Metres along the wall and towards it, seen from the middle of it. */
  by: [number, number];
  /** Metres between the camera and the hole, for a picture of the place as a whole. Otherwise as in the game. */
  far?: number;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'day', mass: 3000, clock: 30, season: 'summer', size: WIDE, by: [6, -34] },
  { name: 'whole', mass: 3000, clock: 30, season: 'summer', size: WIDE, by: [0, -40], far: 165 },
  { name: 'night',mass: 3000, clock: 135, season: 'autumn', size: WIDE, by: [6, -34] },
  { name: 'winter', mass: 3000, clock: 30, season: 'winter', size: WIDE, by: [6, -34] },
  { name: 'phone', mass: 700, clock: 30, season: 'spring', size: { width: 320, height: 568 }, by: [4, -28] },
  { name: 'huge', mass: 60000, clock: 30, season: 'summer', size: WIDE, by: [0, -46] },
  { name: 'lake', mass: 3000, clock: 30, season: 'summer', size: WIDE, by: [0, 24] },
  { name: 'end', mass: 3000, clock: 30, season: 'summer', size: WIDE, by: [0, -49] },
  { name: 'pot', mass: 700, clock: 30, season: 'summer', size: WIDE, by: [2, -13] },
  { name: 'beside', mass: 300, clock: 30, season: 'summer', size: WIDE, by: [-13, -9] },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    lens: { wish: number; dist: number; jump(): void; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number; vx: number; vz: number };
    reservoir: { phase: string; weak: number; breach(): boolean };
    world: { dam: { x: number; z: number; dx: number; dz: number; deep: number } | null; land: { pool: { low: number } | null }; cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } } };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`dam ${s.name}`, async ({ browser }) => {
    test.setTimeout(400_000);
    const context = await browser.newContext({ viewport: s.size, deviceScaleFactor: s.size === WIDE ? 1 : 2 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GPU stall')) errors.push(m.text());
    });
    const load = async (more: string): Promise<void> => {
      const rich = process.env['LIGHT'] === '1' && more !== '';
      await page.goto(`./?debug&nosw&fixed=${LEVEL}&light=${rich ? 1 : 0}&seed=${SEED}&lang=en${more}`);
      await page.waitForFunction(() => 'abyss' in window);
      if (rich) await page.waitForFunction(() => (window as never as { abyss: { view: { lit: boolean } } }).abyss.view.lit, undefined, { timeout: 180_000 });
    };
    await load('');
    const at = await page.evaluate(() => {
      const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
      for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const it of cutter.cut(i, j).items) if (it.arch.key === 'powerhouse') return [it.x, it.z] as const;
      return null;
    });
    expect(at, 'there is a dam').not.toBeNull();
    await load(`&at=${at![0].toFixed(0)},${at![1].toFixed(0)}&mass=${s.mass}&season=${s.season}`);
    await page.getByRole('button', { name: 'Open up' }).click();

    /** Goes on for so many seconds, with the hole held in its place, and takes a picture. */
    const go = async (seconds: number, shot: string): Promise<void> => {
      const now = await page.evaluate(
        ([time, clock, a, d]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          for (let t = 0; t <= time; t += 1 / 15) {
            const q = game.world.dam!;
            const at = q.deep + d;
            Object.assign(game.hole, { x: q.x + q.dx * a - q.dz * at, z: q.z + q.dz * a + q.dx * at, vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.attention = Math.min(game.attention, 1);
            game.hunger = 90;
            abyss.advance(1 / 15, 1 / 30, false);
            // The camera goes along as if every step were drawn.
            game.lens.follow(game.hole, 1 / 15, innerWidth / innerHeight);
          }
          abyss.advance(0.05);
          return `${game.reservoir.phase} ${game.world.land.pool?.low.toFixed(1)} calls ${abyss.stats()['calls']}`;
        },
        [seconds, s.clock, ...s.by] as const,
      );
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/dam-${s.name}-${shot}.png` });
      console.log(s.name, shot, now);
    };
    await page.evaluate((clock) => void ((window as never as { abyss: Hook }).abyss.game.time = clock), s.clock);
    if (s.far) {
      await go(1, '0-near');
      await page.evaluate((far) => {
        const { lens } = (window as never as { abyss: Hook }).abyss.game;
        lens.wish *= far / lens.dist;
        lens.jump();
      }, s.far);
    }
    await go(4, '1-whole');
    // A very large hole may have eaten too much of it already.
    await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.reservoir.breach());
    await go(3, '2-siren');
    await go(4.4, '3-break');
    await go(14, '4-filling');
    await go(34, '5-full');
    expect(await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.reservoir.phase)).toBe('full');
    await context.close();
    expect(errors).toEqual([]);
  });
}
