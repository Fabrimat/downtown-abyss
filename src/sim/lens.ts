/**
 * What the camera sees. The renderer places its camera with this, and the simulation asks
 * it before anything is added to or taken from the city: that only happens out of sight.
 *
 * Callers speak in ground space. The lens knows the land and does the lifting.
 */
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { cover, frame, type Box, type Edges, type Spot } from './framing';
import { STEEPEST, type Terrain } from './terrain';

/** Heights between which the view opens up, how far the camera tilts then, and how much further away it goes. */
const LOW = 10;
const HIGH = 70;
const TILT = 0.3;
const PULL = 0.5;
/** No land further away than this is ever loaded. */
const FARTHEST = 380;
/** What the player can choose from: how many times the plain distance the camera stands away. */
export const ZOOM = { min: 0.9, max: 1.6, usual: 1.15 } as const;
/** The choice never takes the camera further out than this, or the haze would reach the hole. */
const AWAY = 270;
/** For an event the camera goes no further out than so many times the plain distance. */
const LOST = 3;
/**
 * For a landmark it goes back, looks further ahead and turns a little towards the front, by so much at most. The turn
 * is small, or the controls would feel turned as well. Of a front further behind than `BEHIND` it shows nothing: from
 * the first of the two angles on it turns less, and from the second not at all.
 */
const TIP = 0.2;
const YAW = 0.22;
const BEHIND = [1.7, 2.4] as const;
/**
 * It only does so when the building and the hole fit well together: the hole keeps at least the share `SPECK` of the
 * shorter side of the picture, and the building fills no more than the share `FULL` of it. Once it is there it stays
 * until that is missed by the factor `SLACK`, and then does not go again for `REST` seconds.
 */
const SPECK = 0.05;
const FULL = 0.45;
const SLACK = 1.12;
const REST = 3;
/** It never goes further out for one than this: beyond, the land ends in the picture. */
const VISTA = 330;
/** How fast it gets there, per second. It starts and stops gently. */
const GLIDE = 1.2;
/** The part of the picture, from its middle, that nothing of the interface covers. */
const FREE = { side: 0.95, up: { wide: 0.84, tall: 0.72 }, down: { wide: 0.84, tall: 0.76 } } as const;
/** The part in which the hole stays there, well away from all cards and buttons. */
const CALM = { side: { wide: 0.42, tall: 0.75 }, up: 0.5, down: { wide: 0.45, tall: 0.5 } } as const;

/**
 * What stands between the camera and the hole opens in a round porthole, but only the things that
 * really cover the hole: see curtain.ts in the renderer. The shader of the city and the test that
 * walks through it both take their numbers from here.
 */
export const PORT = {
  /**
   * So many metres of ground are free around a hole with a radius of 1 m, for there are the next
   * bites, and less around a larger one. The porthole fades out over so many more. All that only
   * when the hole is covered completely: at a corner, where half of it can be seen, so can the ground.
   */
  ground: 1.7,
  fade: 1.6,
  /** The hole itself is always free, in a circle of so many radii and so many metres more, and `brink` metres in which that fades. */
  core: 1.04,
  rim: 0.35,
  /**
   * Nothing closer to the camera than the first part of the way to the hole is drawn, and everything
   * beyond the second. What comes that close is left out as a whole before, see curtain.ts.
   */
  clear: 0.12,
  whole: 0.14,
  /** The same for things that are open. The step is short, because a wide one turns a tower into a veil. */
  past: 0.5,
  beyond: 0.53,
  /**
   * Narrow things, whose `porthole` in veil.ts is below `narrow`, open only for the share `screen`, and
   * only over the hole and `brink` metres around it: many of them are the next bite. Long ones such as
   * the roof of a platform open like a building, once they can hide a hole of so many times this size.
   */
  narrow: 8,
  brink: 0.8,
  screen: 0.7,
  longFrom: 2.5,
  longTo: 4,
  /** Whatever is this close to the ground around the hole stays whole: radii and metres along the line of sight, and the metres on which that fades. */
  low: 0.55,
  floor: 0.6,
  soft: 1,
  /** Nothing lower than this above the land is cut. */
  above: 0.6,
  /**
   * Crowns of trees open around the hole whether they cover it or not, so that it, the ground round it and the next
   * bites are seen: clear in so many radii and at least so many metres, faded out at so many radii and at least so
   * many metres further.
   */
  leaves: 1.6,
  leavesLeast: 2.5,
  leavesEnd: 2,
  leavesSoft: 0.8,
} as const;

