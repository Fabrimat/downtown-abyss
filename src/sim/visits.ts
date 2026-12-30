/**
 * Cars that turn in from the road: to a space of a car park or to a pump. The driver chooses a free place before the
 * way in, and only one that can be left again. In the yard the car follows a way that was worked out beforehand
 * (`ways.ts`), stands for a while, and comes out again when there is a gap on the road.
 *
 * Everybody turns in from their own side of the road and back into it, so nobody ever crosses those who come the other
 * way. In each yard only one of them moves at a time. A place belongs to a visit from the moment somebody heads for
 * it, and is free again as soon as the visit is over, for whatever reason.
 */
import { Rng, hash } from '../core/rng';
import { nearest } from './around';
import { Box, depth } from './boxes';
import { DOOR, wayIn, wayOut } from './outings';
import type { People, Walker } from './people';
import { atEnd, type Drive } from './plan/drives';
import type { Line, Node } from './plan/net';
import { KINDS, places, type Need, type Stand, type Yard } from './plan/stands';
import { laneAt, ride } from './plan/streets';
import { saddled } from './saddles';
import type { Car, Guest, TrafficEnv } from './traffic';
import { Pilot, Traveller, gateOf, reach, type Gate, type Way } from './ways';
import type { Pose } from './steering';
import type { Trams } from './trams';
import { State, type Obj, type World } from './world';

/** How much of the traffic may be in the yards. */
const PART = 0.16;
/** Everybody turns in where it can be seen, so many metres around the picture count as well, and so many more may be in yards for that. */
const CLOSE = 20;
const MORE = 2;
/** How much a driver at a junction prefers a road with such a yard. Straight on is worth 0.55. */
const LURE = 1.3;
/** Metres before the way in at which the search for a place begins, and the seconds that it takes. */
const EARLY = 45;
const MULL = 0.4;
/** Places that a driver thinks about before giving up. */
const TRIES = 4;
/** Metres per second on the way in, inside, in reverse, and when the hole is close. */
const TURNING = 2.6;
const INSIDE = 2.6;
const REVERSE = 1.6;
const HURRY = 4;
/** The same for a lorry where it is a long way straight on to its dock, and how it slows down before the bend. A pier would take it most of a minute. */
const BRISK = 5;
const BRAKES = 1.5;
/** Metres from the road before it drives like that: all of it has left the pavement by then. */
const THROUGH = 12;
/** Seconds that somebody stops on the road for people in front of the way in. After that it drives on. */
const PATIENT = 6;
/** Seconds after which people on a full pavement let it in, see people.ts. From then on it only counts who is in front of it, or will be so soon. */
const POLITE = 2.5;
const ABOUT = 0.6;
/** Metres that stay free on both sides of a vehicle that crosses the pavement, and the seconds from now in which one as long as this crosses it. */
const BESIDE = 1.2;
const SOON = [0.6, 3.4] as const;
const USUAL = 4.5;
/** The same for the path of those on bicycles, who are faster than anybody on foot, and the metres that a bicycle needs beside the car. */
const CYCLING = [0.2, 3.8] as const;
const BICYCLE = 1.1;
/** Seconds at the edge of the pavement after which a driver no longer waits for all of it to be free, only for those in front of the car. */
const PUSHY = 10;
/** Seconds that somebody waits for a gap until others let them in, for how long they do that, and the same again after so many. */
const ASKS = 10;
const LETS = 40;
const ROUND = 60;
/** Metres before a way out at which they stop for that. */
const HOLDS = 7;
/** Half the width of whatever comes along another lane, and the seconds and metres to it that a driver wants who swings out into that lane. */
const HALF = 1;
const SEEN = 3.2;
const SPARE = 4;
/** The same for somebody who stands and waits. */
const HELD = 0.5;
/** Below this speed those on the road are a queue. */
const CREEP = 5;
/** Seconds between two looks for a way out, and how many there are before the car simply stays. */
const AGAIN = 4;
/** Metres past the line where it waits, from and to, where a car that has to stand looks again. */
const STEPS = [0.3, 1.4] as const;
/** Metres per second at which a bicycle that lies in the way is pulled aside, as on the road. */
const PULL = 3.4;
const LOOKS = 20;
/** Metres around the hole in which nobody turns in, and in which those inside want to get out, besides half of its radius: more than people run at. */
const WARY = 17;
const FRIGHT = 13;
/** How far the car may be from where it was expected, in metres and in radians, before the way is worked out again. */
const EXACT = 0.01;
const STRAIGHT = 0.002;
/** Metres that somebody who goes into a shop keeps their middle away from whatever stands. */
const CLEAR = 0.3;
/** Ways that are remembered, and the seconds for which nobody looks again after something stood in every one of them. */
const KNOWN = 600;
const SHUT = 10;

