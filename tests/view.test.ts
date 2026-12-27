/**
 * The hole and the ground around it stay in sight wherever it goes, no wall stands in front of the
 * camera, and the camera stays calm. The same walks with the narrow porthole of earlier versions
 * show that the test would notice. LONG=1 looks at every walk on every screen, and at more of them;
 * SEEDS=1,2,3 chooses the cities, and TABLE=1 prints the numbers.
 */
import { expect, test } from 'vitest';
import { lerp, smoothstep } from '../src/core/math';
import { porthole, ZOOM } from '../src/sim/lens';
import { START_RADIUS } from '../src/sim/rules';
import { measure, walks, type Cut, type Seen } from './sight';

const LONG = process.env['LONG'] === '1';
const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? (LONG ? [1, 3, 7, 11, 23] : [1, 7]);
const VIEWS = [
  [390 / 844, ZOOM.min],
  [1920 / 1080, ZOOM.max],
  [390 / 844, ZOOM.max],
  [1920 / 1080, ZOOM.min],
] as const;

/** Share that a porthole leaves out, `d` metres from the line of sight and `k` of the way to the hole. */
type Shape = (r: number, len: number, k: number, d: number, south: number) => number;

/** Follows the pixels of `cityMaterial` line by line. */
const rule = (shape: Shape, screen: number, deep: number): Cut => ({ x, y, z, high, veil }, { eye, hole, lift }) => {
  const { r } = hole;
  const screened = r > veil.porthole;
  const [ax, ay, az] = [hole.x - eye.x, lift - eye.y, hole.z - eye.z];
  const len = Math.hypot(ax, ay, az);
  const [bx, by, bz] = [x - eye.x, y - eye.y, z - eye.z];
  const t = (ax * bx + ay * by + az * bz) / len;
  const far = Math.hypot(bx, by, bz);
  let share = 0;
  if (high > 0.6) {
    if (r < veil.behind && t < len - r * deep - 0.6) share = shape(r, len, t / len, Math.sqrt(Math.max(0, far * far - t * t)), z - hole.z) * (screened ? screen : 1);
    if (far < 5) share = 1;
  }
  const over = r < veil.over && high > 0.02 && high < r * 1.1 + 1 && Math.hypot(x - hole.x, z - hole.z) < r * 1.02;
  return Math.max(share, over ? (screened ? 0.5 : 1) : 0);
};

/** What it was before: a narrow cone that ends in a point at the camera. */
const BEFORE = rule((r, _, k, d) => (d < (r * 1.22 + 0.5) * k ? 1 : 0), 0.5, 1.1);
const NOW = rule(
  (r, len, k, d, south) => {
    const [eye, end, clear, fade] = porthole(r, len);
    const core = (r * 1.22 + 0.5) * k;
    const near = (1 - k) * (1 - k);
    const f = smoothstep(-r - 2.5, 0, south);
    const a = lerp(core, lerp(clear, eye, near), f);
    const b = lerp(core, lerp(fade, end, near), f);
    return Math.min(1, Math.max(0, (b - d) / Math.max(b - a, 0.01))) * (d > core ? 1 - 0.08 * smoothstep(0.4, 0.7, k) : 1);
  },
  0.7,
  0.55,
);

const KEYS = ['hole', 'ring', 'lost', 'inside', 'within', 'sliced', 'walled', 'opened'] as const;
type Mean = Record<(typeof KEYS)[number], number>;

function mean(list: Seen[]): Mean {
  return Object.fromEntries(KEYS.map((k) => [k, (list.reduce((n, s) => n + s[k], 0) / list.length) * 100])) as Mean;
}

const cities = SEEDS.map((seed) => ({ seed, ...walks(seed, LONG ? 2 : 1) }));

/** Every walk in every city. In the short run each walk has one tall and one wide screen, one near and one far. */
function all(r: number, cut: Cut, every = 1, most = Infinity): Seen[] {
  return cities.slice(0, LONG ? Infinity : most).flatMap(({ world, walks: list }, c) =>
    list
      .filter((_, i) => LONG || (i + c) % every === 0)
      .flatMap((w, i) => VIEWS.filter((_, v) => LONG || v >> 1 === (i + c) % 2).map(([aspect, zoom]) => measure(world, w, r, aspect, zoom, cut))),
  );
}

function table(title: string, list: Seen[]): void {
  if (!process.env['TABLE']) return;
  const names = [...new Set(list.map((s) => s.walk))].sort();
  const row = (name: string, part: Seen[]): string => `${name.padEnd(28)}${Object.values(mean(part)).map((v) => v.toFixed(1).padStart(8)).join('')}`;
  process.stdout.write([`\n${title.padEnd(28)}${KEYS.map((k) => k.padStart(8)).join('')}`, ...names.map((n) => row(n, list.filter((s) => s.walk === n))), row('all', list), ''].join('\n'));
}

test('a small hole and the ground around it stay in sight', { timeout: 900_000 }, () => {
  // One city is enough to see that.
  const before = all(START_RADIUS, BEFORE, 1, 1);
  const now = all(START_RADIUS, NOW);
  table('before', before);
  table('now', now);
  const was = mean(before);
  // The walks go where the trouble was.
  expect(was.ring).toBeGreaterThan(15);
  expect(was.lost).toBeGreaterThan(10);
  expect(was.walled).toBeGreaterThan(8);
  expect(was.sliced).toBeGreaterThan(0.5);
  expect(was.inside).toBeGreaterThan(0.1);
  const is = mean(now);
  expect(is.hole).toBeLessThan(1);
  expect(is.ring).toBeLessThan(5);
  for (const s of now) {
    const where = `${s.walk}, worst at ${s.worst.x}, ${s.worst.z}`;
    expect(s.hole, where).toBeLessThan(0.12);
    expect(s.lost, where).toBeLessThan(0.06);
    expect(s.inside, where).toBe(0);
    expect(s.sliced, where).toBe(0);
    expect(s.walled, where).toBe(0);
  }
  // At most a little faster than the hole itself, whatever stands beside it. It never nods or zooms because of a wall.
  for (const s of now) {
    expect(s.pace, s.walk).toBeLessThan(12);
    expect(s.nod, s.walk).toBeLessThan(6);
  }
});

test.each([2.5, 6])('a hole of %s m stays in sight as well', { timeout: 900_000 }, (r) => {
  const now = all(r, NOW, 5);
  table(`radius ${r}`, now);
  for (const s of now) {
    const where = `${s.walk}, worst at ${s.worst.x}, ${s.worst.z}`;
    expect(s.hole, where).toBeLessThan(0.12);
    expect(s.sliced + s.inside, where).toBe(0);
  }
  expect(mean(now).ring).toBeLessThan(15);
});
