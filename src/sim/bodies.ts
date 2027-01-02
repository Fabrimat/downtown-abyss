/**
 * Small rigid body solver for the few objects at the edge of the hole.
 * Each body is a box whose eight corners collide with a ground plane that has a
 * round opening. Tipping over the rim needs no special case: corners above the
 * opening are simply not supported.
 *
 * All of this happens in ground space, where the land is level. What a slope does is pull:
 * it adds the part of gravity that points downhill to everything that rests on the ground.
 *
 * On open water the level ground is the surface of the water, and it carries nobody: see `wade`.
 */
import { clamp, damp, smoothstep } from '../core/math';
import { AFLOAT, ARCH, FOOTED } from './archetypes';
import { DRY, SUNK, air, draught, rights } from './buoyancy';
import type { Gap, Gaps } from './gaps';
import { stepLid } from './lid';
import { ON } from './plan/platforms';
import { saddled } from './saddles';
import { NEAR, Wall, measure } from './solids';
import { Obj, State, type World } from './world';

export interface HoleShape {
  x: number;
  z: number;
  r: number;
  vx: number;
  vz: number;
}

export class Body {
  obj!: Obj;
  active = false;
  /** Centre of mass. */
  px = 0;
  py = 0;
  pz = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  wx = 0;
  wy = 0;
  wz = 0;
  hx = 0;
  hy = 0;
  hz = 0;
  /** Inverse of the (isotropic) moment of inertia, for unit mass. */
  invI = 0;
  age = 0;
  /** Seconds since its middle went over the opening, or -1. */
  caught = -1;
  eaten = false;
  /** Slope of the land underneath, and whether this is something that rolls down it. */
  gx = 0;
  gz = 0;
  rolls = false;
  /** Another opening that this one is going into, instead of the hole. */
  home: Gap | null = null;
  /** Seconds in which it slides toward its opening from any distance. */
  tow = 0;
  /** Metres of open water below its middle, 0 on land, and the height of the ground or the water there. */
  water = 0;
  level = 0;
  /** Stood on the bottom of the water, and has not tipped over yet: until then its posts carry it as the ground does. */
  footed = false;
  /** Seconds since it touched the water, or -1, and until the next bubble. */
  soaked = -1;
  fizz = 0;
  /** Metres that it is inside a wall. */
  deep = 0;
  /** Of a lid, see lid.ts: the way it was turned, how far it leans, and toward where. */
  yaw = 0;
  tip = 0;
  ux = 1;
  uz = 0;
}

export const MAX_BODIES = 110;
/** Metres per second by which something is moved to where it belongs, on top of its own speed. */
const SHOVE = 45;
/** Metres per second by which something leaves the wall that it is in. */
const PUSH = 7;
/** Steeper than this, round things roll. */
const ROLL = 0.08;
/** Seconds of rolling before the ground starts to hold a stone back. */
const ROLL_TIME = 5;
/** Metres per second towards the street for what falls off a roof. */
const TIP = 1.8;
/** Gravity in and over water, the same for every hole. */
const WET_G = 14;
/** A step in the ground at the water that is as high as this is a wall. */
const WALL = 0.25;
/** Seconds that bubbles come up from something that sinks, and between two of them. */
const FIZZ = 4.5;
const BUBBLE = 0.16;
/** Cosine of the angle at which what stands in the water has lost its footing. */
const TIPPED = 0.9;
/** Seconds after which something in the water leaves the solver, still or not. */
const SOAK = 24;

export class Bodies {
  readonly list: Body[] = [];
  /** 1 while gulping: edible bodies are pulled in from further away. */
  gulp = 0;
  /** Something that somebody else moves: nothing on the loose knocks it over, however light it is. */
  steady: Obj | null = null;
  /** Something as wide as 2 r falls into the water, air comes up from it, and it has come to rest there. */
  onSplash: (x: number, z: number, r: number) => void = () => {};
  onBubbles: (x: number, z: number, r: number) => void = () => {};
  onSettled: (o: Obj) => void = () => {};
  /** What is being counted right now. Something may come out of it, but not at the price of its own body. */
  private eating: Body | null = null;
  /** How the body that is being moved is turned, for `wade`. */
  private readonly turned: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  constructor(
    private readonly world: World,
    private readonly onSwallowed: (o: Obj) => void,
  ) {
    for (let i = 0; i < MAX_BODIES; i++) this.list.push(new Body());
  }

