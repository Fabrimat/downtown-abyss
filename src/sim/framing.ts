/**
 * Where a camera has to stand so that a building and the hole are in the picture together. It looks north and down by
 * a given angle, and moves as little as possible: what is in the picture already changes nothing.
 */
import { clamp } from '../core/math';

/** Slopes of the edges of the picture, from the middle: to both sides, up and down. Less than the real ones leaves a margin. */
export interface Edges {
  side: number;
  up: number;
  down: number;
}

/** A place or an offset, in metres. */
export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** A box around something, turned like its front. */
export interface Box {
  /** Which way its front looks, as the yaw of a thing. */
  front: number;
  /** The middle, and half of its size across the front and from there to the back. */
  x: number;
  z: number;
  wide: number;
  deep: number;
  /** Its foot and its top, as heights in the world. */
  low: number;
  high: number;
  /** Corners of everything it is made of, as x, y and z in turn. A tower at one end does not make the other end as high. */
  points: number[];
}

/** The eight corners of something that stands on the ground, turned by `yaw`, added to a list. */
export function corners(out: number[], x: number, z: number, yaw: number, wide: number, deep: number, low: number, high: number): number[] {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  for (let k = 0; k < 8; k++) {
    const u = k & 1 ? wide : -wide;
    const v = k & 2 ? deep : -deep;
    out.push(x + u * cos + v * sin, k & 4 ? high : low, z + v * cos - u * sin);
  }
  return out;
}

/** Nothing comes closer to the camera than this part of the way to the hole. */
const CLOSE = 0.3;

/** What the points of a set ask of the camera, seen along its axes: `a` to the right, `b` up, `c` ahead. */
class Need {
  left = Infinity;
  right = -Infinity;
  bottom = Infinity;
  top = -Infinity;
  near = Infinity;

  constructor(readonly e: Edges) {}

  add(a: number, b: number, c: number): void {
    const { side, up, down } = this.e;
    this.left = Math.min(this.left, a + side * c);
    this.right = Math.max(this.right, a - side * c);
    this.bottom = Math.min(this.bottom, b + down * c);
    this.top = Math.max(this.top, b - up * c);
    this.near = Math.min(this.near, c);
  }

  /** As far ahead as the camera can be with these at its right and upper edges and the others at its left and lower ones. */
  ahead(o: Need): number {
    return Math.min((o.left - this.right) / (this.e.side + o.e.side), (o.bottom - this.top) / (this.e.up + o.e.down), this.near / (1 - CLOSE));
  }
}

/**
 * `usual` is where the camera would be, and `points` are x, y and z in turn: all of it from the hole, with the camera
 * looking north. The building stays within the edges `e`, and `room` metres around the hole within `free`. Writes the
 * place into `out`, and returns how far from the hole it is along its line of sight.
 */
export function frame(points: readonly number[], room: number, pitch: number, e: Edges, free: Edges, usual: Spot, out: Spot): number {
  const [sin, cos] = [Math.sin(pitch), Math.cos(pitch)];
  const all = new Need(e);
  const hole = new Need(free);
  for (let k = 0; k < 4; k++) {
    const z = k < 2 ? 0 : room * (k * 2 - 5);
    hole.add(k < 2 ? room * (k * 2 - 1) : 0, -z * sin, -z * cos);
  }
  for (let k = 0; k < points.length; k += 3) {
    const y = points[k + 1]!;
    const z = points[k + 2]!;
    all.add(points[k]!, y * cos - z * sin, -y * sin - z * cos);
  }
  const c = Math.min(all.ahead(all), all.ahead(hole), hole.ahead(all), hole.ahead(hole), -usual.y * sin - usual.z * cos);
  const a = clamp(usual.x, Math.max(all.right + e.side * c, hole.right + free.side * c), Math.min(all.left - e.side * c, hole.left - free.side * c));
  const b = clamp(usual.y * cos - usual.z * sin, Math.max(all.top + e.up * c, hole.top + free.up * c), Math.min(all.bottom - e.down * c, hole.bottom - free.down * c));
  out.x = a;
  out.y = b * cos - c * sin;
  out.z = -b * sin - c * cos;
  return -c;
}

/** The area that all points together take up for a camera at `from`, as the product of the slopes across and up. */
export function cover(points: readonly number[], pitch: number, from: Spot): number {
  const [sin, cos] = [Math.sin(pitch), Math.cos(pitch)];
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let k = 0; k < points.length; k += 3) {
    const x = points[k]! - from.x;
    const y = points[k + 1]! - from.y;
    const z = points[k + 2]! - from.z;
    const c = Math.max(0.1, -y * sin - z * cos);
    left = Math.min(left, x / c);
    right = Math.max(right, x / c);
    bottom = Math.min(bottom, (y * cos - z * sin) / c);
    top = Math.max(top, (y * cos - z * sin) / c);
  }
  return (right - left) * (top - bottom);
}