/** Radius of the opening in the crowns where it is clear and where it ends, for a hole of radius `r`. */
export function leaves(r: number, out: Port = [0, 0]): Port {
  out[0] = Math.max(PORT.leavesLeast, r * PORT.leaves);
  out[1] = Math.max(out[0] + PORT.leavesSoft, r * PORT.leavesEnd);
  return out;
}
/** Radius of the porthole at the hole where it is clear and where it ends. */
export type Port = [clear: number, fade: number];

/** The porthole for a hole of radius `r`. `need` is 0 when it only peeps out behind a corner, and 1 when it is covered completely. */
export function porthole(r: number, need: number, out: Port = [0, 0]): Port {
  const less = need / Math.sqrt(Math.max(1, r));
  out[0] = r * PORT.core + PORT.rim + (PORT.ground - PORT.rim) * less;
  out[1] = out[0] + lerp(PORT.brink, PORT.fade, need);
  return out;
}

interface Subject {
  x: number;
  z: number;
  r: number;
  vx: number;
  vz: number;
}

export class Lens {
  /** Camera position in metres, looking down by `pitch`, and north but for `yaw`: a little to the west when that is above 0. */
  x = 0;
  y = 30;
  z = 0;
  pitch = 1;
  yaw = 0;
  /** Vertical field of view in degrees. */
  fov = 40;
  dist = 30;
  /** How far out the player wants the camera, see ZOOM, and where it is on its way there. */
  wish: number = ZOOM.usual;
  private zoom: number = ZOOM.usual;
  /** Something large goes on nearby that can be seen as a whole from so many metres away. 0 when there is nothing. */
  event = 0;
  /** So many metres further out the camera is because of that. */
  private extra = 0;
  /** A landmark close by that should be in the picture as a whole, or null. */
  sight: Box | null = null;
  /** How much of the way out it may go for that on this device, from 0 to 1. More city in the picture is more to draw. */
  reach = 1;
  /** How far the camera is from its usual place because of it, along its own axes, how much less it looks down, how far it is turned, and how fast that changes. */
  private readonly off = { x: 0, y: 0, z: 0, tip: 0, yaw: 0 };
  private readonly drift = { x: 0, y: 0, z: 0, tip: 0, yaw: 0 };
  private readonly aim = { x: 0, y: 0, z: 0, tip: 0, yaw: 0 };
  /** Does all of the landmark fit into the picture with the hole? If not, the camera stays where it always is. */
  suits = false;
  private rest = 0;
  /** Height of the land under the hole, as the camera follows it. */
  lift = 0;
  /** 0 on low land, 1 high up on a mountain. The camera moves back and looks further out over the land. */
  climb = 0;
  /** Radius around the hole that holds the whole visible ground. Larger where the land falls away. */
  range = 60;
  /** The same if the land were level. */
  near = 60;
  /** Nobody is looking until the first frame, for example in most tests. */
  open = false;
  private r = 1;
  private leadX = 0;
  private leadZ = 0;
  private tanY = 0.4;
  private tanX = 0.4;
  private sin = 0;
  private cos = 1;
  private east = 1;
  private south = 0;

  constructor(private readonly land: Terrain | null = null) {}

