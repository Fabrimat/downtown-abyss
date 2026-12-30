/**
 * How somebody drives from the road into a yard, to the place where they stand, and out again. A way is a row of
 * curves and straight pieces that the wheels can follow (`roll`), forward and in reverse, and it is only taken when
 * the vehicle has room on every bit of it. Pure: it knows the yard from the plan and is told what else is there.
 *
 * All other spaces of a yard count as occupied, whether somebody stands there now or not. So whoever got in gets
 * out again, whatever happens beside them.
 */
import { Box, depth } from './boxes';
import { FLARE, spot, walkOf, type Drive } from './plan/drives';
import { along } from './plan/shape';
import { KINDS, type Stand, type Yard } from './plan/stands';
import { LANE, laneAt } from './plan/streets';
import { roll, type Chassis, type Pose } from './steering';

/** Metres that stay free on every side of a vehicle on its way. */
const ROOM = 0.06;
/** Metres between two looks at the ground along a way. */
const LOOK = 0.4;
/** Pieces of a way that are looked at before somebody gives up. */
const MOST = 300;
/** Places that are looked at in one step of the game. A search that needs more goes on in the next one. */
const AT_ONCE = 460;
/** Metres to the side of the middle of the lane where somebody may drive on the way to a place. */
const BESIDE = [0, 0.8, -0.8, 1.6, -1.6, 2.2, -2.2] as const;
/** Curves as tight as the wheels allow, and wider ones. */
const WIDER = [1.15, 1] as const;
/** Metres straight into a place, or out of it. */
const STRAIGHT = [0, 0.5, 1, 1.5, 2, 2.6, 3.3, 4] as const;
/** How far round after that, as a part of a quarter of a circle. */
const ROUND = [1, 0.75, 0.55, 0.4, 0.25, 0] as const;
/** Metres before a pump until which somebody stays in the lane. */
const PAST = [3, 4.5, 6, 7.5] as const;
/** At the way in: metres to the side, metres behind the pavement, and how much askew, in radians. */
const GATES = [
  [0, 0.4, 0], [0, -1.2, 0], [0.7, 0.4, 0], [-0.7, 0.4, 0], [0.7, -1.2, 0], [-0.7, -1.2, 0],
  [0, -1.2, 0.45], [0, -1.2, -0.45], [0.8, -1.8, 0.8], [-0.8, -1.8, -0.8], [-0.8, -1.8, 0.8], [0.8, -1.8, -0.8],
  // Without a pavement a curve out of the lane ends further inside.
  [0, 1.4, 0], [0, 2.2, 0],
] as const;
/** Metres more than a bend of the lanes needs that is sharper than a square corner. */
const SLACK = 0.05;
/** Metres from the asphalt of a lane without a pavement to where a yard begins, and a little more. */
const VERGE = 1.5;
/** Metres along a lane from the middle of a way in to where somebody leaves the lane, or is back in it. */
export const LEAD = 1.2;

/** A piece of a way: one over its radius, positive to the right, metres, and 1 forward or -1 in reverse. */
interface Piece {
  curve: number;
  long: number;
  gear: 1 | -1;
}

export class Way {
  long = 0;
  /** Metres along it to where the vehicle gets onto the pavement on its way out. */
  brink = 0;
  /** Does it end with the tail first in its place? */
  tail = false;

  constructor(
    readonly from: Pose,
    readonly pieces: readonly Piece[],
  ) {
    for (const p of pieces) this.long += p.long;
    this.brink = this.long;
  }
}

/** Somebody on their way. */
export class Traveller implements Pose {
  x = 0;
  z = 0;
  fx = 0;
  fz = 1;
  gear: 1 | -1 = 1;
  /** Metres so far. */
  gone = 0;
  private way: Way | null = null;
  private k = 0;
  private left = 0;

  start(way: Way): void {
    ({ x: this.x, z: this.z, fx: this.fx, fz: this.fz } = way.from);
    this.way = way;
    this.k = this.gone = 0;
    this.left = way.pieces[0]?.long ?? 0;
    this.gear = way.pieces[0]?.gear ?? 1;
  }

  copy(o: Traveller): void {
    Object.assign(this, o);
  }

  get done(): boolean {
    return !this.way || this.k >= this.way.pieces.length;
  }

