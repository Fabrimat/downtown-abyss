/**
 * What the camera sees. The renderer places its camera with this, and the simulation asks
 * it before anything is added to or taken from the city: that only happens out of sight.
 *
 * Callers speak in ground space. The lens knows the land and does the lifting.
 */
import { clamp, damp, lerp, smoothstep } from '../core/math';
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

/**
 * What stands between the camera and the hole is cut open in a round porthole. Around the hole it
 * leaves so many metres of ground free, and fades out over so many more: there are the next bites.
 * At the camera it is as wide as these parts of the distance, clear and faded out, so that a wall
 * right in front of the camera is gone altogether and never cut by the near plane. The shader of
 * the city and the test that walks through it both take their numbers from here.
 */
export const PORT = {
  ground: 1.5,
  fade: 2.2,
  eye: 0.55,
  end: 0.65,
  /** The hole itself is always free, in a circle of so many radii and so many metres more. */
  core: 1.22,
  rim: 0.5,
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
  /** Share of a building that stays as a trace, and the part of the way to the hole on which it appears. */
  trace: 0.08,
  traceFrom: 0.4,
  traceTo: 0.7,
  /** So many metres north of the rim nothing but the hole counts. */
  north: 2.5,
  /** Whatever is this close to the ground around the hole stays whole: radii and metres along the line of sight, and the metres on which that fades. */
  low: 0.55,
  floor: 0.6,
  soft: 1,
  /** Nothing lower than this above the land is cut, and everything closer to the camera than this is. */
  above: 0.6,
  close: 5,
  /** A hole that has outgrown a thing closes the porthole while it grows by this part. */
  grow: 0.1,
} as const;
/** Radius at the camera where the porthole is clear and where it ends, and the same at the hole. */
export type Port = [eye: number, end: number, clear: number, fade: number];

/** The porthole for a hole of radius `r`, seen from `dist` metres away. */
export function porthole(r: number, dist: number, out: Port = [0, 0, 0, 0]): Port {
  out[0] = dist * PORT.eye;
  out[1] = dist * PORT.end;
  // A large hole needs room for its rim, a small one for what lies around it.
  out[2] = r + Math.hypot((PORT.core - 1) * r + PORT.rim, PORT.ground);
  out[3] = out[2] + PORT.fade;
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
  /** Camera position in metres, looking north and down by `pitch`. */
  x = 0;
  y = 30;
  z = 0;
  pitch = 1;
  /** Vertical field of view in degrees. */
  fov = 40;
  dist = 30;
  /** How far out the player wants the camera, see ZOOM, and where it is on its way there. */
  wish: number = ZOOM.usual;
  private zoom: number = ZOOM.usual;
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

  constructor(private readonly land: Terrain | null = null) {}

  /** Jumps to a subject instead of gliding there. */
  cut(h: Subject): void {
    this.zoom = this.wish;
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
    const dist = (this.dist = Math.min(plain * this.zoom, Math.max(plain, AWAY)) * (1 + orbit) * (1 - punch * 0.035));
    this.sin = Math.sin(this.pitch);
    this.cos = Math.cos(this.pitch);
    const above = this.sin * dist;
    this.x = h.x + this.leadX;
    this.y = this.lift + above;
    this.z = h.z + this.leadZ - dist * 0.045 + (orbit > 0 ? dist * 0.17 * portrait : 0) + this.cos * dist;

    const half = (this.fov * Math.PI) / 360;
    this.tanY = Math.tan(half);
    this.tanX = this.tanY * aspect;
    // Far corners of the visible ground, relative to the hole.
    const down = Math.max(0.2, this.pitch - half);
    const reach = above / Math.tan(down);
    const side = (above / Math.sin(down)) * Math.cos(half) * this.tanX;
    const north = reach - this.cos * dist + Math.abs(this.leadZ);
    const far = Math.hypot(north, side + Math.abs(this.leadX));
    this.near = clamp(far + 6, 40, 300);
    this.range = this.land ? clamp(Math.max(far, this.farthest(h)) + 6, 40, FARTHEST) : this.near;
  }

  /** Distance from the hole to the farthest ground in the picture, along its upper and lower edges. */
  private farthest(h: Subject): number {
    let far = 0;
    for (let k = 0; k < 7; k++) {
      const up = k < 5 ? this.tanY : -this.tanY;
      const east = this.tanX * (k < 5 ? k / 2 - 1 : k * 2 - 11);
      const south = -this.cos - up * this.sin;
      const fall = this.sin - up * this.cos;
      const pace = Math.hypot(east, south);
      // No step can miss the land it would hit first, since no land is steeper than this.
      const least = fall + STEEPEST * pace;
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
    const { sin, cos, tanX, tanY } = this;
    const mx = margin * Math.sqrt(1 + tanX * tanX);
    const my = margin * Math.sqrt(1 + tanY * tanY);
    let left = true;
    let right = true;
    let above = true;
    let below = true;
    // Outside only if all corners are beyond the same edge of the picture.
    for (let k = 0; k < 8; k++) {
      const dx = (k & 1 ? x1 : x0) - this.x;
      const dy = (k & 2 ? hi : lo) - this.y;
      const dz = (k & 4 ? z1 : z0) - this.z;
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
