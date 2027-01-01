/**
 * The ground of one chunk, cut out of the plan. Everything is made of convex pieces that are
 * clipped at the border of the chunk, so neighbours fit together without knowing each other.
 */
import { cos, hypot, sin } from '../../core/exact';
import { CROSS, ISLE, LANESIDE, PLATFORM, RAISED, REACHED, SLIM, SWING, TRACKSIDE, ZEBRA, edge, longOf, pathAt, reachOf, swung, type Bay } from './bays';
import { boxAt, boxFrom } from './waiting';
import type { Area } from './face';
import { FLARE, atEnd, spot, walkOf, type Drive } from './drives';
import type { Item } from './fill';
import { NODE } from '../terrain';
import { EDGE } from './goods';
import { SLOPE, docks, type Deck } from './land';
import { ROADS, wheeled, type Block, type Line, type Node } from './net';
import { along, away, dist, lengthOf, offset, reversed, slice, triangles, type Pts } from './shape';
import { BOARDS, LOOK, PAINT, bed, detail, duct, knot, look, loose, pave, ramps, ruts, signs, stamp, thresholds, type Frame } from './paving';
import { TRACK as RAILBED, laneFor, mixed, type Lane as Strip } from './profile';
import { rankOf } from './ranks';
import { first, reach } from './routes';
import { aside, courses, type Course, type Gate } from './yards';
import { opens } from './earth';
import { AISLE, BACK, KERB as EDGING, LEAVES, LOT, NARROW, OUT, TERRACE, THROUGH, at, house, lane as through, places } from './rest';
import { half } from './spans';
import { inner, round, turning, WALK, clearance, junction, type Arm, type Junction } from './streets';
import { GAUGE, PLANTED, bends, crossover, kerbed, planted, railed, terminus, trackAt, tracks, type TramStop } from './tracks';

/** Added to a surface, and to the corners of a drift: here lies snow in every season. */
export const SNOWED = 16;
/** Added to the corners of a drift that is none: here that snow runs out, and the grass shows in patches. */
export const THAW = 32;
/** So many metres before the end of the village it begins to do so. */
const THAWED = 7;
// Turf is grass that somebody keeps clear of snow. The next number is the slush, see drape.ts.
export const SURFACE = { plain: 0, loose: 1, grass: 2, asphalt: 3, paving: 4, ballast: 5, cobble: 6, concrete: 7, wild: 8, turf: 9, snowyGrass: 18, snowyTrail: 19, snowyCobble: 22 } as const;
export type Surface = (typeof SURFACE)[keyof typeof SURFACE];

/**
 * What lies on what, from the bottom up. Two surfaces that look different and can cover the same
 * place need a layer each, in whole numbers. Asphalt lies over dirt wherever they meet. `rut`, `slab`
 * and `top` are what is seen of a dirt road, a pavement and a street outside of the junctions, see paving.ts.
 */
export const LAYER = { block: 0, river: 1, skirt: 2, yard: 3, verge: 4, climb: 5, shoulder: 6, lane: 7, rut: 8, walk: 9, slab: 10, drop: 11, pit: 12, ballast: 13, weeds: 14, bed: 15, sleeper: 16, turnout: 17, foot: 18, road: 19, top: 20, patch: 21, strip: 22, stamp: 23, mark: 24, rail: 25 } as const;
/** How many there are. Shadows and signs on the ground lie above all of them. */
export const LAYERS = Object.keys(LAYER).length;
/** Above this one there are only lines and rails. */
export const STRIP = LAYER.strip;

/** Slush lies over the ends of the zebra stripes. */
export const SLUSH_LAYER = LAYER.mark + 0.5;
/** Metres after which the patterns along a line begin again. All joints and cracks in street.ts fit into it. */
export const REPEAT = 225;

/** Width of the slush on the road, and how far it lies over the kerb, so that no line shows between them. */
const PLOUGHED = 1.25;
const KERB = 0.15;

export const ASPHALT = 0x616367;
const MARKING = 0xf3efe2;
/** Paving of a promenade: under its rails and before its shops. Metres that such a field is long, and from the middle to a zebra across a side street. */
const PALE = 0xc9c5b9;
const WHITISH = 0xdedcd4;
const FIELD = 9;
const ZEBRAS = 7;
const YELLOW = 0xf0c04a;
const WARNING = 0xd9483b;
/** Length of one piece of the line around a city. */
const DASH = 2.5;
export const PAVING = 0xd8d0c0;
const WATER = 0x2f94a3;
const SAND = 0xead9a8;
const STONE = 0xcfc9bb;
const WALL = 0xa49c8c;
const GIRDER = 0x8d8a86;
const BED = 0xb9ab7c;
export const TRACK = 0xb59f7c;
const RAILS = 0xd8dbe0;
export const LAWN = 0x87a765;
/** The setts between the tracks of a real city. */
const STONES = 0x8e8981;
/** Paths for cycles, and the lane of the buses. */
export const CYCLING = 0xb0584a;
const BUSES = 0x8a7a5e;
/** Coloured lanes end where the gutter begins. */
const GUTTER = 0.35;
/** Where a path for cycles is as high as the pavement, the slope up to it, the edge of a kerb, and slabs that one feels under the feet. */
const LEVEL = 0xc98d78;
const RAMP = 0x9a4c40;
const CURB = 0xe6e1d4;
const TACTILE = 0xe3c469;
/** Beside a platform: the rubber under it, and the grey blue ribs in the pavement. */
const BASE = 0x3a3e47;
const GUIDE = 0x8494a6;

const GROUND: Record<Area, readonly [Surface, readonly number[]]> = {
  water: [SURFACE.loose, [WATER]],
  suburbs: [SURFACE.grass, [0x8fb56a, 0x87b066, 0x98ba6c]],
  oldtown: [SURFACE.cobble, [0xcfb691, 0xc9ae8a, 0xd4bd9b]],
  park: [SURFACE.grass, [0x76ad5c, 0x7db262]],
  downtown: [SURFACE.paving, [0xb4bcc6, 0xbcc0c4, 0xadb8c2]],
  harbour: [SURFACE.concrete, [0xc2bba9, 0xbab4a4]],
  industrial: [SURFACE.concrete, [0xa99f8d, 0xb0a593]],
  village: [SURFACE.grass, [0x9dba68, 0x93b565]],
  fields: [SURFACE.grass, [0xd9c56a, 0xb9c25c, 0x93b257, 0xc8a659, 0xa7bb63, 0xdfd083]],
  forest: [SURFACE.grass, [0x5d9150, 0x578a4e]],
  meadow: [SURFACE.grass, [0x9dc068, 0xa8c66f]],
  shore: [SURFACE.grass, [0xa9c274]],
  beach: [SURFACE.loose, [SAND, 0xe6d3a0]],
  fishing: [SURFACE.cobble, [0xc9bda3, 0xc2b79f]],
  mountain: [SURFACE.wild, [0x86a95f]],
  food: [SURFACE.cobble, [0xdcc3a0, 0xd6b995, 0xe0c9a8]],
  camping: [SURFACE.grass, [0x86b45e, 0x7fae5a]],
  power: [SURFACE.grass, [0xa3b46a, 0x9aad66]],
  wind: [SURFACE.grass, [0xa9bf6e, 0xa2b968]],
  solar: [SURFACE.grass, [0xa3b86a, 0x9cb266]],
  landfill: [SURFACE.grass, [0xaeae6c, 0xa5a768]],
  site: [SURFACE.paving, [0xb4bcc6, 0xadb8c2]],
  hospital: [SURFACE.grass, [0x8fb56a, 0x98ba6c]],
  precinct: [SURFACE.grass, [0x8fb56a, 0x87b066]],
  firestation: [SURFACE.grass, [0x8fb56a, 0x98ba6c]],
  prison: [SURFACE.grass, [0xb3b86e, 0xabb269]],
  school: [SURFACE.grass, [0x8fb56a, 0x87b066]],
  sports: [SURFACE.grass, [0x87b066, 0x8fb56a]],
  cemetery: [SURFACE.grass, [0x7fa860, 0x86ad64]],
  airfield: [SURFACE.grass, [0x9dc068, 0xa8c66f]],
  walled: [SURFACE.cobble, [0xcdb48c, 0xc6ad86]],
  alpine: [SURFACE.grass, [0x8cbf62, 0x94c468]],
  yule: [SURFACE.snowyGrass, [0x9dba68, 0x93b565]],
  dam: [SURFACE.grass, [0x9bb56a, 0x93ae63]],
  funfair: [SURFACE.grass, [0x93bd66, 0x9bc46d]],
  launch: [SURFACE.grass, [0x9ab865, 0xa2be6b]],
  mall: [SURFACE.grass, [0x93b866, 0x9bbf6c]],
  bureau: [SURFACE.paving, [0xb9b0a2]],
  branch: [SURFACE.grass, [0x93b866, 0x9bbf6c]],
  stadium: [SURFACE.grass, [0x86bd5c, 0x8fc264]],
  zoo: [SURFACE.grass, [0x86bd5c, 0x8fc264]],
};

export class Painter {
  /**
   * One convex piece after the other: number of corners, layer, surface, colour, 1 if it stays
   * above water where the land does not, then x and z of every corner from the corner of the
   * chunk, in the order that is seen from above.
   */
  readonly polys: number[] = [];
  /**
   * Pieces that look like more than their colour, in the order of `polys`: where the piece starts in
   * that list, a place from the corner of the chunk, the direction of the first coordinate there, its
   * value, 1 or -1 for the side to which the second one grows, half of the width, and the look.
   */
  readonly frames: number[] = [];
  /** Metres that the green between two lanes has at least. Shorter ones are left out. */
  green = 0;
  /** See Tile. */
  readonly walls: number[] = [];
  /**
   * Slush along the kerbs, only drawn in snow. One convex piece after the other: number of
   * corners, then a, b and c, which give the thickness a * x + b * z + c, then the corners.
   * With SNOWED added to the number of corners it is there in every season. With THAW instead it is
   * grass that shows through such snow, and the thickness is how much of it.
   */
  readonly drifts: number[] = [];
  /** Do the next pieces stay on level 0 above the water? */
  deck = false;

  constructor(
    private readonly x0: number,
    private readonly z0: number,
    private readonly size: number,
  ) {}

  /**
   * A convex piece cut along the squares of the land. `low` tells for the middle of a square
   * whether the piece follows the land there, down to the water, or stays on level 0.
   */
  squares(p: Pts, layer: number, surface: Surface, colour: number, low: (x: number, z: number) => boolean): void {
    const { x0, z0, size } = this;
    let lx = Infinity;
    let hx = -Infinity;
    let lz = Infinity;
    let hz = -Infinity;
    for (let k = 0; k < p.length; k += 2) {
      lx = Math.min(lx, p[k]! - x0);
      hx = Math.max(hx, p[k]! - x0);
      lz = Math.min(lz, p[k + 1]! - z0);
      hz = Math.max(hz, p[k + 1]! - z0);
    }
    const local = p.map((v, k) => v - (k % 2 ? z0 : x0));
    const was = this.deck;
    for (let i = Math.max(0, Math.floor(lx / NODE)); i * NODE < Math.min(size, hx); i++) {
      const strip = clip(clip(local, 0, 1, i * NODE), 0, -1, (i + 1) * NODE);
      if (strip.length < 6) continue;
      for (let j = Math.max(0, Math.floor(lz / NODE)); j * NODE < Math.min(size, hz); j++) {
        const q = clip(clip(strip, 1, 1, j * NODE), 1, -1, (j + 1) * NODE);
        if (q.length < 6) continue;
        this.deck = !low(x0 + (i + 0.5) * NODE, z0 + (j + 0.5) * NODE);
        this.piece(q.map((v, k) => v + (k % 2 ? z0 : x0)), layer, surface, colour);
      }
    }
    this.deck = was;
  }

  /** A convex piece in world coordinates, in any order. */
  piece(p: Pts, layer: number, surface: Surface, colour: number, frame = layer === LAYER.mark && colour === MARKING ? PAINT : undefined): void {
    const q = this.crop(p);
    if (!q) return;
    if (frame) {
      const x = frame.x - this.x0;
      const z = frame.z - this.z0;
      // Every pattern along a road repeats after so many metres, and small numbers keep their digits.
      const u = frame.u + (q[0]! - x) * frame.ux + (q[1]! - z) * frame.uz;
      // What is measured from its own middle begins a little before 0 and has to stay there.
      this.frames.push(this.polys.length, x, z, frame.ux, frame.uz, frame.u - Math.floor((u + 12) / REPEAT) * REPEAT, frame.side, frame.wide, frame.look);
    }
    this.polys.push(q.length / 2, layer, surface, colour, this.deck ? 1 : 0);
    for (const c of q) this.polys.push(c);
  }

  /** Where the plough leaves its slush: a strip along a line, thick at the kerb and thin towards the road. `side` is 1 on the right. */
  slush(p: Pts, half: number, side: number, snowed = 0): void {
    const a = offset(p, side * half);
    const b = offset(p, side * (half + KERB));
    const c = offset(p, side * (half - PLOUGHED));
    for (let k = 2; k < a.length; k += 2) {
      const ax = a[k - 2]!;
      const az = a[k - 1]!;
      const dx = a[k]! - ax;
      const dz = a[k + 1]! - az;
      const d = Math.sqrt(dx * dx + dz * dz) || 1;
      const q = this.crop([b[k - 2]!, b[k - 1]!, b[k]!, b[k + 1]!, c[k]!, c[k + 1]!, c[k - 2]!, c[k - 1]!]);
      if (!q) continue;
      const nx = (-dz / d) * (side / PLOUGHED);
      const nz = (dx / d) * (side / PLOUGHED);
      this.drifts.push(q.length / 2 + snowed, nx, nz, 1 - nx * (ax - this.x0) - nz * (az - this.z0));
      for (const v of q) this.drifts.push(v);
    }
  }

