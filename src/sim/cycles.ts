/**
 * Cyclists: through the city with a basket or a box in front, and out in the country fast, alone or one behind
 * the other. They have a path of their own where the plan has one, and keep to the kerb everywhere else.
 *
 * They follow the rules of the traffic. A light counts for them as well, they enter a junction only when no car is
 * on a way that crosses theirs, and cars do the same for them (`crossing`). So nobody meets inside one. What lies
 * in front of them they ride around, and whoever finds no way at all gets off and walks.
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Box, cover, depth } from './boxes';
import { LANESIDE, RAISED, SLIM, SWING, ZEBRA, crossAt, longOf, pathAt, reachOf, type Bay } from './plan/bays';
import { wheeled, type Line, type Node } from './plan/net';
import { cyclable, laneFor, mixed } from './plan/profile';
import { first, knot, routed } from './plan/routes';
import { locate } from './plan/shape';
import { glide, laneAt, ride, turning, type Arm, type Junction } from './plan/streets';
import { BOX, boxAt, boxFrom } from './plan/waiting';
import { signalPhase } from './signals';
import { ELBOWS, NEARBY, SOFT as LATEST, sunken, type Car, type Guest, type Traffic, type TrafficEnv } from './traffic';
import { State, type Obj, type World } from './world';

/** Points on the way through a junction. Cars have as many. */
const POINTS = 10;
/** Braking when all is well, and as hard as it goes. */
const SOFT = 3.5;
const HARD = 6.5;
const PUSH = 1.7;
/** Metres from the kerb to the middle of somebody who has no path. */
const KERB = 0.42;
/** Metres on both sides of a corner in the road in which they turn. */
const ROUND = 4;
/** Metres that stay free around them in a junction. */
const APART = 0.3;
/** Metres that two boxes may share before it is a bump, and the difference in speed that throws somebody off. */
const BUMP = 0.12;
const JOLT = 1.6;
/** Metres in front of a junction from which a car that turns off lets them go first, and seconds that it has the patience for. */
const BESIDE = 7;
const PATIENCE = 8;
/** Metres a second from which a car follows them through a junction. */
const FOLLOW = 1.5;
/** Seconds after which they go before any car that is not in a hurry. */
const LONG = 25;
/** Metres from the middle of a bicycle to the line within which it stands in front, not behind somebody. */
const AT_LINE = 2.8;
/** They look along their way in steps of so many metres: in a sharp bend the corner of a car is soon missed. */
const LOOK = 0.5;
/** Seconds in front of an obstacle until they look for a way around it, and until they get off. */
const AROUND = 2.5;
const ENOUGH = 14;
/** Metres that one walks back out of the way of a car that is stuck in a junction, how fast, and the seconds that one stays there. */
const ASIDE = 3;
const WALKING = 0.8;
const STAY = 4;
/** Metres in front of the hole where they want to stand. */
const BRINK = 2.4;
/** Metres around the hole at the start of a run in which there is nobody, and in which nobody is clumsy: the fastest come that far in two seconds. */
const CALM = 8;
const STEADY = 18;
/** Seconds that somebody stares into it before they get off and run. */
const NERVE = 0.8;
/** Metres between two of a group, from middle to middle. */
const WHEEL = 2.7;
/** Metres per second past a stop, and metres that stay free in front of a crossing and beside somebody on foot. */
const PAST = 3;
const SHY = 0.6;
/** Metres that somebody who brakes hard may come too far. */
const LATE = 0.3;
/** In a box at a light: metres between two who wait side by side, between two rows, and by which the one on the right stays back. */
const ABREAST = 0.95;
const ROW = 2.1;
const BACK = 0.5;
/**
 * Where a way for cycles crosses a road: seconds that have to be left in front of a car that need not wait, metres
 * that cars like to keep from the way and that they have to keep, how hard they can and how hard they like to brake for it, and how far from it a cyclist is seen.
 */
const SPARE = 1.5;
const OFF = 1.9;
const NEAR = 0.4;
const FIRM = 5;
const EASY = 4;
const SEEN = 14;
/** In which order the places are taken. */
const ORDER: readonly number[] = [1, 0, 3, 2];

interface Ride {
  readonly key: ArchKey;
  readonly share: number;
  readonly top: number;
  readonly tints: readonly number[];
}

const BRIGHT = [0xc8443c, 0x3a7ca5, 0xf0b23a, 0x4aa38a, 0x2f3c4f, 0xe9e6de, 0xe98a6b] as const;
export const TOWN: readonly Ride[] = [
  { key: 'cycle', share: 6, top: 4.6, tints: BRIGHT },
  { key: 'familybike', share: 1.6, top: 4.1, tints: BRIGHT },
  { key: 'cargobike', share: 1.2, top: 3.7, tints: [0x4aa38a, 0xf0b23a, 0x3a7ca5, 0xd97f52] },
  { key: 'racer', share: 0.8, top: 7, tints: BRIGHT },
];
/** Out of town they are on their way for fun. */
export const COUNTRY: readonly Ride[] = [
  { key: 'racer', share: 5, top: 8.6, tints: BRIGHT },
  { key: 'cycle', share: 2.4, top: 4.2, tints: BRIGHT },
];
const OUTSIDE: ReadonlySet<string> = new Set(['fields', 'meadow', 'forest', 'mountain', 'shore']);

export class Cycle implements Guest {
  obj!: Obj;
  active = false;
  line!: Line;
  dir = 1;
  /** Metres from the node behind it, and to the right of the middle of the road. */
  s = 0;
  off = 0;
  v = 0;
  vx = 0;
  vz = 0;
  top = 4;
  yaw = 0;
  readonly box = new Box();
  next: Line | null = null;
  nextDir = 1;
  /** Progress through the junction in metres, or -1. */
  turn = -1;
  turnLen = 0;
  readonly path = new Float64Array(POINTS * 2);
  /** May go into the junction ahead, and cannot stop in front of it any more. */
  pass = false;
  over = false;
  /** Only those who are on their way through the junction keep it from going. */
  ready = false;
  waited = 0;
  /** Place in the box at a light: 0 and 1 in front, 2 and 3 behind them, the odd ones on the left. -1 for none. */
  slot = -1;
  /** The same, whichever roads they have thought of in the meantime. */
  queued = 0;
  /** Rises with everybody who gets on one, because places in the list are used again. */
  born = 0;
  stuck = 0;
  /** Something stands on its way through the junction. */
  barred = false;
  /** The car whose turn it is, for which it holds back. */
  host: Car | null = null;
  /** Metres from the middle of the next road at which it comes out. */
  land = 0;
  /** How often it has chosen another way because of that. */
  turns = 0;
  /** Seconds that it has held back for cars whose turn it was. */
  lent = 0;
  /** Seconds that it has stood at the line while only the others on the road kept it there, not the light. */
  keen = 0;
  /** How often it has pulled at something that lies in its way. */
  tugs = 0;
  /** Metres that it still walks back, seconds that it cannot, and seconds that it stays there afterwards. */
  back = 0;
  held = 0;
  rest = 0;
  /** Metres that it keeps further to the left than usual, and for how many seconds. */
  dodge = 0;
  dodging = 0;
  /** In front of the hole: seconds, and whether this one falls off instead of stopping. */
  faced = 0;
  clumsy = false;
  /** The one in front in a group, and the road that this one came from. */
  leader: Cycle | null = null;
  before: Line | null = null;
  /** The same as for cars: just come, where it stops and how far from the middle of the road, and standing there without its rider. */
  fresh = false;
  stop = Infinity;
  berth = 0;
  kept = false;