/** What is known about the way into a place or out of it, for one size of car. */
interface Memory {
  way: Way | null;
  /** There is none before this time. */
  shut: number;
}

/** Coming along the road, turning in, standing there, and on the way out. */
type Phase = 'come' | 'in' | 'stay' | 'go';

/** Cars in a yard are on no road. Nobody on a real one ever finds them there. */
const NOBODY: Node[] = [-1, -2].map((id) => ({ id, x: 1e9, z: 1e9, lines: [] }));
export const NOWHERE: Line = { id: -1, a: NOBODY[0]!, b: NOBODY[1]!, pts: [0, 0, 0, 1], length: 1, kind: 'link', half: 4, lanes: 1, open: false, right: null, left: null };

export class Visit {
  phase: Phase = 'come';
  stand: Stand | null = null;
  /** The way that it is on, or is going to take. */
  way: Way | null = null;
  readonly road = new Traveller();
  /** A place is chosen, there is a way to it, and one out of it. */
  ready = false;
  /** The nose fits in first, but would not get out again. */
  tail = false;
  tried = 0;
  /** Seconds left in the place, or until the next look for a way out. */
  timer = 0;
  looks = 0;
  /** Seconds at the edge of the road or of the pavement. */
  waits = 0;
  /** A queue stands right across the way out, and the seconds in which there was room and somebody could have let it in. */
  shut = false;
  lent = 0;
  /** It has got the gap it was waiting for. */
  off = false;
  /** Something has pushed it off its way. */
  astray = false;
  /** Who stands beside the car while it fills up, or has gone for a walk while it is parked, and who that was when they got out. */
  driver: Walker | null = null;
  who = 0;
  /** How many got out in a space, and get in again before it leaves. */
  aside = 0;
  /** The driver has looked for a way out and found none. */
  refused = false;
  /** The hole is close. */
  afraid = false;
  readonly pilot: Pilot;
  readonly gateIn: Gate;
  readonly gateOut: Gate;
  /** Metres along the road from the way out to its nose when it is back in the lane. */
  readonly end: number;
  /** How far it swings out onto the road: metres from the middle, and less than nothing on the side of those who come the other way. */
  readonly edge: number;

  constructor(
    readonly car: Car,
    readonly yard: Yard,
    readonly into: Drive,
    readonly out: Drive,
    /** Metres along the road, in the direction of the car, at which it leaves the lane. */
    readonly at: number,
    blocked: (b: Box) => boolean,
  ) {
    const { body, wide, len: long } = car;
    this.pilot = new Pilot(yard, { body, wide, long }, blocked);
    this.gateIn = gateOf(into);
    this.gateOut = gateOf(out);
    // Where it is back in its lane, with its whole length. Two wheels need less than four, and a lorry all of it.
    this.end = (long > USUAL + 0.2 ? Pilot.behind(body) + 0.25 : Math.min(6, Pilot.behind(body))) + long / 2;
    this.edge = out.line.half - reach(out, { body, wide, long });
  }

  /** Off the road. */
  get inside(): boolean {
    return this.phase !== 'come';
  }

  get moving(): boolean {
    return this.phase === 'in' || this.phase === 'go';
  }

  /** Where it crosses the pavement on the way that it is on now. */
  get over(): Gate | null {
    if (this.phase === 'in' || this.asks) return this.gateIn;
    return this.phase === 'go' ? this.gateOut : null;
  }

  /** It has waited at the way in for a while, and people let it in. It drives on soon if they do not. */
  get asks(): boolean {
    return this.phase === 'come' && this.waits > POLITE;
  }

  /** It goes on across the pavement, and does not come to a halt before it. */
  get bound(): boolean {
    return this.phase === 'in' || this.off;
  }
}

/** Metres before the way in at which a driver at this speed has to have a place, to slow down gently. */
const latest = (v: number): number => (v * v) / 6 + 2;

export class Visits {
  readonly list: Visit[] = [];
  people: People | null = null;
  /** Everybody on the road who is no car. */
  guests: readonly Guest[] = [];
  trams: Trams | null = null;
  /** Number of a block that everybody leaves and nobody turns into: an alarm rings there. */
  alarmed = NaN;
  private readonly rng: Rng;
  private readonly spot = new Box();
  private env!: TrafficEnv;
  private most = 0;
  /** Those who have been in a yard, or have thought better of it, and the road on which that was. */
  private readonly past = new WeakMap<Car, Line>();
  private readonly known = new Map<string, Memory>();
  /** The last step in which somebody searched for a way, and whether another one had to wait then. */
  private searched = -1;
  private waiting = false;

