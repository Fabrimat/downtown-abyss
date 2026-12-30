/**
 * How lorries and cars get from the road to what a harbour has: the gates of a container terminal and of its
 * goods yard, those of the piers, the end of the street at a ferry, and the blocks behind where containers are
 * stored. What a way in is, and what keeps clear of it, see drives.ts.
 *
 * Places are given in the frame of the port, see port.ts: `a` along the quay and `v` out to sea.
 */
import { atan2 } from '../../core/exact';
import { paint } from '../fleet';
import { drive, nearest, spot, walkOf, type Drive } from './drives';
import type { Lot } from './fill';
import { GOODS, GOODS_LANE } from './goods';
import { SURFACE } from './ground';
import { TERMINAL } from './macro';
import { ROADS, type Line } from './net';
import { PIERS, PIER_DOCKS, STACKS, STACK_LANE, type Port } from './port';
import { along, away, dist, inside, lengthOf, slice, type Pts } from './shape';
import { STANDS, clearOf, type Stand } from './stands';
import { clearance, turning } from './streets';

const ASPHALT = 0x6a6e79;
const PAINT = 0xf3efe2;
/** Metres between the edges of a gate, and half of the width of a lane inside. */
const GATE = 8;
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

/** Metres from the quay to the road along it, and to the lane behind the warehouses where a gate does not lie right in front of its pier. */
const ROAD = 40;
const BEHIND = 22;
/** So far to both sides of the middle of a pier its gate may be, and so far out its lane goes. */
const ASIDE = 34;
const TIP = 88;
/** Half of the width that stays free in the bends on the way to a pier, and between the rows where its docks are. */
const BENDS = 5.2;
const PASSAGE = 12.5;
/** A way into a block where containers are stored: its width, and how far in it goes at most and at least if there is no room for docks. */
const DEPOT = 6;
const DEEP = 52;
const SHORT = 22;
/** From the middle of a lane to that of a lorry that stands beside it. */
const BESIDE = 3.7;
/**
 * Docks beside a lane, where lorries stand square to it with their back to the goods. Every one of them can be
 * reached and left while all others are occupied, by a lorry of 7.4 m. The width of the way in, the length and the
 * width of a dock, and the metres from one to the next.
 */
const DOCKS = { gate: 8, long: 8, wide: 3.2, step: 3.8 } as const;
/** From the middle of the lane to the docks, and what stays free on its other side: a lorry swings out there. */
const FRONT = 4;
const REAR = 5;
/** From the edge of the yard to the middle of the first dock, and from the last one to the end of the lane. */
const BEFORE = 10;
const BEYOND = 10;
/** Metres of road that a lorry needs behind the middle of its way out until all of it is back in its lane. */
const STRETCH = 13.5;
/** Metres from the back of the pavement to where a yard begins. */
const HEDGE = 0.6;

/** Leaves the ways in on this block and keeps them free. Call when what has its place in the port stands, and before anything else is built. */
export function gates(l: Lot, port: Port): void {
  if (port.quay.large) terminal(l, port);
  else for (const m of PIERS.containers) pier(l, port, m, [m, TIP]);
  // Round the hall, which stands across the pier.
  pier(l, port, PIERS.fish, [PIERS.fish - 12, 27, PIERS.fish, 27, PIERS.fish, TIP]);
  ferry(l, port);
  // The crews were there first. Nobody works where the lorries back into their docks.
  for (let k = l.out.length; k-- > 0; ) {
    const { arch, x, z } = l.out[k]!;
    if (arch.cat === 'people' && l.yards.some((y) => !clearOf(y, x, z, 0.4))) l.out.splice(k, 1);
  }
}

/** Is a lorry that comes out here back in its lane before the next junction begins? */
function reaches(line: Line, side: number, s: number): boolean {
  return (side > 0 ? line.length - s : s) - clearance(line, side < 0) > STRETCH;
}

/** Nothing is built on a way, `half` metres to both sides. */
function clear(l: Lot, way: Pts, half: number): void {
  for (let k = 2; k < way.length; k += 2) {
    const [x, z, u, w] = [way[k - 2]!, way[k - 1]!, way[k]!, way[k + 1]!];
    const d = dist(x, z, u, w);
    if (d > 0.1) l.boxes.push({ x: (x + u) / 2, z: (z + w) / 2, ux: (u - x) / d, uz: (w - z) / d, hw: d / 2 + half, hd: half });
  }
}

