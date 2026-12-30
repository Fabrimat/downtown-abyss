/**
 * What a street needs to know about its ends: how the roads at a node lie around it, where
 * the corners of the pavement are and how far from the middle a car has to stop.
 */
import { ROADS, type Line, type Node } from './net';
import { broad, motorLane } from './profile';
import { above, meeting, rankOf, type Rank } from './ranks';
import { along } from './shape';

/** Width of a pavement. */
export const WALK = 2.6;
export const LANE = 3.4;
/** Radius of the asphalt where a street ends and cars turn round. */
export const TURN = 6.6;

/** Does the only road here end? */
export function turning(n: Node): boolean {
  let roads = 0;
  for (const l of n.lines) {
    if (ROADS[l.kind]) roads++;
    else if (l.kind === 'rail') return false;
  }
  return roads === 1;
}

/** One road as seen from a node. */
export interface Arm {
  line: Line;
  /** The node is where the line starts. */
  start: boolean;
  /** Direction away from the node. */
  dx: number;
  dz: number;
  half: number;
  /** Metres from the node to where the crossing ends and the open road begins. */
  clear: number;
  /** Which of the two groups has green here: 0 or 1. */
  group: number;
  /** A larger road goes on here, and whoever arrives on this one lets those on it pass. */
  gives: boolean;
}

export interface Junction {
  node: Node;
  /** Clockwise on the map, starting at the first after north west. */
  arms: Arm[];
  /** corners[k] is where the kerbs of arm k and the next one meet: x, z. */
  corners: [number, number][];
  /** The railway crosses here. */
  rail: boolean;
  signal: boolean;
  /** The road just goes on. */
  through: boolean;
}

/** Grows with the angle from north west, clockwise, without any trigonometry. */
function turn(dx: number, dz: number): number {
  const p = dx / ((dx < 0 ? -dx : dx) + (dz < 0 ? -dz : dz));
  return dz < 0 ? p + 1 : 3 - p;
}

/** Where the edges of arm k and the next one meet, `by` metres behind the kerb. */
function meetAt(node: Node, arms: readonly Arm[], k: number, by: number): [number, number] {
  const n = arms.length;
  const a = arms[k]!;
  const b = arms[(k + 1) % n]!;
  // The edge on the clockwise side of a, and the one on the other side of b.
  const ax = -a.dz * (a.half + by);
  const az = a.dx * (a.half + by);
  if (n === 1) return [node.x + ax, node.z + az];
  const bx = b.dz * (b.half + by);
  const bz = -b.dx * (b.half + by);
  const den = a.dx * b.dz - a.dz * b.dx;
  if (den < 0.2 && den > -0.2) return a.half > b.half ? [node.x + ax, node.z + az] : [node.x + bx, node.z + bz];
  let t = ((bx - ax) * b.dz - (bz - az) * b.dx) / den;
  t = t < -14 ? -14 : t > 14 ? 14 : t;
  return [node.x + ax + a.dx * t, node.z + az + a.dz * t];
}

/** The middle of the pavement at the corner after arm k. */
export function corner(j: Junction, k: number): [number, number] {
  return meetAt(j.node, j.arms, k, WALK / 2);
}

/** Metres between the middle of a road and the middle of a lane for motor traffic. */
export function laneAt(line: Line, lane: number): number {
  return motorLane(line, lane).at;
}

/** Metres between the middle of a road and where people walk beside it. */
export function walkAt(line: Line): number {
  return line.kind === 'lane' ? line.half + 0.45 : line.half + WALK * 0.55;
}

/** A place on a line for somebody who goes along it (1) or against it (-1): x, z and the direction of travel. `off` is to the right. */
export function ride(line: Line, dir: number, s: number, off: number): [number, number, number, number] {
  const p = along(line.pts, dir > 0 ? s : line.length - s);
  const dx = p[2] * dir;
  const dz = p[3] * dir;
  return [p[0] - dz * off, p[1] + dx * off, dx, dz];
}

/**
 * The same for those who ask many times in a step: writes the place and the direction instead of making a list of them.
 * With `round` one turns steadily over so many metres on both sides of a corner, and does not hop around the outside of it.
 */
export function glide(line: Line, dir: number, s: number, off: number, out: { x: number; z: number; fx: number; fz: number }, round = 2): void {
  const p = line.pts;
  let left = dir > 0 ? s : line.length - s;
  for (let k = 2; k < p.length; k += 2) {
    const ax = p[k - 2]!;
    const az = p[k - 1]!;
    const ex = p[k]! - ax;
    const ez = p[k + 1]! - az;
    const d = Math.sqrt(ex * ex + ez * ez);
    if (d === 0) continue;
    if (left > d && k < p.length - 2) {
      left -= d;
      continue;
    }
    const ux = ex / d;
    const uz = ez / d;
    let fx = ux;
    let fz = uz;
    let reach = Math.min(round, d / 2);
    const n = left < reach ? k - 4 : d - left < reach ? k : -1;
    if (n >= 0 && n + 3 < p.length) {
      const wx = p[n + 2]! - p[n]!;
      const wz = p[n + 3]! - p[n + 1]!;
      const w = Math.sqrt(wx * wx + wz * wz);
      // Less on a piece that is too short for all of it.
      reach = Math.min(reach, w / 2);
      if (w > 0 && Math.min(left, d - left) < reach) {
        // Half of each right at the corner.
        const t = (1 - Math.max(0, Math.min(left, d - left)) / reach) / 2;
        fx += (wx / w - ux) * t;
        fz += (wz / w - uz) * t;
        const f = Math.sqrt(fx * fx + fz * fz) || 1;
        fx /= f;
        fz /= f;
      }
    }
    out.fx = fx * dir;
    out.fz = fz * dir;
    out.x = ax + ux * left - out.fz * off;
    out.z = az + uz * left + out.fx * off;
    return;
  }
}

