/**
 * Where ferries land, and which way they take. Every big harbour has a berth at the end of its ferry
 * pier, and looks for another harbour that can be reached over the open sea. Without one a landing is
 * built on another shore around the same water, just for this ferry. Where there is neither, no ferry goes.
 * A berth belongs to one ferry: of two that would share one, only the first goes.
 *
 * The sea is a lattice of sites like the land, and the line from one site at sea to the next never
 * touches land. So a way over the water goes from site to site, with wide bends. All of this is a
 * function of the seed and the place alone, so it is the same from wherever somebody asks.
 */
import type { Link, Macro, Site } from './macro';
import { along, curve, dist, type Pts } from './shape';

/** A pier for a ferry, in metres from the place where the coast crosses the link: its middle, its width, how far it goes out, and where its road ends. */
export interface Jetty {
  mid: number;
  wide: number;
  out: number;
  stop: number;
}

/** The ferry pier of a big harbour, and a landing that stands alone. Between the end of the road and that of the pier wait the cars. */
export const FERRY: Jetty = { mid: 73, wide: 54, out: 96, stop: 26 };
export const LANDING: Jetty = { mid: 31, wide: 30, out: 76, stop: 6 };
/** Straight coast at a landing. */
export const STRAIGHT = 64;

/** The middle of the edge where a ferry puts down its ramp, and the direction out to sea. */
export interface Berth {
  /** Stays the same for a city. */
  id: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** A pier that is only there for the ferry, not in a big harbour. */
  landing: boolean;
  /** Out at sea, where a real city ends: no pier, and nobody gets on or off. The ship comes from beyond. */
  sea?: boolean;
}

/** A way over open water from one berth to another. */
export interface Route {
  /** Stays the same for a city. */
  id: number;
  from: Berth;
  to: Berth;
  /** From the edge of one berth to that of the other. The first and the last 80 m are straight. */
  pts: Pts;
}

/** Which link: that of site (i, j) to the east or to the south. */
type Name = readonly [i: number, j: number, south: boolean];

/** The place along the coast that a ferry pier takes. */
export interface Pier {
  link: Link;
  jetty: Jetty;
  /** On which side of the link, along the quay of macro.ts: 1 or -1. */
  side: 1 | -1;
}

interface Goal {
  at: Name;
  /** The sites at sea between the two, in order. */
  over: readonly Site[];
}

/** So many harbours are asked in one step where their ferry goes. */
const ASKED = 4;
/** So many links over open water a ferry goes at most. */
const STEPS = 3;
/** From a berth to another one there are at most so many links, to both sides together. */
const REACH = STEPS + 2;
/** Closer places need no ferry. */
const CLOSE = 520;
/** This far a ferry goes straight on before it turns. */
const STRAIGHT_OUT = 80;
/** Bends begin so far from where two legs meet, or closer where there is no room. */
const BEND = 190;

const DI = [1, 0, -1, 0] as const;
const DJ = [0, 1, 0, -1] as const;

const edge = (i: number, j: number, d: number): Name => (d === 0 ? [i, j, false] : d === 1 ? [i, j, true] : d === 2 ? [i - 1, j, false] : [i, j - 1, true]);
const number = ([i, j, south]: Name): number => ((i + 1048576) * 2097152 + j + 1048576) * 2 + (south ? 1 : 0);

export class Ferries {
  private readonly goals = new Map<number, Goal | null>();
  private readonly landings = new Map<number, boolean>();
  private readonly ways = new Map<number, Route | null>();

  constructor(private readonly macro: Macro) {}

  /** The ferry pier at a link, if there is one. */
  pier(i: number, j: number, south: boolean): Pier | null {
    const at: Name = [i, j, south];
    if (!this.coastal(at)) return null;
    if (this.macro.seaport(i, j, south)) return { link: this.macro.link(i, j, south), jetty: FERRY, side: this.macro.link(i, j, south).hand === 1 ? -1 : 1 };
    return this.landed(at) ? { link: this.macro.link(i, j, south), jetty: LANDING, side: this.side(at) } : null;
  }

  /** Asks a few at a time what `pier` will want to know about this link. Nothing is decided here, the answers are only kept sooner. */
  *foresee(i: number, j: number, south: boolean): Generator<undefined> {
    if (!this.coastal([i, j, south])) return;
    let asked = 0;
    for (const n of this.around(i, j, REACH + 1)) {
      this.wish(n);
      if (++asked % ASKED === 0) yield;
    }
  }

