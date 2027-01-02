/** Mirrors the simulated city into instanced meshes, ground meshes and decals. */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Frustum,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Sphere,
  Vector3,
  type Camera,
  type Material,
} from 'three';
import { clamp } from '../core/math';
import { AFLOAT, ARCH, ARCHETYPES, BIRDS, FOOTED, type ArchKey, type Archetype } from '../sim/archetypes';
import { loadBase } from '../sim/lid';
import { CRUMB } from '../sim/game';
import { ROOTED } from '../sim/plan/dam';
import type { Weather } from '../sim/seasons';
import { spoken, t } from '../lang';
import { CH, Level, NODE, inYard, onStrip, type Terrain } from '../sim/terrain';
import { ENGINES } from '../sim/trains';
import { LARGE } from '../sim/founder';
import { SLICES, slicesOf } from '../sim/slices';
import { State, type Chunk, type Obj, type Stage } from '../sim/world';
import { lineLetter } from './models/lineboard';
import { SHADELESS } from './models/park';
import { buildModel, KIT, type Parts } from './geometry';
import { bulkOf, type Bulk } from './curtain';
import { drape } from './drape';
import { Folk, type Bed } from './folk';
import { Fronts } from './fronts';
import { paintSigns, signTexture } from './signs';
import shopNames from '../sim/shopnames.json';
import { footprintOf, type Footprint } from './footprint';
import { ANCHORED, ASIDE, DECAL, DECK, FLAT, FOOTING, cityMaterial, cityShadowMaterial, decalMaterial, groundMaterial } from './materials';
import { LAMP } from './models/parts';
import { Breaking } from './breaking';
import { Relief } from './relief';
import { sliced } from './saw';
import type { Veil } from './veil';
import { climateOf } from './wardrobe';

/** Scene space is world space minus this. Always a multiple of the chunk size. Heights are the same in both. */
export const origin = { x: 0, z: 0 };

const colour = new Color();
/** Part of the way up from the middle to the highest corner of its plot that a building is raised. */
const RAISE = 0.7;
/** Things with next to no ground under them. */
const THIN: ReadonlySet<ArchKey> = new Set<ArchKey>(['bike', 'fence', 'railing', 'sign', 'stopsign', 'cyclesign', 'sightsign', 'washline', 'netrack']);
/** At the edge of a yard: half of their shadow would hang in the air. */
const LINING: ReadonlySet<ArchKey> = new Set<ArchKey>(['yardrail', 'yardsteps', 'bankwall', 'bankstair', 'wallrail', 'plainwall']);
/** Shadow slots from here on belong to the decals that bend. */
export const BENT = 65536;
/** Deepest foundation in metres. */
const DEEPEST = 12;

/**
 * Where the land puts an object: `y` for its middle, the slope there, and `drop`, how far its
 * foundation reaches down from its own base. Filled by `settle`.
 */
const seat = { y: 0, ground: 0, gx: 0, gz: 0, drop: 0 };

/** A bird this high above the water sits on a post, or flies. */
const PERCH = 1.2;

/**
 * How far something over water goes along with it, from 0 to 1. Ships, buoys and animals float, and so does whatever
 * lies in the water loose. What stands on the bottom stays where it is until it falls over, and so does what grows there.
 * A large ship spans the dip around the hole. If it leaned like a boat, its bow would be metres below the water, and
 * each piece of a broken one would lean by itself.
 */
export function floats(o: Obj): number {
  const { key, cat, upright } = o.arch;
  if (LARGE.has(key)) return 0;
  if (BIRDS.has(key)) return Math.max(0, 1 - Math.max(0, o.y) / PERCH);
  if (cat === 'people' || cat === 'animals' || (AFLOAT.has(key) && !FOOTED.has(key))) return 1;
  return upright ? o.lean : key === 'hedge' ? 0 : 1;
}

/** The land under what is being settled, for `loadBase`, without a new function each time. */
let bedded: Terrain;
const surfaceThere = (x: number, z: number): number => bedded.surface(x, z);

