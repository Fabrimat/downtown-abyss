/**
 * How lorries and cars get from the road to what a harbour has: the gates of a container terminal and of its
 * goods yard, and the end of the street at a ferry. What a way in is, and what keeps clear of it, see drives.ts.
 *
 * Places are given in the frame of the port, see port.ts: `a` along the quay and `v` out to sea.
 */
import { drive, nearest } from './drives';
import type { Lot } from './fill';
import { GOODS, GOODS_LANE } from './goods';
import { SURFACE } from './ground';
import { TERMINAL } from './macro';
import { ROADS } from './net';
import { STACKS, STACK_LANE, type Port } from './port';
import { along, away, dist, inside, lengthOf, slice, type Pts } from './shape';
import { turning } from './streets';

const ASPHALT = 0x6a6e79;
const PAINT = 0xf3efe2;
/** Metres between the edges of a gate, and half of the width of a lane inside. */
const GATE = 7;
const HALF = 2;
/** Lanes across the terminal, before the first row of containers and behind the last one. */
const WEST = 17;
const EAST = 387;
/** The lane for lorries in the goods yard, and the end of its buffers. */
const YARD = -TERMINAL.siding + GOODS_LANE;
const BUFFERS = 361;
/** Where the gates should be, in the middle of as far as each may move. Between the first and the siding lies no track, and the second is beyond the buffers. */
const FIRST = { a: 41, from: 18, to: 64 } as const;
const SECOND = { a: 378, from: BUFFERS + 5, to: EAST + 3 } as const;

/** Leaves the ways in on this block and keeps them free. Call when what has its place in the port stands, and before anything else is built. */
export function gates(l: Lot, port: Port): void {
  if (port.quay.large) terminal(l, port);
  ferry(l, port);
}

/** Nothing is built on a way, `half` metres to both sides. */
function clear(l: Lot, way: Pts, half: number): void {
  for (let k = 2; k < way.length; k += 2) {
    const [x, z, u, w] = [way[k - 2]!, way[k - 1]!, way[k]!, way[k + 1]!];
    const d = dist(x, z, u, w);
    if (d > 0.1) l.boxes.push({ x: (x + u) / 2, z: (z + w) / 2, ux: (u - x) / d, uz: (w - z) / d, hw: d / 2 + half, hd: half });
  }
}