  constructor(
    private readonly world: World,
    private readonly cars: readonly Car[],
    private readonly sinks: (b: Box, env: TrafficEnv) => boolean,
    private readonly shove: (o: Obj, vx: number, vz: number) => void,
  ) {
    this.rng = new Rng(hash(world.seed, 4711));
  }

  /** Once per step, before anybody drives. */
  update(env: TrafficEnv, target: number): void {
    this.env = env;
    this.most = Math.max(1, Math.round(target * PART));
    const { list } = this;
    for (let k = list.length - 1; k >= 0; k--) {
      const v = list[k]!;
      // Eaten, pushed away, given up, or somebody else by now.
      if (v.car.active && v.car.visit === v) continue;
      // Whoever filled it up walks home.
      if (v.driver && this.waits(v)) this.people!.forget(v.driver);
      list[k] = list[list.length - 1]!;
      list.pop();
    }
    // One after the other they look again: a yard further on may have come into the picture since they came into this road.
    const c = this.cars[env.tick % this.cars.length];
    if (c?.active && c.turn < 0 && !c.visit && c.scouted === c.line && c.crash <= 0 && c.stop === Infinity && this.past.get(c) !== c.line) this.scout(c, env, true);
    // Whoever stands and waits for a way comes first.
    const { waiting } = this;
    this.waiting = false;
    if (waiting) return;
    for (const v of list) {
      if (v.phase !== 'come' || v.ready || v.at - v.car.s > EARLY) continue;
      this.think(v);
      break;
    }
  }

  /** Does this car ever turn in, and may one more of them do it now? Nobody gets out of a yard again with something behind them. */
  private willing(c: Car): boolean {
    return this.list.length < this.most + MORE && !c.tow && !c.hunter && !c.duty && !c.route;
  }

  /** How much better a road looks to somebody who chooses between two at a junction: is there a yard that can be seen? */
  lure(c: Car, line: Line, dir: number): number {
    if (!this.willing(c)) return 0;
    for (const d of this.world.cutter.drives(line)) {
      if (d.way === 'out' || d.side !== dir || atEnd(d) || d.block === this.alarmed) continue;
      const yard = this.world.cutter.yard(d);
      if (yard && !this.world.hidden(yard.x, yard.z, CLOSE, 1) && !this.near(yard.x, yard.z, WARY, this.env) && this.vacant(yard, c)) return LURE;
    }
    return 0;
  }

  /** Somebody has just come into this road. Is there a yard to turn into? With `seen` only one that can be seen counts. */
  scout(c: Car, env: TrafficEnv, seen = false): void {
    if (!this.willing(c) || c.lane !== c.line.lanes - 1) return;
    const drives = this.world.cutter.drives(c.line);
    for (const d of drives) {
      if (d.way === 'out' || d.side !== c.dir || atEnd(d)) continue;
      const at = (d.side > 0 ? d.s : c.line.length - d.s) - Pilot.before(c.body);
      if (at - c.s < latest(c.v) + c.v * MULL || d.block === this.alarmed) continue;
      const yard = this.world.cutter.yard(d);
      const free = yard && this.vacant(yard, c);
      if (!yard || !free) continue;
      if (this.world.hidden(yard.x, yard.z, CLOSE, 1) && (seen || this.list.length >= this.most || !this.rng.chance(KINDS[free.kind].share))) continue;
      const out = drives.find((o) => o.block === d.block && o.way !== 'in' && o.side === c.dir && !atEnd(o) && yard.drives.some((q) => q.s === o.s && q.line.id === o.line.id));
      if (!out || this.near(yard.x, yard.z, WARY, env) || !this.stands(yard.needs)) continue;
      const v: Visit = new Visit(c, yard, d, out, at, (b) => this.blocked(b, c));
      c.visit = v;
      this.list.push(v);
      return;
    }
  }

