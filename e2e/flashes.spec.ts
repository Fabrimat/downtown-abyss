/**
 * Nothing flashes: some seconds of the busiest moments are recorded picture by picture and measured by the rule
 * of WCAG 2.3.1. A flash is a pair of opposite changes of the light by a tenth or more, with the darker side
 * below 0.8, or the same with a strong red. More than three within a second, on a quarter of a field a third as
 * wide and as high as the picture, are too many. SHOTS=1 prints how close each recording comes, and keeps its
 * pictures in shots/flashes-*.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { WORLD } from '../src/save';
import { t } from './words';

interface Hook {
  mode: string;
  game: {
    time: number;
    hunger: number;
    attention: number;
    choice: unknown[] | null;
    choose(c: unknown): void;
    gulp(): void;
    hole: { x: number; z: number; vx: number; vz: number };
    crews: { air: { siege: { phase: string } } };
    launch: { phase: string; press(): void };
    world: { pad: { x: number; z: number } | null; cutter: { cut(cx: number, cz: number): { items: { arch: { key: string }; x: number; z: number }[] } } };
  };
  view: { renderer: { getContext(): WebGL2RenderingContext } };
  useAutoplayer(): void;
  advance(s: number, dt?: number, draw?: boolean): void;
}
type Win = { abyss: Hook };

const shots = process.env['SHOTS'] !== undefined;
/** Pictures in a second, and squares across and down. Nine by six of them are the field that counts. */
const RATE = 30;
const [ACROSS, DOWN] = [27, 18];
/** More flashes than this in one second are too many, and on more than this part of a field. */
const MOST = 3;
const PART = 0.25;

const SCENES = [
  { name: 'chase by day', mass: 900, clock: 30, seconds: 8, act: 'chase', settings: {} },
  { name: 'chase at night', mass: 900, clock: 135, seconds: 8, act: 'chase', settings: {} },
  { name: 'siege by day', mass: 6000, clock: 30, seconds: 10, act: 'siege', settings: {} },
  { name: 'siege at night', mass: 6000, clock: 135, seconds: 10, act: 'siege', settings: {} },
  { name: 'launch at night', mass: 2000, clock: 135, seconds: 10, act: 'launch', settings: {} },
  { name: 'starving at night', mass: 900, clock: 135, seconds: 5, act: 'starve', settings: {} },
  { name: 'gulping without a break', mass: 900, clock: 60, seconds: 8, act: 'gulp', settings: {} },
  { name: 'siege at night, less movement', mass: 6000, clock: 135, seconds: 6, act: 'siege', settings: { motion: 'reduced' } },
] as const;

