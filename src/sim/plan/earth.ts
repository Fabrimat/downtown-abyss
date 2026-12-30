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
/** Free ground beside a road, a track, water or a way for cycles, from its edge to the foot of the dam. */
const CLEAR = 4.2;
/** An expressway goes on level ground where a motorway passes over it: so far, and back up over so many metres. */
const UNDER = 34;
const BACK = 60;
/** A ramp climbs this much for every metre away from the road. */
const CLIMB = 0.05;
const STREET = 6;
/** Nothing further away than this matters to a place. */
export const NEAR = TOP + FALL;
/** From the middle of a motorway and of a ramp to where the land is as it was, wherever that is. */
export const TOE = PLATFORM + HIGH / SIDE;
export const RAMP_TOE = RAMPED + LOW / SIDE;

/** What there is around a chunk. */
export interface Earth {
  /** ax, az, bx, bz, 1 for an expressway: pieces of motorways. */
  fast: number[];
  /** ax, az, bx, bz, and where it leaves the road: pieces of ramps. */
  ramps: number[];
  /** x, z, 1 where an expressway goes through below: places where something crosses. */
  over: number[];
  /** ax, az, bx, bz, half of the width: what crosses there. */
  below: number[];
}

export const bare = (): Earth => ({ fast: [], ramps: [], over: [], below: [] });

/** Goes through below a motorway? */
const passes = (l: Line): boolean => ROADS[l.kind] || l.kind === 'rail' || l.kind === 'river' || l.kind === 'route';

/** The line that goes on below at this node of a motorway or an expressway, or null if nothing does. */
export function crosser(n: Node, rank: Line['fast']): Line | null {
  return n.lines.find((l) => passes(l)) ?? (rank === 'motorway' ? n.lines.find((l) => l.fast === 'expressway') : undefined) ?? null;
}

/** Half of the ground that stays free around the middle of what crosses. */
export const gapOf = (l: Line): number => (l.kind === 'fast' ? PLATFORM : l.half) + CLEAR;

/** Adds what a line does to the ground around it. */
export function collect(l: Line, to: Earth, seen: Set<Node>): void {
  const p = l.pts;
  if (l.kind === 'ramp') {
    const road = rampEnd(l, 'link') ?? l.a;
    for (let k = 2; k < p.length; k += 2) to.ramps.push(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!, road.x, road.z);
    return;
  }
  for (let k = 2; k < p.length; k += 2) to.fast.push(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!, l.fast === 'expressway' ? 1 : 0);
  for (const n of [l.a, l.b]) {
    if (seen.has(n)) continue;
    const motorway = n.lines.some((q) => q.fast === 'motorway');
    const c = crosser(n, motorway ? 'motorway' : 'expressway');
    if (!c) continue;
    seen.add(n);
    to.over.push(n.x, n.z, c.kind === 'fast' ? 1 : 0);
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
  if (Math.min(motorway, expressway) < PLATFORM + HIGH / SIDE) {
    // How far it is to a place where something goes through, and to one where a motorway passes above.
    let over = NEAR;
    let under = UNDER + BACK;
    for (let k = 0; k < e.over.length; k += 3) {
      const d = off(e.over[k]!, e.over[k + 1]!, e.over[k]!, e.over[k + 1]!, x, z);
      over = Math.min(over, d);
      if (e.over[k + 2]) under = Math.min(under, d);
    }
    const top = LOW + (HIGH - LOW) * Math.min(1, Math.max(0, 1 - (over - TOP) / FALL));
    if (motorway < Infinity) y = Math.max(y, top - Math.max(0, motorway - PLATFORM) * SIDE);
    if (expressway < Infinity) y = Math.max(y, top * Math.min(1, Math.max(0, (under - UNDER) / BACK)) - Math.max(0, expressway - PLATFORM) * SIDE);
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