function settle(o: Obj, land: Terrain): void {
  if (o.base) {
    // As high as the house it stands on, without a foundation of its own.
    settle(o.base, land);
    seat.gx = seat.gz = seat.drop = 0;
    return;
  }
  const { x, z } = o;
  seat.gx = seat.gz = seat.drop = 0;
  const cx = Math.floor(x / CH);
  const cz = Math.floor(z / CH);
  const { arch } = o;
  if (ROOTED.has(arch.key)) {
    seat.y = seat.ground = land.ground(x, z);
    const level = land.tide(x, z);
    if (seat.ground < level) seat.ground = Math.min(seat.ground, level - ANCHORED);
    return;
  }
  const wide = arch.upright && arch.cat !== 'people' && o.lean < 1;
  if (land.level(cx, cz) && (!wide || o.reach < 2)) {
    const low = land.low(cx, cz);
    const level = land.tide(x, z);
    seat.y = seat.ground = Math.max(low, level);
    if (low > level) return;
    if (!wide) {
      seat.ground += FOOTING * (1 - floats(o));
      return;
    }
  }
  seat.y = seat.ground = land.surface(x, z);
  const wet = seat.ground <= land.tide(x, z);
  if (wet) seat.ground += FOOTING * (1 - floats(o));
  if (arch.cat === 'people' && o.lean === 0) return;
  land.slope(x, z);
  seat.gx = land.gx;
  seat.gz = land.gz;
  bedded = land;
  // A lid is wide enough for the land to bulge through its middle plane.
  if (arch.key === 'lid') seat.y = loadBase(surfaceThere, x, z, 0, o.sx, -seat.gx, 1, -seat.gz);
  if (!wide || (!wet && land.gx === 0 && land.gz === 0 && land.yards.length === 0)) return;
  // A foundation: level, close to the highest corner of the plot, and down to the lowest one.
  const cos = 1 - 2 * (o.qy * o.qy + o.qz * o.qz);
  const sin = 2 * (o.qx * o.qz + o.qw * o.qy);
  const hw = (arch.w * o.sx) / 2;
  const hd = (arch.d * o.sz) / 2;
  let lo = seat.y;
  let hi = seat.y;
  let sunk = 0;
  for (let k = 0; k < 4; k++) {
    const a = k & 1 ? hw : -hw;
    const b = k & 2 ? hd : -hd;
    const y = land.ground(x + a * cos + b * sin, z - a * sin + b * cos);
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
    if (land.yards.length > 0 && land.yard(x + a * cos + b * sin, z - a * sin + b * cos)) sunk++;
  }
  // With a wall of the ground below it a house stays at the street in front of it, and is not lifted to what lies above.
  if (hi - lo > 1.5 && land.strips.length > 0 && land.strip(x, z)) hi = Math.min(hi, seat.y + Math.hypot(land.gx, land.gz) * Math.hypot(hw, hd));
  // At the edge of a yard a house stands on the street, and its foundation goes down to the floor of the yard.
  if (arch.cat === 'buildings' && sunk > 0 && sunk < 4) seat.y += (hi - seat.y) * (1 - o.lean);
  else if (arch.cat === 'buildings' && (land.gx !== 0 || land.gz !== 0)) seat.y += (hi - seat.y) * RAISE * (1 - o.lean);
  // Rocks have roots of their own, and a tunnel starts at the rails.
  if (arch.key !== 'crag' && arch.key !== 'portal') seat.drop = Math.min(DEEPEST, seat.y - lo + 0.05);
}

/** Where the land puts an object, and its turn once it lies along the slope. Used again for the next one. */
const bed: Bed = { y: 0, ground: 0, gx: 0, gz: 0, qx: 0, qy: 0, qz: 0, qw: 1 };

function lay(o: Obj, land: Terrain): Bed {
  settle(o, land);
  const { gx, gz } = seat;
  const { qx, qy, qz, qw } = o;
  bed.y = seat.y;
  bed.ground = seat.ground;
  bed.gx = gx;
  bed.gz = gz;
  bed.qx = qx;
  bed.qy = qy;
  bed.qz = qz;
  bed.qw = qw;
  if (o.lean > 0 && (gx !== 0 || gz !== 0)) {
    // The shortest turn from straight up to the normal of the land.
    const nx = -gx * o.lean;
    const nz = -gz * o.lean;
    const n = Math.hypot(nx, 1, nz);
    const s = 1 / Math.sqrt(2 * n * (n + 1));
    const tx = nz * s;
    const tz = -nx * s;
    const tw = (n + 1) * s;
    bed.qx = tw * qx + tx * qw - tz * qy;
    bed.qy = tw * qy + tz * qx - tx * qz;
    bed.qz = tw * qz + tz * qw + tx * qy;
    bed.qw = tw * qw - tx * qx - tz * qz;
  }
  return bed;
}

/** Land until the first run begins: near its centre every world is level. */
const LEVEL: Terrain = new Level(0);

/** What people drop. */
const LOST: ReadonlySet<ArchKey> = new Set<ArchKey>(['phone', 'cup', 'paper', 'tool', 'shopping', 'parcel', 'suitcase', 'pizzaslice', 'pizzabox', 'hamburger', 'hotdog', 'chips', 'kebab', 'sandwich', 'ringdoughnut', 'croissant', 'apple', 'noodles', 'popcorn', 'drink', 'placard', 'drum']);

/** Is it a vehicle or an engine that is switched off, or stands there with nobody in it? Then its lamps are off. Who drives a scooter sits on it, not in it. */
export const vacant = (o: Obj): boolean => (o.idle || (o.riders === 0 && o.state !== State.Driven)) && ((o.arch.cat === 'vehicles' && !AFLOAT.has(o.arch.key)) || ENGINES.has(o.arch.key));

/** Kinds of which there are more than this are always drawn: to look at each of them would cost more than it saves. */
const FEW = 16;
/** Metres of shadow for a metre of height while the sun is low, and metres to spare around the picture. */
const SHADOWS = 3;
const MARGIN = 4;
const AROUND = new Sphere();
const seen = new Frustum();
const looking = new Matrix4();

/** Three clears the range on upload. A hidden mesh can miss several uploads in a row. */
function dirty(attribute: InstancedBufferAttribute, first: number, count: number): void {
  const start = first * attribute.itemSize;
  const size = count * attribute.itemSize;
  const pending = attribute.updateRanges[0];
  if (pending) {
    const end = Math.max(pending.start + pending.count, start + size);
    pending.start = Math.min(pending.start, start);
    pending.count = end - pending.start;
  } else attribute.addUpdateRange(start, size);
  attribute.needsUpdate = true;
}

/** All instances of one archetype, or of a part of one: one draw call. */
export class Pool {
  mesh: InstancedMesh;
  readonly objs: Obj[] = [];
  private lo = Infinity;
  private hi = -1;
  private tintDirty = false;
  private landDirty = false;
  /** The land under each instance, see materials.ts. All zero on level land at height 0. */
  private under!: InstancedBufferAttribute;
  /** Things that are about to become too small to matter are drawn smaller and smaller. */
  fade = 1;
  land = LEVEL;
  /** What its soft patch looks like. */
  readonly foot: Footprint;
  /** Does it have lamps at all? A trailer has none, and so throws no light on the road. */
  readonly lamps: boolean;

  /** How large a hole it hides: see veil.ts, in steps of 0.1 m. */
  readonly see: readonly [number, number, number];

