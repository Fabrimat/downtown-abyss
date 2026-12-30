/**
 * The stadium with a match on, as a whole and as one plays it, and what it comes to. Output goes to shots/stadium-*.png.
 * SCENE=whole,panic picks some of them, SEED=11 another city, AT=15,51 another place for the hole.
 */
import { expect, test } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 1);
const only = process.env['SCENE']?.split(',');
const place = process.env['AT']?.split(',').map(Number) as [number, number] | undefined;

interface Scene {
  name: string;
  mass: number;
  clock: number;
  season: string;
  size: { width: number; height: number };
  /** Metres along the road and into the site. The pitch is 51 m away from the road. */
  at: [number, number];
  /** Metres between the camera and the hole, for a picture of the place as a whole. Otherwise as in the game. */
  far?: number;
  /** Where the hole goes after the first picture, and the seconds after that at which there are more. */
  then?: [number, number];
  more?: number[];
  /** What the match has come to in the end. */
  end?: string;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'whole', mass: 300, clock: 30, season: 'summer', size: WIDE, at: [0, 46], far: 120 },
  { name: 'night', mass: 300, clock: 135, season: 'autumn', size: WIDE, at: [0, 46], far: 120 },
  { name: 'winter', mass: 300, clock: 30, season: 'winter', size: WIDE, at: [0, 46], far: 120 },
  { name: 'pitch', mass: 60, clock: 30, season: 'summer', size: WIDE, at: [-6, 48], more: [3] },
  { name: 'gate', mass: 60, clock: 30, season: 'spring', size: WIDE, at: [-30, 19] },
  { name: 'park', mass: 900, clock: 30, season: 'summer', size: WIDE, at: [0, 14] },
  { name: 'panic', mass: 12000, clock: 30, season: 'summer', size: WIDE, at: [0, 51], then: [8, 66], more: [1, 4, 9, 22], end: 'empty' },
  { name: 'order', mass: 200, clock: 135, season: 'summer', size: WIDE, at: [-27.7, 51.2], more: [2, 12, 30], end: 'order' },
  { name: 'phone', mass: 300, clock: 30, season: 'summer', size: { width: 320, height: 568 }, at: [0, 50], more: [4] },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    lens: { wish: number; dist: number; jump(): void; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number; vx: number; vz: number };
    match: { phase: string; score: number[]; share: number };
    world: {
      arena: { x: number; z: number; dx: number; dz: number } | null;
      cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } };
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const scene of SCENES) {
  if (only && !only.includes(scene.name)) continue;
  const s = place ? { ...scene, at: place } : scene;
  test(`stadium ${s.name}`, async ({ browser }) => {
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
      for (let r = 0; r < 90; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const it of cutter.cut(i, j).items) if (it.arch.key === 'stadiumgate') return [it.x, it.z] as const;
      return null;
    });
    expect(at, 'there is a stadium').not.toBeNull();
    await load(`&at=${at![0].toFixed(0)},${at![1].toFixed(0)}&mass=${s.mass}&season=${s.season}`);
    await page.getByRole('button', { name: 'Open up' }).click();

    /** Goes on for so many seconds with the hole held in its place, and takes a picture. */
    const go = async (seconds: number, [a, b]: readonly [number, number], shot: string): Promise<void> => {
      const now = await page.evaluate(
        ([time, clock, a, b]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          for (let t = 0; t <= time; t += 1 / 15) {
            const q = game.world.arena;
            if (q) Object.assign(game.hole, { x: q.x + q.dx * a - q.dz * b, z: q.z + q.dz * a + q.dx * b, vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.attention = Math.min(game.attention, 1);
            game.hunger = 90;
            abyss.advance(1 / 15, 1 / 30, false);
            // The camera goes along as if every step were drawn.
            game.lens.follow(game.hole, 1 / 15, innerWidth / innerHeight);
          }
          abyss.advance(0.05);
          return `${game.match.phase} ${game.match.score.join(':')} share ${game.match.share.toFixed(2)} calls ${abyss.stats()['calls']}`;
        },
        [seconds, s.clock, a, b] as const,
      );
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/stadium-${s.name}-${shot}.png` });
      console.log(s.name, shot, now);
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
    let from = 0;
    for (const [k, t] of (s.more ?? []).entries()) {
      await go(t - from, s.then ?? s.at, `${k + 1}`);
      from = t;
    }
    if (s.end) expect(await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.match.phase)).toBe(s.end);
    await context.close();
    expect(errors).toEqual([]);
  });
}
