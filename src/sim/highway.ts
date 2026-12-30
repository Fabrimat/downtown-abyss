/**
 * Vehicles on motorways and expressways. They have carriageways of their own, nobody comes the other way and nothing
 * crosses, so this needs far less than `Traffic`: everybody keeps to the right, follows whoever is in front, overtakes
 * on the left, and stops in front of the hole.
 *
 * On ramps they come from the ordinary traffic and go back into it, as the same thing with the same driver: `Traffic`
 * lets go of it here and takes it again there.
 */
import type { Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Box, cover, sunk } from './boxes';
import { aboard, paint, type Kind } from './fleet';
import type { People } from './people';
import { BROAD, HIGH, PLATFORM, opens } from './plan/earth';
import { rampEnd, type Line, type Node } from './plan/net';
import { BACK, ISLAND, OUT, places, toll, visit, type Place } from './plan/rest';
import { along, away, curve, lengthOf, locate, type Pts } from './plan/shape';
import { CARRIAGE, LANES, SHOULDER, half } from './plan/spans';
import { ride } from './plan/streets';
import { Half, Stopovers } from './stopover';
import { HINDERS, type Traffic, type TrafficEnv } from './traffic';
import { State, type Obj, type World } from './world';

/** What drives here, how often, and how fast in metres per second. Nothing on two wheels, and nothing that crawls. */
const FLEET: readonly (readonly [key: Kind, share: number, top: number])[] = [
  ['car', 5, 25], ['sedan', 5, 26], ['estate', 4, 25], ['suv', 4, 25], ['mini', 2, 23], ['sports', 1.2, 30], ['van', 3, 23],
  ['truck', 6, 19], ['tanker', 3, 18], ['transporter', 3, 18], ['coach', 1.6, 21],
];
/** Metres per second between the spaces of a service area, before a place, and how hard one brakes there. */
const INSIDE = 7;
const CAREFUL = 4;
const SOFT = 2.2;
/** Metres before the end of the way at which one looks for room on the hard shoulder. */
const LOOKS = 52;
const LORRIES: ReadonlySet<ArchKey> = new Set<ArchKey>(['truck', 'tanker', 'transporter', 'coach']);
const TOTAL = FLEET.reduce((n, [, share]) => n + share, 0);

/** The most of them at once, and metres of carriageway for each. */
const MOST = 44;
/** And of those who stand or drive about at service areas. */
const GUESTS = 14;
const ROOMY = { rush: 10, day: 21, night: 36 } as const;
/** Metres per second at rush hour, when all of them drive close together, and metres that somebody who arrives needs then and as a rule. */
const CRAWL = 11;
const ROOM = { rush: 8, day: 16 } as const;
/** Metres between two of them that stand, and seconds between two that drive. */
const GAP = 3;
const TIME = 1.1;
/** m/s2: getting faster, slowing down as a rule, and as hard as it gets. */
const PULL = 2.6;
const EASY = 4;
const HARD = 11;
/** Metres per second to the side, on a ramp, and at its end. */
const SIDEWAYS = 1.7;
const RAMP = 12;
const WALKING = 5;
const TOLL = 3;
/** Metres inside a tunnel from where on nobody sees anything. */
const DARK = 30;
/** Metres along a ramp to where those who come from the road have turned into it. */
const FOOT = 12;
/** Metres from the end of a ramp to where its drivers are on the hard shoulder. */
const MERGE = 26;
/** How many take a ramp, off the motorway and onto it. */
const LEAVE = 0.3;
const ENTER = 0.35;
/** Metres that everybody needs to stop at most. */
const STOPS = 120;
/** Metres before a bridge that is gone at which everybody stands. */
const BRINK = 5;
/** Seconds between two looks at the bridges, and between two arrivals out of sight. */
const LOOK = 0.4;
const ARRIVAL = 0.35;
const TRIES = 8;
/** Metres from one place where somebody may arrive to the next. */
const STEP = 20;
/** So many metres further than in a street they are still there: on a wide screen all that is closer may be in sight, and nobody could arrive. */
const FURTHER = 45;
/** Lanes to try when somebody slow is in front. */
const ASIDE = [LANES[0], LANES[1], SHOULDER] as const;
/** Seconds after which whoever cannot get off a ramp may go, once nobody sees it. */
const GIVEN_UP = 25;
/** Between two who stand one behind the other at the pumps: from one place to the next, less than this is too close to drive up. */
const UP = 2;

export class Driver {
  active = false;
  obj!: Obj;
  line!: Line;
  dir = 1;
  s = 0;
  v = 0;
  top = 0;
  len = 0;
  /** Metres to the right of the middle, and where it is heading. */
  off = 0;
  want = 0;
  readonly box = new Box();
  /** Instead of the line: the bend between a road and a ramp. */
  bend: Pts | null = null;
  bent = 0;
  /** What happens at the end of the bend. */
  then: 'ramp' | 'road' | 'fast' | null = null;
  /** The motorway that a ramp leads onto, and where. */
  into: Line | null = null;
  intoDir = 1;
  intoS = 0;
  /** Has made up its mind about the next ramp. */
  asked: Line | null = null;
  exit: Line | null = null;
  /** There is no more motorway after that ramp. */
  must = false;
  /** Seconds that it has stood. */
  waits = 0;
  look = 0;
  /** At a service area: on its way in, at its place, or out again. And seconds that it stays there at least. */
  rest: 'no' | 'in' | 'stay' | 'out' = 'no';
  stays = 0;
  /** The way there and back, metres along it, all of it, and up to the place. */
  way: Pts | null = null;
  gone = 0;
  long = 0;
  stop = 0;
  place: Place | null = null;
  /** There is room for it on the hard shoulder. */
  let = false;
  /** Stands or drives on a bridge. */
  high = false;
  /** The same speed as the ordinary traffic knows it. It takes some of it away from whoever it hits. */
  vx = 0;
  vz = 0;
}

/** A part of a bridge as seen by those who drive over it: the middle of its span, and its pier. */
interface Crossing {
  x: number;
  z: number;
  px: number;
  pz: number;
  /** Metres along the line where it begins and ends, in the direction of travel. */
  from: number;
  to: number;
  /** The slab of an abutment, which belongs to the land. */
  firm: boolean;
}

