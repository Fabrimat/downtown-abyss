import { defaults, type Source } from './difficulty';
/**
 * What happens at a dam. It is weaker by one step for everything that is taken from it: buttresses, winch houses, the
 * turbine house. When it is weak enough the sirens go, and a little later the wall gives way in the middle. Without a
 * piece of the wall it does so at once. Then the lake runs into the gorge until it is as high there as on the other side.
 *
 * Nothing about it has to be kept: the city knows what is missing from it, and everything follows from that. So the
 * steps can be taken in any order, and nothing waits for something that is gone.
 */
import type { People } from './people';
import { BED, FLOOR, HEAD, RIM, ROOTED, THICK, frameOf, partsOf, spotOf, type Dam } from './plan/dam';
import { WATER } from './terrain';
import { State, type Chunk, type Obj, type World } from './world';

/** `crack`: it has lost something. `siren`: it will not hold. `wail`: the siren again. `break`: it did not. `full`: calm. */
export type DamEvent = 'crack' | 'siren' | 'wail' | 'break' | 'full';

export interface DamHooks {
  dam(e: DamEvent, x: number, z: number): void;
  /** The water has got hold of something and takes it along with this speed. */
  swept(o: Obj, vx: number, vz: number): void;
}

/** So many steps, or so many buttresses, are too many. */
export const WEAK = 5;
export const BARE = 3;
/** Seconds between the siren and the water, and how much more a relaxed run gives. */
export const WARNING = 6;
const PATIENT = 4;
/** Seconds between two howls. */
const WAIL = 4;
/** Seconds until the gorge is full. */
export const FILLING = 40;
/** How far the water shoots out of the gap, and how fast it gets there. */
export const RUN = 24;
const RUSH = 14;
/** Half of the width of the gap: the piece in the middle. */
export const GAP = 9.5;
/** So many radii the hole keeps from the wall: close enough to eat it. */
const CLOSE = 0.55;
/** How often the parts are counted, and what the water has reached. */
const LOOK = 0.25;
/** So close to the dam things are looked at. */
const NEAR = 420;
/** Things are gone when so much water is over them, or when it is this deep around them. */
const OVER = 0.3;
const DEEP = 2.6;
/** So close to the wall one can see it break, from so many metres away as a whole, until the water has risen by so much. */
const STANDS = 80;
const WHOLE = 125;
const FIRST = 2.5;

type Target = { x: number; z: number; r: number };

