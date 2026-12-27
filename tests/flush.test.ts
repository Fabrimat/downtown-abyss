/**
 * Two faces of different colours in the same plane, or nearly so, fight for every pixel while the camera moves.
 * This finds them in all models, as far as they can be seen from above. FLUSH=<file> writes a list instead of failing.
 */
import { appendFileSync } from 'node:fs';
import type { BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { KIT, buildModel } from '../src/render/geometry';
import { ARCHETYPES } from '../src/sim/archetypes';

const REPORT = process.env['FLUSH'];
/** Closer than this along their normal, in metres, is too close for the depth buffer of a phone seen from far away. */
const APART = 0.019;
/** Overlaps smaller than this, in square metres, are only a corner. */
const PATCH = 0.004;

type V = [number, number, number];
interface Tri {
  p: [V, V, V];
  n: V;
  /** Distance of its plane from the origin. */
  d: number;
  paint: string;
  /** Only one kit is shown at a time, see Geo.kit. 0 is always there. */
  kit: number;
}

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function triangles(key: (typeof ARCHETYPES)[number]['key']): Tri[] {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const col = geometry.getAttribute('color') as BufferAttribute;
  const fx = geometry.getAttribute('aFx') as BufferAttribute;
  // Branches and leaves are never shown in full together, and lie every way there is.
  const { cold, leaves } = geometry.userData as { cold: number; leaves: number };
  const out: Tri[] = [];
  for (let i = cold; i < Math.min(leaves, pos.count); i += 3) {
    const p = [0, 1, 2].map((k): V => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]) as Tri['p'];
    const n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    out.push({ p, n, d: dot(n, p[0]), paint: [col.getX(i).toFixed(2), col.getY(i).toFixed(2), col.getZ(i).toFixed(2), fx.getX(i), fx.getY(i)].join(), kit: Math.floor((fx.getY(i) + 0.5) / KIT) });
  }
  return out;
}

type P2 = [number, number];
/** The part of polygon `a` inside triangle `b`, both seen along the same normal. */
function clip(a: P2[], b: P2[]): P2[] {
  const turn = Math.sign((b[1]![0] - b[0]![0]) * (b[2]![1] - b[0]![1]) - (b[1]![1] - b[0]![1]) * (b[2]![0] - b[0]![0]));
  let out = a;
  for (let k = 0; k < 3 && out.length > 0; k++) {
    const [s, e] = [b[k]!, b[(k + 1) % 3]!];
    const side = (q: P2): number => turn * ((e[0] - s[0]) * (q[1] - s[1]) - (e[1] - s[1]) * (q[0] - s[0]));
    const next: P2[] = [];
    out.forEach((q, i) => {
      const r = out[(i + 1) % out.length]!;
      const [u, v] = [side(q), side(r)];
      if (u >= 0) next.push(q);
      if (u * v < 0) next.push([q[0] + ((r[0] - q[0]) * u) / (u - v), q[1] + ((r[1] - q[1]) * u) / (u - v)]);
    });
    out = next;
  }
  return out;
}
const area = (a: P2[]): number => Math.abs(a.reduce((s, q, i) => s + q[0] * a[(i + 1) % a.length]![1] - q[1] * a[(i + 1) % a.length]![0], 0)) / 2;

/** Does a ray from here hit any face from its front? */
function blocked(from: V, dir: V, all: readonly Tri[]): boolean {
  for (const t of all) {
    const down = dot(dir, t.n);
    // Only faces that would be drawn when looking back along the ray, and the insides of closed bodies.
    if (Math.abs(down) < 1e-6) continue;
    const far = (t.d - dot(from, t.n)) / down;
    if (far < 1e-3) continue;
    const q: V = [from[0] + dir[0] * far, from[1] + dir[1] * far, from[2] + dir[2] * far];
    let inside = true;
    for (let k = 0; k < 3 && inside; k++) inside = dot(cross(sub(t.p[(k + 1) % 3]!, t.p[k]!), sub(q, t.p[k]!)), t.n) >= 0;
    if (inside) return true;
  }
  return false;
}

/** From where the camera can be: anywhere around, and from half way up to straight above. */
const LOOKS: V[] = [0.6, 0.9, 1.25].flatMap((up) => Array.from({ length: 12 }, (_, k): V => [Math.cos(k * 0.5236 + up) * Math.cos(up), Math.sin(up), Math.sin(k * 0.5236 + up) * Math.cos(up)]));

test('no model has two faces in one plane', { timeout: 120_000 }, () => {
  const found: string[] = [];
  for (const { key, cat } of ARCHETYPES) {
    // Drawn as figures, not with these models.
    if (cat === 'people') continue;
    const model = triangles(key);
    const seen = new Set<string>();
    for (const kit of new Set([0, ...model.map((t) => t.kit)])) {
      const all = model.filter((t) => t.kit === 0 || t.kit === kit);
      check(key, all, seen);
    }
    found.push(...seen);
  }
  if (REPORT) appendFileSync(REPORT, found.join('\n') + '\n');
  else expect(found).toEqual([]);
});

/** Notes every pair of faces in `all` that fights, once for each plane. */
function check(key: string, all: readonly Tri[], seen: Set<string>): void {
  for (let i = 0; i < all.length; i++) {
    const a = all[i]!;
    if (a.n[1] < -0.1) continue;
    // Two directions within the plane.
    const u = unit(cross(a.n, Math.abs(a.n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(a.n, u);
    const flat = (t: Tri): P2[] => t.p.map((q): P2 => [dot(q, u), dot(q, v)]);
    const mine = flat(a);
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j]!;
      if (a.paint === b.paint || dot(a.n, b.n) < 0.9998 || Math.abs(a.d - b.d) > APART) continue;
      const both = clip(mine, flat(b));
      if (both.length < 3 || area(both) < PATCH) continue;
      const mid = both.reduce((s, q): P2 => [s[0] + q[0] / both.length, s[1] + q[1] / both.length], [0, 0]);
      const lift = Math.max(a.d, b.d) + 0.002;
      const from: V = [0, 1, 2].map((k) => u[k]! * mid[0] + v[k]! * mid[1] + a.n[k]! * lift) as V;
      if (!LOOKS.some((dir) => dot(dir, a.n) > 0.05 && !blocked(from, dir, all))) continue;
      const side = ['x', 'y', 'z'][[0, 1, 2].reduce((m, k) => (Math.abs(a.n[k]!) > Math.abs(a.n[m]!) ? k : m), 0)]!;
      // One line for each plane is enough to find it.
      seen.add(`${key}: ${Math.round(Math.abs(a.d - b.d) * 1000)} mm apart, facing ${a.n[['x', 'y', 'z'].indexOf(side)]! < 0 ? '-' : '+'}${side} at ${from[['x', 'y', 'z'].indexOf(side)]!.toFixed(2)}`);
    }
  }
}
