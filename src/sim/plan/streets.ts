/**
 * What a street needs to know about its ends: how the roads at a node lie around it, where
 * the corners of the pavement are and how far from the middle a car has to stop.
 */
import { ROADS, type Line, type Node } from './net';
import { broad, motorLane } from './profile';
import { above, meeting, rankOf, type Rank } from './ranks';
import { along, away, locate } from './shape';

/** Width of a pavement. */
export const WALK = 2.6;
export const LANE = 3.4;
/** Radius of the asphalt where a street ends and cars turn round. */
export const TURN = 6.6;

/** Up to so many metres from its node two roads of a real city may still be one. */
export const FAR = 60;

/** Does the only road here end? */
export function turning(n: Node): boolean {
  let roads = 0;
  for (const l of n.lines) {
    if (ROADS[l.kind]) roads++;
    else if (l.kind === 'rail') return false;
  }
  return roads === 1;
}

/** Radius of the asphalt where a street ends. In a real city there is no room to turn, and it is only as wide as the street. */
export function round(n: Node): number {
  const l = n.lines.find((q) => ROADS[q.kind]);
  return l?.free ? l.half : TURN;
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
  /** It leads to another part of the same junction, see `inner`: nobody waits here, and nothing is painted. */
  inner?: boolean;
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
  /** Its lights go by the clock of this node: its own, or that of the first one of several that are one junction together. */
  clock: number;
  /** The road just goes on. */
  through: boolean;
  /** If it is only a part of one, see `inner`: all streets that come in from outside, anywhere. */
  outer?: readonly Arm[];
}

/** Grows with the angle from north west, clockwise, without any trigonometry. */
function turn(dx: number, dz: number): number {
  const p = dx / ((dx < 0 ? -dx : dx) + (dz < 0 ? -dz : dz));
  return dz < 0 ? p + 1 : 3 - p;
}

/** Does a road still go straight on so many metres from the node? */
export function direct({ line, start, dx, dz }: Arm, s: number): boolean {
  if (s <= 0) return true;
  const n = start ? line.a : line.b;
  const [x, z] = along(line.pts, start ? s : line.length - s);
  const aside = dx * (z - n.z) - dz * (x - n.x);
  return aside < 0.3 && aside > -0.3;
}

/** The same place for two roads that leave the node side by side, if one of them has a bend before they part: metre by metre. */
function parted(a: Arm, b: Arm, by: number, most: number): [number, number] {
  const out = a.half + by;
  for (let s = 0; ; s += 1) {
    const [x, z, dx, dz] = along(a.line.pts, a.start ? s : a.line.length - s);
    // The edge on the clockwise side of who leaves the node.
    const f = a.start ? out : -out;
    const [ex, ez] = [x - dz * f, z + dx * f];
    if (s >= most) return [ex, ez];
    // The edge of a wide road begins on the far side of a narrow one, and has to come out on this side first.
    const [d, , side] = locate(b.line.pts, ex, ez);
    if (d >= b.half + by && side < 0 === b.start) return [ex, ez];
  }
}

/** Metres along one street, from `from` on, after which all of its width is off the other one. Along the real lines, however they bend. */
function off(a: Arm, b: Arm, from: number): number {
  for (let s = from; s < a.line.length; s += 1) {
    const [x, z, dx, dz] = along(a.line.pts, a.start ? s : a.line.length - s);
    if ([-a.half, 0, a.half].every((o) => away(b.line.pts, x - dz * o, z + dx * o) >= b.half)) return s;
  }
  return a.line.length;
}

function arm(line: Line, node: Node): Arm {
  const start = line.a === node;
  const [, , dx, dz] = along(line.pts, start ? 0 : line.length);
  return { line, start, dx: start ? dx : -dx, dz: start ? dz : -dz, half: line.half, clear: 0, group: 0, gives: false };
}

/** How far the junction at the far end of a street reaches into it, if nothing stops it. */
function reaches({ line, start }: Arm): number {
  const node = start ? line.b : line.a;
  // A dead end has its own place at the end of the street, and so has a railway.
  if (turning(node)) return round(node) + 1;
  const own = arm(line, node);
  let far = node.lines.some((l) => l.kind === 'rail') ? 7.6 : 0;
  for (const l of node.lines) if (l !== line && ROADS[l.kind]) far = Math.max(far, off(own, arm(l, node), 1) + WALK);
  return far;
}

/**
 * Which arms of a junction have green together: those that lie most nearly on one straight line, or go the same way.
 * Of all ways to make two groups it is the one in which the fewest have to cross each other.
 */
