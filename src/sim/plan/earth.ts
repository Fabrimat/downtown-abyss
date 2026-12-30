/**
 * The earth under a motorway. It lies a little above the land, and rises to a dam before everything it crosses: roads,
 * tracks, water and ways for cycles go on below, where the dam leaves a gap for them. So the ground is all that the
 * hole, the cars and the camera have to know, and only the gap needs a bridge, see spans.ts.
 *
 * Works on distances alone and never asks how high the land is, so every chunk finds the same without its neighbours.
 */
import { ROADS, rampEnd, type Line, type Node } from './net';
import { along } from './shape';

/** Half of the level ground on top: two carriageways with their hard shoulders. The slopes begin there. */
export const PLATFORM = 13;
/** The same where there is a service area. */
export const BROAD = 52;
/** The same of a ramp. */
export const RAMPED = 4;
/** Metres above the land out in the open, and over whatever it crosses. The wire of a tram fits below. */
const LOW = 1.2;
export const HIGH = 6.5;
/** So far from a crossing it is still as high, and so many metres it takes to come down. */
const TOP = 34;
const FALL = 116;
/** Steepness of the slopes beside it, and of the end of the dam in front of a gap. */
const SIDE = 0.5;
const FACE = 0.6;
/**
 * The land is measured every few metres and flat in between, so the slope beside the road begins further out than the
 * road ends: else its edges would hang down.
 */
const SHELF = PLATFORM + 3.5;
/** Free ground beside a road, a track, water or a way for cycles, from its edge to the foot of the dam. */
const CLEAR = 4.2;
/** An expressway goes on level ground where a motorway passes over it: so far, and back up over so many metres. */
const UNDER = 34;
const BACK = 60;
/** A ramp climbs this much for every metre away from the road. */
const CLIMB = 0.05;
const STREET = 6;
/** Around whatever a motorway crosses the land is level, so far, and below a viaduct. */
export const LEVEL = 40;
/** A slab goes on from the end of a bridge as flat as the deck, and the road comes down behind it: over so many metres at least. */
export const SLAB = 11;
const AFTER = SLAB + 9;
const GENTLE = 76;
/** Along the dam from where it has its full height to level ground. Decks reach a little further. */
export const FOOT = HIGH / FACE + 1;
/** Length of a bridge from one pier to the next, and the most of them on either side of what a viaduct crosses. */
export const SPAN = 20;
const MOST = 3;
/** So much of a motorway stays on the ground between a viaduct and the ramps at the other end of a line. */
const MERGE = 130;
/** From the middle of a motorway and of a ramp to where the land is as it was, wherever that is. */
export const TOE = SHELF + HIGH / SIDE;
export const RAMP_TOE = RAMPED + LOW / SIDE;

/** What there is around a chunk. */
export interface Earth {
  /** ax, az, bx, bz, 1 for an expressway: pieces of motorways. */
  fast: number[];
  /** ax, az, bx, bz, and where it leaves the road: pieces of ramps. */
  ramps: number[];
  /** x, z, 1 where an expressway goes through below, metres from there to the ends of a viaduct or 0, and to where the road has to be level at least: places where something crosses. */
  over: number[];
  /** ax, az, bx, bz, half of the width: what crosses there. */
  below: number[];
  /** x, z, and the way in: mouths of tunnels. */
  mouths: number[];
  /** ax, az, bx, bz: pieces of motorways with service areas. */
  wide: number[];
  /** ax, az, bx, bz, metres: so far around these pieces the land is level. */
  flat: number[];
}

export const bare = (): Earth => ({ fast: [], ramps: [], over: [], below: [], mouths: [], wide: [], flat: [] });

/**
 * The foot of the mountain around the mouth of a tunnel. It begins so far in front of it on both sides of the road, rises
 * gently, stays that high until the mountain itself is higher, and runs out slowly to the sides.
 */
const FRONT = 18;
const GROWS = 0.25;
const COVER = 13;
const REACHES = 70;
const ASIDE = 24;
const SPREADS = 0.26;
/** The land reaches the roof of the tunnel so far behind the mouth, where nobody sees the road any more. */
const RISES = 12;
const ROOF = 2;
/** The bank beside the road: where it begins, and how steep it is before the mouth and behind it, where the wings of the front hide it. */
const BESIDE = 15.5;
const BANK = 0.32;
const WALL = 1.6;
/** The slopes go on below the road, until there is no land any more that could lie lower. */
const DEEP = 24;

