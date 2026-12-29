/**
 * How anything on wheels moves. The wheels at the back only roll along the body, the ones in front point to where
 * it goes. So nothing here is a function of time: whoever does not drive any distance does not move sideways and
 * does not turn. There is nothing in here about roads, cars or the city, so that every vehicle can use it.
 *
 * There are two ways to use it:
 *
 * - Somebody knows where the middle of the vehicle goes, along a line for example. `trail` then says where the
 *   nose points: the back follows like a trailer. `veer` gives a distance to the side of that line that changes
 *   along a smooth curve, as tight as the wheels and the speed allow.
 * - Or it drives freely: `roll` moves it along the curve that its front wheels give, forward or in reverse.
 *   `Turnabout` turns round in a road like that, in one curve or in three moves.
 *
 * Directions are x and z. To the right is (-fz, fx) when the nose points to (fx, fz), and right is positive.
 */
import { clamp } from '../core/math';

/** Where the middle of something is, and where its nose points to, with a length of 1. */
export interface Pose {
  x: number;
  z: number;
  fx: number;
  fz: number;
}

/** What matters of a vehicle when it steers. */
export interface Chassis {
  /** Metres from the middle back to the rear axle. */
  rear: number;
  /** Metres between the axles. */
  base: number;
  /** The tightest curve of the rear axle, as one over its radius. */
  curve: number;
}

/** How far the front wheels turn, in radians. */
export const LOCK = 0.7;
/** The rear axle is this share of the length behind the middle, and the front one as far in front of it. */
const AXLE = 0.3;
/** Sideways acceleration that a driver takes when changing lanes, in metres per second squared. */
const COMFORT = 2.2;
/** Metres to the side for each metre ahead, at most. */
const SLANT = 0.5;
/** Metres from its line at which it no longer aims for the line but for a point further along it. */
const AHEAD = 1.8;
/** How far the body leans for each metre per second squared to the side, and at most, in radians. */
const LEAN = 0.008;
const MOST = 0.03;

/** For something as long as this. */
export function chassis(length: number): Chassis {
  const rear = length * AXLE;
  const base = rear * 2;
  return { rear, base, curve: Math.tan(LOCK) / base };
}

/**
 * The middle has moved by (dx, dz): turns the nose so that the rear axle has only rolled along the body. This is
 * exact for a straight piece of any length, so it does not matter in how many steps a way is driven.
 */
export function trail(p: { fx: number; fz: number }, rear: number, dx: number, dz: number): void {
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d < 1e-7) return;
  const ux = dx / d;
  const uz = dz / d;
  const cos = p.fx * ux + p.fz * uz;
  // Straight back is no way to drag anything.
  if (cos < -0.999) return;
  const t = ((p.fx * uz - p.fz * ux) / (1 + cos)) * Math.exp(-d / rear);
  const q = 1 / (1 + t * t);
  const c = (1 - t * t) * q;
  const s = 2 * t * q;
  p.fx = ux * c + uz * s;
  p.fz = uz * c - ux * s;
}

/** How something is pulled by a vehicle in front of it. All in metres. */
export interface Hitch {
  /** From the middle of the vehicle in front back to its hook. */
  hook: number;
  /** From the hook to the axle behind it, and from the middle of what is pulled back to that axle. */
  bar: number;
  axle: number;
}

/** Further than this the two never fold together, in radians. */
export const FOLD = 1.05;
const FOLDED = Math.cos(FOLD);
const SINE = Math.sin(FOLD);

/** Straight behind the vehicle in front. */
export function couple(p: Pose, front: Pose, h: Hitch): void {
  p.fx = front.fx;
  p.fz = front.fz;
  hang(p, front, h);
}

/**
 * The vehicle in front has moved: what it pulls turns around the hook, and its wheels only roll. So in a bend they
 * take a tighter line than the vehicle in front, and the angle comes and goes with the metres driven, never with time.
 */
