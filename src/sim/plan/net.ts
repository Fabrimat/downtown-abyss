/**
 * A drawing of lines that never cross: every line that is added is traced from block to block
 * and splits each one it passes. So there are always clean blocks between the lines, and every
 * meeting of two lines is a node.
 */
import type { Dam } from './dam';
import type { Office } from './offices';
import type { Odd } from './oddities';
import type { Given } from './real';
import type { Site } from './site';
import type { Profile } from './profile';
import type { Fast } from './ranks';
import type { Layout } from './yards';
import { along, area2, cross, dist, inside, join, lengthOf, reversed, slice, type Pts } from './shape';

/** What a line on the plan is. `edge` is the border of a field, without a road, `route` a way for cycles alone, `fast` a motorway or an expressway, and `ramp` the way onto one or off it. */
export type LineKind = 'link' | 'street' | 'lane' | 'route' | 'edge' | 'rail' | 'river' | 'shore' | 'open' | 'fast' | 'ramp';

export interface Node {
  id: number;
  x: number;
  z: number;
  /** Lines that end here. */
  lines: Line[];
}

export interface Line {
  id: number;
  a: Node;
  b: Node;
  pts: Pts;
  length: number;
  kind: LineKind;
  /** Half of the width of the asphalt, the ballast or the water. */
  half: number;
  /** Lanes in each direction. */
  lanes: number;
  /** New nodes may be made on it. Shared lines have a fixed set. */
  open: boolean;
  /** Tracks beside the main ones, on a railway. */
  layout?: Layout;
  /** What its width is used for, see profile.ts. Without one it is a street with one lane each way. */
  profile?: Profile;
  /** Which of the two sorts a line of the kind `fast` is. */
  fast?: Fast;
  /** Behind the last ramps of a motorway, which stops soon. Everybody has left it before. */
  last?: boolean;
  /** A motorway inside a mountain. Whatever crosses it goes on high above. */
  tunnel?: boolean;
  /** A piece of a motorway with a service area on both sides, see rest.ts. */
  service?: boolean;
  /** With the large kind of house. */
  grand?: boolean;
  /** It belongs to the bicycles, and cars are guests, see cyclestreets.ts. */
  guests?: boolean;
  /** Nobody has painted anything for cyclists at its lights. */
  bare?: boolean;
  /** For people alone: paved from wall to wall, without traffic, parked cars or deliveries. Only a real city says so. */
  foot?: boolean;
  /** And its stones are dark, like the lava of Etna. */
  lava?: boolean;
  /** Every ground floor along it has a shop front. */
  trading?: boolean;
  /** A way across a square of grey stone. */
  grey?: boolean;
  /** Buses of a real city pass here, and nothing that falls over easily stands in their way. */
  bused?: boolean;
  /** From the map of a real city: it meets others at any angle, any number of them, and may just end. */
  free?: boolean;
  /** Asphalt also where an old town of the game has setts. */
  tarred?: boolean;
  /** Part of the road up a mountain. */
  climb?: boolean;
  /** Where the trams of a real city stop. Elsewhere `tracks.ts` finds the places. */
  halts?: readonly Stop[];
  /** Block on the right hand side when looking from a to b, and on the left. */
  right: Block | null;
  left: Block | null;
}

/** A place where trams stop: on which side of the line, how many metres along it, and its name. */
export interface Stop {
  readonly side: number;
  readonly s: number;
  readonly name: string;
  /** Without a shelter. */
  readonly open?: boolean;
}

export interface Side {
  line: Line;
  /** Does the block see the line from a to b? */
  ahead: boolean;
}

export interface Block {
  id: number;
  /** In the order east, south, west, north: the block is on the right hand side. */
  ring: Side[];
  pts: Pts;
  area: number;
  /** Something that is laid out as a whole and stands beside one of its roads, see places.ts. */
  use?: Use;
  /** The gorge and the wall in it, see dam.ts. */
  dam?: Dam;
  /** The amusement park in it, see funfair.ts. */
  fair?: Site;
  /** The launch site in it, see launch.ts. */
  pad?: Site;
  /** The large shopping centre in it, see mall.ts. */
  mall?: Site;
  /** The headquarters of the Department or one of its branch offices, see offices.ts. */
  office?: Office;
  /** The stadium in it, see stadium.ts. */
  arena?: Site;
  /** What stands in it, if it is a block of a real city, see real.ts. */
  given?: Given;
  /** The zoo in it, see zoo.ts. */
  zoo?: Site;
  /** The odd thing in it that a town is proud of, see oddities.ts. The rest of the block is like any other. */
  odd?: Odd;
  /** One of its restaurants may have a large sign on the roof. No two such blocks are close to each other. */
  figure?: boolean;
  /** Belongs to a village that keeps Christmas, whatever the date. See villages.ts. */
  festive?: boolean;
}