  get ahead(): Node {
    return this.dir > 0 ? this.line.b : this.line.a;
  }
}

export class Cycles {
  readonly list: Cycle[] = [];
  /** Wanted number of them. */
  target = 0;
  /** What is close enough to matter for the one whose turn it is. */
  private readonly near: Box[] = [];
  /** What is in the way of the one whose turn it is. */
  private behind: Box | null = null;
  private readonly probe = new Box();
  private readonly spot = { x: 0, z: 0, fx: 0, fz: 1 };

  constructor(
    private readonly world: World,
    private readonly traffic: Traffic,
    private readonly rng: Rng,
    max = 30,
  ) {
    for (let k = 0; k < max; k++) this.list.push(new Cycle());
    traffic.crossing = (c) => this.crossing(c);
    traffic.cycling = this.passing;
    traffic.across = (c) => this.across(c);
    traffic.riders = (line, dir) => this.rear(line, dir, (o) => o.v < WALKING && o.stop === Infinity);
  }

  /** The junction at a node, with the ways for cycles that end there. */
  private knot(node: Node): Junction {
    // Asked for by way of the city, which knows when it has forgotten one.
    this.world.cutter.junction(node);
    return knot(node);
  }

  /** Metres from the node at one end of a line to the open road. */
  private clear(line: Line, dir: number, ahead: boolean): number {
    const start = dir > 0 !== ahead;
    for (const a of this.knot(start ? line.a : line.b).arms) if (a.line === line && a.start === start) return a.clear;
    return 0;
  }

  /** Does the road just go on for this one? It may be that only a way for cycles comes to it there. */
  private free(c: Cycle, j: Junction): boolean {
    if (j.rail) return false;
    return j.through || (c.line.kind !== 'route' && c.next?.kind !== 'route' && this.world.cutter.junction(j.node).through);
  }

  /**
   * Metres from the front of a car to where its lane meets the rest of the way of a cyclist through the junction that
   * is ahead of both. Null if it does not, or if the car is past that already.
   */
  private meets(o: Car, c: Cycle): number | null {
    const node = c.ahead;
    let left = o.line.length - o.s - Math.max(0, o.turn);
    let { line, dir } = o;
    if (o.ahead !== node) {
      // It may still be on the road before this one.
      if (!o.next || (o.nextDir > 0 ? o.next.b : o.next.a) !== node) return null;
      left += o.next.length;
      line = o.next;
      dir = o.nextDir;
    }
    const arm = this.knot(node).arms.find((a) => a.line === line && a.start === dir < 0);
    if (!arm) return null;
    // It comes from there, and keeps to the right of the middle.
    const [hx, hz] = [-arm.dx, -arm.dz];
    const off = laneAt(line, Math.min(o.lane, line.lanes - 1)) + (o.line === line ? o.pull : 0);
    const from = c.turn > 0 ? Math.min(POINTS - 1, Math.floor((c.turn / c.turnLen) * (POINTS - 1))) : 0;
    const b = this.probe;
    let best = Infinity;
    // The box as well: its tail may still be in the way.
    for (let k = from; k < POINTS; k++) {
      trail(c.path, k / (POINTS - 1), b);
      const x = b.x - node.x;
      const z = b.z - node.z;
      if (Math.abs(x * -hz + z * hx - off) < o.wide / 2 + c.box.hd * Math.abs(b.fx * hz - b.fz * hx) + c.box.hw + 0.4) best = Math.min(best, x * hx + z * hz);
    }
    if (best === Infinity) return null;
    const gap = left + best - c.box.hd - o.len / 2;
    return gap < -o.len - c.box.hd * 2 - 0.5 ? null : gap;
  }

  /** Is it the turn of this one to ride over the road, before the cars? */
  private leading(c: Cycle): boolean {
    return (c.line.kind === 'route' && c.next!.kind === 'route' && first(c.ahead)) || c.queued > LONG;
  }

  /** May it ride over the road now, or onto it? Cars wait if it is its turn, unless they are too close to stop. */
  private gap(c: Cycle): boolean {
    const lead = this.leading(c);
    const need = c.turnLen / 2.5 + SPARE;
    for (const o of this.traffic.cars) {
      if (!o.active) continue;
      const on = this.meets(o, c);
      // Those that have left the node behind them may still have their tail there.
      if (on === null) {
        if ((o.line.a === c.ahead || o.line.b === c.ahead) && this.sweeps(c, o.box)) return false;
        continue;
      }
      if (on <= 0) return false;
      if (o.v < 0.3) continue;
      if (lead && !o.rushing ? on - NEAR < (o.v * o.v) / (2 * FIRM) + 0.2 : on / o.v < need) return false;
    }
    return true;
  }

  /** Does its way through the junction lead through this box? */
  private sweeps(c: Cycle, q: Box): boolean {
    const b = this.probe;
    b.hw = c.box.hw + APART;
    b.hd = c.box.hd;
    for (let k = 0; k < POINTS; k++) {
      trail(c.path, k / (POINTS - 1), b);
      if (depth(b, q) > 0) return true;
    }
    return false;
  }

  /** For a car on a road that a way for cycles crosses: metres to the place where it waits for them. */
  private across(o: Car): number {
    if (o.turn > 0 || !routed(o.ahead) || o.line.length - o.s > 45 || !this.world.cutter.junction(o.ahead).through) return Infinity;
    let gap = Infinity;
    for (const c of this.list) {
      if (!c.active || !c.next || c.ahead !== o.ahead || (c.line.kind !== 'route' && c.next.kind !== 'route')) continue;
      const inside = c.turn >= 0 || c.over;
      if (!inside) {
        if (o.rushing || c.barred || !this.leading(c)) continue;
        if (c.line.length - this.clear(c.line, c.dir, true) - c.s > SEEN) continue;
      }
      const on = this.meets(o, c);
      if (on === null || on < 0) continue;
      // Too late for somebody who only comes closer: they see that it does not stop, and wait.
      if (!inside && on - NEAR < (o.v * o.v) / (2 * FIRM)) continue;
      // Drivers brake as late as they can. Here they begin early, else it is always too late when they would.
      gap = Math.min(gap, (Math.max(0, on - OFF) * EASY) / LATEST);
    }
    return gap;
  }

  /** Is one of them where people cross the path at this stop, or too close to stop in front of it? */
  readonly passing = (line: Line, b: Bay): boolean => {
    for (const c of this.list) {
      if (!c.active || c.line !== line || c.dir !== b.side || c.turn >= 0) continue;
      const left = Cycles.waitAt(c, b);
      if (left <= (c.v * c.v) / (2 * HARD) - LATE && left > -2 * ((b.island ? ZEBRA : RAISED) + c.box.hd) - 1.5) return true;
    }
    return false;
  };

  /** Metres to the place in front of a stop where they wait. Below 0 they are past it. */
  private static waitAt(c: Cycle, b: Bay): number {
    return Cycles.until(c, b.island ? crossAt(b) : b.s) - (b.island ? ZEBRA : RAISED + 1) - c.box.hd - 0.3;
  }

