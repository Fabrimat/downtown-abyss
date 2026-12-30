/**
 * A large rectangle beside a road for one of the places there are few of: how the plan finds room for it, and a frame of
 * its own to lay it out in. `a` goes along the road from the middle of the place, `b` from its front edge into the block.
 */
import { atan2 } from '../../core/exact';
import { hash01 } from '../../core/rng';
import { always } from './drives';
import { BROAD, PLATFORM, RAMP_TOE, TOE } from './earth';
import type { Area } from './face';
import { paved } from './ground';
import type { Macro } from './macro';
import { ROADS, wheeled, type Block, type Line } from './net';
import { along, away, centroid, inside, reversed, type Pts } from './shape';
import { WALK } from './streets';

export interface Site {
  /** Number of the block, which is the number of the place as well. */
  id: number;
  /** Middle of the front edge, and the direction along the road. The place is on the right hand side. */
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

/** What a place needs. */
export interface Wish {
  /** Half of its width, its depth, and the width of the way in, which is in the middle of the front. */
  half: number;
  deep: number;
  way: number;
  ground: ReadonlySet<Area>;
  /** Half of the width that the road has at least: cars have no room to turn in from a narrow lane. */
  road?: number;
  /** How built up the middle of the block may be. */
  dense: readonly [least: number, most: number];
  /** How good a spot is. The best one of a region is taken. `d` is how built up it is there, `at` the share of the road. */
  score: (q: Site, b: Block, d: number, at: number) => number;
}

type Frame = Pick<Site, 'x' | 'z' | 'dx' | 'dz'>;
/** A place in the frame of a site, as x and z, and back. */
export const siteOf = (q: Frame, a: number, b: number): [number, number] => [q.x + q.dx * a - q.dz * b, q.z + q.dz * a + q.dx * b];
export const localOf = (q: Frame, x: number, z: number): [a: number, b: number] => [(x - q.x) * q.dx + (z - q.z) * q.dz, (z - q.z) * q.dx - (x - q.x) * q.dz];
/** The turn of something that looks along (fa, fb) in the frame of a site. */
export const yawAt = (q: Frame, fa: number, fb: number): number => atan2(q.dx * fa - q.dz * fb, q.dz * fa + q.dx * fb);

/** Metres from what has to be level: 0 inside. */
export function outside(q: Frame, half: number, deep: number, x: number, z: number): number {
  const [a, b] = localOf(q, x, z);
  const u = Math.max(0, Math.abs(a) - half);
  const v = Math.max(0, -b, b - deep);
  return Math.sqrt(u * u + v * v);
}

/** Is a stop here in the way of the entrance? */
export const blocksWay = (q: Site | undefined, way: number, line: Line, side: number, s: number, half: number): boolean => q !== undefined && q.line.id === line.id && q.side === side && Math.abs(q.s - s) < half + way / 2 + 2;

/** Metres between the places where the ground is looked at. */
const PROBE = 6;

const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const AROUND = [...BESIDE, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/**
 * Does this region have one? Two of a kind side by side would take each other's visitors, and neighbours agree about it
 * without asking each other. `rare`: regions that only meet at a corner are neighbours as well.
 */
export function chosen(macro: Macro, i: number, j: number, salt: number, share: number, rare = false): boolean {
  const own = hash01(macro.seed, i, j, salt);
  if (own > share) return false;
  for (const [p, q] of rare ? AROUND : BESIDE) if (hash01(macro.seed, i + p, j + q, salt) < own) return false;
  return true;
}

const margin = (l: Line): number => (l.kind === 'fast' ? TOE + (l.service ? BROAD - PLATFORM : 0) : l.kind === 'ramp' ? RAMP_TOE : paved(l) ? l.half + WALK : l.kind === 'river' ? l.half + 14 : wheeled(l) || l.kind === 'rail' ? l.half + 1.6 : 0.6) + 0.6;

/** The best spot among the blocks of a region, or null if there is no room for it. */
export function* seek(macro: Macro, blocks: readonly Block[], area: ReadonlyMap<number, Area>, taken: ReadonlySet<Block>, w: Wish): Generator<undefined, [Site, Block] | null> {
  let best: [Site, Block] | null = null;
  let most = -Infinity;
  for (const b of blocks) {
    if (taken.has(b) || b.area < w.half * 2 * w.deep || !w.ground.has(area.get(b.id) ?? 'fields') || b.ring.some((s) => s.line.kind === 'shore')) continue;
    const [mx, mz] = centroid(b.pts);
    const d = macro.density(mx, mz);
    if (d < w.dense[0] || d > w.dense[1]) continue;
    const limits = b.ring.map((s) => ({ pts: s.line.pts, keep: margin(s.line) }));
    for (const { line, ahead } of b.ring) {
      if (!ROADS[line.kind] || line.half < (w.road ?? 0)) continue;
      yield;
      const pts = ahead ? line.pts : reversed(line.pts);
      for (let at = 12; at < line.length - 12; at += 6) {
        const s = ahead ? at : line.length - at;
        if (!always(line, s, w.way)) continue;
        const [x, z, dx, dz] = along(pts, at);
        const by = margin(line) + 0.4;
        const q: Site = { id: b.id, x: x - dz * by, z: z + dx * by, dx, dz, line, side: ahead ? 1 : -1, s, verge: by - line.half };
        const score = w.score(q, b, d, at / line.length);
        if (score <= most || !clear(q, w, b.pts, limits)) continue;
        most = score;
        best = [q, b];
      }
    }
  }
  return best;
}

/** Is all of the ground part of the block, and clear of everything around it? */
function clear(q: Site, w: Wish, pts: Pts, limits: readonly { pts: Pts; keep: number }[]): boolean {
  const n = Math.ceil((w.half * 2) / PROBE);
  const m = Math.ceil(w.deep / PROBE);
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      // The corners first: most places fail there.
      const [x, z] = siteOf(q, (i % 2 ? 1 : -1) * (w.half - ((i >> 1) * w.half * 2) / n), w.deep * (1 - j / m));
      if (!inside(pts, x, z) || limits.some((l) => away(l.pts, x, z) < l.keep - 0.3)) return false;
    }
  }
  return true;
}
