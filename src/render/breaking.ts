/**
 * Large things come apart on their way down. All of it is only for the eye: for the rest of the game the thing is still
 * one body that falls, is counted once and is gone, see sim/bodies.ts. Here it is taken off the stage while it tips over
 * the rim, and its parts are drawn in its place. They never touch anything outside. Should the hole lose it after all,
 * which can only happen above the ground, or should it still rest there when its parts are gone, it is whole again.
 */
import type { Group, Material } from 'three';
import { TAU, clamp, damp } from '../core/math';
import { ARCH, ARCHETYPES, type ArchKey, type Archetype } from '../sim/archetypes';
import { MAX_BODIES, type Body, type HoleShape } from '../sim/bodies';
import { Obj, State } from '../sim/world';
import { JOINTS } from './joints';
import { sawing, type Piece } from './saw';
import { Pool, type CityStage } from './stage';

/** Seconds from the edge of the hole to the crack: by then it has begun to tip, and the rim is about to give way. */
const TIPS = 0.12;
/** At first the parts hang in the air, or they would be gone before anybody has seen them: seconds, more for the upper ones, and what is left of their weight. */
const HANG = { least: 0.18, more: 0.26, weight: 0.32 };
/** Turns of a part, in radians per second: at least, and more by chance. */
const SPIN = { least: 1.8, more: 1.8 };
/**
 * What is longer than this share of the hole goes down upright, or its ends would go through the ground. So many seconds
 * before it is there it begins to turn, at so many radians per second for each radian that is left.
 */
const UPRIGHT = { from: 0.55, soon: 0.75, pace: 6 };
/** If it still does not fit, it is slowed down at the opening: to this speed, and for so many seconds at most. */
const WAIT = { speed: 0.6, most: 0.4 };
/** The rim pushes it away softly at first, for so many seconds. */
const EASE = 0.06;
/** Smaller than this share of the hole nobody would see it. */
const VISIBLE = 0.2;
/** Most seconds that a part is there, whatever happens to it. */
const LONGEST = 5;
/** Longest step, in seconds, and most of them for one picture. */
const STEP = 1 / 30;
const STEPS = 30;
/** Kinds up to this size, as a share of the hole, are taken apart in advance, for so many milliseconds in a picture. */
const SOON = 1.3;
const SPARE = 1;
/** When all are ready, so many pictures go by before it looks again. */
const REST = 20;
/** With reduced motion: parts of one thing, and how much of the push and the spin is left. */
const CALM = { parts: 2, push: 0.25 };

/** One part on its way down. Heights are measured from the ground at the hole. */
class Shard {
  readonly obj = new Obj();
  pool: Pool | null = null;
  piece!: Piece;
  age = 0;
  px = 0;
  py = 0;
  pz = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  wx = 0;
  wy = 0;
  wz = 0;
  /** Half its size and its reach, and the place in the hole that it is heading for. */
  size = 0;
  reach = 0;
  toX = 0;
  toZ = 0;
  /** Its longest side, and how far it reaches to the sides when that one is upright. */
  long = 0;
  slim = 0;
  /** Seconds at the rim, does it wait there, and for how long it has. */
  touched = 0;
  /** Where the rim pushed it from last, and how much of a push it still follows. */
  backX = 0;
  backZ = 0;
  firm = 1;
  waits = false;
  waited = 0;
  /** The speed of the hole, which it follows. Its own speed comes on top. */
  hx = 0;
  hz = 0;
  /** Seconds in which it hangs in the air. */
  hang = 0;
  /** What it was a part of. */
  of!: Obj;
  /** From the middle of the hole. */
  far = 0;
  /** Where it goes, seen from the middle of the whole thing. */
  angle = 0;
}

interface Part {
  piece: Piece;
  pool: Pool;
}

const KINDS = Object.keys(JOINTS) as ArchKey[];

