/** The large ships and the machines of the terminal: they fit their plots, their parts fit together, and no trolley drives through its crane. */
import type { BufferAttribute } from 'three';
import { describe, expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { MOVES } from '../src/render/models/parts';
import { REACH } from '../src/render/models/terminal';
import { sliced } from '../src/render/saw';
import { SHAPE_BODY } from '../src/render/season';
import { floats } from '../src/render/stage';
import { ARCH, type ArchKey, type Archetype } from '../src/sim/archetypes';
import { SOFT_CAP } from '../src/sim/rules';
import { slicesOf } from '../src/sim/slices';
import { Obj } from '../src/sim/world';
import { clash, facesOf, seen } from './planes';

const LARGE = ['containership', 'boxbay', 'quaycrane', 'yardcrane', 'straddle', 'carferry', 'ferryflap'] as const satisfies readonly ArchKey[];

interface Corner {
  x: number;
  y: number;
  z: number;
  move: number;
  hinge: number;
}

function corners(key: ArchKey): Corner[] {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const fx = geometry.getAttribute('aFx') as BufferAttribute;
  return Array.from({ length: pos.count }, (_, i) => ({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i), move: fx.getZ(i), hinge: fx.getW(i) }));
}

const most = (list: readonly number[]): number => list.reduce((a, b) => Math.max(a, b), -Infinity);
const least = (list: readonly number[]): number => list.reduce((a, b) => Math.min(a, b), Infinity);

describe.each(LARGE)('%s', (key) => {
  const all = corners(key);
  const { w, h, d } = ARCH[key];

  test('is as large as its plot says', () => {
    const wide = 2 * most(all.map((c) => Math.abs(c.x)));
    const long = 2 * most(all.map((c) => Math.abs(c.z)));
    const high = most(all.map((c) => c.y));
    expect(wide, 'width').toBeLessThanOrEqual(w + 0.3);
    expect(wide, 'width').toBeGreaterThan(w * 0.9);
    expect(long, 'length').toBeLessThanOrEqual(d + 0.3);
    expect(long, 'length').toBeGreaterThan(d * 0.9);
    expect(high, 'height').toBeLessThanOrEqual(h + 0.3);
    expect(high, 'height').toBeGreaterThan(h * 0.85);
  });

  test('can be swallowed by a hole that somebody reaches', () => {
    expect(ARCH[key].need).toBeLessThan(SOFT_CAP);
  });

  test('is cheap enough to be drawn many times', () => {
    expect(buildModel(key).triangles).toBeLessThan(key === 'carferry' ? 1800 : key === 'containership' ? 5400 : 900);
  });

  test('has no two faces in one plane', { timeout: 120_000 }, () => {
    const faces = facesOf(key);
    const found = new Set<string>();
    for (let i = 0; i < faces.length; i++) {
      const a = faces[i]!;
      if (a.n[1] < -0.1) continue;
      for (let j = i + 1; j < faces.length; j++) {
        const b = faces[j]!;
        if (a.paint === b.paint) continue;
        const c = clash(a, b, 0.019, 0.004);
        if (c && seen(c.at, a.n, faces)) found.add(`${Math.round(c.apart * 1000)} mm, looking ${a.n.map((v) => v.toFixed(1)).join(' ')}, at ${c.at.map((v) => v.toFixed(2)).join(' ')}`);
      }
    }
    expect([...found]).toEqual([]);
  });
});

