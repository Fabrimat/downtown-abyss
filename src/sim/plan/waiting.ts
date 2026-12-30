/**
 * Advanced boxes: at a light the vehicles with an engine stop further back, and in front of them there is a
 * box in which cyclists wait side by side, where everybody sees them, and from which they ride off first.
 * A cycle path or a marked lane leads into each of them. On all other streets everybody waits at the same line.
 */
import type { Line } from './net';
import { laneFor, mixed } from './profile';
import { clearance, junction } from './streets';

/** Metres from the line of the bicycles to the line of all others. */
export const BOX = 4;
/** Metres of open road that there have to be between two junctions for one. */
const ROAD = 45;

/** Metres that the vehicles stop further back at one end of a line. 0 where there is no box. */
export function boxAt(l: Line, atStart: boolean): number {
  if ((l.kind !== 'link' && l.kind !== 'street') || l.bare) return 0;
  if (!laneFor(l, 'cycle') || !junction(atStart ? l.a : l.b).signal) return 0;
  return l.length - clearance(l, true) - clearance(l, false) > ROAD ? BOX : 0;
}

/** Metres from the middle of the road to the left edge of the box: clear of the tracks of the trams, unless these lie in the lane. */
export function boxFrom(l: Line): number {
  const track = mixed(l) ? null : laneFor(l, 'tram');
  return track ? track.at + track.wide / 2 + 0.15 : l.lanes > 1 ? 0.42 : 0.2;
}
