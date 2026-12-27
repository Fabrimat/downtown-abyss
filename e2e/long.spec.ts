/**
 * Long automatic runs, far from the start. They look for errors, holes in the terrain
 * and anything that keeps growing: memory, draw calls, geometries, pooled objects.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';

interface Sample {
  time: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  allocated: number;
  spareGrounds: number;
  chunks: number;
  pending: number;
  radius: number;
  x: number;
  z: number;
  score: number;
  cpu: number;
  /** Fraction of pixels where the empty background shines through. */
  gaps: number;
  /** Points near the hole without a loaded chunk. */
  missing: number;
  /** Where the first such pixel is, from 0 to 1. */
  where: string;
}

interface Hook {
  game: { hunger: number; closing: number; range: number; hole: { x: number; z: number }; world: { chunkAt(x: number, z: number): unknown } };
  view: { scene: { background: { clone(): { setRGB(r: number, g: number, b: number): unknown } } } };
  mode: string;
  useAutoplayer(): void;
  advance(seconds: number, dt?: number, draw?: boolean): void;
  stats(): Omit<Sample, 'gaps' | 'missing' | 'where'>;
}

const RUNS = [
  { name: 'growing up', at: '200010,-150010', mass: 0, seed: 21 },
  { name: 'fully grown', at: '-740010,310010', mass: 60000, seed: 5 },
] as const;

const MINUTES = Number(process.env['MINUTES'] ?? 12);

for (const run of RUNS) {
  test(`${MINUTES} minutes, ${run.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const cdp = await context.newCDPSession(page);
    const heap = async (): Promise<number> => {
      await cdp.send('HeapProfiler.collectGarbage');
      return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576;
    };
    await page.goto(`./?debug&nosw&fixed&seed=${run.seed}&at=${run.at}&mass=${run.mass}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate(() => {
      const a = (window as never as { abyss: Hook }).abyss;
      a.useAutoplayer();
      // Anything that is not covered by the city shows up in a colour the game never uses.
      a.view.scene.background = a.view.scene.background.clone().setRGB(1, 0, 1) as never;
    });

    const samples: Sample[] = [];
    const heaps: number[] = [];
    for (let minute = 0; minute < MINUTES; minute++) {
      const part = await page.evaluate(() => {
        const a = (window as never as { abyss: Hook }).abyss;
        const canvas = document.querySelector('canvas')!;
        const copy = document.createElement('canvas');
        copy.width = 90;
        copy.height = 185;
        const c = copy.getContext('2d', { willReadFrequently: true })!;
        const out: Sample[] = [];
        for (let k = 0; k < 20; k++) {
          // Keep the hole alive: this test is about the city, not about the difficulty.
          for (let s = 0; s < 6; s++) {
            a.advance(0.5, 1 / 30, s === 5);
            a.game.hunger = Math.max(a.game.hunger, 40);
            a.game.closing = 6;
          }
          // Same task as the drawing, so the picture is still in the buffer.
          c.drawImage(canvas, 0, 0, copy.width, copy.height);
          const px = c.getImageData(0, 0, copy.width, copy.height).data;
          let gaps = 0;
          let where = '';
          for (let i = 0; i < px.length; i += 4) if (px[i]! > 200 && px[i + 1]! < 60 && px[i + 2]! > 200) {
            gaps++;
            const n = i / 4;
            if (!where) where = `${((n % copy.width) / copy.width).toFixed(2)},${(Math.floor(n / copy.width) / copy.height).toFixed(2)}`;
          }
          let missing = 0;
          const { hole, world, range } = a.game;
          for (let i = -4; i <= 4; i++) {
            for (let j = -4; j <= 4; j++) {
              const x = (i / 4) * range * 0.6;
              const z = (j / 4) * range * 0.6;
              if (!world.chunkAt(hole.x + x, hole.z + z)) missing++;
            }
          }
          out.push({ ...a.stats(), gaps: gaps / (px.length / 4), missing, where });
        }
        return out;
      });
      samples.push(...part);
      heaps.push(await heap());
    }

    const last = samples.at(-1)!;
    const third = Math.floor(samples.length / 3);
    const peak = (list: Sample[], key: 'calls' | 'geometries' | 'allocated' | 'triangles'): number => Math.max(...list.map((s) => s[key]));
    const [ox, oz] = run.at.split(',').map(Number) as [number, number];
    console.log(
      JSON.stringify({
        run: run.name,
        simulated: Math.round(last.time),
        radius: last.radius.toFixed(1),
        travelled: Math.round(Math.hypot(last.x - ox, last.z - oz)),
        calls: [Math.min(...samples.map((s) => s.calls)), peak(samples, 'calls')],
        triangles: peak(samples, 'triangles'),
        geometries: [peak(samples.slice(0, third), 'geometries'), peak(samples.slice(-third), 'geometries')],
        allocated: [peak(samples.slice(0, third), 'allocated'), last.allocated],
        programs: last.programs,
        textures: last.textures,
        heap: heaps.map((h) => Math.round(h)),
        gaps: samples.filter((s) => s.gaps > 0).map((s) => `${Math.round(s.time)} s: ${s.gaps.toFixed(5)} at ${s.where}`),
      }),
    );
    expect(errors).toEqual([]);
    expect(last.time).toBeGreaterThan(MINUTES * 60 * 0.9);
    expect(samples.reduce((n, s) => n + s.missing, 0), 'chunks missing near the hole').toBe(0);
    expect(Math.max(...samples.map((s) => s.gaps)), 'background visible through the ground').toBe(0);
    expect(peak(samples, 'calls')).toBeLessThan(220);
    if (MINUTES >= 6) {
      // Compare the end with the middle, when every pool has reached its size.
      const middle = heaps[Math.floor(heaps.length / 2)]!;
      expect(heaps.at(-1)! - middle, 'heap growth in MB').toBeLessThan(25);
      expect(peak(samples.slice(-third), 'geometries')).toBeLessThan(peak(samples.slice(0, 2 * third), 'geometries') * 1.4);
    }
    await context.close();
  });
}
