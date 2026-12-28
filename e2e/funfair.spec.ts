/**
 * An amusement park, and its big wheel from the first groan until it lies there. Output goes to shots/fair-*.png.
 * SCENE=day,night picks some of them, SEED=11 another city.
 */
import { expect, test } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  mass: number;
  clock: number;
  season: string;
  size: { width: number; height: number };
  /** Metres along the road and into the park. */
  by: [number, number];
  /** Takes a post of the coaster instead of a frame of the wheel. */
  rails?: boolean;
  /** Metres between the camera and the hole, for a picture of the place as a whole. Otherwise as in the game. */
  far?: number;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'day', mass: 3000, clock: 30, season: 'summer', size: WIDE, by: [-6, 24] },
  { name: 'whole', mass: 3000, clock: 30, season: 'summer', size: WIDE, by: [0, 24], far: 165 },
  { name: 'end',mass: 3000, clock: 30, season: 'summer', size: WIDE, by: [18, 44] },
  { name: 'start', mass: 3000, clock: 30, season: 'summer', size: WIDE, by: [-34, 24] },
  { name: 'gate', mass: 1200, clock: 30, season: 'spring', size: WIDE, by: [0, 9] },
  { name: 'night', mass: 3000, clock: 135, season: 'autumn', size: WIDE, by: [-6, 24] },
  { name: 'winter', mass: 3000, clock: 30, season: 'winter', size: WIDE, by: [-6, 24] },
  { name: 'phone', mass: 900, clock: 30, season: 'summer', size: { width: 320, height: 568 }, by: [6, 24] },
  { name: 'rails', mass: 1500, clock: 30, season: 'summer', size: WIDE, by: [-22, 38], rails: true },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    lens: { wish: number; dist: number; jump(): void; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number; vx: number; vz: number };
    funfair: { phase: string; train: number };
    world: {
      fair: { x: number; z: number; dx: number; dz: number } | null;
      chunks: Map<number, { objs: ({ arch: { key: string } } | null)[] }>;
      destroy(o: unknown): void;
      cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } };
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`fair ${s.name}`, async ({ browser }) => {
    test.setTimeout(400_000);
    const context = await browser.newContext({ viewport: s.size, deviceScaleFactor: s.size === WIDE ? 1 : 2 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    const load = async (more: string): Promise<void> => {
      await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=en${more}`);
      await page.waitForFunction(() => 'abyss' in window);
    };
    await load('');
    const at = await page.evaluate(() => {
      const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
      for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const it of cutter.cut(i, j).items) if (it.arch.key === 'fairgate') return [it.x, it.z] as const;
      return null;
    });
    expect(at, 'there is a park').not.toBeNull();
    await load(`&at=${at![0].toFixed(0)},${at![1].toFixed(0)}&mass=${s.mass}&season=${s.season}`);
    await page.getByRole('button', { name: 'Open up' }).click();

    /** Goes on for so many seconds, with the hole held in its place, and takes a picture. */
    const go = async (seconds: number, shot: string): Promise<void> => {
      const now = await page.evaluate(
        ([time, clock, a, b]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          for (let t = 0; t <= time; t += 1 / 15) {
            const q = game.world.fair!;
            Object.assign(game.hole, { x: q.x + q.dx * a - q.dz * b, z: q.z + q.dz * a + q.dx * b, vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.attention = Math.min(game.attention, 1);
            game.hunger = 90;
            abyss.advance(1 / 15, 1 / 30, false);
            // The camera goes along as if every step were drawn.
            game.lens.follow(game.hole, 1 / 15, innerWidth / innerHeight);
          }
          abyss.advance(0.05);
          return `${game.funfair.phase} train ${game.funfair.train.toFixed(2)} calls ${abyss.stats()['calls']}`;
        },
        [seconds, s.clock, ...s.by] as const,
      );
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/fair-${s.name}-${shot}.png` });
      console.log(s.name, shot, now);
    };
    const take = (key: string): Promise<void> =>
      page.evaluate((key) => {
        const { world } = (window as never as { abyss: Hook }).abyss.game;
        for (const c of world.chunks.values()) for (const o of c.objs) if (o?.arch.key === key) return world.destroy(o);
      }, key);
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
    if (s.name !== 'gate') {
      if (s.rails) {
        await take('coasterpost');
        for (const [k, t] of [6, 4, 3, 1, 1, 1].entries()) await go(t, `${k + 2}-run`);
      } else {
        await take('wheelframe');
        await go(2, '2-creak');
        await go(4.6, '3-loose');
        await go(3, '4-roll');
        await go(4, '5-roll');
        await go(5, '6-tip');
        await go(8, '7-flat');
        expect(await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.funfair.phase)).toBe('done');
      }
    }
    await context.close();
    expect(errors).toEqual([]);
  });
}
