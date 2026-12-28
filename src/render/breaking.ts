/**
 * Large things come apart on their way down. All of it is only for the eye: for the rest of the game the thing is still
 * one body that falls, is counted once and is gone, see sim/bodies.ts. Here it is taken off the stage while it tips over
 * the rim, and its parts are drawn in its place. They never touch anything outside. Should the hole lose it after all,
 * which can only happen above the ground, or should it still rest there when its parts are gone, it is whole again.
 */
import type { Group, Material } from 'three';
import { TAU, damp } from '../core/math';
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
  /** For each body of the solver: how old it was when it was looked at. A younger one is another one. */
  private readonly asked = new Float32Array(MAX_BODIES).fill(-1);
  /** What came apart, as long as it may still get out. */
  private readonly whole: (Obj | null)[] = new Array<Obj | null>(MAX_BODIES).fill(null);
  private readonly offset: [number, number, number] = [0, 0, 0];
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

  private fall(s: Shard, dt: number, hole: HoleShape, index: number): void {
    const R = hole.r;
    s.age += dt;
    const hangs = s.age < s.hang;
    // Then as fast as everything else that falls in, see `Bodies.integrate`, and along with a hole that moves.
    s.vy -= (15 + 1.7 * R) * 1.35 * (hangs ? HANG.weight : 1) * dt;
    const along = damp(11, dt);
    s.hx += (hole.vx - s.hx) * along;
    s.hz += (hole.vz - s.hz) * along;
    const k = damp(hangs ? 3.5 : 7, dt);
    // The hole may have become smaller since the crack: nothing heads for a place outside it.
    const room = Math.max(R * 0.3, R - s.size * 0.8);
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
