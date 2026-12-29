/**
 * A launch site, and its countdown until the rocket is gone, lies there or has taken the hole along. Output goes to shots/launch-*.png.
 * SCENE=up,below picks some of them, SEED=11 another city.
 */
import { expect, test } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 3);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  mass: number;
  clock: number;
  season: string;
  size: { width: number; height: number };
  /** Metres along the road and into the site. */
  by?: [number, number];
  /** Or metres to the east and to the south of the rocket, for the camera looks north. */
  off?: [number, number];
  /** Seconds after the button at which there is a picture. None: only the place. */
  at?: number[];
  /** What the site has come to in the end. */
  end?: string;
  /** Metres between the camera and the hole, for a picture of the place as a whole. Otherwise as in the game. */
  far?: number;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'place', mass: 4000, clock: 30, season: 'summer', size: WIDE, off: [-8, 24] },
  { name: 'whole', mass: 2000, clock: 30, season: 'summer', size: WIDE, off: [-16, -26], far: 150, at: [6, 15.4, 16.2, 16.8, 17.4, 18] },
  { name: 'gate',mass: 1200, clock: 30, season: 'spring', size: WIDE, by: [0, 9] },
  { name: 'hall', mass: 1500, clock: 30, season: 'summer', size: WIDE, by: [-34, 40] },
  { name: 'button', mass: 200, clock: 30, season: 'summer', size: WIDE, by: [14, 22] },
  { name: 'winter', mass: 4000, clock: 30, season: 'winter', size: WIDE, off: [-8, 24] },
  { name: 'up', mass: 2000, clock: 30, season: 'summer', size: WIDE, off: [-6, 24], at: [6, 12.4, 15.4, 16.6, 18, 20, 26, 32, 42] },
  { name: 'night', mass: 2000, clock: 135, season: 'autumn', size: WIDE, off: [-6, 24], at: [6, 15.6, 17, 19] },
  { name: 'fall', mass: 1500, clock: 30, season: 'summer', size: WIDE, off: [-4, 14], at: [14, 16, 17.5, 19, 20.5, 26], end: 'done' },
  { name: 'below', mass: 900, clock: 30, season: 'summer', size: WIDE, by: [30, 48.4], at: [8, 15.5, 16.5, 17.5, 19] },
  { name: 'phone', mass: 900, clock: 30, season: 'summer', size: { width: 320, height: 568 }, off: [0, 22], at: [8, 16, 18, 28] },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    lens: { wish: number; dist: number; jump(): void; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number; vx: number; vz: number };
    launch: { phase: string; t: number; press(): void };
    world: {
      pad: { x: number; z: number; dx: number; dz: number } | null;
      cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } };
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`launch ${s.name}`, async ({ browser }) => {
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
      for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const it of cutter.cut(i, j).items) if (it.arch.key === 'launchbutton') return [it.x, it.z] as const;
      return null;
    });
    expect(at, 'there is a launch site').not.toBeNull();
    // Not right there: the hole would press the button.
    await load(`&at=${(at![0] + 100).toFixed(0)},${at![1].toFixed(0)}&mass=${s.mass}&season=${s.season}`);
    await page.getByRole('button', { name: 'Open up' }).click();

    /** Goes on for so many seconds, with the hole held in its place until the rocket starts, and takes a picture. */
    const go = async (seconds: number, shot: string): Promise<void> => {
      const now = await page.evaluate(
        ([time, clock, [a, b], [e, s]]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          for (let t = 0; t <= time; t += 1 / 15) {
            const q = game.world.pad;
            if (q && (game.launch.phase === 'ready' || game.launch.phase === 'count')) Object.assign(game.hole, { x: q.x + q.dx * a - q.dz * b + e, z: q.z + q.dz * a + q.dx * b + s, vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.attention = Math.min(game.attention, 1);
            game.hunger = 90;
            abyss.advance(1 / 15, 1 / 30, false);
            // The camera goes along as if every step were drawn.
            game.lens.follow(game.hole, 1 / 15, innerWidth / innerHeight);
          }
          abyss.advance(0.05);
          return `${game.launch.phase} ${game.launch.t.toFixed(1)} calls ${abyss.stats()['calls']}`;
        },
        // The rocket is 30 m along the road and 48 m away from it.
        [seconds, s.clock, s.by ?? [30, 48], s.off ?? [0, 0]] as const,
      );
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/launch-${s.name}-${shot}.png` });
      console.log(s.name, shot, now);
    };
    await page.evaluate((clock) => void ((window as never as { abyss: Hook }).abyss.game.time = clock), s.clock);
    if (s.far) {
      await go(1, 'near');
      await page.evaluate((far) => {
        const { lens } = (window as never as { abyss: Hook }).abyss.game;
        lens.wish *= far / lens.dist;
        lens.jump();
      }, s.far);
    }
    await go(4, '0');
    if (s.at) {
      await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.launch.press());
      let from = 0;
      for (const [k, t] of s.at.entries()) {
        await go(t - from, `${k + 1}`);
        from = t;
      }
    }
    if (s.end) expect(await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.launch.phase)).toBe(s.end);
    await context.close();
    expect(errors).toEqual([]);
  });
}
