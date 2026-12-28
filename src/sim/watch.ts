/**
 * Who has the hole in sight. The game has no rule of its own for that: it is whoever keeps the file
 * open, and whoever is about to strike. Both are read from the places where the game decides them,
 * so that nothing can be shown that is not true. People in the street do not count, they never did.
 */
import type { Crews } from './crews';
import type { Field } from './field';
import type { Services } from './services';
import type { Tender } from './tender';

/** The most dangerous first. */
export const WATCHERS = ['helicopter', 'tender', 'crawler', 'mixer', 'patrol'] as const;
export type Who = (typeof WATCHERS)[number];

export interface Watcher {
  who: Who;
  x: number;
  z: number;
  /** Keeps the file open. */
  holds: boolean;
  /** Is about to strike, or can from where it is. */
  aims: boolean;
}

export interface Watched {
  readonly hole: { x: number; z: number; r: number };
  readonly crews: Crews;
  readonly services: Services;
  readonly field: Field;
  readonly tender: Tender;
}

/** The most dangerous first, and of the same kind the closest. */
export function watchers({ hole, crews, services, field, tender }: Watched): Watcher[] {
  const out: Watcher[] = [];
  const add = (who: Who, at: { x: number; z: number }): void => void out.push({ who, x: at.x, z: at.z, holds: who === 'patrol', aims: who !== 'patrol' });
  // Something else may be taken for the hole. A lid goes where it was aimed, a mixer decides when it pours.
  const { heli, lid, air } = crews;
  if (heli.active && !air.fooled && (lid.phase === 'aim' || lid.phase === 'fall')) add('helicopter', heli);
  if (!crews.bait) for (const c of crews.inReach(hole)) add('mixer', c.obj);
  const { boat, plug } = tender;
  if (boat && (plug.phase === 'aim' || plug.phase === 'swing')) add('tender', boat.obj);
  const { rover, ring } = field;
  if (rover.obj && (ring.phase === 'mark' || ring.phase === 'shoot')) add('crawler', rover.obj);
  for (const o of services.lookingOn()) add('patrol', o);
  const far = (w: Watcher): number => Math.hypot(w.x - hole.x, w.z - hole.z);
  return out.sort((a, b) => WATCHERS.indexOf(a.who) - WATCHERS.indexOf(b.who) || far(a) - far(b));
}
