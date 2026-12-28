/**
 * Cars that keep to their lane, queue, obey the lights, wait for trains and brake for people.
 * Buses follow their line and pull in at its stops. Nothing here can wait forever: every reason to stand still
 * that is not a light or a queue runs out after some seconds.
 *
 * A car is on a line of the plan, or in the junction at the end of it. It enters a junction only
 * when nobody is on or near its path through it and there is room for all of it on the other
 * side. So nobody ever stands in a junction, and junctions cannot lock each other up.
 *
 * A traffic light works as long as it stands. Where it is gone the drivers have to look for
 * themselves, and some of them do not.
 *
 * A vehicle on duty goes down the middle of the road while everybody else keeps to the kerb. It may
 * pass a red light, but never the rule above: it waits until its way through the junction is free.
 *
 * On top of all these rules every driver looks at the road: whatever covers a piece of the way ahead, of
 * any kind and size, is something to brake for (`sight`). When two of them touch all the same, because
 * something was thrown at them or somebody did not look, that is an accident (`collide`).
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Box, cover, depth } from './boxes';
import type { Halt } from './halts';
import { ROOM, type People } from './people';
import type { Route } from './plan/buses';
import { ROADS, type Line, type Node } from './plan/net';
import { glide, laneAt, ride, turning, type Junction } from './plan/streets';
import { Saddles, saddled, seatsOf } from './saddles';
import { signalPhase } from './signals';
import { State, type Obj, type World } from './world';

/** Emergency braking, in metres per second squared. */
const BRAKE = 9;
/** Seconds before a driver starts to inch through a crowd. */
const PATIENCE = 5;
/** And in front of the hole before a driver turns round. */
const FACED = 12;
/** Doors of a bus, in metres from its middle. */
export const BUS_DOORS = [3.4, -0.6] as const;
/** Points on the path through a junction, and the room that has to be left between two vehicles on their paths. */
const POINTS = 10;
const APART = 0.35;
/** The same for past somebody who stands. */
const NARROW = 0.1;
/** How fast everybody brakes who sees it coming, in metres per second squared. */
const SOFT = 7;
/** Slower than this a car looks at the light again before it drives into a junction. */
const CRAWL = 4;
/** Metres between two looks along the way ahead, and metres that stay free in front of the bumper. */
const LOOK = 1;
const BUMPER = 0.8;
/** Metres that two boxes may share before anybody brakes for it: they are a little larger than what is drawn. */
const GRAZE = 0.06;
/** Metres inside each other that make an accident, and the speed that it takes. */
const DENT = 0.15;
const BUMP = 1.2;
/** Speed from which something that is thrown at a car takes it along. */
const HURLED = 3;
/** And the speed that the car leaves with, at most. */
const SHOVED = 6;
/** Seconds that somebody who leaves the lane thinks ahead for those who come past. */
const MOMENT = 1;
/** Metres between the side of a wide vehicle and the middle of the road. */
const MARGIN = 0.1;
/** Metres that it takes to turn round in the road. */
const SWING = 4;
/** Seconds after a crash until a car that still cannot move is given up and becomes a wreck. */
const WRITTEN_OFF = 7;
/** Metres in front of and behind a new car that nobody may be in. */
const ARRIVAL = 7;
/** Share of drivers who do not look where a traffic light is missing, and how many of them still brake in time. */
const BLIND = 0.1;
const QUICK = 0.55;
/** Accidents at the same time. */
const CRASHES = 2;
/** Metres at which a siren is heard, on the road and before a junction. */
const HEARD = 42;
export const NEARBY = 30;
/** Half the width that is kept free in the middle of the road for a siren. */
const MIDDLE = 1.45;
/** Seconds that anybody stands aside, and seconds until the next time after that. */
const POLITE = 9;
const DEAF = 12;
/** Metres behind a junction that stay free for the next car. */
const ROOMY = 7;
/** Seconds that a siren waits in front of a junction before it tries another way. */
const STUBBORN = 5;
/** Seconds that a car lets cyclists go first, and seconds after that in which it is its turn. The lights are green for hardly longer. */
const TURN = 3;
const DUE = 4;
/** Where the light that said who goes is gone: seconds after which the others let somebody go first, and how long they do so. */
const OVERDUE = 14;
const KIND = 10;

/** Why a vehicle has its lights and its siren on. */
export interface Duty {
  /** Where it has to be, and how close is close enough. */
  x: number;
  z: number;
  near: number;
  /** Arrived, and busy there. */
  there: boolean;
}

/** An ordinary car that is called up instead of a random one. */
export interface CallUp {
  readonly key: ArchKey;
  readonly tint: number;
  readonly riders: number;
  readonly duty: Duty;
}

export class Car {
  obj!: Obj;
  active = false;
  line!: Line;
  /** 1 along the line, -1 against it. */
  dir = 1;
  lane = 0;
  /** Metres from the node behind it. */
  s = 0;
  v = 0;
  /** Its own length and width, from its archetype and its scale. */
  len = 4;
  wide = 1.9;
  /** The ground it covers now. */
  readonly box = new Box();
  top = 9;
  /** The road after the next node, or null when not chosen yet. */
  next: Line | null = null;
  nextDir = 1;
  nextLane = 0;
  /** -1 left, 0 straight on, 1 right, 2 back. */
  way = 0;
  /** Progress through the junction in metres, or -1 when on the open road. */
  turn = -1;
  turnLen = 0;
  /** x and z of points on the way through the junction. */
  readonly path = new Float64Array(POINTS * 2);
  /** The sideways shift that this way was worked out for. */
  traced = 0;
  /** Allowed into the junction ahead, and too close to it to stop: from now on everybody else counts on it. */
  pass = false;
  over = false;
  /** Seconds it has been standing because of something that covers its way, and the car that does, if it is one. */
  stuck = 0;
  foe: Car | null = null;
  waited = 0;
  /** Seconds it has been standing at the line of the junction ahead, whatever way it wanted to take. */
  queued = 0;
  /** Seconds of that in which it let cyclists go first, and whether it does so now. */
  ceded = 0;
  /** Seconds that are left of its turn: they hold back for it. */
  due = 0;
  gives = false;
  /** Would it drive now if nobody on a bicycle were in the way? Only then is there any use in holding back for it. */
  wants = false;
  yaw = 0;
  /** Sent by the Department: follows the hole. */
  hunter = false;
  honk = 0;
  /** Bus stop on this stretch of road, and whether the driver has looked for one. */
  halt: Halt | null = null;
  looked = false;
  /** Seconds since the doors opened, or -1. */
  dwell = -1;
  /** Passengers who still want to get off here. */
  off = 0;
  /** Until the next passenger gets off. */
  exit = 0;
  /** Sideways shift toward the kerb, and what it should be. */
  pull = 0;
  side = 0;
  /** With lights and siren, or null. */
  duty: Duty | null = null;
  /** Makes room for a siren. How long it has stood there, and how long it has had enough of it. */
  aside = false;
  gave = 0;
  deaf = 0;
  /** Turning round in the road: 1 just started, 0 done. */
  swing = 0;
  /** Seconds spent behind people, and behind things that lie in the road. */
  held = 0;
  blocked = 0;
  /** Where something lay that it pushed aside last, and to which side: 1 to the right, -1 to the left. */
  readonly pushed = { x: 0, z: 0, side: 0 };
  /** Seconds spent in front of the hole. */
  faced = 0;
  /** The driver has just hit somebody and needs a moment. */
  shock = 0;
  /** Line of a bus, and the number of the leg it is on, or -1 on a detour. */
  route: Route | null = null;
  leg = -1;
  /** How far the doors are open, from 0 to 1. */
  doors = 0;
  /** Does not look at the next junction without a light, but might brake at the last moment. */
  blind = false;
  quick = false;
  /** Seconds until it goes on after a crash, how far it stands askew, and seconds in which it cannot crash again. */
  crash = 0;
  jolt = 0;
  spared = 0;

  /** The node it drives to. */
  get ahead(): Node {
    return this.dir > 0 ? this.line.b : this.line.a;
  }

  /** On its way with the siren on. */
  get rushing(): boolean {
    return this.duty !== null && !this.duty.there;
  }

  /** Has it left the middle of the road free? */
  get tucked(): boolean {
    return this.turn < 0 && this.pull > berthing(this) - 0.15;
  }
}

/** Something that moves and is no car: the crawler, or what slides over the road. */
export interface Guest {
  obj: Obj;
  vx: number;
  vz: number;
}

/** The end of a road, for those who come from where there is none: `s` metres from it, along the line (1) or against it (-1). */
export interface Entry {
  line: Line;
  dir: number;
  s: number;
}
/** Metres from a place to the end of its road, at most. */
const ENTRY = 16;

interface Thing extends Guest {
  box: Box;
  /** Who told us, or null for what just lies there. */
  from: Guest | null;
}

export interface TrafficEnv {
  x: number;
  z: number;
  r: number;
  time: number;
  /** Radius of the living area around the hole. */
  range: number;
  /** Number of this step. */
  tick: number;
  railClosed(node: Node): boolean;
}

