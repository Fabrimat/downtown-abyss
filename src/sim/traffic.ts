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
 * themselves, and some of them do not. Only they can cause a crash.
 *
 * A vehicle on duty goes down the middle of the road while everybody else keeps to the kerb. It may
 * pass a red light, but never the rule above: it waits until its way through the junction is free.
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import type { Halt } from './halts';
import { ROOM, type People } from './people';
import type { Route } from './plan/buses';
import { ROADS, type Line, type Node } from './plan/net';
import { laneAt, ride, turning, type Junction } from './plan/streets';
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
/** Points on the path through a junction, and how close two paths may come. */
const POINTS = 10;
const APART = 2.3;
/** Share of drivers who do not look where a traffic light is missing, and how many of them still brake in time. */
const BLIND = 0.1;
const QUICK = 0.55;
/** Accidents at the same time. */
const CRASHES = 2;
/** Metres at which a siren is heard, on the road and before a junction. */
const HEARD = 42;
const NEARBY = 30;
/** Half the width that is kept free in the middle of the road for a siren. */
const MIDDLE = 1.45;
/** Seconds that anybody stands aside, and seconds until the next time after that. */
const POLITE = 9;
const DEAF = 12;
/** Metres behind a junction that stay free for the next car. */
const ROOMY = 7;
/** Seconds that a siren waits in front of a junction before it tries another way. */
const STUBBORN = 5;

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
  len = 4;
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
  waited = 0;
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
  ['delivery', 1.3, [0xe4574c, 0x4aa38a, 0xf0b23a]],
  ['campervan', 0.7, [0x4aa38a, 0xe98a3c, 0x2f7fa8]],
  ['motorhome', 0.6, [0x4aa38a, 0xd9574a, 0x2f7fa8]],
];
const MIX_TOTAL = MIX.reduce((n, m) => n + m[1], 0);