/** Opens a gate in the road that runs along the quay `deep` metres inland, as near to `a` as possible, and returns where. `side` is 1 or -1: along the quay or against it. */
function gate(l: Lot, q: Port['quay'], side: number, deep: number, { a, from, to }: { a: number; from: number; to: number }, inner: (g: number) => Pts): number | null {
  const [x, z] = [q.x + q.ux * a * side - q.vx * deep, q.z + q.uz * a * side - q.vz * deep];
  let best: { g: number; make: () => void } | null = null;
  for (const { line, ahead } of l.block.ring) {
    if (!ROADS[line.kind] || away(line.pts, x, z) > (to - from) / 2 + 8) continue;
    let s0 = 0;
    for (let s = 0, d = Infinity; s <= line.length; s++) {
      const [px, pz] = along(line.pts, s);
      const e = dist(px, pz, x, z);
      if (e < d) [d, s0] = [e, s];
    }
    const hand = ahead ? 1 : -1;
    const s = nearest(line, hand, s0, GATE, (to - from) / 2, l.berths(line), l.drives);
    if (s === null) continue;
    const [px, pz] = along(line.pts, s);
    const g = ((px - q.x) * q.ux + (pz - q.z) * q.uz) * side;
    const v = (px - q.x) * q.vx + (pz - q.z) * q.vz;
    // It has to be the street along the land side, not the one from the town.
    if (g < from || g > to || Math.abs(v + deep) > 5 || (best && Math.abs(best.g - a) <= Math.abs(g - a))) continue;
    best = { g, make: () => void l.drives.push(drive(l.block.id, line, hand, s, GATE, [...spot({ line, side: hand, s }, 0, walkOf(line) + HEDGE), ...inner(g)], 'both', HEDGE)) };
  }
  best?.make();
  return best?.g ?? null;
}

function pier(l: Lot, { quay: q }: Port, m: number, way: readonly number[]): void {
  const at = (a: number, v: number): [number, number] => [q.x + q.ux * a * q.hand + q.vx * v, q.z + q.uz * a * q.hand + q.vz * v];
  if (!inside(l.block.pts, ...at(m, 5 - BEHIND))) return;
  /** From the gate at `g` straight in, along behind the warehouses if the pier lies aside, and out on it. */
  const inner = (g: number): Pts => {
    const out: number[] = [];
    const p = [...(Math.abs(g - way[0]!) > 0.5 ? [g, -BEHIND] : []), way[0]!, -BEHIND, ...way];
    for (let k = 0; k < p.length; k += 2) out.push(...at(p[k]!, p[k + 1]!));
    return out;
  };
  const g = gate(l, q, q.hand, ROAD, { a: way[0]!, from: way[0]! - ASIDE, to: way[0]! + ASIDE }, inner);
  if (g === null) return;
  const d = l.drives[l.drives.length - 1]!;
  const { aisle: lane } = d;
  clear(l, lane, HALF);
  strip(l, lane);
  if (m === PIERS.fish || !reaches(d.line, d.side, d.s)) return;
  // A lorry needs more than its lane in the bends from the road to the pier, and between the docks.
  clear(l, slice(lane, 0, lengthOf(lane) - TIP + 5), BENDS);
  clear(l, [...at(m, PIER_DOCKS.from + PASSAGE), ...at(m, PIER_DOCKS.to - PASSAGE)], PASSAGE);
  const [fx, fz] = [q.ux * q.hand, q.uz * q.hand];
  const stands: Stand[] = [];
  for (const e of [-1, 1]) for (const v of PIER_DOCKS.at) stands.push(dock(l, stands.length, ...at(m + e * PIER_DOCKS.off, v), fx * e, fz * e, e === PIER_DOCKS.full[0] && v === PIER_DOCKS.full[1]));
  // Everything from the road to the docks. What stands there is not in this list, but whoever drives there sees it.
  const from = (lane[0]! - q.x) * q.vx + (lane[1]! - q.z) * q.vz;
  const [a0, a1] = [Math.min(g, m) - 14, Math.max(g, m) + 14];
  const [x, z] = at((a0 + a1) / 2, (from + PIER_DOCKS.to) / 2);
  l.yards.push({ block: l.block.id, stands, drives: [d], needs: [], doors: [], posts: [], x, z, ux: q.ux, uz: q.uz, hw: (a1 - a0) / 2, hd: (PIER_DOCKS.to - from) / 2 });
}