const MIX: readonly (readonly [ArchKey, number, readonly number[]])[] = [
  ['car', 5, [0xe9e6de, 0x2f3c4f, 0xc8443c, 0x3a7ca5, 0xf0b23a, 0x6fae9a]],
  ['sedan', 4, [0xe9e6de, 0x2f3c4f, 0x8c8f99, 0xd97f52, 0x3a7ca5]],
  ['taxi', 2, [0xf6b820]],
  ['van', 2, [0xf2efe6, 0x4aa38a, 0xd9574a]],
  ['truck', 1.2, [0xd9574a, 0x3a7ca5, 0xf2efe6]],
  ['bus', 3, [0xe4574c, 0x2f8f9d]],
  ['foodtruck', 0.5, [0xf4b942, 0xe98a6b]],
  ['scooter', 1.3, [0x6fae9a, 0xe9e6de, 0xd9574a, 0xf0b23a, 0x3a7ca5]],
  ['motorbike', 0.9, [0xc8443c, 0x2f3c4f, 0x3a7ca5, 0xd97f52]],
  ['cruiser', 0.5, [0x2f3c4f, 0x7a2f34, 0x8c8f99]],
];
/** Share of those on two wheels who take the car when it snows, and how many have somebody behind them. */
const FROST = 0.8;
const PAIRS = 0.28;
/** Seconds in front of the hole until somebody leaves their scooter and runs, and how close that is. */
const NERVE = 1.2;
const BRINK = 4;
const MIX_TOTAL = MIX.reduce((n, m) => n + m[1], 0);

/** Things smaller than this are driven over. A fallen lamp is not. */
const HINDERS = 0.6;
/** And what is larger than this a car cannot push away. */
const HEAVY = 2;
/** Vehicles whose middles are further apart than this cannot touch. */
const LONGEST = 24;