/** The most flashes within a second that a quarter of some field has, of light and of red, and where that is. */
function count(frames: number[][][]): { light: number; red: number; where: string } {
  const squares = ACROSS * DOWN;
  /** For each square the pictures in which a pair of opposite changes was complete. */
  const pairs = (value: (c: number[]) => number, step: number, counts: (low: number[], high: number[]) => boolean): number[][] =>
    Array.from({ length: squares }, (_, s) => {
      const out: number[] = [];
      let [low, high] = [frames[0]![s]!, frames[0]![s]!];
      let turn = 0;
      let halves = 0;
      frames.forEach((f, k) => {
        const now = f[s]!;
        // Further in the same direction only moves the turning point.
        if (value(now) > value(high)) high = now;
        if (value(now) < value(low)) low = now;
        const way = turn !== 0 ? -turn : now === high ? 1 : -1;
        const there = way > 0 ? value(now) - value(low) : value(high) - value(now);
        if (there < step || !counts(way > 0 ? low : now, way > 0 ? now : high)) {
          // What went before the last turn no longer counts.
          if (turn > 0 && now === high) low = now;
          if (turn < 0 && now === low) high = now;
          return;
        }
        turn = way;
        if (way > 0) low = now;
        else high = now;
        if (++halves % 2 === 0) out.push(k);
      });
      return out;
    });
  const light = pairs((c) => c[0]!, 0.1, (low) => low[0]! < 0.8);
  const red = pairs((c) => c[1]!, 20, (low, high) => low[2]! >= 0.8 || high[2]! >= 0.8);
  const worst = (all: number[][]): [number, string] => {
    let most = 0;
    let where = '';
    for (let from = 0; from <= Math.max(0, frames.length - RATE); from++) {
      const now = all.map((p) => p.filter((k) => k >= from && k < from + RATE).length);
      for (let y = 0; y + 6 <= DOWN; y += 2) {
        for (let x = 0; x + 9 <= ACROSS; x += 3) {
          const field: number[] = [];
          for (let j = 0; j < 6; j++) for (let i = 0; i < 9; i++) field.push(now[(y + j) * ACROSS + x + i]!);
          const n = field.sort((a, b) => b - a)[Math.floor(field.length * PART)]!;
          if (n > most) [most, where] = [n, `${n} from picture ${from}, ${x} across, ${y} up`];
        }
      }
    }
    return [most, where];
  };
  const [l, r] = [worst(light), worst(red)];
  return { light: l[0], red: r[0], where: `light ${l[1]}; red ${r[1]}` };
}

/** Pictures in which all squares have the same light. */
const plain = (light: (k: number) => number): number[][][] => Array.from({ length: 60 }, (_, k) => Array.from({ length: ACROSS * DOWN }, () => [light(k), 0, 0]));

test('the measure itself knows what flashes and what does not', () => {
  expect(count(plain((k) => (k % 6 < 3 ? 0.1 : 0.6))).light).toBeGreaterThan(MOST);
  expect(count(plain((k) => (k % 15 < 8 ? 0.1 : 0.6))).light).toBeLessThanOrEqual(MOST);
  expect(count(plain((k) => (k % 6 < 3 ? 0.1 : 0.15))).light).toBe(0);
  expect(count(plain((k) => (k % 6 < 3 ? 0.85 : 1))).light).toBe(0);
});