  /** Metres until it changes gear, or until its way ends. */
  get ahead(): number {
    const { way } = this;
    let d = this.left;
    if (way) for (let k = this.k + 1; k < way.pieces.length && way.pieces[k]!.gear === this.gear; k++) d += way.pieces[k]!.long;
    return this.done ? 0 : d;
  }

  /** Metres straight on from here, until it turns, changes gear or is there. */
  get straight(): number {
    const { way } = this;
    let d = 0;
    if (way) for (let { k } = this; way.pieces[k]?.curve === 0 && way.pieces[k]!.gear === this.gear; k++) d += k === this.k ? this.left : way.pieces[k]!.long;
    return d;
  }

  /** Drives some way. Stops where the gear changes, and returns the metres it has really driven. */
  step(by: number, body: Chassis): number {
    const { way } = this;
    if (!way) return 0;
    let done = 0;
    while (this.k < way.pieces.length) {
      const p = way.pieces[this.k]!;
      const d = Math.min(by - done, this.left);
      roll(this, body, d * p.gear, p.curve);
      this.left -= d;
      done += d;
      if (this.left > 1e-9) break;
      const next = way.pieces[++this.k];
      if (!next) break;
      this.left = next.long;
      if (next.gear === p.gear) continue;
      this.gear = next.gear;
      break;
    }
    this.gone += done;
    return done;
  }
}

/** The rear axle, and the direction of the nose as an angle that grows to the right. */
interface Axle {
  x: number;
  z: number;
  a: number;
}

const axleOf = (p: Pose, body: Chassis): Axle => ({ x: p.x - p.fx * body.rear, z: p.z - p.fz * body.rear, a: Math.atan2(p.fz, p.fx) });

const FULL = Math.PI * 2;
/** How far to turn, between nothing and once round. */
const turnBy = (a: number): number => {
  const t = ((a % FULL) + FULL) % FULL;
  return FULL - t < 1e-6 ? 0 : t;
};

/** The shortest way forward from one place to another: a curve, a straight piece and a curve. Null if it is a detour. */
function link(p: Axle, q: Axle, radius: number): Piece[] | null {
  let best: Piece[] | null = null;
  let least = Infinity;
  for (const s of [1, -1] as const) {
    const cx = p.x - Math.sin(p.a) * s * radius;
    const cz = p.z + Math.cos(p.a) * s * radius;
    for (const t of [1, -1] as const) {
      const dx = q.x - Math.sin(q.a) * t * radius - cx;
      const dz = q.z + Math.cos(q.a) * t * radius - cz;
      const over = (t - s) * radius;
      const sq = dx * dx + dz * dz - over * over;
      if (sq < 0) continue;
      const straight = Math.sqrt(sq);
      const a = straight < 1e-6 && over === 0 ? p.a : Math.atan2(dz, dx) - Math.atan2(over, straight);
      const first = turnBy((a - p.a) * s) * radius;
      const last = turnBy((q.a - a) * t) * radius;
      const long = first + straight + last;
      if (long >= least || first + last > radius * 3.6) continue;
      least = long;
      best = [{ curve: s / radius, long: first, gear: 1 }, { curve: 0, long: straight, gear: 1 }, { curve: t / radius, long: last, gear: 1 }];
    }
  }
  return best;
}

/** Where the rear axle is after `long` metres of a piece. */
function follow(p: Axle, { curve, gear }: Piece, long: number): Axle {
  const d = long * gear;
  if (curve === 0) return { x: p.x + Math.cos(p.a) * d, z: p.z + Math.sin(p.a) * d, a: p.a };
  const b = p.a + d * curve;
  return { x: p.x + (Math.sin(b) - Math.sin(p.a)) / curve, z: p.z + (Math.cos(p.a) - Math.cos(b)) / curve, a: b };
}

const after = (p: Axle, pieces: readonly Piece[]): Axle => pieces.reduce((q, k) => follow(q, k, k.long), p);

/** The same pieces driven the other way round. */
const back = (list: readonly Piece[]): Piece[] => [...list].reverse().map((p) => ({ ...p, gear: p.gear > 0 ? -1 : 1 }));

