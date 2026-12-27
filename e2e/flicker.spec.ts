/**
 * Moves the camera by a hair past single buildings and counts the pixels that jump there and back again: faces
 * that fight for the same place. With a depth buffer as coarse as on the simplest phones, too.
 * MODELS=factory,house picks them. Prints the counts and leaves pictures in shots/flicker-*.png.
 */
import { expect, test } from '@playwright/test';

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
  view: {
    camR: number;
    camera: { near: number };
    renderer: { getContext(): WebGL2RenderingContext };
    stage: { pools: { arch: { key: string; w: number; h: number; d: number } }[] };
    render(g: unknown, dt: number): void;
  };
}

const KEYS = (process.env['MODELS'] ?? 'factory,warehouse,rowhouse,cornershop,greenhouse,truck,ambulance,police,railcar,expresscar').split(',');
const FRAMES = 24;

test('nothing flickers while the camera moves', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto('./?debug&nosw&fixed&seed=7&season=summer');
  await page.waitForFunction(() => 'abyss' in window);
  await page.getByRole('button', { name: 'Open up' }).click();
  await page.evaluate(() => {
    const { game: g, view } = (window as never as { abyss: Hook }).abyss;
    g.update = () => {};
    g.time = 30;
    g.hole.r = 0.3;
    for (const c of g.world.chunks.values()) for (const o of [...c.objs]) if (o) g.world.destroy(o);
    // 256 times nearer costs 8 of 24 bits.
    let near = view.camera.near;
    const w = window as never as { coarse: boolean };
    Object.defineProperty(view.camera, 'near', { get: () => (w.coarse ? near / 256 : near), set: (v: number) => void (near = v) });
  });
  const counts: Record<string, [fine: number, coarse: number]> = {};
  for (const key of KEYS) {
    const one: number[] = [];
    for (const coarse of [false, true]) {
      one.push(
        await page.evaluate(
          ([key, coarse, frames]) => {
            const { game: g, view } = (window as never as { abyss: Hook }).abyss;
            (window as never as { coarse: boolean }).coarse = coarse;
            for (const o of [...g.world.strays]) g.world.destroy(o);
            const a = view.stage.pools.find((p) => p.arch.key === key)!.arch;
            const size = Math.max(a.w, a.d, a.h * 1.1);
            view.camR = Math.max(1, size * 0.2);
            const [x, z] = [g.hole.x, g.hole.z];
            g.world.abandon(g.world.spawn(a, x, z - size * 0.2, 0.3, 1, 1, 1, 0xe8c49a, 0));
            const gl = view.renderer.getContext();
            const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
            // The building stands in the middle of the picture. The ground around it has layers of its own.
            const [bw, bh] = [Math.floor(w * 0.5), Math.floor(h * 0.2)];
            const shots: Uint8Array[] = [];
            for (let k = 0; k < frames; k++) {
              g.hole.x = x + k * size * 0.00004;
              for (let n = 0; n < (k ? 1 : 3); n++) view.render(g, 0);
              const px = new Uint8Array(bw * bh * 4);
              gl.readPixels(Math.floor((w - bw) / 2), Math.floor(h * 0.45), bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, px);
              shots.push(px);
            }
            g.hole.x = x;
            let jumps = 0;
            for (let k = 1; k + 1 < shots.length; k++) {
              const [p, q, r] = [shots[k - 1]!, shots[k]!, shots[k + 1]!];
              for (let i = 0; i < q.length; i += 4) {
                const off = (s: Uint8Array): number => Math.abs(q[i]! - s[i]!) + Math.abs(q[i + 1]! - s[i + 1]!) + Math.abs(q[i + 2]! - s[i + 2]!);
                if (off(p) > 45 && off(r) > 45) jumps++;
              }
            }
            return jumps;
          },
          [key, coarse, FRAMES] as const,
        ),
      );
      if (coarse) await page.screenshot({ path: `shots/flicker-${key}.png` });
    }
    counts[key] = one as [number, number];
  }
  console.log(JSON.stringify(counts));
  if (!process.env['TELL']) for (const [key, [fine, coarse]] of Object.entries(counts)) expect(fine + coarse, key).toBeLessThan(40);
  await context.close();
});