/** Asphalt along a lane. */
function strip(l: Lot, way: Pts): void {
  for (let k = 2; k < way.length; k += 2) {
    const [x, z, u, w] = [way[k - 2]!, way[k - 1]!, way[k]!, way[k + 1]!];
    const d = dist(x, z, u, w);
    if (d < 0.1) continue;
    const h = HALF + 0.4;
    const [ux, uz] = [((u - x) / d) * h, ((w - z) / d) * h];
    // A little further than the corner, so that the next part begins without a notch.
    l.pads.push({ layer: 2, pts: [x + uz, z - ux, u + ux + uz, w + uz - ux, u + ux - uz, w + uz + ux, x - uz, z + ux], surface: SURFACE.asphalt, colour: ASPHALT });
  }
}

/**
 * A way into a block where goods are stored: from the middle of its longest road straight in, or from as near to it as
 * it goes, as deep as there is room, with a lorry or two beside it. Call before anything is built that has no place of its own.
 */
export function depot(l: Lot): void {
  const { rng } = l;
  if (docks(l, 3) || docks(l, 2)) return;
  const sides = l.block.ring.filter(({ line }) => line.kind === 'street' || line.kind === 'link').sort((p, q) => q.line.length - p.line.length);
  for (const { line, ahead } of sides) {
    const side = ahead ? 1 : -1;
    const edge = walkOf(line) + 1;
    for (const part of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const s = nearest(line, side, line.length * part, DEPOT, line.length * 0.1, l.berths(line), l.drives);
      if (s === null) continue;
      const door = { line, side, s } as const;
      const free = (v: number): boolean => {
        const [x, z] = spot(door, 0, v);
        return inside(l.block.pts, x, z) && l.free(x, z, HALF + 0.3);
      };
      let deep = edge + 1.5;
      while (deep < DEEP && free(deep + 1)) deep++;
      if (deep < SHORT) continue;
      l.drives.push(drive(l.block.id, line, side, s, DEPOT, [...spot(door, 0, edge), ...spot(door, 0, deep)]));
      const lane: Pts = [...spot(door, 0, edge - 0.3), ...spot(door, 0, deep)];
      clear(l, lane, HALF);
      strip(l, lane);
      lorries(l, lane, rng.chance(0.55) ? 2 : 1);
      return;
    }
  }
}

/** A yard with `n` docks beside one of the roads of a block, the longest road first. False if there is no room for it. */
function docks(l: Lot, n: number): boolean {
  const deep = BEFORE + DOCKS.step * (n - 1) + BEYOND;
  const sides = l.block.ring.filter(({ line }) => line.kind === 'street' || line.kind === 'link').sort((p, q) => q.line.length - p.line.length);
  for (const { line, ahead } of sides) {
    const side = ahead ? 1 : -1;
    const edge = walkOf(line) + HEDGE;
    for (const part of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const s = nearest(line, side, line.length * part, DOCKS.gate, line.length * 0.1, l.berths(line), l.drives);
      if (s === null || !reaches(line, side, s)) continue;
      const [x, z] = spot({ line, side, s }, 0, edge);
      const [, , dx, dz] = along(line.pts, s);
      const d = drive(l.block.id, line, side, s, DOCKS.gate, [x, z, x - dz * side * (deep - 1.5), z + dx * side * (deep - 1.5)], 'both', HEDGE);
      if (!beside(l, d, n)) continue;
      l.drives.push(d);
      return true;
    }
  }
  return false;
}

