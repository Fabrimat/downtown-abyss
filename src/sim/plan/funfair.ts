/**
 * The amusement park at the edge of a town. This is the place in the plan: which block has one, what stands where in it,
 * and the way of the roller coaster. What happens there is in `sim/funfair.ts`, what it looks like in `render/models/funfair.ts`.
 *
 * Everything is told in a frame of its own. `a` goes along the road from the middle of the park, `b` from its front
 * edge into the block. The big wheel stands at one end of a broad avenue, which is kept free for it all the way.
 */
import { TAU } from '../../core/math';
import { hash01 } from '../../core/rng';
import { always } from './drives';
import type { Area } from './face';
import { paved } from './ground';
import type { Macro } from './macro';
import { ROADS, type Block, type Line } from './net';
import { along, away, centroid, inside, reversed, type Pts } from './shape';
import { WALK } from './streets';

export interface Fair {
  /** Number of the block, which is the number of the park as well. */
  id: number;
  /** Middle of the front edge, and the direction along the road. The park is on the right hand side. */
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** The way in from the road, see drives.ts, and metres from the kerb to the front edge. */
  line: Line;
  side: 1 | -1;
  s: number;
  verge: number;
}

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
  for (let k = 0; k < 720; k++) n += Math.hypot(oval(k / 720)[0] - oval((k + 1) / 720)[0], oval(k / 720)[1] - oval((k + 1) / 720)[1]);
  return n;
})();

/** Something between an ellipse and a rectangle, from the middle of the side towards the avenue. */
function oval(t: number): [number, number] {
  const c = Math.cos(t * TAU);
  const s = Math.sin(t * TAU);
  const r = (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (-1 / 3);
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
    n += Math.hypot(p[0] - last[0], p[1] - last[1]);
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
  const n = BESIDE / Math.hypot(nx, nz);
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
  const l = Math.hypot(to[0] - from[0], to[2] - from[2]);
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

type Frame = Pick<Fair, 'x' | 'z' | 'dx' | 'dz'>;
/** A place in the frame of a park, as x and z, and back. */
export const siteOf = (q: Frame, a: number, b: number): [number, number] => [q.x + q.dx * a - q.dz * b, q.z + q.dz * a + q.dx * b];
export const localOf = (q: Frame, x: number, z: number): [a: number, b: number] => [(x - q.x) * q.dx + (z - q.z) * q.dz, (z - q.z) * q.dx - (x - q.x) * q.dz];

/** The large ones, and what they are held by, in the frame of the park. */
export const WHEELS = [
  ['ferriswheel', WHEEL[0], WHEEL[1]],
  ['wheelframe', WHEEL[0], WHEEL[1] - FRAME],
  ['wheelframe', WHEEL[0], WHEEL[1] + FRAME],
] as const;
export const FUSE = [9.5, 41.4] as const;

/** Metres from what has to be level: 0 inside. */
export function off(q: Fair, x: number, z: number): number {
  const [a, b] = localOf(q, x, z);
  const u = Math.max(0, Math.abs(a) - HALF);
  const v = Math.max(0, -b, b - DEEP);
  return Math.sqrt(u * u + v * v);
}

/** Is a stop here in the way of the entrance? */
export const inWay = (q: Fair | undefined, line: Line, side: number, s: number, half: number): boolean => q !== undefined && q.line.id === line.id && q.side === side && Math.abs(q.s - s) < half + WAY / 2 + 2;

/** This part of the faces that may have one looks for a place. */
const SHARE = 0.9;
const GROUND: ReadonlySet<Area> = new Set<Area>(['suburbs', 'industrial', 'park', 'meadow', 'fields']);
/** How built up it is at the edge of a town. */
const EDGE = [0.04, 0.6] as const;
/** Metres between the places where the ground is looked at. */
const PROBE = 6;

/** Two of them side by side would take each other's visitors. Neighbours agree about it without asking each other. */
function chosen(macro: Macro, i: number, j: number): boolean {
  const own = hash01(macro.seed, i, j, 661);
  if (own > SHARE) return false;
  for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (hash01(macro.seed, i + p, j + q, 661) < own) return false;
  return true;
}

const margin = (l: Line): number => (paved(l) ? l.half + WALK : l.kind === 'river' ? l.half + 14 : ROADS[l.kind] || l.kind === 'rail' ? l.half + 1.6 : 0.6) + 0.6;

/** Finds the best place for a park in a face, and leaves it at its block. */
export function* fairs(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block | null> {
  if (!chosen(macro, i, j)) return null;
  let best: Fair | null = null;
  let home: Block | null = null;
  let most = -Infinity;
  for (const b of blocks) {
    if (taken.has(b) || b.area < HALF * 2 * DEEP || !GROUND.has(area.get(b.id) ?? 'fields') || b.ring.some((s) => s.line.kind === 'shore')) continue;
    const [mx, mz] = centroid(b.pts);
    const d = macro.density(mx, mz);
    if (d < EDGE[0] || d > EDGE[1]) continue;
    const limits = b.ring.map((s) => ({ pts: s.line.pts, keep: margin(s.line) }));
    for (const { line, ahead } of b.ring) {
      if (!ROADS[line.kind]) continue;
      yield;
      const pts = ahead ? line.pts : reversed(line.pts);
      for (let at = 12; at < line.length - 12; at += 6) {
        const s = ahead ? at : line.length - at;
        if (!always(line, s, WAY)) continue;
        const [x, z, dx, dz] = along(pts, at);
        const by = margin(line) + 0.4;
        const q: Fair = { id: b.id, x: x - dz * by, z: z + dx * by, dx, dz, line, side: ahead ? 1 : -1, s, verge: by - line.half };
        // A large road, near the houses, and rather with the entrance on the side that one looks at.
        const score = (line.kind === 'link' ? 1 : 0) + d - 0.4 * Math.max(0, dx) - b.area / 200000 - Math.abs(at / line.length - 0.5) * 0.4;
        if (score <= most || !clear(q, b.pts, limits)) continue;
        most = score;
        best = q;
        home = b;
      }
    }
  }
  if (!best || !home) return null;
  home.fair = best;
  area.set(home.id, 'funfair');
  return home;
}

/** Is all of the ground part of the block, and clear of everything around it? */
function clear(q: Fair, pts: Pts, limits: readonly { pts: Pts; keep: number }[]): boolean {
  const n = Math.ceil((HALF * 2) / PROBE);
  const m = Math.ceil(DEEP / PROBE);
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      // The corners first: most places fail there.
      const [x, z] = siteOf(q, (i % 2 ? 1 : -1) * (HALF - ((i >> 1) * HALF * 2) / n), DEEP * (1 - j / m));
      if (!inside(pts, x, z) || limits.some((l) => away(l.pts, x, z) < l.keep - 0.3)) return false;
    }
  }
  return true;
}
