/**
 * Ways from a road into a yard: car parks, petrol stations and whatever else vehicles use. The kerb is
 * lowered, asphalt runs across the pavement to the edge of the yard, and nothing stands in it.
 *
 * Whoever lays out a yard asks `room` for a place at the road and leaves a `Drive` there. The block hands
 * its drives on, so that the ground is painted and the furniture of the street keeps off them.
 */
import type { Surface } from './ground';
import type { Line } from './net';
import { along, type Pts } from './shape';
import { WALK, clearance, junction, round } from './streets';
import { BOX, boxAt } from './waiting';

export interface Drive {
  line: Line;
  /** The side of the line it is on: 1 right, -1 left. */
  side: 1 | -1;
  /** Metres along the line to its middle. At either end of a street it leads on from the turning circle. */
  s: number;
  /** Metres between its edges at the back of the pavement. At the kerb it is wider by `FLARE` on both sides. */
  wide: number;
  /** Two points on the edge of the yard that the asphalt reaches: x, z, x, z, the one with the smaller `s` first. */
  to: Pts;
  way: 'both' | 'in' | 'out';
  /** The middle of the lane inside, from the road to the spaces or the pumps. It stays free. */
  aisle: Pts;
  /** What it is made of. Asphalt if nothing is said. */
  ground?: { surface: Surface; colour: number };
  /** Number of the block. What came in by one drive of it may leave by another. */
  block: number;
}

/** A stop, and how far to both sides of its middle no drive may come. */
export interface Berth {
  side: number;
  s: number;
  half: number;
}

/** So much wider it is at the kerb, on each side. */
export const FLARE = 1.2;
/** Metres between a crossing, or the box of the cyclists in front of it, and the nearest drive. */
export const CROSSING = 4;
/** What a bus needs at its stop. */
export const BERTH = 7.5;
/** Metres between two drives. */
const APART = 3;

/** Width of the pavement beside a line. Country lanes have none. */
export const walkOf = (line: Line): number => (line.kind === 'link' || line.kind === 'street' ? WALK : 0);

/** Can a drive open onto this side of a road here? Two at one place are fine if they have some pavement between them. */
export function room(line: Line, side: number, s: number, wide: number, berths: readonly Berth[] = [], drives: readonly Drive[] = []): boolean {
  if (line.foot) return false;
  if ((line.kind !== 'link' && line.kind !== 'street' && line.kind !== 'lane') || line.climb) return false;
  const half = wide / 2 + FLARE;
  if (s - half < clearance(line, true) + boxAt(line, true) + CROSSING || s + half > line.length - clearance(line, false) - boxAt(line, false) - CROSSING) return false;
  if (berths.some((b) => b.side === side && Math.abs(b.s - s) < b.half + half)) return false;
  return drives.every((d) => d.line !== line || d.side !== side || Math.abs(d.s - s) >= half + d.wide / 2 + FLARE + APART);
}

/** No crossing takes more of a road than this. */
const WIDEST = 17;

/**
 * The same for whoever chooses a place while the plan is still being made. A crossing at the edge of a region grows when
 * the region behind it is made, may get its lights and boxes only then, and the choice may not depend on which of them
 * came first.
 */
export function always(line: Line, s: number, wide: number): boolean {
  if (line.foot) return false;
  if ((line.kind !== 'link' && line.kind !== 'street' && line.kind !== 'lane') || line.climb) return false;
  const half = wide / 2 + FLARE + CROSSING;
  const box = line.kind === 'lane' ? 0 : BOX;
  const keep = (atStart: boolean): number => {
    const n = atStart ? line.a : line.b;
    // Lines that two regions share have a fixed set of nodes.
    if (n.lines.some((l) => !l.open)) return WIDEST + box;
    // Whether there is room for a box also depends on the other end, so its place is kept in any case.
    return clearance(line, atStart) + (junction(n).signal ? box : 0);
  };
  return s - half >= keep(true) && s + half <= line.length - keep(false);
}

/** The place closest to `s`, and at most `by` metres away from it, where a drive can open. Null if there is none. */
export function nearest(line: Line, side: number, s: number, wide: number, by: number, berths: readonly Berth[] = [], drives: readonly Drive[] = []): number | null {
  for (let d = 0; d <= by; d++) for (const at of d ? [s + d, s - d] : [s]) if (room(line, side, at, wide, berths, drives)) return at;
  return null;
}

/** Does it go straight on from the end of a street? */
export const atEnd = (d: Pick<Drive, 'line' | 's'>): boolean => d.s <= 0 || d.s >= d.line.length;

/** The place `u` metres along the road from its middle and `v` metres from the kerb into the yard. */
export function spot(d: Pick<Drive, 'line' | 's' | 'side'>, u: number, v: number): [x: number, z: number] {
  const { line, side, s } = d;
  if (atEnd(d)) {
    const [x, z, dx, dz] = along(line.pts, s <= 0 ? 0 : line.length);
    const f = s <= 0 ? -1 : 1;
    const r = round(s <= 0 ? line.a : line.b);
    const out = Math.sqrt(Math.max(0, r * r - u * u)) + v;
    return [x + dx * f * out - dz * u, z + dz * f * out + dx * u];
  }
  const [x, z, dx, dz] = along(line.pts, s + u);
  const o = side * (line.half + v);
  return [x - dz * o, z + dx * o];
}

/** A drive that reaches a yard whose edge lies `by` metres behind the pavement, for whoever has no plot. */
export function drive(block: number, line: Line, side: 1 | -1, s: number, wide: number, aisle: Pts, way: Drive['way'] = 'both', by = 1): Drive {
  const d: Drive = { line, side, s, wide, to: [], way, aisle, block };
  const v = walkOf(line) + by;
  d.to = [...spot(d, -wide / 2, v), ...spot(d, wide / 2, v)];
  return d;
}