  /** Metres along the road to a place, counted from the start of its line. */
  private static until(c: Cycle, s: number): number {
    return c.dir > 0 ? s - c.s : c.line.length - c.s - s;
  }

  get count(): number {
    let n = 0;
    for (const c of this.list) if (c.active) n++;
    return n;
  }

  update(dt: number, env: TrafficEnv): void {
    let alive = 0;
    for (const c of this.list) {
      if (!c.active) continue;
      this.drive(c, dt, env);
      if (!c.active) continue;
      const { obj: o } = c;
      if (Math.hypot(o.x - env.x, o.z - env.z) > env.range * 1.15 + 10 && this.world.hidden(o.x, o.z, 2, 2)) this.vanish(c);
      else alive++;
    }
    for (let tries = 0; tries < 4 && alive < this.target; tries++) alive += this.spawn(env, 0.7);
  }

  prefill(env: TrafficEnv): void {
    for (let k = 0; k < this.target * 4 && this.count < this.target; k++) this.spawn(env, 0.12);
  }

  /** It is no longer ridden. Whoever sat on it comes off with this speed. */
  release(c: Cycle, vx = c.vx, vz = c.vz, calm = false): void {
    c.active = false;
    c.pass = c.over = false;
    this.traffic.saddles.spill(c.obj, vx, vz, calm);
  }

  /** Falls over, to the side of the kerb: one leans away from the traffic. */
  topple(c: Cycle, vx = c.vx, vz = c.vz): void {
    this.release(c, vx, vz);
    const side = this.rng.range(1.2, 2.2);
    this.traffic.shove(c.obj, vx * 0.6 - Math.cos(c.yaw) * side, vz * 0.6 + Math.sin(c.yaw) * side);
  }

  /** The one who rode this has gone down alone. */
  unmanned(o: Obj): void {
    for (const c of this.list) if (c.active && c.obj === o) this.topple(c);
  }

  private vanish(c: Cycle): void {
    this.traffic.saddles.vanish(c.obj);
    this.world.destroy(c.obj);
    c.active = false;
  }

  /** Where somebody rides on a road. */
  private static side(line: Line): number {
    // On a street of their own they ride where the cars do, and these stay behind them.
    return laneFor(line, 'cycle')?.at ?? (line.guests ? laneAt(line, 0) : line.half - KERB);
  }

  /** How far the path swings aside, behind a stop. */
  private bend(line: Line, dir: number, s: number, bays: readonly Bay[]): number {
    return pathAt(line, dir, dir > 0 ? s : line.length - s, bays) - Cycles.side(line);
  }

  /** The place and the direction of somebody on a road, `off` from the middle of it, and further out where the path is. */
  private along(line: Line, dir: number, s: number, off: number, out: { x: number; z: number; fx: number; fz: number }): void {
    const bays = this.world.cutter.bays(line);
    if (bays.length === 0) return glide(line, dir, s, off, out, ROUND);
    glide(line, dir, s, off + this.bend(line, dir, s, bays), out, ROUND);
    const slope = (this.bend(line, dir, s + 0.25, bays) - this.bend(line, dir, s - 0.25, bays)) * 2;
    if (slope === 0) return;
    const { fx, fz } = out;
    const d = Math.hypot(1, slope);
    out.fx = (fx - fz * slope) / d;
    out.fz = (fz + fx * slope) / d;
  }

  /** The stop beside which somebody rides, or which comes next, if it is close. */
  private stopNear(c: Cycle): Bay | null {
    if (c.turn >= 0) return null;
    for (const b of this.world.cutter.bays(c.line)) {
      if (b.side !== c.dir) continue;
      const left = Cycles.until(c, b.s);
      if (left < reachOf(b) + 10 && left > -reachOf(b) - 2) return b;
    }
    return null;
  }

  /** Metres that are free at a stop: people cross the path there, and get on and off where it is only raised. */
  private atStop(c: Cycle, b: Bay, env: TrafficEnv): number {
    const { people } = this.traffic;
    if (!people) return Infinity;
    const brake = (c.v * c.v) / (2 * HARD);
    const only = [b];
    const usual = pathAt(c.line, b.side, b.s, only);
    /** To the place where they wait. Whoever is too close to stop goes on. */
    const line = Cycles.waitAt(c, b);
    const may = line > brake - LATE;
    let gap = Infinity;
    // Some streets with tracks have a bus stop, and none has both.
    const halt = b.island || !may ? null : this.traffic.stop(c.line, b.side) ?? this.traffic.stop(c.line, b.side, 'tram');
    if (halt?.served(env.tick)) gap = Math.max(0, line);
    for (const w of people.list) {
      if (!w.active) continue;
      const dx = w.obj.x - c.box.x;
      const dz = w.obj.z - c.box.z;
      if (dx > 14 || dx < -14 || dz > 14 || dz < -14) continue;
      const [d, s, side] = locate(c.line.pts, w.obj.x, w.obj.z);
      if (side !== b.side) continue;
      const by = d - pathAt(c.line, side, s, only);
      if (b.island && may && w.cross && w.cross.side === side && Math.abs(s - crossAt(b)) < ZEBRA + 0.8 && d < usual + SLIM / 2 + 1.1 && d > (b.deck ? LANESIDE - 1 : usual - SLIM / 2 - 1.1)) gap = Math.min(gap, Math.max(0, line));
      // Somebody stands or lies on the path.
      const on = Cycles.until(c, s) - c.box.hd;
      if (on > 0 && on < 10 && Math.abs(by + c.dodge) < c.box.hw + SHY - 0.25) gap = Math.min(gap, Math.max(0, on - 0.8));
    }
    return gap;
  }

  /** Puts one of them, or a group, on a road around the hole. Returns how many. */
  spawn(env: TrafficEnv, from: number): number {
    const { rng, world } = this;
    const a = rng.range(0, 6.283);
    const d = env.range * rng.range(from, 1.02);
    const roads = world.cutter.lines(env.x + Math.cos(a) * d, env.z + Math.sin(a) * d).filter((l) => wheeled(l) && !this.traffic.closed(l));
    if (roads.length === 0) return 0;
    // Most of them are where there is a path for them.
    const own = roads.filter(cyclable);
    const line = rng.pick(own.length > 0 && rng.chance(0.7) ? own : roads);
    const dir = rng.chance(0.5) ? 1 : -1;
    const lo = this.clear(line, dir, false) + 1.5;
    const hi = line.length - this.clear(line, dir, true) - 2.5;
    if (hi <= lo) return 0;
    const s = rng.range(lo, hi);
    const off = Cycles.side(line);
    const [x, z, dx, dz] = ride(line, dir, s, off);
    if (from > 0.5 && (env.x - x) * dx + (env.z - z) * dz < 0 && !rng.chance(0.15)) return 0;
    const outside = OUTSIDE.has(world.cutter.areaAt(x, z) ?? '');
    const kinds = outside ? COUNTRY : TOWN;
    let roll = rng.next() * kinds.reduce((n, k) => n + k.share, 0);
    const kind = kinds.find((k) => (roll -= k.share) <= 0) ?? kinds[0]!;
    const group = outside && kind.key === 'racer' && rng.chance(0.55) ? 2 + rng.int(5) : 1;
    const top = kind.top * rng.range(0.88, 1.12);
    let last: Cycle | null = null;
    let n = 0;
    for (let k = 0; k < group; k++) {
      const at = s - k * WHEEL;
      if (at < lo) break;
      const c = this.enter(kind, line, dir, at, off, top, from, env);
      if (!c) break;
      c.leader = last;
      last = c;
      n++;
    }
    return n;
  }

