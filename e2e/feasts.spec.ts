/**
 * The events of the year: what is in the sky, and what stands in the parks. Output goes to shots/feast-*.png. SCENE=april-sky,night picks
 * some of them, SEED=11 another city.
 */
import { expect, test } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  date: string;
  season: string;
  mass: number;
  phone?: boolean;
  /** Seconds of the run at which there is a picture. */
  at?: number[];
  /** Or a picture of each of these things. */
  things?: string[];
}

const SCENES: Scene[] = [
  { name: 'april-sky', date: '04-15', season: 'spring', mass: 6, at: [11.5, 14.5] },
  { name: 'april-large', date: '04-15', season: 'spring', mass: 900, at: [13.5] },
  { name: 'april-phone', date: '04-15', season: 'spring', mass: 6, phone: true, at: [13.5] },
  { name: 'april-things', date: '04-15', season: 'spring', mass: 0, things: ['wokdish', 'starpost'] },
  { name: 'july-sky', date: '07-15', season: 'summer', mass: 6, at: [10.5, 13] },
  { name: 'july-large', date: '07-15', season: 'summer', mass: 900, at: [12] },
  { name: 'july-phone', date: '07-15', season: 'summer', mass: 6, phone: true, at: [12] },
  { name: 'july-things', date: '07-15', season: 'summer', mass: 0, things: ['cardrocket', 'stargazer'] },
  { name: 'night', date: '10-31', season: 'autumn', mass: 6, at: [1, 45] },
  { name: 'night-phone', date: '10-31', season: 'autumn', mass: 6, phone: true, at: [50] },
  { name: 'night-things', date: '10-31', season: 'autumn', mass: 0, things: ['moonlantern', 'broomrack'] },
];

interface Thing {
  x: number;
  z: number;
  keepsake: boolean;
  arch: { key: string };
}
interface Hook {
  game: {
    time: number;
    choice: unknown;
    attention: number;
    hunger: number;
    hole: { x: number; z: number; vx: number; vz: number };
    world: { chunks: Map<number, { objs: (Thing | null)[] }> };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`event ${s.name}`, async ({ browser }) => {
    test.setTimeout(400_000);
    const context = await browser.newContext({ viewport: s.phone ? { width: 390, height: 844 } : { width: 1100, height: 700 }, deviceScaleFactor: s.phone ? 2 : 1 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=en&mass=${s.mass}&season=${s.season}&date=${s.date}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: 'Open up' }).click();
    /** Goes on to this second of the run, with the hole held in its place. */
    const until = (time: number): Promise<void> =>
      page.evaluate(([end, sky]) => {
        const { abyss } = window as never as { abyss: Hook };
        const { game } = abyss;
        const { x, z } = game.hole;
        for (let k = 0; game.time < end; k++) {
          if (k > 3000) throw new Error(`time stands still at ${game.time}`);
          game.choice = null;
          Object.assign(game.hole, { x, z, vx: 0, vz: 0 });
          game.attention = 0;
          game.hunger = 90;
          // Drawing takes most of the time. The smoke needs every picture of the last seconds, and whatever flies by has to be seen when it sets out.
          abyss.advance(1 / 15, 1 / 30, sky !== 'night' && game.time > 7 && ((sky === 'july' && game.time > end - 1.6) || k % 8 === 0));
        }
        abyss.advance(0.01);
      }, [time, s.name.split('-')[0]!] as const);
    for (const t of s.at ?? []) {
      await until(t);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `shots/feast-${s.name}-${t}.png` });
    }
    for (const key of s.things ?? []) {
      const found = await page.evaluate((k) => {
        const { abyss } = window as never as { abyss: Hook };
        const { game } = abyss;
        for (let n = 0; n < 12; n++) {
          for (const c of game.world.chunks.values()) {
            for (const o of c.objs) {
              if (!o?.keepsake || o.arch.key !== k) continue;
              // In front of it, so that it stands in the middle of the picture.
              Object.assign(game.hole, { x: o.x + 1.5, z: o.z + 3, vx: 0, vz: 0 });
              for (let j = 0; j < 30; j++) {
                game.hunger = 90;
                game.attention = 0;
                abyss.advance(1 / 15, 1 / 30, j % 10 === 9);
              }
              return true;
            }
          }
          game.hole.x += 60;
          abyss.advance(0.5, 1 / 30, false);
        }
        return false;
      }, key);
      expect(found, key).toBe(true);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `shots/feast-${key}.png` });
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}
