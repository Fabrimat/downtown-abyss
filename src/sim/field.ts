import { defaults, type Source } from './difficulty';
/**
 * The Department where there are no roads: the survey crawler. It comes to a hole that has been out in the
 * country for a while, keeps its distance, marks a circle on the ground and shoots six stakes into it, with
 * tape between them. Whoever is still inside then is an official site.
 *
 * Getting out of the circle in time is one way. The other one is a stake: they are small enough for any hole,
 * and with one of them gone the whole tape is off. The crawler has brought stakes for two sites. After that it
 * goes home, if it has not been swallowed before.
 */
import { TAU, clamp } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH } from './archetypes';
import type { Target } from './airlift';
import { Box, cover, depth } from './boxes';
import { DEPARTMENT } from './department';
import type { Area } from './plan/face';
import { CH } from './terrain';
import type { Guest, Traffic } from './traffic';
import { State, type Obj, type World } from './world';

export interface Stake {
  x: number;
  z: number;
  /** In the ground, or null while it flies and once it is gone. */
  obj: Obj | null;
  /** Seconds until it lands. */
  t: number;
}

export type FieldEvent = 'come' | 'mark' | 'taped' | 'cut' | 'torn' | 'empty';

export interface FieldHooks {
  field(e: FieldEvent, x: number, z: number): void;
  /** A stake is on its way from the crawler. */
  shot(x: number, z: number, tx: number, tz: number, time: number): void;
  staked(x: number, z: number): void;
}

export const STAKES = 6;
/** Seconds of warning, between two stakes, and in the air. */
export const MARK_TIME = 1.8;
const VOLLEY = 0.16;
export const FLIGHT = 0.5;
/** Seconds that the tape holds, and that it takes to tear it by pulling. */
export const TAPE = 12;
const TEAR = 2.6;
/** Sites that it has stakes for. */
const STOCK = 2;
/** Attention from which it comes, and below which it leaves. */
const FROM = 2;
const UNTIL = 1.2;
/** Seconds in the country before anybody takes notice, and rest after a visit. */
const NOTICE = 6;
const REST = 38;
const WILD: ReadonlySet<Area> = new Set<Area>(['fields', 'meadow', 'forest', 'mountain', 'park']);
const FAN = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.8, -1.8, 2.6] as const;
const PACE = 7.5;
/** What is smaller than this it knocks over instead of going round it. */
const THIN = 1.1;
/** Seconds that it looks for a place in the picture. */
const SHY = 9;
/** How much sooner it is ready again while it is told where the hole is. */
const HELP = 1.5;