  /** Chooses a place, looks for a way to it, and for one out of it. One thing at a time. */
  private think(v: Visit): void {
    const { car: c, pilot } = v;
    if (!v.stand) {
      v.stand = v.tried++ < TRIES ? this.choose(v) : null;
      v.way = null;
      v.tail = v.stand !== null && KINDS[v.stand.kind].tail;
      if (!v.stand) this.drop(v);
      return;
    }
    const s = v.stand;
    if (!v.way) {
      const [x, z, fx, fz] = ride(c.line, c.dir, v.at, laneAt(c.line, c.lane));
      const from = { x, z, fx, fz };
      const way = this.recall(v, v.tail ? 'tail' : 'nose', from, () => pilot.enter(from, v.into, s, v.tail ? 'tail' : 'nose'));
      if (way === undefined) return;
      v.way = way;
      if (way) return;
      if (s.kind === 'space' && !v.tail) v.tail = true;
      else v.stand = null;
      return;
    }
    const f = v.way.tail ? -1 : 1;
    const from = { x: s.x, z: s.z, fx: s.fx * f, fz: s.fz * f };
    const out = this.recall(v, f > 0 ? 'out' : 'ahead', from, () => pilot.leave(from, v.out, s));
    if (out === undefined) return;
    if (out) v.ready = true;
    else if (s.kind === 'space' && !v.way.tail) {
      v.way = null;
      v.tail = true;
    } else v.stand = null;
  }

  /**
   * A way that is already known, if it is still free, or else a search for one, over several steps if it takes long.
   * Only one car searches in each step of the game: undefined means that it is not done yet, or not its turn.
   */
  private recall(v: Visit, kind: 'nose' | 'tail' | 'out' | 'ahead' | null, from: Pose, search: () => Way | null): Way | null | undefined {
    const { env, known } = this;
    const { pilot } = v;
    const leaving = kind === 'out' || kind === 'ahead';
    const d = leaving ? v.out : v.into;
    const key = kind && this.name(v, kind);
    const m = key ? known.get(key) : undefined;
    if (m?.way && pilot.open(m.way, d, v.stand!, leaving)) return m.way;
    if (m && env.time < m.shut) return null;
    if (this.searched === env.tick) {
      this.waiting = true;
      return undefined;
    }
    this.searched = env.tick;
    const way = pilot.step(`${v.stand?.id}${v.phase} ${kind} ${from.x} ${from.z} ${from.fx} ${from.fz}`, search);
    // On the road the next step belongs to it anyway.
    if (way === undefined && v.phase !== 'come') this.waiting = true;
    if (!key || way === undefined) return way;
    if (known.size >= KNOWN) known.clear();
    known.set(key, { way: way ?? m?.way ?? null, shut: way ? 0 : pilot.hindered || m?.way ? env.time + SHUT : Infinity });
    return way;
  }

  /** Any place in the yard that is large enough and that nobody stands in or is on the way to. */
  private choose(v: Visit): Stand | null {
    const { car: c, yard } = v;
    const free = places(yard, c.len, c.wide).filter((s) => {
      // The bay of a coach stays free for one.
      if (s.kind === 'coach' || this.claimed(s) || (s.need && !this.stand(s.need))) return false;
      Object.assign(this.spot, { x: s.x, z: s.z, fx: s.fx, fz: s.fz, hw: c.wide / 2 + 0.05, hd: c.len / 2 + 0.05 });
      return !this.blocked(this.spot, c);
    });
    return free.length > 0 ? this.rng.pick(free) : null;
  }

  /** A place for this one that nobody is on the way to, if there is any. */
  private vacant(y: Yard, c: Car): Stand | undefined {
    return places(y, c.len, c.wide).find((s) => s.kind !== 'coach' && !this.claimed(s));
  }

  private claimed(s: Stand): boolean {
    for (const o of this.list) if (o.stand?.id === s.id) return true;
    return false;
  }

  /** Metres until somebody on the road stops to let a car out of a yard. Not at once, and not for ever. */
  lets(c: Car, front: number): number {
    let gap = Infinity;
    for (const v of this.list) {
      if (v.phase !== 'go' || c.line !== v.out.line) continue;
      const against = c.dir !== v.out.side;
      if (against && !this.sweeps(v, c)) continue;
      // It needs the lane of those who come the other way until it is back in its own. The others only stop when somebody came along
      // while it was already on its way out, or when it has waited for long enough.
      if (v.off) {
        if (!against && v.car.lost < 1) continue;
      } else if (v.shut) {
        // In front of a queue that stands there anyway nobody loses anything by keeping the way out clear. The other side need not wait for that.
        if (against) continue;
      } else if (v.waits < ASKS || v.lent % ROUND > LETS) continue;
      const left = (c.dir > 0 ? v.out.s : c.line.length - v.out.s) - (against ? v.end + 1 : HOLDS) - front;
      // Whoever is past that place, or cannot stop any more, drives on.
      if (left > (c.v * c.v) / 14 - 0.5) gap = Math.min(gap, Math.max(0, left));
    }
    return gap;
  }

