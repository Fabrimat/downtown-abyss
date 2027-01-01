/**
 * The way of a march and the order of those who walk in it. A march goes straight on along wide streets, in the lane of
 * its direction, so that those who come the other way get past. See protests.ts, which leads it.
 */
import type { Line, Node } from './plan/net';
import { ROADS } from './plan/net';
import { laneAt } from './plan/streets';
import { along, join, lengthOf, reversed, type Pts } from './plan/shape';
import type { World } from './world';

/** So many march, without the two wardens. */
export const MARCHERS = [28, 30] as const;
/** With fewer it is no march. */
export const FEWEST_MARCHING = 25;
/** Metres a second, and metres between two rows and between two in a row. */
export const PACE = 0.9;
export const ROW = 1.35;
const FILE = 0.95;
/** So wide a street has to be from its middle to the kerb, and so long the way at least and at most. */
export const WIDE = 3.4;
export const SHORTEST = 60;
export const LONGEST = 110;

export interface Route {
  readonly pts: Pts;
  readonly length: number;
  /** Metres from the middle of the road, to the right. */
  readonly off: number;
  readonly lines: ReadonlySet<number>;
  /** The junctions on the way, and how many metres along it each one is. */
  readonly nodes: ReadonlyMap<number, number>;
  /** Where it begins and which way it leads there: enough to find it again. */
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface Slot {
  /** Metres behind the front and to the right of the middle of the column. */
  readonly back: number;
  readonly side: number;
  /** What they carry, or what they are. Without any, a placard. */
  readonly part?: 'warden' | 'banner' | 'pole' | 'drum' | 'megaphone' | 'flag';
}

/** A warden in front, the banner, the drum and the megaphone, rows of three, and a warden at the end. */
export function column(marchers: number): Slot[] {
  const out: Slot[] = [{ back: 0, side: 0, part: 'warden' }];
  for (let k = 0; k < marchers; k++) {
    const row = Math.floor(k / 3);
    const side = ([0, -1, 1] as const)[k % 3]! * (row === 0 ? 1.2 : FILE);
    const part = row === 0 ? (side === 0 ? 'banner' : 'pole') : k === 3 ? 'drum' : k === 7 ? 'megaphone' : k % 9 === 5 ? 'flag' : undefined;
    out.push({ back: 2.2 + row * ROW, side, ...(part ? { part } : {}) });
  }
  out.push({ back: 2.2 + Math.ceil(marchers / 3) * ROW + 0.8, side: 0, part: 'warden' });
  return out;
}

const motorway = (l: Line): boolean => ROADS[l.kind] && l.kind !== 'lane' && l.half >= WIDE && l.profile !== 'setts' && l.profile !== 'tram' && !l.climb;

/** Which way a line leads out of one of its ends. */
function heading(l: Line, from: Node): [number, number] {
  const p = l.pts;
  const n = p.length;
  const [dx, dz] = l.a === from ? [p[2]! - p[0]!, p[3]! - p[1]!] : [p[n - 4]! - p[n - 2]!, p[n - 3]! - p[n - 1]!];
  const d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d];
}

function crossing(world: World, node: Node): boolean {
  return world.cutter.junction(node).rail || node.lines.some((l) => l.profile === 'tram' || l.profile === 'setts');
}

/** The way from one end of a line, straight on as long as the streets stay wide enough. `null`: too short, or it does not suit. */
function geometry(world: World, first: Line, start: Node): Route | null {
  if (!motorway(first) || crossing(world, start)) return null;
  let limit = LONGEST;
  let line = first;
  let from = start;
  let pts: Pts = [];
  const lines = new Set<number>();
  const nodes = new Map<number, number>([[start.id, 0]]);
  for (;;) {
    const piece = line.a === from ? line.pts : reversed(line.pts);
    pts = pts.length === 0 ? piece.slice() : join(pts, piece);
    lines.add(line.id);
    const end = line.a === from ? line.b : line.a;
    const distance = lengthOf(pts);
    if (crossing(world, end)) {
      // Leave room for the crossing street and the target ahead of the front row.
      limit = Math.min(limit, distance - Math.max(8, ...end.lines.map((l) => l.half + 4)));
      break;
    }
    nodes.set(end.id, distance);
    if (distance >= LONGEST) break;
    const [dx, dz] = heading(line, end);
    let on: Line | null = null;
    let most = 0.85;
    for (const l of end.lines) {
      if (l === line || lines.has(l.id) || !motorway(l)) continue;
      const [ex, ez] = heading(l, end);
      const dot = -(dx * ex + dz * ez);
      if (dot > most) [on, most] = [l, dot];
    }
    if (!on) break;
    line = on;
    from = end;
  }
  const length = Math.min(limit, lengthOf(pts));
  if (length < SHORTEST) return null;
  const off = laneAt(first, 0);
  const [hx, hz] = heading(first, start);
  return { pts, length, off, lines, nodes, x: start.x, z: start.z, yaw: Math.atan2(hx, hz) };
}

/** Only occupied ground needs to be loaded when resuming an existing march. */
export function suitable(world: World, way: Route, from: number, to: number, allowed: (x: number, z: number) => boolean): boolean {
  for (let s = from;; s = Math.min(s + 6, to)) {
    const [x, z] = place(way.pts, s, way.off);
    if (!world.chunkAt(x, z) || world.open(x, z) || !allowed(x, z)) return false;
    if (s >= to) return true;
  }
}

export function route(world: World, first: Line, start: Node, allowed: (x: number, z: number) => boolean): Route | null {
  const way = geometry(world, first, start);
  return way && suitable(world, way, 0, way.length, allowed) ? way : null;
}

/** Finds again a way that was kept with a run. */
export function routeAt(world: World, x: number, z: number, yaw: number): Route | null {
  for (const l of world.cutter.lines(x, z)) {
    for (const end of [l.a, l.b]) {
      if (Math.hypot(end.x - x, end.z - z) > 0.5) continue;
      const [hx, hz] = heading(l, end);
      if (hx * Math.sin(yaw) + hz * Math.cos(yaw) < 0.99) continue;
      const r = geometry(world, l, end);
      if (r) return r;
    }
  }
  return null;
}

/** `s` metres along the way and `off` to the right of it: x, z and the direction. */
export function place(pts: Pts, s: number, off: number): [number, number, number, number] {
  const [x, z, dx, dz] = along(pts, Math.max(0, s));
  return [x - dz * off, z + dx * off, dx, dz];
}
