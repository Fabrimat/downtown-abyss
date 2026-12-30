/**
 * The same places in the plain light and in the rich one, next to each other, with the same camera.
 * Output goes to shots/light-*.png, or to the folder OUT. SCENE=street,port picks some of them,
 * LIGHT=1 only one of the lights, LEVEL=high another level than ultra.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { places } from './places';
import { t } from './words';

const WIDE = { width: 1600, height: 900 };
const PHONE = { width: 390, height: 844 };
const OUT = process.env['OUT'] ?? 'shots';

interface Scene {
  name: string;
  /** A place in city 7, or the name of one, see places.ts, and how far from there. */
  at: [number, number] | string;
  by?: [number, number];
  mass: number;
  size?: { width: number; height: number };
  /** Second of the day. */
  clock: number;
  season?: string;
  zoom?: number;
  /** The city as it is behind the title. */
  title?: boolean;
  /** Only the rich light has showers. */
  rain?: boolean;
}

const SCENES: Scene[] = [
  { name: 'rain', at: [28, 28], mass: 60, clock: 36, zoom: 0.8, rain: true },
  { name: 'rain-night', at: [28, 28], mass: 150, clock: 135, rain: true },
  { name: 'rain-port', at: 'port', mass: 1200, clock: 60, rain: true },
  { name: 'street', at: [28, 28], mass: 150, clock: 36 },
  { name: 'street-night', at: [28, 28], mass: 150, clock: 135 },
  { name: 'street-dusk', at: [28, 28], mass: 150, clock: 72 },
  { name: 'petrol-night', at: [548, 156],mass: 150, clock: 135 },
  { name: 'floodlight-night', at: [874, -115],mass: 150, clock: 135 },
  { name: 'port', at: 'port', mass: 2500, clock: 40 },
  { name: 'port-dusk', at: 'port', mass: 2500, clock: 72 },
  { name: 'port-night', at: 'port', mass: 2500, clock: 135 },
  { name: 'beach', at: 'beach', mass: 300, clock: 40, zoom: 0.8 },
  { name: 'winter', at: [-196, -588], mass: 500, clock: 30, season: 'winter' },
  { name: 'close', at: 'lights', by: [-17, -9], mass: 14, clock: 30, zoom: 0.55 },
  { name: 'phone', at: [28, 28], mass: 60, clock: 62, size: PHONE },
  { name: 'title', at: [28, 28], mass: 150, clock: 36, title: true },
];

interface Hook {
  game: { time: number; lens: { wish: number } };
  view: { lit?: boolean; refit(g: unknown): void; marksOn: boolean; lustre?: { shower: { always: boolean } } };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}