  /** On the road before the way in: the speed for it, or 0 while it has to wait. Infinity when it simply drives on. */
  approach(c: Car, v: Visit, dt: number): number {
    const left = v.at - c.s;
    if (c.line !== v.into.line || c.dir !== v.into.side || c.aside || c.crash > 0 || left < -0.01 || (!v.ready && left < latest(c.v))) return this.drop(v);
    if (left > 5) return Math.sqrt(TURNING * TURNING + 2 * 2.2 * (left - 0.5));
    if (v.yard.block === this.alarmed || this.near(v.yard.x, v.yard.z, FRIGHT, this.env) || !this.stands(v.yard.needs) || (v.stand?.need && !this.stand(v.stand.need))) return this.drop(v);
    if (!this.busy(v) && this.pavement(v, v.gateIn, v.asks) && this.cyclists(v, v.gateIn)) return TURNING;
    v.waits += dt;
    return v.waits > PATIENT ? this.drop(v) : Math.sqrt(2 * 4 * Math.max(0, left - 0.1));
  }

  /** Right at the way in. Returns true when the car leaves the road here. */
  turnIn(c: Car, v: Visit): boolean {
    const { box } = c;
    if (this.busy(v) || !this.pavement(v, v.gateIn, v.asks) || !this.cyclists(v, v.gateIn)) return false;
    const from = v.way!.from;
    const off = Math.hypot(box.x - from.x, box.z - from.z) > EXACT || Math.abs(box.fx * from.fz - box.fz * from.fx) > STRAIGHT;
    if (off) {
      const here = { x: box.x, z: box.z, fx: box.fx, fz: box.fz };
      const way = this.recall(v, null, here, () => v.pilot.enter(here, v.into, v.stand!, v.tail ? 'tail' : 'nose'));
      if (way === undefined) return false;
      v.way = way;
    }
    if (!v.way) {
      this.drop(v);
      return false;
    }
    this.set(v, 'in', box);
    c.line = NOWHERE;
    c.dir = 1;
    c.lane = 0;
    c.next = null;
    c.pass = c.over = false;
    c.turn = -1;
    c.pull = c.side = 0;
    c.jammed = c.lost = c.blocked = c.held = c.waited = c.queued = c.stuck = 0;
    return true;
  }

  /** On its way from here, exactly from where it stands. */
  private set(v: Visit, phase: Phase, at: Box): void {
    v.phase = phase;
    v.road.start(v.way!);
    ({ x: v.road.x, z: v.road.z, fx: v.road.fx, fz: v.road.fz } = at);
    v.waits = v.lent = 0;
    v.off = v.astray = v.shut = false;
  }

  /** In the yard: how fast it may go now. 0 while it stands or waits. */
  pace(c: Car, v: Visit, dt: number): number {
    v.afraid = this.near(c.box.x, c.box.z, FRIGHT, this.env);
    if (v.phase === 'stay') {
      v.timer = (v.afraid || v.yard.block === this.alarmed) && !v.refused ? 0 : v.timer - dt;
      if (v.driver && !this.waits(v)) {
        // They ran away, or worse. Nobody comes back for the car.
        v.looks = LOOKS + 1;
        return 0;
      }
      if (v.driver && v.yard.block === this.alarmed) this.people!.hasten(v.driver);
      // Nobody drives off without the one who has the key.
      if (v.driver?.outing ? v.driver.outing.leg !== 'home' : v.timer > 0) return 0;
      if (v.driver) {
        v.timer = 0;
        this.people!.mount(v.driver, c.obj);
        v.driver = null;
        this.board(v);
      }
      if (this.busy(v)) return 0;
      this.setOut(c, v);
      return 0;
    }
    if (v.astray) {
      this.setOut(c, v);
      return 0;
    }
    const { road } = v;
    const top = v.afraid && v.phase === 'go' ? HURRY : road.gear < 0 ? REVERSE : INSIDE;
    // To a halt where it changes gear and in its place, but not when it is back in its lane.
    const left = road.ahead;
    const halt = road.gone + left > v.way!.long - 0.01 && v.phase === 'go' ? Infinity : left;
    let fast = top;
    if (road.gear > 0 && v.stand!.kind === 'dock' && (v.phase === 'go' || road.gone > THROUGH)) {
      const on = Math.min(road.straight, v.phase === 'go' ? v.way!.brink - road.gone : Infinity);
      if (on > 0) fast = Math.max(top, Math.min(BRISK, Math.sqrt(top * top + 2 * BRAKES * on)));
    }
    let cap = Math.min(fast, 0.25 + Math.sqrt(2 * 2 * halt));
    const by = v.way!.brink - road.gone;
    // Something held it up at the edge, on the pavement or before the lanes after it had looked: by now somebody else may be coming.
    if (v.off && c.v < 0.05 && (by > 1 - v.gateOut.walk || (v.phase === 'go' && -by > STEPS[0] && -by < STEPS[1]))) v.off = false;
    if (v.phase === 'go' && !v.off) {
      if (by < 0.6) {
        v.waits += dt;
        v.shut = this.shut(v);
        if (!v.shut && v.waits > ASKS) v.lent += dt;
        v.off = this.gap(v) && this.cyclists(v, v.gateOut) && (v.waits > PUSHY || v.afraid || this.pavement(v, v.gateOut));
      }
      if (!v.off) cap = by < 0.05 ? 0 : Math.min(cap, Math.sqrt(2 * 2 * by));
    }
    return cap;
  }

