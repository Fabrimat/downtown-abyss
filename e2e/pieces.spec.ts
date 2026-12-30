/**
 * Long things that go down piece by piece: a tram wire, the platform of a station and a container ship, as a row of
 * pictures each. The ship sinks once a piece is gone, and a hole that is too small for it changes nothing.
 * Output goes to shots/pieces-*.png. SCENE=wire picks one of them, SEED=3 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { WORLD } from '../src/save';
import { t } from './words';

const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** What to look for, how long it is at least in metres, and in which city. */
  key: string;
  long: number;
  seed: number;
  /** Radius of the hole as a share of what this needs. */
  r: number;
  /** Where the hole comes from and where it goes, along the thing and beside it, in shares of its length. */
  from: [number, number];
  to: [number, number];
  /** Seconds after it got there. */
  at: number[];
  size?: { width: number; height: number };
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'wire', key: 'tramwire', long: 18, seed: 15, r: 1.15, from: [0, 0.45], to: [0, 0], at: [0, 0.25, 0.6, 1.2, 3], size: WIDE },
  { name: 'wire-phone', key: 'tramwire', long: 18, seed: 15, r: 1.15, from: [0, 0.45], to: [0, 0], at: [0.6, 3] },
  { name: 'platform', key: 'platform', long: 20, seed: 2, r: 1.15, from: [0.95, 0.15], to: [0.45, 0], at: [0, 0.3, 0.7, 1.3, 3], size: WIDE },
  { name: 'platform-phone', key: 'platform', long: 20, seed: 2, r: 1.15, from: [0.95, 0.15], to: [0.45, 0], at: [0.7, 3] },
  { name: 'ship-small', key: 'containership', long: 100, seed: 1, r: 0.5, from: [0.2, 0.25], to: [0.2, 0], at: [1], size: WIDE },
  { name: 'ship', key: 'containership', long: 100, seed: 1, r: 1.08, from: [0.62, 0.1], to: [0.45, 0], at: [0, 1, 5, 12, 30], size: WIDE },
];

interface Item {
  arch: { key: string; w: number; d: number; need: number };
  x: number;
  z: number;
  yaw: number;
  sx: number;
  sz: number;
}
interface Hook {
  game: {
    time: number;
    mass: number;
    cards: boolean;
    choice: unknown;
    decline(): void;
    hole: { x: number; z: number; r: number; vx: number; vz: number };
    world: { strays: { arch: { key: string }; stands: boolean }[]; cutter: { cut(cx: number, cz: number): { items: Item[] } } };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const open = async (page: Page, more: string): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&relaxed&season=summer${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** The nearest one to the beginning that is long enough. */
const find = (page: Page, key: string, long: number): Promise<Item | null> =>
  page.evaluate(
    ([k, least]) => {
      const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
      for (let r = 0; r < 26; r++) {
        for (let i = -r; i <= r; i++) {
          for (let j = -r; j <= r; j++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
            const it = cutter.cut(i, j).items.find((q) => q.arch.key === k && Math.max(q.arch.w * q.sx, q.arch.d * q.sz) >= least);
            if (it) return { arch: { key: it.arch.key, w: it.arch.w, d: it.arch.d, need: it.arch.need }, x: it.x, z: it.z, yaw: it.yaw, sx: it.sx, sz: it.sz };
          }
        }
      }
      return null;
    },
    [key, long] as const,
  );

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(s.name, async ({ page }) => {
    await page.setViewportSize(s.size ?? { width: 390, height: 844 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // The hole of a new player eats nothing before it has been steered.
    await page.addInitScript((world) => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, world, taught: true })), WORLD);
    await open(page, `&seed=${s.seed}`);
    const it = await find(page, s.key, s.long);
    expect(it, `no ${s.key} in city ${s.seed}`).not.toBeNull();
    const { arch, x, z, yaw, sx, sz } = it!;
    const r = arch.need * Math.max(sx, sz) * s.r;
    const across = arch.w * sx > arch.d * sz;
    const long = Math.max(arch.w * sx, arch.d * sz);
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const spot = ([a, b]: [number, number]): [number, number] => {
      const [u, v] = across ? [a * long, b * long] : [b * long, a * long];
      return [x + cos * u + sin * v, z - sin * u + cos * v];
    };
    const mass = 8 * (Math.pow(r / 0.85, 1 / 0.29) - 1);
    const [fx, fz] = spot(s.from);
    await open(page, `&seed=${s.seed}&at=${fx.toFixed(1)},${fz.toFixed(1)}&mass=${mass.toFixed(0)}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.addStyleTag({ content: '#app > :not(#scene) { visibility: hidden !important }' });
    const go = (seconds: number, way: [number, number, number, number], heavy: number): Promise<string> =>
      page.evaluate(
        ([time, x0, z0, x1, z1, m]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          window.requestAnimationFrame = () => 0;
          game.time = 36;
          game.cards = false;
          const n = Math.max(1, Math.round(time * 60));
          for (let k = 1; k <= n; k++) {
            game.mass = m;
            game.hole.x = x0 + ((x1 - x0) * k) / n;
            game.hole.z = z0 + ((z1 - z0) * k) / n;
            game.hole.vx = game.hole.vz = 0;
            if (game.choice) game.decline();
            abyss.advance(1 / 60, 1 / 60, k === n);
          }
          return `r ${game.hole.r.toFixed(2)}, pieces ${game.world.strays.filter((o) => o.stands).map((o) => o.arch.key).join()}`;
        },
        [seconds, ...way, heavy] as const,
      );
    const [tx, tz] = spot(s.to);
    await go(3, [fx, fz, fx, fz], mass);
    await page.screenshot({ path: `shots/pieces-${s.name}-0.png` });
    console.log(s.name, 'before', await go(0.5, [fx, fz, tx, tz], mass));
    let [was, left] = [0, ''];
    for (const [k, at] of s.at.entries()) {
      left = await go(at - was, [tx, tz, tx, tz], mass);
      console.log(s.name, at, left);
      await page.screenshot({ path: `shots/pieces-${s.name}-${k + 1}.png` });
      was = at;
    }
    // Some of it is still there.
    expect(left).toContain(s.key === 'tramwire' ? 'wirehang' : s.key);
    expect(errors).toEqual([]);
  });
}
