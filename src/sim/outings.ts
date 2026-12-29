/**
 * Where somebody walks who has parked: out between two cars, along the lane to the way in, a little way along the
 * pavement, and the same way back. This is only about the points on that way, see `people.ts` for who walks there
 * and `visits.ts` for the car that waits.
 */
import { spot, type Drive } from './plan/drives';
import type { Pts } from './plan/shape';
import type { Stand, Yard } from './plan/stands';
import { WALK } from './plan/streets';
import type { Obj } from './world';

export interface Outing {
  car: Obj;
  /** From the door of the car to the furthest point: x and z in turn. */
  points: Pts;
  /** Seconds that they stay there. */
  rest: number;
  leg: 'out' | 'there' | 'back' | 'home';
}

/** Metres between the side of a car and whoever stands at its door, and behind it from where they turn into the lane. */
export const DOOR = 0.36;
const BEHIND = 0.7;
/** Room on both sides of somebody who cuts a corner. */
const ELBOW = 0.35;

/**
 * The points that somebody on the way out has passed already. `via` holds those that are left, the next one last, without
 * the furthest one. What they go round comes on top of these, and is no part of the way.
 */
export function passed(points: Pts, via: readonly number[]): Pts {
  const n = points.length;
  let left = 0;
  while (left < via.length && via[left] === points[n - 4 - left] && via[left + 1] === points[n - 3 - left]) left += 2;
  return points.slice(0, n - 2 - left);
}

/** The closest place on a lane, and the number of the point before it. */
function closest(p: Pts, x: number, z: number): [x: number, z: number, before: number] {
  let best = Infinity;
  let out: [number, number, number] = [p[0]!, p[1]!, 0];
  for (let k = 2; k < p.length; k += 2) {
    const [ax, az] = [p[k - 2]!, p[k - 1]!];
    const [ex, ez] = [p[k]! - ax, p[k + 1]! - az];
    const l = ex * ex + ez * ez;
    const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l)) : 0;
    const [px, pz] = [ax + ex * t, az + ez * t];
    const d = Math.hypot(x - px, z - pz);
    // A lane may come past the same place twice. The first time is closer to the road.
    if (d > best - 1e-6) continue;
    best = d;
    out = [px, pz, k / 2 - 1];
  }
  return out;
}

/** Can somebody walk straight from one place to the other without passing through a space? */
function free(y: Yard, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4));
  for (let k = 0; k <= n; k++) {
    const x = ax + ((bx - ax) * k) / n;
    const z = az + ((bz - az) * k) / n;
    for (const s of y.stands) {
      const [dx, dz] = [x - s.x, z - s.z];
      if (Math.abs(dx * s.fx + dz * s.fz) < s.long / 2 + ELBOW && Math.abs(dx * s.fz - dz * s.fx) < s.wide / 2 + ELBOW) return false;
    }
  }
  return true;
}

/** From a door to the pavement at the way in. `long` is the length of the car. */
export function wayOut(y: Yard, s: Stand, gate: Drive, door: readonly [number, number], long: number): Pts {
  const lane = s.into ?? gate.aisle;
  const [mx, mz] = closest(lane, s.x, s.z);
  // The end of the space where the lane is.
  const end = (mx - s.x) * s.fx + (mz - s.z) * s.fz < 0 ? -1 : 1;
  const by = end * (long / 2 + BEHIND) - ((door[0] - s.x) * s.fx + (door[1] - s.z) * s.fz);
  let x = door[0] + s.fx * by;
  let z = door[1] + s.fz * by;
  const out: Pts = [door[0], door[1], x, z];
  let before: number;
  [x, z, before] = closest(lane, x, z);
  out.push(x, z);
  while (before >= 0) {
    // Straight to the point that is closest to the road, of those that can be reached.
    let to = 0;
    while (to < before && !free(y, x, z, lane[to * 2]!, lane[to * 2 + 1]!)) to++;
    [x, z] = [lane[to * 2]!, lane[to * 2 + 1]!];
    out.push(x, z);
    before = to - 1;
  }
  out.push(...spot(gate, 0, WALK / 2));
  return out;
}