  /** Looks for the way out, from wherever it stands. */
  setOut(c: Car, v: Visit): void {
    const { box } = c;
    const s = v.stand!;
    const from: Pose = { x: box.x, z: box.z, fx: box.fx, fz: box.fz };
    // Exactly in its place, and not pushed about.
    const there = Math.hypot(box.x - s.x, box.z - s.z) < EXACT && Math.abs(box.fx * s.fz - box.fz * s.fx) < STRAIGHT;
    const way = this.recall(v, !there ? null : box.fx * s.fx + box.fz * s.fz > 0 ? 'out' : 'ahead', from, () => v.pilot.leave(from, v.out, s));
    if (way === undefined) return;
    v.way = way;
    c.jammed = c.lost = 0;
    if (v.way) {
      this.board(v);
      this.set(v, 'go', box);
    } else {
      v.phase = 'stay';
      v.astray = false;
      v.timer = AGAIN;
      v.refused = true;
      // As long as the hole is there it is no wonder.
      if (!v.afraid) {
        v.looks++;
        this.haul(c, v);
      }
    }
  }

  /** Pulls a bicycle that has come to lie in the way out to the side of it. Nobody else would come for it here. */
  private haul(c: Car, v: Visit): void {
    const s = v.stand!;
    const m = this.known.get(this.name(v, c.box.fx * s.fx + c.box.fz * s.fz > 0 ? 'out' : 'ahead'));
    if (!m?.way) return;
    const { spot: b } = this;
    const at = new Traveller();
    at.start(m.way);
    b.hw = c.wide / 2;
    b.hd = c.len / 2;
    while (!at.done) {
      at.step(0.4, c.body);
      [b.x, b.z, b.fx, b.fz] = [at.x, at.z, at.fx, at.fz];
      for (const e of [-1, 0, 1]) {
        const by = (b.hd - 0.9) * e;
        for (const w of this.world.solids.at(b.x + b.fx * by, b.z + b.fz * by)) {
          if (!saddled(w.o.arch.key) || w.o.state !== State.Still || w.o.index >= 0 || depth(b, w) <= 0.02) continue;
          const side = (w.x - b.x) * -b.fz + (w.z - b.z) * b.fx < 0 ? -1 : 1;
          this.shove(w.o, -b.fz * side * PULL, b.fx * side * PULL);
          m.shut = 0;
          return;
        }
      }
    }
  }

  /** Under this name the way of a vehicle of this size into a place or out of it is remembered. */
  private name(v: Visit, kind: 'nose' | 'tail' | 'out' | 'ahead'): string {
    const d = kind === 'out' || kind === 'ahead' ? v.out : v.into;
    return `${v.stand!.id} ${d.line.id} ${d.s} ${v.car.len} ${v.car.wide} ${kind}`;
  }

  /** No way out, however often the driver looks: from now on the car just stands there. */
  given(v: Visit): boolean {
    return v.phase === 'stay' && v.looks > LOOKS;
  }

  /** It has reached the end of its way in. */
  settle(v: Visit): void {
    const [lo, hi] = KINDS[v.stand!.kind].stay;
    v.phase = 'stay';
    v.timer = this.rng.range(lo, hi);
    v.looks = 0;
    v.refused = false;
    const { need, beside } = v.stand!;
    const { obj } = v.car;
    if (need && beside && this.people) {
      v.driver = this.people.attend(beside[0], beside[1], Math.atan2(need.x - beside[0], need.z - beside[1]), obj);
      if (v.driver) v.who = v.driver.n;
    }
    // In a space everybody gets out. At a pump only one of them does, and the others wait in the car.
    if (!need) {
      // A lorry is unloaded by others, and its driver stays close.
      if (v.stand!.kind === 'space' && !v.car.errand) this.park(v);
      v.aside = obj.riders;
      obj.riders = 0;
    }
    obj.idle = true;
    this.world.stage.moved(obj);
  }