export class Breaking {
  /** Most parts at once, and most of one thing. They come with the quality of the picture. */
  most = 0;
  each = 0;
  calm = false;
  /** Something cracks here, that many metres above the ground at this place. */
  crack: (x: number, y: number, z: number, size: number) => void = () => undefined;
  private readonly shards: Shard[] = [];
  private readonly free: Shard[] = [];
  /** Models that have been taken apart: by their kind and the number of parts. */
  private readonly shelf = new Map<string, Part[]>();
  /** The one that is being taken apart in advance, and the kind that was looked at last. */
  private work: { key: string; arch: Archetype; steps: Generator<undefined, Piece[]>; pieces: Piece[] | null; parts: Part[] } | null = null;
  private look = 0;
  private rest = 0;
  /** This one has just gone down whole, because it was not ready. */
  private missed: Archetype | null = null;
  /** For each body of the solver: how old it was when it was looked at, to the last digit. A younger one is another one. */
  private readonly asked = new Float64Array(MAX_BODIES).fill(-1);
  /** What came apart, as long as it may still get out. */
  private readonly whole: (Obj | null)[] = new Array<Obj | null>(MAX_BODIES).fill(null);
  private readonly offset: [number, number, number] = [0, 0, 0];
  /** Half the three sides of a part, as it is turned now. */
  private readonly sides = new Float64Array(9);
  /** How far it is beside the opening: at most, and to each of four sides. */
  private readonly out = new Float64Array(5);
  /** What trees wear at the moment. */
  private readonly dress = { bare: true, leaves: true };

  constructor(
    private readonly stage: CityStage,
    private readonly parent: Group,
    private readonly material: Material,
    private readonly shadow: Material,
  ) {}

  get count(): number {
    return this.shards.length;
  }

  /** Parts that one thing may have now. */
  private get pieces(): number {
    return this.calm ? Math.min(CALM.parts, this.each) : this.each;
  }

  /** For the tests: how far each part is from the middle of the hole when it was last drawn, and how high. */
  places(): [far: number, high: number][] {
    return this.shards.map((s) => [s.far, s.py]);
  }

  /** For the tests: has this kind been taken apart already? */
  ready(key: ArchKey): boolean {
    return this.shelf.has(this.name(ARCH[key], this.pieces));
  }

