/**
 * The car ferries as they are seen on the water: a ship with a ramp at each end for every route around the hole.
 *
 * Where a ship has to be comes from its timetable in ferries.ts, which goes on whether anybody looks or not. This
 * file puts the ship there while the place is close, keeps it from running into somebody, and notices when a ship
 * or a berth has been eaten.
 */
import { clamp } from '../core/math';
import { ARCH, FLAT } from './archetypes';
import { Boarding, SILL, tilt } from './boarding';
import type { Boats } from './boats';
import { Ferries, type Call, type Crossing } from './ferries';
import { shoals } from './founder';
import type { People } from './people';
import type { Berth, Route } from './plan/ferries';
import { WATER } from './terrain';
import type { Traffic } from './traffic';
import { State, type Obj, type World } from './world';

const SHIP = ARCH.carferry;
const FLAP = ARCH.ferryflap;
const HALF = SHIP.d / 2;
const TINT = 0x2f5d8c;
/** Metres from the middle of a ship to the hinge of a ramp. */
const HINGE = 31.5;
/** How steep a ramp is when it is up, and when it lies on the edge of the berth. */
const UP = 1.52;
const DOWN = -0.3;
/** Metres of water ahead that have to be free, and beside the ship. It needs 28 m to stop, or less when it has to. */
const AHEAD = 36;
const BESIDE = 1.5;
/** Seconds it waits for somebody in its way before it goes back, and after which it sounds its horn, again and again. */
const PATIENCE = 75;
const HORN = 4;
const BLAST = 26;
/** Seconds after which it asks boats to get out of its way, and seconds before it leaves a berth from which on it looks. */
const ASK = 2;
const SOON = 8;
/** Seconds between two looks for new routes and at the berths, and metres after which the routes are asked for again. */
const LOOK = 0.5;
const STRIDE = 150;
/** A ship comes and goes out of the picture, and that reaches far to the north: so many times the range. */
const LAUNCH = 2.6;
const DISMISS = 2.8;
/** Circles that cover a ship, so many metres apart, for the boats that have to keep clear. */
const APART = 12;
const ROUND = 9;
/** Metres in front of a berth that stay free for its ship: a boat that is caught in a slip cannot get out of its way. */
const FREE = SHIP.d + AHEAD;

export interface FerryEnv {
  x: number;
  z: number;
  r: number;
  time: number;
  range: number;
}

/** A circle on the water that boats keep out of. */
export interface Buoyed {
  x: number;
  z: number;
  r: number;
  /** Boats that were asked to leave may cross it on their way out. */
  soft: boolean;
  /** Water in front of a berth, whether a ship is coming or not. Only those bound to a fairway cross it. */
  kept: boolean;
}

export class Ship {
  readonly crossing: Crossing;
  /** Null while it is too far away to be seen. */
  obj: Obj | null = null;
  /** The ramps at its stern and at its bow. */
  readonly flaps: [Obj | null, Obj | null] = [null, null];
  /** Copied from the timetable. */
  yaw = 0;
  v = 0;
  berth: number | null = null;
  ramp = 0;
  left = 0;
  /** The end that sails ahead: 1 or -1. */
  way = 1;
  waited = 0;
  /** Seconds until it sounds its horn, as long as somebody is in its way. */
  horn = HORN;
  /** Metres of free water in front of it, up to the first one in its way. */
  gap = Infinity;
  /** Has it come over the water, with everybody still aboard? */
  full = false;
  /** The hole has it. */
  lost = false;

  constructor(readonly route: Route) {
    this.crossing = { id: route.id, from: route.from.id, to: route.to.id, pts: route.pts };
  }
}

export class CarFerries {
  /** One for each route around the hole. */
  readonly ships: Ship[] = [];
  readonly timetable: Ferries;
  /** Who is on the way to a ship. */
  readonly boarding: Boarding;
  /** How often one has cast off, and which was the last. */
  sailings = 0;
  sailed: Ship | null = null;
  /** The same for its horn, when somebody does not get out of its way. */
  blasts = 0;
  blew: Ship | null = null;
  private readonly circles: Buoyed[] = [];
  private readonly berths = new Map<number, Berth>();
  private look = 0;
  private atX = Infinity;
  private atZ = Infinity;

