/**
 * Everything that moves on the water: boats and ships, and now and then a dolphin or a whale.
 *
 * Nothing in here plans a route in advance. A boat has a course, looks along it, and takes the heading
 * close to it that is free. What makes this safe is one rule: around every boat there is a circle as
 * wide as the boat is long, and no two circles ever overlap, nor does one touch land, a bridge or
 * something that is moored. So a boat can always turn on the spot, wherever it is, and there is no
 * corner that it cannot get out of.
 *
 * Bridges leave no room for anybody below them. To a boat they are the end of the river.
 *
 * Long ships only go along the fairways that the plan keeps free, one ship to a lane.
 */
import { clamp, damp } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH, BIRDS, FLAT, type ArchKey } from './archetypes';
import { OFFING, wetAt, type Wet } from './plan/afloat';
import { CROSSING, type Mooring } from './plan/port';
import { CH, WATER } from './terrain';
import { State, type Chunk, type Obj, type World } from './world';

/**
 * steady keeps its course, tack goes from side to side against the wind, fish stops for the nets,
 * row drifts about and rests, leap and dive are animals. hunt goes where it is sent, see tender.ts.
 * call goes to and fro between the open sea and its berth in a port.
 */
type Habit = 'call' | 'steady' | 'tack' | 'fish' | 'row' | 'leap' | 'dive' | 'hunt';

interface Kind {
  readonly key: ArchKey;
  readonly habit: Habit;
  /** Metres per second, and radians per second. */
  readonly pace: number;
  readonly turn: number;
  /** Water it needs under its middle, in metres. */
  readonly depth: number;
  readonly riders: readonly [number, number];
  readonly tints: readonly number[];
  /** Keeps to the fairways. */
  readonly lane?: true;
}

const PAINT = [0xf2efe6, 0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a] as const;
const CLOTH = [0xffffff, 0xf4d35e, 0xe4574c, 0xf2efe6, 0x7fb6c9] as const;

type Name = 'rowboat' | 'pedalo' | 'sailboat' | 'boat' | 'tug' | 'trawler' | 'barge' | 'ferry' | 'freighter' | 'dolphin' | 'whale' | 'tender' | 'shuttle';

const KINDS: Readonly<Record<Name, Kind>> = {
  rowboat: { key: 'rowboat', habit: 'row', pace: 1.5, turn: 0.7, depth: 0.7, riders: [1, 1], tints: PAINT },
  pedalo: { key: 'pedalo', habit: 'row', pace: 1.2, turn: 0.8, depth: 0.7, riders: [2, 2], tints: CLOTH },
  sailboat: { key: 'sailboat', habit: 'tack', pace: 3, turn: 0.5, depth: 1.6, riders: [1, 4], tints: CLOTH },
  boat: { key: 'boat', habit: 'steady', pace: 4.6, turn: 0.8, depth: 1, riders: [1, 3], tints: PAINT },
  tug: { key: 'tug', habit: 'steady', pace: 3.4, turn: 0.5, depth: 2, riders: [2, 4], tints: [0xd9574a, 0x2f7fa8, 0x4aa38a] },
  trawler: { key: 'trawler', habit: 'fish', pace: 2.9, turn: 0.4, depth: 2, riders: [2, 5], tints: PAINT },
  barge: { key: 'barge', habit: 'steady', pace: 2.2, turn: 0.28, depth: 1.8, riders: [1, 3], tints: [0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a] },
  ferry: { key: 'ferry', habit: 'steady', pace: 4, turn: 0.22, depth: 4.5, riders: [14, 46], tints: [0x2f7fa8, 0xf2efe6, 0xd9574a], lane: true },
  freighter: { key: 'freighter', habit: 'steady', pace: 3.4, turn: 0.18, depth: 5, riders: [5, 11], tints: [0xd9574a, 0x2f7fa8, 0x4aa38a, 0xe07f3a], lane: true },
  dolphin: { key: 'dolphin', habit: 'leap', pace: 5, turn: 0.7, depth: 6.5, riders: [0, 0], tints: [0xffffff] },
  whale: { key: 'whale', habit: 'dive', pace: 2, turn: 0.16, depth: 7.4, riders: [0, 0], tints: [0xffffff] },
  shuttle: { key: 'ferry', habit: 'call', pace: 5, turn: 0.26, depth: 2, riders: [14, 46], tints: [0x2f7fa8] },
  tender: { key: 'tender', habit: 'hunt', pace: 6.5, turn: 0.9, depth: 1.3, riders: [3, 3], tints: [0xf2a03a] },
};

type Mix = readonly (readonly [Name, number])[];