  /** Snow that lies in every season runs out here: from all of it THAWED metres inside to none at the line through (ax, az), `half` metres from its middle. (nx, nz) points inwards. */
  thaw(p: Pts, ax: number, az: number, nx: number, nz: number, half: number): void {
    const q = this.crop(p);
    if (!q) return;
    this.drifts.push(q.length / 2 + THAW, -nx / THAWED, -nz / THAWED, 1 + (nx * (ax - this.x0) + nz * (az - this.z0) + half) / THAWED);
    for (const v of q) this.drifts.push(v);
  }

  /** The part of a convex piece inside the square, from its corner, in the order that is seen from above. */
  private crop(p: Pts): Pts | null {
    const { x0, z0, size } = this;
    let lx = Infinity;
    let hx = -Infinity;
    let lz = Infinity;
    let hz = -Infinity;
    let q: Pts = [];
    for (let k = 0; k < p.length; k += 2) {
      const x = p[k]! - x0;
      const z = p[k + 1]! - z0;
      q.push(x, z);
      if (x < lx) lx = x;
      if (x > hx) hx = x;
      if (z < lz) lz = z;
      if (z > hz) hz = z;
    }
    if (hx <= 0 || hz <= 0 || lx >= size || lz >= size) return null;
    if (lx < 0) q = clip(q, 0, 1, 0);
    if (hx > size) q = clip(q, 0, -1, size);
    if (lz < 0) q = clip(q, 1, 1, 0);
    if (hz > size) q = clip(q, 1, -1, size);
    if (q.length < 6) return null;
    let area = 0;
    for (let k = 2; k + 2 < q.length; k += 2) area += (q[k]! - q[0]!) * (q[k + 3]! - q[1]!) - (q[k + 2]! - q[0]!) * (q[k + 1]! - q[1]!);
    if (area < 0.002 && area > -0.002) return null;
    return area > 0 ? reversed(q) : q;
  }

  /** A wall from the level of the roads down to `bottom`, seen from the right hand side of its way. */
  wall(ax: number, az: number, bx: number, bz: number, bottom: number, colour: number): void {
    const { x0, z0, size } = this;
    let t0 = 0;
    let t1 = 1;
    for (const [p, d] of [
      [ax - x0, bx - ax],
      [az - z0, bz - az],
    ] as const) {
      if (d === 0) {
        if (p < 0 || p >= size) return;
        continue;
      }
      const a = -p / d;
      const b = (size - p) / d;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (t1 - t0 < 1e-6) return;
    const x = ax - x0;
    const z = az - z0;
    this.walls.push(x + (bx - ax) * t0, z + (bz - az) * t0, x + (bx - ax) * t1, z + (bz - az) * t1, bottom, colour);
  }

  /**
   * A ribbon between two distances from a line. With `dress` it gets a frame that runs along the line: `u` is
   * the first coordinate at its start, and the second one is 0 at the distance `from`.
   */
  ribbon(p: Pts, from: number, to: number, layer: number, surface: Surface, colour: number, dress?: { wide: number; look: number; u?: number; from?: number; side?: 1 | -1 }): void {
    const a = offset(p, from);
    const b = offset(p, to);
    let u = dress?.u ?? 0;
    for (let k = 2; k < a.length; k += 2) {
      let frame: Frame | undefined;
      if (dress) {
        const [x, z] = [p[k - 2]!, p[k - 1]!];
        const dx = p[k]! - x;
        const dz = p[k + 1]! - z;
        const d = Math.sqrt(dx * dx + dz * dz) || 1;
        const by = (dress.from ?? 0) / d;
        frame = { x: x - dz * by, z: z + dx * by, ux: dx / d, uz: dz / d, u, side: dress.side ?? 1, wide: dress.wide, look: dress.look };
        u += d;
      }
      this.piece([a[k - 2]!, a[k - 1]!, a[k]!, a[k + 1]!, b[k]!, b[k + 1]!, b[k - 2]!, b[k - 1]!], layer, surface, colour, frame);
    }
  }

  /** Is this place in the square, or at most `by` metres outside? */
  near(x: number, z: number, by: number): boolean {
    return x > this.x0 - by && x < this.x0 + this.size + by && z > this.z0 - by && z < this.z0 + this.size + by;
  }

  disc(x: number, z: number, r: number, layer: number, surface: Surface, colour: number): void {
    const p: Pts = [];
    for (const [c, s] of ROUND) p.push(x + c * r, z + s * r);
    this.piece(p, layer, surface, colour);
  }
}

const ROUND: readonly (readonly [number, number])[] = Array.from({ length: 16 }, (_, k) => [cos((k * Math.PI) / 8), sin((k * Math.PI) / 8)] as const);

/** Keeps what lies on one side of `limit`: above it when sign is 1, below it when it is -1. */
function clip(p: Pts, axis: 0 | 1, sign: 1 | -1, limit: number): Pts {
  const out: Pts = [];
  const n = p.length;
  const l = -sign * limit;
  for (let k = 0; k < n; k += 2) {
    const j = k + 2 === n ? 0 : k + 2;
    const a = sign * p[k + axis]! + l;
    const b = sign * p[j + axis]! + l;
    if (a >= 0) out.push(p[k]!, p[k + 1]!);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      const x = p[k]! + (p[j]! - p[k]!) * t;
      const z = p[k + 1]! + (p[j + 1]! - p[k + 1]!) * t;
      // Exactly on the border, so that neighbours share it.
      if (axis === 0) out.push(limit, z);
      else out.push(x, limit);
    }
  }
  return out;
}

const cuts = new WeakMap<Block, number[]>();

function trianglesOf(b: Block): number[] {
  let t = cuts.get(b);
  if (!t) cuts.set(b, (t = triangles(b.pts)));
  return t;
}

export function paintBlock(g: Painter, b: Block, area: Area): void {
  const [surface, colours] = GROUND[area];
  g.deck = docks(area);
  const colour = colours[b.id % colours.length]!;
  const t = trianglesOf(b);
  const { pts } = b;
  // A quay is a wall, the bank of a river in town is a slope.
  const rivers = g.deck ? b.ring.filter((s) => s.line.kind === 'river').map((s) => s.line) : [];
  const quays = rivers.length > 0 ? b.ring.filter((s) => s.line.kind === 'shore').map((s) => s.line) : [];
  const low = (x: number, z: number): boolean => rivers.some((r) => {
    const d = away(r.pts, x, z) - r.half;
    return d < SLOPE && !quays.some((q) => away(q.pts, x, z) < d);
  });
  for (let k = 0; k < t.length; k += 3) {
    const p = t[k]! * 2;
    const q = t[k + 1]! * 2;
    const r = t[k + 2]! * 2;
    const piece = [pts[p]!, pts[p + 1]!, pts[q]!, pts[q + 1]!, pts[r]!, pts[r + 1]!];
    if (rivers.length > 0) g.squares(piece, LAYER.block, surface, colour, low);
    else g.piece(piece, LAYER.block, surface, colour);
    if (area === 'yule') for (const s of b.ring) if (thaws(b, s.line)) thaw(g, piece, s.line, s.ahead);
  }
}

/** Does the snow of Christmas end at this line? A street has its pavement in between, and water its bank. */
function thaws(b: Block, l: Line): boolean {
  if (paved(l) || l.kind === 'river' || l.kind === 'shore') return false;
  return !(l.right === b ? l.left : l.right)?.festive;
}

/** Lets the snow run out over the last metres of one triangle of a block, towards one of its sides. */
function thaw(g: Painter, piece: Pts, l: Line, ahead: boolean): void {
  const p = ahead ? l.pts : reversed(l.pts);
  for (let k = 2; k < p.length; k += 2) {
    const [ax, az] = [p[k - 2]!, p[k - 1]!];
    if (!g.near(ax, az, l.length + THAWED)) continue;
    const long = Math.sqrt((p[k]! - ax) * (p[k]! - ax) + (p[k + 1]! - az) * (p[k + 1]! - az)) || 1;
    const [ux, uz] = [(p[k]! - ax) / long, (p[k + 1]! - az) / long];
    // The block is on the right. At its corners the strips reach over each other, in a bend only a little.
    const from = k === 2 ? THAWED : 1;
    const to = long + (k + 2 === p.length ? THAWED : 1);
    let q = beyond(piece, -uz, ux, az * ux - ax * uz + l.half);
    q = beyond(q, uz, -ux, ax * uz - az * ux - l.half - THAWED);
    q = beyond(q, ux, uz, ax * ux + az * uz - from);
    q = beyond(q, -ux, -uz, -(ax * ux + az * uz) - to);
    if (q.length >= 6) g.thaw(q, ax, az, -uz, ux, l.half);
  }
}

/** Keeps the part of a convex piece where a * x + b * z is at least `limit`. */
function beyond(p: Pts, a: number, b: number, limit: number): Pts {
  const out: Pts = [];
  const n = p.length;
  for (let k = 0; k < n; k += 2) {
    const j = k + 2 === n ? 0 : k + 2;
    const u = a * p[k]! + b * p[k + 1]! - limit;
    const v = a * p[j]! + b * p[j + 1]! - limit;
    if (u >= 0) out.push(p[k]!, p[k + 1]!);
    if (u >= 0 !== v >= 0) {
      const t = u / (u - v);
      out.push(p[k]! + (p[j]! - p[k]!) * t, p[k + 1]! + (p[j + 1]! - p[k + 1]!) * t);
    }
  }
  return out;
}

/** Lanes, car parks, squares and lawns of what is laid out as a whole, and lanes in a harbour. Call right after the block. */
export function paintPads(g: Painter, pads: readonly { pts: Pts; surface: Surface; colour: number; layer: 0 | 1 | 2 | 3 | 4 | 5 }[], heaps: readonly { pts: Pts; side: 1 | -1 }[] = [], deck = false): void {
  g.deck = deck;
  for (const p of pads) g.piece(p.pts, [LAYER.river, LAYER.yard, LAYER.verge, LAYER.mark, LAYER.drop, LAYER.pit][p.layer]!, p.surface, p.colour);
  // Only up to the line: a heap to both sides of it must not lie over itself.
  for (const h of heaps) g.slush(h.pts, -KERB, h.side, SNOWED);
}

/** Is there a town around, with pavements, crossings and lights? */
export function paved(l: Line): boolean {
  return l.kind === 'link' || l.kind === 'street';
}

export const OPEN_LAND: ReadonlySet<Area> = new Set<Area>(['fields', 'forest', 'meadow', 'mountain']);
/** Does nobody live on this side of a road between two places? Then it has a verge instead of a pavement. */
export const verge = (l: Line, area: Area): boolean => l.kind === 'link' && OPEN_LAND.has(area);

/** Is there a pavement round this place? Not where a road only goes on between fields, nor where all that meet there have a verge. */
function walked(roads: readonly Line[], areaOf: (b: Block | null) => Area): boolean {
  let open = 0;
  let sides = 0;
  for (const l of roads) {
    if (!paved(l)) continue;
    for (const b of [l.right, l.left]) {
      sides++;
      if (b && verge(l, areaOf(b))) open++;
    }
  }
  return roads.length > 2 ? open < sides : open === 0;
}

/** From the middle of a motorway: where the asphalt of a carriageway begins and ends, and the lines on it. */
export const TARMAC = [0.9, 12.3] as const;
const EDGES = [1.25, 8.75] as const;
const BETWEEN = 5.05;
/** Metres of the road inside a tunnel that show from outside. */
const SEEN = 9;

/** Two carriageways on their dam. Where the dam leaves a gap the bridge has its own. */
function paintFast(g: Painter, l: Line): void {
  if (l.tunnel) {
    // As far as one can see into it.
    for (const n of [l.a, l.b]) {
      if (!opens(n)) continue;
      const p = n === l.a ? slice(l.pts, 0, SEEN) : slice(l.pts, l.length - SEEN, l.length);
      for (const side of [-1, 1]) g.ribbon(p, side * TARMAC[0], side * TARMAC[1], LAYER.road, SURFACE.asphalt, ASPHALT);
    }
    return;
  }
  const [a, b] = [half(l, true)?.end ?? 0, half(l, false)?.end ?? 0];
  if (l.length - a - b < 1) return;
  if (l.service) paintService(g, l);
  const p = slice(l.pts, a, l.length - b);
  // A little longer where the next piece begins, which may point another way.
  const wide = p.slice();
  const n = p.length;
  for (const [k, q, more] of [[0, 2, a], [n - 2, n - 4, b]] as const) {
    if (more > 0) continue;
    const d = dist(p[q]!, p[q + 1]!, p[k]!, p[k + 1]!);
    wide[k] = p[k]! + (p[k]! - p[q]!) / d;
    wide[k + 1] = p[k + 1]! + (p[k + 1]! - p[q + 1]!) / d;
  }
  g.ribbon(wide, -TARMAC[0], TARMAC[0], LAYER.road, SURFACE.concrete, STONE);
  for (const side of [-1, 1]) {
    g.ribbon(wide, side * TARMAC[0], side * TARMAC[1], LAYER.road, SURFACE.asphalt, ASPHALT);
    for (const o of EDGES) g.ribbon(p, side * (o - 0.1), side * (o + 0.1), LAYER.mark, SURFACE.plain, MARKING);
  }
  // As far apart as on a bridge, more or less: so many that the last one is as far from the end as the first.
  const open = l.length - a - b;
  const dashes = Math.max(1, Math.round(open / 10));
  for (let k = 0; k < dashes && open > 5; k++) {
    const [x, z, dx, dz] = along(l.pts, a + ((k + 0.5) * open) / dashes - 2);
    for (const side of [-1, 1]) bar(g, x, z, dx, dz, 0, 4, side * BETWEEN - 0.08, side * BETWEEN + 0.08);
  }
}