  /** Jumps to a subject instead of gliding there. */
  cut(h: Subject): void {
    this.zoom = this.wish;
    this.extra = 0;
    for (const v of [this.off, this.drift, this.aim]) v.x = v.y = v.z = v.tip = v.yaw = 0;
    this.sight = null;
    this.suits = false;
    this.rest = 0;
    this.r = h.r;
    this.leadX = this.leadZ = 0;
    this.lift = this.ground(h.x, h.z);
    this.climb = smoothstep(LOW, HIGH, this.lift);
  }

  /** Takes the distance the player asks for at once. The city out there has to be loaded right away. */
  jump(): void {
    this.zoom = this.wish;
  }

  private ground(x: number, z: number): number {
    return this.land ? this.land.surface(x, z) : 0;
  }

  /** Follows the hole. `orbit` is extra distance for the title screen, `punch` a short push forward. */
  follow(h: Subject, dt: number, aspect: number, orbit = 0, punch = 0): void {
    this.open = true;
    this.r += (h.r - this.r) * (dt > 0 ? damp(2.2, dt) : 1);
    const k = dt > 0 ? damp(2.4, dt) : 1;
    this.leadX += (h.vx * 0.32 - this.leadX) * k;
    this.leadZ += (h.vz * 0.32 - this.leadZ) * k;
    this.lift += (this.ground(h.x, h.z) - this.lift) * (dt > 0 ? damp(6, dt) : 1);
    // Slowly, and always the same at the same place in the end.
    this.climb += (smoothstep(LOW, HIGH, this.lift) - this.climb) * (dt > 0 ? damp(1.1, dt) : 1);
    const portrait = clamp((1.25 - aspect) / 0.7, 0, 1);
    this.fov = lerp(36, 50, portrait);
    this.pitch = lerp(0.97, 1.05, portrait) - TILT * this.climb;
    // So slowly that the city out there is ready in time. A pause does not hurry it.
    if (dt > 0) this.zoom += (this.wish - this.zoom) * damp(0.7, dt);
    const plain = (23 + 5.0 * this.r) * lerp(1.05, 1.12, portrait) * (1 + PULL * this.climb);
    const usual = Math.min(plain * this.zoom, Math.max(plain, AWAY));
    // A small hole would be lost in a picture that is too large for it.
    if (dt > 0) this.extra += (Math.max(0, Math.min(this.event, plain * LOST) - usual) - this.extra) * damp(0.9, dt);
    const dist = (this.dist = (usual + this.extra) * (1 + orbit) * (1 - punch * 0.035));
    // Always from the hole, on the land below it.
    const trail = (orbit > 0 ? dist * 0.17 * portrait : 0) - dist * 0.045;
    const half = (this.fov * Math.PI) / 360;
    this.tanY = Math.tan(half);
    this.tanX = this.tanY * aspect;
    if (dt > 0) this.lookAt(h, dt, dist, trail, portrait);
    const { off } = this;
    this.pitch -= off.tip;
    this.yaw = off.yaw;
    const south = (this.south = Math.sin(this.yaw));
    const east = (this.east = Math.cos(this.yaw));
    this.sin = Math.sin(this.pitch);
    this.cos = Math.cos(this.pitch);
    const above = this.sin * dist + off.y;
    const back = this.cos * dist + off.z;
    this.x = h.x + this.leadX + off.x * east + (trail + back) * south;
    this.y = this.lift + above;
    this.z = h.z + this.leadZ - off.x * south + (trail + back) * east;
    if (this.moved) this.dist = above * this.sin + back * this.cos;

    // Far corners of the visible ground, relative to the hole.
    const down = Math.max(0.2, this.pitch - half);
    const reach = above / Math.tan(down);
    const side = (above / Math.sin(down)) * Math.cos(half) * this.tanX;
    const north = reach - back + Math.abs(this.leadZ * east) + Math.abs(this.leadX * south);
    let far = Math.hypot(north, side + Math.abs(this.leadX * east) + Math.abs(this.leadZ * south) + Math.abs(off.x));
    // The hole can be at the upper edge then, with more to see on this side of it.
    if (this.moved) far = Math.max(far, Math.hypot(back - above / Math.tan(Math.min(1.5, this.pitch + half)), (above / Math.sin(this.pitch)) * this.tanX + Math.abs(off.x)));
    this.near = clamp(far + 6, 40, 300);
    this.range = this.land ? clamp(Math.max(far, this.farthest(h)) + 6, 40, FARTHEST) : this.near;
  }

