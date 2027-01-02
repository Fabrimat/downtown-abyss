/**
 * Low poly geometry for every archetype, built from a handful of primitives.
 * Vertices carry a colour, a tint amount and a glow kind; see materials.ts.
 */
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { TAU } from '../core/math';
import { AFLOAT, ARCH, type ArchKey, type Category } from '../sim/archetypes';
import { CAMPING } from './models/camping';
import { CARS } from './models/cars';
import { CIVIC } from './models/civic';
import { CYCLES } from './models/cycles';
import { DAM } from './models/dam';
import { FIGURES } from './models/figures';
import { FOOD } from './models/food';
import { FUNFAIR } from './models/funfair';
import { GENT } from './models/gent';
import { LAUNCH } from './models/launch';
import { LORRIES } from './models/lorries';
import { MALL } from './models/mall';
import { OFFICES } from './models/offices';
import { FEAST_THINGS } from './models/feasts';
import { VISITORS } from './models/visitors';
import { BUS_STOPS } from './models/busstops';
import { MESSINA_TRANSIT } from './models/messinatransit';
import { CENTRALE } from './models/centrale';
import { FALCATA } from './models/falcata';
import { MESSINA } from './models/messina';
import { MESSINACHURCHES } from './models/messinachurches';
import { OLDGARDEN } from './models/oldgarden';
import { MESSINAFIERA } from './models/messinafiera';
import { MESSINASCHOOL } from './models/messinaschool';
import { BANKS } from './models/banks';
import { MESSINASQUARE } from './models/messinasquare';
import { MESSINASTATION } from './models/messinastation';
import { MESSINAUNITA } from './models/messinaunita';
import { MESSINACARMINE } from './models/messinacarmine';
import { MESSINACRISTO } from './models/messinacristo';
import { MESSINASALVATORE } from './models/messinasalvatore';
import { MESSINACATERINA } from './models/messinacaterina';
import { MESSINAANTONIO } from './models/messinaantonio';
import { ODDITIES } from './models/oddities';
import { OLDTREES } from './models/oldtrees';
import { PARK } from './models/park';
import { BOXED, MOVES, SLICE } from './models/parts';
import { PLANTING } from './models/planting';
import { PORT } from './models/port';
import { RAIL } from './models/rail';
import { RETAIL } from './models/retail';
import { SHIPS } from './models/ships';
import { SHORE } from './models/shore';
import { FALLEN } from './models/sky';
import { STADIUM } from './models/stadium';
import { TERMINAL } from './models/terminal';
import { TERRACES } from './models/terraces';
import { ZOO } from './models/zoo';
import { TRAMS } from './models/trams';
import { VILLAGES } from './models/villages';
import { snowOn } from './snowed';
import { RIDES, visible, type Foot, type Solid } from './underside';
import { measureVeil, type Veil } from './veil';

/** Glow kinds understood by the city shader. */
export const GLOW = { none: 0, windows: 1, glass: 2, lamp: 3, always: 4, shop: 5, storeys: 6, gates: 7 } as const;
/**
 * The same number also says which kit a part belongs to, in steps of this. `SHAPE_BODY` in season.ts reads it.
 * There are seven kits. From `RIDES` on they are the parts of rides, which `RIDE_HEAD` in rides.ts reads.
 */
export const KIT = 8;

/** Tint amounts: 0 fixed colour, 1 multiplied by the instance colour, 2 skin tone, for the crews of boats. */
const T = 1;
const SKIN = 2;
/**
 * Tinted parts that follow the seasons; see render/season.ts. Leaves turn and fall, needles
 * stay, shrubs turn but keep their leaves, petals go in autumn. Vines drop their
 * leaves without ever being in blossom, and fruit hangs from late summer until autumn.
 */
const LEAF = 3;
const NEEDLE = 4;
const SHRUB = 5;
const PETAL = 6;
const VINE = 7;
const FRUIT = 8;
/** Like vines these never blossom, but keep the autumn colours of trees. */
const CANOPY = 9;
/** Models that grow in spring and are cut in autumn, all of them at once. */
const CROPS: ReadonlySet<ArchKey> = new Set<ArchKey>(['wheat', 'corn', 'sunflower']);

const WHITE = 0xffffff;
const STEEL = 0x8d95a3;
const DARK = 0x3b4252;
const WOOD = 0xb98556;
const TYRE = 0x2b2f3a;
const GLASS = 0x35506b;
const STONE = 0xe6dcc6;
const LIGHT = 0xffe9b0;

const tmp = new Color();

/** Vertices in the order branches, all year round, leaves: see `CityStage.season`. `kits`: has parts that not all of them carry. */
export interface Parts {
  cold: number;
  leaves: number;
  kits: boolean;
  /** Its size is up to the map, see `SLICE` in models/parts.ts: the last four bits of its colour say which sides are open. */
  sliced?: boolean;
}

/** The dirt under everything that drives. */
const GRIME = 0x24272f;

/** An icosahedron: its twelve corners, and which three of them make a face. */
const [SHORT, LONG] = [0.525731, 0.850651];
const CORNERS: readonly (readonly number[])[] = [
  [-SHORT, LONG, 0],
  [SHORT, LONG, 0],
  [-SHORT, -LONG, 0],
  [SHORT, -LONG, 0],
  [0, -SHORT, LONG],
  [0, SHORT, LONG],
  [0, -SHORT, -LONG],
  [0, SHORT, -LONG],
  [LONG, 0, -SHORT],
  [LONG, 0, SHORT],
  [-LONG, 0, -SHORT],
  [-LONG, 0, SHORT],
];
const FACES = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
/** The corners on the rim of a ball that is cut off below, as they follow each other seen from above. */
const FLOOR = [9, 4, 11, 10, 6, 8];

export class Geo {
  /** Dark below, whatever its colour. For vehicles. */
  grimy = false;
  private readonly feet: Foot[] = [];
  private readonly solids: Solid[] = [];
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly fx: number[] = [];
  /** Which moving part of a machine is being built, by the height of a corner: see MOVES. */
  moving: (y: number) => number = () => 0;
  /** Height of the shoulder that a wing turns around, in centimetres. On a large crane, how far its trolley goes: see REACH. */
  hinge = 0;

  private tri(a: readonly number[], b: readonly number[], c: readonly number[], hex: number, tint: number, glow: number, shade = 1): void {
    const ux = b[0]! - a[0]!;
    const uy = b[1]! - a[1]!;
    const uz = b[2]! - a[2]!;
    const vx = c[0]! - a[0]!;
    const vy = c[1]! - a[1]!;
    const vz = c[2]! - a[2]!;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l;
    ny /= l;
    nz /= l;
    tmp.setHex(hex);
    for (const p of [a, b, c]) {
      this.pos.push(p[0]!, p[1]!, p[2]!);
      this.nor.push(nx, ny, nz);
      this.col.push(tmp.r * shade, tmp.g * shade, tmp.b * shade);
      this.fx.push(tint, glow + KIT * this.extra, this.moving(p[1]!), this.hinge);
    }
  }

  private extra = 0;

  /**
   * What follows is only there on vehicles that carry this kit, 1 to 7, see `paint` in sim/fleet.ts. 0 goes back
   * to what all of them have. So a roof box is a few corners more in a model that is drawn anyway, not a model of its own.
   */
  kit(n: number): this {
    this.extra = n;
    this.kits ||= n > 0;
    return this;
  }

  private kits = false;

  private face(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], hex: number, tint: number, glow: number, shade = 1): void {
    this.tri(a, b, c, hex, tint, glow, shade);
    this.tri(a, c, d, hex, tint, glow, shade);
  }

  /** Box standing at height y. `top` narrows the upper face. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, hex: number, tint = 0, glow = 0, top = 1, topZ = top): this {
    const a = w / 2;
    const c = d / 2;
    const A = a * top;
    const C = c * topZ;
    const p = [
      [x - a, y, z - c],
      [x + a, y, z - c],
      [x + a, y, z + c],
      [x - a, y, z + c],
      [x - A, y + h, z - C],
      [x + A, y + h, z - C],
      [x + A, y + h, z + C],
      [x - A, y + h, z + C],
    ] as const;
    this.face(p[7], p[6], p[5], p[4], hex, tint, 0);
    this.face(p[3], p[2], p[6], p[7], hex, tint, glow);
    this.face(p[1], p[0], p[4], p[5], hex, tint, glow);
    this.face(p[2], p[1], p[5], p[6], hex, tint, glow);
    this.face(p[0], p[3], p[7], p[4], hex, tint, glow);
    this.solids.push({ kit: this.extra, x, z, y0: y, y1: y + h, low: [a, c], high: [A, C], parts: [this.moving(y), this.moving(y + h)] });
    return this.stands([p[0], p[1], p[2], p[3]], hex, tint);
  }

  /** Remembers the outline that a shape stands on, for `close`. */
  private stands(ring: Foot['ring'], hex: number, tint: number): this {
    this.feet.push({ kit: this.extra, ring, hex, tint, after: this.pos.length / 3, part: this.moving(ring[0]![1]!), hinge: this.hinge });
    return this;
  }

  /** Gives everything an underside that can be seen from below. Branches, the rest and leaves stay together. */
  private close(): void {
    const feet = visible(this.feet.splice(0), this.solids.splice(0));
    const old = { pos: this.pos.splice(0), nor: this.nor.splice(0), col: this.col.splice(0), fx: this.fx.splice(0) };
    const all = old.pos.length / 3;
    const { cold, leaves } = this;
    const copy = (to: number[], from: readonly number[], size: number, i: number, end: number): void => {
      for (let k = i * size; k < end * size; k++) to.push(from[k]!);
    };
    const part = (i: number, end: number): number => {
      copy(this.pos, old.pos, 3, i, end);
      copy(this.nor, old.nor, 3, i, end);
      copy(this.col, old.col, 3, i, end);
      copy(this.fx, old.fx, 4, i, end);
      for (const { kit, ring, hex, tint, after, part: own, hinge } of feet) {
        if (after <= i || after > end) continue;
        this.moving = () => own;
        this.hinge = hinge;
        this.extra = kit;
        for (let k = 1; k + 1 < ring.length; k++) this.tri(ring[0]!, ring[k]!, ring[k + 1]!, this.grimy ? GRIME : hex, this.grimy ? 0 : tint, 0, this.grimy ? 1 : 0.6);
      }
      return this.pos.length / 3;
    };
    const last = Math.min(leaves, all);
    this.cold = part(0, cold);
    const rest = part(cold, last);
    if (leaves < Infinity) this.leaves = rest;
    part(last, all);
    this.extra = 0;
  }

  /** Upright cylinder or cone. */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, n: number, hex: number, tint = 0, glow = 0, cap = true): this {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const b = ((k + 1) / n) * TAU;
      const p0 = [x + Math.cos(a) * r0, y, z + Math.sin(a) * r0];
      const p1 = [x + Math.cos(b) * r0, y, z + Math.sin(b) * r0];
      const q0 = [x + Math.cos(a) * r1, y + h, z + Math.sin(a) * r1];
      const q1 = [x + Math.cos(b) * r1, y + h, z + Math.sin(b) * r1];
      if (r1 > 0.001) this.face(p1, p0, q0, q1, hex, tint, glow);
      else this.tri(p1, p0, q0, hex, tint, glow);
      if (cap && r1 > 0.001) this.tri([x, y + h, z], q1, q0, hex, tint, 0);
    }
    if (r0 < 0.001) return this;
    // A square that fits into the circle.
    const inner = (r: number): [number, number] => [r * 0.7 * Math.cos(Math.PI / n), r * 0.7 * Math.cos(Math.PI / n)];
    this.solids.push({ kit: this.extra, x, z, y0: y, y1: y + h, low: inner(r0), high: inner(r1), parts: [this.moving(y), this.moving(y + h)] });
    return this.stands(Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * TAU) * r0, y, z + Math.sin((k / n) * TAU) * r0]), hex, tint);
  }

  /**
   * Bare branch with three sides from one point to another. One of them faces up and catches the snow.
   * `shut` closes it where it can be looked into: 'foot' with a face at its start, 'tip' by drawing the three
   * corners of its other end together into an edge, which takes one face less than the open end.
   */
  limb(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, hex: number, r1 = 0, tint = 0, shut?: 'foot' | 'tip'): this {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const flat = Math.hypot(dx, dz) || 1;
    const len = Math.hypot(flat, dy);
    // Around either end, in the plane across the branch.
    const at = (k: number, t: number, q: number): number[] => {
      const a = (k / 3) * TAU + 0.52;
      const u = Math.cos(a) * q;
      const v = Math.sin(a) * q;
      return [x0 + dx * t - (dz / flat) * u - ((dx * dy) / (flat * len)) * v, y0 + dy * t + (flat / len) * v, z0 + dz * t + (dx / flat) * u - ((dz * dy) / (flat * len)) * v];
    };
    if (shut === 'foot') this.tri(at(0, 0, r), at(1, 0, r), at(2, 0, r), hex, tint, 0, 0.6);
    for (let k = 0; k < 3; k++) {
      // The third corner of an end that is drawn together lies on the second one.
      const corner = (n: number): number[] => at(shut === 'tip' && n === 2 ? 1 : n, 1, r1);
      if (shut === 'tip' && k === 1) this.tri(at(2, 0, r), at(1, 0, r), corner(1), hex, tint, 0);
      else if (r1 > 0) this.face(at(k + 1, 0, r), at(k, 0, r), corner(k % 3), corner((k + 1) % 3), hex, tint, 0);
      else this.tri(at(k + 1, 0, r), at(k, 0, r), [x1, y1, z1], hex, tint, 0);
    }
    return this;
  }

  /** Horizontal cylinder along z (default) or x. */
  roll(x: number, y: number, z: number, r: number, len: number, n: number, hex: number, tint = 0, alongX = false): this {
    const at = (a: number, l: number): number[] => {
      const u = Math.cos(a) * r;
      const v = Math.sin(a) * r;
      return alongX ? [x + l, y + v, z - u] : [x + u, y + v, z + l];
    };
    const h = len / 2;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const b = ((k + 1) / n) * TAU;
      this.face(at(a, -h), at(b, -h), at(b, h), at(a, h), hex, tint, 0);
      const c0 = alongX ? [x - h, y, z] : [x, y, z - h];
      const c1 = alongX ? [x + h, y, z] : [x, y, z + h];
      this.tri(c1, at(a, h), at(b, h), hex, tint, 0);
      this.tri(c0, at(b, -h), at(a, -h), hex, tint, 0);
    }
    return this;
  }

  /** A football with its centre at height `y`: the corners of an icosahedron are its dark patches. They are part of its surface, so none of them stands out. */
  football(y: number, r: number, hex: number, dark: number, glow = 0): this {
    /** From one corner towards another one, on the round surface. */
    const way = (a: readonly number[], b: readonly number[]): number[] => {
      const q = a.map((n, k) => n + (b[k]! - n) * 0.29);
      const l = Math.hypot(...q) / r;
      return [q[0]! / l, y + q[1]! / l, q[2]! / l];
    };
    const shade = (a: readonly number[], b: readonly number[], c: readonly number[]): number => 0.8 + 0.2 * (((a[1]! + b[1]! + c[1]!) / 3 - y) / r);
    for (let k = 0; k < FACES.length; k += 3) {
      const corners = [0, 1, 2].map((n) => CORNERS[FACES[k + n]!]!);
      const rim: number[][] = [];
      corners.forEach((at, n) => {
        const [from, to] = [way(at, corners[(n + 2) % 3]!), way(at, corners[(n + 1) % 3]!)];
        const tip = [at[0]! * r, y + at[1]! * r, at[2]! * r];
        this.tri(tip, to, from, dark, 0, 0, shade(tip, to, from));
        rim.push(from, to);
      });
      for (let n = 1; n < 5; n++) this.tri(rim[0]!, rim[n]!, rim[n + 1]!, hex, 0, glow, shade(rim[0]!, rim[n]!, rim[n + 1]!));
    }
    return this;
  }

  /**
   * Lumpy ball made from an icosahedron. One that lies `sunk` to its middle has no faces below, where nobody looks.
   * One that is 'shut' as well gets a flat floor in their place, for things that tip over.
   */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, hex: number, tint = 0, glow = 0, sunk: boolean | 'shut' = false): this {
    const p = (k: number): number[] => [x + CORNERS[k]![0]! * rx, y + CORNERS[k]![1]! * ry, z + CORNERS[k]![2]! * rz];
    for (let k = 0; k < FACES.length; k += 3) {
      if (sunk && [0, 1, 2].every((n) => CORNERS[FACES[k + n]!]![1]! <= 0)) continue;
      const a = p(FACES[k]!);
      const b = p(FACES[k + 1]!);
      const c = p(FACES[k + 2]!);
      // Lower facets are darker, as if the light had been baked in.
      const mid = (a[1]! + b[1]! + c[1]!) / 3;
      this.tri(a, b, c, hex, tint, glow, 0.8 + 0.2 * ((mid - y) / ry));
    }
    // The six corners where the faces that are left end, in turn around the ball.
    if (sunk === 'shut') for (let k = 1; k < 5; k++) this.tri(p(FLOOR[0]!), p(FLOOR[k]!), p(FLOOR[k + 1]!), hex, tint, 0, 0.6);
    return this;
  }

  /** Pitched roof with the ridge along x. */
  roof(x: number, y: number, z: number, w: number, h: number, d: number, hex: number, tint = 0, gable = hex, gableTint = tint, hip = 0): this {
    const a = w / 2;
    const c = d / 2;
    const r = a - hip;
    this.face([x - a, y, z + c], [x + a, y, z + c], [x + r, y + h, z], [x - r, y + h, z], hex, tint, 0);
    this.face([x + a, y, z - c], [x - a, y, z - c], [x - r, y + h, z], [x + r, y + h, z], hex, tint, 0, 0.92);
    this.tri([x + a, y, z + c], [x + a, y, z - c], [x + r, y + h, z], gable, gableTint, 0);
    this.tri([x - a, y, z - c], [x - a, y, z + c], [x - r, y + h, z], gable, gableTint, 0);
    return this.stands([[x - a, y, z - c], [x + a, y, z - c], [x + a, y, z + c], [x - a, y, z + c]], gable, gableTint);
  }

  /** Pitched roof with the ridge along z. */
  roofz(x: number, y: number, z: number, w: number, h: number, d: number, hex: number): this {
    const a = w / 2;
    const c = d / 2;
    this.face([x + a, y, z + c], [x + a, y, z - c], [x, y + h, z - c], [x, y + h, z + c], hex, 0, 0);
    this.face([x - a, y, z - c], [x - a, y, z + c], [x, y + h, z + c], [x, y + h, z - c], hex, 0, 0, 0.92);
    this.tri([x - a, y, z + c], [x + a, y, z + c], [x, y + h, z + c], hex, 0, 0);
    this.tri([x + a, y, z - c], [x - a, y, z - c], [x, y + h, z - c], hex, 0, 0);
    return this.stands([[x - a, y, z - c], [x + a, y, z - c], [x + a, y, z + c], [x - a, y, z + c]], hex, 0);
  }

  /** The steep lower part of a barn roof on one side, from (y0, z0) up to (y1, z1). */
  roofside(side: number, w: number, y0: number, z0: number, y1: number, z1: number, hex: number): this {
    const a = (w / 2) * side;
    this.face([-a, y0, z0 * side], [a, y0, z0 * side], [a, y1, z1 * side], [-a, y1, z1 * side], hex, 0, 0, side > 0 ? 1 : 0.92);
    // Its eaves stand out.
    this.face([a, y0, z0 * side], [-a, y0, z0 * side], [-a, y1, z1 * side], [a, y1, z1 * side], hex, 0, 0, 0.6);
    return this;
  }

  /** A sail of a windmill: a spar with cloth on one side, turned by `a` around z. */
  sail(x: number, y: number, z: number, len: number, w: number, a: number): this {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const at = (u: number, v: number, k: number): number[] => [x + u * c - v * s, y + u * s + v * c, z + k];
    const plate = (u0: number, u1: number, v0: number, v1: number, k: number, hex: number): void => {
      this.face(at(u0, v0, k), at(u1, v0, k), at(u1, v1, k), at(u0, v1, k), hex, 0, 0);
      this.face(at(u0, v1, k), at(u1, v1, k), at(u1, v0, k), at(u0, v0, k), hex, 0, 0, 0.8);
    };
    plate(0, len, -0.09, 0.09, 0.02, 0x5d3f2c);
    plate(len * 0.22, len, 0.09, w, 0, 0xf6efe0);
    return this;
  }

  /** Four corners that are seen from one side, for hulls. Whoever uses it has to close the shape. */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], hex: number, tint = 0, glow = 0): this {
    this.face(a, b, c, d, hex, tint, glow);
    return this;
  }

  /** A single triangle that is seen from one side. */
  tri3(a: readonly number[], b: readonly number[], c: readonly number[], hex: number, glow: number, tint = 0): this {
    this.tri(a, b, c, hex, tint, glow);
    return this;
  }

  /** Hull of a boat with its bow towards +z: straight from the stern to `mid`, then to a point. Narrower at the bottom. */
  hull(y: number, w: number, h: number, stern: number, mid: number, bow: number, hex: number, tint: number, deck: number, deckTint = 0): this {
    const a = w / 2;
    const plan = [[0, bow], [-a, mid], [-a * 0.88, stern], [a * 0.88, stern], [a, mid]] as const;
    const top = plan.map(([x, z]) => [x, y + h, z]);
    const low = plan.map(([x, z]) => [x * 0.72, y, z * 0.9]);
    for (let k = 0; k < 5; k++) {
      const n = (k + 1) % 5;
      this.face(low[n]!, low[k]!, top[k]!, top[n]!, hex, tint, 0);
      if (k > 0 && k < 4) {
        this.tri(top[0]!, top[k + 1]!, top[k]!, deck, deckTint, 0);
        this.tri(low[0]!, low[k]!, low[k + 1]!, hex, tint, 0, 0.6);
      }
    }
    return this;
  }

  /** A flat triangle that is seen from both sides, for sails and fins. */
  sheet(a: readonly number[], b: readonly number[], c: readonly number[], hex: number, tint = 0): this {
    this.tri(a, b, c, hex, tint, 0);
    this.tri(a, c, b, hex, tint, 0, 0.88);
    return this;
  }

  /** Somebody in a crowd, seen from afar: a coat and a head with hair, in as few triangles as that takes. */
  fan(x: number, y: number, z: number, hex: number, tint: number, skin: number, hair: number): this {
    const at = (k: number, r: number, h: number): number[] => [x + (k % 4 === 0 || k % 4 === 3 ? -r : r), y + h, z + (k % 4 < 2 ? r : -r) * 0.72];
    for (let k = 0; k < 4; k++) {
      this.face(at(k, 0.27, 0), at(k + 1, 0.27, 0), at(k + 1, 0.2, 0.78), at(k, 0.2, 0.78), hex, tint, 0);
      this.tri([x, y + 0.74, z], at(k + 1, 0.17, 0.96), at(k, 0.17, 0.96), skin, 0, 0);
      this.tri(at(k, 0.17, 0.96), at(k + 1, 0.17, 0.96), [x, y + 1.18, z], hair, 0, 0);
    }
    return this;
  }

  /** Whatever `draw` adds moves on its own, see rides.ts. */
  ride(part: number, draw: () => void): this {
    const before = this.extra;
    this.extra = RIDES + part;
    draw();
    this.extra = before;
    return this;
  }

  /** Lays everything on its front: what was `middle` metres up is in the middle then, and what was in the middle is `up` metres up. */
  laid(middle: number, up: number): this {
    // What was its underside faces to one side from now on.
    this.close();
    for (let i = 0; i < this.pos.length; i += 3) {
      const [y, z] = [this.pos[i + 1]!, this.pos[i + 2]!];
      this.pos[i + 1] = up - z;
      this.pos[i + 2] = y - middle;
      const [ny, nz] = [this.nor[i + 1]!, this.nor[i + 2]!];
      this.nor[i + 1] = -nz;
      this.nor[i + 2] = ny;
    }
    return this;
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  /** What came before are branches, which nobody sees in summer. */
  private cold = 0;
  /** What comes after are leaves. */
  private leaves = Infinity;

  /** Runs of corners that open with the crown of a tree, however low they reach. */
  readonly aloft: [from: number, to: number][] = [];

  /** What `draw` builds are thin limbs and roots that hang from the crown, and would stand in the air without it. */
  airy(draw: () => void): this {
    const from = this.pos.length / 3;
    draw();
    this.aloft.push([from, this.pos.length / 3]);
    return this;
  }

  coldSoFar(): this {
    this.cold = this.pos.length / 3;
    return this;
  }

  leavesFromHere(): this {
    this.leaves = this.pos.length / 3;
    return this;
  }

  build(): BufferGeometry {
    this.close();
    const g = new BufferGeometry();
    g.userData = { cold: this.cold, leaves: Math.min(this.leaves, this.pos.length / 3), kits: this.kits, sliced: this.fx[2]! >= SLICE.plain } satisfies Parts;
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    const n = new Int8Array(this.nor.length);
    for (let i = 0; i < n.length; i++) n[i] = Math.round(this.nor[i]! * 127);
    g.setAttribute('normal', new BufferAttribute(n, 3, true));
    const c = new Uint16Array(this.col.length);
    for (let i = 0; i < c.length; i++) c[i] = Math.min(65535, Math.round(this.col[i]! * 65535));
    g.setAttribute('color', new BufferAttribute(c, 3, true));
    g.setAttribute('aFx', new BufferAttribute(new Uint8Array(this.fx), 4, false));
    return g;
  }
}