/** A service area on each side: both lanes, the spaces between them, and the pavement around the house. */
function paintService(g: Painter, l: Line): void {
  const [u0, u1, o0, o1] = LOT;
  for (const side of [-1, 1]) {
    const row = (from: number, to: number): Pts => slice(l.pts, l.length / 2 + (side > 0 ? from : -to), l.length / 2 + (side > 0 ? to : -from));
    g.ribbon(through(l, side, TARMAC[1] - 1.8), -2.4, 2.4, LAYER.lane, SURFACE.asphalt, ASPHALT);
    g.ribbon(row(u0, u1), side * o0, side * (EDGING + 0.2), LAYER.lane, SURFACE.asphalt, ASPHALT);
    // A pavement as long as the house and its terrace.
    const h = house(l, side);
    const [a, b] = [Math.min(h.mid - h.half, h.mid + h.half, h.end + h.t * TERRACE), Math.max(h.mid - h.half, h.mid + h.half, h.end + h.t * TERRACE)];
    g.ribbon(row(a - 4, b + 4), side * EDGING, side * o1, LAYER.walk, SURFACE.concrete, PAVING);
    const [c, d] = h.t > 0 ? [h.end, h.end + TERRACE] : [h.end - TERRACE, h.end];
    g.ribbon(row(c, d), side * 37, side * (o1 - 2), LAYER.slab, SURFACE.concrete, h.grand ? 0xe2c9a0 : 0xd9b48c);
    const mark = (u: number, o: number, fu: number, fo: number, s0: number, s1: number, p0: number, p1: number): void => {
      const [x, z, dx, dz] = at(l, side, u, o);
      bar(g, x, z, dx * fu - dz * fo, dz * fu + dx * fo, s0, s1, p0, p1);
    };
    // Lines between the spaces, one more than there are of them.
    const spaces = places(l, side);
    for (const kind of ['car', 'lorry'] as const) {
      const all = spaces.filter((q) => q.kind === kind);
      const [half, wide] = kind === 'car' ? [2.6, 1.45] : [5.2, 2];
      all.forEach((q, k) => {
        mark(q.u, q.o, q.fu, q.fo, -half, half, wide - 0.06, wide + 0.06);
        if (k === all.length - 1) mark(q.u, q.o, q.fu, q.fo, -half, half, -wide - 0.06, -wide + 0.06);
      });
    }
    // Over the second lane to the terrace, for those on foot.
    for (let o = LEAVES - NARROW + 0.4; o < LEAVES + NARROW; o += 0.9) mark(h.end + h.t * AISLE, o, 1, 0, -1.6, 1.6, -0.22, 0.22);
    // An arrow at the beginning of each lane says where it goes.
    for (const [u, o] of [[-60, THROUGH], [-20, THROUGH], [-20, LEAVES], [40, LEAVES]] as const) {
      mark(u, o, 1, 0, -1.4, 0.6, -0.1, 0.1);
      for (const f of [-1, 1]) mark(u + 0.75, o + f * 0.32, 0.76, -f * 0.65, -0.55, 0.55, -0.1, 0.1);
    }
  }
  // The edge of the road is broken where one leaves it and comes back.
  for (const side of [-1, 1]) {
    for (const [a, b] of [OUT, BACK]) {
      for (let s = a + 2; s < b - 20; s += 6) {
        const [x, z, dx, dz] = along(l.pts, side > 0 ? s : l.length - s);
        bar(g, x, z, dx, dz, -1.2, 1.2, side * 12.1 - 0.1, side * 12.1 + 0.1);
      }
    }
  }
}

/** One lane. It comes out of the hard shoulder of the motorway, so it ends where that begins. */
function paintRamp(g: Painter, l: Line): void {
  g.ribbon(l.pts, -RAMP_LANE, RAMP_LANE, LAYER.lane, SURFACE.asphalt, ASPHALT);
  // The border of a field may cut it in two. There the lines go on.
  const [from, to] = [l.a, l.b].map((n) => (n.lines.some((q) => q.kind === 'fast') ? RAMP_TAPER : n.lines.some((q) => q.kind === 'link') ? 6 : 0)) as [number, number];
  if (l.length - from - to < 1) return;
  const p = slice(l.pts, from, l.length - to);
  for (const side of [-1, 1]) g.ribbon(p, side * (RAMP_LANE - 0.35), side * (RAMP_LANE - 0.2), LAYER.mark, SURFACE.plain, MARKING);
}
/** Half of the asphalt of a ramp, and the metres at the motorway where it has no lines of its own. */
const RAMP_LANE = 2.6;
const RAMP_TAPER = 70;

/** `drives` are the ways into the yards along this line, `stops` those of the buses and `trams` those of the trams. */
export function paintLine(g: Painter, l: Line, areaOf: (b: Block) => Area, bays: readonly Bay[] = [], drives: readonly Drive[] = [], stops: readonly Place[] = [], trams: readonly TramStop[] = []): void {
  g.deck = wheeled(l);
  switch (l.kind) {
    case 'route': {
      g.ribbon(l.pts, -l.half, l.half, LAYER.lane, SURFACE.asphalt, CYCLING);
      // Short dashes in the middle, and a thin line along both edges.
      for (const side of [-1, 1]) g.ribbon(l.pts, side * (l.half - 0.22), side * (l.half - 0.12), LAYER.mark, SURFACE.plain, MARKING);
      const [from, to] = [l.a, l.b].map(reach) as [number, number];
      for (let s = from + 1.5; s + 1 < l.length - to - 0.5; s += 3) {
        const [x, z, dx, dz] = along(l.pts, s);
        bar(g, x, z, dx, dz, 0, 1, -0.06, 0.06);
      }
      return;
    }
    case 'fast':
      return paintFast(g, l);
    case 'ramp':
      return paintRamp(g, l);
    case 'river':
      g.ribbon(l.pts, -l.half, l.half, LAYER.river, SURFACE.loose, BED);
      for (const [b, side] of [
        [l.right, 1],
        [l.left, -1],
      ] as const) {
        const town = b !== null && docks(areaOf(b));
        g.ribbon(l.pts, side * l.half, side * (l.half + (town ? 9 : 5)), LAYER.river, town ? SURFACE.cobble : SURFACE.loose, town ? STONE : BED);
      }
      return;
    case 'shore': {
      // Sand on natural shores, a stone edge in the harbour.
      for (const [b, side] of [
        [l.right, 1],
        [l.left, -1],
      ] as const) {
        if (!b) continue;
        const area = areaOf(b);
        if (area === 'water') continue;
        const quay = docks(area);
        g.deck = quay;
        // Where a quay goes on the sand makes room for its edge.
        const [from, to] = [l.a, l.b].map((n) => (!quay && n.lines.some((o) => o !== l && o.kind === 'shore' && [o.left, o.right].some((q) => q && docks(areaOf(q)))) ? 1.6 : 0)) as [number, number];
        const pts = from + to > 0 ? slice(l.pts, from, l.length - to) : l.pts;
        g.ribbon(pts, 0, side * (quay ? 1.4 : 9), LAYER.yard, quay ? SURFACE.concrete : SURFACE.loose, quay ? STONE : SAND);
        // The sand goes on under water.
        if (!quay) g.ribbon(pts, 0, -side * 16, LAYER.yard, SURFACE.loose, BED);
      }
      return;
    }
    case 'link':
    case 'street':
    case 'lane': {
      if (l.kind === 'lane') {
        g.ribbon(l.pts, -l.half, l.half, LAYER.lane, SURFACE.loose, TRACK);
        const of = [l.right, l.left].map((b) => (b ? areaOf(b) : 'fields'));
        // In a village many feet and wheels keep the grass away.
        const busy = of.includes('village') || of.includes('fishing');
        ruts(g, l, TRACK, busy ? 1 : 0);
        for (const d of drives) paintDrive(g, d);
        return;
      }
      const plain = (from: number, to: number): void => {
        const p = slice(l.pts, from, to);
        for (const [b, side] of [[l.right, 1], [l.left, -1]] as const) {
          const open = b !== null && verge(l, areaOf(b));
          g.ribbon(p, 0, side * (l.half + WALK), open ? LAYER.shoulder : LAYER.walk, open ? SURFACE.loose : SURFACE.paving, open ? TRACK : PAVING);
        }
        if (!l.foot) g.ribbon(p, -l.half, l.half, LAYER.road, SURFACE.asphalt, ASPHALT);
      };
      if (!pave(g, l, areaOf, plain)) plain(0, l.length);
      if (l.profile === 'promenade') promenade(g, l);
      // Nothing is painted where nobody drives.
      if (l.foot) return;
      // At a stop on a street with cycle paths the kerb lies further in, and the path takes the place of the gutter.
      const swings = (s: number, side: number, room: number): boolean => bays.some((q) => q.side === side && Math.abs(q.s - s) < (q.island ? ISLE + SWING : RAISED) + room);
      detail(g, l, areaOf, (s, side) => swings(s, side, 1));
      // No arrow where a bus stops or the cycle path swings around the stop, and none on the stripes that lead to a tram.
      // Nor in the middle of a junction.
      if (!inner(l)) signs(g, l, MARKING, (s, side) => swings(s, side, 3) || stops.some((q) => q.side === side && Math.abs(q.s - s) < BAY + 2) || trams.some((q) => q.side === side && Math.abs(q.s - s) < DOORS + 3.5));
      marks(g, l, bays, stops);
      for (const side of [1, -1]) {
        let from = kerb(l, true, side);
        const to = l.length - kerb(l, false, side);
        const b = bays.find((q) => q.side === side);
        const heap = (end: number): void => void (end - from > 1 && g.slush(slice(l.pts, from, end), l.half, side));
        // The plough leaves the ways into the yards open. Along a stop the kerb lies further in, and the path behind it is swept.
        const gaps = drives.filter((q) => q.side === side && !atEnd(q)).map((d) => ({ s: d.s, half: d.wide / 2 + FLARE }));
        const long = b?.island ? longOf(b) + SWING * 0.6 : RAISED;
        if (b) gaps.push({ s: b.s, half: long });
        for (const d of gaps.sort((p, q) => p.s - q.s)) {
          heap(d.s - d.half);
          from = d.s + d.half;
        }
        heap(to);
        if (b && !b.deck) g.slush(slice(l.pts, b.s - long, b.s + long), edge(l), side);
      }
      // Two yards may share one way in. Its blocks are painted once.
      for (const [k, d] of drives.entries()) paintDrive(g, d, drives.slice(0, k).some((o) => o.side === d.side && Math.abs(o.s - d.s) < 0.05));
      return;
    }
    default:
  }
}

/** Asphalt from the kerb across the pavement into a yard, and white blocks on both sides of where people walk. */
function paintDrive(g: Painter, d: Drive, again = false): void {
  const w = d.wide / 2;
  const [ax, az, bx, bz] = d.to as [number, number, number, number];
  const walk = walkOf(d.line);
  const { surface, colour } = d.ground ?? { surface: SURFACE.asphalt, colour: ASPHALT };
  // Over the pavement and under the road. No tracks run there.
  const part = (...p: (readonly [number, number])[]): void => g.piece(p.flat(), LAYER.ballast, surface, colour);
  part(spot(d, -w - FLARE, -0.2), spot(d, w + FLARE, -0.2), spot(d, w, FLARE), spot(d, -w, FLARE));
  if (walk === 0) return part(spot(d, -w, FLARE), spot(d, w, FLARE), [bx, bz], [ax, az]);
  part(spot(d, -w, FLARE), spot(d, w, FLARE), spot(d, w, walk), spot(d, -w, walk));
  part(spot(d, -w, walk), spot(d, w, walk), [bx, bz], [ax, az]);
  if (again) return;
  // The cycle path goes on across it, between two rows of blocks.
  const cycles = atEnd(d) ? null : laneFor(d.line, 'cycle');
  if (cycles) {
    const long = d.wide + FLARE * 2;
    const m = Math.floor(long / 0.9);
    for (const v of [cycles.at - cycles.wide / 2 - d.line.half, -GUTTER - 0.3]) {
      for (let k = 0; k < m; k++) {
        const u = ((k + 0.5) / m - 0.5) * long;
        g.piece([...spot(d, u - 0.22, v), ...spot(d, u + 0.22, v), ...spot(d, u + 0.22, v + 0.3), ...spot(d, u - 0.22, v + 0.3)], LAYER.mark, SURFACE.plain, MARKING);
      }
    }
  }
  const n = Math.floor(d.wide / 1.1);
  for (const v of [0.5, walk - 0.45]) {
    for (let k = 0; k < n; k++) {
      const u = ((k + 0.5) / n - 0.5) * d.wide;
      g.piece([...spot(d, u - 0.28, v), ...spot(d, u + 0.28, v), ...spot(d, u + 0.28, v + 0.3), ...spot(d, u - 0.28, v + 0.3)], LAYER.mark, SURFACE.plain, MARKING);
    }
  }
}

/** Where the kerb on one side of a road begins: at the corner with the next road, or clear of the tracks. */
function kerb(l: Line, start: boolean, side: number): number {
  const node = start ? l.a : l.b;
  if (turning(node)) return Math.min(Math.sqrt(Math.max(0, round(node) * round(node) - l.half * l.half)), l.length * 0.42);
  const j = junction(node);
  if (j.rail) return clearance(l, start);
  if (j.through || j.arms.length < 2) return 0;
  const k = j.arms.findIndex((a) => a.line === l && a.start === start);
  const arm = j.arms[k]!;
  // Seen along the line, the way out of its far end points back.
  const right = side * (start ? 1 : -1);
  for (const c of [j.corners[k]!, j.corners[(k + j.arms.length - 1) % j.arms.length]!]) {
    const x = c[0] - node.x;
    const z = c[1] - node.z;
    if ((z * arm.dx - x * arm.dz) * right > 0) return Math.min(Math.max(0, x * arm.dx + z * arm.dz), l.length * 0.42);
  }
  return arm.clear;
}

