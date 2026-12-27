/**
 * Gulls and swans sit on the water, or on a post, until the hole or a boat comes too close. Then they
 * fly up, circle, and come down again on the same spot when it is quiet.
 *
 * A bird never leaves its chunk: it stays an item of the plan, so it can be neither lost nor counted
 * twice. Some of them notice the hole very late.
 */
import { clamp, damp } from '../core/math';
import { wing } from '../core/wings';
import { ARCH, BIRDS } from './archetypes';
import type { Boats } from './boats';
import { CH } from './terrain';
import { State, type Chunk, type Obj, type World } from './world';

/** Seconds between two looks around, and of a flight, at least. */
const LOOK = 0.12;
const FLIGHT = 5;
/** Radians per second around the circle. */
const PACE = 1.05;
/** Metres per second at which the way down gets longer when the post is gone. */
const SINK = 2;
/** A swan runs over the water for so long before it is in the air, in seconds, and glides over it before it sits. */
const RUN = 0.8;
/** How fast wings beat, in radians per second. Nobody sees small ones well, so they are slow for their size. */
const BEAT = { gull: 11, swan: 8 } as const;
/** How high wings are held by a bird that glides, and the time in which they open or fold, in seconds. */
const GLIDE = 0.25;
const OPEN = 0.3;
/** Metres per second at which a bird settles down where it has landed. */
const TOUCH = 3;

/** Is the post still there that comes before this bird? */
function perched(c: Chunk, index: number): boolean {
  const post = c.objs[index - 1];
  return post?.arch === ARCH.post && post.state === State.Still;
}

class Flight {
  active = false;
  obj!: Obj;
  chunk!: Chunk;
  index = 0;
  /** Where it sat. */
  x = 0;
  y = 0;
  z = 0;
  /** Middle and radius of the circle, how far it has come around it, and which way it goes. */
  cx = 0;
  cz = 0;
  r = 5;
  from = 0;
  a = 0;
  way = 1;
  /** The angle at which it is back home and sits down, or 0 while it is still not quiet. */
  land = 0;
  up = 0;
  high = 5;
  t = 0;
  swan = false;
  /** How far the wings are open, how strongly they beat, where they are in it, and how high that is. */
  open = 0;
  power = 0;
  beat = 0;
  lift = 0;
  /** It is down again, and only folds its wings. */
  down = false;
}

export class Birds {
  readonly list: Flight[] = [];
  /** Called when a flock takes off. */
  onFlight: (x: number, z: number) => void = () => undefined;
  /** Called when a heavy bird leaves the water or comes down on it. */
  onSplash: (x: number, z: number, r: number) => void = () => undefined;
  /** Wings are spread but do not beat, for people who asked for little motion. */
  still = false;
  private look = 0;
  private quiet = 0;

  constructor(
    private readonly world: World,
    private readonly boats: Boats,
    max = 48,
  ) {
    for (let k = 0; k < max; k++) this.list.push(new Flight());
  }

  update(dt: number, env: { x: number; z: number; r: number }): void {
    this.quiet = Math.max(0, this.quiet - dt);
    this.look -= dt;
    if (this.look <= 0) {
      this.look = LOOK;
      this.scan(env.x, env.z, env.r * 1.35 + 3.4, env.r * 1.05 + 0.5);
      for (const b of this.boats.list) if (b.active && b.up) this.scan(b.obj.x, b.obj.z, b.r + 2.2, b.r + 2.2);
    }
    for (const f of this.list) if (f.active) this.fly(f, dt, env);
  }