/** The way along the middle of the lanes to the place next to (x, z), without going to and fro. */
export function lanesTo(aisle: readonly number[], x: number, z: number): number[] {
  let best = Infinity;
  let at = 2;
  let end: [number, number] = [aisle[0]!, aisle[1]!];
  for (let k = 2; k < aisle.length; k += 2) {
    const [ax, az, bx, bz] = [aisle[k - 2]!, aisle[k - 1]!, aisle[k]!, aisle[k + 1]!];
    const l = Math.hypot(bx - ax, bz - az);
    if (l === 0) continue;
    const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
    const u = Math.max(0, Math.min(l, (x - ax) * ux + (z - az) * uz));
    const d = Math.hypot(x - ax - ux * u, z - az - uz * u);
    if (d >= best - 0.01) continue;
    best = d;
    at = k;
    end = [ax + ux * u, az + uz * u];
  }
  const out = [...aisle.slice(0, at), ...end];
  // Where it came back along the same lane, only the end counts.
  for (let k = 2; k + 3 < out.length;) {
    const [ax, az, bx, bz, cx, cz] = out.slice(k - 2, k + 4) as [number, number, number, number, number, number];
    const [ux, uz, vx, vz] = [bx - ax, bz - az, cx - bx, cz - bz];
    if (Math.hypot(ux, uz) > 0.01 && Math.abs(ux * vz - uz * vx) > 0.01 * Math.hypot(ux, uz) * Math.hypot(vx, vz)) k += 2;
    else {
      out.splice(k, 2);
      k = 2;
    }
  }
  return out;
}

/** The same places, the last one first. */
function reversed(p: readonly number[]): number[] {
  const out: number[] = [];
  for (let k = p.length - 2; k >= 0; k -= 2) out.push(p[k]!, p[k + 1]!);
  return out;
}

/** What drives there. */
export interface Vehicle {
  body: Chassis;
  wide: number;
  long: number;
}

/** Metres that the front corner swings out past the lane when it leaves a yard as tightly as it can. */
function swing({ body, wide, long }: Vehicle): number {
  const r = 1 / body.curve;
  return Math.hypot(r + wide / 2, body.rear + long / 2) - r;
}

/** How far onto the road, from the kerb, somebody may get at this way in. Whoever is long needs a part of the next lane for a moment. */
export function reach(d: Drive, car: Vehicle): number {
  const { line } = d;
  return Math.max(LANE + 0.9, line.half - laneAt(line, line.lanes - 1) + swing(car) + 0.15);
}

/** Is something else in this box? Things that stand there, wrecks, other vehicles, and holes in the ground. */
export type Blocked = (b: Box) => boolean;

/** The kerb at a way in: its middle, along the road and into the yard. */
export interface Gate {
  x: number;
  z: number;
  ux: number;
  uz: number;
  nx: number;
  nz: number;
  walk: number;
  half: number;
  /** Metres from the kerb to the middle of the lane next to it: with a cycle path in between it is further away. */
  lane: number;
}

export function gateOf(d: Drive): Gate {
  const [x, z] = spot(d, 0, 0);
  const [, , ux, uz] = along(d.line.pts, d.s);
  return { x, z, ux, uz, nx: -uz * d.side, nz: ux * d.side, walk: walkOf(d.line), half: d.wide / 2, lane: d.line.half - laneAt(d.line, d.line.lanes - 1) };
}

/** A part of a way that is free, and where it leads to or comes from. */
interface Part {
  pieces: Piece[];
  at: Axle;
}

/** What was found out about some pieces of a way, and what the search knew after that. */
interface Finding {
  free: boolean;
  looks: number;
  hindered: boolean;
}

/** Thrown out of a search that has looked at enough for now. */
const LATER = new Error('later');

/** Looks for ways in one yard for one vehicle. */
export class Pilot {
  private readonly probe = new Box();
  private readonly other = new Box();
  private readonly radius: number;
  /** Pieces looked at in the last search. */
  looks = 0;
  /** Something that the plan does not know was in the way in the last search. Another time it may be gone. */
  hindered = false;
  private gate!: Gate;
  private stand!: Stand;
  private leaving = false;
  /** Metres from the kerb onto the road that it may use. */
  private far = 0;
  /** A search over several steps: which one, what it has found so far, how much of that has been used in this step, and how many places it has looked at in it. */
  private search = '';
  private findings: Finding[] = [];
  private used = -1;
  private seen = 0;

  constructor(
    private readonly yard: Yard,
    private readonly car: Vehicle,
    private readonly blocked: Blocked,
  ) {
    this.radius = 1 / car.body.curve;
  }

