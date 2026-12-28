/**
 * Streets and railways at fixed places, near and from the usual height. Output goes to
 * shots/detail-*.png, or to another folder of shots/ with INTO=before. The places are found by a
 * rule in the plan of the city, so the same city always gives the same views and two versions of
 * the game can be compared. SCENE=oldtown,crossing picks some of them, SEED=3 another city.
 * PHONE=1 takes them in the size of a phone.
 * LIGHT=1 takes them in the rich light, where there is one, TIME=1 also measures how long a picture takes.
 */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 1);
const INTO = process.env['INTO'] ? `shots/${process.env['INTO']}` : 'shots';
const LEVEL = process.env['LEVEL'] ?? 'high';
const only = process.env['SCENE']?.split(',');

type Place = 'oldtown' | 'avenue' | 'suburbs' | 'industrial' | 'village' | 'mountain' | 'tram' | 'station' | 'terminal' | 'crossing' | 'siding' | 'line' | 'switch' | 'cycle';

interface Scene {
  name: string;
  at: Place;
  /** How far south of the middle of the road or the track the hole is. */
  off: number;
  mass: number;
  clock?: number;
  season?: string;
}

const NEAR = 40;
const USUAL = 900;
const NIGHT = 135;
const SCENES: Scene[] = [
  { name: 'oldtown', at: 'oldtown', off: 4, mass: USUAL },
  { name: 'oldtown-near', at: 'oldtown', off: 3, mass: NEAR },
  { name: 'oldtown-night', at: 'oldtown', off: 4, mass: USUAL, clock: NIGHT },
  { name: 'avenue', at: 'avenue', off: 9, mass: 2500 },
  { name: 'avenue-near', at: 'avenue', off: 9, mass: NEAR },
  { name: 'suburb', at: 'suburbs', off: 4, mass: USUAL },
  { name: 'suburb-near', at: 'suburbs', off: 3, mass: NEAR },
  { name: 'industry', at: 'industrial', off: 4, mass: USUAL },
  { name: 'industry-near', at: 'industrial', off: 3, mass: NEAR },
  { name: 'village', at: 'village', off: 4, mass: USUAL },
  { name: 'village-near', at: 'village', off: 3, mass: NEAR },
  { name: 'mountain', at: 'mountain', off: 4, mass: USUAL },
  { name: 'tram', at: 'tram', off: 6, mass: USUAL },
  { name: 'tram-near', at: 'tram', off: 4, mass: NEAR },
  { name: 'cycle', at: 'cycle', off: 6, mass: USUAL },
  { name: 'cycle-near', at: 'cycle', off: 4, mass: NEAR },
  { name: 'station', at: 'station', off: 9.5, mass: USUAL },
  { name: 'station-near', at: 'station', off: 4.6, mass: NEAR },
  { name: 'station-night', at: 'station', off: 9.5, mass: USUAL, clock: NIGHT },
  { name: 'terminal', at: 'terminal', off: 0, mass: 2500 },
  { name: 'crossing', at: 'crossing', off: 8, mass: USUAL },
  { name: 'crossing-near', at: 'crossing', off: 6, mass: NEAR },
  { name: 'siding', at: 'siding', off: 3, mass: USUAL },
  { name: 'line-near', at: 'line', off: 4, mass: NEAR },
  { name: 'switch', at: 'switch', off: 6, mass: USUAL },
  { name: 'suburb-snow', at: 'suburbs', off: 4, mass: USUAL, season: 'winter' },
];