  /** Wakes the birds around a place. Those that dream only notice within `late`. */
  private scan(x: number, z: number, reach: number, late: number): void {
    const x1 = Math.floor((x + reach) / CH);
    const z1 = Math.floor((z + reach) / CH);
    for (let i = Math.floor((x - reach) / CH); i <= x1; i++) {
      for (let j = Math.floor((z - reach) / CH); j <= z1; j++) {
        const c = this.world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH);
        if (!c) continue;
        for (const k of c.data.floats) {
          const o = c.objs[k];
          if (!o || o.state !== State.Still || !BIRDS.has(o.arch.key)) continue;
          const d = Math.hypot(o.x - x, o.z - z);
          if (d < (k % 3 === 0 && o.y === 0 ? late : reach) || (o.y > 0 && !perched(c, k))) this.start(o, c, k, x, z);
        }
      }
    }
  }

  private start(o: Obj, chunk: Chunk, index: number, fromX: number, fromZ: number): void {
    const f = this.list.find((k) => !k.active);
    if (!f) return;
    const swan = o.arch === ARCH.swan;
    f.active = true;
    f.swan = swan;
    f.down = false;
    f.obj = o;
    f.chunk = chunk;
    f.index = index;
    f.x = o.x;
    f.y = o.y;
    f.z = o.z;
    f.r = 4.5 + (index % 4);
    f.high = swan ? 2.6 : 4.5 + (index % 5) * 0.7;
    f.way = index % 2 ? 1 : -1;
    f.up = f.land = f.t = f.a = f.open = f.power = 0;
    // Not all in step. It begins with a stroke down.
    f.beat = 1.6 + (index % 7) * 0.2;
    // The circle lies on the far side of whatever it is that comes.
    const d = Math.hypot(o.x - fromX, o.z - fromZ) || 1;
    const side = f.way * 0.9;
    const ux = (o.x - fromX) / d;
    const uz = (o.z - fromZ) / d;
    const dx = ux * Math.cos(side) - uz * Math.sin(side);
    const dz = ux * Math.sin(side) + uz * Math.cos(side);
    f.cx = o.x + dx * f.r;
    f.cz = o.z + dz * f.r;
    f.from = Math.atan2(-dz, -dx);
    o.state = State.Driven;
    if (swan && o.y === 0) this.onSplash(o.x, o.z, 0.7);
    if (this.quiet > 0) return;
    this.quiet = 3;
    this.onFlight(o.x, o.z);
  }

  private fly(f: Flight, dt: number, env: { x: number; z: number; r: number }): void {
    const o = f.obj;
    // Unloaded together with its chunk, or taken by something else.
    if (f.chunk.objs[f.index] !== o || o.chunk !== f.chunk || o.state !== State.Driven) {
      f.active = false;
      return;
    }
    f.t += dt;
    if (f.down) {
      f.open = Math.max(0, f.open - dt / OPEN);
      if (f.open === 0) return this.sit(f);
      f.lift += (GLIDE - f.lift) * damp(9, dt);
      wing(o, f.open, f.lift);
      // The last hand's breadth comes down more gently than the glide.
      o.y = Math.max(f.y, o.y - TOUCH * dt);
      this.world.stage.moved(o);
      return;
    }
    if (f.y > 0 && !perched(f.chunk, f.index)) f.y = Math.max(0, f.y - SINK * dt);
    // Slowly at first: a heavy start.
    f.a += PACE * dt * clamp(0.25 + f.t * 0.9, 0, 1);
    const round = 2 * Math.PI;
    if (f.t > FLIGHT && this.calm(f, env)) {
      if (f.land === 0) f.land = Math.ceil((f.a + 2.4) / round) * round;
    } else f.land = 0;
    if (f.land > 0) {
      const left = f.land - f.a;
      if (left <= 0) return this.touch(f);
      f.up += (clamp((left - (f.swan ? 0.35 : 0)) / 2.4, 0, 1) - f.up) * damp(6, dt);
    } else f.up += ((f.swan && f.t < RUN ? 0.04 : 1) - f.up) * damp(1.5, dt);
    const a = f.from + f.way * f.a;
    o.x = f.cx + Math.cos(a) * f.r;
    o.z = f.cz + Math.sin(a) * f.r;
    o.y = f.y + f.up * (f.high + 0.5 * Math.sin(f.t * 1.3 + f.index));
    // Up with strong strokes. High up a gull rests on its wings now and then, and all of them glide down.
    const high = f.up > 0.85 && Math.sin(f.t * 0.9 + f.index) > 0.3;
    const glides = this.still || (f.land > 0 ? f.land - f.a < 1.6 && f.land - f.a > 0.45 : high && !f.swan);
    f.open = Math.min(1, f.open + dt / OPEN);
    f.power += ((glides ? 0 : 1) - f.power) * damp(7, dt);
    f.beat += dt * (f.swan ? BEAT.swan : BEAT.gull);
    f.lift = GLIDE + (Math.sin(f.beat) - GLIDE) * f.power;
    wing(o, f.open, f.lift);
    o.setYaw(Math.atan2(-Math.sin(a) * f.way, Math.cos(a) * f.way));
    this.world.stage.moved(o);
  }

  /** Has whatever it was gone away? */
  private calm(f: Flight, env: { x: number; z: number; r: number }): boolean {
    if (Math.hypot(f.x - env.x, f.z - env.z) < env.r * 1.7 + 7) return false;
    for (const b of this.boats.list) if (b.active && b.up && Math.hypot(b.obj.x - f.x, b.obj.z - f.z) < b.r + 9) return false;
    return true;
  }

  /** Back on the water or on the post, with the wings still open. */
  private touch(f: Flight): void {
    const o = f.obj;
    f.down = true;
    o.x = f.x;
    o.z = f.z;
    this.world.stage.moved(o);
    if (f.swan && f.y === 0) this.onSplash(o.x, o.z, 0.7);
  }

  private sit(f: Flight): void {
    const o = f.obj;
    f.active = false;
    o.y = f.y;
    wing(o, 0, 0);
    o.state = State.Still;
    this.world.stage.moved(o);
  }
}