function wheels(g: Geo, w: number, z: number, r: number, axles: readonly number[] = [-1, 1]): void {
  for (const a of axles) for (const s of [-1, 1]) g.roll(s * (w / 2 - 0.1), r, a * z, r, 0.26, 7, TYRE, 0, true);
}

/** A leader up to the top, and branches to the given tips, which fork into three twigs. */
function boughs(g: Geo, y0: number, top: number, r: number, tips: readonly (readonly [number, number, number])[]): void {
  const bark = 0x74573f;
  g.limb(0, y0 - 0.1, 0, 0.08, top, 0.05, r, bark, r * 0.3);
  for (const [x, y, z] of tips) {
    const out = Math.hypot(x, z);
    const from = Math.max(y0 - 0.15, y - out * 0.95);
    const [mx, my, mz] = [x * 0.55, from + (y - from) * 0.55, z * 0.55];
    g.limb(0, from, 0, mx, my, mz, r * 0.62, bark, r * 0.42);
    for (const s of [-0.42, 0, 0.45]) g.limb(mx, my, mz, x * (1 - Math.abs(s) * 0.4) - z * s, y + out * Math.abs(s) * 0.55, z * (1 - Math.abs(s) * 0.4) + x * s, r * 0.36, bark);
  }
  g.coldSoFar();
}

/** People and what they drop are drawn as figures, see folk.ts. This only stands for their size. */
function stand(key: ArchKey): (g: Geo) => void {
  const { w, h, d } = ARCH[key];
  return (g) => void g.box(0, 0, 0, w, h, d, WHITE, T);
}

/** Somebody who sits in a boat: enough of a person to be recognised from above. */
function sailor(g: Geo, x: number, y: number, z: number, coat: number, hat = 0): Geo {
  g.box(x, y, z, 0.46, 0.62, 0.32, coat, 0, 0, 0.8).box(x, y + 0.62, z, 0.3, 0.32, 0.3, WHITE, SKIN);
  return hat ? g.box(x, y + 0.9, z, 0.52, 0.1, 0.52, hat) : g.box(x, y + 0.84, z - 0.05, 0.345, 0.14, 0.345, 0x4a3428);
}

/**
 * Both wings, folded along the body: `h` high and `len` long, `x` from the middle, with their
 * shoulders at the height `y`. How they open is in SHAPE_BODY, see season.ts.
 */
function wings(g: Geo, x: number, y: number, h: number, len: number, hex: number, tip: number, tint = 0): void {
  const was = g.moving;
  g.moving = () => MOVES.wing;
  g.hinge = Math.round(y * 100);
  const z = y * 0.45;
  for (const s of [-1, 1]) {
    const [a, b] = [[s * x, y + h * 0.5, z], [s * x, y - h * 0.5, z]] as const;
    const [c, d] = [[s * x * 0.95, y + h * 0.5, z - len * 0.5], [s * x * 0.95, y - h * 0.35, z - len * 0.45]] as const;
    g.sheet(a, b, d, hex, tint).sheet(a, d, c, hex, tint).sheet(c, d, [s * x * 0.55, y + h * 0.1, z - len], tip, tint);
  }
  g.hinge = 0;
  g.moving = was;
}

function parapet(g: Geo, y: number, w: number, d: number, hex: number, tint: number): void {
  const t = 0.4;
  g.box(0, y, d / 2 - t / 2, w, 0.7, t, hex, tint).box(0, y, -d / 2 + t / 2, w, 0.7, t, hex, tint);
  g.box(w / 2 - t / 2, y, 0, t, 0.7, d - t * 2, hex, tint).box(-w / 2 + t / 2, y, 0, t, 0.7, d - t * 2, hex, tint);
}

