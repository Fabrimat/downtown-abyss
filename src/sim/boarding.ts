/**
 * Who goes aboard a ferry: the cars that wait in their lanes, one after the other up the ramp, and the people who
 * stand around, along the edge of it. They belong to the plan of the city and are only borrowed. Whoever has left
 * with the ship stands there again once the place has been out of the picture, for the next sailing.
 *
 * Before them others come ashore: first the cars, past the ones that wait and out on the road, then the people. They
 * are new in the city, and from the end of the road on they are traffic and passers-by like everybody else.
 *
 * All of it happens in the frame of a berth: `u` metres from its edge out to sea, and `w` to the side.
 */
import { clamp } from '../core/math';
import { hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Box, cover, depth } from './boxes';
import type { Ship } from './carferries';
import { LAY, OPEN, SHUT } from './ferries';
import { PARKED } from './fleet';
import { Act, cast } from './folk';
import type { People } from './people';
import type { Berth } from './plan/ferries';
import { CLOTHES } from './plan/fill';
import { ride, walkAt } from './plan/streets';
import { CH, WATER } from './terrain';
import type { Entry, Guest, Traffic } from './traffic';
import { State, type Loan, type Obj, type World } from './world';

/** How high the hinge of the ramp is. */
export const SILL = WATER + 4.2;
/** The link span begins here, and the ramp of the ship comes down on it. */
const SPAN = -9.6;
const LIP = -1;
const HINGE = 5.5;
/** Behind this there is a door, and nobody sees who comes in. */
const INSIDE = 13;
/** Who drives aboard, and the length of the longest: all of it has to be behind the door as well. */
export const QUEUE: ReadonlySet<ArchKey> = new Set<ArchKey>(Object.keys(PARKED.ferry) as ArchKey[]);
const LONGEST = Math.max(...[...QUEUE].map((k) => ARCH[k].d));
/** What is left of its way when one of them has come round onto the ramp and is straight. Until then nobody turns in beside it: their corners would touch. */
const ROUND = INSIDE + LONGEST / 2 + 5.6;
/** From this place on nobody stops any more. */
const GATE = -14;
/** The two lanes on the ramp, and the edge where people walk. */
const LANE = 1.6;
const EDGE = 3.2;
/** People stand in line this far to the side, between the cars and the cones. */
const LINE = 8;
/** The place where cars wait, and how far somebody walks to be there in time. */
const YARD = -92;
const WALK = 75;
/** Metres to the side within which somebody waits for the ship, and how far they walk until they are on the bridge. */
const WAIT = 20;
const toBridge = (u: number, w: number): number => Math.abs(Math.abs(w) - LINE) + SPAN - 0.6 - u;
const FOLK = 10;
/** Metres per second. */
const DRIVE = 5;
const STEP = 1.6;
const PULL = 2;
/** So many seconds somebody has to have left over when they are let on. */
const SPARE = 5;
/** Metres from its berth at which people see it coming. */
const SIGHT = 120;
/** Whoever comes ashore turns off the way here, drives along so far to the side of those who wait, and comes to the end of the road there. */
const TURN = -12.3;
const PAST = 11;
const ROAD = -70;
/** Where the road goes past behind the yard they turn into it through the way in, on their side of it. */
const GATE_ROAD = -56.5;
const KEEP = 2;
/** Metres around a berth within which everybody finds their way. */
const REACH = 100;
/** How many come ashore, at least and at most, and what they drive. */
const CARS = [2, 4] as const;
const FEW = [3, 6] as const;
/** Seconds that one of their cars waits for the traffic at the end of the road: longer than all the lights of a crossing take. */
const PATIENCE = 25;
const DRIVEN = ['car', 'car', 'sedan', 'van'] as const;
/** The last three bits of a colour are its kit, see fleet.ts. These have none. */
const PAINT = [0xe9e6de, 0x2f3c4f, 0xc8443c, 0x3a7ca5, 0xf0b23a, 0x6fae9a, 0x8c8f99] as const;

/** Where somebody who comes ashore goes on: a pavement of that road, or a lane when there is no side to it. */
interface Exit extends Entry {
  side: number;
}

