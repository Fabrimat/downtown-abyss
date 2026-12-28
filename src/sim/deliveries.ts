/**
 * Those who bring things to a door: on a scooter with a box, on a bicycle with one, or on a cargo bike. This module
 * knows who is on such a round, what they bring, from which shop, and what they are doing right now. The driving is
 * done by the traffic and by the bicycles, the walking by the people: they are only told where to stop and where to go.
 *
 * A round begins with a vehicle that has just come to the road, out of sight, and ends when that one leaves again. While
 * the rider is at a door the vehicle stands at the kerb like anything else that stands around: the hole can take it,
 * others go round it, and its lamps are off. So nothing has to be put right when one of the two never comes back.
 */
import { clamp } from '../core/math';
import { Rng, hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Box } from './boxes';
import type { Cycle} from './cycles';
import { type Cycles } from './cycles';
import { AID, Act, HOLD, cast, type Held } from './folk';
import { hourOf, type Hour } from './food';
import type { People, Walker } from './people';
import { FLARE } from './plan/drives';
import type { Line } from './plan/net';
import { laneAt, ride as placeOn } from './plan/streets';
import { saddled } from './saddles';
import { CH, WATER } from './terrain';
import { SHOPFRONTS, TRADES, type TradeKey } from './trades';
import { locate, type Car, type Traffic, type TrafficEnv } from './traffic';
import { State, type Obj, type World } from './world';

type When = Readonly<Record<Hour, number>>;
/** How much each kind of thing is wanted over the day: meals when people are hungry, parcels as long as it is light. */
const MEALS: When = { morning: 0.12, noon: 1, afternoon: 0.35, evening: 1, night: 0.3 };
const DAY: When = { morning: 1, noon: 0.8, afternoon: 1, evening: 0, night: 0 };
const EARLY: When = { morning: 1, noon: 0.4, afternoon: 0.2, evening: 0, night: 0 };
const OPEN: When = { morning: 0.6, noon: 0.6, afternoon: 0.8, evening: 0.6, night: 0.1 };

interface Ware {
  /** What it looks like in somebody's hands. */
  readonly held: Held;
  readonly when: When;
  /** Comes from a depot out of town, so no shop has to be close. */
  readonly depot?: true;
}

const WARES = {
  pizza: { held: 'pizzabox', when: MEALS },
  burgers: { held: 'bag', when: MEALS },
  noodles: { held: 'bag', when: MEALS },
  tacos: { held: 'bag', when: MEALS },
  sushi: { held: 'bag', when: MEALS },
  bread: { held: 'bag', when: EARLY },
  groceries: { held: 'groceries', when: OPEN },
  flowers: { held: 'flowers', when: OPEN },
  medicine: { held: 'bag', when: OPEN },
  parcels: { held: 'parcel', when: DAY, depot: true },
} as const satisfies Record<string, Ware>;
export type Goods = keyof typeof WARES;
const ware = (g: Goods): Ware => WARES[g];

/** Which shops and kitchens send what. */
const SOLD: Readonly<Partial<Record<TradeKey, Goods>>> = { pizzeria: 'pizza', trattoria: 'pizza', burgers: 'burgers', kebab: 'tacos', tacos: 'tacos', noodles: 'noodles', sushi: 'sushi', bakery: 'bread', grocer: 'groceries', minimarket: 'groceries', florist: 'flowers', pharmacy: 'medicine', post: 'parcels' };
const COOKED: Readonly<Partial<Record<ArchKey, Goods>>> = { pizzeria: 'pizza', trattoria: 'pizza', burgerbar: 'burgers', diner: 'burgers', kebabhouse: 'tacos', taqueria: 'tacos', noodlebar: 'noodles', sushibar: 'sushi', bakery: 'bread', supermarket: 'groceries' };

interface Fleet {
  readonly goods: readonly Goods[];
  /** Share of these vehicles that is on a round when there is something to bring. */
  readonly share: number;
  /** Most that goes into the box. */
  readonly load: number;
  /** Which kit of the model shows it, see render/models. */
  readonly kit?: number;
}