  /** One of them at a place, if there is room and nobody sees it happen. */
  private enter(kind: Ride, line: Line, dir: number, s: number, off: number, top: number, from: number, env: TrafficEnv): Cycle | null {
    const { rng, world } = this;
    const c = this.list.find((k) => !k.active && !k.kept);
    if (!c) return null;
    const bays = world.cutter.bays(line);
    const [x, z, dx, dz] = ride(line, dir, s, bays.length > 0 ? off + this.bend(line, dir, s, bays) : off);
    if (Math.hypot(x - env.x, z - env.z) > env.range * 1.12 + 6 || (from > 0.5 && !world.hidden(x, z, 2, 2))) return null;
    const near = from < 0.5 ? Math.hypot(x - env.x, z - env.z) - env.r : Infinity;
    if (near < CALM) return null;
    const arch = ARCH[kind.key];
    const b = this.probe;
    const v = top * 0.8;
    // Not right behind a queue: they are already riding, and have to be able to stop.
    const ahead = (v * v) / (4 * SOFT);
    Object.assign(b, { x: x + dx * ahead, z: z + dz * ahead, fx: dx, fz: dz, hw: arch.w / 2 + 0.2, hd: arch.d / 2 + 0.5 + ahead });
    if (this.traffic.covered(b) > 0) return null;
    Object.assign(b, { x, z, hd: arch.d / 2 + 0.5 });
    for (const o of this.list) if (o.active && depth(b, o.box) > 0) return null;
    Object.assign(c, { active: true, line, dir, s, off, top, v, vx: 0, vz: 0, next: null, turn: -1, pass: false, over: false, ready: false, waited: 0, queued: 0, slot: -1, born: c.born + 1, stuck: 0, tugs: 0, turns: 0, lent: 0, keen: 0, dodge: 0, dodging: 0, faced: 0, back: 0, held: 0, rest: 0, clumsy: rng.chance(0.4) && near > STEADY, leader: null, before: null, fresh: true, stop: Infinity });
    c.yaw = Math.atan2(dx, dz);
    c.obj = world.spawn(arch, x, z, c.yaw, 1, 1, 1, rng.pick(kind.tints) & ~7, State.Driven);
    this.place(c);
    this.traffic.saddles.mount(c.obj, 1);
    return c;
  }

  // The way

  /** Where to at the next junction. `not` is a road that cannot be reached. */
  private choose(c: Cycle, j: Junction, env: TrafficEnv, not: Line | null = null): void {
    const { rng } = this;
    const { leader } = c;
    // A group stays together.
    if (not) c.leader = null;
    if (!not && leader?.active && leader.line === c.line && leader.dir === c.dir && leader.next) {
      c.next = leader.next;
      c.nextDir = leader.nextDir;
    } else if (!not && leader?.active && leader.before === c.line && j.arms.some((a) => a.line === leader.line && a.start === leader.dir > 0)) {
      c.next = leader.line;
      c.nextDir = leader.dir;
    } else {
      const from = j.arms.find((a) => a.line === c.line && a.start === c.dir < 0)!;
      let best = from;
      let score = -Infinity;
      const own = cyclable(c.line);
      for (const a of j.arms) {
        if (a === from) continue;
        const straight = -(from.dx * a.dx + from.dz * a.dz);
        let v = rng.next() + (straight > 0.8 ? 0.5 : 0);
        // Whoever is on a path likes to stay on one.
        if (cyclable(a.line)) v += own ? 1.2 : 0.5;
        const end = a.start ? a.line.b : a.line.a;
        if (turning(end)) v -= 3;
        if (a.line === not) v -= 5;
        if (this.traffic.closed(a.line)) v -= 40;
        if (Cycles.holed(c, j, a, env)) v -= 4;
        if (v > score) {
          score = v;
          best = a;
        }
      }
      c.next = best.line;
      c.nextDir = best.start ? 1 : -1;
    }
    this.trace(c);
  }

  /** Takes the straightest road to which nothing stands in the way, if there is one. */
  private detour(c: Cycle, j: Junction, env: TrafficEnv): void {
    const { next, nextDir } = c;
    const from = j.arms.find((a) => a.line === c.line && a.start === c.dir < 0)!;
    const straight = (a: Arm): number => from.dx * a.dx + from.dz * a.dz;
    // Back where they came from, once they have waited for a long time and found nothing else.
    for (const a of j.arms.filter((k) => k !== from || c.turns > 2).sort((p, q) => straight(p) - straight(q))) {
      if (turning(a.start ? a.line.b : a.line.a) || Cycles.holed(c, j, a, env)) continue;
      c.next = a.line;
      c.nextDir = a.start ? 1 : -1;
      this.trace(c);
      if (!this.blocked(c) && !this.stopped(c)) {
        c.barred = false;
        return;
      }
    }
    c.next = next;
    c.nextDir = nextDir;
    this.trace(c);
  }

  /** Whoever has found no other road twice, or has stood there for a whole round of the lights, goes to what lies in the way and pulls it aside. */
  private static helps(c: Cycle): boolean {
    return c.turns >= 2 || c.queued > LONG;
  }

  /** Does something stand right behind the junction, other than what they are going to pull away? */
  private stopped(c: Cycle): boolean {
    const b = this.probe;
    this.pose(c, c.line.length - this.clear(c.line, c.dir, true) - c.s + c.turnLen + 1, b);
    // Large junctions are wider than what is near.
    return this.near.some((o) => depth(b, o) > 0 && !(Cycles.helps(c) && this.traffic.lies(o))) || this.traffic.stands(b, Cycles.helps(c));
  }

  /** Does a wreck, a fallen bicycle that nobody is going to pull away yet, or a car that waits stand on its way through the junction? */
  private blocked(c: Cycle): boolean {
    const b = this.probe;
    b.hw = c.box.hw;
    b.hd = c.box.hd;
    for (let k = 1; k < POINTS; k++) {
      trail(c.path, k / (POINTS - 1), b);
      if (this.traffic.stands(b, Cycles.helps(c))) return true;
    }
    return false;
  }

  /** Does the hole lie where this road begins? */
  private static holed(c: Cycle, j: Junction, a: Arm, env: TrafficEnv): boolean {
    return sunken(j, a, Cycles.side(a.line), c.box.hw * 2 + 1, c.box.hd * 2, env);
  }