  /** Where the middle of a vehicle is that leaves the lane for this way in, in metres along the road before it. */
  static before(body: Chassis): number {
    return 1 / body.curve + LEAD - body.rear;
  }

  /**
   * One step of a search. It always begins anew, and what it has found out before it takes from its notes, so it gets
   * a little further each time. Undefined means that it is not done yet. `name` is the same for the same search only.
   */
  step(name: string, search: () => Way | null): Way | null | undefined {
    if (this.search !== name) this.findings = [];
    this.search = name;
    this.used = this.seen = 0;
    try {
      const way = search();
      this.search = '';
      this.findings = [];
      return way;
    } catch (e) {
      if (e !== LATER) throw e;
      return undefined;
    } finally {
      this.used = -1;
    }
  }

  /** The same behind a way out: where its middle is when it is back in the lane. */
  static behind(body: Chassis): number {
    return 1 / body.curve + LEAD + body.rear;
  }

  /** Into a place, from where it is now in its lane. Into a space nose first, or tail first, or whatever there is room for. */
  enter(from: Pose, d: Drive, to: Stand, how: 'nose' | 'tail' | 'any' = 'any'): Way | null {
    const { radius } = this;
    const { body } = this.car;
    this.look(d, to, false);
    const start = axleOf(from, body);
    const goal = axleOf(to, body);
    const lanes = to.into ?? lanesTo(d.aisle, to.x, to.z);
    // From the road through the way in.
    const doors: Part[] = [];
    for (const g of this.gates(1)) {
      const p = link(start, g, radius);
      if (p && this.free(start, p)) doors.push({ pieces: p, at: g });
    }
    if (doors.length === 0) return null;
    const heads = this.shelf((off) => {
      const row = this.corners(lanes, off, 4);
      if (row.length === 0) return null;
      for (const door of doors) {
        const p = this.through(door.at, row);
        if (p) return { pieces: [...door.pieces, ...p], at: row[row.length - 1]! };
      }
      return null;
    });
    const n = lanes.length;
    const dir = Math.atan2(lanes[n - 1]! - lanes[n - 3]!, lanes[n - 2]! - lanes[n - 4]!);
    const finish = (head: Part, end: Part, tail: boolean, by = 0): Way | null => {
      const via = by > 0 ? this.further(head.at, lanes, by) : head.at;
      if (!via) return null;
      const straight: Piece[] = via === head.at ? [] : [{ curve: 0, long: Math.hypot(via.x - head.at.x, via.z - head.at.z), gear: 1 }];
      const p = link(via, end.at, radius);
      if (!p || !this.free(head.at, [...straight, ...p])) return null;
      return this.done(from, [...head.pieces, ...straight, ...p, ...end.pieces], tail);
    };
    if (to.kind === 'pump') {
      for (const e of STRAIGHT) {
        const out: Piece[] = [{ curve: 0, long: e, gear: -1 }];
        const end: Part = { pieces: back(out), at: after(goal, out) };
        for (const off of BESIDE) {
          const head = heads(off);
          if (!head) continue;
          for (const by of [0, ...PAST]) {
            const way = finish(head, end, false, by);
            if (way) return way;
          }
        }
        for (const door of doors) {
          const way = finish(door, end, false);
          if (way) return way;
        }
      }
      return null;
    }
    // Nose first if there is room for that, else past the space and in reverse into it.
    const turned: Axle = { x: to.x + to.fx * body.rear, z: to.z + to.fz * body.rear, a: goal.a + Math.PI };
    for (const [p, gear] of [[goal, -1], [turned, 1]] as const) {
      if (how === (gear < 0 ? 'tail' : 'nose')) continue;
      this.looks = 0;
      for (const out of this.moves(gear)) {
        const at = after(p, out);
        // It has to come along the lane, not back from its end.
        if (Math.cos(at.a - dir) < -0.1 || !this.free(p, out)) continue;
        const end: Part = { pieces: back(out), at };
        const own = -Math.sin(dir) * (at.x - lanes[n - 2]!) + Math.cos(dir) * (at.z - lanes[n - 1]!);
        for (const off of [own, ...BESIDE]) {
          const head = Math.abs(off) < 2.6 ? heads(off) : null;
          const way = head && finish(head, end, gear > 0);
          if (way) return way;
        }
        for (const door of doors) {
          const way = finish(door, end, gear > 0);
          if (way) return way;
        }
      }
    }
    return null;
  }

