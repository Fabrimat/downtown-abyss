/**
 * Gulls and swans sit on the water, or on a post, until the hole or a boat comes too close. Then they
 * fly up, circle, and come down again on the same spot when it is quiet.
 *
 * A bird never leaves its chunk: it stays an item of the plan, so it can be neither lost nor counted
 * twice. Some of them notice the hole very late.
 */
import { clamp, damp } from '../core/math';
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
  wings = 1;
}

export class Birds {
  readonly list: Flight[] = [];
  /** Called when a flock takes off. */
  onFlight: (x: number, z: number) => void = () => undefined;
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
    f.obj = o;
    f.chunk = chunk;
    f.index = index;
    f.x = o.x;
    f.y = o.y;
    f.z = o.z;
    f.r = 4.5 + (index % 4);
    f.high = swan ? 2.6 : 4.5 + (index % 5) * 0.7;
    f.way = index % 2 ? 1 : -1;
    f.wings = o.sx;
    f.up = f.land = f.t = f.a = 0;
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
    if (f.y > 0 && !perched(f.chunk, f.index)) f.y = Math.max(0, f.y - SINK * dt);
    // Slowly at first: a heavy start.
    f.a += PACE * dt * clamp(0.25 + f.t * 0.9, 0, 1);
    const round = 2 * Math.PI;
    if (f.t > FLIGHT && this.calm(f, env)) {
      if (f.land === 0) f.land = Math.ceil((f.a + 2.4) / round) * round;
    } else f.land = 0;
    if (f.land > 0) {
      const left = f.land - f.a;
      if (left <= 0) return this.sit(f);
      f.up += (clamp(left / 2.4, 0, 1) - f.up) * damp(6, dt);
    } else f.up += (1 - f.up) * damp(1.5, dt);
    const a = f.from + f.way * f.a;
    o.x = f.cx + Math.cos(a) * f.r;
    o.z = f.cz + Math.sin(a) * f.r;
    o.y = f.y + f.up * (f.high + 0.5 * Math.sin(f.t * 1.3 + f.index));
    o.sx = f.wings + (1 - f.wings) * Math.min(1, f.t * 3, f.land > 0 ? (f.land - f.a) * 3 : 1);
    // Wings that beat, with a rest now and then.
    o.sy = 1 + (Math.sin(f.t * 0.9 + f.index) > 0.55 ? 0 : 0.9 * Math.sin(f.t * 13 + f.index));
    o.setYaw(Math.atan2(-Math.sin(a) * f.way, Math.cos(a) * f.way));
    this.world.stage.moved(o);
  }

  /** Has whatever it was gone away? */
  private calm(f: Flight, env: { x: number; z: number; r: number }): boolean {
    if (Math.hypot(f.x - env.x, f.z - env.z) < env.r * 1.7 + 7) return false;
    for (const b of this.boats.list) if (b.active && b.up && Math.hypot(b.obj.x - f.x, b.obj.z - f.z) < b.r + 9) return false;
    return true;
  }

  private sit(f: Flight): void {
    const o = f.obj;
    f.active = false;
    o.x = f.x;
    o.z = f.z;
    o.y = f.y;
    o.sx = f.wings;
    o.sy = 1;
    o.state = State.Still;
    this.world.stage.moved(o);
  }
}