const HARBOUR: Mix = [['tug', 3], ['freighter', 3], ['trawler', 3], ['boat', 2], ['ferry', 2.4], ['sailboat', 1.4]];
const COAST: Mix = [['sailboat', 4], ['trawler', 3], ['boat', 2.6], ['ferry', 2], ['rowboat', 1.6], ['freighter', 0.8], ['tug', 0.5]];
const OPEN: Mix = [['trawler', 3], ['sailboat', 2.6], ['freighter', 2], ['ferry', 1.2], ['dolphin', 0.9], ['whale', 0.12]];
const LAKE: Mix = [['rowboat', 4], ['pedalo', 4], ['sailboat', 2.6], ['boat', 1]];
const RIVER: Mix = [['barge', 4], ['boat', 3], ['rowboat', 2.4], ['tug', 0.6]];
/** Metres from the middle of a port where its ships are met. */
const PORT = 520;

/** Square metres of water for one boat, at full density. */
const ROOM = 4200;
/** Seconds between two looks ahead. */
const LOOK = 0.3;
/** Seconds without a way on, after which a boat turns round. */
const PATIENCE = 5;
/** Headings that are considered, away from the course. */
const FAN = [0, 0.28, -0.28, 0.6, -0.6, 1, -1, 1.5, -1.5] as const;
/** Open water of this depth is far from every shore. */
const DEEP = 7.75;
/** Metres of clear water kept between two circles, and around everything. */
const APART = 1;
/** Metres that two boats can never come closer between two looks. */
const CLOSE = 7;
/** Seconds a ferry stays at its berth, and until the next one comes in. */
const ASHORE = 26;
const BETWEEN = 24;
/** Seconds in front of an obstacle before it goes back. */
const GIVE_UP = 40;
/** Metres from its berth where it turns, inside the breakwater, and where it may be out of sight. */
const ABOUT = 46;
const AWAY = 100;
/** Half of the width that has to be free in front of it. */
const BEAM = 4;

/** How deep an animal swims when nobody can see it. */
const UNDER: Partial<Record<Name, number>> = { dolphin: -1.7, whale: -4.2 };

export class Boat {
  obj!: Obj;
  active = false;
  kind: Kind = KINDS.boat;
  /** Radius of the circle that belongs to it. */
  r = 3;
  yaw = 0;
  /** Where it would like to go, and where it goes for now. */
  course = 0;
  want = 0;
  v = 0;
  spin = 0;
  /** Free water ahead when it last looked, in metres. */
  run = 0;
  look = 0;
  /** Metres to the closest circle at that time, the hole left aside. */
  room = 0;
  /** No land and no bridge within reach until the next look. */
  open = false;
  /** Until it changes its mind, and how long it still rests. */
  timer = 0;
  rest = 0;
  /** Which side it goes to next: 1 or -1. */
  side = 1;
  /** Seconds without getting anywhere. */
  idle = 0;
  /** Gets away from the hole. */
  haste = 1;
  /** A fairway: its axis, its number, and the direction along it. */
  axis = 0;
  lane = 0;
  dir = 1;
  /** Sent after the hole, and how far from it this one stops. */
  hunting = false;
  stand = 12;
  /** Where in a jump or a breath an animal is, from 0 to 1, or -1 under water. */
  leap = -1;

  /** Can it be seen, or eaten? Animals mostly swim below. */
  get up(): boolean {
    return this.kind.habit !== 'leap' && this.kind.habit !== 'dive' ? true : this.obj.y > (this.kind.habit === 'dive' ? -2 : -0.7);
  }
}

export interface WaterEnv {
  x: number;
  z: number;
  r: number;
  range: number;
}

