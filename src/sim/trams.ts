/**
 * Trams on the streets that have tracks for them. Each track has one direction, and trams keep right. The path of a
 * tram is a row of pieces: along a street, through a junction, along the next street. Every vehicle hangs on two
 * points of that path, so the whole tram bends with the rails.
 *
 * In front of a junction a tram waits for its light like everybody else. With a green one it has the right of way: it
 * lays claim to the ground it is going to cover (`ways`), nobody else drives in there any more, and it goes as soon as
 * those who were in there are gone. It gives back every part of it as soon as its last vehicle has passed. It never lays
 * claim to anything while it waits for a light, nor when there is no room for all of it behind the junction, so it never
 * stands in one.
 *
 * Where the tracks end both become one. Only one tram at a time is there, and the driver walks to the other cab.
 *
 * All power comes from the wire. Where a piece of it has come down, trams take another way if there is one. If not
 * they stop before it and let everybody out. One that was right below it rolls on until it is out of the junction.
 * Only in a lane that they share with cars they go on slowly without it (`battery`), or nobody could pass.
 */
import { clamp } from '../core/math';
import { hash01, type Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Box, cover, depth } from './boxes';
import type { Cycles } from './cycles';
import type { Halt } from './halts';
import { ROOM, type People } from './people';
import type { Item } from './plan/fill';
import type { Line, Node } from './plan/net';
import { mixed } from './plan/profile';
import { radius } from './plan/rails';
import { routed } from './plan/routes';
import { dist, lengthOf, type Pts } from './plan/shape';
import { glide, type Arm } from './plan/streets';
import { bend, crossover, easing, railed, SPARE, terminus, trackAt, tramArms, type Terminus } from './plan/tracks';
import { overhead, spans } from './plan/tramway';
import { signalPhase } from './signals';
import type { Guest, Traffic, TrafficEnv } from './traffic';
import { seat, type Trains } from './trains';
import { State, type Obj, type World } from './world';

/** Braking as passengers like it, and as hard as it goes, in m/s2. */
const SOFT = 2.2;
const HARD = 6;
/** How fast it leans into a curve, in m/s2, and how fast it changes from one track to the other, in m/s. */
const SIDEWAYS = 1.3;
const SWITCH = 5;
/** Metres past the beginning of a curve where a tram waits for its light, beside the cars. */
const LINE = 2;
/** Metres of path that are always known ahead. */
const KNOWN = 80;
/** Metres between two trams on the same road, and between a tram and whatever else is in its way. */
const APART = 3;
const BUMPER = 1.2;
/** Metres that a tram has to come closer again to count as one that is on its way here. */
const NEARER = 5;
/** Metres between two looks along the way ahead, and the most of them. */
const LOOK = 1;
const LOOKS = 44;
/** What a tram needs beside it, more than its width: straight on, and in a curve, where its corners swing out. */
const BESIDE = 0.1;
const SWUNG = 0.3;
/** Seconds that a train has to be away when a tram goes over its rails. */
const BARRIER = 8;
/** Metres from a junction at which a siren is let through first. */
const HEARD = 32;
/** Metres in front of it in which whoever stands there has to go before it can. Room for a short queue: its first one has to go first. */
const NOSE = 12;
/** Seconds in front of something small, and in front of a car, until it is pushed off the track. */
const PATIENCE = 8;
const JAMMED = 18;
/** The same in a lane that it shares, where most of them only wait for a light or for others. */
const QUEUED = 100;
/** How fast cars brake behind it when they follow it, in m/s2. */
const FOLLOWED = 7;
/** Seconds behind somebody on foot until it starts to inch forward. */
const CROWD = 6;
/** Metres per second where only people are: not faster than they walk. */
export const STROLL = 1.8;
/** And between the planters of a promenade, where people only cross. */
const STRIDE = 5;
const among = (l: Line): number => (l.profile === 'promenade' ? STRIDE : STROLL);
/** Seconds at a stop, at least and at most, and seconds in which the driver walks to the other cab. */
const CALL = 4;
const LONGEST_CALL = 15;
/** The most of them where others stand in the lane behind it. */
const BRIEF_CALL = 8;
const WALK = 4;
/** Seconds without power until the doors are opened by hand, and between two who get out. */
const STRANDED = 4;
const NEXT = 0.8;
/** Rolling without power, in m/s2, and how fast it leaves a junction then. */
const ROLL = 1.4;
const COAST = 2.5;
/** How fast it goes on its battery, below a dead wire in a lane that it shares. There it would stand in the way of everybody. */
const LIMP = 4.5;
/** Metres between two trams that come into the city, and the most of them. */
const SPACING = 110;
const MOST = 6;
/** Seconds in front of a junction after which a tram goes before one that has come later. */
const TURN = 20;
/** Seconds that it waits for room between the cars on the next street, until nobody else drives in there first. All who follow it wait as well. */
const PLEA = 3;
/** Seconds that a tram lets a car go first which has stood in front of the junction for so long. */
const LEND = 6;
const OWED = 30;

/** A sort of tram: its vehicles from the front to the back. The last of several faces backwards. */
interface Make {
  readonly cars: readonly ArchKey[];
  /** Metres from the middle of one vehicle to the next. */
  readonly pitch: number;
  readonly cruise: number;
  readonly pull: number;
  readonly calls: boolean;
  readonly tints: readonly number[];
}
export const TRAM_MAKES = {
  modern: { cars: ['tramcab', 'tramcar', 'tramcab'], pitch: 6.6, cruise: 11, pull: 1.5, calls: true, tints: [0xe4574c, 0x2f8f9d, 0xf0b23a] },
  old: { cars: ['oldtram'], pitch: 0, cruise: 8, pull: 1.1, calls: true, tints: [0x3f6b4f, 0xb0553f, 0xe0b04a] },
  /** The only one in a real city, where it runs on the line of the map. */
  straits: { cars: ['straittramcab', 'straittramlink', 'straittrammid', 'straittramlink', 'straittramcab'], pitch: 3.9, cruise: 11, pull: 1.5, calls: true, tints: [0xc4362e] },
  works: { cars: ['worktram'], pitch: 0, cruise: 6, pull: 1, calls: false, tints: [0xf0b23a] },
} as const satisfies Record<string, Make>;
export type TramKey = keyof typeof TRAM_MAKES;
/** How often each of them comes. */
const MIX: readonly (readonly [TramKey, number])[] = [['modern', 0.66], ['old', 0.26], ['works', 0.08]];

/** Doors on the right, in metres in front of the middle of the vehicle. */
const DOORS: Partial<Record<ArchKey, readonly number[]>> = { tramcab: [0.6], tramcar: [1.6, -1.6], straittramcab: [0.4], straittrammid: [1.4, -1.4], oldtram: [3.95, -3.95] };