  /** Only keeps count: people and their things are drawn as figures, see folk.ts. */
  readonly ghost: boolean;

  constructor(
    readonly arch: Archetype,
    private readonly geometry: BufferGeometry,
    readonly triangles: number,
    private readonly material: Material,
    private readonly shadow: Material,
    private readonly parent: Group,
    readonly veil: Veil,
    private capacity = 32,
  ) {
    this.ghost = arch.cat === 'people' || LOST.has(arch.key);
    this.foot = footprintOf(geometry);
    const fx = geometry.getAttribute('aFx');
    let lamps = false;
    // Higher numbers carry something else as well, see materials.ts.
    for (let i = 0; i < fx.count && !lamps; i++) lamps = fx.getY(i) % KIT === LAMP;
    this.lamps = lamps;
    const see = geometry.getAttribute('aSee');
    this.see = [see.getX(0), see.getY(0), see.getZ(0)];
    this.mesh = this.make(capacity);
  }

  private solid: Bulk | null = null;
  /** Most kinds never come between the camera and the hole, so it is only measured when asked for. */
  get bulk(): Bulk {
    return (this.solid ??= bulkOf(this.geometry.getAttribute('position').array));
  }

  wear(bare: boolean, leaves: boolean): void {
    const parts = this.geometry.userData as Parts;
    const from = bare ? 0 : parts.cold;
    this.geometry.setDrawRange(from, (leaves ? Infinity : parts.leaves) - from);
  }

  private make(capacity: number): InstancedMesh {
    const m = new InstancedMesh(this.geometry, this.material, capacity);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    m.instanceColor.setUsage(DynamicDrawUsage);
    this.under = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.under.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('aLand', this.under);
    m.customDepthMaterial = this.shadow;
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = true;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    this.parent.add(m);
    return m;
  }

  add(o: Obj): void {
    if (this.objs.length === this.capacity) {
      const old = this.mesh;
      const { under } = this;
      this.capacity *= 2;
      // Buffers of an attribute are only given back together with its geometry.
      this.geometry.dispose();
      this.mesh = this.make(this.capacity);
      (this.under.array as Float32Array).set(under.array as Float32Array);
      this.landDirty = true;
      (this.mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
      (this.mesh.instanceColor!.array as Float32Array).set(old.instanceColor!.array as Float32Array);
      this.mesh.castShadow = old.castShadow;
      this.parent.remove(old);
      old.dispose();
      this.lo = 0;
      this.hi = this.objs.length - 1;
      this.tintDirty = true;
    }
    o.slot = this.objs.length;
    this.objs.push(o);
    colour.setHex(o.tint);
    colour.toArray(this.mesh.instanceColor!.array as Float32Array, o.slot * 3);
    // The last bits of its colour, which nobody can see, say what it carries. The shader wants to know that exactly.
    const parts = this.geometry.userData as Parts;
    if (parts.kits || parts.sliced) this.mesh.instanceColor!.array[o.slot * 3]! += 2 * (o.tint & (parts.sliced ? 15 : 7));
    this.tintDirty = true;
    this.write(o);
  }

  remove(o: Obj): void {
    const last = this.objs.pop()!;
    if (last !== o) {
      const c = this.mesh.instanceColor!.array as Float32Array;
      c.copyWithin(o.slot * 3, last.slot * 3, last.slot * 3 + 3);
      this.tintDirty = true;
      last.slot = o.slot;
      this.objs[o.slot] = last;
      this.write(last);
    }
    o.slot = -1;
  }

  write(o: Obj): void {
    if (this.ghost) return;
    if (this.arch.key === 'straitbus' || this.arch.key === 'straittramcab') {
      // A route may be assigned after spawn. Keep the lamp flag in the blue channel.
      const c = this.mesh.instanceColor!.array as Float32Array;
      for (let n = 0; n < 3; n++) {
        const k = o.slot * 3 + n;
        const value = lineLetter(o.line, n) + (n === 2 && c[k]! > 1.5 ? 2 : 0);
        if (value !== c[k]) {
          c[k] = value;
          this.tintDirty = true;
        }
      }
    }
    this.light(o);
    const m = this.mesh.instanceMatrix.array as Float32Array;
    const i = o.slot * 16;
    const { qx, qy, qz, qw } = lay(o, this.land);
    const standing = o.y > -0.03 && o.qx * o.qx + o.qz * o.qz < 0.0008;
    this.stand(o.slot * 4, seat.ground, seat.gx, seat.gz, standing ? seat.drop * this.fade : -1);
    const sx = o.sx * this.fade;
    const sy = o.sy * this.fade;
    const sz = o.sz * this.fade;
    const x2 = qx + qx;
    const y2 = qy + qy;
    const z2 = qz + qz;
    const xx = qx * x2;
    const xy = qx * y2;
    const xz = qx * z2;
    const yy = qy * y2;
    const yz = qy * z2;
    const zz = qz * z2;
    const wx = qw * x2;
    const wy = qw * y2;
    const wz = qw * z2;
    m[i] = (1 - yy - zz) * sx;
    m[i + 1] = (xy + wz) * sx;
    m[i + 2] = (xz - wy) * sx;
    m[i + 3] = 0;
    m[i + 4] = (xy - wz) * sy;
    m[i + 5] = (1 - xx - zz) * sy;
    m[i + 6] = (yz + wx) * sy;
    m[i + 7] = 0;
    m[i + 8] = (xz + wy) * sz;
    m[i + 9] = (yz - wx) * sz;
    m[i + 10] = (1 - xx - yy) * sz;
    m[i + 11] = 0;
    m[i + 12] = o.x - origin.x;
    m[i + 13] = seat.y + o.y;
    m[i + 14] = o.z - origin.z;
    m[i + 15] = 1;
    if (o.slot < this.lo) this.lo = o.slot;
    if (o.slot > this.hi) this.hi = o.slot;
  }

  /** Lamps on or off. A food truck only has the light over its counter, and somebody is always serving. */
  private light(o: Obj): void {
    const c = this.mesh.instanceColor!.array as Float32Array;
    const k = o.slot * 3 + 2;
    const off = vacant(o) && o.arch.key !== 'foodtruck';
    if (off === c[k]! > 1.5) return;
    c[k]! += off ? 2 : -2;
    this.tintDirty = true;
  }

  /** On level land this hardly ever changes, and then it is not uploaded either. */
  private stand(k: number, y: number, gx: number, gz: number, drop: number): void {
    const a = this.under.array as Float32Array;
    if (a[k] === y && a[k + 1] === gx && a[k + 2] === gz && a[k + 3] === drop) return;
    a[k] = y;
    a[k + 1] = gx;
    a[k + 2] = gz;
    a[k + 3] = drop;
    this.landDirty = true;
  }

  /**
   * Is any of them in the picture, or near enough for its shadow to fall into it? Only asked of kinds of which
   * there are few: each kind is a draw of its own, and what stands all round, out of sight, need not be one.
   */
  inSight(frustum: Frustum): boolean {
    const at = this.mesh.instanceMatrix.array;
    for (let i = 0; i < this.objs.length; i++) {
      const o = this.objs[i]!;
      const k = o.slot * 16;
      AROUND.center.set(at[k + 12]!, at[k + 13]!, at[k + 14]!);
      AROUND.radius = o.reach + this.arch.h * o.sy * SHADOWS + MARGIN;
      if (frustum.intersectsSphere(AROUND)) return true;
    }
    return false;
  }

  /** Marks changed ranges for upload. */
  flush(visible: boolean): void {
    const n = this.objs.length;
    this.mesh.count = this.ghost ? 0 : n;
    this.mesh.visible = visible && n > 0 && !this.ghost;
    if (!this.mesh.visible) return;
    if (this.hi >= 0) {
      const a = this.mesh.instanceMatrix;
      // Whatever was written may have been removed again since.
      const count = Math.min(this.hi, n - 1) - this.lo + 1;
      if (count > 0) {
        dirty(a, this.lo, count);
        if (this.landDirty) dirty(this.under, this.lo, count);
      }
      this.landDirty = false;
      this.lo = Infinity;
      this.hi = -1;
    }
    if (this.tintDirty) {
      this.mesh.instanceColor!.needsUpdate = true;
      this.tintDirty = false;
    }
  }

  rewrite(): void {
    for (const o of this.objs) this.write(o);
  }

  clear(): void {
    for (const o of this.objs) o.slot = o.shadowSlot = -1;
    this.objs.length = 0;
    this.lo = Infinity;
    this.hi = -1;
  }
}

/**
 * Flat markings on the ground, drawn in one call. A marking that is wider than the triangles
 * of the land has to bend with it: `steps` is the number of squares along its sides.
 */
export class Decals {
  readonly mesh: Mesh;
  private readonly place: InstancedBufferAttribute;
  private readonly shape: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly geo = new InstancedBufferGeometry();
  private readonly owners: (Obj | null)[] = [];
  count = 0;
  private dirty = false;