/** The road up a mountain: gravel, with a pale edge on both sides. */
export function paintClimb(g: Painter, path: Pts): void {
  g.deck = false;
  g.ribbon(path, -3.1, 3.1, LAYER.verge, SURFACE.loose, 0xd8c9a4);
  g.ribbon(path, -2.4, 2.4, LAYER.climb, SURFACE.loose, 0x9d8f7c, { wide: 2.4, look: look(LOOK.gravel, 2) });
}

/** Metres between two sleepers. */
const BEAMS = 1.5;
/** Half of the width of the foot of a rail, which is rusty, and of what lies between the rails of a track, which is dark. */
const FOOT = 0.17;
const TRAY = 0.72;
const RUST = 0x6e4f3f;
const OILY = 0x71685f;
const DUST = 0x948a6c;

/** Half of the length of a sleeper. */
const BEAM = 1.25;

/** The sleepers of all tracks at one place on a line, `tracks` metres beside it. Those that would lie on each other meet halfway and make one long sleeper. */
function row(g: Painter, [x0, z0, dx, dz]: readonly [number, number, number, number], tracks: readonly number[], layer: number): void {
  const all = [...tracks].sort((a, b) => a - b);
  for (const [k, track] of all.entries()) {
    const x = x0 - dz * track;
    const z = z0 + dx * track;
    const lo = Math.max(-BEAM, ((all[k - 1] ?? -Infinity) - track) / 2);
    const hi = Math.min(BEAM, ((all[k + 1] ?? Infinity) - track) / 2);
    const c = (u: number, o: number): [number, number] => [x + dx * u - dz * o, z + dz * u + dx * o];
    g.piece([...c(-0.21, lo), ...c(0.21, lo), ...c(0.21, hi), ...c(-0.21, hi)], layer, SURFACE.plain, 0x6a5444, { x, z, ux: dx, uz: dz, u: 0, side: 1, wide: BEAM, look: LOOK.sleeper });
  }
}

/** Does this railway branch off at a switch, while two others run straight on? */
function leaves(l: Line, n: Node): boolean {
  const rails = n.lines.filter((o) => o.kind === 'rail');
  if (rails.length < 3) return false;
  const ways = rails.map((o) => {
    const [, , dx, dz] = along(o.pts, o.a === n ? 0 : o.length);
    return o.a === n ? [dx, dz] as const : [-dx, -dz] as const;
  });
  let best = Infinity;
  let through: readonly Line[] = [];
  for (const [i, [ax, az]] of ways.entries()) {
    for (const [j, [bx, bz]] of ways.entries()) {
      const d = ax * bx + az * bz;
      if (j <= i || d >= best) continue;
      best = d;
      through = [rails[i]!, rails[j]!];
    }
  }
  return !through.includes(l);
}

/** Ballast, sleepers and rails. `apart` tells how far the two tracks are from each other along the line. */
export function paintRails(g: Painter, l: Line, apart: (s: number) => number): void {
  g.deck = true;
  if (l.layout) return paintYard(g, l);
  const n = Math.max(1, Math.ceil(l.length / 6));
  const mid: number[] = [];
  let single = false;
  for (let k = 0; k <= n; k++) {
    const v = apart((l.length * k) / n);
    mid.push(v);
    if (v < 1) single = true;
  }
  // Sleepers, square to the track wherever it goes.
  const beams = Math.floor(l.length / BEAMS);
  for (let k = 0; k < beams; k++) {
    const s = ((k + 0.5) * l.length) / beams;
    const [x, z, dx, dz] = along(l.pts, s);
    if (!g.near(x, z, 6)) continue;
    const off = 2.3 * apart(s);
    // Those of a line that leaves another one lie on top, where both would be in the same place.
    row(g, [x, z, dx, dz], off < 0.15 ? [0] : [-off, off], leaves(l, s < l.length / 2 ? l.a : l.b) ? LAYER.turnout : LAYER.sleeper);
  }
  // Where stones have rolled down and nothing grows.
  g.ribbon(l.pts, -l.half - 0.55, l.half + 0.55, LAYER.skirt, SURFACE.loose, DUST);
  if (!single) {
    g.ribbon(l.pts, -l.half, l.half, LAYER.ballast, SURFACE.ballast, 0x8d8378, { wide: l.half, look: LOOK.ballast });
    for (const track of [-2.3, 2.3]) {
      g.ribbon(l.pts, track - TRAY, track + TRAY, LAYER.bed, SURFACE.ballast, OILY, { wide: l.half, look: LOOK.ballast });
      for (const r of [-0.75, 0.75]) {
        g.ribbon(l.pts, track + r - FOOT, track + r + FOOT, LAYER.foot, SURFACE.plain, RUST);
        g.ribbon(l.pts, track + r - 0.09, track + r + 0.09, LAYER.rail, SURFACE.plain, 0xd8dbe0);
      }
    }
    // Where lines part, the duct begins once the tracks of the other one are out of its way.
    const [from, to] = [l.a, l.b].map((q) => (q.lines.filter((o) => o.kind === 'rail').length > 2 ? 36 : q.lines.some((o) => ROADS[o.kind]) ? 8 : q.lines.length > 2 ? 16 : 0)) as [number, number];
    duct(g, l, from, l.length - to);
    return;
  }
  // Two tracks become one: piece by piece.
  const at = (k: number, o: number): [number, number] => {
    const [x, z, dx, dz] = along(l.pts, (l.length * k) / n);
    return [x - dz * o, z + dx * o];
  };
  const strip = (k: number, a0: number, b0: number, a1: number, b1: number, layer: number, surface: Surface, colour: number): void => {
    const [x, z] = at(k, 0);
    g.piece([...at(k, a0), ...at(k + 1, a1), ...at(k + 1, b1), ...at(k, b0)], layer, surface, colour, surface === SURFACE.ballast ? { x, z, ux: 1, uz: 0, u: 0, side: 1, wide: l.half, look: LOOK.ballast } : undefined);
  };
  for (let k = 0; k < n; k++) {
    const p = mid[k]!;
    const q = mid[k + 1]!;
    const w0 = l.half - 2.3 * (1 - p);
    const w1 = l.half - 2.3 * (1 - q);
    strip(k, -w0, w0, -w1, w1, LAYER.ballast, SURFACE.ballast, 0x8d8378);
    for (const side of p === 0 && q === 0 ? [1] : [-1, 1]) {
      strip(k, side * 2.3 * p - TRAY, side * 2.3 * p + TRAY, side * 2.3 * q - TRAY, side * 2.3 * q + TRAY, LAYER.bed, SURFACE.ballast, OILY);
      for (const r of [-0.75, 0.75]) strip(k, side * 2.3 * p + r - FOOT, side * 2.3 * p + r + FOOT, side * 2.3 * q + r - FOOT, side * 2.3 * q + r + FOOT, LAYER.foot, SURFACE.plain, RUST);
      for (const r of [-0.75, 0.75]) strip(k, side * 2.3 * p + r - 0.09, side * 2.3 * p + r + 0.09, side * 2.3 * q + r - 0.09, side * 2.3 * q + r + 0.09, LAYER.rail, SURFACE.plain, 0xd8dbe0);
    }
  }
}

/** Half of the way from a track in a yard to another one on that side of it. Where both are still one, but part soon, it is nothing. */
function between(l: Line, c: Course, o: Course, s: number, side: 1 | -1): number {
  for (const by of [0, -STEP / 4, STEP / 4]) {
    const t = s + by;
    if (t < Math.max(c.from, o.from) - 0.01 || t > Math.min(c.to, o.to) + 0.01) continue;
    const way = (aside(l, o.lane, t, o.dir) - aside(l, c.lane, t, c.dir)) * side;
    if (Math.abs(way) > 0.02) return way < 0 ? Infinity : by === 0 ? way / 2 : 0;
  }
  return Infinity;
}

/** A stretch with several tracks: one bed of ballast, and every track wherever its layout puts it. */
function paintYard(g: Painter, l: Line): void {
  const y = l.layout!;
  const { house, end, goods } = y;
  // Paved on the side of the building, ballast everywhere else.
  const edge = goods ? EDGE : 13.4;
  const wide = goods ? l.half : 21.6;
  g.ribbon(l.pts, house * edge, house * (y.wall ?? l.half), LAYER.yard, goods ? SURFACE.concrete : SURFACE.paving, goods ? STONE : PAVING);
  g.ribbon(l.pts, house * edge, -house * wide, LAYER.ballast, SURFACE.ballast, 0x8d8378, { wide, look: LOOK.ballast });
  if (end !== 0 && !goods) {
    // The hall stands across the end, on paving.
    const p = end > 0 ? slice(l.pts, l.length - 15, l.length) : slice(l.pts, 0, 15);
    g.ribbon(p, -l.half, l.half, LAYER.walk, SURFACE.paving, PAVING);
  }
  const tracks = courses(l);
  const beams = Math.floor(l.length / BEAMS);
  /** Where in every row there is a sleeper already. */
  const rows: number[][] = Array.from({ length: beams }, () => []);
  for (const [k, c] of tracks.entries()) {
    const off = (s: number): number => aside(l, c.lane, s, c.dir);
    /** Where it is still one with a track that is laid already it needs nothing of its own. */
    const laid = (s: number): boolean => tracks.slice(0, k).some((o) => s >= o.from && s <= o.to && Math.abs(aside(l, o.lane, s, o.dir) - off(s)) < 0.02);
    const at = (s: number, by: number): [number, number] => {
      const [x, z, dx, dz] = along(l.pts, s);
      const o = off(s) + by;
      return [x - dz * o, z + dx * o];
    };
    const n = Math.ceil((c.to - c.from) / STEP);
    const step = (c.to - c.from) / n;
    for (let i = 0; i < n; i++) {
      const s = c.from + step * i;
      const [x, z] = at(s + step / 2, 0);
      if (!g.near(x, z, 8)) continue;
      // Short pieces where it swings aside, so that the curve has no corners.
      const parts = Math.abs(off(s) - off(s + step / 2)) + Math.abs(off(s + step / 2) - off(s + step)) > 0.01 ? 4 : 1;
      for (let j = 0; j < parts; j++) {
        const u = s + (step * j) / parts;
        const v = s + (step * (j + 1)) / parts;
        if (laid(u) && laid(v)) continue;
        for (const r of [-0.75, 0.75]) {
          g.piece([...at(u, r - 0.09), ...at(v, r - 0.09), ...at(v, r + 0.09), ...at(u, r + 0.09)], LAYER.rail, SURFACE.plain, 0xd8dbe0);
          g.piece([...at(u, r - FOOT), ...at(v, r - FOOT), ...at(v, r + FOOT), ...at(u, r + FOOT)], LAYER.foot, SURFACE.plain, RUST);
        }
        // Where hardly a train runs, weeds grow between the rails and beside them.
        const wild = c.lane !== null && !c.lane.calls;
        const w = wild ? 1.7 : TRAY;
        const [mx, mz] = at(u, 0);
        const [ex, ez] = at(v, 0);
        const d = Math.sqrt((ex - mx) * (ex - mx) + (ez - mz) * (ez - mz)) || 1;
        // Beside another track with weeds each has its half.
        const edge = (t: number, side: 1 | -1): number => side * (wild ? Math.min(w, ...tracks.map((o) => (o === c || o.lane === null || o.lane.calls ? w : between(l, c, o, t, side)))) : w);
        g.piece([...at(u, edge(u, -1)), ...at(v, edge(v, -1)), ...at(v, edge(v, 1)), ...at(u, edge(u, 1))], wild ? LAYER.weeds : LAYER.bed, SURFACE.ballast, wild ? 0x8d8378 : OILY, { x: mx, z: mz, ux: (ex - mx) / d, uz: (ez - mz) / d, u: u, side: 1, wide: w, look: wild ? LOOK.weeds : LOOK.ballast });
      }
    }
    // The sleepers of all tracks lie in the same rows. So those of two that part make one long sleeper under the switch.
    for (let i = 0; i < beams; i++) {
      const s = ((i + 0.5) * l.length) / beams;
      // The last one may lie just beyond the rails, under the buffers.
      if (s < c.from - BEAMS / 2 || s > c.to + BEAMS / 2 || rows[i]!.some((o) => Math.abs(o - off(s)) < 0.3)) continue;
      rows[i]!.push(off(s));
    }
  }
  for (const [i, all] of rows.entries()) {
    const place = along(l.pts, ((i + 0.5) * l.length) / beams);
    if (g.near(place[0], place[1], l.half + 3)) row(g, place, all, LAYER.sleeper);
  }
}

/** Metres of rail in one piece where a track in a yard runs straight on. */
const STEP = 5.2;

/** Pale stone under the rails between the planters, and nearly white fields before the shops. */
function promenade(g: Painter, l: Line): void {
  const from = clearance(l, true);
  const to = l.length - clearance(l, false);
  if (to - from < 1) return;
  const slabs = look(LOOK.walk, 5);
  g.ribbon(slice(l.pts, from, to), -(PLANTED + 0.45), PLANTED + 0.45, LAYER.strip, SURFACE.paving, PALE, { wide: PLANTED + 0.45, look: slabs });
  const { hatch } = planted(l);
  if (hatch) {
    // Slanted stripes where the planters would be, before the great crossing.
    for (let s = hatch[0]; s + 1.6 < hatch[1]; s += 1.4) {
      const [x, z, dx, dz] = along(l.pts, s);
      const c = (u: number, o: number): [number, number] => [x + dx * u - dz * o, z + dz * u + dx * o];
      for (const side of [1, -1]) {
        g.piece([...c(0, side * (PLANTED - 0.55)), ...c(0.4, side * (PLANTED - 0.55)), ...c(1.6, side * (PLANTED + 0.55)), ...c(1.2, side * (PLANTED + 0.55))], LAYER.mark, SURFACE.plain, MARKING);
      }
    }
  }
  // The two sides do not keep step.
  for (const side of [1, -1]) {
    for (let s = from + (side > 0 ? 3 : 11); s + FIELD < to; s += FIELD * 2.2) {
      g.ribbon(slice(l.pts, s, s + FIELD), side * (l.half - 3), side * (l.half - 0.05), LAYER.strip, SURFACE.paving, WHITISH, { wide: 1.5, look: slabs });
    }
  }
}

