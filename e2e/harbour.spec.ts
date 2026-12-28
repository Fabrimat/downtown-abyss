/**
 * The harbour, a fishing village and a beach, seen by holes of several sizes. Output goes to
 * shots/harbour-*.png. SCENE=marina,ferry picks some of them, SEED=3 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** In the harbour: metres along the quay, the container piers on the positive side, and out to sea. */
  port?: [a: number, v: number];
  /** Not the first harbour, but the first with a container terminal, or the first landing of a ferry. */
  kind?: 'large' | 'landing';
  /** Or the n-th block of an area, and how far from its shore. */
  area?: ['fishing' | 'beach', number];
  mass: number;
  size?: { width: number; height: number };
  clock?: number;
  /** How long the cranes have been at work. */
  work?: number;
  seconds?: number;
  season?: string;
  map?: number;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'terminal', port: [73, 48], mass: 2500 },
  { name: 'terminal-far', port: [130, 60], mass: 60000 },
  { name: 'terminal-later', port: [73, 48], mass: 2500, work: 20 },
  { name: 'bulk', port: [268, 2], mass: 900 },
  { name: 'bulk-later', port: [268, 2], mass: 900, work: 20 },
  { name: 'office', port: [6, -4], mass: 900 },
  { name: 'ferry', port: [-73, 74], mass: 2500 },
  { name: 'fishing-pier', port: [-203, 50], mass: 900 },
  { name: 'marina', port: [-262, 2], mass: 900 },
  { name: 'breakwater', port: [-130, 150], mass: 6000 },
  { name: 'wide', port: [0, 40], mass: 60000, size: WIDE },
  { name: 'dusk', port: [73, 48], mass: 6000, clock: 76 },
  { name: 'night', port: [-73, 60], mass: 6000, clock: 135 },
  { name: 'village', area: ['fishing', 0], mass: 300 },
  { name: 'village-wide', area: ['fishing', 0], mass: 6000, size: WIDE },
  { name: 'beach', area: ['beach', 0], mass: 150, season: 'summer' },
  { name: 'beach-wide', area: ['beach', 0], mass: 6000, size: WIDE, season: 'summer' },
  { name: 'beach-winter', area: ['beach', 0], mass: 150, season: 'winter' },
  { name: 'map', port: [0, 40], mass: 2500, map: 1 },
  { name: 'pier-gate', port: [73, -8], mass: 2500 },
  { name: 'fish-gate', port: [-212, 2], mass: 2500 },
  { name: 'stores', port: [80, -80], mass: 9000, size: WIDE },
  { name: 'wharf', kind: 'large', port: [200, -14], mass: 6000 },
  { name: 'wharf-stacks', kind: 'large', port: [220, -90], mass: 900 },
  { name: 'wharf-wide', kind: 'large', port: [200, -60], mass: 60000, size: WIDE },
  { name: 'wharf-map', kind: 'large', port: [150, -60], mass: 2500, map: 1 },
  { name: 'wharf-gate', kind: 'large', port: [44, -232], mass: 900 },
  { name: 'wharf-lanes', kind: 'large', port: [30, -140], mass: 6000 },
  { name: 'wharf-yard', kind: 'large', port: [345, -140], mass: 6000 },
  { name: 'landing-street', kind: 'landing', port: [-22, 18], mass: 900 },
  { name: 'landing', kind: 'landing', port: [-31, 46], mass: 2500 },
  { name: 'landing-map', kind: 'landing', port: [-31, 46], mass: 2500, map: 1 },
];

interface Block {
  id: number;
  area: number;
  ring: { ahead: boolean; line: { kind: string; length: number; pts: number[] } }[];
}
interface Quay {
  x: number;
  z: number;
  ux: number;
  uz: number;
  vx: number;
  vz: number;
  large: number;
  hand: number;
}
interface Hook {
  game: {
    time: number;
    world: {
      cutter: {
        plan: { macro: { centre(i: number, j: number): [number, number]; quay(x: number, z: number): Quay | null; jetty(x: number, z: number): Quay | null }; face(i: number, j: number): { area: Map<number, string>; net: { blocks: Block[] } } };
      };
    };
  };
  view: { reducedMotion: boolean; clock: number };
  chart: { stats: { pending: boolean } };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** Where a scene is, asked from the plan itself. */
const find = (page: Page, s: Scene): Promise<[number, number]> =>
  page.evaluate(({ port, area, kind: which }) => {
    const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
    const { macro } = cutter.plan;
    if (port) {
      for (let r = 0; r < 8; r++) {
        for (let i = -r; i <= r; i++) {
          for (let j = -r; j <= r; j++) {
            const q = which === 'landing' ? macro.jetty(...macro.centre(i, j)) : macro.quay(...macro.centre(i, j));
            if (!q || (which === 'large' && !q.large)) continue;
            const u = port[0] * q.hand;
            return [q.x + q.ux * u + q.vx * port[1], q.z + q.uz * u + q.vz * port[1]] as [number, number];
          }
        }
      }
    }
    const [kind, n] = area!;
    let k = 0;
    for (let r = 0; r < 6; r++) {
      for (let i = -r; i <= r; i++) {
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const f = cutter.plan.face(i, j);
          for (const b of f.net.blocks) {
            if (f.area.get(b.id) !== kind) continue;
            const side = b.ring.find((q) => q.line.kind === 'shore' && q.line.length > 100);
            if (!side || k++ < n) continue;
            const p = side.line.pts;
            const m = Math.floor(p.length / 4) * 2;
            const [x, z, x2, z2] = [p[m]!, p[m + 1]!, p[m + 2] ?? p[m - 2]!, p[m + 3] ?? p[m - 1]!];
            const d = Math.hypot(x2 - x, z2 - z);
            const o = side.ahead ? 14 : -14;
            return [x - ((z2 - z) / d) * o, z + ((x2 - x) / d) * o] as [number, number];
          }
        }
      }
    }
    throw new Error(`no ${kind}`);
  }, { port: s.port, area: s.area, kind: s.kind });

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`harbour ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size ?? { width: 390, height: 844 }, deviceScaleFactor: s.size ? 1 : 2, hasTouch: !s.size, isMobile: !s.size });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await load(page);
    const at = await find(page, s);
    await load(page, `&at=${at.map((v) => v.toFixed(0)).join(',')}&mass=${s.mass}&season=${s.season ?? 'summer'}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((o) => {
      const a = (window as never as { abyss: Hook }).abyss;
      if (o.clock !== undefined) a.game.time = o.clock;
      a.view.clock = o.work ?? 0;
      for (let t = 0; t < (o.seconds ?? 4); t++) a.advance(1, 1 / 30, false);
      a.advance(0.05);
    }, s);
    if (s.map !== undefined) {
      await page.evaluate(() => document.querySelector<HTMLElement>('.chart')!.click());
      for (let n = 0; n < s.map; n++) await page.getByRole('button', { name: t('map.out') }).click();
      await page.waitForTimeout(500);
      await page.waitForFunction('!window.abyss.chart.stats.pending', undefined, { timeout: 150_000 });
    } else await page.waitForTimeout(900);
    await page.screenshot({ path: `shots/harbour-${s.name}.png` });
    const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
    console.log(s.name, at.map((v) => v.toFixed(0)).join(','), JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], instances: stats['instances'] }));
    await context.close();
    expect(errors).toEqual([]);
  });
}
