/** What stands along the tracks of the trams: masts, the wire over each track and the buffers at the end. */
import { atan2 } from '../../core/exact';
import { ARCH } from '../archetypes';
import type { Item } from './fill';
import type { Line, Node } from './net';
import { along, dist, lengthOf, type Pts } from './shape';
import { bends, masts, railed, terminus, trackAt } from './tracks';

/** The paint of the masts. In a real city they are dark. */
const MAST = 0x3f6b62;
const DARK = 0x3b4046;

/** A curve is hung up in two pieces when it is this much longer than the straight way. */
const BENT = 1.02;

/** A piece of wire between two places. */
function wire(ax: number, az: number, bx: number, bz: number, hung: Item['hung'] = [ax, az, bx, bz]): Item {
  const d = dist(ax, az, bx, bz);
  return { arch: ARCH.tramwire, x: (ax + bx) / 2, z: (az + bz) / 2, yaw: atan2(bx - ax, bz - az), sx: 1, sy: 1, sz: d / ARCH.tramwire.d, tint: 0xffffff, hung };
}

/** A place `s` metres along a line and `o` beside it, with the direction there. */
function spot(l: Line, s: number, o: number): [number, number, number, number] {
  const [x, z, dx, dz] = along(l.pts, s);
  return [x - dz * o, z + dx * o, dx, dz];
}

/** A piece of wire over a line, and where it begins and ends, in metres along the line. */
export interface Span {
  readonly from: number;
  readonly to: number;
  readonly it: Item;
}

/** Where the masts beside the tracks of a line stand, on its right and on its left. Only a street that trams share with cars has them, see `poles`. */
export type Poles = readonly [right: readonly number[], left: readonly number[]];
/** A piece of the pavement on one side of a line that has to stay free: metres along the line, and half its length. */
export interface Kept {
  readonly side: number;
  readonly s: number;
  readonly half: number;
}
/** Metres from the middle of the road to a mast on the pavement. The length of its arm fits this. */
export const POLE = 6;
/** Metres between two masts at least, and so many it moves at a time to get out of the way. */
const CLOSE = 5;
const ASIDE = 0.5;

/**
 * Where the rails lie in the lane of the cars no mast can stand between them. Then there is one for each track, on the
 * pavement beside it. It keeps out of the way of stops and yards, and where there is no place for it the wire hangs
 * from the one before to the one after it. The first and the last one have their places.
 */
export function poles(l: Line, side: number, kept: readonly Kept[]): number[] {
  const all = masts(l);
  const free = (s: number): boolean => kept.every((k) => k.side !== side || Math.abs(k.s - s) > k.half);
  const out: number[] = [all[0]!];
  for (let k = 1; k < all.length - 1; k++) {
    const [from, to] = [out[out.length - 1]! + CLOSE, all[k + 1]! - CLOSE];
    for (let by = 0; from + by < to; by += ASIDE) {
      const s = [all[k]! - by, all[k]! + by].find((q) => q >= from && q <= to && free(q));
      if (s === undefined) continue;
      out.push(s);
      break;
    }
  }
  if (all.length > 1) out.push(all[all.length - 1]!);
  return out;
}

/** The wire over the track of one direction, from mast to mast. */
export function spans(l: Line, dir: number, beside: Poles | null = null): Span[] {
  const out: Span[] = [];
  if (!railed(l)) return out;
  const at = dir * trackAt(l);
  const all = beside ? beside[dir > 0 ? 0 : 1] : masts(l);
  // Trams leave a terminus on the track on which they came, and change over on the switch.
  const t = terminus(l, dir > 0);
  for (let k = 1; k < all.length; k++) {
    const from = all[k - 1]!;
    const to = all[k]!;
    let [o0, o1] = [at, at];
    if (t) {
      const mid = (from + to) / 2;
      const u = t.start ? mid : l.length - mid;
      if (u < t.near) continue;
      if (u < t.far) [o0, o1] = t.start ? [-at, at] : [at, -at];
    }
    const [ax, az] = spot(l, from, o0);
    const [bx, bz] = spot(l, to, o1);
    out.push({ from, to, it: wire(ax, az, bx, bz) });
  }
  return out;
}

/** Along a line. */
export function hang(l: Line, beside: Poles | null = null): Item[] {
  const out: Item[] = [];
  if (!railed(l)) return out;
  const tint = l.halts ? DARK : MAST;
  if (beside) {
    for (const side of [1, -1]) {
      for (const s of beside[side > 0 ? 0 : 1]) {
        // Further out where the track lies far from the middle: the arm reaches as far as ever.
        const [x, z, dx, dz] = spot(l, s, side * (l.profile === 'boulevard' ? trackAt(l) + POLE - 1.8 : POLE));
        const [hx, hz] = spot(l, s, side * trackAt(l));
        // It looks at the road, and holds the wire at the end of its arm.
        out.push({ arch: ARCH.wirepole, x, z, yaw: atan2(dz * side, -dx * side), sx: 1, sy: 1, sz: 1, tint, holds: [hx, hz] });
      }
    }
  } else for (const s of masts(l)) {
    const [x, z, dx, dz] = spot(l, s, 0);
    out.push({ arch: ARCH.trammast, x, z, yaw: atan2(dx, dz), sx: 1, sy: 1, sz: 1, tint });
  }
  // From mast to mast, on the right and then on the left. What is gone is remembered by its number, so the order stays.
  const [right, left] = [spans(l, 1, beside), spans(l, -1, beside)];
  let [a, b] = [0, 0];
  while (a < right.length || b < left.length) {
    const first = b >= left.length || (a < right.length && right[a]!.from <= left[b]!.from);
    out.push(first ? right[a++]!.it : left[b++]!.it);
  }
  for (const t of [terminus(l, true), terminus(l, false)]) {
    if (!t) continue;
    const f = t.start ? 1 : -1;
    const [x, z, dx, dz] = spot(l, t.start ? t.buffers - 0.6 : l.length - t.buffers + 0.6, -f * trackAt(l));
    out.push({ arch: ARCH.buffers, x, z, yaw: atan2(dx * f, dz * f), sx: 0.8, sy: 0.8, sz: 0.8, tint: 0xd9483b });
  }
  return out;
}

/** Over one way through a junction, in one piece or two. */
export function overhead(p: Pts): Item[] {
  const out: Item[] = [];
  const e = p.length;
  const add = (s0: number, s1: number): void => {
    const [ax, az] = along(p, s0);
    const [bx, bz] = along(p, s1);
    out.push(wire(ax, az, bx, bz, [p[0]!, p[1]!, p[e - 2]!, p[e - 1]!]));
  };
  const long = lengthOf(p);
  if (long < dist(p[0]!, p[1]!, p[e - 2]!, p[e - 1]!) * BENT) add(0, long);
  else {
    add(0, long / 2);
    add(long / 2, long);
  }
  return out;
}

/** Over a junction. */
export function hangOver(n: Node): Item[] {
  return bends(n).flatMap(overhead);
}
