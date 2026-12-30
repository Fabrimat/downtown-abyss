/**
 * The hole and the ground around it stay in sight wherever it goes, no wall stands in front of the
 * camera, and the camera stays calm. The same walks with the narrow porthole of earlier versions
 * show that the test would notice. LONG=1 looks at every walk on every screen, and at more of them;
 * SEEDS=1,2,3 chooses the cities, and TABLE=1 prints the numbers.
 */
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { lerp, smoothstep } from '../src/core/math';
import { lies } from '../src/render/curtain';
import { buildModel } from '../src/render/geometry';
import type { Veil } from '../src/render/veil';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Lens, PORT, porthole, ZOOM } from '../src/sim/lens';
import { START_RADIUS } from '../src/sim/rules';
import { Obj } from '../src/sim/world';
import { measure, walks, type Cut, type Seen } from './sight';

const LONG = process.env['LONG'] === '1';
const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? (LONG ? [1, 3, 7, 11, 23] : [1, 7]);
const VIEWS = [
  [390 / 844, ZOOM.min],
  [1920 / 1080, ZOOM.max],
  [390 / 844, ZOOM.max],
  [1920 / 1080, ZOOM.min],
] as const;

/** Share that a porthole leaves out of a thing, `d` metres from the line of sight, `t` of its `len` metres away from the camera and `south` of the hole. */
type Shape = (r: number, len: number, t: number, d: number, south: number, veil: Veil, open: number, far: number, need: number) => number;

/** What all rules have in common: only what is not on the ground is cut, and the foot of what stands over the hole always. */
const rule = (shape: Shape): Cut => ({ x, y, z, high, veil, open }, { eye, hole, lift, need }) => {
  const { r } = hole;
  const [ax, ay, az] = [hole.x - eye.x, lift - eye.y, hole.z - eye.z];
  const len = Math.hypot(ax, ay, az);
  const [bx, by, bz] = [x - eye.x, y - eye.y, z - eye.z];
  const t = (ax * bx + ay * by + az * bz) / len;
  const far = Math.hypot(bx, by, bz);
  let share = 0;
  if (high > PORT.above) share = shape(r, len, t, Math.sqrt(Math.max(0, far * far - t * t)), z - hole.z, veil, open, far, need);
  const over = r < veil.over && high > 0.02 && high < r * 1.1 + 1 && Math.hypot(x - hole.x, z - hole.z) < r * 1.02;
  return Math.max(share, over ? (r > veil.porthole ? 0.5 : 1) : 0);
};

/** The first version: a narrow cone that ends in a point at the camera. */
const NARROW = rule((r, len, t, d, _, veil, __, far) => (far < 5 ? 1 : r < veil.behind && t < len - r * 1.1 - 0.6 && d < ((r * 1.22 + 0.5) * t) / len ? (r > veil.porthole ? 0.5 : 1) : 0));

/** The second one: a tube through everything, whether it covers the hole or not, and half as wide at the camera as that is far away. */
const WIDE = rule((r, len, t, d, south, veil, _, far) => {
  if (far < 5) return 1;
  const most = veil.behind * 1.1;
  const clearance = len - r * 0.55 - 0.6 - t;
  if (r >= most || clearance <= 0) return 0;
  const narrow = veil.porthole < 8;
  const k = t / len;
  const core = (r * 1.22 + 0.5) * k;
  const clear = r + Math.hypot(0.22 * r + 0.5, 1.5);
  const near = narrow ? (1 - k) ** 4 : (1 - k) ** 2;
  const f = smoothstep(-r - 2.5, 0, south);
  const wide = narrow ? smoothstep(2.5, 4, veil.over / r) : 1;
  const a = lerp(core, lerp(lerp(core, clear, wide), len * 0.55, near), f);
  const b = lerp(core, lerp(lerp(core + 0.8, clear + 2.2, wide), len * 0.65, near), f);
  let share = Math.min(1, Math.max(0, (b - d) / Math.max(b - a, 0.01))) * smoothstep(0, 1, clearance);
  if (d > core) share *= 1 - 0.08 * smoothstep(0.4, 0.7, k);
  return share * Math.min(1, (most - r) / (veil.behind * 0.1)) * lerp(0.7, 1, wide);
});

