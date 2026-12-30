/**
 * What belongs to a motorway besides the road: service areas, toll gates and large signs.
 *
 * A service area is a piece of the motorway like any other, only much wider, with one half for each direction. A lane
 * leaves the hard shoulder and comes back to it further on. Beside it lie the pumps and the places to park, and behind
 * those a second lane that leads out again, so nobody ever has to reverse. Then comes a house with a terrace. So whoever
 * stops there has never left the motorway, nothing has to join it, and nobody crosses it on foot.
 *
 * Everything in a half is told by `u`, metres along the road as one drives there, 0 in the middle, and `o`, metres from
 * the middle of the motorway.
 */
import { hash01 } from '../../core/rng';
import type { Line, Node } from './net';
import { rampEnd } from './net';
import { along, curve, type Pts } from './shape';
import { bridged } from './spans';

/** Length of the piece. */
export const LONG = 264;
/** From the middle of the motorway to the lane that leads in, and to the one that leads out. Half of their width. */
export const THROUGH = 19.4;
export const LEAVES = 32.6;
export const NARROW = 2;
/** Where the lane leaves the hard shoulder and where it is on its own, and the same at the other end. */
export const OUT = [10, 58] as const;
export const BACK = [LONG - 66, LONG - 18] as const;
/** The second lane begins and ends at the first one: from and to where along `u`. */
export const FORK = [-72, -54] as const;
export const JOIN = [46, 66] as const;
/** What is paved: from and to along `u`, and from the middle of the road. */
export const LOT = [-64, 58, 15.4, 49] as const;
/** The kerb between the second lane and the pavement in front of the house. */
export const KERB = LEAVES + NARROW + 0.6;

export type Size = 'car' | 'lorry';
/** Where somebody stands: at a pump, or in a space. */
export interface Place {
  kind: 'fuel' | Size;
  u: number;
  o: number;
  /** Direction in which it lies, along the road and away from it. */
  fu: number;
  fo: number;
  /** What has been parked there for hours, or null for everybody who comes. */
  taken: Parked | null;
}

/** Spaces lie at an angle, so that one drives in from one lane and out to the other one. */
const TURNS = { car: [0.574, 0.819], lorry: [0.819, 0.574] } as const;
const MIDDLE = 26;
const PITCH = { car: 3.54, lorry: 7 } as const;
const COUNT = { car: 6, lorry: 4 } as const;
/** Middle of the first space of each kind: where cars come first, and on the other side of the road, where lorries do. */
const FIRST = [{ car: -18, lorry: 8.5 }, { car: 17, lorry: -13 }] as const;
/** The pumps stand between two rows of places. Lorries only fit into the one closer to the road. */
export const PUMPS = -46;
export const ISLAND = 29.8;
const BESIDE = 27.4;
const APART = 3.5;
export type Parked = 'car' | 'estate' | 'van' | 'sedan' | 'mini' | 'suv' | 'truck' | 'tanker' | 'coach' | 'transporter';
const PARKED = { car: ['car', 'estate', 'van', 'sedan', 'mini', 'suv'], lorry: ['truck', 'tanker', 'coach', 'transporter'] } as const satisfies Record<Size, readonly Parked[]>;
/** How many of the spaces are taken for good. */
const FULL = 0.36;

/** The same number for the same half of the same area, always. */
export const luck = (l: Line, side: number, salt: number): number => hash01(Math.round(l.a.x), Math.round(l.a.z), side, 870 + salt);

/** Which half has the lorries first? */
export const swapped = (l: Line, side: number): boolean => side > 0 === luck(l, 0, 0) < 0.5;

/** Everything where somebody can stand in one half. */
export function places(l: Line, side: number): Place[] {
  const out: Place[] = [];
  // Those further on first: whoever takes them is in nobody's way.
  for (const u of [PUMPS + APART, PUMPS - APART]) for (const o of [BESIDE, LEAVES]) out.push({ kind: 'fuel', u, o, fu: 1, fo: 0, taken: null });
  const first = FIRST[swapped(l, side) ? 1 : 0];
  for (const kind of ['car', 'lorry'] as const) {
    const [fu, fo] = TURNS[kind];
    for (let k = 0; k < COUNT[kind]; k++) {
      const salt = (kind === 'car' ? 10 : 30) + k;
      const keys = PARKED[kind];
      const taken = luck(l, side, salt) < FULL ? keys[Math.floor(luck(l, side, salt + 10) * keys.length)]! : null;
      out.push({ kind, u: first[kind] + k * PITCH[kind], o: MIDDLE, fu, fo, taken });
    }
  }
  return out;
}

