/**
 * The large events, each at the moments that matter, in the plain and in the rich light. Output goes to
 * shots/event-*.png. SCENE=storm,meteor picks some of them, LIGHT=1 only one of the lights, SEED=11 another city.
 */
import { expect, test, type Page } from '@playwright/test';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');
const lights = process.env['LIGHT']?.split(',') ?? ['0', '1'];

type Event = 'storm' | 'meteor' | 'gold';
/** What the picture waits for: seconds since the start, a mark on the ground, a flash, or wet streets under a clear sky. */
type Moment = number | 'mark' | 'flash' | 'wet';

interface Scene {
  name: string;
  event: Event;
  mass: number;
  clock: number;
  size: { width: number; height: number };
  at: Moment[];
}

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const SCENES: Scene[] = [
  { name: 'storm', event: 'storm', mass: 700, clock: 30, size: WIDE, at: [0.2, 'mark', 'flash', 'wet'] },
  { name: 'storm-night', event: 'storm', mass: 700, clock: 135, size: WIDE, at: [0.2, 'mark', 'flash'] },
  { name: 'storm-phone', event: 'storm', mass: 60, clock: 30, size: PHONE, at: ['mark', 'flash'] },
  { name: 'meteor', event: 'meteor', mass: 700, clock: 30, size: WIDE, at: [4, 9, 16] },
  { name: 'gold', event: 'gold', mass: 700, clock: 30, size: WIDE, at: [4, 14] },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    mass: number;
    hole: { x: number; z: number; vx: number; vz: number };
    occasions: { start(e: Event, h: object): boolean; storm: { phase: string; soon: number; since: number; gloom: number } };
  };
  view: { lit: boolean };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

const load = async (page: Page, s: Scene, light: string): Promise<void> => {
  await page.goto(`./?debug&nosw&seed=${SEED}&lang=en&fixed=${s.size === WIDE ? 'ultra' : 'high'}&light=${light}&mass=${s.mass}&season=summer`);
  await page.waitForFunction(() => 'abyss' in window);
  if (light === '1') await page.waitForFunction(() => (window as never as { abyss: Hook }).abyss.view.lit, undefined, { timeout: 120_000 });
};

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`event ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size, deviceScaleFactor: s.size === WIDE ? 1 : 2 });
    const page = await context.newPage();
    await page.addInitScript(() => {
      if (location.protocol.startsWith('http')) localStorage.clear();
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GPU stall')) errors.push(m.text().slice(0, 3000));
    });
    for (const light of lights) {
      await load(page, s, light);
      await page.getByRole('button', { name: 'Open up' }).click();
      // From here on nothing is drawn that was not asked for.
      await page.evaluate(() => void (window.requestAnimationFrame = () => 0));
      let first = true;
      for (const moment of s.at) {
        const there = await page.evaluate(
          ([event, wanted, begin, clock]) => {
            const { abyss } = window as never as { abyss: Hook };
            const { game } = abyss;
            const { x, z } = game.hole;
            const mass = game.mass;
            const step = (): void => {
              abyss.advance(1 / 30, 1 / 30, false);
              Object.assign(game.hole, { x, z, vx: 0, vz: 0 });
              game.mass = mass;
              game.hunger = 80;
              game.attention = 0;
              game.time = clock;
            };
            if (begin) {
              for (let k = 0; k < 90; k++) step();
              if (!game.occasions.start(event, game.hole)) return false;
            }
            const { storm } = game.occasions;
            const come = (n: number): boolean => {
              if (wanted === 'mark') return storm.soon > 0.7;
              if (wanted === 'flash') return storm.since > 0.08 && storm.since < 0.2;
              if (wanted === 'wet') return storm.phase === 'none' && storm.gloom === 0;
              return n >= wanted * 30;
            };
            let n = 0;
            for (; n < 3000 && !come(n); n++) step();
            // Rings on the ground only fade while they are drawn, and by now there are those of many bolts.
            if (wanted === 'wet') for (let k = 0; k < 12; k++) abyss.advance(0.1, 0.1);
            abyss.advance(0.001, 0.001);
            return n < 3000;
          },
          [s.event, moment, first, s.clock] as const,
        );
        first = false;
        expect(there, `${moment} comes`).toBe(true);
        await page.waitForTimeout(200);
        await page.screenshot({ path: `shots/event-${s.name}-${moment}-${light === '1' ? 'rich' : 'plain'}.png` });
      }
      const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
      console.log(s.name, `light ${light}`, JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], programs: stats['programs'] }));
      expect.soft(errors.splice(0)).toEqual([]);
    }
    await context.close();
  });
}
