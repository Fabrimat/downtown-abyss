/**
 * The roads between the towns: a state road, a provincial one, where they meet, and the board before a crossing.
 * Output goes to shots/roads-*.png. SCENE=state,meet picks some of them, SEED=3 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** state and provincial: the middle of such a road. meet: where a smaller road gives way. lights: two state roads. board: the sign before a crossing. */
  at: 'state' | 'provincial' | 'meet' | 'lights' | 'board';
  mass: number;
  size?: { width: number; height: number };
  clock?: number;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'state', at: 'state', mass: 900, size: WIDE },
  { name: 'phone', at: 'state', mass: 300 },
  { name: 'provincial', at: 'provincial', mass: 900, size: WIDE },
  { name: 'meet', at: 'meet', mass: 900, size: WIDE },
  { name: 'lights', at: 'lights', mass: 2500, size: WIDE },
  { name: 'board', at: 'board', mass: 60, size: WIDE },
  { name: 'night', at: 'state', mass: 900, size: WIDE, clock: 135 },
  { name: 'far', at: 'meet', mass: 20000, size: WIDE },
];

interface Line {
  length: number;
  pts: number[];
  kind: string;
  profile?: string;
  a: Node;
  b: Node;
}
interface Node {
  x: number;
  z: number;
  lines: Line[];
}
interface Hook {
  game: {
    time: number;
    hunger: number;
    traffic: { cars: { active: boolean; obj: { x: number; z: number } }[] };
    world: {
      cutter: {
        areaAt(x: number, z: number): string | null;
        junction(n: Node): { signal: boolean; arms: { gives: boolean; line: Line }[] };
        plan: { border(i: number, j: number, south: boolean): { lines: Line[] }; face(i: number, j: number): unknown };
      };
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&relaxed&seed=${SEED}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** The nearest such place in open land, outwards from the start. */
const find = (page: Page, at: Scene['at']): Promise<[number, number]> =>
  page.evaluate((what) => {
    const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
    const open = (x: number, z: number): boolean => ['fields', 'forest', 'meadow'].includes(cutter.areaAt(x, z) ?? '');
    for (let r = 0; r < 9; r++) {
      for (let i = -r; i <= r; i++) {
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          for (const south of [false, true]) {
            for (const [di, dj] of south ? [[0, 0], [-1, 0]] : [[0, 0], [0, -1]]) cutter.plan.face(i + di!, j + dj!);
            for (const l of cutter.plan.border(i, j, south).lines) {
              if (l.kind !== 'link' || l.profile !== (what === 'provincial' ? 'provincial' : 'state')) continue;
              const n = Math.floor(l.pts.length / 4) * 2;
              const [x, z] = [l.pts[n]!, l.pts[n + 1]!];
              if (what !== 'lights' && !(open(x + 14, z + 14) && open(x - 14, z - 14))) continue;
              if (what === 'state' || what === 'provincial') {
                if (l.length > 90) return [x, z] as [number, number];
                continue;
              }
              for (const p of [l.a, l.b]) {
                const { arms, signal } = cutter.junction(p);
                const right = what === 'lights' ? signal && arms.every((a) => a.line.profile === 'state') : arms.some((a) => a.gives);
                if (!right) continue;
                if (what !== 'board') return [p.x, p.z] as [number, number];
                // Some metres before the crossing, on the road itself.
                if (l.length < 60) continue;
                const [ex, ez] = p === l.a ? [l.pts[2]!, l.pts[3]!] : [l.pts.at(-4)!, l.pts.at(-3)!];
                const d = Math.hypot(ex - p.x, ez - p.z);
                return [p.x + ((ex - p.x) / d) * 16, p.z + ((ez - p.z) / d) * 16] as [number, number];
              }
            }
          }
        }
      }
    }
    throw new Error(`no ${what}`);
  }, at);

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`roads ${s.name}`, async ({ browser }) => {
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
    await load(page, `&at=${(x + 11).toFixed(0)},${(z + 11).toFixed(0)}&mass=${s.mass}&season=summer`);
    await page.getByRole('button', { name: t('title.start') }).click();
    const seen = await page.evaluate(({ clock, x, z }) => {
      const a = (window as never as { abyss: Hook }).abyss;
      const { game } = a;
      if (clock !== undefined) game.time = clock;
      // Wait until some traffic is close by.
      for (let k = 0; k < 600; k++) {
        a.advance(0.1, 1 / 30, false);
        game.hunger = 90;
        if (k > 60 && game.traffic.cars.filter((c) => c.active && Math.hypot(c.obj.x - x, c.obj.z - z) < 22).length > 1) break;
      }
      a.advance(0.05, 1 / 30, true);
      return game.traffic.cars.filter((c) => c.active).length;
    }, { clock: s.clock, x, z });
    expect(seen, 'there is traffic').toBeGreaterThan(0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `shots/roads-${s.name}.png` });
    expect(errors).toEqual([]);
    await context.close();
  });
}