test('a container ship is closed on both sides of every place where it breaks', () => {
  const pieces = sliced(buildModel('containership').geometry, slicesOf(ARCH.containership)!);
  expect(pieces).toHaveLength(5);
  pieces.forEach(({ geometry }, k) => {
    const { from, to } = slicesOf(ARCH.containership)![k]!;
    const pos = geometry.getAttribute('position') as BufferAttribute;
    const nor = geometry.getAttribute('normal') as BufferAttribute;
    for (const [end, look] of [[(from - to) / 2, -1], [(to - from) / 2, 1]] as const) {
      if ((k === 0 && look < 0) || (k === 4 && look > 0)) continue;
      // The lid of the hull reaches from one side to the other, and from the keel to the deck.
      let [x, lo, hi] = [0, 0, 0];
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getZ(i) - end) > 0.01 || nor.getZ(i) * look < 0.9) continue;
        x = Math.max(x, Math.abs(pos.getX(i)));
        lo = Math.min(lo, pos.getY(i));
        hi = Math.max(hi, pos.getY(i));
      }
      expect(x, `piece ${k}`).toBeGreaterThan(8.5);
      expect(lo, `piece ${k}`).toBeLessThan(-1.3);
      expect(hi, `piece ${k}`).toBeGreaterThan(6.9);
    }
  });
});

test('a ferry looks the same from both ends', () => {
  const ends = corners('carferry').map((c) => c.z);
  expect(most(ends)).toBeCloseTo(-least(ends), 3);
});

test.each(['quaycrane', 'yardcrane'] as const)('the trolley of a %s stays on its arm, and its load above the ground', (key) => {
  const all = corners(key);
  const k = REACH[key] / 10;
  const arm = all.filter((c) => c.move === 0).map((c) => c.z);
  const moving = all.filter((c) => c.move === MOVES.trolley || c.move === MOVES.load);
  expect(moving.length).toBeGreaterThan(100);
  expect(moving.every((c) => c.hinge === REACH[key])).toBe(true);
  // As far as SHAPE_BODY moves them.
  expect(most(moving.map((c) => c.z)) + 1.4 * k).toBeLessThanOrEqual(most(arm));
  expect(least(moving.map((c) => c.z)) - 9.9 * k).toBeGreaterThanOrEqual(least(arm));
  const low = least(all.filter((c) => c.move === MOVES.load).map((c) => c.y));
  expect(low - 8.8 * k).toBeGreaterThan(-0.01);
  const shape = SHAPE_BODY.replace(/\s/g, '');
  expect(shape).toContain('aFx.w*.1');
  expect(shape).toContain('reach*mix(1.4,-9.9,');
  expect(shape).toContain('reach*8.8*(');
});

test.each(['quaycrane', 'yardcrane'] as const)('the trolley of a %s and its lifted load go through nothing that stands still', (key) => {
  const all = corners(key);
  const k = REACH[key] / 10;
  // The room around each triangle. What moves takes up its whole way.
  const room = (moves: boolean, back: number, front: number): number[][] => {
    const out: number[][] = [];
    for (let i = 0; i < all.length; i += 3) {
      const t = all.slice(i, i + 3);
      if (t.every((c) => c.move > 0 === moves)) out.push([least(t.map((c) => c.x)), most(t.map((c) => c.x)), least(t.map((c) => c.y)), most(t.map((c) => c.y)), least(t.map((c) => c.z)) - back, most(t.map((c) => c.z)) + front]);
    }
    return out;
  };
  const still = room(false, 0, 0);
  // It touches the girders that it runs on.
  const touch = 0.06;
  const hit = room(true,9.9 * k, 1.4 * k).filter((a) => still.some((b) => [0, 2, 4].every((i) => a[i]! + touch < b[i + 1]! && b[i]! + touch < a[i + 1]!)));
  expect(hit.map((a) => a.map((v) => v.toFixed(2)).join(' '))).toEqual([]);
});

test('a large ship and its pieces do not lean into the dip around the hole, and a boat does', () => {
  const of = (arch: Archetype): Obj => Object.assign(new Obj(), { arch });
  for (const key of ['containership', 'carferry'] as const) for (const arch of [ARCH[key], ...slicesOf(ARCH[key])!]) expect(floats(of(arch)), key).toBe(0);
  for (const key of ['boat', 'ferry', 'freighter'] as const) expect(floats(of(ARCH[key])), key).toBe(1);
});
