/**
 * The railway as those who run on it need it: which line goes on where, where the two tracks
 * become one before a buffer stop, and where the stations are. Works on the nodes of the plan,
 * whose faces have to be there.
 */
import { hypot } from '../../core/exact';
import { smoothstep } from '../../core/math';
import { hash01 } from '../../core/rng';
import type { Face } from './face';
import { ROADS, type Line, type Node } from './net';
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

/** Radius of the curves that connect two railways. They leave the main line at a tangent. */
export const CURVE = 62;

/**
 * Where a train that comes along `line` can go at a node, the straightest way first. The order
 * in which the lines were made must not matter: two faces draw the lines at a border.
 */
export function ways(line: Line, node: Node): Line[] {
  const [, , ax, az] = along(line.pts, line.a === node ? 0 : line.length);
  const f = line.a === node ? -1 : 1;
  const out: { l: Line; c: number }[] = [];
  for (const l of node.lines) {
    if (l === line || l.kind !== 'rail') continue;
    const [, , bx, bz] = along(l.pts, l.a === node ? 0 : l.length);
    const c = (ax * bx + az * bz) * f * (l.a === node ? 1 : -1);
    if (c > 0.7) out.push({ l, c });
  }
  if (out.length > 1) out.sort((p, q) => (Math.abs(p.c - q.c) > 1e-4 ? q.c - p.c : p.l.id - q.l.id));
  return out.map((o) => o.l);
}

/** The railway that goes straight on at a node, for somebody who comes along `line`. */
export function onward(line: Line, node: Node): Line | null {
  return ways(line, node)[0] ?? null;
}

/** Do other railways cross here, or part? */
export function crossing(node: Node): boolean {
  let n = 0;
  for (const l of node.lines) if (l.kind === 'rail') n++;
  return n > 2;
}

/**
 * What a train has to have for itself before it enters: all crossings and switches of a site
 * together, or else a buffer stop alone. A number, because nodes are made anew when the
 * city around them is forgotten.
 */
export function zone(node: Node): number {
  return crossing(node) ? -1 - Math.floor(node.id / 16384) : node.id;
}

const radii = new WeakMap<Line, number>();
/** Over this many metres a bend is measured, so that the corners of a polyline do not count. */
const CHORD = 14;

/** The smallest radius of a line, Infinity if it is straight. */
export function radius(line: Line): number {
  let r = radii.get(line);
  if (r !== undefined) return r;
  r = Infinity;
  for (let s = CHORD; s < line.length; s += CHORD) {
    const [, , ax, az] = along(line.pts, s - CHORD);
    const [, , bx, bz] = along(line.pts, s);
    const turn = Math.abs(ax * bz - az * bx);
    if (turn > 0.02) r = Math.min(r, CHORD / turn);
  }
  radii.set(line, r);
  return r;
}

/** Metres from an end of a line to the buffer stop beyond it. Infinity if that is far away. Builds the faces it needs. */
export function buffer(plan: Plan, line: Line, node: Node, reach = MERGED): number {
  let d = 0;
  let l = line;
  let n = node;
  if (line.layout?.end) return Infinity;
  while (d < reach) {
    plan.around(n.x - 1, n.z - 1, n.x + 1, n.z + 1);
    const next = onward(l, n);
    // Where the tracks fan out at the end there is a buffer stop for each of them.
    if (!next || next.layout?.end) return next ? Infinity : d;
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

/** Length of a line that has room for a stop, and metres from the middle of a stop to the end of its line. */
const SHORTEST = 54;
const NEAREST = PLATFORM + 12;
/** Half the depth of a platform. */
const DEEP = 1.5;

/** Would platforms at this place on a line stand on the bed of another railway, its curves and switches included? */
function crowded(plan: Plan, line: Line, s: number): boolean {
  const [x, z, dx, dz] = along(line.pts, s);
  const wide = PLATFORM_AT + DEEP;
  // No bed is wider than that of a large station.
  const far = hypot(PLATFORM, wide) + 26;
  for (const f of plan.around(x - far, z - far, x + far, z + far)) {
    for (const o of f.net.lines) {
      if (o === line || o.id === line.id || o.kind !== 'rail') continue;
      for (let t = 0; ; t = Math.min(t + 3, o.length)) {
        const [px, pz] = along(o.pts, t);
        const u = Math.max(0, Math.abs((px - x) * dx + (pz - z) * dz) - PLATFORM);
        const v = Math.max(0, Math.abs((pz - z) * dx - (px - x) * dz) - wide);
        if (hypot(u, v) < o.half + 0.5) return true;
        if (t >= o.length) break;
      }
    }
  }
  return false;
}

/** Does a street cross the railway here, with pavements on which people come? */
function street(n: Node): boolean {
  return n.lines.filter((l) => ROADS[l.kind] && l.kind !== 'lane').length > 1;
}

/** So many metres of paved way may lead along the tracks from a street to the platforms. */
const WAY = 36;

/** The paved way to the platforms of a small stop at `s`, from the nearest street that crosses the tracks: from there, and to there. */
export function footway(l: Line, s: number): [number, number] | null {
  const a = street(l.a) ? s - PLATFORM : Infinity;
  const b = street(l.b) ? l.length - s - PLATFORM : Infinity;
  if (Math.min(a, b) > WAY) return null;
  return a <= b ? [0, s - PLATFORM + 1] : [s + PLATFORM - 1, l.length];
}

/** The place for a stop that is nearest to a street: straight, and clear of all other tracks. Null if there is none. */
function berth(plan: Plan, l: Line): number | null {
  for (let k = 0; ; k++) {
    const d = NEAREST + Math.floor(k / 2) * 3;
    if (d > l.length - NEAREST || d - PLATFORM > WAY) return null;
    const s = k % 2 ? l.length - d : d;
    if (!footway(l, s)) continue;
    const [x, z, dx, dz] = along(l.pts, s);
    let straight = true;
    for (const e of [-PLATFORM - 1, PLATFORM + 1]) {
      const [px, pz] = along(l.pts, s + e);
      if (Math.abs((px - x) * dz - (pz - z) * dx) > 0.35) straight = false;
    }
    if (straight && !crowded(plan, l, s)) return s;
  }
}

/** Lines of a face with a station, and where on them it is. The best of each face, if the place is worth one. */
export function stations(plan: Plan, f: Face): [line: Line, s: number][] {
  // Nobody gets on or off in a goods yard.
  const large = f.net.lines.filter((l) => l.layout && !l.layout.goods);
  if (large.length > 0) return large.map((l) => [l, l.length / 2]);
  let best: [Line, number] | null = null;
  let score = 0;
  for (const l of f.net.lines) {
    if (l.kind !== 'rail' || l.length < SHORTEST || l.layout) continue;
    const s = berth(plan, l);
    if (s === null || buffer(plan, l, l.a, 60) < 60 || buffer(plan, l, l.b, 60) < 60) continue;
    const [x, z] = along(l.pts, s);
    const v = plan.macro.density(x, z) + 0.2 * hash01(plan.seed, Math.floor(l.id / 16384) % 4294967296, l.id % 16384, 730);
    if (v > score) {
      score = v;
      best = [l, s];
    }
  }
  return best && score > 0.3 ? [best] : [];
}
