/**
 * Tracks beside the two main ones: loops where trains call while others pass, sidings, and the
 * end of a railway in a big town, where several tracks end at their buffers side by side.
 *
 * They are not lines of their own. A stretch of railway carries a layout, and every track in it
 * is a distance from the middle of that line, which grows from the main track over a ramp. So
 * trains, rails, platforms and the people on them all follow from the same few numbers.
 *
 * Distances to the side are positive on the right hand when looking from a to b.
 */
import { atan2 } from '../../core/exact';
import { smoothstep } from '../../core/math';
import { hash } from '../../core/rng';
import { ARCH, type Archetype } from '../archetypes';
import type { Item } from './chunk';
import { cargo, tracks } from './goods';
import type { Line } from './net';
import { TRACK, crossing, zone } from './rails';
import { along, type Pts } from './shape';

export interface Lane {
  readonly off: number;
  /** Where it leaves: 0 from the main track of the direction of travel, or else from this distance. */
  readonly base: number;
  /** Trains call here. On the others something is parked. */
  readonly calls: boolean;
}

/** Part of a platform: where its middle is along the line and beside it. */
export interface Deck {
  readonly s: number;
  readonly off: number;
  /** People wait here. */
  readonly waits: boolean;
  /** Where they come from and go to, in metres along the line from the middle: stairs, or the hall at the end. */
  readonly way: number;
}

export interface Layout {
  /** 0 when the line goes on at both ends, 1 when it ends at b, -1 when it ends at a. */
  readonly end: -1 | 0 | 1;
  readonly lanes: readonly Lane[];
  readonly decks: readonly Deck[];
  /** The side of the station building. In a goods yard the containers are there. */
  readonly house: -1 | 1;
  /** Metres between the buffers and the end of the stretch, for the building across it. */
  readonly head: number;
  /** For goods, not for people: see goods.ts. */
  readonly goods: boolean;
  /** The line goes on, but trains that come from its beginning may end here: a switch leads them back from their platform. */
  readonly turns?: boolean;
  /** The building is one of the map, so many metres from the middle of the line. Up to there the ground is paved, like the first platform. */
  readonly wall?: number;
  /** The way from the door to the next road. The plan finds it when the streets are there. */
  gate?: Gate;
}

/** A paved way: from the door to the middle of a road, `s` metres along it. */
export interface Gate {
  readonly pts: Pts;
  readonly line: Line;
  readonly s: number;
}

/** Metres in which a track gets to its place. */
export const RAMP = 52;
/** Length of a stretch with loops, and of one that ends. */
export const LOOP = 208;
export const TERMINAL = 172;
/** Half of its width, everything included. */
export const YARD_HALF = 24;
/** Metres between the buffers of a terminal and the end of its stretch. */
const HEAD = 16;
/** Middle of the tracks beside a platform, on its far side, and of a siding beyond. */
const OUTER = 10.5;
const SIDING = 18.7;
/** How far from the middle of the line the middle of a platform is. */
const DECK_AT = 6.4;
export const PIECE = 30.4;
/** From the middle of a platform to the stairs on it, or to the hall across the end of the tracks. */
const STAIRS = 12.9;
const HALL = 22;

export type Kind = 'loop' | 'terminal' | 'goods';

export function layout(kind: Kind, end: -1 | 0 | 1, house: -1 | 1, line: Pick<Line, 'pts' | 'length'>): Layout {
  if (kind === 'goods' && end !== 0) return tracks(end, house);
  const decks: Deck[] = [];
  // Seen from the buffers, or from the middle.
  const from = end > 0 ? line.length - HEAD - 20 : end < 0 ? HEAD + 20 : line.length / 2 - PIECE / 2;
  for (const off of [-DECK_AT, DECK_AT]) {
    for (let k = 0; k < 2; k++) {
      const s = from + PIECE * k * (end > 0 ? -1 : 1);
      // On the way through they wait where the train is long past the switches when it stops: on the first half.
      const waits = k === (end === 0 && off < 0 ? 1 : 0);
      if (waits || straight(line, s)) decks.push({ s, off, waits, way: !waits ? 0 : end !== 0 ? HALL * end : off > 0 ? STAIRS : -STAIRS });
    }
  }
  const lanes: Lane[] = [-1, 1].map((f) => ({ off: OUTER * f, base: 0, calls: true }));
  if (kind === 'terminal') for (const f of [-1, 1]) lanes.push({ off: TRACK * f, base: 0, calls: true });
  lanes.push({ off: -SIDING * house, base: -OUTER * house, calls: false });
  return { end, lanes, decks, house, head: HEAD, goods: false };
}

/** Metres that the hall of a terminal reaches beyond the end of its line. */
const PORCH = 1.5;

