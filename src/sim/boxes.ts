/**
 * The ground that something covers, seen from above: a box with a direction. Its size comes from the row of the
 * thing in `archetypes.ts` and its scale and from nowhere else, so whatever moves, however long or narrow it is,
 * can be asked the same question: how far is it inside something else?
 */
import type { Obj } from './world';

export class Box {
  x = 0;
  z = 0;
  /** Where the front points to, with a length of 1. */
  fx = 0;
  fz = 1;
  /** Half of the width and half of the length. */
  hw = 0;
  hd = 0;
}

/** The ground under an object. One that has tipped over counts with its longest side, which is close enough. */
export function cover(o: Obj, out: Box): Box {
  const fx = 2 * (o.qx * o.qz + o.qw * o.qy);
  const fz = 1 - 2 * (o.qx * o.qx + o.qy * o.qy);
  const l = Math.sqrt(fx * fx + fz * fz);
  out.x = o.x;
  out.z = o.z;
  out.fx = l > 0.01 ? fx / l : 0;
  out.fz = l > 0.01 ? fz / l : 1;
  out.hw = (o.arch.w * o.sx) / 2;
  out.hd = (o.arch.d * o.sz) / 2;
  return out;
}

/** How far a circle around this place is in the box, in metres to the closest side. Nothing or less: it is not. */
export function sunk(b: Box, x: number, z: number, r: number): number {
  const dx = x - b.x;
  const dz = z - b.z;
  const f = dx * b.fx + dz * b.fz;
  const front = b.hd + r - (f < 0 ? -f : f);
  if (front <= 0) return front;
  const s = dx * b.fz - dz * b.fx;
  const side = b.hw + r - (s < 0 ? -s : s);
  return front < side ? front : side;
}

/** How far two boxes are inside each other: the shortest way apart in metres, or 0 when they do not touch. */
export function depth(a: Box, b: Box): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const reach = a.hw + a.hd + b.hw + b.hd;
  if (dx > reach || dx < -reach || dz > reach || dz < -reach) return 0;
  // Cosine and sine of the angle between them.
  const c = Math.abs(a.fx * b.fx + a.fz * b.fz);
  const s = Math.abs(a.fx * b.fz - a.fz * b.fx);
  let least = a.hd + b.hd * c + b.hw * s - Math.abs(dx * a.fx + dz * a.fz);
  if (least <= 0) return 0;
  let d = a.hw + b.hd * s + b.hw * c - Math.abs(dx * a.fz - dz * a.fx);
  if (d <= 0) return 0;
  if (d < least) least = d;
  d = b.hd + a.hd * c + a.hw * s - Math.abs(dx * b.fx + dz * b.fz);
  if (d <= 0) return 0;
  if (d < least) least = d;
  d = b.hw + a.hd * s + a.hw * c - Math.abs(dx * b.fz - dz * b.fx);
  if (d <= 0) return 0;
  return d < least ? d : least;
}
