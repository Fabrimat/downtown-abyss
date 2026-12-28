/**
 * A shopping centre: the car park, the hall below the glass, the alarm, the sale and the fall of the rest. Output goes to
 * shots/mall-*.png. SCENE=hall,rain picks some of them, SEED=11 another city.
 */
import { expect, test } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 1);
const only = process.env['SCENE']?.split(',');

type Piece = 'post' | 'board' | 'fall';

interface Scene {
  name: string;
  mass: number;
  clock: number;
  season: string;
  size: { width: number; height: number };
  /** Where the hole is: metres along the road and into the place. */
  by: [number, number];
  /** What gives way after the first picture, and the seconds after that at which there are more. */
  then?: Piece;
  at?: number[];
  /** Metres between the camera and the hole, for a picture of the place as a whole. Otherwise as in the game. */
  far?: number;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'whole', mass: 2000, clock: 30, season: 'summer', size: WIDE, by: [0, 30], far: 150 },
  { name: 'way', mass: 300, clock: 30, season: 'spring', size: WIDE, by: [0, 6], far: 60 },
  { name: 'yard', mass: 300, clock: 30, season: 'autumn', size: WIDE, by: [38, 58], far: 60 },
  { name: 'hall', mass: 120, clock: 30, season: 'summer', size: WIDE, by: [0, 49] },
  { name: 'rain', mass: 120, clock: 30, season: 'summer', size: WIDE, by: [-12, 50], then: 'post', at: [0.5, 5, 14] },
  { name: 'sale', mass: 120, clock: 30, season: 'summer', size: WIDE, by: [4, 50], then: 'board', at: [0.5, 3] },
  { name: 'fall', mass: 900, clock: 30, season: 'summer', size: WIDE, by: [0, 28], far: 90, then: 'fall', at: [2, 4.4, 5, 7] },
  { name: 'night', mass: 600, clock: 135, season: 'winter', size: WIDE, by: [0, 30], far: 100 },
  { name: 'phone', mass: 120, clock: 30, season: 'summer', size: { width: 320, height: 568 }, by: [-12, 50], then: 'post', at: [5] },
  { name: 'bargain', mass: 120, clock: 30, season: 'summer', size: { width: 320, height: 568 }, by: [4, 50], then: 'board', at: [3] },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    lens: { wish: number; dist: number; jump(): void; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number; vx: number; vz: number };
    shopping: { phase: string; spray: number; sale: number; collapse(): boolean };
    world: {
      mall: { x: number; z: number; dx: number; dz: number } | null;
      chunks: Map<number, { objs: ({ arch: { key: string }; x: number; z: number } | null)[] }>;
      cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } };
      destroy(o: object): void;
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`mall ${s.name}`, async ({ browser }) => {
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
      for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const it of cutter.cut(i, j).items) if (it.arch.key === 'mallgate') return [it.x, it.z] as const;
      return null;
    });
    expect(at, 'there is a shopping centre').not.toBeNull();
    // Not right there: the hole would begin its meal before the picture.
    await load(`&at=${(at![0] + 100).toFixed(0)},${at![1].toFixed(0)}&mass=${s.mass}&season=${s.season}`);
    await page.getByRole('button', { name: 'Open up' }).click();

    /** Goes on for so many seconds, with the hole held in its place, and takes a picture. */
    const go = async (seconds: number, shot: string): Promise<void> => {
      const now = await page.evaluate(
        ([time, clock, [a, b]]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          for (let t = 0; t <= time; t += 1 / 15) {
            const q = game.world.mall;
            if (q) Object.assign(game.hole, { x: q.x + q.dx * a - q.dz * b, z: q.z + q.dz * a + q.dx * b, vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.attention = Math.min(game.attention, 1);
            game.hunger = 90;
            abyss.advance(1 / 15, 1 / 30, false);
            // The camera goes along as if every step were drawn.
            game.lens.follow(game.hole, 1 / 15, innerWidth / innerHeight);
          }
          // The water needs a few pictures in a row before there is as much of it as in the game.
          for (let k = 0; k < (game.shopping.spray > 0 ? 24 : 1); k++) abyss.advance(0.04);
          const { phase, spray, sale } = game.shopping;
          return `${phase} water ${spray.toFixed(1)} sale ${sale.toFixed(1)} calls ${abyss.stats()['calls']}`;
        },
        [seconds, s.clock, s.by] as const,
      );
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/mall-${s.name}-${shot}.png` });
      console.log(s.name, shot, now);
    };
    await page.evaluate((clock) => void ((window as never as { abyss: Hook }).abyss.game.time = clock), s.clock);
    if (s.far) {
      await go(0.5, 'near');
      await page.evaluate((far) => {
        const { lens } = (window as never as { abyss: Hook }).abyss.game;
        lens.wish *= far / lens.dist;
        lens.jump();
      }, s.far);
    }
    await go(1, '0');
    if (s.then) {
      const done = await page.evaluate((then) => {
        const { game } = (window as never as { abyss: Hook }).abyss;
        if (then === 'fall') return game.shopping.collapse();
        const key = then === 'post' ? 'glasspost' : 'saleboard';
        let best: { x: number; z: number } | null = null;
        const far = (o: { x: number; z: number }): number => Math.hypot(o.x - game.hole.x, o.z - game.hole.z);
        for (const c of game.world.chunks.values()) for (const o of c.objs) if (o?.arch.key === key && (!best || far(o) < far(best))) best = o;
        if (best) game.world.destroy(best);
        return best !== null;
      }, s.then);
      expect(done, `${s.then} is there`).toBe(true);
      let from = 0;
      for (const [k, t] of (s.at ?? []).entries()) {
        await go(t - from, `${k + 1}`);
        from = t;
      }
    }
    await context.close();
    expect(errors).toEqual([]);
  });
}