const MODELS: Record<ArchKey, (g: Geo) => void> = {
  ...CENTRALE,
  ...MESSINA,
  ...MESSINACHURCHES,
  ...OLDGARDEN,
  ...FALCATA,
  ...MESSINAFIERA,
  ...TERRACES,
  ...BUS_STOPS,
  ...MESSINA_TRANSIT,
  ...MESSINASCHOOL,
  ...MESSINASQUARE,
  ...OLDTREES,
  ...PARK,
  ...BANKS,
  ...PLANTING,
  ...MESSINASTATION,
  ...MESSINAUNITA,
  ...MESSINACARMINE,
  ...MESSINACRISTO,
  ...MESSINASALVATORE,
  ...MESSINACATERINA,
  ...MESSINAANTONIO,
  ...GENT,
  ...PORT,
  ...SHORE,
  ...SHIPS,
  ...TERMINAL,
  ...RAIL,
  ...CARS,
  ...LORRIES,
  ...CYCLES,
  ...TRAMS,
  ...FOOD,
  ...FIGURES,
  ...RETAIL,
  ...CAMPING,
  ...VILLAGES,
  ...CIVIC,
  ...DAM,
  ...FUNFAIR,
  ...LAUNCH,
  ...MALL,
  ...OFFICES,
  ...FALLEN,
  ...VISITORS,
  ...FEAST_THINGS,
  ...STADIUM,
  ...ZOO,
  ...ODDITIES,
  can: (g) => void g.cyl(0, 0, 0, 0.14, 0.14, 0.4, 6, WHITE, T),
  // Farmland
  scarecrow: (g) => {
    g.box(0, 0, 0, 0.1, 2.0, 0.1, WOOD).box(0, 1.35, 0, 1.6, 0.1, 0.1, WOOD).box(0, 0.85, 0, 0.5, 0.65, 0.26, WHITE, T, 0, 0.85).box(0.5, 1.28, 0, 0.5, 0.2, 0.18, WHITE, T).box(-0.5, 1.28, 0, 0.5, 0.2, 0.18, WHITE, T);
    g.ball(0, 1.72, 0, 0.2, 0.22, 0.2, 0xe8cf8c).cyl(0, 1.84, 0, 0.34, 0.3, 0.04, 7, 0x8a6244).cyl(0, 1.88, 0, 0.2, 0.05, 0.3, 6, 0x8a6244);
  },
  haystack: (g) => void g.cyl(0, 0, 0, 1.6, 1.85, 1.5, 9, WHITE, T, 0, false).cyl(0, 1.5, 0, 1.85, 0.25, 1.45, 9, WHITE, T, 0).box(0, 2.9, 0, 0.1, 0.45, 0.1, WOOD),
  trough: (g) => void g.box(0, 0.1, 0, 2.4, 0.5, 0.9, WHITE, T, 0, 1.04).box(0, 0.6, 0, 2.2, 0.02, 0.7, 0x4fa3b8).box(-0.8, 0, 0, 0.2, 0.12, 0.8, DARK).box(0.8, 0, 0, 0.2, 0.12, 0.8, DARK),
  sprinkler: (g) => {
    g.cyl(0, 0, 0, 0.4, 0.3, 0.14, 6, STEEL).cyl(0, 0.1, 0, 0.06, 0.05, 0.9, 5, STEEL, 0, 0, false).box(0, 0.98, 0, 1.0, 0.07, 0.07, 0x2f7fa8);
    for (const s of [-1, 1]) g.box(s * 0.62, 1.05, 0, 0.5, 0.05, 0.22, 0xd9f2f5).box(s * 0.5, 1.2, 0, 0.3, 0.05, 0.12, 0xd9f2f5);
  },
  churn: (g) => void g.cyl(0, 0, 0, 0.21, 0.21, 0.46, 7, WHITE, T, 0, false).cyl(0, 0.46, 0, 0.21, 0.12, 0.12, 7, WHITE, T, 0, false).cyl(0, 0.58, 0, 0.15, 0.15, 0.1, 7, STEEL),
  beehive: (g) => {
    for (const x of [-0.28, 0.28]) g.box(x, 0, 0, 0.1, 0.3, 0.6, WOOD);
    g.box(0, 0.28, 0, 0.74, 0.34, 0.7, WHITE, T).box(0, 0.62, 0, 0.74, 0.34, 0.7, WHITE, T).box(0, 0.96, 0, 0.8, 0.12, 0.78, 0x9aa3ad).box(0, 0.32, 0.36, 0.4, 0.07, 0.04, DARK);
  },
  tent: (g) => {
    g.roof(0, 0, 0, 3.0, 1.55, 2.6, WHITE, T, WHITE, T).box(0, 1.5, 0, 3.0, 0.08, 0.08, WOOD);
    // The lantern inside shows through the cloth at night.
    g.tri3([1.525, 0.03, 0.62], [1.525, 0.03, -0.62], [1.525, 1.02, 0], LIGHT, GLOW.lamp).tri3([-1.525, 0.03, -0.62], [-1.525, 0.03, 0.62], [-1.525, 1.02, 0], LIGHT, GLOW.lamp);
  },
  campfire: (g) => {
    for (let k = 0; k < 7; k++) g.box(Math.cos(k * 0.898) * 0.48, 0, Math.sin(k * 0.898) * 0.48, 0.22, 0.16, 0.22, 0x9a948a);
    g.roll(0, 0.14, 0, 0.09, 0.8, 5, 0x6b4a34, 0, true).roll(0, 0.18, 0, 0.09, 0.8, 5, 0x6b4a34);
    g.cyl(0, 0.18, 0, 0.26, 0, 0.62, 5, 0xf08a2c, 0, GLOW.always, false).cyl(0.06, 0.18, 0.08, 0.15, 0, 0.4, 5, 0xffd23f, 0, GLOW.always, false);
  },
  backpack: (g) => void g.box(0, 0, 0, 0.42, 0.6, 0.28, WHITE, T, 0, 0.85).box(0, 0.1, 0.17, 0.3, 0.26, 0.1, 0xf4efe2).roll(0, 0.66, 0, 0.09, 0.48, 6, 0x3b4252, 0, true),
  washline: (g) => {
    for (const x of [-2, 2]) g.box(x, 0, 0, 0.08, 1.9, 0.08, WOOD);
    g.box(0, 1.8, 0, 4, 0.02, 0.02, STEEL).box(-1.3, 0.95, 0, 0.7, 0.85, 0.04, WHITE, T).box(-0.4, 1.15, 0, 0.6, 0.65, 0.04, 0xf4efe2).box(0.45, 1.0, 0, 0.5, 0.8, 0.04, 0xe4574c).box(1.3, 1.25, 0, 0.8, 0.55, 0.04, 0x6fb0ad);
  },
  wheat: (g) => {
    for (const z of [-1.15, 0, 1.15]) g.box(0, 0, z, 3.7, 0.78, 0.8, 0xc9a24a, 0, 0, 0.98, 0.7).box(0, 0.72, z, 3.8, 0.34, 0.86, WHITE, T, 0, 0.97, 0.4);
  },
  corn: (g) => {
    for (const z of [-0.95, 0.95]) for (const x of [-1.35, -0.45, 0.45, 1.35]) g.cyl(x, 0, z, 0.3, 0.14, 1.5, 4, WHITE, T, 0, false).cyl(x, 1.3, z, 0.34, 0, 0.95, 4, 0xe9c65a, 0, 0, false);
  },
  cabbage: (g) => {
    for (const x of [-0.68, 0, 0.68]) g.ball(x, 0.18, 0, 0.3, 0.24, 0.3, WHITE, T);
  },
  pumpkin: (g) => void g.ball(0, 0.27, 0, 0.4, 0.3, 0.4, WHITE, T).box(0, 0.52, 0, 0.09, 0.14, 0.09, 0x5f7a3a),
  sunflower: (g) => {
    for (const [x, z, y] of [[-1.05, 0.2, 1.5], [-0.35, -0.25, 1.62], [0.4, 0.25, 1.45], [1.1, -0.15, 1.6]] as const) {
      g.box(x, 0, z, 0.08, y, 0.08, 0x5f8f45).box(x, 0.5, z, 0.5, 0.06, 0.24, 0x6f9f4a).cyl(x, y, z, 0.32, 0.32, 0.08, 7, WHITE, T).cyl(x, y + 0.08, z, 0.15, 0.13, 0.05, 6, 0x5d3f2c);
    }
  },
  vine: (g) => {
    for (const x of [-1.8, 0, 1.8]) g.box(x, 0, 0, 0.1, 1.7, 0.1, WOOD);
    g.limb(-1.8, 1, 0, 1.8, 1.05, 0, 0.05, 0x74573f, 0.05).box(0, 0.65, 0, 3.9, 0.85, 0.5, WHITE, VINE, 0, 0.98, 0.7);
    for (const x of [-1.2, -0.4, 0.5, 1.3]) g.cyl(x, 0.42, 0.28, 0, 0.12, 0.36, 4, 0x6a4c93, FRUIT, 0, true);
  },
  appletree: (g) => {
    boughs(g, 1.2, 3.1, 0.14, [[1, 2.3, 0.3], [-1, 2.4, 0.3], [0.2, 2.5, -1], [-0.1, 2.3, 1], [0.5, 3.2, 0.3], [-0.5, 3.2, -0.3]]);
    g.cyl(0, 0, 0, 0.2, 0.15, 1.3, 5, 0x8a6244, 0, 0, false).leavesFromHere().ball(0, 2.35, 0, 1.5, 1.3, 1.5, WHITE, LEAF);
    for (const [x, y, z] of [[1.0, 2.7, 0.75], [-0.9, 2.9, 0.7], [0.3, 3.35, -0.75], [-0.5, 2.2, 1.3], [1.3, 2.1, -0.4], [0.2, 3.5, 0.5]] as const) g.box(x, y, z, 0.2, 0.2, 0.2, 0xd9382e, FRUIT);
  },
  bale: (g) => void g.roll(0, 0.68, 0, 0.68, 1.25, 10, WHITE, T, true).roll(0, 0.68, 0, 0.36, 1.3, 8, 0xc99f4a, 0, true),
  cow: (g) => {
    for (const x of [-0.26, 0.26]) for (const z of [-0.72, 0.6]) g.box(x, 0, z, 0.17, 0.66, 0.17, 0xe9ddc8);
    g.box(0, 0.6, -0.08, 0.82, 0.76, 1.75, WHITE, T, 0, 0.92).box(0.18, 1.0, -0.4, 0.5, 0.38, 0.55, 0x4a3a32).box(-0.24, 0.8, 0.35, 0.38, 0.5, 0.42, 0x4a3a32);
    g.box(0, 1.05, 0.98, 0.42, 0.46, 0.52, WHITE, T, 0, 0.9).box(0, 1.05, 1.24, 0.34, 0.24, 0.1, 0xf0b1a6).box(0, 1.46, 0.86, 0.62, 0.07, 0.09, 0xf4efe2).box(0, 0.52, -0.5, 0.3, 0.16, 0.34, 0xf0b1a6).box(0, 0.75, -1.0, 0.06, 0.6, 0.06, 0x4a3a32);
  },
  sheep: (g) => {
    for (const x of [-0.18, 0.18]) for (const z of [-0.36, 0.34]) g.box(x, 0, z, 0.11, 0.42, 0.11, 0x4a4038);
    g.ball(0, 0.65, -0.05, 0.4, 0.36, 0.62, WHITE, T).ball(0, 0.86, 0.36, 0.2, 0.18, 0.2, WHITE, T).box(0, 0.62, 0.52, 0.2, 0.28, 0.24, 0x4a4038).box(0, 0.8, 0.5, 0.42, 0.07, 0.1, 0x4a4038);
  },
  pig: (g) => {
    for (const x of [-0.18, 0.18]) for (const z of [-0.36, 0.34]) g.box(x, 0, z, 0.13, 0.28, 0.13, WHITE, T);
    g.ball(0, 0.52, -0.04, 0.34, 0.34, 0.62, WHITE, T).box(0, 0.4, 0.5, 0.32, 0.34, 0.26, WHITE, T).box(0, 0.44, 0.67, 0.18, 0.15, 0.09, 0xd9857a).box(-0.13, 0.72, 0.46, 0.11, 0.14, 0.05, 0xd9857a).box(0.13, 0.72, 0.46, 0.11, 0.14, 0.05, 0xd9857a);
  },
  hen: (g) => {
    g.moving = () => MOVES.bird;
    wings(g, 0.155, 0.3, 0.16, 0.3, WHITE, WHITE, T);
    g.box(0, 0, 0, 0.1, 0.16, 0.06, 0xe9a53a).ball(0, 0.28, -0.03, 0.15, 0.15, 0.2, WHITE, T).box(0, 0.36, 0.13, 0.11, 0.16, 0.11, WHITE, T).box(0, 0.42, 0.21, 0.05, 0.05, 0.07, 0xe9a53a).box(0, 0.51, 0.13, 0.03, 0.07, 0.11, 0xd9382e).box(0, 0.34, -0.21, 0.05, 0.16, 0.08, WHITE, T);
  },
  horse: (g) => {
    for (const x of [-0.22, 0.22]) for (const z of [-0.68, 0.55]) g.box(x, 0, z, 0.15, 0.95, 0.15, WHITE, T).box(x, 0, z, 0.195, 0.14, 0.2, DARK);
    g.box(0, 0.88, -0.06, 0.62, 0.64, 1.6, WHITE, T, 0, 0.9).box(0, 1.2, 0.78, 0.3, 0.72, 0.4, WHITE, T, 0, 0.85).box(0, 1.68, 0.98, 0.26, 0.3, 0.6, WHITE, T, 0, 0.9);
    g.box(0, 1.35, 0.55, 0.09, 0.62, 0.22, 0x3a2a22).box(0, 1.94, 0.76, 0.2, 0.15, 0.07, WHITE, T).box(0, 0.65, -0.95, 0.12, 0.75, 0.13, 0x3a2a22);
  },
  tractor: (g) => {
    for (const s of [-1, 1]) g.roll(s * 0.83, 0.8, -0.95, 0.8, 0.42, 10, TYRE, 0, true).roll(s * 0.83, 0.8, -0.95, 0.4, 0.47, 8, 0xf0c04a, 0, true).roll(s * 0.72, 0.46, 1.3, 0.46, 0.3, 9, TYRE, 0, true);
    g.box(0, 0.7, 0.85, 0.85, 0.75, 2.0, WHITE, T, 0, 0.92).box(0, 0.6, -0.8, 1.0, 0.55, 1.5, DARK).box(0, 1.15, -0.75, 1.2, 1.15, 1.25, GLASS, 0, 0, 0.92).box(0, 2.3, -0.75, 1.35, 0.12, 1.45, WHITE, T);
    g.box(0, 1.2, -0.75, 0.45, 0.75, 0.3, 0x3d5a80).cyl(0.3, 1.45, 1.2, 0.06, 0.06, 0.9, 5, DARK).box(0, 0.95, 1.87, 0.6, 0.2, 0.05, LIGHT, 0, GLOW.lamp);
  },
  harvester: (g) => {
    for (const s of [-1, 1]) g.roll(s * 1.35, 0.85, 0.9, 0.85, 0.6, 10, TYRE, 0, true).roll(s * 1.15, 0.5, -2.0, 0.5, 0.4, 8, TYRE, 0, true);
    g.box(0, 0.9, -0.7, 2.4, 1.7, 4.4, WHITE, T, 0, 0.95).box(0, 2.6, -1.2, 2.0, 0.6, 2.6, 0xe0b23f, 0, 0, 1.12).box(0, 1.6, 1.75, 1.7, 1.5, 1.1, GLASS, 0, 0, 0.95).box(0, 3.1, 1.75, 1.9, 0.12, 1.3, WHITE, T).box(0, 1.7, 1.7, 0.45, 0.8, 0.3, 0x3d5a80);
    g.box(0, 0.5, 2.35, 1.2, 0.5, 0.9, DARK).box(0, 0.15, 2.85, 5.1, 0.55, 0.5, 0xd0a03a).roll(0, 0.75, 3.0, 0.42, 4.9, 6, 0xc8443c, 0, true);
    g.box(1.5, 2.6, -1.0, 0.8, 0.22, 0.3, STEEL).box(0, 1.2, -2.93, 0.9, 0.2, 0.05, 0xd9483b);
    for (const s of [-1, 1]) g.box(s * 1, 1.3, 1.52, 0.3, 0.2, 0.1, LIGHT, 0, GLOW.lamp);
  },
  trailer: (g) => {
    wheels(g, 2.2, 1.0, 0.42, [-0.95, -0.05]);
    g.box(0, 0.6, -0.3, 2.2, 0.1, 4.1, DARK).box(-1.05, 0.7, -0.3, 0.1, 0.8, 4.1, WHITE, T).box(1.05, 0.7, -0.3, 0.1, 0.8, 4.1, WHITE, T).box(0, 0.7, 1.7, 2.2, 0.8, 0.1, WHITE, T).box(0, 0.7, -2.3, 2.2, 0.8, 0.1, WHITE, T).box(0, 0.75, -0.3, 1.9, 0.95, 3.8, 0xe3c169, 0, 0, 0.7).box(0, 0.6, 2.05, 0.12, 0.1, 0.7, DARK);
  },
  coop: (g) => {
    for (const x of [-0.9, 0.9]) for (const z of [-0.65, 0.65]) g.box(x, 0, z, 0.14, 0.5, 0.14, WOOD);
    g.box(0, 0.45, 0, 2.2, 0.95, 1.6, WHITE, T).roof(0, 1.4, 0, 2.4, 0.6, 2.0, 0x6b5a4c, 0, WHITE, T).box(0.5, 0.5, 0.82, 0.4, 0.55, 0.04, DARK).box(-0.4, 0.85, 0.82, 0.6, 0.3, 0.04, LIGHT, 0, GLOW.lamp);
  },
  barn: (g) => {
    // Two pitches on each side, as barns have.
    g.box(0, 0, 0, 11.6, 4.2, 9.2, WHITE, T).box(0, 4.2, 0, 11.6, 2.4, 9.2, WHITE, T, 0, 1, 0.62).roof(0, 6.6, 0, 11.6, 1.7, 5.8, 0x6b6f78, 0, WHITE, T);
    for (const s of [-1, 1]) g.roofside(s, 12, 4.05, 4.9, 6.65, 2.95, 0x757a84);
    g.box(0, 0, 4.62, 4.2, 3.6, 0.08, 0xf4efe2).box(0, 0.15, 4.67, 3.8, 3.3, 0.06, WHITE, T).box(0, 1.7, 4.71, 4.0, 0.22, 0.05, 0xf4efe2).box(0, 0.1, 4.71, 0.2, 3.4, 0.05, 0xf4efe2);
    for (const x of [-4.2, 4.2]) g.box(x, 1.5, 4.62, 1.2, 1.1, 0.07, LIGHT, 0, GLOW.lamp);
  },
  greenhouse: (g) => {
    g.box(0, 0, 0, 6.8, 0.4, 8.8, STONE).box(0, 0.4, 0, 6.6, 1.7, 8.6, 0xbfe3e0, 0, GLOW.lamp).roofz(0, 2.1, 0, 6.9, 1.25, 8.9, 0xd9f2f0);
    for (let z = -4.3; z <= 4.31; z += 2.15) for (const x of [-3.32, 3.32]) g.box(x, 0.4, z, 0.1, 1.72, 0.12, WHITE);
    g.box(0, 0.1, 4.4, 1.4, 1.9, 0.06, WHITE).box(0, 3.3, 0, 0.14, 0.1, 9, WHITE);
  },
  windmill: (g) => {
    g.cyl(0, 0, 0, 2.7, 1.75, 8.2, 8, WHITE, T, 0, false).cyl(0, 8.2, 0, 2.0, 0, 2.0, 8, 0x8a4f35).box(0, 0, 2.55, 1.1, 2.1, 0.5, 0x6b4a34).box(0, 4.5, 2.05, 0.8, 1.0, 0.4, LIGHT, 0, GLOW.lamp);
    g.roll(0, 8.6, 2.0, 0.28, 1.0, 6, DARK);
    for (let k = 0; k < 4; k++) g.sail(0, 8.6, 2.45, 5.0, 0.95, k * 1.5708 + 0.5);
  },
  boxes: (g) => void g.box(0, 0, 0, 0.6, 0.48, 0.5, 0xc99a63).box(0, 0.48, 0, 0.12, 0.022, 0.5, 0xe9d3a4),
  bag: (g) => void g.ball(0, 0.26, 0, 0.32, 0.28, 0.3, 0x3f4a5c).cyl(0, 0.48, 0, 0.05, 0.12, 0.13, 5, 0x3f4a5c),
  cone: (g) => void g.box(0, 0, 0, 0.5, 0.07, 0.5, 0xe8643c).cyl(0, 0.07, 0, 0.18, 0.11, 0.3, 7, 0xf27a3f).cyl(0, 0.37, 0, 0.11, 0.08, 0.14, 7, 0xffffff).cyl(0, 0.51, 0, 0.08, 0.03, 0.22, 7, 0xf27a3f),
  hydrant: (g) => void g.cyl(0, 0, 0, 0.24, 0.24, 0.12, 7, WHITE, T).cyl(0, 0.12, 0, 0.17, 0.17, 0.55, 7, WHITE, T).ball(0, 0.7, 0, 0.2, 0.2, 0.2, WHITE, T).roll(0, 0.48, 0, 0.09, 0.56, 6, 0xf0e6cf, 0, true),
  bin: (g) => void g.cyl(0, 0, 0, 0.26, 0.32, 0.85, 8, WHITE, T).cyl(0, 0.85, 0, 0.36, 0.3, 0.16, 8, STEEL),
  postbox: (g) => void g.box(0, 0, 0, 0.3, 0.6, 0.3, DARK).box(0, 0.6, 0, 0.7, 0.6, 0.6, WHITE, T).roll(0, 1.2, 0, 0.3, 0.7, 8, WHITE, T, true).box(0, 1.0, 0.31, 0.45, 0.07, 0.02, DARK),
  bench: (g) => {
    g.box(-0.75, 0, 0, 0.12, 0.42, 0.6, DARK).box(0.75, 0, 0, 0.12, 0.42, 0.6, DARK);
    g.box(0, 0.42, 0.12, 1.9, 0.08, 0.5, WOOD).box(0, 0.55, -0.24, 1.9, 0.34, 0.08, WOOD);
  },
  lamp: (g) => {
    g.cyl(0, 0, 0, 0.17, 0.12, 0.5, 6, DARK).cyl(0, 0.5, 0, 0.08, 0.06, 4.4, 5, DARK, 0, 0, false);
    g.box(0, 4.85, 0.6, 0.1, 0.1, 1.3, DARK).box(0, 4.7, 1.15, 0.34, 0.16, 0.6, DARK).box(0, 4.62, 1.15, 0.28, 0.08, 0.5, LIGHT, 0, GLOW.lamp);
  },
  signal: (g) => {
    g.cyl(0, 0, 0, 0.09, 0.08, 3.0, 5, DARK, 0, 0, false).box(0, 2.95, 0, 0.42, 1.25, 0.34, 0x2c3140);
    // The yellow plate faces the drivers; from behind a signal is plain dark metal.
    g.box(0, 2.9, -0.15, 0.6, 1.36, 0.04, 0xf0c04a).box(0, 2.88, -0.2, 0.65, 1.4, 0.07, 0x3a4152);
  },
  sign: (g) => void g.cyl(0, 0, 0, 0.05, 0.05, 2.0, 5, STEEL, 0, 0, false).box(0, 1.7, 0.04, 0.6, 0.6, 0.06, WHITE, T).box(0, 1.94, 0.085, 0.36, 0.12, 0.02, WHITE),
  // Blue, with a bicycle in front and a small red car behind it.
  cyclesign: (g) => {
    g.cyl(0, 0, 0, 0.05, 0.05, 2.7, 5, STEEL, 0, 0, false).box(0, 1.62, 0.05, 0.86, 1.02, 0.06, WHITE).box(0, 1.66, 0.09, 0.78, 0.94, 0.03, 0x2f6db0);
    for (const x of [-0.18, 0.18]) g.roll(x, 1.86, 0.115, 0.13, 0.02, 10, WHITE).roll(x, 1.86, 0.12, 0.08, 0.025, 10, 0x2f6db0);
    g.limb(-0.18, 1.86, 0.125, 0.12, 2.06, 0.125, 0.02, WHITE, 0.02).limb(0.12, 2.06, 0.125, 0.18, 1.86, 0.125, 0.02, WHITE, 0.02).limb(-0.08, 2.08, 0.125, 0, 1.86, 0.125, 0.02, WHITE, 0.02);
    g.box(0, 2.3, 0.11, 0.42, 0.1, 0.03, 0xd9483b).box(0, 2.4, 0.11, 0.24, 0.09, 0.03, 0xd9483b);
  },
  bike: (g) => {
    // Along x, like its footprint: a row of them stands side by side.
    g.roll(0.52, 0.34, 0, 0.33, 0.06, 9, TYRE).roll(-0.52, 0.34, 0, 0.33, 0.06, 9, TYRE);
    g.box(0, 0.5, 0, 0.9, 0.34, 0.1, WHITE, T, 0, 0.75).box(-0.3, 0.84, 0, 0.28, 0.1, 0.16, DARK).box(0.42, 0.88, 0, 0.08, 0.06, 0.55, DARK);
  },
  planter: (g) => void g.box(0, 0, 0, 1.6, 0.5, 0.8, STONE, 0, 0, 1.06).ball(-0.4, 0.68, 0, 0.42, 0.36, 0.38, WHITE, SHRUB).ball(0.35, 0.72, 0.02, 0.46, 0.4, 0.38, WHITE, SHRUB),
  table: (g) => {
    g.cyl(0, 0, 0, 0.05, 0.05, 2.3, 5, WOOD, 0, 0, false).cyl(0, 0.7, 0, 0.5, 0.5, 0.07, 8, 0xf3ead8);
    g.cyl(0, 1.95, 0, 0.98, 0.06, 0.5, 8, WHITE, T).box(0.7, 0, 0, 0.36, 0.44, 0.36, WOOD).box(-0.7, 0, 0.1, 0.36, 0.44, 0.36, WOOD);
  },
  stall: (g) => {
    g.box(0, 0, 0, 2.8, 0.95, 1.5, WOOD).box(0, 0.95, 0, 2.6, 0.22, 1.3, 0xe9713f).box(-0.6, 0.95, 0.13, 0.9, 0.32, 1.1, 0x7fb352);
    for (const x of [-1.35, 1.35]) for (const z of [-0.95, 0.95]) g.box(x, 0, z, 0.09, 2.2, 0.09, WOOD);
    g.roof(0, 2.15, 0, 3.1, 0.6, 2.4, WHITE, T).box(0, 1.95, 1.12, 3.1, 0.24, 0.06, WHITE, 0);
  },
  kiosk: (g) => {
    g.box(0, 0, 0, 2.3, 2.4, 1.9, WHITE, T).box(0, 1.0, 0.96, 1.8, 0.95, 0.05, LIGHT, 0, GLOW.lamp).box(0, 0.85, 1.12, 2.1, 0.1, 0.4, WOOD);
    g.box(0, 2.4, 0, 2.7, 0.18, 2.3, WHITE, T);
    // Newspapers and magazines in a rack below the counter.
    for (let k = 0; k < 5; k++) g.box(-0.84 + k * 0.42, 0.2, 1.0, 0.34, 0.55, 0.08, [0xf4efe2, 0xe4574c, 0xf4efe2, 0x3d7fc0, 0xf4efe2][k]!);
    // And one front page lying over the whole roof, to be read from above: masthead, picture, columns.
    g.box(0, 2.58, 0, 2.3, 0.08, 1.9, 0xf4efe2).box(0, 2.66, -0.62, 2.0, 0.05, 0.36, 0xe4574c).box(-0.55, 2.66, 0.25, 0.9, 0.05, 1.0, 0x8d95a3);
    for (let k = 0; k < 5; k++) g.box(0.5, 2.66, -0.19 + k * 0.22, 0.95, 0.05, 0.1, 0x2f3c4f);
  },
  busstop: (g) => {
    for (const x of [-1.9, 1.9]) g.box(x, 0, -0.5, 0.1, 2.4, 0.1, DARK).box(x, 0, 0.5, 0.1, 2.4, 0.1, DARK);
    g.box(0, 2.4, 0, 4.2, 0.14, 1.5, WHITE, T).box(0, 0.3, -0.55, 3.8, 1.8, 0.05, 0xa9cfd6).box(0, 0.4, -0.2, 2.6, 0.08, 0.4, WOOD).box(1.7, 0.4, 0, 0.12, 1.7, 0.9, LIGHT, 0, GLOW.lamp);
  },
  // A round plate in the colour of the line, and the timetable below.
  stopsign: (g) => void g.cyl(0, 0, 0, 0.06, 0.05, 2.9, 5, DARK, 0, 0, false).box(0, 2.15, 0, 0.68, 0.68, 0.07, WHITE, T).box(0, 2.36, 0, 0.46, 0.24, 0.115, LIGHT).box(0, 1.05, 0.05, 0.4, 0.6, 0.05, LIGHT),
  // Brown with a pale edge, and an arrow on both sides that points along x.
  sightsign: (g) => {
    for (const s of [-1, 1]) g.cyl(s * 0.62, 0, 0, 0.05, 0.05, 1.7, 5, STEEL, 0, 0, false);
    g.box(0, 1.55, 0, 2, 0.86, 0.1, LIGHT).box(0, 1.62, 0, 1.86, 0.72, 0.16, 0x7a4a2b);
    for (const z of [-0.09, 0.09]) for (const [x0, y0, x1, y1] of [[-0.65, 1.98, 0.6, 1.98], [0.28, 2.22, 0.65, 1.98], [0.28, 1.74, 0.65, 1.98]] as const) g.limb(x0, y0, z, x1, y1, z, 0.05, LIGHT, 0.05);
  },
  barrel: (g) => void g.cyl(0, 0, 0, 0.32, 0.36, 0.5, 8, WHITE, T, 0, false).cyl(0, 0.5, 0, 0.36, 0.32, 0.5, 8, WHITE, T),
  pallet: (g) => void g.box(0, 0, 0, 1.3, 0.14, 1.2, WOOD).box(-0.02, 0.14, 0, 1.1, 0.48, 1.0, 0xd8b27a).box(0.05, 0.62, 0.03, 1.0, 0.44, 0.9, 0xc99a63),
  crate: (g) => void g.box(0, 0, 0, 1.15, 1.15, 1.15, WOOD).box(0, 0.45, 0, 1.2, 0.2, 1.2, 0x97683f),
  fence: (g) => {
    for (let x = -1.8; x <= 1.81; x += 0.6) g.box(x, 0, 0, 0.14, 0.95, 0.08, 0xf3ead8);
    g.box(0, 0.32, -0.05, 4, 0.1, 0.05, 0xf3ead8).box(0, 0.7, -0.05, 4, 0.1, 0.05, 0xf3ead8);
  },
  railing: (g) => {
    for (const x of [-1.72, -0.6, 0.6, 1.72]) g.box(x, 0, 0, 0.1, 1, 0.1, WHITE, T);
    g.box(0, 0.98, 0, 3.6, 0.09, 0.14, WHITE, T).box(0, 0.62, 0, 3.6, 0.05, 0.05, WHITE, T).box(0, 0.28, 0, 3.6, 0.05, 0.05, WHITE, T);
  },
  trampoline: (g) => {
    g.cyl(0, 0.62, 0, 1.4, 1.4, 0.1, 12, WHITE, T, 0, false).cyl(0, 0.66, 0, 1.18, 1.18, 0.02, 12, DARK);
    for (let k = 0; k < 4; k++) g.box(Math.cos(k * 1.571 + 0.78) * 1.15, 0, Math.sin(k * 1.571 + 0.78) * 1.15, 0.09, 0.64, 0.09, STEEL);
  },
  swing: (g) => {
    for (const x of [-1.6, 1.6]) g.box(x, 0, -0.5, 0.11, 2.3, 0.11, WHITE, T).box(x, 0, 0.5, 0.11, 2.3, 0.11, WHITE, T);
    g.box(0, 2.25, 0, 3.4, 0.13, 0.16, WHITE, T).box(0, 2.25, 0, 0.1, 0.1, 1.2, STEEL);
    for (const x of [-0.75, 0.75]) g.box(x, 0.55, 0, 0.5, 0.06, 0.26, DARK).box(x - 0.2, 0.6, 0, 0.03, 1.66, 0.03, STEEL).box(x + 0.2, 0.6, 0, 0.03, 1.66, 0.03, STEEL);
  },
  statue: (g) => {
    g.box(0, 0, 0, 2.2, 0.4, 2.2, STONE).box(0, 0.4, 0, 1.5, 1.7, 1.5, STONE, 0, 0, 0.88);
    const b = 0x5fa08c;
    g.box(-0.2, 2.1, 0, 0.3, 1.1, 0.34, b).box(0.2, 2.1, 0.12, 0.3, 1.1, 0.34, b).box(0, 3.15, 0, 0.8, 1.05, 0.46, b, 0, 0, 0.82).ball(0, 4.5, 0, 0.3, 0.34, 0.3, b);
    g.box(0.55, 3.7, 0.4, 0.2, 0.22, 1.0, b).box(-0.5, 3.0, 0, 0.2, 1.0, 0.24, b).cyl(0, 4.74, 0, 0.4, 0.4, 0.06, 8, b).cyl(0, 4.78, 0, 0.22, 0.2, 0.36, 8, b);
  },
  fountain: (g) => {
    g.cyl(0, 0, 0, 3.0, 3.0, 0.62, 14, STONE, 0, 0, false).cyl(0, 0.44, 0, 2.7, 2.7, 0.02, 14, 0x4fb8c6).cyl(0, 0, 0, 0.5, 0.4, 1.5, 8, STONE);
    g.cyl(0, 1.35, 0, 0.4, 1.35, 0.34, 10, STONE).cyl(0, 1.7, 0, 1.15, 1.15, 0.02, 10, 0x7fd3dc).cyl(0, 1.7, 0, 0.12, 0.3, 0.85, 6, 0xdff5f5);
  },
  billboard: (g) => {
    g.box(-2, 0, 0, 0.3, 3.0, 0.3, DARK).box(2, 0, 0, 0.3, 3.0, 0.3, DARK).box(0, 3.0, 0, 6.4, 3.6, 0.4, DARK).box(0, 3.2, 0.22, 6.0, 3.2, 0.04, WHITE, T);
    g.cyl(-1.4, 4.0, 0.25, 0, 0, 0, 3, WHITE).box(-1.5, 3.8, 0.26, 1.7, 1.8, 0.03, WHITE).box(1.3, 4.9, 0.26, 2.6, 0.5, 0.03, WHITE).box(1.0, 4.0, 0.26, 2.0, 0.4, 0.03, WHITE);
  },
  container: (g) => {
    g.box(0, 0.05, 0, 6.3, 2.5, 2.4, WHITE, T);
    for (let x = -2.7; x <= 2.71; x += 0.9) g.box(x, 0.2, 0, 0.3, 2.2, 2.52, 0xd6d6d6, T);
  },
  containers: (g) => {
    [[0, 0.05, -1.3], [0.1, 0.05, 1.33], [-0.15, 2.6, -1.25], [0.2, 2.6, 1.3]].forEach(([x, y, z], k) => {
      g.box(x!, y!, z!, 6.2, 2.5, 2.4, WHITE, BOXED + k);
      for (let u = -2.4; u <= 2.41; u += 1.6) g.box(x! + u, y! + 0.15, z!, 0.3, 2.2, 2.5, 0xd6d6d6, BOXED + k);
    });
  },
  buffers: (g) => void g.box(-0.9, 0, -0.4, 0.22, 1.5, 0.3, STEEL).box(0.9, 0, -0.4, 0.22, 1.5, 0.3, STEEL).box(0, 0.75, 0, 2.7, 0.6, 0.34, WHITE, T).box(0, 0.9, 0.18, 0.8, 0.3, 0.02, WHITE).box(-0.9, 0.85, 0.35, 0.36, 0.36, 0.4, DARK).box(0.9, 0.85, 0.35, 0.36, 0.36, 0.4, DARK).box(0, 1.35, -0.1, 0.3, 0.3, 0.16, 0xe4574c, 0, GLOW.lamp),
  gate: (g) => void g.box(0, 0, 0, 0.5, 1.2, 0.5, 0xf0ece0).box(0, 1.2, 0, 0.16, 1.3, 0.16, DARK).box(0, 2.0, 0, 0.62, 0.28, 0.2, 0xe4574c, 0, GLOW.lamp),

  person: stand('person'),
  jogger: stand('jogger'),
  gazer: stand('gazer'),
  worker: stand('worker'),
  reveller: stand('reveller'),
  farmer: stand('farmer'),
  phone: stand('phone'),
  cup: stand('cup'),
  paper: stand('paper'),
  tool: stand('tool'),
  shopping: stand('shopping'),
  parcel: stand('parcel'),
  placard: stand('placard'),
  drum: stand('drum'),
  suitcase: stand('suitcase'),
  pizzaslice: stand('pizzaslice'),
  pizzabox: stand('pizzabox'),
  hamburger: stand('hamburger'),
  hotdog: stand('hotdog'),
  chips: stand('chips'),
  kebab: stand('kebab'),
  sandwich: stand('sandwich'),
  ringdoughnut: stand('ringdoughnut'),
  croissant: stand('croissant'),
  apple: stand('apple'),
  noodles: stand('noodles'),
  popcorn: stand('popcorn'),
  drink: stand('drink'),

  bush: (g) => void g.ball(-0.18, 0.4, 0, 0.55, 0.5, 0.55, WHITE, SHRUB).ball(0.32, 0.36, 0.14, 0.42, 0.4, 0.42, 0xe4e4e4, SHRUB),
  flowers: (g) => {
    g.box(0, 0, 0, 1.6, 0.16, 1.0, 0x7a5a3e);
    for (let k = 0; k < 7; k++) g.ball(-0.6 + (k % 4) * 0.4 + (k > 3 ? 0.2 : 0), 0.28, k > 3 ? 0.22 : -0.22, 0.17, 0.17, 0.17, k % 3 === 1 ? 0x6da14f : WHITE, k % 3 === 1 ? 0 : PETAL);
  },
  // Inside every crown there are bare branches. They show when the leaves are down.
  tree: (g) => {
    boughs(g, 2.1, 4.75, 0.14, [[0.85, 3.25, 0.25], [-0.85, 3.4, 0.2], [0.15, 3.5, -0.85], [-0.1, 3.3, 0.85], [0.8, 4.5, -0.1], [-0.3, 4.6, 0.3], [0.45, 4.6, 0.6]]);
    g.cyl(0, 0, 0, 0.2, 0.14, 2.2, 5, 0x8a6244, 0, 0, false).leavesFromHere();
    g.ball(0, 3.1, 0, 1.25, 1.2, 1.25, WHITE, LEAF).ball(0.3, 4.2, 0.15, 0.95, 0.9, 0.95, 0xf2f2f2, LEAF);
  },
  pine: (g) => void g.cyl(0, 0, 0, 0.18, 0.14, 1.3, 5, 0x7a553b, 0, 0, false).cyl(0, 1.1, 0, 1.35, 0.5, 2.0, 7, 0xe0e0e0, NEEDLE).cyl(0, 2.7, 0, 1.1, 0.35, 1.9, 7, 0xefefef, NEEDLE).cyl(0, 4.3, 0, 0.8, 0, 2.6, 7, WHITE, NEEDLE),
  poplar: (g) => {
    boughs(g, 1.4, 7.3, 0.14, [[0.6, 3.3, 0.2], [-0.6, 3.7, 0.1], [0.1, 4.2, -0.6], [0.1, 3.6, 0.65], [0.5, 5.7, 0.1], [-0.4, 6, 0.2], [0.1, 6.4, -0.4]]);
    g.cyl(0, 0, 0, 0.18, 0.14, 1.4, 5, 0x8a6244, 0, 0, false).leavesFromHere();
    g.ball(0, 3.2, 0, 0.95, 2.2, 0.95, 0xe8e8e8, CANOPY).ball(0.05, 5.6, 0, 0.72, 2.3, 0.72, WHITE, CANOPY);
  },
  bloom: (g) => {
    g.cyl(0, 0, 0, 0.42, 0, 0.3, 4, 0x6da14f, 0, 0, false);
    for (const [x, y, z] of [[-0.24, 0.16, 0.1], [0.04, 0.2, -0.2], [0.24, 0.13, 0.16]] as const) g.cyl(x, y, z, 0, 0.13, 0.2, 4, WHITE, PETAL, 0, false).cyl(x, y + 0.2, z, 0.13, 0, 0.05, 4, WHITE, PETAL, 0, false);
  },
  bigtree: (g) => {
    boughs(g, 3.1, 7.9, 0.33, [[1.75, 4.9, 0.7], [-1.8, 5, 0.6], [0.6, 5.1, -1.8], [-0.5, 5, 1.8], [2, 6.7, 1], [0.9, 7.1, 1.1], [-2, 6.9, -0.9], [-0.9, 7.2, -1.3], [-1, 7.1, 0.3], [0.7, 8, 0.1]]);
    g.cyl(0, 0, 0, 0.5, 0.34, 3.2, 6, 0x7d583f, 0, 0, false).leavesFromHere();
    g.ball(0, 4.6, 0, 2.4, 1.9, 2.4, 0xe9e9e9, CANOPY).ball(1.0, 6.2, 0.5, 1.7, 1.5, 1.7, WHITE, CANOPY);
    g.ball(-1.0, 6.4, -0.5, 1.8, 1.6, 1.8, 0xf6f6f6, CANOPY).ball(0, 7.4, 0.2, 1.3, 1.2, 1.3, WHITE, CANOPY);
  },
  rock: (g) => void g.ball(0, 0.4, 0, 0.9, 0.7, 0.75, WHITE, T).ball(0.55, 0.25, 0.3, 0.45, 0.4, 0.4, 0xdddddd, T),
  hedge: (g) => void g.box(0, 0, 0, 4, 1.15, 0.8, WHITE, SHRUB, 0, 0.96),
  // A dense hedge in a low trough of grey stone. Its pieces join end to end.
  bedhedge: (g) => {
    for (const z of [-0.52, 0.52]) g.box(0, 0, z, 4, 0.42, 0.16, 0xa8a59e);
    g.box(0, 0, 0, 4, 0.34, 0.9, 0x6e5a48).box(0, 0.34, 0, 4, 0.66, 0.82, WHITE, SHRUB, 0, 0.96);
  },
  // High over the trams and the cars: a long bare trunk, and a broad crown that almost meets the one across the street.
  planetree: (g) => {
    boughs(g, 5.2, 12.2, 0.36, [[2.8, 8.4, 1.1], [-2.9, 8.6, 0.9], [0.9, 8.8, -2.8], [-0.8, 8.5, 2.9], [2.4, 10.8, -1.4], [-2.2, 11, -0.6], [0.2, 12.4, 0.3]]);
    g.cyl(0, 0, 0, 0.4, 0.26, 6, 6, 0x8d7c62, 0, 0, false).leavesFromHere();
    g.ball(2.2, 8.8, 0.8, 2.8, 2, 2.8, 0xe9e9e9, CANOPY).ball(-2.2, 9.1, -0.6, 2.8, 2.1, 2.8, WHITE, CANOPY);
    g.ball(0.3, 10.9, -0.2, 3, 2.3, 3, 0xf6f6f6, CANOPY);
  },
  // A small tree clipped round.
  balltree: (g) => void g.cyl(0, 0, 0, 0.14, 0.1, 2.4, 6, 0x7d6350, 0, 0, false).ball(0, 3.15, 0, 1.3, 1.2, 1.3, WHITE, LEAF),
  crag: (g) => {
    // Reaches below the ground, so that it grows out of a slope instead of lying on it.
    g.ball(-0.5, 1.2, 0, 2.3, 3.4, 2.1, WHITE, T).ball(1.4, 0.6, 0.6, 1.7, 2.3, 1.8, 0xe2e2e2, T).ball(-1.7, 0.3, 1.1, 1.4, 1.5, 1.4, 0xd2d2d2, T).ball(0.7, 0.4, -1.4, 1.5, 1.9, 1.2, 0xeeeeee, T);
  },
  log: (g) => void g.roll(0, 0.34, 0, 0.34, 3.4, 8, WHITE, T, true).roll(0, 0.34, 0, 0.24, 3.45, 7, 0xe8c79a, 0, true).roll(0.7, 0.62, 0, 0.09, 0.5, 5, 0xd8d8d8, T),

  picnic: (g) => {
    // A checked cloth, a basket, and something to eat.
    g.box(0, 0, 0, 2.3, 0.03, 1.9, WHITE, T);
    for (let k = 0; k < 6; k++) g.box(-0.96 + (k % 3) * 0.77 + (k > 2 ? 0.385 : 0), 0.03, k > 2? 0.48 : -0.48, 0.38, 0.022, 0.95, 0xfff8ea);
    g.box(-0.55, 0.03, -0.4, 0.62, 0.36, 0.42, WOOD, 0, 0, 1.1).box(-0.55, 0.39, -0.52, 0.66, 0.05, 0.24, 0xd9b27a).box(-0.55, 0.4, -0.4, 0.05, 0.22, 0.44, 0x97683f);
    g.cyl(0.35, 0.03, 0.2, 0.24, 0.26, 0.11, 8, WHITE).ball(0.35, 0.15, 0.2, 0.16, 0.12, 0.16, 0xd9483b).cyl(0.75, 0.03, -0.35, 0.09, 0.07, 0.37, 6, 0x3f7d6e).cyl(-0.2, 0.03, 0.55, 0.3, 0.3, 0.13, 9, 0xf4d9a0).cyl(-0.2, 0.16, 0.55, 0.22, 0.2, 0.06, 9, 0xe98a9b);
  },
  icecart: (g) => {
    g.box(0, 0.42, 0, 1.7, 0.85, 0.95, WHITE, T).box(0, 1.27, 0, 1.8, 0.08, 1.05, 0xfff8ea).box(0, 0.62, 0.49, 1.3, 0.34, 0.02, 0xfff8ea);
    for (const s of [-1, 1]) g.roll(s * 0.45, 0.36, 0.5, 0.36, 0.08, 9, DARK).roll(s * 0.45, 0.36, -0.5, 0.36, 0.08, 9, DARK).roll(s * 0.45, 0.36, 0.55, 0.12, 0.06, 6, 0xffe07a);
    g.cyl(-0.5, 1.35, -0.1, 0.05, 0.05, 1.1, 5, STEEL, 0, 0, false).cyl(-0.5, 2.15, -0.1, 1.05, 0.72, 0.18, 8, 0xfff8ea).cyl(-0.5, 2.33, -0.1, 0.72, 0.04, 0.3, 8, WHITE, T);
    // The product, much enlarged.
    g.cyl(0.62, 1.35, 0.05, 0.05, 0.24, 0.55, 7, 0xd9a35c).ball(0.62, 2.02, 0.05, 0.3, 0.26, 0.3, 0xfff0d8).ball(0.62, 2.3, 0.05, 0.21, 0.2, 0.21, 0xf08aa0);
  },
  leafpile: (g) => {
    g.ball(0, 0.22, 0, 1.15, 0.5, 1.0, 0xd9822b).ball(0.35, 0.42, 0.1, 0.75, 0.42, 0.68, 0xe8b23a).ball(-0.4, 0.38, -0.12, 0.62, 0.38, 0.6, 0xc9502b).ball(-0.05, 0.6, 0.02, 0.5, 0.3, 0.46, 0xe89a2f);
    for (let k = 0; k < 11; k++) g.box(Math.cos(k * 2.4) * (0.95 + (k % 3) * 0.12), (k % 4) * 0.01 - 0.02, Math.sin(k * 2.4) * (0.85 + (k % 3) * 0.12), 0.24, 0.05, 0.2, [0xe8b23a, 0xc9502b, 0xd9822b][k % 3]!);
  },
  snowman: (g) => {
    const snow = 0xf4f8fc;
    g.ball(0, 0.42, 0, 0.62, 0.56, 0.6, snow).ball(0, 1.12, 0, 0.45, 0.42, 0.44, snow).ball(0, 1.66, 0, 0.32, 0.31, 0.31, snow);
    g.cyl(0, 1.36, 0, 0.36, 0.33, 0.13, 8, WHITE, T).box(0.16, 0.95, 0.38, 0.15, 0.45, 0.07, WHITE, T).cyl(0, 1.88, 0, 0.36, 0.36, 0.05, 9, DARK).cyl(0, 1.92, 0, 0.23, 0.22, 0.34, 9, DARK).cyl(0, 1.94, 0, 0.24, 0.24, 0.07, 9, WHITE, T);
    g.limb(0, 1.66, 0.25, 0, 1.63, 0.66, 0.075, 0xf08a2c).box(-0.11, 1.74, 0.26, 0.06, 0.06, 0.06, DARK).box(0.11, 1.74, 0.26, 0.06, 0.06, 0.06, DARK).box(0, 1.16, 0.41, 0.07, 0.07, 0.06, DARK).box(0, 0.98, 0.42, 0.07, 0.07, 0.06, DARK);
    g.limb(0.36, 1.2, 0, 1.0, 1.55, 0.1, 0.045, 0x6b4a34).limb(-0.36, 1.2, 0, -0.95, 1.42, 0.2, 0.045, 0x6b4a34);
  },

  taxi: (g) => {
    g.box(0, 0.32, 0, 1.9, 0.55, 4.6, WHITE, T, 0, 0.96).box(0, 0.86, -0.15, 1.64, 0.55, 2.6, GLASS, 0, 0, 0.84, 0.7).box(0, 1.38, -0.15, 1.38, 0.07, 1.75, WHITE, T).box(0, 1.45, -0.15, 0.7, 0.22, 0.26, LIGHT, 0, GLOW.always);
    g.box(0, 0.58, 0, 1.93, 0.14, 3.2, 0x2b2f3a);
    wheels(g, 1.9, 1.45, 0.34);
    g.box(-0.62, 0.52, 2.3, 0.36, 0.15, 0.04, LIGHT, 0, GLOW.lamp).box(0.62, 0.52, 2.3, 0.36, 0.15, 0.04, LIGHT, 0, GLOW.lamp);
  },
  truck: (g) => {
    g.box(0, 0.5, -1.0, 2.4, 0.2, 5.3, DARK).box(0, 0.75, -1.05, 2.5, 2.4, 5.2, 0xf0ece0).box(0, 0.45, 2.7, 2.4, 2.0, 1.8, WHITE, T).box(0, 1.5, 3.5, 2.2, 0.75, 0.24, GLASS).box(0, 1.5, -1.05, 2.55, 0.5, 5.25, WHITE, T);
    wheels(g, 2.5, 2.3, 0.5, [-1.2, -0.7, 1.15]);
    g.box(-0.85, 0.75, 3.62, 0.36, 0.2, 0.04, LIGHT, 0, GLOW.lamp).box(0.85, 0.75, 3.62, 0.36, 0.2, 0.04, LIGHT, 0, GLOW.lamp);
  },
  bus: (g) => {
    g.box(0, 0.4, 0, 2.55, 1.15, 9.5, WHITE, T).box(0, 1.55, 0, 2.5, 0.95, 9.35, GLASS).box(0, 2.5, 0, 2.55, 0.42, 9.5, 0xf4efe2).box(0, 2.92, -1.5, 1.6, 0.2, 2.4, STEEL);
    for (let z = -3.6; z <= 3.7; z += 1.8) g.box(0, 1.55, z, 2.56, 0.95, 0.14, 0xf4efe2);
    wheels(g, 2.6, 3.1, 0.48);
    g.box(-0.9, 0.8, 4.76, 0.36, 0.2, 0.04, LIGHT, 0, GLOW.lamp).box(0.9, 0.8, 4.76, 0.36, 0.2, 0.04, LIGHT, 0, GLOW.lamp).box(0, 2.56, 4.76, 1.7, 0.28, 0.04, 0xffb347, 0, GLOW.always);
  },
  foodtruck: (g) => {
    g.box(0, 0.4, -0.4, 2.3, 2.2, 4.2, WHITE, T).box(0, 0.4, 2.1, 2.2, 1.3, 1.1, WHITE, T).box(0, 1.6, 1.95, 2.0, 0.8, 0.8, GLASS, 0, 0, 0.9, 0.4).box(1.16, 1.2, -0.4, 0.05, 0.95, 2.4, LIGHT, 0, GLOW.lamp);
    g.box(1.6, 2.15, -0.4, 0.9, 0.08, 2.6, 0xfff5dd).box(0, 2.6, -0.6, 0.5, 0.35, 0.5, STEEL).ball(0, 3.1, 0.6, 0.45, 0.4, 0.45, 0xf4b942);
    wheels(g, 2.35, 1.6, 0.42);
  },
  boat: (g) => {
    g.box(0, 0, -0.3, 1.7, 0.8, 5.0, WHITE, T, 0, 1.3, 1.08).box(0, 0.05, 2.6, 0.8, 0.8, 1.0, WHITE, T, 0, 1.4, 1.5).box(0, 0.8, 0, 1.9, 0.08, 4.9, WOOD).box(0, 0.86, -0.4, 1.3, 1.0, 1.8, 0xf4efe2).box(0, 1.2, 0.52, 1.1, 0.5, 0.06, GLASS).box(0, 1.86, -0.4, 1.5, 0.1, 2.0, WHITE, T);
  },
  barge: (g) => {
    g.box(0, 0, 0, 4.4, 1.7, 14.6, DARK, 0, 0, 1.12, 1.08).box(0, 1.7, 0, 4.9, 0.18, 15.6, 0xb5654a).box(0, 1.9, -6, 3.6, 2.5, 2.8, 0xf4efe2).box(0, 3.0, -4.58, 3.0, 0.7, 0.08, GLASS);
    g.box(0, 1.88, -0.5, 3.9, 1.7, 5.4, WHITE, T).box(0, 1.88, 5.0, 3.9, 1.7, 4.4, 0xe0b45c);
  },

  buoy: (g) => {
    g.cyl(0, -0.15, 0, 0.42, 0.55, 0.45, 8, DARK, 0, 0, false).cyl(0, 0.3, 0, 0.55, 0.16, 1.05, 8, WHITE, T).cyl(0, 0.72, 0, 0.42, 0.33, 0.22, 8, 0xf4efe2, 0, 0, false);
    g.box(0, 1.35, 0, 0.1, 0.3, 0.1, DARK).box(0, 1.62, 0, 0.3, 0.3, 0.3, LIGHT, 0, GLOW.always);
  },
  // Its foot goes down to the bottom, see PLINTH.
  post: (g) => void g.cyl(0, 0, 0, 0.21, 0.19, 1.42, 6, 0x8a6a4c).cyl(0, 1.18, 0, 0.24, 0.24, 0.16, 6, 0xf4efe2, 0, 0, false),
  jetty: (g) => {
    for (const z of [-5.2, -1.2, 2.4, 5.6]) for (const x of [-1.05, 1.05]) g.box(x, 0, z, 0.24, z > 5 ? 1.45 : 0.71, 0.24, 0x7d5f44);
    for (let k = 0; k < 6; k++) g.box(0, 0.6, -5 + k * 2, 2.2, 0.14, 1.86, k % 2 ? 0xc9a273 : 0xb98f62);
    g.box(0.8, 0.74, 4.6, 0.5, 0.5, 0.5, WOOD);
  },
  gull: (g) => {
    g.moving = () => MOVES.bird;
    g.ball(0, 0.26, 0, 0.26, 0.2, 0.42, WHITE).ball(0, 0.46, 0.36, 0.2, 0.16, 0.16, WHITE).box(0, 0.4, 0.52, 0.12, 0.08, 0.2, 0xf0a030);
    wings(g, 0.26, 0.34, 0.22, 0.78, 0xc3cad2, 0x5d6672);
    g.sheet([0, 0.3, -0.3], [-0.22, 0.32, -0.6], [0.22, 0.32, -0.6], WHITE);
  },
  swan: (g) => {
    g.moving = () => MOVES.bird;
    g.ball(0, 0.26, -0.1, 0.42, 0.34, 0.66, WHITE).sheet([0, 0.36, -0.55], [-0.2, 0.42, -0.95], [0.2, 0.42, -0.95], WHITE);
    wings(g, 0.42, 0.46, 0.36, 1, 0xeef1f4, 0xeef1f4);
    g.moving = () => MOVES.neck;
    g.box(0, 0.36, 0.44, 0.16, 0.72, 0.16, WHITE, 0, 0, 0.8);
    g.moving = () => MOVES.head;
    g.ball(0, 1.1, 0.5, 0.15, 0.13, 0.2, WHITE).box(0, 1.04, 0.72, 0.1, 0.08, 0.2, 0xe8762c);
  },
  lilies: (g) => {
    for (const [x, z, r] of [[-0.55, 0.3, 0.55], [0.5, -0.5, 0.6], [0.45, 0.62, 0.42], [-0.45, -0.7, 0.38], [0.95, 0.2, 0.26]] as const) g.cyl(x, 0.02, z, r, r * 0.94, 0.06, 7, WHITE, PETAL);
    g.cyl(-0.5, 0.08, 0.3, 0.05, 0.2, 0.18, 5, 0xf6d9e4, FRUIT, 0, false).cyl(0.52, 0.08, -0.5, 0.05, 0.17, 0.16, 5, 0xfdf6e3, FRUIT, 0, false);
  },
  shoal: (g) => {
    // Backs that just break the surface, and one that is too curious.
    for (const [x, z, s] of [[-0.7, 0.4, 1], [0, 0.9, 0.9], [0.7, 0.3, 1.1], [-0.3, -0.3, 1], [0.5, -0.7, 0.9], [-0.9, -0.8, 0.8]] as const) {
      g.sheet([x - 0.16 * s, 0.06, z], [x + 0.16 * s, 0.06, z], [x, 0.08, z + 0.5 * s], 0xbfd2dc).sheet([x - 0.16 * s, 0.06, z], [x, 0.07, z - 0.34 * s], [x + 0.16 * s, 0.06, z], 0x9fb6c4);
      g.sheet([x, 0.07, z - 0.28 * s], [x - 0.15 * s, 0.07, z - 0.52 * s], [x + 0.15 * s, 0.07, z - 0.52 * s], 0x7f9bab).sheet([x, 0.07, z + 0.16 * s], [x, 0.07, z - 0.12 * s], [x, 0.26, z - 0.06 * s], 0xf0b63c);
    }
  },
  dolphin: (g) => {
    const back = 0x6f8fa8;
    g.ball(0, 0.45, 0.1, 0.36, 0.38, 0.95, back).ball(0, 0.36, 0.2, 0.3, 0.3, 0.8, 0xdfe8ec).box(0, 0.3, 1.0, 0.18, 0.14, 0.5, back).box(0, 0.4, -0.95, 0.2, 0.22, 0.6, back, 0, 0, 0.7);
    g.sheet([0, 0.78, 0.2], [0, 0.72, -0.35], [0, 1.1, -0.3], back).sheet([0, 0.48, -1.0], [-0.45, 0.48, -1.35], [0.45, 0.48, -1.35], back);
    for (const s of [-1, 1]) g.sheet([s * 0.28, 0.36, 0.45], [s * 0.28, 0.32, 0.1], [s * 0.62, 0.18, 0.05], back);
  },
  whale: (g) => {
    const back = 0x4f6b85;
    g.ball(0, 1.6, 1.4, 2.15, 1.6, 5.4, back).ball(0, 1.1, 1.9, 1.9, 1.3, 4.6, 0xd5dfe2).box(0, 1.5, -4.4, 1.5, 1.2, 4.0, back, 0, 0, 0.7, 0.96);
    g.sheet([0, 1.9, -5.6], [-2.2, 2.2, -7], [-0.2, 2, -6.4], back).sheet([0, 1.9, -5.6], [2.2, 2.2, -7], [0.2, 2, -6.4], back).sheet([0, 2.9, -1.0], [0, 2.6, -2.6], [0, 3.6, -2.4], back);
    for (const s of [-1, 1]) g.sheet([s * 1.9, 1.3, 3.2], [s * 1.9, 1.1, 1.6], [s * 3.1, 0.9, 1.2], back).box(s * 1.72, 1.5, 4.1, 0.2, 0.3, 0.3, DARK);
    g.box(0, 3.1, 2.4, 0.5, 0.12, 0.4, DARK);
  },
  rowboat: (g) => {
    g.hull(-0.25, 1.5, 0.75, -1.7, 0.5, 1.9, WHITE, T, 0x7d5a3e).box(0, 0.52, -0.9, 1.3, 0.1, 0.34, WOOD).box(0, 0.52, 0.3, 1.36, 0.1, 0.34, WOOD);
    sailor(g, 0, 0.55, -0.2, 0x2f5f7a, 0xf4d35e);
    for (const s of [-1, 1]) g.box(s * 1.25, 0.46, 0.15, 1.3, 0.07, 0.09, 0xe9d3a4).box(s * 1.95, 0.4, 0.15, 0.4, 0.05, 0.24, 0xe9d3a4);
  },
  // Two floats, two people and the head of a swan. The hire is by the half hour.
  pedalo: (g) => {
    g.box(-0.58, -0.2, -0.05, 0.6, 0.62, 2.7, WHITE, T, 0, 1.05, 0.95).box(0.58, -0.2, -0.05, 0.6, 0.62, 2.7, WHITE, T, 0, 1.05, 0.95).box(0, 0.4, -0.2, 1.7, 0.16, 2.1, 0xf4efe2).box(0, 0.5, -0.95, 1.5, 0.6, 0.2, WHITE, T);
    g.box(0, 0.4, 1.05, 0.28, 1.3, 0.28, 0xffffff, 0, 0, 0.8).ball(0, 1.8, 1.15, 0.27, 0.24, 0.34, 0xffffff).box(0, 1.7, 1.52, 0.18, 0.13, 0.32, 0xe8762c);
    sailor(sailor(g, -0.38, 0.55, -0.5, 0xe4574c), 0.38, 0.55, -0.5, 0xf4b942);
  },
  sailboat: (g) => {
    g.hull(-0.35, 2.1, 1.05, -3, 0.6, 3.3, 0xf6f2e8, 0, 0xc9a273).box(0, 0.7, -0.1, 1.15, 0.42, 1.9, 0xf4efe2, 0, 0, 0.85).box(0, 0.42, 0, 2.16, 0.16, 0.01, DARK);
    g.cyl(0, 0.7, 0.75, 0.08, 0.05, 7.6, 5, 0xd8b27a, 0, 0, false).box(0, 1.55, -0.95, 0.1, 0.1, 3.4, 0xd8b27a);
    // Set a little to one side, so that they are seen from above.
    g.sheet([0, 1.7, 0.7], [0.95, 1.7, -2.6], [0, 8.1, 0.7], WHITE, T).sheet([0, 1.2, 3.1], [0.7, 1.3, 0.8], [0, 7.4, 0.8], 0xf4efe2);
    sailor(g, 0, 0.7, -2.0, 0x2f5f7a);
  },
  tug: (g) => {
    g.hull(-0.45, 3.4, 1.75, -4, 1.6, 4.2, WHITE, T, 0xb5654a).box(0, 1.3, -1.4, 3.3, 0.3, 4.9, DARK).box(0, 1.3, 0.8, 2.4, 1.7, 2.6, 0xf4efe2).box(0, 3.0, 0.9, 2.0, 0.95, 2.0, GLASS, 0, 0, 0.92).box(0, 3.95, 0.9, 2.3, 0.16, 2.3, WHITE, T);
    g.cyl(0, 1.5, -1.3, 0.5, 0.42, 2.7, 8, DARK).cyl(0, 3.3, -1.3, 0.49, 0.47, 0.45, 8, 0xf0b63c, 0, 0, false).box(0, 1.6, -3.2, 0.7, 0.6, 0.5, STEEL).box(0, 4.1, 0.9, 0.3, 0.3, 0.3, LIGHT, 0, GLOW.always);
    // Old tyres all around.
    for (const z of [-2.8, -0.9, 1]) for (const s of [-1, 1]) g.roll(s * 1.68, 0.75, z, 0.4, 0.22, 7, TYRE, 0, true);
    g.roll(0, 0.85, 3.9, 0.45, 0.5, 7, TYRE, 0);
  },
  trawler: (g) => {
    g.hull(-0.45, 3.0, 1.7, -4.4, 1.6, 4.6, WHITE, T, 0xc9a273).box(0, 1.25, 1.2, 2.0, 1.9, 2.2, 0xf4efe2).box(0, 2.35, 1.35, 2.06, 0.65, 2.0, GLASS).box(0, 3.15, 1.2, 2.3, 0.16, 2.5, WHITE, T);
    // Mast, boom and the net that hangs from it.
    g.cyl(0, 1.25, -0.5, 0.1, 0.07, 4.2, 5, WOOD, 0, 0, false).box(0, 3.6, -2.0, 0.12, 0.12, 3.2, WOOD).sheet([0, 3.6, -0.7], [0.5, 1.4, -3.3], [0, 3.6, -3.5], 0x4aa38a).sheet([0, 3.6, -0.7], [-0.5, 1.4, -2.0], [0.5, 1.4, -3.3], 0x3f8f7c);
    g.box(-0.75, 1.25, -2.9, 0.9, 0.55, 0.9, 0xf0b63c).box(-0.75, 1.78, -2.9, 0.7, 0.1, 0.7, 0xbfd2dc).box(0.7, 1.25, -3.4, 0.8, 0.5, 0.8, 0x3a7ca5).box(0, 5.4, -0.5, 0.26, 0.24, 0.26, LIGHT, 0, GLOW.always);
    sailor(g, 0.75, 1.25, -1.7, 0xf0b63c, 0xf0b63c);
  },
  ferry: (g) => {
    g.hull(-0.6, 6.6, 2.5, -10.2, 5.2, 10.4, WHITE, T, 0xb9c0c8).box(0, 1.1, -2.4, 6.62, 0.3, 15.4, 0xf4efe2, 0, 0, 1);
    g.box(0, 1.9, -1.6, 5.4, 2.0, 13.4, 0xf4efe2).box(0, 2.5, -1.6, 5.46, 0.85, 12.6, GLASS).box(0, 3.9, -1.6, 5.9, 0.2, 14.2, WOOD);
    for (let z = -7.4; z <= 4.4; z += 1.96) g.box(0, 2.5, z, 5.5, 0.85, 0.2, 0xf4efe2);
    // The bridge in front, benches and passengers behind it.
    g.box(0, 4.1, 3.4, 4.2, 1.7, 2.6, 0xf4efe2).box(0, 4.7, 3.7, 4.26, 0.7, 2.1, GLASS).box(0, 5.8, 3.4, 4.6, 0.18, 3.0, WHITE, T).cyl(0, 4.1, -5.9, 0.85, 0.7, 2.8, 9, WHITE, T).cyl(0, 6.3, -5.9, 0.75, 0.72, 0.4, 9, DARK, 0, 0, false);
    for (const x of [-2.85, 2.85]) g.box(x, 4.1, -2.9, 0.08, 0.7, 11.2, WHITE);
    for (const [x, z] of [[-1.5, 0.4], [1.5, 0.4], [-1.5, -2], [1.5, -2]] as const) g.box(x, 4.1, z, 1.9, 0.42, 0.5, WOOD);
    const coats = [0xe4574c, 0xf4b942, 0x2f8f9d, 0x6a4c93, 0x5b8e55, 0xe98a6b];
    [[-1.9, 0.4], [-1.1, 0.4], [1.6, 0.4], [-1.5, -2], [2.0, -2], [2.4, -4.2]].forEach(([x, z], k) => sailor(g, x!, k === 5 ? 4.1 : 4.45, z!, coats[k]!));
    g.box(-1.5, 2.2, 5.15, 0.4, 0.3, 0.1, LIGHT, 0, GLOW.lamp).box(1.5, 2.2, 5.15, 0.4, 0.3, 0.1, LIGHT, 0, GLOW.lamp);
  },
  freighter: (g) => {
    g.hull(-0.8, 7.4, 3.6, -13.6, 8, 13.9, 0x3b4252, 0, 0xb5654a).box(0, 2.1, -2.8, 7.46, 0.5, 21.4, WHITE, T, 0, 1);
    // The house at the stern.
    g.box(0, 2.8, -11.2, 6, 5.2, 3.6, 0xf4efe2).box(0, 6.2, -11.1, 6.06, 0.9, 3.5, GLASS).box(0, 8.0, -11.1, 7.2, 0.3, 4.0, WHITE, T).box(-1.4, 8.3, -12, 1.4, 1.9, 1.4, WHITE, T).box(-1.4, 9.74, -12, 1.46, 0.5, 1.46, DARK).box(1.4, 8.3, -11, 0.14, 2.6, 0.14, STEEL).box(1.4, 10.64, -11, 0.3, 0.3, 0.3, LIGHT, 0, GLOW.always);
    // Boxes, in no order anybody would admit to.
    const paint = [0xd9574a, 0x3a7ca5, 0xf0b23a, 0x4aa38a, 0xf2efe6, 0x8c6bb1];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const z = -5.6 + r * 6.3;
        const high = 1 + ((r * 5 + c * 7) % 3);
        g.box((c - 1) * 2.35, 2.8, z, 2.25, 2.2, 6, paint[(r * 2 + c) % 6]!);
        if (high > 1) g.box((c - 1) * 2.35, 5, z, 2.25, 2.2 * (high - 1), 6, paint[(r + c * 3 + 3) % 6]!);
      }
    }
    g.box(0, 2.8, 10.6, 1.0, 0.8, 0.8, STEEL).box(0, 2.8, 9.2, 0.2, 3.4, 0.2, STEEL);
  },

  loco: (g) => {
    g.box(0, 0.5, 0, 2.6, 0.35, 11.8, DARK).box(0, 0.85, -0.8, 2.8, 2.5, 10.2, WHITE, T).box(0, 0.85, 5.1, 2.8, 1.35, 1.6, WHITE, T, 0, 0.95, 0.8).box(0, 2.2, 4.75, 2.6, 1.1, 1.2, GLASS, 0, 0, 0.92, 0.55);
    g.box(0, 1.3, -0.8, 2.84, 0.3, 10.24, 0xf4efe2).box(0, 3.35, -1.5, 1.7, 0.3, 6.0, STEEL).box(-0.9, 1.0, 5.93, 0.4, 0.26, 0.05, LIGHT, 0, GLOW.always).box(0.9, 1.0, 5.93, 0.4, 0.26, 0.05, LIGHT, 0, GLOW.always);
    for (const z of [-4.2, -3, 3, 4.2]) for (const s of [-1, 1]) g.roll(s * 1.05, 0.45, z, 0.45, 0.2, 7, TYRE, 0, true);
  },
  carriage: (g) => {
    g.box(0, 0.5, 0, 2.6, 0.3, 11.9, DARK).box(0, 0.8, 0, 2.8, 1.1, 11.9, WHITE, T).box(0, 1.9, 0, 2.7, 0.95, 11.7, GLASS).box(0, 2.85, 0, 2.8, 0.4, 11.9, 0xf4efe2, 0, 0, 0.86, 1).box(0, 3.25, 0, 1.4, 0.22, 7, STEEL);
    for (let z = -4.9; z <= 5; z += 1.95) g.box(0, 1.9, z, 2.81, 0.95, 0.22, WHITE, T);
    for (const z of [-4.2, -3, 3, 4.2]) for (const s of [-1, 1]) g.roll(s * 1.05, 0.45, z, 0.45, 0.2, 7, TYRE, 0, true);
  },
  gravy: (g) => {
    g.box(0, 0.5, 0, 2.5, 0.35, 11.8, DARK).roll(0, 2.1, 0, 1.35, 11.0, 10, 0xe0a52e).roll(0, 2.1, -2.6, 1.42, 0.5, 10, 0x8a4a2c).roll(0, 2.1, 2.6, 1.42, 0.5, 10, 0x8a4a2c).cyl(0, 3.3, 0, 0.5, 0.5, 0.4, 8, 0x8a4a2c);
    for (const z of [-4.2, -3, 3, 4.2]) for (const s of [-1, 1]) g.roll(s * 1.05, 0.45, z, 0.45, 0.2, 7, TYRE, 0, true);
  },
  goldwagon: (g) => {
    const [gold, deep] = [0xf2c230, 0xc98f1e];
    g.box(0, 0.5, 0, 2.5, 0.35, 11.8, DARK).box(0, 0.85, 0, 2.7, 1.5, 11.6, gold).box(0, 2.35, 0, 2.84, 0.18, 11.8, deep);
    // Bars on top, in two layers, for everybody to see.
    for (let k = 0; k < 7; k++) g.box(0, 2.53, -4.8 + k * 1.6, 2.2, 0.55, 1.2, 0xffdc62, 0, 0, 0.86, 0.8);
    for (let k = 0; k < 6; k++) g.box(0, 3.08, -4 + k * 1.6, 1.5, 0.5, 1.2, 0xffe88f, 0, 0, 0.86, 0.8);
    for (const x of [-1.37, 1.37]) for (const z of [-4.4, -1.5, 1.5, 4.4]) g.box(x, 0.95, z, 0.1, 1.3, 0.4, deep);
    for (const z of [-4.2, -3, 3, 4.2]) for (const s of [-1, 1]) g.roll(s * 1.05, 0.45, z, 0.45, 0.2, 7, TYRE, 0, true);
  },
  flatcar: (g) => {
    g.box(0, 0.62, 0, 2.7, 0.3, 11.9, 0x59616e).box(0, 0.92, 0, 2.5, 0.14, 11.7, WOOD).box(0, 0.4, 0, 0.5, 0.24, 11.0, DARK);
    for (const z of [-5.8, 5.8]) g.box(0, 0.92, z, 2.6, 0.34, 0.14, 0xe07f3a);
    for (const z of [-4.2, -3, 3, 4.2]) for (const s of [-1, 1]) g.roll(s * 1.05, 0.45, z, 0.45, 0.2, 7, TYRE, 0, true);
  },
  platform: (g) => {
    g.box(0, 0, 0, 30, 0.8, 2.9, 0xd9c7a0).box(0, 0.8, -1.3, 30, 0.03, 0.25, 0xf4d35e);
    // The roof only covers the front end, so that the people who wait stay in view.
    for (const x of [5, 9, 13]) g.box(x, 0.8, 0.7, 0.22, 2.7, 0.22, DARK);
    g.box(9, 3.5, 0, 10, 0.22, 2.9, WHITE, T).box(9, 2.7, 0, 3.4, 0.55, 0.1, LIGHT, 0, GLOW.lamp);
    for (const x of [-12, -5.5, 1]) g.box(x, 0.8, 1.05, 2, 0.5, 0.5, WOOD);
  },

  /** A gallery along the rails. Its front is at the west end, the mountain closes over the other. */
  portal: (g) => {
    const rock = 0xb7ad9c;
    for (const z of [-5.9, 5.9]) g.box(0.5, 0, z, 25, 5.4, 1.2, rock);
    g.box(0.5, 5.4, 0, 25, 1.0, 13, 0x86a565);
    // The front stands a little proud of it, and the dark starts right behind.
    for (const z of [-5.8, 5.8]) g.box(-12.4, 0, z, 1.2, 5.6, 1.7, STONE);
    g.box(-12.4, 5.2, 0, 1.3, 1.6, 13.3, STONE).box(-12.4, 6.8, 0, 1.5, 0.3, 13.6, 0xf0ece0).box(-13.08, 5.6, 0, 0.1, 0.8, 1.4, 0xf0b63c);
    g.box(-10.4, 0, 0, 0.1, 5.3, 10.6, 0x120d1c);
  },
  cabin: (g) => {
    g.box(0, 0, 0, 6.4, 0.6, 5.2, 0xa59c8d).box(0, 0.6, 0, 6.1, 2.1, 4.9, 0x9a6b45, 0, GLOW.windows).roof(0, 2.7, 0, 7.4, 2.2, 6.4, WHITE, T, 0x9a6b45, 0);
    g.box(1.6, 3.2, -1.1, 0.8, 2.0, 0.8, 0xa59c8d).box(0, 0.6, 2.5, 1.0, 1.9, 0.08, 0x5d3f2c).box(0, 0, 3.0, 2.0, 0.5, 0.8, WOOD);
  },
  shed: (g) => void g.box(0, 0, 0, 2.7, 1.8, 2.2, WOOD).roof(0, 1.8, 0, 3, 0.8, 2.6, WHITE, T, WOOD, 0).box(0, 0, 1.12, 0.8, 1.5, 0.05, 0x7d583f),
  house: (g) => {
    g.box(0, 0, 0, 8.2, 4.2, 7, WHITE, T, GLOW.windows).box(0, 0, 0, 8.4, 0.5, 7.2, STONE).roof(0, 4.2, 0, 9, 2.8, 8, 0xa04f42, 0, WHITE, T);
    g.box(-2.4, 5.2, -1.4, 0.8, 2.0, 0.8, 0x9c6b52).box(1.4, 0, 3.7, 2.4, 0.3, 1.0, STONE).box(1.4, 0.2, 3.52, 1.1, 2.1, 0.08, 0x3f6f7a).box(1.4, 2.6, 3.95, 2.4, 0.16, 1.1, 0xf4efe2).box(0.35, 0.3, 4.3, 0.14, 2.3, 0.14, 0xf4efe2).box(2.45, 0.3, 4.3, 0.14, 2.3, 0.14, 0xf4efe2);
  },
  villa: (g) => {
    g.box(-1.6, 0, 0, 7.4, 5.4, 8, WHITE, T, GLOW.windows).roof(-1.6, 5.4, 0, 8.2, 2.2, 9, 0x54697c, 0, 0x54697c, 0, 2.4);
    g.box(3.8, 0, 0.6, 3.4, 3.1, 6.6, 0xf4efe2, 0, 0).box(3.8, 0.1, 3.93, 2.7, 2.3, 0.06, 0x8d95a3).box(3.8, 3.1, 0.6, 3.8, 0.24, 7.0, 0x54697c).box(-1.6, 0, 4.1, 1.3, 2.3, 0.1, 0x7d4a3c).box(-4.6, 5.6, 1, 0.8, 2.0, 0.8, STONE);
  },
  rowhouse: (g) => {
    g.box(0, 0, 0, 7.8, 8.2, 8.6, WHITE, T, GLOW.windows).box(0, 0, 0, 7.95, 0.7, 8.75, 0x9c8468).box(0, 8.2, 0, 8.05, 0.3, 8.9, STONE).roof(0, 8.5, 0, 8.0, 2.5, 8.8, 0xb5523b, 0, WHITE, T);
    g.box(-2, 0, 4.35, 1.2, 2.5, 0.1, 0x3f5f58).box(2.6, 9.2, -1.6, 0.9, 1.9, 0.9, 0xa86a50);
    for (const x of [-1.9, 1.9]) g.box(x, 8.9, 3.0, 1.4, 1.3, 1.6, WHITE, T).box(x, 9.0, 3.82, 0.8, 0.9, 0.05, GLASS, 0, 0).roof(x, 10.2, 3.0, 1.7, 0.5, 1.8, 0xb5523b);
  },
  cornershop: (g) => {
    g.box(0, 0, 0, 8.8, 3.2, 8.8, 0xf4efe2, 0, GLOW.shop).box(0, 3.2, 0, 8.8, 4.2, 8.8, WHITE, T, GLOW.windows).box(0, 7.4, 0, 9.0, 0.4, 9.0, STONE);
    // Its windows, its sign and its awning come with the business in it, see fronts.ts.
    g.box(2, 7.8, -2, 1.8, 0.9, 1.6, STEEL);
  },
  church: (g) => {
    g.box(0, 0, -2, 8.4, 7.4, 13.4, WHITE, T, 0).box(0, 0, -2, 8.8, 0.8, 13.8, STONE);
    // Nave roof with its ridge along z.
    for (const s of [-1, 1]) g.box(s * 2.3, 7.4, -2, 4.7, 0.1, 13.9, 0x5f6f80);
    g.box(0, 7.4, -2, 9.0, 4.0, 13.9, 0x5f6f80, 0, 0, 0.04, 1);
    g.box(0, 0, 6.2, 5.2, 13, 5, WHITE, T).box(0, 13, 6.2, 5.6, 0.5, 5.4, STONE).cyl(0, 13.5, 6.2, 3.3, 0, 6.2, 4, 0x4f8f80).box(0, 0, 8.75, 1.9, 3.4, 0.1, 0x6b4a34).box(0, 9.6, 8.74, 1.7, 1.7, 0.08, 0xfdf6e3, 0, GLOW.lamp);
    for (let z = -7; z <= 3; z += 3.2) for (const s of [-1, 1]) g.box(s * 4.22, 2.4, z, 0.08, 3.4, 1.0, 0x7fb6c9, 0, GLOW.lamp).box(s * 4.5, 0, z + 1.6, 0.7, 5.6, 0.6, STONE);
  },
  gazebo: (g) => {
    g.cyl(0, 0, 0, 2.7, 2.7, 0.5, 8, STONE);
    for (let k = 0; k < 8; k++) g.box(Math.cos((k + 0.5) * 0.7854) * 2.2, 0.5, Math.sin((k + 0.5) * 0.7854) * 2.2, 0.16, 2.6, 0.16, 0xf4efe2);
    g.cyl(0, 3.0, 0, 2.9, 0.3, 1.4, 8, 0x3f8f86).ball(0, 4.55, 0, 0.26, 0.26, 0.26, 0xf4d35e);
  },
  warehouse: (g) => {
    g.box(0, 0, 0, 15.6, 5.4, 11.6, WHITE, T).roof(0, 5.4, 0, 16, 1.9, 12, 0xdad7cc, 0, WHITE, T).box(0, 0, 0, 15.8, 0.8, 11.8, 0x7b8088);
    for (const x of [-4.6, 0, 4.6]) g.box(x, 0, 5.84, 3.2, 3.9, 0.08, 0xdfe3e6).box(x, 4.4, 5.84, 3.2, 0.5, 0.06, LIGHT, 0, GLOW.lamp);
  },
  factory: (g) => {
    g.box(0, 0, 0, 16.6, 5.6, 13.6, WHITE, T, GLOW.windows).box(0, 0, 0, 16.8, 1.0, 13.8, 0x7b6a5c);
    for (let k = 0; k < 4; k++) {
      const x = -6.225 + k * 4.15;
      // Saw-tooth roof, without a gap between the teeth.
      g.box(x, 5.6, 0, 4.15, 2.6, 13.4, 0xc7ccd1, 0, 0, 0.3, 1);
      // Its windows lie on the slope. Upright ones threw shadows that crawled over it.
      const [low, high] = [0.3, 0.8].map((t) => [x - 2.11 + 1.4525 * t, 5.62 + 2.6 * t] as const) as [readonly [number, number], readonly [number, number]];
      for (const z of [-4.2, 0, 4.2]) {
        const [a, b] = [z - 1.85, z + 1.85];
        g.tri3([...low, a], [...low, b], [...high, b], 0x8fc3ce, GLOW.lamp).tri3([...low, a], [...high, b], [...high, a], 0x8fc3ce, GLOW.lamp);
      }
    }
    // The gate covers two windows and ends below the next ones.
    g.box(-3.15, 0, 6.86, 4, 3.7, 0.14, DARK).cyl(6.6, 5.6, -5, 0.6, 0.5, 3.4, 8, STEEL);
  },
  chimney: (g) => void g.cyl(0, 0, 0, 1.7, 1.45, 2, 10, STONE).cyl(0, 2, 0, 1.35, 0.95, 13, 10, WHITE, T, 0, false).cyl(0, 15, 0, 0.98, 0.9, 1.6, 10, 0xf4efe2, 0, 0, false).cyl(0, 16.6, 0, 0.9, 0.82, 1.6, 10, WHITE, T, 0, false).cyl(0, 18.2, 0, 1.0, 1.0, 0.9, 10, DARK),
  tank: (g) => {
    g.cyl(0, 0, 0, 3.6, 3.6, 5.6, 14, WHITE, T, 0, false).cyl(0, 5.6, 0, 3.6, 0.5, 1.1, 14, 0xe9e9e9, T).cyl(0, 2.6, 0, 3.64, 3.64, 0.7, 14, 0xe07f3a, 0, 0, false);
    for (let k = 0; k < 9; k++) g.box(Math.cos(k * 0.16) * 3.75, 0.4 + k * 0.62, Math.sin(k * 0.16) * 3.75, 0.5, 0.1, 0.7, STEEL);
  },
  silo: (g) => void g.cyl(0, 0, 0, 1.9, 1.9, 0.6, 10, STONE).cyl(0, 0.6, 0, 2.0, 2.0, 8.2, 10, WHITE, T, 0, false).cyl(0, 8.8, 0, 2.05, 0.3, 1.7, 10, 0xdde1e4, T).box(2.05, 0.6, 0, 0.2, 9, 0.5, STEEL).cyl(0, 4.4, 0, 2.05, 2.05, 0.5, 10, STEEL, 0, 0, false),
  crane: (g) => {
    for (const x of [-3, 3]) for (const z of [-3, 3]) g.box(x, 0, z, 0.7, 9, 0.7, WHITE, T).box(x, 0, z, 1.2, 0.7, 1.4, DARK);
    g.box(0, 9, 0, 7.2, 1.2, 7.2, WHITE, T).box(0, 5, 3, 6, 0.4, 0.4, WHITE, T).box(0, 5, -3, 6, 0.4, 0.4, WHITE, T);
    // Everything above turns.
    g.moving = () => MOVES.jib;
    g.box(0, 10.2, -1.2, 3.6, 3, 4, 0xf4efe2).box(0, 11.3, 0.84, 3.0, 1.2, 0.08, GLASS);
    g.box(0, 13.2, 0.4, 1.1, 1.0, 13, WHITE, T).box(0, 14.2, -1, 0.7, 4.4, 0.7, WHITE, T).box(0, 12.2, -5, 2.2, 1.8, 2.0, STEEL).box(0, 7.6, 6.1, 0.08, 5.6, 0.08, DARK).box(0, 6.9, 6.1, 1.1, 0.8, 0.9, 0xf4d35e);
  },
  office: (g) => {
    g.box(0, 0, 0, 14.6, 3.6, 12.6, 0xf0ece0, 0, GLOW.shop).box(0, 3.6, 0, 14.6, 13.4, 12.6, WHITE, T, GLOW.windows);
    parapet(g, 17, 14.8, 12.8, 0xf0ece0, 0);
    g.box(-3, 17, -2, 4, 1.7, 3.4, STEEL).box(3.6, 17, 2.4, 2, 1.0, 2, 0xb9c0c8).box(0, 3.3, 6.7, 5, 0.3, 1.6, DARK);
  },
  tower: (g) => {
    g.box(0, 0, 0, 14.6, 4.4, 14.6, 0xe9e4d8, 0, GLOW.shop).box(0, 4.4, 0, 13.4, 26, 13.4, WHITE, T, GLOW.glass);
    for (const x of [-6.75, 6.75]) for (const z of [-6.75, 6.75]) g.box(x, 4.4, z, 0.5, 26.4, 0.5, 0xf0ece0);
    parapet(g, 30.4, 13.8, 13.8, 0xf0ece0, 0);
    g.box(0, 30.4, 0, 7, 2.6, 7, 0xc9ced4).cyl(3.4, 33, 2, 0.1, 0.06, 1, 4, DARK);
  },
  spire: (g) => {
    g.box(0, 0, 0, 16.6, 5, 16.6, 0xe9e4d8, 0, GLOW.shop).box(0, 5, 0, 14.6, 19, 14.6, WHITE, T, GLOW.glass).box(0, 24, 0, 15.0, 0.6, 15.0, 0xf0ece0);
    g.box(0, 24.6, 0, 11, 12, 11, WHITE, T, GLOW.glass).box(0, 36.6, 0, 11.4, 0.6, 11.4, 0xf0ece0).box(0, 37.2, 0, 7, 5, 7, WHITE, T, GLOW.glass, 0.6);
    g.cyl(0, 42.2, 0, 0.5, 0.1, 3.6, 6, 0xf0ece0).ball(0, 45.7, 0, 0.3, 0.3, 0.3, 0xff6b57, 0, GLOW.always);
  },
  slab: (g) => {
    g.box(0, 0, 0, 18.6, 23, 8.4, WHITE, T, GLOW.windows).box(0, 0, 0, 18.8, 1.2, 8.6, STONE);
    for (let y = 4; y < 22; y += 3) g.box(-4.6, y, 4.4, 5.2, 0.9, 0.9, 0xf4efe2).box(4.6, y, 4.4, 5.2, 0.9, 0.9, 0xf4efe2);
    parapet(g, 23, 18.8, 8.6, 0xf4efe2, 0);
    g.cyl(5, 23, -1.6, 1.3, 1.3, 2.0, 8, WOOD).cyl(5, 25, -1.6, 1.4, 0, 0.9, 8, DARK).box(-4, 23, 0, 3, 1.4, 3, STEEL);
  },

  mixer: (g) => {
    g.box(0, 0.5, 0, 2.3, 0.3, 6.8, DARK).box(0, 0.5, 2.5, 2.4, 1.9, 1.7, WHITE, T).box(0, 1.55, 3.3, 2.1, 0.7, 0.2, GLASS).box(0, 2.4, 2.5, 1.0, 0.22, 0.4, 0xffd23f, 0, GLOW.always);
    // Drum: two opposed cones, tipped by stacking slices along z.
    const r = [0.65, 1.05, 1.25, 1.2, 0.9, 0.55];
    for (let k = 0; k < r.length; k++) g.roll(0, 1.85 + k * 0.06, 1.05 - k * 0.72, r[k]!, 0.72, 9, k % 2 ? 0xf4efe2 : 0xf08a2c);
    g.box(0, 1.0, -3.3, 0.9, 0.9, 0.5, STEEL, 0, 0, 0.6);
    wheels(g, 2.4, 2.2, 0.48, [-1.1, -0.65, 1.1]);
  },
  lid: (g) => {
    g.cyl(0, 0, 0, 1, 1, 0.22, 20, WHITE, T);
    for (let k = -2; k <= 2; k++) g.box(k * 0.3, 0.22, 0, 0.09, 0.03, 1.5 - Math.abs(k) * 0.25, DARK);
  },
  chopper: (g) => {
    craft(g, 1.9).box(0, 3.8, 0.3, 11, 0.07, 0.42, DARK).box(0, 3.8, 0.3, 0.42, 0.07, 11, DARK);
  },
  carrier: (g) => {
    carrier(g, 2.1);
    for (const [x, up, z] of CARRIER_ROTORS) g.box(x, 2.1 + up, z, 11, 0.07, 0.42, DARK).box(x, 2.1 + up, z, 0.42, 0.07, 11, DARK);
  },
  crawler: (g) => {
    // Two tracks, a cabin with a view, and six barrels for the stakes on the back.
    for (const s of [-1, 1]) {
      g.box(s * 0.88, 0.12, 0, 0.5, 0.72, 3.7, TYRE, 0, 0, 1, 0.8);
      for (const z of [-1.25, -0.42, 0.42, 1.25]) g.roll(s * 1.12, 0.46, z, 0.3, 0.06, 7, STEEL, 0, true);
    }
    g.box(0, 0.62, 0, 1.7, 0.4, 3.3, WHITE, T).box(0, 1.02, 0.85, 1.5, 0.95, 1.3, WHITE, T).box(0, 1.35, 0.9, 1.54, 0.5, 1.26, GLASS).box(0, 1.97, 0.85, 1.6, 0.1, 1.4, 0xf4efe2);
    g.box(0, 1.02, -0.75, 1.4, 0.35, 1.4, DARK);
    for (const x of [-0.42, 0, 0.42]) for (const z of [-1.05, -0.5]) g.cyl(x, 1.3, z, 0.15, 0.15, 0.85, 6, 0xf2703a).cyl(x, 2.15, z, 0.09, 0, 0.18, 5, 0xf4efe2);
    g.box(0, 2.07, 0.85, 0.34, 0.2, 0.34, 0xffb347, 0, GLOW.always).box(-0.5, 0.75, 1.68, 0.3, 0.18, 0.05, LIGHT, 0, GLOW.lamp).box(0.5, 0.75, 1.68, 0.3, 0.18, 0.05, LIGHT, 0, GLOW.lamp);
  },
  stake: (g) => void g.box(0, 0, 0, 0.13, 1.6, 0.13, WHITE, T).box(0, 1.05, 0, 0.17, 0.2, 0.17, 0xf4efe2).box(0, 1.6, 0, 0.2, 0.1, 0.2, DARK),
  tender: (g) => {
    g.hull(-0.4, 3.2, 1.5, -3.8, 1.4, 3.9, WHITE, T, 0xc9a273).box(0, 1.05, 1.1, 2.0, 1.5, 2.0, 0xf4efe2).box(0, 1.65, 1.2, 2.06, 0.6, 1.9, GLASS).box(0, 2.55, 1.1, 2.3, 0.14, 2.3, DARK).box(0, 2.69, 1.1, 0.3, 0.26, 0.3, 0xffb347, 0, GLOW.always);
    // The winch, and the post that the chain runs over.
    g.roll(0, 1.45, -1.1, 0.5, 1.5, 8, STEEL, 0, true).box(-0.85, 1.05, -1.1, 0.14, 0.9, 0.8, DARK).box(0.85, 1.05, -1.1, 0.14, 0.9, 0.8, DARK);
    g.cyl(0, 1.05, -2.5, 0.22, 0.16, 3.16, 6, 0xf2703a).box(0, 4.2, -2.5, 0.7, 0.24, 0.3, DARK);
  },
  official: (g) => {
    // Long, black and spotless, with two pennants on the bonnet and a small lamp on the roof.
    g.box(0, 0.32, 0, 1.95, 0.56, 5.0, WHITE, T, 0, 0.97).box(0, 0.87, -0.3, 1.68, 0.55, 2.7, GLASS, 0, 0, 0.84, 0.74).box(0, 1.4, -0.3, 1.42, 0.07, 1.96, WHITE, T).box(0, 0.6, 0, 1.96, 0.06, 4.5, 0xd8dade);
    wheels(g, 1.95, 1.6, 0.35);
    g.box(-0.64, 0.52, 2.5, 0.36, 0.15, 0.04, LIGHT, 0, GLOW.lamp).box(0.64, 0.52, 2.5, 0.36, 0.15, 0.04, LIGHT, 0, GLOW.lamp).box(0, 0.64, -2.5, 1.5, 0.1, 0.04, 0xe23b30, 0, GLOW.lamp).box(0, 0.44, 2.5, 0.8, 0.26, 0.05, 0xd8dade);
    for (const s of [-1, 1]) g.box(s * 0.86, 0.88, 2.1, 0.03, 0.5, 0.03, STEEL).box(s * 0.86, 1.2, 1.94, 0.02, 0.18, 0.3, 0xffd23f);
    g.box(-0.4, 1.47, 0.3, 0.2, 0.13, 0.2, 0x4aa3ff, 0, GLOW.always);
  },
  riser: (g) => {
    // Comes out of the ground: concrete, with slanting stripes on both sides and lamps on top.
    g.box(0, 0, 0, 2.2, 0.92, 0.5, WHITE, T);
    for (let k = -2; k <= 2; k++) g.box(k * 0.44, 0.34, 0, 0.2, 0.34, 0.55, 0xd9432f);
    for (const s of [-1, 1]) g.box(s * 0.94, 0.92, 0, 0.14, 0.08, 0.14, 0xffb347, 0, GLOW.always);
  },
  trestle: (g) => {
    // The old one: two legs of wood, one plank, and a lamp that hangs askew.
    for (const s of [-1, 1]) g.box(s * 0.76, 0, 0.18, 0.08, 0.84, 0.08, WOOD).box(s * 0.76, 0, -0.18, 0.08, 0.84, 0.08, WOOD);
    g.box(0, 0.62, 0, 1.86, 0.24, 0.1, WHITE, T);
    for (const x of [-0.6, 0, 0.6]) g.box(x, 0.595, 0, 0.2, 0.29, 0.15, 0xf4efe2);
    g.box(0.5, 0.86, 0, 0.2, 0.26, 0.2, 0xffd23f, 0, GLOW.always);
  },
  zonepost: (g) => {
    // A tall pole that holds one end of the tape, with a no entry sign on both sides and a lamp on top.
    g.box(0, 0, 0, 0.4, 0.16, 0.4, DARK).cyl(0, 0.16, 0, 0.06, 0.06, 4.8, 6, STEEL).box(0, 4.96, 0, 0.18, 0.2, 0.18, 0xffd23f, 0, GLOW.always);
    g.box(0, 2.0, 0, 0.66, 0.66, 0.16, 0xd9432f).box(0, 2.24, 0, 0.46, 0.16, 0.22, 0xf4efe2);
  },
  balloon: (g) => {
    // A basket with somebody in it who leans over with a spyglass, four ropes, and the envelope with a pale belt.
    g.box(0, 0, 0, 0.95, 0.6, 0.95, 0x8a6244).box(0, 0.56, 0, 1.05, 0.09, 1.05, WOOD).box(0, 0.62, 0, 0.36, 0.4, 0.3, DARK).ball(0, 1.16, 0, 0.17, 0.18, 0.17, 0xe0b08c).box(0, 1.27, 0, 0.36, 0.08, 0.36, 0x2b2540).box(0.1, 1.1, 0.3, 0.09, 0.09, 0.42, STEEL);
    for (const x of [-1, 1]) for (const z of [-1, 1]) g.limb(x * 0.46, 0.6, z * 0.46, x * 0.8, 2.3, z * 0.8, 0.03, 0x6b5a45, 0.03);
    g.ball(0, 3.5, 0, 1.68, 1.68, 1.68, WHITE, T).cyl(0, 3.3, 0, 1.7, 1.7, 0.42, 12, 0xf4efe2);
  },
  ambulance: (g) => {
    g.box(0, 0.4, -0.75, 2.05, 2.0, 3.9, 0xf6f2e6).box(0, 0.4, 1.95, 2.0, 0.85, 1.5, 0xf6f2e6).box(0, 1.25, 1.75, 1.9, 0.85, 1.1, GLASS, 0, 0, 0.92, 0.4).box(0, 1.0, -0.75, 2.1, 0.34, 3.95, WHITE, T).box(0, 0.8, 2.0, 2.05, 0.26, 1.46, WHITE, T);
    // A green cross on every side.
    for (const s of [-1, 1]) g.box(s * 1.04, 1.55, -0.9, 0.04, 0.72, 0.24, 0x2f9e6e).box(s * 1.04, 1.79, -0.9, 0.04, 0.24, 0.72, 0x2f9e6e);
    g.box(0, 1.5, -2.72, 0.24, 0.72, 0.04, 0x2f9e6e).box(0, 1.74, -2.72, 0.72, 0.24, 0.04, 0x2f9e6e).box(0, 2.4, 0.9, 1.5, 0.14, 0.4, DARK);
    wheels(g, 2.1, 1.75, 0.4);
    g.box(-0.7, 0.7, 2.74, 0.34, 0.18, 0.04, LIGHT, 0, GLOW.lamp).box(0.7, 0.7, 2.74, 0.34, 0.18, 0.04, LIGHT, 0, GLOW.lamp).box(-0.85, 0.8, -2.74, 0.2, 0.3, 0.04, 0xe23b30, 0, GLOW.lamp).box(0.85, 0.8, -2.74, 0.2, 0.3, 0.04, 0xe23b30, 0, GLOW.lamp);
  },
  police: (g) => {
    g.box(0, 0.32, 0, 1.9, 0.55, 4.6, 0xf6f2e6, 0, 0, 0.96).box(0, 0.5, 0, 1.92, 0.22, 4.4, WHITE, T).box(0, 0.86, -0.15, 1.64, 0.55, 2.6, GLASS, 0, 0, 0.84, 0.7).box(0, 1.38, -0.15, 1.38, 0.07, 1.75, 0xf6f2e6).box(0, 1.45, -0.15, 1.3, 0.1, 0.34, DARK);
    for (let k = 0; k < 6; k++) g.box(k % 2 ? 0.98 : -0.98, 0.52, -1.5 + k * 0.55, 0.04, 0.18, 0.3, 0xf4d35e);
    wheels(g, 1.9, 1.45, 0.34);
    g.box(-0.62, 0.52, 2.3, 0.36, 0.15, 0.04, LIGHT, 0, GLOW.lamp).box(0.62, 0.52, 2.3, 0.36, 0.15, 0.04, LIGHT, 0, GLOW.lamp).box(0, 0.62, -2.3, 1.5, 0.1, 0.04, 0xe23b30, 0, GLOW.lamp);
  },
  engine: (g) => {
    g.box(0, 0.5, 0, 2.3, 0.25, 6.9, DARK).box(0, 0.7, 2.45, 2.45, 1.9, 1.95, WHITE, T).box(0, 1.55, 2.5, 2.5, 0.7, 1.75, GLASS).box(0, 1.5, 3.42, 2.2, 0.8, 0.08, GLASS).box(0, 0.75, -1.05, 2.45, 1.75, 4.8, WHITE, T).box(0, 1.15, -1.05, 2.5, 0.24, 4.85, 0xf6f2e6);
    // Shutters, a ladder on the roof and a hose reel at the back.
    for (const s of [-1, 1]) for (const z of [-2.6, -1.1, 0.4]) g.box(s * 1.23, 1.45, z, 0.04, 0.85, 1.15, 0xc7ccd1);
    for (const x of [-0.42, 0.42]) g.box(x, 2.72, -0.5, 0.1, 0.12, 5.6, 0xe9e6de);
    for (let z = -3; z <= 2; z += 0.7) g.box(0, 2.74, z, 0.84, 0.07, 0.09, 0xe9e6de);
    g.box(-0.42, 2.5, -2.8, 0.12, 0.24, 0.12, DARK).box(0.42, 2.5, -2.8, 0.12, 0.24, 0.12, DARK).roll(0, 1.5, -3.5, 0.42, 0.9, 8, 0xf4d35e, 0, true).box(0, 2.6, 2.9, 1.7, 0.12, 0.36, DARK);
    wheels(g, 2.5, 2.2, 0.5);
    g.box(-0.9, 0.85, 3.45, 0.36, 0.2, 0.04, LIGHT, 0, GLOW.lamp).box(0.9, 0.85, 3.45, 0.36, 0.2, 0.04, LIGHT, 0, GLOW.lamp);
  },
};

