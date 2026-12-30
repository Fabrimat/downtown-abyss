/**
 * The zoo, as a whole and as one plays it, and what gets out of it. Output goes to shots/zoo-*.png.
 * SCENE=whole,elephant picks some of them, SEED=11 another city.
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
  /** Metres along the road and into the site. The gate is 22 m away from the road. */
  at: [number, number];
  /** Metres between the camera and the hole, for a picture of the place as a whole. Otherwise as in the game. */
  far?: number;
  /** A fence is opened next to the hole. Then it goes somewhere else, and these are the seconds at which there are more pictures. */
  open?: boolean;
  then?: [number, number];
  more?: number[];
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'whole', mass: 300, clock: 30, season: 'summer', size: WIDE, at: [0, 44], far: 120 },
  { name: 'night', mass: 300, clock: 135, season: 'autumn', size: WIDE, at: [0, 44], far: 120 },
  { name: 'winter', mass: 300, clock: 30, season: 'winter', size: WIDE, at: [0, 44], far: 120 },
  { name: 'gate', mass: 60, clock: 30, season: 'spring', size: WIDE, at: [0, 19] },
  { name: 'wall', mass: 60, clock: 30, season: 'summer', size: WIDE, at: [-24, 15] },
  { name: 'service', mass: 60, clock: 30, season: 'summer', size: WIDE, at: [40, 14] },
  { name: 'side', mass: 60, clock: 30, season: 'summer', size: WIDE, at: [-58, 40] },
  { name: 'gap', mass: 900, clock: 30, season: 'summer', size: WIDE, at: [-55, 56], open: true, then: [-57, 40], more: [2, 5, 8] },
  { name: 'water', mass: 60, clock: 30, season: 'summer', size: WIDE, at: [0, 34] },
  { name: 'back', mass: 60, clock: 30, season: 'summer', size: WIDE, at: [2, 60] },
  { name: 'elephant', mass: 60, clock: 30, season: 'summer', size: WIDE, at: [-30, 45], open: true, then: [-23, 24], more: [2, 6, 12] },
  { name: 'road', mass: 60, clock: 30, season: 'summer', size: WIDE, at: [30, 47], open: true, then: [12, 7], more: [10, 12, 15] },
  { name: 'birds', mass: 14000, clock: 30, season: 'summer', size: WIDE, at: [13, 60], more: [2, 4] },
  { name: 'phone', mass: 300, clock: 30, season: 'summer', size: { width: 320, height: 568 }, at: [-18, 45], open: true, more: [2] },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    lens: { wish: number; dist: number; jump(): void; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number; vx: number; vz: number };
    zoo: { out: { keeper: boolean }[]; birds: object[]; release(h: object): boolean };
    world: {
      zoo: { x: number; z: number; dx: number; dz: number } | null;
      cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } };
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`zoo ${s.name}`, async ({ browser }) => {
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
      for (let r = 0; r < 180; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const it of cutter.cut(i, j).items) if (it.arch.key === 'zoogate') return [it.x, it.z] as const;
      return null;
    });
    expect(at, 'there is a zoo').not.toBeNull();
    await load(`&at=${at![0].toFixed(0)},${at![1].toFixed(0)}&mass=${s.mass}&season=${s.season}`);
    await page.getByRole('button', { name: 'Open up' }).click();

    /** Goes on for so many seconds with the hole held in its place, and takes a picture. */
    const go = async (seconds: number, [a, b]: readonly [number, number], shot: string): Promise<void> => {
      const now = await page.evaluate(
        ([time, clock, a, b]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          for (let t = 0; t <= time; t += 1 / 15) {
            const q = game.world.zoo;
            if (q) Object.assign(game.hole, { x: q.x + q.dx * a - q.dz * b, z: q.z + q.dz * a + q.dx * b, vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.attention = Math.min(game.attention, 1);
            game.hunger = 90;
            abyss.advance(1 / 15, 1 / 30, false);
            // The camera goes along as if every step were drawn.
            game.lens.follow(game.hole, 1 / 15, innerWidth / innerHeight);
          }
          abyss.advance(0.05);
          const { out, birds } = game.zoo;
          const stats = abyss.stats();
          return `${out.filter((w) => !w.keeper).length} out, ${out.filter((w) => w.keeper).length} keepers, ${birds.length} birds, calls ${stats['calls']}, triangles ${stats['triangles']}`;
        },
        [seconds, s.clock, a, b] as const,
      );
      console.log(s.name, shot, now);
      await page.screenshot({ path: `shots/zoo-${s.name}-${shot}.png` });
    };

    await page.evaluate((clock) => void ((window as never as { abyss: Hook }).abyss.game.time = clock), s.clock);
    await go(1, s.at, 'near');
    if (s.far) {
      await page.evaluate((far) => {
        const { lens } = (window as never as { abyss: Hook }).abyss.game;
        lens.wish *= far / lens.dist;
        lens.jump();
      }, s.far);
      await go(3, s.at, '0');
    }
    if (s.open) {
      expect(
        await page.evaluate(() => {
          const { game } = (window as never as { abyss: Hook }).abyss;
          return game.zoo.release(game.hole);
        }),
      ).toBe(true);
    }
    let from = 0;
    for (const [k, t] of (s.more ?? []).entries()) {
      await go(t - from, s.then ?? s.at, `${k + 1}`);
      from = t;
    }
    await context.close();
    expect(errors).toEqual([]);
  });
}
