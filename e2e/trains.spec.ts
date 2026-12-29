/**
 * Large stations, junctions and every kind of train. Output goes to shots/trains-*.png.
 * SCENE=terminal,express picks some of them, SEED=3 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 2);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** What to look at, and how far beside the middle of the line the hole is. */
  at: 'terminal' | 'loop' | 'junction' | 'signal' | 'line' | 'goods';
  off?: number;
  /** This kind of train passes. */
  make?: string;
  mass: number;
  size?: { width: number; height: number };
  clock?: number;
  seconds?: number;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'terminal', at: 'terminal', mass: 2500, seconds: 25 },
  { name: 'terminal-wide', at: 'terminal', mass: 60000, size: WIDE, seconds: 25 },
  { name: 'terminal-night', at: 'terminal', mass: 6000, clock: 135, seconds: 25 },
  { name: 'station', at: 'loop', mass: 2500, seconds: 25 },
  { name: 'station-wide', at: 'loop', mass: 60000, size: WIDE, seconds: 25 },
  { name: 'goods-yard', at: 'goods', make: 'shuttle', mass: 1500 },
  { name: 'goods-yard-wide', at: 'goods', mass: 60000, size: WIDE, seconds: 4 },
  { name: 'goods-yard-near', at: 'goods', off: 10, mass: 150, seconds: 4 },
  { name: 'junction', at: 'junction', mass: 60000, size: WIDE },
  { name: 'signal', at: 'signal', mass: 400, size: WIDE },
  ...['commuter', 'regional', 'express', 'crimson', 'steam', 'goods', 'containers', 'works'].map((make): Scene => ({ name: make, at: 'line', off: 9, make, mass: 400, size: WIDE })),
];

interface Line {
  id: number;
  kind: string;
  open: boolean;
  length: number;
  pts: number[];
  a: { lines: Line[] };
  b: { lines: Line[] };
  layout?: { end: number; goods: boolean; house: number };
}
interface Car {
  x: number;
  z: number;
}
interface Hook {
  game: {
    time: number;
    hole: { x: number; z: number };
    trains: { makes: Record<string, { kind: string; n: [number, number] }>; launch(kind: string, line: Line, dir: number, s: number, n: number, make?: unknown): { cars: Car[] } | null };
    world: { cutter: { plan: { face(i: number, j: number): { net: { lines: Line[] } } } } };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** The nearest place of a sort, asked from the plan itself: x, z and the number of the line. */
const find = (page: Page, at: Scene['at'], off: number): Promise<[number, number, number]> =>
  page.evaluate(({ at: what, off: o }) => {
    const { plan } = (window as never as { abyss: Hook }).abyss.game.world.cutter;
    for (let r = 0; r < 6; r++) {
      for (let i = -r; i <= r; i++) {
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          for (const l of plan.face(i, j).net.lines) {
            if (l.kind !== 'rail') continue;
            const m = Math.floor(l.pts.length / 4) * 2;
            const [x, z, x2, z2] = l.pts.slice(m - (m + 3 < l.pts.length ? 0 : 2)) as [number, number, number, number];
            const d = Math.hypot(x2 - x, z2 - z);
            if (what === 'junction' && l.a.lines.filter((q) => q.kind === 'rail').length > 2) return [l.pts[0]!, l.pts[1]!, l.id] as [number, number, number];
            const p = l.pts;
            const e = p.length;
            // Beside the switches at the end of an open line.
            if (what === 'signal' && l.open && l.length > 60 && l.b.lines.filter((q) => q.kind === 'rail').length > 2) {
              const [ex, ez] = [p[e - 2]! - p[e - 4]!, p[e - 1]! - p[e - 3]!];
              const n = Math.hypot(ex, ez);
              return [p[e - 2]! - (ez / n) * 11 - (ex / n) * 5, p[e - 1]! + (ex / n) * 11 - (ez / n) * 5, l.id] as [number, number, number];
            }
            const fits = what === 'goods' ? !!l.layout?.goods : what === 'terminal' ? !!l.layout?.end && !l.layout.goods : what === 'loop' ? l.layout?.end === 0 : what === 'line' && !l.layout && l.length > 90 && d > 8;
            if (!fits) continue;
            const [px, pz] = [(x + x2) / 2, (z + z2) / 2];
            return [px - ((z2 - z) / d) * o, pz + ((x2 - x) / d) * o, l.id] as [number, number, number];
          }
        }
      }
    }
    throw new Error(`no ${what}`);
  }, { at, off });

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`trains ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size ?? { width: 390, height: 844 }, deviceScaleFactor: s.size ? 1 : 2, hasTouch: !s.size, isMobile: !s.size });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await load(page);
    const [x, z, id] = await find(page, s.at, s.off ?? 0);
    await load(page, `&at=${x.toFixed(0)},${z.toFixed(0)}&mass=${s.mass}&season=summer`);
    await page.getByRole('button', { name: t('title.start') }).click();
    const passed = await page.evaluate(({ o, id: line }) => {
      const a = (window as never as { abyss: Hook }).abyss;
      const { game } = a;
      if (o.clock !== undefined) game.time = o.clock;
      let ok = true;
      if (o.make) {
        const { plan } = game.world.cutter;
        const near: Line[] = [];
        for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) near.push(...plan.face(i, j).net.lines.filter((l) => l.id === line));
        const l = near[0]!;
        const { makes } = game.trains;
        const make = makes[o.make]!;
        const t = game.trains.launch(make.kind, l, 1, 20, make.n[1], make);
        ok = false;
        for (let k = 0; k < 1200 && t && !ok; k++) {
          a.advance(1 / 30, 1 / 30, false);
          const c = t.cars[1];
          ok = !!c && Math.hypot(c.x - game.hole.x, c.z - game.hole.z) < 14;
        }
      } else for (let t = 0; t < (o.seconds ?? 4); t++) a.advance(1, 1 / 30, false);
      a.advance(0.05);
      return ok;
    }, { o: s, id });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `shots/trains-${s.name}.png` });
    const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
    console.log(s.name, x.toFixed(0), z.toFixed(0), JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], instances: stats['instances'] }));
    await context.close();
    expect(errors).toEqual([]);
    expect(passed).toBe(true);
  });
}