  /** Is the camera away from its usual place because of a landmark? */
  get moved(): boolean {
    const { x, y, z, tip, yaw } = this.off;
    return Math.abs(x) + Math.abs(y) + Math.abs(z) + (Math.abs(tip) + Math.abs(yaw)) * 100 > 0.01;
  }

  /** Turns a direction on the screen into one on the map, so that right stays right while the camera is turned a little. */
  steer(way: { x: number; z: number }): void {
    const { x, z } = way;
    way.x = x * this.east + z * this.south;
    way.z = z * this.east - x * this.south;
  }

  private readonly points: number[] = [];
  private readonly spot: Spot = { x: 0, y: 0, z: 0 };

  /** The corners of a landmark from the hole, for a camera turned by `yaw`. */
  private turned(sight: Box, h: Subject, yaw: number): number[] {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const { points } = this;
    points.length = sight.points.length;
    for (let k = 0; k < points.length; k += 3) {
      const x = sight.points[k]! - h.x;
      const z = sight.points[k + 2]! - h.z;
      points[k] = x * cos - z * sin;
      points[k + 1] = sight.points[k + 1]! - this.lift;
      points[k + 2] = x * sin + z * cos;
    }
    return points;
  }

  /** Takes the camera towards the place from where the landmark and the hole can be seen together, or back again. */
  private lookAt(h: Subject, dt: number, dist: number, trail: number, portrait: number): void {
    const { sight, off, drift, aim, spot, tanX, tanY } = this;
    aim.x = aim.y = aim.z = aim.tip = aim.yaw = 0;
    this.rest -= dt;
    if (!sight) this.suits = false;
    else {
      const e: Edges = { side: tanX * FREE.side, up: tanY * lerp(FREE.up.wide, FREE.up.tall, portrait), down: tanY * lerp(FREE.down.wide, FREE.down.tall, portrait) };
      const free: Edges = { side: tanX * lerp(CALM.side.wide, CALM.side.tall, portrait), up: tanY * CALM.up, down: tanY * lerp(CALM.down.wide, CALM.down.tall, portrait) };
      // Never so much that the usual picture would have to move for it.
      const room = Math.min(h.r * 1.4 + 2, dist * 0.1);
      const place = (pitch: number, yaw: number): Spot => ({
        x: this.leadX * Math.cos(yaw) - this.leadZ * Math.sin(yaw),
        y: Math.sin(pitch) * dist,
        z: this.leadX * Math.sin(yaw) + this.leadZ * Math.cos(yaw) + trail + Math.cos(pitch) * dist,
      });
      // The further back, the more of the front.
      const far = smoothstep(1.02, 1.8, frame(this.turned(sight, h, 0), room, this.pitch, e, free, place(this.pitch, 0), spot) / dist);
      const front = Math.atan2(Math.sin(sight.front), Math.cos(sight.front));
      const tip = TIP * far;
      const yaw = clamp(front, -YAW, YAW) * (1 - smoothstep(BEHIND[0], BEHIND[1], Math.abs(front))) * far;
      const points = this.turned(sight, h, yaw);
      const pitch = this.pitch - tip;
      const usual = place(pitch, yaw);
      let away = frame(points, room, pitch, e, free, usual, spot);
      // Still further back when it would fill too much of the picture.
      const less = Math.sqrt((FULL * 4 * tanX * tanY) / cover(points, pitch, spot));
      if (less < 1) away = frame(points, room, pitch, { side: e.side * less, up: e.up * less, down: e.down * less }, free, usual, spot);
      const most = Math.min(VISTA * this.reach, h.r / (SPECK * Math.min(tanX, tanY)));
      const suits = away <= dist * 1.001 || (away <= most * (this.suits ? SLACK : 1) && (this.suits || this.rest <= 0));
      if (this.suits && !suits) this.rest = REST;
      this.suits = suits;
      if (suits) Object.assign(aim, { x: spot.x - usual.x, y: spot.y - usual.y, z: spot.z - usual.z, tip, yaw });
    }
    // A spring that does not swing, solved exactly: the same with many pictures per second and with few.
    const fade = Math.exp(-GLIDE * dt);
    for (const k of ['x', 'y', 'z', 'tip', 'yaw'] as const) {
      const d = off[k] - aim[k];
      const n = (drift[k] + GLIDE * d) * dt;
      off[k] = aim[k] + (d + n) * fade;
      drift[k] = (drift[k] - GLIDE * n) * fade;
    }
  }

