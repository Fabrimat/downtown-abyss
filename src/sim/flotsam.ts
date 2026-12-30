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
import { ARCH, FLAT } from './archetypes';
import { MAX_BODIES, type Bodies } from './bodies';
import { draught } from './buoyancy';
import { shoals } from './founder';
import { rounds } from './plan/rounds';
import { CH } from './terrain';
import { State, type Obj, type World } from './world';

/** Metres per second at which things drift. */
const DRIFT = 0.34;
/** Seconds between two looks ahead, and metres that are looked. */
const LOOK = 0.6;
const AHEAD = 0.8;
/** Radians per second at which they turn, at most. */
const TURN = 0.03;
/** Metres between two places along something at which there has to be water. Less than AHEAD, so that every look away from the shore counts. */
const EVERY = 0.75;
/** The solver keeps this many places for what the hole takes. */
const SPARE = MAX_BODIES / 2;

interface Rest {
  /** Height at which it floats, or NaN for what lies on the bed. */
  y: number;
  phase: number;
  /** Way that it takes for now, in metres per second. */
  vx: number;
  vz: number;
  /** Radians per second that it turns for now. */
  turn: number;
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
    this.rest.set(o, { y: draught(o.arch) < 1 ? o.y : NaN, phase: phase * TAU, vx: 0, vz: 0, turn: 0, look: phase * LOOK, seen: this.pass });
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
      if (o.stands || o === held || o.state !== State.Still || o.arch.cat === 'people' || this.bodies.count >= SPARE) continue;
      if (world.land.ground(o.x, o.z) < world.land.tide(o.x, o.z) && world.open(o.x, o.z)) this.bodies.add(o);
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
      // It turns a little on its way, where there is room for that.
      r.turn = TURN * Math.sin(r.phase * 3 + this.time * 0.1);
      if (!this.free(o, o.x, o.z, r.turn * LOOK * 2)) r.turn = 0;
      // Along something that is in the way rather than not at all.
      for (const off of WAYS) {
        const x = o.x + Math.sin(wind + off) * AHEAD;
        const z = o.z + Math.cos(wind + off) * AHEAD;
        if (!this.free(o, x, z, r.turn * LOOK * 2)) {
          if (r.turn === 0 || !this.free(o, x, z, 0)) continue;
          r.turn = 0;
        }
        const v = (DRIFT * (off === 0 ? 1 : 0.5)) / AHEAD;
        r.vx = (x - o.x) * v;
        r.vz = (z - o.z) * v;
        break;
      }
    }
    o.x += r.vx * dt;
    o.z += r.vz * dt;
    o.y = r.y + 0.05 * Math.sin(this.time * 1.4 + r.phase) + 0.03 * Math.sin(this.time * 2.3 + r.phase * 2);
    const s = (r.turn * dt) / 2;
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

  /**
   * Is there water for all of it at (x, z), turned by an angle, and nothing that it would run into?
   * Whoever is too close already, or lies on the shore with a part of it, may move away.
   */
  private free(o: Obj, x: number, z: number, turn: number): boolean {
    const { world } = this;
    const lx = leanX(o);
    const lz = leanZ(o);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const tx = lx * c + lz * s;
    const tz = lz * c - lx * s;
    const dry = this.dry(o, x, z, tx, tz);
    if (dry > 0 && dry >= this.dry(o, o.x, o.z, lx, lz)) return false;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const near = world.chunkAt(x + i * CH, z + j * CH);
        if (!near) continue;
        for (const n of near.data.floats) {
          const q = near.objs[n];
          if (q && q.state === State.Still && !FLAT.has(q.arch.key) && q.arch !== ARCH.containership && blocks(q, o, x, z, tx, tz)) return false;
        }
      }
    }
    for (const q of world.strays) if (q !== o && (q.stands ? shoals(q) : q.y > -1.5) && blocks(q, o, x, z, tx, tz)) return false;
    for (const q of world.liners) if (alongside(q, o, x, z)) return false;
    return true;
  }

  /** How much of it lies on land, with its foot at (x, z) and its top (tx, tz) from there. 0 is water for all of it. */
  private dry(o: Obj, x: number, z: number, tx: number, tz: number): number {
    const { world } = this;
    const { reach } = o;
    // What lies on its side is as long as it was high.
    const long = Math.hypot(tx, tz);
    const parts = long > 0.6 ? Math.ceil(long / EVERY) : 0;
    let sum = 0;
    for (let k = 0; k <= parts; k++) {
      const part = parts && k / parts;
      for (let side = 0; side < 4; side++) {
        const px = x + tx * part + (side === 0 ? reach : side === 1 ? -reach : 0);
        const pz = z + tz * part + (side === 2 ? reach : side === 3 ? -reach : 0);
        if (!world.chunkAt(px, pz)) return Infinity;
        sum += Math.max(0, world.land.ground(px, pz) - (world.land.tide(px, pz) - 0.3));
        if (!world.open(px, pz)) sum++;
      }
    }
    return sum;
  }
}

/** Headings that are tried, away from the wind. */
const WAYS = [0, 0.9, -0.9] as const;

/** How far the top of something is from its foot, seen from above. */
const leanX = (o: Obj): number => 2 * (o.qx * o.qy - o.qw * o.qz) * o.arch.h * o.sy;
const leanZ = (o: Obj): number => 2 * (o.qy * o.qz + o.qw * o.qx) * o.arch.h * o.sy;

/** How far a point is from the line between (ax, az) and (ax + dx, az + dz). */
function off(px: number, pz: number, ax: number, az: number, dx: number, dz: number): number {
  const long = dx * dx + dz * dz;
  const t = long > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / long)) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

/** The least distance between two things from foot to top, the second one with its foot at (x, z) and its top (tx, tz) from there. */
function between(q: Obj, x: number, z: number, tx: number, tz: number): number {
  const ax = leanX(q);
  const az = leanZ(q);
  const cross = ax * tz - az * tx;
  if (cross !== 0) {
    const t = ((x - q.x) * tz - (z - q.z) * tx) / cross;
    const u = ((x - q.x) * az - (z - q.z) * ax) / cross;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.min(off(q.x, q.z, x, z, tx, tz), off(q.x + ax, q.z + az, x, z, tx, tz), off(x, z, q.x, q.z, ax, az), off(x + tx, z + tz, q.x, q.z, ax, az));
}

/** The same for a ship that is far longer than wide. */
function alongside(q: Obj, o: Obj, x: number, z: number): boolean {
  const [sin, cos] = [2 * q.qw * q.qy, 1 - 2 * q.qy * q.qy];
  let hit = false;
  rounds(q.arch.w * q.sx, q.arch.d * q.sz, (by, r) => {
    const [px, pz] = [q.x + sin * by, q.z + cos * by];
    const near = Math.hypot(px - x, pz - z);
    if (near < r + o.reach && near < Math.hypot(px - o.x, pz - o.z)) hit = true;
  });
  return hit;
}

function blocks(q: Obj, o: Obj, x: number, z: number, tx: number, tz: number): boolean {
  const by = q.reach + o.reach;
  // Most are nowhere near.
  if (Math.hypot(q.x - x, q.z - z) > by + q.arch.h * q.sy + o.arch.h * o.sy) return false;
  const near = between(q, x, z, tx, tz);
  return near < by && near < between(q, o.x, o.z, leanX(o), leanZ(o));
}
