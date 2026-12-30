/**
 * The dam: a gorge between a road and a lake, with a wall at its upper end that holds the lake back. This is the
 * place in the plan: which block has one, and what the ground looks like there. What happens to it is in `sim/dam.ts`.
 *
 * Everything is told in a frame of its own. `a` goes along the road and along the wall, `d` from the middle of the
 * road into the block, up to the wall at `deep` and beyond it into the lake.
 */
import { sin } from '../../core/exact';
import { TAU, smoothstep } from '../../core/math';
import { hash01 } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import { WATER, type Pool } from '../terrain';
import type { Area } from './face';
import { always } from './drives';
import type { Macro } from './macro';
import { ROADS, type Block, type Line } from './net';
import { along, away, inside, reversed, type Pts } from './shape';

export interface Dam {
  /** Number of the block, which is the number of the dam as well. */
  id: number;
  /** Middle of the road in front of it, and the direction along the road. The block is on the right hand side. */
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** Metres from the middle of the road to the middle of the wall. */
  deep: number;
  /** The way in from the road, see drives.ts. */
  line: Line;
  side: 1 | -1;
  s: number;
  /** Where a church stood before there was a lake, in the frame of the dam. Its steeple still looks out. */
  steeple: readonly [a: number, d: number] | null;
}

/** The floor of the gorge, half of its width there, and how steep its sides are. */
export const FLOOR = -11;
export const BED = 10;
const SIDE = 0.6;
/** Half of the width of the gorge at the top, which is also half of the length of the wall. */
export const RIM = BED - FLOOR / SIDE;
/** Metres from the middle of the road to where the gorge begins, and how steep the way down is. */
export const HEAD = 38;
const RAMP = 0.3;
/** Metres from the middle of the road to the end of the way down. */
export const FOOT = HEAD - FLOOR / RAMP;
/** The lake is as deep as the gorge for so many metres behind the wall. */
export const BASIN = 9;
/** Half of the width of what belongs to the dam. */
export const REALM = RIM + 6;
/** Width of the way in. */
export const WAY = 6;

/** How far the wall may be from the road, how crooked the shore may be, and where the shore is looked for. */
const SHORT = 106;
const LONG = 200;
const SKEW = 27;
const ACROSS = [-28, -14, 0, 14, 28] as const;
/** This part of the lakes may have one. */
const SHARE = 0.9;

/** A place in the frame of a dam, as x and z. */
export const spotOf = (q: Pick<Dam, 'x' | 'z' | 'dx' | 'dz'>, a: number, d: number): [number, number] => [q.x + q.dx * a - q.dz * d, q.z + q.dz * a + q.dx * d];
/** And back: metres along the road, and away from it. */
export const frameOf = (q: Pick<Dam, 'x' | 'z' | 'dx' | 'dz'>, x: number, z: number): [a: number, d: number] => [(x - q.x) * q.dx + (z - q.z) * q.dz, (z - q.z) * q.dx - (x - q.x) * q.dz];

/** So many metres the sides of the gorge come closer here and there, and its head. */
const BEND = 3.8;
const NOSE = 9;
/** Height over which the side and the way down run into each other, so that the gorge has no corners. */
const ROUND = 6;
/** From 0 to 1, never the same for long, and never changing by more than 0.13 in a metre. */
const wave = (t: number, phase: number): number => 0.5 + 0.3 * sin(t * 0.21 + phase) + 0.2 * sin(t * 0.34 + phase * 2.7);

