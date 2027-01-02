/**
 * A lid is wide and flat, so the eight corners of a box are not enough to hold it: with one corner
 * over the hole nothing carried its middle, and it sank into the street beside it. Here it rests on
 * whatever is under it that is not the opening, and no part of it goes below that.
 */
import { damp } from '../core/math';
import type { Body, HoleShape } from './bodies';

/** How steeply it tips over the rim, in radians, and how fast it lies down again, in radians per second. */
const STEEPEST = 1.25;
const SETTLE = 5;
/** Rings of the disc where the ground is looked at, as shares of its radius. */
const RINGS = [1, 0.66, 0.33] as const;

/**
 * Height of the middle of the underside of a disc whose upward direction is `u`: `hy` above the
 * surface, and higher where that would put a part of it into the ground.
 */
export function loadBase(surface: (x: number, z: number) => number, x: number, z: number, hy: number, radius: number, ux: number, uy: number, uz: number): number {
  let base = surface(x, z) + hy;
  for (const share of RINGS) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dx = Math.cos(a) * radius * share;
      const dz = Math.sin(a) * radius * share;
      base = Math.max(base, surface(x + dx, z + dz) + (ux * dx + uz * dz) / uy);
    }
  }
  return base;
}

/**
 * One step of a lid on dry land, in ground space, where the street is at 0. Its speed is already set.
 * It stays flat until the hole has it, and then tips about the line where the rim crosses it: what is
 * over the opening goes down, and what is over the street goes up.
 */
export function stepLid(b: Body, dt: number, hole: HoleShape): void {
  const o = b.obj;
  const radius = o.sx;
  // Base middle, from the centre of mass and the way it is turned now.
  let x = b.px - 2 * (o.qx * o.qy - o.qw * o.qz) * b.hy;
  let y = b.py - (1 - 2 * (o.qx * o.qx + o.qz * o.qz)) * b.hy;
  let z = b.pz - 2 * (o.qy * o.qz + o.qw * o.qx) * b.hy;
  const caught = b.caught >= 0;
  if (!caught && b.tow <= 0) {
    const keep = 1 - damp(3, dt);
    b.vx *= keep;
    b.vz *= keep;
  }
  x += b.vx * dt;
  y += b.vy * dt;
  z += b.vz * dt;
  const d = Math.hypot(hole.x - x, hole.z - z);
  if (d > 0.05) {
    b.ux = (hole.x - x) / d;
    b.uz = (hole.z - z) / d;
  }
  b.tip = caught ? Math.min(STEEPEST, b.tip + (2.2 / (1 + b.hy * 0.12)) * dt) : Math.max(0, b.tip - SETTLE * dt);
  // A lid that is wider than the hole still has to get through.
  const R = Math.max(hole.r, radius * 1.1);
  // Once it is in, the shaft has it. Until then: how far toward the hole does the part over the street reach?
  if (!b.eaten && d + radius > R) {
    const reach = Math.abs(d - radius) >= R ? radius : (d * d + radius * radius - R * R) / (2 * d);
    const floor = reach * Math.sin(b.tip);
    if (y < floor) {
      y = floor;
      b.vy = Math.max(0, b.vy);
    }
  }
  const s = Math.sin(b.tip / 2);
  const c = Math.cos(b.tip / 2);
  // First the yaw that it had, then the lean, toward the hole.
  const ys = Math.sin(b.yaw / 2);
  const yc = Math.cos(b.yaw / 2);
  const ax = b.uz * s;
  const az = -b.ux * s;
  o.qx = ax * yc - az * ys;
  o.qy = c * ys;
  o.qz = az * yc + ax * ys;
  o.qw = c * yc;
  b.wx = b.wy = b.wz = 0;
  b.px = x + 2 * (o.qx * o.qy - o.qw * o.qz) * b.hy;
  b.py = y + (1 - 2 * (o.qx * o.qx + o.qz * o.qz)) * b.hy;
  b.pz = z + 2 * (o.qy * o.qz + o.qw * o.qx) * b.hy;
}