interface Node {
  x: number;
  z: number;
  lines: Line[];
}
interface Line {
  kind: string;
  pts: number[];
  length: number;
  profile?: string;
  climb?: boolean;
  layout?: { end: number; house: number };
  left: unknown;
  right: unknown;
  a: Node;
  b: Node;
}
interface Plan {
  around(x0: number, z0: number, x1: number, z1: number): unknown[];
  lines(f: unknown): readonly Line[];
  areaOf(b: unknown): string;
  macro: { climb(i: number, j: number): { path: number[] } | null };
}
interface Hook {
  game: { time: number; world: { cutter: { plan: Plan; stop(l: Line): number | null; junction(n: Node): { rail: boolean; signal: boolean; arms: { line: Line }[] } } } };
  view: { renderer: { render(s: unknown, c: unknown): void; getContext(): WebGL2RenderingContext }; scene: unknown; camera: unknown };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed=${LEVEL}&seed=${SEED}${process.env['LIGHT'] ? '&light=1' : ''}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** The nearest place of a sort, asked from the plan itself. */
const find = (page: Page, at: Place, off: number): Promise<[number, number]> =>
  page.evaluate(({ at: what, off: o }) => {
    const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
    const { plan } = cutter;
    /** A place on a line, `o` metres to its southern side. */
    const beside = (p: number[], s: number, by: number, either = false): [number, number] => {
      let left = s;
      for (let k = 2; k < p.length; k += 2) {
        const [x, z, x2, z2] = p.slice(k - 2, k + 2) as [number, number, number, number];
        const d = Math.hypot(x2 - x, z2 - z);
        if (left > d && k < p.length - 2) {
          left -= d;
          continue;
        }
        const [ux, uz] = [(x2 - x) / d, (z2 - z) / d];
        const f = either || ux >= 0 ? 1 : -1;
        return [x + ux * left - uz * by * f, z + uz * left + ux * by * f];
      }
      return [p[0]!, p[1]!];
    };
    const far = (l: Line): number => Math.hypot(l.pts[0]!, l.pts[1]!);
    for (const reach of [700, 1500, 3000, 6000]) {
      const lines = plan.around(-reach, -reach, reach, reach).flatMap((f) => plan.lines(f)).sort((p, q) => far(p) - far(q));
      if (what === 'mountain') {
        const n = Math.ceil(reach / 400);
        for (let i = -n; i <= n; i++) {
          for (let j = -n; j <= n; j++) {
            const c = plan.macro.climb(i, j);
            if (c) return beside(c.path, 90, o);
          }
        }
      }
      for (const l of lines) {
        const mid = l.length / 2;
        if (what === 'avenue') {
          for (const n of [l.a, l.b]) {
            if (l.profile !== 'avenue' && l.profile !== 'bus') continue;
            const j = cutter.junction(n);
            if (j.signal && j.arms.length > 3) return [n.x + o, n.z + o] as [number, number];
          }
        } else if (what === 'tram') {
          if (l.profile === 'tram' && l.length > 60) return beside(l.pts, mid, o);
        } else if (what === 'cycle') {
          if (l.profile === 'road' && l.length > 60) return beside(l.pts, mid, o);
        } else if (l.kind === 'rail') {
          const { layout } = l;
          if (what === 'terminal' && layout?.end) return beside(l.pts, layout.end > 0 ? l.length - 40 : 40, o);
          if (what === 'siding' && layout?.end === 0) return beside(l.pts, mid, -layout.house * (18.7 + o), true);
          if (what === 'station' && !layout) {
            const s = cutter.stop(l);
            if (s !== null) return beside(l.pts, s, o);
          }
          if (what === 'line' && !layout && l.length > 90) return beside(l.pts, mid, o);
          for (const n of [l.a, l.b]) {
            const rails = n.lines.filter((q) => q.kind === 'rail').length;
            if (what === 'crossing' && cutter.junction(n).rail && n.lines.filter((q) => q.kind === 'street' || q.kind === 'link').length === 2 && rails === 2) return [n.x + o, n.z + o] as [number, number];
            if (what === 'switch' && rails === 3) return [n.x, n.z + o] as [number, number];
          }
        } else if (l.kind === (what === 'village' ? 'lane' : 'street') && l.length > 45 && plan.areaOf(l.left) === what && plan.areaOf(l.right) === what) return beside(l.pts, mid, o);
      }
    }
    throw new Error(`no ${what}`);
  }, { at, off });

/** The quickest of several pictures, waited for until the last pixel is there. Without a graphics card the processor draws them. */
const cost = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { view } = (window as never as { abyss: Hook }).abyss;
    const gl = view.renderer.getContext();
    const one = new Uint8Array(4);
    let best = Infinity;
    for (let k = 0; k < 9; k++) {
      const from = performance.now();
      view.renderer.render(view.scene, view.camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
      best = Math.min(best, performance.now() - from);
    }
    return best;
  });

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`detail ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext(process.env['PHONE'] ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GPU stall')) errors.push(m.text());
    });
    await load(page);
    const [x, z] = await find(page, s.at, s.off);
    await load(page, `&at=${x.toFixed(1)},${z.toFixed(1)}&mass=${s.mass}&season=${s.season ?? 'summer'}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((clock) => {
      const a = (window as never as { abyss: Hook }).abyss;
      if (clock !== undefined) a.game.time = clock;
      a.advance(1.5, 1 / 30, false);
      a.advance(0.05);
    }, s.clock);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${INTO}/detail-${s.name}.png` });
    const ms = process.env['TIME'] ? await cost(page) : 0;
    const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
    console.log(s.name, x.toFixed(0), z.toFixed(0), JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], instances: stats['instances'], ms: Number(ms.toFixed(0)) }));
    await context.close();
    expect(errors).toEqual([]);
  });
}
