/**
 * Tram tracks, cycle paths and bus lanes. Output goes to shots/streets-*.png.
 * SCENE=stop,end picks some of them, SEED=3 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 1);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** What to look at. */
  at: 'junction' | 'stop' | 'end' | 'tram' | 'cycle' | 'bus' | 'road';
  mass: number;
  size?: { width: number; height: number };
  clock?: number;
  season?: string;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'junction', at: 'junction', mass: 60000, size: WIDE },
  { name: 'stop', at: 'stop', mass: 2500, size: WIDE },
  { name: 'end', at: 'end', mass: 6000, size: WIDE },
  { name: 'tram', at: 'tram', mass: 400 },
  { name: 'cycle', at: 'cycle', mass: 2500, size: WIDE },
  { name: 'bus', at: 'bus', mass: 2500, size: WIDE },
  { name: 'road', at: 'road', mass: 2500, size: WIDE },
  { name: 'night', at: 'stop', mass: 2500, size: WIDE, clock: 135 },
  { name: 'snow', at: 'junction', mass: 60000, size: WIDE, season: 'winter' },
];

interface Node {
  x: number;
  z: number;
  lines: Line[];
}
interface Line {
  length: number;
  pts: number[];
  profile?: string;
  a: Node;
  b: Node;
}
interface Hook {
  game: {
    time: number;
    world: { cutter: { tramStops(l: Line): { side: number; s: number; last: boolean }[]; junction(n: Node): unknown; plan: { border(i: number, j: number, south: boolean): { lines: Line[] } } } };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** The nearest place of a sort, asked from the plan itself. */
const find = (page: Page, at: Scene['at']): Promise<[number, number]> =>
  page.evaluate((what) => {
    const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
    const along = (l: Line, s: number): [number, number] => {
      let left = s;
      for (let k = 2; k < l.pts.length; k += 2) {
        const [x, z, x2, z2] = l.pts.slice(k - 2, k + 2) as [number, number, number, number];
        const d = Math.hypot(x2 - x, z2 - z);
        if (left <= d) return [x + ((x2 - x) * left) / d, z + ((z2 - z) * left) / d];
        left -= d;
      }
      return [l.pts[0]!, l.pts[1]!];
    };
    for (let r = 0; r < 9; r++) {
      for (let i = -r; i <= r; i++) {
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          for (const south of [false, true]) {
            const { lines } = cutter.plan.border(i, j, south);
            for (const l of lines) {
              if (l.profile !== (['junction', 'stop', 'end', 'tram'].includes(what) ? 'tram' : what)) continue;
              for (const n of [l.a, l.b]) cutter.junction(n);
              if (what === 'junction') {
                for (const n of [l.a, l.b]) if (n.lines.filter((q) => q.profile === 'tram').length > 2) return [n.x, n.z] as [number, number];
              } else if (what === 'stop' || what === 'end') {
                const h = cutter.tramStops(l).find((q) => q.last === (what === 'end'));
                if (h) return along(l, h.s);
              } else if (l.length > 60) return along(l, l.length / 2);
            }
          }
        }
      }
    }
    throw new Error(`no ${what}`);
  }, at);

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`streets ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size ?? { width: 390, height: 844 }, deviceScaleFactor: s.size ? 1 : 2, hasTouch: !s.size, isMobile: !s.size });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await load(page);
    const [x, z] = await find(page, s.at);
    await load(page, `&at=${x.toFixed(0)},${(z + 6).toFixed(0)}&mass=${s.mass}&season=${s.season ?? 'summer'}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((clock) => {
      const a = (window as never as { abyss: Hook }).abyss;
      if (clock !== undefined) a.game.time = clock;
      a.advance(2, 1 / 30, false);
      a.advance(0.05);
    }, s.clock);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `shots/streets-${s.name}.png` });
    const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
    console.log(s.name, x.toFixed(0), z.toFixed(0), JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], instances: stats['instances'] }));
    await context.close();
    expect(errors).toEqual([]);
  });
}