const meets = (n: Node, kind: Line['kind']): boolean => n.lines.some((q) => q.kind === kind);
/** The other road that goes on at a node. */
const onward = (n: Node, l: Line): Line | null => n.lines.find((q) => q !== l && q.kind === 'fast' && q.fast === l.fast) ?? null;
/** The road at the end of a ramp. */
const road = (r: Line): Node => (meets(r.a, 'link') ? r.a : r.b);

export class Highway {
  readonly list: Driver[] = Array.from({ length: MOST + GUESTS }, () => new Driver());
  readonly stopovers: Stopovers;
  traffic!: Traffic;
  /** Falls with the speed it had. */
  fall: (o: Obj, vx: number, vz: number) => void = () => {};
  private arrival = 0;
  /** Metres of motorway around, more or less. */
  private metres = 0;
  /** Places on it, one every `STEP` metres. */
  private readonly spots: { line: Line; s: number }[] = [];
  private readonly probe = new Box();
  /** The parts of bridges for those who drive along a line, and for those who come the other way. In the order in which they come. */
  private readonly bridges = new WeakMap<Line, readonly [Crossing[], Crossing[]]>();
  private readonly mouths = new WeakMap<Line, number>();
  private readonly gates = new WeakMap<Line, number>();
  /** What lies on the motorways and their ramps. */
  private readonly litter: Box[] = [];
  /** Where on which line that is: metres along it, and to the right of its middle. */
  private readonly lies: { line: Line; s: number; off: number }[] = [];
  private littered = 0;
  /** What `ahead` has found: metres until a driver has to stand, and the speed of whoever is in front there. */
  private far = Infinity;
  private pace = 0;
  /** What `lying` has found besides. */
  private side = 0;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
  ) {
    this.stopovers = new Stopovers(world, rng);
  }

  set people(p: People) {
    this.stopovers.people = p;
  }

  /** Those who are on the road, and not at a service area. */
  private get moving(): number {
    let n = 0;
    for (const c of this.list) if (c.active && !c.way) n++;
    return n;
  }

  get count(): number {
    let n = 0;
    for (const c of this.list) if (c.active) n++;
    return n;
  }

  /** Fills the motorways at the start of a run. */
  prefill(env: TrafficEnv): void {
    this.measure(env);
    for (let k = 0; k < MOST * 3 && this.moving < this.target; k++) this.spawn(env, 0.1);
  }

  /** Is it rush hour, and how much of a night is it, from 0 to 1? */
  rush = false;
  night = 0;
  /** As much of everything as the player has chosen, 1 as a rule. */
  density = 1;

  private get target(): number {
    const quiet = ROOMY.day + (ROOMY.night - ROOMY.day) * this.night;
    return Math.min(MOST, Math.round(((this.metres * 2) / (this.rush ? ROOMY.rush : quiet)) * Math.min(1, this.density)));
  }

  update(dt: number, env: TrafficEnv): void {
    this.arrival -= dt;
    if (this.arrival <= 0) {
      this.arrival = ARRIVAL;
      this.measure(env);
      this.sweep();
      // Most places are in sight, or too close to somebody.
      for (let k = 0; k < TRIES && this.moving < this.target; k++) this.spawn(env, 0.8);
      if (this.metres > 0) this.takeIn();
    }
    for (const c of this.list) if (c.active) this.drive(c, dt, env);
    if (this.stopovers.guests.length > 0) this.stopovers.update(dt, this.stays);
  }

  /** Does this vehicle still stand where its people got out? */
  private readonly stays = (car: Obj): boolean => this.list.some((c) => c.active && c.obj === car && c.rest === 'stay');

  private measure(env: TrafficEnv): void {
    this.spots.length = 0;
    for (const line of this.around(env.x, env.z, env.range + FURTHER)) {
      const n = Math.max(1, Math.round(line.length / STEP));
      for (let k = 0; k < n; k++) {
        const s = ((k + 0.5) * line.length) / n;
        const [x, z] = along(line.pts, s);
        if (Math.hypot(x - env.x, z - env.z) < env.range + FURTHER) this.spots.push({ line, s });
      }
    }
    this.metres = this.spots.length * STEP;
  }

  /** Notes what lies in the way: wrecks, lamps, whatever has fallen from a bridge or been thrown up here. */
  private sweep(): void {
    this.littered = 0;
    if (this.metres === 0) return;
    for (const o of this.world.strays) {
      if (o.need < HINDERS || o.arch.cat === 'people') continue;
      const b = (this.litter[this.littered] ??= new Box());
      cover(o, b);
      for (const { line } of this.spots) {
        // Whatever lies under a bridge is in nobody's way.
        if (line.tunnel || away(line.pts, o.x, o.z) > (line.service ? BROAD : PLATFORM) + b.hd || this.below(line, o.x, o.z)) continue;
        const [off, s, side] = locate(line.pts, o.x, o.z);
        this.lies[this.littered++] = { line, s, off: off * side };
        break;
      }
    }
  }

  /** Is this place under one of the bridges of a line? */
  private below(line: Line, x: number, z: number): boolean {
    for (const dir of [1, -1]) for (const c of this.crossings(line, dir)) if (!c.firm && (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z) < ((c.to - c.from) / 2) * ((c.to - c.from) / 2)) return true;
    return false;
  }

  /** The motorways close to a place, as far as the city is planned there. */
  around(x: number, z: number, r: number): Line[] {
    const { plan } = this.world.cutter;
    const out = new Set<Line>();
    for (const f of plan.ready(x - r, z - r, x + r, z + r) ?? []) for (const l of f.net.lines) if (l.kind === 'fast' && away(l.pts, x, z) < r) out.add(l);
    return [...out];
  }

  private spawn(env: TrafficEnv, from: number): void {
    const { rng, world } = this;
    const c = this.list.find((k) => !k.active);
    if (!c || this.spots.length === 0) return;
    const { line, s: mid } = rng.pick(this.spots);
    const dir = rng.chance(0.5) ? 1 : -1;
    // Nobody is where the motorway has ended, except those who come up a ramp.
    if (line.last) return;
    const s = Math.max(0, Math.min(line.length, (dir > 0 ? mid : line.length - mid) + rng.range(-STEP / 2, STEP / 2)));
    let left = rng.range(0, TOTAL);
    const [key, , top] = FLEET.find(([, share]) => (left -= share) < 0) ?? FLEET[0]!;
    const lane = LORRIES.has(key) || rng.chance(0.65) ? 1 : 0;
    // Some have been at the service area for a while.
    const place = line.service && rng.chance(0.6) ? this.choose(line, dir, key, true) : null;
    if (place) return this.settle(c, env, line, dir, place, key, top, from);
    const [x, z, dx, dz] = ride(line, dir, s, LANES[lane]!);
    const d = Math.hypot(x - env.x, z - env.z);
    if (d > env.range + FURTHER || d < env.range * from * 0.7 || d < env.r + 12) return;
    const arch = ARCH[key];
    if (from > 0.5 && !(line.tunnel && Math.min(s, line.length - s) > 30) && !world.hidden(x, z, arch.d, arch.h + HIGH)) return;
    if (this.list.some((o) => o.active && o.box.fx * dx + o.box.fz * dz > 0 && Math.hypot(o.box.x - x, o.box.z - z) < (arch.d + o.len) / 2 + (Math.abs(o.off - LANES[lane]!) < 2.4 ? (this.rush ? ROOM.rush : ROOM.day) : 1))) return;
    // Nor so close to a bridge that is gone that there is no time to stop.
    if (this.gone(line, dir, s) < STOPS) return;
    // The same goes for whatever lies on the road, and nobody appears in it.
    for (let k = 0; k < this.littered; k++) {
      const f = this.lying(k, line, dir, s);
      if (f > -arch.d && f < STOPS && this.side > 0) return;
    }
    this.start(c, line, dir, s, LANES[lane]!, world.spawn(arch, x, z, Math.atan2(dx, dz), 1, 1, 1, paint(rng, key, 0), State.Driven), top * rng.range(0.92, 1.08));
    c.v = this.limit(c) * 0.9;
    c.obj.riders = aboard(rng, key);
    this.pose(c, x, z, dx, dz);
  }

  private start(c: Driver, line: Line, dir: number, s: number, off: number, o: Obj, top: number): void {
    Object.assign(c, { active: true, obj: o, line, dir, s, off, want: off, top, len: o.arch.d * o.sz, bend: null, bent: 0, then: null, into: null, asked: null, exit: null, must: false, waits: 0, look: 0, high: false, rest: 'no', stays: 0, way: null, place: null, let: false });
  }

  /** It is gone, for whatever reason. */
  release(c: Driver): void {
    c.active = false;
  }

  /** Like `Traffic.offer`: everybody who may be taken. On a bridge the hole is far below. */
  offer(takes: (o: Obj, vx: number, vz: number) => boolean): void {
    for (const c of this.list) if (c.active && !c.high && takes(c.obj, c.vx, c.vz)) this.release(c);
  }

  /** All parts of the bridges on a line, in the order in which one drives over them. */
  private crossings(line: Line, dir: number): readonly Crossing[] {
    let b = this.bridges.get(line);
    if (!b) {
      const make = (way: number): Crossing[] => {
        const out: Crossing[] = [];
        for (const first of [true, false]) {
          const h = line.kind === 'fast' ? half(line, first === way > 0) : null;
          for (const p of h?.parts ?? []) {
            const at = (d: number): number => (first ? d : line.length - d);
            const [x, z] = ride(line, way, at((p.from + p.to) / 2), CARRIAGE);
            const [px, pz] = ride(line, way, at(p.pier), CARRIAGE);
            out.push({ x, z, px, pz, from: Math.min(at(p.from), at(p.to)), to: Math.max(at(p.from), at(p.to)), firm: false });
          }
          if (!h || h.end === h.deck) continue;
          const at = (d: number): number => (first ? d : line.length - d);
          const [x, z] = ride(line, way, at((h.deck + h.end) / 2), CARRIAGE);
          out.push({ x, z, px: x, pz: z, from: Math.min(at(h.deck), at(h.end)), to: Math.max(at(h.deck), at(h.end)), firm: true });
        }
        return out.sort((u, v) => u.from - v.from);
      };
      b = [make(1), make(-1)];
      this.bridges.set(line, b);
    }
    return b[dir > 0 ? 0 : 1];
  }

  /** Metres along a line to where the first bridge that is gone begins, or Infinity if all of them stand. */
  private broken(line: Line, dir: number, s: number): number {
    for (const c of this.crossings(line, dir)) if (c.to > s && !this.stands(c)) return Math.max(0, c.from - s);
    return Infinity;
  }

  /** The same with the first metres of the next line. */
  private gone(line: Line, dir: number, s: number): number {
    const d = this.broken(line, dir, s);
    const left = line.length - s;
    if (d < Infinity || left > STOPS) return d;
    const n = dir > 0 ? line.b : line.a;
    const on = onward(n, line);
    return on ? left + this.broken(on, on.a === n ? 1 : -1, 0) : Infinity;
  }

  /** The bridge at this place, or null on solid ground. Counted in the direction of travel. */
  private crossing(line: Line, s: number, dir: number): Crossing | null {
    for (const c of this.crossings(line, dir)) if (s < c.to && s >= c.from) return c;
    return null;
  }

  /** Not on the ground that everybody else sees: on a bridge or in a tunnel. */
  private high(line: Line, s: number, dir: number): boolean {
    return line.tunnel === true || this.crossing(line, s, dir) !== null;
  }

  /** Metres from the ground to the road inside a tunnel. Far inside nobody sees it. */
  private deep(line: Line, dir: number, s: number, x: number, z: number): number {
    const d = dir > 0 ? s : line.length - s;
    const n = d < line.length / 2 ? line.a : line.b;
    const { land } = this.world;
    const near = Math.min(d, line.length - d) < DARK && opens(n);
    return near ? Math.min(0, land.ground(n.x, n.z) - land.surface(x, z)) : -14;
  }

  /** Is there anything to drive on at this place? */
  private carries(line: Line, s: number, dir: number): boolean {
    const c = this.crossing(line, s, dir);
    return !c || this.stands(c);
  }

  /** Does this span still lie there? Out of sight all of them do. It belongs to the square of its pier. */
  private stands(c: Crossing): boolean {
    if (c.firm) return true;
    const chunk = this.world.chunkAt(c.px, c.pz);
    if (!chunk) return true;
    const { items } = chunk.data;
    for (let k = 0; k < items.length; k++) {
      const it = items[k]!;
      if (it.arch === ARCH.roadspan && Math.abs(it.x - c.x) < 2 && Math.abs(it.z - c.z) < 2) return chunk.objs[k] !== null;
    }
    return true;
  }

  /** Does a tunnel begin at the end of this piece? */
  private dives(c: Driver): boolean {
    return opens(c.dir > 0 ? c.line.b : c.line.a);
  }

  private see(d: number, pace: number): void {
    if (d >= this.far) return;
    this.far = d;
    this.pace = pace;
  }

  /** Metres along the road to something that lies there, on this piece or on the next one, and in `side` how far to the right of the middle. NaN if it is on neither. */
  private lying(k: number, line: Line, dir: number, s: number): number {
    const at = this.lies[k]!;
    if (at.line === line) {
      this.side = at.off * dir;
      return dir > 0 ? at.s - s : line.length - at.s - s;
    }
    if (line.kind !== 'fast' || at.line.kind !== 'fast') return NaN;
    const n = dir > 0 ? line.b : line.a;
    const way = at.line.a === n ? 1 : at.line.b === n ? -1 : 0;
    if (way === 0) return NaN;
    this.side = at.off * way;
    return line.length - s + (way > 0 ? at.s : at.line.length - at.s);
  }

  /** Looks along a lane, and leaves in `far` and `pace` what is there. */
  private ahead(c: Driver, env: TrafficEnv, off: number): void {
    this.far = Infinity;
    this.pace = 0;
    const { box } = c;
    for (const o of this.list) {
      if (!o.active || o === c) continue;
      const dx = o.box.x - box.x;
      const dz = o.box.z - box.z;
      const f = dx * box.fx + dz * box.fz;
      if (f <= 0 || f > 90 || dx * dx + dz * dz > 8100) continue;
      if (o.box.fx * box.fx + o.box.fz * box.fz < 0.3) continue;
      // On a bend of the road the one in front lies to the side, but its place in the lane says the same.
      const beside = !c.bend && !o.bend && o.line.kind === 'fast' && c.line.kind === 'fast' ? Math.abs(o.off - off) : Math.abs(dx * -box.fz + dz * box.fx - (off - c.off));
      if (beside < c.box.hw + o.box.hw + 0.35) this.see(f - (c.len + o.len) / 2, o.v);
    }
    // The hole, unless it lies far below.
    const hx = env.x - box.x;
    const hz = env.z - box.z;
    const f = hx * box.fx + hz * box.fz;
    const side = Math.abs(hx * -box.fz + hz * box.fx - (off - c.off));
    if (!c.high && f > 0 && f < 110 && side < env.r + box.hw + 0.4 && !(c.s + f > c.line.length && this.dives(c)) && !this.high(c.line, Math.max(0, Math.min(c.line.length, c.s + f)), c.dir)) this.see(f - env.r - c.len / 2 - 1.5, 0);
    // Whatever has come to lie on the road.
    for (let k = 0; k < this.littered; k++) {
      const b = this.litter[k]!;
      const dx = b.x - box.x;
      const dz = b.z - box.z;
      let f = dx * box.fx + dz * box.fz;
      let beside = dx * -box.fz + dz * box.fx + c.off;
      // On a bend only its place on the road says which lane it lies in.
      const way = c.bend ? NaN : this.lying(k, c.line, c.dir, c.s);
      if (!Number.isNaN(way)) {
        f = way;
        beside = this.side;
      }
      // Whoever wants to go to another lane also looks at what lies beside them there.
      const past = off === c.off ? 0 : c.len / 2 + b.hw + b.hd + 1;
      if (f <= -past || f > 90) continue;
      // As wide and as long as it lies there.
      const cos = Math.abs(b.fx * box.fx + b.fz * box.fz);
      const sin = Math.abs(b.fx * box.fz - b.fz * box.fx);
      if (Math.abs(beside - off) < box.hw + b.hw * cos + b.hd * sin + 0.3) this.see(f - c.len / 2 - b.hd * cos - b.hw * sin, 0);
    }
  }

  private drive(c: Driver, dt: number, env: TrafficEnv): void {
    const { world } = this;
    const o = c.obj;
    if (Math.hypot(o.x - env.x, o.z - env.z) > env.range * 1.2 + FURTHER + 20) {
      world.destroy(o);
      return this.release(c);
    }
    c.look -= dt;
    c.v = Math.min(c.v, Math.sqrt(c.vx * c.vx + c.vz * c.vz));
    if (c.high && c.look <= 0) {
      c.look = LOOK;
      if (!c.bend && !this.carries(c.line, c.s, c.dir)) {
        // The bridge has gone from under it.
        this.release(c);
        return this.fall(o, c.vx * 0.7, c.vz * 0.7);
      }
    }
    if (c.way) return this.stopover(c, dt, env);
    let cap = c.line.kind === 'fast' ? this.limit(c) : RAMP;
    // Slowly round the corner to and from the road, and at the pace of the ramp between it and the motorway.
    if (c.bend) cap = c.then === 'road' || (c.then === 'ramp' && c.s <= FOOT) ? WALKING : RAMP;
    this.ahead(c, env, c.off);
    let { far, pace } = this;
    if (!c.bend && c.line.kind === 'fast') {
      this.keep(c, env, far, pace);
      const left = c.line.length - c.s;
      // Are all bridges still there, on this line and on the next one? Whoever cannot stop any more finds out.
      const gone = this.gone(c.line, c.dir, c.s);
      if (gone - c.len / 2 - BRINK < far) {
        far = gone - c.len / 2 - BRINK;
        pace = 0;
      }
      if (c.exit && left < 60) cap = Math.min(cap, RAMP + left * 0.2);
      // Whoever is not beside the last ramp in time stops there.
      if (c.must && c.off < LANES[1] + 1.6) cap = Math.min(cap, Math.sqrt(2 * EASY * Math.max(0, left)));
    }
    if (c.line.kind === 'ramp' && !c.bend) {
      const left = c.line.length - c.s;
      const down = meets(c.dir > 0 ? c.line.b : c.line.a, 'link');
      if (down) cap = Math.min(cap, WALKING + left * 0.16);
      // Through a toll gate at a walk.
      let gate = this.gates.get(c.line);
      if (gate === undefined) this.gates.set(c.line, (gate = toll(c.line)));
      if (gate >= 0) cap = Math.min(cap, TOLL + Math.max(0, Math.abs((c.dir > 0 ? gate : c.line.length - gate) - c.s) - 5) * 0.4);
    }
    // As fast as one may, as slow as one must.
    const room = far - GAP - c.v * TIME * 0.5;
    const safe = room <= 0 ? Math.max(0, pace - 0.5) * (far > GAP ? 1 : 0) : Math.sqrt(pace * pace + 2 * EASY * room);
    const goal = Math.min(cap, safe);
    c.v = goal > c.v ? Math.min(goal, c.v + PULL * dt) : Math.max(goal, c.v - (far < 14 ? HARD : EASY * 1.4) * dt);
    if (c.v < 0.05) c.v = 0;
    c.waits = c.v < 0.4 ? c.waits + dt : 0;
    if (c.waits > GIVEN_UP && (c.line.tunnel ? Math.min(c.s, c.line.length - c.s) > DARK : c.line.kind === 'ramp' && world.hidden(o.x, o.z, o.reach, o.arch.h))) {
      world.destroy(o);
      return this.release(c);
    }
    c.vx = c.box.fx * c.v;
    c.vz = c.box.fz * c.v;
    if (c.v === 0 && c.want === c.off) return;
    this.go(c, dt, env);
  }

  /** As fast as this one wants to go now. */
  private limit(c: Driver): number {
    return this.rush ? Math.min(c.top, CRAWL) : c.top;
  }

  /** Which lane? To the right again as soon as there is room, and to the left past whoever is slower. */
  private keep(c: Driver, env: TrafficEnv, far: number, pace: number): void {
    if (c.line.service && c.rest === 'no' && c.asked !== c.line && !c.exit && c.s < OUT[0]) {
      c.asked = c.line;
      if (c.off === LANES[1] && this.free(c, SHOULDER) && this.rng.chance(LORRIES.has(c.obj.arch.key) ? 0.5 : 0.3)) {
        const place = this.choose(c.line, c.dir, c.obj.arch.key);
        if (place) return this.turnIn(c, place);
      }
    }
    if (c.exit) {
      // First to the right hand lane, then out of it.
      const lane = c.off < LANES[1] - 0.1 ? LANES[1] : c.line.length - c.s < 110 ? SHOULDER : c.off;
      if (c.want === c.off && lane !== c.off && this.free(c, lane)) c.want = lane;
      return;
    }
    if (c.want !== c.off) return;
    const blocked = far < 12 + c.v * 2.2 && pace < this.limit(c) * 0.85;
    if (blocked) {
      for (const lane of ASIDE) {
        // The hard shoulder is for those who would wait there for ever.
        if (lane === c.off || (lane === SHOULDER && c.waits < 5) || Math.abs(lane - c.off) > 4 || !this.free(c, lane)) continue;
        this.ahead(c, env, lane);
        // Not to where something stands that is closer than they can stop.
        if (this.far > far + 18 && (this.pace > 1 || this.far > 16 + (c.v * c.v) / (2 * EASY))) return void (c.want = lane);
      }
    } else if (c.off !== LANES[1] && this.free(c, LANES[1])) {
      this.ahead(c, env, LANES[1]);
      if (this.far > 45 + c.v) c.want = LANES[1];
    }
  }

  /** The halves of a service area, for those who drive along the line and for the others. */
  private readonly halves = new WeakMap<Line, readonly [Half, Half]>();
  private half(line: Line, dir: number): Half {
    let h = this.halves.get(line);
    if (!h) this.halves.set(line, (h = [new Half(line, 1), new Half(line, -1)]));
    return h[dir > 0 ? 0 : 1];
  }

  /** The places of each half never change. */
  private readonly known = new WeakMap<Half, readonly Place[]>();

  /** A place for somebody with such a vehicle, or null if all of them are taken. `there`: for somebody who stands there at once. */
  private choose(line: Line, dir: number, key: ArchKey, there = false): Place | null {
    const half = this.half(line, dir);
    let all = this.known.get(half);
    if (!all) this.known.set(half, (all = places(line, half.side)));
    if (this.count - this.moving >= GUESTS) return null;
    const large = LORRIES.has(key);
    const free = all.filter((p) => !p.taken && !this.list.some((c) => c.active && c.place === p));
    // A coach never fills up here, and a lorry has no room on the far side of the pumps.
    const pumps = key === 'coach' ? [] : free.filter((p) => p.kind === 'fuel' && (!large || p.o < ISLAND) && this.reaches(line, dir, p, all, ARCH[key].d, there));
    if (pumps.length > 0 && this.rng.chance(0.35)) return pumps[0]!;
    const spaces = free.filter((p) => p.kind === (large ? 'lorry' : 'car'));
    return spaces.length > 0 ? this.rng.pick(spaces) : null;
  }

  /** Two places at the pumps lie one behind the other. Can somebody that long get to this one, and does the other one still get away? */
  private reaches(line: Line, dir: number, place: Place, all: readonly Place[], long: number, there: boolean): boolean {
    for (const c of this.list) {
      const p = c.active ? c.place : null;
      if (!p || p === place || p.kind !== 'fuel' || p.o !== place.o || c.line !== line || c.dir !== dir || !all.includes(p)) continue;
      // Nobody gets past the one behind, and nobody appears in the way of the one in front.
      if (p.u < place.u || (there && c.rest !== 'stay') || (c.len + long) / 2 + UP > p.u - place.u) return false;
    }
    return true;
  }

  private turnIn(c: Driver, place: Place): void {
    const [way, stop] = visit(c.line, this.half(c.line, c.dir).side, c.s, c.off, SHOULDER, place);
    Object.assign(c, { way, stop, gone: 0, long: lengthOf(way), place, rest: 'in', let: false });
  }

  /** Somebody who stood there before anybody looked. */
  private settle(c: Driver, env: TrafficEnv, line: Line, dir: number, place: Place, key: Kind, top: number, from: number): void {
    const { rng, world } = this;
    const [way, stop] = visit(line, this.half(line, dir).side, OUT[0], LANES[1], SHOULDER, place);
    const [x, z, dx, dz] = along(way, stop);
    const d = Math.hypot(x - env.x, z - env.z);
    const arch = ARCH[key];
    if (d > env.range + FURTHER || d < env.r + 12 || (from > 0.5 && !world.hidden(x, z, arch.d, arch.h))) return;
    // Something has come to lie there.
    if (world.solids.hit(x, z, arch.w / 2)) return;
    // Or somebody is just driving past.
    if (this.list.some((o) => o.active && o.way && o.rest !== 'stay' && Math.hypot(o.obj.x - x, o.obj.z - z) < (o.len + arch.d) / 2 + 2)) return;
    this.start(c, line, dir, line.length / 2 + place.u, place.o, world.spawn(arch, x, z, Math.atan2(dx, dz), 1, 1, 1, paint(rng, key, 0), State.Driven), top);
    Object.assign(c, { way, stop, gone: stop, long: lengthOf(way), place, rest: 'in', v: 0 });
    c.obj.riders = aboard(rng, key);
    this.pose(c, x, z, dx, dz);
  }

  /** From the hard shoulder to a place of a service area, and back to it once everybody is on board again. */
  private stopover(c: Driver, dt: number, env: TrafficEnv): void {
    const o = c.obj;
    if (c.waits > GIVEN_UP && this.world.hidden(o.x, o.z, o.reach, o.arch.h)) {
      // Something has come to lie in the way for good.
      this.world.destroy(o);
      return this.release(c);
    }
    if (c.rest === 'stay') {
      c.v = c.vx = c.vz = 0;
      if ((c.stays -= dt) > 0 || this.stopovers.away(o)) return;
      if (!this.clear(c, env)) {
        c.stays = 0.4;
        c.waits += 0.4;
        return;
      }
      c.waits = 0;
      c.rest = 'out';
      o.idle = false;
      this.world.stage.moved(o);
    }
    const left = c.long - c.gone;
    // Slower and slower on the way in, and faster and faster on the way out.
    let cap = INSIDE + Math.max(0, OUT[1] - OUT[0] - c.gone, LOOKS - 6 - left) * 0.3;
    if (c.rest === 'in') {
      const to = c.stop - c.gone;
      if (to < 0.12) {
        c.rest = 'stay';
        c.stays = this.rng.range(5, 9);
        c.waits = 0;
        c.v = c.vx = c.vz = 0;
        o.idle = true;
        this.world.stage.moved(o);
        this.stopovers.arrive(this.half(c.line, c.dir), c.place!, o, c.len);
        return;
      }
      cap = Math.min(to < 16 ? CAREFUL : cap, 0.15 + Math.sqrt(2 * SOFT * to));
    } else {
      if (c.gone < c.stop + 12) cap = CAREFUL;
      if (!c.let) {
        if (left < LOOKS) c.let = this.free(c, SHOULDER);
        // Whoever finds no gap waits at the end of the lane.
        if (!c.let) cap = Math.min(cap, Math.sqrt(2 * SOFT * Math.max(0, left - LOOKS + 6)));
      }
    }
    const room = this.room(c, env, 4 + (c.v * c.v) / (2 * SOFT) + c.v) - 1.2;
    const goal = Math.min(cap, room <= 0 ? 0 : Math.sqrt(2 * SOFT * room));
    c.v = goal > c.v ? Math.min(goal, c.v + PULL * dt) : Math.max(goal, c.v - (room < 3 ? HARD : EASY * 1.6) * dt);
    if (c.v < 0.05) c.v = 0;
    c.waits = c.v < 0.4 ? c.waits + dt : 0;
    c.gone += c.v * dt;
    if (c.gone >= c.long) {
      // Back on the motorway, on its hard shoulder.
      Object.assign(c, { way: null, place: null, rest: 'no', s: BACK[1], off: SHOULDER, want: SHOULDER, let: false });
      const [x, z, dx, dz] = ride(c.line, c.dir, c.s, c.off);
      return this.pose(c, x, z, dx, dz);
    }
    const [x, z, dx, dz] = along(c.way!, c.gone);
    const [off, s] = locate(c.line.pts, x, z);
    c.s = c.dir > 0 ? s : c.line.length - s;
    c.off = off;
    c.want = c.let ? SHOULDER : off;
    if (c.v > 0) this.pose(c, x, z, dx, dz);
  }

  /** Metres along its way that are free in front of somebody at a service area, as far as `far`. */
  private room(c: Driver, env: TrafficEnv, far: number): number {
    const front = c.len / 2;
    for (let d = 0.6; d < far; d += 1.4) {
      if (c.gone + front + d > c.long) break;
      const [x, z] = along(c.way!, c.gone + front + d);
      if (Math.hypot(x - env.x, z - env.z) < env.r + c.box.hw + 1) return d;
      for (const o of this.list) if (o !== c && o.active && sunk(o.box, x, z, c.box.hw + 0.3) > 0) return d;
      for (let k = 0; k < this.littered; k++) if (sunk(this.litter[k]!, x, z, c.box.hw + 0.2) > 0) return d;
      for (const w of this.stopovers.people.list) {
        if (!w.active) continue;
        const [ax, az] = [w.obj.x - x, w.obj.z - z];
        if (ax * ax + az * az < (c.box.hw + 0.5) * (c.box.hw + 0.5)) return d;
      }
    }
    return Infinity;
  }

  /** May it set out from its place: is nobody on the way who would have to brake? */
  private clear(c: Driver, env: TrafficEnv): boolean {
    if (this.room(c, env, 9) < Infinity) return false;
    for (const o of this.list) {
      if (!o.active || o === c || !o.way || o.rest === 'stay' || o.line !== c.line || o.dir !== c.dir) continue;
      const behind = o.long - o.gone - (c.long - c.gone);
      // Those who are on the same lane out, and those who still come along the one that leads in.
      if (behind > -8 && behind < 26 && (o.rest === 'out' || (c.place!.kind === 'fuel') === (o.place!.kind === 'fuel'))) return false;
    }
    return true;
  }

  /** Nobody beside, and nobody who comes from behind much faster. */
  private free(c: Driver, off: number): boolean {
    for (const o of this.list) {
      // Whoever is on the next piece of the road, or on the one before, counts as well, and whoever comes from a ramp.
      const comes = o.then === 'fast';
      if (!o.active || o === c || (o.line.kind !== 'fast' && !comes) || o.box.fx * c.box.fx + o.box.fz * c.box.fz < 0.3) continue;
      if (comes ? SHOULDER - off > 2.6 : Math.min(Math.abs(o.off - off), Math.abs(o.want - off)) > 2.6) continue;
      const d = (o.box.x - c.box.x) * c.box.fx + (o.box.z - c.box.z) * c.box.fz;
      if (Math.abs(d) < (o.len + c.len) / 2 + 3 || (d < 0 && -d < (o.v - c.v) * 3 + (o.len + c.len) / 2 + 4)) return false;
    }
    return true;
  }

  private go(c: Driver, dt: number, env: TrafficEnv): void {
    const by = c.v * dt;
    const side = Math.min(SIDEWAYS, 0.4 + c.v * 0.12) * dt;
    c.off += Math.max(-side, Math.min(side, c.want - c.off));
    if (c.bend) {
      c.bent += by;
      const total = lengthOf(c.bend);
      if (c.bent >= total) return this.arrive(c, env);
      const [x, z, dx, dz] = along(c.bend, c.bent);
      c.high = false;
      return this.pose(c, x, z, dx, dz);
    }
    c.s += by;
    if (c.line.kind === 'fast') this.ask(c);
    else if (meets(c.dir > 0 ? c.line.b : c.line.a, 'link') && c.line.length - c.s < 9) {
      if (this.joins(c)) return;
      c.s = Math.min(c.s, c.line.length - 8.5);
      c.v = 0;
    } else if (c.line.kind === 'ramp' && meets(c.dir > 0 ? c.line.b : c.line.a, 'fast')) {
      const n = c.dir > 0 ? c.line.b : c.line.a;
      let left = this.mouths.get(c.line);
      if (left === undefined) this.mouths.set(c.line, (left = this.meet(c.line, c.line.a === n ? 1 : -1, SHOULDER)));
      if (c.line.length - c.s < left) {
        if (this.merges(c, n)) return;
        c.s = c.line.length - left;
        c.v = 0;
      }
    }
    if (c.must && c.s >= c.line.length && c.line.kind === 'fast' && c.off < LANES[1] + 1.6) {
      // Everybody has to leave here, but somebody is still beside it.
      c.s = c.line.length - 0.01;
      c.v = 0;
    }
    if (c.s >= c.line.length && !this.next(c)) {
      this.world.destroy(c.obj);
      return this.release(c);
    }
    // It turns off here, and the bend begins right where it is.
    if (c.bend) return;
    const [x, z, dx, dz] = ride(c.line, c.dir, c.s, c.off);
    const slant = c.v > 0.5 ? Math.max(-0.12, Math.min(0.12, (c.want - c.off) * 0.1)) : 0;
    const n = Math.sqrt(1 + slant * slant);
    this.pose(c, x, z, (dx - dz * slant) / n, (dz + dx * slant) / n);
  }

  /** Is there a ramp on the right at the end of this line, and does this driver take it? */
  private ask(c: Driver): void {
    if (c.asked === c.line || c.line.length - c.s > 220) return;
    c.asked = c.line;
    c.exit = null;
    const n = c.dir > 0 ? c.line.b : c.line.a;
    const must = !c.line.last && onward(n, c.line)?.last === true;
    const [, , dx, dz] = ride(c.line, c.dir, c.line.length, 0);
    for (const r of n.lines) {
      if (r.kind !== 'ramp') continue;
      const [px, pz] = along(r.pts, r.a === n ? Math.min(60, r.length) : Math.max(0, r.length - 60));
      const ahead = (px - n.x) * dx + (pz - n.z) * dz;
      if (ahead > 0 && (px - n.x) * -dz + (pz - n.z) * dx > 0 && (must || this.rng.chance(LEAVE))) c.exit = r;
    }
    c.must = must && c.exit !== null;
  }

  /** On to the next line. */
  private next(c: Driver): boolean {
    const n = c.dir > 0 ? c.line.b : c.line.a;
    const over = c.s - c.line.length;
    if (c.line.kind === 'fast' && c.exit && c.off > LANES[1] + 1.5) {
      const r = c.exit;
      const dir = r.a === n ? 1 : -1;
      // The ramp begins in the middle of the motorway on the plan. Its asphalt comes out of the hard shoulder.
      const at = this.meet(r, dir, c.off);
      c.must = false;
      c.line = r;
      c.dir = dir;
      const [x, z, dx, dz] = ride(r, dir, at, 0);
      c.bend = curve(c.box.x, c.box.z, c.box.fx, c.box.fz, x, z, dx, dz, 1);
      c.bent = 0;
      c.then = 'ramp';
      c.s = at;
      c.off = c.want = 0;
      return true;
    }
    c.exit = null;
    const l = c.line.kind === 'ramp' ? n.lines.find((q) => q.kind === 'ramp' && q !== c.line) : onward(n, c.line);
    if (!l || (l.kind === 'ramp' && (meets(n, 'link') || meets(n, 'fast')))) return false;
    c.line = l;
    c.dir = l.a === n ? 1 : -1;
    c.s = over;
    c.asked = null;
    c.high = l.kind === 'fast' && this.high(l, over, c.dir);
    return true;
  }

  /** Metres along a ramp to where it lies as far from the motorway as this. */
  private meet(r: Line, dir: number, off: number): number {
    const n = dir > 0 ? r.a : r.b;
    const l = n.lines.filter((q) => q.kind === 'fast');
    for (let s = 10; s < r.length * 0.7; s += 5) {
      const [x, z] = along(r.pts, dir > 0 ? s : r.length - s);
      if (Math.min(...l.map((q) => away(q.pts, x, z))) > off) return s + 14;
    }
    return r.length * 0.5;
  }

  /** From a ramp onto the hard shoulder, if nobody drives there. From there it goes left as soon as there is room. */
  private merges(c: Driver, n: Node): boolean {
    const { box } = c;
    if (!c.into) {
      for (const l of n.lines) {
        if (l.kind !== 'fast') continue;
        // The carriageway that runs the same way as the ramp and ends where it does.
        const dir = l.b === n ? 1 : -1;
        const [, , dx, dz] = ride(l, dir, l.length, 0);
        if (dx * box.fx + dz * box.fz < 0.5) continue;
        let s = l.length;
        for (let least = Infinity, at = l.length; at > 0; at -= 4) {
          const [x, z] = ride(l, dir, at, SHOULDER);
          const d = Math.hypot(x - box.x, z - box.z);
          if (d > least) break;
          least = d;
          s = at;
        }
        c.into = l;
        c.intoDir = dir;
        c.intoS = Math.min(l.length - 1, s + MERGE);
      }
      if (!c.into) return false;
    }
    const [x, z, dx, dz] = ride(c.into, c.intoDir, c.intoS, SHOULDER);
    for (const o of this.list) {
      if (!o.active || o === c) continue;
      if (o.into === c.into && o.then === 'fast' && o.bend && o.intoDir === c.intoDir) return false;
      // By its place and not by its line: it may still be on the piece before.
      if (o.line.kind !== 'fast' || o.box.fx * dx + o.box.fz * dz < 0.3 || Math.min(Math.abs(o.off - SHOULDER), Math.abs(o.want - SHOULDER)) > 2.6) continue;
      const d = (o.box.x - x) * dx + (o.box.z - z) * dz;
      if (Math.abs((o.box.x - x) * -dz + (o.box.z - z) * dx) > 12) continue;
      if (d < (o.len + c.len) / 2 + 4 && -d < (o.len + c.len) / 2 + 6 + MERGE + Math.max(0, o.v - c.v) * 3) return false;
    }
    c.bend = curve(box.x, box.z, box.fx, box.fz, x, z, dx, dz, 1);
    c.bent = 0;
    c.then = 'fast';
    return true;
  }

  /** The end of a bend: on along the ramp or the motorway, or into the traffic of the road. */
  private arrive(c: Driver, env: TrafficEnv): void {
    if (c.then === 'road') {
      const e = this.entry(c.line, c.len);
      if (e && this.traffic.join(c.obj, e, c.v)) return this.release(c);
      // Somebody was quicker. It waits where it is, and asks again.
      c.bent = lengthOf(c.bend!);
      c.v = 0;
      if (Math.hypot(c.obj.x - env.x, c.obj.z - env.z) < env.range) return;
      this.world.destroy(c.obj);
      return this.release(c);
    }
    c.bend = null;
    if (c.then === 'fast') {
      c.line = c.into!;
      c.dir = c.intoDir;
      c.s = c.intoS;
      c.off = c.want = SHOULDER;
      c.into = c.then = c.asked = c.exit = null;
    }
  }

  /** Where the traffic takes over from a ramp: the road that goes on to the right. The middle of a vehicle of this length is there. */
  private entry(r: Line, len: number): { line: Line; dir: number; s: number } | null {
    const n = road(r);
    const [, , dx, dz] = along(r.pts, r.a === n ? 0 : r.length);
    const f = r.a === n ? -1 : 1;
    let best: { line: Line; dir: number; s: number } | null = null;
    let most = 0.5;
    for (const l of n.lines) {
      if (l.kind !== 'link') continue;
      const dir = l.a === n ? 1 : -1;
      const [, , ux, uz] = ride(l, dir, 0, 0);
      const right = (dx * f * uz - dz * f * ux);
      if (right > most) [best, most] = [{ line: l, dir, s: 9 + len / 2 }, right];
    }
    return best;
  }

  /** Into the road at the end of a ramp, if nobody comes. */
  private joins(c: Driver): boolean {
    const e = this.entry(c.line, c.len);
    if (!e) return false;
    const [x, z, dx, dz] = this.traffic.lane(e, c.obj.arch.w * c.obj.sx);
    const { probe } = this;
    // Whoever has waited for long takes a smaller gap, and those who come have to brake.
    const behind = Math.max(4, 14 - Math.max(0, c.waits - 5));
    const by = (behind - 3) / 2;
    Object.assign(probe, { x: x - dx * by, z: z - dz * by, fx: dx, fz: dz, hw: 1.6, hd: (c.len + behind + 3) / 2 });
    if (this.traffic.touching(probe) > 0) return false;
    c.bend = curve(c.box.x, c.box.z, c.box.fx, c.box.fz, x, z, dx, dz, 1);
    c.bent = 0;
    c.then = 'road';
    return true;
  }

  /** Drivers in the traffic who come past a ramp that leads up. Some of them take it. */
  private takeIn(): void {
    for (const t of this.traffic.cars) {
      if (!t.active || t.turn >= 0 || t.visit || t.duty || t.hunter || t.route || t.tow || t.line.kind !== 'link' || t.v < 2) continue;
      const left = t.line.length - t.s;
      if (left > 14 || left < 6 || t.lane !== t.line.lanes - 1 || !FLEET.some(([key]) => key === t.obj.arch.key)) continue;
      const n = t.ahead;
      const r = n.lines.find((q) => q.kind === 'ramp');
      const c = r && this.list.find((k) => !k.active);
      if (!r || !c || !this.up(r, n) || !this.rng.chance(ENTER * 0.5)) continue;
      const dir = r.a === n ? 1 : -1;
      const [x, z, dx, dz] = ride(r, dir, FOOT, 0);
      // Only to the right: nobody crosses the road for it.
      if ((x - t.obj.x) * -t.box.fz + (z - t.obj.z) * t.box.fx < 2) continue;
      const o = t.obj;
      const v = Math.min(t.v, WALKING);
      this.traffic.release(t);
      o.state = State.Driven;
      this.start(c, r, dir, FOOT, 0, o, FLEET.find(([key]) => key === o.arch.key)![2]);
      c.v = v;
      Object.assign(c.box, { x: t.box.x, z: t.box.z, fx: t.box.fx, fz: t.box.fz, hw: t.box.hw, hd: t.box.hd });
      c.vx = c.box.fx * v;
      c.vz = c.box.fz * v;
      c.bend = curve(o.x, o.z, t.box.fx, t.box.fz, x, z, dx, dz, 1);
      c.then = 'ramp';
    }
  }

  /** Does this ramp lead onto the motorway, away from the road, on the right hand side of those who drive there? */
  private up(r: Line, n: Node): boolean {
    const m = rampEnd(r, 'fast');
    if (!m) return false;
    const [x, z] = along(r.pts, r.length / 2);
    const dx = m.x - n.x;
    const dz = m.z - n.z;
    // The motorway lies to the left of somebody who drives up here.
    const l = m.lines.find((q) => q.kind === 'fast');
    if (!l) return false;
    const [px, pz] = along(l.pts, l.a === m ? Math.min(40, l.length) : Math.max(0, l.length - 40));
    return dx * (z - n.z) - dz * (x - n.x) !== 0 && (px - x) * -dz + (pz - z) * dx < 0;
  }

  private pose(c: Driver, x: number, z: number, fx: number, fz: number): void {
    const { obj: o, box: b } = c;
    if (!c.bend && c.line.kind === 'fast') c.high = this.high(c.line, c.s, c.dir);
    else c.high = false;
    o.x = x;
    o.z = z;
    const yaw = Math.atan2(fx, fz);
    o.qx = o.qz = 0;
    o.qy = Math.sin(yaw / 2);
    o.qw = Math.cos(yaw / 2);
    o.y = !c.high ? 0 : c.line.tunnel ? this.deep(c.line, c.dir, c.s, x, z) : Math.max(0, HIGH - this.world.land.surface(x, z));
    b.x = x;
    b.z = z;
    b.fx = fx;
    b.fz = fz;
    b.hw = (o.arch.w * o.sx) / 2;
    b.hd = c.len / 2;
    c.vx = fx * c.v;
    c.vz = fz * c.v;
    this.world.stage.moved(o);
  }
}
