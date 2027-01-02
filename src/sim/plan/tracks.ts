/**
 * Tracks of the trams. They lie in the middle of the roads with the profile `tram` or `strip`, and in the lanes of those with
 * the profile `setts`, one for each direction, and trams keep right. At a junction every road with tracks is
 * joined to every other one by a curve. Where only one of them has tracks, both become one that ends at the buffers: the driver walks to the other cab
 * there. Everybody who shows or uses a track reads it here, so what is seen is what is driven on.
 *
 * Only looks at a line and the junctions at its ends, which have to be known, see `Cutter.junction`.
 */
import { hypot } from '../../core/exact';
import type { Line, Node } from './net';
import type { Plan } from './plan';
import { laneFor, mixed } from './profile';
import { along, curve, type Pts } from './shape';
import { clearance, junction, ride, type Arm, type Junction } from './streets';
import { RAMP, SLAB_LONG, platformOf } from './platforms';

/** Half of the distance between two rails. */
export const GAUGE = 0.72;
/** Metres from the crossing to where the tracks begin to curve. */
const EASE = 3;
/** Length of the longest tram, and of the switch between both tracks. */
export const TRAM = 21;
const SWITCH = 14;
/** Metres from the crossing to the buffers: at least, and where the street is long enough so many that a platform fits beside the last stop. */
const APRON = 6;
const WIDE_APRON = 10.7;
/** What a tram keeps free in front of them. */
export const SPARE = 1.5;
/** Metres between two masts, at most. */
const SPAN = 30;
/** Metres between two stops, and from the middle of a place to the first one. */
const SPACING = 260;
const FIRST = 170;
/** Metres from the middle of the two tracks of a way to their far edge. */
export const TRACKBED = 3.6;

/** A road needs this much length for a stop, and this much of it between the junctions. */
const ROADSIDE = 48;
const ROOM = TRAM + 7;

export function railed(l: Line): boolean {
  return l.profile === 'tram' || l.profile === 'strip' || l.profile === 'promenade' || l.profile === 'boulevard' || mixed(l);
}

/** Metres from the middle of the road to the middle of a track. */
export function trackAt(l: Line): number {
  return laneFor(l, 'tram')?.at ?? 0;
}

/** Roads with tracks at a junction. */
export function tramArms(j: Junction): Arm[] {
  return j.arms.filter((a) => railed(a.line));
}

/**
 * The streets of a real city meet at any angle. Where the track turns sharply its curve begins earlier, or a tram would
 * fold up in it: so many metres from the node that the curve has this radius, if both streets are long enough.
 */
const RADIUS = 15;
const EARLY = 25;
function sweep(l: Line, start: boolean): number {
  const n = start ? l.a : l.b;
  const o = l.halts && n.lines.find((q) => q !== l && railed(q));
  if (!o) return 0;
  const away = (q: Line): [number, number] => {
    const [, , x, z] = along(q.pts, q.a === n ? 1 : q.length - 1);
    return q.a === n ? [x, z] : [-x, -z];
  };
  const [ax, az] = away(l);
  const [bx, bz] = away(o);
  // Half of the turn has the tangent |a + b| / |a - b|: the two look away from each other where it goes straight on.
  // Both streets begin it at the same distance.
  return Math.min(EARLY, o.length * 0.42, (RADIUS * hypot(ax + bx, az + bz)) / Math.max(0.1, hypot(ax - bx, az - bz)));
}

/** Metres from a node to where the straight track of a line begins. */
export function easing(l: Line, start: boolean): number {
  const c = clearance(l, start);
  // In a real city the line may lie further out than that, where two streets have parted.
  return Math.min(Math.max(c + EASE, sweep(l, start)), Math.max(l.length * 0.42, l.free ? c : 0));
}

/** The way of a tram through a junction, from one road to another, in the middle of its track. */
export function bend(from: Arm, to: Arm): Pts {
  const a = from.line;
  const b = to.line;
  const [ax, az, adx, adz] = ride(a, from.start ? -1 : 1, a.length - easing(a, from.start), trackAt(a));
  const [bx, bz, bdx, bdz] = ride(b, to.start ? 1 : -1, easing(b, to.start), trackAt(b));
  // The more it turns the longer is the pull that makes it an arc.
  const pull = a.halts ? Math.max(1.1, 2 / (1 + Math.sqrt(Math.max(0, 1 + adx * bdx + adz * bdz) / 2))) : 1.1;
  return curve(ax, az, adx, adz, bx, bz, bdx, bdz, pull, 2.4);
}

