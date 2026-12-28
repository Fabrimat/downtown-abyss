/**
 * The car ferry at its berth and at sea, and its line on the map while it runs and after the ship is gone.
 * Output goes to shots/ferry-*.png. SCENE=berth,map picks some of them, SEED=3 another city.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** Metres from the edge of the berth out to sea, and to the side. */
  at: [out: number, beside: number];
  mass: number;
  /** Seconds after it has landed. */
  after: number;
  /** Then go on until a car that comes or goes is on the ramp. */
  until?: 'aboard' | 'ashore';
  wide?: boolean;
  /** Open the map, so many steps further out. */
  map?: number;
  shut?: boolean;
  legend?: boolean;
}
const SCENES: Scene[] = [
  { name: 'berth', at: [12, 15], mass: 2500, after: 26 },
  { name: 'berth-wide', at: [14, 20], mass: 9000, after: 28, wide: true },
  { name: 'boarding', at: [-4, 9], mass: 700, after: 15, until: 'aboard' },
  { name: 'ashore', at: [-14, 17], mass: 2500, after: -8, wide: true, until: 'ashore' },
  { name: 'coming', at: [30, 24], mass: 2500, after: -12 },
  { name: 'map', at: [30, 24], mass: 2500, after: 12, map: 1 },
  { name: 'map-far', at: [30, 24], mass: 2500, after: 12, map: 3 },
  { name: 'map-shut', at: [30, 24], mass: 2500, after: 12, map: 1, shut: true },
  { name: 'legend', at: [30, 24], mass: 2500, after: 12, map: 1, legend: true },
];

interface Berth {
  id: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
}
interface Route {
  id: number;
  from: Berth;
  to: Berth;
  pts: number[];
}
interface Hook {
  game: {
    time: number;
    hunger: number;
    range: number;
    weather: { year: number };
    setYear(year: number): void;
    hole: { x: number; z: number; r: number };
    world: { plan: { macro: { routes(x: number, z: number): Route[] } } };
    ferries: {
      ships: { route: { id: number }; berth: number | null; ramp: number; obj: unknown; full: boolean; left: number }[];
      boarding: { movers: { walks: boolean; exit: unknown; obj: { x: number; z: number } }[] };
      timetable: { call(r: { id: number; from: number; to: number; pts: number[] }, time: number, dt: number): { berth: number | null } | null; loseShip(id: number): void };
      update(dt: number, env: object, first: boolean): void;
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`ferry ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.wide ? { width: 1280, height: 800 } : { width: 360, height: 740 }, deviceScaleFactor: s.wide ? 1 : 2, hasTouch: !s.wide, isMobile: !s.wide });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    const load = async (more = ''): Promise<void> => {
      await page.goto(`./?debug&nosw&fixed&seed=${SEED}&season=summer${more}`);
      await page.waitForFunction(() => 'abyss' in window);
    };
    await load();
    const way = await page.evaluate(() => {
      const { macro } = (window as never as { abyss: Hook }).abyss.game.world.plan;
      for (let x = 0; x < 6000; x += 800) {
        const [r] = macro.routes(x, 0);
        if (r) return r;
      }
      throw new Error('no ferry');
    });
    const b = way.from;
    // The camera looks from the south, so the ship has to be north of the hole.
    const beside = s.at[1] * (b.dx > 0 ? -1 : 1);
    await load(`&at=${(b.x + b.dx * s.at[0] + b.dz * beside).toFixed(0)},${(b.z + b.dz * s.at[0] - b.dx * beside).toFixed(0)}&mass=${s.mass}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate(
      ({ s, way }) => {
        const a = (window as never as { abyss: Hook }).abyss;
        const { game } = a;
        const crossing = { id: way.id, from: way.from.id, to: way.to.id, pts: way.pts };
        const lies = (time: number): boolean => game.ferries.timetable.call(crossing, time, 0)!.berth === way.from.id;
        // The first landing by day.
        let time = 200;
        do {
          while (lies(time)) time++;
          while (!lies(time)) time++;
        } while (time % 180 > 45 || time % 180 < 5);
        const { year } = game.weather;
        game.time = time + s.after;
        game.setYear(year);
        // As before a run begins: then it may be in the picture at once, only not right beside the hole, and however far out it still is.
        game.ferries.update(0, { x: game.hole.x - way.from.dx * 60, z: game.hole.z - way.from.dz * 60, r: game.hole.r, time: game.time, range: Infinity }, true);
        if (s.shut) game.ferries.timetable.loseShip(way.id);
        a.advance(1, 1 / 30, false);
        const { from } = way;
        const there = (): boolean => game.ferries.boarding.movers.some((m) => !m.walks && !!m.exit === (s.until === 'ashore') && Math.hypot(m.obj.x - from.x, m.obj.z - from.z) < 5);
        for (let k = 0; s.until && !there(); k++) {
          // It may have to wait for another ship before it lands.
          if (k > 900) throw new Error(`nobody on the ramp: ${JSON.stringify(game.ferries.ships.map((q) => [q.route.id === way.id, q.berth, q.ramp, !!q.obj, q.full, Math.round(q.left)]))} at ${game.time.toFixed(0)}`);
          // So late in a run nobody lasts long without a bite.
          game.hunger = 100;
          a.advance(1 / 6, 1 / 30, false);
        }
        a.advance(0.05);
      },
      { s, way },
    );
    if (s.map !== undefined) {
      await page.evaluate(() => document.querySelector<HTMLElement>('.chart')!.click());
      for (let n = 0; n < s.map; n++) await page.getByRole('button', { name: t('map.out') }).click();
      await page.waitForTimeout(500);
      await page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 150_000 });
      if (s.legend) {
        await page.getByRole('button', { name: t('map.legend'), exact: true }).click();
        await page.getByText(t('map.ferry_shut')).scrollIntoViewIfNeeded();
      }
    } else {
      // Notices would cover the ship.
      await page.addStyleTag({ content: 'body > :not(canvas):not(:has(canvas)), .hud, .hud * { visibility: hidden !important }' });
      await page.waitForTimeout(700);
    }
    await page.screenshot({ path: `shots/ferry-${s.name}.png` });
    await context.close();
    expect(errors).toEqual([]);
  });
}
