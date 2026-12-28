/**
 * Pictures of the places with a building of their own, in shots/outlets-*.png: each one seen
 * from the street in front of it, as the player sees it.
 */
import { expect, test } from '@playwright/test';
import { KITCHENS } from '../src/sim/eateries';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { dress } from '../src/sim/seasonal';

interface Hook {
  mode: string;
  game: { time: number };
  advance(seconds: number, dt: number, draw: boolean): void;
}

const SEED = 7;
const PORTRAIT = { width: 412, height: 915 };
const LANDSCAPE = { width: 1280, height: 720 };
const KITCHEN: ReadonlySet<string> = new Set(KITCHENS);

const cities = new Map<number, Item[]>();
function items(seed: number): Item[] {
  const known = cities.get(seed);
  if (known) return known;
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const all: Item[] = [];
  cities.set(seed, all);
  for (let i = -20; i < 20; i++) {
    for (let j = -20; j < 20; j++) {
      const tile = cutter.cut(i, j);
      // What the season puts up is no part of the plan.
      all.push(...tile.items, ...dress(tile, cutter, 'winter').filter((it) => it.arch.key === 'chestnuts'));
    }
  }
  return all;
}

/** In front of the one of its kind that looks at the camera and has the most company. */
function before(seed: number, key: string, company: (k: string) => boolean, back: number): [number, number] {
  const list = items(seed);
  const mine = list.filter((it) => (key === 'kitchen' ? KITCHEN.has(it.arch.key) : it.arch.key === key));
  let best = mine[0]!;
  let score = -Infinity;
  for (const it of mine) {
    const s = list.filter((q) => company(q.arch.key) && Math.hypot(q.x - it.x, q.z - it.z) < 35).length + 40 * Math.cos(it.yaw);
    if (s > score) [best, score] = [it, s];
  }
  const d = best.arch.d / 2 + back;
  return [best.x + Math.sin(best.yaw) * d, best.z + Math.cos(best.yaw) * d];
}

interface Shot {
  name: string;
  key: string;
  company?: (k: string) => boolean;
  back?: number;
  mass?: number;
  size?: typeof PORTRAIT;
  time?: number;
  season?: string;
  /** Another city, if this one has none. */
  seed?: number;
}

const SHOTS: Shot[] = [
  { name: 'supermarket', key: 'supermarket', company: (k) => k === 'trolley', back: 10 },
  { name: 'retail', key: 'mall', company: (k) => KITCHEN.has(k) || k === 'trolley', back: 14, mass: 500, size: LANDSCAPE },
  { name: 'retail-near', key: 'mall', company: (k) => KITCHEN.has(k) || k === 'trolley', back: 9 },
  { name: 'petrol', key: 'fuelroof', company: (k) => k === 'pump', back: 7, size: LANDSCAPE },
  { name: 'cinema', key: 'cinema', back: 7 },
  { name: 'cinema-evening', key: 'cinema', back: 7, time: 103, size: LANDSCAPE },
  { name: 'market', key: 'marketstall', company: (k) => k === 'marketstall', back: 6 },
  { name: 'market-winter', key: 'marketstall', company: (k) => k === 'marketstall', back: 6, season: 'winter', size: LANDSCAPE },
  { name: 'chestnuts', key: 'chestnuts', back: 4, season: 'winter', mass: 20 },
  { name: 'food-evening', key: 'kitchen', company: (k) => KITCHEN.has(k) || k === 'beertable', back: 8, mass: 200, size: LANDSCAPE, time: 103 },
  { name: 'food-street', key: 'kitchen', company: (k) => KITCHEN.has(k) || k === 'beertable', back: 8 },
  { name: 'kiosk', key: 'kiosk', back: 5, mass: 20 },
  { name: 'icekiosk', key: 'icekiosk', back: 5, mass: 20 },
  { name: 'flowerkiosk', key: 'flowerkiosk', back: 5, mass: 20 },
  { name: 'sign-burger', key: 'burgersign', back: 8, time: 103 },
  { name: 'sign-cone', key: 'conesign', back: 8 },
  { name: 'sign-doughnut', key: 'doughnutsign', seed: 3, back: 8, time: 103 },
  { name: 'sign-pizza', key: 'pizzasign', seed: 3, back: 9, time: 103 },
  { name: 'pylon', key: 'pylon', back: 7, time: 103 },
];

for (const s of SHOTS) {
  test(s.name, async ({ page }) => {
    const seed = s.seed ?? SEED;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.setViewportSize(s.size ?? PORTRAIT);
    const [x, z] = before(seed, s.key, s.company ?? (() => false), s.back ?? 8);
    await page.goto(`./?debug&nosw&fixed=high&seed=${seed}&season=${s.season ?? 'summer'}&mass=${s.mass ?? 60}&at=${x.toFixed(1)},${z.toFixed(1)}&lang=en`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.locator('.title .primary').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { abyss: Hook }).abyss.mode)).toBe('play');
    await page.evaluate((time) => {
      const { game, advance } = (window as unknown as { abyss: Hook }).abyss;
      if (time) game.time = time;
      advance(1.2, 1 / 30, true);
    }, s.time ?? 0);
    await page.screenshot({ path: `shots/outlets-${s.name}.png` });
    expect(errors).toEqual([]);
  });
}