/** The body of the helicopter, without its rotor. The middle of the cabin is at height y. */
export function craft(g: Geo, y: number): Geo {
  g.ball(0, y, 0.6, 1.5, 1.4, 2.2, 0xf08a2c).box(0, y + 0.1, 1.7, 1.9, 1.0, 1.4, GLASS, 0, 0, 0.7, 0.5).box(0, y + 0.2, -3.2, 0.5, 0.6, 4.6, 0xf08a2c, 0, 0, 0.8).box(0, y + 0.5, -5.4, 0.2, 1.8, 0.9, 0xf4efe2);
  return g.box(-1.1, y - 1.9, 0.4, 0.14, 0.14, 3.6, DARK).box(1.1, y - 1.9, 0.4, 0.14, 0.14, 3.6, DARK).box(0, y + 1.3, 0.3, 0.2, 0.6, 0.2, DARK).box(0, y - 1.4, 0.6, 1.6, 0.4, 1.6, DARK);
}

/** Where the two rotors of the carrier sit, seen from its middle. */
export const CARRIER_ROTORS = [
  [0, 2.5, 3.9],
  [0, 3.1, -4.1],
] as const;

/** The heavy one that brings the cork: long, two rotors, in the colours of an emergency. */
export function carrier(g: Geo, y: number): Geo {
  g.box(0, y - 1.3, -0.3, 2.9, 2.6, 8.6, 0xb8324a, 0, 0, 0.82, 0.96).box(0, y - 0.2, 4.4, 2.5, 1.5, 1.5, GLASS, 0, 0, 0.7, 0.5).box(0, y - 1.2, 4.5, 2.6, 1.0, 1.4, 0xb8324a, 0, 0, 1, 0.8);
  for (let k = -3; k <= 2; k += 1) g.box(0, y - 0.35, k * 1.25 - 0.1, 2.94, 0.5, 0.5, k % 2 ? DARK : 0xffd23f);
  for (const [x, up, z] of CARRIER_ROTORS) g.box(x, y + 1.2, z, 1.2, up - 1.3, 1.6, 0x8c2238, 0, 0, 0.6);
  for (const s of [-1, 1]) g.box(s * 1.75, y - 1.4, -1.6, 0.7, 0.8, 3.4, STEEL).box(s * 1.2, y - 2.1, 2.6, 0.4, 0.8, 0.8, TYRE).box(s * 1.2, y - 2.1, -3.4, 0.4, 0.8, 0.8, TYRE);
  return g.box(0, y - 1.0, 5.3, 0.5, 0.3, 0.2, 0xffd23f, 0, GLOW.always);
}