function terminal(l: Lot, { quay: q }: Port): void {
  const at = (a: number, v: number): [number, number] => [q.x + q.ux * a * q.large + q.vx * v, q.z + q.uz * a * q.large + q.vz * v];
  const pad = (a0: number, a1: number, v0: number, v1: number): void => void l.pads.push({ layer: 2, pts: [...at(a0, v0), ...at(a1, v0), ...at(a1, v1), ...at(a0, v1)], surface: SURFACE.asphalt, colour: ASPHALT });
  /** Opens a gate and returns where it is. */
  const open = ({ a, from, to }: { a: number; from: number; to: number }, inner: (g: number) => Pts): number | null => {
    if (!inside(l.block.pts, ...at(a, 14 - TERMINAL.deep))) return null;
    const [x, z] = at(a, -TERMINAL.deep);
    let best: { g: number; make: () => void } | null = null;
    for (const { line, ahead } of l.block.ring) {
      if (!ROADS[line.kind] || away(line.pts, x, z) > 30) continue;
      let s0 = 0;
      for (let s = 0, d = Infinity; s <= line.length; s++) {
        const [px, pz] = along(line.pts, s);
        const e = dist(px, pz, x, z);
        if (e < d) [d, s0] = [e, s];
      }
      const side = ahead ? 1 : -1;
      const s = nearest(line, side, s0, GATE, (to - from) / 2, l.berths(line), l.drives);
      if (s === null) continue;
      const [px, pz] = along(line.pts, s);
      const g = ((px - q.x) * q.ux + (pz - q.z) * q.uz) * q.large;
      const v = (px - q.x) * q.vx + (pz - q.z) * q.vz;
      // It has to be the street along the land side, not the one from the town.
      if (g < from || g > to || Math.abs(v + TERMINAL.deep) > 5 || (best && Math.abs(best.g - a) <= Math.abs(g - a))) continue;
      best = { g, make: () => void l.drives.push(drive(l.block.id, line, side, s, GATE, [px, pz, ...inner(g)])) };
    }
    if (!best) return null;
    best.make();
    const { g } = best;
    clear(l, [...at(g, -TERMINAL.deep), ...at(g, YARD)], GATE / 2);
    pad(g - GATE / 2, g + GATE / 2, 5 - TERMINAL.deep, YARD);
    return g;
  };

  // Past the sheds to the containers of the goods yard, and from there to and fro between the stacks.
  const round: Pts = [...at(EAST, YARD)];
  for (const [k, v] of [...STACKS].reverse().entries()) {
    const [from, to] = k % 2 ? [WEST, EAST] : [EAST, WEST];
    round.push(...at(from, v - STACK_LANE), ...at(to, v - STACK_LANE));
  }
  const first = open(FIRST, (g) => [...at(g, YARD), ...round]);
  // Behind the buffers and into the goods yard from the other end.
  open(SECOND, (g) => [...at(g, YARD), ...at(BUFFERS - GOODS + 30, YARD)]);
  if (!inside(l.block.pts, ...at(WEST, STACKS[0] - STACK_LANE))) return;
  const last = STACKS[STACKS.length - 1]!;
  clear(l, [...at(first ?? FIRST.a, YARD), ...round], HALF);
  // The whole corner behind the buffers, wherever the second gate leads.
  clear(l, [...at(BUFFERS + 4, YARD), ...at(EAST, YARD)], 7);
  pad((first ?? FIRST.a) - GATE / 2, EAST + 3, YARD - 1.4, YARD + 4.4);
  for (const v of STACKS) pad(WEST + 3, EAST - 3, v - 14.4, v - 6.4);
  pad(WEST - 3, WEST + 3, last - 14.4, STACKS[0] - 6.4);
  pad(EAST - 3, EAST + 3, YARD + 4.4, STACKS[0] - 6.4);
}

/** The street to a ferry ends in a turning circle. From there it goes on to the lanes where cars wait, and past them for those who come ashore. */
function ferry(l: Lot, { apron, quay }: Port): void {
  const [x, z] = [apron[0]!, apron[1]!];
  const { stop, out } = quay.jetty;
  // The apron begins 8 m behind the end of the street.
  const side = l.block.ring.find((s) => ROADS[s.line.kind] && [s.line.a, s.line.b].some((n) => turning(n) && dist(n.x, n.z, x, z) < 9));
  if (!side) return;
  const { line } = side;
  const end = turning(line.b) && dist(line.b.x, line.b.z, x, z) < 9;
  const n = end ? line.b : line.a;
  /** `w` metres to the side of the middle, towards the end of the quay, and `v` from the end of the street. */
  const at = (w: number, v: number): [number, number] => [n.x + quay.ux * w * quay.hand + quay.vx * v, n.z + quay.uz * w * quay.hand + quay.vz * v];
  // Two blocks meet at the end of the street. Its way on lies in one of them.
  if (!inside(l.block.pts, ...at(0, 11))) return;
  const long = out - stop;
  const way: Pts = [...at(0, 0), ...at(0, 11), ...at(-11, 14.5), ...at(-11, long - 12.3), ...at(0, long - 12.3)];
  // Its edge is straight and the circle is round: far enough that no pavement is left between them in the middle.
  l.drives.push(drive(l.block.id, line, 1, end ? line.length : 0, 8, way, 'both', 1.5));
  const paint = (w0: number, w1: number, v0: number, v1: number): void => void l.pads.push({ layer: 2, pts: [...at(w0, v0), ...at(w1, v0), ...at(w1, v1), ...at(w0, v1)], surface: SURFACE.asphalt, colour: PAINT });
  for (const w of [-7.2, -3.6, 0, 3.6, 7.2]) paint(w - 0.08, w + 0.08, 16, long - 14);
  paint(-7.2, 7.2, long - 14, long - 13.6);
  clear(l, slice(way, 9, lengthOf(way)), HALF);
}
