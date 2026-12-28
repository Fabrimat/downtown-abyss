/**
 * Moves the camera slowly past single buildings and through the built city, and marks the pixels that jump there
 * and back again: faces that fight for the same place and lines too thin for the picture. It also counts every
 * pixel that changes from one frame to the next, which shows shadows that crawl: compare it between two builds.
 * MODELS=factory,house picks the buildings, SCENES=town,edge the places in the city. Prints how many there are,
 * with the usual depth buffer and with one as coarse as on the simplest phones, and leaves shots/flicker-*.png
 * with the places in red. WAYS=usual,coarse,unlit,plain takes away the shadows or the windows, to find a cause.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

interface Obj {
  x: number;
  z: number;
  need: number;
  arch: { key: string; cat: string; w: number; d: number };
}
interface Hook {
  game: {
    time: number;
    hole: { x: number; z: number; r: number };
    range: number;
    lens: { wish: number; cut(h: unknown): void };
    prepare(): void;
    update(): void;
    world: { chunks: Map<number, { objs: (Obj | null)[] }>; strays: Obj[]; spawn(...a: unknown[]): Obj; abandon(o: Obj): void; destroy(o: Obj): void };
  };
  view: {
    camera: { near: number };
    sun: { castShadow: boolean };
    markMesh: { visible: boolean };
    renderer: { getContext(): WebGL2RenderingContext };
    stage: {
      decals: { mesh: { material: { uniforms: { uStep: { value: number } } } } };
      pools: { arch: Obj['arch']; mesh: { geometry: { getAttribute(n: string): { array: Uint8Array; needsUpdate: boolean } } } }[];
    };
    render(g: unknown, dt: number): void;
  };
}

const WAYS = (process.env['WAYS'] ?? 'usual,coarse').split(',');
const TAG = process.env['TAG'] ?? '';
const FRAMES = Number(process.env['FRAMES'] ?? 20);

interface Watch {
  ways: string[];
  frames: number;
  /** Metres from frame to frame. */
  pace: number;
  /** Part of the picture that counts, from the top. */
  part: number;
}