  get count(): number {
    let n = 0;
    for (const b of this.list) if (b.active) n++;
    return n;
  }

  /** Whatever stands on a slab of a platform goes with it: nothing is left in the air. */
  private unload(slab: Obj, vx: number, vz: number, home: Gap | null): void {
    // It stands upright, turned about its own middle.
    const [c, s] = [1 - 2 * slab.qy * slab.qy, 2 * slab.qw * slab.qy];
    const on: Obj[] = [];
    for (const chunk of this.world.chunks.values()) {
      for (const o of chunk.objs) {
        if (!o || o.state !== State.Still || o.y !== ON) continue;
        const [dx, dz] = [o.x - slab.x, o.z - slab.z];
        if (Math.abs(dx * c - dz * s) <= slab.arch.w / 2 + 0.05 && Math.abs(dx * s + dz * c) <= (slab.arch.d * slab.sz) / 2) on.push(o);
      }
    }
    for (const o of on) this.add(o, vx, vz, home);
  }

  /** Hands an object over to the solver, for the hole or for another opening. Returns null when all bodies are busy. */
  add(o: Obj, vx = 0, vz = 0, home: Gap | null = null): Body | null {
    let b: Body | null = null;
    for (const c of this.list) {
      if (!c.active) {
        b = c;
        break;
      }
    }
    b ??= this.hurry();
    if (!b) return null;
    this.world.detach(o);
    o.stands = false;
    o.state = State.Loose;
    const a = o.arch;
    b.obj = o;
    b.active = true;
    b.hx = Math.max(0.12, (a.w * o.sx) / 2);
    b.hy = Math.max(0.1, (a.h * o.sy) / 2);
    b.hz = Math.max(0.12, (a.d * o.sz) / 2);
    // Base centre to centre of mass: rotate (0, hy, 0) by the orientation.
    b.px = o.x + 2 * (o.qx * o.qy - o.qw * o.qz) * b.hy;
    b.py = o.y + (1 - 2 * (o.qx * o.qx + o.qz * o.qz)) * b.hy;
    b.pz = o.z + 2 * (o.qy * o.qz + o.qw * o.qx) * b.hy;
    b.vx = vx;
    b.vy = 0;
    b.vz = vz;
    b.wx = b.wy = b.wz = 0;
    b.invI = 3 / (b.hx * b.hx + b.hy * b.hy + b.hz * b.hz);
    b.age = 0;
    b.caught = -1;
    b.eaten = false;
    b.home = home;
    b.tow = b.deep = b.tip = 0;
    b.yaw = 2 * Math.atan2(o.qy, o.qw);
    if (o.top) this.topple(o.top, o, vx, vz, home);
    if (a.key === 'straittramdeck') this.unload(o, vx, vz, home);
    b.soaked = -1;
    b.fizz = 0;
    const { land } = this.world;
    b.level = land.surface(b.px, b.pz);
    b.footed = a.upright && o.lean === 0 && a.cat !== 'people' && a.cat !== 'animals' && (!AFLOAT.has(a.key) || FOOTED.has(a.key)) && this.world.open(o.x, o.z);
    this.sound(b);
    // At the edge of a quay its middle may be over the water while it still stands on land.
    if (b.water > 0) b.py += land.surface(o.x, o.z) - b.level;
    return b;
  }

  /** The house goes, and what stood on its roof tips over the edge above the door. */
  private topple(o: Obj, base: Obj, vx: number, vz: number, home: Gap | null): void {
    const fx = 2 * (base.qx * base.qz + base.qw * base.qy);
    const fz = 1 - 2 * (base.qx * base.qx + base.qy * base.qy);
    const b = this.add(o, vx + fx * TIP, vz + fz * TIP, home);
    if (b) {
      b.wx = fz * TIP * 0.5;
      b.wz = -fx * TIP * 0.5;
      return;
    }
    // No room in the solver: it stands where the house was, for the next bite.
    o.base = base.top = null;
    o.state = State.Still;
    o.y = 0;
    this.world.solids.add(o);
    this.world.stage.moved(o);
  }

  /** Is anything on its way down through this opening? */
  busy(g: Gap): boolean {
    for (const b of this.list) if (b.active && b.home === g && b.caught >= 0 && !b.eaten && b.age < 6) return true;
    return false;
  }

