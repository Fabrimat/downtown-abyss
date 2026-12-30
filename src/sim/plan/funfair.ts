/**
 * The amusement park at the edge of a town. This is the place in the plan: which block has one, what stands where in it,
 * and the way of the roller coaster. What happens there is in `sim/funfair.ts`, what it looks like in `render/models/funfair.ts`.
 *
 * The frame is that of site.ts. The big wheel stands at one end of a broad avenue, which is kept free for it all the way.
 */
import { cbrt, cos, hypot, sin } from '../../core/exact';
import { TAU } from '../../core/math';
import type { Area } from './face';
import type { Macro } from './macro';
import type { Block } from './net';
import { chosen, localOf, seek, siteOf, type Site, type Wish } from './site';

export { localOf, siteOf };
export type Fair = Site;

/** Half of its width, its depth, and the width of the way in. */
export const HALF = 56;
export const DEEP = 68;
export const WAY = 6;

/** Where the wheel stands, and where it stops when it has come loose. */
export const WHEEL = [-42, 31] as const;
export const STOP = 34;
/** The two frames that hold it stand so far in front of it and behind it. */
export const FRAME = 2.4;
/** Radius of the rim, height of the hub while it stands, how many cabins there are, and how far from the hub they hang. */
export const RIM = 11.5;
export const HUB = 13.2;
export const CABINS = 10;
export const HANG = 9.6;

/** Middle of the coaster, and half of its size along `a` and `b`. */
export const COASTER = [-33, 53] as const;
const RX = 16;
const RZ = 8;
/** Heights along the way of the coaster, by the share of a round. The first and the last piece is the station. */
const HILLS = [[0, 1.4], [0.1, 1.4], [0.3, 10.5], [0.44, 3], [0.56, 7.8], [0.68, 2.4], [0.79, 5.4], [0.92, 1.4], [1, 1.4]] as const;
/** Where one of the posts can be taken away: at the outside of the way, under its high places. */
export const POSTS = [0.3, 0.36, 0.56, 0.79] as const;
/** Metres from the middle of the way to a post, and between two cars of the train. */
const BESIDE = 0.9;
export const GAP = 2.9;
export const CARS = 5;
/** Share of a round at which the first car stands in the station. */
export const START = 0.065;

/** Length of a round, seen from above. */
export const ROUND = (() => {
  let n = 0;
  for (let k = 0; k < 720; k++) n += hypot(oval(k / 720)[0] - oval((k + 1) / 720)[0], oval(k / 720)[1] - oval((k + 1) / 720)[1]);
  return n;
})();

/** Something between an ellipse and a rectangle, from the middle of the side towards the avenue. */
function oval(t: number): [number, number] {
  const c = cos(t * TAU);
  const s = sin(t * TAU);
  const r = 1 / cbrt(Math.abs(c * c * c) + Math.abs(s * s * s));
  return [RX * s * r, -RZ * c * r];
}

/** For every step of the same length, the share of the turn that `oval` needs. */
const EVEN = (() => {
  const out: number[] = [0];
  const steps = 240;
  let n = 0;
  let last = oval(0);
  for (let k = 1; k <= 7200; k++) {
    const p = oval(k / 7200);
    n += hypot(p[0] - last[0], p[1] - last[1]);
    last = p;
    while (out.length < steps && n >= (ROUND * out.length) / steps) out.push(k / 7200);
  }
  out.push(1);
  return out;
})();

/** Height of the way at a share of a round. */
export function hill(u: number): number {
  let k = 1;
  while (k < HILLS.length - 1 && u > HILLS[k]![0]) k++;
  const [u0, y0] = HILLS[k - 1]!;
  const [u1, y1] = HILLS[k]!;
  const t = Math.min(1, Math.max(0, (u - u0) / (u1 - u0)));
  return y0 + (y1 - y0) * t * t * (3 - 2 * t);
}

/** Where the way of the coaster is at a share of a round, seen from the middle of the coaster. Written into `out`: x, y and z. */
export function track(u: number, out: [number, number, number]): [number, number, number] {
  const v = u - Math.floor(u);
  const at = v * (EVEN.length - 1);
  const k = Math.min(EVEN.length - 2, Math.floor(at));
  const [x, z] = oval(EVEN[k]! + (EVEN[k + 1]! - EVEN[k]!) * (at - k));
  out[0] = x;
  out[1] = hill(v);
  out[2] = z;
  return out;
}

/** The posts that can be taken away, in the frame of the park, with the height of the way above each. */
export const posts: readonly { u: number; a: number; b: number; h: number }[] = POSTS.map((u) => {
  const [x, h, z] = track(u, [0, 0, 0]);
  const [nx, nz] = [x / (RX * RX), z / (RZ * RZ)];
  const n = BESIDE / hypot(nx, nz);
  return { u, a: COASTER[0] + x + nx * n, b: COASTER[1] + z + nz * n, h };
});

/** A car of the train: where it is in the frame of the park, which way it looks, and how steep that is. */
export interface Car {
  a: number;
  b: number;
  y: number;
  fa: number;
  fb: number;
  /** Metres up for every metre along the ground. */
  up: number;
}

const from: [number, number, number] = [0, 0, 0];
const to: [number, number, number] = [0, 0, 0];

/** The place of a car whose middle is at this share of a round. */
export function carAt(u: number, out: Car): Car {
  // From the middle of its rear wheels to that of its front wheels.
  const half = 0.8 / ROUND;
  track(u - half, from);
  track(u + half, to);
  const l = hypot(to[0] - from[0], to[2] - from[2]);
  out.a = COASTER[0] + (from[0] + to[0]) / 2;
  out.b = COASTER[1] + (from[2] + to[2]) / 2;
  out.y = (from[1] + to[1]) / 2;
  out.fa = (to[0] - from[0]) / l;
  out.fb = (to[2] - from[2]) / l;
  out.up = (to[1] - from[1]) / l;
  return out;
}

/** The train in its station, the first car first. */
export const home: readonly Car[] = Array.from({ length: CARS }, (_, k) => carAt(START - (k * GAP) / ROUND, { a: 0, b: 0, y: 0, fa: 0, fb: 0, up: 0 }));

/** So many people sit in the cabins of the wheel. */
export const ABOARD = 14;

/** The large ones, and what they are held by, in the frame of the park. */
export const WHEELS = [
  ['ferriswheel', WHEEL[0], WHEEL[1]],
  ['wheelframe', WHEEL[0], WHEEL[1] - FRAME],
  ['wheelframe', WHEEL[0], WHEEL[1] + FRAME],
] as const;
export const FUSE = [9.5, 41.4] as const;

/** This part of the regions that may have one looks for a place, at the edge of a town. */
const SHARE = 0.9;
const EDGE = [0.04, 0.6] as const;

const WISH: Wish = {
  half: HALF,
  deep: DEEP,
  way: WAY,
  ground: new Set<Area>(['suburbs', 'industrial', 'park', 'meadow', 'fields']),
  dense: EDGE,
  // A large road, near the houses, and rather with the entrance on the side that one looks at.
  score: (q, b, d, at) => (q.line.kind === 'link' ? 1 : 0) + d - 0.4 * Math.max(0, q.dx) - b.area / 200000 - Math.abs(at - 0.5) * 0.4,
};

/** Finds the best place for a park in a region, and leaves it at its block. */
export function* fairs(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block | null> {
  if (!chosen(macro, i, j, 661, SHARE)) return null;
  const found = yield* seek(macro, blocks, area, taken, WISH);
  if (!found) return null;
  const [q, home] = found;
  home.fair = q;
  area.set(home.id, 'funfair');
  return home;
}