export function pull(p: Pose, front: Pose, h: Hitch): void {
  const d = h.bar - h.axle;
  trail(p, h.bar, front.x - front.fx * h.hook - p.x - p.fx * d, front.z - front.fz * h.hook - p.z - p.fz * d);
  // In reverse it folds up sooner or later, whoever drives. Before the corners touch it is pushed round.
  if (p.fx * front.fx + p.fz * front.fz < FOLDED) {
    const s = front.fx * p.fz - front.fz * p.fx < 0 ? -SINE : SINE;
    p.fx = front.fx * FOLDED - front.fz * s;
    p.fz = front.fz * FOLDED + front.fx * s;
  }
  hang(p, front, h);
}

function hang(p: Pose, front: Pose, h: Hitch): void {
  const d = h.bar - h.axle;
  p.x = front.x - front.fx * h.hook - p.fx * d;
  p.z = front.z - front.fz * h.hook - p.fz * d;
}

/** A distance to the side of a line, and how much it changes with every metre along it. */
export interface Drift {
  off: number;
  slope: number;
}

/** The tightest curve at this speed. */
function tightest(c: Chassis, v: number): number {
  return Math.min(c.curve * 0.8, COMFORT / Math.max(0.01, v * v));
}

/** Drives `ds` metres at a speed of `v` and gets closer to being `to` metres beside the line. */
export function veer(d: Drift, to: number, ds: number, v: number, c: Chassis): void {
  const e = to - d.off;
  if (ds <= 0 || (e === 0 && d.slope === 0)) return;
  if (Math.abs(e) < 0.004 && Math.abs(d.slope) < 0.004) {
    d.off = to;
    d.slope = 0;
    return;
  }
  const k = tightest(c, v);
  const far = Math.abs(e);
  // As slanted as it can still straighten up in time.
  const want = Math.sign(e) * Math.min(SLANT, Math.sqrt(2 * k * far) * 0.9, far / Math.max(AHEAD, ds));
  const was = d.slope;
  d.slope += clamp(want - was, -k * ds, k * ds);
  d.off += ((was + d.slope) / 2) * ds;
}

/** Where it ends up when it straightens up from now on. */
export function settle(d: Drift, v: number, c: Chassis): number {
  return d.off + (d.slope * Math.abs(d.slope)) / (2 * tightest(c, v));
}

/** Drives `ds` metres, negative in reverse, along a curve: one over the radius, positive to the right. */
export function roll(p: Pose, c: Chassis, ds: number, curve: number): void {
  const x = p.x - p.fx * c.rear;
  const z = p.z - p.fz * c.rear;
  const half = (ds * curve) / 2;
  const cos = Math.cos(half);
  const sin = Math.sin(half);
  const chord = curve === 0 ? ds : (2 * sin) / curve;
  // The way there points halfway between the old and the new direction.
  const mx = p.fx * cos - p.fz * sin;
  const mz = p.fz * cos + p.fx * sin;
  p.fx = mx * cos - mz * sin;
  p.fz = mz * cos + mx * sin;
  p.x = x + mx * chord + p.fx * c.rear;
  p.z = z + mz * chord + p.fz * c.rear;
}

/** Writes direction and lean into the rotation of an object. `bank` is positive when it leans to the right. */
export function tilt(o: { qx: number; qy: number; qz: number; qw: number }, yaw: number, bank: number): void {
  const [sy, cy] = [Math.sin(yaw / 2), Math.cos(yaw / 2)];
  const [sb, cb] = [Math.sin(bank / 2), Math.cos(bank / 2)];
  o.qx = sy * sb;
  o.qy = sy * cb;
  o.qz = cy * sb;
  o.qw = cy * cb;
}

/** How far a body leans at this speed while its nose turns by so many radians per second to the right: outwards. */
export function banked(v: number, turning: number): number {
  return clamp(-v * turning * LEAN, -MOST, MOST);
}

