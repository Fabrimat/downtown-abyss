/**
 * The platform of a tram stop in a real city: outside its track, on one side of the street, and as long as the street
 * lets it be. Each side of a street has its own, so a stop may as well have only one.
 */
import type { Line } from './net';
import { lanesOf } from './profile';
import { trackAt } from './tracks';

/** From the middle of a track to the edge of the platform beside it. A tram reaches 1.3 m. */
const GAP = 1.34;
/** Depth of a platform, and of the narrow one where cars pass close by. */
export const DECK = 2.05;
export const NARROW = 0.78;
/** Length of one slab, of a ramp, and the most slabs in a row. */
export const SLAB_LONG = 3.9;
export const RAMP = 1.2;
const MOST = 6;

export interface Platform {
  /** Metres from the middle of the street to the edge at the track, and to its back. */
  from: number;
  to: number;
  slabs: number;
  /** A lane for cars passes behind the track: nothing but the edge, and what one needs to wait stays on the pavement. */
  narrow: boolean;
}

/** The platform of a stop with its middle `s` metres along a line, or null where the city is not a real one. */
export function platformOf(l: Line, s: number): Platform | null {
  if (!l.halts) return null;
  const from = trackAt(l) + GAP;
  const narrow = lanesOf(l).some((q) => q.use === 'car' && q.at - q.wide / 2 > from - 0.1 && q.at - q.wide / 2 < from + DECK);
  const room = 2 * Math.min(s, l.length - s) - 2 * RAMP - 1;
  const slabs = Math.max(2, Math.min(MOST, Math.floor(room / SLAB_LONG)));
  return { from, to: from + (narrow ? NARROW : DECK), slabs, narrow };
}