/** Zebra stripes where people who walk along a promenade cross a side street, on both sides of the rails. */
function zebras(g: Painter, { node, arms }: Junction): void {
  const way = arms.find((a) => a.line.profile === 'promenade');
  if (!way) return;
  const { dx: ux, dz: uz } = way;
  for (const a of arms) {
    if (a.line.foot || a.line.kind === 'lane') continue;
    // To which side of the promenade it leaves, and by how much it slants.
    const out = a.dz * ux - a.dx * uz;
    if (Math.abs(out) < 0.5) continue;
    const slant = (a.dx * ux + a.dz * uz) / out;
    const o = Math.sign(out) * ZEBRAS;
    const at = (t: number, v: number): [number, number] => [node.x + ux * (t + v * slant) - uz * v, node.z + uz * (t + v * slant) + ux * v];
    for (let t = -a.half + 0.35; t < a.half - 0.6; t += 1.15) {
      g.piece([...at(t, o - 1.6), ...at(t + 0.6, o - 1.6), ...at(t + 0.6, o + 1.6), ...at(t, o + 1.6)], LAYER.mark, SURFACE.plain, MARKING);
    }
  }
}

/** Where a bus stops. */
type Place = { side: number; s: number };
/** Half of the length of its place. */
const BAY = 6.2;
/** Metres from the middle of a tram that stands at its stop to the stripes that lead to its doors. */
const DOORS = 6.5;

/** Do people cross this arm of a junction on stripes? */
const striped = (j: Junction, r: Arm): boolean => j.signal || r.line.kind === 'link';

/**
 * Whether a mark between two points across `l` would lie on the stripes of another street of this junction, which leaves it at a
 * sharp angle. Of two with stripes the one with the lower number keeps them whole.
 */
function underStripes(j: Junction, l: Line, stripes: boolean): (x0: number, z0: number, x1: number, z1: number) => boolean {
  const others = (j.outer ?? j.arms)
    .filter((r) => r.line !== l && !r.inner && striped(j, r) && !r.line.foot && (!stripes || r.line.id < l.id))
    .map((r) => ({ half: r.half, at: along(r.line.pts, r.start ? r.clear - 1.3 : r.line.length - r.clear + 1.3) }));
  const on = (x: number, z: number): boolean =>
    others.some(({ half, at: [zx, zz, dx, dz] }) => Math.abs((x - zx) * dx + (z - zz) * dz) < 1.1 && Math.abs((z - zz) * dx - (x - zx) * dz) < half);
  return (x0, z0, x1, z1) => others.length > 0 && [0, 0.25, 0.5, 0.75, 1].some((t) => on(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t));
}

function marks(g: Painter, l: Line, bays: readonly Bay[], stops: readonly { side: number; s: number }[]): void {
  const a = clearance(l, true);
  const b = clearance(l, false);
  const open = l.length - a - b;
  if (l.guests) {
    // Red from kerb to kerb, however short the piece is. What lies in front of it belongs to the junctions.
    const [from, to] = [Math.min(a, l.length / 2), l.length - Math.min(b, l.length / 2)];
    if (to - from > 0.05) g.ribbon(slice(l.pts, from, to), -l.half + 0.02, l.half - 0.02, LAYER.strip, SURFACE.asphalt, CYCLING);
  }
  if (open < 6 || inner(l)) return;
  // Zebra crossings and stop lines at real junctions.
  for (const [node, start, c] of [
    [l.a, true, a],
    [l.b, false, b],
  ] as const) {
    const j = junction(node);
    if (j.through || j.arms.length < 3 || j.rail) continue;
    const at = (d: number): [number, number, number, number] => along(l.pts, start ? d : l.length - d);
    const [x, z, dx, dz] = at(c - 1.3);
    if (j.signal || l.kind === 'link') {
      ramps(g, l, start, c - 1.3);
      const under = underStripes(j, l, true);
      for (let o = -l.half + 0.35; o < l.half - 0.6; o += 1.15) {
        if ([o, o + 0.6].some((v) => under(x - dx - dz * v, z - dz + dx * v, x + dx - dz * v, z + dz + dx * v))) continue;
        bar(g, x, z, dx, dz, -1, 1, o, o + 0.6);
      }
    }
    const [sx, sz, sdx, sdz] = at(c + 0.6);
    // Traffic keeps right. Towards the node that is the left hand side of the way out.
    const right = start ? -1 : 1;
    const deep = boxAt(l, start);
    if (deep > 0) {
      const [bx, bz, bdx, bdz] = at(c + 0.8 + deep / 2);
      paintBox(g, l, bx, bz, -right * bdx, -right * bdz, deep / 2);
      // The path goes on into the box, past the end of the line of the cars. It follows the bends of the street, and the box is straight.
      const lane = laneFor(l, 'cycle');
      if (lane) {
        const [from, to] = start ? [c + deep, c + deep + 2] : [l.length - c - deep - 2, l.length - c - deep];
        const [o0, o1] = [right * (lane.at - lane.wide / 2), right * (l.half - 0.12)];
        g.ribbon(slice(l.pts, from, to), Math.min(o0, o1), Math.max(o0, o1), LAYER.strip, SURFACE.asphalt, CYCLING);
      }
      continue;
    }
    if (j.arms.some((q) => q.gives && q.line === l && q.start === start)) {
      // Small triangles whose points look at whoever has to wait. They come from further away.
      const f = start ? 1 : -1;
      for (let o = 0.45; o + 0.3 < l.half; o += 0.75) {
        const c = (s: number, v: number): [number, number] => [sx + sdx * f * s - sdz * right * v, sz + sdz * f * s + sdx * right * v];
        g.piece([...c(0, o - 0.26), ...c(0, o + 0.26), ...c(0.75, o)], LAYER.mark, SURFACE.plain, MARKING);
      }
    } else if (!j.arms.some((q) => q.gives) || j.arms.filter((q) => rankOf(q.line) === rankOf(l)).length < 2) {
      // Whoever goes on with the right of way needs no line to stop at.
      const [o0, o1] = right > 0 ? [0.2, l.half - 0.1] : [-l.half + 0.1, -0.2];
      const under = underStripes(j, l, false);
      const on = (v0: number, v1: number): boolean => [0, 0.4].some((u) => under(sx + sdx * u - sdz * v0, sz + sdz * u + sdx * v0, sx + sdx * u - sdz * v1, sz + sdz * u + sdx * v1));
      if (!on(o0, o1)) bar(g, sx, sz, sdx, sdz, 0, 0.4, o0, o1);
      // In short pieces, as far as no other street has its stripes there.
      else for (let k = 0; k < 8; k++) {
        const [v0, v1] = [o0 + ((o1 - o0) * k) / 8, o0 + ((o1 - o0) * (k + 1)) / 8];
        if (!on(v0, v1)) bar(g, sx, sz, sdx, sdz, 0, 0.4, v0, v1);
      }
    }
  }
  /** Metres that the marks along the road end earlier on one side, because there is a box for cyclists. */
  const [atA, atB] = [boxAt(l, true), boxAt(l, false)].map((d) => (d > 0 ? d - 0.8 : 0)) as [number, number];
  const mid = slice(l.pts, a + 2, l.length - b - 2);
  // Where the rails lie in the lane of everybody there is no green between them.
  const track = mixed(l) || l.profile === 'boulevard' ? null : laneFor(l, 'tram');
  if (l.profile === 'boulevard') boulevard(g, l, mid);
  if (l.guests) {
    // The sign of a bicycle at both ends, for those who drive in.
    for (const [start, s] of [[true, a + 5], [false, l.length - b - 5]] as const) {
      const [x, z, dx, dz] = along(l.pts, s);
      const f = start ? -1 : 1;
      if (open > 24) paintCycle(g, x, z, dx * f, dz * f, -l.half / 2);
    }
    return;
  }
  if (track) {
    const w = track.at + track.wide / 2;
    if (kerbed(l)) {
      g.ribbon(mid, -w, w, LAYER.strip, SURFACE.asphalt, STONES, { wide: w, look: LOOK.setts });
      for (const side of [-1, 1]) g.ribbon(mid, side * (w - 0.05), side * (w + 0.25), LAYER.mark, SURFACE.plain, CURB);
    } else {
      g.ribbon(mid, -w, w, LAYER.strip, SURFACE.grass, LAWN);
      for (const side of [-1, 1]) g.ribbon(mid, side * (w - 0.08), side * (w + 0.1), LAYER.mark, SURFACE.plain, MARKING);
    }
  } else if (l.lanes > 1 && open - 4 >= g.green) {
    // The green in the middle begins behind a paved nose with a kerb around it.
    const nose = open > NOSE * 4 ? NOSE : 0;
    g.ribbon(slice(l.pts, a + 2 + nose, l.length - b - 2 - nose), -0.32, 0.32, LAYER.strip, SURFACE.grass, LAWN);
    if (nose > 0) for (const s of [a + 2 + nose / 2, l.length - b - 2 - nose / 2]) stamp(g, l, s, 0, nose / 2, 0.32, LAYER.strip, SURFACE.paving, PAVING, look(LOOK.lid, 1), nose / 2);
  }
  const cycles = laneFor(l, 'cycle');
  if (cycles) for (const side of [-1, 1]) path(g, l, a + 2 + (side < 0 ? atA : 0), l.length - b - 2 - (side > 0 ? atB : 0), cycles, side, bays);
  const bus = laneFor(l, 'bus');
  /** Where the line of a bus lane takes the place of the dashes: side, and metres along the street. */
  const solid: [number, number, number][] = [];
  if (bus) {
    for (const dir of [1, -1]) {
      // The last stretch before a junction is also for those who turn there.
      const from = dir > 0 ? a + 2 : a + 2 + OPEN;
      const to = l.length - b - 2 - (dir > 0 ? OPEN : 0);
      if (to - from < 6) continue;
      solid.push([dir, from, to]);
      const p = slice(l.pts, from, to);
      g.ribbon(p, dir * (LINE + 0.05), dir * (l.half - GUTTER), LAYER.strip, SURFACE.asphalt, BUSES, { wide: 1, look: LOOK.lane });
      g.ribbon(p, dir * (LINE - 0.09), dir * (LINE + 0.09), LAYER.mark, SURFACE.plain, MARKING);
    }
  }
  // A line at both edges, and beside it a strip on which nobody drives. The frame of a bus stop takes its place.
  if (l.profile === 'state') {
    for (const side of [-1, 1]) {
      const ends = stops.filter((q) => q.side === side).sort((p, q) => p.s - q.s).flatMap((q) => [q.s - BAY - 0.3, q.s + BAY + 0.3]);
      ends.unshift(a + 2);
      ends.push(l.length - b - 2);
      for (let k = 0; k < ends.length; k += 2) if (ends[k + 1]! - ends[k]! > 0.5) g.ribbon(slice(l.pts, ends[k]!, ends[k + 1]!), side * (l.half - 0.78), side * (l.half - 0.62), LAYER.mark, SURFACE.plain, MARKING);
    }
  }
  if (track || l.profile === 'setts') return;
  for (let s = a + 2.5; s + 2 < l.length - b - 1; s += 4) {
    const [x, z, dx, dz] = along(l.pts, s);
    if (l.lanes < 2) {
      bar(g, x, z, dx, dz, 0, 2.2, -0.09, 0.09);
      continue;
    }
    for (const o of [-LINE, LINE]) {
      if (o < 0 ? s <= a + 2 + atA : s + 2.2 >= l.length - b - 2 - atB) continue;
      if (solid.some(([dir, from, to]) => dir * o > 0 && s + 2.2 > from && s < to)) continue;
      bar(g, x, z, dx, dz, 0, 2.2, o - 0.09, o + 0.09);
    }
  }
}
const LINE = 3.5;

/** A bed of setts between low kerbs under each of the two tracks of a boulevard. */
function boulevard(g: Painter, l: Line, mid: Pts): void {
  // The lane reaches to the kerb, the bed is only as wide as the track.
  const { at } = laneFor(l, 'tram')!;
  const wide = RAILBED;
  const [from, to] = [at - wide / 2, at + wide / 2];
  for (const side of [-1, 1]) {
    g.ribbon(mid, side * from, side * to, LAYER.strip, SURFACE.asphalt, STONES, { wide: wide / 2, look: LOOK.setts });
    for (const o of [from, to]) g.ribbon(mid, side * (o - 0.12), side * (o + 0.12), LAYER.mark, SURFACE.plain, CURB);
  }
}
/** Length of the paved end of the green between the lanes. */
const NOSE = 3;

/** The box in front of the cars at a light: red, with a line at both ends and the sign of a bicycle. The direction leads away from the junction, `h` is half its length. */
function paintBox(g: Painter, l: Line, x: number, z: number, dx: number, dz: number, h: number): void {
  // Seen from the junction, those who arrive are on the left.
  const [o0, o1] = [-l.half + GUTTER, -boxFrom(l)];
  g.piece(boxed(x, z, dx, dz, -h, h, o0, o1), LAYER.strip, SURFACE.asphalt, CYCLING, { x, z, ux: dx, uz: dz, u: 0, side: 1, wide: 1, look: LOOK.lane });
  bar(g, x, z, dx, dz, -h - 0.2, -h, o0, o1);
  // The line of the cars ends at the cycle path.
  const cycles = laneFor(l, 'cycle');
  const edge = cycles ? cycles.wide / 2 - cycles.at : o0;
  bar(g, x, z, dx, dz, h, h + 0.4, edge, o1);
  paintCycle(g, x, z, dx, dz, (o1 + Math.max(o0, o1 - LINE)) / 2);
}