/** Metres of a front corner beyond the edge of the road while turning round. */
const VERGE = 0.6;
/** More moves than this, and there is no room to turn round. */
const MOVES = 3;
/** Metres that each move has at least, however narrow it is: whoever is stopped somewhere on the way needs more of them. */
const SHUNT = 0.6;

/** Turning round in a road, to the left, into the lane on the other side. */
export class Turnabout implements Pose {
  x = 0;
  z = 0;
  fx = 0;
  fz = 1;
  /** 1 forward, -1 in reverse. */
  gear: 1 | -1 = 1;
  /** How often it has changed that, plus one. */
  moves = 1;
  done = false;
  /** Metres to the right for each metre along the road in the new direction, once it is done. */
  slope = 0;
  /** Metres that it still backs up in its lane, to have room in front of it. */
  private back = 0;
  /** Metres since it last changed gear. */
  private since = 0;
  // The middle of the road, its direction when it started, and half of the width it may use.
  private mx = 0;
  private mz = 0;
  private ux = 0;
  private uz = 1;
  private half = 0;
  /** Middle of the road to the middle of the lane it wants to get into. */
  private lane = 0;
  private hw = 0;
  private hd = 0;
  private body: Chassis = { rear: 1, base: 2, curve: 0.3 };

  /** `middle` is on the middle of the road beside the vehicle and points to where it drives now. */
  start(from: Pose, middle: Pose, half: number, lane: number, wide: number, long: number, body: Chassis, back: number): void {
    this.lane = lane;
    this.x = from.x;
    this.z = from.z;
    this.fx = from.fx;
    this.fz = from.fz;
    this.mx = middle.x;
    this.mz = middle.z;
    this.ux = middle.fx;
    this.uz = middle.fz;
    this.half = half + VERGE;
    this.hw = wide / 2;
    this.hd = long / 2;
    this.body = body;
    this.back = back;
    this.gear = back > 0 ? -1 : 1;
    this.moves = 1;
    this.since = SHUNT;
    this.done = false;
  }

  copy(o: Turnabout): void {
    Object.assign(this, o);
  }

  /** Is that more than three moves? Backing up first does not count. */
  get cramped(): boolean {
    return this.moves > MOVES;
  }

  /** Something is in the way: on in the other direction. */
  shift(): void {
    this.back = 0;
    this.gear = this.gear > 0 ? -1 : 1;
    this.moves++;
    this.since = 0;
  }

  /** Drives some way. Stops where it changes gear, and returns the metres it has really driven. */
  step(ds: number): number {
    if (this.done) return 0;
    const { body } = this;
    if (this.back > 0) {
      const d = Math.min(ds, this.back);
      roll(this, body, -d, 0);
      this.back -= d;
      if (this.back <= 1e-6) {
        this.back = 0;
        this.gear = 1;
      }
      return d;
    }
    // Forward with the wheels to the left, back with the wheels to the right: the nose always goes round the same way.
    roll(this, body, ds * this.gear, -body.curve * this.gear);
    this.since += ds;
    const enough = this.since >= SHUNT;
    const along = this.fx * this.ux + this.fz * this.uz;
    const right = -this.fx * this.uz + this.fz * this.ux;
    const y = -(this.x - this.mx) * this.uz + (this.z - this.mz) * this.ux;
    const side = this.hw * Math.abs(along);
    if (this.gear > 0) {
      // The middle goes a little further to the left than the nose points.
      const lead = body.rear * body.curve;
      const ahead = along + right * lead;
      const over = right - along * lead;
      if (ahead < 0 && -over <= -ahead * SLANT) {
        this.done = true;
        this.slope = over / ahead;
      }
      // Not while it still points along the old direction: it is only on its way out of its lane.
      else if (enough && right < 0 && y + this.hd * right - side < -this.half) this.shift();
      // Back until the edge of the road, or until the rest of the curve leads into the lane.
    } else if (enough && (y - this.hd * right + side > this.half || (along < 0 && right > along * SLANT) || y - body.rear * right - (1 + along) / body.curve > -this.lane)) this.shift();
    return ds;
  }
}