/** Follows `cutShare` in materials.ts line by line. `part` is below 0 for what is long and low. */
const OPEN = rule((r, len, t, d, _, veil, part, far, need) => {
  const open = Math.abs(part);
  const clearance = len - r * PORT.low - PORT.floor - t;
  const [clear, fade] = porthole(r, need);
  let share = 0;
  if (open > 0 && t > 0 && clearance > 0) {
    const wide = veil.porthole < PORT.narrow ? smoothstep(PORT.longFrom, PORT.longTo, veil.over / r) : 1;
    const core = r * PORT.core + PORT.rim;
    const k = t / len;
    share = open * (1 - smoothstep(lerp(core, clear, wide) * k, lerp(core + PORT.brink, fade, wide) * k, d)) * smoothstep(0, PORT.soft, clearance) * lerp(PORT.screen, 1, wide);
  }
  const more = veil.porthole >= PORT.narrow ? Math.max(part, 0) : 0;
  return Math.max(share, 1 - smoothstep(lerp(PORT.clear, PORT.past, more), lerp(PORT.whole, PORT.beyond, more), far / len));
});
const NOW: Cut = (s, at) => Math.max(s.high > PORT.above ? s.gone : FOOT(s, at), OPEN(s, at));
/** What an open house stands on, for example a base of stone. */
const FOOT: Cut = ({ x, z, high, veil, open, gone }, { hole, need }) => {
  if (high <= 0.02 || veil.porthole < PORT.narrow) return 0;
  const [clear, fade] = porthole(hole.r, need);
  return Math.max(Math.abs(open), gone) * (1 - smoothstep(clear, fade, Math.hypot(x - hole.x, z - hole.z)));
};

const KEYS = ['hole', 'ring', 'lost', 'inside', 'within', 'sliced', 'walled', 'opened', 'haze', 'shown', 'idle', 'flips'] as const;
type Mean = Record<(typeof KEYS)[number], number>;

function mean(list: Seen[]): Mean {
  return Object.fromEntries(KEYS.map((k) => [k, (list.reduce((n, s) => n + s[k], 0) / list.length) * (k === 'flips' ? 1 : 100)])) as Mean;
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
  process.stdout.write([`\n${title.padEnd(28)}${KEYS.map((k) => k.padStart(8)).join('')}`, ...names.map((n) => row(n, list.filter((s) => s.walk === n))), row('all', list), `${'most in one walk'.padEnd(28)}${KEYS.map((k) => (Math.max(...list.map((s) => s[k])) * 100).toFixed(1).padStart(8)).join('')}`, ''].join('\n'));
}

test('a small hole and the ground around it stay in sight', { timeout: 900_000 }, () => {
  // Two cities: in one alone the camera may never come into a wall.
  const before = all(START_RADIUS, NARROW, 1, 2);
  const now = all(START_RADIUS, NOW);
  table('before', before);
  table('now', now);
  const was = mean(before);
  // The walks go where the trouble was.
  expect(was.ring).toBeGreaterThan(15);
  expect(was.lost).toBeGreaterThan(10);
  expect(was.walled).toBeGreaterThan(8);
  expect(was.sliced).toBeGreaterThan(0.2);
  expect(was.inside).toBeGreaterThan(0.1);
  const is = mean(now);
  expect(is.hole).toBeLessThan(1);
  expect(is.ring).toBeLessThan(12);
  expect(is.lost).toBeLessThan(2);
  expect(is.walled).toBeLessThan(was.walled / 3);
  for (const s of now) {
    const where = `${s.walk}, worst at ${s.worst.x}, ${s.worst.z}`;
    expect(s.hole, where).toBeLessThan(0.12);
    // One walk may lead past a row of towers. The mean above says how it is in general.
    expect(s.lost, where).toBeLessThan(0.15);
    // For a moment, while the building around the camera opens.
    expect(s.inside, where).toBeLessThan(0.05);
    expect(s.sliced, where).toBe(0);
    expect(s.walled, where).toBeLessThan(0.3);
  }
  // At most a little faster than the hole itself, whatever stands beside it. It never nods or zooms because of a wall.
  for (const s of now) {
    expect(s.pace, s.walk).toBeLessThan(12);
    expect(s.nod, s.walk).toBeLessThan(6);
  }
});

const veils = new Map<ArchKey, Veil>();
function veilOf(key: ArchKey): Veil {
  let v = veils.get(key);
  if (!v) veils.set(key, (v = buildModel(key).veil));
  return v;
}