  constructor(
    private readonly world: World,
    private readonly boats: Boats,
    private readonly people: People,
    traffic: Traffic,
  ) {
    this.timetable = new Ferries(world.seed);
    this.boarding = new Boarding(world, people, traffic);
  }

  private readonly shut = (berth: number): boolean => this.timetable.closed(berth);

  /** `first` before the run begins: then a ship may lie there already. */
  update(dt: number, env: FerryEnv, first = false): void {
    if (Math.hypot(env.x - this.atX, env.z - this.atZ) > STRIDE) this.chart(env);
    this.look -= dt;
    if (this.look <= 0) {
      this.look = LOOK;
      for (const b of this.berths.values()) if (this.gone(b)) this.timetable.loseBerth(b.id);
    }
    const { wide } = this.boats;
    wide.length = 0;
    for (const b of this.boats.list) {
      b.asked = b.leave;
      b.leave = NaN;
    }
    for (const b of this.berths.values()) if (!b.sea && !this.shut(b.id) && Math.hypot(b.x - env.x, b.z - env.z) < env.range * DISMISS + FREE) this.keep(b, wide);
    for (const s of this.ships) {
      const held = s.obj !== null && (this.blocked(s, env, dt) || this.boarding.waits(s));
      if (s.waited > PATIENCE && this.timetable.turn(s.crossing)) {
        // Back again. Now the other end sails ahead, and the way there may be free.
        s.way = -s.way;
        s.waited = 0;
        s.horn = HORN;
      }
      const c = this.timetable.call(s.crossing, env.time, dt, held, s.gap);
      if (!c) continue;
      if (s.obj && s.berth !== null && c.berth === null) {
        this.sailings++;
        this.sailed = s;
      }
      this.follow(s, c);
      const far = Math.hypot(c.x - env.x, c.z - env.z);
      if (!s.obj) {
        if (far > env.range * LAUNCH + HALF || far < env.r + HALF || (!first && !this.world.hidden(c.x, c.z, HALF + 2, SHIP.h))) continue;
        this.launch(s, c);
      } else if (far > env.range * DISMISS + HALF + 10 && this.world.hidden(c.x, c.z, HALF + 2, SHIP.h)) {
        this.dismiss(s);
        continue;
      }
      this.place(s, c);
      this.clear(s, wide);
    }
    this.boarding.update(dt, this.ships, this.shut, env);
  }

  /** The hole has it. Its route is closed for good, and the ramps fall into the water. */
  lose(s: Ship): void {
    this.timetable.loseShip(s.route.id);
    s.lost = true;
    s.obj = null;
    s.flaps.forEach((f, k) => {
      if (f) this.world.abandon(f);
      s.flaps[k] = null;
    });
  }

  private follow(s: Ship, c: Readonly<Call>): void {
    s.yaw = c.yaw;
    s.v = c.v;
    s.berth = c.berth;
    s.ramp = c.ramp;
    s.left = c.left;
    if (c.v !== 0) s.way = Math.sign(c.v);
    else if (c.berth !== null) s.way = c.berth === s.route.from.id ? 1 : -1;
  }

  /** Which routes pass here? A ship that is still in the picture stays. */
  private chart(env: FerryEnv): void {
    this.atX = env.x;
    this.atZ = env.z;
    const { macro } = this.world.plan;
    const routes = macro.routes(env.x, env.z);
    for (let k = this.ships.length - 1; k >= 0; k--) if (!this.ships[k]!.obj && !routes.some((r) => r.id === this.ships[k]!.route.id)) this.ships.splice(k, 1);
    for (const r of routes) if (!this.ships.some((s) => s.route.id === r.id)) this.ships.push(new Ship(r));
    this.berths.clear();
    for (const s of this.ships) for (const b of [s.route.from, s.route.to]) this.berths.set(b.id, b);
  }

