/**
 * Faces that lie in nearly one plane. Two of them that look different and cover the same place
 * fight for every pixel while the camera moves. The tests of single models and of the built city
 * both look for them with this.
 */
import type { BufferAttribute } from 'three';
import { buildModel } from '../src/render/geometry';
import type { ArchKey } from '../src/sim/archetypes';

export type V = [number, number, number];

export interface Tri {
  p: [V, V, V];
  n: V;
  /** Distance of its plane from the origin. */
  d: number;
  /** Colour, tint and glow: two faces with the same paint cannot be told apart. */
  paint: string;
  /** Is it multiplied by the colour of the instance? */
  tinted: boolean;
}

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The least distance along the line of sight that a depth buffer can tell apart, in metres: `z` is how far away
 * that is, `dist` how far the camera stands from the hole. Its near plane lies at 0.12 of that, see view.ts.
 */
export function blur(dist: number, z: number, bits: number): number {
  return (z * z) / (0.12 * dist * 2 ** bits);
}

export function face(p: Tri['p'], paint: string, tinted: boolean): Tri {
  const n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
  return { p, n, d: dot(n, p[0]), paint, tinted };
}

/** The faces of a model without its branches and leaves: those are never shown in full together, and lie every way there is. */
export function facesOf(key: ArchKey): Tri[] {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const col = geometry.getAttribute('color') as BufferAttribute;
  const fx = geometry.getAttribute('aFx') as BufferAttribute;
  const { cold, leaves } = geometry.userData as { cold: number; leaves: number };
  const out: Tri[] = [];
  for (let i = cold; i < Math.min(leaves, pos.count); i += 3) {
    const p = [0, 1, 2].map((k): V => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]) as Tri['p'];
    out.push(face(p, [col.getX(i).toFixed(3), col.getY(i).toFixed(3), col.getZ(i).toFixed(3), fx.getX(i), fx.getY(i)].join(), fx.getX(i) === 1));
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

export interface Clash {
  /** Square metres that both cover, and how far apart they are there. */
  area: number;
  apart: number;
  /** A place just in front of both. */
  at: V;
}

/** Where two faces that look the same way cover each other, seen along their normal, closer than `apart`. */
export function clash(a: Tri, b: Tri, apart: number, patch: number): Clash | null {
  const along = dot(a.n, b.n);
  if (along < 0.9998) return null;
  // Two directions within the plane.
  const u = unit(cross(a.n, Math.abs(a.n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const v = cross(a.n, u);
  const o = a.p[0];
  const flat = (t: Tri): P2[] => t.p.map((q): P2 => [dot(sub(q, o), u), dot(sub(q, o), v)]);
  const both = clip(flat(a), flat(b));
  if (both.length < 3) return null;
  const size = area(both);
  if (size < patch) return null;
  const mid = both.reduce((s, q): P2 => [s[0] + q[0] / both.length, s[1] + q[1] / both.length], [0, 0]);
  const on = [0, 1, 2].map((k) => o[k]! + u[k]! * mid[0] + v[k]! * mid[1]) as V;
  const off = (b.d - dot(on, b.n)) / along;
  if (Math.abs(off) > apart) return null;
  const lift = Math.max(off, 0) + 0.002;
  return { area: size, apart: Math.abs(off), at: [0, 1, 2].map((k) => on[k]! + a.n[k]! * lift) as V };
}

/** Does a ray from here hit any face, from its front or from inside a closed body? */
export function blocked(from: V, dir: V, all: readonly Tri[]): boolean {
  for (const t of all) {
    const down = dot(dir, t.n);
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

/** From where the camera can be: anywhere around, and from low over a valley to straight above. */
const LOOKS: V[] = [0.4, 0.6, 0.9, 1.25].flatMap((up) => Array.from({ length: 12 }, (_, k): V => [Math.cos(k * 0.5236 + up) * Math.cos(up), Math.sin(up), Math.sin(k * 0.5236 + up) * Math.cos(up)]));

/** Can the camera see this place on a face that looks along `n`? */
export function seen(at: V, n: V, all: readonly Tri[]): boolean {
  return LOOKS.some((dir) => dot(dir, n) > 0.05 && !blocked(at, dir, all));
}