  /** An opening has closed. What fell in is gone, the rest is ordinary rubble again. */
  leave(g: Gap): void {
    for (const b of this.list) {
      if (!b.active || b.home !== g) continue;
      b.home = null;
      b.caught = -1;
      if (!b.eaten) continue;
      b.active = false;
      this.world.destroy(b.obj);
    }
  }

  /** Makes room: whatever has fallen deepest, and has been counted, is gone a little early. */
  private hurry(): Body | null {
    let deepest: Body | null = null;
    for (const b of this.list) if (b.eaten && b !== this.eating && b.py + Math.max(b.hx, b.hy, b.hz) < -0.4 && (!deepest || b.py < deepest.py)) deepest = b;
    if (deepest) {
      deepest.active = false;
      this.world.destroy(deepest.obj);
    }
    return deepest;
  }

  step(dt: number, main: HoleShape, bite: number, gaps?: Gaps): void {
    const sub = dt > 0.018 ? 2 : 1;
    for (const b of this.list) {
      if (!b.active) continue;
      // Whatever rolls under it, the hole comes first.
      if (b.home && b.caught < 0 && Math.hypot(b.px - main.x, b.pz - main.z) < main.r) b.home = null;
      const hole = b.home && gaps ? gaps.at(b.home, b.px, b.pz) : main;
      const { land } = this.world;
      land.slope(b.px, b.pz);
      b.gx = land.gx;
      b.gz = land.gz;
      b.rolls = b.obj.arch.round && b.caught < 0 && b.gx * b.gx + b.gz * b.gz > ROLL * ROLL;
      // Whatever stood upright settles onto the slope, or into the shaft, as it falls over.
      b.obj.lean = Math.min(1, b.obj.lean + dt * 1.8);
      const { px, pz } = b;
      for (let k = 0; k < sub; k++) this.integrate(b, dt / sub, hole, b.home ? 1 : bite);
      this.bank(b, px, pz);
      this.finish(b, hole, b.home ? 1 : bite);
      // In the water the edge of the land is the only wall, see `bank`.
      if (b.active && b.caught < 0 && !b.eaten && b.water <= 0) this.collide(b, dt, hole, b.home ? 1 : bite);
    }
  }

  clear(): void {
    for (const b of this.list) {
      if (b.active) {
        b.active = false;
        this.world.destroy(b.obj);
      }
    }
  }

  /** Measures the open water below its middle. */
  private sound(b: Body): void {
    const { qx, qz } = b.obj;
    if (b.footed && 1 - 2 * (qx * qx + qz * qz) > TIPPED) {
      b.water = 0;
      return;
    }
    b.footed = false;
    const deep = this.world.land.tide(b.px, b.pz) - this.world.land.ground(b.px, b.pz);
    b.water = deep > 0 && this.world.open(b.px, b.pz) ? deep : 0;
  }

  /** Half of its height the way it lies now. */
  private half(b: Body): number {
    const { qx, qy, qz, qw } = b.obj;
    return Math.abs(2 * (qx * qy + qw * qz)) * b.hx + Math.abs(1 - 2 * (qx * qx + qz * qz)) * b.hy + Math.abs(2 * (qy * qz - qw * qx)) * b.hz;
  }

  /** The edge between land and water, where the level jumps: over it things fall down, and from below it is a wall. */
  private bank(b: Body, fromX: number, fromZ: number): void {
    const was = b.water;
    this.sound(b);
    const level = this.world.land.surface(b.px, b.pz);
    const up = level - b.level;
    if ((was > 0 || b.water > 0) && Math.abs(up) > WALL && b.caught < 0) {
      if (up > 0 && b.py - this.half(b) < up - 0.15) {
        b.px = fromX;
        b.pz = fromZ;
        b.vx *= -0.3;
        b.vz *= -0.3;
        b.water = was;
        return;
      }
      b.py -= up;
    }
    b.level = level;
  }

