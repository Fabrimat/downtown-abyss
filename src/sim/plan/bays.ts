/**
 * Stops on a street with cycle paths. Where there is room the path bends behind the stop: people wait on an island
 * between the path and the road, and walk over the path at one marked place. Where there is none, the path rises
 * to the height of the pavement along the stop, and cyclists wait while people get on and off.
 *
 * Trams stop in the middle of the road. There the platform lies right beside the track, and the lane of the cars swings
 * around it to the kerb, with the cycle path behind that. People cross both at one place, and everybody lets them.
 */
import type { Line } from './net';
import { laneFor } from './profile';
import { locate } from './shape';
import { clearance, WALK } from './streets';
import { boxAt } from './waiting';

export interface Bay {
  readonly side: number;
  /** Metres from the start of the line to the middle of the stop. */
  readonly s: number;
  readonly island: boolean;
  /** It lies beside the track, and the cars drive behind it. */
  readonly deck?: boolean;
  /** A raised path with a platform of tiles on it, which the path goes on over. */
  readonly platform?: boolean;
}

/** Half the length of the island, and the metres in which the path swings behind it. */
export const ISLE = 7.2;
export const SWING = 7;
/** Half the length of a platform beside the track, and what everybody who drives around it keeps free at its ends. */
export const PLATFORM = 9.5;
const CORNER = 1.5;
/** Metres from the middle of the road to the two edges of a platform, and how far the lane of the cars moves over for it. */
export const TRACKSIDE = 3.5;
export const LANESIDE = 5.65;
export const BEND = 2.075;
/** Where people cross to it, from its middle against the traffic. */
export const REACHED = 8;
/** Half the length of a stop where the path is only raised. */
export const RAISED = 6.5;
/** Metres from the kerb of the road to the middle of the path behind an island, and how wide it is there. */
const BEHIND = 0.9;
export const SLIM = 1.4;
/** Where people cross the path, from the middle of the island against the traffic, and half the width of the crossing. */
export const CROSS = 5.6;
export const ZEBRA = 1;
/** From the edge of the island at the road: where people wait, the middle of the shelter, and the sign. */
export const WAIT = 0.6;
export const SHELTER = 1.35;
export const SIGN = 0.35;

/** Is there room for something of this length on both sides of a stop, clear of the junctions and the boxes in front of them? */
function roomy(l: Line, s: number, half: number): boolean {
  return s - half > clearance(l, true) + boxAt(l, true) && s + half < l.length - clearance(l, false) - boxAt(l, false);
}

/** What a stop looks like on this street, or null where no cycle path passes it. */
export function bay(l: Line, stop: { side: number; s: number }, tram = false): Bay | null {
  if (!laneFor(l, 'cycle')) return null;
  const { side, s } = stop;
  if (tram && roomy(l, s, PLATFORM + CORNER + SWING + 0.5)) return { side, s, island: true, deck: true };
  const room = roomy(l, s, ISLE + SWING + 1);
  // A narrow road has houses close to it on both sides, and the bus stops in the only lane.
  return { side, s, island: room && l.half > 8 };
}

/** Metres from the middle of the road to its edge at a stop: the kerb of the island, or the raised path. */
export function edge(l: Line): number {
  const c = laneFor(l, 'cycle');
  return c ? c.at - c.wide / 2 : l.half;
}

/** Metres from the middle of the road to the edge at which people wait. */
export function front(l: Line, b: Bay): number {
  return b.deck ? TRACKSIDE : edge(l);
}

/** Half the length of the part of a stop along which the path stays where it has swung to. */
export function longOf(b: Bay): number {
  return b.deck ? PLATFORM + CORNER : b.island ? ISLE : RAISED;
}

/** Metres from the middle of a stop to where the path is back in its place. */
export function reachOf(b: Bay): number {
  return longOf(b) + (b.island ? SWING : 0);
}

/** Metres from the start of the line to the crossing that leads to an island. */
export function crossAt(b: Bay): number {
  return b.s - b.side * (b.deck ? REACHED : CROSS);
}

/** How far the lane of the cars has moved over at `s`, on one side of the road. */
export function bentAt(side: number, s: number, bays: readonly Bay[]): number {
  for (const b of bays) if (b.deck && b.side === side) return BEND * swung(b, s);
  return 0;
}

/** How far a path has swung to the back at `s`: 0 along the road, 1 behind the island. */
export function swung(b: Bay, s: number): number {
  if (!b.island) return 0;
  const d = Math.abs(s - b.s) - longOf(b);
  if (d <= 0) return 1;
  if (d >= SWING) return 0;
  const u = 1 - d / SWING;
  return u * u * (3 - 2 * u);
}

/** Metres from the middle of the road to the middle of the cycle path on one side, at `s` metres from the start of the line. */
export function pathAt(l: Line, side: number, s: number, bays: readonly Bay[]): number {
  const at = laneFor(l, 'cycle')!.at;
  for (const b of bays) if (b.side === side && b.island) return at + (l.half + BEHIND - at) * swung(b, s);
  return at;
}

/** Metres from the middle of the road to where people walk past a stop. */
export function besideAt(l: Line, usual: number, side: number, s: number, bays: readonly Bay[]): number {
  for (const b of bays) if (b.side === side && b.island) return usual + (l.half + (BEHIND + SLIM / 2 + WALK) / 2 - usual) * swung(b, s);
  return usual;
}

/** Is this place on an island or on a raised path? `o` is metres from the middle of the road on that side. */
export function raised(l: Line, side: number, s: number, o: number, bays: readonly Bay[]): boolean {
  for (const b of bays) {
    if (b.side !== side) continue;
    const by = Math.abs(s - b.s);
    if (b.deck ? o >= TRACKSIDE && o < LANESIDE && by < PLATFORM : o >= edge(l) && by < (b.island ? ISLE + SWING / 2 : RAISED)) return true;
  }
  return false;
}

/** Metres from the edge of the path behind an island to a place on it. Below 0 beside it. */
export function within(l: Line, x: number, z: number, bays: readonly Bay[]): number {
  if (!bays.some((b) => b.island)) return -Infinity;
  const [d, s, side] = locate(l.pts, x, z);
  if (!bays.some((b) => b.island && b.side === side && Math.abs(s - b.s) < reachOf(b))) return -Infinity;
  return SLIM / 2 - Math.abs(d - pathAt(l, side, s, bays));
}
