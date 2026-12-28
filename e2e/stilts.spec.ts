/**
 * Houses on stilts with the hole beside them: too small for them, large enough, and on its way. Output goes to
 * shots/stilts-*.png. SCENE=rim picks some of them, SEED=3 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS } from '../src/sim/rules';
import { CH } from '../src/sim/terrain';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');
const VIEW = { width: 1000, height: 800 };

interface Scene {
  name: string;
  /** Radius of the hole, in the size that the house needs, and how far its middle is from the house, in radii. */
  r: number;
  off: number;
  seconds: number;
}
const SCENES: Scene[] = [
  { name: 'rim', r: 0.95, off: 1.05, seconds: 3 },
  { name: 'falls', r: 1.15, off: 0.6, seconds: 0.6 },
];

interface Block {
  id: number;
  ring: { line: { kind: string; pts: number[] } }[];
}
interface Thing {
  arch: { key: string; need: number };
  x: number;
  z: number;
}
interface Hook {
  game: {
    hole: { x: number; z: number; r: number };
    world: { cutter: { cut(cx: number, cz: number): { items: Thing[] }; plan: { face(i: number, j: number): { area: Map<number, string>; net: { blocks: Block[] } } } } };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** The first house on stilts, and what it needs. */
const find = (page: Page): Promise<{ x: number; z: number; need: number }> =>
  page.evaluate((size) => {
    const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
    for (let r = 0; r < 4; r++) {
      for (let i = -r; i <= r; i++) {
        for (let j = -r; j <= r; j++) {
          const f = cutter.plan.face(i, j);
          for (const b of f.net.blocks) {
            if (f.area.get(b.id) !== 'fishing') continue;
            for (const { line } of b.ring) {
              if (line.kind !== 'shore') continue;
              for (let k = 0; k < line.pts.length; k += 2) {
                const o = cutter.cut(Math.floor(line.pts[k]! / size), Math.floor(line.pts[k + 1]! / size)).items.find((q) => q.arch.key === 'stilthouse');
                if (o) return { x: o.x, z: o.z, need: o.arch.need };
              }
            }
          }
        }
      }
    }
    throw new Error('no house on stilts');
  }, CH);

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`house on stilts: ${s.name}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport: VIEW });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await load(page);
    const { x, z, need } = await find(page);
    const r = need * s.r;
    const mass = GROWTH_BASE * ((r / START_RADIUS) ** (1 / GROWTH_POWER) - 1);
    await load(page, `&at=${x.toFixed(1)},${(z + r * s.off).toFixed(1)}&mass=${mass.toFixed(0)}&season=winter`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((o) => (window as never as { abyss: Hook }).abyss.advance(o.seconds, 1 / 60, false), s);
    await page.evaluate(() => (window as never as { abyss: Hook }).abyss.advance(0.02));
    await page.waitForTimeout(600);
    await page.screenshot({ path: `shots/stilts-${s.name}.png` });
    console.log(s.name, await page.evaluate(() => JSON.stringify((window as never as { abyss: Hook }).abyss.game.hole)), x.toFixed(1), z.toFixed(1), need);
    await context.close();
    expect(errors).toEqual([]);
  });
}