/** Along a street, or through the junction at the end of it. */
interface Piece {
  readonly line: Line;
  readonly dir: number;
  /** Metres of path. */
  readonly from: number;
  readonly length: number;
  /** On a street: metres from the node behind to where this piece begins, and the ends of the tracks behind and ahead. */
  readonly lead: number;
  readonly back: Terminus | null;
  readonly ends: Terminus | null;
  /** In a junction: which one, and the way through it. */
  readonly node: Node | null;
  readonly pts: Pts;
  /** The ground that a tram covers there, where it is on this piece, and the same places as the traffic wants them. */
  readonly ways: readonly Box[];
  readonly marks: readonly number[];
  readonly spots: Float64Array;
  /** How fast one can go there. */
  readonly top: number;
  /** Where the wire is down: from and to, in metres from the beginning of the piece. */
  cuts: number[];
  /** Does it go on there without the wire? */
  readonly battery: boolean;
  /** Others keep out of the junction for it, and it can no longer stop in front of it. */
  claimed: boolean;
  bound: boolean;
  /** Has the tram been at the stop here? */
  served: boolean;
}

/** One vehicle, as the traffic sees it. */
export class Coach implements Guest {
  vx = 0;
  vz = 0;
  readonly box = new Box();

  constructor(
    readonly tram: Tram,
    readonly obj: Obj,
    /** 1 when its front points ahead, else -1. */
    public face: number,
  ) {}
}

export class Tram {
  active = false;
  make: Make = TRAM_MAKES.modern;
  serial = 0;
  /** Where its front is on the path. */
  at = 0;
  v = 0;
  path: Piece[] = [];
  coaches: Coach[] = [];
  /** Metres from the front to the back. */
  len = 0;
  halt: Halt | null = null;
  /** Seconds since the doors opened, or -1. */
  dwell = -1;
  /** Passengers who still want to get off, and the time until the next one does. */
  off = 0;
  exit = 0;
  /** The end of a line that it has for itself, or -1. */
  zone = -1;
  /** Seconds at the buffers, in front of something, behind somebody on foot, and without power. */
  resting = 0;
  blocked = 0;
  held = 0;
  /** Stands right now with something directly in front of it. */
  stopped = false;
  stranded = 0;
  /** Seconds in front of a junction with something on the track behind it, and seconds in front of it all in all. */
  barred = 0;
  waited = 0;
  /** Seconds that it has let cars go first at this junction. */
  lent = 0;
  /** Has lost a part of itself: rolls to a stop and stays there. */
  broken = false;
  /** Knows the wires as they were at this version. */
  wired = -1;

  get tail(): number {
    return this.at - this.len;
  }
}

const NONE: readonly Box[] = [];
/** Seconds before a tram comes past in which nobody pulls out in front of it. */
const WARNING = 4;