/** Metres that the ground lies above the road at the mouth of a tunnel at least, or -Infinity where that says nothing. */
export function hood(m: readonly number[], k: number, x: number, z: number): number {
  const dx = x - m[k]!;
  const dz = z - m[k + 1]!;
  const u = dx * m[k + 2]! + dz * m[k + 3]!;
  if (u < -FRONT - DEEP / GROWS || u > 124) return -Infinity;
  const v = Math.abs(dz * m[k + 2]! - dx * m[k + 3]!);
  if (v > 110) return -Infinity;
  const hill = Math.min(COVER, (u + FRONT) * GROWS, COVER - (u - REACHES) * SPREADS, COVER - (v - ASIDE) * SPREADS);
  const steep = BANK + (WALL - BANK) * Math.min(1, Math.max(0, (u + 4) / 6));
  return Math.min(hill, Math.max((u - RISES) * ROOF, (v - BESIDE) * steep));
}

/** Does a tunnel begin at this node? */
export const opens = (n: Node): boolean => n.lines.some((l) => l.tunnel) && n.lines.some((l) => l.kind === 'fast' && !l.tunnel);

/** Goes through below a motorway? */
const passes = (l: Line): boolean => ROADS[l.kind] || l.kind === 'rail' || l.kind === 'river' || l.kind === 'route';

/** The line that goes on below at this node of a motorway or an expressway, or null if nothing does. */
export function crosser(n: Node, rank: Line['fast']): Line | null {
  if (n.lines.some((l) => l.tunnel)) return null;
  return n.lines.find((l) => passes(l)) ?? (rank === 'motorway' ? n.lines.find((l) => l.fast === 'expressway') : undefined) ?? null;
}

/** Half of the ground that stays free around the middle of what crosses. */
export const gapOf = (l: Line): number => (l.kind === 'fast' ? PLATFORM : l.half) + CLEAR;

/**
 * Metres from what a motorway crosses to the ends of the viaduct there, or 0 where the ordinary bridge is enough. Over
 * water, and here and there over a track or a lane, the dam gives way to a row of piers. Never at the border of a
 * field, where nobody can tell yet how the road goes on.
 */
export function valley(n: Node): number {
  const fast = n.lines.filter((l) => l.kind === 'fast');
  const [a, b] = fast;
  if (!a || !b || fast.length > 2 || a.fast !== b.fast || a.last || b.last || n.lines.some((l) => l.kind === 'link' || l.kind === 'ramp')) return 0;
  const c = crosser(n, a.fast);
  if (!c || (c.kind !== 'river' && Math.abs(Math.floor(n.x) + Math.floor(n.z)) % 3 > 0)) return 0;
  let room = Infinity;
  for (const l of fast) {
    const far = l.a === n ? l.b : l.a;
    room = Math.min(room, l.length / 2, far.lines.some((q) => q.kind === 'ramp') ? l.length - MERGE : Infinity);
  }
  // The first pier stands beside what is crossed, wherever that lets it.
  const first = 2 * (gapOf(c) + FOOT);
  const n1 = Math.min(MOST, Math.floor((room - first) / SPAN));
  return n1 > 0 ? first + n1 * SPAN : 0;
}

/**
 * Metres along a line from what crosses it to the end of an ordinary bridge. Whatever crosses at an angle takes more of
 * the way, and most of it at one of the edges.
 */
export function clears(l: Line, start: boolean, c: Line): readonly [end: number, sin: number] {
  const n = start ? l.a : l.b;
  const [, , ux, uz] = along(l.pts, start ? 0 : l.length);
  const [, , vx, vz] = along(c.pts, c.a === n ? 0 : c.length);
  const sin = Math.max(0.5, Math.abs(ux * vz - uz * vx));
  return [(gapOf(c) + FOOT + PLATFORM * Math.abs(ux * vx + uz * vz)) / sin, sin];
}