  /**
   * Open water: it carries every part of a body that is below its surface. What floats finds its own height,
   * from the rest the air goes out, and it sinks to the bed. Returns how far it has to come up from there.
   */
  private wade(b: Body, dt: number, m: readonly number[]): number {
    const { arch } = b.obj;
    const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = m as [number, number, number, number, number, number, number, number, number];
    const own = draught(arch);
    const sinks = own >= 1;
    const full = sinks ? Math.min(1, Math.max(0, b.soaked) / air(arch)) : 1;
    const weight = sinks ? DRY + (SUNK - DRY) * full : own;
    // The engine pulls the front of a car down first.
    const nose = sinks && arch.cat === 'vehicles' ? 0.3 * (1 - full) : 0;
    const half = Math.max(0.05, this.half(b));
    let wet = 0;
    let lift = 0;
    for (let c = 0; c < 8; c++) {
      const lx = c & 1 ? b.hx : -b.hx;
      const ly = c & 2 ? b.hy : -b.hy;
      const lz = c & 4 ? b.hz : -b.hz;
      const rx = m00 * lx + m01 * ly + m02 * lz;
      const ry = m10 * lx + m11 * ly + m12 * lz;
      const rz = m20 * lx + m21 * ly + m22 * lz;
      // One eighth of it, half as far from the middle as its corner.
      const under = clamp(0.5 - (b.py + ry * 0.5) / half, 0, 1) / 8;
      wet += under;
      const j = ((WET_G * under) / weight) * (c & 4 ? 1 - nose : 1 + nose) * dt;
      b.vy += j;
      b.wx -= rz * 0.5 * j * b.invI;
      b.wz += rx * 0.5 * j * b.invI;
      const y = b.py + ry + b.water;
      if (y >= 0) continue;
      const fall = b.vy + b.wz * rx - b.wx * rz;
      if (fall < 0) {
        const push = (-1.05 * fall) / (1 + (rx * rx + rz * rz) * b.invI);
        b.vy += push;
        b.wx -= rz * push * b.invI;
        b.wz += rx * push * b.invI;
        const hold = 1 - damp(3, dt);
        b.vx *= hold;
        b.vz *= hold;
      }
      lift = Math.max(lift, Math.min(0.08, -y * 0.35));
    }
    if (rights(arch)) {
      b.wx -= m21 * 7 * dt;
      b.wz += m01 * 7 * dt;
    }
    if (wet > 0) {
      if (b.soaked < 0) {
        b.soaked = 0;
        this.onSplash(b.px, b.pz, Math.min(b.obj.reach, 0.4 + b.hx + b.hz) * clamp(-b.vy / 5, 0.35, 1));
      }
      b.soaked += dt;
      const slow = 1 - damp(1.1 * wet + 0.2, dt);
      b.vx *= slow;
      b.vz *= slow;
      b.vy *= 1 - damp(1.2 + 3 * wet, dt);
      const calm = 1 - damp(1.2 + 1.4 * wet, dt);
      b.wx *= calm;
      b.wy *= calm;
      b.wz *= calm;
      b.fizz -= dt;
      if (sinks && wet > 0.6 && b.fizz <= 0 && b.soaked < air(arch) + FIZZ) {
        b.fizz = BUBBLE;
        this.onBubbles(b.px, b.pz, Math.min(b.hx, b.hz));
      }
    }
    return lift;
  }