  private trace(c: Cycle): void {
    const next = c.next!;
    const [ax, az, adx, adz] = ride(c.line, c.dir, c.line.length - this.clear(c.line, c.dir, true), c.off);
    // Where the road only goes on, whoever rides further out than usual stays there: there is no room to change sides.
    c.land = Cycles.side(next) + (this.free(c, this.knot(c.ahead)) ? c.off - Cycles.side(c.line) : 0);
    const [bx, bz, bdx, bdz] = ride(next, c.nextDir, this.clear(next, c.nextDir, false), c.land);
    const back = next === c.line && c.nextDir !== c.dir;
    const pull = back ? Math.max(3, Math.hypot(bx - ax, bz - az)) : Math.hypot(bx - ax, bz - az) * 0.4;
    const p = c.path;
    c.turnLen = 0;
    for (let k = 0; k < POINTS; k++) {
      const t = k / (POINTS - 1);
      const u = 1 - t;
      p[k * 2] = u * u * u * ax + 3 * u * u * t * (ax + adx * pull) + 3 * u * t * t * (bx - bdx * pull) + t * t * t * bx;
      p[k * 2 + 1] = u * u * u * az + 3 * u * u * t * (az + adz * pull) + 3 * u * t * t * (bz - bdz * pull) + t * t * t * bz;
      if (k > 0) c.turnLen += Math.hypot(p[k * 2]! - p[k * 2 - 2]!, p[k * 2 + 1]! - p[k * 2 - 1]!);
    }
    if (c.turnLen < 0.1) c.turnLen = 0.1;
  }

  /** The ground that it will cover after some more metres. */
  private pose(c: Cycle, by: number, b: Box): void {
    b.hw = c.box.hw;
    b.hd = c.box.hd;
    let t = c.turn + by;
    if (c.turn < 0) {
      const enter = c.line.length - this.clear(c.line, c.dir, true);
      if (c.s + by < enter || !c.next) return this.along(c.line, c.dir, c.s + by, c.off, b);
      t = c.s + by - enter;
    }
    const next = c.next!;
    if (t >= c.turnLen) return this.along(next, c.nextDir, this.clear(next, c.nextDir, false) + t - c.turnLen, c.land, b);
    trail(c.path, t / c.turnLen, b);
  }

  /** May it go into the junction now? */
  private mayEnter(c: Cycle, j: Junction, env: TrafficEnv, dt: number): boolean {
    const { node } = j;
    if (j.rail && env.railClosed(node)) return false;
    if (j.signal) {
      const k = j.arms.findIndex((a) => a.line === c.line && a.start === c.dir < 0);
      if (this.world.lit(node, k) && signalPhase(this.world.seed, j.clock, env.time) !== j.arms[k]!.group) return false;
    }
    if (this.derailed(c, node)) return false;
    // Nor into the room behind the junction for which a tram has waited so long, where it follows cycles too.
    if (c.next && mixed(c.next) && this.traffic.trams?.owed(node, c.next, c.nextDir, c.line, c.s)) return false;
    // Not to where the hole lies, if there is another road.
    const to = j.arms.find((a) => a.line === c.next && a.start === c.nextDir > 0);
    if (c.turns < 2 && to && Cycles.holed(c, j, to, env) && j.arms.some((a) => a !== to && (a.line !== c.line || a.start !== c.dir < 0) && !Cycles.holed(c, j, a, env))) {
      this.choose(c, j, env, c.next);
      c.turns++;
      return false;
    }
    // Not when it would have to stop in the middle, because something stands behind the junction.
    if (this.stopped(c)) {
      c.barred = true;
      return false;
    }
    // Nor when a wreck, a fallen bicycle or the tail of a queue is in the way. Whoever finds no other road goes and pulls at it.
    if (c.turns < 2 && this.blocked(c)) {
      c.barred = true;
      return false;
    }
    c.ready = true;
    // Where the road goes on nobody else looks out for them but the cars that see them coming.
    if (this.world.cutter.junction(node).through && !this.gap(c)) return false;
    // For a siren always, but not for one car after the other.
    c.host = this.owes(c, c.lent >= PATIENCE);
    if (c.host) {
      c.lent += dt;
      return false;
    }
    return !this.traffic.inside(node, c.path, c.box.hw + APART, c.box.hd + APART, c, (d) => Math.max(d / (c.top * 1.3), (Math.sqrt(c.v * c.v + 2 * PUSH * d) - c.v) / PUSH));
  }

  /** Would it come into the way of a tram in this junction? */
  private derailed(c: Cycle, node: Node): boolean {
    const ways = this.traffic.trams?.ways(node, c.line, c.dir, c.s, c.line.free ? c.box : null);
    return !!ways && ways.length > 0 && this.leads(c, 0, ways);
  }

  /** Does its way through the junction, from point `done` on, lead over one of these pieces of ground? */
  private leads(c: Cycle, done: number, ground: readonly Box[]): boolean {
    const b = this.probe;
    b.hw = c.box.hw + APART;
    b.hd = c.box.hd + APART;
    for (let k = done; k < POINTS; k++) {
      trail(c.path, k / (POINTS - 1), b);
      if (ground.some((w) => depth(b, w) > 0)) return true;
    }
    return false;
  }

  /** Is one of them on this road, on its way to the junction, more than `s` metres from the beginning? */
  before(line: Line, dir: number, s: number): boolean {
    return this.list.some((o) => o.active && o.line === line && o.dir === dir && o.turn < 0 && o.s > s);
  }

  /** Metres from the beginning of a road to the back of the last of them on it, or of the last one that `fits`. */
  rear(line: Line, dir: number, fits: (o: Cycle) => boolean = () => true): number {
    let rear = Infinity;
    for (const o of this.list) if (o.active && o.line === line && o.dir === dir && o.turn < 0 && fits(o)) rear = Math.min(rear, o.s - o.box.hd);
    return rear;
  }

  /** Is one of them in this junction, or can no longer stop in front of it, on a way over this ground? */
  inside(node: Node, ground: readonly Box[]): boolean {
    for (const o of this.list) {
      if (!o.active || !o.next || o.ahead !== node || (o.turn < 0 && !o.over)) continue;
      const done = o.turn > 0 ? Math.min(POINTS - 1, Math.floor((o.turn / o.turnLen) * (POINTS - 1))) : 0;
      if (this.leads(o, done, ground)) return true;
    }
    return false;
  }

  /** Is it the turn of a car at the line, and not of this cyclist? Of those who have waited very long the one who has waited longest goes first, whoever has made room `enough` before. */
  private static yields(c: Cycle, o: Car, enough: boolean): boolean {
    return Math.max(c.queued, o.queued) > LONG ? o.queued > c.queued : o.due > 0 && !enough;
  }

  /** Does a siren come, or is it (unless `siren`) the turn of a car at the line that has let them go first? It would stand there as long as they keep coming. */
  private owes(c: Cycle, siren: boolean): Car | null {
    const b = this.probe;
    for (const o of this.traffic.cars) {
      // While others still ride through in front of that car it cannot go anyway: whoever has waited very long as well uses that time.
      // Not when the car has waited for much longer, or one after the other would ride past it.
      const idle = o.gives && c.queued > LONG && o.queued < c.queued + LONG;
      if (!o.active || o.ahead !== c.ahead || o.turn >= 0 || o.over || !(o.wants && !idle && Cycles.yields(c, o, siren)) && !(o.rushing && o.line.length - o.s < NEARBY && !(o.line === c.line && o.dir === c.dir))) continue;
      // It cannot get past those in the box in front of it, nor past somebody beside it where it wants to turn off.
      if (o.line === c.line && o.dir === c.dir && (c.slot >= 0 || this.traffic.leads(o, c.box))) continue;
      b.hw = c.box.hw + APART;
      b.hd = c.box.hd + APART;
      for (let k = 0; k < POINTS; k++) {
        trail(c.path, k / (POINTS - 1), b);
        if (this.traffic.leads(o, b)) return o;
      }
    }
    return null;
  }