  berth(i: number, j: number, south: boolean): Berth | null {
    const p = this.pier(i, j, south);
    if (!p) return null;
    const { link, jetty, side } = p;
    const [x, z, dx, dz] = along(link.pts, link.coast);
    const f = link.a.sea ? -1 : 1;
    const o = jetty.mid * side;
    return { id: number([i, j, south]), x: x - dz * o + dx * f * jetty.out, z: z + dx * o + dz * f * jetty.out, dx: dx * f, dz: dz * f, landing: jetty === LANDING };
  }

  /** The route that the harbour at this link has chosen. Two that chose each other share one. */
  route(i: number, j: number, south: boolean): Route | null {
    const at: Name = [i, j, south];
    if (!this.coastal(at) || !this.macro.seaport(i, j, south)) return null;
    const id = number(at);
    let r = this.ways.get(id);
    if (r !== undefined) return r;
    const goal = this.runs(at);
    r = goal && { id, from: this.berth(i, j, south)!, to: this.berth(...goal.at)!, pts: [] };
    if (r) r.pts = course(corners(r.from, r.to, goal!.over));
    this.ways.set(id, r);
    return r;
  }

  /** Where the harbour at this link wants a ferry of its own to go. Null if the other harbour has the same wish and a lower number. */
  private wish(at: Name): Goal | null {
    if (!this.coastal(at) || !this.macro.seaport(...at)) return null;
    const goal = this.goal(at);
    if (!goal || !this.macro.seaport(...goal.at)) return goal;
    const back = this.goal(goal.at);
    return back && number(back.at) === number(at) && number(goal.at) < number(at) ? null : goal;
  }

  /**
   * The wish of a harbour, if it comes true: a berth has room for one ship, so the wish with the lowest number
   * gets it. Wishes that do not come true themselves count as well. That may leave out one ferry more than
   * needed, but nobody has to follow the coast any further to know the answer.
   */
  private runs(at: Name): Goal | null {
    const goal = this.wish(at);
    if (!goal) return null;
    const id = number(at);
    const to = number(goal.at);
    for (const [i, j] of [at, goal.at]) {
      for (const n of this.around(i, j, REACH + 1)) {
        const other = number(n);
        if (other >= id) continue;
        const its = this.wish(n);
        if (its && (other === to || number(its.at) === id || number(its.at) === to)) return null;
      }
    }
    return goal;
  }

  /** All berths at links around a site, and the routes that begin so close that they may pass here. */
  berths(i: number, j: number, reach: number): Berth[] {
    return this.around(i, j, reach).flatMap((n) => this.berth(...n) ?? []);
  }

  routes(i: number, j: number): Route[] {
    return this.around(i, j, REACH + 1).flatMap((n) => this.route(...n) ?? []);
  }

  private around(i: number, j: number, reach: number): Name[] {
    const out: Name[] = [];
    for (let b = -reach; b <= reach; b++) {
      for (let a = -reach; a <= reach; a++) {
        if (Math.abs(a) + Math.abs(b) <= reach) out.push([i + a, j + b, false], [i + a, j + b, true]);
      }
    }
    return out;
  }

  /** The two ends of a link: on land and at sea. */
  private ends([i, j, south]: Name): [land: Site, sea: Site] {
    const a = this.macro.site(i, j);
    const b = this.macro.site(south ? i : i + 1, south ? j + 1 : j);
    return a.sea ? [b, a] : [a, b];
  }

  private coastal([i, j, south]: Name): boolean {
    return this.macro.site(i, j).sea !== this.macro.site(south ? i : i + 1, south ? j + 1 : j).sea;
  }

  /** Does the ferry of some harbour go to a landing at this place? */
  private landed(at: Name): boolean {
    const id = number(at);
    let yes = this.landings.get(id);
    if (yes !== undefined) return yes;
    yes = false;
    if (this.suits(at)) {
      for (const n of this.around(at[0], at[1], REACH + 1)) {
        const goal = this.wish(n);
        if (goal && number(goal.at) === id && this.runs(n)) {
          yes = true;
          break;
        }
      }
    }
    this.landings.set(id, yes);
    return yes;
  }

  /** On which side of its link a landing stands: where no river comes to the sea. 0 if there is none. */
  private side(at: Name): 1 | -1 {
    const own = this.macro.calm(...this.face(at, true));
    const other = this.macro.calm(...this.face(at, false));
    const first = own !== other ? own : number(at) % 3 > 0;
    return first === !at[2] ? 1 : -1;
  }

  /** The face of site (i, j), or the one on the other side of the link. */
  private face([i, j, south]: Name, own: boolean): [number, number] {
    return own ? [i, j] : south ? [i - 1, j] : [i, j - 1];
  }