const only = process.env['SCENE']?.split(',');
const lights = process.env['LIGHT']?.split(',') ?? ['0', '1'];

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&seed=7${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`light ${s.name}`, async ({ browser }) => {
    const size = s.size ?? WIDE;
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: s.size ? 2 : 1 });
    const page = await context.newPage();
    // Each picture begins a run of its own, and never goes on with the one before it.
    await page.addInitScript(() => {
      if (location.protocol.startsWith('http')) localStorage.clear();
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GPU stall')) errors.push(m.text().slice(0, 3000));
    });
    let [x, z] = typeof s.at === 'string' ? [0, 0] : s.at;
    if (typeof s.at === 'string') {
      await load(page, '&fixed=low');
      [x, z] = (await places(page, [s.at]))[s.at]!;
    }
    x += s.by?.[0] ?? 0;
    z += s.by?.[1] ?? 0;
    mkdirSync(OUT, { recursive: true });
    const file = (k: string): string => `${OUT}/light-${s.name}-${k}.png`;
    for (const light of lights) {
      // Everything is made ready in a tiny picture: a large one takes seconds without a graphics card.
      await page.setViewportSize({ width: Math.round(size.width / 5), height: Math.round(size.height / 5) });
      await load(page, `&fixed=${process.env['LEVEL'] ?? (s.size ? 'high' : 'ultra')}&light=${light}&at=${x},${z}&mass=${s.mass}&season=${s.season ?? 'summer'}${s.rain ? '' : '&without=rain'}`);
      if (light === '1') await page.waitForFunction(() => (window as never as { abyss: Hook }).abyss.view.lit, undefined, { timeout: 120_000 });
      // From here on nothing is drawn that was not asked for.
      await page.evaluate(() => void (window.requestAnimationFrame = () => 0));
      await page.setViewportSize(size);
      // The canvas gets its size right before a picture, and some levels draw fewer points than the screen has.
      await page.waitForFunction((w) => {
        (window as never as { abyss: Hook }).abyss.advance(0);
        return document.querySelector<HTMLCanvasElement>('#scene')!.width > w / 2;
      }, size.width, { polling: 500, timeout: 90_000 });
      const cost = await page.evaluate((o) => {
        const a = (window as never as { abyss: Hook }).abyss;
        if (!o.title) [...document.querySelectorAll('button')].find((b) => b.textContent.includes(o.start))!.click();
        document.head.insertAdjacentHTML('beforeend', '<style>#app > :not(#scene) { display: none !important }</style>');
        a.view.marksOn = false;
        a.game.time = o.clock;
        if (o.zoom) a.game.lens.wish = o.zoom;
        if (a.view.lustre) a.view.lustre.shower.always = !!o.rain;
        for (let t = 0; t < 4; t++) a.advance(1, 1 / 30, false);
        a.view.refit(a.game);
        // The first pictures bring everything into place and compile, the last one counts.
        const gl = document.querySelector<HTMLCanvasElement>('#scene')!.getContext('webgl2')!;
        const draw = (): void => {
          a.advance(0.001, 0.001);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        };
        draw();
        draw();
        const t = performance.now();
        draw();
        return Math.round(performance.now() - t);
      }, { ...s, start: t('title.start') });
      await page.waitForTimeout(300);
      await page.screenshot({ path: file(light === '1' ? 'after' : 'before') });
      const stats = await page.evaluate(() => (window as never as { abyss: Hook }).abyss.stats());
      console.log(s.name, `at ${x},${z}`, `light ${light}: ${cost} ms`, JSON.stringify({ calls: stats['calls'], triangles: stats['triangles'], programs: stats['programs'], textures: stats['textures'] }));
      expect.soft(errors.splice(0)).toEqual([]);
    }
    if (existsSync(file('before')) && existsSync(file('after'))) {
      const img = (k: string): string => `<img src="data:image/png;base64,${readFileSync(file(k)).toString('base64')}" width="${size.width}">`;
      await page.goto('about:blank');
      await page.setViewportSize({ width: size.width * 2 + 8, height: size.height });
      await page.setContent(`<style>body{margin:0;display:flex;gap:8px}</style>${img('before')}${img('after')}`);
      writeFileSync(file('pair'), await page.screenshot());
    }
    await context.close();
  });
}

/** Moves the camera by centimetres and counts the pixels that jump there and back again. */
test('light calm', async ({ page }) => {
  test.skip(only !== undefined && !only.includes('calm'));
  await page.setViewportSize({ width: 800, height: 450 });
  const jumps: number[] = [];
  for (const light of ['0', '1']) {
    await load(page, `&fixed=ultra&light=${light}&at=28,28&mass=150&season=summer`);
    if (light === '1') await page.waitForFunction(() => (window as never as { abyss: Hook }).abyss.view.lit, undefined, { timeout: 120_000 });
    jumps.push(
      await page.evaluate((o) => {
        const a = (window as never as { abyss: Hook & { game: { hole: { x: number; vx: number } }; view: { render(g: unknown, dt: number): void } } }).abyss;
        window.requestAnimationFrame = () => 0;
        [...document.querySelectorAll('button')].find((b) => b.textContent.includes(o.start))!.click();
        a.view.marksOn = false;
        a.game.time = 36;
        a.advance(2, 1 / 30, false);
        const gl = document.querySelector<HTMLCanvasElement>('#scene')!.getContext('webgl2')!;
        const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
        const { x } = a.game.hole;
        a.game.hole.vx = 0;
        const shots: Uint8Array[] = [];
        for (let k = 0; k < 10; k++) {
          a.game.hole.x = x + k * 0.03;
          for (let n = 0; n < (k ? 1 : 3); n++) a.view.render(a.game, 0);
          const px = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
          shots.push(px);
        }
        const off = (s: Uint8Array, t: Uint8Array, i: number): number => Math.abs(s[i]! - t[i]!) + Math.abs(s[i + 1]! - t[i + 1]!) + Math.abs(s[i + 2]! - t[i + 2]!);
        let sum = 0;
        for (let k = 1; k + 1 < shots.length; k++) {
          const [p, q, r] = [shots[k - 1]!, shots[k]!, shots[k + 1]!];
          for (let i = 0; i < q.length; i += 4) if (off(q, p, i) > 24 && off(q, r, i) > 24 && off(p, r, i) < 14) sum++;
        }
        return sum;
      }, { start: t('title.start') }),
    );
  }
  console.log(`jumping pixels in 8 pictures: plain ${jumps[0]}, rich ${jumps[1]}`);
  expect(jumps.length).toBe(2);
});