export class Mover implements Guest {
  v = 0;
  vx = 0;
  vz = 0;
  /** Only for those who come ashore: where they go on, and how many seconds something has been in their way. */
  exit: Exit | null = null;
  waited = 0;
  /** Metres it still has to go, and where it waits until it is let on. */
  rest: number;
  /** Has it been let on? */
  on = false;
  /** The ship it goes aboard, once it has been let on. */
  ship: Ship | null = null;
  /** Metres per second downwards, or -1 while there is something below its feet. */
  fall = -1;

  constructor(
    readonly obj: Obj,
    /** The place in the city it is borrowed from. Null for somebody who came with the ship. */
    readonly loan: Loan | null,
    readonly berth: Berth,
    /** Those with the same number follow each other: cars on the left, cars on the right, people, and those who come ashore, cars and people. */
    readonly file: number,
    /** Corners of its way: u and w in turn. */
    readonly path: readonly number[],
    readonly gate: number,
    readonly long: number,
  ) {
    this.rest = length(path);
  }

  get walks(): boolean {
    return this.file === 2 || this.file === 4;
  }
}

/** Cuts the corners of a way, so that a car gets round them. */
function round(p: readonly number[], r: number): number[] {
  const out = [p[0]!, p[1]!];
  for (let k = 2; k + 2 < p.length; k += 2) {
    const [x, y] = [p[k]!, p[k + 1]!];
    const [ax, ay, bx, by] = [p[k - 2]! - x, p[k - 1]! - y, p[k + 2]! - x, p[k + 3]! - y];
    const [a, b] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
    const [f, g] = [Math.min(r, a / 2) / a, Math.min(r, b / 2) / b];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const [m, n] = [(1 - t) * (1 - t) * f, t * t * g];
      out.push(x + ax * m + bx * n, y + ay * m + by * n);
    }
  }
  out.push(p[p.length - 2]!, p[p.length - 1]!);
  return out;
}

function length(p: readonly number[], from = 0): number {
  let d = 0;
  for (let k = from + 2; k < p.length; k += 2) d += Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
  return d;
}

export interface Around {
  x: number;
  z: number;
  r: number;
}