  constructor(
    readonly capacity: number,
    material: Material,
    steps = 1,
    /** Added to the shadow slots of the owners, to tell two batches apart. */
    private readonly first = 0,
  ) {
    const plane = new PlaneGeometry(2, 2, steps, steps).rotateX(-Math.PI / 2);
    this.geo.index = plane.index;
    this.geo.setAttribute('position', plane.getAttribute('position'));
    const attr = (name: string): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      a.setUsage(DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    };
    this.place = attr('aPlace');
    this.shape = attr('aShape');
    this.tint = attr('aTint');
    this.geo.instanceCount = 0;
    this.mesh = new Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** Returns the slot, or -1 when full. */
  add(owner: Obj | null): number {
    if (this.count === this.capacity) return -1;
    this.owners[this.count] = owner;
    return this.count++;
  }

  set(i: number, x: number, z: number, hw: number, hd: number, sin: number, cos: number, kind: number, margin: number, r: number, g: number, b: number, a: number): void {
    const k = i * 4;
    const p = this.place.array as Float32Array;
    p[k] = x - origin.x;
    p[k + 1] = z - origin.z;
    p[k + 2] = hw;
    p[k + 3] = hd;
    const s = this.shape.array as Float32Array;
    s[k] = sin;
    s[k + 1] = cos;
    s[k + 2] = kind;
    s[k + 3] = margin;
    const t = this.tint.array as Float32Array;
    t[k] = r;
    t[k + 1] = g;
    t[k + 2] = b;
    t[k + 3] = a;
    this.dirty = true;
  }

  remove(i: number): void {
    const last = --this.count;
    if (i !== last) {
      for (const a of [this.place, this.shape, this.tint]) (a.array as Float32Array).copyWithin(i * 4, last * 4, last * 4 + 4);
      const o = this.owners[last]!;
      this.owners[i] = o;
      if (o) o.shadowSlot = this.first + i;
    }
    this.owners[last] = null;
    this.dirty = true;
  }

  /** Forgets everything; for decals that are rebuilt every frame. */
  reset(): void {
    this.count = 0;
    this.dirty = true;
  }

  shift(dx: number, dz: number): void {
    const p = this.place.array as Float32Array;
    for (let i = 0; i < this.count; i++) {
      p[i * 4]! -= dx;
      p[i * 4 + 1]! -= dz;
    }
    this.dirty = true;
  }

  flush(): void {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.dirty || this.count === 0) return;
    this.dirty = false;
    for (const a of [this.place, this.shape, this.tint]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
  }
}

/** Ground of one chunk. Buffers are reused when chunks come and go. */
class GroundMesh {
  readonly mesh: Mesh;
  private verts = 1600;
  private idx = 2600;
  triangles = 0;
  cx = 0;
  cz = 0;

