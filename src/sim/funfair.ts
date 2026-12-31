import { defaults, type Source } from './difficulty';
/**
 * What happens in an amusement park. The rides run as long as the fuse box is there. The train of the coaster goes
 * round, and leaves the rails where one of the large posts is missing. The big wheel stands between two frames: when one
 * of them is gone it groans for a while, comes off its axle, rolls down the avenue and falls over at the end.
 *
 * Nothing about it has to be kept: the city knows what is missing, and everything follows from that. So the steps can be
 * taken in any order, and nothing waits for something that is gone.
 */
import { TAU, clamp, damp } from '../core/math';
import { ARCH, type ArchKey } from './archetypes';
import type { People } from './people';
import { ABOARD, CABINS, CARS, COASTER, FRAME, FUSE, GAP, HUB, RIM, ROUND, START, STOP, WHEEL, WHEELS, carAt, hill, home, localOf, posts, siteOf, type Car, type Fair } from './plan/funfair';
import { State, type Obj, type World } from './world';

/**
 * `power`: the rides stop. `wobble`: a post of the coaster is gone. `derail`: the first car leaves the rails. `creak`: the
 * wheel will not hold. `loose`: it did not. `caught`: gone down while it rolled. `flat`: it lies there.
 */
export type FairEvent = 'power' | 'wobble' | 'derail' | 'creak' | 'loose' | 'caught' | 'flat';

export interface FairHooks {
  fair(e: FairEvent, x: number, z: number): void;
  /** A car flies off the rails with this speed. */
  thrown(o: Obj, vx: number, vy: number, vz: number): void;
  /** Something is crushed. */
  crushed(o: Obj): void;
}

/** Seconds between the first groan of the wheel and its way down the avenue, and how much more a relaxed run gives. */
export const WARNING = 5;
const PATIENT = 4;
/** Metres per second: how fast the wheel gets, how quickly, and how well the ground slows it down. */
export const FASTEST = 8.5;
const PUSH = 1.7;
const DRAG = 2.4;
/** Half of the width of what it needs, and how far ahead of it people run. */
const TRACK = 1.8;
const AFRAID = 5;
/** How quickly it falls over. */
const FALLING = 1.25;
/** How often the parts are counted. */
const LOOK = 0.25;
/** So close to the park things are looked at. */
const NEAR = 420;
/** Seconds that the train waits in its station. */
const WAIT = 7;
/** Metres per second on the way up and in the station, and what is left of the pull of the earth on the way down. */
const CHAIN = 3.6;
const PULL = 13;
/** Shares of a round: where the way up ends, and where the brakes begin. */
const TOP = 0.3;
const BRAKES = 0.9;
/** Turns per second of the wheel and of the carousel, swings per second of the ship, and how far it swings. */
const WHEEL_TURNS = 0.035;
const TABLE_TURNS = 0.13;
const SWINGS = 0.17;
const SWING = 1.05;
/** The seats on the tower: metres they climb, and seconds of a round, on the way up and waiting at the top. */
const CLIMB = 16.5;
const LIFT = { round: 19, up: 9, top: 11.5, down: 12.9 } as const;
/** So close to the wheel one can see it roll, and from so many metres away as a whole. */
const STANDS = 80;
const WHOLE = 125;

type Target = { x: number; z: number; r: number };
const car = { a: 0, b: 0, y: 0, fa: 0, fb: 0, up: 0 };