const cache = new WeakMap<Node, { lines: readonly Line[]; j: Junction }>();

/** A face went away, and its streets with it. */
export function forget(node: Node): void {
  cache.delete(node);
}

/** The junction at a node. All faces around it have to be there. */
export function junction(node: Node): Junction {
  const old = cache.get(node);
  // The same number is not enough: a road that is divided leaves one end to another line.
  if (old && old.lines.length === node.lines.length && old.lines.every((l, k) => l === node.lines[k])) return old.j;
  const arms: Arm[] = [];
  let rail = false;
  for (const line of node.lines) {
    if (line.kind === 'rail') rail = true;
    if (!ROADS[line.kind]) continue;
    const start = line.a === node;
    const [, , dx, dz] = along(line.pts, start ? 0 : line.length);
    arms.push({ line, start, dx: start ? dx : -dx, dz: start ? dz : -dz, half: line.half, clear: 0, group: 0, gives: false });
  }
  arms.sort((a, b) => turn(a.dx, a.dz) - turn(b.dx, b.dz) || a.line.id - b.line.id);
  const n = arms.length;
  const corners: [number, number][] = arms.map((_, k) => meetAt(node, arms, k, 0));
  // Opposite arms go together. Of three, the two that are closest to a straight line.
  if (n === 4) arms.forEach((a, k) => (a.group = k % 2));
  else if (n === 3) {
    let best = Infinity;
    let side = 0;
    for (let k = 0; k < 3; k++) {
      const a = arms[k]!;
      const b = arms[(k + 1) % 3]!;
      const d = a.dx * b.dx + a.dz * b.dz;
      if (d < best) {
        best = d;
        side = (k + 2) % 3;
      }
    }
    arms[side]!.group = 1;
  }
  const through = n === 2 && arms[0]!.dx * arms[1]!.dx + arms[0]!.dz * arms[1]!.dz < -0.5;
  if (n > 1 && !through) {
    for (let k = 0; k < n; k++) {
      const a = arms[k]!;
      for (const c of [corners[k]!, corners[(k + n - 1) % n]!]) a.clear = Math.max(a.clear, (c[0] - node.x) * a.dx + (c[1] - node.z) * a.dz);
      a.clear = Math.min(a.clear + WALK, a.line.length * 0.42, 17);
    }
  }
  if (turning(node)) arms[0]!.clear = Math.min(TURN + 1, arms[0]!.line.length * 0.42);
  if (rail) for (const a of arms) a.clear = Math.max(a.clear, Math.min(7.6, a.line.length * 0.42));
  let wide = 0;
  for (const a of arms) if (broad(a.line)) wide++;
  const signal = !rail && ((n >= 3 && wide >= 2) || (n === 4 && node.x !== 0 && lit(arms)));
  if (n >= 3 && !signal && !rail) rate(arms);
  const j: Junction = { node, arms, corners, rail, signal, through };
  cache.set(node, { lines: node.lines.slice(), j });
  return j;
}

/** Do four roads of the same kind meet here? Where the smaller ones wait nobody needs a light, nor where all of them are small. */
function lit(arms: readonly Arm[]): boolean {
  const ranks = arms.map((a) => rankOf(a.line));
  if (ranks.includes('lane')) return false;
  // Between the towns there is a light only where two state roads cross. In a town every such corner has one.
  return !ranks.every((r) => r === 'state' || r === 'provincial') || ranks.every((r) => r === 'state');
}

/** The largest road that goes on here has the right of way. One that only ends here has not, but does not wait for a smaller one either. */
function rate(arms: readonly Arm[]): void {
  const ranks = arms.map((a) => rankOf(a.line)!);
  const top = ranks.filter((r, k) => ranks.indexOf(r) !== k).reduce((p: Rank | null, q) => (!p || above(q, p) ? q : p), null);
  if (top) arms.forEach((a, k) => (a.gives = above(top, ranks[k]!) && meeting(ranks[k]!, top) === 'yield'));
}

/** Where the open road begins at one end of a line. */
export function clearance(line: Line, atStart: boolean): number {
  const j = junction(atStart ? line.a : line.b);
  for (const a of j.arms) if (a.line === line && a.start === atStart) return a.clear;
  return 0;
}