  /** From a place back into the lane at the way out. */
  leave(from: Pose, d: Drive, at: Stand): Way | null {
    const { radius } = this;
    const { body } = this.car;
    this.look(d, at, true);
    const start = axleOf(from, body);
    const lanes = at.out ?? reversed(lanesTo(d.aisle, at.x, at.z));
    const [x, z, fx, fz] = along(d.line.pts, d.s);
    const lane = d.side * laneAt(d.line, d.line.lanes - 1);
    // Through the way out and into the lane.
    const doors: Part[] = [];
    for (const g of this.gates(-1)) {
      for (const s of [radius + LEAD, radius + LEAD + 2]) {
        const p = link(g, { x: x - fz * lane + fx * s * d.side, z: z + fx * lane + fz * s * d.side, a: Math.atan2(fz * d.side, fx * d.side) }, radius);
        if (!p || !this.free(g, p)) continue;
        doors.push({ pieces: p, at: g });
        break;
      }
    }
    if (doors.length === 0) return null;
    const tails = this.shelf((off) => {
      const row = this.corners(lanes, off, 4);
      // The end of the first lane, where the curve into the next one begins.
      const [ax, az, bx, bz] = lanes as [number, number, number, number];
      const a = Math.atan2(bz - az, bx - ax);
      const by = lanes.length > 4 ? this.bend(lanes, 4) : radius;
      const first: Axle = { x: bx - Math.cos(a) * by - Math.sin(a) * off, z: bz - Math.sin(a) * by + Math.cos(a) * off, a };
      for (const door of doors) {
        const p = this.through(first, [...row, door.at]);
        if (p) return { pieces: [...p, ...door.pieces], at: first };
      }
      return null;
    });
    const finish = (begin: Piece[], p: Axle, tail: Part): Way | null => {
      const l = link(p, tail.at, radius);
      return l && this.free(p, l) ? this.done(from, [...begin, ...l, ...tail.pieces], false) : null;
    };
    const dir = Math.atan2(lanes[3]! - lanes[1]!, lanes[2]! - lanes[0]!);
    // Pointing into the space, it has to back out first.
    const nose = at.kind !== 'pump' && from.fx * at.fx + from.fz * at.fz > 0;
    // Straight on until one curve ends right in the middle of the lane, or else other distances.
    const slant = Math.sin(start.a - dir);
    const off = -Math.sin(dir) * (start.x - lanes[0]!) + Math.cos(dir) * (start.z - lanes[1]!);
    const exact = Math.abs(slant) > 0.95 ? -off / slant - radius : 0;
    const moves = nose ? this.moves(-1) : [...(exact > 0 ? [exact] : []), ...STRAIGHT].map((e): Piece[] => [{ curve: 0, long: e, gear: 1 }]);
    for (const begin of moves) {
      const p = after(start, begin);
      if ((nose && Math.cos(p.a - dir) < -0.1) || !this.free(start, begin, true)) continue;
      const own = -Math.sin(dir) * (p.x - lanes[0]!) + Math.cos(dir) * (p.z - lanes[1]!);
      for (const off of [own, ...BESIDE]) {
        const tail = Math.abs(off) < 2.6 ? tails(off) : null;
        const way = tail && finish(begin, p, tail);
        if (way) return way;
      }
      for (const door of doors) {
        const way = finish(begin, p, door);
        if (way) return way;
      }
    }
    return null;
  }

  /** Is there still room on all of a way that was found before? */
  open(way: Way, d: Drive, at: Stand, leaving: boolean): boolean {
    this.look(d, at, leaving);
    return this.free(axleOf(way.from, this.car.body), way.pieces, leaving);
  }

  /** Out of a space: straight, and then round to either side. The simple ones first. */
  private moves(gear: 1 | -1): Piece[][] {
    const out: Piece[][] = [];
    for (const u of ROUND) {
      if (u === 0) {
        for (const long of STRAIGHT) out.push([{ curve: 0, long, gear }]);
        continue;
      }
      for (const wide of WIDER) {
        const r = this.radius * wide;
        for (const long of STRAIGHT) for (const s of [1, -1]) out.push([{ curve: 0, long, gear }, { curve: s / r, long: (r * u * Math.PI) / 2, gear }]);
      }
    }
    return out;
  }