/** The door of a large station, and the way out of it. */
export function entrance(line: Line): [x: number, z: number, dx: number, dz: number] {
  const y = line.layout!;
  if (y.end !== 0) {
    const [x, z, dx, dz] = along(line.pts, y.end > 0 ? line.length : 0);
    return [x + dx * y.end * PORCH, z + dz * y.end * PORCH, dx * y.end, dz * y.end];
  }
  const [x, z, dx, dz] = along(line.pts, line.length / 2);
  return [x - dz * y.house * YARD_HALF, z + dx * y.house * YARD_HALF, -dz * y.house, dx * y.house];
}

/** Would a platform fit beside the rails around this place? */
export function straight(line: Pick<Line, 'pts' | 'length'>, s: number): boolean {
  const [x, z, dx, dz] = along(line.pts, s);
  for (const d of [-PIECE / 2, PIECE / 2]) {
    const [px, pz] = along(line.pts, s + d);
    if (Math.abs((px - x) * dz - (pz - z) * dx) > 0.35) return false;
  }
  return true;
}

/** How far a track is from the middle of its line, for somebody who comes in or goes out along `dir`. */
export function aside(line: Line, lane: Lane | null, s: number, dir: number): number {
  const main = TRACK * dir;
  const y = line.layout;
  if (!lane || !y) return main;
  const left = y.end > 0 ? s : y.end < 0 ? line.length - s : Math.min(s, line.length - s);
  if (lane.base !== 0) {
    // It leaves its neighbour, which may still be on the way to its own place there.
    const from = TRACK * Math.sign(lane.base);
    return from + (lane.base - from) * smoothstep(0, RAMP, left) + (lane.off - lane.base) * smoothstep(RAMP * 0.6, RAMP * 1.6, y.end < 0 ? line.length - s : s);
  }
  return main + (lane.off - main) * smoothstep(0, RAMP, left);
}

/** A track that has to be laid: between two distances along its line, `aside` tells where. */
export interface Course {
  readonly lane: Lane | null;
  readonly dir: number;
  readonly from: number;
  readonly to: number;
}

/** All tracks of a stretch with a layout, those that others branch off first. Each of them ends on another track, at an end of the line or at buffers. */
export function courses(line: Line): Course[] {
  const y = line.layout!;
  const out: Course[] = [];
  const all = { from: 0, to: line.length };
  if (y.end === 0) for (const dir of [1, -1]) out.push({ lane: null, dir, ...all });
  // Into a terminal and out of it lead two different ways, which are one behind the switches.
  const [lo, hi] = reach(line, null);
  const throat = y.end > 0 ? { from: lo, to: RAMP } : { from: line.length - RAMP, to: hi };
  for (const lane of y.lanes) {
    if (lane.base !== 0) continue;
    if (y.end === 0) out.push({ lane, dir: Math.sign(lane.off), ...all });
    else out.push({ lane, dir: 1, from: lo, to: hi }, { lane, dir: -1, ...throat });
    if (y.end === 0 && y.turns && lane.off > 0) out.push({ lane, dir: -1, from: 0, to: RAMP });
  }
  for (const lane of y.lanes) {
    if (lane.base === 0) continue;
    const [from, to] = reach(line, lane);
    out.push({ lane, dir: Math.sign(lane.base), from, to });
  }
  return out;
}

/** Where a track of a layout begins and ends, in metres along its line. */
export function reach(line: Line, lane: Lane | null): [number, number] {
  const y = line.layout!;
  const lo = y.end < 0 ? y.head : 0;
  const hi = line.length - (y.end > 0 ? y.head : 0);
  if (!lane || lane.base === 0) return [lo, hi];
  // A siding begins on the ramp of its neighbour and ends before the next one.
  return y.end < 0 ? [lo, hi - RAMP * 0.6] : y.end > 0 ? [RAMP * 0.6, hi] : [RAMP * 0.6, hi - RAMP];
}

/**
 * What a train has to hold for a part of a station: a number that no node has. Every direction
 * has its own switches on the way through, at the end of a railway all share the same.
 */
export function gate(line: Line, part: 'in' | 'out' | 'lane', dir: number, lane: Lane | null = null): number {
  const y = line.layout!;
  const f = dir > 0 ? 0 : 1;
  const k = part === 'lane' ? 1 + y.lanes.indexOf(lane!) : y.end !== 0 ? 60 : (part === 'in' ? 60 : 62) + f;
  return line.id + k / 64;
}

/** A signal beside a track, for trains that go along `dir`. */
export interface Semaphore {
  readonly line: Line;
  readonly dir: number;
  /** Along the line and beside it. */
  readonly s: number;
  readonly off: number;
  /** What a train has to hold to pass it. */
  readonly z: number;
  /** And this as well, where the way out leads over the switches of those who come in. */
  readonly also?: number;
  /** The track it stands at. Null for the main one. */
  readonly lane: Lane | null;
}

