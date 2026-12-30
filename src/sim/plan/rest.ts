/**
 * What belongs to a motorway besides the road: service areas, toll gates and large signs.
 *
 * A service area is a piece of the motorway like any other, only much wider: a lane leaves the hard shoulder, passes
 * between the pumps, and comes back. So whoever stops there has never left the motorway, and nothing has to join it.
 */
import type { Line, Node } from './net';
import { rampEnd } from './net';
import { along, curve, type Pts } from './shape';
import { bridged } from './spans';

/** Length of the piece. */
export const LONG = 200;
/** From the middle of the motorway to the lane that leads through, and metres along it to where one gets fuel. */
export const THROUGH = 19.4;
export const FUEL = LONG / 2;
/** Where the lane leaves the hard shoulder and where it is on its own, and the same at the other end. */
export const OUT = [22, 72] as const;
export const BACK = [LONG - 72, LONG - 22] as const;
/** What is paved: from and to along the road, and from the middle of it. */
export const LOT = [58, LONG - 58, 15.4, 39.5] as const;

/** The middle of the lane of a service area, as seen by those who drive along the line or the other way. */
export function lane(l: Line, side: number, from: number): Pts {
  const at = (s: number, o: number): [number, number, number, number] => {
    const [x, z, dx, dz] = along(l.pts, s);
    return [x - dz * o * side, z + dx * o * side, dx, dz];
  };
  const [a, b] = [at(OUT[0], from), at(OUT[1], THROUGH)];
  const [c, d] = [at(BACK[0], THROUGH), at(BACK[1], from)];
  const out = curve(a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3], 1);
  for (let s = OUT[1] + 8; s < BACK[0]; s += 8) out.push(...at(s, THROUGH).slice(0, 2));
  out.push(...curve(c[0], c[1], c[2], c[3], d[0], d[1], d[2], d[3], 1));
  return out;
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