  /** `dt` in the time of the city, which stands still while cards are on the table. */
  update(dt: number, bodies: readonly Body[], hole: HoleShape): void {
    const n = Math.min(STEPS, Math.ceil(dt / STEP));
    for (let k = 0; k < n; k++) for (let i = this.shards.length - 1; i >= 0; i--) this.fall(this.shards[i]!, Math.min(STEP, dt / n), hole, i);
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      const o = this.whole[i];
      if (o) {
        // It may also rest on a rim that has become too small for it, until its parts are gone.
        const lost = !b.active || b.obj !== o || b.caught < 0 || (!b.eaten && b.py > 0 && !this.shards.some((s) => s.of === o));
        if (lost || b.eaten) this.whole[i] = null;
        if (lost && o.state !== State.Gone && o.slot < 0) this.mend(o);
      }
      if (!b.active || b.age < this.asked[i]!) this.asked[i] = -1;
      if (!b.active || this.asked[i]! >= 0 || b.home || b.caught < TIPS) continue;
      if (this.open(b, hole)) this.whole[i] = b.obj;
      // Once its middle is below the ground it is too late.
      else if (b.py > 0) continue;
      this.asked[i] = b.age;
    }
    const lift = this.stage.land.surface(hole.x, hole.z);
    for (const s of this.shards) this.place(s, lift);
    if (this.pieces >= 2) this.prepare(hole.r);
  }

  /** Takes a thing apart if it is one that breaks, large enough, and there is room for all of its parts. */
  private open(b: Body, hole: HoleShape): boolean {
    const o = b.obj;
    if (o.slot < 0 || o.need < hole.r * VISIBLE || !(o.arch.key in JOINTS)) return false;
    const each = this.pieces;
    // Nothing is taken apart that has no room: it falls as a whole.
    if (each < 2 || this.most - this.shards.length < 2) return false;
    // Nor is anybody kept waiting for the saw.
    const parts = this.shelf.get(this.name(o.arch, each));
    if (!parts) {
      this.missed = o.arch;
      return false;
    }
    const carried = o.tint & 7;
    let n = 0;
    for (const { piece } of parts) if (piece.kits.length === 0 || piece.kits.includes(carried)) n++;
    if (n < 2 || n > this.most - this.shards.length) return false;

    const { stage } = this;
    const lift = stage.land.surface(hole.x, hole.z);
    const bed = stage.pose(o);
    const { qx, qy, qz, qw } = bed;
    const up = stage.base(o) - lift;
    const turn = this.calm ? CALM.push : 1;
    const push = turn * (2.4 + hole.r * 0.7);
    const first = this.shards.length;
    for (const { piece, pool } of parts) {
      if (piece.kits.length > 0 && !piece.kits.includes(carried)) continue;
      const s = this.free.pop() ?? new Shard();
      s.piece = piece;
      s.pool = pool;
      s.of = o;
      pool.land = stage.land;
      pool.wear(this.dress.bare, this.dress.leaves);
      s.age = 0;
      const c = s.obj;
      c.arch = o.arch;
      c.state = State.Loose;
      [c.x, c.z] = [o.x, o.z];
      [c.qx, c.qy, c.qz, c.qw] = [qx, qy, qz, qw];
      [c.sx, c.sy, c.sz] = [o.sx, o.sy, o.sz];
      [c.tint, c.riders, c.idle] = [o.tint, o.riders, o.idle];
      const [rx, ry, rz] = this.turned(s);
      [s.px, s.py, s.pz] = [o.x + rx, up + ry, o.z + rz];
      const [hx, hy, hz] = [piece.half[0] * o.sx, piece.half[1] * o.sy, piece.half[2] * o.sz];
      s.reach = Math.hypot(hx, hy, hz);
      s.size = (hx + hy + hz) / 3;
      const most = Math.max(hx, hy, hz);
      s.long = most === hx ? 0 : most === hy ? 1 : 2;
      s.slim = Math.sqrt(s.reach * s.reach - most * most);
      s.touched = s.waited = s.backX = s.backZ = 0;
      s.firm = 1;
      s.waits = false;
      // With the speed that the whole one had at this end.
      const [dx, dy, dz] = [s.px - b.px, s.py - b.py, s.pz - b.pz];
      [s.hx, s.hz] = [hole.vx, hole.vz];
      s.vx = b.vx + b.wy * dz - b.wz * dy - hole.vx;
      s.vy = (b.vy + b.wz * dx - b.wx * dz) * 0.5;
      s.vz = b.vz + b.wx * dy - b.wy * dx - hole.vz;
      s.angle = Math.hypot(dx, dz) > 0.2 ? Math.atan2(dz, dx) : Math.random() * TAU;
      this.shards.push(s);
      pool.add(c);
    }
    this.scatter(this.shards.slice(first), b, hole.r, push, turn, lift);
    // From here on nobody sees the whole one. It falls on, and is counted when its time has come.
    stage.removed(o);
    return true;
  }

  /** Each part gets a way of its own: another side of the hole, another height, another turn. */
  private scatter(parts: Shard[], b: Body, r: number, push: number, turn: number, lift: number): void {
    const n = parts.length;
    // The upper ones stay in the air for longer.
    parts.sort((s, t) => s.py - t.py).forEach((s, k) => {
      const high = k / (n - 1);
      s.hang = HANG.least + HANG.more * high;
      s.vy += push * (0.1 + 0.8 * high);
      const spin = turn * (SPIN.least + Math.random() * SPIN.more) * (k % 2 ? 1 : -1);
      const [a, up] = [Math.random() * TAU, Math.random() - 0.5];
      const flat = Math.sqrt(1 - up * up);
      [s.wx, s.wy, s.wz] = [b.wx * turn * 0.5 + Math.cos(a) * flat * spin, b.wy * turn * 0.5 + up * spin, b.wz * turn * 0.5 + Math.sin(a) * flat * spin];
      // Where it was held.
      if (k === 0 || this.calm) return;
      const [x, z] = [(s.px + b.px) / 2, (s.pz + b.pz) / 2];
      this.crack(x, (s.py + b.py) / 2 + lift - this.stage.land.surface(x, z), z, s.reach);
    });
    // In the order in which they lie around the middle, so that nothing has to pass through something else.
    parts.sort((s, t) => s.angle - t.angle);
    const from = parts[0]!.angle;
    parts.forEach((s, k) => {
      const a = from + (k / n) * TAU;
      const aside = turn * Math.max(r * 0.35, (r - s.size * 0.8) * 0.85);
      [s.toX, s.toZ] = [Math.cos(a) * aside, Math.sin(a) * aside];
      s.vx += Math.cos(a) * push;
      s.vz += Math.sin(a) * push;
    });
  }

  /** The hole has lost it: it lies on the street as before, in one piece. */
  private mend(o: Obj): void {
    for (let k = this.shards.length - 1; k >= 0; k--) if (this.shards[k]!.of === o) this.drop(k);
    this.stage.added(o);
  }

  /** From the base of the model to the middle of the part, as it is turned now. */
  private turned({ obj: o, piece }: Shard): readonly [number, number, number] {
    const [x, y, z] = [piece.mid[0] * o.sx, piece.mid[1] * o.sy, piece.mid[2] * o.sz];
    const { qx, qy, qz, qw } = o;
    const tx = 2 * (qy * z - qz * y);
    const ty = 2 * (qz * x - qx * z);
    const tz = 2 * (qx * y - qy * x);
    this.offset[0] = x + qw * tx + qy * tz - qz * ty;
    this.offset[1] = y + qw * ty + qz * tx - qx * tz;
    this.offset[2] = z + qw * tz + qx * ty - qy * tx;
    return this.offset;
  }

  /** Fills in `sides`, and tells how far it goes down from its middle. */
  private box({ obj: o, piece }: Shard): number {
    const { sides } = this;
    const { qx, qy, qz, qw } = o;
    const [a, b, c] = [piece.half[0] * o.sx, piece.half[1] * o.sy, piece.half[2] * o.sz];
    sides[0] = a * (1 - 2 * (qy * qy + qz * qz));
    sides[1] = a * 2 * (qx * qy + qz * qw);
    sides[2] = a * 2 * (qx * qz - qy * qw);
    sides[3] = b * 2 * (qx * qy - qz * qw);
    sides[4] = b * (1 - 2 * (qx * qx + qz * qz));
    sides[5] = b * 2 * (qy * qz + qx * qw);
    sides[6] = c * 2 * (qx * qz + qy * qw);
    sides[7] = c * 2 * (qy * qz - qx * qw);
    sides[8] = c * (1 - 2 * (qx * qx + qy * qy));
    return Math.abs(sides[1]) + Math.abs(sides[4]) + Math.abs(sides[7]);
  }

  /** Turns its longest side upright, the sooner it is there the more. What it turns around that side goes on. */
  private straighten(s: Shard, much: number, dt: number): void {
    const { sides } = this;
    const i = s.long * 3;
    const len = Math.hypot(sides[i]!, sides[i + 1]!, sides[i + 2]!) || 1;
    const [x, y, z] = [sides[i]! / len, sides[i + 1]! / len, sides[i + 2]! / len];
    const flat = Math.hypot(x, z);
    const turn = flat < 1e-4 ? 0 : ((y < 0 ? -1 : 1) * Math.atan2(flat, Math.abs(y)) * UPRIGHT.pace) / flat;
    const own = s.wx * x + s.wy * y + s.wz * z;
    const k = damp(12, dt) * much;
    s.wx += (own * x - z * turn - s.wx) * k;
    s.wy += (own * y - s.wy) * k;
    s.wz += (own * z + x * turn - s.wz) * k;
  }

  /** Is this place, seen from the middle of the hole, beside the opening? Then `out` keeps how far, for each side. */
  private beside(x: number, z: number, r: number): void {
    const { out } = this;
    const d = Math.hypot(x, z);
    const far = d - r;
    if (far <= 0) return;
    out[0] = Math.max(out[0]!, far);
    out[1] = Math.max(out[1]!, (far * x) / d);
    out[2] = Math.max(out[2]!, (-far * x) / d);
    out[3] = Math.max(out[3]!, (far * z) / d);
    out[4] = Math.max(out[4]!, (-far * z) / d);
  }

  /** Moves it away from the rim where it would go through the ground, at most at this speed, and tells how far it did. */
  private squeeze(s: Shard, hole: HoleShape, speed: number, dt: number): number {
    // All of it is above the ground.
    if (s.py >= this.box(s)) return 0;
    const { sides, out } = this;
    out.fill(0);
    const cx = s.px - hole.x;
    const cz = s.pz - hole.z;
    // Each edge from one corner to the next: where it goes through the ground, and its end if that is below.
    for (let c = 0; c < 8; c++) {
      const a = c & 1 ? 1 : -1;
      const b = c & 2 ? 1 : -1;
      const d = c & 4 ? 1 : -1;
      const x = cx + a * sides[0]! + b * sides[3]! + d * sides[6]!;
      const y = s.py + a * sides[1]! + b * sides[4]! + d * sides[7]!;
      const z = cz + a * sides[2]! + b * sides[5]! + d * sides[8]!;
      if (y < 0) this.beside(x, z, hole.r);
      for (let e = 0; e < 3; e++) {
        if (c & (1 << e)) continue;
        const to = y + 2 * sides[e * 3 + 1]!;
        if ((y < 0) === (to < 0)) continue;
        const t = (2 * y) / (y - to);
        this.beside(x + sides[e * 3]! * t, z + sides[e * 3 + 2]! * t, hole.r);
      }
    }
    if (out[0] === 0) return 0;
    s.touched += dt;
    // What is too wide for the opening is pushed from the other side next. Half as much each time that happens, so it
    // comes to rest in the middle and does not go to and fro.
    if ((out[1]! - out[2]!) * s.backX + (out[3]! - out[4]!) * s.backZ < 0) s.firm = Math.max(0.25, s.firm / 2);
    const x = (s.backX = (out[1]! - out[2]!) * s.firm);
    const z = (s.backZ = (out[3]! - out[4]!) * s.firm);
    const back = Math.min(1, (speed * Math.min(1, s.touched / EASE) * dt) / Math.hypot(x, z, 1e-6));
    s.px -= x * back;
    s.pz -= z * back;
    return out[0]!;
  }

  private fall(s: Shard, dt: number, hole: HoleShape, index: number): void {
    const R = hole.r;
    s.age += dt;
    const hangs = s.age < s.hang;
    // Then as fast as everything else that falls in, see `Bodies.integrate`, and along with a hole that moves.
    const weight = (15 + 1.7 * R) * 1.35;
    if (s.waits) {
      s.waited += dt;
      s.vy += (-WAIT.speed - s.vy) * damp(16, dt);
    } else s.vy -= weight * (hangs ? HANG.weight : 1) * dt;
    // Seconds until it reaches the ground, and how much that matters by now.
    const low = Math.max(0, s.py - this.box(s));
    const near = clamp(2 - (2 * (s.vy + Math.sqrt(s.vy * s.vy + 2 * weight * low))) / weight / UPRIGHT.soon, 0, 1);
    const large = s.reach > R * UPRIGHT.from;
    if (large && near > 0) this.straighten(s, near, dt);
    const along = damp(11, dt);
    s.hx += (hole.vx - s.hx) * along;
    s.hz += (hole.vz - s.hz) * along;
    const k = damp(hangs ? 3.5 : 7, dt);
    // The hole may have become smaller since the crack: nothing heads for a place outside it.
    // High up there is more of it than between the walls.
    const wide = Math.max(R * 0.3, R - s.size * 0.8);
    const room = wide + (Math.min(wide, Math.max(R * 0.05, R - (large ? s.slim : s.reach))) - wide) * near;
    const to = Math.min(1, room / Math.hypot(s.toX, s.toZ, 1e-6));
    s.vx += ((hole.x + s.toX * to - s.px) * 5 - s.vx) * k;
    s.vz += ((hole.z + s.toZ * to - s.pz) * 5 - s.vz) * k;
    s.px += (s.hx + s.vx) * dt;
    s.py += s.vy * dt;
    s.pz += (s.hz + s.vz) * dt;
    const dx = s.px - hole.x;
    const dz = s.pz - hole.z;
    const d = Math.hypot(dx, dz);
    s.far = d;
    // The wall of the shaft holds what is below the ground, and the ground what is beside the opening.
    if (d > room) {
      // In the air it has a little time for it.
      const back = Math.min(d - room, (s.py > s.size ? 3 + R : 12 + R * 4) * dt) / d;
      s.px -= dx * back;
      s.pz -= dz * back;
      if (d > R && s.py < 0 && s.py > -0.5) [s.py, s.vy] = [Math.max(s.py, -0.05), Math.max(s.vy, 0)];
    }
    const o = s.obj;
    const [hx, hy, hz] = [s.wx * dt * 0.5, s.wy * dt * 0.5, s.wz * dt * 0.5];
    const { qx, qy, qz, qw } = o;
    o.qx = qx + hx * qw + hy * qz - hz * qy;
    o.qy = qy + hy * qw + hz * qx - hx * qz;
    o.qz = qz + hz * qw + hx * qy - hy * qx;
    o.qw = qw - hx * qx - hy * qy - hz * qz;
    const inv = 1 / Math.hypot(o.qx, o.qy, o.qz, o.qw);
    o.qx *= inv;
    o.qy *= inv;
    o.qz *= inv;
    o.qw *= inv;
    // Between the walls it goes on falling, whatever it touches there.
    s.waits = s.py > -s.reach && this.squeeze(s, hole, 6 + R * 2, dt) > 0.05 && s.py > 0 && s.vy < -WAIT.speed && s.waited < WAIT.most;
    if (s.py < -(R * 1.9 + s.reach) || s.age > LONGEST) this.drop(index);
  }

  private place(s: Shard, lift: number): void {
    const o = s.obj;
    const [rx, ry, rz] = this.turned(s);
    o.x = s.px - rx;
    o.z = s.pz - rz;
    // What the land does below its base is of no interest to a part.
    o.y = 0;
    o.y = lift + s.py - ry - this.stage.base(o);
    s.pool!.write(o);
  }

  private drop(index: number): void {
    const s = this.shards[index]!;
    this.shards[index] = this.shards[this.shards.length - 1]!;
    this.shards.pop();
    s.pool!.remove(s.obj);
    s.pool = null;
    this.free.push(s);
  }

  /** The rich light adds something to every model, so it has parts of its own. */
  private name(arch: Archetype, each: number): string {
    return `${arch.key} ${each} ${this.stage.pools[arch.id]!.mesh.geometry.hasAttribute('aStuff')}`;
  }

  private begin(arch: Archetype, each: number, key: string): NonNullable<typeof this.work> {
    return { key, arch, steps: sawing(this.stage.pools[arch.id]!.mesh.geometry, JOINTS[arch.key]!.slice(0, each - 1)), pieces: null, parts: [] };
  }

  /** The next kind that is there, of a size that comes apart in this hole, and not ready yet. */
  private wanted(r: number): Archetype | null {
    for (let n = 0; n < KINDS.length; n++) {
      const arch = ARCH[KINDS[(this.look = (this.look + 1) % KINDS.length)]!];
      if (arch.need < r * VISIBLE || arch.need > r * SOON || this.stage.pools[arch.id]!.objs.length === 0) continue;
      if (!this.shelf.has(this.name(arch, this.pieces))) return arch;
    }
    return null;
  }

  /** Taking something apart takes longer than one picture may, so it is done bit by bit before it is needed. */
  private prepare(r: number): void {
    if (!this.work) {
      if (!this.missed && this.rest-- > 0) return;
      const arch = this.missed ?? this.wanted(r);
      this.missed = null;
      if (!arch) {
        this.rest = REST;
        return;
      }
      const key = this.name(arch, this.pieces);
      if (!this.shelf.has(key)) this.work = this.begin(arch, this.pieces, key);
      return;
    }
    const until = performance.now() + SPARE;
    do {
      const { work } = this;
      if (!work.pieces) {
        const step = work.steps.next();
        if (step.done) work.pieces = step.value;
        continue;
      }
      const piece = work.pieces[work.parts.length];
      if (piece) work.parts.push(this.part(work.arch, piece));
      if (work.parts.length < work.pieces.length) continue;
      this.shelf.set(work.key, work.parts);
      this.work = null;
      return;
    } while (performance.now() < until);
  }

  /** Made once for each kind, and kept. */
  private part(arch: Archetype, piece: Piece): Part {
    const pool = new Pool(ARCHETYPES[arch.id]!, piece.geometry, piece.triangles, this.material, this.shadow, this.parent, this.stage.pools[arch.id]!.veil, 4);
    pool.mesh.castShadow = false;
    return { piece, pool };
  }

  wear(bare: boolean, leaves: boolean): void {
    Object.assign(this.dress, { bare, leaves });
    for (const s of this.shards) s.pool!.wear(bare, leaves);
  }

  rewrite(): void {
    for (const s of this.shards) s.pool!.write(s.obj);
  }

  flush(): void {
    if (this.shelf.size > 0) for (const parts of this.shelf.values()) for (const { pool } of parts) pool.flush(true);
  }

  clear(): void {
    while (this.shards.length > 0) this.drop(this.shards.length - 1);
    this.asked.fill(-1);
    this.whole.fill(null);
  }
}