  /** Metres to the place in front of a junction where it waits, `left` metres on, or further back where a car from the same road turns off across it. */
  private short(c: Cycle, left: number): number {
    const { host } = c;
    if (!host || host.line !== c.line || host.dir !== c.dir) return Math.max(0, left);
    const b = this.probe;
    for (let k = left; k > 0; k -= LOOK) {
      this.pose(c, k, b);
      if (!this.traffic.leads(host, b)) return k;
    }
    return 0;
  }

  /** For a car in front of a junction: is one of them on a way that crosses its own? */
  private crossing(c: Car): boolean {
    for (const o of this.list) {
      if (!o.active || !o.next || o.ahead !== c.ahead) continue;
      const inside = o.turn >= 0 || o.over;
      if (!inside) {
        // Whoever waits in the box in front of it rides off first, wherever they go. Otherwise the cars would keep the junction to themselves.
        if (o.slot >= 0 && o.ready && o.line === c.line && o.dir === c.dir && !Cycles.yields(o, c, false)) return true;
        const left = o.line.length - this.clear(o.line, o.dir, true) - o.s;
        // Next to it, and about to go straight on. Or it has stood there for much longer.
        const beside = o.line === c.line && o.dir === c.dir && o.pass && c.due <= 0 && left < BESIDE;
        // Only at the line, when nothing else keeps it there, and not all the time: whoever is in the junction may be waiting for this car.
        const first = !c.rushing && !Cycles.yields(o, c, false) && o.ready && left < AT_LINE && o.waited > PATIENCE && o.keen % (PATIENCE * 4) < PATIENCE * 3;
        // It stands where this car would have to drive.
        if (!c.rushing && o.line === c.line && o.dir === c.dir && left < AT_LINE && this.traffic.leads(c, o.box)) return true;
        if (!beside && !first) continue;
      }
      // Whoever rides on in front of it to the same road is not in its way: it drives behind them, as it would on the street.
      if (inside && o.v > Math.max(FOLLOW, c.v) && o.line === c.line && o.dir === c.dir && o.next === c.next && o.nextDir === c.nextDir) continue;
      const done = inside && o.turn > 0 ? Math.min(POINTS - 1, Math.floor((o.turn / o.turnLen) * (POINTS - 1))) : 0;
      const b = this.probe;
      // Side by side out of the same road they need little more than what they take.
      const apart = o.line === c.line && o.dir === c.dir ? 0.3 : APART;
      b.hw = o.box.hw + apart;
      b.hd = o.box.hd + apart;
      for (let k = done; k < POINTS; k++) {
        trail(o.path, k / (POINTS - 1), b);
        if (!this.traffic.leads(c, b)) continue;
        // On a long way it is enough that they are gone when the car gets there.
        if (o.turn < 0 || o.v < 2 || !this.traffic.distant(c)) return true;
        if ((((k + 1) / (POINTS - 1)) * o.turnLen - o.turn + o.box.hd) / (o.v * 0.8) + 1 > this.traffic.reaches(c)) return true;
      }
    }
    return false;
  }

  // Riding