  /** Distance from the hole to the farthest ground in the picture, along its upper and lower edges. */
  private farthest(h: Subject): number {
    let far = 0;
    for (let k = 0; k < 7; k++) {
      const up = k < 5 ? this.tanY : -this.tanY;
      const a = this.tanX * (k < 5 ? k / 2 - 1 : k * 2 - 11);
      const b = -this.cos - up * this.sin;
      const east = a * this.east + b * this.south;
      const south = b * this.east - a * this.south;
      const fall = this.sin - up * this.cos;
      const pace = Math.hypot(east, south);
      // No step can miss the land it would hit first, since no land is steeper than this.
      const least = fall + (this.land?.steepest ?? STEEPEST) * pace;
      let t = 0;
      for (let n = 0; n < 60 && t * pace < FARTHEST * 1.4; n++) {
        const gap = this.y - fall * t - this.ground(this.x + east * t, this.z + south * t);
        if (gap < 0.5) break;
        t += Math.max(gap / least, 1.5);
      }
      far = Math.max(far, Math.hypot(this.x + east * t - h.x, this.z + south * t - h.z));
    }
    return far;
  }

  /** Room for camera shake and for what moves between two frames. */
  get margin(): number {
    return 4 + this.dist * 0.05;
  }

  /** Is any part of something this wide and high, standing at (x, z), in the picture? */
  sees(x: number, z: number, reach: number, height: number, margin = 0): boolean {
    if (!this.open) return false;
    const y = this.ground(x, z);
    return this.seesBox(x, z, x, z, y, y + height, reach + margin);
  }

  /** The same for a block between two heights in the world. `margin` widens it in every direction. */
  seesBox(x0: number, z0: number, x1: number, z1: number, lo: number, hi: number, margin = 0): boolean {
    if (!this.open) return false;
    const { sin, cos, tanX, tanY, east, south } = this;
    const mx = margin * Math.sqrt(1 + tanX * tanX);
    const my = margin * Math.sqrt(1 + tanY * tanY);
    let left = true;
    let right = true;
    let above = true;
    let below = true;
    // Outside only if all corners are beyond the same edge of the picture.
    for (let k = 0; k < 8; k++) {
      const wx = (k & 1 ? x1 : x0) - this.x;
      const wz = (k & 4 ? z1 : z0) - this.z;
      const dx = wx * east - wz * south;
      const dy = (k & 2 ? hi : lo) - this.y;
      const dz = wx * south + wz * east;
      const depth = -dy * sin - dz * cos;
      const up = dy * cos - dz * sin;
      if (dx + depth * tanX > -mx) left = false;
      if (dx - depth * tanX < mx) right = false;
      if (up - depth * tanY < my) above = false;
      if (up + depth * tanY > -my) below = false;
    }
    return !(left || right || above || below);
  }
}
