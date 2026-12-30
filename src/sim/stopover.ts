/**
 * What the guests of a service area do, from the door of their vehicle and back to it: over to the terrace, into the
 * queue at the counter, to a table with what they have got there, and out again through the shop, because there is no
 * other way. Whoever only fills up stays beside the pump. `highway.ts` waits for all of them before it drives on.
 *
 * Nobody ever crosses the motorway: each half has all of this for itself.
 */
import { hash, type Rng } from '../core/rng';
import { ARCH } from './archetypes';
import { AID, Act, HOLD, cast } from './folk';
import type { People, Walker } from './people';
import { AISLE, EXIT, INTO, ISLAND, KERB, QUEUE, QUEUES, SEAT, at, house, seats, type House, type Place, type Seat } from './plan/rest';
import type { Line } from './plan/net';
import { CLOTHES } from './plan/fill';
import { State, type Obj, type World } from './world';

/** The most of them at once, from all vehicles together. */
const MOST = 22;
/** Seconds between two who get out of the same vehicle, at the counter, at a table, and in the shop. */
const APART = 0.8;
const ORDERS = [1.8, 3.4] as const;
const EATS = [11, 24] as const;
const SHOPS = [2.5, 6] as const;
/** Nobody takes longer than this for one stretch of the way. */
const LATE = 55;
/** From the middle of a table to where one stands up from it. */
const RISEN = 1.42;
/** Along the pavement, from the middle of the road. */
const STROLL = KERB + 0.7;
/** Between the tables and the queue. */
const BEHIND = 43.7;
const LUNCH = ['coffee', 'sandwich', 'croissant', 'coffee', 'drink'] as const;

/** One half of an area, with those who are there. */
export class Half {
  readonly house: House;
  readonly seats: readonly Seat[];
  /** Who stands at the counter, the first one first. */
  readonly queue: Guest[] = [];
  readonly used = new Set<Seat>();

  constructor(
    readonly line: Line,
    readonly side: number,
  ) {
    this.house = house(line, side);
    this.seats = seats(line, side);
  }

  /** Metres along the road at so many metres from the end of the house, towards the terrace. */
  beside(d: number): number {
    return this.house.end + this.house.t * d;
  }
}

type Phase = 'waits' | 'comes' | 'queues' | 'sits' | 'eats' | 'rises' | 'leaves' | 'shops' | 'back' | 'fuels' | 'lost';

class Guest {
  who: Walker | null = null;
  n = 0;
  phase: Phase = 'waits';
  t = 0;
  /** Seconds that the present thing takes. */
  takes = 0;
  /** The number in the queue that they are walking to. */
  spot = -1;
  seat: Seat | null = null;
  /** What makes them the same person when they come out of the shop. */
  look = 0;
  tint = 0;
  tall = 1;
  held = 0;
  /** Another vehicle may get the same object once theirs is gone. */
  readonly serial: number;

  constructor(
    readonly half: Half,
    readonly place: Place,
    readonly car: Obj,
    /** In front of their vehicle, where they come out between two of them, and beside its door. Along the road and away from it. */
    readonly front: readonly [number, number],
    readonly door: readonly [number, number],
  ) {
    this.serial = car.serial;
  }
}

