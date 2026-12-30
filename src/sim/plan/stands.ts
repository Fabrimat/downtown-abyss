/**
 * Places in a yard where a vehicle stands for a while: the spaces of a car park and the places at the pumps. Whoever
 * lays out a yard writes them down here, next to its drives, and does not have to know who uses them. This is about
 * what was planned. Whether something stands there right now is asked in the city itself, see `visits.ts`.
 */
import type { ArchKey } from '../archetypes';
import { FLARE, type Drive } from './drives';
import type { Pts } from './shape';

/** A thing without which a place is of no use. */
export interface Need {
  key: ArchKey;
  x: number;
  z: number;
}

/** A way into a shop for somebody on foot. It is only a note: the building is put there without it. */
export interface Door {
  /** On the pavement in front of the door. */
  x: number;
  z: number;
  /** Into the building. */
  dx: number;
  dz: number;
  /** Metres from there to where somebody is out of sight. */
  deep: number;
}

/** What is different from one kind of place to another. */
interface Kind {
  /** Metres of the shortest and of the longest vehicle that goes there. */
  from: number;
  to: number;
  /** Half the width and half the length of whatever may stand in one that somebody else drives past. */
  parked: readonly [number, number];
  /** Seconds that somebody stays, from and to. */
  stay: readonly [number, number];
  /** Of those who come past and fit in, so many turn in. Where it can be seen all of them do, if there is a place. */
  share: number;
  /** One only goes in there in reverse, to be loaded from behind. */
  tail: boolean;
}

export const KINDS: Readonly<Record<Stand['kind'], Kind>> = {
  space: { from: 0, to: 4.7, parked: [0.95, 2.3], stay: [25, 80], share: 0.7, tail: false },
  pump: { from: 0, to: 4.7, parked: [0.95, 2.3], stay: [14, 26], share: 0.7, tail: false },
  dock: { from: 6.5, to: 7.4, parked: [1.3, 3.75], stay: [40, 110], share: 0.75, tail: true },
  // Nobody turns in there from the road: a coach stands in it from the beginning, or nothing does.
  coach: { from: 8, to: 13, parked: [1.3, 4.8], stay: [40, 110], share: 0, tail: false },
};

export interface Stand {
  /** The same number in every run of a city. */
  id: number;
  /** The bay of a coach has its way out in front, like a pump. */
  kind: 'space' | 'pump' | 'dock' | 'coach';
  /** The middle of what stands there, and where its nose points when it has driven in forwards. */
  x: number;
  z: number;
  fx: number;
  fz: number;
  /** Room for something as large as this. */
  long: number;
  wide: number;
  /** The plan has parked something there. */
  taken: boolean;
  /** The pump. */
  need?: Need;
  /** Where somebody stands who fills up: x and z. */
  beside?: readonly [number, number];
  /** Middle of the lanes from the way in to this place, and from it to the way out. Without them it is along `aisle` of the drive. */
  into?: Pts;
  out?: Pts;
}

export interface Yard {
  /** Number of the block. */
  block: number;
  stands: Stand[];
  drives: Drive[];
  /** What the yard belongs to. When one of them is gone nobody comes any more. */
  needs: Need[];
  /** Where those who have parked go in. None where there is no shop. */
  doors: Door[];
  /** Thin things that no list knows, such as the posts of a roof: pairs of x and z. */
  posts: Pts;
  /** The middle of the ground, its direction along the road, half of its width and half of its depth. */
  x: number;
  z: number;
  ux: number;
  uz: number;
  hw: number;
  hd: number;
}

/** Most places in one yard: their numbers begin with that of the block. */
export const STANDS = 64;

/** The places of a yard for something this long and wide. */
export function places(y: Yard, long: number, wide: number, kind?: Stand['kind']): Stand[] {
  return y.stands.filter((s) => s.long >= long && s.wide >= wide && KINDS[s.kind].from <= long && KINDS[s.kind].to >= long && (!kind || s.kind === kind));
}

/** Metres before a dock that a lorry needs to back into it. */
const SWING = 8;

/** Is something this large at (x, z) clear of all stands, lanes and ways in of a yard? Trees and people keep off them. */
export function clearOf(y: Yard, x: number, z: number, r: number): boolean {
  for (const s of y.stands) {
    const dx = x - s.x;
    const dz = z - s.z;
    const by = dx * s.fx + dz * s.fz;
    if (by < s.long / 2 + r && by > -s.long / 2 - r - (KINDS[s.kind].tail ? SWING : 0) && Math.abs(dx * s.fz - dz * s.fx) < s.wide / 2 + r) return false;
  }
  // Across the pavement, and what a car needs on both sides of it to turn in.
  for (const d of y.drives) {
    const [ax, az, bx, bz] = d.aisle as [number, number, number, number];
    const l = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az)) || 1;
    const by = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l;
    const off = Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l;
    if (by > -5 && by < 2 + r && off < d.wide / 2 + (by < 0 ? FLARE : 0) + r) return false;
  }
  const lanes = [...y.drives.map((d) => d.aisle), ...y.stands.flatMap((s) => [s.into ?? [], s.out ?? []])];
  for (const p of lanes) {
    for (let k = 2; k < p.length; k += 2) {
      const ex = p[k]! - p[k - 2]!;
      const ez = p[k + 1]! - p[k - 1]!;
      const l = ex * ex + ez * ez;
      const u = l > 0 ? Math.max(0, Math.min(1, ((x - p[k - 2]!) * ex + (z - p[k - 1]!) * ez) / l)) : 0;
      const dx = x - p[k - 2]! - ex * u;
      const dz = z - p[k - 1]! - ez * u;
      if (dx * dx + dz * dz < (1.5 + r) * (1.5 + r)) return false;
    }
  }
  return true;
}