export class Trams {
  readonly list: Tram[] = [];
  people: People | null = null;
  traffic: Traffic | null = null;
  cycles: Cycles | null = null;
  trains: Trains | null = null;
  /** Share of the trams that run. */
  density = 1;
  /** Hands an object over to gravity. */
  shove: (o: Obj, vx: number, vz: number) => void = (o) => this.world.abandon(o);
  private sent = 0;
  private timer = 1;
  /** Boxes close to the tram that looks, and its way ahead. */
  private readonly near: Box[] = [];
  private readonly spots: Box[] = Array.from({ length: LOOKS }, () => new Box());
  private known = 0;
  private who: Tram | null = null;
  private readonly own = (g: Guest | null): boolean => g instanceof Coach && g.tram === this.who;
  private readonly a = new Box();
  private readonly b = new Box();
  private readonly claims: Box[] = [];
  /** What `room` has found on the track, and the direction from there to the kerb. */
  private litter: Obj | null = null;
  private kerb: readonly [number, number] = [0, 0];

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
  ) {
    for (let k = 0; k < MOST; k++) this.list.push(new Tram());
  }

  get count(): number {
    let n = 0;
    for (const t of this.list) if (t.active) n++;
    return n;
  }

  // What the others ask

  /**
   * The ground in a junction that trams are going to cover. Everybody else keeps out of it, except for those who are in
   * front of the tram in the lane that they share, `s` metres along it: it cannot go before they have gone.
   * In a real city a line may lie on the track of another street. So there it is the same for `own`, whichever street it is on.
   */
  ways(node: Node, line: Line | null = null, dir = 1, s = 0, own: Box | null = null): readonly Box[] {
    const out = this.claims;
    out.length = 0;
    for (const t of this.list) {
      if (!t.active || (own && this.faces(t, own))) continue;
      if (line && mixed(line) && t.path.some((p) => !p.node && p.line === line && p.dir === dir && t.at < p.from + p.length + LINE && p.lead + t.at - p.from < s)) continue;
      for (const p of t.path) {
        if (p.node !== node || !(p.claimed || p.bound)) continue;
        for (let k = 0; k < p.ways.length; k++) if (p.from + p.marks[k]! + 1 > t.tail) out.push(p.ways[k]!);
      }
    }
    return out.length > 0 ? out : NONE;
  }

  /** Does it stand because something is in its way, with this in front of it as well? Then it cannot go first. */
  private faces(t: Tram, b: Box): boolean {
    if (!t.stopped || t.v > 0.1) return false;
    const { box } = t.coaches[0]!;
    const dx = b.x - box.x;
    const dz = b.z - box.z;
    const on = dx * box.fx + dz * box.fz;
    // Half of what it covers from side to side, however it is turned.
    const wide = Math.abs(b.fx * box.fz - b.fz * box.fx) * b.hd + Math.abs(b.fx * box.fx + b.fz * box.fz) * b.hw;
    return on > 0 && on < box.hd + b.hd + NOSE && Math.abs(dx * box.fz - dz * box.fx) < box.hw + wide + BESIDE;
  }

  /**
   * People cross the road to get on and off, so everybody else on that side waits behind the tram: metres left for somebody
   * whose front is at `front`. Whoever is in the same lane follows it all the way (`same`), and may come closer while it drives.
   */
  behind(line: Line, dir: number, front: number, same = false): number {
    let gap = Infinity;
    for (const t of this.list) {
      // Beside a platform of their own nobody has to cross the lane.
      if (!t.active || (!same && (t.dwell < 0 || t.halt?.bay?.deck))) continue;
      const p = t.path.find((q) => !q.node && q.line === line && q.dir === dir && q.from <= t.at && q.from + q.length >= (same ? t.tail : t.at - 1));
      if (!p) continue;
      const left = p.lead + t.tail - p.from - 1 - front;
      if (left > -0.5) gap = Math.min(gap, Math.max(0, left) + (same ? (t.v * t.v) / (2 * FOLLOWED) : 0));
    }
    return gap;
  }

  /** Metres from the beginning of a street that cars share with trams to the back of the last tram on it. */
  rear(line: Line, dir: number): number {
    let rear = Infinity;
    for (const t of this.list) {
      if (!t.active) continue;
      const p = t.path.find((q) => !q.node && q.line === line && q.dir === dir && q.from <= t.at && q.from + q.length >= t.tail);
      if (p) rear = Math.min(rear, Math.max(0, p.lead + t.tail - p.from));
    }
    return rear;
  }

  /**
   * Has a tram waited at this junction for room on this street, which others keep filling up? Not for ever, or two such
   * streets could wait for each other. Whoever asks is `s` metres along `from`: in front of that tram they have to go first.
   */
  owed(node: Node, next: Line, dir: number, from: Line, s: number): boolean {
    return this.list.some((t) => {
      // In a real city it asks again after a while: there the next street may fill up at every light.
      const asked = this.world.plan.tram === '' ? t.waited : t.waited % (TURN * 5);
      if (!t.active || asked < PLEA || asked > TURN * 4) return false;
      const k = t.path.findIndex((p) => p.node !== null && !p.bound);
      const on = t.path[k - 1];
      if (on?.line === from && on.lead + t.at - on.from < s) return false;
      const to = t.path[k + 1];
      return t.path[k]?.node === node && to?.line === next && to.dir === dir && this.packed(t, to);
    });
  }

  /** Is there no room for all of it behind those who are in its lane on this street? */
  private packed(t: Tram, { line, dir, lead }: Piece): boolean {
    if (!mixed(line)) return false;
    const room = lead + t.len + APART;
    return Math.min(this.traffic?.rear(line, dir) ?? Infinity, this.cycles?.rear(line, dir) ?? Infinity) < room;
  }

  /** Is a tram driving past this piece of a road, or will it be in a moment? Metres in its direction. One that stands lets others go. */
  passes(line: Line, dir: number, from: number, to: number): boolean {
    return this.list.some((t) => t.active && t.v > 0.3 && t.path.some((p) => {
      if (p.node || p.line !== line || p.dir !== dir) return false;
      const by = p.lead - p.from;
      return t.tail + by < to && t.at + by + 2 + t.v * WARNING > from;
    }));
  }

  /** Is a tram on its way to this place, and not far away? */
  readonly rushing = (x: number, z: number): boolean => {
    for (const t of this.list) {
      const o = t.coaches[0]?.box;
      if (!t.active || !o || t.v < 2) continue;
      const dx = x - o.x;
      const dz = z - o.z;
      if (Math.abs(dx) + Math.abs(dz) < 26 && dx * o.fx + dz * o.fz > 0) return true;
    }
    return false;
  };

  // The path

  private street(line: Line, dir: number, from: number): Piece {
    // Whether the tracks go on behind it is only certain once the streets around both ends are there.
    this.world.cutter.junction(line.a);
    this.world.cutter.junction(line.b);
    const back = terminus(line, dir > 0);
    const ends = terminus(line, dir < 0);
    const lead = back ? back.buffers : easing(line, dir > 0);
    const to = line.length - (ends ? ends.buffers + SPARE : easing(line, dir < 0));
    const top = line.foot ? among(line) : Math.max(4, Math.sqrt(SIDEWAYS * 1.6 * radius(line)));
    return { line, dir, from, length: Math.max(0.1, to - lead), lead, back, ends, node: null, pts: [], ways: NONE, marks: [], spots: new Float64Array(0), top, cuts: [], battery: mixed(line), claimed: false, bound: false, served: false };
  }

  private crossing(node: Node, a: Arm, b: Arm, from: number, wide: number): Piece {
    const pts = bend(a, b);
    const length = lengthOf(pts);
    const ways: Box[] = [];
    const marks: number[] = [];
    const n = Math.max(2, Math.ceil(length / 1.6));
    const spots = new Float64Array((n + 1) * 2);
    for (let k = 0; k <= n; k++) {
      const box = new Box();
      const s = (length * k) / n;
      follow(pts, s, box);
      box.hw = wide / 2 + SWUNG;
      box.hd = length / n / 2 + 0.3;
      ways.push(box);
      marks.push(s);
      spots[k * 2] = box.x;
      spots[k * 2 + 1] = box.z;
    }
    // From one direction to the other, as on a part of a circle.
    const turn = Math.acos(clamp(-(a.dx * b.dx + a.dz * b.dz), -1, 1));
    const top = a.line.foot && b.line.foot ? Math.min(among(a.line), among(b.line)) : turn < 0.12 ? 9 : clamp(Math.sqrt((SIDEWAYS * length) / turn), 3, 9);
    return { line: a.line, dir: a.start ? -1 : 1, from, length, lead: 0, back: null, ends: null, node, pts, ways, marks, spots, top, cuts: [], battery: mixed(a.line) || mixed(b.line), claimed: false, bound: false, served: false };
  }

  /** Makes the path long enough, and forgets what lies behind the tram. */
  private extend(t: Tram): void {
    const { wires } = this.world;
    if (t.wired !== wires.version) {
      t.wired = wires.version;
      // What it has not promised to take yet may be another way now.
      let keep = 0;
      t.path.forEach((p, k) => {
        if (p.from <= t.at || p.bound || p.claimed) keep = k;
      });
      if (t.path[keep]?.node) keep++;
      t.path.length = Math.min(t.path.length, keep + 1);
      for (const p of t.path) this.inspect(p);
    }
    for (let last = t.path.at(-1)!; !last.ends && last.from + last.length < t.at + KNOWN; last = t.path.at(-1)!) {
      const node = last.dir > 0 ? last.line.b : last.line.a;
      const arms = tramArms(this.world.cutter.junction(node));
      const from = arms.find((a) => a.line === last.line && a.start === last.dir < 0);
      if (!from) break;
      let best: [Piece, Piece] | null = null;
      let score = -1;
      for (const to of arms) {
        if (to === from) continue;
        const p = this.crossing(node, from, to, last.from + last.length, ARCH[t.make.cars[0]!].w);
        const q = this.street(to.line, to.start ? 1 : -1, p.from + p.length);
        this.inspect(p);
        this.inspect(q);
        const dark = p.cuts.length > 0 || (q.cuts[0] ?? Infinity) < t.len + APART;
        const v = hash01(t.serial, node.id % 16384, to.line.id % 16384, 733) + (dark ? 0 : 1);
        if (v <= score) continue;
        score = v;
        best = [p, q];
      }
      if (!best) break;
      t.path.push(...best);
    }
    while (t.path.length > 1 && t.path[1]!.from < t.tail - 1) t.path.shift();
  }

  /** Looks where the wire above a piece is down. */
  private inspect(p: Piece): void {
    p.cuts = [];
    const { wires } = this.world;
    const add = (from: number, to: number, it: Item): void => {
      if (to > 0 && from < p.length && !wires.live(it)) p.cuts.push(from, to);
    };
    if (p.node) {
      const all = overhead(p.pts);
      all.forEach((it, k) => add((p.length * k) / all.length, (p.length * (k + 1)) / all.length, it));
      return;
    }
    const all = spans(p.line, p.dir, this.world.cutter.poles(p.line));
    for (let k = 0; k < all.length; k++) {
      const { from, to, it } = all[p.dir > 0 ? k : all.length - 1 - k]!;
      if (p.dir > 0) add(from - p.lead, to - p.lead, it);
      else add(p.line.length - to - p.lead, p.line.length - from - p.lead, it);
    }
  }

  /** The piece of the path where the wire is down at this place, or null. */
  private dark(t: Tram, d: number): Piece | null {
    for (const p of t.path) {
      const s = d - p.from;
      if (s < 0 || s > p.length) continue;
      for (let k = 0; k < p.cuts.length; k += 2) if (s >= p.cuts[k]! && s <= p.cuts[k + 1]!) return p;
    }
    return null;
  }

  /** Metres from the front to where it has no power. */
  private cut(t: Tram): number {
    for (const p of t.path) if (!p.battery) for (let k = 0; k < p.cuts.length; k += 2) if (p.from + p.cuts[k + 1]! > t.at) return p.from + p.cuts[k]! - t.at;
    return Infinity;
  }

  /** The place and the direction at a distance on the path. */
  private point(t: Tram, d: number, out: Box): void {
    let p = t.path[0]!;
    for (const q of t.path) {
      if (q.from > d) break;
      p = q;
    }
    if (p.node) return follow(p.pts, d - p.from, out);
    const s = clamp(p.lead + d - p.from, 0, p.line.length);
    glide(p.line, p.dir, s, p.back ? crossover(p.line, p.back, s) : trackAt(p.line), out);
  }

  /** Where it is going to drive, as far as it knows. */
  *way(t: Tram): Generator<[number, number]> {
    const end = t.path.at(-1)!;
    for (let d = t.at; d < end.from + end.length; d += 3) {
      this.point(t, d, this.b);
      yield [this.b.x, this.b.z];
    }
  }

  // Coming and going

  /** Puts a tram on a line, with its front `s` metres from the node behind it. */
  launch(line: Line, dir: number, s: number, key: TramKey = 'modern'): Tram | null {
    const t = this.list.find((k) => !k.active);
    if (!t || !railed(line)) return null;
    this.reset(t, TRAM_MAKES[key]);
    const { cars, tints, calls } = t.make;
    const p = this.street(line, dir, 0);
    t.path = [p];
    t.at = s - p.lead;
    // The modern ones have the colour of the city.
    const tint = tints[key === 'modern' ? Math.floor(hash01(this.world.seed, 734) * tints.length) : t.serial % tints.length]!;
    cars.forEach((k, n) => {
      const o = this.world.spawn(ARCH[k], 0, 0, 0, 1, 1, 1, tint, State.Driven);
      o.riders = calls ? 3 + this.rng.int(9) : 1;
      if (calls) o.line = this.world.plan.tram;
      t.coaches.push(new Coach(t, o, n > 0 && n === cars.length - 1 ? -1 : 1));
    });
    this.measure(t);
    this.extend(t);
    this.place(t);
    return t;
  }

  private reset(t: Tram, make: Make): void {
    t.active = true;
    t.make = make;
    t.serial = this.sent++;
    t.at = t.v = t.len = 0;
    t.path = [];
    t.coaches = [];
    t.halt = null;
    t.dwell = t.zone = t.wired = -1;
    t.off = t.exit = t.resting = t.blocked = t.held = t.stranded = t.barred = t.waited = t.lent = 0;
    t.stopped = false;
    t.broken = false;
  }

  private measure(t: Tram): void {
    const n = t.coaches.length;
    t.len = n === 0 ? 0 : t.make.pitch * (n - 1) + (t.coaches[0]!.obj.arch.d + t.coaches[n - 1]!.obj.arch.d) / 2;
  }

  /** Fills the tracks at the start of a run. */
  prefill(env: TrafficEnv): void {
    for (let k = 0; k < 14; k++) this.spawn(env, false);
  }

  /** Lets a tram come, out of sight if somebody could be looking. */
  private spawn(env: TrafficEnv, unseen: boolean): Tram | null {
    const { rng, world } = this;
    const a = rng.range(0, 6.283);
    const d = unseen ? env.range + rng.range(4, 44) : env.range * rng.range(0.15, 1.1);
    const lines = world.cutter.lines(env.x + Math.cos(a) * d, env.z + Math.sin(a) * d).filter(railed);
    if (lines.length === 0 || this.count >= MOST * this.density) return null;
    const line = rng.pick(lines);
    let roll = rng.next();
    const key = world.plan.tram ? 'straits' : (MIX.find(([, share]) => (roll -= share) < 0) ?? MIX[0]!)[0];
    const make: Make = TRAM_MAKES[key];
    const { w, d: long } = ARCH[make.cars[0]!];
    const len = make.pitch * (make.cars.length - 1) + long;
    const { a: na, b: nb } = line;
    // Those from outside drive towards the hole.
    const towards = (env.x - na.x) * (nb.x - na.x) + (env.z - na.z) * (nb.z - na.z) > 0 ? 1 : -1;
    const real = world.plan.tram !== '';
    const dir = unseen && !real ? towards : rng.chance(0.5) ? 1 : -1;
    const p = this.street(line, dir, 0);
    // Not where trams turn back, nor on the switch.
    const lo = (p.back ? p.back.far : p.lead) + len + 1;
    const hi = line.length - (p.ends ? p.ends.far : easing(line, dir < 0)) - 2 ;
    if (hi < lo) return null;
    const s = rng.range(lo, hi);
    const { a: at } = this;
    glide(line, dir, s - len / 2, trackAt(line), at);
    // In a long street it may be past the hole already. It would leave at once, and the stops there would never see one.
    if (real && unseen && (env.x - at.x) * at.fx + (env.z - at.z) * at.fz < 0) return null;
    for (const o of this.list) if (o.active) for (const c of o.coaches) if (Math.hypot(c.obj.x - at.x, c.obj.z - at.z) < SPACING && c.box.fx * at.fx + c.box.fz * at.fz > -0.5) return null;
    this.near.length = 0;
    this.who = null;
    this.traffic?.nearby(at.x, at.z, len, this.own, this.near);
    at.hw = w / 2 + 0.3;
    at.hd = 1.5;
    for (let by = 0; by <= len; by += 2) {
      glide(line, dir, s - by, trackAt(line), at);
      if (Math.hypot(at.x - env.x, at.z - env.z) < env.r + 12 || (unseen && !world.hidden(at.x, at.z, 3, 6))) return null;
      if (this.near.some((o) => depth(o, at) > 0)) return null;
    }
    // Nobody comes from where there is no power.
    this.inspect(p);
    if (p.cuts.length > 0) return null;
    const t = this.launch(line, dir, s, key);
    // On its way already, but it can still stop in front of the junction.
    if (t && unseen) t.v = Math.min(make.cruise * 0.6, p.top, this.brake(hi + 2 - s));
    return t;
  }

  /** Out of sight, and on its way out or far away. */
  private gone(t: Tram, env: TrafficEnv): boolean {
    let near = Infinity;
    for (const { obj: o } of t.coaches) near = Math.min(near, Math.hypot(o.x - env.x, o.z - env.z));
    if (near < env.range + 14) return false;
    const { x, z, fx, fz } = t.coaches[0]!.box;
    if (near < env.range * 1.3 + 60 && ((x - env.x) * fx + (z - env.z) * fz < 0 || this.returns(t, env, near))) return false;
    return t.coaches.every(({ obj: o }) => this.world.hidden(o.x, o.z, o.reach, 6));
  }

  /** The line of a real city has bends: does it lead closer again behind one of them? */
  private returns(t: Tram, env: TrafficEnv, near: number): boolean {
    if (this.world.plan.tram === '') return false;
    for (const [x, z] of this.way(t)) if (Math.hypot(x - env.x, z - env.z) < near - NEARER) return true;
    return false;
  }

  private retire(t: Tram): void {
    this.shut(t);
    t.active = false;
    t.zone = -1;
    t.path = [];
    t.coaches = [];
  }

  /** The hole took vehicle k. What is left of the tram rolls to a stop, and stays there. */
  uncouple(t: Tram, k: number): void {
    const front = t.coaches[0]!.obj.arch.d;
    const rest = t.coaches.splice(k).slice(1);
    this.shut(t);
    if (rest.length > 0) {
      const r = this.list.find((q) => !q.active);
      if (r) {
        const at = t.at - front / 2 - t.make.pitch * (k + 1) + rest[0]!.obj.arch.d / 2;
        this.reset(r, t.make);
        // Both keep what the others have been told until they are out of there.
        r.path = t.path.map((p) => ({ ...p }));
        r.at = at;
        r.v = t.v;
        r.zone = t.zone;
        r.wired = t.wired;
        r.broken = true;
        r.coaches = rest.map((c) => new Coach(r, c.obj, c.face));
        this.measure(r);
        this.place(r);
      } else for (const c of rest) this.leaveBehind(c.obj);
    }
    t.broken = true;
    this.measure(t);
    if (t.coaches.length === 0) this.retire(t);
  }

  private leaveBehind(o: Obj): void {
    this.world.abandon(o);
    this.people?.evacuate(o, 4);
  }

  private wreck(t: Tram): void {
    for (const c of t.coaches) this.leaveBehind(c.obj);
    this.retire(t);
  }

  // Driving

  update(dt: number, env: TrafficEnv): void {
    this.timer -= dt;
    if (this.timer <= 0) this.timer = this.spawn(env, true) ? this.rng.range(5, 11) : 0.5;
    for (const t of this.list) if (t.active) this.run(t, dt, env);
  }

  private run(t: Tram, dt: number, env: TrafficEnv): void {
    this.extend(t);
    this.look(t);
    const things = this.obstacle(t, dt, env);
    if (t.broken) {
      t.v = Math.max(0, Math.min(t.v - HARD * 0.6 * dt, Math.sqrt(2 * HARD * things)));
      if (t.v <= 0) return this.wreck(t);
    } else {
      const want = Math.min(t.make.cruise, this.curves(t), this.stops(t, dt, env), this.junctions(t, dt, env, things),this.end(t, dt), this.power(t, dt));
      // For what nobody could know before, as hard as it goes.
      const people = Math.sqrt(2 * HARD * 0.75 * this.pedestrians(t, dt));
      const sudden = Math.min(t.held > CROWD ? Math.max(people, 1) : people, Math.sqrt(2 * HARD * 0.75 * things));
      const goal = Math.min(want, sudden);
      t.v = goal < t.v ? Math.max(goal, t.v - (sudden < t.v ? HARD : SOFT * 1.6) * dt) : Math.min(goal, t.v + t.make.pull * dt);
    }
    if (t.v > 0) {
      t.at += t.v * dt;
      this.place(t);
      if (t.v > 2.5) this.hit(t);
    } else for (const c of t.coaches) c.vx = c.vz = 0;
    this.release(t);
    if (!this.gone(t, env)) return;
    for (const c of t.coaches) this.world.destroy(c.obj);
    this.retire(t);
  }

  /** Metres that it takes to stop gently, and a little more. */
  private notice(t: Tram): number {
    return (t.v * t.v) / (2 * SOFT) + t.v * 0.7 + 3;
  }

  private brake(d: number): number {
    return d <= 0.06 ? 0 : Math.max(0.4, Math.sqrt(2 * SOFT * d));
  }

  private curves(t: Tram): number {
    let v = Infinity;
    for (const p of t.path) {
      const d = p.from - t.at;
      if (d > 40) break;
      if (p.from + p.length > t.tail) v = Math.min(v, Math.sqrt(p.top * p.top + 2 * SOFT * Math.max(0, d)));
      if (!p.back) continue;
      const near = p.from + p.back.near - p.lead;
      const far = p.from + p.back.far - p.lead;
      if (far > t.tail) v = Math.min(v, Math.sqrt(SWITCH * SWITCH + 2 * SOFT * Math.max(0, near - t.at)));
    }
    return v;
  }

  // Junctions

  /** Lights, and everything else that has to be right before it drives in. Returns the speed that allows to stop in time. */
  private junctions(t: Tram, dt: number, env: TrafficEnv, things: number): number {
    // Every claim is made anew in each step. Only one that comes right after another one was promised to it together with that.
    t.path.forEach((p, k) => {
      p.claimed &&= k > 1 && t.path[k - 2]!.bound && tight(t, t.path[k - 1]!);
    });
    for (let k = 0; k < t.path.length; k++) {
      const p = t.path[k]!;
      const d = p.from + LINE - t.at;
      if (d > this.notice(t)) break;
      if (!p.node || p.bound) continue;
      // Already in there, which only happens to a tram that was put there.
      if (d < -0.5) {
        p.bound = true;
        continue;
      }
      // It cannot get there: people are at its doors, something is in front of it, or there is no power.
      if (t.v < 0.1 && !p.claimed && (t.dwell >= 0 || things < Math.min(d, 1) || this.cut(t) < d)) return this.brake(d);
      // Those who are in front of it in its lane go first, and it follows them.
      const on = t.path[k - 1];
      if (!p.claimed && on && mixed(on.line)) {
        const front = on.lead + t.at - on.from;
        if (this.traffic?.before(on.line, on.dir, front) || this.cycles?.before(on.line, on.dir, front)) return this.brake(d);
      }
      this.litter = null;
      if (!p.claimed && t.lent < LEND && this.owes(p, env)) {
        if (d < 2) t.lent += dt;
        return this.brake(d);
      }
      p.claimed ||= this.wants(t, k, env);
      if (t.v < 0.1) t.waited += dt;
      if (p.claimed) t.barred = 0;
      else if (this.litter && t.v < 0.1 && (t.barred += dt) > PATIENCE) this.sweep(t, this.litter);
      if (!p.claimed || this.occupied(p)) return this.brake(d);
      if (d < (t.v * t.v) / (2 * SOFT * 1.4) + 0.3) {
        p.bound = true;
        t.waited = t.lent = 0;
      }
    }
    return Infinity;
  }

  /** May it lay claim to this junction? With `second` it is the one right after another one where it has green. */
  private wants(t: Tram, k: number, env: TrafficEnv, second = false): boolean {
    const { world } = this;
    const p = t.path[k]!;
    const node = p.node!;
    const j = world.cutter.junction(node);
    if (j.rail && this.trains?.closed(node, BARRIER)) return false;
    // The lights of two junctions never wait for each other, and some never have green together. So in a real city the
    // second one lets it through, once nobody is in there. Everybody else sees its claim and waits.
    if (second && world.plan.tram !== '') {
      if (this.occupied(p)) return false;
    } else if (j.signal) {
      const n = j.arms.findIndex((a) => a.line === p.line && a.start === p.dir < 0);
      if (world.lit(node, n) && signalPhase(world.seed, j.clock, env.time) !== j.arms[n]!.group) return false;
    }
    if (this.traffic?.cars.some((c) => c.active && c.rushing && c.ahead === node && c.line !== p.line && c.line.length - c.s < HEARD)) return false;
    // All of it has to fit behind the junction, and there has to be power.
    const next = t.path[k + 1];
    if (!next || !lively(p, next, t.len)) return false;
    if (p.ways.some((b) => Math.hypot(env.x - b.x, env.z - b.z) < env.r + b.hw)) return false;
    if (!this.apart(t, p) || this.yields(t, p, env) || !this.room(t, next, env) || ((!j.through || routed(node)) && this.packed(t, next))) return false;
    if (next.ends && next.line.length - next.ends.far - APART - next.lead < t.len && !this.take(t, zoneOf(next.line, next.ends))) return false;
    const after = t.path[k + 2];
    if (after && !after.bound && tight(t, next)) {
      // It takes both junctions, or none.
      after.claimed = this.wants(t, k + 2, env, true);
      if (!after.claimed) return false;
    }
    return true;
  }

  /** Is no other tram in this junction on a way that crosses this one? */
  private apart(t: Tram, p: Piece): boolean {
    for (const o of this.list) {
      if (o === t || !o.active) continue;
      for (const q of o.path) {
        if (q.node !== p.node || !q.bound) continue;
        for (let n = 0; n < q.ways.length; n++) if (q.from + q.marks[n]! + 1 > o.tail && p.ways.some((b) => depth(b, q.ways[n]!) > 0)) return false;
      }
    }
    return true;
  }

  /** Has a car with a green light stood there for very long, because its way crosses the one of the trams? */
  private owes(p: Piece, env: TrafficEnv): boolean {
    const { traffic, world } = this;
    const j = world.cutter.junction(p.node!);
    if (!traffic) return false;
    return traffic.cars.some((c) => {
      if (!c.active || c.ahead !== p.node || c.turn >= 0 || c.queued < OWED || !c.next) return false;
      const n = j.arms.findIndex((a) => a.line === c.line && a.start === c.dir < 0);
      if (j.signal && world.lit(j.node, n) && signalPhase(world.seed, j.clock, env.time) !== j.arms[n]!.group) return false;
      return p.ways.some((b) => traffic.leads(c, b));
    });
  }

  /** Does another one stand in front of this junction for much longer, whose way crosses this one and who has somewhere to go? */
  private yields(t: Tram, p: Piece, env: TrafficEnv): boolean {
    for (const o of this.list) {
      if (o === t || !o.active || o.waited < TURN || o.waited <= t.waited || o.dwell >= 0) continue;
      const k = o.path.findIndex((q) => q.node !== null && !q.bound);
      const q = o.path[k];
      const next = o.path[k + 1];
      if (q?.node !== p.node || !next || !lively(q, next, o.len)) continue;
      if (q.ways.some((a) => p.ways.some((b) => depth(a, b) > 0)) && this.room(o, next, env) && !this.packed(o, next)) return true;
    }
    return false;
  }

  /** Is there room for all of it at the beginning of this road? */
  private room(t: Tram, next: Piece, env: TrafficEnv): boolean {
    const { line, dir, lead } = next;
    for (const o of this.list) {
      if (o === t || !o.active) continue;
      const q = o.path.find((c) => !c.node && c.line === line && c.dir === dir && c.from + c.length > o.tail);
      if (q && o.at > q.from - 1 && q.lead + o.tail - q.from < lead + t.len + APART) return false;
    }
    const { a, b } = this;
    glide(line, dir, lead + t.len / 2, trackAt(line), b);
    const [x, z] = [b.x, b.z];
    if (Math.hypot(env.x - x, env.z - z) < t.len + env.r) {
      for (let s = 0; s < t.len + APART; s += 2) {
        glide(line, dir, lead + s, trackAt(line), b);
        if (Math.hypot(env.x - b.x, env.z - b.z) < env.r + 1.4) return false;
      }
    }
    for (const o of this.world.strays) {
      if (o.stands || o.need < 1 || o.arch.cat === 'people' || Math.abs(o.x - x) > t.len + 8 || Math.abs(o.z - z) > t.len + 8) continue;
      cover(o, a);
      b.hw = 1.4;
      b.hd = 1.2;
      for (let s = 0; s < t.len; s += 2) {
        glide(line, dir, lead + s, trackAt(line), b);
        if (depth(a, b) <= 0) continue;
        this.litter = o;
        this.kerb = [-b.fz, b.fx];
        return false;
      }
    }
    return true;
  }

  /** What lies on the track behind the junction does not go away by itself. Out of sight it is taken away, else pushed to the kerb. */
  private sweep(t: Tram, o: Obj): void {
    t.barred = 0;
    if (this.world.hidden(o.x, o.z, o.reach, 6)) return this.world.destroy(o);
    const by = Math.min(12, 2 + Math.sqrt(18 * (3 + o.reach * 0.3)));
    this.shove(o, this.kerb[0] * by, this.kerb[1] * by);
  }

  /** Is anybody still in there who cannot get out of the way? */
  private occupied(p: Piece): boolean {
    return (this.traffic?.inside(p.node!, p.spots, p.ways[0]!.hw, 0.2) ?? false) || (this.cycles?.inside(p.node!, p.ways) ?? false);
  }

  // The end of the tracks

  private take(t: Tram, zone: number): boolean {
    if (t.zone === zone) return true;
    if (this.list.some((o) => o !== t && o.active && (o.zone === zone || this.leaves(o, zone)))) return false;
    t.zone = zone;
    return true;
  }

  /** Is a part of it still on the switch at this end of a line? */
  private leaves(t: Tram, zone: number): boolean {
    return t.path.some((p) => p.back !== null && zoneOf(p.line, p.back) === zone && p.lead + t.tail - p.from < p.back.far);
  }

  /** Gives back the end of a line that it has left, or that it cannot drive to yet: another one may already be on that road. */
  private release(t: Tram): void {
    if (t.zone < 0 || this.leaves(t, t.zone)) return;
    const k = t.path.findIndex((p) => p.ends && zoneOf(p.line, p.ends) === t.zone);
    if (k < 0 || t.path.some((p, n) => n < k && p.node && !p.bound)) t.zone = -1;
  }

  private end(t: Tram, dt: number): number {
    const p = t.path.at(-1)!;
    if (!p.ends) return Infinity;
    const zone = zoneOf(p.line, p.ends);
    if (t.zone !== zone) {
      const d = p.from + p.line.length - p.ends.far - APART - p.lead - t.at;
      if (d < this.notice(t) && !this.take(t, zone)) return this.brake(d);
    }
    const d = p.from + p.length - t.at;
    if (d > 0.08) return d < this.notice(t) ? this.brake(d) : Infinity;
    if (t.dwell >= 0) return 0;
    t.resting += dt;
    if (t.resting > WALK) this.turnBack(t, p);
    return 0;
  }

  /** The last vehicle becomes the first one. */
  private turnBack(t: Tram, p: Piece): void {
    const tail = p.lead + t.tail - p.from;
    const q = this.street(p.line, -p.dir, 0);
    // The stop is the same one.
    q.served = true;
    this.inspect(q);
    t.path = [q];
    t.at = p.line.length - tail - q.lead;
    t.coaches.reverse();
    for (const c of t.coaches) c.face = -c.face;
    t.resting = 0;
    this.extend(t);
    this.place(t);
  }

  // The wire

  /** No power, or none a little further on. */
  private power(t: Tram, dt: number): number {
    const dark = this.dark(t, t.at - t.len / 2);
    if (dark && !dark.battery) {
      // Never in a junction: it always has enough left to roll out of it.
      if (t.path.some((p) => p.node && t.at > p.from + LINE && t.tail < p.from + p.length)) return Math.max(COAST, t.v - ROLL * dt);
      if (t.v < 0.1) this.strand(t, dt);
      return Math.max(0, t.v - ROLL * dt);
    }
    const d = this.last(t) - t.at;
    const most = dark ? LIMP : Infinity;
    if (t.v > 0.5) t.stranded = 0;
    if (d > this.notice(t)) return most;
    if (d < 0.3 && t.v < 0.1) this.strand(t, dt);
    return Math.min(most, this.brake(d));
  }

  /** The last place on the path where it can stand with power, and without being in the way of others in a junction. */
  private last(t: Tram): number {
    let stop = this.cut(t) + t.at - 1;
    if (stop === Infinity) return stop;
    for (let k = t.path.length - 1; k >= 0; k--) {
      const p = t.path[k]!;
      const out = p.from + p.length + t.len;
      if (!p.node || out <= stop) continue;
      // Too late to stay out of it: then it rolls right through, without power.
      if ((p.bound || mixed(p.line)) && t.at < out) stop = out + 0.5;
      else if (!p.bound && p.from + LINE < stop) stop = p.from + LINE;
    }
    return stop;
  }

  /** It does not go on from here. Everybody gets out, one after the other. */
  private strand(t: Tram, dt: number): void {
    if (t.dwell >= 0) return;
    const was = Math.floor(t.stranded / NEXT);
    t.stranded += dt;
    if (t.stranded < STRANDED || Math.floor(t.stranded / NEXT) === was) return;
    const c = t.coaches.find((q) => q.obj.riders > 1 && DOORS[q.obj.arch.key]);
    const p = t.path.find((q) => !q.node && q.from + q.length > t.tail);
    if (!c || !p) return;
    this.beside(c, DOORS[c.obj.arch.key]![0]!, 0.4);
    this.people?.descend(c.obj, this.a.x, this.a.z, p.line, p.dir);
  }

  /** The place in front of a door, into `a`. On the right, where the pavement is. */
  private beside({ box, face }: Coach, at: number, by: number): void {
    const out = box.hw + by;
    this.a.x = box.x + box.fx * at * face - box.fz * out;
    this.a.z = box.z + box.fz * at * face + box.fx * out;
  }

  // Stops

  private stop(line: Line, side: number): Halt | null {
    for (const c of this.world.chunks.values()) for (const h of c.halts) if (h.kind === 'tram' && h.line === line && h.side === side) return h;
    return null;
  }

  private stops(t: Tram, dt: number, env: TrafficEnv): number {
    if (t.dwell >= 0) return this.serve(t, dt, env);
    if (!t.make.calls) return Infinity;
    const far = this.notice(t) + 2;
    for (const p of t.path) {
      if (p.from > t.at + far) break;
      if (p.node || p.served) continue;
      const h = this.stop(p.line, p.dir);
      if (!h?.standing) continue;
      const d = p.from + Math.min(p.length, h.s + t.len / 2 - p.lead) - t.at;
      if (d > far) break;
      // Too late for this one, or the hole is there.
      if (d < -1.5) p.served = true;
      if (p.served || this.peril(h, env)) continue;
      if (d > 0.12) return this.brake(d);
      if (t.v > 0.5) return 0;
      p.served = true;
      t.halt = h;
      t.dwell = 0;
      t.exit = 1;
      t.off = 1 + this.rng.int(5);
      return 0;
    }
    return Infinity;
  }

  private peril(h: Halt, env: TrafficEnv): boolean {
    return Math.hypot(h.x - env.x, h.z - env.z) < env.r * 1.5 + 9;
  }

  private shut(t: Tram): void {
    t.dwell = -1;
    t.halt = null;
  }

  private serve(t: Tram, dt: number, env: TrafficEnv): number {
    const h = t.halt!;
    t.dwell += dt;
    if (!h.standing || this.peril(h, env)) {
      this.shut(t);
      return 0;
    }
    h.open(env.tick);
    let room = false;
    for (const c of t.coaches) {
      for (const at of DOORS[c.obj.arch.key] ?? []) {
        this.beside(c, at, 0.35);
        h.door(this.a.x, this.a.z, c.obj);
      }
      if (c.obj.riders < ROOM.tram) room = true;
    }
    t.exit -= dt;
    if (t.off > 0 && t.exit <= 0) {
      const door = this.rng.int(h.doors);
      t.off = this.people?.alight(h, door, h.carriers[door]!) ? t.off - 1 : 0;
      t.exit = 0.6;
    }
    const done = t.off <= 0 && (!h.waiting || !room);
    if ((done && t.dwell > CALL) || t.dwell > (mixed(h.line) ? BRIEF_CALL : LONGEST_CALL)) this.shut(t);
    return 0;
  }

  // What is in its way

  /** Works out where its front is going to be, and who is close to that. */
  private look(t: Tram): void {
    this.known = Math.min(LOOKS, Math.ceil(((t.v * t.v) / (HARD * 1.2) + 5) / LOOK));
    const hw = t.coaches[0]!.box.hw + BESIDE;
    for (let k = 0; k < this.known; k++) {
      const b = this.spots[k]!;
      this.point(t, t.at + (k + 0.5) * LOOK, b);
      b.hw = hw;
      b.hd = LOOK / 2;
    }
    this.near.length = 0;
    this.who = t;
    const { x, z } = this.spots[0]!;
    this.traffic?.nearby(x, z, this.known + 3, this.own, this.near);
  }

  /** Metres to a thing, a vehicle or the hole. What does not go away by itself is pushed off the track in the end. */
  private obstacle(t: Tram, dt: number, env: TrafficEnv): number {
    let what: Box | null = null;
    let gap = Infinity;
    for (let k = 0; k < this.known && gap === Infinity; k++) {
      const b = this.spots[k]!;
      if (Math.hypot(env.x - b.x, env.z - b.z) < env.r + b.hw) gap = k * LOOK - 2;
      for (const o of this.near) {
        if (depth(b, o) <= 0) continue;
        // Whoever drives on in front of it needs some way to stop as well.
        const v = this.traffic?.leading(o, b.fx, b.fz) ?? 0;
        gap = k * LOOK - BUMPER + (v > 0.5 ? (v * v) / (2 * HARD * 0.75) : 0);
        what = o;
        break;
      }
    }
    gap = Math.max(0, gap);
    t.stopped = what !== null && t.v <= 0.1 && gap <= 1;
    if (!what || !t.stopped) {
      t.blocked = Math.max(0, t.blocked - dt);
      return gap;
    }
    t.blocked += dt;
    // Behind one that has no power.
    if (this.list.some((o) => o.stranded > STRANDED && o.coaches.some((c) => Math.abs(c.box.x - what!.x) + Math.abs(c.box.z - what!.z) < 0.5))) this.strand(t, dt);
    const { traffic } = this;
    if (t.blocked < PATIENCE || !traffic) return gap;
    const car = traffic.holder(what);
    if (car && t.blocked < (mixed(car.line) ? QUEUED : JAMMED)) return gap;
    const o = car ? traffic.leave(car, what) : traffic.owner(what);
    if (!o || (!car && o.state !== State.Still)) return gap;
    t.blocked = 0;
    // To the kerb, never onto the other track.
    const { fx, fz } = this.spots[0]!;
    const by = 3 + o.reach * 0.6;
    this.shove(o, fx * 1.5 - fz * by, fz * 1.5 + fx * by);
    return gap;
  }

  /** Metres to somebody on foot who is on the track, or about to be. */
  private pedestrians(t: Tram, dt: number): number {
    let gap = Infinity;
    const { people } = this;
    if (!people) return gap;
    const first = this.spots[0]!;
    const far = this.known * LOOK + 2;
    for (const w of people.exposed) {
      if (!w.active || !w.exposed) continue;
      const { x, z } = w.obj;
      if (Math.abs(x - first.x) > far || Math.abs(z - first.z) > far) continue;
      // Where will they be in a moment?
      const pace = w.mode === 'idle' || w.mode === 'wait' ? 0 : w.speed * 0.8;
      for (let k = 0; k * LOOK < gap && k < this.known; k++) {
        const b = this.spots[k]!;
        const dx = x - b.x;
        const dz = z - b.z;
        if (Math.abs(dx * b.fx + dz * b.fz) > LOOK) continue;
        const beside = dx * b.fz - dz * b.fx;
        const soon = beside + (Math.sin(w.yaw) * b.fz - Math.cos(w.yaw) * b.fx) * pace;
        if (Math.min(Math.abs(beside), Math.abs(soon)) > b.hw + 0.4 && beside * soon > 0) continue;
        gap = Math.max(0, k * LOOK - 0.6);
      }
    }
    if (gap < 1 && t.v < 1.2) t.held += dt;
    else if (gap > 3) t.held = 0;
    return gap;
  }

  private hit(t: Tram): void {
    const { people } = this;
    if (!people) return;
    for (const w of people.exposed) {
      if (!w.exposed || !w.active) continue;
      for (const { box } of t.coaches) {
        const dx = w.obj.x - box.x;
        const dz = w.obj.z - box.z;
        if (Math.abs(dx * box.fx + dz * box.fz) > box.hd + 0.2 || Math.abs(dx * box.fz - dz * box.fx) > box.hw + 0.1) continue;
        people.knock(w, box.fx, box.fz, clamp(t.v, 4, 11));
        break;
      }
    }
  }

  /** Puts all vehicles on the rails. */
  private place(t: Tram): void {
    const { a, b } = this;
    let mid = t.at - (t.coaches[0]?.obj.arch.d ?? 0) / 2;
    for (const c of t.coaches) {
      const o = c.obj;
      const wheels = o.arch.d * 0.29;
      this.point(t, mid + wheels, a);
      this.point(t, mid - wheels, b);
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const l = Math.sqrt(dx * dx + dz * dz) || 1;
      const { box } = c;
      box.x = (a.x + b.x) / 2;
      box.z = (a.z + b.z) / 2;
      box.fx = dx / l;
      box.fz = dz / l;
      box.hw = o.arch.w / 2;
      box.hd = o.arch.d / 2;
      seat(this.world, o, box.x, box.z, box.fx * c.face, box.fz * c.face);
      c.vx = box.fx * t.v;
      c.vz = box.fz * t.v;
      mid -= t.make.pitch;
    }
  }
}