/** Puts `n` docks beside the first part of the lane behind a way in, on whichever side there is room. */
function beside(l: Lot, d: Drive, n: number): boolean {
  const { rng } = l;
  const deep = BEFORE + DOCKS.step * (n - 1) + BEYOND;
  const wide = REAR + FRONT + DOCKS.long;
  const [ox, oz, ex, ez] = d.aisle as [number, number, number, number];
  const long = dist(ox, oz, ex, ez);
  if (long < deep - 2) return false;
  const [nx, nz] = [(ex - ox) / long, (ez - oz) / long];
  for (const hand of rng.chance(0.5) ? [1, -1] : [-1, 1]) {
    const [ux, uz] = [nz * hand, -nx * hand];
    /** `u` metres from the lane towards the docks, and `v` from the edge of the yard. */
    const at = (u: number, v: number): [number, number] => [ox + ux * u + nx * v, oz + uz * u + nz * v];
    const [x, z] = at(wide / 2 - REAR, deep / 2);
    if (!l.fits(x, z, ux, uz, wide / 2, deep / 2, 0)) continue;
    const pad = (u0: number, u1: number, v0: number, v1: number, colour: number): void => void l.pads.push({ layer: 2, pts: [...at(u0, v0), ...at(u1, v0), ...at(u1, v1), ...at(u0, v1)], surface: SURFACE.asphalt, colour });
    // The lines lie between the asphalt, not on it: two surfaces on one layer would flicker.
    pad(-REAR, FRONT, 0, deep, ASPHALT);
    let from = 0;
    for (let k = 0; k <= n; k++) {
      const v = BEFORE + DOCKS.step * (k - 0.5);
      pad(FRONT, FRONT + DOCKS.long, from, v - 0.08, ASPHALT);
      pad(FRONT, FRONT + DOCKS.long, v - 0.08, v + 0.08, PAINT);
      from = v + 0.08;
    }
    pad(FRONT, FRONT + DOCKS.long, from, deep, ASPHALT);
    // One of them stays free, and one is always occupied.
    const full = new Set([rng.int(n)]);
    if (n > 2 && rng.chance(0.55)) full.add(rng.int(n));
    const stands: Stand[] = [];
    for (let k = 0; k < n; k++) {
      const [px, pz] = at(FRONT + DOCKS.long / 2, BEFORE + DOCKS.step * k);
      stands.push(dock(l, stands.length, px, pz, ux, uz, full.has(k)));
      if (full.has(k)) l.put('truck', px, pz, atan2(-ux, -uz), paint(rng, 'truck'));
    }
    l.boxes.push({ x, z, ux, uz, hw: wide / 2, hd: deep / 2 });
    l.yards.push({ block: l.block.id, stands, drives: [d], needs: [], doors: [], posts: [], x, z, ux, uz, hw: wide / 2, hd: deep / 2 });
    return true;
  }
  return false;
}

/** The dock number `k` of a yard that is not in the list yet. */
function dock(l: Lot, k: number, x: number, z: number, fx: number, fz: number, taken: boolean): Stand {
  const before = l.yards.reduce((n, y) => n + y.stands.length, 0);
  return { id: l.block.id * STANDS + before + k, kind: 'dock', x, z, fx, fz, long: DOCKS.long, wide: DOCKS.wide, taken };
}

/** So many lorries beside a lane, one on each side and near its end, nose towards the road or away from it. */
function lorries(l: Lot, lane: Pts, n: number): void {
  const { rng } = l;
  const [ax, az, bx, bz] = lane as [number, number, number, number];
  const long = dist(ax, az, bx, bz);
  const [ux, uz] = [(bx - ax) / long, (bz - az) / long];
  const first = rng.chance(0.5) ? 1 : -1;
  for (const e of [first, -first]) {
    const f = rng.chance(0.5) ? 1 : -1;
    for (let v = long - 4 - rng.range(0, 6); n > 0 && v > 4; v -= 3) {
      if (!l.place('truck', ax + ux * v - uz * e * BESIDE, az + uz * v + ux * e * BESIDE, ux * f, uz * f, paint(rng, 'truck'))) continue;
      n--;
      break;
    }
  }
}

function terminal(l: Lot, { quay: q }: Port): void {
  const at = (a: number, v: number): [number, number] => [q.x + q.ux * a * q.large + q.vx * v, q.z + q.uz * a * q.large + q.vz * v];
  const pad = (a0: number, a1: number, v0: number, v1: number): void => void l.pads.push({ layer: 2, pts: [...at(a0, v0), ...at(a1, v0), ...at(a1, v1), ...at(a0, v1)], surface: SURFACE.asphalt, colour: ASPHALT });
  /** Opens a gate and returns where it is. */
  const open = (where: { a: number; from: number; to: number }, inner: (g: number) => Pts): number | null => {
    if (!inside(l.block.pts, ...at(where.a, 14 - TERMINAL.deep))) return null;
    const g = gate(l, q, q.large, TERMINAL.deep, where, inner);
    if (g === null) return null;
    // Behind the road the lane goes on straight for a while, past the sheds.
    const d = l.drives[l.drives.length - 1]!;
    if (reaches(d.line, d.side, d.s) && !beside(l, d, 3)) beside(l, d, 2);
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