  /** Remembers what `make` found for each distance to the side of the lane. */
  private shelf(make: (off: number) => Part | null): (off: number) => Part | null {
    const known = new Map<number, Part | null>();
    return (off) => {
      const key = Math.round(off * 1000);
      let p = known.get(key);
      if (p === undefined) known.set(key, (p = make(off)));
      return p;
    };
  }

  /** Places at the edge of the yard to drive through: into it (1) or out of it (-1). */
  private gates(way: 1 | -1): Axle[] {
    const g = this.gate;
    const a = Math.atan2(g.nz * way, g.nx * way);
    return GATES.map(([side, deep, askew]) => {
      // On the way out the rear axle is still further inside.
      const v = g.walk + (way > 0 ? deep : 2.2 + deep);
      return { x: g.x + g.ux * side + g.nx * v, z: g.z + g.uz * side + g.nz * v, a: a + askew };
    });
  }

  /** Metres from the corner before place `k` of the lanes to where the curve around it begins and ends. At a sharp corner there has to be a little more, at a square one the row behind it has no room for that. */
  private bend(lanes: readonly number[], k: number): number {
    const [ax, az, bx, bz] = [lanes[k - 2]! - lanes[k - 4]!, lanes[k - 1]! - lanes[k - 3]!, lanes[k]! - lanes[k - 2]!, lanes[k + 1]! - lanes[k - 1]!];
    const turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
    const by = Math.tan(Math.min(turn, 2) / 2);
    return by > 1.001 ? this.radius * by + SLACK : this.radius;
  }

