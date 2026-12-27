/**
 * Who goes aboard a ferry: the cars that wait in their lanes, one after the other up the ramp, and the people who
 * stand around, along the edge of it. They belong to the plan of the city and are only borrowed. Whoever has left
 * with the ship stands there again once the place has been out of the picture, for the next sailing.
 *
 * All of it happens in the frame of a berth: `u` metres from its edge out to sea, and `w` to the side.
 */
import { clamp } from '../core/math';
import { ARCH } from './archetypes';
import { Box, cover, depth } from './boxes';
import type { Ship } from './carferries';
import { OPEN, SHUT } from './ferries';
import { Act } from './folk';
import type { Berth } from './plan/ferries';
import { CH, WATER } from './terrain';
import { State, type Loan, type Obj, type World } from './world';

/** How high the hinge of the ramp is. */
export const SILL = WATER + 4.2;
/** The link span begins here, and the ramp of the ship comes down on it. */
const SPAN = -9.6;
const LIP = -1;
const HINGE = 5.5;
/** Behind this there is a door, and nobody sees who comes in. */
const INSIDE = 13;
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
const FOLK = 10;
/** Metres per second. */
const DRIVE = 5;
const STEP = 1.6;
const PULL = 2;
/** So many seconds somebody has to have left over when they are let on. */
const SPARE = 5;
/** Metres from its berth at which people see it coming. */
const SIGHT = 120;