const GRIMY: ReadonlySet<Category> = new Set<Category>(['vehicles', 'rail', 'civic']);

/**
 * Trees, and the height in metres from which their crown begins: all that is higher opens around the hole, what
 * stands lower is the trunk and stays, so that one knows what is there to be eaten.
 */
export const CROWNS: Partial<Record<ArchKey, number>> = {
  tree: 1.8,
  pine: 1.05,
  poplar: 0.95,
  bigtree: 2.6,
  balltree: 1.9,
  appletree: 1,
  magnolia: 1.65,
  ficus: 3.4,
  clipfig: 1.35,
  datepalm: 6.6,
  fanpalm: 1,
  jacaranda: 3.1,
  banyan: 2.2,
  greatfig: 2.4,
  columnpine: 3.6,
  podocarp: 3.5,
  yuletree: 1.35,
  planetree: 5,
  darktree: 3.35,
  evergreen: 2.5,
  umbrellapine: 8.5,
  yucca: 2.05,
  youngtree: 2.1,
  olive: 1.4,
  cypress: 0.85,
};
/** What the last number of `aSee` says of a vertex of a crown. It is a tree, which takes all the snow there is, as with 100. */
export const CROWN = 101;
/** The same of the trunk of a tree: what looms at the camera goes, but the trunk only where it hides the hole. */
export const STEM = 99;

