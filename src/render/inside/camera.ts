/** Where the eye stands inside a building: looking north as over the city, and farther off as the hole grows. */
import type { PerspectiveCamera } from 'three';
import { clamp } from '../../core/math';
import type { Floor, Rect, Spot } from '../../sim/inside/layout';
import { INSIDE } from '../../sim/inside/numbers';

/** Degrees below the horizon, and degrees from the top of the picture to the bottom. */
export const PITCH = 58;
export const FOV = 40;
/** Metres of floor that are always across the picture, and never fewer. */
export const ACROSS = 20;
/** Never nearer than this, or a phone on its side would show less than 20 m from front to back. */
export const NEAREST = 23.3;
/** How much farther off for every metre the hole has grown. */
export const BACK = 0.14;

const RAD = Math.PI / 180;
const SPAN = 2 * Math.tan((FOV * RAD) / 2);

export function distance(aspect: number, r: number = INSIDE.r): number {
  return Math.max(ACROSS / (SPAN * aspect), NEAREST) * (1 + BACK * Math.max(0, r - INSIDE.r));
}

/**
 * The floor that is seen, around the place looked at: `near` metres towards the camera, `far` away from it (below
 * zero), and half the width at the middle of the picture and at its top, where it is widest.
 */
export function reach(aspect: number, r: number = INSIDE.r): { near: number; far: number; half: number; wide: number } {
  const d = distance(aspect, r);
  const high = Math.sin(PITCH * RAD) * d;
  const back = Math.cos(PITCH * RAD) * d;
  const top = (PITCH - FOV / 2) * RAD;
  const across = (depth: number): number => (depth * SPAN * aspect) / 2;
  return {
    near: back - high / Math.tan((PITCH + FOV / 2) * RAD),
    far: back - high / Math.tan(top),
    half: across(d),
    wide: across((high / Math.sin(top)) * Math.cos((FOV / 2) * RAD)),
  };
}

/**
 * How far before a hole with this speed the eye looks: at full speed a quarter of the half width to a side, and
 * more of the half depth, for that is what is short on a phone on its side.
 */
export function ahead(aspect: number, r: number, vx: number, vz: number): Spot {
  const seen = reach(aspect, r);
  return { x: (vx / INSIDE.speed) * seen.half * 0.25, z: (vz / INSIDE.speed) * ((seen.near - seen.far) / 2) * 0.4 };
}

/**
 * What the middle of the picture looks at, for a hole at `x`, `z`: it stops where hardly anything but the building
 * would be seen, and never so soon that the hole leaves the picture.
 */
export function target(floor: Floor, x: number, z: number, aspect: number, r: number = INSIDE.r): Spot {
  const seen = reach(aspect, r);
  const wide = Math.max(0, floor.w / 2 - seen.half + 0.5);
  const lo = -floor.d / 2 - seen.far - 3;
  const hi = floor.d / 2 - seen.near + 2.5;
  return { x: clamp(x, -wide, wide), z: lo > hi ? 0 : clamp(z, lo, hi) };
}

/** The floor in sight, and a little more for what stands just outside and reaches in. */
export function sight(at: Spot, aspect: number, r: number, out: Rect): Rect {
  const seen = reach(aspect, r);
  out.x0 = at.x - seen.wide - 1;
  out.x1 = at.x + seen.wide + 1;
  out.z0 = at.z + seen.far - 1;
  out.z1 = at.z + seen.near + 4;
  return out;
}

export function place(camera: PerspectiveCamera, at: Spot, aspect: number, r: number = INSIDE.r): void {
  const d = distance(aspect, r);
  const pitch = PITCH * RAD;
  camera.fov = FOV;
  camera.aspect = aspect;
  camera.near = 1;
  camera.far = d * 2 + 60;
  camera.position.set(at.x, Math.sin(pitch) * d, at.z + Math.cos(pitch) * d);
  camera.lookAt(at.x, 0, at.z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
