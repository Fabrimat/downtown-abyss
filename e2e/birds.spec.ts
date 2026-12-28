/**
 * Birds on the water, taking off, in the air and coming down. Output goes to shots/birds-*.png.
 * Every picture is a sheet: the same bird at several moments, seen by the camera of the game.
 */
import { expect, test } from '@playwright/test';
import { waters } from '../tests/places';
import { t } from './words';

interface Obj {
  arch: { key: string };
  x: number;
  y: number;
  z: number;
  state: number;
}
interface Hook {
  game: {
    time: number;
    hole: { x: number; z: number; r: number };
    update(): void;
    birds: { still: boolean; update(dt: number, env: { x: number; z: number; r: number }): void };
    boats: { list: { active: boolean; obj: Obj }[]; release(b: unknown): void };
    world: { chunks: Map<number, { objs: (Obj | null)[] }>; destroy(o: Obj): void };
  };
  view: { render(g: unknown, dt: number): void };
  advance(s: number, dt?: number, draw?: boolean): void;
}

/** Seconds after something has come too close. */
const MOMENTS = [0, 0.3, 0.7, 1.2, 1.35, 1.5, 1.65, 2.6];
const [W, H] = [390, 844];
const CROP = 260;

for (const [key, kind, name, clock] of [
  ['swan', 'lake', 'swan', 30],
  ['gull', 'coast', 'gull', 30],
  ['swan', 'lake', 'swan-calm', 30],
  ['swan', 'lake', 'swan-night', 135],
] as const) {
  test(`birds ${name}`, async ({ browser }) => {
    const seed = [7, 2, 11].find((s) => waters(s)[kind])!;
    const at = waters(seed)[kind]!;
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, reducedMotion: name === 'swan-calm' ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`./?debug&nosw&fixed=high&seed=${seed}&season=summer&mass=60&at=${at.map((v) => v.toFixed(0)).join(',')}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    const found = await page.evaluate(
      ([key, clock]) => {
        const a = (window as never as { abyss: Hook }).abyss;
        a.advance(1, 1 / 30, false);
        const { game: g } = a;
        g.time = clock;
        g.update = () => {};
        for (const b of g.boats.list) {
          if (!b.active) continue;
          g.world.destroy(b.obj);
          g.boats.release(b);
        }
        let best: Obj | null = null;
        const d = (o: Obj): number => Math.hypot(o.x - g.hole.x, o.z - g.hole.z);
        for (const c of g.world.chunks.values()) for (const o of c.objs) if (o?.arch.key === key && o.y === 0 && (!best || d(o) < d(best))) best = o;
        if (!best) return false;
        // The camera looks at the hole, so that goes to the bird, a little to the side.
        Object.assign(g.hole, { x: best.x - 2.4, z: best.z + 1 });
        (window as never as { bird: Obj }).bird = best;
        document.head.insertAdjacentHTML('beforeend', '<style>body > :not(canvas):not(:has(canvas)), .hud { visibility: hidden !important }</style>');
        return true;
      },
      [key, clock] as const,
    );
    expect(found, `a ${key} near ${at.join(',')}`).toBe(true);
    const cells: string[] = [];
    let now = 0;
    for (const moment of MOMENTS) {
      const steps = Math.round((moment - now) * 60);
      now = moment;
      await page.evaluate((steps) => {
        const { bird, abyss } = window as never as { bird: Obj; abyss: Hook };
        const { game: g, view } = abyss;
        const env = { x: g.hole.x, z: g.hole.z, r: 1.2 };
        for (let k = 0; k < steps; k++) g.birds.update(1 / 60, env);
        const from = { x: g.hole.x, z: g.hole.z };
        Object.assign(g.hole, { x: bird.x - 2.4, z: bird.z + 1 });
        for (let k = 0; k < 40; k++) view.render(g, 0.1);
        Object.assign(g.hole, from);
      }, steps);
      await page.waitForTimeout(150);
      const png = await page.screenshot({ clip: { x: (W - CROP) / 2, y: (H - CROP) / 2, width: CROP, height: CROP } });
      cells.push(`<figure><img src="data:image/png;base64,${png.toString('base64')}" width="390"><figcaption>${moment} s</figcaption></figure>`);
    }
    await context.close();
    const sheet = await browser.newPage({ viewport: { width: 1640, height: 860 } });
    await sheet.setContent(`<style>body{margin:8px;display:grid;grid-template-columns:repeat(4,1fr);font:16px sans-serif}figure{margin:4px}</style>${cells.join('')}`);
    await sheet.screenshot({ path: `shots/birds-${name}.png` });
    await sheet.close();
    expect(errors).toEqual([]);
  });
}