export class Funfair {
  settings: Source = defaults;
  phase: 'none' | 'turning' | 'warn' | 'roll' | 'tip' | 'done' = 'none';
  /** Seconds left of the warning. */
  t = 0;
  /** From 0 to 1: how fast the rides go, compared with a good day. */
  power = 1;
  /** Turn of the wheel and of the carousel, how far the ship has swung, metres that the seats have climbed. */
  wheel = 0;
  table = 0;
  swing = 0;
  lift = 0;
  /** Turn of the wheel once it is loose. */
  roll = 0;
  /** The loose wheel, or what is left of it, and its speed. */
  rim: Obj | null = null;
  v = 0;
  private q: Fair | null = null;
  private id = NaN;
  private look = 0;
  private on = true;
  /** Were all of its parts there to be looked at the last time? */
  private seen = false;
  private gone = 0;
  private a = 0;
  private slip = 1;
  private lean = 0;
  private fall = 0;
  private beat = 0;
  private hoist = 0;
  /** Where the first car is, in rounds, how fast it is, and seconds until it leaves the station. */
  private train = START;
  private pace = 0;
  private wait = WAIT;
  private derailed = false;
  /** Is the coaster itself still there? */
  private rails = true;

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly hooks: FairHooks,
    private readonly relaxed: boolean,
  ) {}

  /** How far away the camera has to be for a hole here to see the wheel as a whole. 0 when it stands still or is gone. */
  show(h: Target): number {
    if (!this.q || (this.phase !== 'warn' && this.phase !== 'roll' && this.phase !== 'tip')) return 0;
    const [x, z] = siteOf(this.q, this.phase === 'warn' ? WHEEL[0] : this.a, WHEEL[1]);
    return Math.hypot(x - h.x, z - h.z) < STANDS + h.r * 4 ? WHOLE : 0;
  }

  update(dt: number, h: Target): void {
    const q = this.world.fair;
    if (!q) return;
    if (this.id !== q.id) {
      this.settle();
      this.reset(q);
    }
    const [mx, mz] = siteOf(q, 0, WHEEL[1]);
    if (Math.hypot(mx - h.x, mz - h.z) > NEAR) {
      // Nobody sees how it ends.
      if (this.phase === 'roll' || this.phase === 'tip') this.forget();
      return;
    }
    if ((this.look -= dt) <= 0) {
      this.look = LOOK;
      this.inspect(q);
    }
    this.run(dt);
    this.ride(q, dt);
    if (this.phase === 'warn' && (this.t -= dt) <= 0) this.loosen(q);
    if (this.phase === 'roll') this.rolling(q, dt);
    else if (this.phase === 'tip') this.tipping(q, dt);
  }

  /** Takes the wheel off its axle, whatever still holds it. For the developer tools. False when there is none nearby. */
  release(): boolean {
    const q = this.world.fair;
    if (!q || q.id !== this.id || this.phase !== 'turning' || !this.piece('ferriswheel', ...WHEEL)) return false;
    this.warn(q);
    return true;
  }

  /** Leaves the last park in order: nothing stays in the air there, and nothing goes on rolling. */
  private settle(): void {
    if (!this.q) return;
    if (this.phase === 'roll' || this.phase === 'tip') this.forget();
    for (const c of home) {
      const o = this.piece('coastercar', c.a, c.b);
      if (!o || o.state !== State.Driven) continue;
      this.place(this.q, o, c);
      o.state = State.Still;
      this.world.solids.add(o);
    }
  }

  private reset(q: Fair): void {
    this.q = q;
    this.id = q.id;
    this.phase = 'turning';
    this.seen = this.derailed = false;
    this.on = true;
    this.power = 1;
    this.look = this.gone = this.t = this.v = this.pace = 0;
    this.train = START;
    this.wait = WAIT;
    this.rim = null;
  }

  private forget(): void {
    if (this.rim && this.rim.state === State.Still && this.rim.arch === ARCH.loosewheel) this.world.destroy(this.rim);
    this.rim = null;
    this.phase = 'done';
  }

  /** What the plan has put at this place: null if it is gone, and undefined if that part of the city is not there. */
  private piece(key: ArchKey, a: number, b: number): Obj | null | undefined {
    const [x, z] = siteOf(this.q!, a, b);
    const c = this.world.chunkAt(x, z);
    if (!c) return undefined;
    const { items } = c.data;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1) return c.objs[i] ?? null;
    }
    return null;
  }

  /** Looks what is left. */
  private inspect(q: Fair): void {
    const fuse = this.piece('fusebox', ...FUSE);
    const held = posts.map((p) => this.piece('coasterpost', p.a, p.b));
    const [wheel, near, far] = WHEELS.map(([key, a, b]) => this.piece(key, a, b));
    const all = fuse !== undefined && wheel !== undefined && near !== undefined && far !== undefined && !held.includes(undefined);
    // What was gone already when it came into the picture is no news.
    const news = this.seen && all;
    if (fuse === null && this.on && news) this.hooks.fair('power', ...siteOf(q, ...FUSE));
    if (fuse !== undefined) this.on = fuse !== null;
    const gone = held.filter((p) => p === null).length;
    if (all) {
      if (gone > this.gone && news && !this.derailed) this.hooks.fair('wobble', ...siteOf(q, posts[0]!.a, posts[0]!.b));
      this.gone = gone;
      // If some of the cars have left the rails already, that has been told. With all posts there they went in the station.
      if (!news && gone > 0 && home.some((c) => this.piece('coastercar', c.a, c.b) === null)) this.derailed = true;
    }
    this.rails = this.piece('coaster', ...COASTER) !== null;
    this.seen = all;
    if (this.phase === 'turning' || this.phase === 'warn') {
      if (wheel === null) this.phase = 'done';
      else if (wheel && this.phase === 'turning' && (near === null || far === null)) this.warn(q);
    }
    if (this.phase === 'roll') this.clear(q, this.a, this.a + 7 + this.v * 2.6, WHEEL[1] - AFRAID, WHEEL[1] + AFRAID);
  }

  /** The rides go round, or come to rest. */
  private run(dt: number): void {
    this.power += clamp((this.on ? 1 : 0) - this.power, -dt * 0.22, dt * 0.22);
    const p = this.power;
    if (this.phase === 'turning' || this.phase === 'warn') this.wheel = (this.wheel + TAU * WHEEL_TURNS * p * dt) % TAU;
    this.table = (this.table + TAU * TABLE_TURNS * p * dt) % TAU;
    this.beat = (this.beat + TAU * SWINGS * dt) % TAU;
    this.swing = Math.sin(this.beat) * SWING * p * p;
    this.hoist = (this.hoist + dt * p) % LIFT.round;
    const { up, top, down } = LIFT;
    const t = this.hoist;
    const to = !this.on ? 0 : t < up ? (CLIMB * t) / up : t < top ? CLIMB : t < down ? CLIMB * (1 - ((t - top) / (down - top)) ** 2) : 0;
    this.lift += clamp(to - this.lift, (this.on ? -26 : -3) * dt, 3 * dt);
  }

  /** The train goes round, car by car. */
  private ride(q: Fair, dt: number): void {
    const before = this.train;
    if (this.wait > 0) {
      if (this.on) this.wait -= dt;
    } else {
      const u = this.train - Math.floor(this.train);
      const to = u < TOP || u > BRAKES ? CHAIN : Math.sqrt(CHAIN * CHAIN + PULL * Math.max(0, hill(TOP) - hill(u)));
      this.pace += (to - this.pace) * damp(3, dt);
      this.train += (this.pace * dt) / ROUND;
      if (this.train >= 1 + START) {
        this.train = START;
        this.wait = WAIT;
        this.pace = 0;
      }
    }
    const moving = this.wait <= 0;
    // It stands there until the next round, and nobody has to be told about it again.
    if (!moving && before === this.train && this.rails) return;
    for (let k = 0; k < CARS; k++) {
      const o = this.piece('coastercar', home[k]!.a, home[k]!.b);
      if (!o || (o.state !== State.Still && o.state !== State.Driven)) continue;
      const u = this.train - (k * GAP) / ROUND;
      carAt(u, car);
      this.place(q, o, car);
      // Without the rails it just falls down, wherever it is.
      if (!this.rails) {
        this.hooks.thrown(o, 0, 0, 0);
        continue;
      }
      // Up there nobody gets hold of it, and nobody runs into it. In the station it is a snack like any other.
      const state = moving ? State.Driven : State.Still;
      if (o.state !== state) {
        o.state = state;
        if (moving) this.world.solids.remove(o);
        else this.world.solids.add(o);
      }
      if (!moving) continue;
      const was = before - (k * GAP) / ROUND;
      if (!posts.some((p) => was < p.u && u >= p.u && this.piece('coasterpost', p.a, p.b) === null)) continue;
      const v = Math.max(8, this.pace);
      const [fx, fz] = [q.dx * car.fa - q.dz * car.fb, q.dz * car.fa + q.dx * car.fb];
      if (!this.derailed) this.hooks.fair('derail', o.x, o.z);
      this.derailed = true;
      this.hooks.thrown(o, fx * v, 3.5 + v * Math.max(0, car.up), fz * v);
    }
  }

  private place(q: Fair, o: Obj, c: Readonly<Car>): void {
    [o.x, o.z] = siteOf(q, c.a, c.b);
    o.y = c.y;
    turn(o, Math.atan2(q.dx * c.fa - q.dz * c.fb, q.dz * c.fa + q.dx * c.fb), -Math.atan(c.up));
    this.world.stage.moved(o);
  }

  private warn(q: Fair): void {
    this.phase = 'warn';
    this.t = (WARNING + (this.relaxed ? PATIENT : 0)) * this.settings.tuning.warning;
    this.hooks.fair('creak', ...siteOf(q, ...WHEEL));
    this.clear(q, WHEEL[0] - RIM, STOP + 4, WHEEL[1] - AFRAID, WHEEL[1] + AFRAID);
    this.clear(q, STOP - RIM - 2, STOP + RIM + 2, WHEEL[1], WHEEL[1] + RIM * 2 + 2);
  }

  /** Everybody between these lines runs. */
  private clear(q: Fair, a0: number, a1: number, b0: number, b1: number): void {
    for (const o of this.within(q, a0, a1, b0, b1)) if (o.arch.cat === 'people') this.people.startle(o);
  }

  /** What stands between these lines, in the city or without a place of its own. */
  private within(q: Fair, a0: number, a1: number, b0: number, b1: number): Obj[] {
    const out: Obj[] = [];
    const look = (o: Obj | null): void => {
      if (!o || o.state !== State.Still || o === this.rim) return;
      const [a, b] = localOf(q, o.x, o.z);
      if (a > a0 && a < a1 && b > b0 && b < b1) out.push(o);
    };
    for (const c of this.world.chunks.values()) if (this.world.land.fairsAt(c.cx, c.cz).some((k) => k.id === q.id)) c.objs.forEach(look);
    this.world.strays.forEach(look);
    return out;
  }

  private loosen(q: Fair): void {
    const wheel = this.piece('ferriswheel', ...WHEEL);
    // Out of sight it waits: the city would not remember it.
    if (wheel === undefined) return;
    if (wheel === null) {
      this.phase = 'done';
      return;
    }
    const { x, z } = wheel;
    this.world.destroy(wheel);
    const o = this.world.spawn(ARCH.loosewheel, x, z, yawOf(q), 1, 1, 1, 0xffffff, State.Still);
    o.y = HUB - RIM;
    o.riders = ABOARD;
    this.world.abandon(o);
    this.world.stage.moved(o);
    this.rim = o;
    this.phase = 'roll';
    [this.a, this.v, this.lean, this.fall] = [WHEEL[0], 0, 0, 0];
    this.roll = this.wheel;
    // It ends with one of the cabins straight below, so that it can lie down as the one that lies there.
    const way = (STOP - WHEEL[0]) / RIM;
    const cabin = TAU / CABINS;
    const last = Math.round((this.roll - way) / cabin) * cabin;
    this.slip = (this.roll - last) / way;
    this.hooks.fair('loose', x, z);
  }

  /** Has the hole got it? */
  private lost(q: Fair): boolean {
    const o = this.rim;
    if (o && o.state === State.Still && o.arch === ARCH.loosewheel) return false;
    this.rim = null;
    this.phase = 'done';
    // Out of sight it is tidied away like anything that lies about. That is not a catch.
    if (o?.state === State.Loose && o.arch === ARCH.loosewheel) this.hooks.fair('caught', ...siteOf(q, this.a, WHEEL[1]));
    return true;
  }

  private rolling(q: Fair, dt: number): void {
    if (this.lost(q)) return;
    const o = this.rim!;
    // First it drops onto the pavement.
    this.fall += 9.8 * dt;
    o.y = Math.max(0, o.y - this.fall * dt);
    const left = STOP - this.a;
    this.v = this.v * this.v >= 2 * DRAG * left ? Math.max(0.6, this.v - DRAG * dt) : Math.min(FASTEST, this.v + PUSH * dt * this.settings.tuning.force);
    const by = Math.min(left, this.v * dt);
    this.a += by;
    this.roll -= (by / RIM) * this.slip;
    [o.x, o.z] = siteOf(q, this.a, WHEEL[1]);
    this.world.solids.add(o);
    this.world.stage.moved(o);
    // Whoever has not looked round jumps aside at the last moment. Nobody gets under it.
    for (const w of this.people.list) {
      if (!w.active || w.mode === 'fly') continue;
      const [a, b] = localOf(q, w.obj.x, w.obj.z);
      const side = b < WHEEL[1] ? -1 : 1;
      if (Math.abs(b - WHEEL[1]) < TRACK + 0.8 && a > this.a - 1 && a < this.a + 2 + this.v * 0.5) this.people.knock(w, -q.dz * side, q.dx * side, 9);
    }
    for (const s of this.within(q, this.a - 1, this.a + 2, WHEEL[1] - TRACK, WHEEL[1] + TRACK)) if (s.arch.cat !== 'people' && s.need < FRAME) this.hooks.crushed(s);
    if (left - by > 0.02) return;
    this.phase = 'tip';
    this.lean = 0.03;
    this.fall = 0;
    this.clear(q, STOP - RIM - 2, STOP + RIM + 2, WHEEL[1], WHEEL[1] + RIM * 2 + 3);
  }

  private tipping(q: Fair, dt: number): void {
    if (this.lost(q)) return;
    const o = this.rim!;
    this.fall += FALLING * Math.sin(this.lean + 0.05) * dt;
    this.lean = Math.min(Math.PI / 2, this.lean + this.fall * dt);
    turn(o, yawOf(q), this.lean);
    // Around its edge, not around its middle.
    o.y = UP * Math.sin(this.lean);
    this.world.stage.moved(o);
    if (this.lean < Math.PI / 2) return;
    const [x, z] = siteOf(q, STOP, WHEEL[1] + RIM);
    this.world.destroy(o);
    for (const s of this.within(q, STOP - RIM, STOP + RIM, WHEEL[1], WHEEL[1] + RIM * 2)) {
      if (Math.hypot(s.x - x, s.z - z) > RIM - 0.5) continue;
      if (s.arch.cat === 'people') this.people.startle(s, true);
      else if (s.need < 4) this.hooks.crushed(s);
    }
    for (const w of this.people.list) if (w.active && w.mode !== 'fly' && Math.hypot(w.obj.x - x, w.obj.z - z) < RIM) this.people.knock(w, (w.obj.x - x) / RIM, (w.obj.z - z) / RIM, 24);
    const flat = this.world.spawn(ARCH.wheelwreck, x, z, yawOf(q), 1, 1, 1, 0xffffff, State.Still);
    flat.riders = ABOARD;
    this.world.abandon(flat);
    this.rim = flat;
    this.phase = 'done';
    this.hooks.fair('flat', x, z);
  }
}

/** Metres from the ground to the middle of the wheel when it lies there. */
export const UP = 1.4;

/** The wheel looks away from the road. */
const yawOf = (q: Fair): number => Math.atan2(-q.dz, q.dx);

/** Turned by `yaw`, with the front down by `pitch`. */
function turn(o: Obj, yaw: number, pitch: number): void {
  const [s, c, sy, cy] = [Math.sin(pitch / 2), Math.cos(pitch / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
  o.qx = cy * s;
  o.qy = sy * c;
  o.qz = -sy * s;
  o.qw = cy * c;
}