const DINNER = ['pizza', 'burgers', 'noodles', 'tacos', 'sushi'] as const;
const FLEET: Readonly<Partial<Record<ArchKey, Fleet>>> = {
  delivery: { goods: [...DINNER, 'medicine', 'flowers'], share: 1, load: 4 },
  cycle: { goods: [...DINNER, 'medicine', 'parcels'], share: 0.3, load: 3, kit: 1 },
  cargobike: { goods: ['groceries', 'flowers', 'bread', 'parcels'], share: 0.8, load: 5 },
};

/** Where the door of a house is along its front, in metres of its model. `steps` lead up to it. */
const DOORS: Readonly<Partial<Record<ArchKey, { x: number; steps?: true }>>> = {
  house: { x: 1.4, steps: true },
  villa: { x: -1.6, steps: true },
  rowhouse: { x: -2 },
  timberhouse: { x: 1.6 },
  chalet: { x: 0 },
  gingerhouse: { x: 0 },
  office: { x: 0 },
  tower: { x: 0 },
  spire: { x: 0 },
};
/** Of a shop on a ground floor it is at this part of the width, and of a restaurant at that. */
const SHOP_DOOR = 0.37;
const KITCHEN_DOOR = 0.33;

/** Metres in front of a wall where somebody waits, where who lives there comes to, and where they come from. */
const WAITS = 0.85;
const SILL = 0.15;
const WITHIN = 1.1;
/** Longest way from the kerb to a door, in metres. */
const FAR = 14;
/** Metres between the kerb and a wheel, and between the kerb and where somebody gets off. */
const GUTTER = 0.03;
const STEP = 0.38;
/** Braking for an address, in metres per second squared, and metres on top of that. */
const BRAKE = 2.6;
const SPARE = 5;
/** Narrower roads have no room for somebody who stands. */
const NARROW = 3;
/** Seconds to get off and on, seconds with a box at the door, and longest that anybody waits for a gap to ride on. */
const SWING = 0.45;
const RINGS = 1.1;
const GAP = 14;
/** Seconds after which somebody gives up a stop that they do not get to. */
const ENOUGH = 25;
/** Metres around the edge of the hole where nobody stops. */
const DANGER = 11;
/** Seconds for which the shops around are remembered. */
const LEARNS = 5;
/** Share of the doors with a flat step where somebody opens. At the others it stays in front. */
const AT_HOME = 0.65;

export interface Door {
  readonly house: Obj;
  /** Which side of the line it is on, 1 for the right, and how far along it. */
  readonly side: 1 | -1;
  readonly s: number;
  /** Where somebody stands in front of it, and which way is out. */
  readonly x: number;
  readonly z: number;
  readonly nx: number;
  readonly nz: number;
  /** What is sold there, or null where people live. */
  readonly sells: Goods | null;
  readonly steps: boolean;
}

type Ride = Car | Cycle;
type Phase = 'ride' | 'stop' | 'off' | 'go' | 'door' | 'back' | 'wait' | 'on';

export class Round {
  phase: Phase = 'ride';
  /** Seconds in this phase. */
  t = 0;
  /** Doors served so far. */
  done = 0;
  line: Line | null = null;
  /** Has not looked for an address on this road yet, and rides past so many roads first. */
  looks = false;
  skip = 0;
  door: Door | null = null;
  /** Comes for something at a shop, and does not bring it. */
  fetches = false;
  who: Walker | null = null;
  n = 0;
  /** Where they get off. */
  x = 0;
  z = 0;
  host: Host | null = null;

  constructor(
    readonly ride: Ride,
    readonly obj: Obj,
    readonly goods: Goods,
    public load: number,
    readonly top: number,
    /** Slows down for the numbers on the houses, or does not. */
    readonly careful: boolean,
  ) {}

  /** Is the rider somewhere else? */
  get away(): boolean {
    return this.phase !== 'ride' && this.phase !== 'stop';
  }
}

/** Somebody who opens a door. */
class Host {
  phase: 'out' | 'meet' | 'in' = 'out';
  t = 0;

  constructor(
    readonly who: Walker,
    readonly n: number,
    readonly door: Door,
  ) {}
}

export class Deliveries {
  readonly rounds: Round[] = [];
  readonly hosts: Host[] = [];
  /** Rounds begun, and doors served, since the run began. */
  begun = 0;
  served = 0;
  /** None at all, to compare. */
  off = false;
  /** They have luck of their own, so that the rest of the city does not notice them. */
  private readonly rng: Rng;
  private born = 0;
  private readonly doors = new Map<number, { loaded: number; list: readonly Door[] }>();
  private readonly shops = new Set<Goods>();
  private learned = 0;
  private readonly probe = new Box();

