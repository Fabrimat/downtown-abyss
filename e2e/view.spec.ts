/**
 * Pictures of a small hole in all the narrow places where something could stand in front of it.
 * They are the worst places that tests/view.test.ts has found with the old camera. TAG=<name>
 * goes into the file names, to compare two versions; SHOT=<name>,<name> takes only some.
 */
import { test } from '@playwright/test';

interface Hooks {
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, number>;
  game: { time: number; hole: { x: number; z: number }; world: { chunks: Map<number, { objs: ({ x: number; z: number; arch: { key: string } } | null)[] }> } };
}

const TALL = { width: 390, height: 844 };
const WIDE = { width: 1920, height: 1080 };

interface Shot {
  name: string;
  at: [number, number];
  seed?: number;
  size: { width: number; height: number };
  zoom: number;
  mass?: number;
  level?: string;
  season?: string;
  /** Time of the day to start with, in seconds. */
  clock?: number;
  /** Puts the hole so many metres east and south of the closest tree. */
  by?: [number, number];
}

const SHOTS: Shot[] = [
  { name: 'tower', at: [25, 19], size: TALL, zoom: 1.15 },
  { name: 'tower-near', at: [36, 21], size: TALL, zoom: 0.9 },
  { name: 'tower-far', at: [25, 19], size: TALL, zoom: 1.6 },
  { name: 'tower-wide', at: [25, 19], size: WIDE, zoom: 1.6 },
  { name: 'tower-low', at: [25, 19], size: TALL, zoom: 1.15, level: 'low' },
  { name: 'slab', at: [-3, -37], size: TALL, zoom: 1.15 },
  { name: 'slab-wide', at: [-3, -37], size: WIDE, zoom: 1.6 },
  { name: 'street', at: [85, 73], size: TALL, zoom: 1.6 },
  { name: 'yard', at: [86, 53], size: TALL, zoom: 1.15 },
  { name: 'yard-wide', at: [94, 54], size: WIDE, zoom: 0.9 },
  { name: 'terminus', at: [423, -537], size: WIDE, zoom: 1.15 },
  { name: 'crane', at: [130, 1022], size: TALL, zoom: 1.15 },
  { name: 'platform', at: [-88, 464], size: TALL, zoom: 1.15 },
  { name: 'church', at: [175, -257], size: TALL, zoom: 1.15 },
  { name: 'rows', seed: 7, at: [-13, 2], size: TALL, zoom: 1.15 },
  { name: 'rows-wide', seed: 7, at: [-30, -4], size: WIDE, zoom: 1.15 },
  { name: 'alley', seed: 11, at: [-3, 99], size: TALL, zoom: 1.15 },
  { name: 'houses', at: [-62, -81], size: TALL, zoom: 1.15 },
  { name: 'corner', at: [-62, -84], size: TALL, zoom: 1.15 },
  { name: 'tree', at: [-62, -81], size: TALL, zoom: 1.15, by: [-2.6, 0.5] },
  { name: 'tree-front', at: [-62, -81], size: TALL, zoom: 1.15, by: [0, -2.2] },
  { name: 'middle', at: [25, 19], size: TALL, zoom: 1.15, mass: 300 },
  { name: 'large', at: [25, 19], size: TALL, zoom: 1.15, mass: 5000 },
  { name: 'large-street', at: [85, 73], size: WIDE, zoom: 1.15, mass: 5000 },
  { name: 'beside', at: [25, 42], size: WIDE, zoom: 1.15, mass: 5000 },
  { name: 'quay', seed: 7, at: [-1127, -469], size: WIDE, zoom: 1.15, mass: 2500 },
  { name: 'bridge', seed: 7, at: [3311, -445], size: WIDE, zoom: 1.15, mass: 300, clock: 110 },
  { name: 'snow', seed: 7, at: [-196, -588], size: WIDE, zoom: 1.15, mass: 500, season: 'winter', level: 'ultra', clock: 30 },
];

const only = process.env['SHOT']?.split(',');
/** LIGHT=1 takes them in the rich light. */
const rich = process.env['LIGHT'] === '1';

for (const s of SHOTS) {
  if (only && !only.includes(s.name)) continue;
  test(`view ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size, deviceScaleFactor: s.size === TALL ? 2 : 1 });
    const page = await context.newPage();
    await page.addInitScript((d) => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, taught: true, settings: { distance: d } })), s.zoom);
    await page.goto(`./?debug&nosw&fixed=${s.level ?? 'high'}&seed=${s.seed ?? 1}&season=${s.season ?? 'summer'}&mass=${s.mass ?? 5}&at=${s.at.join(',')}&light=${rich ? 1 : 0}`);
    await page.waitForFunction(() => 'abyss' in window);
    if (rich) await page.waitForFunction(() => (window as never as { abyss: { view: { lit: boolean } } }).abyss.view.lit, undefined, { timeout: 120_000 });
    await page.getByRole('button', { name: 'Open up' }).click();
    const cost = await page.evaluate(({ by, clock }) => {
      const a = (window as never as { abyss: Hooks }).abyss;
      window.requestAnimationFrame = () => 0;
      if (clock !== undefined) a.game.time = clock;
      if (by) {
        const { hole, world } = a.game;
        const far = (o: { x: number; z: number }): number => Math.hypot(o.x - hole.x, o.z - hole.z);
        const tree = [...world.chunks.values()].flatMap((c) => c.objs).filter((o) => o !== null && o.arch.key === 'tree').sort((p, q) => far(p!) - far(q!))[0]!;
        hole.x = tree.x + by[0];
        hole.z = tree.z + by[1];
      }
      a.advance(clock === undefined ? 1.5 : 4, 1 / 30);
      const { calls, triangles } = a.stats();
      return { calls, triangles };
    }, { by: s.by, clock: s.clock });
    console.log(s.name, JSON.stringify(cost));
    await page.screenshot({ path: `shots/view-${s.name}${process.env['TAG'] ? `-${process.env['TAG']}` : ''}.png` });
    await context.close();
  });
}
