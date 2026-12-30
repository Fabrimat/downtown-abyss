/**
 * Where somebody walks who has parked: out between two cars and along the lane, then either to the way in and a little
 * way along the pavement, or into a shop through its door, and the same way back. This is only about the points on that
 * way, see `people.ts` for who walks there and `visits.ts` for the car that waits.
 */
import { spot, type Drive } from './plan/drives';
import type { Pts } from './plan/shape';
import type { Door, Need, Stand, Yard } from './plan/stands';
import { WALK } from './plan/streets';
import type { Obj } from './world';

export interface Outing {
  /** Null when it has gone while they were on their way through the door of a shop, or inside. */
  car: Obj | null;
  /** From the door of the car to the furthest point: x and z in turn. */
  points: Pts;
  /** Seconds that they stay there. */
  rest: number;
  leg: 'out' | 'there' | 'inside' | 'back' | 'home';
  /** The door that they go through, and what has to stand so that there is one. The furthest point is behind it. */
  shop: { door: Door; needs: readonly Need[] } | null;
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

/** Can somebody walk straight from one place to the other without passing through a space? Their `own` one does not count. */
function free(y: Yard, ax: number, az: number, bx: number, bz: number, own?: Stand): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4));
  for (let k = 0; k <= n; k++) {
    const x = ax + ((bx - ax) * k) / n;
    const z = az + ((bz - az) * k) / n;
    for (const s of y.stands) {
      if (s === own) continue;
      const [dx, dz] = [x - s.x, z - s.z];
      if (Math.abs(dx * s.fx + dz * s.fz) < s.long / 2 + ELBOW && Math.abs(dx * s.fz - dz * s.fx) < s.wide / 2 + ELBOW) return false;
    }
  }
  return true;
}

/** Past the end of the car that is in front (1) or at the back (-1) of its space, coming from the door of the car. */
function past(s: Stand, end: number, door: readonly [number, number], long: number): [number, number] {
  const by = end * (long / 2 + BEHIND) - ((door[0] - s.x) * s.fx + (door[1] - s.z) * s.fz);
  return [door[0] + s.fx * by, door[1] + s.fz * by];
}

/** From a door to the pavement at the way in. `long` is the length of the car. */
export function wayOut(y: Yard, s: Stand, gate: Drive, door: readonly [number, number], long: number): Pts {
  const lane = s.into ?? gate.aisle;
  const [mx, mz] = closest(lane, s.x, s.z);
  // The end of the space where the lane is.
  let [x, z] = past(s, (mx - s.x) * s.fx + (mz - s.z) * s.fz < 0 ? -1 : 1, door, long);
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

/** Is something in the way here that stands there, such as a parked car, a trolley or a wall? */
export type Hit = (x: number, z: number) => boolean;

/** Metres in front of the door of a shop where somebody turns towards it, the first that will do. */
const BEFORE = [1.4, 2, 2.6] as const;
/** Metres beside a space, in the middle of the gap to the next one. */
const BETWEEN = 0.45;
/** Metres to the side of a door within which somebody looks for a gap between the spaces. */
const ASIDE = 24;

/** Can somebody walk straight from one place to the other, past all spaces and all that stands there? */
function clear(y: Yard, ax: number, az: number, bx: number, bz: number, hit: Hit, own?: Stand): boolean {
  if (!free(y, ax, az, bx, bz, own)) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
  for (let k = 0; k <= n; k++) if (hit(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
  return true;
}

/**
 * Along a lane from one place on it to another, leaving out what can be cut short. `a` and `b` are the numbers of the
 * points before them. The places to walk to in turn, or null if something stands in the lane.
 */
function along(y: Yard, lane: Pts, from: readonly [number, number], a: number, to: readonly [number, number], b: number, hit: Hit): Pts | null {
  const corners: (readonly [number, number])[] = [];
  for (let k = a; k !== b; k += Math.sign(b - a)) {
    const i = b > a ? k + 1 : k;
    corners.push([lane[i * 2]!, lane[i * 2 + 1]!]);
  }
  corners.push(to);
  const out: Pts = [];
  let [x, z] = from;
  for (let done = 0; done < corners.length; ) {
    // Straight to the furthest one that can be reached.
    let k = corners.length - 1;
    while (k >= done && !clear(y, x, z, corners[k]![0], corners[k]![1], hit)) k--;
    if (k < done) return null;
    [x, z] = corners[k]!;
    out.push(x, z);
    done = k + 1;
  }
  return out;
}

/** Places in front of a door from which somebody may turn towards it: straight ahead first, then in line with the gaps between spaces. */
function* fronts(y: Yard, door: Door): Generator<readonly [number, number]> {
  const [tx, tz] = [-door.dz, door.dx];
  const asides = [0];
  for (const s of y.stands) {
    const u = (s.x - door.x) * tx + (s.z - door.z) * tz;
    for (const by of [-1, 1]) asides.push(u + by * (s.wide / 2 + BETWEEN));
  }
  asides.sort((a, b) => Math.abs(a) - Math.abs(b));
  for (const u of asides) {
    if (Math.abs(u) > ASIDE) return;
    for (const f of BEFORE) yield [door.x - door.dx * f + tx * u, door.z - door.dz * f + tz * u];
  }
}

/**
 * Out of a space: past one end of the car, and from there to the lane, as short as can be. The way to the shop begins
 * at a lane that runs across behind the car, which need not be the one closest to the middle of the space: the way in
 * from the road comes past some of them on the side. Gives both places and the number of the point before the second.
 */
function toLane(y: Yard, s: Stand, lane: Pts, from: readonly [number, number], long: number, hit: Hit): [x: number, z: number, mx: number, mz: number, before: number] | null {
  let out: [number, number, number, number, number] | null = null;
  let best = Infinity;
  for (const end of [1, -1]) {
    const [x, z] = past(s, end, from, long);
    // The first steps lead out of their own space.
    if (!clear(y, from[0], from[1], x, z, hit, s)) continue;
    for (let k = 2; k < lane.length; k += 2) {
      const [mx, mz] = closest(lane.slice(k - 2, k + 2), x, z);
      const d = Math.hypot(mx - x, mz - z);
      if (d >= best || !clear(y, x, z, mx, mz, hit, s)) continue;
      best = d;
      out = [x, z, mx, mz, k / 2 - 1];
    }
  }
  return out;
}

/**
 * From the door of a car to the pavement in front of a door of the shop, the closest one that can be reached: out to the
 * lane, along it, and across. Null if there is no way.
 */
export function wayIn(y: Yard, s: Stand, gate: Drive, from: readonly [number, number], long: number, hit: Hit): { points: Pts; door: Door } | null {
  const lane = s.into ?? gate.aisle;
  const start = toLane(y, s, lane, from, long, hit);
  if (!start) return null;
  const [x, z, mx, mz, a] = start;
  const off = (d: Door): number => Math.hypot(d.x - s.x, d.z - s.z);
  for (const door of [...y.doors].sort((p, q) => off(p) - off(q))) {
    for (const [px, pz] of fronts(y, door)) {
      if (!clear(y, px, pz, door.x, door.z, hit)) continue;
      const [cx, cz, b] = closest(lane, px, pz);
      if (!clear(y, cx, cz, px, pz, hit)) continue;
      const way = along(y, lane, [mx, mz], a, [cx, cz], b, hit);
      if (way) return { points: [from[0], from[1], x, z, mx, mz, ...way, px, pz, door.x, door.z], door };
    }
  }
  return null;
}