/** The sign of a bicycle on the ground, `mid` beside a place: two wheels, the frame between them, and the handlebar. The direction points at those who arrive. */
function paintCycle(g: Painter, x: number, z: number, dx: number, dz: number, mid: number): void {
  const c = (u: number, o: number): [number, number] => [x + dx * u - dz * (mid + o), z + dz * u + dx * (mid + o)];
  const stroke = (u0: number, v0: number, u1: number, v1: number): void => {
    const d = hypot(u1 - u0, v1 - v0) || 1;
    const nu = ((v1 - v0) / d) * 0.06;
    const nv = ((u1 - u0) / d) * 0.06;
    g.piece([...c(u0 + nu, v0 - nv), ...c(u1 + nu, v1 - nv), ...c(u1 - nu, v1 + nv), ...c(u0 - nu, v0 + nv)], LAYER.mark, SURFACE.plain, MARKING);
  };
  // It stands upright for those who arrive.
  for (const v of [-0.62, 0.62]) for (let k = 0; k < 8; k++) stroke(-0.35 + RIM[k]![0], v + RIM[k]![1], -0.35 + RIM[(k + 1) % 8]![0], v + RIM[(k + 1) % 8]![1]);
  for (const [u0, v0, u1, v1] of FRAME) stroke(-u0, v0, -u1, v1);
}

const RIM: readonly (readonly [number, number])[] = Array.from({ length: 8 }, (_, k) => [ROUND[k * 2]![0] * 0.42, ROUND[k * 2]![1] * 0.42] as const);
/** Lines of the sign: height and place, from and to. */
const FRAME: readonly (readonly [number, number, number, number])[] = [
  [0.35, -0.62, 0.95, -0.28],
  [0.95, -0.28, 0.35, 0.05],
  [0.35, 0.05, 0.35, -0.62],
  [0.35, 0.05, 1, 0.42],
  [0.95, -0.28, 1, 0.42],
  [0.35, 0.62, 1.2, 0.38],
  [1.2, 0.38, 1.2, 0.66],
];

/** The corners of a rectangle along a road. */
function boxed(x: number, z: number, dx: number, dz: number, s0: number, s1: number, o0: number, o1: number): Pts {
  return [x + dx * s0 - dz * o0, z + dz * s0 + dx * o0, x + dx * s1 - dz * o0, z + dz * s1 + dx * o0, x + dx * s1 - dz * o1, z + dz * s1 + dx * o1, x + dx * s0 - dz * o1, z + dz * s0 + dx * o1];
}

/** Metres before a junction in which cars may use the bus lane. */
export const OPEN = 25;
/** Metres between two arrows on a cycle path. */
const ARROWS = 26;

/** A path for cycles on one side of a road: red, with a line towards the cars and arrows. At a stop it goes behind the island, or rises to the pavement. */
function path(g: Painter, l: Line, from: number, to: number, c: Strip, side: number, bays: readonly Bay[]): void {
  if (to - from < 1) return;
  const b = bays.find((q) => q.side === side) ?? null;
  const inner = c.at - c.wide / 2;
  const mid = b ? dense(l, from, to, b) : slice(l.pts, from, to);
  /** Metres from the middle of the road to the edges of the path. */
  const near = (s: number): number => (b?.island ? middle(s) - (c.wide + (SLIM - c.wide) * swung(b, s)) / 2 : inner) + 0.05;
  const far = (s: number): number => (b?.island ? middle(s) + (c.wide + (SLIM - c.wide) * swung(b, s)) / 2 - 0.07 - (GUTTER - 0.07) * (1 - swung(b, s)) : l.half - GUTTER);
  const middle = (s: number): number => pathAt(l, side, s, bays);
  band(g, mid, from, side, near, far, LAYER.strip, SURFACE.asphalt, CYCLING, LOOK.lane);
  if (b) paintBay(g, l, b, near, far);
  const flat = b && !b.island ? RAISED + 0.6 : 0;
  for (const [s0, s1] of flat > 0 ? [[from, b!.s - flat] as const, [b!.s + flat, to] as const] : [[from, to] as const]) {
    if (s1 - s0 > 0.5) band(g, b ? dense(l, s0, s1, b) : mid, s0, side, (s) => near(s) - 0.11, (s) => near(s) + 0.03, LAYER.mark, SURFACE.plain, MARKING);
  }
  const n = Math.round((to - from) / ARROWS);
  for (let k = 0; k < n; k++) {
    const s = from + ((k + 0.5) * (to - from)) / n;
    // Not where people cross.
    if (b && Math.abs(s - b.s) < (b.island ? reachOf(b) : RAISED + 1.5)) continue;
    const [x, z, dx, dz] = along(l.pts, s);
    if (!g.near(x, z, 12)) continue;
    // Along the line on its right, against it on its left.
    const ux = dx * side;
    const uz = dz * side;
    const cx = x - dz * side * c.at;
    const cz = z + dx * side * c.at;
    const tip = (u: number, o: number): [number, number] => [cx + ux * u - uz * o, cz + uz * u + ux * o];
    for (const f of [-1, 1]) g.piece([...tip(0.7, 0), ...tip(0.25, 0), ...tip(-0.35, f * 0.5), ...tip(0.1, f * 0.5)], LAYER.mark, SURFACE.plain, MARKING);
  }
}

/** A part of a line with more corners where the path swings aside at a stop. */
function dense(l: Line, from: number, to: number, b: Bay): Pts {
  const cuts = [from];
  if (b.island) {
    for (const f of [-1, 1]) {
      for (let k = 0; k <= 7; k++) {
        const s = b.s + f * (longOf(b) + (SWING * (f < 0 ? 7 - k : k)) / 7);
        if (s > from && s < to) cuts.push(s);
      }
    }
  }
  cuts.push(to);
  const out: Pts = [];
  for (let k = 1; k < cuts.length; k++) {
    if (cuts[k]! - cuts[k - 1]! < 0.01) continue;
    out.push(...slice(l.pts, cuts[k - 1]!, cuts[k]!).slice(out.length > 0 ? 2 : 0));
  }
  return out;
}

/** A ribbon whose edges depend on the metres from the start of the line. `p` starts at `from`, and `side` is 1 on the right. With a `kind` it has that look, in metres along the line. */
function band(g: Painter, p: Pts, from: number, side: number, near: (s: number) => number, far: (s: number) => number, layer: number, surface: Surface, colour: number, kind = 0): void {
  const one = offset(p, side);
  let s = from;
  let last: Pts = [];
  for (let k = 0; k < p.length; k += 2) {
    const x = p[k]!;
    const z = p[k + 1]!;
    let frame: Frame | undefined;
    if (k > 0) {
      const [px, pz] = [p[k - 2]!, p[k - 1]!];
      const d = hypot(x - px, z - pz);
      if (kind > 0 && d > 0) frame = { x: px, z: pz, ux: (x - px) / d, uz: (z - pz) / d, u: s, side: side > 0 ? 1 : -1, wide: 1, look: kind };
      s += d;
    }
    const ux = one[k]! - x;
    const uz = one[k + 1]! - z;
    const a = near(s);
    const b = far(s);
    const now = [x + ux * a, z + uz * a, x + ux * b, z + uz * b];
    if (k > 0) g.piece([last[0]!, last[1]!, now[0]!, now[1]!, now[2]!, now[3]!, last[2]!, last[3]!], layer, surface, colour, frame);
    last = now;
  }
}

/** The stop itself: an island with its kerb and a crossing over the path, or a raised path with its marks. */
function paintBay(g: Painter, l: Line, b: Bay, near: (s: number) => number, far: (s: number) => number): void {
  const { side } = b;
  const kerb = edge(l);
  /** A piece across the path: metres along the road from the middle of the stop with the traffic, and from the middle of the road. */
  const across = (u0: number, u1: number, o0: number, o1: number, layer: number, surface: Surface, colour: number): void => {
    const [x, z, dx, dz] = along(l.pts, b.s + (side * (u0 + u1)) / 2);
    const h = (u1 - u0) / 2;
    const c = (u: number, o: number): [number, number] => [x + dx * u - dz * o * side, z + dz * u + dx * o * side];
    g.piece([...c(-h, o0), ...c(h, o0), ...c(h, o1), ...c(-h, o1)], layer, surface, colour);
  };
  /** Small triangles that tell cyclists to let people cross. */
  const teeth = (u: number, o0: number, o1: number): void => {
    const [x, z, dx, dz] = along(l.pts, b.s + side * u);
    const c = (v: number, o: number): [number, number] => [x + dx * v * side - dz * o * side, z + dz * v * side + dx * o * side];
    const n = Math.round((o1 - o0) / 0.45);
    for (let k = 0; k < n; k++) {
      const o = o0 + ((o1 - o0) * (k + 0.5)) / n;
      g.piece([...c(0.25, o - 0.16), ...c(-0.25, o), ...c(0.25, o + 0.16)], LAYER.mark, SURFACE.plain, MARKING);
    }
  };
  if (b.platform) {
    // Under the tiles the rubber that they are laid on, which stays when they are gone.
    const p = slice(l.pts, b.s - RAISED, b.s + RAISED);
    band(g, p, b.s - RAISED, side, () => kerb, () => l.half, LAYER.mark, SURFACE.plain, BASE);
    // Ribs along the pavement, and across it to where one gets on.
    band(g, p, b.s - RAISED, side, () => l.half + 0.12, () => l.half + 0.42, LAYER.mark, SURFACE.paving, GUIDE);
    across(2.8, 3.4, l.half + 0.42, l.half + WALK - 1.9, LAYER.mark, SURFACE.paving, GUIDE);
    teeth(-RAISED - 1.1, kerb + 0.15, l.half - 0.2);
    return;
  }
  if (!b.island) {
    const p = slice(l.pts, b.s - RAISED, b.s + RAISED);
    band(g, p, b.s - RAISED, side, () => kerb + 0.05, () => l.half - 0.12, LAYER.mark, SURFACE.paving, LEVEL);
    band(g, p, b.s - RAISED, side, () => kerb - 0.17, () => kerb + 0.05, LAYER.mark, SURFACE.plain, CURB);
    band(g, p, b.s - RAISED, side, () => l.half + 0.12, () => l.half + 0.42, LAYER.mark, SURFACE.paving, TACTILE);
    // The ramps, which go straight on from both ends of it, and where cyclists wait.
    const one = offset(p, side);
    for (const [k, n] of [[0, 2], [p.length - 2, p.length - 4]] as const) {
      const [x, z, ux, uz] = [p[k]!, p[k + 1]!, one[k]! - p[k]!, one[k + 1]! - p[k + 1]!];
      const on = 0.6 / dist(p[n]!, p[n + 1]!, x, z);
      const [ex, ez] = [(x - p[n]!) * on, (z - p[n + 1]!) * on];
      const [o0, o1] = [kerb + 0.05, l.half - 0.12];
      g.piece([x + ux * o0, z + uz * o0, x + ex + ux * o0, z + ez + uz * o0, x + ex + ux * o1, z + ez + uz * o1, x + ux * o1, z + uz * o1], LAYER.mark, SURFACE.plain, RAMP);
    }
    teeth(-RAISED - 1.1, kerb + 0.15, l.half - 0.2);
    return;
  }
  if (b.deck) {
    // The lane bends around a wedge with stripes, and the platform lies in the middle of it.
    const long = reachOf(b);
    const p = dense(l, b.s - long, b.s + long, b);
    const lane = (s: number): number => TRACKSIDE + (LANESIDE - TRACKSIDE) * swung(b, s);
    band(g, p, b.s - long, side, () => TRACKSIDE, lane, LAYER.strip, SURFACE.asphalt, ASPHALT);
    band(g, p, b.s - long, side, (s) => lane(s) - 0.02, (s) => lane(s) + 0.12, LAYER.mark, SURFACE.plain, MARKING);
    for (const f of [-1, 1]) {
      for (let d = PLATFORM + 0.8; d < long - 1.5; d += 1.3) {
        const o = lane(b.s + d);
        if (o - TRACKSIDE > 0.35) across(f * d - 0.22, f * d + 0.22, TRACKSIDE + 0.12, o - 0.12, LAYER.mark, SURFACE.plain, MARKING);
      }
    }
    const top = slice(l.pts, b.s - PLATFORM, b.s + PLATFORM);
    band(g, top, b.s - PLATFORM, side, () => TRACKSIDE + 0.06, () => LANESIDE - 0.02, LAYER.mark, SURFACE.paving, PAVING);
    // The kerb is light on both sides, and lies low where people cross.
    const low = [-REACHED - ZEBRA, -REACHED + ZEBRA] as const;
    band(g, top, b.s - PLATFORM, side, () => TRACKSIDE + 0.06, () => TRACKSIDE + 0.22, LAYER.rail, SURFACE.plain, CURB);
    const [s0, s1] = side > 0 ? [b.s + low[1], b.s + PLATFORM] : [b.s - PLATFORM, b.s - low[1]];
    band(g, slice(l.pts, s0, s1), s0, side, () => LANESIDE - 0.2, () => LANESIDE - 0.02, LAYER.rail, SURFACE.plain, CURB);
    across(...low, LANESIDE - 0.5, LANESIDE - 0.1, LAYER.rail, SURFACE.paving, TACTILE);
    // Over the lane of the cars and the path behind it, and marks for those who have to let people cross.
    const [o0, o1] = [near(b.s), far(b.s)];
    for (let o = LANESIDE + 0.3; o + 0.5 < l.half; o += 1) across(...low, o, o + 0.5, LAYER.mark, SURFACE.plain, MARKING);
    for (let k = 0; k < 3; k++) {
      const o = o0 + 0.06 + ((o1 - o0 - 0.12) * (k + 0.2)) / 3;
      across(...low, o, o + 0.28, LAYER.mark, SURFACE.plain, MARKING);
    }
    across(...low, o1 + 0.05, o1 + 0.45, LAYER.mark, SURFACE.paving, TACTILE);
    teeth(low[0] - 0.6, LANESIDE + 0.25, l.half - 0.2);
    teeth(low[0] - 0.6, o0 + 0.05, o1 - 0.05);
    return;
  }
  const from = b.s - ISLE - SWING;
  const p = dense(l, from, b.s + ISLE + SWING, b);
  band(g, p, from, side, () => kerb + 0.05, (s) => Math.max(kerb + 0.05, near(s) - 0.11), LAYER.strip, SURFACE.paving, PAVING);
  band(g, slice(l.pts, b.s - ISLE - SWING * 0.6, b.s + ISLE + SWING * 0.6), b.s - ISLE - SWING * 0.6, side, () => kerb - 0.17, () => kerb + 0.05, LAYER.mark, SURFACE.plain, CURB);
  const o0 = near(b.s);
  const o1 = far(b.s);
  for (let k = 0; k < 3; k++) {
    const o = o0 + 0.06 + ((o1 - o0 - 0.12) * (k + 0.2)) / 3;
    across(-CROSS - ZEBRA, -CROSS + ZEBRA, o, o + 0.28, LAYER.mark, SURFACE.plain, MARKING);
  }
  // Ribbed slabs on both sides of the crossing, and at the front door of the bus.
  across(-CROSS - ZEBRA, -CROSS + ZEBRA, o0 - 0.55, o0 - 0.15, LAYER.mark, SURFACE.paving, TACTILE);
  across(-CROSS - ZEBRA, -CROSS + ZEBRA, o1 + 0.05, o1 + 0.45, LAYER.mark, SURFACE.paving, TACTILE);
  across(2.8, 4, kerb + 0.1, kerb + 0.7, LAYER.mark, SURFACE.paving, TACTILE);
  teeth(-CROSS - ZEBRA - 0.6, o0 + 0.05, o1 - 0.05);
}