export type Use = 'petrol' | 'supermarket' | 'retail' | 'cinema' | 'market';

/** Where cars drive. */
export const ROADS: Record<LineKind, boolean> = { link: true, street: true, lane: true, route: false, edge: false, rail: false, river: false, shore: false, open: false, fast: false, ramp: false };

/** Is this a way for anything on wheels, if only for cycles? */
export const wheeled = (l: Line): boolean => ROADS[l.kind] || l.kind === 'route';

export class Net {
  readonly nodes: Node[] = [];
  readonly lines: Line[] = [];
  readonly blocks: Block[] = [];
  /** Collects the lines of this net. */
  made: Set<Line> | null = null;
  private ids: number;

  constructor(first: number) {
    this.ids = first;
  }

  node(x: number, z: number): Node {
    const n: Node = { id: this.ids++, x, z, lines: [] };
    this.nodes.push(n);
    return n;
  }

  line(a: Node, b: Node, pts: Pts, kind: LineKind, half: number, lanes = 1, open = true): Line {
    const l: Line = { id: this.ids++, a, b, pts, length: lengthOf(pts), kind, half, lanes, open, right: null, left: null };
    a.lines.push(l);
    b.lines.push(l);
    this.lines.push(l);
    this.made?.add(l);
    return l;
  }

  block(ring: Side[]): Block {
    const b: Block = { id: this.ids++, ring, pts: [], area: 0 };
    this.trace(b);
    this.blocks.push(b);
    return b;
  }

  private trace(b: Block): void {
    let pts: Pts = [];
    for (const s of b.ring) {
      const p = s.ahead ? s.line.pts : reversed(s.line.pts);
      pts = pts.length === 0 ? p.slice() : join(pts, p);
      if (s.ahead) s.line.right = b;
      else s.line.left = b;
    }
    pts.length -= 2;
    b.pts = pts;
    b.area = area2(pts) / 2;
  }

  /** Makes a node on a line. The line becomes two. */
  insert(l: Line, s: number): Node {
    const [x, z] = along(l.pts, s);
    const n = this.node(x, z);
    const tail = this.line(n, l.b, slice(l.pts, s, l.length), l.kind, l.half, l.lanes, l.open);
    if (l.profile) tail.profile = l.profile;
    if (l.fast) tail.fast = l.fast;
    if (l.last) tail.last = true;
    if (l.tunnel) tail.tunnel = true;
    l.b.lines.splice(l.b.lines.indexOf(l), 1);
    l.b = n;
    l.pts = slice(l.pts, 0, s);
    l.length = lengthOf(l.pts);
    n.lines.push(l);
    for (const b of [l.right, l.left]) {
      if (!b) continue;
      const k = b.ring.findIndex((r) => r.line === l);
      const ahead = b.ring[k]!.ahead;
      b.ring.splice(k, 1, { line: ahead ? l : tail, ahead }, { line: ahead ? tail : l, ahead });
      this.trace(b);
    }
    return n;
  }

  /** The node where a side of a block starts. */
  static start(s: Side): Node {
    return s.ahead ? s.line.a : s.line.b;
  }

  static has(b: Block, n: Node): boolean {
    return b.ring.some((s) => Net.start(s) === n);
  }

  /** Why the latest line got lost. */
  why = '';

  private lost(why: string, x: number, z: number): null {
    this.why = `${why} at ${x.toFixed(0)},${z.toFixed(0)}`;
    return null;
  }

  /** Splits a block along a line between two of its nodes. */
  split(b: Block, from: Node, to: Node, pts: Pts, kind: LineKind, half: number, lanes = 1): [Line, Block, Block] {
    const i = b.ring.findIndex((s) => Net.start(s) === from);
    const j = b.ring.findIndex((s) => Net.start(s) === to);
    const l = this.line(from, to, pts, kind, half, lanes);
    const turn = b.ring.slice(i).concat(b.ring.slice(0, i));
    const n = (j - i + b.ring.length) % b.ring.length;
    // From the first node along the border to the second, and back along the new line.
    const one = turn.slice(0, n);
    one.push({ line: l, ahead: false });
    const two = turn.slice(n);
    two.push({ line: l, ahead: true });
    b.ring = one;
    this.trace(b);
    return [l, b, this.block(two)];
  }