  /** Is there room for a landing? Not in the first town, which stays as everybody knows it. */
  private suits(at: Name): boolean {
    const [land] = this.ends(at);
    if (this.macro.seaport(...at) || (land.i >= 0 && land.i <= 1 && land.j >= 0 && land.j <= 1)) return false;
    return this.macro.calm(...this.face(at, true)) || this.macro.calm(...this.face(at, false));
  }

  /** Where the ferry of a harbour goes: to another harbour if there is one, best on another shore, and as near as possible. */
  private goal(at: Name): Goal | null {
    const id = number(at);
    let best = this.goals.get(id);
    if (best !== undefined) return best;
    best = null;
    let least = Infinity;
    const [land, sea] = this.ends(at);
    const near = this.walk(land);
    const from = new Map<string, Site | null>([[`${sea.i},${sea.j}`, null]]);
    let last = [sea];
    for (let step = 0; step <= STEPS && last.length > 0; step++) {
      const next: Site[] = [];
      for (const s of last) {
        for (let d = 0; d < 4; d++) {
          const to = this.macro.site(s.i + DI[d]!, s.j + DJ[d]!);
          const name = `${to.i},${to.j}`;
          if (to.sea) {
            if (from.has(name)) continue;
            from.set(name, s);
            next.push(to);
            continue;
          }
          const n = edge(s.i, s.j, d);
          if (number(n) === id) continue;
          const port = this.macro.seaport(...n);
          if (!port && !this.suits(n)) continue;
          const gap = dist((land.x + sea.x) / 2, (land.z + sea.z) / 2, (to.x + s.x) / 2, (to.z + s.z) / 2);
          if (gap < CLOSE) continue;
          const cost = gap + (port ? 0 : 20000) + (near.has(name) ? 9000 : 0) + step * 400;
          if (cost >= least) continue;
          least = cost;
          const over: Site[] = [];
          for (let k: Site | null = s; k; k = from.get(`${k.i},${k.j}`)!) over.unshift(k);
          best = { at: n, over };
        }
      }
      last = next;
    }
    this.goals.set(id, best);
    return best;
  }

  /** Sites on land that one reaches soon without a ferry. */
  private walk(from: Site): Set<string> {
    const seen = new Set([`${from.i},${from.j}`]);
    let last = [from];
    for (let step = 0; step < STEPS; step++) {
      const next: Site[] = [];
      for (const s of last) {
        for (let d = 0; d < 4; d++) {
          const to = this.macro.site(s.i + DI[d]!, s.j + DJ[d]!);
          if (to.sea || seen.has(`${to.i},${to.j}`)) continue;
          seen.add(`${to.i},${to.j}`);
          next.push(to);
        }
      }
      last = next;
    }
    return seen;
  }
}

/** From berth to berth over some sites at sea, straight on at both ends. */
function corners(from: Berth, to: Berth, over: readonly Site[]): [number, number][] {
  return [
    [from.x, from.z],
    [from.x + from.dx * (STRAIGHT_OUT + 60), from.z + from.dz * (STRAIGHT_OUT + 60)],
    ...over.map((s): [number, number] => [s.x, s.z]),
    [to.x + to.dx * (STRAIGHT_OUT + 60), to.z + to.dz * (STRAIGHT_OUT + 60)],
    [to.x, to.z],
  ];
}

/** The line over some corners, the berths at its ends among them: straight legs, and wide bends where two of them meet. */
export function course(corners: readonly (readonly [x: number, z: number])[]): Pts {
  const last = corners.length - 1;
  const out: Pts = [...corners[0]!];
  for (let k = 1; k < last; k++) {
    const [ax, az] = corners[k - 1]!;
    const [x, z] = corners[k]!;
    const [bx, bz] = corners[k + 1]!;
    const d = dist(ax, az, x, z);
    const e = dist(x, z, bx, bz);
    const [ux, uz] = [(x - ax) / d, (z - az) / d];
    const [vx, vz] = [(bx - x) / e, (bz - z) / e];
    const by = Math.min(BEND, k === 1 ? 60 : d / 2, k === last - 1 ? 60 : e / 2);
    const [px, pz, qx, qz] = [x - ux * by, z - uz * by, x + vx * by, z + vz * by];
    // Two bends may touch. The pull is the one that makes it a circle.
    const n = out.length;
    const bend = curve(px, pz, ux, uz, qx, qz, vx, vz, 2 / (1 + dist(px, pz, qx, qz) / (2 * by)));
    out.push(...(dist(px, pz, out[n - 2]!, out[n - 1]!) < 0.5 ? bend.slice(2) : bend));
  }
  out.push(...corners[last]!);
  return out;
}
