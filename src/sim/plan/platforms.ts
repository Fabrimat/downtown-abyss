/**
 * The platform of a tram stop in a real city: outside its track, on one side of the street, and as long as the street
 * lets it be. Each side of a street has its own, so a stop may as well have only one.
 */
import type { ArchKey } from '../archetypes';
import type { Item } from './fill';
import type { Line } from './net';
import { lanesOf } from './profile';
import { along } from './shape';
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
/** What stands on a platform stands so high: a little less than its top, so that nothing hovers over it. */
export const ON = 0.26;
/** So far behind the edge at the track people wait. */
export const WAIT_AT = 0.7;
/** Metres behind a wide platform, and beyond its ends, that the benches and other things of the square leave free. */
const APRON = 4.5;
const BEYOND = 3;
const FURNITURE: ReadonlySet<ArchKey> = new Set<ArchKey>(['bench', 'stonebench', 'ironbench', 'bin', 'lamp', 'globelamp', 'planter', 'longplanter', 'boxes']);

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

/** Somebody of the square who stands or sits on a platform does so on top of it, not in it. */
export function perch(lines: readonly Line[], it: Item): void {
  if (it.arch.cat !== 'people' || it.y !== undefined) return;
  const on = lines.some((l) =>
    (l.halts ?? []).some((h) => {
      const p = platformOf(l, h.s);
      if (!p || p.narrow) return false;
      const [x, z, dx, dz] = along(l.pts, h.s);
      const off = ((it.z - z) * dx - (it.x - x) * dz) * h.side;
      return Math.abs((it.x - x) * dx + (it.z - z) * dz) <= (p.slabs * SLAB_LONG) / 2 && off >= p.from && off <= p.to;
    }),
  );
  if (on) it.y = ON;
}

/** Is this a thing of the square, or somebody sitting or standing about on it, that crowds the platform of one of these lines? */
export function crowds(lines: readonly Line[], it: Item): boolean {
  if (!FURNITURE.has(it.arch.key) && it.folk?.act === undefined) return false;
  return lines.some((l) =>
    (l.halts ?? []).some((h) => {
      const p = platformOf(l, h.s);
      if (!p || p.narrow) return false;
      const [x, z, dx, dz] = along(l.pts, h.s);
      const u = Math.abs((it.x - x) * dx + (it.z - z) * dz);
      const off = ((it.z - z) * dx - (it.x - x) * dz) * h.side;
      const end = (p.slabs * SLAB_LONG) / 2 + RAMP;
      if (u > end + BEYOND || off > p.to + APRON) return false;
      // On the platform itself stand only its own things, beyond its ends nothing at all.
      return off > p.to + 0.05 || (u > end && off > p.from - 0.5);
    }),
  );
}