/** Is this road so short that a tram in front of the next junction still stands in the one behind it? */
const tight = (t: Tram, p: Piece): boolean => p.length + LINE < t.len + 1;

/** Is there power in this junction and behind it? Out of a lane that it shares a tram goes in any case, rather than stand there. */
const lively = (p: Piece, next: Piece, len: number): boolean =>
  (p.battery || p.cuts.length === 0) && (next.battery || mixed(p.line) || (next.cuts[0] ?? Infinity) >= len + 1);

/** The number of the end of a line where trams turn back. */
function zoneOf(line: Line, t: Terminus): number {
  return line.id * 2 + (t.start ? 1 : 0);
}

/** The place and the direction at a distance along a curve. Before and behind it goes straight on. */
function follow(p: Pts, s: number, out: Box): void {
  let left = s;
  for (let k = 2; k < p.length; k += 2) {
    const ax = p[k - 2]!;
    const az = p[k - 1]!;
    const d = dist(ax, az, p[k]!, p[k + 1]!);
    if (d === 0 || (left > d && k < p.length - 2)) {
      left -= d;
      continue;
    }
    out.fx = (p[k]! - ax) / d;
    out.fz = (p[k + 1]! - az) / d;
    out.x = ax + out.fx * left;
    out.z = az + out.fz * left;
    return;
  }
}
