/**
 * Once around a building that is worth a look, while the run stands still. The camera leaves its place above the
 * hole, goes down until the walls can be seen, and comes back to where it was. With less motion it does not move:
 * it shows the front as a whole, and waits.
 *
 * It is as far away as the building needs on this screen, and as high as the roofs around it make necessary.
 */
import { clamp, lerp, smoothstep } from '../core/math';
import { ARCH } from '../sim/archetypes';
import type { Lens } from '../sim/lens';
import { apart, type Sight } from '../sim/sights';
import { State, type World } from '../sim/world';

/** Seconds for the way around, to get there and to come back. */
export const ROUND = 24;
const THERE = 2.4;
const BACK = 0.9;
/** How far down it looks: at least, at most, and what the distances are worked out for. */
const LOW = 0.34;
const HIGH = 0.95;
const USUAL = 0.45;
/** What has to be seen over the roofs in front: everything above this share of the building. */
const SHOWN = 0.35;
/** It looks so far ahead on its way, in radians, for roofs to rise above. */
const AHEAD = 0.7;
/** Never further away than this, and no land further around the building than this is loaded. */
const FAR = 330;
const LAND = 330;
/** Chunks that are loaded with each picture. */
const EACH = 2;
/** The part of the picture that the building may fill, from the middle to each side. The name stands below. */
const FILL = { side: 0.94, up: 0.88, down: { wide: 0.6, tall: 0.76 } } as const;
const STEPS = 48;
const TURN = Math.PI * 2;

/** What the camera looks at, from how far away and from where. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  dist: number;
  pitch: number;
  yaw: number;
}

/** Metres from the middle of a building at which all of it is in the picture, for `STEPS` directions around it. */
export function distances(s: Sight, pitch: number, tanX: number, tanY: number): number[] {
  const [sin, cos] = [Math.sin(pitch), Math.cos(pitch)];
  const { points } = s;
  const middle = (s.low + s.high) / 2;
  const down = tanY * (tanX > tanY ? FILL.down.wide : FILL.down.tall);
  const plain = Array.from({ length: STEPS }, (_, k) => {
    const [n, c] = [Math.sin((k / STEPS) * TURN), Math.cos((k / STEPS) * TURN)];
    let far = 0;
    for (let i = 0; i < points.length; i += 3) {
      const dx = points[i]! - s.x;
      const y = points[i + 1]! - middle;
      const dz = points[i + 2]! - s.z;
      const towards = dx * n + dz * c;
      const up = y * cos - towards * sin;
      const less = y * sin + towards * cos;
      far = Math.max(far, less + Math.max(Math.abs(dx * c - dz * n) / (tanX * FILL.side), up / (tanY * FILL.up), -up / down));
    }
    return far;
  });
  const at = (list: number[], k: number): number => list[(k + STEPS) % STEPS]!;
  // Without corners, and never too close.
  const most = plain.map((_, k) => Math.max(...[-3, -2, -1, 0, 1, 2, 3].map((d) => at(plain, k + d))));
  return most.map((_, k) => Math.min(FAR, [-3, -2, -1, 0, 1, 2, 3].reduce((n, d) => n + at(most, k + d), 0) / 7));
}

export class Tour {
  /** Where the camera is, once `update` has been called. */
  readonly pose: Pose = { x: 0, y: 0, z: 0, dist: 1, pitch: 1, yaw: 0 };
  /** Radius around the building in which the city is there. */
  readonly around: number;
  /** Is it over, with the camera back above the hole? */
  over = false;
  private t = 0;
  private leaving = -1;
  private pitch = USUAL;
  private rise = 0;
  /** How far away, for each direction, and for which shape of the picture. */
  private far: number[] = [];
  private aspect = 0;

  constructor(
    readonly sight: Sight,
    private readonly hole: { x: number; z: number },
    /** With less motion it stands still. */
    readonly still: boolean,
  ) {
    const size = Math.hypot(sight.wide, sight.deep);
    this.around = clamp(Math.max(size * 2.6 + 70, apart(sight, hole.x, hole.z) + size + 40), 90, LAND);
    if (still) this.pose.yaw = sight.front;
  }

  /** Goes back, or is back at once where nothing should move. */
  leave(): void {
    if (this.still) this.over = true;
    else if (this.leaving < 0) this.leaving = 0;
  }

  /** The way around, in the direction in which the front comes first. */
  private get yaw(): number {
    const { sight, still } = this;
    if (still) return sight.front;
    const u = clamp((this.t - THERE * 0.5) / ROUND, 0, 1);
    return (Math.sin(sight.front) < 0 ? -1 : 1) * TURN * (u - (Math.sin(u * TURN) / TURN) * 0.7);
  }