  constructor(
    private readonly world: World,
    private readonly traffic: Traffic,
    private readonly cycles: Cycles,
    private readonly people: People,
  ) {
    this.rng = new Rng(hash(world.seed, 93));
  }

  update(dt: number, env: TrafficEnv): void {
    this.learned -= dt;
    for (const c of this.traffic.cars) if (c.fresh) this.consider(c);
    for (const c of this.cycles.list) if (c.fresh) this.consider(c);
    let looked = false;
    for (let k = this.rounds.length - 1; k >= 0; k--) {
      const r = this.rounds[k]!;
      r.t += dt;
      // At most one of them looks for a door in each step.
      if (r.phase === 'ride' && r.looks && !looked && r.ride.active && r.ride.obj === r.obj) {
        looked = true;
        r.looks = false;
        this.seek(r, env);
      }
      if (!this.step(r, dt, env)) this.rounds.splice(k, 1);
    }
    for (let k = this.hosts.length - 1; k >= 0; k--) if (!this.attend(this.hosts[k]!, dt)) this.hosts.splice(k, 1);
    this.stand();
  }

  /** Tells the traffic who stands at the kerb. */
  private stand(): void {
    const { parked } = this.traffic;
    parked.length = 0;
    for (const { away, ride, obj } of this.rounds) {
      if (away) parked.push({ line: ride.line, dir: ride.dir, s: ride.s, len: obj.arch.d, edge: ride.line.half - GUTTER - obj.arch.w });
    }
  }

  // Who goes on a round

  private consider(c: Ride): void {
    c.fresh = false;
    // Its place in the list belonged to somebody who has left.
    const last = this.rounds.findIndex((r) => r.ride === c);
    if (last >= 0) this.rounds.splice(last, 1);
    const o = c.obj;
    const fleet = FLEET[o.arch.key];
    if (!c.active || this.off || !fleet || !this.rng.chance(fleet.share)) return;
    this.learn();
    const hour = hourOf(this.world.hour);
    const all = fleet.goods.filter((g) => ware(g).depot || this.shops.has(g)).map((g) => [g, ware(g).when[hour]] as const);
    const most = all.reduce((n, [, w]) => Math.max(n, w), 0);
    if (!this.rng.chance(most)) return;
    let roll = this.rng.next() * all.reduce((n, [, w]) => n + w, 0);
    const goods = all.find(([, w]) => (roll -= w) < 0)?.[0];
    if (!goods) return;
    if (fleet.kit !== undefined) this.fit(o, fleet.kit);
    const r = new Round(c, o, goods, this.rng.chance(0.25) ? 0 : 1 + this.rng.int(fleet.load), c.top, this.rng.chance(0.6));
    this.rounds.push(r);
    this.begun++;
  }

  /** Puts the box on it. Nobody has seen it without. */
  private fit(o: Obj, kit: number): void {
    const tint = (o.tint & ~7) | kit;
    if (o.tint === tint) return;
    o.tint = tint;
    this.world.stage.removed(o);
    this.world.stage.added(o);
  }

  /** What the shops around here have. */
  private learn(): void {
    if (this.learned > 0) return;
    this.learned = LEARNS;
    this.shops.clear();
    for (const c of this.world.chunks.values()) {
      for (const o of c.objs) {
        if (!o || o.arch.cat !== 'buildings') continue;
        const dish = COOKED[o.arch.key];
        if (dish) this.shops.add(dish);
        for (const f of o.fronts) {
          const goods = SOLD[TRADES[f.trade]!.key];
          if (goods) this.shops.add(goods);
        }
      }
    }
  }

  // Doors

