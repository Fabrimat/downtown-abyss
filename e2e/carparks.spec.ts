/**
 * Pictures of the small car parks, in shots/carparks-*.png: each one as the player sees it from the road in front of
 * it, after the traffic has had some time.
 */
import { expect, test } from '@playwright/test';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { inside } from '../src/sim/plan/shape';
import type { Yard } from '../src/sim/plan/stands';
import { CH } from '../src/sim/terrain';

interface Hook {
  mode: string;
  game: { time: number };
  advance(seconds: number, dt: number, draw: boolean): void;
}

const PORTRAIT = { width: 412, height: 915 };
const LANDSCAPE = { width: 1280, height: 720 };

interface Shot {
  name: string;
  area: string;
  /** Something that has to stand in the same block. */
  with?: string;
  kind?: 'space' | 'coach';
  seed?: number;
  size?: typeof PORTRAIT;
  time?: number;
  mass?: number;
}

/** The place in the road in front of the car park of this kind that is closest to the start. The camera looks north, so those north of their road come first. */
function before({ area, with: what, kind = 'space', seed = 5 }: Shot): [number, number] {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  let best: Yard | null = null;
  let least = Infinity;
  for (const f of plan.around(-1200, -1200, 1200, 1200)) {
    for (const l of plan.lines(f)) {
      for (const d of cutter.drives(l)) {
        const y = cutter.yard(d);
        const block = [l.left, l.right].find((b) => b?.id === d.block);
        if (!y || !block || block.use || plan.areaOf(block) !== area || y.stands[0]!.kind !== kind) continue;
        const far = Math.hypot(y.x, y.z) + 900 * (1 + y.ux);
        if (far >= least) continue;
        const near = (): boolean => {
          for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (cutter.cut(Math.floor(y.x / CH) + i, Math.floor(y.z / CH) + j).items.some((it) => it.arch.key === what && inside(block.pts, it.x, it.z))) return true;
          return false;
        };
        if (what && !near()) continue;
        best = y;
        least = far;
      }
    }
  }
  const y = best!;
  const by = y.hd + 7;
  return [y.x + y.uz * by, y.z - y.ux * by];
}

const SHOTS: Shot[] = [
  { name: 'oldtown-square', area: 'oldtown', with: 'marketstall', size: LANDSCAPE },
  { name: 'oldtown-church', area: 'oldtown', with: 'church' },
  { name: 'oldtown-coach', area: 'oldtown', kind: 'coach', size: LANDSCAPE },
  { name: 'downtown', area: 'downtown', size: LANDSCAPE, seed: 3 },
  { name: 'downtown-night', area: 'downtown', size: LANDSCAPE, seed: 3, time: 118 },
  { name: 'park', area: 'park', size: LANDSCAPE },
  { name: 'beach', area: 'beach', size: LANDSCAPE, seed: 3 },
  { name: 'suburbs', area: 'suburbs' },
  { name: 'village', area: 'village', size: LANDSCAPE },
];

for (const s of SHOTS) {
  test(s.name, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.setViewportSize(s.size ?? PORTRAIT);
    const [x, z] = before(s);
    await page.goto(`./?debug&nosw&fixed=high&seed=${s.seed ?? 5}&season=summer&mass=${s.mass ?? 60}&at=${x.toFixed(1)},${z.toFixed(1)}&lang=en`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.locator('.title .primary').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { abyss: Hook }).abyss.mode)).toBe('play');
    await page.evaluate((time) => {
      const { game, advance } = (window as unknown as { abyss: Hook }).abyss;
      if (time) game.time = time;
      advance(1.2, 1 / 30, true);
    }, s.time ?? 0);
    await page.screenshot({ path: `shots/carparks-${s.name}.png` });
    expect(errors).toEqual([]);
  });
}