/** Runs in the page. Everything stands still but the camera. */
function watch({ ways, frames, pace, part }: Watch): { jumps: number; turns: number; url: string }[] {
  const { game: g, view } = (window as never as { abyss: Hook }).abyss;
  const { uStep } = view.stage.decals.mesh.material.uniforms;
  const step = uStep.value;
  const { x } = g.hole;
  // 256 times nearer costs 8 of 24 bits.
  let near = view.camera.near;
  let coarse = false;
  Object.defineProperty(view.camera, 'near', { configurable: true, get: () => (coarse ? near / 256 : near), set: (v: number) => void (near = v) });
  const gl = view.renderer.getContext();
  const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  const low = Math.floor(h * (1 - part));
  const out: { jumps: number; turns: number; url: string }[] = [];
  for (const way of ways) {
    coarse = way === 'coarse';
    // What `depthStep` answers for 16 bits, seen through the nearer plane.
    uStep.value = coarse ? 5 / 65536 / 256 : step;
    view.sun.castShadow = way !== 'unlit';
    if (way === 'plain') {
      for (const p of view.stage.pools) {
        const a = p.mesh.geometry.getAttribute('aFx');
        for (let k = 1; k < a.array.length; k += 4) a.array[k] = 0;
        a.needsUpdate = true;
      }
    }
    const shots: Uint8Array[] = [];
    for (let k = 0; k < frames; k++) {
      g.hole.x = x + k * pace;
      for (let n = 0; n < (k ? 1 : 3); n++) {
        // Signs keep their size and place on the screen, so they always jump.
        view.markMesh.visible = false;
        view.render(g, 0);
      }
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      shots.push(px);
    }
    const hits = new Uint8Array(w * h);
    let turns = 0;
    for (let k = 1; k < shots.length; k++) {
      const [p, q] = [shots[k - 1]!, shots[k]!];
      for (let i = low * w * 4; i < q.length; i += 4) if (Math.abs(q[i]! - p[i]!) + Math.abs(q[i + 1]! - p[i + 1]!) + Math.abs(q[i + 2]! - p[i + 2]!) > 24) turns++;
    }
    for (let k = 1; k + 1 < shots.length; k++) {
      const [p, q, r] = [shots[k - 1]!, shots[k]!, shots[k + 1]!];
      for (let i = low * w * 4; i < q.length; i += 4) {
        const off = (s: Uint8Array): number => Math.abs(q[i]! - s[i]!) + Math.abs(q[i + 1]! - s[i + 1]!) + Math.abs(q[i + 2]! - s[i + 2]!);
        const flat = Math.abs(p[i]! - r[i]!) + Math.abs(p[i + 1]! - r[i + 1]!) + Math.abs(p[i + 2]! - r[i + 2]!);
        if (off(p) > 24 && off(r) > 24 && flat < 14) hits[i / 4]!++;
      }
    }
    const c = document.createElement('canvas');
    [c.width, c.height] = [w, h - low];
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(w, h - low);
    let jumps = 0;
    for (let y = 0; y < h - low; y++)
      for (let i = 0; i < w; i++) {
        const from = (h - 1 - y) * w + i;
        const n = hits[from]!;
        jumps += n;
        for (let b = 0; b < 3; b++) img.data[(y * w + i) * 4 + b] = n ? (b ? 0 : 255) : 90 + shots[0]![from * 4 + b]! * 0.5;
        img.data[(y * w + i) * 4 + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    out.push({ jumps, turns, url: c.toDataURL('image/png') });
  }
  g.hole.x = x;
  return out;
}

/** Opens a city that stands still from the first frame on. */
async function open(page: Page, query: string): Promise<void> {
  await page.goto(`./?debug&nosw&fixed&${query}`);
  await page.waitForFunction(() => 'abyss' in window);
  await page.getByRole('button', { name: t('title.start') }).click();
  await page.evaluate(() => {
    const { game } = (window as never as { abyss: Hook }).abyss;
    game.update = () => {};
    game.time = 30;
  });
}

async function report(page: Page, name: string, how: Omit<Watch, 'ways' | 'frames'>): Promise<void> {
  const found = await page.evaluate(watch, { ways: WAYS, frames: FRAMES, ...how });
  mkdirSync('shots', { recursive: true });
  found.forEach((f, k) => writeFileSync(`shots/flicker-${name}-${WAYS[k]}${TAG}.png`, Buffer.from(f.url.split(',')[1]!, 'base64')));
  console.log(name, WAYS.map((way, k) => `${way} ${found[k]!.jumps} jumps ${found[k]!.turns} changes`).join(', '));
  expect(found.length).toBe(WAYS.length);
}

for (const key of (process.env['MODELS'] ?? 'factory,warehouse').split(',').filter(Boolean)) {
  test(`${key} stays calm while the camera moves`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await open(page, 'seed=7&season=summer');
    await page.evaluate((key) => {
      const { game: g, view } = (window as never as { abyss: Hook }).abyss;
      g.hole.r = 3.4;
      g.lens.cut(g.hole);
      for (const c of g.world.chunks.values()) for (const o of [...c.objs]) if (o) g.world.destroy(o);
      for (const o of [...g.world.strays]) g.world.destroy(o);
      const a = view.stage.pools.find((p) => p.arch.key === key)!.arch;
      g.world.abandon(g.world.spawn(a, g.hole.x + 3, g.hole.z - a.d / 2 - 6, 0.12, 1, 1, 1, 0xe8b878, 0));
    }, key);
    // Only the upper half, where the building is.
    await report(page, key, { pace: Number(process.env['PACE'] ?? 0.003), part: 0.5 });
    await context.close();
  });
}

/** Season, radius of the hole, how far out the player has put the camera, and whether the hole lies under a corner of a house. */
const SCENES: Record<string, [season: string, r: number, wish: number, under?: boolean]> = {
  town: ['summer', 2, 0.9],
  far: ['summer', 6, 1.6],
  huge: ['autumn', 16, 1.6],
  snow: ['winter', 3, 1.15],
  edge: ['summer', 3.2, 0.9, true],
};

for (const name of (process.env['SCENES'] ?? '').split(',').filter(Boolean)) {
  test(`the city stays calm: ${name}`, async ({ browser }) => {
    const [season, r, wish, under = false] = SCENES[name]!;
    const context = await browser.newContext({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 1.5 });
    const page = await context.newPage();
    // AT=x,z looks at another place, SEED at another city.
    const at = process.env['AT'];
    await open(page, `seed=${process.env['SEED'] ?? 2}&season=${season}${at ? `&at=${at}` : ''}`);
    await page.evaluate(
      ({ r, wish, under }) => {
        const { game: g } = (window as never as { abyss: Hook }).abyss;
        const { hole } = g;
        if (under) {
          const far = (o: Obj): number => Math.hypot(o.x - hole.x, o.z - hole.z);
          const homes = [...g.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o !== null && o.arch.cat === 'buildings' && o.need > r);
          const o = homes.sort((a, b) => far(a) - far(b))[0]!;
          hole.x = o.x + o.arch.w * 0.45;
          hole.z = o.z + o.arch.d * 0.45;
        }
        hole.r = r;
        g.lens.wish = wish;
        g.lens.cut(hole);
        g.range = 60 + r * 12;
        g.prepare();
      },
      { r, wish, under },
    );
    await report(page, name, { pace: 0.0001 * (23 + 5 * r), part: 1 });
    await context.close();
  });
}