  /** Whoever has parked gets out where there is room, on the side of the wheel if possible, and goes into a shop or has something to do nearby. */
  private park(v: Visit): void {
    const { box, wide } = v.car;
    for (const side of [1, -1]) {
      const by = side * (wide / 2 + DOOR);
      v.driver = this.stepOut(v, [box.x + box.fz * by, box.z - box.fx * by]);
      if (!v.driver) continue;
      v.who = v.driver.n;
      return;
    }
  }

  /** Somebody gets out at this side of the car. Null when there is no room for them, or no way. */
  private stepOut(v: Visit, door: readonly [number, number]): Walker | null {
    const { len, obj } = v.car;
    const { yard, into, stand, timer } = v;
    if (!this.people) return null;
    if (yard.needs.length === 0) return this.people.stretch(obj, wayOut(yard, stand!, into, door, len), into, timer);
    const way = wayIn(yard, stand!, into, door, len, (x, z) => this.world.solids.hit(x, z, CLEAR) !== null);
    return way && this.people.shop(obj, way.points, way.door, yard.needs, timer);
  }

  /** Everybody is back in the car, and somebody is at the wheel. */
  private board(v: Visit): void {
    const { obj } = v.car;
    if (v.aside > 0) obj.riders += v.aside;
    v.aside = 0;
    obj.idle = false;
    this.world.stage.moved(obj);
  }

  /** Is the driver still there and busy with the pump, or going to come back? Also from inside a shop. */
  private waits(v: Visit): boolean {
    const w = v.driver!;
    return (w.active || w.indoors) && w.n === v.who && (v.stand?.need ? w.mode === 'busy' : w.outing !== null);
  }

  /** Another car takes the place of this one, and has been in no yard yet. */
  fresh(c: Car): void {
    this.past.delete(c);
  }

  /** Back to what it was doing. */
  drop(v: Visit): number {
    this.past.set(v.car, v.into.line);
    if (v.car.visit === v) v.car.visit = null;
    return Infinity;
  }

  /** Is something in the way there that does not move away by itself: things, holes, and those who stand in a yard? */
  blocked(b: Box, c: Car): boolean {
    if (this.sinks(b, nearest(this.env, b.x, b.z))) return true;
    for (const o of this.list) if (o.car !== c && o.phase === 'stay' && o.car.active && depth(b, o.car.box) > 0) return true;
    return this.walled(b);
  }

  /** The same for things only. */
  walled(b: Box): boolean {
    const by = b.hd - 0.9;
    for (let k = -1; k <= 1; k++) {
      for (const w of this.world.solids.at(b.x + b.fx * by * k, b.z + b.fz * by * k)) if (depth(b, w) > 0.02) return true;
    }
    return false;
  }

  /** Does somebody else move about in this yard? */
  private busy(v: Visit): boolean {
    for (const o of this.list) if (o !== v && o.moving && o.yard.stands[0]!.id === v.yard.stands[0]!.id && o.car.active && o.car.visit === o) return true;
    return false;
  }

  /** Is nobody on the pavement at a way in, or about to be? `full`: only the next moment counts. */
  private pavement({ car: c }: Visit, g: Gate, full = false): boolean {
    if (!this.people) return true;
    const by = c.wide / 2 + BESIDE;
    const until = full ? ABOUT : SOON[1] + Math.max(0, c.len - USUAL) / TURNING;
    for (const w of this.people.list) {
      if (!w.active || w.mode === 'fly') continue;
      const dx = w.obj.x - g.x;
      const dz = w.obj.z - g.z;
      const v = dx * g.nx + dz * g.nz;
      if (v < -1 || v > g.walk + 1) continue;
      const u = dx * g.ux + dz * g.uz;
      if (Math.abs(u) > 12) continue;
      if (Math.abs(u) < by) return false;
      // Where they are when it gets there, and when it is past.
      // Whoever is only just setting out is soon as fast as everybody else.
      const fast = w.mode === 'walk' ? Math.max(w.v, w.speed) : w.v;
      const pace = (Math.sin(w.yaw) * g.ux + Math.cos(w.yaw) * g.uz) * fast;
      const [p, q] = [u + pace * SOON[0], u + pace * until];
      if (Math.min(p, q) < by && Math.max(p, q) > -by) return false;
    }
    return true;
  }