/** What is left out of a spot of a thing, seen from the usual place. x and z are metres from the hole. */
function cutAt(key: 'tree' | 'house' | 'tower' | 'containership', r: number, x: number, y: number, z: number, zoom: number = ZOOM.usual, long?: boolean): number {
  const lens = new Lens();
  const hole = { x: 0, z: 0, r, vx: 0, vz: 0 };
  lens.wish = zoom;
  lens.cut(hole);
  lens.follow(hole, 0, 390 / 844);
  const o = new Obj();
  o.arch = ARCH[key];
  return NOW({ x, y, z, high: y, veil: veilOf(key), open: (long ?? lies(o)) ? -1 : 1, gone: 0 }, { eye: new Vector3(lens.x, lens.y, lens.z), hole, lift: 0, need: 1 });
}

test('a tree is a screen only where it covers the hole', () => {
  // Its crown is at 4 m, and hides the ground 2.3 m north of it.
  expect(cutAt('tree', START_RADIUS, 0, 4, 2.3)).toBeGreaterThan(0.6);
  for (const [x, z] of [[2.9, 0], [-2.9, 0], [2.9, 2.3], [0, -3], [0, 6.5]] as const) expect(cutAt('tree', START_RADIUS, x, 4, z), `${x}, ${z}`).toBe(0);
});

test('a ship opens above the hole, and keeps the end that is closer to the camera', () => {
  const lost: string[] = [];
  for (const zoom of [ZOOM.min, ZOOM.usual, ZOOM.max]) {
    for (const r of [5, 8, 11]) {
      // The stacks on deck are 12 m high.
      expect(cutAt('containership', r, 0, 12, 7, zoom)).toBeGreaterThan(0.9);
      for (let z = r * 2 + 16; z < 60; z += 4) for (const y of [2, 12]) {
        expect(cutAt('containership', r, 0, y, z, zoom), `${y} m high, ${z} m along, r ${r}`).toBe(0);
        if (cutAt('containership', r, 0, y, z, zoom, false) > 0.5) lost.push(`${zoom} r ${r}: ${y} m high, ${z} m along`);
      }
    }
  }
  // A tower of that size would lose it.
  console.log(lost.join('\n'));
  expect(lost.length).toBeGreaterThan(0);
});

test('a porthole has no hard edge', () => {
  let last = cutAt('house', 1, 0, 0.61, 1.5);
  for (let y = 0.65; y < 6; y += 0.05) {
    const now = cutAt('house', 1, 0, y, 1.5);
    expect(Math.abs(now - last), `${y} m high`).toBeLessThan(0.12);
    last = now;
  }
  expect(last).toBeGreaterThan(0.9);
  // From the middle of the porthole outwards.
  for (let x = 0; x < 6; x += 0.05) {
    const now = cutAt('house', 1, x, 6, 4);
    expect(Math.abs(now - last), `${x} m beside it`).toBeLessThan(0.12);
    last = now;
  }
  expect(last).toBe(0);
});

test.each([['small', START_RADIUS], ['middle', 4], ['large', 10]] as const)('a %s hole opens only what covers it', { timeout: 900_000 }, (name, r) => {
  const was = all(r, WIDE, 4);
  const now = all(r, NOW, 4);
  table(`wide, ${name}`, was);
  table(`now, ${name}`, now);
  // How much depends on which towers the walks lead past: up to 0.56 and 0.88 in six cities.
  expect(mean(now).idle).toBeLessThan(mean(was).idle * 0.65);
  // A tower that the camera stands in is counted here as well.
  expect(mean(now).opened).toBeLessThan(mean(was).opened * 0.92);
  // Half transparent walls are worse than none.
  expect(mean(now).haze).toBeLessThan(mean(was).haze * 0.4);
  // Openings that come back within a moment, per minute. Along a wall they would flicker.
  expect(mean(now).flips).toBeLessThan(1);
  // More than half of the ground around the hole is hidden only for moments.
  expect(mean(now).lost).toBeLessThan(3);
  expect(mean(now).hole).toBeLessThan(0.5);
});

test.each([2.5, 6])('a hole of %s m stays in sight as well', { timeout: 900_000 }, (r) => {
  const now = all(r, NOW, 5);
  table(`radius ${r}`, now);
  for (const s of now) {
    const where = `${s.walk}, worst at ${s.worst.x}, ${s.worst.z}`;
    expect(s.hole, where).toBeLessThan(0.04);
    expect(s.sliced + s.inside, where).toBe(0);
  }
  // A larger hole needs less ground around it.
  expect(mean(now).ring).toBeLessThan(13);
});
