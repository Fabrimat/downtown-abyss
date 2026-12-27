/**
 * What becomes of things of the land that have come to rest in open water. What floats drifts with the wind
 * and can be eaten there. What has gone down lies on the bed, where a hole that passes above still gets it.
 *
 * The fall into the water, the rocking and the sinking are done by the solver in `bodies.ts`. Once something
 * lies still it is an ordinary stray again. From then on this file moves what floats, which takes no place
 * in the solver.
 */
import { TAU } from '../core/math';
import { hash01 } from '../core/rng';
import { FLAT } from './archetypes';
import { MAX_BODIES, type Bodies } from './bodies';
import { draught } from './buoyancy';
import { CH, WATER } from './terrain';
import { State, type Obj, type World } from './world';

/** Metres per second at which things drift. */
const DRIFT = 0.34;
/** Seconds between two looks ahead, and metres that are looked. */
const LOOK = 0.6;
const AHEAD = 0.8;
/** The solver keeps this many places for what the hole takes. */
const SPARE = MAX_BODIES / 2;

interface Rest {
  /** Height at which it floats, or NaN for what lies on the bed. */
  y: number;
  phase: number;
  /** Way that it takes for now, in metres per second. */
  vx: number;
  vz: number;
  look: number;
  seen: number;
}

export class Flotsam {
  /** Everything that has come to rest in the water. */
  private readonly rest = new Map<Obj, Rest>();
  private time = 0;
  private pass = 0;

  constructor(
    private readonly world: World,
    private readonly bodies: Bodies,
  ) {
    bodies.onSettled = (o) => this.settle(o);
  }

  /** How many things float about. */
  get afloat(): number {
    let n = 0;
    for (const r of this.rest.values()) if (!Number.isNaN(r.y)) n++;
    return n;
  }

  private settle(o: Obj): void {
    const phase = hash01(Math.round(o.x * 16), Math.round(o.z * 16));
    this.rest.set(o, { y: draught(o.arch) < 1 ? o.y : NaN, phase: phase * TAU, vx: 0, vz: 0, look: phase * LOOK, seen: this.pass });
  }

  /** `held` hangs on a cable and is nobody's flotsam. */
  update(dt: number, held: Obj | null): void {
    this.time += dt;
    this.pass++;
    const { world, rest } = this;
    const { strays } = world;
    // The wind turns slowly, and is the same everywhere.
    const wind = hash01(world.seed, 71) * TAU + 0.9 * Math.sin(this.time * 0.021) + 0.5 * Math.sin(this.time * 0.053);
    for (let k = strays.length - 1; k >= 0; k--) {
      const o = strays[k]!;
      const r = rest.get(o);
      if (r) {
        r.seen = this.pass;
        if (!Number.isNaN(r.y)) this.drift(o, r, dt, wind);
        continue;
      }
      // Left on the water by somebody. It takes its turn when the solver has room.
      if (o === held || o.state !== State.Still || o.arch.cat === 'people' || this.bodies.count >= SPARE) continue;
      if (world.land.ground(o.x, o.z) < WATER && world.open(o.x, o.z)) this.bodies.add(o);
    }
    // Eaten, or out of sight and gone. The object may be something else by now.
    rest.forEach(this.forget);
  }

  private readonly forget = (r: Rest, o: Obj): void => {
    if (r.seen !== this.pass) this.rest.delete(o);
  };

  private drift(o: Obj, r: Rest, dt: number, wind: number): void {
    const { world } = this;
    if (world.frozen(o.x, o.z)) return;
    r.look -= dt;
    if (r.look <= 0) {
      r.look += LOOK;
      r.vx = r.vz = 0;
      // Along something that is in the way rather than not at all.
      for (const off of WAYS) {
        const dx = Math.sin(wind + off);
        const dz = Math.cos(wind + off);
        if (!this.free(o, o.x + dx * AHEAD, o.z + dz * AHEAD)) continue;
        const v = DRIFT * (off === 0 ? 1 : 0.5);
        r.vx = dx * v;
        r.vz = dz * v;
        break;
      }
    }
    o.x += r.vx * dt;
    o.z += r.vz * dt;
    o.y = r.y + 0.05 * Math.sin(this.time * 1.4 + r.phase) + 0.03 * Math.sin(this.time * 2.3 + r.phase * 2);
    // It turns a little on its way.
    const s = 0.015 * dt * Math.sin(r.phase * 3 + this.time * 0.1);
    const { qx, qy, qz, qw } = o;
    o.qx = qx + s * qz;
    o.qy = qy + s * qw;
    o.qz = qz - s * qx;
    o.qw = qw - s * qy;
    const n = 1 / Math.hypot(o.qx, o.qy, o.qz, o.qw);
    o.qx *= n;
    o.qy *= n;
    o.qz *= n;
    o.qw *= n;
    world.stage.moved(o);
  }

  /** Is there water for all of it, and nothing that it would run into? Whoever is too close already may move away. */
  private free(o: Obj, x: number, z: number): boolean {
    const { world } = this;
    const { reach } = o;
    // What lies on its side is as long as it was high: water at its foot, in the middle and at its top.
    const lx = leanX(o) / 2;
    const lz = leanZ(o) / 2;
    const parts = Math.hypot(lx, lz) > 0.3 ? 3 : 1;
    for (let k = 0; k < 4 * parts; k++) {
      const side = k % 4;
      const part = (k - side) / 4;
      const px = x + lx * part + (side === 0 ? reach : side === 1 ? -reach : 0);
      const pz = z + lz * part + (side === 2 ? reach : side === 3 ? -reach : 0);
      if (!world.chunkAt(px, pz) || world.land.ground(px, pz) > WATER - 0.3 || !world.open(px, pz)) return false;
    }
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const c = world.chunkAt(x + i * CH, z + j * CH);
        if (!c) continue;
        for (const n of c.data.floats) {
          const q = c.objs[n];
          if (q && q.state === State.Still && !FLAT.has(q.arch.key) && blocks(q, o, x, z)) return false;
        }
      }
    }
    for (const q of world.strays) if (q !== o && q.y > -1.5 && blocks(q, o, x, z)) return false;
    return true;
  }
}

/** Headings that are tried, away from the wind. */
const WAYS = [0, 0.9, -0.9] as const;

/** How far the top of something is from its foot, seen from above. */
const leanX = (o: Obj): number => 2 * (o.qx * o.qy - o.qw * o.qz) * o.arch.h * o.sy;
const leanZ = (o: Obj): number => 2 * (o.qy * o.qz + o.qw * o.qx) * o.arch.h * o.sy;

/** The least distance between two things from foot to top, the second one with its foot at (x, z). */
function between(q: Obj, o: Obj, x: number, z: number): number {
  const ax = leanX(q) / 2;
  const az = leanZ(q) / 2;
  const bx = leanX(o) / 2;
  const bz = leanZ(o) / 2;
  let least = Infinity;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) least = Math.min(least, Math.hypot(q.x + ax * i - x - bx * j, q.z + az * i - z - bz * j));
  return least;
}

function blocks(q: Obj, o: Obj, x: number, z: number): boolean {
  const by = q.reach + o.reach;
  // Most are nowhere near.
  if (Math.hypot(q.x - x, q.z - z) > by + q.arch.h * q.sy + o.arch.h * o.sy) return false;
  const near = between(q, o, x, z);
  return near < by && near < between(q, o, o.x, o.z);
}
