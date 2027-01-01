/**
 * What the width of a street is used for. Everybody who shares a street reads it here: the paint on the
 * asphalt, the stops and those who drive. A whole link between two places has one profile, which `macro.ts`
 * chooses, so the fields on both sides of it agree, and the width only changes at the junction in a place.
 *
 * `half` of a line stays what it was: the distance from the middle to the kerb.
 */
import type { Line } from './net';

/**
 * avenue, bus, cycle and tram are wide roads between large places, state goes on from town to town, road is a narrow one
 * with room for cycles, provincial a narrow one without, path is a way through a park, and route one for cycles alone.
 * `strip` is a tram road without room for cycles, only in real cities.
 * `promenade` belongs to people on foot, with both tracks in the middle between two rows of planters, only in real cities. Nobody drives there but those with a siren.
 * `boulevard` has the cars in the middle and a track on either side, far enough out for a row of trees between, only in real cities.
 * In an old town a tram has no ground of its own: `setts` is a narrow street where the rails lie in the one lane that everybody uses.
 */
export type Profile = 'avenue' | 'bus' | 'cycle' | 'tram' | 'strip' | 'promenade' | 'boulevard' | 'setts' | 'state' | 'road' | 'provincial' | 'path' | 'route';
export type Use = 'car' | 'bus' | 'cycle' | 'tram';

export interface Lane {
  readonly use: Use;
  /** Metres from the middle of the road to the middle of the lane. The same on both sides. */
  readonly at: number;
  readonly wide: number;
}

/** Width of a lane for cars, of a cycle path, and of the strip for one track. */
export const LANE = 3.4;
export const CYCLE = 1.8;
export const TRACK = 3.3;

const INNER: Lane = { use: 'car', at: 1.8, wide: LANE };
const OUTER: Lane = { use: 'car', at: 5.2, wide: LANE };

const LANES: Readonly<Record<Profile, readonly Lane[]>> = {
  avenue: [INNER, OUTER],
  bus: [INNER, { use: 'bus', at: 5.2, wide: LANE }],
  cycle: [INNER, OUTER, { use: 'cycle', at: 7.95, wide: CYCLE }],
  tram: [{ use: 'tram', at: 1.8, wide: TRACK }, OUTER, { use: 'cycle', at: 7.95, wide: CYCLE }],
  // Room for lorries, and a strip beside the line at the edge.
  state: [{ use: 'car', at: 1.9, wide: 3.6 }],
  strip: [{ use: 'tram', at: 1.8, wide: TRACK }, OUTER],
  promenade: [{ use: 'tram', at: 1.8, wide: TRACK }, { use: 'car', at: 9.75, wide: LANE }],
  boulevard: [INNER, { use: 'tram', at: 9, wide: 4.6 }],
  setts: [{ use: 'tram', at: 1.8, wide: TRACK }, { use: 'car', at: 1.8, wide: 3.6 }],
  road: [INNER, { use: 'cycle', at: 4.55, wide: CYCLE }],
  provincial: [{ use: 'car', at: 1.6, wide: 3.2 }],
  path: [{ use: 'cycle', at: 1.2, wide: 2.2 }],
  route: [{ use: 'cycle', at: 0.95, wide: 1.9 }],
};

/** Metres from the middle to the kerb. A path keeps the width of the lane it is made of. */
export const HALF: Readonly<Record<Exclude<Profile, 'path'>, number>> = { avenue: 7, bus: 7, cycle: 8.9, tram: 8.9, strip: 7, promenade: 11.5, boulevard: 11.5, setts: 3.6, state: 4.7, road: 5.5, provincial: 3.3, route: 1.9 };

/** Streets without a profile have one lane each way, by their width. */
const PLAIN = new Map<number, readonly Lane[]>();

/** All lanes on one side of a road, from the middle to the kerb. */
export function lanesOf(line: Line): readonly Lane[] {
  if (line.profile) return LANES[line.profile];
  let l = PLAIN.get(line.half);
  if (!l) PLAIN.set(line.half, (l = [{ use: 'car', at: line.half / 2, wide: line.half }]));
  return l;
}

/** Is there a lane or a path for cycles, or does the whole street belong to them? */
export function cyclable(line: Line): boolean {
  return line.guests === true || laneFor(line, 'cycle') !== null;
}

/** The lane for one use, or null. Of several the one closest to the kerb. */
export function laneFor(line: Line, use: Use): Lane | null {
  let found: Lane | null = null;
  for (const l of lanesOf(line)) if (l.use === use) found = l;
  return found;
}

const motor = (l: Lane): boolean => l.use === 'car' || l.use === 'bus';

/** The lanes that motor traffic counts: `line.lanes` of them, with a bus lane last. */
export function motorLane(line: Line, lane: number): Lane {
  const all = lanesOf(line);
  let n = 0;
  let last = all[0]!;
  for (const l of all) {
    if (!motor(l)) continue;
    last = l;
    if (n++ === lane) break;
  }
  return last;
}

/** Lanes for motor traffic in each direction. */
export function motorLanes(profile: Profile): number {
  return Math.max(1, LANES[profile].filter(motor).length);
}

/** Do the rails of the trams lie in the lane of everybody else? */
export function mixed(line: Line): boolean {
  return line.profile === 'setts';
}

/** One of the main roads between large places. */
export function broad(line: Line): boolean {
  return line.profile === 'avenue' || line.profile === 'bus' || line.profile === 'cycle' || line.profile === 'tram' || line.profile === 'setts';
}