/** The end of a tram line, in metres from the node it lies at. */
export interface Terminus {
  start: boolean;
  buffers: number;
  /** Between these two the track of the trams that leave joins the one of those that arrive. */
  near: number;
  far: number;
}

/** Do the tracks end at this end of the line? */
export function terminus(l: Line, start: boolean): Terminus | null {
  if (!railed(l)) return null;
  const n: Node = start ? l.a : l.b;
  if (n.lines.some((o) => o !== l && railed(o))) return null;
  const other = start ? l.b : l.a;
  // The switch behind the stop has to end before the curve at the other end of the street, with some straight track between them.
  const spare = l.length - clearance(l, true) - clearance(l, false) - (SPARE + TRAM + 1 + SWITCH + EASE + 2.5);
  const on = other.lines.some((o) => o !== l && railed(o));
  const buffers = clearance(l, start) + (on ? Math.min(WIDE_APRON, Math.max(APRON, spare)) : APRON);
  const near = buffers + SPARE + TRAM + 1;
  return { start, buffers, near, far: near + SWITCH };
}

/** Where along a line its two tracks run: from, to and direction of travel. Without curves and switches. */
export function tracks(l: Line): { dir: number; from: number; to: number }[] {
  const out: { dir: number; from: number; to: number }[] = [];
  const a = terminus(l, true);
  const b = terminus(l, false);
  for (const dir of [1, -1]) {
    // Trams arrive at the buffers and leave from the switch.
    const from = a ? (dir < 0 ? a.buffers : a.far) : easing(l, true);
    const to = l.length - (b ? (dir > 0 ? b.buffers : b.far) : easing(l, false));
    out.push({ dir, from, to });
  }
  return out;
}

/** Offset of the way out of a terminus, `s` metres from the node: on the track of the trams that arrive, then over to the other one. */
export function crossover(l: Line, t: Terminus, s: number): number {
  const p = Math.min(1, Math.max(0, (s - t.near) / (t.far - t.near)));
  return trackAt(l) * (p * p * (3 - 2 * p) * 2 - 1);
}

export interface TramStop {
  /** Only the stops of a real city have one. */
  name?: string;
  /** Pavement on which people wait: 1 on the right of the line, -1 on the left. It is also the direction of the trams that stop there. */
  side: number;
  /** Where the middle of the tram is, in metres along the line. */
  s: number;
  /** The last one: trams leave in the other direction. */
  last: boolean;
  /** Without a shelter. */
  open?: boolean;
}

const chosen = new WeakMap<readonly Line[], ReadonlySet<Line>>();

/** Lines of one link that get a stop. Only looks at their lengths, so it does not matter from where somebody comes. */
function served(lines: readonly Line[]): ReadonlySet<Line> {
  let out = chosen.get(lines) as Set<Line> | undefined;
  if (out) return out;
  out = new Set<Line>();
  let total = 0;
  for (const l of lines) total += l.length;
  let s = 0;
  let next = FIRST;
  for (const l of lines) {
    const mid = s + l.length / 2;
    s += l.length;
    if (!railed(l) || l.length < ROADSIDE || mid < next || mid > total - FIRST) continue;
    out.add(l);
    next = mid + SPACING;
  }
  chosen.set(lines, out);
  return out;
}

/** Tram stops along a line. */
export function tramStops(plan: Plan, l: Line): TramStop[] {
  if (!railed(l)) return [];
  if (l.halts) {
    // Clear of the bends at both ends, where the street is long enough for that.
    const lo = easing(l, true) + TRAM / 2;
    const hi = l.length - easing(l, false) - TRAM / 2;
    return l.halts.map(({ side, s: at, open }) => {
      const s = lo <= hi ? Math.min(hi, Math.max(lo, at)) : at;
      return open ? { side, s, last: false, open } : { side, s, last: false };
    });
  }
  const out: TramStop[] = [];
  for (const t of [terminus(l, true), terminus(l, false)]) {
    if (!t) continue;
    const d = t.buffers + SPARE + TRAM / 2;
    out.push({ side: t.start ? -1 : 1, s: t.start ? d : l.length - d, last: true });
  }
  if (out.length > 0 || !served(plan.linesAlong(l)).has(l)) return out;
  const a = easing(l, true);
  const b = l.length - easing(l, false);
  if (b - a >= ROOM) for (const side of [1, -1]) out.push({ side, s: (a + b) / 2, last: false });
  return out;
}