  private integrate(b: Body, dt: number, hole: HoleShape, bite: number): void {
    const o = b.obj;
    const R = hole.r;
    const gulp = b.home ? 0 : this.gulp;
    b.age += dt;

    let dx = hole.x - b.px;
    let dz = hole.z - b.pz;
    let dist = Math.hypot(dx, dz);
    const edible = o.need <= R * bite;
    const inward = 1 / Math.max(dist, 0.001);
    // The gulp that could hold it is over and the hole has moved on. The next gulp must not haul it across the city.
    if (!edible && b.caught >= 0 && b.py > 0 && dist > R) b.caught = -1;
    if (edible && b.caught < 0 && dist < R * 0.86) {
      // Over the edge. Lean toward the opening; heavy, tall things lean slowly.
      b.caught = 0;
      const lean = 2.6 / (1 + b.hy * 0.12);
      b.wx += dz * inward * lean;
      b.wz -= dx * inward * lean;
    }
    // The hole was thrown away from under it before it could fall: it can only slide after it.
    if (b.caught >= 0 && b.py > 0 && dist > R * 1.35) {
      b.caught = -1;
      b.tow = 0.6;
    }
    const g = 15 + 1.7 * R;
    const wet = b.water > 0 && b.caught < 0 && !b.eaten;
    b.vy -= (wet ? WET_G : g * (b.caught >= 0 ? 1.35 : 1)) * dt;
    if (!wet && b.caught < 0 && (b.gx !== 0 || b.gz !== 0) && b.py < Math.max(b.hx, b.hy, b.hz) + 0.3) {
      const a = (g / (1 + b.gx * b.gx + b.gz * b.gz)) * dt;
      b.vx -= b.gx * a;
      b.vz -= b.gz * a;
      if (b.rolls) {
        const drag = 1 - damp(0.5 + Math.max(0, b.age - ROLL_TIME) * 6, dt);
        b.vx *= drag;
        b.vz *= drag;
        // Rolling without slipping.
        const k = damp(9, dt) / Math.max(0.2, Math.min(b.hx, b.hy, b.hz));
        const keep = 1 - damp(9, dt);
        b.wx = b.wx * keep + b.vz * k;
        b.wz = b.wz * keep - b.vx * k;
      }
    }
    if (edible) {
      if (b.caught >= 0) {
        // The hole moves quickly: whatever it caught travels with it.
        b.caught += dt;
        const k = damp(11, dt);
        const pull = Math.min(2.6, 40 * inward);
        b.vx += (hole.vx + dx * pull - b.vx) * k;
        b.vz += (hole.vz + dz * pull - b.vz) * k;
      } else {
        b.tow -= dt;
        const range = R * 1.23 + gulp * (R * 1.5 + 4);
        if (b.tow > 0 || dist < range + Math.min(o.reach, R) * 0.5) {
          const a = 5 + R * 1.6 + (b.tow > 0 ? 1 : gulp) * (26 + R * 3);
          b.vx += dx * inward * a * dt;
          b.vz += dz * inward * a * dt;
          // However far away it comes from, it can be seen coming.
          const v = Math.hypot(b.vx, b.vz);
          const top = (b.tow > 0 ? 22 : 60) + R * 2;
          if (v > top) {
            b.vx *= top / v;
            b.vz *= top / v;
          }
        }
      }
    }

    if (o.arch === ARCH.lid && !wet) return stepLid(b, dt, hole);

    // The footprint that collides narrows as the centre of mass crosses the rim, so
    // something that counts as edible can never get stuck across the opening.
    let squeeze = 1;
    if (edible) {
      const fit = Math.min(1, (0.72 * R) / Math.hypot(b.hx, b.hz));
      squeeze = 1 + (fit - 1) * smoothstep(1.0, 0.55, dist / R);
    }

    const { qx, qy, qz, qw } = o;
    // Rotation matrix rows.
    const m00 = 1 - 2 * (qy * qy + qz * qz);
    const m01 = 2 * (qx * qy - qw * qz);
    const m02 = 2 * (qx * qz + qw * qy);
    const m10 = 2 * (qx * qy + qw * qz);
    const m11 = 1 - 2 * (qx * qx + qz * qz);
    const m12 = 2 * (qy * qz - qw * qx);
    const m20 = 2 * (qx * qz - qw * qy);
    const m21 = 2 * (qy * qz + qw * qx);
    const m22 = 1 - 2 * (qx * qx + qy * qy);
    let lift = 0;
    let shoveX = 0;
    let shoveZ = 0;
    if (wet) {
      const m = this.turned;
      m[0] = m00;
      m[1] = m01;
      m[2] = m02;
      m[3] = m10;
      m[4] = m11;
      m[5] = m12;
      m[6] = m20;
      m[7] = m21;
      m[8] = m22;
      lift = this.wade(b, dt, m);
    }
    for (let c = wet ? 8 : 0; c < 8; c++) {
      const lx = (c & 1 ? b.hx : -b.hx) * squeeze;
      const ly = c & 2 ? b.hy : -b.hy;
      const lz = (c & 4 ? b.hz : -b.hz) * squeeze;
      const rx = m00 * lx + m01 * ly + m02 * lz;
      const ry = m10 * lx + m11 * ly + m12 * lz;
      const rz = m20 * lx + m21 * ly + m22 * lz;
      const y = b.py + ry;
      if (y >= 0) continue;
      const ex = b.px + rx - hole.x;
      const ez = b.pz + rz - hole.z;
      const d = Math.hypot(ex, ez);
      if (d < R) continue;
      // Velocity of the corner.
      const cvx = b.vx + b.wy * rz - b.wz * ry;
      const cvy = b.vy + b.wz * rx - b.wx * rz;
      const cvz = b.vz + b.wx * ry - b.wy * rx;
      if (b.py > 0) {
        // Ground: push up, with friction. The rim gives way shortly after the fall begins.
        if (b.caught > 0.16) continue;
        if (cvy < 0) {
          const arm = rx * rx + rz * rz;
          const j = (-1.12 * cvy) / (1 + arm * b.invI);
          b.vy += j;
          b.wx += -rz * j * b.invI;
          b.wz += rx * j * b.invI;
          const slip = Math.hypot(cvx, cvz);
          if (slip > 0.001) {
            const grip = b.rolls || (edible && (gulp > 0 || b.tow > 0)) ? 0.08 : 0.55;
            const f = Math.min(grip * j, slip / (1 + (ry * ry + arm) * b.invI)) / slip;
            const fx = -cvx * f;
            const fz = -cvz * f;
            b.vx += fx;
            b.vz += fz;
            b.wx += ry * fz * b.invI;
            b.wy += (rz * fx - rx * fz) * b.invI;
            b.wz += -ry * fx * b.invI;
          }
        }
        lift = Math.max(lift, Math.min(0.06 + R * 0.01, -y * 0.35));
      } else {
        // Wall of the shaft: push toward the axis.
        const nx = -ex / d;
        const nz = -ez / d;
        const vn = cvx * nx + cvz * nz;
        if (vn < 0) {
          const tx = -ry * nz;
          const ty = rx * -nz + rz * nx;
          const tz = ry * nx;
          const arm = tx * tx + ty * ty + tz * tz;
          const j = (-1.2 * vn) / (1 + arm * b.invI);
          b.vx += nx * j;
          b.vz += nz * j;
          b.wx += ry * nz * j * b.invI;
          b.wy += (rz * nx - rx * nz) * j * b.invI;
          b.wz += -ry * nx * j * b.invI;
        }
        const pen = Math.min(d - R, R * 0.2);
        if (pen * nx * nx + pen * nz * nz > shoveX * shoveX + shoveZ * shoveZ) {
          shoveX = nx * pen * 0.4;
          shoveZ = nz * pen * 0.4;
        }
      }
    }
    b.py += lift;
    // What sinks in beside the opening is put right quickly, but nobody may see it leap.
    const most = SHOVE * dt;
    const push = Math.hypot(shoveX, shoveZ);
    const part = push > most ? most / push : 1;
    b.px += shoveX * part;
    b.pz += shoveZ * part;

    // Integrate. Spin is capped so nothing turns into a propeller.
    const spin = Math.hypot(b.wx, b.wy, b.wz);
    const cap = 7 / (1 + b.hy * 0.05);
    const s = spin > cap ? cap / spin : 1;
    b.wx *= s * 0.996;
    b.wy *= s * 0.985;
    b.wz *= s * 0.996;
    b.px += b.vx * dt;
    b.py += b.vy * dt;
    b.pz += b.vz * dt;
    const hx = b.wx * dt * 0.5;
    const hy = b.wy * dt * 0.5;
    const hz = b.wz * dt * 0.5;
    let nx = qx + hx * qw + hy * qz - hz * qy;
    let ny = qy + hy * qw + hz * qx - hx * qz;
    let nz = qz + hz * qw + hx * qy - hy * qx;
    let nw = qw - hx * qx - hy * qy - hz * qz;
    const inv = 1 / Math.hypot(nx, ny, nz, nw);
    nx *= inv;
    ny *= inv;
    nz *= inv;
    nw *= inv;
    o.qx = nx;
    o.qy = ny;
    o.qz = nz;
    o.qw = nw;
    dx = hole.x - b.px;
    dz = hole.z - b.pz;
    dist = Math.hypot(dx, dz);
    // The ground closes behind the hole: whatever is already below stays inside.
    if (!wet && b.py < -0.1 && dist > R * 0.9) {
      // Within the same limit: the hole may have been thrown far away, or the opening may be another one now.
      const over = clamp(dist - R * 0.9, 0, Math.max(0, most - push * part));
      b.px += (dx / dist) * over;
      b.pz += (dz / dist) * over;
    }
  }

