/**
 * Advanced boxes: at a light the vehicles with an engine stop further back, and in front of them there is a
 * box in which cyclists wait side by side, where everybody sees them, and from which they ride off first.
 */
import type { Line } from './net';
import { laneFor } from './profile';
import { clearance, junction } from './streets';

/** Metres from the line of the bicycles to the line of all others. */
export const BOX = 4;
/** Metres of open road that there have to be between two junctions for one. */
const ROAD = 45;

/** Metres that the vehicles stop further back at one end of a line. 0 where there is no box. */
export function boxAt(l: Line, atStart: boolean): number {
  if (l.kind !== 'link' && l.kind !== 'street') return 0;
  if (!junction(atStart ? l.a : l.b).signal) return 0;
  return l.length - clearance(l, true) - clearance(l, false) > ROAD ? BOX : 0;
}

/** The most that there may be, before all the roads of a junction are known: it only gets its light with the last of them. */
export const mostBox = (l: Line): number => (l.kind === 'link' || l.kind === 'street' ? BOX : 0);

/** Metres from the middle of the road to the left edge of the box: clear of the tracks of the trams. */
export function boxFrom(l: Line): number {
  const track = laneFor(l, 'tram');
  return track ? track.at + track.wide / 2 + 0.15 : l.lanes > 1 ? 0.42 : 0.2;
}
