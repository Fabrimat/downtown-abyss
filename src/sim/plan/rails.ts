/**
 * The railway as those who run on it need it: which line goes on where, where the two tracks
 * become one before a buffer stop, and where the stations are. Works on the nodes of the plan,
 * whose faces have to be there.
 */
import { smoothstep } from '../../core/math';
import { hash01 } from '../../core/rng';
import type { Face } from './face';
import type { Line, Node } from './net';
import type { Plan } from './plan';
import { along } from './shape';

/** Metres between the middle of the line and the middle of each track. */
export const TRACK = 2.3;
/** Before a buffer stop there is one track for as long as the longest train that turns back. */
export const SINGLE = 80;
const MERGED = 116;
/** Half of the length of a platform, and how far its middle is from the middle of the line. */
export const PLATFORM = 15;
export const PLATFORM_AT = 6.4;

/** The railway that goes straight on at a node, for somebody who comes along `line`. */
export function onward(line: Line, node: Node): Line | null {
  const [, , ax, az] = along(line.pts, line.a === node ? 0 : line.length);
  const f = line.a === node ? -1 : 1;
  for (const l of node.lines) {
    if (l === line || l.kind !== 'rail') continue;
    const [, , bx, bz] = along(l.pts, l.a === node ? 0 : l.length);
    if ((ax * bx + az * bz) * f * (l.a === node ? 1 : -1) > 0.7) return l;
  }
  return null;
}

/** Do other railways cross here? */
export function crossing(node: Node): boolean {
  let n = 0;
  for (const l of node.lines) if (l.kind === 'rail') n++;
  return n > 2;
}

/** Metres from an end of a line to the buffer stop beyond it. Infinity if that is far away. Builds the faces it needs. */
export function buffer(plan: Plan, line: Line, node: Node, reach = MERGED): number {
  let d = 0;
  let l = line;
  let n = node;
  while (d < reach) {
    plan.around(n.x - 1, n.z - 1, n.x + 1, n.z + 1);
    const next = onward(l, n);
    if (!next) return d;
    d += next.length;
    n = next.a === n ? next.b : next.a;
    l = next;
  }
  return Infinity;
}

/** How far apart the tracks are at a place on a line: 1 as usual, 0 where there is only one. */
export function apart(line: Line, s: number, a: number, b: number): number {
  const d = Math.min(a + s, b + line.length - s);
  return d >= MERGED ? 1 : smoothstep(SINGLE, MERGED, d);
}

/** Lines of a face with a station in the middle. The best of each face, if the place is worth one. */
export function stations(plan: Plan, f: Face): Line[] {
  let best: Line | null = null;
  let score = 0;
  for (const l of f.net.lines) {
    if (l.kind !== 'rail' || l.length < 54) continue;
    const mid = l.length / 2;
    const [x, z, dx, dz] = along(l.pts, mid);
    let straight = true;
    for (const s of [-PLATFORM - 1, PLATFORM + 1]) {
      const [px, pz] = along(l.pts, mid + s);
      if (Math.abs((px - x) * dz - (pz - z) * dx) > 0.35) straight = false;
    }
    if (!straight || buffer(plan, l, l.a, 60) < 60 || buffer(plan, l, l.b, 60) < 60) continue;
    const v = plan.macro.density(x, z) + 0.2 * hash01(plan.seed, Math.floor(l.id / 16384) % 4294967296, l.id % 16384, 730);
    if (v > score) {
      score = v;
      best = l;
    }
  }
  return best && score > 0.3 ? [best] : [];
}
