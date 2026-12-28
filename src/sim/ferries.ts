/**
 * The timetable of the car ferries, and what becomes of a route when its ship or one of its berths is eaten.
 *
 * One ship belongs to each route and goes to and fro. Where it is follows from the clock alone, so a ship that
 * nobody has looked at for ten minutes is where it has to be, and nothing has to be counted for ships far away.
 * It has a door at each end and never turns round: on its way back it sails with the other end first.
 *
 * When something stays in its way it gives up the trip: it goes back to where it came from with everybody aboard,
 * and sets out again from there.
 *
 * A route is closed for good once its ship or one of its berths is gone. A ship that has lost a berth goes to
 * the one that is left and stays there.
 */
import { hash } from '../core/rng';
import { clamp, mod } from '../core/math';
import { ARCH } from './archetypes';

/** A way over the water, from the edge of one berth to the edge of another: x and z in turn. */
export interface Crossing {
  readonly id: number;
  /** Berths, by their numbers. */
  readonly from: number;
  readonly to: number;
  readonly pts: readonly number[];
}

/** Metres per second at sea, and how fast it gets there. */
const PACE = 7;
const PUSH = 0.35;
/** Seconds until a ship at full speed has stopped for something in its way. */
const BRAKE = 8;
/** The same at the very most, however close somebody is, and metres that it wants to keep. */
const HARD = 0.4;
const KEEP = 1.5;
/** Metres from the edge of a berth to the ship. The ramp lies across it. */
const GAP = 5;
const HALF = ARCH.carferry.d / 2;
/** Seconds at a berth: the ramp comes down, everybody leaves, others come aboard, the ramp goes up. */
const RAMP = 4;
const LEAVE = 14;
const BOARD = 32;
/** Seconds before it casts off when everybody has left, and when the ramp goes up. */
export const OPEN = BOARD + RAMP;
export const SHUT = RAMP;
export const LAY = RAMP + LEAVE + BOARD + RAMP;
/** Cars on a sailing, at least and at most. Four lanes of six. */
const CARS = [5, 24] as const;
const WALKERS = [6, 30] as const;

/** Where a ferry is and what goes on there. */
export interface Call {
  /** Middle of the ship, and its heading. That does not change on the way back. */
  x: number;
  z: number;
  yaw: number;
  /** Metres per second, negative on the way back. */
  v: number;
  /** The berth it lies at, or null at sea. */
  berth: number | null;
  /** How far the ramp is down, from 0 to 1. It is the one at the berth. */
  ramp: number;
  /** Cars and people that are aboard now. */
  cars: number;
  walkers: number;
  /** Seconds until it casts off, 0 at sea. Infinity when it never will again. */
  left: number;
}

/** For the map: is there still a ferry, and which ends of the line are left. */
export interface Standing {
  open: boolean;
  ship: boolean;
  from: boolean;
  to: boolean;
}

/** What a saved game has to remember. */
export interface FerryLog {
  berths: number[];
  ships: number[];
  /** Seconds that the ferry of a route is behind its timetable. Those on time are left out. */
  late?: [route: number, seconds: number][];
}

/** How long a way of so many metres takes, from standing to standing. */
export function duration(way: number): number {
  const run = (PACE * PACE) / PUSH;
  return way < run ? 2 * Math.sqrt(way / PUSH) : way / PACE + PACE / PUSH;
}

/** Metres made after t seconds on such a way. */
export function progress(way: number, t: number): number {
  const all = duration(way);
  if (t <= 0) return 0;
  if (t >= all) return way;
  const rise = Math.min(PACE / PUSH, all / 2);
  if (t < rise) return (PUSH * t * t) / 2;
  if (t > all - rise) return way - (PUSH * (all - t) * (all - t)) / 2;
  return (PUSH * rise * rise) / 2 + PACE * (t - rise);
}

/** Seconds after which so many metres of such a way are made. */
function reached(way: number, made: number): number {
  const all = duration(way);
  const rise = Math.min(PACE / PUSH, all / 2);
  const first = (PUSH * rise * rise) / 2;
  if (made <= first) return Math.sqrt((2 * Math.max(0, made)) / PUSH);
  if (made >= way - first) return all - Math.sqrt((2 * Math.max(0, way - made)) / PUSH);
  return rise + (made - first) / PACE;
}

/** Somewhere from the first number to the second, always the same for the same sailing. */
function some(range: readonly [number, number], seed: number, route: number, sailing: number, what: number): number {
  return range[0] + (hash(seed ^ what, route, sailing) % (range[1] - range[0] + 1));
}