export function buildModel(key: ArchKey): { geometry: BufferGeometry; triangles: number; veil: Veil } {
  const g = new Geo();
  g.grimy = GRIMY.has(ARCH[key].cat) && !AFLOAT.has(key);
  MODELS[key](g);
  const geometry = g.build();
  const position = geometry.getAttribute('position') as BufferAttribute;
  const veil = measureVeil(position.array);
  const { need, cat } = ARCH[key];
  // What the hole can swallow falls in and needs no opening; a building needs one until then.
  // Something wide that lies flat, like a ramp, hides nothing behind it.
  veil.over = Math.min(veil.over, need);
  if (veil.porthole === Infinity && ARCH[key].h > 2) veil.behind = Math.max(veil.behind, need);
  // The first three are the same for every vertex. In steps of 0.1 m, which leaves 25.5 for "always".
  const see = new Uint8Array(position.count * 4);
  const steps = [veil.behind, veil.over, veil.porthole].map((r) => Math.min(255, Math.round(r * 10)));
  // Last, how much snow settles on it, in percent. People shake it off, and so does the Department.
  // Roofs are warm, so a little of their colour comes through. What is above 100 grows and is cut.
  const snow = snowOn(key, geometry, cat === 'people' || cat === 'civic' ? 0 : cat === 'buildings' ? 80 : CROPS.has(key) ? 200 : 100);
  for (let i = 0; i < position.count; i++) {
    see.set(steps, i * 4);
    see[i * 4 + 3] = snow[i]!;
  }
  const base = CROWNS[key];
  if (base !== undefined) {
    veil.crown = true;
    for (let i = 0; i < position.count; i += 3) {
      const low = Math.min(position.getY(i), position.getY(i + 1), position.getY(i + 2)) < base - 1e-5;
      const mark = !low || g.aloft.some(([from, to]) => i >= from && i < to) ? CROWN : STEM;
      for (let k = i; k < i + 3; k++) see[k * 4 + 3] = mark;
    }
  }
  geometry.setAttribute('aSee', new BufferAttribute(see, 4, false));
  return { geometry, triangles: g.triangles, veil };
}
