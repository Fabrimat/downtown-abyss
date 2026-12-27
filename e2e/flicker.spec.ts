/**
 * Moves the camera slowly past single buildings and marks the pixels that jump there and back again: faces that
 * fight for the same place, and lines too thin for the picture. MODELS=factory,house picks them. Prints how many
 * there are, with the usual depth buffer and with one as coarse as on the simplest phones, and leaves
 * shots/flicker-*.png with the places in red.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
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
  view: {
    camR: number;
    camera: { near: number };
    renderer: { getContext(): WebGL2RenderingContext };
    stage: { pools: { arch: { key: string; w: number; h: number; d: number } }[] };
    render(g: unknown, dt: number): void;
  };
}

const KEYS = (process.env['MODELS'] ?? 'factory,warehouse').split(',');

for (const key of KEYS) {
  test(`${key} stays calm while the camera moves`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await page.goto('./?debug&nosw&fixed&seed=7&season=summer');
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: t('title.start') }).click();
    const found = await page.evaluate((key) => {
      const { game: g, view } = (window as never as { abyss: Hook }).abyss;
      g.update = () => {};
      g.time = 30;
      g.hole.r = view.camR = 3.4;
      for (const c of g.world.chunks.values()) for (const o of [...c.objs]) if (o) g.world.destroy(o);
      for (const o of [...g.world.strays]) g.world.destroy(o);
      // 256 times nearer costs 8 of 24 bits.
      let near = view.camera.near;
      let coarse = false;
      Object.defineProperty(view.camera, 'near', { get: () => (coarse ? near / 256 : near), set: (v: number) => void (near = v) });
      const a = view.stage.pools.find((p) => p.arch.key === key)!.arch;
      const [x, z] = [g.hole.x, g.hole.z];
      g.world.abandon(g.world.spawn(a, x + 3, z - a.d / 2 - 6, 0.12, 1, 1, 1, 0xe8b878, 0));
      const gl = view.renderer.getContext();
      const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      const out: { jumps: number; url: string }[] = [];
      for (coarse of [false, true]) {
        const shots: Uint8Array[] = [];
        for (let k = 0; k < 20; k++) {
          // A few centimetres from frame to frame.
          g.hole.x = x + k * 0.03;
          for (let n = 0; n < (k ? 1 : 3); n++) view.render(g, 0);
          const px = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
          shots.push(px);
        }
        const hits = new Uint8Array(w * h);
        for (let k = 1; k + 1 < shots.length; k++) {
          const [p, q, r] = [shots[k - 1]!, shots[k]!, shots[k + 1]!];
          // Only the upper half, where the building is.
          for (let i = (w * h * 4) / 2; i < q.length; i += 4) {
            const off = (s: Uint8Array): number => Math.abs(q[i]! - s[i]!) + Math.abs(q[i + 1]! - s[i + 1]!) + Math.abs(q[i + 2]! - s[i + 2]!);
            const flat = Math.abs(p[i]! - r[i]!) + Math.abs(p[i + 1]! - r[i + 1]!) + Math.abs(p[i + 2]! - r[i + 2]!);
            if (off(p) > 24 && off(r) > 24 && flat < 14) hits[i / 4]!++;
          }
        }
        const c = document.createElement('canvas');
        [c.width, c.height] = [w, h / 2];
        const ctx = c.getContext('2d')!;
        const img = ctx.createImageData(w, h / 2);
        let jumps = 0;
        for (let y = 0; y < h / 2; y++)
          for (let i = 0; i < w; i++) {
            const from = (h - 1 - y) * w + i;
            const n = hits[from]!;
            jumps += n;
            for (let b = 0; b < 3; b++) img.data[(y * w + i) * 4 + b] = n ? (b ? 0 : 255) : 90 + shots[0]![from * 4 + b]! * 0.5;
            img.data[(y * w + i) * 4 + 3] = 255;
          }
        ctx.putImageData(img, 0, 0);
        out.push({ jumps, url: c.toDataURL('image/png') });
      }
      return out;
    }, key);
    mkdirSync('shots', { recursive: true });
    found.forEach((f, k) => writeFileSync(`shots/flicker-${key}-${k ? 'coarse' : 'usual'}${process.env['TAG'] ?? ''}.png`, Buffer.from(f.url.split(',')[1]!, 'base64')));
    console.log(key, found.map((f) => f.jumps).join(' '));
    expect(found.length).toBe(2);
    await context.close();
  });
}