/** From the middle of a track to its signal, and from the signal to the switches. */
const BESIDE = 2.35;
const BEFORE = 8;

/** All signals along a railway: in front of junctions, and on both sides of the switches of a station. */
export function semaphores(line: Line): Semaphore[] {
  const out: Semaphore[] = [];
  const y = line.layout;
  const put = (dir: number, s: number, track: number, z: number, lane: Lane | null = null, also?: number): void => {
    out.push({ line, dir, s, off: track + BESIDE * dir, z, lane, ...(also === undefined ? {} : { also }) });
  };
  for (const dir of [1, -1]) {
    // Metres along the line from metres on the way.
    const at = (d: number): number => (dir > 0 ? d : line.length - d);
    if (y) {
      if (y.end !== -dir) put(dir, at(1), TRACK * dir, gate(line, 'in', dir));
      if (y.end === dir) continue;
      const z = gate(line, 'out', dir);
      if (y.end === 0) put(dir, at(line.length - RAMP), TRACK * dir, z);
      for (const l of y.lanes) if (l.calls && (y.end !== 0 || Math.sign(l.off) === dir || (y.turns && dir < 0))) put(dir, at(line.length - RAMP), l.off, z, l, y.end === 0 && Math.sign(l.off) !== dir ? gate(line, 'in', -dir) : undefined);
    } else if (line.open && line.length > 40) {
      const node = dir > 0 ? line.b : line.a;
      if (crossing(node)) put(dir, at(line.length - BEFORE), TRACK * dir, zone(node));
    }
  }
  return out;
}

/** Vehicles that nobody needs today, one length after the other. */
const STOCK = 12.7;
const PAINT = [0x2f8f9d, 0xe4574c, 0x4a5f8f, 0x4aa38a] as const;

/** Everything that stands in a stretch with a layout, except its platforms. */
export function furnish(line: Line, seed: number): Item[] {
  const y = line.layout!;
  if (y.goods) return cargo(line, seed);
  const out: Item[] = [];
  const roll = hash(seed, line.id % 4294967296, 1, 732);
  const put = (arch: Archetype, s: number, off: number, turn: number, tint = 0xffffff): void => {
    const [x, z, dx, dz] = along(line.pts, s);
    // `turn`: 1 looks along the line, -1 against it, 2 to its right, -2 to its left.
    const [fx, fz] = turn === 2 ? [-dz, dx] : turn === -2 ? [dz, -dx] : [dx * turn, dz * turn];
    out.push({ arch, x: x - dz * off, z: z + dx * off, yaw: atan2(fx, fz), sx: 1, sy: 1, sz: 1, tint });
  };
  const hall = [0xd9a86c, 0xc8745a, 0xe2cfa4][roll % 3]!;
  if (y.end !== 0) {
    put(ARCH.terminus, y.end > 0 ? line.length - 7 : 7, 0, y.end, hall);
    for (const l of y.lanes) {
      const [s0, s1] = reach(line, l);
      put(ARCH.buffers, y.end > 0 ? s1 + 0.6 : s0 - 0.6, l.off, -y.end, 0xd9483b);
    }
  } else {
    if (y.wall === undefined) put(ARCH.station, line.length / 2, y.house * 18.6, y.house * 2, hall);
    for (const d of y.decks) {
      if (!d.waits) continue;
      const [x, z, dx, dz] = along(line.pts, d.s);
      // The way in looks at the middle of the platform.
      out.push({ arch: ARCH.stairs, x: x - dz * d.off + dx * d.way, z: z + dx * d.off + dz * d.way, yaw: atan2(dz, -dx) + (d.way > 0 ? 0 : Math.PI), sx: 1, sy: 1, sz: 1, tint: hall });
    }
  }
  for (const l of y.lanes) {
    if (l.calls) continue;
    const [s0, s1] = reach(line, l);
    const lo = s0 + (y.end < 0 ? 5 : RAMP + 3);
    const hi = s1 - (y.end < 0 ? RAMP + 3 : 5);
    if (y.end === 0) put(ARCH.buffers, s1 + 0.6, l.off, -1, 0xd9483b);
    const most = Math.floor((hi - lo) / STOCK);
    // Shifted with its sign: another number of vehicles would move everything after them in the chunk.
    const n = Math.max(2, most - ((roll >> 4) % 3));
    const tint = PAINT[(roll >>> 6) % 4]!;
    for (let k = 0; k < Math.min(n, most); k++) put(k === 0 ? ARCH.loco : ARCH.carriage, y.end < 0 ? lo + STOCK * (k + 0.5) : hi - STOCK * (k + 0.5), l.off, y.end < 0 ? -1 : 1, tint);
  }
  return out;
}