  private drive(c: Cycle, dt: number, env: TrafficEnv): void {
    const { box, obj: o } = c;
    const { traffic } = this;
    this.near.length = 0;
    traffic.nearby(box.x, box.z, 9 + c.v * 1.5, mine, this.near);
    if (this.bumped(c)) return;
    if (this.stepBack(c, dt, env)) return;
    const node = c.ahead;
    const j = this.knot(node);
    if (!c.next) this.choose(c, j, env);
    const enter = c.line.length - this.clear(c.line, c.dir, true);
    const open = this.free(c, j);
    let cap = c.top;
    let gap = Infinity;
    // Uphill it is hard work, and nobody pedals downhill.
    const { land } = this.world;
    land.slope(box.x, box.z);
    cap *= clamp(1 - (land.gx * box.fx + land.gz * box.fz) * 4.5, 0.4, 1.3);
    if (c.turn >= 0 && !open) cap = Math.min(cap, 5);

    // To the usual place on this road, or around something.
    c.dodging = Math.max(0, c.dodging - dt);
    if (c.dodging <= 0) c.dodge = 0;
    const stops = c.stop < Infinity && c.turn < 0;
    const want = stops && c.stop - c.s < 9 ? c.berth : Cycles.side(c.line) - c.dodge - (c.slot % 2 === 1 ? ABREAST : 0);
    if (c.turn < 0 && !c.over && c.off !== want) {
      const by = (0.35 + c.v * 0.16) * dt;
      const was = c.off;
      c.off += clamp(want - was, -by, by);
      // Never into somebody who stands or drives next to it.
      const b = this.probe;
      this.pose(c, 0, b);
      // Nor into another cyclist, who may stand very close.
      const touches = this.list.some((q) => q !== c && q.active && depth(b, q.box) > Math.max(0, depth(box, q.box)));
      b.hw += 0.1;
      // Nor in front of the next one, for whom it would have to brake: then rather past that one as well.
      if (touches || this.near.some((q) => depth(b, q) > Math.max(0, depth(box, q))) || this.cuts(c, was)) c.off = was;
      else this.trace(c);
    }

    let waits = false;
    if (c.turn < 0 && !open) {
      const left = enter - 0.4 - c.s - box.hd;
      const bound = !c.pass || left > (c.v * c.v) / (2 * HARD) || (c.v < 0.4 && left > -0.5);
      if (left < 14 && bound) {
        c.ready = c.barred = false;
        c.host = null;
        c.pass = this.mayEnter(c, j, env, dt);
        if (!c.pass) {
          // Into the box while the light is red.
          if (c.slot < 0 && left < BOX + 1 && !c.ready) this.lineUp(c, enter);
          // Behind each other there, and those on the left a little further ahead.
          gap = c.slot < 0 ? this.short(c, left) : Math.max(0, left - (c.slot > 1 ? ROW : 0) - (c.slot % 2 === 0 ? BACK : 0));
          waits = true;
          if (c.v < 0.4) {
            c.waited += dt;
            c.queued += dt;
            if (c.ready) c.keen += dt;
          }
          // Nobody waits long beside a car that stands across the way to the left: once a second it looks for a road that is free.
          if (c.barred && c.v < 0.4 && Math.floor(c.waited) > Math.floor(c.waited - dt)) this.detour(c, j, env);
          if (c.barred && c.waited > PATIENCE) {
            this.choose(c, j, env, c.next);
            c.waited = 0;
            c.turns++;
          }
        }
      }
      c.over = c.pass && left < (c.v * c.v) / (2 * HARD) + 0.3;
    }
    // Behind a tram with open doors, but not where the path goes on behind the island of the stop.
    const tram = c.turn < 0 && traffic.trams && !this.world.cutter.bays(c.line).some((b) => b.island && b.side === c.dir) ? traffic.trams.behind(c.line, c.dir, c.s + box.hd, mixed(c.line)) : Infinity;
    if (tram < gap) {
      gap = tram;
      waits = true;
    }
    // One behind the other.
    let jam = false;
    for (const q of this.list) {
      if (q === c || !q.active) continue;
      // Out of the box they leave in the order in which they came, and fall in behind each other. Whoever comes from further back does the same.
      const ahead = (q.box.x - box.x) * box.fx + (q.box.z - box.z) * box.fz;
      const sooner = c.slot >= 0 ? q.slot >= 0 && ORDER.indexOf(q.slot) < ORDER.indexOf(c.slot) : q.slot >= 0 && ahead > 0;
      if (sooner && ahead < ROW + 0.3 && ahead > -1 && q.next === c.next && q.line === c.line && q.dir === c.dir) cap = Math.min(cap, Math.max(0.5, q.v * 0.6));
      const dx = q.box.x - box.x;
      const dz = q.box.z - box.z;
      if (dx > 14 || dx < -14 || dz > 14 || dz < -14) continue;
      const on = dx * box.fx + dz * box.fz;
      const same = q.box.fx * box.fx + q.box.fz * box.fz > 0.5;
      if (on < 0.2 || Math.abs(dx * box.fz - dz * box.fx) > (same ? 0.75 : box.hd)) continue;
      // Of two who cross each other the second one waits.
      if (!same && (this.list.indexOf(q) > this.list.indexOf(c) || c.turn < 0)) continue;
      const free = on - box.hd - q.box.hd - 0.5 + (same ? (q.v * q.v) / (2 * SOFT) : 0);
      if (free >= gap) continue;
      gap = Math.max(0, free);
      // Whoever is stuck there makes this one impatient as well, or a queue would leave one by one.
      jam = same && q.stuck > 0;
      // In the middle of a junction nobody waits for ever, or everybody else would.
      waits = !jam && c.turn < 0;
    }
    if (stops && c.stop - c.s < gap) {
      gap = Math.max(0, c.stop - c.s);
      waits = true;
    }
    const block = this.look(c);
    if (block < gap) {
      gap = block;
      waits = jam = false;
    }
    // Whoever stands right behind a bicycle that lies there does not wait for the light before they pull it away.
    if (block < 1 && this.behind && traffic.lies(this.behind)) waits = false;
    gap = Math.min(gap, this.people(c));
    const stop = this.stopNear(c);
    if (stop) {
      const left = Cycles.until(c, stop.s);
      const long = stop.island ? longOf(stop) + SWING / 2 : RAISED;
      if (left > -long) cap = Math.min(cap, Math.sqrt(PAST * PAST + 2 * SOFT * Math.max(0, left - long)));
      const free = this.atStop(c, stop, env);
      if (free < gap) {
        gap = free;
        waits = true;
      }
    }

    const hx = env.x - o.x;
    const hz = env.z - o.z;
    const to = hx * box.fx + hz * box.fz;
    if (to > 0 && Math.abs(hx * box.fz - hz * box.fx) < env.r + 1.2) {
      const d = to - env.r - box.hd;
      // Too close to stop: some would rather fall than ride into it.
      if (c.clumsy && c.v > 2.5 && d < (c.v * c.v) / (2 * HARD)) return this.topple(c);
      if (d < 16 && d - BRINK < gap) {
        gap = Math.max(0, d - BRINK);
        waits = true;
      }
      if (d < BRINK + 1.5 && c.v < 0.3) c.faced += dt;
      if (c.faced > NERVE) return this.alight(c, false);
    } else {
      c.faced = 0;
      // Away from it as fast as the legs can.
      if (Math.hypot(hx, hz) < env.r + 9) cap *= 1.5;
    }

    const goal = gap <= 0.05 ? 0 : Math.min(cap, Math.sqrt(2 * SOFT * gap));
    c.v = goal < c.v ? Math.max(goal, c.v - HARD * dt) : Math.min(goal, c.v + PUSH * dt);
    // Behind or beside a car in a queue one has more patience than in front of a thing that lies there, or of a car that is stuck in a junction itself.
    const host = this.behind && this.traffic.holder(this.behind);
    const queue = jam || (host !== null && host.crash <= 0 && !((host.turn >= 0 || host.over) && host.stuck > 2));
    c.stuck = c.v < 0.1 && !waits ? c.stuck + (queue ? dt / 2.5 : dt) : Math.max(0, c.stuck - dt * 2);
    if (c.v > 1) c.tugs = 0;
    // To the right, to the left when something is in the way there, and then no more.
    if (c.stuck > AROUND && c.tugs < 3 && this.behind && traffic.clearAway(this.behind, c.yaw, c.tugs % 2 === 0 ? 1 : -1)) {
      c.stuck = 0;
      c.tugs++;
    }
    if (c.stuck > AROUND && c.dodging <= 0 && c.turn < 0) this.evade(c);
    if (c.stuck > ENOUGH) return this.alight(c, true);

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
      const rest = c.turn - c.turnLen;
      c.before = c.line;
      c.line = c.next!;
      c.dir = c.nextDir;
      c.off = c.land;
      c.s = this.clear(c.line, c.dir, false) + rest;
      c.next = null;
      c.turn = -1;
      c.pass = c.over = false;
      c.host = null;
      c.waited = c.queued = c.turns = c.lent = c.keen = c.dodge = c.dodging = c.back = c.held = c.rest = 0;
      c.slot = -1;
    }
    this.place(c);
  }

  /** Walks back when a car in the junction cannot go on because of this one, and the others behind it make room. Whoever has none gets off. */
  private stepBack(c: Cycle, dt: number, env: TrafficEnv): boolean {
    if (c.turn >= 0) return false;
    const asked = c.v < 0.1 && this.traffic.cars.some((o) => o.active && o.bars === c);
    if (Math.hypot(env.x - c.box.x, env.z - c.box.z) < env.r + 9) {
      // Nobody walks backwards there. They have a look at the hole, and then they leave.
      c.back = c.rest = 0;
      c.held = asked ? c.held + dt : 0;
      if (c.held <= PATIENCE) return false;
      this.alight(c, true);
      return true;
    }
    if (asked && c.back <= 0) c.back = ASIDE;
    if (c.back <= 0) {
      c.rest = Math.max(0, c.rest - dt);
      return c.rest > 0;
    }
    c.v = 0;
    // Nobody counts on somebody who stands back.
    c.pass = c.over = c.ready = false;
    c.slot = -1;
    const by = Math.min(c.back, WALKING * dt);
    const b = this.probe;
    this.along(c.line, c.dir, c.s - by - 0.1, c.off, b);
    b.hw = c.box.hw;
    b.hd = c.box.hd;
    let free = c.s - by > this.clear(c.line, c.dir, false) + c.box.hd;
    if (this.near.some((q) => depth(b, q) > Math.max(0, depth(c.box, q)))) free = false;
    for (const w of this.traffic.people?.list ?? []) {
      if (!w.active) continue;
      const [dx, dz] = [w.obj.x - b.x, w.obj.z - b.z];
      const behind = -(dx * b.fx + dz * b.fz);
      if (behind > 0 && behind < b.hd + 0.4 && Math.abs(dx * b.fz - dz * b.fx) < b.hw + 0.3) free = false;
    }
    for (const q of this.list) {
      if (q === c || !q.active || depth(b, q.box) <= Math.max(0, depth(c.box, q.box))) continue;
      free = false;
      // Only to those behind: two side by side would hand it to each other for ever.
      if (q.line === c.line && q.dir === c.dir && q.turn < 0 && q.back <= 0 && q.s < c.s - c.box.hd) q.back = c.back;
    }
    if (free) {
      c.back -= by;
      c.held = 0;
      c.s -= by;
      if (c.back <= 0) c.rest = STAY;
    } else {
      c.held += dt;
      if (c.held > PATIENCE) {
        c.back = c.held = 0;
        if (asked) {
          this.alight(c, true);
          return true;
        }
      }
    }
    this.place(c);
    return true;
  }

  /** Takes a place in the box at the light, if there is one: two abreast, in two rows. The first one goes to the left and leaves room beside. */
  private lineUp(c: Cycle, enter: number): void {
    if (boxAt(c.line, c.dir < 0) === 0 || Cycles.side(c.line) - ABREAST < boxFrom(c.line) + 0.3) return;
    // Not in front of somebody who stands in it with an engine, and is about to go on.
    if (this.traffic.cars.some((o) => o.active && o.line === c.line && o.dir === c.dir && o.turn < 0 && o.s + o.len / 2 > enter - BOX)) return;
    for (const k of ORDER) {
      if (this.list.some((q) => q !== c && q.active && q.line === c.line && q.dir === c.dir && q.turn < 0 && q.slot === k)) continue;
      c.slot = k;
      return;
    }
  }

  /** Has somebody run into it, faster than one can balance out? */
  private bumped(c: Cycle): boolean {
    const hit = this.traffic.bump(c.box, mine, BUMP, c.vx, c.vz, JOLT);
    if (!hit) return false;
    this.topple(c, (c.vx + hit[0]) / 2, (c.vz + hit[1]) / 2);
    return true;
  }

  /** Metres until there is something in its way that is no cyclist. */
  private look(c: Cycle): number {
    const { near } = this;
    this.behind = null;
    if (near.length === 0) return Infinity;
    const b = this.probe;
    const far = Math.ceil((c.v * c.v) / (2 * SOFT) + 1.2);
    for (let k = LOOK; k <= far; k += LOOK) {
      this.pose(c, k, b);
      for (const o of near) {
        const d = depth(b, o);
        // Whoever touches something may ride out of it. Next to a car in a narrow street they pull in their elbows.
        if (d <= (o.fx * b.fx + o.fz * b.fz > 0.94 ? ELBOWS : 0.05) || d <= depth(c.box, o) + 0.02) continue;
        this.behind = o;
        return Math.max(0, k - LOOK - 0.4);
      }
    }
    return Infinity;
  }

  /** Would it come behind something, now that it is this far from the middle of the road, that it was going to pass before? */
  private cuts(c: Cycle, was: number): boolean {
    const b = this.probe;
    const to = c.off;
    const far = (c.v * c.v) / (2 * SOFT) + 1.2;
    let into = false;
    for (let k = 1; k <= far && !into; k++) {
      this.pose(c, k, b);
      for (const q of this.near) {
        const d = depth(b, q);
        if (d <= 0) continue;
        c.off = was;
        this.pose(c, k, b);
        into = depth(b, q) <= 0;
        c.off = to;
        if (into) break;
        this.pose(c, k, b);
      }
    }
    return into;
  }

  /** Metres to somebody on foot in the way. */
  private people(c: Cycle): number {
    const { people } = this.traffic;
    let gap = Infinity;
    if (!people) return gap;
    const { box } = c;
    for (const w of people.exposed) {
      const dx = w.obj.x - box.x;
      const dz = w.obj.z - box.z;
      if (dx > 12 || dx < -12 || dz > 12 || dz < -12) continue;
      const on = dx * box.fx + dz * box.fz - box.hd;
      if (on < 0 || on > 10) continue;
      const beside = dx * box.fz - dz * box.fx;
      const soon = beside + (Math.sin(w.yaw) * box.fz - Math.cos(w.yaw) * box.fx) * w.speed * 0.7;
      if (Math.min(Math.abs(beside), Math.abs(soon)) > box.hw + 0.4 && beside * soon > 0) continue;
      gap = Math.min(gap, Math.max(0, on - 0.8));
    }
    return gap;
  }

  /** Something lies there. Around it, further into the road, when nobody is there. */
  private evade(c: Cycle): void {
    // Not over the island of a stop.
    const stop = this.stopNear(c);
    if (stop?.island && Math.abs(Cycles.until(c, stop.s)) < reachOf(stop) + 3) return;
    const b = this.probe;
    const { off } = c;
    for (const by of [0.9, 1.6, 2.4, -0.5]) {
      const to = Cycles.side(c.line) - by;
      if (to < 0.4) continue;
      c.off = to;
      let free = true;
      for (let k = 0; k <= 4 && free; k++) {
        this.pose(c, k, b);
        free = !this.near.some((o) => depth(b, o) > 0);
      }
      c.off = off;
      if (!free) continue;
      c.dodge = by;
      c.dodging = 6;
      return;
    }
  }

  /** Gets off on purpose, in a hurry or because it has been enough. The bicycle goes to the kerb, away from them and out of the way. */
  private alight(c: Cycle, calm: boolean): void {
    this.release(c, 0, 0, calm);
    this.traffic.shove(c.obj, -Math.cos(c.yaw) * 2.4, Math.sin(c.yaw) * 2.4);
  }

  private place(c: Cycle): void {
    const { spot } = this;
    const { obj: o } = c;
    if (c.turn < 0) {
      this.along(c.line, c.dir, c.s, c.off, spot);
      o.x = spot.x;
      o.z = spot.z;
      c.yaw = Math.atan2(spot.fx, spot.fz);
    } else {
      const b = this.probe;
      trail(c.path, Math.min(1, c.turn / c.turnLen), b);
      o.x = b.x;
      o.z = b.z;
      c.yaw = Math.atan2(b.fx, b.fz);
    }
    o.setYaw(c.yaw);
    cover(o, c.box);
    c.vx = c.box.fx * c.v;
    c.vz = c.box.fz * c.v;
    this.world.stage.moved(o);
    this.traffic.saddles.carry(o);
  }
}

/** They see each other in their own way. */
const mine = (g: Guest | null): boolean => g instanceof Cycle;

/** The place and the direction on a way through a junction, from 0 to 1. The direction changes steadily. */
function trail(p: Float64Array, t: number, b: Box): void {
  const at = t * (POINTS - 1);
  const k = Math.min(POINTS - 2, Math.floor(at));
  const u = at - k;
  const dx = p[k * 2 + 2]! - p[k * 2]!;
  const dz = p[k * 2 + 3]! - p[k * 2 + 1]!;
  b.x = p[k * 2]! + dx * u;
  b.z = p[k * 2 + 1]! + dz * u;
  const n = u > 0.5 ? Math.min(POINTS - 2, k + 1) : Math.max(0, k - 1);
  const w = Math.abs(u - 0.5);
  const fx = dx * (1 - w) + (p[n * 2 + 2]! - p[n * 2]!) * w;
  const fz = dz * (1 - w) + (p[n * 2 + 3]! - p[n * 2 + 1]!) * w;
  const l = Math.hypot(fx, fz);
  if (l < 1e-6) return;
  b.fx = fx / l;
  b.fz = fz / l;
}