  constructor(material: Material) {
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.receiveShadow = true;
    // After everything that stands on it and hides it.
    this.mesh.renderOrder = 1;
    this.allocate();
  }

  private allocate(): void {
    this.mesh.geometry.dispose();
    const g = new BufferGeometry();
    const attr = (name: string, a: BufferAttribute): void => {
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    };
    attr('position', new BufferAttribute(new Float32Array(this.verts * 3), 3));
    attr('normal', new BufferAttribute(new Int16Array(this.verts * 4), 4, true));
    attr('color', new BufferAttribute(new Uint16Array(this.verts * 4), 4, true));
    attr('aKind', new BufferAttribute(new Float32Array(this.verts), 1));
    attr('aLook', new BufferAttribute(new Int16Array(this.verts * 4), 4));
    g.setIndex(new BufferAttribute(new Uint16Array(this.idx), 1));
    g.boundingSphere = new Sphere(new Vector3(CH / 2, 0, CH / 2), CH * 0.72);
    this.mesh.geometry = g;
  }

  fill(chunk: Chunk, land: Terrain): void {
    const { cx, cz } = chunk;
    drape.build(chunk.data, land, cx, cz);
    const { verts, count } = drape;
    // Hills take several times as much as level land, so a buffer that is far too large is given back as well.
    if (verts > this.verts || count > this.idx || this.verts > verts * 3 + 2400) {
      this.verts = Math.min(65536, Math.max(1600, Math.ceil(verts * 1.25)));
      this.idx = Math.max(2600, Math.ceil(count * 1.25));
      this.allocate();
    }
    const g = this.mesh.geometry;
    const load = (a: BufferAttribute, from: BufferAttribute['array'], n: number): void => {
      a.array.set(from.subarray(0, n));
      a.clearUpdateRanges();
      a.addUpdateRange(0, n);
      a.needsUpdate = true;
    };
    load(g.getAttribute('position') as BufferAttribute, drape.pos, verts * 3);
    load(g.getAttribute('normal') as BufferAttribute, drape.nor, verts * 4);
    load(g.getAttribute('color') as BufferAttribute, drape.col, verts * 4);
    load(g.getAttribute('aKind') as BufferAttribute, drape.kind, verts);
    load(g.getAttribute('aLook') as BufferAttribute, drape.look, verts * 4);
    // Backwards, so roughly from the top layer down: what lies below a road is then hidden before it is painted.
    const index = g.index!;
    for (let k = 0; k < count; k++) index.array[k] = drape.index[count - 3 - k + 2 * (k % 3)]!;
    index.clearUpdateRanges();
    index.addUpdateRange(0, count);
    index.needsUpdate = true;
    g.setDrawRange(0, count);
    this.triangles = count / 3;
    const lo = land.low(cx, cz);
    const hi = land.high(cx, cz);
    g.boundingSphere!.center.y = (lo + hi) / 2;
    g.boundingSphere!.radius = Math.hypot(CH * Math.SQRT1_2, (hi - lo) / 2) + 0.5;
    this.cx = chunk.cx;
    this.cz = chunk.cz;
    this.move();
  }

  move(): void {
    this.mesh.position.set(this.cx * CH - origin.x, 0, this.cz * CH - origin.z);
  }
}

export class CityStage implements Stage {
  readonly group = new Group();
  readonly pools: Pool[];
  readonly decals: Decals;
  /** Decals that are large enough to need a bend, on land that is not level. */
  readonly bent: Decals;
  readonly relief = new Relief();
  land = LEVEL;
  readonly folk = new Folk((o) => lay(o, this.land));
  /** Businesses on ground floors. Their signs are painted again when the language changes. */
  readonly fronts: Fronts;
  /** What comes apart in the hole. */
  readonly breaking: Breaking;
  private written = '';
  private readonly grounds = new Map<number, GroundMesh>();
  private readonly spare: GroundMesh[] = [];
  readonly groundMat = groundMaterial();
  readonly chunks = new Set<Chunk>();
  /** Highest land of all chunks, NaN while nobody knows. */
  private peak = NaN;
  /** Ring buffer of bare plots left behind by buildings. */
  private readonly scars: { x: number; z: number; hw: number; hd: number; sin: number; cos: number; t: number }[] = [];
  private scarAt = 0;

  constructor() {
    const mat = cityMaterial();
    const shadow = cityShadowMaterial();
    this.pools = ARCHETYPES.map((a) => {
      const { geometry, triangles, veil } = buildModel(a.key);
      return new Pool(a, geometry, triangles, mat, shadow, this.group, veil);
    });
    // The pieces of long things, in the order of their numbers.
    for (const arch of SLICES) {
      if (this.pools.length > arch.id) continue;
      const { mesh, veil } = this.pools[arch.of.id]!;
      for (const { geometry, triangles } of sliced(mesh.geometry, slicesOf(arch.of)!)) this.pools.push(new Pool(SLICES[this.pools.length - ARCHETYPES.length]!, geometry, triangles, mat, shadow, this.group, veil, 4));
    }
    const sights = this.pools.map(({ see }) => see);
    this.breaking = new Breaking(this, this.group, mat, shadow);
    this.fronts = new Fronts(this.group, (o) => lay(o, this.land), (o) => sights[o.arch.id]!, origin);
    const flat = decalMaterial();
    this.decals = new Decals(6144, flat);
    this.bent = new Decals(1024, flat, 6, BENT);
    this.group.add(this.decals.mesh, this.bent.mesh, this.folk.group);
  }