export class Field {
  settings: Source = defaults;
  /** Asked before stakes are aimed: seconds that the hole still has to be left alone. */
  held: () => number = () => 0;
  readonly rover = { active: false, obj: null as Obj | null, yaw: 0, v: 0, stock: 0, leaving: false };
  readonly ring = { phase: 'none' as 'none' | 'mark' | 'shoot' | 'taped', x: 0, z: 0, r: 1, t: 0, notice: MARK_TIME, stakes: [] as Stake[], tear: 0 };
  /** Set while somebody up in the balloon tells it where the hole is, see `lookout.ts`. */
  told = false;
  private outside = 0;
  private rest = 8;
  private reload = 0;
  private look = 0;
  private want = 0;
  private run = 0;
  private stuck = 0;
  /** Seconds that it has been out of the picture since it last had stakes ready. */
  private unseen = 0;
  /** Trees, walls and the like nearby: x, z and radius. */
  private readonly near: number[] = [];
  private readonly seen: Guest = { obj: null as unknown as Obj, vx: 0, vz: 0 };
  /** The ground it is about to roll over. */
  private readonly tracks = new Box();

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    private readonly hooks: FieldHooks,
    /** Pushes something out of the way. */
    private readonly shove: (o: Obj, vx: number, vz: number) => void,
    private readonly traffic: Traffic,
  ) {}

  /** The crawler as drivers see it, while there is one. */
  get guest(): Guest {
    const { rover, seen } = this;
    seen.obj = rover.obj!;
    seen.vx = Math.sin(rover.yaw) * rover.v;
    seen.vz = Math.cos(rover.yaw) * rover.v;
    return seen;
  }

  /** Is the hole behind the tape? */
  get taped(): boolean {
    return this.ring.phase === 'taped';
  }

  /** `busy` while a lid is on its way: one warning at a time is enough. */
  update(dt: number, h: Target, attention: number, quiet: boolean, busy: boolean, range: number): void {
    const area = this.world.cutter.areaAt(h.x, h.z);
    const wild = area !== null && WILD.has(area) && this.world.land.ground(h.x, h.z) > this.world.land.tide(h.x, h.z);
    this.outside = clamp(this.outside + (wild ? dt : -2 * dt), 0, NOTICE + 6);
    this.rest = Math.max(0, this.rest - dt * this.settings.tuning.pace);
    const { rover } = this;
    if (!rover.active) {
      if (!quiet && attention >= FROM && this.outside > NOTICE && this.rest <= 0 && h.r >= 1.3) this.arrive(h, range);
    } else {
      if (quiet || attention < UNTIL || this.outside <= 0) rover.leaving = true;
      this.drive(dt, h, busy, range);
    }
    this.site(dt, h);
  }

  /** It went down, or it is too far away to matter. */
  release(eaten: boolean): void {
    this.rover.active = false;
    this.rover.obj = null;
    this.rest = eaten ? REST * 1.6 : REST;
    if (this.ring.phase === 'mark') this.ring.phase = 'none';
  }

  /** Something was swallowed. If it held the tape, the tape is off. */
  eaten(o: Obj): boolean {
    const { ring, rover } = this;
    const s = ring.stakes.find((k) => k.obj === o);
    if (!s) return false;
    s.obj = null;
    if (ring.phase !== 'taped') return false;
    ring.phase = 'none';
    this.hooks.field('cut', s.x, s.z);
    if (rover.active && rover.stock <= 0 && !rover.leaving) this.pack();
    return true;
  }

  private pack(): void {
    this.rover.leaving = true;
    this.hooks.field('empty', this.rover.obj!.x, this.rover.obj!.z);
  }

  /**
   * What is left of a step (vx, vz) of the hole when the tape holds it. Near a stake it always gets far enough
   * to swallow it.
   */
  hold(h: Target, dt: number, vx: number, vz: number): [number, number] {
    const { ring } = this;
    if (ring.phase !== 'taped') return [vx, vz];
    let pulls = false;
    for (let k = 0; k < STAKES; k++) {
      const a = ring.stakes[k]!;
      const b = ring.stakes[(k + 1) % STAKES]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      // Outwards, away from the middle.
      let nx = (b.z - a.z) / len;
      let nz = -(b.x - a.x) / len;
      if (nx * (a.x - ring.x) + nz * (a.z - ring.z) < 0) {
        nx = -nx;
        nz = -nz;
      }
      const room = (a.x - h.x) * nx + (a.z - h.z) * nz - h.r * 0.72;
      const out = vx * nx + vz * nz;
      if (room > 0.3 || out <= 0) continue;
      vx -= nx * out * 0.94;
      vz -= nz * out * 0.94;
      pulls = true;
    }
    ring.tear = pulls ? ring.tear + dt : Math.max(0, ring.tear - dt * 0.5);
    return [vx, vz];
  }

  // The site

  private site(dt: number, h: Target): void {
    const { ring, rover } = this;
    if (ring.phase === 'none') return;
    ring.t -= ring.phase === 'taped' ? dt / this.settings.tuning.force : dt;
    if (ring.phase === 'mark') {
      if (ring.t > 0) return;
      const from = rover.obj!;
      ring.phase = 'shoot';
      rover.stock--;
      const first = this.rng.range(0, TAU);
      ring.stakes = Array.from({ length: STAKES }, (_, k) => {
        const a = first + (k * TAU) / STAKES;
        return { x: ring.x + Math.cos(a) * ring.r, z: ring.z + Math.sin(a) * ring.r, obj: null, t: FLIGHT + k * VOLLEY };
      });
      for (const s of ring.stakes) this.hooks.shot(from.x, from.z, s.x, s.z, s.t);
      return;
    }
    if (ring.phase === 'shoot') {
      let flying = false;
      for (const s of ring.stakes) {
        if (s.t <= 0) continue;
        s.t -= dt;
        if (s.t > 0) flying = true;
        else this.land(s, h);
      }
      if (flying) return;
      const whole = ring.stakes.every((s) => s.obj !== null && s.obj.state === State.Still);
      const inside = Math.hypot(h.x - ring.x, h.z - ring.z) < ring.r * 0.8;
      ring.phase = whole && inside ? 'taped' : 'none';
      ring.t = TAPE;
      ring.tear = 0;
      if (ring.phase === 'taped') this.hooks.field('taped', ring.x, ring.z);
      else if (rover.active && rover.stock <= 0 && !rover.leaving) this.pack();
      return;
    }
    // Somebody else may have run it over.
    const gone = ring.stakes.some((s) => s.obj === null || s.obj.state === State.Gone || s.obj.arch !== ARCH.stake);
    if (!gone && ring.t > 0 && ring.tear < TEAR) return;
    ring.phase = 'none';
    this.hooks.field('torn', ring.x, ring.z);
    if (rover.active && rover.stock <= 0 && !rover.leaving) this.pack();
  }

  private land(s: Stake, h: Target): void {
    // Into the water, or right down the hole: a site with a gap.
    if (this.world.land.ground(s.x, s.z) < this.world.land.tide(s.x, s.z) ||Math.hypot(s.x - h.x, s.z - h.z) < h.r) return;
    const k = clamp(0.8 + h.r * 0.22, 1, 3.4);
    s.obj = this.world.spawn(ARCH.stake, s.x, s.z, this.rng.range(0, 3), k, k, k, DEPARTMENT.stake, State.Still);
    this.world.abandon(s.obj);
    this.hooks.staked(s.x, s.z);
  }

  // The crawler

  private arrive(h: Target, range: number): void {
    const { rng, world } = this;
    const k = clamp(0.9 + (h.r - 1.5) * 0.07, 0.95, 2);
    const reach = ARCH.crawler.d * k * 0.6;
    for (let tries = 0; tries < 6; tries++) {
      const a = rng.range(0, TAU);
      const d = range * rng.range(0.72, 1.1);
      const x = h.x + Math.cos(a) * d;
      const z = h.z + Math.sin(a) * d;
      if (!world.chunkAt(x, z) || !world.hidden(x, z, reach + 1, ARCH.crawler.h * k)) continue;
      this.gather(x, z);
      if (!this.free(x, z)) continue;
      const { rover } = this;
      rover.active = true;
      rover.leaving = false;
      rover.stock = STOCK;
      rover.yaw = this.want = Math.atan2(h.x - x, h.z - z);
      rover.v = 0;
      rover.obj = world.spawn(ARCH.crawler, x, z, rover.yaw, k, k, k, DEPARTMENT.crawler, State.Driven);
      rover.obj.riders = 2;
      this.reload = 3;
      this.unseen = 0;
      this.stuck = this.look = 0;
      this.hooks.field('come', x, z);
      return;
    }
    // No room for it anywhere: it asks again a little later.
    this.rest = 0.5;
  }

  private gather(x: number, z: number): void {
    const { near, world } = this;
    near.length = 0;
    const cx = Math.floor(x / CH);
    const cz = Math.floor(z / CH);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const c = world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH);
        if (!c) continue;
        for (const o of c.objs) {
          // It drives over anything low, and knocks over what is thin.
          if (!o || o.state !== State.Still || o.need < THIN || o.arch.h * o.sy < 0.9 || o.arch.cat === 'people') continue;
          if (Math.abs(o.x - x) < 22 + o.reach && Math.abs(o.z - z) < 22 + o.reach) near.push(o.x, o.z, (o.arch.cat === 'nature' ? 0.8 : o.reach) + 1.5);
        }
      }
    }
    // And what drives there right now.
    for (const c of this.traffic.cars) if (c.active) for (const o of [c.obj, c.tow?.obj]) if (o && Math.abs(o.x - x) < 22 && Math.abs(o.z - z) < 22) near.push(o.x, o.z, o.reach + 1.5);
  }

  /** Dry, not on a cliff, and nothing in the way. */
  private free(x: number, z: number): boolean {
    const { land } = this.world;
    if (land.ground(x, z) < land.tide(x, z) + 0.3 ||!this.world.chunkAt(x, z)) return false;
    land.slope(x, z);
    if (Math.hypot(land.gx, land.gz) > 0.75) return false;
    for (let k = 0; k < this.near.length; k += 3) if (Math.hypot(this.near[k]! - x, this.near[k + 1]! - z) < this.near[k + 2]!) return false;
    return true;
  }

  private cast(x: number, z: number, yaw: number, len: number): number {
    // Right at the bumper too: between two steps there is room for the edge of a trunk.
    if (!this.free(x + Math.sin(yaw) * 0.3, z + Math.cos(yaw) * 0.3)) return 0;
    for (let s = 1; s <= len; s += 1) if (!this.free(x + Math.sin(yaw) * s, z + Math.cos(yaw) * s)) return s - 1;
    return len;
  }

  private drive(dt: number, h: Target, wait: boolean, range: number): void {
    const { rover, ring } = this;
    const o = rover.obj!;
    const dx = h.x - o.x;
    const dz = h.z - o.z;
    const d = Math.hypot(dx, dz);
    if (((d > range * 1.15 + 14 && rover.leaving) || d > range * 1.5 + 40 || this.stuck > 14) && this.world.hidden(o.x, o.z, o.reach, o.arch.h * o.sy)) {
      this.world.destroy(o);
      this.release(false);
      return;
    }
    const busy = ring.phase === 'mark' || ring.phase === 'shoot';
    // From here it can shoot, and is out of the way.
    const close = h.r + 5;
    const far = h.r * 2.4 + 13;
    // It wants to be seen: whoever is held should know by whom. But it does not look for a place forever.
    this.unseen = this.world.shown(o.x, o.z) ? 0 : this.unseen + dt;
    const shown = this.unseen === 0 || (this.unseen > SHY && !this.world.hidden(o.x, o.z, 0, 1));
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.25;
      this.gather(o.x, o.z);
      const to = Math.atan2(dx, dz);
      // Towards the hole, away from it, or around it.
      const goal = rover.leaving || d < close + 2 ? to + Math.PI : d > far ? to : shown ? to + Math.PI * 0.5 : this.spot(h, o, close + 3, to);
      let score = -Infinity;
      for (const f of FAN) {
        const free = this.cast(o.x, o.z, goal + f, 9);
        const v = free / 9 - 0.28 * Math.abs(f) - 0.05 * Math.abs(wrap(goal + f - this.want));
        if (v <= score) continue;
        score = v;
        this.want = goal + f;
        this.run = free;
      }
      if (this.run < 1 && this.stuck > 2) this.clear(o);
    }
    const still = busy || (this.taped && d > close + 3);
    const off = wrap(this.want - rover.yaw);
    rover.yaw += clamp(off, -1.9 * dt, 1.9 * dt);
    let pace = still ? 0 : (PACE + h.r * 0.45) * (rover.leaving || d > far + 12 ? 1.25 : 1) * clamp(1.2 - Math.abs(off), 0.1, 1) * clamp(this.run / 4, 0, 1);
    // Never faster at the hole than it can brake before the edge.
    if (Math.sin(rover.yaw) * dx + Math.cos(rover.yaw) * dz > d * 0.5) pace = Math.min(pace, Math.sqrt(12 * Math.max(0, d - h.r - 4)));
    rover.v += clamp(pace - rover.v, -9 * dt, 5 * dt);
    const x = o.x + Math.sin(rover.yaw) * rover.v * dt;
    const z = o.z + Math.cos(rover.yaw) * rover.v * dt;
    // Cars have the right of way, and it stops for them, with some room to spare. If one is that close already, it may only get away from it.
    const sees = cover(o, this.tracks);
    sees.fx = Math.sin(rover.yaw);
    sees.fz = Math.cos(rover.yaw);
    const ahead = 0.5 + (rover.v * rover.v) / 14;
    const now = this.traffic.touching(sees);
    sees.x += sees.fx * ahead;
    sees.z += sees.fz * ahead;
    if (this.traffic.touching(sees) > now + 0.01) rover.v = Math.max(0, rover.v - 14 * dt);
    else if (this.free(x, z) || !this.free(o.x, o.z)) {
      o.x = x;
      o.z = z;
    } else rover.v = 0;
    if (rover.v > 0.2) this.plough(o, Math.sin(rover.yaw), Math.cos(rover.yaw));
    this.stuck = !still && rover.v < 0.4 ? this.stuck + dt : 0;
    o.setYaw(rover.yaw);
    this.world.stage.moved(o);
    if (rover.leaving || ring.phase !== 'none') return;
    this.reload -= dt * this.settings.tuning.pace * (this.told ? HELP : 1);
    if (wait || !shown || this.reload > 0 || d > far + 4 || d < h.r + 4 || rover.stock <= 0 || this.outside < 2) return;
    // The ring closes when the last stake is in the ground.
    if (this.held() > MARK_TIME * this.settings.tuning.warning + FLIGHT + (STAKES - 1) * VOLLEY) return;
    ring.phase = 'mark';
    ring.t = ring.notice = MARK_TIME * this.settings.tuning.warning;
    // Where the hole is going to be, if nobody warns it.
    const lead = this.told ? 1.1 : 0.7;
    ring.x = h.x + h.vx * lead;
    ring.z = h.z + h.vz * lead;
    ring.r = h.r * 2 + 4;
    this.reload = 9;
    this.hooks.field('mark', ring.x, ring.z);
  }

  /** The hole has been stunned: a ring that has not closed yet is given up. */
  callOff(): void {
    if (this.ring.phase === 'mark' || this.ring.phase === 'shoot') this.ring.phase = 'none';
  }

  /** Knocks lamps, bins and the like out of its way, to the side on which they stand. */
  private plough(o: Obj, fx: number, fz: number): void {
    const box = cover(o, this.tracks);
    for (const s of [0, 1, -1]) {
      const [x, z] = [box.x + fx * box.hd - fz * box.hw * s, box.z + fz * box.hd + fx * box.hw * s];
      for (const w of this.world.solids.at(x, z)) {
        const t = w.o;
        if (t.need >= THIN || t.state !== State.Still || t.arch.cat === 'people' || t.arch.key === 'stake' || depth(box, w) < 0.05) continue;
        const by = (t.x - o.x) * fz - (t.z - o.z) * fx > 0 ? 1 : -1;
        this.shove(t, fx * 2 + fz * by * 4, fz * 2 - fx * by * 4);
        // The list of what stands here is another one now. The next step looks again.
        return;
      }
    }
  }

  /** The way around the hole to the closest place in the picture. */
  private spot(h: Target, o: Obj, d: number, to: number): number {
    const me = Math.atan2(o.x - h.x, o.z - h.z);
    let turn = Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k * TAU) / 16;
      const off = wrap(a - me);
      if (Math.abs(off) < Math.abs(turn) && this.world.shown(h.x + Math.sin(a) * d, h.z + Math.cos(a) * d)) turn = off;
    }
    // Right in front of it, only a bit too far out.
    if (turn === Infinity || Math.abs(turn) < 0.25) return to;
    return me + (Math.sign(turn) * Math.PI) / 2;
  }

  /** Nothing goes any more: the smallest thing in the way has to give. */
  private clear(me: Obj): void {
    const c = this.world.chunkAt(me.x, me.z);
    let best: Obj | null = null;
    for (const o of c?.objs ?? []) {
      if (!o || o.state !== State.Still || o.need > 2.6 || o.arch.cat === 'people' || Math.hypot(o.x - me.x, o.z - me.z) > o.reach + me.reach + 2.5) continue;
      if (!best || o.need < best.need) best = o;
    }
    if (!best) return;
    const d = Math.hypot(best.x - me.x, best.z - me.z) || 1;
    this.shove(best, ((best.x - me.x) / d) * 4, ((best.z - me.z) / d) * 4);
    this.stuck = 0;
  }
}

function wrap(a: number): number {
  return a - Math.round(a / TAU) * TAU;
}
