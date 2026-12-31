/** Where the eye stands inside a building: looking north as over the city, and as near as 20 m of floor allow. */
import type { PerspectiveCamera } from 'three';
import { clamp } from '../../core/math';
import type { Floor, Spot } from '../../sim/inside/layout';

/** Degrees below the horizon, and degrees from the top of the picture to the bottom. */
export const PITCH = 58;
export const FOV = 40;
/** Metres of floor that are always across the picture, and never fewer. */
export const ACROSS = 20;
/** Never nearer than this, or a phone on its side would show less than 20 m from front to back. */
export const NEAREST = 23.3;
/** The middle of the picture stops this far before the walls. */
export const MARGIN = 6;

const SPAN = 2 * Math.tan((FOV * Math.PI) / 360);

export function distance(aspect: number): number {
  return Math.max(ACROSS / (SPAN * aspect), NEAREST);
}

/** What the middle of the picture looks at, for a hole at `x`, `z`. */
export function target(floor: Floor, x: number, z: number): Spot {
  const wide = floor.w / 2 - MARGIN;
  const deep = floor.d / 2 - MARGIN;
  return { x: clamp(x, -wide, wide), z: clamp(z, -deep, deep) };
}

export function place(camera: PerspectiveCamera, at: Spot, aspect: number): void {
  const d = distance(aspect);
  const pitch = (PITCH * Math.PI) / 180;
  camera.fov = FOV;
  camera.aspect = aspect;
  camera.near = 1;
  camera.far = d + 120;
  camera.position.set(at.x, Math.sin(pitch) * d, at.z + Math.cos(pitch) * d);
  camera.lookAt(at.x, 0, at.z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