export class Stopovers {
  people!: People;
  readonly guests: Guest[] = [];
  private born = 0;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
  ) {}

  /** A vehicle has come to stand at its place. So many of those on board get out, one after the other. */
  arrive(half: Half, place: Place, car: Obj, length: number): void {
    const { rng } = this;
    const fuel = place.kind === 'fuel';
    const wide = (car.arch.w * car.sx) / 2 + 0.38;
    // The left door is the one of the driver. The left of the direction it stands in.
    // At a pump they stand on the side where that is.
    const left = fuel && place.o < ISLAND ? -wide : wide;
    const door = [place.u + place.fo * left + place.fu * length * 0.12, place.o - place.fu * left + place.fo * length * 0.12] as const;
    const nose = length / 2 + 0.8;
    const front = [place.u + place.fo * left + place.fu * nose, place.o - place.fu * left + place.fo * nose] as const;
    const party = car.arch === ARCH.coach ? 5 + rng.int(4) : place.kind === 'lorry' || fuel ? 1 : 1 + rng.int(3);
    const n = Math.min(party, car.riders, MOST - this.guests.length);
    for (let k = 0; k < n; k++) {
      const g = new Guest(half, place, car, front, door);
      g.takes = 0.4 + k * APART;
      g.look = hash(this.world.seed, ++this.born, 94);
      g.tint = rng.pick(CLOTHES);
      g.tall = rng.range(0.92, 1.08);
      this.guests.push(g);
    }
  }

  /** Is somebody of this vehicle still on the way? */
  away(car: Obj): boolean {
    return this.guests.some((g) => g.car === car && g.serial === car.serial && g.phase !== 'lost');
  }

  /** `there`: does this vehicle still stand at its place? */
  update(dt: number, there: (car: Obj) => boolean): void {
    for (let k = this.guests.length - 1; k >= 0; k--) {
      const g = this.guests[k]!;
      g.t += dt;
      if (this.go(g, g.serial === g.car.serial && there(g.car))) continue;
      this.forget(g);
      this.guests.splice(k, 1);
    }
  }

  private forget(g: Guest): void {
    const { queue, used } = g.half;
    const k = queue.indexOf(g);
    if (k >= 0) queue.splice(k, 1);
    if (g.seat) used.delete(g.seat);
    g.seat = null;
  }

  private turn(g: Guest, phase: Phase, takes = 0): void {
    g.phase = phase;
    g.t = 0;
    g.takes = takes;
  }

  /** Along these places of the half, one after the other. */
  private walk(g: Guest, way: readonly (readonly [number, number])[]): void {
    const w = g.who!;
    const { line, side } = g.half;
    const [x, z] = at(line, side, ...way[way.length - 1]!);
    this.people.send(w, x, z);
    for (let k = way.length - 2; k >= 0; k--) w.via.push(...(at(line, side, ...way[k]!).slice(0, 2) as [number, number]));
  }

  /** The direction from one place of the half to another one. */
  private face(g: Guest, du: number, dv: number): void {
    const [, , dx, dz] = at(g.half.line, g.half.side, g.half.house.end, 0);
    g.who!.face = Math.atan2(dx * du - dz * dv, dz * du + dx * dv);
  }

  private appear(g: Guest, u: number, o: number): void {
    const { world } = this;
    const [x, z, dx, dz] = at(g.half.line, g.half.side, u, o);
    const p = world.spawn(ARCH.person, x, z, Math.atan2(-dz, dx), 1, g.tall, 1, g.tint, State.Driven);
    p.look = g.look;
    cast(p, 'suburbs', world.night);
    p.aid = AID.none;
    p.held = HOLD.none;
    g.who = this.people.detail(p);
    g.n = g.who.n;
    g.who.speed = 1.35 + (g.look % 40) / 100;
  }

  /** Puts them down somewhere in this half at once. For a step to the side that nobody can take on foot. */
  private put(g: Guest, u: number, o: number): void {
    const w = g.who!;
    const [x, z] = at(g.half.line, g.half.side, u, o);
    w.obj.x = x;
    w.obj.z = z;
    w.seat = this.world.solids.hit(x, z, 0.3);
    this.world.stage.moved(w.obj);
  }

  /** Is the part of the house still there that has the counter and the shop? */
  private open(half: Half): boolean {
    const { house: h, line, side } = half;
    const key = h.grand ? ARCH.grillwing : ARCH.servicehouse;
    const [x, z] = at(line, side, h.grand ? h.end - h.t * 6 : h.mid, h.o);
    const chunk = this.world.chunkAt(x, z);
    if (!chunk) return true;
    const { items } = chunk.data;
    for (let k = 0; k < items.length; k++) if (items[k]!.arch === key && Math.abs(items[k]!.x - x) < 1 && Math.abs(items[k]!.z - z) < 1) return chunk.objs[k] !== null;
    return true;
  }

  /** Back to the vehicle, from the shop or from the terrace. */
  private home(g: Guest, from: number): void {
    this.walk(g, [[from, STROLL], [g.front[0], STROLL], g.front, g.door]);
    this.turn(g, 'back');
  }

  private vanish(g: Guest): void {
    const w = g.who!;
    const o = w.obj;
    g.who = null;
    this.people.release(w);
    this.world.destroy(o);
  }

  /** False once they are back, or have run away. */
  private go(g: Guest, there: boolean): boolean {
    const { half } = g;
    const { rng, people } = this;
    const { queue } = half;
    if (g.phase === 'waits') {
      if (!there) return false;
      if (g.t < g.takes) return true;
      const [x, z] = at(half.line, half.side, ...g.door);
      // Somebody of the same car still stands there.
      if (this.guests.some((q) => q !== g && q.who && Math.abs(q.who.obj.x - x) + Math.abs(q.who.obj.z - z) < 0.7)) return true;
      g.car.riders = Math.max(0, g.car.riders - 1);
      this.appear(g, ...g.door);
      if (g.place.kind === 'fuel') {
        this.face(g, 0, g.place.o < ISLAND ? 1 : -1);
        g.who!.obj.act = Act.Use;
        this.turn(g, 'fuels', rng.range(7, 14));
      } else {
        const aisle = half.beside(AISLE);
        this.walk(g, [g.front, [g.front[0], STROLL], [aisle, STROLL], [aisle, BEHIND]]);
        this.turn(g, 'comes');
      }
      return true;
    }
    if (g.phase === 'shops') {
      if (g.t < g.takes) return true;
      if (!this.open(half)) return false;
      if (!there) return false;
      this.appear(g, half.beside(EXIT[0]), EXIT[1]);
      if (rng.chance(0.7)) g.who!.obj.held = HOLD.bag;
      this.home(g, half.beside(EXIT[0]));
      return true;
    }
    const w = g.who!;
    // They have run away, or worse.
    if (!w.active || w.n !== g.n || !w.sent) return false;
    const o = w.obj;
    const come = w.mode === 'busy' && w.timer === Infinity;
    if (!there && g.phase !== 'lost') {
      // Nothing to go back to. They go inside and ask for a telephone.
      this.forget(g);
      if (g.phase === 'eats') this.put(g, g.half.beside(AISLE), 41);
      o.act = Act.Free;
      if (!this.open(half)) {
        people.dismiss(w);
        return false;
      }
      this.walk(g, g.phase === 'fuels' || g.phase === 'back' ? [[half.beside(AISLE), STROLL], [half.beside(AISLE), BEHIND], [half.beside(INTO[0]), INTO[1]]] : [[half.beside(AISLE), BEHIND], [half.beside(INTO[0]), INTO[1]]]);
      this.turn(g, 'lost');
      return true;
    }
    switch (g.phase) {
      case 'fuels':
        if (g.t < g.takes) return true;
        people.mount(w, g.car);
        return false;
      case 'comes':
        if (!come && g.t < LATE) return true;
        // Whoever finds a long queue, or no house, has only stretched their legs.
        if (queue.length >= QUEUES || !this.open(half)) this.home(g, half.beside(AISLE));
        else {
          queue.push(g);
          g.spot = -1;
          this.turn(g, 'queues', rng.range(...ORDERS));
        }
        return true;
      case 'queues': {
        const k = queue.indexOf(g);
        if (k !== g.spot) {
          g.spot = k;
          this.walk(g, [[half.beside(QUEUE[0] + k * QUEUE[1]), QUEUE[2]]]);
          g.t = 0;
          return true;
        }
        if (!come && g.t < LATE) {
          return true;
        }
        this.face(g, -half.house.t, 0);
        if (k > 0) {
          g.t = 0;
          return true;
        }
        o.act = Act.Use;
        if (g.t < g.takes) return true;
        queue.shift();
        o.act = Act.Free;
        o.held = HOLD[rng.pick(LUNCH)];
        const free = half.seats.filter((s) => !s.taken && !half.used.has(s));
        if (free.length > 0) {
          const s = (g.seat = rng.pick(free));
          half.used.add(s);
          this.walk(g, [[half.beside(AISLE), BEHIND], [half.beside(AISLE), s.o + 1.45], [s.u + s.f * RISEN, s.o + 1.45], [s.u + s.f * RISEN, s.o]]);
          this.turn(g, 'sits');
        } else this.shop(g);
        return true;
      }
      case 'sits':
        if (!come && g.t < LATE) return true;
        if (Math.hypot(...this.apart(g, g.seat!.u + g.seat!.f * RISEN, g.seat!.o)) > 1.2) {
          this.shop(g);
          return true;
        }
        this.put(g, g.seat!.u + g.seat!.f * SEAT, g.seat!.o);
        this.face(g, -g.seat!.f, 0);
        w.yaw = w.face;
        o.setYaw(w.yaw);
        o.act = Act.Sit;
        this.turn(g, 'eats', rng.range(...EATS));
        return true;
      case 'eats':
        // Without a table nobody goes on sitting.
        if (g.t < g.takes && w.seat && w.seat === this.world.solids.hit(o.x, o.z, 0.3)) return true;
        this.put(g, g.seat!.u + g.seat!.f * RISEN, g.seat!.o);
        o.act = Act.Free;
        o.held = HOLD.none;
        this.shop(g);
        return true;
      case 'leaves':
        if (!come && g.t < LATE) return true;
        this.vanish(g);
        this.turn(g, 'shops', rng.range(...SHOPS));
        return true;
      case 'back':
        if (!come && g.t < LATE) return true;
        people.mount(w, g.car);
        return false;
      case 'lost':
        if (!come && g.t < LATE) return true;
        this.vanish(g);
        return false;
      default:
        return false;
    }
  }

  /** Metres from here to a place of the half. */
  private apart(g: Guest, u: number, o: number): [number, number] {
    const [x, z] = at(g.half.line, g.half.side, u, o);
    return [x - g.who!.obj.x, z - g.who!.obj.z];
  }

  /** Out through the shop, as everybody has to. Without a house straight back. */
  private shop(g: Guest): void {
    const { half } = g;
    const s = g.seat;
    if (s) half.used.delete(s);
    g.seat = null;
    const aisle = half.beside(AISLE);
    const up: (readonly [number, number])[] = s ? [[s.u + s.f * RISEN, s.o + 1.45], [aisle, s.o + 1.45]] : [];
    if (this.open(half)) {
      this.walk(g, [...up, [aisle, BEHIND], [half.beside(INTO[0]), INTO[1]]]);
      this.turn(g, 'leaves');
      return;
    }
    this.walk(g, [...up, [aisle, STROLL], [g.front[0], STROLL], g.front, g.door]);
    this.turn(g, 'back');
  }
}