export class Boarding {
  readonly movers: Mover[] = [];
  /** Those who have left with a ship, and where they stood. */
  private readonly away: { loan: Loan; berth: Berth }[] = [];
  /** So many ships have let somebody off, for the luck of the next one. */
  private landed = 0;
  private look = 0;
  private readonly at = { u: 0, w: 0, du: 0, dw: 0 };
  private readonly own = new Box();
  private readonly other = new Box();
  private readonly others: Box[] = [];

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly traffic: Traffic,
  ) {}

  /** Has a ship to wait for somebody who is on the ramp? */
  waits(s: Ship): boolean {
    if (s.berth === null || s.left > OPEN) return false;
    for (const m of this.movers) if (m.ship === s && (m.rest - (m.exit ? m.gate : 0)) / (m.walks ? STEP : DRIVE) + SHUT + SPARE - 1 > s.left) return true;
    return false;
  }

  update(dt: number, ships: readonly Ship[], shut: (id: number) => boolean, env: Around): void {
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.5;
      for (const s of ships) if (s.obj) this.call(s, shut);
      this.settle(ships);
    }
    // Those in front go first, so that the ones behind know how far they may go.
    this.movers.sort((a, b) => a.rest - b.rest);
    for (let k = 0; k < this.movers.length; k++) {
      const m = this.movers[k]!;
      if (this.move(m, k, ships, shut, dt, env)) continue;
      this.movers.splice(k--, 1);
    }
  }

  /** Something has been eaten: its place in the city stays empty. */
  lose(m: Mover): void {
    if (m.fall < 0 && m.loan) this.world.forfeit(m.loan);
    this.movers.splice(this.movers.indexOf(m), 1);
  }

  /** The next ones, when a ship is coming or has let everybody off. */
  private call(s: Ship, shut: (id: number) => boolean): void {
    const b = s.berth === null ? (s.way > 0 ? s.route.to : s.route.from) : s.berth === s.route.from.id ? s.route.from : s.route.to;
    if (b.sea || shut(b.id) || s.left === Infinity || Math.hypot(s.obj!.x - b.x, s.obj!.z - b.z) > SIGHT) return;
    // Of a real city the land may still be on its way. Until it has come nobody goes anywhere.
    if (!this.world.plan.here(b.x - REACH, b.z - REACH, b.x + REACH, b.z + REACH)) return;
    const cars = s.berth !== null && s.left <= OPEN;
    let folk = this.movers.filter((m) => m.walks && m.berth === b).length;
    // Nor while nobody is close enough for the quay to be there.
    const edge = place(b, GATE, 0);
    if (!this.world.chunkAt(edge.x, edge.z)) return;
    const { x: fx, z: fz } = place(b, YARD / 2, 0);
    const near = Math.ceil(-YARD / CH);
    const found: [Obj, number, number][] = [];
    for (let i = -near; i <= near; i++) {
      for (let j = -near; j <= near; j++) {
        for (const o of this.world.chunkAt(fx + i * CH, fz + j * CH)?.objs ?? []) {
          // What only the season has put there stays.
          if (!o || o.state !== State.Still || o.index >= o.chunk!.data.items.length) continue;
          const u = (o.x - b.x) * b.dx + (o.z - b.z) * b.dz;
          const w = (o.z - b.z) * b.dx - (o.x - b.x) * b.dz;
          if (u > GATE - 2 || u < YARD || Math.abs(w) > 24) continue;
          // On a quay with a separate exit, passers-by on that side neither board nor
          // count as a queue. The way ashore still has to be clear.
          if (b.queueSide && o.arch.cat === 'people' && w * b.queueSide < 0) continue;
          found.push([o, u, w]);
        }
      }
    }
    if (s.berth === null) s.full = true;
    else if (s.full && s.ramp === 1) {
      s.full = false;
      // Whoever only sees it now has missed that.
      if (s.left > LAY - SHUT - 1.5) this.unload(s, b, found);
    }
    found.sort((p, q) => q[1] - p[1]);
    for (const [o, u, w] of found) {
      const side = w < 0 ? -1 : 1;
      if (QUEUE.has(o.arch.key)) {
        if (!cars || Math.abs(w) > 6.5) continue;
        // The same end for all, or those behind would not know how far they may go.
        const path = [u, w, GATE - 3, w, SPAN - 1.4, side * LANE, INSIDE + LONGEST / 2, side * LANE];
        // Too late for this one.
        if (length(path) / DRIVE + SPARE > s.left - SHUT) continue;
        this.movers.push(new Mover(o, this.borrow(o), b, side < 0 ? 0 : 1, path, length(path, 2) + o.arch.d / 2 + 1.5, o.arch.d + 1.8));
      } else if (o.arch.cat === 'people' && o.act !== Act.Sit && folk < FOLK && Math.abs(w) > LINE + 0.5 && Math.abs(w) < WAIT) {
        // Whoever is only here by day has something to do on the pier.
        if (o.chunk!.data.items[o.index]!.folk?.day) continue;
        const path = [u, w, u, side * LINE, SPAN - 0.6, side * LINE, SPAN - 0.6, side * EDGE, INSIDE + 0.5, side * EDGE];
        if (toBridge(u, w) > WALK || this.barred(found, o, u, w, side)) continue;
        folk++;
        this.movers.push(new Mover(o, this.borrow(o), b, 2, path, length(path, 4), 0.9));
      }
    }
  }

  /** Those who came with the ship set out, on the side where nobody waits. Without a free way to the road they stay out of sight. */
  private unload(s: Ship, b: Berth, found: readonly [Obj, number, number][]): void {
    const { world, traffic } = this;
    const luck = hash(world.seed ^ 0xfe22, b.id, this.landed++);
    const end = place(b, ROAD, 0);
    const ends = traffic.entry(end.x, end.z, ARCH.van.d);
    const entry = ends ?? traffic.goingPast(b.x + b.dz * KEEP, b.z - b.dx * KEEP, -b.dx, -b.dz, ARCH.van.d);
    if (!entry) return;
    // Whoever stands too far away to go aboard is in nobody's way.
    const crowd = (side: number): boolean => found.some(([o, u, w]) => o.arch.cat === 'people' && o.act !== Act.Sit && w * side > LINE && w * side < WAIT && toBridge(u, w) <= WALK) || this.movers.some((m) => m.berth === b && m.walks && (m.obj.z - b.z) * b.dx * side > (m.obj.x - b.x) * b.dz * side);
    const first = luck & 1 ? 1 : -1;
    const at = (x: number, z: number): [number, number] => [(x - b.x) * b.dx + (z - b.z) * b.dz, (z - b.z) * b.dx - (x - b.x) * b.dz];
    let [cars, folk] = [false, false];
    for (const side of [first, -first]) {
      if (crowd(side)) continue;
      const [tx, tz, dx, dz] = traffic.lane(entry, ARCH.van.w);
      const [tu, tw] = at(tx, tz);
      const [bu, bw] = at(tx - dx * 9, tz - dz * 9);
      const out = ends ? [Math.max(ROAD + 5, bu + 3), side * PAST] : [GATE_ROAD, side * PAST, GATE_ROAD, -KEEP];
      const way = round([INSIDE + 5, side * LANE, TURN, side * LANE, TURN, side * PAST, ...out, bu, bw, tu, tw], 3.6);
      if (!cars && this.free(b, way, 1.1)) {
        cars = true;
        const n = CARS[0] + ((luck >>> 3) % (CARS[1] - CARS[0] + 1));
        let deep = 0;
        for (let k = 0; k < n; k++) {
          const arch = ARCH[DRIVEN[(luck >>> (5 + k * 2)) & 3]!];
          deep += arch.d / 2;
          const o = world.spawn(arch, b.x, b.z, 0, 1, 1, 1, PAINT[(luck >>> (12 + k * 3)) % PAINT.length]! & ~7, State.Driven);
          o.lean = 0;
          o.riders = 1 + ((luck >>> (20 + k)) & 1);
          this.ashore(s, b, o, 3, [INSIDE + 5 + deep, side * LANE, ...way.slice(2)], arch.d + 1.8, { ...entry, side: 0 });
          deep += arch.d / 2 + 1.8;
        }
      }
      // There may be a lamp or a bench on the pavement: then a little further on.
      for (let s0 = entry.s - 8; !folk && s0 < entry.s + 6; s0 += 2) {
        const [px, pz] = ride(entry.line, entry.dir, s0, walkAt(entry.line));
        const [qx, qz] = ride(entry.line, entry.dir, s0, -walkAt(entry.line));
        // Of a road that goes past the pavement on this side of it: nobody crosses the road.
        const right = ends ? at(px, pz)[1] * side > at(qx, qz)[1] * side : at(px, pz)[0] > at(qx, qz)[0];
        const [ku, kw] = right ? at(px, pz) : at(qx, qz);
        const path = [INSIDE + 1, side * EDGE, SPAN - 0.6, side * EDGE, SPAN - 0.6, side * LINE, ends ? ROAD + 7 : ku, side * LINE, ku, kw];
        if (!this.free(b, path, 0.32)) continue;
        folk = true;
        const n = FEW[0] + ((luck >>> 9) % (FEW[1] - FEW[0] + 1));
        for (let k = 0; k < n; k++) {
          const o = world.spawn(ARCH.person, b.x, b.z, 0, 1, 0.9 + 0.03 * k, 1, CLOTHES[(luck >>> (k * 3)) % CLOTHES.length]!, State.Driven);
          o.look = hash(luck, k, 7);
          cast(o, world.cutter.areaAt(end.x, end.z) ?? 'suburbs', world.night, undefined, false, world.weather.cold);
          o.lean = 0;
          this.ashore(s, b, o, 4, [INSIDE + 1 + k * 1.3, ...path.slice(1)], 1.1, { ...entry, s: s0, side: right ? entry.dir : -entry.dir });
        }
      }
    }
  }

  /** `gate` is what is left of its way once it is off the ramp and out of the way of the others. */
  private ashore(s: Ship, b: Berth, o: Obj, file: number, path: readonly number[], long: number, exit: Exit): void {
    let k = 0;
    while (k + 2 < path.length && (Math.abs(path[k + 1]!) < LINE - 0.1 || path[k]! > SPAN)) k += 2;
    const m = new Mover(o, null, b, file, path, length(path, k) - (file === 3 ? 3 : 0), long);
    m.exit = exit;
    m.on = true;
    m.ship = s;
    this.spot(m);
    o.setYaw(Math.atan2(this.at.du * b.dx - this.at.dw * b.dz, this.at.du * b.dz + this.at.dw * b.dx));
    this.put(m, 0);
    this.movers.push(m);
  }

  /** Is there nothing on the pier that somebody so wide would run into on this way? */
  private free(b: Berth, p: readonly number[], r: number): boolean {
    for (let k = 2; k < p.length; k += 2) {
      const far = Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
      for (let d = 0; d < far; d += 0.8) {
        const u = p[k - 2]! + ((p[k]! - p[k - 2]!) * d) / far;
        const { x, z } = place(b, u, p[k - 1]! + ((p[k + 1]! - p[k - 1]!) * d) / far);
        // The ground itself slopes off beside the wall of a quay, but its deck does not.
        if (u < SPAN && (this.world.solids.hit(x, z, r) || this.world.land.surface(x, z) <= WATER)) return false;
      }
    }
    return true;
  }

  private borrow(o: Obj): Loan {
    o.state = State.Driven;
    o.idle = false;
    o.act = Act.Free;
    o.lean = 0;
    return this.world.lend(o);
  }

  /** Is there something between somebody and the line? */
  private barred(found: readonly [Obj, number, number][], o: Obj, u: number, w: number, side: number): boolean {
    const far = Math.abs(w);
    return found.some(([q, a, c]) => {
      if (q === o || q.arch.cat === 'people') return false;
      const off = c * side;
      const r = q.reach + 0.35;
      return off > LINE - r && off < far + r && Math.abs(a - u) < r;
    });
  }

  /** One step. False when it is no longer on its way. */
  private move(m: Mover, k: number, ships: readonly Ship[], shut: (id: number) => boolean, dt: number, env: Around): boolean {
    const o = m.obj;
    if (m.fall >= 0) return this.drop(m, dt);
    const closed = shut(m.berth.id);
    const top = m.walks ? STEP : DRIVE;
    // On the ramp there is only one way, and that is aboard or ashore.
    if (m.walks && o.y < 0.05 && Math.hypot(o.x - env.x, o.z - env.z) < env.r + 5 && this.people.startle(o)) {
      if (m.loan) this.world.forfeit(m.loan);
      return false;
    }
    if (m.exit && m.rest < m.gate) m.ship = null;
    if (!m.on && !closed && m.rest - m.gate < 0.3) {
      for (const s of ships) {
        if (!s.obj || s.berth !== m.berth.id || s.ramp < 1 || s.left === Infinity || (!m.walks && (s.left > OPEN || this.landing(m.berth))) || m.rest / top + SPARE >= s.left - SHUT) continue;
        m.on = true;
        m.ship = s;
        break;
      }
    }
    if (m.ship && (closed || m.ship.lost || (m.ship.obj && m.ship.berth !== m.berth.id))) {
      // The ship or the bridge to it is gone, and whoever was on it falls.
      if (m.loan) this.world.forfeit(m.loan);
      m.fall = 0;
      return this.drop(m, dt);
    }
    // Nobody looks any more, and the ship is only a number again. They are aboard.
    if (m.ship && !m.ship.obj) return this.vanish(m);
    let to = m.on ? 0 : m.gate;
    for (let i = k - 1; i >= 0; i--) {
      const q = this.movers[i]!;
      if (q.berth !== m.berth) continue;
      const beside = q.file + m.file === 1 && q.on && q.rest > ROUND;
      if (q.file !== m.file && !beside) continue;
      to = Math.max(to, q.rest + (q.long + m.long) / 2);
    }
    const room = m.rest - to;
    // Nobody drives into the hole.
    const { at } = this;
    this.spot(m);
    const ahead = place(m.berth, at.u + at.du * (m.long / 2 + 2), at.w + at.dw * (m.long / 2 + 2));
    const barred = m.exit ? this.yields(m) : !m.walks && this.close(m, k);
    const held = barred || Math.hypot(ahead.x - env.x, ahead.z - env.z) < env.r + 2.5;
    if (m.exit && !m.walks) {
      m.waited = m.v < 0.1 && (barred || m.rest < 0.25) ? m.waited + dt : 0;
      // The way does not get free any more. It stays there, and the traffic sees to it like to any other wreck.
      if (m.waited > PATIENCE && !m.ship) {
        this.world.abandon(o);
        return false;
      }
    }
    const want = held || room <= 0 ? 0 : Math.min(top, Math.sqrt(2 * PULL * room));
    m.v = want < m.v ? Math.max(want, m.v - PULL * 3 * dt) : Math.min(want, m.v + PULL * dt);
    m.rest -= Math.min(m.v * dt, Math.max(0, room));
    if (m.exit) {
      const { exit: e } = m;
      // From here on it is one of many. While there is no room it waits.
      if (m.rest < 0.25 && (e.side === 0 ? this.traffic.join(o, e, m.v) : this.people.onward(o, e.line, e.side, e.dir, e.dir > 0 ? e.s : e.line.length - e.s))) return false;
    } else if (m.rest <= 0.01) return this.vanish(m);
    if (m.v > 0) this.put(m, dt);
    return true;
  }

  /** It is inside the ship. False, because it is no longer on its way. */
  private vanish(m: Mover): boolean {
    if (m.loan) this.away.push({ loan: m.loan, berth: m.berth });
    this.world.destroy(m.obj);
    return false;
  }

  /** Are there still cars on their way ashore? */
  private landing(b: Berth): boolean {
    return this.movers.some((m) => m.exit && !m.walks && m.ship && m.berth === b);
  }

  /** Does somebody who comes ashore have to wait: people for the cars, and cars for the traffic at the end of the road? */
  private yields(m: Mover): boolean {
    if (m.walks) return this.at.u > INSIDE && this.landing(m.berth);
    // Only what is in front counts, or it would wait for those who wait behind it.
    const { own, others, world } = this;
    cover(m.obj, own);
    const look = 0.2 + (m.v * m.v) / (PULL * 12);
    const to = own.hd + 0.1 + look;
    own.x += own.fx * to;
    own.z += own.fz * to;
    own.hd = look;
    own.hw += 0.1;
    others.length = 0;
    this.traffic.nearby(own.x, own.z, own.hd + own.hw, (g) => g instanceof Mover, others);
    return others.some((b) => depth(own, b) > 0) || (m.ship === null && world.solids.hit(own.x, own.z, 0.7) !== null);
  }

  /** There is nothing below it any more. Down it goes, to the pier or the water. False when it has got there. */
  private drop(m: Mover, dt: number): boolean {
    const o = m.obj;
    const { world } = this;
    // Whatever is heavy falls into the water by the rules of the water.
    if (!m.walks && world.land.ground(o.x, o.z) < world.land.tide(o.x, o.z) && world.open(o.x, o.z)) {
      world.abandon(o);
      return false;
    }
    m.fall += 9.8 * dt;
    o.y = Math.max(0, o.y - m.fall * dt);
    if (o.y > 0) {
      world.stage.moved(o);
      return true;
    }
    o.setYaw(Math.atan2(2 * (o.qx * o.qz + o.qw * o.qy), 1 - 2 * (o.qx * o.qx + o.qy * o.qy)));
    world.stage.moved(o);
    if (!m.walks || !this.people.startle(o)) world.abandon(o);
    return false;
  }

  /** Where lanes meet: would it touch one of those who go first? The one in front of all never waits, so all get on. */
  private close(m: Mover, k: number): boolean {
    const { own, other } = this;
    for (let i = 0; i < k; i++) {
      const q = this.movers[i]!;
      if (q.walks || q.berth !== m.berth) continue;
      cover(m.obj, own);
      own.hw += 0.2;
      own.hd += 0.2;
      // The way it needs to become as slow as the other one.
      const way = 0.3 + Math.max(0, m.v * m.v - q.v * q.v) / (PULL * 6);
      own.x += own.fx * way;
      own.z += own.fz * way;
      if (depth(own, cover(q.obj, other)) > 0) return true;
    }
    return false;
  }

  /** Where it is on its way, and in which direction it goes. */
  private spot(m: Mover): void {
    const p = m.path;
    const { at } = this;
    let left = m.rest;
    let k = p.length - 2;
    for (; k > 2; k -= 2) {
      const d = Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
      if (left <= d) break;
      left -= d;
    }
    const du = p[k]! - p[k - 2]!;
    const dw = p[k + 1]! - p[k - 1]!;
    const d = Math.hypot(du, dw) || 1;
    at.du = du / d;
    at.dw = dw / d;
    at.u = p[k]! - at.du * left;
    at.w = p[k + 1]! - at.dw * left;
  }

  private put(m: Mover, dt: number): void {
    const o = m.obj;
    const b = m.berth;
    const { at, world } = this;
    this.spot(m);
    const { x, z } = place(b, at.u, at.w);
    o.x = x;
    o.z = z;
    // It turns gently, however sharp the corner is.
    const goal = Math.atan2(at.du * b.dx - at.dw * b.dz, at.du * b.dz + at.dw * b.dx);
    const now = Math.atan2(2 * (o.qx * o.qz + o.qw * o.qy), 1 - 2 * (o.qx * o.qx + o.qy * o.qy));
    const off = Math.atan2(Math.sin(goal - now), Math.cos(goal - now));
    const turn = (m.walks ? 5 : m.v * 0.45) * dt;
    const yaw = now + clamp(off, -turn, turn);
    const foot = place(b, SPAN - 3, 0);
    const pier = world.land.surface(foot.x, foot.z);
    const half = m.walks ? 0 : o.arch.d * 0.35;
    const front = height(at.u + at.du * half, pier);
    const back = height(at.u - at.du * half, pier);
    if (at.u + half < SPAN) o.y = 0;
    else o.y = (front + back) / 2 - world.land.surface(x, z);
    if (half > 0) tilt(o, yaw, Math.atan2(front - back, half * 2));
    else o.setYaw(yaw);
    m.vx = m.v * Math.sin(yaw);
    m.vz = m.v * Math.cos(yaw);
    world.stage.moved(o);
  }

  /** What nobody sees is put in order: others wait where those stood who have left. Not while a ship is there, or they would be in the way. */
  private settle(ships: readonly Ship[]): void {
    const busy = (b: Berth): boolean => ships.some((s) => s.obj && s.left !== Infinity && Math.hypot(s.obj.x - b.x, s.obj.z - b.z) < SIGHT);
    for (let k = this.movers.length - 1; k >= 0; k--) {
      const m = this.movers[k]!;
      const o = m.obj;
      if ((m.on && (!m.exit || m.ship)) || !this.world.hidden(o.x, o.z, o.reach, o.arch.h)) continue;
      // Its place may have been filled again in the meantime. Otherwise it has missed the ship, and goes back.
      if (m.loan && this.world.lends(m.loan)) {
        if (busy(m.berth)) continue;
        this.away.push({ loan: m.loan, berth: m.berth });
      }
      this.world.destroy(o);
      this.movers.splice(k, 1);
    }
    for (let k = this.away.length - 1; k >= 0; k--) {
      const { loan, berth } = this.away[k]!;
      if (busy(berth) || this.movers.some((m) => m.berth === berth)) continue;
      if (this.world.restore(loan)) this.away.splice(k, 1);
    }
  }
}

const PLACE = { x: 0, z: 0 };

/** Out of the frame of a berth. The answer is only good until the next call. */
function place(b: Berth, u: number, w: number): Readonly<typeof PLACE> {
  PLACE.x = b.x + b.dx * u - b.dz * w;
  PLACE.z = b.z + b.dz * u + b.dx * w;
  return PLACE;
}

/** How high the way is: over the pier, up the link span and the ramp, and into the ship. */
function height(u: number, pier: number): number {
  if (u < SPAN) return pier;
  const lip = pier + 1.05;
  if (u < LIP) return pier + 0.1 + ((u - SPAN) / (LIP - SPAN)) * 0.95;
  return u < HINGE ? lip + ((u - LIP) / (HINGE - LIP)) * (SILL - lip) : SILL;
}

/** Turns something so that its front looks along `yaw`, raised by `up`. */
export function tilt(o: Obj, yaw: number, up: number): void {
  const sy = Math.sin(yaw / 2);
  const cy = Math.cos(yaw / 2);
  const sx = Math.sin(-up / 2);
  const cx = Math.cos(-up / 2);
  o.qx = cy * sx;
  o.qy = sy * cx;
  o.qz = -sy * sx;
  o.qw = cy * cx;
}