  /** All doors that open onto a road, as far as the houses are there. Looked up once for each road. */
  doorsOf(line: Line): readonly Door[] {
    const by = FAR + 10;
    const [x0, x1, z0, z1] = [Math.min(...evens(line.pts, 0)) - by, Math.max(...evens(line.pts, 0)) + by, Math.min(...evens(line.pts, 1)) - by, Math.max(...evens(line.pts, 1)) + by];
    const chunks = [];
    for (let cx = Math.floor(x0 / CH); cx <= Math.floor(x1 / CH); cx++) {
      for (let cz = Math.floor(z0 / CH); cz <= Math.floor(z1 / CH); cz++) {
        const c = this.world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH);
        if (c) chunks.push(c);
      }
    }
    // A chunk that comes back has new objects.
    let loaded = 7;
    for (const c of chunks) loaded = hash(loaded, c.cx, c.cz, c.objs.length);
    const known = this.doors.get(line.id);
    if (known?.loaded === loaded && known.list.every((d) => d.house.state === State.Gone || d.house.chunk !== null)) return known.list;
    const list: Door[] = [];
    for (const c of chunks) for (const o of c.objs) if (o?.arch.cat === 'buildings' && o.state === State.Still) this.fronts(o, line, list);
    if (this.doors.size > 200) this.doors.clear();
    this.doors.set(line.id, { loaded, list });
    return list;
  }

  private fronts(o: Obj, line: Line, out: Door[]): void {
    const { key } = o.arch;
    const dish = COOKED[key] ?? null;
    if (dish) this.open(o, line, key === 'supermarket' ? -1 : o.arch.w * KITCHEN_DOOR, dish, false, out);
    for (const f of o.fronts) this.open(o, line, f.x + f.w * SHOP_DOOR, SOLD[TRADES[f.trade]!.key] ?? null, false, out);
    const home = DOORS[key];
    // Behind a shop front there is no other door, unless it is in the middle between two of them.
    if (home && (o.fronts.length === 0 || (home.x === 0 && SHOPFRONTS[key]))) this.open(o, line, home.x, null, home.steps ?? false, out);
  }

  private open(o: Obj, line: Line, at: number, sells: Goods | null, steps: boolean, out: Door[]): void {
    const wall = this.world.solids.of(o);
    if (!wall) return;
    const { fx: nx, fz: nz } = wall;
    const deep = wall.hd + WAITS;
    // To the left of who looks out of the door is +x.
    const x = o.x + nz * at * o.sx + nx * deep;
    const z = o.z - nx * at * o.sx + nz * deep;
    const [s, off] = locate(line, x, z);
    const far = Math.abs(off) - line.half;
    if (far < 0.8 || far > FAR || s < 4 || s > line.length - 4) return;
    const side = off > 0 ? 1 : -1;
    const [, , dx, dz] = placeOn(line, 1, s, 0);
    // It has to look at this road, and not at the one around the corner.
    if ((nx * -dz + nz * dx) * side > -0.75) return;
    out.push({ house: o, side, s, x, z, nx, nz, sells, steps });
  }

  /** Looks for an address on the road that somebody has just come to. */
  private seek(r: Round, env: TrafficEnv): void {
    const { ride } = r;
    const { line, dir } = ride;
    if (line.half < NARROW || ride.turn >= 0 || ride.stop < Infinity) return;
    if ('lane' in ride && (ride.lane !== line.lanes - 1 || ride.visit || line.profile === 'bus' || line.profile === 'cycle' || line.profile === 'tram' || line.profile === 'road')) return;
    const list = this.doorsOf(line);
    if (list.length === 0) return;
    r.fetches = r.load === 0;
    const { d: len, w: wide } = r.obj.arch;
    const lo = Math.max(ride.s + (ride.v * ride.v) / (2 * BRAKE) + SPARE, this.traffic.clear(line, dir, false) + len / 2 + 3);
    const hi = line.length - this.traffic.clear(line, dir, true) - len / 2 - 5;
    if (hi <= lo) return;
    const first = this.rng.int(list.length);
    for (let k = 0; k < list.length; k++) {
      const d = list[(first + k) % list.length]!;
      if (d.side !== dir || (r.fetches ? d.sells !== r.goods : d.sells === r.goods) || d === r.door || d.house.state !== State.Still || d.house.chunk === null) continue;
      if (this.rounds.some((q) => q !== r && q.door === d && q.phase !== 'ride')) continue;
      const s = dir > 0 ? d.s : line.length - d.s;
      for (const by of [0, 2, -2, 4.5, -4.5]) {
        const at = s + by;
        if (at < lo || at > hi || !this.vacant(line, dir, at, len, wide, env)) continue;
        const [x, z] = placeOn(line, dir, at, line.half + STEP);
        if (!this.walkable(x, z, d)) continue;
        r.door = d;
        r.x = x;
        r.z = z;
        ride.stop = at;
        const off = line.half - GUTTER - wide / 2;
        ride.berth = 'lane' in ride ? off - laneAt(line, ride.lane) : off;
        if (r.careful) ride.top = r.top * 0.62;
        this.turn(r, 'stop');
        return;
      }
    }
  }

  /** May somebody stand at the kerb here? Not at a bus stop, in front of a way in, or beside somebody who stands there already. */
  private vacant(line: Line, dir: number, at: number, len: number, wide: number, env: TrafficEnv): boolean {
    const { cutter } = this.world;
    const along = dir > 0 ? at : line.length - at;
    for (const h of cutter.halts(line)) if (h.side === dir && Math.abs(h.s - along) < 9 + len / 2) return false;
    for (const h of cutter.tramStops(line)) if (Math.abs(h.s - along) < 17 + len / 2) return false;
    for (const d of cutter.drives(line)) if (d.side === dir && Math.abs(d.s - along) < d.wide / 2 + FLARE + len / 2 + 0.6) return false;
    for (const { ride: q, obj, phase } of this.rounds) {
      if (phase === 'ride' || q.line !== line) continue;
      const by = q.stop < Infinity ? q.stop : q.s;
      if (Math.abs((q.dir > 0 ? by : line.length - by) - along) < (obj.arch.d + len) / 2 + 7) return false;
    }
    const [x, z, dx, dz] = placeOn(line, dir, at, line.half - GUTTER - wide / 2);
    if (Math.hypot(x - env.x, z - env.z) < env.r + DANGER) return false;
    const b = this.probe;
    Object.assign(b, { x, z, fx: dx, fz: dz, hw: wide / 2 - 0.05, hd: len / 2 + 0.4 });
    return !this.traffic.stands(b) && !this.world.solids.hit(x, z, wide / 2 - 0.05);
  }

  /** Is the way from the kerb to a door free, straight on? */
  private walkable(x: number, z: number, d: Door): boolean {
    const { solids, cutter, land } = this.world;
    const l = Math.hypot(d.x - x, d.z - z);
    if (Math.abs(land.height(x, z) - land.height(d.x, d.z)) > 0.12 * l + 0.2) return false;
    const n = Math.ceil(l / 0.35);
    for (let k = 0; k <= n; k++) {
      const [px, pz] = [x + ((d.x - x) * k) / n, z + ((d.z - z) * k) / n];
      if (solids.hit(px, pz, 0.33) || cutter.onRoad(px, pz) || (land.ground(px, pz) < WATER && !land.deck(px, pz))) return false;
    }
    return true;
  }

  // One step of a round

  private turn(r: Round, phase: Phase): void {
    r.phase = phase;
    r.t = 0;
  }

  /** Returns false when the round is over. */
  private step(r: Round, dt: number, env: TrafficEnv): boolean {
    const { ride, obj } = r;
    if (!r.away) {
      // Eaten, fallen over, or gone out of sight.
      if (!ride.active || ride.obj !== obj) return false;
      if (ride.line !== r.line) {
        r.line = ride.line;
        this.onward(r);
        r.looks = r.skip-- <= 0;
        if (r.looks) r.skip = 0;
        return true;
      }
      if (r.phase === 'stop') this.halt(r, env);
      return true;
    }
    const w = r.who;
    const here = w !== null && w.active && w.n === r.n && w.sent;
    if (obj.state !== State.Still || obj.arch !== ride.obj.arch) {
      // Somebody has lost their vehicle, and walks home.
      ride.kept = false;
      if (here) this.people.dismiss(w);
      return false;
    }
    if (!here) {
      // It stays where it is until something happens to it.
      ride.kept = false;
      if (this.world.hidden(obj.x, obj.z, 2, 2)) this.world.destroy(obj);
      return false;
    }
    this.walk(r, w, dt);
    return true;
  }

  /** On along the road, without an address on it. */
  private onward(r: Round): void {
    r.ride.stop = Infinity;
    r.ride.top = r.top;
    if (r.phase !== 'ride') this.turn(r, 'ride');
  }

  /** On the way to the kerb. */
  private halt(r: Round, env: TrafficEnv): void {
    const { ride, obj } = r;
    if (Math.hypot(obj.x - env.x, obj.z - env.z) < env.r + DANGER || r.t > ENOUGH) return this.onward(r);
    const left = ride.stop - ride.s;
    if (left < -1) return this.onward(r);
    if (left > 0.4 || ride.v > 0.05) return;
    // It has not got to the kerb, because somebody was beside it.
    if (Math.abs(('lane' in ride ? ride.pull : ride.off) - ride.berth) > 0.2) return this.onward(r);
    const p = this.traffic.saddles.riders.find((q) => q.carrier === obj);
    if (!p) return;
    this.traffic.saddles.leave(p);
    this.park(r);
    this.lead(r, this.people.detail(p));
    this.turn(r, 'off');
  }

  private lead(r: Round, w: Walker): void {
    r.who = w;
    r.n = w.n;
    w.speed = r.careful ? 1.75 : 2.3;
    w.obj.held = HOLD.none;
    // Nothing has been thrown at them: they stand right beside it.
    w.glance = 1;
  }

  /** From now on it only stands there. */
  private park(r: Round): void {
    const { ride, obj } = r;
    ride.active = false;
    ride.kept = true;
    ride.v = 0;
    ride.stop = Infinity;
    ride.top = r.top;
    obj.idle = true;
    this.world.abandon(obj);
  }

  /** And drives on. */
  private leave(r: Round, w: Walker): void {
    const { ride, obj } = r;
    const p = w.obj;
    this.people.release(w);
    this.world.detach(obj);
    obj.state = State.Driven;
    obj.idle = false;
    ride.kept = false;
    ride.active = true;
    this.traffic.saddles.seat(p, obj);
    this.world.stage.moved(obj);
    r.who = null;
    r.skip = this.rng.int(2);
    r.looks = false;
    this.turn(r, 'ride');
  }

  private walk(r: Round, w: Walker, dt: number): void {
    const { obj, door } = r;
    const o = w.obj;
    const there = w.mode === 'busy' && w.timer === Infinity;
    const d = door!;
    switch (r.phase) {
      case 'off': {
        // Off the saddle, on the side of the pavement.
        w.glance = 1;
        this.slide(w, r.x, r.z, dt / Math.max(dt, SWING - r.t + dt));
        if (r.t < SWING) return;
        if (!r.fetches) o.held = HOLD[ware(r.goods).held];
        this.people.send(w, d.x, d.z);
        return this.turn(r, 'go');
      }
      case 'go': {
        if (d.house.chunk === null || r.t > 6 + Math.hypot(d.x - r.x, d.z - r.z) / w.speed) return this.back(r, w);
        if (!there) return;
        w.face = Math.atan2(-d.nx, -d.nz);
        // Nobody waits for ever, and where there are steps it stays in front of them.
        r.host = r.fetches || (!d.steps && this.rng.chance(AT_HOME)) ? this.call(d, r.fetches ? r.goods : null) : null;
        return this.turn(r, 'door');
      }
      case 'door': {
        const { host } = r;
        w.face = Math.atan2(-d.nx, -d.nz);
        if (host && this.hosts.includes(host)) {
          if (host.phase === 'out' && r.t < 9) return;
          if (host.phase === 'meet' && host.t < RINGS) {
            o.act = Act.Use;
            return;
          }
          if (host.phase === 'meet') {
            const h = host.who.obj;
            [h.held, o.held] = [o.held, h.held];
            this.done(r);
            host.phase = 'in';
            host.t = 0;
            this.people.send(host.who, d.x - d.nx * (WAITS + WITHIN), d.z - d.nz * (WAITS + WITHIN));
          }
          return this.back(r, w);
        }
        if (r.t < RINGS) return;
        if (!r.fetches) {
          this.people.put(w);
          this.done(r);
        }
        return this.back(r, w);
      }
      case 'back': {
        if (there) {
          w.face = Math.atan2(obj.x - o.x, obj.z - o.z);
          return this.turn(r, 'wait');
        }
        // There is no way back to it, whatever is in between.
        if (r.t > 12 + Math.hypot(d.x - r.x, d.z - r.z) / w.speed) this.people.dismiss(w);
        return;
      }
      case 'wait': {
        if (r.t < 0.5) return;
        o.held = HOLD.none;
        if (r.t < GAP && !this.clear(r)) return;
        return this.turn(r, 'on');
      }
      case 'on': {
        w.glance = 1;
        this.slide(w, obj.x, obj.z, dt / Math.max(dt, SWING - r.t + dt));
        if (r.t >= SWING) this.leave(r, w);
      }
    }
  }

  private done(r: Round): void {
    if (r.fetches) r.load = 1 + this.rng.int(FLEET[r.obj.arch.key]!.load);
    else {
      r.load--;
      r.done++;
      this.served++;
    }
  }

  private back(r: Round, w: Walker): void {
    this.people.send(w, r.x, r.z);
    this.turn(r, 'back');
  }

  /** Moves somebody a part of the way to a place. */
  private slide(w: Walker, x: number, z: number, part: number): void {
    const o = w.obj;
    const k = clamp(part, 0, 1);
    o.x += (x - o.x) * k;
    o.z += (z - o.z) * k;
    this.world.stage.moved(o);
  }

  /** Does nobody come from behind who would have to brake? */
  private clear(r: Round): boolean {
    const { ride } = r;
    const near = (o: Ride): boolean => {
      if (!o.active || o.line !== ride.line || o.dir !== ride.dir || o.turn >= 0) return false;
      const by = ride.s - o.s;
      return by > -4 && by < 5 + o.v * 2.4;
    };
    return !this.traffic.cars.some(near) && !this.cycles.list.some(near);
  }

  // Who opens

  /** Somebody comes to the door, with something for whoever fetches it. */
  private call(d: Door, brings: Goods | null): Host | null {
    const { world, people, rng } = this;
    if (d.house.chunk === null) return null;
    const [x, z] = [d.x - d.nx * (WAITS + WITHIN), d.z - d.nz * (WAITS + WITHIN)];
    const o = world.spawn(ARCH.person, x, z, Math.atan2(d.nx, d.nz), 1, rng.range(0.9, 1.06), 1, rng.pick(CLOTHES), State.Driven);
    o.look = hash(world.seed, ++this.born, 93);
    cast(o, world.cutter.areaAt(x, z) ?? 'suburbs', world.night, brings ? 'waiter' : 'casual');
    o.aid = AID.none;
    o.held = brings ? HOLD[ware(brings).held] : HOLD.none;
    const w = people.detail(o);
    // Through the door, and out of the house if something happens.
    w.under = d.house;
    w.seat = world.solids.of(d.house);
    w.speed = 1.2;
    people.send(w, d.x - d.nx * (WAITS - SILL), d.z - d.nz * (WAITS - SILL));
    const h = new Host(w, w.n, d);
    this.hosts.push(h);
    return h;
  }

  /** Returns false when they are back inside, or something has happened to them. */
  private attend(h: Host, dt: number): boolean {
    const w = h.who;
    h.t += dt;
    if (!w.active || w.n !== h.n || !w.sent) return false;
    if (h.door.house.chunk === null) {
      this.people.dismiss(w);
      return false;
    }
    const there = w.mode === 'busy' && w.timer === Infinity;
    if (h.phase === 'out' && there) {
      h.phase = 'meet';
      h.t = 0;
      w.face = Math.atan2(h.door.nx, h.door.nz);
    } else if (h.phase !== 'in' && h.t > 5) {
      // Nobody is there any more.
      h.phase = 'in';
      h.t = 0;
      this.people.send(w, h.door.x - h.door.nx * (WAITS + WITHIN), h.door.z - h.door.nz * (WAITS + WITHIN));
    } else if (h.phase === 'in' && (there || h.t > 6)) {
      const o = w.obj;
      this.people.release(w);
      this.world.destroy(o);
      return false;
    }
    return true;
  }
}

const CLOTHES = [0xd9574a, 0x3a7ca5, 0xf0b23a, 0x4aa38a, 0xf2efe6, 0x5a4a78, 0x2f3c4f, 0x8c8f99] as const;

/** Every second number, from the first or from the second. */
function evens(p: readonly number[], from: number): number[] {
  return p.filter((_, k) => k % 2 === from);
}

/** Is it one that somebody sits on in the open? */
export const open = (r: Round): boolean => saddled(r.obj.arch.key);