export class Traffic {
  readonly cars: Car[] = [];
  /** Wanted number of ordinary cars. */
  target = 30;
  people: People | null = null;
  /** Everybody who sits on two wheels, whoever drives them. */
  readonly saddles: Saddles;
  /** Throws something that lies in the way aside. */
  shove: (o: Obj, vx: number, vz: number) => void = () => undefined;
  /** Called when a driver leans on the horn. */
  onHonk: (x: number, z: number) => void = () => undefined;
  /** Called when two vehicles run into each other, with the speed. */
  onCrash: (x: number, z: number, v: number) => void = () => undefined;
  /** Does the way of a car through the junction ahead cross that of a cyclist, whose turn it is? */
  crossing: (c: Car) => boolean = () => false;
  /** Accidents so far. */
  crashes = 0;
  /** What else moves on the ground in this step. Whoever moves it writes it down here. */
  readonly guests: Guest[] = [];
  /** Everything on the asphalt that is no car: wrecks and crates first, then the guests. */
  private readonly things: Thing[] = [];
  private littered = 0;
  private filled = 0;
  /** Those with a siren on. */
  private readonly sirens: Car[] = [];
  /** Where a car would be, and what is in its way there. */
  private readonly probe = new Box();
  private readonly other = new Box();
  private what: Thing | null = null;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    max = 90,
  ) {
    this.saddles = new Saddles(world, rng);
    for (let k = 0; k < max; k++) this.cars.push(new Car());
  }

  get count(): number {
    let n = 0;
    for (const c of this.cars) if (c.active && !c.hunter) n++;
    return n;
  }

  update(dt: number, env: TrafficEnv): void {
    let alive = 0;
    this.filled = 0;
    for (const o of this.world.strays) {
      if ((o.need < HINDERS && !saddled(o.arch.key)) || o.arch.cat === 'people') continue;
      // A fallen lamp has its foot on the pavement and its head on the road.
      const lies = this.world.solids.of(o);
      if (lies ? this.world.cutter.onRoad(lies.x, lies.z, Math.max(lies.hw, lies.hd)) : this.world.cutter.onRoad(o.x, o.z, o.reach)) this.note(o);
    }
    this.littered = this.filled;
    for (const g of this.guests) this.note(g.obj, g);
    this.sirens.length = 0;
    for (const c of this.cars) if (c.active && c.rushing) this.sirens.push(c);
    for (const c of this.cars) {
      if (!c.active) continue;
      this.drive(c, dt, env);
      const o = c.obj;
      const far = Math.hypot(o.x - env.x, o.z - env.z);
      // On its way out and out of sight: somebody else can have the place.
      const leaving = !c.hunter && !c.duty && c.turn < 0 && c.dwell < 0 && (o.x - env.x) * Math.sin(c.yaw) + (o.z - env.z) * Math.cos(c.yaw) > 0;
      if (far > (leaving ? env.range * 0.9 + 6 : env.range * 1.18 + 12) && this.world.hidden(o.x, o.z, o.reach, o.arch.h)) {
        this.saddles.vanish(o);
        this.world.destroy(o);
        c.active = false;
      } else if (!c.hunter) alive++;
    }
    this.collide();
    for (let tries = 0; tries < 8 && alive < this.target; tries++) if (this.spawn(env, 0.7)) alive++;
  }

  private note(o: Obj, from: Guest | null = null): void {
    const t = (this.things[this.filled++] ??= { obj: o, box: new Box(), vx: 0, vz: 0, from });
    t.obj = o;
    t.from = from;
    t.vx = from?.vx ?? 0;
    t.vz = from?.vz ?? 0;
    const lies = this.world.solids.of(o);
    if (lies) Object.assign(t.box, { x: lies.x, z: lies.z, fx: lies.fx, fz: lies.fz, hw: lies.hw, hd: lies.hd });
    else cover(o, t.box);
  }

  /** Fills the streets at the start of a run. */
  prefill(env: TrafficEnv): void {
    for (let k = 0; k < this.target * 4 && this.count < this.target; k++) this.spawn(env, 0.12);
  }

  /** It is no longer driven. Whoever sat on it, in the open, comes off with the speed it had, or the one given. */
  release(c: Car, vx = Math.sin(c.yaw) * c.v, vz = Math.cos(c.yaw) * c.v): void {
    c.active = false;
    c.pass = c.over = false;
    if (saddled(c.obj.arch.key)) this.saddles.spill(c.obj, vx, vz);
  }

  /** Falls over: nobody holds it any more. */
  topple(c: Car): void {
    const vx = Math.sin(c.yaw) * c.v;
    const vz = Math.cos(c.yaw) * c.v;
    this.release(c, vx, vz);
    // Never quite straight on, or it would stay on its wheels.
    const side = this.rng.chance(0.5) ? 1.2 : -1.2;
    this.shove(c.obj, vx * 0.6 + Math.cos(c.yaw) * side, vz * 0.6 - Math.sin(c.yaw) * side);
  }

  /** The one who drove this has gone down alone. */
  unmanned(o: Obj): void {
    for (const c of this.cars) if (c.active && c.obj === o) this.topple(c);
  }

  /** Is this car on that stretch of road, going that way? */
  private static on(c: Car, line: Line, dir: number, lane: number): boolean {
    return c.active && c.line === line && c.dir === dir && c.lane === lane;
  }

  /** Metres that the junction behind and the one ahead take away from a line. */
  clear(line: Line, dir: number, ahead: boolean): number {
    const start = dir > 0 !== ahead;
    const j = this.world.cutter.junction(start ? line.a : line.b);
    for (const a of j.arms) if (a.line === line && a.start === start) return a.clear;
    return 0;
  }

  spawn(env: TrafficEnv, from: number, hunter = false, scale = 1, call: CallUp | null = null): Car | null {
    const { rng, world } = this;
    const c = this.cars.find((k) => !k.active);
    if (!c) return null;
    const a = rng.range(0, 6.283);
    const d = env.range * rng.range(from, 1.02);
    const roads = world.cutter.lines(env.x + Math.cos(a) * d, env.z + Math.sin(a) * d).filter((l) => ROADS[l.kind]);
    if (roads.length === 0) return null;
    let line = rng.pick(roads);
    // Out in the country there is less going on.
    if (line.kind === 'lane' && !hunter && !call && rng.chance(0.6)) return null;
    let dir = rng.chance(0.5) ? 1 : -1;
    let route: Route | null = null;
    let leg = -1;
    let key: ArchKey = 'mixer';
    let tint = 0xf08a2c;
    if (call) ({ key, tint } = call);
    else if (!hunter) {
      let roll = rng.next() * MIX_TOTAL;
      for (const m of MIX) {
        roll -= m[1];
        if (roll <= 0) {
          key = m[0];
          tint = rng.pick(m[2]);
          break;
        }
      }
    }
    if (saddled(key) && world.weather.cold > 0.3 && rng.chance(FROST)) {
      key = 'car';
      tint = rng.pick(MIX[0]![2]);
    }
    if (key === 'bus') {
      // Only where a bus line runs, and not two of the same line behind each other.
      const ways = roads.flatMap((l) => world.cutter.buses(l));
      const w = ways.length > 0 ? rng.pick(ways) : null;
      if (!w || this.cars.some((o) => o.active && o.route?.number === w.route.number && Math.hypot(o.obj.x - env.x - Math.cos(a) * d, o.obj.z - env.z - Math.sin(a) * d) < 130)) {
        key = 'van';
        tint = 0xf2efe6;
      } else {
        ({ route, leg } = w);
        ({ line, dir } = route.legs[leg]!);
        ({ tint } = route);
      }
    }
    // From the inner lane it is never far to the middle of the road.
    const lane = call ? 0 : key === 'bus' ? line.lanes - 1 : rng.int(line.lanes);
    const arch = ARCH[key];
    const len = arch.d * scale;
    const wide = arch.w * scale;
    const lo = this.clear(line, dir, false) + len / 2 + 0.5;
    const hi = line.length - this.clear(line, dir, true) - len / 2 - 1.5;
    if (hi <= lo || (len > 7 && line.kind === 'lane')) return null;
    const s = rng.range(lo, hi);
    for (const o of this.cars) if (Traffic.on(o, line, dir, lane) && Math.abs(o.s - s) < (o.len + len) / 2 + 3) return null;
    const [px, pz, dx, dz] = ride(line, dir, s, laneAt(line, lane));
    if (Math.hypot(px - env.x, pz - env.z) > env.range * 1.15 + 8) return null;
    // Whoever is called sets out in the right direction.
    if (call && (call.duty.x - px) * dx + (call.duty.z - pz) * dz < 0) return null;
    // Whoever starts out of sight should come into sight: most drive towards the hole.
    if (from > 0.5 && !call && (env.x - px) * dx + (env.z - pz) * dz < 0 && !rng.chance(0.12)) return null;
    if (from > 0.5 && !world.hidden(px, pz, len / 2 + 1, arch.h * scale)) return null;
    if (!this.vacant(px, pz, dx, dz, len, wide, line)) return null;
    this.begin(c, line, dir, lane, s, len, wide);
    c.top = (key === 'bus' || key === 'truck' || key === 'scooter' ? 7.6 : 9.4) * rng.range(0.9, 1.1);
    c.duty = call?.duty ?? null;
    c.hunter = hunter;
    c.route = route;
    c.leg = leg;
    c.yaw = Math.atan2(dx, dz);
    c.obj = world.spawn(arch, 0, 0, c.yaw, scale, scale, scale, tint, State.Driven);
    c.obj.riders = call ? call.riders : key === 'bus' ? 3 + rng.int(12) : key === 'taxi' || (key !== 'mixer' && rng.chance(0.35)) ? 2 : 1;
    this.place(c);
    if (saddled(key)) {
      // They count as people of their own.
      c.obj.riders = 0;
      this.saddles.mount(c.obj, seatsOf(key) > 1 && rng.chance(PAIRS) ? 2 : 1);
    }
    return c;
  }

  /** A place in the traffic for somebody new, who drives and has nothing special to do. */
  private begin(c: Car, line: Line, dir: number, lane: number, s: number, len: number, wide: number): void {
    c.active = true;
    c.line = line;
    c.dir = dir;
    c.lane = lane;
    c.s = s;
    c.v = 5;
    c.top = 9.4;
    c.len = len;
    c.wide = wide;
    c.pass = c.over = false;
    c.stuck = 0;
    c.foe = null;
    c.duty = null;
    c.aside = false;
    c.side = c.gave = c.deaf = 0;
    c.next = null;
    c.turn = -1;
    c.waited = c.queued = c.ceded = c.due = 0;
    c.hunter = false;
    c.halt = null;
    c.looked = false;
    c.dwell = -1;
    c.route = null;
    c.leg = -1;
    c.blind = c.quick = false;
    c.doors = c.crash = c.jolt = c.spared = 0;
    c.swing = c.held = c.blocked = c.faced = c.shock = c.honk = 0;
    c.pull = c.traced = keep(c, line, lane);
  }

  /** The road that ends close to a place, seen from its end, with room for a car of this length on it. */
  entry(x: number, z: number, len: number): Entry | null {
    let best: Entry | null = null;
    let near = ENTRY;
    for (const line of this.world.cutter.lines(x, z)) {
      if (!ROADS[line.kind]) continue;
      for (const dir of [1, -1]) {
        const end = dir > 0 ? line.a : line.b;
        const d = Math.hypot(end.x - x, end.z - z);
        const s = this.clear(line, dir, false) + len / 2 + 1.5;
        if (d >= near || roads(end) > 1 || s + len > line.length - this.clear(line, dir, true)) continue;
        near = d;
        best = { line, dir, s };
      }
    }
    return best;
  }

  /** Where a car stands that comes in there, and which way it looks. */
  lane(e: Entry, wide: number): [number, number, number, number] {
    const at = laneAt(e.line, 0);
    return ride(e.line, e.dir, e.s, at + Math.max(0, wide / 2 + MARGIN - at));
  }

  /** Somebody from outside the streets, who has come to that place at this pace, drives on in the traffic. False while there is no room. */
  join(o: Obj, e: Entry, v: number): boolean {
    const c = this.cars.find((k) => !k.active);
    if (!c) return false;
    cover(o, this.probe);
    // Those who stand behind it have left some room.
    this.probe.hd += 0.3;
    if (this.touching(this.probe) > 0) return false;
    this.begin(c, e.line, e.dir, 0, e.s, o.arch.d * o.sz, o.arch.w * o.sx);
    c.v = v;
    c.obj = o;
    this.place(c);
    return true;
  }

  /** Is there room for a new car, with everybody around it far enough away to notice it? */
  private vacant(x: number, z: number, dx: number, dz: number, len: number, wide: number, line: Line): boolean {
    const b = this.probe;
    b.x = x;
    b.z = z;
    b.fx = dx;
    b.fz = dz;
    b.hw = wide / 2;
    b.hd = len / 2 + ARRIVAL;
    for (const o of this.cars) {
      if (!o.active) continue;
      if (depth(b, o.box) > 0) return false;
      // On its way out of a junction and into this road.
      if (o.turn >= 0 && o.next === line && Math.hypot(o.box.x - x, o.box.z - z) < (len + o.len) / 2 + ARRIVAL * 2) return false;
    }
    for (let k = 0; k < this.filled; k++) if (depth(b, this.things[k]!.box) > 0) return false;
    return true;
  }

  private choose(c: Car, j: Junction, env: TrafficEnv): void {
    const { rng } = this;
    c.blind = j.signal && !c.hunter && !c.duty && rng.chance(BLIND) && this.cars.filter((o) => o.active && o.crash > 0).length < CRASHES;
    c.quick = rng.chance(QUICK);
    // A bus knows its way. After waiting too long it looks for another one.
    const plan = c.route && c.leg >= 0 && c.waited === 0 ? c.route.legs[(c.leg + 1) % c.route.legs.length]! : null;
    const from = j.arms.find((a) => a.line === c.line && a.start === c.dir < 0)!;
    let best = from;
    let way = 2;
    let score = -Infinity;
    for (const a of j.arms) {
      if (a === from) continue;
      const dot = -(from.dx * a.dx + from.dz * a.dz);
      const right = -(from.dx * a.dz - from.dz * a.dx);
      const w = dot > 0.8 ? 0 : right > 0 ? 1 : -1;
      let v = rng.next() + (w === 0 ? 0.55 : 0);
      const goal = c.duty ?? (c.hunter ? env : null);
      if (goal) {
        const end = a.start ? a.line.b : a.line.a;
        v = -Math.hypot(end.x - goal.x, end.z - goal.z) + rng.next() * 12;
        // That way did not open up. Rather a detour than no help at all.
        if (c.duty && c.waited > STUBBORN && a.line === c.next) v -= 150;
      } else {
        // On avenues the inner lane goes straight or left, the outer lane straight or right.
        if (c.line.lanes > 1 && j.arms.length > 2 && ((w === 1 && c.lane === 0) || (w === -1 && c.lane > 0))) v -= 3;
        if (a.line.kind === 'lane') v -= c.len > 7 ? 6 : 0.3;
        if (plan) v += plan.line === a.line && plan.dir === (a.start ? 1 : -1) ? 20 : 0;
        else if (c.route && this.leg(c.route, a.line, a.start ? 1 : -1) >= 0) v += 6;
      }
      // Nobody drives into a dead end without a reason, nor where the vehicle hardly fits.
      if (roads(a.start ? a.line.b : a.line.a) < 2) v -= 4;
      if (a.line.length - a.clear * 2 < c.len + 2) v -= 2;
      if (v > score) {
        score = v;
        best = a;
        way = w;
      }
    }
    c.next = best.line;
    c.nextDir = best.start ? 1 : -1;
    c.way = way;
    const { lanes } = best.line;
    if (lanes === 1 || c.duty) c.nextLane = 0;
    // Buses keep to the kerb.
    else if (c.obj.arch === ARCH.bus) c.nextLane = lanes - 1;
    else if (j.arms.length < 3) c.nextLane = Math.min(c.lane, lanes - 1);
    else c.nextLane = way > 0 ? lanes - 1 : way < 0 ? 0 : Math.min(c.lane, lanes - 1);
    this.trace(c);
  }

  /** Number of the leg of a bus line on this road in this direction, or -1. */
  private leg(route: Route, line: Line, dir: number): number {
    for (const w of this.world.cutter.buses(line)) if (w.route.number === route.number && w.route.legs[w.leg]!.dir === dir) return w.leg;
    return -1;
  }

  // Ends of the way through a junction and the directions there.
  private ax = 0;
  private az = 0;
  private bx = 0;
  private bz = 0;
  private adx = 0;
  private adz = 0;
  private bdx = 0;
  private bdz = 0;
  private pull = 0;

  private ends(c: Car, from: number, to: number): void {
    const next = c.next!;
    [this.ax, this.az, this.adx, this.adz] = ride(c.line, c.dir, c.line.length - from, laneAt(c.line, c.lane) + c.pull);
    [this.bx, this.bz, this.bdx, this.bdz] = ride(next, c.nextDir, to, laneAt(next, c.nextLane) + this.lean(c));
    const d = Math.hypot(this.bx - this.ax, this.bz - this.az);
    this.pull = c.way === 2 ? Math.max(3.5, d) : d * 0.4;
    if (c.way === 2 && turning(c.ahead)) {
      // Once round the turning circle: out to the right, and back from the left.
      const [x, z] = [this.adx, this.adz];
      this.adx = x * 0.8 - z * 0.6;
      this.adz = z * 0.8 + x * 0.6;
      this.bdx = -x * 0.8 - z * 0.6;
      this.bdz = -z * 0.8 + x * 0.6;
      this.pull = 11;
    }
  }

  /** How far to the side it comes out of a junction. Who is in the middle of one road ends up in the middle of the next. */
  private lean(c: Car): number {
    return c.pull < 0 ? (c.pull * laneAt(c.next!, c.nextLane)) / laneAt(c.line, c.lane) : Math.max(c.pull, keep(c, c.next!, c.nextLane));
  }

  /** Works out the way through the junction and its length. */
  private trace(c: Car): void {
    this.ends(c, this.clear(c.line, c.dir, true), this.clear(c.next!, c.nextDir, false));
    let length = 0;
    for (let k = 0; k < POINTS; k++) {
      const [x, z] = this.bend(k / (POINTS - 1));
      c.path[k * 2] = x;
      c.path[k * 2 + 1] = z;
      if (k > 0) length += Math.hypot(x - c.path[k * 2 - 2]!, z - c.path[k * 2 - 1]!);
    }
    c.turnLen = length;
    c.traced = c.pull;
  }

  /** Where a car is going to be some metres further on, on the way it has chosen. */
  private pose(c: Car, by: number, b: Box): void {
    b.hw = c.wide / 2;
    b.hd = c.len / 2;
    let t = c.turn + by;
    if (c.turn < 0) {
      const enter = c.line.length - this.clear(c.line, c.dir, true);
      if (c.s + by < enter || !c.next) {
        const k = Math.max(0, c.swing - by / SWING);
        const u = k * k * (3 - 2 * k);
        glide(c.line, c.dir, c.s + by, laneAt(c.line, c.lane) * (1 - 2 * u) + c.pull, b);
        if (u === 0) return;
        const [sin, cos] = [Math.sin(u * Math.PI), Math.cos(u * Math.PI)];
        const { fx } = b;
        b.fx = fx * cos + b.fz * sin;
        b.fz = b.fz * cos - fx * sin;
        return;
      }
      t = c.s + by - enter;
    }
    const next = c.next!;
    if (t >= c.turnLen) {
      glide(next, c.nextDir, this.clear(next, c.nextDir, false) + t - c.turnLen, laneAt(next, c.nextLane) + this.lean(c), b);
      return;
    }
    this.trail(c, (t / c.turnLen) * (POINTS - 1), b);
  }

  /** The place and the direction at a point of the way through the junction. */
  private trail(c: Car, at: number, b: Box): void {
    const p = c.path;
    const k = Math.min(POINTS - 2, Math.floor(at));
    const dx = p[k * 2 + 2]! - p[k * 2]!;
    const dz = p[k * 2 + 3]! - p[k * 2 + 1]!;
    b.x = p[k * 2]! + dx * (at - k);
    b.z = p[k * 2 + 1]! + dz * (at - k);
    // The direction changes steadily, not from one piece to the next.
    const on = at - k > 0.5;
    const n = on ? Math.min(POINTS - 2, k + 1) : Math.max(0, k - 1);
    const l = Math.sqrt(dx * dx + dz * dz) || 1;
    const ex = p[n * 2 + 2]! - p[n * 2]!;
    const ez = p[n * 2 + 3]! - p[n * 2 + 1]!;
    const e = Math.sqrt(ex * ex + ez * ez) || 1;
    const u = Math.abs(at - k - 0.5);
    const fx = (dx / l) * (1 - u) + (ex / e) * u;
    const fz = (dz / l) * (1 - u) + (ez / e) * u;
    const f = Math.sqrt(fx * fx + fz * fz) || 1;
    b.fx = fx / f;
    b.fz = fz / f;
  }

  /**
   * Metres that a car can go on before it touches anything: other cars, wrecks, the crawler, what slides over
   * the road. Leaves what it is in `foe` or `what`. Whoever stands inside something may drive out of it, not further in.
   */
  private sight(c: Car): number {
    const looks = Math.ceil(((c.v * c.v) / (2 * SOFT) + BUMPER) / LOOK) + 1;
    const far = c.box.hd + looks * LOOK;
    let gap = Infinity;
    c.foe = null;
    this.what = null;
    const { x, z } = c.box;
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      // Those who come towards each other share the distance between them.
      const facing = o.v > 0.5 && o.box.fx * c.box.fx + o.box.fz * c.box.fz < -0.5;
      const r = (facing ? far * 2 : far) + o.box.hd + o.box.hw;
      const dx = o.box.x - x;
      const dz = o.box.z - z;
      if (dx > r || dx < -r || dz > r || dz < -r) continue;
      // Not everybody looks where a light is missing.
      if (c.blind && c.turn >= 0 && o.line !== c.line) continue;
      const g = facing ? this.until(c, o.box, looks * 2) / 2 : this.until(c, o.box, looks);
      if (g >= gap) continue;
      gap = g;
      c.foe = o;
    }
    for (let k = 0; k < this.filled; k++) {
      const t = this.things[k]!;
      const r = far + t.box.hd + t.box.hw;
      const dx = t.box.x - x;
      const dz = t.box.z - z;
      if (dx > r || dx < -r || dz > r || dz < -r) continue;
      const g = this.until(c, t.box, looks);
      if (g >= gap) continue;
      gap = g;
      c.foe = null;
      this.what = t;
    }
    return gap;
  }

  /** Metres along the way of a car until it gets into this box, or deeper into it. */
  private until(c: Car, o: Box, looks: number): number {
    const b = this.probe;
    let now = depth(c.box, o);
    if (now > GRAZE && c.jolt !== 0) {
      // Askew after a crash it takes other ground than it will on its way.
      this.pose(c, 0, b);
      now = Math.max(now, depth(b, o));
    }
    const limit = Math.max(GRAZE, now + 0.02);
    // They touch already. Past something in front of it there is no way, however shallow it is.
    const stop = now > GRAZE && (o.x - c.box.x) * c.box.fx + (o.z - c.box.z) * c.box.fz > c.box.hd / 2;
    for (let k = 1; k <= looks; k++) {
      this.pose(c, k * LOOK, b);
      const d = depth(b, o);
      if (d > limit) return Math.max(0, k * LOOK - Math.min(LOOK, d) - BUMPER);
      if (stop && k === 1 && d > now - 0.01) return 0;
    }
    return Infinity;
  }

  /** The ground that a car covers now and in the next moment. */
  private passing(o: Car): Box {
    const b = this.other;
    const by = (o.v * MOMENT) / 2;
    b.fx = o.box.fx;
    b.fz = o.box.fz;
    b.x = o.box.x + b.fx * by;
    b.z = o.box.z + b.fz * by;
    b.hw = o.box.hw;
    b.hd = o.box.hd + by;
    return b;
  }

  /** How far a box is inside any of the cars, for those who move about without being one. */
  touching(b: Box): number {
    let most = 0;
    for (const o of this.cars) if (o.active) most = Math.max(most, depth(b, o.box));
    return most;
  }

  // For those on bicycles, who are no cars but share the road with them.

  /** The same for everything on the road. */
  covered(b: Box): number {
    let most = this.touching(b);
    for (let k = 0; k < this.filled; k++) most = Math.max(most, depth(b, this.things[k]!.box));
    return most;
  }

  /** Does something stand or lie on this ground: a wreck, a bicycle, or a car that waits in front of or behind a junction? */
  stands(b: Box): boolean {
    for (let k = 0; k < this.littered; k++) if (depth(b, this.things[k]!.box) > 0) return true;
    for (const o of this.cars) if (o.active && o.v < 0.2 && o.turn < 0 && !o.over && depth(b, o.box) > 0) return true;
    return false;
  }

  /** The ground that others cover close to a place. `not` leaves some of them out. */
  around(x: number, z: number, r: number, not: (g: Guest | null) => boolean, out: Box[]): void {
    const add = (b: Box): void => {
      const by = r + b.hd;
      if (Math.abs(b.x - x) < by && Math.abs(b.z - z) < by) out.push(b);
    };
    for (const o of this.cars) if (o.active) add(o.box);
    for (let k = 0; k < this.filled; k++) if (!not(this.things[k]!.from)) add(this.things[k]!.box);
  }

  /** Somebody who stands in front of a bicycle that lies there pulls it out of the way, to the right (1) or to the left (-1). Returns true when it was one. */
  clearAway(b: Box, yaw: number, side: number): boolean {
    for (let k = 0; k < this.littered; k++) {
      const t = this.things[k]!;
      if (t.box !== b || !saddled(t.obj.arch.key) || t.obj.state !== State.Still) continue;
      this.shove(t.obj, -Math.cos(yaw) * 3.4 * side, Math.sin(yaw) * 3.4 * side);
      return true;
    }
    return false;
  }

  /** Is a car in this junction, or can it no longer stop in front of it, on a way that crosses another one? */
  inside(node: Node, path: Float64Array, hw: number, hd: number): boolean {
    const reach = hd + hw;
    const b = this.other;
    for (const o of this.cars) {
      if (!o.active || o.ahead !== node || !o.next || (o.turn < 0 && !o.over)) continue;
      // It has hardly begun and cannot go on, maybe because of the very one who asks: its tail would swing into them.
      if (o.turn < 1.5 && o.stuck > 2) continue;
      const done = o.turn < 0 || o.turnLen === 0 ? 0 : clamp(Math.floor((o.turn / o.turnLen) * (POINTS - 1)), 0, POINTS - 1);
      b.hw = o.wide / 2;
      b.hd = o.len / 2;
      for (let k = done; k < POINTS; k++) {
        this.trail(o, k, b);
        for (let i = 0; i < path.length; i += 2) {
          const dx = path[i]! - b.x;
          const dz = path[i + 1]! - b.z;
          const along = Math.abs(dx * b.fx + dz * b.fz);
          const beside = Math.abs(dx * b.fz - dz * b.fx);
          if (along < b.hd + reach && beside < b.hw + reach) return true;
        }
      }
    }
    return false;
  }

  /** Does the way of a car through the junction lead through this box? */
  leads(c: Car, b: Box): boolean {
    return this.crosses(c, b, NARROW);
  }

  /** Whoever is inside this box and moves against it with some speed: how fast, and where to. A driver gets a fright. */
  bump(b: Box, not: (g: Guest | null) => boolean, least: number, vx: number, vz: number, jolt: number): [number, number] | null {
    for (const o of this.cars) {
      if (!o.active || depth(b, o.box) < least) continue;
      const by: [number, number] = [o.box.fx * o.v, o.box.fz * o.v];
      if (Math.hypot(by[0] - vx, by[1] - vz) < jolt) continue;
      o.shock = 1.6;
      this.beep(o);
      return by;
    }
    for (let k = 0; k < this.filled; k++) {
      const t = this.things[k]!;
      if (not(t.from) || depth(b, t.box) < least || Math.hypot(t.vx - vx, t.vz - vz) < jolt) continue;
      return [t.vx, t.vz];
    }
    return null;
  }

  /** Can it move sideways to there without touching anybody? */
  private room(c: Car, pull: number): boolean {
    const b = this.probe;
    const was = c.pull;
    c.pull = pull;
    this.pose(c, 0, b);
    c.pull = was;
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      const by = this.passing(o);
      const d = depth(b, by);
      if (d > GRAZE && d > depth(c.box, by)) return false;
    }
    for (let k = 0; k < this.filled; k++) {
      const d = depth(b, this.things[k]!.box);
      if (d > GRAZE && d > depth(c.box, this.things[k]!.box)) return false;
    }
    return true;
  }

  /** x, z and direction on the curve between the two ends. */
  private bend(t: number): [number, number, number, number] {
    const u = 1 - t;
    const px = this.ax + this.adx * this.pull;
    const pz = this.az + this.adz * this.pull;
    const qx = this.bx - this.bdx * this.pull;
    const qz = this.bz - this.bdz * this.pull;
    return [
      u * u * u * this.ax + 3 * u * u * t * px + 3 * u * t * t * qx + t * t * t * this.bx,
      u * u * u * this.az + 3 * u * u * t * pz + 3 * u * t * t * qz + t * t * t * this.bz,
      u * u * (px - this.ax) + 2 * u * t * (qx - px) + t * t * (this.bx - qx),
      u * u * (pz - this.az) + 2 * u * t * (qz - pz) + t * t * (this.bz - qz),
    ];
  }

  private drive(c: Car, dt: number, env: TrafficEnv): void {
    c.spared = Math.max(0, c.spared - dt);
    if (c.crash > 0) {
      c.crash -= dt;
      c.v = 0;
      c.aside = false;
      if (c.crash > 0) return;
      c.crash = 0;
      c.spared = 9;
      c.stuck = 0;
    }
    // Straightens up again as soon as it moves.
    c.jolt -= clamp(c.jolt, -0.16 * c.v * dt, 0.16 * c.v * dt);
    const node = c.ahead;
    const j = this.world.cutter.junction(node);
    if (!c.next) this.choose(c, j, env);
    const next = c.next!;
    const enter = c.line.length - this.clear(c.line, c.dir, true);
    const stopAt = enter - 1;
    // Nothing to look out for where a road simply goes on.
    const open = j.through && !j.rail;
    let gap = Infinity;
    const front = c.s + c.len / 2;
    const { duty } = c;
    const rush = c.rushing;
    if (duty) this.squeeze(c, next, enter);
    else this.makeWay(c, dt);
    // It has moved sideways since it chose its way.
    if (c.turn < 0 && Math.abs(c.pull - c.traced) > 0.02) this.trace(c);

    // Whoever cannot stop any more drives on, unless they stopped there for somebody on foot or crawl over the line: the light may have changed.
    const bound = !c.pass || front + (c.v * c.v) / (2 * SOFT) <= stopAt + 0.3 || (c.v < 0.5 && (j.signal || front <= stopAt + 0.6)) || (j.signal && c.v < CRAWL && front + (c.v * c.v) / (2 * SOFT) <= enter);
    if (c.turn < 0 && !open && bound && front > stopAt - 34) {
      c.gives = false;
      c.due = Math.max(0, c.due - dt);
      c.pass = this.mayEnter(c, j, env);
      c.wants = c.pass || c.gives;
      if (!c.pass) {
        gap = Math.min(gap, stopAt - front);
        if (c.v < 0.5) {
          c.waited += dt;
          if (c.gives) c.ceded += dt;
          if (c.ceded > TURN && c.queued > 0) {
            c.due = DUE;
            c.ceded = 0;
          }
          if (front > stopAt - 2) c.queued += dt;
        }
        if (c.waited > (rush ? STUBBORN : 14)) {
          this.choose(c, j, env);
          c.waited = 0;
        }
      }
    }
    // Before the lanes become fewer they become one queue.
    const merging = c.line.lanes > next.lanes && c.s > c.line.length - 30;
    for (const o of this.cars) {
      if (o === c || !o.active || o.line !== c.line || o.dir !== c.dir || (o.lane !== c.lane && !merging)) continue;
      // Cars inside the junction keep the identity of the road they came from.
      const os = o.s + Math.max(0, o.turn);
      const cs = c.s + Math.max(0, c.turn);
      // Past those who have made room.
      if (rush && o.tucked && this.inMiddle(c)) continue;
      if (os > cs || (os === cs && this.cars.indexOf(o) < this.cars.indexOf(c))) gap = Math.min(gap, os - cs - (o.len + c.len) / 2 - 1.3);
    }
    if (c.turn >= 0 || open) {
      const last = this.lastIn(next, c.nextDir, c.nextLane, c);
      const target = rush && last?.tucked && this.inMiddle(c) ? null : last;
      const left = c.turn >= 0 ? c.turnLen - c.turn : enter - c.s + c.turnLen;
      if (target) gap = Math.min(gap, left + (target.s - this.clear(next, c.nextDir, false)) - (target.len + c.len) / 2 - 1.2);
    }
    // Brake for the abyss, unless it is already too late.
    const o = c.obj;
    let cap = c.top;
    if (c.line.kind === 'lane') cap *= 0.8;
    if (o.arch === ARCH.bus) cap = Math.min(cap, this.serve(c, dt, env));
    if (duty) {
      cap = duty.there ? 0 : Math.min(cap, 2.5 + Math.sqrt(2 * 4 * Math.max(0, Math.hypot(duty.x - o.x, duty.z - o.z) - duty.near)));
      if (c.side < 0) gap = Math.min(gap, this.oncoming(c));
      // Not right behind a junction: others are still on their way out of it.
    } else if (c.aside) cap = c.tucked && c.s > this.clear(c.line, c.dir, false) + c.len / 2 + ROOMY ? 0 : Math.min(cap, 3.5);
    // Slowly while it stands: a car can hardly go sideways.
    const shift = (rush ? 2.4 : clamp(0.2 + c.v * 0.3, 0.5, 1.6)) * dt;
    // Not in a junction, nor right in front of it: there everybody else counts on the way that was chosen.
    // Nor back into the lane while there is nowhere to drive to, or to where somebody else is.
    if (c.pull !== c.side && c.turn < 0 && !c.over && (duty || c.aside || c.v > 0.3 || c.side > c.pull)) {
      const pull = clamp(c.side, c.pull - shift, c.pull + shift);
      if (this.room(c, pull)) c.pull = pull;
    }
    if (c.swing > 0) cap = Math.min(cap, 3);
    if (c.way !== 0 && !open && (c.turn >= 0 || enter - c.s < 4)) cap = Math.min(cap, c.way === 2 ? 3 : 5.2);
    const hx = env.x - o.x;
    const hz = env.z - o.z;
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    const ahead = hx * fx + hz * fz;
    const beside = Math.abs(hx * fz - hz * fx);
    c.honk = Math.max(0, c.honk - dt);
    if (c.hunter) {
      if (Math.hypot(hx, hz) < env.r + 9) gap = Math.min(gap, 0);
    } else if (ahead > 0 && beside < env.r + 1.4 && ahead < env.r + 9 + c.len / 2) {
      // Whoever has looked into it for long enough tries another road, or else creeps across if it is small.
      if (c.v < 0.1) c.faced += dt;
      if (c.faced > NERVE && ahead < env.r + c.len / 2 + BRINK && saddled(o.arch.key)) {
        // They get off beside it and run. It falls to the other side, where the kerb is.
        this.release(c, 0, 0);
        this.shove(o, -Math.cos(c.yaw) * 2, Math.sin(c.yaw) * 2);
        return;
      }
      if (c.faced > FACED && this.turnRound(c)) c.faced = 0;
      if (c.faced > FACED * 2 && env.r < o.arch.w * o.sx * 0.8) cap = Math.min(cap, 2);
      else gap = Math.min(gap, ahead - env.r - c.len / 2 - 1);
    } else if (c.v > 1) c.faced = 0;

    const seen = this.sight(c);
    c.stuck = seen < 0.3 && c.v < 0.1 ? c.stuck + dt : 0;
    const foe = c.foe as Car | null;
    if (c.stuck > WRITTEN_OFF && (c.spared > 0 || (foe !== null && foe.foe === c && foe.stuck > WRITTEN_OFF && depth(c.box, foe.box) > GRAZE))) {
      // Nothing doing. It stays there until somebody pushes it aside, or something eats it.
      this.release(c);
      this.world.abandon(o);
      return;
    }
    gap = Math.min(gap, this.avoid(c, dt, fx, fz, seen));
    // It has just turned round: all of the above was about the other direction.
    if (!c.next) {
      c.v = 0;
      c.pass = c.over = false;
      this.place(c);
      return;
    }
    if (c.blind && c.turn >= 0) gap = Math.min(gap, this.startled(c, fx, fz));
    const want = gap <= 0.05 ? 0 : Math.min(cap, Math.sqrt(2 * 7 * gap));
    // People step out without warning. Real brakes are not always good enough.
    const clear = this.yieldTo(c, dt, fx, fz);
    c.shock = Math.max(0, c.shock - dt);
    let careful = clear <= 0.05 || c.shock > 0 ? 0 : Math.sqrt(2 * 6 * clear);
    if (c.held > PATIENCE) careful = Math.max(careful, 1.5);
    if (want < c.v || careful < c.v) c.v = Math.max(0, Math.min(Math.max(want, c.v - 16 * dt), Math.max(careful, c.v - BRAKE * dt)));
    else c.v = Math.min(want, careful, c.v + 4.6 * dt);

    const move = c.v * dt;
    c.swing = Math.max(0, c.swing - move / SWING);
    if (c.turn >= 0) c.turn += move;
    else {
      c.s += move;
      if (c.s >= enter) {
        c.turn = c.s - enter;
        c.s = enter;
      }
    }
    c.over = c.pass && c.turn < 0 && c.s + c.len / 2 + (c.v * c.v) / (2 * SOFT) > stopAt + 0.3;
    if (c.turn >= c.turnLen) {
      const over = c.turn - c.turnLen;
      c.pull = this.lean(c);
      c.lane = c.nextLane;
      c.line = next;
      c.dir = c.nextDir;
      if (c.route) {
        const n = (c.leg + 1) % c.route.legs.length;
        const { line, dir } = c.route.legs[n]!;
        c.leg = c.leg >= 0 && line === next && dir === c.dir ? n : this.leg(c.route, next, c.dir);
      }
      c.s = this.clear(next, c.dir, false) + over;
      c.next = null;
      c.turn = -1;
      c.pass = c.over = false;
      c.waited = c.queued = c.ceded = c.due = 0;
      c.looked = false;
      c.halt = null;
    }
    this.place(c);
  }

  /** Somebody who did not look sees another car at the last moment. Some brake, and that lasts a second or two. */
  private startled(c: Car, fx: number, fz: number): number {
    if (!c.quick) return Infinity;
    for (const o of this.cars) {
      if (o === c || !o.active || o.turn < 0 || o.ahead !== c.ahead || o.line === c.line) continue;
      const dx = o.obj.x - c.obj.x;
      const dz = o.obj.z - c.obj.z;
      const ahead = dx * fx + dz * fz;
      if (ahead < 0 || ahead > c.len / 2 + 7 || Math.abs(dx * fz - dz * fx) > o.len / 2 + 3) continue;
      this.beep(c);
      if (c.v < 0.3) c.quick = false;
      return Math.max(0, ahead - c.len / 2 - 2.2);
    }
    return Infinity;
  }

  /**
   * Vehicles that run into each other. Nobody who looks does: one of them was thrown at the other, was pulled
   * along, or did not look.
   */
  private collide(): void {
    const { cars } = this;
    for (let a = 0; a < cars.length; a++) {
      const c = cars[a]!;
      if (!c.active) continue;
      for (let k = this.littered; k < this.filled; k++) {
        const t = this.things[k]!;
        // A bicycle is the one that falls over.
        if (t.obj.state === State.Driven && saddled(t.obj.arch.key)) continue;
        if (t.vx * t.vx + t.vz * t.vz < BUMP * BUMP || depth(c.box, t.box) < DENT) continue;
        const v = Math.hypot(t.vx, t.vz);
        if (this.hit(c, t, v)) break;
      }
      // What has fallen onto it, or right in front of it, is pushed off to the side.
      for (let k = 0; k < this.littered; k++) {
        const { obj, box } = this.things[k]!;
        if (obj.state !== State.Still || obj.need > HEAVY || obj.arch.key === 'stake' || depth(c.box, box) < DENT) continue;
        const s = this.way(c, this.rightOf(c, obj) ? 1 : -1, box);
        if (s === 0) continue;
        this.shove(obj, c.box.fx - c.box.fz * s * 5, c.box.fz + c.box.fx * s * 5);
      }
      if (!c.active || c.spared > 0) continue;
      for (let b = a + 1; b < cars.length; b++) {
        const o = cars[b]!;
        const dx = o.box.x - c.box.x;
        // Nearly all of them are far apart.
        if (dx > LONGEST || dx < -LONGEST || !o.active || o.spared > 0 || (c.crash > 0 && o.crash > 0)) continue;
        if (depth(c.box, o.box) < DENT) continue;
        const v = Math.hypot(c.box.fx * c.v - o.box.fx * o.v, c.box.fz * c.v - o.box.fz * o.v);
        if (v < BUMP) continue;
        this.crashed((c.obj.x + o.obj.x) / 2, (c.obj.z + o.obj.z) / 2, v);
        // One after the other they get going again, so the junction clears by itself.
        const wait = this.rng.range(8, 12);
        this.dent(c, wait);
        this.dent(o, wait + 3);
        break;
      }
    }
  }

  private crashed(x: number, z: number, v: number): void {
    this.crashes++;
    this.onCrash(x, z, v);
    this.people?.gape(x, z);
  }

  /** It stands there for a while, a little askew. */
  private dent(c: Car, wait: number): void {
    if (saddled(c.obj.arch.key)) return this.topple(c);
    c.crash = Math.max(c.crash, wait);
    c.v = 0;
    c.blind = false;
    const jolt = this.rng.range(0.16, 0.4) * (this.rng.chance(0.5) ? 1 : -1);
    const was = c.jolt;
    c.jolt = jolt;
    this.place(c);
    if (!this.wedged(c)) return;
    // Not into somebody else.
    c.jolt = -jolt;
    this.place(c);
    if (!this.wedged(c)) return;
    c.jolt = was;
    this.place(c);
  }

  /** Is it well inside another car? */
  private wedged(c: Car): boolean {
    for (const o of this.cars) if (o !== c && o.active && depth(c.box, o.box) > DENT * 3) return true;
    return false;
  }

  /** Something slides into a car. Slow or small it stops there and leaves a dent, else it takes the car along. Returns true when it did. */
  private hit(c: Car, t: Thing, v: number): boolean {
    const weight = t.obj.need / c.obj.need;
    if (weight < 0.3) return false;
    if (c.crash <= 0) this.crashed((c.obj.x + t.obj.x) / 2, (c.obj.z + t.obj.z) / 2, v);
    if (v < HURLED || weight < 0.6) {
      if (c.crash <= 0) this.dent(c, this.rng.range(6, 9));
      if (t.from) t.from.vx = t.from.vz = 0;
      return !c.active;
    }
    // The two share the speed, so one thing on the loose does not sweep a whole street.
    const share = Math.min(0.5, SHOVED / v);
    if (t.from) {
      t.from.vx *= 0.5;
      t.from.vz *= 0.5;
    }
    const vx = t.vx * share + c.box.fx * c.v * 0.3;
    const vz = t.vz * share + c.box.fz * c.v * 0.3;
    this.release(c, vx, vz);
    this.shove(c.obj, vx, vz);
    return true;
  }

  /** Is something fast on its way to this place? */
  readonly rushing = (x: number, z: number): boolean => {
    for (const c of this.cars) {
      if (!c.active || c.v < 3) continue;
      const dx = x - c.obj.x;
      const dz = z - c.obj.z;
      if (Math.abs(dx) + Math.abs(dz) < 26 && dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw) > 0) return true;
    }
    return false;
  };

  /** Room in front of the car before it reaches somebody. Also deals with those it does reach. */
  private yieldTo(c: Car, dt: number, fx: number, fz: number): number {
    const { people } = this;
    let gap = Infinity;
    if (!people) return gap;
    const o = c.obj;
    const front = c.len / 2;
    const side = c.wide / 2;
    for (const w of people.exposed) {
      const p = w.obj;
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      if (dx > 24 || dx < -24 || dz > 24 || dz < -24 || !w.active || !w.exposed) continue;
      const ahead = dx * fx + dz * fz;
      if (ahead < -front || ahead > front + 16) continue;
      const beside = dx * fz - dz * fx;
      if (Math.abs(beside) < side + 0.3 && ahead < front + 0.35) {
        if (c.v > 2.5 && w.alit <= 0) {
          people.knock(w, fx, fz, c.v);
          c.shock = 1.6;
          this.beep(c);
        } else if (c.v > 0.05) {
          // A gentle bumper.
          const push = Math.min(side + 0.35 - Math.abs(beside), 2.4 * dt) * (beside < 0 ? -1 : 1);
          p.x += fz * push;
          p.z -= fx * push;
        }
        if (ahead < front - 0.4) continue;
      }
      // Where will they be in a moment?
      const drift = w.mode === 'idle' || w.mode === 'wait' ? 0 : (Math.sin(w.yaw) * fz - Math.cos(w.yaw) * fx) * w.speed * 0.8;
      const soon = beside + drift;
      const lim = side + 0.55;
      if (Math.min(Math.abs(beside), Math.abs(soon)) > lim && beside * soon > 0) continue;
      gap = Math.min(gap, Math.max(0, ahead - front - 1));
    }
    if (gap < 1.2 && c.v < 1.6) {
      if (c.held < 1 && c.held + dt >= 1) this.beep(c);
      c.held += dt;
    } else if (gap > 3) c.held = 0;
    return gap;
  }

  private beep(c: Car): void {
    if (c.honk > 0) return;
    c.honk = 4;
    this.onHonk(c.obj.x, c.obj.z);
  }

  /** Room in front of the car before whatever it sees. Something that fell on the road does not move by itself, so the driver has to do something about it. */
  private avoid(c: Car, dt: number, fx: number, fz: number, gap: number): number {
    const what = this.what?.obj;
    if (!what || what.state !== State.Still || gap > 1.5) {
      c.blocked = Math.max(0, c.blocked - dt);
      return gap;
    }
    if (c.v < 0.4) c.blocked += dt;
    if (c.blocked > 1.5 && c.blocked - dt <= 1.5) this.beep(c);
    // Small things soon, sooner in the middle of a junction, at once when it is urgent, large ones only when there is no other way out.
    if (c.blocked > (what.need < 2.4 ? (c.rushing ? 1 : c.turn >= 0 ? 1.5 : 3.5) : 12)) {
      const was = c.pushed;
      // It has hardly moved: there is a wall or a post on that side.
      const stays = was.side !== 0 && Math.abs(what.x - was.x) + Math.abs(what.z - was.z) < 0.6;
      const s = this.way(c, stays ? -was.side : this.rightOf(c, what) ? 1 : -1, this.what!.box);
      if (s !== 0) {
        Object.assign(was, { x: what.x, z: what.z, side: s });
        this.shove(what, fx * 3 - fz * s * 5, fz * 3 + fx * s * 5);
      }
      // Somebody stands on both sides of it: a little later, then.
      c.blocked = s !== 0 ? 0 : c.blocked - 1;
    } else if (c.blocked > 5 && this.turnRound(c)) return Infinity;
    return gap;
  }

  /** To which side something can be pushed out of the lane: 1 to the right, -1 to the left, 0 when somebody on a bicycle is in the way on both. `s` is tried first. */
  private way(c: Car, s: number, box: Box): number {
    const b = this.probe;
    let any = 0;
    for (const side of [s, -s]) {
      b.fx = box.fx;
      b.fz = box.fz;
      b.hw = box.hw;
      b.hd = box.hd;
      let free = true;
      for (let d = 0.8; d < 3.5 && free; d += 0.8) {
        b.x = box.x + (c.box.fx * 0.6 - c.box.fz * side) * d;
        b.z = box.z + (c.box.fz * 0.6 + c.box.fx * side) * d;
        for (let k = this.littered; k < this.filled && free; k++) {
          const t = this.things[k]!;
          free = !(t.obj.state === State.Driven && saddled(t.obj.arch.key) && depth(b, t.box) > 0);
        }
      }
      if (!free) continue;
      b.x = box.x + (c.box.fx * 0.6 - c.box.fz * side) * 1.6;
      b.z = box.z + (c.box.fz * 0.6 + c.box.fx * side) * 1.6;
      if (!this.bars(c, b)) return side;
      any ||= side;
    }
    return any;
  }

  /** Would something lie right in front of another car there? That one would only push it back. */
  private bars(c: Car, b: Box): boolean {
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      const { fx, fz } = o.box;
      const dx = b.x - o.box.x;
      const dz = b.z - o.box.z;
      const on = dx * fx + dz * fz;
      if (on < 0 || on > o.box.hd + 6) continue;
      const wide = Math.abs(b.fx * fz - b.fz * fx) * b.hd + Math.abs(b.fx * fx + b.fz * fz) * b.hw;
      if (Math.abs(dx * fz - dz * fx) < o.box.hw + wide) return true;
    }
    return false;
  }

  /** Is the kerb the closer way out for something in the lane? */
  private rightOf(c: Car, o: Obj): boolean {
    const dx = o.x - c.obj.x;
    const dz = o.z - c.obj.z;
    return -dx * Math.cos(c.yaw) + dz * Math.sin(c.yaw) > -1.2;
  }

  /** A U-turn into the opposite lane, when that is free. */
  private turnRound(c: Car): boolean {
    if (c.turn >= 0 || c.swing > 0 || c.len > 8 || c.hunter) return false;
    const { line } = c;
    const dir = -c.dir;
    const s = line.length - c.s;
    if (s < this.clear(line, dir, false) + c.len / 2 || s > line.length - this.clear(line, dir, true) - c.len / 2 - 2) return false;
    for (const o of this.cars) if (o !== c && Traffic.on(o, line, dir, c.lane) && Math.abs(o.s - s) < (o.len + c.len) / 2 + (o.s < s ? 5 + o.v : 5)) return false;
    const { next, pull } = c;
    c.dir = dir;
    c.s = s;
    c.next = null;
    c.swing = 1;
    c.pull = c.side = keep(c, line, c.lane);
    // It needs the whole width of the road for a moment.
    if (!this.sweeps(c)) {
      c.dir = -dir;
      c.s = line.length - s;
      c.next = next;
      c.swing = 0;
      c.pull = pull;
      return false;
    }
    c.blocked = c.held = c.waited = c.queued = c.ceded = c.due = 0;
    c.halt = null;
    c.looked = true;
    return true;
  }

  /** Is there room for a car on every bit of its way round? */
  private sweeps(c: Car): boolean {
    const b = this.probe;
    for (let by = 0; by <= SWING + 1; by += 0.5) {
      this.pose(c, by, b);
      b.hw += APART;
      b.hd += APART;
      for (const o of this.cars) if (o !== c && o.active && depth(b, this.passing(o)) > 0) return false;
      for (let k = 0; k < this.filled; k++) if (depth(b, this.things[k]!.box) > GRAZE) return false;
    }
    return true;
  }

  /** The middle of the road, or close enough to pass everybody else. */
  private inMiddle(c: Car): boolean {
    return c.pull < 0.5 - laneAt(c.line, c.lane);
  }

  /** A siren takes the middle of the road as long as somebody is in front of it. */
  private squeeze(c: Car, next: Line, enter: number): void {
    if (!c.rushing) {
      c.side = berthing(c);
      return;
    }
    let busy = false;
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      if (o === c.foe && c.stuck > 1 && c.turn < 0 && o.turn >= 0 && o.next === c.line && o.nextDir !== c.dir) {
        // Face to face with somebody who is turning into this road and cannot get out of the junction.
        busy = false;
        break;
      }
      if (o.duty) {
        // Two of them do not meet in the middle: each keeps to its own side until they have passed.
        const d = c.line.length - o.s - c.s;
        if (c.turn >= 0 || o.turn >= 0 || o.line !== c.line || o.dir === c.dir || d < -(o.len + c.len) / 2 || d > HEARD) continue;
        busy = false;
        break;
      }
      if (o.line === c.line && o.dir === c.dir && o.turn < 0 && c.turn < 0) busy ||= o.s > c.s - (o.len + c.len) / 2 - 1 && o.s < c.s + 24;
      else if (o.line === next && o.dir === c.nextDir && o.turn < 0 && c.s > enter - 12) busy ||= o.s < this.clear(next, c.nextDir, false) + 20;
    }
    c.side = busy ? -laneAt(c.turn >= 0 ? next : c.line, c.turn >= 0 ? c.nextLane : c.lane) : keep(c, c.line, c.lane);
  }

  /** Room in front of a siren in the middle of the road before somebody who comes the other way and has not moved over. */
  private oncoming(c: Car): number {
    let gap = Infinity;
    if (c.turn >= 0) return gap;
    for (const o of this.cars) {
      if (!o.active) continue;
      if ((o.turn >= 0 || o.over) && o.next === c.line && o.nextDir !== c.dir && o.nextLane === 0) {
        // On its way out of the junction into this road. It needs room there before it can move over.
        const d = c.line.length - this.clear(c.line, -c.dir, false) - o.len - ROOMY - c.s - c.len / 2;
        if (d > 0) gap = Math.min(gap, d);
        continue;
      }
      if (o.line !== c.line || o.dir === c.dir || o.lane > 0 || o.turn >= 0 || o.tucked) continue;
      const d = c.line.length - o.s - c.s - (o.len + c.len) / 2;
      if (d > -1 && d < 26) gap = Math.min(gap, Math.max(0, d - 2) / 2);
    }
    return gap;
  }

  /** Whoever hears a siren on this road keeps to the kerb until it has passed, but not forever. */
  private makeWay(c: Car, dt: number): void {
    c.deaf = Math.max(0, c.deaf - dt);
    const near = this.sirens.length > 0 && c.turn < 0 && c.dwell < 0 && c.swing <= 0 && this.hears(c);
    if (near) {
      if (c.v < 0.5) c.gave += dt;
      if (c.gave > POLITE) {
        c.deaf = DEAF;
        c.gave = 0;
      }
    } else c.gave = 0;
    c.aside = near;
    c.side = near ? berthing(c) : keep(c, c.line, c.lane);
  }

  private hears(c: Car): boolean {
    for (const s of this.sirens) {
      // Face to face with it: neither of them gets any further before this one has moved over.
      if (s === c.foe && s.line === c.line) return true;
      const half = (c.len + s.len) / 2 + 2;
      if (s.line === c.line && s.turn < 0) {
        // Metres from the siren to this car, in the direction in which the siren goes.
        const d = s.dir === c.dir ? c.s - s.s : c.line.length - c.s - s.s;
        // Out of patience, but nobody drives off while one of them is coming past.
        if (c.deaf > 0 && (d > half + 5 || s.v < 0.3)) continue;
        if (d > -half && d < HEARD) return true;
      } else if (s.next === c.line && c.deaf <= 0) {
        const left = s.turn >= 0 ? 0 : s.line.length - s.s;
        const d = s.nextDir === c.dir ? c.s : c.line.length - c.s;
        if (left < NEARBY && d < HEARD - left) return true;
      }
    }
    return false;
  }

  /** The bus stop on this side of this street that is still standing. */
  private stop(line: Line, side: number): Halt | null {
    for (const c of this.world.chunks.values()) for (const h of c.halts) if (h.kind === 'bus' && h.line === line && h.side === side && h.standing) return h;
    return null;
  }

  /** Bus driver at work. Returns the speed that the next stop allows. */
  private serve(c: Car, dt: number, env: TrafficEnv): number {
    const o = c.obj;
    const { people } = this;
    if (!c.looked && c.turn < 0 && people) {
      c.looked = true;
      const halt = this.stop(c.line, c.dir);
      if (halt && (halt.waiting || o.riders > 2) && this.berth(c, halt) - c.s > (c.v * c.v) / 5) c.halt = halt;
    }
    const h = c.halt;
    c.doors = clamp(c.dwell > 0.2 ? 1 : 0, c.doors - 1.8 * dt, c.doors + 1.8 * dt);
    if (!c.aside && h && this.berth(c, h) - c.s < 13) c.side = Math.max(c.side, 0.45);
    // Nobody drives off with open doors.
    if (!h || !people) return c.doors > 0 ? 0 : Infinity;
    const d = this.berth(c, h) - c.s;
    const danger = Math.hypot(h.x - env.x, h.z - env.z) < env.r * 1.5 + 9;
    if (!h.standing || danger || d < -1) {
      c.halt = null;
      c.dwell = -1;
      return c.doors > 0 ? 0 : Infinity;
    }
    if (c.dwell < 0) {
      if (d > 0.15) return Math.max(0.5, Math.sqrt(2 * 2.6 * d));
      c.dwell = 0;
      c.exit = 0.9;
      c.off = Math.max(0, Math.min(o.riders - 1, 1 + this.rng.int(5)));
    }
    c.dwell += dt;
    h.open(env.tick);
    const kerb = c.line.half + 0.55 - laneAt(c.line, c.lane) - c.pull;
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    // First out through the back, then in through the front.
    const at = BUS_DOORS[c.off > 0 ? 1 : 0];
    if (c.doors > 0.8) h.door(o.x + fx * at - fz * kerb, o.z + fz * at + fx * kerb, o);
    c.exit -= dt;
    if (c.off > 0 && c.exit <= 0) {
      c.off = people.alight(h, 0, o) ? c.off - 1 : 0;
      c.exit = 0.7;
    }
    const done = c.off <= 0 && (!h.waiting || o.riders >= ROOM.bus);
    if ((done && c.dwell > 3) || c.dwell > 16) {
      c.halt = null;
      c.dwell = -1;
    }
    return 0;
  }

  /** Where the middle of a bus comes to rest: clear of both junctions. */
  private berth(c: Car, h: Halt): number {
    const lo = this.clear(c.line, c.dir, false) + c.len / 2 + 0.5;
    const hi = c.line.length - this.clear(c.line, c.dir, true) - c.len / 2 - 1.6;
    return clamp(h.s, Math.min(lo, hi), hi);
  }

  /** Rearmost car on a stretch of road. */
  private lastIn(line: Line, dir: number, lane: number, not: Car): Car | null {
    let last: Car | null = null;
    for (const o of this.cars) if (o !== not && Traffic.on(o, line, dir, lane) && (!last || o.s < last.s)) last = o;
    return last;
  }

  private mayEnter(c: Car, j: Junction, env: TrafficEnv): boolean {
    const { node } = j;
    if (j.rail && env.railClosed(node)) return false;
    const rush = c.rushing;
    // It comes from the middle of the road, not from its lane.
    if (rush) this.trace(c);
    else {
      for (const s of this.sirens) {
        // Nobody overlooks a siren.
        if (s.ahead === node) c.blind = false;
        if (s.ahead !== node || s.turn >= 0 || c.waited > POLITE || (s.line === c.line && s.dir === c.dir)) continue;
        if (s.line.length - s.s < NEARBY) return false;
      }
    }
    let group = 0;
    let lit = false;
    if (j.signal) {
      const k = j.arms.findIndex((a) => a.line === c.line && a.start === c.dir < 0);
      group = j.arms[k]!.group;
      lit = this.world.lit(node, k);
      if (lit) {
        // Whoever has a light can rely on it.
        c.blind = false;
        if (!rush && signalPhase(this.world.seed, node.id, env.time) !== group) return false;
      }
    }
    const next = c.next!;
    const out = this.clear(next, c.nextDir, false);
    if (this.full(c, next, out)) return false;
    if (this.crossing(c)) {
      c.gives = true;
      return false;
    }
    // Past those who made room, but only when there is enough of it to get out of the junction.
    if (rush && !this.fits(c, next, out)) return false;
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      if (o.turn < 0) {
        // Somebody whose tail still sticks out of a road that starts here.
        const behind = o.dir > 0 ? o.line.a : o.line.b;
        if (behind === node && o.s - o.len / 2 < this.clear(o.line, o.dir, false) + 1 && this.crosses(c, o.box)) return false;
      }
      if (o.ahead !== node || !o.next) continue;
      // It has hardly begun and its tail would swing into the very one who asks, who can still drive out from beside it.
      if (o.foe === c && o.turn >= 0 && o.turn < 1.5 && o.stuck > 2) continue;
      if (o.line === c.line && o.dir === c.dir && o.lane === c.lane) {
        // Not after somebody who has got stuck in there.
        if (o.turn >= 0 && o.v < 1) return false;
        continue;
      }
      // From the moment it cannot stop any more, not only once it is in there.
      if (o.turn >= 0 || o.over) {
        // Never while somebody is still on a path that crosses this one, except for those who do not look.
        if ((!c.blind || o.crash > 0) && this.meets(c, o)) return false;
        continue;
      }
      // Where the light is gone, streams that never end would keep somebody from another side waiting for ever.
      if (j.signal && !lit && !rush && o.queued > OVERDUE && c.queued < KIND && this.meets(c, o) && !this.full(o, o.next, this.clear(o.next, o.nextDir, false))) return false;
      // On red, only when everybody who has green can still stop.
      if (rush && o.v > 3 && o.line !== c.line && o.line.length - this.clear(o.line, o.dir, true) - o.s - o.len / 2 < (o.v * o.v) / 10 && this.meets(c, o)) return false;
      // Turning left means waiting for those who come the other way.
      if (lit && c.way < 0 && o.way >= 0 && c.waited < 9 && o.v > 2 && o.line !== c.line) {
        const arm = j.arms.find((a) => a.line === o.line && a.start === o.dir < 0);
        if (arm?.group === group && o.line.length - arm.clear - o.s < 16 && this.meets(c, o)) return false;
      }
      // Long and wide ones need more room than their lane: nobody may be about to stop at the line there.
      // Whoever stands there already may be waiting for this one, and both would wait for ever. It stops when it gets too close.
      if (o.line === c.line && o.dir === c.dir) continue;
      const left = o.line.length - this.clear(o.line, o.dir, true) - 1 - o.s - o.len / 2;
      if (left > (o.rushing ? NEARBY : 14)) continue;
      this.pose(o, Math.max(0, left), this.other);
      if (o.v > 0.1 && this.crosses(c, this.other, NARROW)) return false;
    }
    return true;
  }

  /** Is there no room for this car on the road behind the junction? */
  private full(c: Car, next: Line, out: number): boolean {
    const last = this.lastIn(next, c.nextDir, c.nextLane, c);
    return last !== null && last.s - last.len / 2 < out + c.len + 1.5 && !(c.rushing && last.tucked && last.crash <= 0);
  }

  /** Does nobody stand where a siren comes out of a junction? */
  private fits(c: Car, next: Line, out: number): boolean {
    const b = this.probe;
    b.hw = c.wide / 2;
    b.hd = c.len / 2;
    const off = laneAt(next, c.nextLane) + this.lean(c);
    for (const o of this.cars) {
      if (o === c || !o.active || o.line !== next || o.turn >= 0) continue;
      for (let by = 0; by <= c.len + 2; by += 1) {
        glide(next, c.nextDir, out + by, off, b);
        if (depth(b, o.box) > GRAZE) return false;
      }
    }
    return true;
  }

  /** Do the ways of two cars through the same junction come too close? Only what the other one still has to do counts. */
  private meets(c: Car, o: Car): boolean {
    const done = o.turn < 0 || o.turnLen === 0 ? 0 : clamp(Math.floor((o.turn / o.turnLen) * (POINTS - 1)), 0, POINTS - 1);
    const b = this.other;
    b.hw = o.wide / 2;
    b.hd = o.len / 2;
    for (let k = done; k < POINTS; k++) {
      this.trail(o, k, b);
      if (this.crosses(c, b)) return true;
    }
    return false;
  }

  /** Does the way of a car through the junction lead through this box, or right past it? */
  private crosses(c: Car, o: Box, apart = APART): boolean {
    const b = this.probe;
    b.hw = c.wide / 2 + apart;
    b.hd = c.len / 2 + apart;
    const near = b.hw + o.hw;
    const reach = Math.sqrt(b.hw * b.hw + b.hd * b.hd) + Math.sqrt(o.hw * o.hw + o.hd * o.hd);
    for (let k = 0; k < POINTS; k++) {
      const dx = c.path[k * 2]! - o.x;
      const dz = c.path[k * 2 + 1]! - o.z;
      const d = dx * dx + dz * dz;
      if (d > reach * reach) continue;
      if (d < near * near) return true;
      this.trail(c, k, b);
      if (depth(b, o) > 0) return true;
    }
    return false;
  }

  private place(c: Car): void {
    const o = c.obj;
    if (c.turn < 0) {
      const u = c.swing * c.swing * (3 - 2 * c.swing);
      const [x, z, dx, dz] = ride(c.line, c.dir, c.s, laneAt(c.line, c.lane) * (1 - 2 * u) + c.pull);
      o.x = x;
      o.z = z;
      c.yaw = Math.atan2(dx, dz) + u * Math.PI;
    } else {
      this.ends(c, this.clear(c.line, c.dir, true), this.clear(c.next!, c.nextDir, false));
      const [x, z, dx, dz] = this.bend(Math.min(1, c.turn / c.turnLen));
      o.x = x;
      o.z = z;
      if (dx * dx + dz * dz > 1e-6) c.yaw = Math.atan2(dx, dz);
    }
    o.setYaw(c.yaw + c.jolt);
    cover(o, c.box);
    this.world.stage.moved(o);
    if (saddled(o.arch.key)) this.saddles.carry(o);
  }
}

/** How far to the kerb a car has to go so that a siren can pass in the middle. A wide one goes up on the pavement. */
function berthing(c: Car): number {
  return clamp(MIDDLE + c.wide / 2 - laneAt(c.line, 0), 0.4, 1.3);
}

/** How far a wide vehicle keeps to the right on a narrow road, so that others can pass it on the other side. */
function keep(c: Car, line: Line, lane: number): number {
  return lane > 0 ? 0 : Math.max(0, c.wide / 2 + MARGIN - laneAt(line, 0));
}

/** How many roads meet at a node. */
function roads(n: Node): number {
  let k = 0;
  for (const l of n.lines) if (ROADS[l.kind]) k++;
  return k;
}