class Ferry {
  readonly call: Call = { x: 0, z: 0, yaw: 0, v: 0, berth: null, ramp: 0, cars: 0, walkers: 0, left: 0 };
  /** Metres from the start to each corner of the way. */
  private readonly miles: number[] = [0];
  /** Metres between the two places of the middle of the ship. */
  private readonly way: number;
  private readonly sail: number;
  private readonly shift: number;
  /** Metres from where it lies at the first berth. */
  private s = 0;
  /** From 1, on its way, to 0, waiting. */
  private rate = 1;
  /** The clock when it was last looked at. */
  private seen = 0;
  /** The last trip it gave up, and the one for which everybody came aboard who is still there on the way back. */
  private again = NaN;
  private carried = NaN;
  /** Has it been anywhere yet? */
  placed = false;

  constructor(
    readonly route: Crossing,
    private readonly seed: number,
    /** Seconds behind the timetable. */
    public late: number,
  ) {
    const p = route.pts;
    for (let k = 2; k < p.length; k += 2) this.miles.push(this.miles[k / 2 - 1]! + Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!));
    this.way = Math.max(0, this.miles[this.miles.length - 1]! - 2 * (HALF + GAP));
    this.sail = duration(this.way);
    this.shift = hash(seed, route.id, 0xfe) % Math.ceil(2 * (LAY + this.sail));
  }

  /** On time, or as late as it is. `held` when something is in its way, `gap` metres ahead: then it waits, and is late from there on. */
  follow(time: number, dt: number, held: boolean, gap = Infinity): void {
    // Gently, or so that it stands still before it gets there.
    const by = held ? -clamp((Math.abs(this.call.v) * this.rate) / (2 * Math.max(0.01, gap - KEEP)), 1 / BRAKE, 1 / HARD) : 1 / BRAKE;
    this.rate = clamp(this.rate + by * dt, 0, 1);
    this.late += dt * (1 - this.rate);
    this.seen = time;
    const { call, route } = this;
    const leg = LAY + this.sail;
    const at = time - this.late + this.shift;
    const sailing = Math.floor(at / leg);
    const t = at - sailing * leg;
    const back = mod(sailing, 2) === 1;
    const t1 = t - LAY;
    const made = progress(this.way, t1);
    this.s = back ? this.way - made : made;
    const lies = t1 <= 0;
    call.berth = lies ? (back ? route.to : route.from) : null;
    call.left = lies ? -t1 : 0;
    call.ramp = lies ? clamp(Math.min(t, LAY - t) / RAMP, 0, 1) : 0;
    const speed = lies ? 0 : this.rate * Math.min(PACE, PUSH * t1, PUSH * (this.sail - t1));
    call.v = back && speed > 0 ? -speed : speed;
    // Those who came leave first, then the next ones come aboard.
    const off = clamp((t - RAMP) / LEAVE, 0, 1);
    const on = clamp((t - RAMP - LEAVE) / BOARD, 0, 1);
    call.cars = this.count(CARS, sailing, off, on, 1);
    call.walkers = this.count(WALKERS, sailing, off, on, 2);
    this.place();
  }

  /**
   * Gives up the trip and goes back to where it came from. Only when it has stopped at sea. The way back counts as the
   * trip before, so that the next one is this one again.
   */
  turn(): boolean {
    const leg = LAY + this.sail;
    const at = this.seen - this.late + this.shift;
    const sailing = Math.floor(at / leg);
    const t = at - sailing * leg - LAY;
    if (this.rate > 0 || t <= 0) return false;
    if (sailing !== this.again - 1) this.carried = sailing;
    this.again = sailing;
    this.late = this.seen + this.shift - ((sailing - 1) * leg + LAY + reached(this.way, this.way - progress(this.way, t)));
    return true;
  }

  private count(range: readonly [number, number], sailing: number, off: number, on: number, what: number): number {
    const of = (k: number): number => some(range, this.seed, this.route.id, k === this.again - 1 ? this.carried : k, what);
    const before = of(sailing - 1);
    const now = of(sailing);
    return on > 0 ? Math.floor(now * on) : before - Math.floor(before * off);
  }

  /** No timetable any more: to the berth that is left, or to a stop where it is when there is none. */
  retire(dt: number, from: boolean, to: boolean, held: boolean): void {
    const { call, route } = this;
    const goal = from ? 0 : to ? this.way : null;
    const home = goal !== null && call.v === 0 && Math.abs(goal - this.s) < 0.01;
    call.berth = home ? (from ? route.from : route.to) : null;
    call.left = home ? Infinity : 0;
    // The ramp has to be up before it can leave, and is let down at the end so that nobody stays aboard.
    call.ramp = clamp(call.ramp + (home ? dt : -dt) / RAMP, 0, 1);
    if (home) {
      if (call.ramp === 1) call.cars = call.walkers = 0;
    } else {
      const off = goal === null ? 0 : goal - this.s;
      const top = held || call.ramp > 0 ? 0 : Math.sign(off) * Math.min(PACE, Math.sqrt(2 * PUSH * 0.8 * Math.abs(off)));
      call.v += clamp(top - call.v, -PUSH * dt, PUSH * dt);
      const step = call.v * dt;
      // The last centimetres in one go: it hardly moves there.
      if (goal !== null && Math.abs(off) <= Math.max(0.05, Math.abs(step)) && Math.abs(call.v) < 0.5) {
        this.s = goal;
        call.v = 0;
      } else this.s = clamp(this.s + step, 0, this.way);
    }
    this.place();
  }

  /** The ship lies on its way with both ends, so its heading comes from two places and it goes round bends gently. */
  private place(): void {
    const { call } = this;
    this.placed = true;
    const m =this.s + HALF + GAP;
    const arm = HALF * 0.7;
    this.spot(m - arm);
    const [x, z] = [this.px, this.pz];
    this.spot(m + arm);
    call.x = (x + this.px) / 2;
    call.z = (z + this.pz) / 2;
    call.yaw = Math.atan2(this.px - x, this.pz - z);
  }

  private px = 0;
  private pz = 0;

  /** The place so many metres along the way. */
  private spot(m: number): void {
    const { miles } = this;
    const p = this.route.pts;
    let k = 1;
    while (k < miles.length - 1 && miles[k]! < m) k++;
    const f = (m - miles[k - 1]!) / (miles[k]! - miles[k - 1]! || 1);
    this.px = p[k * 2 - 2]! + (p[k * 2]! - p[k * 2 - 2]!) * f;
    this.pz = p[k * 2 - 1]! + (p[k * 2 + 1]! - p[k * 2 - 1]!) * f;
  }
}