/** The house and what is around it. `t` points along `u` from the house to its terrace. */
export interface House {
  grand: boolean;
  t: number;
  /** Where its wall ends and the terrace begins. */
  end: number;
  /** Its middle, and half of its length. */
  mid: number;
  half: number;
  /** From the middle of the road to the middle of it. */
  o: number;
}
/** Length of the three parts of the large one, and of the small one. */
export const PART = 12;
const SMALL = 16;
/** Length of a terrace. */
export const TERRACE = 16;

export function house(l: Line, side: number): House {
  const flip = swapped(l, side);
  const t = flip ? -1 : 1;
  const end = flip ? 0 : 14;
  const half = l.grand ? PART * 1.5 : SMALL / 2;
  return { grand: l.grand === true, t, end, mid: end - t * half, half, o: l.grand ? 43.4 : 43 };
}

/** The way onto the terrace between its tables, from the end of the house. */
export const AISLE = 8.4;
/** Tables on it, from the end of the house and from the middle of the road. Seats are on both sides along `u`. */
const COLUMNS = [3.6, 6.2, 10.6, 13.2] as const;
const ROWS = [38.7, 41.7] as const;
export const SEAT = 0.78;
/** Where the queue at the counter stands: from the end of the house to the first one and from there to the next, and from the middle of the road. */
export const QUEUE = [1, 0.85, 45.4] as const;
export const QUEUES = 9;
/** Into the shop from the terrace, and out of it in front of the house: from the end of the house, and from the middle of the road. */
export const INTO = [0.6, 43.4] as const;
export const EXIT = [-3.1, 38.1] as const;

export interface Seat {
  /** Middle of the table. */
  u: number;
  o: number;
  /** On which side of it. */
  f: number;
  /** Somebody has sat there for a long time. */
  taken: boolean;
}

export function seats(l: Line, side: number): Seat[] {
  const h = house(l, side);
  const out: Seat[] = [];
  COLUMNS.forEach((c, i) => {
    if (!h.grand && i === 3) return;
    ROWS.forEach((o, j) => {
      for (const f of [-1, 1]) out.push({ u: h.end + h.t * c, o, f, taken: luck(l, side, 60 + i * 4 + j * 2 + (f > 0 ? 1 : 0)) < 0.34 });
    });
  });
  return out;
}

/** A place in one half: x, z, and the direction in which one drives there. */
export function at(l: Line, side: number, u: number, o: number): [x: number, z: number, dx: number, dz: number] {
  const [x, z, dx, dz] = along(l.pts, l.length / 2 + side * u);
  return [x - dz * o * side, z + dx * o * side, dx * side, dz * side];
}

/** Smoothly from one place of a half to another one, both with their directions along `u` and `o`. Goes on where `p` ends. */
function bend(p: Pts, l: Line, side: number, a: readonly [number, number, number, number], b: readonly [number, number, number, number], pull: number): void {
  const [x, z, dx, dz] = at(l, side, a[0], a[1]);
  const [u, v, ex, ez] = at(l, side, b[0], b[1]);
  const q = curve(x, z, dx * a[2] - dz * a[3], dz * a[2] + dx * a[3], u, v, ex * b[2] - ez * b[3], ez * b[2] + ex * b[3], pull, 1.6);
  p.push(...(p.length > 0 ? q.slice(2) : q));
}

/** Straight on beside the road, however it bends. */
function on(p: Pts, l: Line, side: number, from: number, to: number, o: number): void {
  for (let u = from + 6; u < to - 3; u += 6) p.push(...at(l, side, u, o).slice(0, 2));
  p.push(...at(l, side, to, o).slice(0, 2));
}

/** Metres along a space before and behind its middle that are straight, and along the lane to where one begins to turn. */
const STRAIGHT = { car: 2.4, lorry: 4.8 } as const;
const SWING = { car: 9, lorry: 12.4 } as const;

/**
 * The way of somebody who stops there, from `s` metres along the piece and `off` metres from the middle of the road back
 * onto the hard shoulder, and metres along it to the place. Null: straight through.
 */