/** Where cycle paths go straight on over a junction, short bars on both sides show the way. */
function paths(g: Painter, j: Junction): void {
  // Between the barriers of a railway lie boards.
  if (j.rail) return;
  /** Does a bar in this place lie on the stripes of any street, also of one that comes in at a slant? */
  const zebras = j.through || j.arms.length < 3 ? [] : j.arms.filter((r) => striped(j, r)).map((r) => ({ half: r.half, at: along(r.line.pts, r.start ? r.clear - 1.3 : r.line.length - r.clear + 1.3) }));
  const covered = (x: number, z: number): boolean =>
    zebras.some(({ half, at: [zx, zz, dx, dz] }) => Math.abs((x - zx) * dx + (z - zz) * dz) < 1.4 && Math.abs((z - zz) * dx - (x - zx) * dz) < half + 0.2);
  j.arms.forEach((a, k) => {
    const from = laneFor(a.line, 'cycle');
    if (!from || a.inner) return;
    for (const b of j.arms.slice(k + 1)) {
      const to = laneFor(b.line, 'cycle');
      if (!to || b.inner || a.dx * b.dx + a.dz * b.dz > -0.8) continue;
      for (const side of [-1, 1]) {
        // Seen from the node the right hand side of one road is the left hand side of the other.
        const place = (r: Arm, c: Strip, f: number): [number, number] => {
          const o = (r.start ? 1 : -1) * f * c.at;
          // They begin behind the stripes for people, or behind the line where the cars stop. Two pieces of paint may never lie over each other.
          const s = j.through || j.arms.length < 3 ? r.clear + 2 : Math.max(0, r.clear - (striped(j, r) ? 2.7 : 0));
          const [x, z, dx, dz] = along(r.line.pts, r.start ? s : r.line.length - s);
          return [x - dz * o, z + dx * o];
        };
        const [ax, az] = place(a, from, side);
        const [bx, bz] = place(b, to, -side);
        const d = hypot(bx - ax, bz - az);
        if (d < 3) continue;
        const ux = (bx - ax) / d;
        const uz = (bz - az) / d;
        for (let s = 0.6; s + 0.6 < d; s += 1.3) {
          const x = ax + ux * s;
          const z = az + uz * s;
          for (const o of [-0.75, 0.75]) if (!covered(x + ux * 0.3 - uz * o, z + uz * 0.3 + ux * o)) bar(g, x, z, ux, uz, 0, 0.6, o - 0.12, o + 0.12);
        }
      }
    }
  });
}

/** Two rails along the middle of a track. */
function rails(g: Painter, p: Pts): void {
  for (const r of [-GAUGE, GAUGE]) g.ribbon(p, r - 0.07, r + 0.07, LAYER.rail, SURFACE.plain, RAILS);
}

/** The tracks of the trams along a line, with the switch at the end of the line and paving where people get on. */
export function paintTracks(g: Painter, l: Line, stops: readonly TramStop[], bays: readonly Bay[] = []): void {
  if (!railed(l)) return;
  g.deck = true;
  const at = trackAt(l);
  for (const { dir, from, to } of tracks(l)) if (to > from) rails(g, offset(slice(l.pts, from, to), dir * at));
  for (const start of [true, false]) {
    const t = terminus(l, start);
    if (!t) continue;
    const p: Pts = [];
    const n = 8;
    for (let k = 0; k <= n; k++) {
      const s = t.near + ((t.far - t.near) * k) / n;
      const [x, z, dx, dz] = along(l.pts, start ? s : l.length - s);
      const o = crossover(l, t, s) * (start ? 1 : -1);
      p.push(x - dz * o, z + dx * o);
    }
    rails(g, p);
  }
  for (const h of stops) {
    if (bays.some((b) => b.deck && b.side === h.side)) continue;
    // Over the lane of the cars from the pavement to the doors.
    for (const d of [-DOORS, DOORS]) {
      const [x, z, dx, dz] = along(l.pts, h.s + d);
      for (let o = LINE + 0.3; o < edge(l) - 0.5; o += 1.15) bar(g, x, z, dx, dz, -1.2, 1.2, ...(h.side > 0 ? ([o, o + 0.6] as const) : ([-o - 0.6, -o] as const)));
    }
  }
}

function bar(g: Painter, x: number, z: number, dx: number, dz: number, s0: number, s1: number, o0: number, o1: number): void {
  g.piece(boxed(x, z, dx, dz, s0, s1, o0, o1), LAYER.mark, SURFACE.plain, MARKING);
}

/** The way from the door of a large station to the road, wide in front of the door. A crossing leads to the other side if there is none close by. */
export function paintGate(g: Painter, gate: Gate, stops: readonly Place[], bent = 0): void {
  const [ax, az, bx, bz] = gate.pts as [number, number, number, number];
  const { line: l, s } = gate;
  g.deck = true;
  const d = hypot(bx - ax, bz - az);
  const [ux, uz] = [(bx - ax) / d, (bz - az) / d];
  const at = (u: number, o: number): [number, number] => [ax + ux * u - uz * o, az + uz * u + ux * o];
  const mid = Math.min(9, d / 2);
  g.piece([...at(-1, -GATE_WIDE), ...at(mid, -GATE_WIDE * 0.6), ...at(mid, GATE_WIDE * 0.6), ...at(-1, GATE_WIDE)], LAYER.yard, SURFACE.paving, PAVING);
  g.piece([...at(mid, -GATE_WIDE * 0.6), ...at(d, -GATE_WIDE * 0.6), ...at(d, GATE_WIDE * 0.6), ...at(mid, GATE_WIDE * 0.6)], LAYER.yard, SURFACE.paving, PAVING);
  if (!paved(l) || s < clearance(l, true) + 6 || s > l.length - clearance(l, false) - 6 || stops.some((q) => Math.abs(q.s - s) < (bent || BAY) + 3)) return;
  const [x, z, dx, dz] = along(l.pts, s);
  const track = railed(l) && !mixed(l);
  for (let o = -l.half + 0.4; o < l.half - 0.6; o += 1.15) if (!track || (Math.abs(o) > LINE + 0.2 && Math.abs(o + 0.6) > LINE + 0.2)) bar(g, x, z, dx, dz, -1.3, 1.3, o, o + 0.6);
}
/** Half of the paving in front of the door of a large station. */
export const GATE_WIDE = 7;

/** The paved way along the tracks to the platforms of a small stop, on both sides. */
export function paintFootway(g: Painter, l: Line, [from, to]: readonly [number, number]): void {
  g.deck = true;
  const p = slice(l.pts, from, to);
  for (const side of [-1, 1]) g.ribbon(p, side * (l.half - 0.2), side * (l.half + 3.4), LAYER.yard, SURFACE.paving, PAVING);
}

/** The place of a bus at the kerb: a yellow frame with a zigzag in it. */
export function paintStop(g: Painter, l: Line, side: number, s: number): void {
  g.deck = true;
  const out = side * (edge(l) - 0.27);
  const into = side * (edge(l) - 2.75);
  const from = s - BAY;
  const to = s + BAY;
  const line = (s0: number, o0: number, s1: number, o1: number): void => {
    const p = along(l.pts, s0);
    const q = along(l.pts, s1);
    const ax = p[0] - p[3] * o0;
    const az = p[1] + p[2] * o0;
    const bx = q[0] - q[3] * o1;
    const bz = q[1] + q[2] * o1;
    const d = hypot(bx - ax, bz - az) || 1;
    const nx = (-(bz - az) / d) * 0.08;
    const nz = ((bx - ax) / d) * 0.08;
    g.piece([ax + nx, az + nz, bx + nx, bz + nz, bx - nx, bz - nz, ax - nx, az - nz], LAYER.mark, SURFACE.plain, YELLOW);
  };
  line(from, out, from, into);
  line(to, out, to, into);
  for (let k = 0; k < 4; k++) {
    const a = from + ((to - from) * k) / 4;
    const b = from + ((to - from) * (k + 1)) / 4;
    line(a, into, b, into);
    line(a, k % 2 ? into : out, b, k % 2 ? out : into);
  }
}

/** An opening in the pavement around every tree that stands on it, with an edge of stone. */
export function paintPits(g: Painter, roads: readonly Line[], items: readonly Item[]): void {
  g.deck = true;
  const done: [number, number][] = [];
  for (const { arch, x, z } of items) {
    if (arch.key !== 'tree') continue;
    // Square to the kerb of the nearest piece of a road, if the tree stands on its pavement.
    let best = 0;
    let [ux, uz] = [0, 0];
    for (const l of roads) {
      if (away(l.pts, x, z) - l.half - WALK >= best) continue;
      for (let k = 2; k < l.pts.length; k += 2) {
        const d = away(l.pts.slice(k - 2, k + 2), x, z) - l.half - WALK;
        if (d >= best) continue;
        best = d;
        [, , ux, uz] = along(l.pts.slice(k - 2, k + 2), 0);
      }
    }
    // The next chunk does not know whether this tree was moved, so no pit may reach over the border. Nor may two lie on each other.
    if (best === 0 || !g.near(x, z, -PIT * (Math.abs(ux) + Math.abs(uz))) || done.some(([px, pz]) => hypot(px - x, pz - z) < Math.sqrt(8) * PIT)) continue;
    done.push([x, z]);
    const c = (u: number, v: number): [number, number] => [x + ux * u - uz * v, z + uz * u + ux * v];
    g.piece([...c(-PIT, -PIT), ...c(PIT, -PIT), ...c(PIT, PIT), ...c(-PIT, PIT)], LAYER.pit, SURFACE.loose, 0x7a6248, { x, z, ux, uz, u: 0, side: 1, wide: PIT, look: LOOK.pit });
  }
}
const PIT = 0.62;

/** The outer side of a bend, where two roads that begin at the node leave a gap between their ends. */
function elbow(g: Painter, { node, arms }: Junction, by: number, layer: number, surface: Surface, colour: number): void {
  arms.forEach((a, k) => {
    const b = arms[(k + 1) % arms.length]!;
    const den = a.dx * b.dz - a.dz * b.dx;
    // Only one gap can be wider than half a circle.
    if (arms.length < 2 || den > -0.01) return;
    const [p, q] = [a.half + by, b.half + by];
    const [ax, az, bx, bz] = [-a.dz * p, a.dx * p, b.dz * q, -b.dx * q];
    const t = ((bx - ax) * b.dz - (bz - az) * b.dx) / den;
    const u = ((bx - ax) * a.dz - (bz - az) * a.dx) / den;
    // Up to the corner in which their edges meet, if it is not too far behind the node.
    const tip = t <= 0 && u <= 0 && t > -p && u > -q ? [node.x + ax + a.dx * t, node.z + az + a.dz * t] : [];
    g.piece([node.x, node.z, node.x + ax, node.z + az, ...tip, node.x + bx, node.z + bz], layer, surface, colour);
  });
}

