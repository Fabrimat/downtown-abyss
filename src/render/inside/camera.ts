/** Where the eye stands inside a building: looking north as over the city, and farther off as the hole grows. */
import type { PerspectiveCamera } from 'three';
import { clamp } from '../../core/math';
import type { Floor, Rect, Spot } from '../../sim/inside/layout';
import { INSIDE } from '../../sim/inside/numbers';
import { boxed } from '../../sim/inside/plan';

/** Degrees below the horizon, and degrees from the top of the picture to the bottom. */
export const PITCH = 58;
export const FOV = 40;
/** Metres of floor that are always across the picture, and never fewer. */
export const ACROSS = 20;
/** Never nearer than this, or a phone on its side would show less than 20 m from front to back. */
export const NEAREST = 23.3;
/** How much farther off for every metre the hole has grown. */
export const BACK = 0.14;

/** Metres beyond the picture from which a recess of the outer wall begins to count. */
const EARLY = 8;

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
 * How far the building reaches at every metre across it: the sums from its beginning on, so that the mean over any
 * stretch is told at once and changes smoothly as the stretch moves.
 */
class Reach {
  private readonly sums: number[] = [0];

  constructor(private readonly from: number, private readonly at: readonly number[]) {
    for (const v of at) this.sums.push(this.sums.at(-1)! + v);
  }

  private sum(v: number): number {
    const u = clamp(v - this.from, 0, this.at.length);
    const k = Math.min(this.at.length - 1, Math.floor(u));
    return this.sums[k]! + (u - k) * this.at[k]!;
  }

  mean(lo: number, hi: number): number {
    const end = this.from + this.at.length;
    const p = clamp(lo, this.from, end - 1);
    const q = clamp(hi, p + 1, end);
    return (this.sum(q) - this.sum(p)) / (q - p);
  }
}

interface Sides {
  west: Reach;
  east: Reach;
  north: Reach;
  south: Reach;
}

const known = new WeakMap<Floor, Sides>();

/** Where the outer ring begins and ends in every row and in every column of the floor. */
function sidesOf(floor: Floor): Sides {
  let out = known.get(floor);
  if (out) return out;
  const ring = (floor.shell ?? boxed(floor.w, floor.d))[0]!;
  const ends = (axis: 0 | 1): [Reach, Reach] => {
    const half = Math.round((axis ? floor.d : floor.w) / 2);
    const [lo, hi]: [number[], number[]] = [[], []];
    for (let v = 0.5 - half; v < half; v++) {
      const cuts = ring.flatMap(({ a, b }) => (a[axis] > v !== b[axis] > v ? [a[1 - axis]! + ((b[1 - axis]! - a[1 - axis]!) * (v - a[axis])) / (b[axis] - a[axis])] : []));
      lo.push(Math.min(...cuts));
      hi.push(Math.max(...cuts));
    }
    return [new Reach(-half, lo), new Reach(-half, hi)];
  };
  const [[west, east], [north, south]] = [ends(1), ends(0)];
  out = { west, east, north, south };
  known.set(floor, out);
  return out;
}

/**
 * What the middle of the picture looks at, for a hole at `x`, `z`: it stops where hardly anything but the building
 * would be seen, by the mean of the walls in sight, and never so soon that the hole leaves the picture.
 */
export function target(floor: Floor, x: number, z: number, aspect: number, r: number = INSIDE.r): Spot {
  const seen = reach(aspect, r);
  const { west, east, north, south } = sidesOf(floor);
  const deep = (seen.near - seen.far) / 2;
  const hold = (v: number, lo: number, hi: number, back: number, front: number): number =>
    clamp(lo > hi ? (lo + hi) / 2 : clamp(v, lo, hi), v - front, v + back);
  const free = r * 1.1;
  // A little more than is seen, so that the eye does not hurry where a recess begins.
  const [tall, wide] = [deep + EARLY, seen.half + EARLY];
  return {
    x: hold(x, west.mean(z - tall, z + tall) + seen.half - 0.5, east.mean(z - tall, z + tall) - seen.half + 0.5, seen.half - free, seen.half - free),
    z: hold(z, north.mean(x - wide, x + wide) - seen.far - 3, south.mean(x - wide, x + wide) - seen.near + 2.5, -seen.far - free, seen.near - free),
  };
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