function pair(arms: Arm[]): void {
  const n = arms.length;
  if (n > 10) {
    // For so many it would take too long to try all ways. In order of their direction, whichever way they go, each group is a stretch of the row.
    const row = arms.map((a) => ({ a, dx: a.dz < 0 || (a.dz === 0 && a.dx < 0) ? -a.dx : a.dx })).sort((p, q) => q.dx - p.dx || p.a.line.id - q.a.line.id).map((r) => r.a);
    let low = Infinity;
    let cut: [number, number] = [0, 1];
    for (let from = 0; from < n; from++) {
      for (let to = from + 1; to <= n && to - from < n; to++) {
        let sum = 0;
        for (let i = 0; i < n; i++) {
          for (let k = i + 1; k < n; k++) {
            if ((i >= from && i < to) !== (k >= from && k < to)) continue;
            const d = row[i]!.dx * row[k]!.dx + row[i]!.dz * row[k]!.dz;
            sum += (1 - d * d) * (1 - d * d);
          }
        }
        if (sum < low - 1e-9) {
          low = sum;
          cut = [from, to];
        }
      }
    }
    row.forEach((a, k) => (a.group = k >= cut[0] && k < cut[1] ? 0 : 1));
    return;
  }
  let best = Infinity;
  let least = 0;
  // The first arm is always in the first group, and the second group is never empty.
  for (let set = 1; set < 1 << (n - 1); set++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      for (let k = i + 1; k < n; k++) {
        if ((((set << 1) >> i) & 1) !== (((set << 1) >> k) & 1)) continue;
        const d = arms[i]!.dx * arms[k]!.dx + arms[i]!.dz * arms[k]!.dz;
        // Right angles count far more than flat ones.
        sum += (1 - d * d) * (1 - d * d);
      }
    }
    if (sum < best - 1e-9) {
      best = sum;
      least = set;
    }
  }
  arms.forEach((a, i) => (a.group = ((least << 1) >> i) & 1));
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
  if (a.line.free && b.line.free) {
    // Both go the same way for a while: up to where they part, or half of the way to the next junction.
    const most = Math.min(FAR, Math.max(6, Math.min(a.line.length, b.line.length) * 0.45));
    const same = a.dx * b.dx + a.dz * b.dz > 0;
    if (same || den > 0.2 || den < -0.2) {
      const t = den > 0.02 || den < -0.02 ? ((bx - ax) * b.dz - (bz - az) * b.dx) / den : most;
      // One that turns by more than half a circle has its corner behind the node.
      const s = t < -14 ? -14 : t > most ? most : t;
      if (same && !(direct(a, s) && direct(b, s))) return parted(a, b, by, most);
      return [node.x + ax + a.dx * s, node.z + az + a.dz * s];
    }
  }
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

/** `ends` are nodes further on that had a say as well, and `more` is how many lines there were around them. */
const cache = new WeakMap<Node, { lines: readonly Line[]; ends: readonly Node[]; more: number; j: Junction }>();
/** The same for those of a real city that are one together, and how many lines there were around them. */
const whole = new WeakMap<Node, { alone: Junction; near: readonly Node[]; lines: number; j: Junction }>();

/** A face went away, and its streets with it. */
export function forget(node: Node): void {
  cache.delete(node);
  whole.delete(node);
}

/** With less open road than this between their lines two junctions of a real city are one: no car could wait there. */
const ROOM = 8;
/** Longer than this no street inside of a junction is. */
export const INSIDE = 45;

/** Is there no room to wait on this street between two junctions? */
function tight(l: Line): boolean {
  if (!l.free || l.length > INSIDE || !ROADS[l.kind]) return false;
  const [a, b] = [alone(l.a), alone(l.b)];
  if (a.rail || b.rail || a.arms.length < 3 || b.arms.length < 3) return false;
  const clear = (j: Junction, start: boolean): number => j.arms.find((q) => q.line === l && q.start === start)?.clear ?? 0;
  return l.length - clear(a, true) - clear(b, false) < ROOM;
}

/** All nodes that are one junction with this one, as far as the map is there. The first number comes first. */
export function group(node: Node): Node[] {
  const all = [node];
  for (const n of all) for (const l of n.lines) if (tight(l)) for (const q of [l.a, l.b]) if (!all.includes(q)) all.push(q);
  return all.sort((p, q) => p.id - q.id);
}

/**
 * Does a street lie inside of a junction? A ring with a street through its middle has several nodes a few metres apart.
 * They are one junction: with one surface, and with lines, crossings and lights only where one comes in from outside.
 */
export function inner(l: Line): boolean {
  return junction(l.a).arms.some((a) => a.inner && a.line === l);
}

const count = (nodes: readonly Node[]): number => nodes.reduce((n, q) => n + q.lines.length, 0);