  /** The height at which a thing is drawn, with its foundation on a slope. */
  base(o: Obj): number {
    settle(o, this.land);
    return seat.y + o.y;
  }

  /** Its turn as it is drawn, along the slope of the land. Used again for the next one. */
  pose(o: Obj): Bed {
    return lay(o, this.land);
  }

  begin(land: Terrain): void {
    this.land = land;
    for (const p of this.pools) p.land = land;
    this.relief.begin(land);
  }

  chunkAdded(chunk: Chunk): void {
    const g = this.spare.pop() ?? new GroundMesh(this.groundMat);
    g.fill(chunk, this.land);
    this.grounds.set(chunk.key, g);
    this.chunks.add(chunk);
    this.peak = NaN;
    this.group.add(g.mesh);
  }

  chunkRemoved(chunk: Chunk): void {
    const g = this.grounds.get(chunk.key);
    this.chunks.delete(chunk);
    this.peak = NaN;
    if (!g) return;
    this.grounds.delete(chunk.key);
    this.group.remove(g.mesh);
    this.spare.push(g);
  }

  added(o: Obj): void {
    const pool = this.pools[o.arch.id]!;
    pool.add(o);
    if (pool.ghost) this.folk.add(o);
    if (o.fronts.length > 0) this.fronts.add(o);
    // A platform is ground that one stands on: a shadow of its own would lie on top of it.
    o.shadowSlot = (o.arch.need > 0.42 && o.arch.key !== 'straittramdeck' && o.arch.key !== 'straittramramp') || o.arch.cat === 'people' ? this.decals.add(o) : -1;
    if (o.shadowSlot >= 0) this.shade(o);
  }

  moved(o: Obj): void {
    if (o.slot < 0) return;
    this.pools[o.arch.id]!.write(o);
    if (o.fronts.length > 0) this.fronts.write(o);
    if (o.shadowSlot >= 0) this.shade(o);
  }

  removed(o: Obj): void {
    if (o.slot < 0) return;
    const pool = this.pools[o.arch.id]!;
    pool.remove(o);
    if (pool.ghost) this.folk.remove(o);
    if (o.fronts.length > 0) this.fronts.remove(o);
    if (o.shadowSlot >= 0) this.unshade(o);
  }

  private unshade(o: Obj): void {
    if (o.shadowSlot >= BENT) this.bent.remove(o.shadowSlot - BENT);
    else this.decals.remove(o.shadowSlot);
    o.shadowSlot = -1;
  }

  /** Whether the land comes up through a flat patch that only touches it with its corners. */
  private creased(x: number, z: number, hw: number, hd: number, sin: number, cos: number): boolean {
    const at = (a: number, b: number): number => this.land.ground(x + a * hw * cos + b * hd * sin, z - a * hw * sin + b * hd * cos);
    const [p, q, r, s] = [at(-1, -1), at(1, -1), at(-1, 1), at(1, 1)];
    const over = Math.max(at(0, 0) - Math.min(p + s, q + r) / 2, at(0, -1) - (p + q) / 2, at(0, 1) - (r + s) / 2, at(-1, 0) - (p + r) / 2, at(1, 0) - (q + s) / 2);
    return over > 0.05;
  }