/** Fills the wedge between the ends of the roads. */
export function paintNode(g: Painter, n: Node, areaOf: (b: Block | null) => Area): void {
  g.deck = true;
  const roads = n.lines.filter((l) => ROADS[l.kind]);
  if (roads.length === 0) return;
  let half = 0;
  let town = false;
  for (const l of roads) {
    if (l.half > half) half = l.half;
    if (paved(l)) town = true;
  }
  if (turning(n)) half = Math.max(half, round(n));
  /** Do only people meet here? */
  const alone = roads.every((l) => l.foot);
  if (town) {
    const j = junction(n);
    const open = !walked(roads, areaOf);
    if (!bed(g, j, open)) {
      // Where roads lie over each other a disc only fills the gap behind a bend, and must not reach over a narrow one.
      if (loose(j)) {
        half = Math.min(...j.arms.map((a) => a.half));
        elbow(g, j, WALK, LAYER.walk, SURFACE.paving, PAVING);
        if (!alone) elbow(g, j, 0, LAYER.road, SURFACE.asphalt, ASPHALT);
      }
      if (open) g.disc(n.x, n.z, half + WALK, LAYER.shoulder, SURFACE.loose, TRACK);
      else g.disc(n.x, n.z, half + WALK, LAYER.walk, SURFACE.paving, PAVING);
      if (!alone) g.disc(n.x, n.z, half, LAYER.road, SURFACE.asphalt, ASPHALT);
    }
    for (const a of j.arms) if (a.line.kind === 'lane') mouth(g, n, a, half);
    knot(g, j, areaOf);
    zebras(g, j);
    thresholds(g, j, areaOf);
    paintRoute(g, n, j);
    // A street of the bicycles goes on over the crossing with others, and at its ends as far as the road there.
    const red = n.lines.filter((l) => l.guests);
    const edge = red.length > 1 ? 0 : Math.max(0, ...n.lines.map((l) => (l.guests || !paved(l) ? 0 : l.half)));
    if (red.length === 2) joinRed(g, red[0]!, red[1]!, n);
    else for (const l of red) redden(g, l, n, edge, clearance(l, l.a === n));
    paths(g, j);
    for (const p of bends(n)) rails(g, p);
  } else {
    g.disc(n.x, n.z, half, LAYER.lane, SURFACE.loose, TRACK);
    // Over a dirt road such a way just goes on.
    const ways = n.lines.filter((l) => l.kind === 'route');
    if (ways.length > 1) for (const l of ways) redden(g, l, n, 0, half * 2);
  }
  if (n.lines.some((l) => l.kind === 'rail')) {
    // Boards between the rails.
    const out = roads.map((l) => {
      const [, , dx, dz] = along(l.pts, l.a === n ? 0 : l.length);
      return l.a === n ? [dx, dz] as const : [-dx, -dz] as const;
    });
    roads.forEach((l, k) => {
      const [dx, dz] = out[k]!;
      // Where the road bends on the tracks, both halves end at the line in the middle of the bend.
      const other = roads.length === 2 ? out[1 - k]! : null;
      const [ox, oz] = other && dx * other[0] + dz * other[1] < -0.3 ? other : [-dx, -dz];
      boards(g, n.x, n.z, dx, dz, (dx * oz - dz * ox) / (1 - dx * ox - dz * oz), l.half);
    });
  }
}

/** The direction in which a line leaves one of its ends. */
function leaving(l: Line, n: Node): [number, number] {
  const [, , dx, dz] = along(l.pts, l.a === n ? 0 : l.length);
  return l.a === n ? [dx, dz] : [-dx, -dz];
}

/**
 * A street of the bicycles over a crossing. Its two arms seldom leave the node in one line, so both end on the same
 * cut, half way between their directions: square ends would leave a wedge open on one side of the bend.
 */
function joinRed(g: Painter, a: Line, b: Line, n: Node): void {
  const [ax, az] = leaving(a, n);
  const [bx, bz] = leaving(b, n);
  const d = hypot(bx - ax, bz - az);
  // Across the street where it runs from the one arm into the other.
  const [mx, mz] = d > 0.01 ? [(az - bz) / d, (bx - ax) / d] : [-az, ax];
  for (const l of [a, b]) {
    const [dx, dz] = leaving(l, n);
    const turn = mz * dx - mx * dz;
    // The cosine of half the bend. In a very sharp corner the cut would reach far out.
    const cos = Math.max(0.35, Math.abs(turn));
    /** How far the cut reaches back along the arm: so much is painted here even where the crossing is shorter. */
    const back = (l.half * Math.sqrt(1 - Math.min(1, cos * cos))) / cos + 0.5;
    // A little further than the red of the open road begins: where the street bends there, the two are cut at
    // slightly different angles. Both are of one colour, so nothing shows where they overlap.
    const to = Math.min(Math.max(clearance(l, l.a === n), back) + 1, l.length / 2);
    const p = l.a === n ? slice(l.pts, 0, to) : reversed(slice(l.pts, l.length - to, l.length));
    // A bend of the street closer to the node than the cut reaches would fold the piece over.
    while (p.length > 4 && dist(p[0]!, p[1]!, p[2]!, p[3]!) < back) p.splice(2, 2);
    const left = offset(p, l.half);
    const right = offset(p, -l.half);
    const out = ((turn < 0 ? -1 : 1) * l.half) / cos;
    [left[0], left[1]] = [n.x + mx * out, n.z + mz * out];
    [right[0], right[1]] = [n.x - mx * out, n.z - mz * out];
    for (let k = 2; k < left.length; k += 2) g.piece([left[k - 2]!, left[k - 1]!, left[k]!, left[k + 1]!, right[k]!, right[k + 1]!, right[k - 2]!, right[k - 1]!], LAYER.strip, SURFACE.asphalt, CYCLING);
  }
}

/** Red over what lies on a way for cycles, between two places so far from one of its ends. */
function redden(g: Painter, l: Line, n: Node, from: number, to: number): void {
  const end = Math.min(to, l.length / 2);
  if (end - from < 0.05) return;
  g.ribbon(l.a === n ? slice(l.pts, from, end) : slice(l.pts, l.length - end, l.length - from), -l.half, l.half, LAYER.strip, SURFACE.asphalt, CYCLING);
}

/**
 * Where a way for cycles comes to a road: red over the pavement as far as the kerb. If it goes on at the other side the
 * road is red as well, between two rows of blocks, and the triangles tell who waits: the cars on a small road, the cycles
 * on a wide one, or where they turn onto the road because their own way ends. Hardly any of them crosses at a right angle,
 * so everything ends along the kerb, and the row in front of the cars runs along the way.
 */
function paintRoute(g: Painter, n: Node, j: Junction): void {
  const ways = n.lines.filter((l) => l.kind === 'route');
  const [road] = j.arms;
  if (ways.length === 0 || !road) return;
  const kerb = Math.max(...j.arms.map((a) => a.half));
  const over = ways.length > 1;
  const lead = first(n);
  for (const l of ways) {
    const [dx, dz] = leaving(l, n);
    const { half } = l;
    // Metres along the way to a line beside the road, `by` metres behind the kerb, for whoever is `o` metres from its middle.
    const across = dz * road.dx - dx * road.dz;
    const lean = (dx * road.dx + dz * road.dz) * Math.sign(across);
    const edge = (by: number, o: number): number => (kerb + by - o * lean) / Math.max(0.5, Math.abs(across));
    // The edges come out over the pavement like those of a dirt road, so that one can turn.
    const wide = half + (over ? 0 : 0.9);
    const c = (s: number, o: number): [number, number] => [n.x + dx * s - dz * o, n.z + dz * s + dx * o];
    g.piece([...c(edge(0, -wide), -wide), ...c(edge(WALK + 0.1, -half), -half), ...c(edge(WALK + 0.1, half), half), ...c(edge(0, wide), wide)], LAYER.strip, SURFACE.asphalt, CYCLING);
    // Some of them bend right behind the kerb, or even before it, and then more of the pavement lies on them.
    redden(g, l, n, over ? 0 : Math.max(edge(0, -half), edge(0, half)), Math.max(edge(WALK, -half), edge(WALK, half)) + 2);
    if (over) {
      g.piece([...c(0, -half), ...c(edge(0, -half), -half), ...c(edge(0, half), half), ...c(0, half)], LAYER.strip, SURFACE.asphalt, CYCLING);
      for (const o of [-half - 0.28, half + 0.28]) for (let s = 0.2; s + 0.5 < edge(0, o); s += 0.95) bar(g, n.x, n.z, dx, dz, s, s + 0.5, o - 0.25, o + 0.25);
    }
    // Their points look at whoever has to wait. Those who arrive on the way for cycles are on the left, seen from the road.
    if (!lead) for (let o = -half + 0.35; o < -0.2; o += 0.6) g.piece([...c(edge(0.5, o - 0.2), o - 0.2), ...c(edge(0.5, o + 0.2), o + 0.2), ...c(edge(0.5, o) + 0.6, o)], LAYER.mark, SURFACE.plain, MARKING);
  }
  if (!lead) return;
  for (const a of j.arms) {
    const c = (s: number, o: number): [number, number] => [n.x + a.dx * s - a.dz * o, n.z + a.dz * s + a.dx * o];
    // The way on the side of the road on which they arrive.
    const [wx, wz] = ways.map((l) => leaving(l, n)).find(([x, z]) => z * a.dx - x * a.dz < 0) ?? leaving(ways[0]!, n);
    const across = wz * a.dx - wx * a.dz;
    const steep = Math.max(0.5, Math.abs(across));
    const at = (o: number): number => (ways[0]!.half + 0.9 + o * (wx * a.dx + wz * a.dz) * Math.sign(across)) / steep;
    for (let o = -a.half + 0.5; o < -0.3; o += 0.75) g.piece([...c(at(o - 0.25), o - 0.25), ...c(at(o + 0.25), o + 0.25), ...c(at(o) + 0.75, o)], LAYER.mark, SURFACE.plain, MARKING);
  }
}

/**
 * Where a dirt road meets a street, the asphalt reaches out over the pavement and a bit further,
 * wide at the kerb so that cars can turn, and the dirt begins behind a straight edge.
 */
function mouth(g: Painter, n: Node, a: Arm, half: number): void {
  const end = Math.min(Math.max(a.clear, half + WALK) + 0.8, a.line.length * 0.5);
  const kerb = Math.max(end - WALK - 0.8, 0);
  const part = (s0: number, w0: number, s1: number, w1: number): void => {
    const c = (s: number, o: number): [number, number] => [n.x + a.dx * s - a.dz * o, n.z + a.dz * s + a.dx * o];
    g.piece([...c(s0, -w0), ...c(s1, -w1), ...c(s1, w1), ...c(s0, w0)], LAYER.road, SURFACE.asphalt, ASPHALT);
  };
  const wide = a.half + 1.5;
  part(0, wide, kerb, wide);
  part(kerb, wide, end, a.half);
}

/** Boards from the middle of the tracks outwards. `lean`: metres that their inner end moves on for each metre to the right. */
function boards(g: Painter, x: number, z: number, dx: number, dz: number, lean: number, half: number): void {
  const c = (s: number, o: number): [number, number] => [x + dx * s - dz * o, z + dz * s + dx * o];
  g.piece([...c(lean * half, half), ...c(BOARDS, half), ...c(BOARDS, -half), ...c(-lean * half, -half)], LAYER.mark, SURFACE.plain, 0x7b6f66, { x, z, ux: dx, uz: dz, u: 0, side: 1, wide: half, look: LOOK.boards });
}

/** Where the middles of the dashes are along a border: x and z of each. A large city has thousands of them, and they stay where they are. */
const dashes = new WeakMap<Pts, readonly number[]>();

function dashesOf(p: Pts, length: number, n: number): readonly number[] {
  const known = dashes.get(p);
  if (known) return known;
  const out: number[] = [];
  let k = 0;
  // Metres up to the corner where the piece begins.
  let done = 0;
  for (let c = 2; c < p.length && k < n; c += 2) {
    const [ax, az, bx, bz] = [p[c - 2]!, p[c - 1]!, p[c]!, p[c + 1]!];
    const d = hypot(bx - ax, bz - az);
    for (; k < n && (((k + 0.5) * length) / n <= done + d || c === p.length - 2); k++) {
      const u = d > 0 ? (((k + 0.5) * length) / n - done) / d : 0;
      out.push(ax + (bx - ax) * u, az + (bz - az) * u);
    }
    done += d;
  }
  dashes.set(p, out);
  return out;
}

/** The line where a city ends, in red and white, over whatever lies there. */
export function paintFence(g: Painter, parts: readonly Pts[]): void {
  g.deck = false;
  for (const p of parts) {
    const length = lengthOf(p);
    const n = Math.max(1, Math.round(length / DASH));
    const at = dashesOf(p, length, n);
    for (let k = 0; k < n; k++) {
      if (g.near(at[k * 2]!, at[k * 2 + 1]!, DASH)) g.ribbon(slice(p, (k * length) / n, ((k + 1) * length) / n), -0.3, 0.3, LAYER.rail, SURFACE.plain, k % 2 ? MARKING : WARNING);
    }
  }
}

/** What is seen of quays and bridges from the side. */
export function paintWalls(g: Painter, lines: readonly Line[], decks: readonly Deck[], areaOf: (b: Block | null) => Area): void {
  for (const l of lines) {
    if (ROADS[l.kind] || l.kind === 'rail' || l.kind === 'river') continue;
    // A dock ends in a wall towards anything else: water, or a beach that goes down to it.
    const left = docks(areaOf(l.left));
    if (left === docks(areaOf(l.right))) continue;
    const p = l.pts;
    for (let k = 2; k < p.length; k += 2) {
      if (left) g.wall(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!, -5, WALL);
      else g.wall(p[k]!, p[k + 1]!, p[k - 2]!, p[k - 1]!, -5, WALL);
    }
  }
  for (const d of decks) {
    const r = offset(d.pts, d.half);
    const o = offset(d.pts, -d.half);
    for (let k = 2; k < r.length; k += 2) {
      g.wall(r[k - 2]!, r[k - 1]!, r[k]!, r[k + 1]!, -0.9, GIRDER);
      g.wall(o[k]!, o[k + 1]!, o[k - 2]!, o[k - 1]!, -0.9, GIRDER);
    }
  }
}
