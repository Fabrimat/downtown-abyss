/**
 * Pictures of the people in the real game: a street, a park, a camp at night, a farm, a slope, and
 * a crowd that runs from the hole. Output goes to shots/folk-*.png. FOLK picks some of the scenes.
 * COST=<file> measures frames of ordinary play instead.
 */
import { appendFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { t } from './words';
import { Act } from '../src/sim/folk';
import { CH } from '../src/sim/terrain';
import { places } from './places';

interface Obj {
  x: number;
  z: number;
  arch: { cat: string; key: string };
}
interface Hook {
  game: {
    hole: Obj & { r: number };
    mass: number;
    time: number;
    hunger: number;
    attention: number;
    choice: unknown;
    world: { cutter: { cut(cx: number, cz: number): { items: { x: number; z: number; folk?: { act: Act } }[] } } };
  };
  view: {
    stage: { pools: { arch: { cat: string }; objs: Obj[] }[] };
    renderer: { getContext(): WebGL2RenderingContext; info: { render: { triangles: number; calls: number } } };
    render(g: unknown, dt: number): void;
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

interface Scene {
  name: string;
  at: string;
  mass?: number;
  clock?: number;
  /** Seconds before the first picture, pictures, and seconds between them. */
  wait?: number;
  frames?: number;
  every?: number;
  /** Goes for the crowd instead of watching it from a distance. */
  hunt?: boolean;
  /** Metres to the south of them. */
  south?: number;
  /** Only looks for these. */
  key?: string;
  /** Goes to the closest one of the plan who is busy with this. */
  act?: Act;
}

const SCENES: Scene[] = [
  { name: 'street', at: 'oldtown' },
  { name: 'office', at: 'downtown' },
  { name: 'park', at: 'park' },
  { name: 'camp', at: 'by-campfire', clock: 128, south: 0 },
  { name: 'farm', at: 'fields', act: Act.Hoe, south: 12 },
  { name: 'slope', at: 'flank', key: 'person' },
  { name: 'shore', at: 'shore-edge', act: Act.Fish },
  { name: 'night', at: 'oldtown', clock: 128 },
  { name: 'flight', at: 'oldtown', mass: 14, hunt: true, frames: 8, every: 0.35, wait: 6 },
  { name: 'large', at: 'downtown', mass: 300, hunt: true, frames: 2, every: 1, wait: 6 },
];

const only = process.env['FOLK']?.split(',');
const cost = process.env['COST'];

for (const s of SCENES) {
  if (cost || (only && !only.includes(s.name))) continue;
  test(`people: ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 560, height: 760 }, deviceScaleFactor: 1.6 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(`./?debug&nosw&fixed&seed=7&mass=${s.mass ?? 0}`);
    const at = (await places(page, [s.at]))[s.at]!;
    await page.getByRole('combobox', { name: t('mode.label') }).selectOption('sated');
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.addStyleTag({ content: '.screen, .hud { display: none !important }' });
    await page.evaluate(
      ([o, x0, z0, size]) => {
        let [x, z] = [x0, z0];
        const a = (window as never as { abyss: Hook }).abyss;
        const g = a.game;
        const still = g.mass;
        const step = (draw: boolean): void => {
          g.mass = still;
          g.hunger = 100;
          g.choice = null;
          g.attention = 0;
          a.advance(1 / 30, 1 / 30, draw);
        };
        (window as never as { pace: typeof step }).pace = step;
        if (o.clock) g.time = o.clock;
        search: for (let r = 0; o.act && r < 25; r++) {
          for (let i = -r; i <= r; i++) {
            for (let j = -r; j <= r; j++) {
              if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
              const p = g.world.cutter.cut(Math.floor(x / size) + i, Math.floor(z / size) + j).items.find((it) => it.folk?.act === o.act);
              if (!p) continue;
              [x, z] = [p.x, p.z];
              break search;
            }
          }
        }
        g.hole.x = x;
        g.hole.z = z + (o.act ? (o.south ?? 8) : 8);
        for (let k = 0; k < 30 * (o.wait ?? 10); k++) step(false);
        if (o.act) return;
        if (o.south !== undefined) return void (g.hole.z = z + o.south);
        // Where most of them are together.
        const all: Obj[] = [];
        for (const p of a.view.stage.pools) if (p.arch.cat === 'people') all.push(...p.objs);
        const near = all.filter((q) => Math.hypot(q.x - x, q.z - z) < 90 && (!o.key || q.arch.key === o.key));
        let best = near[0] ?? { x, z };
        let most = 0;
        for (const p of near) {
          const n = near.filter((q) => Math.abs(q.x - p.x) < 7 && Math.abs(q.z - p.z) < 10).length;
          if (n > most) [most, best] = [n, p];
        }
        g.hole.x = best.x + (o.hunt ? 0 : 1);
        g.hole.z = best.z + (o.hunt ? 1.5 : 8.5);
      },
      [s, at[0], at[1], CH] as const,
    );
    for (let k = 0; k < (s.frames ?? 1); k++) {
      await page.evaluate((n) => {
        const { pace } = window as never as { pace(draw: boolean): void };
        for (let i = 0; i < n; i++) pace(i > n - 12);
      }, Math.round((k ? (s.every ?? 0.4) : s.hunt ? 0.2 : 1.6) * 30));
      await page.screenshot({ path: `shots/folk-${s.name}${s.frames ? `-${k}` : ''}.png` });
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('people: cost of ordinary play', async ({ browser }) => {
  test.skip(!cost, 'only when asked');
  test.setTimeout(900_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  for (const [size, mass] of [['small', 0], ['medium', 300], ['large', 20000]] as const) {
    for (const level of ['low', 'high']) {
      await page.goto(`./?debug&nosw&fixed=${level}&seed=7&mass=${mass}`);
      await page.getByRole('combobox', { name: t('mode.label') }).selectOption('sated');
      await page.getByRole('button', { name: t('title.start') }).click();
      const out = await page.evaluate(() => {
        const a = (window as never as { abyss: Hook }).abyss;
        const g = a.game;
        const still = g.mass;
        const gl = a.view.renderer.getContext();
        const pixel = new Uint8Array(4);
        const step = (): void => {
          g.mass = still;
          g.hunger = 100;
          g.choice = null;
          g.attention = 0;
          a.advance(1 / 60, 1 / 60, false);
        };
        for (let k = 0; k < 60 * 15; k++) step();
        const all: number[] = [];
        const work: number[] = [];
        for (let k = -5; k < 41; k++) {
          step();
          const t0 = performance.now();
          a.view.render(g, 1 / 60);
          const t1 = performance.now();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          if (k < 0) continue;
          all.push(performance.now() - t0);
          work.push(t1 - t0);
        }
        const mid = (l: number[]): number => +[...l].sort((p, q) => p - q)[l.length >> 1]!.toFixed(2);
        let folk = 0;
        for (const p of a.view.stage.pools) if (p.arch.cat === 'people') folk += p.objs.length;
        const { triangles, calls } = a.view.renderer.info.render;
        return { r: +g.hole.r.toFixed(2), folk, frame: mid(all), submit: mid(work), triangles, calls };
      });
      appendFileSync(cost!, `${size} ${level} ${JSON.stringify(out)}\n`);
    }
  }
  await context.close();
});