export class Ferries {
  private readonly ferries = new Map<number, Ferry>();
  private readonly berths = new Set<number>();
  private readonly ships = new Set<number>();
  /** From a run that was put away: how late those were that nobody has asked for yet. */
  private readonly behind = new Map<number, number>();

  constructor(private readonly seed: number) {}

  /** Where the ferry of a route is now, or null when it has been eaten. The answer is only good until the next call. */
  call(route: Crossing, time: number, dt: number, held = false, gap = Infinity): Readonly<Call> | null {
    if (this.ships.has(route.id)) return null;
    let f = this.ferries.get(route.id);
    if (!f) {
      this.ferries.set(route.id, (f = new Ferry(route, this.seed, this.behind.get(route.id) ?? 0)));
      this.behind.delete(route.id);
    }
    const from = !this.berths.has(route.from);
    const to = !this.berths.has(route.to);
    if (from && to) f.follow(time, dt, held, gap);
    else {
      // Seen for the first time since: it starts from where it would have been.
      if (!f.placed) f.follow(time, 0, false);
      f.retire(dt, from, to, held);
    }
    return f.call;
  }

  /** The ferry of this route goes back to where it came from. False while it is still moving, or lies at a berth. */
  turn(route: Crossing): boolean {
    return !this.berths.has(route.from) && !this.berths.has(route.to) && (this.ferries.get(route.id)?.turn() ?? false);
  }

  /** A berth is gone, and with it every route that calls there. */
  loseBerth(id: number): void {
    this.berths.add(id);
  }

  closed(berth: number): boolean {
    return this.berths.has(berth);
  }

  /** The ship of a route is gone. */
  loseShip(route: number): void {
    this.ships.add(route);
    this.ferries.delete(route);
    this.behind.delete(route);
  }

  /** How a route has to be drawn on the map. */
  standing(route: Crossing): Standing {
    const ship = !this.ships.has(route.id);
    const from = !this.berths.has(route.from);
    const to = !this.berths.has(route.to);
    return { open: ship && from && to, ship, from, to };
  }

  save(): FerryLog {
    const up = (a: number, b: number): number => a - b;
    const late: [number, number][] = [...this.behind];
    for (const [id, f] of this.ferries) if (f.late !== 0) late.push([id, Math.round(f.late * 100) / 100]);
    late.sort((a, b) => a[0] - b[0]);
    return { berths: [...this.berths].sort(up), ships: [...this.ships].sort(up), ...(late.length > 0 ? { late } : {}) };
  }

  load(log: FerryLog): void {
    this.ferries.clear();
    this.berths.clear();
    this.ships.clear();
    this.behind.clear();
    for (const [id, seconds] of log.late ?? []) this.behind.set(id, seconds);
    for (const id of log.berths) this.berths.add(id);
    for (const id of log.ships) this.ships.add(id);
  }
}
