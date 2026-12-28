/**
 * Pictures of the streets with their businesses, in shots/shops-*.png: a street of the centre, one
 * of the old town, a village and a corner in the suburbs, by day, at night and in the snow.
 */
import { expect, test } from '@playwright/test';
import { Cutter } from '../src/sim/plan/chunk';
import type { Area } from '../src/sim/plan/face';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { CH } from '../src/sim/terrain';

interface Hook {
  mode: string;
  game: { time: number };
  advance(seconds: number, dt: number, draw: boolean): void;
}

const SEED = 7;
const PORTRAIT = { width: 412, height: 915 };
const LANDSCAPE = { width: 1280, height: 720 };

/** The place in front of the most businesses that look at the camera, in areas of one kind, or in low buildings of the kind `low`. */
function busiest(area: Area, low?: string): [number, number] {
  const plan = new Plan(SEED);
  const cutter = new Cutter(plan, new Land(plan));
  const fronts: [number, number, number][] = [];
  for (let i = -30; i < 30; i++) {
    for (let j = -30; j < 30; j++) {
      for (const it of cutter.cut(i, j).items) if (it.fronts && Math.cos(it.yaw) > 0.8 && cutter.areaAt(it.x, it.z) === area && (!low || (it.arch.key === low && it.sy < 0.8))) fronts.push([it.x + Math.sin(it.yaw) * 9, it.z + Math.cos(it.yaw) * 9, it.fronts.length]);
    }
  }
  let best: [number, number] = [CH / 2, CH / 2];
  let most = 0;
  for (const [x, z] of fronts) {
    const n = fronts.reduce((sum, [a, b, k]) => (Math.abs(a - x) < 22 && Math.abs(b - z) < 8 ? sum + k : sum), 0);
    if (n > most) [best, most] = [[x, z], n];
  }
  return best;
}

interface Shot {
  name: string;
  area: Area;
  mass: number;
  size?: typeof PORTRAIT;
  night?: boolean;
  season?: string;
  lang?: string;
  low?: string;
}

const SHOTS: Shot[] = [
  { name: 'oldtown', area: 'oldtown', mass: 30 },
  { name: 'oldtown-wide', area: 'oldtown', mass: 700, size: LANDSCAPE, lang: 'it' },
  { name: 'oldtown-night', area: 'oldtown', mass: 200, size: LANDSCAPE, night: true },
  { name: 'oldtown-snow', area: 'oldtown', mass: 200, season: 'winter' },
  { name: 'downtown', area: 'downtown', mass: 200, size: LANDSCAPE },
  { name: 'downtown-night', area: 'downtown', mass: 900, night: true },
  { name: 'balconies', area: 'downtown', mass: 200, low: 'slab' },
  { name: 'village', area: 'village', mass: 200, size: LANDSCAPE },
  { name: 'suburbs', area: 'suburbs', mass: 200 },
];

for (const s of SHOTS) {
  test(s.name, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.setViewportSize(s.size ?? PORTRAIT);
    const [x, z] = busiest(s.area, s.low);
    await page.goto(`./?debug&nosw&fixed=high&seed=${SEED}&season=${s.season ?? 'summer'}&mass=${s.mass}&at=${x.toFixed(1)},${z.toFixed(1)}&lang=${s.lang ?? 'en'}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.locator('.title .primary').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { abyss: Hook }).abyss.mode)).toBe('play');
    await page.evaluate((night) => {
      const { game, advance } = (window as unknown as { abyss: Hook }).abyss;
      if (night) game.time = 135;
      advance(2, 1 / 30, true);
    }, s.night ?? false);
    await page.screenshot({ path: `shots/shops-${s.name}.png` });
    expect(errors).toEqual([]);
  });
}