  private readonly box = new Wall(new Obj());

  /**
   * Walls hold what slides or flies against them, and push out what the hole has pulled into them and let go again.
   * As long as the hole can have it nothing stands in its way.
   */
  private collide(b: Body, dt: number, hole: HoleShape, bite: number): void {
    const o = b.obj;
    b.deep = 0;
    if (o.need <= hole.r * bite && (b.tow > 0 || this.gulp > 0 || Math.hypot(b.px - hole.x, b.pz - hole.z) < hole.r * 1.5 + o.reach)) return;
    const { solids } = this.world;
    const box = measure(o, this.box);
    let left = PUSH * dt;
    const big = box.hw + box.hd > NEAR;
    for (let k = 0; k < (big ? 5 : 1); k++) {
      const f = k === 0 ? 0 : k & 1 ? box.hd : -box.hd;
      const s = k === 0 ? 0 : k & 2 ? box.hw : -box.hw;
      for (const w of solids.at(box.x + box.fx * f + box.fz * s, box.z + box.fz * f - box.fx * s)) {
        // It flies over it. And only the hole pulls out a stake.
        if (o.y > w.o.arch.h * w.o.sy || w.o.arch.key === 'stake') continue;
        // Out of a heap of bicycles every one can be pulled.
        if (saddled(o.arch.key) && saddled(w.o.arch.key)) continue;
        const out = solids.out(box, w);
        if (out.d <= 0.03) continue;
        // The lighter one gives way.
        if (w.o.need < o.need * 0.6) {
          if (w.o === this.steady) continue;
          if (this.count < MAX_BODIES - 30) this.add(w.o, -out.x * 2, -out.z * 2);
          break;
        }
        b.deep = Math.max(b.deep, out.d);
        // Several walls and corners share the push.
        const by = Math.min(out.d, left);
        left -= by;
        b.px += out.x * by;
        b.pz += out.z * by;
        o.x += out.x * by;
        o.z += out.z * by;
        box.x += out.x * by;
        box.z += out.z * by;
        const into = b.vx * out.x + b.vz * out.z;
        if (into < 0) {
          b.vx -= out.x * into * 1.2;
          b.vz -= out.z * into * 1.2;
        }
      }
    }
    if (b.deep > 0) this.world.stage.moved(o);
  }