  /** The first place where a path meets the border of a block, not counting where it starts. */
  meet(b: Block, path: Pts, skip = 0.5): { side: Side; s: number; at: number } | null {
    let walked = 0;
    for (let k = 2; k < path.length; k += 2) {
      const ax = path[k - 2]!;
      const az = path[k - 1]!;
      const bx = path[k]!;
      const bz = path[k + 1]!;
      const d = dist(ax, az, bx, bz);
      let best = Infinity;
      let hit: Side | null = null;
      let place = 0;
      for (const side of b.ring) {
        const p = side.line.pts;
        let s = 0;
        for (let q = 2; q < p.length; q += 2) {
          const e = dist(p[q - 2]!, p[q - 1]!, p[q]!, p[q + 1]!);
          const c = cross(ax, az, bx, bz, p[q - 2]!, p[q - 1]!, p[q]!, p[q + 1]!);
          if (c && walked + c[0] * d > skip && c[0] < best) {
            best = c[0];
            hit = side;
            place = s + c[1] * e;
          }
          s += e;
        }
      }
      if (hit) return { side: hit, s: place, at: walked + best * d };
      walked += d;
    }
    return null;
  }

  /**
   * Adds a line of any length. It starts at a node and goes from block to block until it
   * arrives at `end`, or until it meets a line of a kind it must stop at. Returns the lines it
   * became, or null when it would end in the middle of nowhere; then only finished parts stay.
   */
  draw(path: Pts, start: Node, end: Node | null, kind: LineKind, half: number, lanes = 1, stop: (l: Line) => boolean = () => false, snap = 16): Line[] | null {
    const made: Line[] = [];
    let from = start;
    let rest = path;
    for (let guard = 0; guard < 80; guard++) {
      // The first steps may run along a border. Then the next ones tell which block it is.
      let b: Block | undefined;
      let px = 0;
      let pz = 0;
      for (const step of [3, 9, 18, 30]) {
        [px, pz] = along(rest, Math.min(step, lengthOf(rest) / 2));
        b = this.blocks.find((q) => Net.has(q, from) && inside(q.pts, px, pz));
        if (b) break;
      }
      if (!b) return this.lost('no block', px, pz);
      const total = lengthOf(rest);
      const hit = this.meet(b, rest, 1.5);
      if (end && Net.has(b, end) && (!hit || hit.at > total - snap)) {
        const last = rest.slice(0, -2);
        last.push(end.x, end.z);
        made.push(this.split(b, from, end, last, kind, half, lanes)[0]);
        return made;
      }
      if (!hit) return this.lost('no border', px, pz);
      const { line } = hit.side;
      let to: Node;
      const near = hit.s < line.length / 2 ? line.a : line.b;
      const gap = Math.min(hit.s, line.length - hit.s);
      // A motorway passes over whatever was laid out here before, and its ramps over the borders of plots.
      const free = line.open || line.kind === 'shore' || ((kind === 'fast' || (kind === 'ramp' && line.kind === 'edge')) && this.made?.has(line) === true);
      if (near !== from && (gap < 1 || !free || (gap < snap && line.length < snap * 2.5))) to = near;
      else if (!free || line.length < 2) return this.lost(`fixed ${line.kind}`, px, pz);
      // Not too close to where something else meets this line.
      else to = this.insert(line, line.length < snap * 2.5 ? line.length / 2 : Math.min(Math.max(hit.s, snap), line.length - snap));
      const part = slice(rest, 0, hit.at);
      part[part.length - 2] = to.x;
      part[part.length - 1] = to.z;
      if (Net.has(b, to) && to !== from) made.push(this.split(b, from, to, part, kind, half, lanes)[0]);
      if (to === end || stop(line)) return made;
      if (total - hit.at < 4) return end ? this.lost('past the end', px, pz) : made;
      rest = slice(rest, hit.at, total);
      // Straight on from where it really crossed.
      while (rest.length > 6 && dist(to.x, to.z, rest[2]!, rest[3]!) < snap * 1.5) rest.splice(2, 2);
      rest[0] = to.x;
      rest[1] = to.z;
      from = to;
    }
    return null;
  }
}

/** The end of a ramp that is a road, or a motorway. The border of a field may cut a ramp into pieces on its way. */
export function rampEnd(l: Line, kind: 'link' | 'fast'): Node | null {
  for (const first of [l.a, l.b]) {
    let n = first;
    let on: Line | undefined = l;
    while (on) {
      if (n.lines.some((q) => q.kind === kind)) return n;
      if (n.lines.some((q) => q.kind === 'link' || q.kind === 'fast')) break;
      const last: Line = on;
      on = n.lines.find((q) => q.kind === 'ramp' && q !== last);
      if (on) n = on.a === n ? on.b : on.a;
    }
  }
  return null;
}

/** Metres around a block. */
export function ringLength(b: Block): number {
  let n = 0;
  for (const s of b.ring) n += s.line.length;
  return n;
}