export function visit(l: Line, side: number, s: number, off: number, shoulder: number, to: Place | null): [way: Pts, stop: number] {
  const p: Pts = [];
  const half = l.length / 2;
  bend(p, l, side, [s - half, off, 1, 0], [OUT[1] - half, THROUGH, 1, 0], 1);
  let stop = -1;
  /** How far along the lane that leads in, or else out, it is, and which one. */
  let u: number = OUT[1] - half;
  let outer = false;
  if (to?.kind === 'fuel') {
    outer = to.o === LEAVES;
    const from = outer ? FORK[0] : FORK[0] + 1;
    on(p, l, side, u, from, THROUGH);
    bend(p, l, side, [from, THROUGH, 1, 0], [FORK[1], to.o, 1, 0], 1);
    on(p, l, side, FORK[1], to.u, to.o);
    stop = length(p);
    u = PUMPS + APART + 5;
    on(p, l, side, to.u, u, to.o);
    if (!outer) {
      bend(p, l, side, [u, to.o, 1, 0], [u + 17, THROUGH, 1, 0], 1);
      u += 17;
    }
  } else if (to) {
    const { fu, fo } = to;
    const kind = to.kind as Size;
    const [r, w] = [STRAIGHT[kind], SWING[kind]];
    const a = [to.u - fu * r, to.o - fo * r] as const;
    const b = [to.u + fu * r, to.o + fo * r] as const;
    on(p, l, side, u, a[0] - w, THROUGH);
    bend(p, l, side, [a[0] - w, THROUGH, 1, 0], [a[0], a[1], fu, fo], 1);
    p.push(...at(l, side, to.u, to.o).slice(0, 2));
    stop = length(p);
    p.push(...at(l, side, b[0], b[1]).slice(0, 2));
    u = b[0] + w;
    bend(p, l, side, [b[0], b[1], fu, fo], [u, LEAVES, 1, 0], 1);
    outer = true;
  }
  if (outer) {
    if (JOIN[0] > u + 1) on(p, l, side, u, JOIN[0], LEAVES);
    bend(p, l, side, [Math.max(u, JOIN[0]), LEAVES, 1, 0], [JOIN[1], THROUGH, 1, 0], 1);
    u = JOIN[1];
  } else on(p, l, side, u, BACK[0] - half, THROUGH);
  bend(p, l, side, [BACK[0] - half, THROUGH, 1, 0], [BACK[1] - half, shoulder, 1, 0], 1);
  return [p, stop];
}

function length(p: Pts): number {
  let n = 0;
  for (let k = 2; k < p.length; k += 2) n += Math.sqrt((p[k]! - p[k - 2]!) * (p[k]! - p[k - 2]!) + (p[k + 1]! - p[k - 1]!) * (p[k + 1]! - p[k - 1]!));
  return n;
}

/** The middle of the lane that leads through, and of the one behind the spaces. */
export const lane = (l: Line, side: number, from: number): Pts => visit(l, side, OUT[0], from, from, null)[0];
export function second(l: Line, side: number): Pts {
  const p: Pts = [];
  bend(p, l, side, [FORK[0], THROUGH, 1, 0], [FORK[1], LEAVES, 1, 0], 1);
  on(p, l, side, FORK[1], JOIN[0], LEAVES);
  bend(p, l, side, [JOIN[0], LEAVES, 1, 0], [JOIN[1], THROUGH, 1, 0], 1);
  return p;
}

/** Metres along a ramp to its toll gate, or -1. Only motorways have them, and there is one for each ramp, on its piece beside the road. */
export function toll(l: Line): number {
  const road = rampEnd(l, 'link');
  if (!road || (l.a !== road && l.b !== road) || !rampEnd(l, 'fast')?.lines.some((q) => q.fast === 'motorway')) return -1;
  // Not where the ramp comes close to the motorway, nor where vehicles wait for the road.
  const d = Math.min(46, l.length - 20);
  if (d < 26) return -1;
  return l.a === road ? d : l.length - d;
}

/** Where a large sign hangs over one of the carriageways, or -1: some way before a ramp that leads down, for those who drive along the line (1) or the other way (-1). */
export function gantry(l: Line, dir: number): number {
  const n: Node = dir > 0 ? l.b : l.a;
  if (l.tunnel || l.service || l.last || !n.lines.some((q) => q.kind === 'ramp')) return -1;
  const [, , dx, dz] = along(l.pts, dir > 0 ? l.length : 0);
  // Does one of them go on in this direction, on the right?
  const leaves = n.lines.some((r) => {
    if (r.kind !== 'ramp') return false;
    const [x, z] = along(r.pts, r.a === n ? Math.min(60, r.length) : Math.max(0, r.length - 60));
    return ((x - n.x) * dx + (z - n.z) * dz) * dir > 0 && ((x - n.x) * -dz + (z - n.z) * dx) * dir > 0;
  });
  if (!leaves) return -1;
  for (const d of [170, 130, 90, 60]) {
    const s = dir > 0 ? l.length - d : d;
    if (d < l.length - 25 && !bridged(l, s) && !bridged(l, s + 4) && !bridged(l, s - 4)) return s;
  }
  return -1;
}