  /** A berth is its link span: without it nobody comes aboard. Far away it is still there. */
  private gone(b: Berth): boolean {
    const x = b.x - b.dx * 5.3;
    const z = b.z - b.dz * 5.3;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const c = this.world.chunkAt(x + i * 4, z + j * 4);
        if (!c) continue;
        for (let k = 0; k < c.data.items.length; k++) {
          const o = c.data.items[k]!;
          if (o.arch === ARCH.linkspan && Math.abs(o.x - x) < 3 && Math.abs(o.z - z) < 3) return c.objs[k] === null;
        }
      }
    }
    return false;
  }

  /**
   * Is somebody in front of it? It does not sail over them, but sounds its horn and asks boats to leave. At sea it gives
   * up the trip in the end, at a berth it stays until the way is free.
   */
  private blocked(s: Ship, env: FerryEnv, dt: number): boolean {
    s.gap = Infinity;
    if (s.berth !== null && s.left >= SOON) {
      s.waited = 0;
      s.horn = HORN;
      return false;
    }
    // The hole does not listen to a horn.
    const hole = this.ahead(s, env.x, env.z, env.r + 2);
    let busy = false;
    for (const b of this.boats.list) {
      if (!b.active || (b.leap < 0 && (b.kind.habit === 'leap' || b.kind.habit === 'dive'))) continue;
      // Its hull counts, not the circle around it: a long ship may lie right beside the way.
      if (this.athwart(s, b.obj)) {
        busy = true;
        if (s.waited > ASK) b.leave = s.yaw;
      }
      // Whoever was asked goes on until all of its circle is out of the way, or it would turn back into it at once.
      if (!Number.isNaN(b.asked) && this.near(s, b.obj, b.r + ROUND + 3)) b.leave = s.yaw;
    }
    for (const w of this.people.list) if (w.active && w.mode === 'swim' && this.ahead(s, w.obj.x, w.obj.z, 1)) busy = true;
    // What is left of another ship, until it is deep enough down.
    for (const o of this.world.strays) if (o.stands && o.arch.cat === 'vehicles' && shoals(o) && this.athwart(s, o)) busy = true;
    // Where two ways cross the older route goes first, unless the other ship already lies there.
    for (const o of this.ships) if (o !== s && o.obj && (o.route.id < s.route.id ? this.ahead(s, o.obj.x, o.obj.z, HALF) : this.athwart(s, o.obj))) busy = true;
    s.waited = (busy || hole) && s.v === 0 ? s.waited + dt : 0;
    if (!busy) s.horn = HORN;
    else if ((s.horn -= dt) <= 0) {
      s.horn = BLAST;
      this.blasts++;
      this.blew = s;
    }
    return busy || hole;
  }

  /** Is something in its way that reaches `r` metres along it, and `wide` metres across? */
  private ahead(s: Ship, x: number, z: number, r: number, wide = r): boolean {
    const o = s.obj!;
    const sin = Math.sin(s.yaw) * s.way;
    const cos = Math.cos(s.yaw) * s.way;
    const dx = x - o.x;
    const dz = z - o.z;
    const on = dx * sin + dz * cos;
    if (on <= 0 || on >= HALF + AHEAD + r || Math.abs(dx * cos - dz * sin) >= SHIP.w / 2 + BESIDE + wide) return false;
    s.gap = Math.min(s.gap, on - HALF - r);
    return true;
  }

  /** The same for a hull as it lies there: a long ship may be right beside the way. */
  private athwart(s: Ship, o: Obj): boolean {
    const off = Math.atan2(2 * (o.qx * o.qz + o.qw * o.qy), 1 - 2 * (o.qx * o.qx + o.qy * o.qy)) - s.yaw;
    const w = (o.arch.w * o.sx) / 2;
    const d = (o.arch.d * o.sz) / 2;
    const c = Math.abs(Math.cos(off));
    const e = Math.abs(Math.sin(off));
    return this.ahead(s, o.x, o.z, d * c + w * e, d * e + w * c);
  }

  /** Is something so close to the way in front of it, whether it reaches into it or not? */
  private near(s: Ship, { x, z }: Obj, r: number): boolean {
    const dx = x - s.obj!.x;
    const dz = z - s.obj!.z;
    const on = (dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw)) * s.way;
    return on > 0 && on < HALF + AHEAD + r && Math.abs(dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)) < r;
  }

  private launch(s: Ship, c: Readonly<Call>): void {
    const { world } = this;
    s.obj = world.spawn(SHIP, c.x, c.z, c.yaw, 1, 1, 1, TINT, State.Driven);
    s.obj.lean = 0;
    for (const k of [0, 1] as const) {
      const f = (s.flaps[k] = world.spawn(FLAP, c.x, c.z, c.yaw, 1, 1, 1, 0xffffff, State.Driven));
      f.lean = 0;
    }
  }

  private dismiss(s: Ship): void {
    for (const o of [s.obj, ...s.flaps]) if (o) this.world.destroy(o);
    s.obj = s.flaps[0] = s.flaps[1] = null;
  }

  private place(s: Ship, c: Readonly<Call>): void {
    const o = s.obj!;
    const { world } = this;
    o.x = c.x;
    o.z = c.z;
    o.setYaw(c.yaw);
    o.riders = c.cars + c.walkers;
    world.stage.moved(o);
    const sin = Math.sin(c.yaw);
    const cos = Math.cos(c.yaw);
    for (const k of [0, 1] as const) {
      const f = s.flaps[k];
      if (!f) continue;
      const end = k ? 1 : -1;
      const b = k ? s.route.to : s.route.from;
      const down = c.berth === b.id && !b.sea ? c.ramp : 0;
      const a = UP + (DOWN - UP) * down * down * (3 - 2 * down);
      const out = (HINGE + (Math.cos(a) * FLAP.d) / 2) * end;
      f.x = c.x + sin * out;
      f.z = c.z + cos * out;
      f.y = SILL + (Math.sin(a) * FLAP.d) / 2 - world.land.surface(f.x, f.z);
      tilt(f, k ? c.yaw : c.yaw + Math.PI, a);
      world.stage.moved(f);
    }
  }

  private circle(wide: Buoyed[], x: number, z: number, soft: boolean, kept: boolean): void {
    const c = (this.circles[wide.length] ??= { x: 0, z: 0, r: ROUND, soft: false, kept: false });
    wide.push(Object.assign(c, { x, z, soft, kept }));
  }

  /** Nobody else goes where the ship of this berth will lie. Whoever is there all the same may leave. */
  private keep(b: Berth, wide: Buoyed[]): void {
    for (let u = ROUND; u < FREE; u += APART) this.circle(wide, b.x + b.dx * u, b.z + b.dz * u, true, true);
  }

  /** Tells the boats where it is and where it is going, and pushes aside what floats there. */
  private clear(s: Ship, wide: Buoyed[]): void {
    const o = s.obj!;
    const sin = Math.sin(s.yaw) * s.way;
    const cos = Math.cos(s.yaw) * s.way;
    const to = HALF + (s.v !== 0 || s.left < SOON ? AHEAD : 0);
    for (let a = -HALF + ROUND / 2; a < to; a += APART) this.circle(wide, o.x + sin * a, o.z + cos * a, a > HALF + ROUND, false);
    if (s.v === 0) return;
    // Whoever swims right in front of it is carried aside by the wave at its bow.
    for (const { active, mode, obj: q } of this.people.list) {
      if (!active || mode !== 'swim') continue;
      const dx = q.x - o.x;
      const dz = q.z - o.z;
      const on = dx * sin + dz * cos;
      const beside = dx * cos - dz * sin;
      const room = SHIP.w / 2 + 0.6 - Math.abs(beside);
      if (room <= 0 || on < -HALF || on > HALF + 5) continue;
      const by = Math.min(room, 0.12) * (beside < 0 ? -1 : 1);
      if (!this.world.open(q.x + cos * by, q.z - sin * by)) continue;
      q.x += cos * by;
      q.z -= sin * by;
      this.world.stage.moved(q);
    }
    for (const q of this.world.strays) {
      if (q.y < -2 || q.stands || q.state !== State.Still || q.arch.cat === 'people' || FLAT.has(q.arch.key)) continue;
      const dx = q.x - o.x;
      const dz = q.z - o.z;
      const on = dx * sin + dz * cos;
      const beside = dx * cos - dz * sin;
      const room = SHIP.w / 2 + q.reach - Math.abs(beside);
      if (room <= 0 || on < -HALF || on > HALF + 6 + q.reach || this.world.land.ground(q.x, q.z) > WATER) continue;
      const by = clamp(room, 0, 0.08) * (beside < 0 ? -1 : 1);
      q.x += cos * by;
      q.z -= sin * by;
      this.world.stage.moved(q);
    }
  }
}