export class Mover {
  v = 0;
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
    readonly loan: Loan,
    readonly berth: Berth,
    /** Those with the same number follow each other: cars on the left, cars on the right, people. */
    readonly file: number,
    /** Corners of its way: u and w in turn. */
    readonly path: readonly number[],
    readonly gate: number,
    readonly long: number,
  ) {
    this.rest = length(path);
  }

  get walks(): boolean {
    return this.file === 2;
  }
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
  private readonly away: Pick<Mover, 'loan' | 'berth'>[] = [];
  private look = 0;
  private readonly at = { u: 0, w: 0, du: 0, dw: 0 };
  private readonly own = new Box();
  private readonly other = new Box();

  constructor(
    private readonly world: World,
    /** Lets somebody run away. */
    private readonly startle: (o: Obj) => unknown,
  ) {}

  /** Has a ship to wait for somebody who is on the ramp? */
  waits(s: Ship): boolean {
    if (s.berth === null || s.left > OPEN) return false;
    for (const m of this.movers) if (m.ship === s && m.rest / (m.walks ? STEP : DRIVE) + SHUT + SPARE - 1 > s.left) return true;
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
    if (m.fall < 0) this.world.forfeit(m.loan);
    this.movers.splice(this.movers.indexOf(m), 1);
  }

  /** The next ones, when a ship is coming or has let everybody off. */
  private call(s: Ship, shut: (id: number) => boolean): void {
    const b = s.berth === null ? (s.way > 0 ? s.route.to : s.route.from) : s.berth === s.route.from.id ? s.route.from : s.route.to;
    if (shut(b.id) || s.left === Infinity || Math.hypot(s.obj!.x - b.x, s.obj!.z - b.z) > SIGHT) return;
    const cars = s.berth !== null && s.left <= OPEN;
    let folk = this.movers.filter((m) => m.walks && m.berth === b).length;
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
          found.push([o, u, w]);
        }
      }
    }
    found.sort((p, q) => q[1] - p[1]);
    for (const [o, u, w] of found) {
      const side = w < 0 ? -1 : 1;
      if (o.arch === ARCH.car || o.arch === ARCH.van || o.arch === ARCH.truck) {
        if (!cars || Math.abs(w) > 6.5) continue;
        const path = [u, w, GATE - 3, w, SPAN - 1.4, side * LANE, INSIDE + ARCH.truck.d / 2, side * LANE];
        // Too late for this one.
        if (length(path) / DRIVE + SPARE > s.left - SHUT) continue;
        this.movers.push(new Mover(o, this.borrow(o), b, side < 0 ? 0 : 1, path, length(path, 2) + o.arch.d / 2 + 1.5, o.arch.d + 1.8));
      } else if (o.arch.cat === 'people' && o.act !== Act.Sit && folk < FOLK && Math.abs(w) > LINE + 0.5 && Math.abs(w) < 20) {
        const path = [u, w, u, side * LINE, SPAN - 0.6, side * LINE, SPAN - 0.6, side * EDGE, INSIDE + 0.5, side * EDGE];
        if (length(path) - length(path, 4) > WALK || this.barred(found, o, u, w, side)) continue;
        folk++;
        this.movers.push(new Mover(o, this.borrow(o), b, 2, path, length(path, 4), 0.9));
      }
    }
  }

  private borrow(o: Obj): Loan {
    o.state = State.Driven;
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
    // On the ramp there is only one way, and that is aboard.
    if (m.walks && o.y < 0.05 && Math.hypot(o.x - env.x, o.z - env.z) < env.r + 5 && this.startle(o)) {
      this.world.forfeit(m.loan);
      return false;
    }
    if (!m.on && !closed && m.rest - m.gate < 0.3) {
      for (const s of ships) {
        if (!s.obj || s.berth !== m.berth.id || s.ramp < 1 || s.left === Infinity || (!m.walks && s.left > OPEN) || m.rest / top + SPARE >= s.left - SHUT) continue;
        m.on = true;
        m.ship = s;
        break;
      }
    }
    if (m.ship && (closed || m.ship.lost || (m.ship.obj && m.ship.berth !== m.berth.id))) {
      // The ship or the bridge to it is gone, and whoever was on it falls.
      this.world.forfeit(m.loan);
      m.fall = 0;
      return this.drop(m, dt);
    }
    if (m.ship && !m.ship.obj) {
      // Nobody looks any more, and the ship is only a number again. They are aboard.
      this.away.push({ loan: m.loan, berth: m.berth });
      this.world.destroy(o);
      return false;
    }
    let to = m.on ? 0 : m.gate;
    for (let i = k - 1; i >= 0; i--) {
      const q = this.movers[i]!;
      if (q.file !== m.file || q.berth !== m.berth) continue;
      to = Math.max(to, q.rest + (q.long + m.long) / 2);
    }
    const room = m.rest - to;
    // Nobody drives into the hole.
    const { at } = this;
    this.spot(m);
    const ahead = place(m.berth, at.u + at.du * (m.long / 2 + 2), at.w + at.dw * (m.long / 2 + 2));
    const held = Math.hypot(ahead.x - env.x, ahead.z - env.z) < env.r + 2.5 || (!m.walks && this.close(m, k));
    const want = held || room <= 0 ? 0 : Math.min(top, Math.sqrt(2 * PULL * room));
    m.v = want < m.v ? Math.max(want, m.v - PULL * 3 * dt) : Math.min(want, m.v + PULL * dt);
    m.rest -= Math.min(m.v * dt, Math.max(0, room));
    if (m.rest <= 0.01) {
      this.away.push({ loan: m.loan, berth: m.berth });
      this.world.destroy(o);
      return false;
    }
    if (m.v > 0) this.put(m, dt);
    return true;
  }

  /** There is nothing below it any more. Down it goes, to the pier or the water. False when it has got there. */
  private drop(m: Mover, dt: number): boolean {
    const o = m.obj;
    const { world } = this;
    // Whatever is heavy falls into the water by the rules of the water.
    if (!m.walks && world.land.ground(o.x, o.z) < WATER && world.open(o.x, o.z)) {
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
    if (!m.walks || !this.startle(o)) world.abandon(o);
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
    world.stage.moved(o);
  }

  /** What nobody sees is put in order: others wait where those stood who have left. Not while a ship is there, or they would be in the way. */
  private settle(ships: readonly Ship[]): void {
    const busy = (b: Berth): boolean => ships.some((s) => s.obj && s.left !== Infinity && Math.hypot(s.obj.x - b.x, s.obj.z - b.z) < SIGHT);
    for (let k = this.movers.length - 1; k >= 0; k--) {
      const m = this.movers[k]!;
      const o = m.obj;
      if (m.on || !this.world.hidden(o.x, o.z, o.reach, o.arch.h)) continue;
      // Its place may have been filled again in the meantime. Otherwise it has missed the ship, and goes back.
      if (this.world.lends(m.loan)) {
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