  /** `fov` in degrees is that of the lens: the picture does not zoom. */
  update(dt: number, world: World, lens: Lens, aspect: number): void {
    const { sight, pose, still } = this;
    // A still picture is complete from the start, so that nothing moves in it.
    const fresh = this.aspect !== aspect;
    world.stream(sight.x, sight.z, this.around, still && fresh ? Infinity : EACH, this.hole);
    if (fresh) {
      this.aspect = aspect;
      const tanY = Math.tan((lens.fov * Math.PI) / 360);
      this.far = distances(sight, USUAL, tanY * aspect, tanY);
    }
    if (this.leaving >= 0) this.leaving += dt / BACK;
    else this.t += dt;
    if (!still && this.t > THERE * 0.5 + ROUND) this.leave();
    if (this.leaving >= 1) this.over = true;
    const yaw = this.yaw;
    const dist = this.away(yaw);
    if (!still || fresh) this.climb(dt, world, yaw, dist);
    const y = lerp(sight.low, sight.high, 0.5);
    if (still) return void Object.assign(pose, { x: sight.x, y, z: sight.z, dist, pitch: this.pitch, yaw });
    // On the way there and back it is somewhere between that and its place above the hole.
    const k = smoothstep(0, 1, this.t / THERE) * (1 - smoothstep(0, 1, Math.max(0, this.leaving)));
    const [sin, cos] = [Math.sin(lens.pitch), Math.cos(lens.pitch)];
    const away = cos * lens.dist;
    pose.x = lerp(lens.x - Math.sin(lens.yaw) * away, sight.x, k);
    pose.y = lerp(lens.y - sin * lens.dist, y, k);
    pose.z = lerp(lens.z - Math.cos(lens.yaw) * away, sight.z, k);
    pose.dist = lerp(lens.dist, dist, k);
    pose.pitch = lerp(lens.pitch, this.pitch, k);
    // The shorter way round.
    const home = Math.round(yaw / TURN) * TURN + lens.yaw;
    pose.yaw = lerp(home, yaw, k);
  }

  private away(yaw: number): number {
    const at = (((yaw / TURN) % 1) + 1) * STEPS;
    const k = Math.floor(at);
    return lerp(this.far[k % STEPS]!, this.far[(k + 1) % STEPS]!, at - k);
  }

  /** Rises above the roofs that come between, and goes down again behind them. */
  private climb(dt: number, world: World, yaw: number, dist: number): void {
    const { sight, still } = this;
    const aim = still ? this.clear(world, yaw, dist, 0.35) : this.clear(world, yaw, dist, AHEAD);
    if (this.t <= dt || still) this.pitch = aim;
    else {
      const fade = Math.exp(-1.3 * dt);
      const d = this.pitch - aim;
      const n = (this.rise + 1.3 * d) * dt;
      this.pitch = aim + (d + n) * fade;
      this.rise = (this.rise - 1.3 * n) * fade;
    }
    // Not below the ground on a slope.
    const ground = world.land.surface(sight.x + Math.sin(yaw) * Math.cos(this.pitch) * dist, sight.z + Math.cos(yaw) * Math.cos(this.pitch) * dist);
    this.pitch = Math.max(this.pitch, Math.min(HIGH, Math.asin(clamp((ground + 3 - (sight.low + sight.high) / 2) / dist, 0, 0.9))));
  }

  /** How far down the camera has to look so that no building stands in front of this one. */
  private clear(world: World, yaw: number, dist: number, wide: number): number {
    const { sight } = this;
    const foot = lerp(sight.low, sight.high, SHOWN);
    let least = LOW;
    for (const c of world.chunks.values()) {
      for (const o of c.objs) {
        if (!o || o.arch.cat !== 'buildings' || o.state !== State.Still) continue;
        const [dx, dz] = [o.x - sight.x, o.z - sight.z];
        const far = Math.hypot(dx, dz);
        if (far > dist) continue;
        const gap = apart(sight, o.x, o.z);
        // Part of the building itself, or as good as in it.
        if (gap < 1) continue;
        const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw)));
        if (turn > wide + Math.atan2(sight.wide * 0.5, far)) continue;
        const top = world.land.surface(o.x, o.z) + ARCH[o.arch.key].h * o.sy;
        least = Math.max(least, Math.atan2(top - foot, Math.max(6, gap)));
      }
    }
    return Math.min(HIGH, least);
  }
}