/** Height of the gorge, and of the basin behind the wall, at a place in the frame of a dam. Above 0 there is none. */
export function gorge(q: Dam, a: number, d: number): number {
  const u = Math.abs(a);
  if (d >= q.deep) return FLOOR + Math.max(0, SIDE * (u - BED), SIDE * (d - q.deep - BASIN));
  const phase = hash01(q.id, a < 0 ? 1 : 2) * TAU;
  // Straight where the wall and the turbine house stand, and where the road goes down.
  const side = SIDE * (u - BED + BEND * wave(d, phase) * smoothstep(q.deep - 26, q.deep - 48, d));
  const end = RAMP * (FOOT - d + NOSE * wave(u, phase) * smoothstep(7, 17, u));
  const corner = Math.max(0, ROUND - Math.abs(side - end));
  return FLOOR + Math.max(0, Math.max(side, end) + (corner * corner) / (4 * ROUND));
}

/** How far from its middle the gorge is this deep, on one side of it. 0 where it is not. */
export function ledge(q: Dam, y: number, d: number, side: 1 | -1): number {
  if (gorge(q, 0, d) >= y) return 0;
  let [lo, hi] = [0, RIM];
  for (let k = 0; k < 12; k++) {
    const mid = (lo + hi) / 2;
    if (gorge(q, side * mid, d) < y) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The middles of the three pieces of the wall along it, half of its thickness, and where the buttresses stand. */
export const PIECES = [-19, 0, 19] as const;
export const THICK = 2.5;
export const PROPS = [-8, -4, 0, 4, 8] as const;
/** The turbine house stands so far below the wall, and the winch houses so far beside the gorge and below the wall. */
export const HOUSE = 15;
const WINCH = [RIM + 3, 5] as const;
export type Part = readonly [key: 'damwall' | 'buttress' | 'winchhouse' | 'powerhouse', a: number, d: number];
/** Everything that keeps the lake where it is, in the frame of the dam. */
export const partsOf = (q: Dam): Part[] => [
  ...PIECES.map((a): Part => ['damwall', a, q.deep]),
  ...PROPS.map((a): Part => ['buttress', a, q.deep - THICK - ARCH.buttress.d / 2 - 0.05]),
  ...[-1, 1].map((s): Part => ['winchhouse', s * WINCH[0], q.deep - WINCH[1]]),
  ['powerhouse', 0, q.deep - HOUSE],
];
/** What stands on the bottom, however high the water is around it. */
export const ROOTED: ReadonlySet<ArchKey> = new Set<ArchKey>(['damwall', 'buttress', 'powerhouse', 'steeple']);
/** A level far below every floor: no water at all. */
export const DRY = -30;

/** The water around a dam. It changes at the side of the wall that the lake is on. */
export function poolOf(q: Dam, low: number): Pool {
  const [x, z] = spotOf(q, 0, q.deep + 1.6);
  return { x, z, ux: -q.dz, uz: q.dx, half: RIM + 3, up: BASIN + 14, down: q.deep + 1.6 - HEAD + 4, high: WATER, low };
}

/** Metres from what belongs to the dam and has to be level: 0 inside. */
export function beyond(q: Dam, a: number, d: number): number {
  const u = Math.max(0, Math.abs(a) - REALM);
  const v = Math.max(0, 8 - d, d - q.deep);
  return Math.sqrt(u * u + v * v);
}

/** Two dams next to each other would be one too many. The faces around agree about it without asking each other. */
function chosen(macro: Macro, i: number, j: number): boolean {
  if (!macro.flow(i, j).lake) return false;
  const own = hash01(macro.seed, i, j, 660);
  if (own > SHARE) return false;
  for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) if ((p !== 0 || q !== 0) && macro.flow(i + p, j + q).lake && hash01(macro.seed, i + p, j + q, 660) < own) return false;
  return true;
}

/** Finds the best place for a dam in a face with a lake, and leaves it at its block. */
export function* dams(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined, Block | null> {
  if (!chosen(macro, i, j)) return null;
  let best: Dam | null = null;
  let home: Block | null = null;
  let most = -Infinity;
  for (const b of blocks) {
    const shores = b.ring.filter((s) => s.line.kind === 'shore').map((s) => s.line.pts);
    const kind = area.get(b.id) ?? 'fields';
    if (shores.length === 0 || taken.has(b) || kind === 'water' || kind === 'mountain' || kind === 'harbour') continue;
    for (const { line, ahead } of b.ring) {
      if (!ROADS[line.kind]) continue;
      yield;
      const pts = ahead ? line.pts : reversed(line.pts);
      for (let at = 16; at < line.length - 16; at += 6) {
        const s = ahead ? at : line.length - at;
        if (!always(line, s, WAY)) continue;
        const [x, z, dx, dz] = along(pts, at);
        const q: Dam = { id: b.id, x, z, dx, dz, deep: 0, line, side: ahead ? 1 : -1, s, steeple: null };
        const fit = measure(b.pts, shores, q);
        if (!fit) continue;
        // Not too long a way, straight against the shore, and so that one looks at the wall and not at its back.
        const score = -Math.abs(fit.deep - 140) - 2 * fit.skew - 30 * Math.max(0, dx) - (kind === 'suburbs' ? 40 : 0);
        if (score <= most) continue;
        most = score;
        q.deep = fit.deep;
        best = q;
        home = b;
      }
    }
  }
  if (!best || !home) return null;
  best.steeple = drowned(best, home, blocks.filter((b) => area.get(b.id) === 'water'));
  home.dam = best;
  area.set(home.id, 'dam');
  return home;
}

/** A place in the lake for the steeple: so deep that it stands in the water, and so close to the shore that one sees it from there. */
function drowned(q: Dam, home: Block, lakes: readonly Block[]): Dam['steeple'] {
  const shores = home.ring.filter((s) => s.line.kind === 'shore').map((s) => s.line.pts);
  for (let d = q.deep + 14; d < q.deep + 60; d += 4) {
    for (const a of [20, -20, 27, -27, 12, -12, 0]) {
      const [x, z] = spotOf(q, a, d);
      if (gorge(q, a, d) < -2 || !lakes.some((b) => inside(b.pts, x, z))) continue;
      const off = Math.min(...shores.map((p) => away(p, x, z)));
      if (off > 9 && off < 16) return [a, d];
    }
  }
  return null;
}

/** How far the wall is from the road here, or null if there is no room for a gorge. */
function measure(pts: Pts, shores: readonly Pts[], q: Dam): { deep: number; skew: number } | null {
  let near = Infinity;
  let far = 0;
  for (const a of ACROSS) {
    let d = 14;
    while (d < LONG + SKEW && inside(pts, ...spotOf(q, a, d))) d += 2;
    const [x, z] = spotOf(q, a, d);
    if (d < SHORT || !shores.some((p) => away(p, x, z) < 4)) return null;
    near = Math.min(near, d);
    far = Math.max(far, d);
  }
  if (near > LONG || far - near > SKEW) return null;
  const deep = near - 5;
  // Both edges have to stay on land all the way, and clear of everything around.
  for (const a of [-REALM, REALM]) for (let d = 12; d <= deep; d += 6) if (!inside(pts, ...spotOf(q, a, d))) return null;
  for (const a of [-REALM + 2, 0, REALM - 2]) for (let d = 12; d <= deep - 14; d += 6) if (shores.some((p) => away(p, ...spotOf(q, a, d)) < 7)) return null;
  return { deep, skew: far - near };
}

/** Is a stop here in the way of the entrance? */
export const blocks = (q: Dam | undefined, line: Line, side: number, s: number, half: number): boolean => q !== undefined && q.line.id === line.id && q.side === side && Math.abs(q.s - s) < half + WAY / 2 + 2;

/** The dam that the ground here belongs to: in the gorge, on the wall or in the basin behind it. */
export function owner(list: readonly Dam[], x: number, z: number): Dam | null {
  for (const q of list) {
    const [a, d] = frameOf(q, x, z);
    if (Math.abs(a) < RIM && d > HEAD && d < q.deep + BASIN + 20 && gorge(q, a, d) < 0) return q;
  }
  return null;
}
