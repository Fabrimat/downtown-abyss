/**
 * Contact sheets of every kind of object standing between the camera and the hole, over the
 * opening, or on its back so that its underside is seen. Output goes to shots/. PROPS=lamp,tree limits the kinds, RADII=0.85 the sizes.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';

interface Obj {
  arch: { key: string };
}
interface Hook {
  game: {
    time: number;
    hole: { x: number; z: number; r: number };
    update(): void;
    world: { chunks: Map<number, { objs: (Obj | null)[] }>; strays: Obj[]; spawn(...a: unknown[]): Obj; abandon(o: Obj): void; destroy(o: Obj): void };
  };
  view: { camR: number; stage: { moved(o: Obj): void; pools: { arch: { key: string; w: number; h: number; d: number } }[] }; render(g: unknown, dt: number): void };
}

const RADII = (process.env['RADII'] ?? '0.85,1.6,3,6').split(',').map(Number);
const only = process.env['PROPS']?.split(',');
const W = 390;
const CROP = 230;

for (const [place, light, time] of [
  ['behind', 'day', 30],
  ['behind', 'night', 130],
  ['over', 'day', 30],
  ['below', 'day', 30],
] as const)
  for (const r of RADII) {
    test(`props ${place} ${light} ${r}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: W, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      await page.goto('./?debug&nosw&fixed&seed=7');
      await page.getByRole('button', { name: t('title.start') }).click();
      const keys = await page.evaluate(
        ([time, r]) => {
          const { game: g, view } = (window as never as { abyss: Hook }).abyss;
          g.update = () => {};
          g.time = time;
          g.hole.r = view.camR = r;
          for (const c of g.world.chunks.values()) for (const o of [...c.objs]) if (o) g.world.destroy(o);
          for (const o of [...g.world.strays]) g.world.destroy(o);
          document.head.insertAdjacentHTML('beforeend', '<style>body > :not(canvas):not(:has(canvas)) { visibility: hidden !important }</style>');
          return view.stage.pools.map((p) => p.arch.key);
        },
        [time, r] as const,
      );
      const cells: string[] = [];
      for (const key of keys) {
        if (only && !only.includes(key)) continue;
        await page.evaluate(
          ([key, place]) => {
            const { game: g, view } = (window as never as { abyss: Hook }).abyss;
            for (const o of [...g.world.strays]) g.world.destroy(o);
            const a = view.stage.pools.find((p) => p.arch.key === key)!.arch;
            const { x, z, r } = g.hole;
            const dz = place === 'over' ? r * 0.3 : Math.max(r + a.d / 2 + 0.2, a.d / 2 + a.h * 0.29);
            if (place === 'below') {
              // On its back beside the hole, with the underside to the camera.
              const o = g.world.spawn(a, x + 0.8 * r + a.d * 0.3, z - a.h / 2, 0, 1, 1, 1, 0x7fb06a, 0);
              const [yaw, pitch] = [0.6, (-150 * Math.PI) / 360];
              Object.assign(o, { y: a.d * 0.3 + a.h, qx: Math.cos(yaw) * Math.sin(pitch), qy: Math.sin(yaw) * Math.cos(pitch), qz: -Math.sin(yaw) * Math.sin(pitch), qw: Math.cos(yaw) * Math.cos(pitch) });
              g.world.abandon(o);
              view.stage.moved(o);
            } else g.world.abandon(g.world.spawn(a, x, z + dz, 0, 1, 1, 1, 0x7fb06a, 0));
            view.render(g, 0);
          },
          [key, place] as const,
        );
        await page.waitForTimeout(120);
        const png = await page.screenshot({ clip: { x: (W - CROP) / 2, y: 422 - CROP / 2, width: CROP, height: CROP } });
        cells.push(`<figure><img src="data:image/png;base64,${png.toString('base64')}" width="150"><figcaption>${key}</figcaption></figure>`);
      }
      expect(cells.length).toBeGreaterThan(0);
      const sheet = await context.newPage();
      await sheet.setViewportSize({ width: 1590, height: 400 });
      await sheet.setContent(`<style>body{margin:4px;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:6px}figure{margin:0}</style>${cells.join('')}`);
      await sheet.screenshot({ path: `shots/props-${place}-${light}-${r}.png`, fullPage: true });
      await context.close();
    });
  }