for (const s of SCENES) {
  test(`nothing flashes, ${s.name}`, async ({ browser }) => {
    test.setTimeout(600_000);
    const context = await browser.newContext({ viewport: { width: 378, height: 252 } });
    const page = await context.newPage();
    await page.addInitScript((v) => (localStorage['downtown-abyss'] ??= JSON.stringify(v)), { version: 1, world: WORLD, taught: true, settings: s.settings });
    const seed = s.act === 'launch' ? 3 : 7;
    const load = async (more = ''): Promise<void> => {
      await page.goto(`./?debug&nosw&fixed=low&seed=${seed}&lang=en&season=summer&mass=${s.mass}${more}`);
      await page.waitForFunction(() => 'abyss' in window);
    };
    await load();
    if (s.act === 'launch') {
      const at = await page.evaluate(() => {
        const { cutter } = (window as never as Win).abyss.game.world;
        for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const it of cutter.cut(i, j).items) if (it.arch.key === 'rocket') return [it.x, it.z];
        return null;
      });
      expect(at, 'there is a rocket').not.toBeNull();
      await load(`&at=${(at![0]! - 6).toFixed(0)},${(at![1]! + 24).toFixed(0)}`);
    }
    await page.getByRole('button', { name: t('title.start') }).click();
    await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
    const ready = await page.evaluate(
      ([act, clock]) => {
        const { abyss } = window as never as Win;
        window.requestAnimationFrame = () => 0;
        abyss.game.time = clock;
        if (act !== 'launch') abyss.useAutoplayer();
        for (let k = 0; k < 4000; k++) {
          const { game } = abyss;
          game.hunger = act === 'starve' ? 4 : 90;
          if (game.choice) game.choose(game.choice[0]);
          if (game.crews.air.siege.phase === 'none') game.attention = act === 'siege' ? 5 : act === 'chase' ? 4 : 0;
          if (act === 'launch' && k === 30) game.launch.press();
          abyss.advance(1 / 30, 1 / 30, false);
          if (act === 'siege' ? game.crews.air.siege.phase !== 'none' : k >= (act === 'launch' ? 420 : act === 'chase' ? 240 : 30)) {
            // The hour that was asked for, however long that took.
            game.time = clock + (act === 'launch' ? 14 : 0);
            return act === 'launch' ? game.launch.phase : 'ready';
          }
        }
        return '';
      },
      [s.act, s.clock] as const,
    );
    expect(ready, 'the scene is there').not.toBe('');
    const frames: number[][][] = [];
    const folder = `shots/flashes-${s.name.replaceAll(/\W+/g, '-')}`;
    if (shots) mkdirSync(folder, { recursive: true });
    for (let done = 0; done < s.seconds; done++) {
      const { out, seen } = await page.evaluate(
        ([act, rate, across, down, keep]) => {
          const { abyss } = window as never as Win;
          const gl = abyss.view.renderer.getContext();
          const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
          const px = new Uint8Array(w * h * 4);
          const line = Array.from({ length: 256 }, (_, k) => (k / 255 <= 0.04045 ? k / 255 / 12.92 : ((k / 255 + 0.055) / 1.055) ** 2.4));
          const out: number[][][] = [];
          const seen: string[] = [];
          for (let k = 0; k < rate; k++) {
            const { game } = abyss;
            game.hunger = act === 'starve' ? 4 : 90;
            if (game.choice) game.choose(game.choice[0]);
            if (act === 'chase') game.attention = 4;
            if (act === 'gulp') game.gulp();
            abyss.advance(1 / rate, 1 / rate, true);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
            if (keep) seen.push((gl.canvas as HTMLCanvasElement).toDataURL('image/jpeg', 0.85));
            const sum = Array.from({ length: across * down }, () => [0, 0, 0, 0]);
            for (let y = 0; y < h; y += 2) {
              for (let x = 0; x < w; x += 2) {
                const q = (y * w + x) * 4;
                const c = sum[Math.floor((y / h) * down) * across + Math.floor((x / w) * across)]!;
                c[0]! += line[px[q]!]!;
                c[1]! += line[px[q + 1]!]!;
                c[2]! += line[px[q + 2]!]!;
                c[3]!++;
              }
            }
            out.push(
              sum.map(([r, g, b, n]) => {
                const [x, y, z] = [r! / n!, g! / n!, b! / n!];
                // Light, strength of the red, and how much of the colour is red.
                return [0.2126 * x + 0.7152 * y + 0.0722 * z, Math.max(0, x - y - z) * 320, x / (x + y + z || 1)];
              }),
            );
          }
          return { out, seen };
        },
        [s.act, RATE, ACROSS, DOWN, shots] as const,
      );
      seen.forEach((d, k) => writeFileSync(`${folder}/${String(frames.length + k).padStart(4, '0')}.jpg`, Buffer.from(d.slice(d.indexOf(',') + 1), 'base64')));
      frames.push(...out);
    }
    const found = count(frames);
    if (shots) {
      const mean = frames.map((f) => f.reduce((n, c) => n + c[0]!, 0) / f.length);
      console.log(`FLASHES ${s.name} (${ready}): light ${found.light}, red ${found.red}, the picture as a whole ${Math.min(...mean).toFixed(3)} to ${Math.max(...mean).toFixed(3)}, at ${found.where}, largest step ${Math.max(...mean.slice(1).map((m, k) => Math.abs(m - mean[k]!))).toFixed(3)}`);
    }
    await context.close();
    expect(found.light, 'flashes of light within a second').toBeLessThanOrEqual(MOST);
    expect(found.red, 'red flashes within a second').toBeLessThanOrEqual(MOST);
  });
}