  /** Contact shadow, plus the light pool of lamps and headlights. */
  private shade(o: Obj): void {
    const a = o.arch;
    // Heading of the local x axis on the ground.
    const sin = 2 * (o.qx * o.qz + o.qw * o.qy);
    const cos = 1 - 2 * (o.qy * o.qy + o.qz * o.qz);
    const n = Math.hypot(sin, cos) || 1;
    const upright = Math.max(0, 1 - Math.abs(o.y) * 0.5) * (o.y < -0.4 ? 0 : 1);
    const { fade, foot, lamps } = this.pools[a.id]!;
    // The width and the height of a bird tell what its wings do, only its length how large it is.
    const winged = a.key === 'hen' || BIRDS.has(a.key);
    let hw = (a.w * (winged ? o.sz : o.sx) * fade) / 2;
    let hd = (a.d * o.sz * fade) / 2;
    let kind: number = DECAL.shadow;
    let margin = (0.35 + Math.min(1.7, a.h * (winged ? o.sz : o.sy) * 0.16)) * fade;
    let alpha = 0.42 * upright * fade;
    let x = o.x;
    let z = o.z;
    // For a plain shadow this is how round it is. What has gaps to look through has a thin one.
    let r = foot.round;
    let g = 0;
    if (a.key === 'lamp' && Math.abs(o.qx) + Math.abs(o.qz) < 0.05) {
      kind = DECAL.lamp;
      hw = hd = 5.6;
      margin = 0.4;
      x += (sin / n) * 1.2;
      z += (cos / n) * 1.2;
    } else if (a.key === 'floodlight' && Math.abs(o.qx) + Math.abs(o.qz) < 0.05) {
      // It looks at the middle of a pitch or a yard, not at its own foot.
      kind = DECAL.lamp;
      hw = hd = 11;
      margin = 0.4;
      x += (sin / n) * 8;
      z += (cos / n) * 8;
    } else if (a.key === 'campfire' || a.key === 'garland' || (a.key === 'globelamp' && Math.abs(o.qx) + Math.abs(o.qz) < 0.05)) {
      // A fire, or strings of little lights: a warm patch on the ground after dark.
      kind = DECAL.lamp;
      hw = hd = a.key === 'campfire' ? 5 : 4.2;
      margin = 0.4;
    } else if ((a.key === 'floodlight' || a.key === 'fuelroof' || a.key === 'carousel') && Math.abs(o.qx) + Math.abs(o.qz) < 0.05) {
      // Light from high up, as long as it stands, around the shadow of what it stands on. See the marks in materials.ts.
      kind = DECAL.lamp;
      r = hw;
      g = hd;
      alpha *= Math.min(1, 0.35 + foot.cover * 0.95);
      hw = hd = a.key === 'floodlight' ? 11 : 8;
      if (a.key === 'floodlight') {
        r = -r;
        x += (sin / n) * ASIDE;
        z += (cos / n) * ASIDE;
      }
    } else if (a.key === 'rocket' && o.y > 0.05 && Math.abs(o.qx) + Math.abs(o.qz) < 0.05) {
      // The fire of a rocket on its way up lights the ground, the higher the less.
      kind = DECAL.lamp;
      hw = hd = 18 * Math.max(0.01, 1 - o.y / 45);
      margin = 0.4;
      alpha = 0;
    } else if (lamps && a.cat === 'vehicles' && !AFLOAT.has(a.key) && a.key !== 'caravan' && a.key !== 'canoe' && !vacant(o)) {
      kind = DECAL.car;
      margin = 7;
    } else if (a.key === 'tree' || a.key === 'bigtree' || a.key === 'planetree' || a.key === 'poplar' || a.key === 'appletree') {
      // Its leaves and petals come down around it.
      kind = DECAL.tree;
      hw = hd = Math.max(hw, hd) * 0.9;
      margin = hw * 1.1;
      alpha *= 1.15;
      r = a.key === 'tree' || a.key === 'appletree' ? 1 : 0.3;
      g = (o.sx * 41.7) % 1;
    } else if (a.cat === 'people' || (a.cat === 'nature' && foot.round > 0.5 && Math.min(hw, hd) > 0.7 * Math.max(hw, hd))) {
      kind = DECAL.round;
      hw = hd = Math.max(hw, hd) * 0.9;
      margin = 0.3;
      alpha *= 1.15;
    } else alpha *= Math.min(1, 0.35 + foot.cover * 0.95);
    if (THIN.has(a.key)) {
      r = 0;
      // Hardly any ground under it, so a row of them must not become one dark block.
      if (a.key === 'bike') hd = 0.05 * fade;
      margin = 0.2 * fade;
    }
    // Vehicles come and go between level land and hills. When one batch is full the other has to do.
    const wide = Math.max(hw, hd) + margin;
    const even = this.even(x, z, Math.hypot(hw, hd));
    const bend = wide > 1 && !even && (wide > 3 || this.creased(x, z, hw + margin, hd + margin, sin / n, cos / n));
    if (bend !== o.shadowSlot >= BENT) {
      const slot = (bend ? this.bent : this.decals).add(o);
      if (slot >= 0) {
        this.unshade(o);
        o.shadowSlot = bend ? BENT + slot : slot;
      }
    }
    const into = o.shadowSlot >= BENT ? this.bent : this.decals;
    const yard = this.land.yards.length > 0 || this.land.strips.length > 0 ? this.beside(o, wide) : 0;
    if (LINING.has(a.key)) alpha = 0;
    into.set(o.shadowSlot % BENT, x, z, hw, hd, sin / n, cos / n, kind, margin, r, g, yard > 0 ? yard : even || fade === 0 ? DECK.none : this.deck(o, x, z, hw, hd, sin / n, cos / n), alpha);
  }

  /** Where a shadow lies level because a yard is so close: its height and `FLAT`, or 0. `far` is how wide it is. */
  private beside({ x, z }: Obj, far: number): number {
    const { land } = this;
    const s = land.strip(x, z);
    // The street goes up or down a little below it, so it lies as high as its higher end.
    if (s) return onStrip(s, x, z) + Math.hypot(s.gx, s.gz) * Math.min(far, 2.5) + FLAT;
    for (const y of land.yards) {
      if (inYard(y, x, z)) return y.floor + FLAT;
      // What is larger lies on the street, which leans.
      if (far < 4 && inYard(y, x, z, far + NODE * 1.5)) return land.streets(x, z) + FLAT;
    }
    return 0;
  }

  /** Is the land level as far as `far` around a place? */
  private even(x: number, z: number, far: number): boolean {
    const { land } = this;
    for (let cx = Math.floor((x - far) / CH); cx <= Math.floor((x + far) / CH); cx++) {
      for (let cz = Math.floor((z - far) / CH); cz <= Math.floor((z + far) / CH); cz++) if (!land.level(cx, cz)) return false;
    }
    return true;
  }

  /** Does a shadow lie on a quay or on a bridge? The shaders only know the land below. */
  private deck(o: Obj, x: number, z: number, hw: number, hd: number, sin: number, cos: number): number {
    // Ships pass below a bridge.
    if (AFLOAT.has(o.arch.key)) return DECK.none;
    const { land } = this;
    const on = (px: number, pz: number): boolean => land.ground(px, pz) < 0 && land.surface(px, pz) === 0;
    if (o.arch.cat !== 'buildings') {
      // Also on a bridge, where no edge has to be found. A lamp stands beside its light.
      if (on(o.x, o.z)) return DECK.whole;
      if (o.arch.key === 'lamp' || Math.max(hw, hd) < 2) return DECK.none;
      for (let k = 0; k < 4; k++) {
        const a = k & 1 ? hw : -hw;
        const b = k & 2 ? hd : -hd;
        if (on(x + a * cos + b * sin, z - a * sin + b * cos)) return DECK.whole;
      }
      return DECK.none;
    }
    // A crane stands on the land and reaches out over the water, with the quay in between. There are none on bridges.
    const [across, along] = [Math.ceil(hw / 2.5), Math.ceil(hd / 2.5)];
    for (let i = -across; i <= across; i++) {
      for (let j = -along; j <= along; j++) {
        const a = (i / across) * hw;
        const b = (j / along) * hd;
        if (on(x + a * cos + b * sin, z - a * sin + b * cos)) return DECK.edge;
      }
    }
    return DECK.none;
  }

