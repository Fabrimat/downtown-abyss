/**
 * The streets of a real city meet at any angle, and there two flat pieces of the ground can end up on the same layer in
 * the same place. Both would fight for every pixel. Here the one that was painted first loses what the other one covers.
 */
import type { Pts } from './shape';

/** Numbers of a piece before its corners, and of its frame. See Painter. */
const HEAD = 5;
const FRAME = 9;
/** Square metres that two pieces may share: with different colours, and with the same one but patterns that do not fit together. */
const COLOURS = 0.01;
const PATTERNS = 0.4;
/** Smaller crumbs than this are left out. */
const CRUMB = 0.0005;

interface Piece {
  at: number;
  pts: Pts;
  /** Its convex outline, once somebody needs it. */
  edge?: Pts;
  frame: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** The part of a convex piece on one side of the line from (ax, az) to (bx, bz): inside of a piece with that edge if `sign` is 1. */
function half(p: Pts, ax: number, az: number, bx: number, bz: number, sign: 1 | -1): Pts {
  const out: Pts = [];
  const side = (k: number): number => ((p[k]! - ax) * (bz - az) - (p[k + 1]! - az) * (bx - ax)) * sign;
  for (let k = 0; k < p.length; k += 2) {
    const n = (k + 2) % p.length;
    const [u, v] = [side(k), side(n)];
    if (u >= 0) out.push(p[k]!, p[k + 1]!);
    if ((u > 0 && v < 0) || (u < 0 && v > 0)) out.push(p[k]! + ((p[n]! - p[k]!) * u) / (u - v), p[k + 1]! + ((p[n + 1]! - p[k + 1]!) * u) / (u - v));
  }
  return out.length < 6 ? [] : out;
}

/** Twice the area, below zero for corners the other way round. */
function twice(p: Pts): number {
  let sum = 0;
  for (let k = 0; k < p.length; k += 2) {
    const n = (k + 2) % p.length;
    sum += p[k]! * p[n + 1]! - p[n]! * p[k + 1]!;
  }
  return sum;
}

/** The convex outline. Two corners of a piece can lie almost in the same place, and then the edge between them points anywhere. */
function outline(p: Pts): Pts {
  const at: [number, number][] = [];
  for (let k = 0; k < p.length; k += 2) at.push([p[k]!, p[k + 1]!]);
  at.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = (list: readonly [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const q of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...chain(at), ...chain(at.reverse())].flat();
}

/** What two convex pieces have in common, and the convex parts of the first one beside that. */
function cut(a: Pts, b: Pts): [common: Pts, rest: Pts[]] {
  const sign = twice(b) < 0 ? 1 : -1;
  const rest: Pts[] = [];
  let left = a;
  for (let k = 0; k < b.length && left.length > 0; k += 2) {
    const n = (k + 2) % b.length;
    const edge = [b[k]!, b[k + 1]!, b[n]!, b[n + 1]!] as const;
    const beside = half(left, ...edge, sign === 1 ? -1 : 1);
    if (beside.length > 0) rest.push(beside);
    left = half(left, ...edge, sign);
  }
  return [left, rest];
}

/** Cuts the pieces of a chunk so that no two of them cover each other on one layer. Changes both lists. */
export function carve(polys: number[], frames: number[]): void {
  const layers = new Map<number, Piece[]>();
  let f = 0;
  for (let at = 0; at < polys.length; at += HEAD + polys[at]! * 2) {
    const pts = polys.slice(at + HEAD, at + HEAD + polys[at]! * 2);
    const q: Piece = { at, pts, frame: -1, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (let k = 0; k < pts.length; k += 2) {
      q.x0 = Math.min(q.x0, pts[k]!);
      q.x1 = Math.max(q.x1, pts[k]!);
      q.z0 = Math.min(q.z0, pts[k + 1]!);
      q.z1 = Math.max(q.z1, pts[k + 1]!);
    }
    if (frames[f] === at) {
      q.frame = f;
      f += FRAME;
    }
    const layer = polys[at + 1]!;
    const l = layers.get(layer);
    if (l) l.push(q);
    else layers.set(layer, [q]);
  }
  /** Do two pieces look different where they lie on each other, and how much of that is too much? */
  const most = (a: Piece, b: Piece): number => {
    if (polys[a.at + 2] !== polys[b.at + 2] || polys[a.at + 3] !== polys[b.at + 3]) return COLOURS;
    if (a.frame < 0 && b.frame < 0) return Infinity;
    if (a.frame < 0 || b.frame < 0) return PATTERNS;
    for (let k = 1; k < FRAME; k++) if (frames[a.frame + k] !== frames[b.frame + k]) return PATTERNS;
    return Infinity;
  };
  const instead = new Map<number, Pts[]>();
  for (const all of layers.values()) {
    for (let i = 0; i < all.length; i++) {
      const a = all[i]!;
      let parts = [a.pts];
      for (let j = i + 1; j < all.length; j++) {
        const b = all[j]!;
        if (a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0) continue;
        const much = most(a, b);
        if (much === Infinity) continue;
        b.edge ??= outline(b.pts);
        const { edge } = b;
        const cuts = parts.map((p) => cut(p, edge));
        if (cuts.reduce((n, [common]) => n + Math.abs(twice(common)) / 2, 0) < much) continue;
        parts = cuts.flatMap(([common, rest], k) => (common.length > 0 ? rest : [parts[k]!]));
      }
      if (parts[0] !== a.pts) instead.set(a.at, parts.filter((p) => Math.abs(twice(p)) / 2 > CRUMB));
    }
  }
  if (instead.size === 0) return;
  const old = polys.slice();
  const looks = frames.slice();
  polys.length = frames.length = 0;
  let g = 0;
  for (let at = 0; at < old.length; at += HEAD + old[at]! * 2) {
    const frame = looks[g] === at ? looks.slice(g + 1, (g += FRAME)) : null;
    for (const p of instead.get(at) ?? [old.slice(at + HEAD, at + HEAD + old[at]! * 2)]) {
      if (frame) frames.push(polys.length, ...frame);
      polys.push(p.length / 2, old[at + 1]!, old[at + 2]!, old[at + 3]!, old[at + 4]!, ...p);
    }
  }
}