/** The junction at a node. All faces around it have to be there. */
export function junction(node: Node): Junction {
  const own = alone(node);
  if (!own.arms.some((a) => a.line.free && a.line.length <= INSIDE)) return own;
  const old = whole.get(node);
  if (old && old.alone === own && count(old.near) === old.lines) return old.j;
  const nodes = group(node);
  const near = [...new Set(nodes.flatMap((n) => [n, ...n.lines.filter((l) => l.free && l.length <= INSIDE).flatMap((l) => [l.a, l.b])]))];
  let j = own;
  if (nodes.length > 1) {
    const between = (l: Line): boolean => tight(l) || (l.length <= INSIDE && !!l.free && nodes.includes(l.a) && nodes.includes(l.b));
    const parts = nodes.map(alone);
    // Who comes in from outside shares the two green phases with all others who do.
    const outer = parts.flatMap((p) => p.arms.filter((a) => !between(a.line)).map((a) => ({ ...a })));
    if (outer.length > 1) pair(outer);
    const arms = own.arms.map((a) => {
      const o = outer.find((q) => q.line === a.line && q.start === a.start);
      return o ?? { ...a, inner: true };
    });
    j = { ...own, arms, outer, clock: nodes[0]!.id, signal: outer.length > 2 && parts.some((p) => p.signal) && arms.some((a) => !a.inner) };
  }
  whole.set(node, { alone: own, near, lines: count(near), j });
  return j;
}

/** The junction at a node, whatever lies beside it. */
function alone(node: Node): Junction {
  const old = cache.get(node);
  // The same number is not enough: a road that is divided leaves one end to another line.
  if (old && old.lines.length === node.lines.length && old.lines.every((l, k) => l === node.lines[k]) && (old.ends.length === 0 || count(old.ends) === old.more)) return old.j;
  const arms: Arm[] = [];
  let rail = false;
  for (const line of node.lines) {
    if (line.kind === 'rail') rail = true;
    if (!ROADS[line.kind]) continue;
    arms.push(arm(line, node));
  }
  arms.sort((a, b) => turn(a.dx, a.dz) - turn(b.dx, b.dz) || a.line.id - b.line.id);
  const n = arms.length;
  const corners: [number, number][] = arms.map((_, k) => meetAt(node, arms, k, 0));
  const free = n > 0 && arms.every((a) => a.line.free);
  // Opposite arms go together. Of three, the two that are closest to a straight line.
  if (free && n >= 4) pair(arms);
  else if (n === 4) arms.forEach((a, k) => (a.group = k % 2));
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
  /** Nodes at other ends that had a say in it. */
  const ends: Node[] = [];
  const through = n === 2 && arms[0]!.dx * arms[1]!.dx + arms[0]!.dz * arms[1]!.dz < -0.5;
  if (n > 1 && !through) {
    for (let k = 0; k < n; k++) {
      const a = arms[k]!;
      for (const c of [corners[k]!, corners[(k + n - 1) % n]!]) a.clear = Math.max(a.clear, (c[0] - node.x) * a.dx + (c[1] - node.z) * a.dz);
      a.clear += WALK;
      if (free) {
        // The lamp stands on the left, 1.2 m before the line and 0.6 m behind the kerb, and not on the road beside this one.
        const [x, z] = meetAt(node, arms, (k + n - 1) % n, 0.6);
        a.clear = Math.max(a.clear, (x - node.x) * a.dx + (z - node.z) * a.dz + 1.2);
      }
      let most = a.line.length * 0.42;
      if (free) {
        // Streets that go side by side and bend part later than their first metres tell. Nobody may wait on the other one.
        for (const b of arms) if (b !== a && a.dx * b.dx + a.dz * b.dz > 0) a.clear = Math.max(a.clear, off(a, b, a.clear));
        if (a.clear > most && a.line.length <= INSIDE * 2) {
          // More than its half, as long as the junction at the other end has its own, and a car room to wait between them. A short street between two junctions becomes the inside of both, see `tight`.
          const end = a.start ? a.line.b : a.line.a;
          const joins = a.line.length <= INSIDE && !rail && n >= 3 && end.lines.filter((l) => ROADS[l.kind]).length >= 3 && !end.lines.some((l) => l.kind === 'rail');
          most = Math.max(most, a.line.length - (joins ? 2 : ROOM) - reaches(a));
          ends.push(end);
        }
      }
      a.clear = Math.min(a.clear, most, free ? FAR : 17);
    }
  }
  if (turning(node)) arms[0]!.clear = Math.min(round(node) + 1, arms[0]!.line.length * 0.42);
  if (rail) for (const a of arms) a.clear = Math.max(a.clear, Math.min(7.6, a.line.length * 0.42));
  let wide = 0;
  for (const a of arms) if (broad(a.line)) wide++;
  // Where cars cannot cross nobody needs lights.
  const driven = arms.filter((a) => !a.line.foot).length;
  const signal = !rail && driven >= 2 && ((n >= 3 && wide >= 2) || ((n === 4 || (free && n > 4)) && node.x !== 0 && arms.every((a) => !a.line.foot) && lit(arms)));
  if (n >= 3 && !signal && !rail) rate(arms);
  const j: Junction = { node, arms, corners, rail, signal, clock: node.id, through };
  cache.set(node, { lines: node.lines.slice(), ends, more: count(ends), j });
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
  const j = alone(atStart ? line.a : line.b);
  for (const a of j.arms) if (a.line === line && a.start === atStart) return a.clear;
  return 0;
}