  private finish(b: Body, hole: HoleShape, bite: number): void {
    const o = b.obj;
    // Back from centre of mass to base centre.
    o.x = b.px - 2 * (o.qx * o.qy - o.qw * o.qz) * b.hy;
    o.y = b.py - (1 - 2 * (o.qx * o.qx + o.qz * o.qz)) * b.hy;
    o.z = b.pz - 2 * (o.qy * o.qz + o.qw * o.qx) * b.hy;
    if (b.water > 0 && b.caught < 0 && !b.eaten) {
      // It is drawn from the ground below its foot, which may still be the quay.
      o.y += b.level - this.world.land.surface(o.x, o.z);
      const still = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz < 0.02 && b.wx * b.wx + b.wy * b.wy + b.wz * b.wz < 0.02;
      const far = Math.hypot(b.px - hole.x, b.pz - hole.z) > hole.r + o.reach + 1.5;
      if (b.age > SOAK || (far && still && b.soaked > 1.5 + air(o.arch))) {
        b.active = false;
        this.world.abandon(o);
        if (o.state === State.Still) this.onSettled(o);
      }
      this.world.stage.moved(o);
      return;
    }
    if (!b.eaten && b.py < -Math.min(b.hy * 0.4, hole.r * 0.5) - 0.12) {
      b.eaten = true;
      this.eating = b;
      this.onSwallowed(o);
      this.eating = null;
    }
    if (b.py < -(hole.r * 1.9 + Math.max(b.hy, b.hx, b.hz))) {
      b.active = false;
      this.world.destroy(o);
      return;
    }
    if (!b.eaten && b.age > 0.6) {
      const dist = Math.hypot(b.px - hole.x, b.pz - hole.z);
      const still = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz < 0.25 && b.wx * b.wx + b.wy * b.wy + b.wz * b.wz < 0.1;
      // What the hole cannot have comes to rest right beside it. Or it would creep on there for ever, with a queue behind it.
      const far = dist > hole.r + o.reach + (o.need > hole.r * bite && b.tow <= 0 ? 0 : 1.5);
      if (far && (still || b.age > 8) && (b.deep < 0.06 || b.age > 14)) {
        b.active = false;
        o.y = Math.max(o.y, -0.05);
        this.world.abandon(o);
      }
    }
    this.world.stage.moved(o);
  }
}