  /** Remembers the plot of something large that has just been swallowed. */
  scar(o: Obj, x: number, z: number, yawSin: number, yawCos: number): void {
    const s = { x, z, hw: (o.arch.w * o.sx) / 2, hd: (o.arch.d * o.sz) / 2, sin: yawSin, cos: yawCos, t: 0 };
    if (this.scars.length < 48) this.scars.push(s);
    else this.scars[this.scarAt++ % 48] = s;
  }

  /** Adds the plots to a decal batch. */
  drawScars(into: Decals, dt: number): void {
    for (const s of this.scars) {
      s.t = Math.min(1, s.t + dt * 2);
      const i = into.add(null);
      if (i < 0) return;
      into.set(i, s.x, s.z, s.hw * 0.9, s.hd * 0.9, s.sin, s.cos, DECAL.scar, 1.6 + Math.min(s.hw, s.hd) * 0.35, 0, 0, 0, s.t * 0.85);
    }
  }

  /**
   * Skips what the season hides from everybody: branches inside full crowns, or crowns when
   * all the leaves are down. Costs nothing, saves a lot of triangles.
   */
  season(w: Weather): void {
    if (Number.isNaN(this.peak)) {
      this.peak = 0;
      for (const c of this.chunks) this.peak = Math.max(this.peak, this.land.high(c.cx, c.cz));
    }
    // Trees in the snow are bare at any time of the year.
    const bare = w.leaf < 1 || w.spots.length > 0 || this.peak > w.snowLine;
    for (const p of this.pools) p.wear(bare, w.leaf > 0);
    this.breaking.wear(bare, w.leaf > 0);
    this.folk.climate = climateOf(w.cold, w.heat);
  }

  /** The season has changed from one moment to the next. */
  jump(w: Weather): void {
    this.season(w);
    this.folk.change();
  }

  /** Empties the stage before a new run. Buffers are kept for reuse. */
  clear(): void {
    for (const p of this.pools) p.clear();
    this.breaking.clear();
    this.fronts.clear();
    this.folk.clear();
    this.decals.reset();
    this.bent.reset();
    for (const g of this.grounds.values()) {
      this.group.remove(g.mesh);
      this.spare.push(g);
    }
    this.grounds.clear();
    this.chunks.clear();
    this.scars.length = 0;
    this.scarAt = 0;
  }

  /** Moves scene space so that the hole stays close to (0, 0, 0). */
  rebase(x: number, z: number): void {
    const dx = x - origin.x;
    const dz = z - origin.z;
    origin.x = x;
    origin.z = z;
    for (const p of this.pools) p.rewrite();
    this.breaking.rewrite();
    this.fronts.rewrite();
    this.decals.shift(dx, dz);
    this.bent.shift(dx, dz);
    Relief.moveOrigin(x, z);
    for (const g of this.grounds.values()) g.move();
  }

  /** Leaves out the kinds of which nothing is in the picture of `camera`. After `flush`, every picture anew. */
  cull(camera: Camera): void {
    camera.updateMatrixWorld();
    seen.setFromProjectionMatrix(looking.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const p of this.pools) if (p.mesh.visible && p.objs.length <= FEW) p.mesh.visible = p.inSight(seen);
  }

  /** `climb` is 1 high on a mountain, where so much is in view that only tall things cast a real shadow. */
  flush(radius: number, shadows: boolean, climb = 0): void {
    for (const p of this.pools) {
      // In steps, because every step writes the whole pool again.
      const fade = Math.ceil(clamp((p.arch.need / (radius * CRUMB) - 1) * 4, 0, 1) * 24) / 24;
      if (fade !== p.fade) {
        p.fade = fade;
        for (const o of p.objs) this.moved(o);
      }
      p.flush(fade > 0);
      // Tiny things rely on their contact shadow alone.
      p.mesh.castShadow = shadows && p.arch.h > radius * 0.16 + climb * 1.6 && !SHADELESS.has(p.arch.key);
    }
    this.folk.crowd.shadows = this.pools[ARCH.person.id]!.mesh.castShadow;
    if (this.fine !== null && this.fronts.count > 0 && this.written !== spoken()) {
      this.written = spoken();
      this.fronts.paint(signTexture(paintSigns((key) => [...t(`signs.${key}`).split(' | '), t(`trades.${key}`)], this.fine ? 1 : 0.5, shopNames)));
    }
    this.breaking.flush();
    this.fronts.flush(shadows && climb < 0.5);
    this.decals.flush();
    this.bent.flush();
  }

  /** Whether signs are painted in full detail, from the next time they are painted. Null while nobody looks. */
  fine: boolean | null = null;

  private readonly fadeOf = (o: Obj): number => this.pools[o.arch.id]!.fade;

  /**
   * People move once per picture, after `flush`. `pixels` is how many of them a metre has at a
   * distance of one metre.
   */
  people(dt: number, hole: { x: number; z: number; r: number }, camera: Camera, pixels: number): void {
    this.folk.update(dt, hole.x, hole.z, hole.r, this.land, this.fadeOf);
    this.folk.draw(camera, pixels, origin.x, origin.z);
  }

  /** Triangles of all loaded ground, for the statistics. */
  get groundTriangles(): number {
    let n = 0;
    for (const g of this.grounds.values()) n += g.triangles;
    return n;
  }

  get instances(): number {
    let n = 0;
    for (const p of this.pools) n += p.objs.length;
    return n;
  }

  get spareGrounds(): number {
    return this.spare.length;
  }
}