  /**
   * Does nobody on a bicycle come past a way in, between the lane of the cars and the kerb? They go first, however long that takes.
   * Whoever stands there, in a queue at a red light, is only in the way when the car would touch them.
   */
  private cyclists({ car: c }: Visit, g: Gate): boolean {
    const by = c.wide / 2 + BESIDE + BICYCLE;
    const until = CYCLING[1] + Math.max(0, c.len - USUAL) / TURNING;
    for (const o of this.guests) {
      if (!saddled(o.obj.arch.key)) continue;
      const dx = o.obj.x - g.x;
      const dz = o.obj.z - g.z;
      const v = dx * g.nx + dz * g.nz;
      if (v < -g.lane || v > g.walk) continue;
      const u = dx * g.ux + dz * g.uz;
      const pace = o.vx * g.ux + o.vz * g.uz;
      if (Math.abs(pace) < 0.2) {
        if (Math.abs(u) < c.wide / 2 + BICYCLE) return false;
        continue;
      }
      const [p, q] = [u + pace * CYCLING[0], u + pace * until];
      if (Math.min(u, p, q) < by && Math.max(p, q) > -by && (Math.abs(u) < by || u * pace < 0)) return false;
    }
    return true;
  }

  /** Does somebody who comes out swing into the lane of this one? */
  private sweeps(v: Visit, o: Car): boolean {
    const at = laneAt(o.line, o.lane) * (o.dir === v.out.side ? 1 : -1);
    return at + HALF > v.edge;
  }

  /** Is there a queue on the road where this one wants to come out, whether it stands or creeps, past the place where others stop for it? */
  private shut(v: Visit): boolean {
    const { line, side, s: by } = v.out;
    const at = side > 0 ? by : line.length - by;
    const to = at + v.end + 1;
    for (const o of this.cars) {
      if (!o.active || o === v.car || o.line !== line || o.dir !== side || o.lane !== line.lanes - 1 || o.v > CREEP) continue;
      // Whoever has begun to turn off may still have a caravan in the road.
      const s = o.s + Math.max(0, o.turn);
      if (s - o.tail < to && s + o.len / 2 > at - HOLDS + 0.5) return true;
    }
    return false;
  }

  /** Is there room on the road for somebody who comes out here? */
  private gap(v: Visit): boolean {
    const { out: d, car: c } = v;
    const { line, side } = d;
    const lane = line.lanes - 1;
    const at = side > 0 ? d.s : line.length - d.s;
    // Where it is going to be when it is back in the lane.
    const to = at + v.end;
    // On its way into the lane it comes close to the rails, and a tram goes first.
    if (this.trams?.passes(line, side, at - c.wide / 2 - 1, to + 1)) return false;
    for (const o of this.cars) {
      if (!o.active || o === c) continue;
      if (o.rushing && Math.hypot(o.box.x - c.box.x, o.box.z - c.box.z) < 60) return false;
      let s: number;
      let dir: number;
      if (o.line === line) [s, dir] = [o.s + Math.max(0, o.turn), o.dir];
      else if (o.next === line && (o.turn >= 0 || o.over)) [s, dir] = [o.turn >= 0 ? o.turn - o.turnLen : -o.turnLen, o.nextDir];
      else continue;
      if (dir !== side) {
        // Metres from where it is back in its lane to the nose of the one who comes the other way. Whoever has stopped there lets it out.
        const left = line.length - s - o.len / 2 - to;
        if (left + o.span > -v.end && left < (o.v < 0.3 ? HELD : SPARE + o.v * SEEN) && (o.line !== line || this.sweeps(v, o))) return false;
        continue;
      }
      if (o.line === line && o.lane !== lane && Math.abs(o.pull) < 0.1 && !this.sweeps(v, o)) continue;
      if (s - o.tail > to + 1) continue;
      // Behind it, with enough room to see it and to brake.
      if (s + o.len / 2 < at - c.wide / 2 - 5 - o.v * (v.waits > 25 ? 1.3 : 2.4)) continue;
      return false;
    }
    return true;
  }

  /** Do all of these still stand? */
  private stands(needs: readonly Need[]): boolean {
    for (const n of needs) if (!this.stand(n)) return false;
    return true;
  }

  private stand(n: Need): boolean {
    return this.world.stands(n);
  }

  private near(x: number, z: number, by: number, env: TrafficEnv): boolean {
    const e = nearest(env, x, z);
    return Math.hypot(x - e.x, z - e.z) < e.r * 1.5 + by;
  }
}