export class Boats {
  readonly list: Boat[] = [];
  /** Share of the usual number, for slow devices and at night. */
  density = 1;
  target = 0;
  /** Something big hits the water. */
  onSplash: (x: number, z: number, r: number) => void = () => undefined;
  private recount = 0;
  /** Until new boats are looked for again. */
  private again = 0;
  /** Circles that are in the way of the boat that is looking: x, z and radius. */
  private readonly near = new Float64Array(3 * 256);
  private count = 0;
  /** Things that came loose and lie on the water. */
  private readonly loose: Obj[] = [];
  /** The ferry of the closest port: what it is doing, and how far from its berth it is. */
  ferry: Boat | null = null;
  /** How often it has left its berth. */
  sailings = 0;
  private berth: Mooring | null = null;
  private leg: 'in' | 'stay' | 'astern' | 'about' | 'out' = 'stay';
  private way = 0;
  /** What comes after it has turned. */
  private then: 'in' | 'out' = 'out';
  private wait = 0;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    max = 30,
  ) {
    for (let k = 0; k < max; k++) this.list.push(new Boat());
  }

  get active(): number {
    let n = 0;
    for (const b of this.list) if (b.active) n++;
    return n;
  }

  update(dt: number, env: WaterEnv): void {
    this.recount -= dt;
    if (this.recount <= 0) this.survey(env);
    let alive = 0;
    if (this.target > 0 || this.active > 0) {
      this.loose.length = 0;
      for (const o of this.world.strays) if (o.need > 0.5 && !FLAT.has(o.arch.key) && this.world.land.ground(o.x, o.z) < this.world.land.tide(o.x, o.z)) this.loose.push(o);
    }
    for (const b of this.list) {
      if (!b.active) continue;
      if (b.kind.habit === 'call') {
        this.call(b, dt, env);
        continue;
      }
      this.sail(b, dt, env);
      const o = b.obj;
      const dx = o.x - env.x;
      const dz = o.z - env.z;
      const far = Math.hypot(dx, dz);
      const leaving = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw) > 0;
      const lost = b.idle > PATIENCE * 3;
      // Nobody sees an animal that is stuck in a pit below the surface.
      const sunk = b.idle > PATIENCE && o.y < -1;
      if ((far > (leaving ? env.range * 0.95 + 8 : env.range * 1.2 + 16) || lost || sunk) && (sunk || this.world.hidden(o.x, o.z, b.r, o.arch.h))) {
        this.world.destroy(o);
        b.active = false;
      } else if (b.kind.habit !== 'hunt') alive++;
    }
    this.wait -= dt;
    if (this.wait <= 0 && !this.ferry?.active) this.timetable(env, false);
    this.again -= dt;
    if (this.again > 0) return;
    this.again = 0.08;
    for (let tries = 0; tries < 3 && alive < this.target; tries++) if (this.spawn(env, 0.6)) alive++;
  }

  /** Boats that are out already when a run begins. */
  prefill(env: WaterEnv): void {
    this.survey(env);
    this.timetable(env, true);
    for (let k = 0; k < this.target * 6 && this.active < this.target; k++) this.spawn(env, 0.15);
  }

  /** Is there a port, and does its ferry have to come? At first it may lie at its berth, later it comes in from the sea. */
  private timetable(env: WaterEnv, first: boolean): void {
    this.wait = 1;
    const { world } = this;
    const q = world.plan.macro.quay(env.x, env.z);
    if (!q || Math.hypot(q.x - env.x, q.z - env.z) > env.range * 1.2 + 260) return;
    const berth = (this.berth = world.cutter.ports.get(q).berth);
    const b = this.list.find((k) => !k.active);
    if (!b) return;
    const kind = KINDS.shuttle;
    const { w, d, h } = ARCH[kind.key];
    const r = Math.hypot(w, d) / 2;
    const free = (s: number, seen: boolean): boolean => {
      const x = berth.x + berth.dx * s;
      const z = berth.z + berth.dz * s;
      if (!world.chunkAt(x, z) || (!seen && !world.hidden(x, z, r + 1, h)) || WATER - world.land.ground(x, z) < kind.depth) return false;
      if (Math.hypot(x - env.x, z - env.z) < env.r + r + 6) return false;
      this.gather(null, kind, x, z, BEAM, r + 4, env);
      for (let k = 0; k < this.count; k++) if (Math.hypot(this.near[k * 3]! - x, this.near[k * 3 + 1]! - z) < this.near[k * 3 + 2]! + d / 2) return false;
      return true;
    };
    let s = 0;
    // So far away it would leave again at once.
    if (Math.hypot(berth.x - env.x, berth.z - env.z) > env.range * 1.3 + 40) return;
    if (!free(0, first)) for (s = ABOUT + 20; s < CROSSING && !free(s, first); s += 10);
    if (s >= CROSSING) return;
    b.kind = kind;
    b.r = r;
    this.launch(b, berth.x + berth.dx * s, berth.z + berth.dz * s, Math.atan2(-berth.dx, -berth.dz));
    this.ferry = b;
    this.way = s;
    this.leg = s > 0 ? 'in' : 'stay';
    b.v = s > 0 ? kind.pace : 0;
    b.rest = s > 0 ? 0 : this.rng.range(5, ASHORE);
  }

  /** The ferry goes on: in, ashore, astern away from the quay, about, and out. It waits for whoever is in its way. */
  private call(b: Boat, dt: number, env: WaterEnv): void {
    const o = b.obj;
    const { berth, world } = this;
    if (!berth || b !== this.ferry) return;
    const sea = Math.atan2(berth.dx, berth.dz);
    const half = o.arch.d / 2;
    b.look -= dt;
    b.rest = Math.max(0, b.rest - dt);
    const dir = this.leg === 'in' ? -1 : this.leg === 'astern' || this.leg === 'out' ? 1 : 0;
    if (b.look <= 0) {
      b.look += LOOK;
      // Only what is between the two sides of its way counts, and only ahead.
      b.run = 60;
      this.gather(b, b.kind, o.x, o.z, 0, 60, env);
      for (let k = 0; k < this.count; k++) {
        const ax = this.near[k * 3]! - o.x;
        const az = this.near[k * 3 + 1]! - o.z;
        const r = this.near[k * 3 + 2]!;
        const ahead = (ax * berth.dx + az * berth.dz) * dir;
        if (dir !== 0 && ahead > 0 && Math.abs(ax * berth.dz - az * berth.dx) < r + BEAM) b.run = Math.min(b.run, Math.max(0, ahead - r - half));
      }
      // The sea may end, too.
      if (this.leg === 'out') for (let s = 0; s < 40; s += 8) if (WATER - world.land.ground(o.x + berth.dx * (half + s), o.z + berth.dz * (half + s)) < b.kind.depth) b.run = Math.min(b.run, s);
    }
    b.run = Math.max(0, b.run - b.v * dt);
    const left = this.leg === 'in' ? this.way : this.leg === 'astern' ? ABOUT - this.way : 60;
    const top = this.leg === 'astern' ? b.kind.pace * 0.45 : b.kind.pace;
    const pace = dir === 0 ? 0 : Math.min(top, 0.12 + left * 0.16, b.run * 0.3);
    b.v = Math.max(0, b.v + clamp(pace - b.v, -1.4 * dt, 0.6 * dt));
    this.way = Math.max(0, this.way + dir * b.v * dt);
    if (this.leg === 'in' && this.way < 0.05) {
      this.leg = 'stay';
      this.way = b.v = 0;
      b.rest = ASHORE;
    } else if (this.leg === 'stay' && b.rest <= 0) {
      this.leg = 'astern';
      this.sailings++;
    } else if (this.leg === 'astern' && this.way > ABOUT - 0.4) this.face('out');
    else if (this.leg === 'about') {
      const to = this.then === 'out' ? sea : turn(sea + Math.PI);
      const off = turn(to - b.yaw);
      b.spin += (clamp(off * 1.2, -b.kind.turn, b.kind.turn) - b.spin) * damp(1.6, dt);
      b.yaw = turn(b.yaw + b.spin * dt);
      if (Math.abs(off) < 0.01) {
        b.yaw = to;
        b.spin = 0;
        this.leg = this.then;
      }
    }
    // Nobody waits forever for a wreck to go away.
    b.idle = dir !== 0 && b.v < 0.05 && left > 1 ? b.idle + dt : 0;
    if (b.idle > GIVE_UP) {
      b.idle = 0;
      if (this.leg === 'out') this.face('in');
      else if (this.leg === 'astern') this.leg = 'in';
      else if (this.way < ABOUT) this.leg = 'astern';
      else this.face('out');
    }
    o.x = berth.x + berth.dx * this.way;
    o.z = berth.z + berth.dz * this.way;
    o.setYaw(b.yaw);
    world.stage.moved(o);
    // Out of sight it is gone, and after a while the next one comes.
    const far = Math.hypot(o.x - env.x, o.z - env.z);
    if ((this.way > AWAY || far > env.range * 1.3 + 40 || !world.chunkAt(o.x, o.z)) && this.leg !== 'in' && world.hidden(o.x, o.z, b.r, o.arch.h)) this.dismiss(b);
    else if (far > env.range * 1.6 + 80 && world.hidden(o.x, o.z, b.r, o.arch.h)) this.dismiss(b);
  }

  private face(then: 'in' | 'out'): void {
    this.leg = 'about';
    this.then = then;
  }

  private dismiss(b: Boat): void {
    this.world.destroy(b.obj);
    b.active = false;
    this.wait = BETWEEN;
    // Another boat may use this place in the list from now on.
    this.ferry = null;
  }

  release(b: Boat): void {
    if (b === this.ferry) {
      this.wait = BETWEEN * 2;
      this.ferry = null;
    }
    b.active = false;
  }

  /** How much water there is around decides how many boats there are. */
  private survey(env: WaterEnv): void {
    this.recount = 0.7;
    const { land, chunks, plan } = this.world;
    let wet = 0;
    for (const c of chunks.values()) if (land.low(c.cx, c.cz) < land.tide((c.cx + 0.5) * CH, (c.cz + 0.5) * CH) - 1.6) wet += land.high(c.cx, c.cz) < WATER ? 1 : 0.5;
    // Busy near a harbour, lonely far out.
    const busy = wet < 0.3 ? 0 : plan.macro.harbour(env.x, env.z) < PORT ? 1.4 : land.offshore(env.x, env.z) > OFFING ? 0.6 : 1;
    this.target = Math.min(this.list.length, Math.ceil(((wet * CH * CH) / ROOM) * busy * this.density));
  }

  /** Is this circle on water that is deep enough, away from land and bridges? */
  private afloat(x: number, z: number, r: number, depth: number): boolean {
    const { land } = this.world;
    const deep = land.tide(x, z) - land.ground(x, z);
    if (deep < depth) return false;
    // The corner of a quay fits between two of the places looked at below.
    if (land.offshore(x, z) < r) return false;
    if (deep > DEEP && r < 5.5) return true;
    if (land.deck(x, z)) return false;
    const n = r > 6 ? 16 : 8;
    for (let k = 0; k < n; k++) {
      const c = (k * 16) / n;
      const px = x + COS[c]! * (r + 0.4);
      const pz = z + SIN[c]! * (r + 0.4);
      if (land.ground(px, pz) > land.tide(px, pz) - 0.25 ||land.deck(px, pz)) return false;
    }
    return true;
  }

  private add(x: number, z: number, r: number): void {
    if (this.count * 3 + 3 > this.near.length) return;
    this.near[this.count * 3] = x;
    this.near[this.count * 3 + 1] = z;
    this.near[this.count * 3 + 2] = r;
    this.count++;
  }

  /** Collects what is in the way within `reach` of a place. Radii include the one who asks. */
  private gather(b: Boat | null, kind: Kind, x: number, z: number, r: number, reach: number, env: WaterEnv): void {
    this.count = 0;
    this.add(env.x, env.z, env.r * 1.25 + 1.5 + r);
    // Animals pass below everything else.
    const animal = kind.habit === 'leap' || kind.habit === 'dive';
    if (animal && !(b && b.leap >= 0)) return;
    this.crowd(b, x, z, r, reach);
  }

  private crowd(b: Boat | null, x: number, z: number, r: number, reach: number): void {
    for (const o of this.list) {
      if (o === b || !o.active) continue;
      const below = o.leap < 0 && (o.kind.habit === 'leap' || o.kind.habit === 'dive');
      if (!below && Math.hypot(o.obj.x - x, o.obj.z - z) < reach + o.r + r) this.add(o.obj.x, o.obj.z, o.r + r + APART);
    }
    const x0 = Math.floor((x - reach - 9) / CH);
    const x1 = Math.floor((x + reach + 9) / CH);
    const z0 = Math.floor((z - reach - 9) / CH);
    const z1 = Math.floor((z + reach + 9) / CH);
    for (let i = x0; i <= x1; i++) {
      for (let j = z0; j <= z1; j++) {
        const c = this.world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH);
        if (c) this.moored(c, x, z, r, reach);
      }
    }
    for (const o of this.loose) if (Math.hypot(o.x - x, o.z - z) < reach + o.reach + r) this.add(o.x, o.z, o.reach + r + 0.4);
  }

  private moored(c: Chunk, x: number, z: number, r: number, reach: number): void {
    for (const k of c.data.floats) {
      const o = c.objs[k];
      // Birds fly up in time, and lilies do not mind.
      if (!o || o.state !== State.Still || BIRDS.has(o.arch.key) || FLAT.has(o.arch.key)) continue;
      if (Math.abs(o.x - x) < reach + o.reach + r && Math.abs(o.z - z) < reach + o.reach + r) this.add(o.x, o.z, o.reach + r + 0.4);
    }
  }

  /** Metres that are free in a direction, at most `len`. Needs a `gather` that reaches as far. */
  private cast(b: Boat, x: number, z: number, yaw: number, len: number): number {
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const { near } = this;
    let free = len;
    for (let k = 0; k < this.count; k++) {
      const ox = near[k * 3]! - x;
      const oz = near[k * 3 + 1]! - z;
      const r = near[k * 3 + 2]!;
      const t = ox * dx + oz * dz;
      if (t <= 0) continue;
      const side = ox * ox + oz * oz - t * t;
      if (side >= r * r) continue;
      free = Math.min(free, Math.max(0, t - Math.sqrt(r * r - side)));
    }
    const step = clamp(b.r * 0.8, 2, 7);
    for (let s = step; s < free + step; s += step) {
      const px = x + dx * Math.min(s, free);
      const pz = z + dz * Math.min(s, free);
      if (!this.world.chunkAt(px, pz) || !this.afloat(px, pz, b.r, b.kind.depth)) return Math.max(0, s - step);
    }
    return free;
  }

  /** May it take this step? Whoever is too close already may still move away. */
  private step(b: Boat, x: number, z: number): boolean {
    const o = b.obj;
    const { near } = this;
    for (let k = 0; k < this.count; k++) {
      const ax = near[k * 3]!;
      const az = near[k * 3 + 1]!;
      const r = near[k * 3 + 2]!;
      const d = (ax - x) * (ax - x) + (az - z) * (az - z);
      if (d < r * r && d < (ax - o.x) * (ax - o.x) + (az - o.z) * (az - o.z)) return false;
    }
    return this.world.chunkAt(x, z) !== undefined && (b.open ? this.world.land.tide(x, z) - this.world.land.ground(x, z) >= b.kind.depth : this.afloat(x, z, b.r, b.kind.depth));
  }

  /** The heading with the longest way ahead, out of all of them. */
  private widest(b: Boat, x: number, z: number, len: number, luck: number): number {
    let best = b.yaw;
    let score = -1;
    const first = this.rng.range(0, 6.283);
    for (let k = 0; k < 12; k++) {
      const a = first + (k * 6.283) / 12;
      const v = this.cast(b, x, z, a, len) + this.rng.next() * luck;
      if (v <= score) continue;
      score = v;
      best = a;
    }
    return best;
  }

  /** The Department sends a boat of its own, from somewhere out of sight. */
  send(env: WaterEnv, scale: number): Boat | null {
    return this.spawn(env, 0.7, 'tender', scale);
  }

  private spawn(env: WaterEnv, from: number, name?: Name, scale = 1): Boat | null {
    const { rng, world } = this;
    const { land, cutter, plan } = world;
    const b = this.list.find((k) => !k.active);
    if (!b) return null;
    const a = rng.range(0, 6.283);
    const d = env.range * rng.range(from, 1.12);
    let x = env.x + Math.cos(a) * d;
    let z = env.z + Math.sin(a) * d;
    if (land.ground(x, z) > land.tide(x, z) - 0.7 ||world.frozen(x, z)) return null;
    const wet = wetAt(plan, land, x, z);
    if (!wet) return null;
    const kind = KINDS[name ?? this.choose(wet, x, z)];
    b.kind = kind;
    const arch = ARCH[kind.key];
    b.r = (Math.hypot(arch.w, arch.d) / 2) * scale;
    b.axis = b.lane = 0;
    if (kind.lane) {
      const ways = cutter.fairways;
      b.axis = rng.int(2);
      const [lane, s] = ways.closest(b.axis, x, z);
      b.lane = lane;
      // One ship to a lane, so that nobody ever has to pass.
      for (const o of this.list) if (o.active && o.kind.lane && o.axis === b.axis && o.lane === lane) return null;
      [x, z] = ways.at(b.axis, lane, s);
      if (Math.hypot(x - env.x, z - env.z) > env.range * 1.2 + 14) return null;
    }
    if (!world.chunkAt(x, z) || (from > 0.5 && !world.hidden(x, z, b.r + 1, arch.h * scale)) || !this.afloat(x, z, b.r, kind.depth)) return null;
    this.gather(null, kind, x, z, b.r, 60, env);
    for (let k = 0; k < this.count; k++) if (Math.hypot(this.near[k * 3]! - x, this.near[k * 3 + 1]! - z) < this.near[k * 3 + 2]! + CLOSE) return null;
    // Out there somewhere is the hole. Most set out so that they are seen, along the longest way there is.
    const home = Math.atan2(env.x - x, env.z - z) + rng.range(-0.7, 0.7);
    b.yaw = home;
    if (kind.lane) {
      b.dir = 1;
      b.yaw = this.along(b, x, z);
      if (Math.cos(b.yaw - home) < 0) {
        b.dir = -1;
        b.yaw = this.along(b, x, z);
      }
    } else if (this.cast(b, x, z, home, 45) < 30) b.yaw = this.widest(b, x, z, 55, 6);
    const run = this.cast(b, x, z, b.yaw, 50);
    if (run < 14 + b.r) return null;
    this.launch(b, x, z, b.yaw, scale);
    return b;
  }

  /** Puts a boat on the water. The kind, the circle and the lane are set. */
  private launch(b: Boat, x: number, z: number, yaw: number, scale = 1): void {
    const { rng } = this;
    const { kind } = b;
    b.active = true;
    b.yaw = b.course = b.want = yaw;
    b.v = kind.pace;
    b.spin = b.rest = b.idle = b.room = 0;
    b.run = 40;
    b.look = rng.range(0, LOOK);
    b.timer = rng.range(3, 20);
    b.side = rng.chance(0.5) ? 1 : -1;
    b.haste = 1;
    b.open = false;
    b.hunting = kind.habit === 'hunt';
    b.leap = -1;
    b.obj = this.world.spawn(ARCH[kind.key], x, z, yaw, scale, scale, scale, rng.pick(kind.tints), State.Driven);
    b.obj.riders = kind.riders[0] + rng.int(kind.riders[1] - kind.riders[0] + 1);
    b.obj.y = UNDER[kind.key as Name] ?? 0;
    this.world.stage.moved(b.obj);
  }

  /** Puts a boat somewhere without asking whether anybody looks. For tests and pictures. */
  put(name: Name, x: number, z: number, yaw: number): Boat | null {
    const b = this.list.find((k) => !k.active);
    if (!b) return null;
    b.kind = KINDS[name];
    b.r = Math.hypot(ARCH[b.kind.key].w, ARCH[b.kind.key].d) / 2;
    if (b.kind.lane) {
      const ways = this.world.cutter.fairways;
      b.axis = ways.closest(0, x, z)[2] < ways.closest(1, x, z)[2] ? 0 : 1;
      b.lane = ways.closest(b.axis, x, z)[0];
      b.dir = 1;
      if (Math.cos(this.along(b, x, z) - yaw) < 0) b.dir = -1;
    }
    this.launch(b, x, z, yaw);
    return b;
  }

  private choose(wet: Wet, x: number, z: number): Name {
    const { land, plan } = this.world;
    const mix = wet === 'lake' ? LAKE : wet === 'river' ? RIVER : plan.macro.harbour(x, z) < PORT ? HARBOUR : land.offshore(x, z) > OFFING ? OPEN : COAST;
    let total = 0;
    for (const m of mix) total += m[1];
    let roll = this.rng.next() * total;
    for (const m of mix) {
      roll -= m[1];
      if (roll <= 0) return m[0];
    }
    return mix[0]![0];
  }

  /** The way along its fairway: towards a place on it some way ahead. */
  private along(b: Boat, x: number, z: number): number {
    const ways = this.world.cutter.fairways;
    const s = ways.closest(b.axis, x, z)[1];
    const [ax, az] = ways.at(b.axis, b.lane, s + b.dir * 30);
    return Math.atan2(ax - x, az - z);
  }

  private sail(b: Boat, dt: number, env: WaterEnv): void {
    const { kind } = b;
    const o = b.obj;
    b.look -= dt;
    if (b.look <= 0) {
      b.look += LOOK;
      this.think(b, env);
    }
    b.timer -= dt;
    b.rest = Math.max(0, b.rest - dt);
    const off = turn(b.want - b.yaw);
    b.spin += (clamp(off * 1.4, -kind.turn, kind.turn) * (b.haste > 1 ? 1.4 : 1) - b.spin) * damp(2.4, dt);
    b.yaw = turn(b.yaw + b.spin * dt);
    // Slower in a bend and in front of something. With nowhere to go it turns where it is.
    b.run = Math.max(0, b.run - b.v * dt);
    const pace = b.rest > 0 ? 0 : kind.pace * b.haste * clamp(1.25 - Math.abs(off) * 0.9, 0.08, 1) * clamp((b.run - 0.5) / (b.r * 0.8 + b.v * 1.6), 0, 1);
    b.v += clamp(pace - b.v, (b.hunting ? -4 : -1.6) * dt, (b.hunting ? 2 : 0.9) * dt);
    b.v = Math.max(0, b.v);
    if (b.v > 0) {
      if (b.room > CLOSE) {
        this.count = 0;
        this.add(env.x, env.z, env.r * 1.25 + 1.5 + b.r);
      } else this.gather(b, kind, o.x, o.z, b.r, b.v * dt + 1, env);
      const x = o.x + Math.sin(b.yaw) * b.v * dt;
      const z = o.z + Math.cos(b.yaw) * b.v * dt;
      if (this.step(b, x, z)) {
        o.x = x;
        o.z = z;
      } else {
        b.v = 0;
        b.run = 0;
      }
    }
    // Turning on the spot is not waiting, but it may not go on forever either.
    b.idle = b.v < 0.12 && b.rest <= 0 ? b.idle + dt * (Math.abs(off) < 0.6 ? 1 : 0.15) : 0;
    if (b.leap >= 0) this.surface(b, dt);
    else o.setYaw(b.yaw);
    this.world.stage.moved(o);
  }

  /** Looks around and picks a heading. */
  private think(b: Boat, env: WaterEnv): void {
    const { rng } = this;
    const { kind } = b;
    const o = b.obj;
    if (this.world.frozen(o.x, o.z)) {
      // Stuck in the ice until spring.
      b.rest = LOOK * 2;
      b.want = b.yaw;
      // Until it has stopped, every metre is checked.
      b.room = 0;
      b.open = false;
      b.haste = 1;
      return;
    }
    const len = b.r * 2.2 + 12 + kind.pace * 4;
    this.gather(b, kind, o.x, o.z, b.r, len, env);
    b.room = Infinity;
    for (let k = 1; k < this.count; k++) b.room = Math.min(b.room, Math.hypot(this.near[k * 3]! - o.x, this.near[k * 3 + 1]! - o.z) - this.near[k * 3 + 2]!);
    b.open = this.afloat(o.x, o.z, b.r + 4, kind.depth);
    this.habits(b, env, len);
    // From the hole they get away. Whoever is asked later has seen nothing.
    const dx = o.x - env.x;
    const dz = o.z - env.z;
    const gap = Math.hypot(dx, dz) - env.r - b.r;
    const scared = !b.hunting && gap < 5 + env.r * 1.3;
    b.haste = scared ? 1.7 : 1;
    if (scared) {
      b.rest = 0;
      const out = Math.atan2(dx, dz);
      if (!kind.lane) b.course = out + clamp(turn(b.yaw - out), -0.7, 0.7);
      else if (Math.cos(this.along(b, o.x, o.z) - out) < -0.2 && b.timer <= 0) this.back(b);
    }
    if (kind.lane) b.course = this.along(b, o.x, o.z);
    if (b.hunting) this.hunt(b, dx, dz);
    let best = b.course;
    let score = -Infinity;
    let run = 0;
    for (const f of FAN) {
      if (kind.lane && Math.abs(f) > 0.3) break;
      const a = b.course + f;
      const free = this.cast(b, o.x, o.z, a, len);
      // Better a little to the right, and not back and forth between two ways.
      const v = free / len - 0.3 * Math.abs(f) + (f < 0 ? 0.03 : 0) - 0.06 * Math.abs(turn(a - b.want));
      if (v <= score) continue;
      score = v;
      best = a;
      run = free;
    }
    if (run < 2.5 && !kind.lane) {
      // No way on. Round it goes, with some luck in the choice so that nobody waits for the same gap.
      best = this.widest(b, o.x, o.z, len * 1.5, b.idle > PATIENCE ? len : len * 0.25);
      b.course = best;
      b.timer = rng.range(8, 20);
    } else if (kind.lane && b.idle > PATIENCE / 2 && b.timer <= 0) this.back(b);
    else if (!kind.lane && Math.abs(turn(best - b.course)) > 0.5) b.course = best;
    b.want = turn(best);
    // What counts is the way it is really pointing to, unless it is still turning.
    b.run = this.cast(b, o.x, o.z, b.yaw, len);
  }

  /** Towards the hole, and around it once it is close enough. */
  private hunt(b: Boat, dx: number, dz: number): void {
    const d = Math.hypot(dx, dz);
    const to = Math.atan2(-dx, -dz);
    b.course = d > b.stand * 1.15 ? to : d < b.stand * 0.75 ? to + Math.PI : to + (b.side * Math.PI) / 2;
    b.haste = d > b.stand * 2 ? 1.5 : d > b.stand * 1.15 ? 1.1 : 0.45;
  }

  /** The captain of a long ship has decided to go back. */
  private back(b: Boat): void {
    b.dir = -b.dir;
    // Time enough to come about.
    b.timer = Math.PI / b.kind.turn + 6;
  }

  /** What the crew does when nothing is in the way. */
  private habits(b: Boat, env: WaterEnv, len: number): void {
    const { rng } = this;
    const { habit } = b.kind;
    if (habit === 'leap' || habit === 'dive') {
      if (b.leap < 0 && b.timer <= 0) this.emerge(b, env, len);
      return;
    }
    if (b.timer > 0 || b.kind.lane || b.hunting) return;
    switch (habit) {
      case 'tack':
        b.course += b.side * 1.25;
        b.side = -b.side;
        b.timer = rng.range(9, 17);
        break;
      case 'fish':
        b.rest = rng.range(5, 12);
        b.timer = b.rest + rng.range(14, 30);
        b.course += rng.range(-0.8, 0.8);
        break;
      case 'row':
        if (rng.chance(0.5)) b.rest = rng.range(2, 7);
        b.timer = b.rest + rng.range(7, 16);
        b.course += rng.range(-1, 1);
        break;
      default:
        b.course += rng.range(-0.3, 0.3);
        b.timer = rng.range(12, 26);
    }
  }

  /** An animal comes up, if there is nothing above it on the whole way. */
  private emerge(b: Boat, env: WaterEnv, len: number): void {
    const o = b.obj;
    this.crowd(b, o.x, o.z, b.r, len);
    b.timer = 1;
    let clear = true;
    for (let k = 1; k < this.count; k++) if (Math.hypot(this.near[k * 3]! - o.x, this.near[k * 3 + 1]! - o.z) < this.near[k * 3 + 2]! + CLOSE) clear = false;
    clear &&= this.cast(b, o.x, o.z, b.yaw, len) > b.kind.pace * 3;
    if (clear) b.leap = b.room = 0;
    this.gather(b, b.kind, o.x, o.z, b.r, len, env);
  }

  private surface(b: Boat, dt: number): void {
    const o = b.obj;
    const { leap } = b;
    const whale = b.kind.habit === 'dive';
    b.leap += dt / (whale ? 10 : 1.5);
    const low = UNDER[b.kind.key as Name]!;
    if (b.leap >= 1) {
      b.leap = -1;
      b.timer = whale ? this.rng.range(9, 22) : this.rng.range(1.5, 6);
      o.y = low;
      o.setYaw(b.yaw);
      return;
    }
    // One arch for a dolphin; a whale stays up for a while.
    const p = b.leap;
    const arch = 4 * p * (1 - p);
    o.y = whale ? low + (-1.3 - low) * Math.min(1, arch * 1.7) : low + 3.6 * arch;
    const tip = (whale ? -0.16 : -0.95) * (1 - 2 * p);
    const s = Math.sin(b.yaw / 2);
    const c = Math.cos(b.yaw / 2);
    const u = Math.sin(tip / 2);
    const v = Math.cos(tip / 2);
    o.qx = c * u;
    o.qy = s * v;
    o.qz = -s * u;
    o.qw = c * v;
    const crossed = (at: number): boolean => leap < at && p >= at;
    if (whale ? crossed(0.3) || crossed(0.62) : crossed(0.16) || crossed(0.86)) this.onSplash(o.x + Math.sin(b.yaw) * b.r * 0.4, o.z + Math.cos(b.yaw) * b.r * 0.4, whale ? 2.4 : 0.8);
  }
}

/** Sixteen points of a circle. */
const COS = Float64Array.from({ length: 16 }, (_, k) => Math.cos((k * Math.PI) / 8));
const SIN = Float64Array.from({ length: 16 }, (_, k) => Math.sin((k * Math.PI) / 8));

/** The same angle between -PI and PI. */
function turn(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