/** Where masts stand, in metres along a line. None of them is in the way of a switch. */
export function masts(l: Line): number[] {
  const a = terminus(l, true);
  const b = terminus(l, false);
  const fixed: number[] = a ? [a.buffers - 1, a.near - 1, a.far + 0.5] : [easing(l, true)];
  if (b) fixed.push(l.length - b.far - 0.5, l.length - b.near + 1, l.length - b.buffers + 1);
  else fixed.push(l.length - easing(l, false));
  const out: number[] = [fixed[0]!];
  for (let k = 1; k < fixed.length; k++) {
    const d = fixed[k]! - fixed[k - 1]!;
    const n = Math.max(1, Math.ceil(d / SPAN));
    for (let q = 1; q <= n; q++) out.push(fixed[k - 1]! + (d * q) / n);
  }
  return clearOfPlatforms(l, out);
}

/** A mast that would stand in the middle of a platform goes to its ends, which are less than a span apart. */
function clearOfPlatforms(l: Line, all: number[]): number[] {
  let out = all;
  for (const h of l.halts ?? []) {
    const p = platformOf(l, h.s);
    if (!p) continue;
    const half = (p.slabs * SLAB_LONG) / 2 + RAMP + 1.5;
    const [lo, hi] = [h.s - half, h.s + half];
    const [first, last] = [out[0]!, out[out.length - 1]!];
    const within = (s: number): boolean => s > lo && s < hi && s !== first && s !== last;
    if (!out.some(within)) continue;
    out = [...out.filter((s) => !within(s)), ...[lo, hi].filter((s) => s > first && s < last)].sort((a, b) => a - b);
    out = out.filter((s, k) => k === 0 || s - out[k - 1]! > 0.5);
  }
  return out;
}

/** Metres from the middle of the road to the edge of the ground that belongs to the trams alone. 0 where they share it. */
export function verge(l: Line): number {
  // On a boulevard each track has its own strip, and the cars have the middle.
  const lane = mixed(l) || l.profile === 'boulevard' ? null : laneFor(l, 'tram');
  return lane ? lane.at + lane.wide / 2 : 0;
}

/** Metres from the middle of a promenade to that of its planters. A tram reaches 3 m, and people pass behind them. */
export const PLANTED = 3.85;
/** And to the middle of a shelter, which has its back to those who pass. */
export const SHELTERED = 4.9;

/** Metres that are left free before a side street, and more where the viale itself begins or ends. */
const BEFORE = 5;
const AFTER_SQUARE = 10;
export const HATCHED = 12;

/** Where the planters of a promenade lie along one of its pieces, and where its hatched field is, if it ends at the south. */
export function planted(l: Line): { from: number; to: number; hatch: [number, number] | null } {
  let from = clearance(l, true) + BEFORE;
  let to = l.length - clearance(l, false) - BEFORE;
  let hatch: [number, number] | null = null;
  for (const [node, other, start] of [[l.a, l.b, true], [l.b, l.a, false]] as const) {
    if (node.lines.some((q) => q !== l && q.profile === 'promenade')) continue;
    // The square lies at the northern end, the great crossing at the southern one.
    const more = node.z < other.z ? AFTER_SQUARE : HATCHED;
    if (start) from += more;
    else to -= more;
    if (node.z > other.z) hatch = start ? [from - HATCHED, from - 0.5] : [to + 0.5, to + HATCHED];
  }
  return { from, to, hatch };
}

/** In a real city this ground is paved with setts between low kerbs, with clipped hedges along it. */
export const kerbed = (l: Line): boolean => l.halts !== undefined && verge(l) > 0;

/** Every way through a junction with tracks. */
export function bends(n: Node): Pts[] {
  const arms = tramArms(junction(n));
  const out: Pts[] = [];
  for (const from of arms) for (const to of arms) if (from !== to) out.push(bend(from, to));
  return out;
}