  /** Where the curve around each corner of the lanes ends, so many metres to the right of the middle. */
  private corners(lanes: readonly number[], off: number, from: number): Axle[] {
    const list: Axle[] = [];
    for (let k = from; k < lanes.length; k += 2) {
      const [ax, az, bx, bz] = [lanes[k - 2]!, lanes[k - 1]!, lanes[k]!, lanes[k + 1]!];
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 0.1) continue;
      const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
      const by = this.bend(lanes, k);
      list.push({ x: ax + ux * by - uz * off, z: az + uz * by + ux * off, a: Math.atan2(uz, ux) });
    }
    return list;
  }

  /** On along the last lane until `by` metres before its end. Null if it is there already. */
  private further(p: Axle, lanes: readonly number[], by: number): Axle | null {
    const n = lanes.length;
    const d = Math.cos(p.a) * (lanes[n - 2]! - p.x) + Math.sin(p.a) * (lanes[n - 1]! - p.z) - by;
    return d > 0.3 ? { x: p.x + Math.cos(p.a) * d, z: p.z + Math.sin(p.a) * d, a: p.a } : null;
  }

  /** Through all of these places one after the other. */
  private through(from: Axle, places: readonly Axle[]): Piece[] | null {
    const out: Piece[] = [];
    let p = from;
    for (const q of places) {
      const l = link(p, q, this.radius);
      if (!l || !this.free(p, l)) return null;
      out.push(...l);
      p = q;
    }
    return out;
  }

  private look(d: Drive, at: Stand, leaving: boolean): void {
    this.gate = gateOf(d);
    this.stand = at;
    this.leaving = leaving;
    this.far = reach(d, this.car);
    this.looks = 0;
    this.hindered = false;
  }

  /** Puts the parts together. */
  private done(from: Pose, pieces: readonly Piece[], tail: boolean): Way {
    const way = new Way({ x: from.x, z: from.z, fx: from.fx, fz: from.fz }, pieces.filter((p) => p.long > 1e-6));
    way.tail = tail;
    if (!this.leaving) return way;
    const { gate: g } = this;
    const t = new Traveller();
    t.start(way);
    const half = this.car.long / 2;
    while (!t.done) {
      t.step(0.2, this.car.body);
      if (t.gear < 0 || (t.x + t.fx * half - g.x) * g.nx + (t.z + t.fz * half - g.z) * g.nz > g.walk + 0.3) continue;
      way.brink = Math.max(0, t.gone - 0.2);
      break;
    }
    return way;
  }

  /** Is there room on every bit of these pieces? Whoever `starts` inside something is on the way out of it. */
  private free(from: Axle, pieces: readonly Piece[], starts = false): boolean {
    if (this.used < 0) return this.clear(from, pieces, starts);
    const known = this.findings[this.used++];
    if (known) {
      this.looks = known.looks;
      this.hindered = known.hindered;
      return known.free;
    }
    if (this.seen >= AT_ONCE) throw LATER;
    const free = this.clear(from, pieces, starts);
    this.findings.push({ free, looks: this.looks, hindered: this.hindered });
    return free;
  }

  /** Where a corner passes a corner, it gets almost as deep into it as it drives. So whatever seems to be free is looked at once more in between. */
  private clear(from: Axle, pieces: readonly Piece[], starts: boolean): boolean {
    return this.along(from, pieces, starts, 0) && this.along(from, pieces, starts, 0.5);
  }

  /** Looks at a way at every `LOOK` metres, or in the middle between these places (`by` = 0.5). */
  private along(from: Axle, pieces: readonly Piece[], starts: boolean, by: 0 | 0.5): boolean {
    const { probe: b, car } = this;
    const { rear } = car.body;
    b.hw = car.wide / 2 + ROOM;
    b.hd = car.long / 2 + ROOM;
    let p = from;
    let within = starts;
    for (const piece of pieces) {
      if (piece.long < 1e-6) continue;
      if (by === 0 && ++this.looks > MOST) return false;
      const n = Math.ceil(piece.long / LOOK);
      for (let i = by; i <= n; i++) {
        // Where it ends there is most often something. Only on the way out of something the order matters.
        const k = starts ? i : n - i;
        const q = follow(p, piece, (piece.long * k) / n);
        b.fx = Math.cos(q.a);
        b.fz = Math.sin(q.a);
        b.x = q.x + b.fx * rear;
        b.z = q.z + b.fz * rear;
        this.seen++;
        if (this.outside(b)) return false;
        const taken = this.taken(b);
        const hinders = !taken && this.blocked(b);
        if (!taken && !hinders) within = false;
        else if (!within) {
          this.hindered ||= hinders;
          return false;
        }
      }
      p = follow(p, piece, piece.long);
    }
    return true;
  }

  /** Is it in another space, or at one of the posts? */
  private taken(b: Box): boolean {
    const { other: o, yard } = this;
    const round = Math.hypot(b.hw, b.hd);
    for (const s of yard.stands) {
      [o.hw, o.hd] = KINDS[s.kind].parked;
      // At the pumps whoever stands behind somebody else waits until they are gone.
      if (s === this.stand || (this.leaving && s.kind === 'pump')) continue;
      const dx = s.x - b.x;
      const dz = s.z - b.z;
      if (dx * dx + dz * dz > (round + o.hw + o.hd) ** 2) continue;
      o.x = s.x;
      o.z = s.z;
      o.fx = s.fx;
      o.fz = s.fz;
      if (depth(b, o) > 0) return true;
    }
    o.fx = yard.ux;
    o.fz = yard.uz;
    o.hw = o.hd = 0.2;
    for (let k = 0; k < yard.posts.length; k += 2) {
      o.x = yard.posts[k]!;
      o.z = yard.posts[k + 1]!;
      if (depth(b, o) > 0) return true;
    }
    return false;
  }

  /** Does a corner of it leave the ground that vehicles may use: the yard, the way in, and the road? */
  private outside(b: Box): boolean {
    const { yard, gate: g } = this;
    for (let k = 0; k < 4; k++) {
      const f = k & 1 ? b.hd : -b.hd;
      const s = k & 2 ? b.hw : -b.hw;
      const x = b.x + b.fx * f - b.fz * s;
      const z = b.z + b.fz * f + b.fx * s;
      const v = (x - g.x) * g.nx + (z - g.z) * g.nz;
      // On the asphalt of the road, but not far into the lane of those who come the other way.
      if (v <= 0.12) {
        if (v < -this.far) return true;
        continue;
      }
      const dx = x - yard.x;
      const dz = z - yard.z;
      if (Math.abs(dx * yard.ux + dz * yard.uz) <= yard.hw && Math.abs(-dx * yard.uz + dz * yard.ux) <= yard.hd) continue;
      // Across the pavement, between the lowered kerbs.
      const u = Math.abs((x - g.x) * g.ux + (z - g.z) * g.uz);
      if (v > Math.max(g.walk + 0.9, VERGE) || u > g.half + FLARE * Math.max(0, 1 - v / Math.max(0.1, g.walk)) + 0.35) return true;
    }
    return false;
  }
}
