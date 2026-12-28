/**
 * Large things come apart on their way down. All of it is only for the eye: for the rest of the game the thing is still
 * one body that falls, is counted once and is gone, see sim/bodies.ts. Here it is taken off the stage once it cannot get
 * out of the hole any more, and its parts are drawn in its place. They never touch anything outside.
 */
import type { Group, Material } from 'three';
import { TAU, clamp, damp } from '../core/math';
import { ARCH, ARCHETYPES, type ArchKey, type Archetype } from '../sim/archetypes';
import { MAX_BODIES, type Body, type HoleShape } from '../sim/bodies';
import { Obj, State } from '../sim/world';
import { JOINTS } from './joints';
import { sawing, type Piece } from './saw';
import { Pool, type CityStage } from './stage';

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
  /** From the middle of the hole. */
  far = 0;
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
  private readonly shards: Shard[] = [];
  private readonly free: Shard[] = [];
  /** Models that have been taken apart: by their kind and the number of parts. */
  private readonly shelf = new Map<string, Part[]>();
  /** The one that is being taken apart in advance, and the kind that was looked at last. */
  private work: { key: string; arch: Archetype; steps: Generator<undefined, Piece[]> } | null = null;
  private look = 0;
  /** For each body of the solver: how old it was when it was looked at. A younger one is another one. */
  private readonly asked = new Float32Array(MAX_BODIES).fill(-1);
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
      if (!b.active || b.age < this.asked[i]!) this.asked[i] = -1;
      // Above the ground the hole may still lose it.
      if (!b.active || this.asked[i]! >= 0 || b.home || b.caught < 0 || b.py > 0) continue;
      this.asked[i] = b.age;
      this.open(b, hole);
    }
    const lift = this.stage.land.surface(hole.x, hole.z);
    for (const s of this.shards) this.place(s, lift);
    if (this.pieces >= 2) this.prepare(hole.r);
  }

  /** Takes a thing apart if it is one that breaks, large enough, and there is room for all of its parts. */
  private open(b: Body, hole: HoleShape): void {
    const o = b.obj;
    if (o.slot < 0 || o.need < hole.r * VISIBLE || !(o.arch.key in JOINTS)) return;
    const each = this.pieces;
    // Nothing is taken apart that has no room: it falls as a whole.
    if (each < 2 || this.most - this.shards.length < 2) return;
    const parts = this.parts(o.arch, each);
    const carried = o.tint & 7;
    let n = 0;
    for (const { piece } of parts) if (piece.kits.length === 0 || piece.kits.includes(carried)) n++;
    if (n < 2 || n > this.most - this.shards.length) return;

    const { stage } = this;
    const lift = stage.land.surface(hole.x, hole.z);
    const bed = stage.pose(o);
    const { qx, qy, qz, qw } = bed;
    const up = stage.base(o) - lift;
    const push = (this.calm ? CALM.push : 1) * (0.7 + hole.r * 0.28);
    const turn = this.calm ? CALM.push : 1;
    for (const { piece, pool } of parts) {
      if (piece.kits.length > 0 && !piece.kits.includes(carried)) continue;
      const s = this.free.pop() ?? new Shard();
      s.piece = piece;
      s.pool = pool;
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
      // Away from the middle of the whole thing, and with the speed that it had at this end.
      const [dx, dy, dz] = [s.px - b.px, s.py - b.py, s.pz - b.pz];
      const d = Math.max(0.3, Math.hypot(dx, dy, dz));
      s.vx = b.vx + b.wy * dz - b.wz * dy + (dx / d) * push;
      s.vy = b.vy + b.wz * dx - b.wx * dz + (dy / d) * push + push * 0.5;
      s.vz = b.vz + b.wx * dy - b.wy * dx + (dz / d) * push;
      const spin = (): number => (Math.random() - 0.5) * 3.4 * turn;
      [s.wx, s.wy, s.wz] = [b.wx * turn + spin(), b.wy * turn + spin() * 0.6, b.wz * turn + spin()];
      const flat = Math.hypot(dx, dz);
      const a = flat > 0.2 ? Math.atan2(dz, dx) : Math.random() * TAU;
      const aside = Math.max(0, hole.r * 0.8 - s.size * 1.2) * clamp(flat / hole.r + 0.25, 0, 0.8);
      [s.toX, s.toZ] = [Math.cos(a) * aside, Math.sin(a) * aside];
      this.shards.push(s);
      pool.add(c);
    }
    // From here on nobody sees the whole one. It falls on, and is counted when its time has come.
    stage.removed(o);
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
    // As fast as everything else that falls in, see `Bodies.integrate`, and along with a hole that moves.
    s.vy -= (15 + 1.7 * R) * 1.35 * dt;
    const k = damp(7, dt);
    s.vx += (hole.vx + (hole.x + s.toX - s.px) * 3 - s.vx) * k;
    s.vz += (hole.vz + (hole.z + s.toZ - s.pz) * 3 - s.vz) * k;
    s.px += s.vx * dt;
    s.py += s.vy * dt;
    s.pz += s.vz * dt;
    const dx = s.px - hole.x;
    const dz = s.pz - hole.z;
    const d = Math.hypot(dx, dz);
    s.far = d;
    // The wall of the shaft holds what is below the ground, and the ground what is beside the opening.
    const room = Math.max(R * 0.15, R - s.size * 0.8);
    if (d > room) {
      const back = Math.min(d - room, (12 + R * 4) * dt) / d;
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
    return { key, arch, steps: sawing(this.stage.pools[arch.id]!.mesh.geometry, JOINTS[arch.key]!.slice(0, each - 1)) };
  }

  /** Taking something apart takes longer than one picture may, so it is done bit by bit before it is needed. */
  private prepare(r: number): void {
    if (!this.work) {
      const arch = ARCH[KINDS[(this.look = (this.look + 1) % KINDS.length)]!];
      if (arch.need < r * VISIBLE || arch.need > r * SOON || this.stage.pools[arch.id]!.objs.length === 0) return;
      const key = this.name(arch, this.pieces);
      if (!this.shelf.has(key)) this.work = this.begin(arch, this.pieces, key);
      return;
    }
    const until = performance.now() + SPARE;
    do {
      const step = this.work.steps.next();
      if (!step.done) continue;
      this.store(this.work, step.value);
      this.work = null;
      return;
    } while (performance.now() < until);
  }

  /** The parts of a kind of thing. They are made once, and kept. */
  private parts(arch: Archetype, each: number): Part[] {
    const key = this.name(arch, each);
    let parts = this.shelf.get(key);
    if (!parts) {
      const work = this.work?.key === key ? this.work : this.begin(arch, each, key);
      if (work === this.work) this.work = null;
      let step = work.steps.next();
      while (!step.done) step = work.steps.next();
      parts = this.store(work, step.value);
    }
    for (const { pool } of parts) pool.land = this.stage.land;
    return parts;
  }

  private store({ key, arch }: { key: string; arch: Archetype }, pieces: readonly Piece[]): Part[] {
    const parts = pieces.map((piece) => {
      const pool = new Pool(ARCHETYPES[arch.id]!, piece.geometry, piece.triangles, this.material, this.shadow, this.parent, this.stage.pools[arch.id]!.veil, 4);
      pool.mesh.castShadow = false;
      return { piece, pool };
    });
    this.shelf.set(key, parts);
    return parts;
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
  }
}
