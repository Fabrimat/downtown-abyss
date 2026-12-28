/**
 * Trams on the move: at a stop, in a junction, at the end of the line, and where the wire is down.
 * Output goes to shots/trams-*.png. SCENE=stop,end picks some of them, SEED=3 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 15);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  at: 'stop' | 'end' | 'bend' | 'dark' | 'bitten';
  mass: number;
  size?: { width: number; height: number };
  clock?: number;
  season?: string;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'stop', at: 'stop', mass: 900, size: WIDE },
  { name: 'phone', at: 'stop', mass: 900 },
  { name: 'end', at: 'end', mass: 2500, size: WIDE },
  { name: 'junction', at: 'bend', mass: 2500, size: WIDE },
  { name: 'dark', at: 'dark', mass: 2500, size: WIDE },
  { name: 'bitten', at: 'bitten', mass: 2500, size: WIDE },
  { name: 'night', at: 'stop', mass: 900, size: WIDE, clock: 135 },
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
interface Coach {
  obj: object;
  box: { x: number; z: number };
}
interface Tram {
  active: boolean;
  v: number;
  dwell: number;
  resting: number;
  stranded: number;
  broken: boolean;
  at: number;
  coaches: Coach[];
  path: { node: Node | null; from: number; length: number }[];
}
interface Thing {
  arch: { key: string };
  x: number;
  z: number;
}
interface Hook {
  game: {
    time: number;
    hunger: number;
    hole: { x: number; z: number; r: number };
    trams: { list: Tram[]; uncouple(t: Tram, k: number): void };
    world: {
      chunks: Map<number, { objs: (Thing | null)[] }>;
      destroy(o: object): void;
      cutter: { tramStops(l: Line): { side: number; s: number; last: boolean }[]; junction(n: Node): unknown; plan: { border(i: number, j: number, south: boolean): { lines: Line[] } } };
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&relaxed&seed=${SEED}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** The nearest stop, end or junction of the trams. */
const find = (page: Page, at: Scene['at']): Promise<[number, number]> =>
  page.evaluate((what) => {
    const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
    for (let r = 0; r < 9; r++) {
      for (let i = -r; i <= r; i++) {
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          for (const south of [false, true]) {
            for (const l of cutter.plan.border(i, j, south).lines) {
              if (l.profile !== 'tram') continue;
              for (const n of [l.a, l.b]) cutter.junction(n);
              const n = l.pts.length;
              if (what === 'bend' && l.a.lines.some((q) => q !== l && q.profile === 'tram')) return [l.a.x, l.a.z] as [number, number];
              const h = cutter.tramStops(l).find((q) => q.last === (what === 'end'));
              if (!h || what === 'bend') continue;
              const u = h.s / l.length;
              return [l.pts[0]! + (l.pts[n - 2]! - l.pts[0]!) * u, l.pts[1]! + (l.pts[n - 1]! - l.pts[1]!) * u] as [number, number];
            }
          }
        }
      }
    }
    throw new Error(`no ${what}`);
  }, at);

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`trams ${s.name}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport: s.size ?? { width: 390, height: 844 }, deviceScaleFactor: s.size ? 1 : 2, hasTouch: !s.size, isMobile: !s.size });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await load(page);
    const [x, z] = await find(page, s.at);
    // Beside the road, and further away from the middle of a junction.
    const off = s.at === 'bend' ? 19 : 13;
    await load(page, `&at=${(x + off).toFixed(0)},${(z + off).toFixed(0)}&mass=${s.mass}&season=${s.season ?? 'summer'}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    const seen = await page.evaluate(({ at, clock, x, z }) => {
      const a = (window as never as { abyss: Hook }).abyss;
      const { game } = a;
      if (clock !== undefined) game.time = clock;
      const near = (q: Tram, d: number): boolean => q.active && q.coaches.length > 0 && Math.hypot(q.coaches[0]!.box.x - x, q.coaches[0]!.box.z - z) < d;
      const ready = (q: Tram): boolean => {
        if (at === 'stop') return near(q, 16) && q.dwell > 2.5;
        if (at === 'end') return near(q, 26) && q.dwell > 2;
        if (at === 'bend') return near(q, 16) && q.v > 2 && q.path.some((p) => p.node && q.at > p.from + 9 && q.at < p.from + p.length + 6);
        return near(q, 22) && q.v > 2;
      };
      for (let k = 0; k < 1800; k++) {
        a.advance(0.1, 1 / 30, false);
        game.hunger = 90;
        const q = game.trams.list.find(ready);
        if (!q) continue;
        if (at === 'dark') {
          const { box } = q.coaches[0]!;
          for (const c of game.world.chunks.values()) for (const o of c.objs) if (o?.arch.key === 'trammast' && Math.hypot(o.x - box.x, o.z - box.z) < 34) game.world.destroy(o);
          a.advance(9, 1 / 30, false);
        }
        if (at === 'bitten') {
          const { obj } = q.coaches[1] ?? q.coaches[0]!;
          game.trams.uncouple(q, q.coaches.length > 1 ? 1 : 0);
          game.world.destroy(obj);
          a.advance(1.2, 1 / 30, false);
        }
        a.advance(0.05, 1 / 30, true);
        return k / 10;
      }
      return -1;
    }, { at: s.at, clock: s.clock, x, z });
    expect(seen, 'a tram came by').toBeGreaterThanOrEqual(0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `shots/trams-${s.name}.png` });
    expect(errors).toEqual([]);
    await context.close();
  });
}