/** Adds what a line does to the ground around it. */
export function collect(l: Line, to: Earth, seen: Set<Node>): void {
  const p = l.pts;
  if (l.kind === 'ramp') {
    const road = rampEnd(l, 'link') ?? l.a;
    for (let k = 2; k < p.length; k += 2) to.ramps.push(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!, road.x, road.z);
    return;
  }
  if (l.tunnel) {
    for (const n of [l.a, l.b]) {
      if (!opens(n)) continue;
      const [x, z, dx, dz] = along(p, n === l.a ? 0 : l.length);
      const f = n === l.a ? 1 : -1;
      to.mouths.push(x, z, dx * f, dz * f);
    }
    return;
  }
  if (l.service) {
    for (let k = 2; k < p.length; k += 2) {
      to.wide.push(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!);
      to.flat.push(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!, BROAD + 10);
    }
  }
  for (let k = 2; k < p.length; k += 2) to.fast.push(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!, l.fast === 'expressway' ? 1 : 0);
  for (const n of [l.a, l.b]) {
    if (seen.has(n)) continue;
    const motorway = n.lines.some((q) => q.fast === 'motorway');
    const c = crosser(n, motorway ? 'motorway' : 'expressway');
    if (!c) continue;
    seen.add(n);
    const far = valley(n);
    for (const q of far > 0 ? n.lines : []) {
      if (q.kind !== 'fast') continue;
      for (let s = 0; s < far; s += 12) {
        const [ax, az] = along(q.pts, q.a === n ? s : q.length - s);
        const [bx, bz] = along(q.pts, q.a === n ? s + 12 : q.length - s - 12);
        to.flat.push(ax, az, bx, bz, LEVEL);
      }
    }
    let end = far;
    for (const q of n.lines) if (q.kind === 'fast' && !q.tunnel && (!motorway || q.fast === 'motorway')) end = Math.max(end, clears(q, q.a === n, c)[0]);
    to.over.push(n.x, n.z, c.kind === 'fast' ? 1 : 0, far, Math.max(TOP, end + AFTER));
    for (const q of n.lines) {
      if (q.kind !== c.kind) continue;
      // Not all of it, only as far as the dam reaches.
      const start = q.a === n;
      let [x, z] = [n.x, n.z];
      for (let s = 8; ; s += 8) {
        const at = Math.min(s, q.length);
        const [bx, bz] = along(q.pts, start ? at : q.length - at);
        to.below.push(x, z, bx, bz, gapOf(q));
        [x, z] = [bx, bz];
        if (at === q.length || s >= 64) break;
      }
    }
  }
}

/** Distance to a piece of a line. */
function off(ax: number, az: number, bx: number, bz: number, x: number, z: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l = dx * dx + dz * dz;
  const t = l > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  const ex = ax + dx * t - x;
  const ez = az + dz * t - z;
  return Math.sqrt(ex * ex + ez * ez);
}

/** Metres that the ground at a place lies above the land. */
export function lift(e: Earth, x: number, z: number): number {
  let y = 0;
  const f = e.fast;
  let motorway = Infinity;
  let expressway = Infinity;
  for (let k = 0; k < f.length; k += 5) {
    const d = off(f[k]!, f[k + 1]!, f[k + 2]!, f[k + 3]!, x, z);
    if (f[k + 4]) expressway = Math.min(expressway, d);
    else motorway = Math.min(motorway, d);
  }
  // Beside a service area the level ground goes on.
  for (let k = 0; k < e.wide.length; k += 4) motorway = Math.min(motorway, Math.max(0, off(e.wide[k]!, e.wide[k + 1]!, e.wide[k + 2]!, e.wide[k + 3]!, x, z) - BROAD + PLATFORM));
  if (Math.min(motorway, expressway) < TOE) {
    // How far it is to a place where something goes through, and to one where a motorway passes above.
    let high = 0;
    let under = UNDER + BACK;
    let open = Infinity;
    for (let k = 0; k < e.over.length; k += 5) {
      const d = off(e.over[k]!, e.over[k + 1]!, e.over[k]!, e.over[k + 1]!, x, z);
      const far = e.over[k + 3]!;
      // As level as the slab that lies there, and then down in what is left of the way.
      const from = e.over[k + 4]!;
      high = Math.max(high, Math.min(1, 1 - (d - from) / Math.max(TOP + FALL - from, GENTLE)));
      if (far > 0) open = Math.min(open, Math.max(0, d - far + FOOT) * FACE);
      if (e.over[k + 2]) under = Math.min(under, d);
    }
    const top = LOW + (HIGH - LOW) * high;
    if (motorway < Infinity) y = Math.max(y, top - Math.max(0, motorway - SHELF) * SIDE);
    if (expressway < Infinity) y = Math.max(y, top * Math.min(1, Math.max(0, (under - UNDER) / BACK)) - Math.max(0, expressway - SHELF) * SIDE);
    y = Math.min(y, open);
    const b = e.below;
    for (let k = 0; k < b.length && y > 0; k += 5) y = Math.min(y, Math.max(0, off(b[k]!, b[k + 1]!, b[k + 2]!, b[k + 3]!, x, z) - b[k + 4]!) * FACE);
  }
  const r = e.ramps;
  for (let k = 0; k < r.length; k += 6) {
    const d = off(r[k]!, r[k + 1]!, r[k + 2]!, r[k + 3]!, x, z);
    if (d > RAMPED + LOW / SIDE) continue;
    const away = off(r[k + 4]!, r[k + 5]!, r[k + 4]!, r[k + 5]!, x, z);
    y = Math.max(y, Math.min(LOW, Math.max(0, away - STREET) * CLIMB) - Math.max(0, d - RAMPED) * SIDE);
  }
  return Math.max(0, y);
}