export class Reservoir {
  settings: Source = defaults;
  phase: 'none' | 'whole' | 'warn' | 'flow' | 'full' = 'none';
  /** Seconds left of the warning. */
  t = 0;
  /** What it has lost so far, in steps. */
  weak = 0;
  /** Metres that the water has come from the wall. */
  front = 0;
  private id = NaN;
  private look = 0;
  /** Were all of its parts there to be counted the last time? */
  private seen = false;

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly hooks: DamHooks,
    private readonly relaxed: boolean,
  ) {}

  get dam(): Dam | null {
    return this.world.dam;
  }

  /** How far away the camera has to be for a hole here to see how the wall gives way. 0 when there is nothing to see. */
  show(h: Target): number {
    const q = this.world.dam;
    if (!q || (this.phase !== 'warn' && !(this.phase === 'flow' && this.world.land.pool!.low < FLOOR + FIRST))) return 0;
    const [x, z] = spotOf(q, 0, q.deep);
    return Math.hypot(x - h.x, z - h.z) < STANDS + h.r * 4 ? WHOLE : 0;
  }

  update(dt: number, h: Target): void {
    const q = this.world.dam;
    const { pool } = this.world.land;
    if (!q || !pool) return;
    if (this.id !== q.id) {
      this.id = q.id;
      this.seen = false;
      this.phase = pool.low === WATER ? 'full' : 'whole';
      this.weak = this.t = 0;
      this.look = 0;
      this.front = pool.low === WATER ? RUN : 0;
    }
    if ((this.look -= dt) <= 0) {
      this.look = LOOK;
      const [x, z] = spotOf(q, 0, q.deep);
      if (Math.hypot(x - h.x, z - h.z) > NEAR) {
        // Nobody sees how the rest of it runs in.
        if (this.phase === 'flow') this.level(WATER);
      } else this.inspect(q);
    }
    if (this.phase === 'warn') {
      const before = this.t;
      this.t -= dt;
      if (this.t <= 0) {
        // Out of sight it waits: the city would not remember a wall that broke while nobody was there.
        if (this.world.chunkAt(...spotOf(q, 0, q.deep))) this.burst(q);
      } else if (Math.floor(this.t / WAIL) < Math.floor(before / WAIL)) this.hooks.dam('wail', ...spotOf(q, 0, q.deep));
    }
    if (this.phase !== 'flow') return;
    this.front = Math.min(RUN, this.front + RUSH * dt);
    this.level(Math.min(WATER, pool.low + ((WATER - FLOOR) / FILLING) * dt));
  }

  /** Sets the sirens off, whatever is still there. For the developer tools. False when there is no dam nearby that stands. */
  breach(): boolean {
    const q = this.world.dam;
    if (!q || this.phase !== 'whole' || !this.world.chunkAt(...spotOf(q, 0, q.deep))) return false;
    this.warn(q);
    return true;
  }

  private level(low: number): void {
    const pool = this.world.land.pool!;
    pool.low = low;
    if (low < WATER || this.phase !== 'flow') return;
    this.phase = 'full';
    const q = this.world.dam!;
    this.hooks.dam('full', ...spotOf(q, 0, q.deep - RUN));
  }

  /** Counts what is left, and clears away what the water has covered. */
  private inspect(q: Dam): void {
    const { world } = this;
    if (this.phase === 'whole' || this.phase === 'warn') {
      let weak = 0;
      let props = 0;
      let open = false;
      let all = true;
      for (const [key, a, d] of partsOf(q)) {
        const [x, z] = spotOf(q, a, d);
        const here = world.chunkAt(x, z) !== undefined;
        all &&= here;
        if (!here || !world.gone(key, x, z)) continue;
        weak++;
        if (key === 'buttress') props++;
        if (key === 'damwall') open = true;
      }
      // What was gone already when it came into the picture is no news.
      const more = weak > this.weak && this.seen;
      this.seen = all;
      if (all) this.weak = weak;
      if (open) this.burst(q);
      else if (this.phase === 'whole' && (weak >= WEAK || props >= BARE)) this.warn(q);
      else if (more && this.phase === 'whole') this.hooks.dam('crack', ...spotOf(q, 0, q.deep));
      if (this.phase === 'warn') this.evacuate(q);
    }
    if (this.phase !== 'flow' && this.phase !== 'full') return;
    for (const c of world.chunks.values()) if (world.land.damsAt(c.cx, c.cz).some((k) => k.id === q.id)) this.drown(q, c);
    for (let k = world.strays.length - 1; k >= 0; k--) this.cover(q, world.strays[k]!);
  }

  private warn(q: Dam): void {
    this.phase = 'warn';
    this.t = (WARNING + (this.relaxed ? PATIENT : 0)) * this.settings.tuning.warning;
    this.hooks.dam('siren', ...spotOf(q, 0, q.deep));
  }

  private burst(q: Dam): void {
    this.phase = 'flow';
    this.front = 0;
    this.world.land.pool!.low = FLOOR;
    this.look = 0;
    this.evacuate(q);
    this.hooks.dam('break', ...spotOf(q, 0, q.deep));
    // The piece in the middle, and all that was holding it.
    for (const c of this.world.chunks.values()) {
      for (const o of c.objs) if (o && (o.arch.key === 'damwall' || o.arch.key === 'buttress') && Math.abs(frameOf(q, o.x, o.z)[0]) < GAP) this.sweep(q, o);
    }
  }

  /** Everybody down there runs. */
  private evacuate(q: Dam): void {
    for (const c of this.world.chunks.values()) {
      for (const o of c.objs) {
        if (o?.arch.cat !== 'people') continue;
        const [a, d] = frameOf(q, o.x, o.z);
        if (Math.abs(a) < RIM && d > HEAD && d < q.deep) this.people.startle(o);
      }
    }
  }

  private sweep(q: Dam, o: Obj): void {
    this.hooks.swept(o, q.dz * RUSH, -q.dx * RUSH);
  }

  private drown(q: Dam, c: Chunk): void {
    for (const o of c.objs) if (o) this.cover(q, o);
  }

  private cover(q: Dam, o: Obj): void {
    const [a, d] = frameOf(q, o.x, o.z);
    if (o.state !== State.Still || Math.abs(a) > RIM || d < HEAD || d > q.deep - THICK) return;
    const { land } = this.world;
    const over = land.pool!.low - land.ground(o.x, o.z);
    if (o.arch.cat === 'people') {
      // Out they go, to where it ends. There is always room for one who has to.
      // Whoever the plan puts down there later, when it is a lake already, was never seen.
      if (over > DEEP && this.phase === 'full' && this.world.hidden(o.x, o.z, 1, 2)) this.world.destroy(o);
      else if (over > 0) this.people.startle(o, true);
      return;
    }
    if (Math.abs(a) < BED && this.phase === 'flow' && this.front < RUN && d > q.deep - this.front - o.reach) this.sweep(q, o);
    else if (over > o.y + o.arch.h * o.sy + OVER || (over > DEEP && !ROOTED.has(o.arch.key))) this.world.destroy(o);
  }

  /** Is there a wall in the way of the hole, or water that takes it along? */
  get closed(): boolean {
    return this.phase === 'whole' || this.phase === 'warn' || this.phase === 'flow';
  }

  /**
   * Keeps the hole on its side of the wall, close enough to eat it: the water is 10 m higher on the other. What runs
   * out of the gap pushes it along. Changes the place of the hole, and takes away the speed towards the wall.
   */
  hold(h: Target & { vx: number; vz: number }): void {
    const q = this.world.dam;
    if (!q || !this.closed) return;
    const room = h.r * CLOSE;
    this.push(q, h, RIM + 0.5, q.deep - THICK, q.deep + THICK, room);
    if (this.phase !== 'flow') return;
    // It takes a moment until the current is there, so that the hole is carried and not thrown.
    const grown = this.front / RUN;
    this.push(q, h, GAP + 1.5, q.deep - THICK - this.front, q.deep + THICK + 4 * grown, room + (h.r - room) * grown);
  }

  /** Out of a box with round corners, by the shortest way, but never over the wall. */
  private push(q: Dam, h: Target & { vx: number; vz: number }, half: number, d0: number, d1: number, r: number): void {
    // Metres along the wall and away from the road. This runs in every step, so no pair is made for it.
    const a = (h.x - q.x) * q.dx + (h.z - q.z) * q.dz;
    const d = (h.z - q.z) * q.dx - (h.x - q.x) * q.dz;
    const mid = (d0 + d1) / 2;
    const long = (d1 - d0) / 2;
    const u = Math.abs(a) - half;
    const v = Math.abs(d - mid) - long;
    if (u > r || v > r) return;
    let na = 0;
    let nd = 0;
    let by: number;
    if (u > 0 && v > 0) {
      // Round the corner.
      const n = Math.hypot(u, v);
      if (n >= r) return;
      na = (Math.sign(a) * u) / n;
      nd = (Math.sign(d - mid) * v) / n;
      by = r - n;
    } else if (u > v) {
      na = Math.sign(a) || 1;
      by = r - u;
    } else {
      nd = d < q.deep ? -1 : 1;
      by = nd < 0 ? d - d0 + r : d1 + r - d;
    }
    const nx = q.dx * na - q.dz * nd;
    const nz = q.dz * na + q.dx * nd;
    h.x += nx * by * this.settings.tuning.force;
    h.z += nz * by * this.settings.tuning.force;
    const to = h.vx * nx + h.vz * nz;
    if (to >= 0) return;
    h.vx -= nx * to;
    h.vz -= nz * to;
  }
}