export class Traffic {
  readonly cars: Car[] = [];
  /** Wanted number of ordinary cars. */
  target = 30;
  people: People | null = null;
  /** Throws something that lies in the way aside. */
  shove: (o: Obj, vx: number, vz: number) => void = () => undefined;
  /** Called when a driver leans on the horn. */
  onHonk: (x: number, z: number) => void = () => undefined;
  /** Called when two vehicles run into each other, with the speed. */
  onCrash: (x: number, z: number, v: number) => void = () => undefined;
  /** Accidents so far. */
  crashes = 0;
  /** Wrecks and crates that lie on the asphalt. */
  private readonly debris: Obj[] = [];
  /** Those with a siren on. */
  private readonly sirens: Car[] = [];

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    max = 90,
  ) {
    for (let k = 0; k < max; k++) this.cars.push(new Car());
  }

  get count(): number {
    let n = 0;
    for (const c of this.cars) if (c.active && !c.hunter) n++;
    return n;
  }

  update(dt: number, env: TrafficEnv): void {
    let alive = 0;
    this.debris.length = 0;
    for (const o of this.world.strays) if (o.need >= 0.9 && o.arch.cat !== 'people' && this.world.cutter.onRoad(o.x, o.z, o.reach)) this.debris.push(o);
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
        this.world.destroy(o);
        c.active = false;
      } else if (!c.hunter) alive++;
    }
    this.collide();
    for (let tries = 0; tries < 8 && alive < this.target; tries++) if (this.spawn(env, 0.7)) alive++;
  }

  /** Fills the streets at the start of a run. */
  prefill(env: TrafficEnv): void {
    for (let k = 0; k < this.target * 4 && this.count < this.target; k++) this.spawn(env, 0.12);
  }

  release(c: Car): void {
    c.active = false;
  }

  /** Is this car on that stretch of road, going that way? */
  private static on(c: Car, line: Line, dir: number, lane: number): boolean {
    return c.active && c.line === line && c.dir === dir && c.lane === lane;
  }

  /** Metres that the junction behind and the one ahead take away from a line. */
  private clear(line: Line, dir: number, ahead: boolean): number {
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
    // Nobody orders a pizza to the middle of a field, but that is where the campers go.
    if (line.kind === 'lane' && !hunter && !call) {
      if (key === 'delivery' || key === 'taxi' || rng.chance(0.12)) [key, tint] = rng.chance(0.5) ? ['motorhome', 0x4aa38a] : ['campervan', 0xe98a3c];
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
    c.active = true;
    c.line = line;
    c.dir = dir;
    c.lane = lane;
    c.s = s;
    c.v = 5;
    c.len = len;
    c.top = (key === 'bus' || key === 'truck' || key === 'motorhome' ? 7.6 : key === 'campervan' ? 8.3 : 9.4) * rng.range(0.9, 1.1);
    c.duty = call?.duty ?? null;
    c.aside = false;
    c.side = c.gave = c.deaf = 0;
    c.next = null;
    c.turn = -1;
    c.waited = 0;
    c.hunter = hunter;
    c.halt = null;
    c.looked = false;
    c.dwell = -1;
    c.route = route;
    c.leg = leg;
    c.blind = c.quick = false;
    c.doors = c.crash = c.jolt = c.spared = 0;
    c.pull = c.swing = c.held = c.blocked = c.faced = c.shock = c.honk = 0;
    c.yaw = Math.atan2(dx, dz);
    c.obj = world.spawn(arch, 0, 0, c.yaw, scale, scale, scale, tint, State.Driven);
    c.obj.riders = call ? call.riders : key === 'bus' ? 3 + rng.int(12) : key === 'taxi' || (key !== 'mixer' && rng.chance(0.35)) ? 2 : 1;
    this.place(c);
    return c;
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
    return c.pull < 0 ? (c.pull * laneAt(c.next!, c.nextLane)) / laneAt(c.line, c.lane) : c.pull;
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

    // Whoever is over the line drives on, unless they stopped there for somebody on foot: the light may have changed.
    const bound = front <= stopAt + 0.6 || (j.signal && c.v < 0.5);
    if (c.turn < 0 && !open && bound && front > stopAt - 34 && !this.mayEnter(c, j, env)) {
      gap = Math.min(gap, stopAt - front);
      if (c.v < 0.5) c.waited += dt;
      if (c.waited > (rush ? STUBBORN : 14)) {
        this.choose(c, j, env);
        c.waited = 0;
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
    // Not in a junction: there everybody else counts on the way that was chosen.
    // Nor back into the lane while there is nowhere to drive to.
    if (c.turn < 0 && (front <= stopAt || c.v < 0.3) && (duty || c.aside || c.v > 0.3 || c.side > c.pull) && !(c.pull < -0.2 && c.side > c.pull && this.beside(c))) c.pull = clamp(c.side, c.pull - shift, c.pull + shift);
    if (c.swing > 0) {
      c.swing = Math.max(0, c.swing - dt / 1.7);
      cap = Math.min(cap, 3);
    }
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
      if (c.faced > FACED && this.turnRound(c)) c.faced = 0;
      if (c.faced > FACED * 2 && env.r < o.arch.w * o.sx * 0.8) cap = Math.min(cap, 2);
      else gap = Math.min(gap, ahead - env.r - c.len / 2 - 1);
    } else if (c.v > 1) c.faced = 0;

    if (!c.hunter) gap = Math.min(gap, this.avoid(c, dt, fx, fz));
    // It has just turned round: all of the above was about the other direction.
    if (!c.next) {
      c.v = 0;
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
    if (c.turn >= 0) c.turn += move;
    else {
      c.s += move;
      if (c.s >= enter) {
        c.turn = c.s - enter;
        c.s = enter;
      }
    }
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
      c.waited = 0;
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

  /** Vehicles that run into each other in a junction. Only possible when one of them did not look. */
  private collide(): void {
    for (const c of this.cars) {
      if (!c.active || !c.blind || c.turn < 0 || c.crash > 0 || c.spared > 0) continue;
      for (const o of this.cars) {
        if (o === c || !o.active || o.turn < 0 || o.hunter || o.duty || o.spared > 0 || o.ahead !== c.ahead || (o.line === c.line && o.dir === c.dir)) continue;
        const v = Math.max(c.v, o.v);
        if (v < 1.2 || !touch(c, o)) continue;
        const x = (c.obj.x + o.obj.x) / 2;
        const z = (c.obj.z + o.obj.z) / 2;
        // One after the other they get going again, so the junction clears by itself.
        const wait = this.rng.range(8, 12);
        [c, o].forEach((q, k) => {
          q.crash = wait + k * 3;
          q.jolt = this.rng.range(0.16, 0.4) * (this.rng.chance(0.5) ? 1 : -1);
          q.v = 0;
          q.blind = false;
          this.place(q);
        });
        this.crashes++;
        this.onCrash(x, z, v);
        this.people?.gape(x, z);
        break;
      }
    }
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
    const side = (o.arch.w * o.sx) / 2;
    for (const w of people.exposed) {
      const p = w.obj;
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      if (dx > 24 || dx < -24 || dz > 24 || dz < -24 || !w.active || !w.exposed) continue;
      const ahead = dx * fx + dz * fz;
      if (ahead < -front || ahead > front + 16) continue;
      const beside = dx * fz - dz * fx;
      if (Math.abs(beside) < side + 0.3 && ahead < front + 0.35) {
        if (c.v > 2.5) {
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

  /** Room in front of the car before something that fell on the road. */
  private avoid(c: Car, dt: number, fx: number, fz: number): number {
    if (this.debris.length === 0) {
      c.blocked = 0;
      return Infinity;
    }
    const me = c.obj;
    let gap = Infinity;
    let what: Obj | null = null;
    for (const o of this.debris) {
      if (o.state !== State.Still) continue;
      const dx = o.x - me.x;
      const dz = o.z - me.z;
      if (Math.abs(dx) + Math.abs(dz) > 34) continue;
      const ahead = dx * fx + dz * fz;
      if (ahead < 0) continue;
      const k = 1 - 2 * (o.qy * o.qy + o.qz * o.qz);
      const m = 2 * (o.qx * o.qz + o.qw * o.qy);
      const hw = (o.arch.w * o.sx) / 2;
      const hd = (o.arch.d * o.sz) / 2;
      const wide = Math.abs(hw * (k * fz + m * fx)) + Math.abs(hd * (m * fz - k * fx));
      if (Math.abs(dx * fz - dz * fx) > wide + (me.arch.w * me.sx) / 2 + 0.1) continue;
      const long = Math.abs(hw * (k * fx - m * fz)) + Math.abs(hd * (m * fx + k * fz));
      const g = ahead - long - c.len / 2 - 0.8;
      if (g < gap) {
        gap = g;
        what = o;
      }
    }
    if (!what || gap > 1.5) {
      c.blocked = Math.max(0, c.blocked - dt);
      return gap;
    }
    if (c.v < 0.4) c.blocked += dt;
    if (c.blocked > 1.5 && c.blocked - dt <= 1.5) this.beep(c);
    if (c.blocked > 3.5 && what.need < 2.4) {
      const s = this.rightOf(c, what) ? 1 : -1;
      this.shove(what, fx * 3 - fz * s * 5, fz * 3 + fx * s * 5);
      c.blocked = 0;
    } else if (c.blocked > 5 && this.turnRound(c)) return Infinity;
    // Nothing else helped: squeeze past.
    else if (c.blocked > 12) return Math.max(gap, 0.3);
    return gap;
  }

  /** Is the kerb the closer way out for something in the lane? */
  private rightOf(c: Car, o: Obj): boolean {
    const dx = o.x - c.obj.x;
    const dz = o.z - c.obj.z;
    return -dx * Math.cos(c.yaw) + dz * Math.sin(c.yaw) > -1.2;
  }

  /** A U-turn into the opposite lane, when that is free. */
  private turnRound(c: Car): boolean {
    if (c.turn >= 0 || c.swing > 0 || c.len > 8) return false;
    const { line } = c;
    const dir = -c.dir;
    const s = line.length - c.s;
    if (s < this.clear(line, dir, false) + c.len / 2 || s > line.length - this.clear(line, dir, true) - c.len / 2 - 2) return false;
    for (const o of this.cars) if (o !== c && Traffic.on(o, line, dir, c.lane) && Math.abs(o.s - s) < (o.len + c.len) / 2 + 5) return false;
    c.dir = dir;
    c.s = s;
    c.next = null;
    c.swing = 1;
    c.blocked = c.held = c.waited = 0;
    c.pull = c.side = 0;
    c.halt = null;
    c.looked = true;
    return true;
  }

  /** The middle of the road, or close enough to pass everybody else. */
  private inMiddle(c: Car): boolean {
    return c.pull < 0.5 - laneAt(c.line, c.lane);
  }

  /** Is there somebody right next to a car in the middle of the road, on its own side? */
  private beside(c: Car): boolean {
    for (const o of this.cars) if (o !== c && o.active && o.line === c.line && o.dir === c.dir && o.turn < 0 && Math.abs(o.s - c.s) < (o.len + c.len) / 2 + 0.8) return true;
    return false;
  }

  /** A siren takes the middle of the road as long as somebody is in front of it. */
  private squeeze(c: Car, next: Line, enter: number): void {
    if (!c.rushing) {
      c.side = berthing(c);
      return;
    }
    let busy = false;
    for (const o of this.cars) {
      if (o === c || !o.active || o.duty) continue;
      if (o.line === c.line && o.dir === c.dir && o.turn < 0 && c.turn < 0) busy ||= o.s > c.s - (o.len + c.len) / 2 - 1 && o.s < c.s + 24;
      else if (o.line === next && o.dir === c.nextDir && o.turn < 0 && c.s > enter - 12) busy ||= o.s < this.clear(next, c.nextDir, false) + 20;
    }
    c.side = busy ? -laneAt(c.turn >= 0 ? next : c.line, c.turn >= 0 ? c.nextLane : c.lane) : 0;
  }

  /** Room in front of a siren in the middle of the road before somebody who comes the other way and has not moved over. */
  private oncoming(c: Car): number {
    let gap = Infinity;
    if (c.turn >= 0) return gap;
    for (const o of this.cars) {
      if (!o.active || o.line !== c.line || o.dir === c.dir || o.lane > 0 || o.turn >= 0 || o.tucked) continue;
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
    c.side = near ? berthing(c) : 0;
  }

  private hears(c: Car): boolean {
    for (const s of this.sirens) {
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
    if (!c.aside) c.side = h && this.berth(c, h) - c.s < 13 ? 0.45 : 0;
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
        if (s.ahead !== node || s.turn >= 0 || (s.line === c.line && s.dir === c.dir)) continue;
        const left = s.line.length - s.s;
        // Patience has an end, but not in front of one that cannot stop any more.
        const late = left - this.clear(s.line, s.dir, true) - s.len / 2 < (s.v * s.v) / 10 + 1.5 && s.v > 1;
        if (c.waited > POLITE ? late : left < NEARBY) return false;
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
    const last = this.lastIn(next, c.nextDir, c.nextLane, c);
    if (last && last.s - last.len / 2 < out + c.len + 1.5 && !(rush && last.tucked && last.crash <= 0)) return false;
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      if (o.turn < 0) {
        // Somebody whose tail still sticks out of a road that starts here.
        const behind = o.dir > 0 ? o.line.a : o.line.b;
        if (behind === node && o.line !== c.line && !(o.line === next && o.dir === c.nextDir)) {
          const tail = o.s - o.len / 2;
          if (tail < this.clear(o.line, o.dir, false)) {
            const [x, z] = ride(o.line, o.dir, Math.max(0, tail), laneAt(o.line, o.lane));
            for (let k = 0; k < POINTS; k++) if (Math.hypot(c.path[k * 2]! - x, c.path[k * 2 + 1]! - z) < APART) return false;
          }
        }
      }
      if (o.ahead !== node || !o.next || (o.line === c.line && o.dir === c.dir && o.lane === c.lane)) continue;
      // Whoever is over the line does not look any more, so they count as well. A siren does from the line itself.
      if (o.turn >= 0 || (o.v > 0.5 && o.line.length - this.clear(o.line, o.dir, true) - o.s - o.len / 2 < (o.rushing ? 1 : 0.4))) {
        // Never while somebody is still on a path that crosses this one, except for those who do not look.
        if ((!c.blind || o.crash > 0) && this.meets(c, o)) return false;
        continue;
      }
      // On red, only when everybody who has green can still stop.
      if (rush && o.v > 3 && o.line !== c.line && o.line.length - this.clear(o.line, o.dir, true) - o.s - o.len / 2 < (o.v * o.v) / 10 && this.meets(c, o)) return false;
      // Turning left means waiting for those who come the other way.
      if (lit && c.way < 0 && o.way >= 0 && c.waited < 9 && o.v > 2 && o.line !== c.line) {
        const arm = j.arms.find((a) => a.line === o.line && a.start === o.dir < 0);
        if (arm?.group === group && o.line.length - arm.clear - o.s < 16 && this.meets(c, o)) return false;
      }
    }
    return true;
  }

  /** Do the ways of two cars through the same junction come too close? Only what the other one still has to do counts. */
  private meets(c: Car, o: Car): boolean {
    const done = o.turn < 0 || o.turnLen === 0 ? 0 : Math.max(0, Math.floor(((o.turn - o.len / 2) / o.turnLen) * (POINTS - 1)));
    for (let a = 0; a < POINTS; a++) {
      const x = c.path[a * 2]!;
      const z = c.path[a * 2 + 1]!;
      for (let b = done; b < POINTS; b++) {
        const dx = o.path[b * 2]! - x;
        const dz = o.path[b * 2 + 1]! - z;
        if (dx * dx + dz * dz < APART * APART) return true;
      }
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
    this.world.stage.moved(o);
  }
}

/** Do two vehicles touch? Each of them is a row of circles. */
function touch(a: Car, b: Car): boolean {
  const ra = (a.obj.arch.w * a.obj.sx) / 2;
  const rb = (b.obj.arch.w * b.obj.sx) / 2;
  const near = (ra + rb) * (ra + rb) * 0.8;
  const ax = Math.sin(a.yaw) * (a.len / 2 - ra);
  const az = Math.cos(a.yaw) * (a.len / 2 - ra);
  const bx = Math.sin(b.yaw) * (b.len / 2 - rb);
  const bz = Math.cos(b.yaw) * (b.len / 2 - rb);
  for (let i = -1; i <= 1; i += 0.5) {
    for (let j = -1; j <= 1; j += 0.5) {
      const dx = a.obj.x + ax * i - b.obj.x - bx * j;
      const dz = a.obj.z + az * i - b.obj.z - bz * j;
      if (dx * dx + dz * dz < near) return true;
    }
  }
  return false;
}

/** How far to the kerb a car has to go so that a siren can pass in the middle. A wide one goes up on the pavement. */
function berthing(c: Car): number {
  return clamp(MIDDLE + (c.obj.arch.w * c.obj.sx) / 2 - laneAt(c.line, 0), 0.4, 1.3);
}

/** How many roads meet at a node. */
function roads(n: Node): number {
  let k = 0;
  for (const l of n.lines) if (ROADS[l.kind]) k++;
  return k;
}
