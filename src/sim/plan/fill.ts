/**
 * What stands on the plan: buildings along the streets of a block, furniture along a street,
 * and trees and the like on open land. Pure: always the same for the same plan.
 */
import { atan2, cos, hypot, sin } from '../../core/exact';
import { clamp } from '../../core/math';
import { Rng, hash, hash01 } from '../../core/rng';
import { AFLOAT, ARCH, type Archetype, type ArchKey } from '../archetypes';
import { paint, parked } from '../fleet';
import { Act, type Held, type Role } from '../folk';
import { ISLE, LANESIDE, PLATFORM, RAISED, SHELTER, SIGN, SWING, TRACKSIDE, edge, reachOf, type Bay } from './bays';
import { civic, isCivic, isStation } from './civic';
import type { Crowd } from './crowds';
import { Nearby } from './nearby';
import { layDam } from './damyard';
import { layFair } from './fairground';
import { layPad } from './launchyard';
import { layMall } from './mallyard';
import { layOffice, waitingArea } from './officeyard';
import { layStadium } from './stadiumyard';
import { layZoo } from './zooyard';
import { layOdd } from './oddyard';
import { atEnd, spot as opening, type Berth, type Drive } from './drives';
import { depot, gates } from './gates';
import type { Area } from './face';
import type { Guide } from './finds';
import { eatery, figure, food } from './eats';
import { carpark } from './carparks';
import { errand, parking } from './errands';
import { camp, field, meadow, settle } from './farm';
import { entrance, type Heap, type Pad } from './plot';
import type { Round } from '../rounds';
import { clearOf, type Yard } from './stands';
import { settleIn, sitter, takeSeats } from './folk';
import type { Climb } from './macro';
import { LANDING } from './ferries';
import { pitches } from './pitches';
import { OVER_SHIPS, REACH_OUT, STRIP, wharf, type Port } from './port';
import { ROADS, type Block, type Line } from './net';
import { laneFor } from './profile';
import { along, area2, away, centroid, inside, inset, lengthOf, locate, reversed, triangles, type Pts } from './shape';
import { ASPHALT, LAWN, SURFACE, paved, type Surface } from './ground';
import { reach } from './routes';
import { POLE, type Poles } from './tramway';
import { DECK, NARROW, ON, RAMP, SLAB_LONG, platformOf } from './platforms';
import { PLANTED, SHELTERED, kerbed, planted, railed, verge } from './tracks';
import { SLOPE, docks } from './land';
import type { junction } from './streets';
import { PLAIN, SHOPFRONTS, TRADES, chance, choose, tradeNumber, type Front } from '../trades';
import { WALK, clearance, round, turning } from './streets';
import { terraces, type Part, type Terrace } from './terraces';
import { FLOORS } from './floors';
import { THINGS, type Given } from './real';
import { PAINTED } from '../../cities/paints';
import { POST, byBench, byDoor, byWall, type Small } from './tidy';
import { gardens, home, square, type Heart } from './villages';

export interface Item {
  arch: Archetype;
  /** World coordinates. */
  x: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  tint: number;
  /** An animal strays this far from its place, and a machine gets no further than this. Without a `round` it drives this far to and fro. */
  roam?: number;
  /** Somebody who walks round and round this point at so many metres per second, `roam` metres from it. */
  ring?: readonly [x: number, z: number, pace: number];
  /** The way of a machine up one row and down another one. */
  round?: Round;
  /** Where it stands instead, if that is in the same chunk: the place above decides which chunk it belongs to. */
  to?: { x: number; z: number };
  /** Metres above the ground or the water, and people on board. */
  y?: number;
  /** Stands on the thing right before it, and falls when that one goes. */
  on?: boolean;
  riders?: number;
  /** People who do something particular. `day`: at night hardly any of them are there. */
  folk?: { act?: Act; role?: Role; held?: Held; day?: boolean };
  /** A parked car that is there only when its rank is below the share of its kind of place, see crowds.ts. */
  busy?: readonly [when: Crowd, rank: number];
  /** Businesses on the ground floor. */
  fronts?: readonly Front[];
  /** A wire: the places at both ends where a mast holds it, as x and z in turn. */
  hung?: readonly [number, number, number, number];
  /** A mast beside the track: the place at the end of its arm, where it holds the wire. */
  holds?: readonly [number, number];
  /** It came with an event of the year, see feasts.ts. */
  keepsake?: true;
  /** It marks the border of a real city: it is only drawn, and nothing can take it. */
  mark?: true;
}

/** Where a business opens onto a street. */
export interface Doorstep {
  /** Number of the line, the side of it (1 right, -1 left) and metres along it. */
  line: number;
  side: number;
  s: number;
  /** Width of the front, and which way along the line its door is. */
  w: number;
  door: number;
  trade: number;
  /** Nothing may stand in front of it: the pavement is too narrow. */
  bare?: true;
}

/** So many of the ordinary streets of a real city have a bag at a basket, on each side. */
const RARE = 0.12;

/** A place on a ground floor where a business can be. */
interface Window {
  item: Item;
  line: Line;
  ahead: boolean;
  /** Metres along the line, and the middle of the front. */
  d: number;
  x: number;
  z: number;
  /** Which one of the building. */
  at: readonly [x: number, w: number];
}
/** A business of the map moves so many metres at most, to where the building has a window for it. */
export const MOVED = 9;
/** One with a name of its own may move further, so that it is there. */
export const MOVED_NAMED = 20;
/** In a real city a shop front stands so many metres behind the edge of its street at most: the pavements are wide there. */
const SET_BACK = 14;
/** Between shops so close to each other there is another one. */
const AMONG = 16;

const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55, 0xa3b84b] as const;
/** Where lamps stand along a way for cycles. */
const LIT: ReadonlySet<Area> = new Set<Area>(['suburbs', 'oldtown', 'downtown', 'village', 'fishing', 'industrial', 'harbour', 'park']);
const LEAVES_OLD = [0x6fa04c, 0xd9a441, 0xc9743c, 0x88ad55] as const;
const PINES = [0x3e7a5a, 0x4a8a5e, 0x356b57] as const;
export const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
/** Colours of what stands on the pavement in front of a business. The rest has that of its awning. */
const GOODS: Partial<Record<ArchKey, number>> = { crate: 0xffffff, barrel: 0x9d6b45, planter: 0x5f9e4a, flowers: 0xf2b8c6, bench: 0xffffff, postbox: 0xe0a52e, bike: 0x2fa39a };
const BOATS = [0xf2efe6, 0xd9574a, 0x2f7fa8, 0xf0b63c] as const;
const WHITE = [0xffffff] as const;
const STONES = [0xa9a49a, 0x98938a, 0xb9b4aa] as const;
const HIVIS = [0xf08a2c, 0xf4d35e] as const;

const WALLS: Partial<Record<Area, readonly number[]>> = {
  suburbs: [0xf4e3c1, 0xf2b8a0, 0xa9cfc4, 0xf6d27a, 0xe9ecef, 0xb9c7e6],
  oldtown: [0xe8a35c, 0xd97b66, 0xf0cf8e, 0xe6b8a2, 0xc9d3b0, 0xf3e6cf],
  downtown: [0x5fa3b8, 0x3f6f95, 0xd9e3e8, 0xc98f63, 0x4c5a80, 0x7fc0b4, 0xe4d5bd],
  harbour: [0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a, 0xe8e2d2, 0xe07f3a],
  industrial: [0xb5654a, 0xcdb58c, 0x8d9aa5, 0x9d7b63, 0xd8cdb5],
  village: [0xf3ead3, 0xe6d3b0, 0xf0e4d4, 0xd9b48c, 0xc9b9a6],
  fishing: [0xb5473c, 0x2f6f8f, 0xf0c04a, 0xf2efe6, 0x4a7f6a, 0xd98a4e],
  beach: [0xe4574c, 0x2f8f9d, 0xf4b942, 0xf2efe6, 0x6fae9a, 0xf2a7b8],
  food: [0xf6e3c0, 0xf2c4a4, 0xf4d58a, 0xcfe0d2, 0xf3ece0, 0xe9b7a2],
  power: [0xb5654a, 0xcdb58c, 0x8d9aa5, 0xd8cdb5],
  landfill: [0xcdb58c, 0x8d9aa5, 0x9d7b63],
  site: [0x5fa3b8, 0x3f6f95, 0xd9e3e8, 0xc98f63, 0xe4d5bd],
  hospital: [0xf4e3c1, 0xa9cfc4, 0xe9ecef, 0xb9c7e6],
  precinct: [0xf4e3c1, 0xe9ecef, 0xb9c7e6, 0xf6d27a],
  firestation: [0xf4e3c1, 0xf2b8a0, 0xf6d27a, 0xe9ecef],
  school: [0xf4e3c1, 0xf2b8a0, 0xa9cfc4, 0xf6d27a],
  sports: [0xf4e3c1, 0xa9cfc4, 0xf6d27a, 0xe9ecef],
  cemetery: [0xf4e3c1, 0xe9ecef, 0xb9c7e6],
  walled: [0xf3ead3, 0xe8c9a0, 0xd9a78a, 0xc9d3b0, 0xf0cf8e],
  alpine: [0xb98556, 0xa9713f, 0xc99a63, 0x9c6b45],
  yule: [0xb9713a, 0xa8622f, 0xc9834a, 0xb5553c],
};

interface Box {
  x: number;
  z: number;
  /** Direction of its width, and half sizes. */
  ux: number;
  uz: number;
  hw: number;
  hd: number;
}

/** A line, and how far everything keeps from it. */
interface Limit {
  pts: Pts;
  keep: number;
  shore?: boolean;
  /** West, north, east and south of it, once somebody has asked. */
  box?: readonly [number, number, number, number];
}

/** Is a place closer to a line than what keeps from it, and `r` metres more? */
function tight(l: Limit, x: number, z: number, r: number): boolean {
  if (!l.box) {
    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < l.pts.length; k += 2) {
      box[0] = Math.min(box[0], l.pts[k]!);
      box[1] = Math.min(box[1], l.pts[k + 1]!);
      box[2] = Math.max(box[2], l.pts[k]!);
      box[3] = Math.max(box[3], l.pts[k + 1]!);
    }
    l.box = box;
  }
  // Most of them are far away. A little more than needed, so that rounding never decides.
  const by = l.keep + r + 0.01;
  const [w, n, e, s] = l.box;
  if (x < w - by || x > e + by || z < n - by || z > s + by) return false;
  return away(l.pts, x, z) < l.keep + r;
}

/** How far buildings keep from the middle of each line. */
function keep(l: Line): number {
  if (paved(l)) return l.half + WALK + 0.2;
  switch (l.kind) {
    case 'lane':
    case 'route':
      return l.half + 1;
    case 'rail':
      return l.half + 1.6;
    case 'river':
      return l.half + 14;
    case 'shore':
      return 14;
    default:
      return 0.6;
  }
}

export class Lot {
  readonly out: Item[] = [];
  readonly boxes: Box[] = [];
  readonly doorsteps: Doorstep[] = [];
  private next = -1;
  /** Ground that is not the same as the rest of the block. */
  readonly pads: Pad[] = [];
  /** Where nothing is put at a free spot, see `bare` in real.ts. */
  bare: readonly Pts[] = [];
  readonly heaps: Heap[] = [];
  /** Ways in from the road. */
  readonly drives: Drive[] = [];
  /** And where vehicles stand in there. */
  readonly yards: Yard[] = [];
  /** The way to the nearest town, for whatever is connected to it. */
  town: readonly [number, number] = [0, 0];
  /** What a whole village has only here. */
  heart: Heart | null = null;
  /** So many large signs may still go up. */
  figures: number;
  readonly rng: Rng;
  readonly walls: readonly number[];
  /** Animals in enclosures, see zooyard.ts. */
  readonly fenced = new Set<Item>();
  readonly limits: Limit[];
  /** Finds the boxes near a place, in a block with very many. */
  crowd: Nearby<Box> | null = null;
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;

  constructor(
    readonly block: Block,
    readonly area: Area,
    readonly seed: number,
    obstacles: readonly Pts[],
    /** The stops along a line. */
    readonly berths: (l: Line) => readonly Berth[] = () => [],
  ) {
    this.rng = new Rng(hash(seed, block.id % 4294967296, Math.floor(block.id / 4294967296), 700));
    this.walls = WALLS[area] ?? WHITE;
    this.figures = block.figure ? 1 : 0;
    this.limits = block.ring.map((s) => ({ pts: s.line.pts, keep: keep(s.line), shore: s.line.kind === 'shore' }));
    // A river may also begin or end at a corner. Only lines of the same face: others may not be there yet.
    const own = Math.floor(block.id / 16384);
    for (const { line, ahead } of block.ring) {
      for (const l of (ahead ? line.a : line.b).lines) {
        if ((l.kind === 'river' || l.kind === 'shore') && Math.floor(l.id / 16384) === own && l.left !== block && l.right !== block) this.limits.push({ pts: l.pts, keep: keep(l), shore: l.kind === 'shore' });
      }
    }
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let k = 0; k < block.pts.length; k += 2) {
      x0 = Math.min(x0, block.pts[k]!);
      x1 = Math.max(x1, block.pts[k]!);
      z0 = Math.min(z0, block.pts[k + 1]!);
      z1 = Math.max(z1, block.pts[k + 1]!);
    }
    this.x0 = x0;
    this.z0 = z0;
    this.x1 = x1;
    this.z1 = z1;
    for (const pts of obstacles) this.limits.push({ pts, keep: 7 });
    for (const s of block.ring) {
      const n = s.ahead ? s.line.a : s.line.b;
      if (turning(n)) this.limits.push({ pts: [n.x, n.z, n.x + 0.1, n.z], keep: round(n) + WALK + 0.2 });
    }
  }

  /** How far buildings keep from the middle of a line. */
  inset(line: Line): number {
    return keep(line);
  }

  /** Keeps a strip free from now on, `by` metres to both sides of a line. */
  spare(pts: Pts, by: number): void {
    this.limits.push({ pts, keep: by });
  }

  /** How close to the water of its quays one may build from now on. */
  hem(by: number): void {
    for (const l of this.limits) if (l.shore) l.keep = by;
  }

  /** Is there room for a rectangle with this middle, direction and size? */
  fits(x: number, z: number, ux: number, uz: number, hw: number, hd: number, gap = 0.25): boolean {
    const taken = (b: Box): boolean => touch(b, x, z, ux, uz, hw + gap, hd + gap);
    if (this.crowd ? this.crowd.some(x, z, hw + hd + gap * 2, taken) : this.boxes.some(taken)) return false;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        if (i === 0 && j === 0 && hw + hd > 6) continue;
        const px = x + ux * hw * i - uz * hd * j;
        const pz = z + uz * hw * i + ux * hd * j;
        if (!inside(this.block.pts, px, pz)) return false;
        for (const l of this.limits) if (tight(l, px, pz, 0)) return false;
      }
    }
    return true;
  }

  /** Keeps a rectangle free of whatever is placed from now on. */
  hold(x: number, z: number, ux: number, uz: number, hw: number, hd: number): void {
    this.boxes.push({ x, z, ux, uz, hw, hd });
  }

  /** Is there nothing within `r` metres of this place? It has to lie in the block: that is not looked at. */
  free(x: number, z: number, r: number): boolean {
    for (const l of this.limits) if (tight(l, x, z, r)) return false;
    const close = (b: Box): boolean => {
      const dx = x - b.x;
      const dz = z - b.z;
      const u = Math.max(0, Math.abs(dx * b.ux + dz * b.uz) - b.hw);
      const v = Math.max(0, Math.abs(dz * b.ux - dx * b.uz) - b.hd);
      return u * u + v * v < r * r;
    };
    return !(this.crowd ? this.crowd.some(x, z, r, close) : this.boxes.some(close));
  }

  /** How far one may stray from here in any direction without leaving the block or running into a building. */
  room(x: number, z: number): number {
    let r = Infinity;
    for (const l of this.limits) r = Math.min(r, away(l.pts, x, z) - l.keep);
    for (const b of this.boxes) if (b.hw + b.hd > 2.4) {
      const u = Math.max(0, Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) - b.hw);
      const v = Math.max(0, Math.abs((x - b.x) * b.uz - (z - b.z) * b.ux) - b.hd);
      r = Math.min(r, Math.sqrt(u * u + v * v));
    }
    return r;
  }

  put(key: ArchKey, x: number, z: number, yaw: number, tint: number, sx = 1, sy = sx, sz = sx, solid = true): void {
    const arch = ARCH[key];
    this.out.push({ arch, x, z, yaw, sx, sy, sz, tint });
    if (solid) this.boxes.push({ x, z, ux: cos(yaw), uz: -sin(yaw), hw: (arch.w * sx) / 2, hd: (arch.d * sz) / 2 });
  }

  /** Tries to place something with its front towards (fx, fz). */
  place(key: ArchKey, x: number, z: number, fx: number, fz: number, tint: number, sx = 1, sy = sx, sz = sx, gap = 0.25): boolean {
    const a = ARCH[key];
    const yaw = atan2(fx, fz);
    if (this.bare.some((p) => inside(p, x, z))) return false;
    if (!this.fits(x, z, cos(yaw), -sin(yaw), (a.w * sx) / 2, (a.d * sz) / 2, gap)) return false;
    this.put(key, x, z, yaw, tint, sx, sy, sz);
    return true;
  }

  /** Drops n things at random free spots. */
  scatter(key: ArchKey, n: number, tints: readonly number[], lo = 1, hi = 1, gap = 0.4): void {
    const { rng } = this;
    for (let k = 0; k < n; k++) {
      for (let t = 0; t < 3; t++) {
        const a = rng.range(0, 6.283);
        const s = rng.range(lo, hi);
        if (this.place(key, rng.range(this.x0, this.x1), rng.range(this.z0, this.z1), sin(a), cos(a), rng.pick(tints), s, s, s, gap)) break;
      }
    }
  }

  /**
   * Opens businesses on the ground floor of what was just built along a street, `d` metres along
   * it. Its luck comes from the place, so that nothing else in the block changes.
   */
  open(line: Line, ahead: boolean, d: number): void {
    const it = this.out[this.out.length - 1]!;
    const spec = SHOPFRONTS[it.arch.key];
    if (!spec) return;
    const { area, seed } = this;
    const p = it.arch === ARCH.cornershop || line.trading ? 1 : chance(area, line.kind === 'link');
    const fronts: Front[] = [];
    const [ux, uz] = [cos(it.yaw), -sin(it.yaw)];
    for (const [x, w] of spec.at) {
      const px = it.x + ux * x * it.sx;
      const pz = it.z + uz * x * it.sx;
      if (hash01(seed, Math.round(px * 4), Math.round(pz * 4), 775) >= p) continue;
      const f = { ...choose(seed, area, line.id, px, pz, this.next), x, w };
      this.next = f.trade;
      fronts.push(f);
      // Seen from the street its left is where the walk along the block came from.
      const at = d - x * it.sx;
      this.doorsteps.push({ line: line.id, side: ahead ? 1 : -1, s: ahead ? at : line.length - at, w: w * it.sx, door: ahead ? -1 : 1, trade: f.trade });
    }
    if (fronts.length > 0) it.fronts = fronts;
  }

  /** The places for businesses on the ground floor of what was just built, `d` metres along a street. */
  windows(line: Line, ahead: boolean, d: number): Window[] {
    const item = this.out[this.out.length - 1]!;
    const spec = SHOPFRONTS[item.arch.key];
    const [s, c] = [sin(item.yaw), cos(item.yaw)];
    return (spec?.at ?? []).map((at) => {
      const [u, v] = [at[0] * item.sx, spec!.z * item.sz];
      return { item, line, ahead, d: d - u, x: item.x + c * u + s * v, z: item.z - s * u + c * v, at };
    });
  }

  /**
   * Opens the businesses that a map knows, each at a window close to its place. Where neighbours want the same one, they
   * move along so that as many as can be find one, those with a name of their own first. Among them there are some
   * that the map does not know: those only say that they are shops. Everywhere else the ground floor stays a plain one.
   */
  settle(windows: readonly Window[], shops: readonly number[], named: readonly number[] = []): void {
    const names = new Map<number, number>();
    for (let k = 0; k < named.length; k += 2) names.set(named[k]! * 3, named[k + 1]!);
    /** Of each business, the windows within reach, the closest first. */
    const reach = new Map<number, [far: number, window: number][]>();
    for (let k = 0; k < shops.length; k += 3) {
      const near: [number, number][] = [];
      windows.forEach((w, n) => {
        const far = hypot(w.x - shops[k + 1]!, w.z - shops[k + 2]!);
        if (far <= (names.has(k) ? MOVED_NAMED : MOVED)) near.push([far, n]);
      });
      reach.set(k, near.sort((a, b) => a[0] - b[0] || a[1] - b[1]));
    }
    const held = new Map<number, number>();
    const take = (k: number, asked: Set<number>): boolean => {
      const near = reach.get(k)!;
      const free = near.find(([, n]) => !held.has(n));
      if (free) {
        held.set(free[1], k);
        return true;
      }
      return near.some(([, n]) => {
        if (asked.has(n)) return false;
        asked.add(n);
        if (!take(held.get(n)!, asked)) return false;
        held.set(n, k);
        return true;
      });
    };
    const closest = (k: number): number => reach.get(k)![0]?.[0] ?? MOVED;
    [...reach.keys()].sort((a, b) => Number(names.has(b)) - Number(names.has(a)) || closest(a) - closest(b) || a - b).forEach((k) => take(k, new Set()));
    const trades = new Map<number, number>();
    const signs = new Map<number, number>();
    for (const [n, k] of held) {
      trades.set(n, shops[k]!);
      if (names.has(k)) signs.set(n, PLAIN + 1 + names.get(k)!);
    }
    const known = [...trades.keys()].map((n) => windows[n]!);
    windows.forEach((w, n) => {
      if (trades.has(n)) return;
      const near = (way: number): boolean => known.some((o) => o.line === w.line && o.ahead === w.ahead && (o.d - w.d) * way > 0 && (o.d - w.d) * way < AMONG);
      if (near(1) && near(-1)) trades.set(n, tradeNumber('shop'));
    });
    // In a street of shops the rest have a front too, which again only says that it is a shop.
    windows.forEach((w, n) => {
      if (!trades.has(n) && w.line.trading) trades.set(n, tradeNumber('shop'));
    });
    windows.forEach(({ item, line, ahead, d, x, z, at: [mid, w] }, n) => {
      const trade = trades.get(n);
      if (trade === undefined) return;
      item.fronts = [...(item.fronts ?? []), { trade, name: signs.get(n) ?? PLAIN, x: mid, w }];
      const bare = !line.foot && away(line.pts, x, z) < line.half + WALK - 0.2;
      this.doorsteps.push({ line: line.id, side: ahead ? 1 : -1, s: ahead ? d : line.length - d, w: w * item.sx, door: ahead ? -1 : 1, trade, ...(bare ? { bare } : {}) });
    });
  }

  /** Walks along every street of the block. `at` returns how far to go on. */
  front(visit: (place: (d: number, o: number) => [number, number, number, number], left: number, line: Line, ahead: boolean, from: number) => number): void {
    for (const s of this.block.ring) {
      const { line } = s;
      if (!ROADS[line.kind]) continue;
      const pts = s.ahead ? line.pts : reversed(line.pts);
      const inset = keep(line);
      let d = 2;
      for (let guard = 0; guard < 200 && d < line.length - 2; guard++) {
        const from = d;
        const place = (t: number, o: number): [number, number, number, number] => {
          const [x, z, dx, dz] = along(pts, Math.min(from + t, line.length));
          return [x - dz * (inset + o), z + dx * (inset + o), dz, -dx];
        };
        d += Math.max(1.5, visit(place, line.length - d, line, s.ahead, from));
      }
    }
  }
}

/** Do two rectangles overlap? */
function touch(a: Box, x: number, z: number, ux: number, uz: number, hw: number, hd: number): boolean {
  const dx = x - a.x;
  const dz = z - a.z;
  const r = a.hw + a.hd + hw + hd;
  if (dx * dx + dz * dz > r * r) return false;
  const c = Math.abs(a.ux * ux + a.uz * uz);
  const s = Math.abs(a.ux * uz - a.uz * ux);
  if (Math.abs(dx * a.ux + dz * a.uz) > a.hw + hw * c + hd * s) return false;
  if (Math.abs(-dx * a.uz + dz * a.ux) > a.hd + hw * s + hd * c) return false;
  if (Math.abs(dx * ux + dz * uz) > hw + a.hw * c + a.hd * s) return false;
  return Math.abs(-dx * uz + dz * ux) <= hd + a.hw * s + a.hd * c;
}

/** A row of buildings along all streets. */
function row(l: Lot, pick: (line: Line) => [ArchKey, number, number, number, number], set: () => number, gap: () => number): void {
  l.front((place, left, line, ahead, from) => {
    const kitchen = eatery(l.rng, l.area);
    const [key, sx, sy, sz, tint] = kitchen ? [kitchen, 1, 1, 1, l.rng.pick(l.walls)] : pick(line);
    const a = ARCH[key];
    const w = a.w * sx;
    if (w > left + 4) return left;
    const o = set();
    const [x, z, fx, fz] = place(w / 2, o + (a.d * sz) / 2);
    if (!l.place(key, x, z, fx, fz, tint, sx, sy, sz, 0)) return 2.5;
    l.open(line, ahead, from + w / 2);
    figure(l);
    return w + gap();
  });
}

function suburbs(l: Lot): void {
  const { rng } = l;
  carpark(l);
  row(
    l,
    // What people need every day is around the corner, most of it on the main road.
    (line) =>
      rng.chance(line.kind === 'link' ? 0.34 : 0.09)
        ? ['cornershop', rng.range(0.9, 1), rng.range(0.75, 0.95), 0.9, rng.pick(l.walls)]
        : rng.chance(0.3) ? ['villa', rng.range(0.9, 1.1), rng.range(0.9, 1.1), 1, rng.pick(l.walls)] : ['house', rng.range(0.9, 1.15), rng.range(0.9, 1.15), 1, rng.pick(l.walls)],
    () => rng.range(3.4, 6),
    () => rng.range(4.2, 7.5),
  );
  // Drives with cars, then what people keep in their gardens.
  l.front((place) => {
    if (rng.chance(0.5)) {
      const [key, tint] = parked(rng, 'drive');
      const [x, z, fx, fz] = place(1.5, 0.2 + ARCH[key].d / 2);
      if (l.place(key, x, z, fx, fz, tint, 1, 1, 1, 0.3) && key === 'electric') l.place('charger', x + fz * 1.45, z - fx * 1.45, -fz, fx, 0xf4f6f4, 1, 1, 1, 0.05);
    }
    return rng.range(9, 17);
  });
  l.front((place) => {
    const [x, z, fx, fz] = place(2, 0.4);
    if (rng.chance(0.5)) l.place('hedge', x, z, fx, fz, rng.pick(LEAVES), 1, 1, 1, 0.1);
    return 4.4;
  });
  const n = l.block.area / 1000;
  l.scatter('shed', rng.int(3), [0x4f6d7a, 0x9c4f4a, 0x6b5876]);
  l.scatter('trampoline', rng.int(2), [0x2f7fa8, 0xe4574c]);
  l.scatter('swing', rng.int(2), [0xe4574c, 0xf4b942]);
  l.scatter('tree', Math.round(3 * n), LEAVES, 0.8, 1.15);
  l.scatter('bush', Math.round(3 * n), LEAVES, 0.7, 1.1);
  l.scatter('flowers', Math.round(n), [0xf2b8c6, 0xf4d35e, 0xffffff]);
  l.scatter('person', rng.int(4), CLOTHES);
}

function village(l: Lot): void {
  const { rng } = l;
  const [cx, cz] = centroid(l.block.pts);
  if (rng.chance(0.1)) l.place('church', cx, cz, 0, 1, rng.pick(l.walls), 0.85);
  carpark(l);
  row(
    l,
    (line) => (rng.chance(line.kind === 'link' ? 0.8 : 0.24) ? ['cornershop', 0.95, rng.range(0.92, 0.98), 0.9, rng.pick(l.walls)] : ['house', rng.range(0.85, 1.15), rng.range(0.85, 1.05), rng.range(0.9, 1.1), rng.pick(l.walls)]),
    () => rng.range(0.6, 4),
    () => rng.range(1.5, 9),
  );
  const n = l.block.area / 1000;
  l.scatter('shed', 1 + rng.int(2), [0x8a5a44, 0x6b5876]);
  l.scatter('bigtree', 1 + Math.round(n), LEAVES, 0.7, 1);
  l.scatter('haystack', rng.int(2), [0xe3c169], 0.85, 1);
  l.scatter('flowers', Math.round(n), [0xf2b8c6, 0xf4d35e, 0xffffff]);
  l.scatter('tree', Math.round(4 * n), LEAVES_OLD, 0.8, 1.2);
  l.scatter('bush', Math.round(3 * n), LEAVES, 0.7, 1.2);
  l.scatter('barrel', rng.int(4), [0x9d6b45]);
  l.scatter('person', rng.int(4), CLOTHES);
}

function oldtown(l: Lot): void {
  const { rng } = l;
  const [cx, cz] = centroid(l.block.pts);
  const roll = rng.next();
  if (roll < 0.11) {
    // A market square.
    l.place(rng.chance(0.6) ? 'fountain' : 'statue', cx, cz, 0, 1, 0xffffff);
    carpark(l, true);
    l.scatter('marketstall', 9, [0xd9574a, 0x3f8f86, 0xf0b63c], 0.9, 1.05, 0.8);
    l.scatter('table', 8, [0xd9574a, 0xf4d9a0]);
    l.scatter('bench', 4, WHITE);
    l.scatter('crate', 6, WHITE, 0.7, 1);
    l.scatter('tree', 6, LEAVES_OLD, 0.9, 1.1);
    l.scatter('person', 12, CLOTHES);
    return;
  }
  if (roll < 0.17 && l.place('church', cx, cz, 0, 1, rng.pick([0xf3e6cf, 0xe6b8a2, 0xc9b28f]), rng.range(0.9, 1.15))) {
    carpark(l, true);
    l.scatter('bigtree', 9, LEAVES_OLD, 0.7, 1);
    l.scatter('bench', 5, WHITE);
    l.scatter('flowers', 5, [0xf2b8c6, 0xf4d35e]);
    return;
  }
  carpark(l);
  row(
    l,
    () => {
      const key = rng.chance(0.26) ? 'cornershop' : 'rowhouse';
      const [sx, sy] = [rng.range(0.82, 1.15), rng.range(0.75, 1.25)];
      // Under the awning of a low shop there would be no room for the parasols of the pavement.
      return [key, sx, key === 'cornershop' ? 0.92 + (sy - 0.75) * 0.66 : sy, rng.range(0.9, 1.1), rng.pick(l.walls)];
    },
    () => 0.1,
    () => (rng.chance(0.12) ? rng.range(2.4, 5) : 0.06),
  );
  l.scatter('tree', 3, LEAVES_OLD, 0.8, 1.2);
  l.scatter('shed', rng.int(2), [0x9c4f4a, 0x6b5876]);
  l.scatter('table', rng.int(4), [0xd9574a, 0x3f8f86]);
  l.scatter('crate', rng.int(5), WHITE, 0.6, 1);
  l.scatter('barrel', rng.int(3), [0x9d6b45]);
}

function downtown(l: Lot, grand: number): void {
  const { rng } = l;
  if (rng.chance(0.12)) {
    const [cx, cz] = centroid(l.block.pts);
    l.place(rng.chance(0.5) ? 'statue' : 'fountain', cx, cz, 0, 1, 0xffffff);
    carpark(l, true);
    l.scatter('foodtruck', 3, [0xe4574c, 0xf4b942, 0x3f8f86], 1, 1, 0.6);
    l.scatter('kiosk', 1, [0x3f8f86, 0xd9574a]);
    l.scatter('flowerkiosk', 1, [0x3f8f86, 0x8a5aa8]);
    l.scatter('planter', 10, LEAVES);
    l.scatter('bench', 9, WHITE);
    l.scatter('tree', 9, LEAVES, 0.8, 1);
    l.scatter('worker', 14, [0x3d4a66, 0x59616e, 0xf2efe6, 0x7a4b52]);
    return;
  }
  carpark(l);
  row(
    l,
    () => {
      const r = rng.next();
      const key: ArchKey = r < 0.08 + 0.26 * grand ? 'spire' : r < 0.5 ? 'tower' : r < 0.78 ? 'office' : 'slab';
      return [key, rng.range(0.86, 1.1), rng.range(0.6, 0.95) + 0.3 * grand, rng.range(0.86, 1.05), rng.pick(l.walls)];
    },
    () => rng.range(0.4, 2.2),
    () => rng.range(1.2, 5),
  );
  row(
    l,
    () => ['cornershop', rng.range(0.8, 1), rng.range(0.92, 1.3), 0.9, rng.pick(l.walls)],
    () => 0.4,
    () => rng.range(1, 6),
  );
  l.scatter('tree', 4, LEAVES, 0.8, 1.05);
  l.scatter('planter', 4, LEAVES);
  l.scatter('bench', 2, WHITE);
  l.scatter('worker', 5, [0x3d4a66, 0x59616e, 0xf2efe6]);
}

/** What stands on the piers and along the quay of a big harbour. Whatever has no room there is left out. */
function pier(l: Lot, port: Port): void {
  l.hem(0.5);
  for (const s of port.ashore) {
    if (s.x < l.x0 || s.x > l.x1 || s.z < l.z0 || s.z > l.z1) continue;
    const arch = ARCH[s.key];
    const yaw = atan2(s.fx, s.fz);
    // Its arm hangs over the water, the legs have to stand on the pier.
    const over = s.key === 'gantry' ? REACH_OUT + 0.6 : s.key === 'quaycrane' ? OVER_SHIPS + 0.6 : 0;
    const x = s.x - (s.fx * over) / 2;
    const z = s.z - (s.fz * over) / 2;
    const small = arch.w * arch.d < 2;
    if (!l.fits(x, z, cos(yaw), -sin(yaw), (arch.w * s.scale) / 2, (arch.d * s.scale - over) / 2, small ? 0.05 : 0.25)) continue;
    l.put(s.key, s.x, s.z, yaw, s.tint, s.scale);
    if (s.folk) l.out[l.out.length - 1]!.folk = s.folk;
    if (s.high) l.out[l.out.length - 1]!.sy = s.high;
    if (s.roam !== undefined) l.out[l.out.length - 1]!.roam = s.roam;
  }
  l.hem(14);
}

function yards(l: Lot, port: Port | null): void {
  const { rng } = l;
  if (port) {
    pier(l, port);
    gates(l, port);
    // Where the cars wait for the ferry nothing else has a place.
    l.spare(port.apron, 13);
    if (port.quay.jetty === LANDING) return void l.scatter('tree', 4, LEAVES, 0.7, 1);
  }
  const [mx, mz] = centroid(l.block.pts);
  const large = port !== null && wharf(port.quay, mx, mz);
  // Where neither a gate of the port nor the way to a shop leads in, the containers still came on lorries.
  if (l.area === 'harbour' && !large && l.drives.length === 0) depot(l);
  // Nothing else in front of the stacks, not even a crate.
  if (large) l.hem(STRIP);
  else carpark(l);
  // A shop, a petrol station or a car park in it has brought its own.
  if (!port && l.drives.length === 0) entrance(l, 6.5, 20);
  row(
    l,
    () => {
      const r = rng.next();
      return port || r < 0.4
        ? ['warehouse', rng.range(0.85, 1.2), rng.range(0.9, 1.2), rng.range(0.9, 1.2), rng.pick(l.walls)]
        : ['factory', rng.range(0.85, 1.15), rng.range(0.9, 1.2), rng.range(0.9, 1.1), rng.pick(l.walls)];
    },
    () => rng.range(2, 5),
    () => rng.range(4, 16),
  );
  const n = l.block.area / 4000;
  if (!port) {
    l.scatter('tank', Math.round(rng.range(0, 1.6) * n), [0xe8e2d2, 0xb9d3d6, 0xf0c98a], 0.8, 1.15, 1);
    l.scatter('silo', Math.round(rng.range(0, 2) * n), [0xd9dde0, 0xe8e2d2], 0.8, 1.1, 0.6);
    l.scatter('chimney', Math.round(rng.range(0.2, 0.9) * n), [0xc77b5a, 0xd8cdb5], 0.8, 1.1, 0.6);
    l.scatter('billboard', rng.int(2), [0xf0b63c, 0x3f8f86]);
  }
  if (large) {
    // Its containers stand in their rows already, and the aisles stay free.
    l.scatter('pallet', 12, WHITE);
    l.scatter('barrel', 12, [0x2f7fa8, 0xd9574a, 0xe0a52e]);
    return;
  }
  // Containers in straight rows, square to the longest street.
  let long = l.block.ring[0]!.line;
  for (const s of l.block.ring) if (ROADS[s.line.kind] && s.line.length > long.length) long = s.line;
  const [, , ux, uz] = along(long.pts, long.length / 2);
  const [cx, cz] = centroid(l.block.pts);
  // On the piers they have their place already.
  const reach = port ? 60 : 24;
  for (let v = -reach; v <= reach; v += port ? 6.4 : 9) {
    for (let u = -reach; u <= reach; u += 7.4) {
      if (rng.chance(port ? 0.25 : 0.6)) continue;
      const x = cx + ux * u - uz * v;
      const z = cz + uz * u + ux * v;
      l.place(rng.chance(0.4) ? 'containers' : 'container', x, z, -uz, ux, rng.pick(WALLS.harbour!), 1, 1, 1, 0.1);
    }
  }
  // Tankers wait beside the tanks they fill up at.
  for (const { x, z, sx } of l.out.filter((o) => o.arch.key === 'tank' && rng.chance(0.6))) {
    const a = rng.int(4) * 1.5708;
    const d = (ARCH.tank.w * sx) / 2 + 2.6;
    l.place('tanker', x + cos(a) * d, z + sin(a) * d, -sin(a), cos(a), paint(rng, 'tanker'), 1, 1, 1, 0.4);
  }
  // In a harbour they stand beside the lanes.
  for (let k = l.area === 'harbour' ? 0 : Math.round(1.7 * n); k > 0; k--) {
    const [key, tint] = parked(rng, 'yard');
    l.scatter(key, 1, [tint], 1, 1, 0.6);
  }
  l.scatter('pallet', Math.round(4 * n), WHITE);
  l.scatter('barrel', Math.round(5 * n), [0x2f7fa8, 0xd9574a, 0xe0a52e]);
  l.scatter('crate', Math.round(4.5 * n), WHITE, 0.8, 1.3);
  l.scatter('worker', Math.round(2 * n), HIVIS);
}

function park(l: Lot): void {
  const { rng } = l;
  const [cx, cz] = centroid(l.block.pts);
  const piece = rng.pick(['fountain', 'gazebo', 'statue'] as const);
  // In a crooked park the middle may lie on a path.
  if (!l.place(piece, cx, cz, 0, 1, 0xffffff)) l.scatter(piece, 1, WHITE);
  if (l.block.area > 20000) l.scatter(piece === 'fountain' ? 'gazebo' : 'fountain', 1, WHITE);
  carpark(l);
  l.scatter('icekiosk', rng.chance(0.5) ? 1 : 0, [0xf2a7b8, 0x8fd0c4, 0xf6d27a]);
  l.scatter('flowerkiosk', rng.chance(0.2) ? 1 : 0, [0x3f8f86, 0x8a5aa8]);
  const n = Math.min(4, l.block.area / 4000);
  l.scatter('swing', Math.round(n), [0xe4574c, 0xf4b942, 0x2f7fa8]);
  l.scatter('trampoline', 1, [0xe4574c, 0x2f7fa8]);
  l.scatter('bench', Math.round(4 * n), WHITE);
  l.scatter('flowers', Math.round(6 * n), [0xf2b8c6, 0xf4d35e, 0xffffff, 0xb79be0]);
  l.scatter('person', Math.round(7 * n), CLOTHES);
  l.scatter('jogger', Math.round(2 * n), CLOTHES);
}

/** Walks along the water of a block. `visit` gets a place `d` metres along the shore and `o` from it, which looks at the water, and returns how far to go on. */
function waterside(l: Lot, visit: (place: (d: number, o: number) => [number, number, number, number], left: number) => number): void {
  for (const s of l.block.ring) {
    const { line } = s;
    if (line.kind !== 'shore') continue;
    const pts = s.ahead ? line.pts : reversed(line.pts);
    let d = 5;
    for (let guard = 0; guard < 400 && d < line.length - 5; guard++) {
      const from = d;
      const place = (t: number, o: number): [number, number, number, number] => {
        const [x, z, dx, dz] = along(pts, clamp(from + t, 0, line.length));
        // The block lies on the right.
        return [x - dz * o, z + dx * o, dz, -dx];
      };
      d += Math.max(1.5, visit(place, line.length - d));
    }
  }
}

/** Painted huts, nets that dry in the wind, and boats on land. */
function fishing(l: Lot): void {
  const { rng } = l;
  l.hem(9);
  const [cx, cz] = centroid(l.block.pts);
  if (rng.chance(0.12)) l.place('church', cx, cz, 0, 1, 0xf2efe6, 0.8);
  // The strand in front of the houses belongs to the boats.
  waterside(l, (place) => {
    const roll = rng.next();
    const [x, z, fx, fz] = place(3, 14);
    if (roll < 0.3) return l.place('cradle', x, z, fx, fz, rng.pick(l.walls)) ? 6 : 2;
    if (roll < 0.62) return l.place('netrack', x, z, fz, -fx, rng.pick([0x3f8f86, 0x5b6f8a, 0xe07f3a])) ? 4 : 2;
    if (roll < 0.7) return l.place('smokehouse', x, z, -fx, -fz, 0x9c4f4a) ? 8 : 2;
    for (let k = 0; k < 3; k++) {
      const [a, b] = place(1 + k * 2, 11 + rng.range(0, 3));
      l.place(rng.pick(['pots', 'fishbox', 'nets'] as const), a, b, fx, fz, rng.pick([0x3f8f86, 0xe07f3a, 0x4a6fa5]));
    }
    return 7;
  });
  row(
    l,
    (line) => {
      const r = rng.next() * (line.kind === 'link' ? 1.4 : 1);
      if (r > 1) return ['cornershop', 0.95, rng.range(0.92, 0.98), 0.9, rng.pick(l.walls)];
      if (r < 0.52) return ['fishhut', rng.range(0.9, 1.1), rng.range(0.9, 1.15), rng.range(0.9, 1.1), rng.pick(l.walls)];
      return r < 0.72 ? ['cornershop', 0.95, rng.range(0.92, 0.98), 0.9, rng.pick(l.walls)] : ['house', rng.range(0.85, 1.05), rng.range(0.85, 1), 0.95, rng.pick(l.walls)];
    },
    () => rng.range(0.4, 2.5),
    () => rng.range(1.2, 5),
  );
  const n = l.block.area / 1000;
  l.scatter('smokehouse', rng.int(2), [0x9c4f4a, 0x8a5a44]);
  l.scatter('icehouse', rng.chance(0.2) ? 1 : 0, WHITE);
  l.scatter('netrack', Math.round(1.6 * n), [0x3f8f86, 0x5b6f8a, 0xe07f3a]);
  l.scatter('cradle', Math.round(0.6 * n), BOATS);
  l.scatter('nets', Math.round(1.5 * n), [0x3f8f86, 0xe07f3a, 0x4a6fa5]);
  l.scatter('pots', Math.round(2.5 * n), WHITE);
  l.scatter('fishbox', Math.round(3 * n), WHITE);
  l.scatter('barrel', Math.round(2 * n), [0x2f7fa8, 0x9d6b45]);
  l.scatter('crate', Math.round(n), WHITE, 0.7, 1);
  l.scatter('bench', 1 + rng.int(2), WHITE);
  l.scatter('tree', Math.round(0.8 * n), LEAVES, 0.7, 1);
  l.scatter('bush', Math.round(1.5 * n), LEAVES, 0.6, 1);
  l.scatter('flowers', Math.round(0.7 * n), [0xf2b8c6, 0xf4d35e, 0xffffff]);
  l.scatter('person', 1 + Math.round(1.2 * n), CLOTHES);
}

/** What stays on a bathing beach all year. Towels and parasols come with the season, see seasonal.ts. */
function beach(l: Lot): void {
  const { rng } = l;
  l.hem(5);
  carpark(l);
  // Huts in a row along the road, all looking at the sea.
  let next = rng.range(10, 30);
  let bar = rng.range(20, 60);
  let walked = 0;
  l.front((place) => {
    walked += 3;
    if (walked > bar) {
      const [x, z, fx, fz] = place(3.4, 5);
      if (l.place('beachbar', x, z, -fx, -fz, rng.pick(l.walls))) {
        for (const [a, b] of [[-1.5, 10.4], [2.2, 11.2], [5.8, 10.2]] as const) {
          const [u, v] = place(a + 1.2, b);
          l.place('table', u, v, 0, 1, rng.pick(l.walls));
        }
        const [u, v] = place(9, 4);
        l.place('surfboards', u, v, -fx, -fz, rng.pick(l.walls));
        bar += rng.range(110, 170);
        next = walked + 14;
        return 9;
      }
    }
    if (walked < next) return 3;
    for (let k = 0; k < 6; k++) {
      const [x, z, fx, fz] = place(1.5 + k * 3, 3);
      l.place('beachhut', x, z, -fx, -fz, l.walls[k % l.walls.length]!, 1, 1, 1, 0.1);
    }
    next += rng.range(40, 75);
    return 19;
  });
  let k = 0;
  waterside(l, (place) => {
    const [x, z, fx, fz] = place(6, 13);
    k++;
    if (k % 4 === 1) l.place('lifeguard', x, z, fx, fz, 0xd9483b);
    else if (k % 4 === 3) l.place('volleynet', ...place(6, 17), 0xffffff);
    else if (rng.chance(0.4)) {
      const [a, b] = place(4, 7);
      l.place('surfboards', a, b, fx, fz, rng.pick(l.walls));
    }
    return rng.range(15, 24);
  });
  const n = l.block.area / 1000;
  l.scatter('icekiosk', rng.chance(0.6) ? 1 : 0, [0xf2a7b8, 0x8fd0c4]);
  l.scatter('bench', Math.round(0.8 * n), WHITE);
  l.scatter('rock', Math.round(1.2 * n), STONES, 0.3, 0.9);
  l.scatter('bush', Math.round(1.2 * n), [0xa3b84b, 0xb9b765], 0.5, 0.9);
  l.scatter('bin', Math.round(0.7 * n), [0x46597a]);
  l.scatter('person', Math.round(4.5 * n), CLOTHES);
  l.scatter('jogger', Math.round(0.6 * n), CLOTHES);
}

/** Metres from one floor to the next, and what is on top. */
const FLOOR = 3.4;
const ATTIC = 1.2;
/** Fronts of a real city: ochre, sand, rose and pale stone. */
const PLASTER = [0xe8c48e, 0xf0dcb4, 0xdda184, 0xe9b7a2, 0xd9c7a4, 0xf3e6cf] as const;
/** Buildings with a style of their own. Three of each, in the order of `STYLES` in tools/cities/convert.ts. */
const STYLED: readonly (readonly [ArchKey, number])[] = [
  ['palazzata', 0xece0c6], ['palazzata', 0xe6cfae], ['palazzata', 0xf0e8d6],
  ['zanca', 0xe8c690], ['zanca', 0xe8c690], ['zanca', 0xe8c690],
  // Houses with a gable: with steps, with curves, and what stands behind either.
  ['stepgable', 0xb8674c], ['stepgable', 0xd8b483], ['stepgable', 0xc98a68],
  ['bellgable', 0xe9dcc0], ['bellgable', 0xc4795c], ['bellgable', 0xdfc391],
  ['longhouse', 0xb8674c], ['longhouse', 0xd8b483], ['longhouse', 0xc98a68],
  ['longhouse', 0xe9dcc0], ['longhouse', 0xc4795c], ['longhouse', 0xdfc391],
  ['cityhall', 0xd9cdb2], ['cityhall', 0xd9cdb2], ['cityhall', 0xd9cdb2],
  ['postwing', 0xcfc0a0], ['postwing', 0xcfc0a0], ['postwing', 0xcfc0a0],
  ['tilehouse', 0xe4d6b8], ['tilehouse', 0xb96f55], ['tilehouse', 0xd9bb8c],
  ['fortwall', 0xd8c49c], ['fortwall', 0xd8c49c], ['fortwall', 0xd8c49c],
  ['travertine', 0xf0e6d2], ['travertine', 0xf0e6d2], ['travertine', 0xf0e6d2],
  ['condominio', 0xf0ece0], ['condominio', 0xe6dcc0], ['condominio', 0xd9d4c0],
  ['galleryhouse', 0xf0e2c4], ['galleryhouse', 0xf0e2c4], ['galleryhouse', 0xe9dab8],
];

/** Colours of what the map puts on a square. */
const FITTED: Readonly<Record<(typeof THINGS)[number], number>> = { bench: 0xffffff, bin: 0x46597a, lamp: 0xffffff, kiosk: 0x3f8f86, postbox: 0xd9483b };

/** Metres from the middle of a street with rails within which only small trees stand. */
const CROWN = 8;
/** Light stone, the shadow of a step, and the kerb of a bed with its width. */
const PALE = 0xe2dccd;
/** Large slabs of grey stone. */
const GREY = 0xa3a39f;
/** The soft red floor of a playground. */
const RUBBER = 0xb4584a;
/** And of dark stone, as that in front of a cathedral. */
const DUSKSTONE = 0x7b7672;
const RISER = 0xa9a294;
/** White paint on the road. */
const PAINT = 0xe9e6dc;
const RED = 0x9c6256;
/** The dark slabs between the light ones, and how large they are. */
const DARK_SLAB = 0xa39c90;
const EARTH = 0x86705a;
const POND = 0x35605c;
/** The paving of a promenade by the sea, and the paler bands across it. */
const PINK = 0xd9a89c;
const PINK_STRIPE = 0xecd0c4;
/** The broad paths of a park, the dark and the red of the floor of a playground, and the green islands in it. */
const PATH = 0xd3d1ca;
const MAT = 0x55585e;
const RUST = 0xa9553d;
const SLAB_SIDE = 1.4;
const KERBSTONE = 0xf0ece2;
const KERB = 0.35;

/** The dark ones of the slabs that lie wholly in a figure, in rows along its first side. */
function slabs(p: Pts, lay: (q: number[]) => void): void {
  const [x, z, d] = [p[0]!, p[1]!, hypot(p[2]! - p[0]!, p[3]! - p[1]!)];
  const [c, s] = [(p[2]! - x) / d, (p[3]! - z) / d];
  const at = (u: number, v: number): [number, number] => [x + u * c - v * s, z + u * s + v * c];
  const far = Math.ceil(lengthOf(p) / SLAB_SIDE);
  for (let j = 0; j < far; j++) {
    for (let i = (j % 2) - 2 * Math.ceil(far / 2); i < far; i += 2) {
      const q = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([a, b]) => at((i + a) * SLAB_SIDE, (j + b) * SLAB_SIDE));
      if (q.every(([a, b]) => inside(p, a, b))) lay(q.flat());
    }
  }
}

/** So many steps, and then room to stand. */
const FLIGHT = 12;
const REST = 1.3;
const TREAD = 0xc4bbab;
const CHEEK = 0x9b9488;

/** A street of steps: its stones from one side to the other, the edge of every step, and a rail beside it. */
function flight(l: Lot, [half, count, ...pts]: Pts, cover: (q: Pts, layer: Pad['layer'], surface: Surface, colour: number) => void): void {
  const long = lengthOf(pts);
  const strip = (s0: number, s1: number, from: number, to: number): number[] => {
    const [ax, az, ux, uz] = along(pts, s0);
    const [bx, bz, vx, vz] = along(pts, s1);
    return [ax - uz * from, az + ux * from, bx - vz * from, bz + vx * from, bx - vz * to, bz + vx * to, ax - uz * to, az + ux * to];
  };
  for (let k = 2; k < pts.length; k += 2) {
    const d = hypot(pts[k]! - pts[k - 2]!, pts[k + 1]! - pts[k - 1]!);
    if (d < 0.1) continue;
    const [ux, uz] = [(pts[k]! - pts[k - 2]!) / d, (pts[k + 1]! - pts[k - 1]!) / d];
    // A little longer at a bend, so that no gap is left at its outer side.
    const [e0, e1] = [k === 2 ? 0 : half! * 0.5, k === pts.length - 2 ? 0 : half! * 0.5];
    const at = (a: number, b: number): [number, number] => [pts[k - 2]! + ux * a - uz * b, pts[k - 1]! + uz * a + ux * b];
    const box = (b0: number, b1: number): number[] => [...at(-e0, b0), ...at(d + e1, b0), ...at(d + e1, b1), ...at(-e0, b1)];
    cover(box(-half!, half!), 0, SURFACE.paving, TREAD);
    for (const side of [-1, 1]) cover(box(side * half! - 0.12, side * half! + 0.12), 1, SURFACE.plain, CHEEK);
    const [mx, mz] = at(d / 2, 0);
    l.hold(mx, mz, ux, uz, d / 2, half! + 0.3);
  }
  const landings = Math.max(0, Math.ceil(count! / FLIGHT) - 1);
  const room = Math.min(REST, (long * 0.3) / Math.max(1, landings));
  const tread = (long - landings * room) / count!;
  for (let k = 0; k < count!; k++) {
    const s = k * tread + Math.floor(k / FLIGHT) * room;
    cover(strip(s, Math.min(long, s + Math.min(0.14, tread * 0.35)), -half! + 0.1, half! - 0.1), 1, SURFACE.plain, RISER);
  }
  const wide = ARCH.railing.w;
  const n = Math.floor(long / wide);
  for (let k = 0; k < n && half! > 2; k++) {
    const [x, z, dx, dz] = along(pts, (long * (k + 0.5)) / n);
    l.put('railing', x - dz * (half! - 0.05), z + dx * (half! - 0.05), atan2(-dz, dx), 0x4b4e52);
  }
}

/**
 * A block of a real city: what stands there is given, and only what people leave about is not. Some have hundreds of
 * houses, so it stops after every few things. Whoever has time goes on.
 */
function* real(l: Lot, { houses, shut, shops, named, trees, marks, cars, things, floors = [], bare = [], terraces: joined }: Given): Generator<undefined, void> {
  const { rng, block } = l;
  l.bare = bare as readonly Pts[];
  l.crowd = new Nearby(l.boxes);
  for (const [key, x, z, turn, wide, high, tint] of marks) {
    const yaw = (turn * Math.PI) / 180;
    l.put(key, x, z, yaw, tint, wide, high, wide);
    // Nothing stands in front of the doors of the large ones.
    const { w, d, need } = ARCH[key];
    if (need > 7 && !AFLOAT.has(key)) l.hold(x + sin(yaw) * (d / 2 + 5), z + cos(yaw) * (d / 2 + 5), cos(yaw), -sin(yaw), w * 0.45, 5);
  }
  for (const [what, ...p] of floors) {
    const cover = (q: Pts, layer: Pad['layer'], surface: Surface, colour: number): void => {
      const t = triangles(q);
      for (let k = 0; k < t.length; k += 3) l.pads.push({ layer, pts: [0, 1, 2].flatMap((n) => [q[t[k + n]! * 2]!, q[t[k + n]! * 2 + 1]!]), surface, colour });
    };
    if (FLOORS[what!] === 'stone') cover(p, 0, SURFACE.paving, PALE);
    else if (FLOORS[what!] === 'grey') cover(p, 0, SURFACE.paving, GREY);
    else if (FLOORS[what!] === 'dark') cover(p, 0, SURFACE.paving, DUSKSTONE);
    else if (FLOORS[what!] === 'step') cover(p, 1, SURFACE.plain, RISER);
    else if (FLOORS[what!] === 'paint') cover(p, 3, SURFACE.plain, PAINT);
    else if (FLOORS[what!] === 'red') cover(p, 0, SURFACE.paving, RED);
    else if (FLOORS[what!] === 'rubber') cover(p, 1, SURFACE.plain, RUBBER);
    else if (FLOORS[what!] === 'pink') cover(p, 0, SURFACE.paving, PINK);
    else if (FLOORS[what!] === 'stripe') cover(p, 1, SURFACE.plain, PINK_STRIPE);
    else if (FLOORS[what!] === 'walk') cover(p, 3, SURFACE.paving, PATH);
    else if (FLOORS[what!] === 'cross') cover(p, 4, SURFACE.paving, PATH);
    else if (FLOORS[what!] === 'mat') cover(p, 3, SURFACE.plain, MAT);
    else if (FLOORS[what!] === 'rust') cover(p, 4, SURFACE.plain, RUST);
    else if (FLOORS[what!] === 'slabs') {
      cover(p, 0, SURFACE.paving, PALE);
      slabs(p, (q) => cover(q, 1, SURFACE.plain, DARK_SLAB));
    } else if (FLOORS[what!] === 'flight') flight(l, p, cover);
    else if (FLOORS[what!] === 'tar') cover(p, 6, SURFACE.asphalt, ASPHALT);
    else if (FLOORS[what!] === 'lava') cover(p, 1, SURFACE.plain, DUSKSTONE);
    else if (FLOORS[what!] === 'nose') cover(p, 6, SURFACE.paving, RED);
    // Bare earth under old trees, and the water of a pond: each within its kerb of stone.
    else if (FLOORS[what!] === 'earth' || FLOORS[what!] === 'pond') {
      cover(p, 1, SURFACE.plain, KERBSTONE);
      const inner = inset(p, KERB);
      if (inner) cover(inner, 2, SURFACE.plain, FLOORS[what!] === 'earth' ? EARTH : POND);
    } else {
      // An island of grass lies on the pavement, which would else be painted over it.
      const up = FLOORS[what!] === 'isle' ? 2 : 0;
      // Narrow ones have no kerb.
      const inner = area2(p) > lengthOf([...p, p[0]!, p[1]!]) * KERB * 4 ? inset(p, KERB) : null;
      if (inner) cover(p, up ? 4 : 1, SURFACE.plain, KERBSTONE);
      cover(inner ?? p, up ? 5 : 2, SURFACE.grass, LAWN);
    }
  }
  let built = 0;
  const parts: (Part & { k: number })[] = [];
  for (let k = 0; joined && k < houses.length; k += 7) {
    const [x, z, turn, w, d, floors, tint] = houses.slice(k, k + 7) as [number, number, number, number, number, number, number];
    const painted = PAINTED[tint - PLASTER.length - STYLED.length];
    const modern = painted ? painted.modern === true : STYLED[tint - PLASTER.length]?.[0] === 'condominio';
    if (painted || tint < PLASTER.length || modern) parts.push({ k, x, z, yaw: (turn * Math.PI) / 180, w, d, high: floors * FLOOR + ATTIC, tint, modern, ...(painted ? { paint: painted.colour, tiles: painted.tiles === true } : {}) });
  }
  const looks = new Map<number, Terrace>(
    (yield* terraces(parts, (x, z) => {
      for (const { line } of block.ring) if (paved(line) && away(line.pts, x, z) <= line.half + WALK + 1.6) return line.id;
      return null;
    })).map((t, n) => [parts[n]!.k, t]),
  );
  const windows: Window[] = [];
  for (let k = 0; k < houses.length; k += 7) {
    const [x, z, turn, wide, deep, floors, tint] = houses.slice(k, k + 7) as [number, number, number, number, number, number, number];
    const look = looks.get(k);
    const [w, d] = look ? [look.w, look.d] : [wide, deep];
    const high = look?.high ?? floors * FLOOR + ATTIC;
    // Flat roofs and shops below for the large ones.
    const [key, colour] = look ? ([look.key, look.colour] as const) : tint < PLASTER.length ? ([floors > 3 ? 'palazzo' : 'rowhouse', PLASTER[tint]!] as const) : STYLED[tint - PLASTER.length]!;
    const a = ARCH[key];
    const yaw = look?.yaw ?? (turn * Math.PI) / 180;
    l.put(key, x, z, yaw, colour, w / a.w, high / a.h, d / a.d);
    built += w * d;
    // The street that its front stands at.
    const [px, pz] = [x + (sin(yaw) * d) / 2, z + (cos(yaw) * d) / 2];
    const sides = shut?.includes(k / 7) ? [] : block.ring.filter((q) => paved(q.line));
    if (shops) {
      // The closest street that the front looks at.
      const gap = (q: Line, ax: number, az: number): number => away(q.pts, ax, az) - q.half;
      const [side] = sides.filter(({ line }) => gap(line, px, pz) <= SET_BACK && gap(line, px, pz) < gap(line, x, z)).sort((a, b) => gap(a.line, px, pz) - gap(b.line, px, pz));
      if (side) {
        const [, s] = locate(side.line.pts, px, pz);
        windows.push(...l.windows(side.line, side.ahead, side.ahead ? s : side.line.length - s));
      }
    } else {
      const side = sides.find(({ line }) => away(line.pts, px, pz) <= line.half + WALK + 1.6);
      if (side) {
        const [, s] = locate(side.line.pts, px, pz);
        l.open(side.line, side.ahead, side.ahead ? s : side.line.length - s);
      }
    }
    if (k % 28 === 0) yield;
  }
  if (shops) l.settle(windows, shops, named);
  // Open country around the city.
  const country = l.area === 'meadow' || l.area === 'water';
  // Cars stand where there is a way in from the road: along the quay, and beside the other open places without a landmark.
  const free = block.area - built;
  if (!country && (cars !== undefined || marks.length === 0)) for (let k = cars ?? (l.area === 'downtown' ? 4 : free > 2500 ? 1 : 0); k > 0; k--) {
    yield;
    if (parking(l, 9)) continue;
    yield;
    parking(l, 6);
  }
  // Those on squares and in parks are old.
  for (let k = 0; k < trees.length; k += 2) {
    if (k % 16 === 0) yield;
    // On a pavement the map has made sure that they are in nobody's way.
    const [x, z] = [trees[k]!, trees[k + 1]!];
    // A promenade and a boulevard have their own trees, in rows.
    if (block.ring.some(({ line }) => (line.profile === 'promenade' || line.profile === 'boulevard') && away(line.pts, x, z) < line.half + WALK)) continue;
    if (l.free(x, z, 0.6) ||block.ring.some(({ line }) => paved(line) && away(line.pts, x, z) < line.half + WALK + 0.7)) {
      const large = houses.length === 0 && rng.next() < 0.6;
      // No large crown over the rails of a tram.
      const low = block.ring.some(({ line }) => line.halts && away(line.pts, x, z) < CROWN);
      l.put(large && !low ? 'bigtree' : 'tree', x, z, rng.range(0, 6.283), rng.pick(LEAVES), low ? 0.8 : rng.range(0.85, 1.15));
    }
  }
  if (country) return;
  yield;
  const n = free / 1000;
  const yard = built > 0;
  /** In front of the houses, `from` to `to` metres from a wall. */
  const beside = function* (key: ArchKey, count: number, tints: readonly number[], from: number, to: number): Generator<undefined, void> {
    for (let k = 0; k < count && houses.length > 0; k++) {
      if (k % 4 === 0) yield;
      for (let t = 0; t < 6; t++) {
        const q = rng.int(houses.length / 7) * 7;
        const side = rng.int(4);
        const a = (houses[q + 2]! * Math.PI) / 180 + side * 1.5708;
        const [wide, deep] = side % 2 ? [houses[q + 4]!, houses[q + 3]!] : [houses[q + 3]!, houses[q + 4]!];
        const [u, v] = [rng.range(-0.5, 0.5) * wide, deep / 2 + rng.range(from, to)];
        const [nx, nz] = [sin(a), cos(a)];
        if (l.place(key, houses[q]! + nx * v + nz * u, houses[q + 1]! + nz * v - nx * u, nx, nz, rng.pick(tints))) break;
      }
    }
  };
  const strew = function* (key: ArchKey, count: number, tints: readonly number[], lo = 1, hi = 1, gap = 0.4): Generator<undefined, void> {
    for (let k = 0; k < count; k += 4) {
      yield;
      l.scatter(key, Math.min(4, count - k), tints, lo, hi, gap);
    }
  };
  const cloth = [0xd9574a, 0xf4d9a0, 0x3f8f86];
  if (things) {
    // As it is there: nothing lies about but people.
    for (let k = 0; k < things.length; k += 4) {
      if (k % 32 === 0) yield;
      const [what, x, z, turn] = things.slice(k, k + 4) as [number, number, number, number];
      const key = THINGS[what]!;
      const yaw = (turn * Math.PI) / 180;
      if (l.free(x, z, 0.4)) l.put(key, x, z, yaw, FITTED[key]);
    }
    yield* strew('person', Math.round(3.4 * n), CLOTHES);
    return;
  }
  // Tables stand in front of whoever has some, as far as one knows.
  if (!shops) yield* beside('table', Math.round(3 * n), cloth, 1.4, 5);
  yield* beside('planter', Math.round(1.6 * n), LEAVES, 0.6, 4);
  yield* strew('bench', Math.round((yard ? 1 : 2.4) * n), WHITE);
  yield* strew('planter', Math.round(n), LEAVES);
  yield* strew('crate', Math.round(1.2 * n), WHITE, 0.6, 1);
  yield* strew('barrel', Math.round(0.5 * n), [0x9d6b45]);
  yield* strew('flowers', Math.round(0.8 * n), [0xf2b8c6, 0xf4d35e, 0xffffff]);
  if (yard) yield* strew('tree', Math.round((l.area === 'park' ? 3 : 0.8) * n), LEAVES, 0.8, 1.1);
  else if (l.area === 'oldtown') yield* strew('marketstall', Math.round(n), [0xd9574a, 0x3f8f86, 0xf0b63c], 0.9, 1.05, 0.8);
  // Without these there is nothing between a crate and a house, and a hole starves.
  yield* strew('kiosk', Math.round(0.6 * n), [0x3f8f86, 0xd9574a]);
  yield* strew('icecart', Math.round((yard ? 0.2 : 0.8) * n), cloth);
  // People walk everywhere.
  l.bare = [];
  yield* strew('person', Math.round(3.4 * n), CLOTHES);
  yield;
}

/** What a block has to know about the land around it: whether it has what its village has only once, and the way to the nearest town. */
interface Around {
  heart?: Heart | null;
  town?: (x: number, z: number) => readonly [number, number];
}

/** What `fillBlock` finds out about a block. */
export interface Filled {
  items: Item[];
  boxes: readonly Box[];
  doorsteps: readonly Doorstep[];
  pads: readonly Pad[];
  heaps: readonly Heap[];
  drives: readonly Drive[];
  yards: readonly Yard[];
}

/** Metres before the wall of a building that may belong to its front. */
const FRONT = 0.4;

/** Fills a block of a real city in many small pieces: each `next` does one. */
export function* fillGiven(b: Block, given: Given, area: Area, seed: number, obstacles: readonly Pts[], berths?: (l: Line) => readonly Berth[]): Generator<undefined, Filled> {
  const l = new Lot(b, area, seed, obstacles, berths);
  yield* real(l, given);
  yield* settleIn(l.out, area, seed, (x, z) => l.yards.every((y) => clearOf(y, x, z, 0.4)));
  // What belongs to the railway stays: the map puts platform roofs there.
  const items = l.out.filter((it) => it.arch.cat === 'buildings' || it.arch.cat === 'people' || it.arch.cat === 'rail' || !forecourt(b, it.x, it.z));
  return { items, boxes: l.boxes, doorsteps: l.doorsteps, pads: l.pads, heaps: l.heaps, drives: l.drives, yards: l.yards };
}

/** Litter, lamps and small trees: what may not stand where a bus passes. */
const LOOSE: ReadonlySet<ArchKey> = new Set<ArchKey>(['lamp', 'can', 'boxes', 'bag', 'bin', 'tree', 'planter', 'pots', 'barrel']);

/** Does this stand in the middle part of a street that buses use? Not right at its ends, where junctions begin. */
export function inBusWay(lines: readonly Line[], { arch, x, z, sx, sz }: Item): boolean {
  if (!LOOSE.has(arch.key)) return false;
  const r = Math.min(arch.w * sx, arch.d * sz) / 2;
  return lines.some((l) => {
    if (!l.bused) return false;
    const [d, s] = locate(l.pts, x, z);
    return s > 3 && s < l.length - 3 && d - r < Math.min(l.half, 5.5) - 2.6;
  });
}

/** Is this between the tracks of a large station and its building on the map? Nobody puts tables or trees there. */
function forecourt(b: Block, x: number, z: number): boolean {
  return b.ring.some(({ line: { layout, pts, length } }) => {
    if (layout?.wall === undefined) return false;
    const [d, s, side] = locate(pts, x, z);
    return s > 0 && s < length && side === layout.house && d < layout.wall - FRONT;
  });
}

/** Does what is left of some work in one go. */
export function finish<T>(work: Generator<undefined, T>): T {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

/** Everything in a block that belongs to it as a whole. */
export function fillBlock(b: Block, area: Area, seed: number, grand: number, obstacles: readonly Pts[], port: Port | null = null, berths?: (l: Line) => readonly Berth[], { heart = null, town }: Around = {}): Filled {
  if (b.given) return finish(fillGiven(b, b.given, area, seed, obstacles, berths));
  const l = new Lot(b, area, seed, obstacles, berths);
  l.heart = heart;
  if (town && isStation(area)) l.town = town(...centroid(b.pts));
  if (b.area > 500) {
    // Before anything else: it has the only place that is large enough.
    if (b.odd) layOdd(l, b.odd);
    // Before anything is sown.
    if (area === 'forest' || area === 'meadow' || area === 'shore' || area === 'fields') camp(l, area === 'fields' ? 0.05 : 0.28);
    // What is laid out as a whole comes before the rows of houses, which then keep off it.
    if (b.use) errand(l, b.use);
    if (area === 'suburbs') suburbs(l);
    else if (area === 'village') {
      if (b.festive) square(l);
      village(l);
    } else if (area === 'fishing') fishing(l);
    else if (area === 'beach') beach(l);
    else if (area === 'oldtown') oldtown(l);
    else if (area === 'downtown') downtown(l, grand);
    else if (area === 'harbour' || area === 'industrial') yards(l, port);
    else if (area === 'park') park(l);
    else if (area === 'fields') field(l);
    else if (area === 'meadow') meadow(l);
    else if (area === 'food') food(l);
    else if (area === 'camping' && !pitches(l)) meadow(l);
    else if (isCivic(area)) {
      civic(l);
      // What is left of the block looks like the ones around it.
      if (area === 'prison' || area === 'airfield' || isStation(area) || (grand < 0.14 && area === 'landfill')) meadow(l);
      else if (area === 'landfill' || (area === 'site' && grand < 0.6)) yards(l, null);
      else if (area === 'site') downtown(l, grand);
      else suburbs(l);
    } else if (area === 'dam') {
      if (b.dam) layDam(l, b.dam);
      meadow(l);
    } else if (area === 'funfair') {
      if (b.fair) layFair(l, b.fair);
      meadow(l);
    } else if (area === 'launch') {
      if (b.pad) layPad(l, b.pad);
      meadow(l);
    } else if (area === 'mall') {
      if (b.mall) layMall(l, b.mall);
      meadow(l);
    } else if (area === 'bureau' || area === 'branch') {
      if (b.office) layOffice(l, b.office);
      if (area === 'branch') meadow(l);
      else {
        // The square goes on around it.
        waitingArea(l);
        l.scatter('bench', 10, WHITE);
        l.scatter('planter', 10, LEAVES);
        l.scatter('worker', 12, [0x3d4a66, 0x59616e, 0xf2efe6]);
      }
    } else if (area === 'stadium') {
      if (b.arena) layStadium(l, b.arena);
      meadow(l);
    } else if (area === 'zoo') {
      if (b.zoo) layZoo(l, b.zoo);
      meadow(l);
    } else if (area === 'walled' || area === 'alpine' || area === 'yule') {
      square(l);
      row(l, () => home(l), () => l.rng.range(0.5, 2.4), () => l.rng.range(1.4, 5.5));
      gardens(l);
    }
    settle(l);
    finish(settleIn(l.out, area, seed, (x, z) => l.yards.every((y) => clearOf(y, x, z, 0.4))));
  }
  return { items: l.out, boxes: l.boxes, doorsteps: l.doorsteps, pads: l.pads, heaps: l.heaps, drives: l.drives, yards: l.yards };
}

/** Trees and other wild things, for one cell of the ground. Null where nothing grows. */
export function wild(area: Area, seed: number, i: number, j: number, high = 0, steep = 0): [ArchKey, number, number] | null {
  const r = hash01(seed, i, j, 710);
  const s = hash01(seed, i, j, 711);
  const t = hash(seed, i, j, 712);
  const tint = (a: readonly number[]): number => a[t % a.length]!;
  switch (area) {
    case 'forest':
      if (r < 0.44) return ['pine', 0.75 + 0.6 * s, tint(PINES)];
      if (r < 0.56) return ['bigtree', 0.75 + 0.4 * s, tint(LEAVES)];
      if (r < 0.7) return ['tree', 0.8 + 0.5 * s, tint(LEAVES_OLD)];
      if (r < 0.76) return ['rock', 0.7 + 0.8 * s, 0xb9b4aa];
      return r < 0.9 ? ['bush', 0.8 + 0.6 * s, tint(LEAVES)] : null;
    case 'park':
      if (r < 0.13) return ['bigtree', 0.75 + 0.4 * s, tint(LEAVES)];
      if (r < 0.3) return ['tree', 0.8 + 0.5 * s, tint(LEAVES_OLD)];
      if (r < 0.38) return ['pine', 0.7 + 0.5 * s, tint(PINES)];
      return r < 0.5 ? ['bush', 0.7 + 0.7 * s, tint(LEAVES)] : null;
    case 'camping':
      if (r < 0.34) return ['pine', 0.75 + 0.6 * s, tint(PINES)];
      if (r < 0.5) return ['tree', 0.8 + 0.4 * s, tint(LEAVES)];
      return r < 0.66 ? ['bush', 0.7 + 0.6 * s, tint(LEAVES)] : null;
    case 'prison':
    case 'airfield':
    case 'power':
    case 'wind':
    case 'solar':
    case 'landfill':
    case 'dam':
    case 'funfair':
    case 'launch':
    case 'mall':
    case 'branch':
    case 'stadium':
    case 'zoo':
    case 'meadow':
      if (r < 0.03) return ['bigtree', 0.9 + 0.3 * s, tint(LEAVES)];
      if (r < 0.06) return ['rock', 0.6 + 0.8 * s, 0xb9b4aa];
      if (r < 0.14) return ['bush', 0.7 + 0.6 * s, tint(LEAVES)];
      return r < 0.24 ? ['bloom', 0.8 + 0.4 * s, [0xf2b8c6, 0xf4d35e, 0xffffff][t % 3]!] : null;
    case 'bureau':
      return r < 0.3 ? ['tree', 0.8 + 0.3 * s, tint(LEAVES)] : null;
    case 'mountain': {
      const flower = [0xf2b8c6, 0xf4d35e, 0xffffff, 0xb79be0][t % 4]!;
      // Rock walls on the steep faces between the terraces.
      if (steep > 0.37 && high > 16 && r < 0.36) return ['crag', 0.45 + 0.6 * s, tint(STONES)];
      // Meadows, then woods that get thinner and darker, then rock, then snow.
      const y = high + 9 * (s - 0.5);
      if (y < 9) return r < 0.05 ? ['bigtree', 0.8 + 0.4 * s, tint(LEAVES)] : r < 0.2 ? ['bush', 0.7 + 0.7 * s, tint(LEAVES)] : r < 0.44 ? ['bloom', 0.8 + 0.5 * s, flower] : r < 0.52 ? ['rock', 0.4 + 0.7 * s, 0xb9b4aa] : null;
      if (y < 44) return r < 0.6 ? ['pine', 0.7 + 0.7 * s, tint(PINES)] : r < 0.68 ? ['tree', 0.8 + 0.5 * s, tint(LEAVES_OLD)] : r < 0.76 ? ['rock', 0.7 + 1.1 * s, 0xa9a49a] : r < 0.82 ? ['log', 0.8 + 0.4 * s, 0xa9744a] : r < 0.92 ? ['bush', 0.6 + 0.5 * s, tint(PINES)] : null;
      if (y < 66) return r < 0.14 ? ['pine', 0.45 + 0.5 * s, tint(PINES)] : r < 0.42 ? ['rock', 0.4 + 1.8 * s, tint(STONES)] : r < 0.56 ? ['bush', 0.45 + 0.4 * s, 0x7c9a58] : r < 0.74 ? ['bloom', 0.7 + 0.5 * s, flower] : null;
      return r < 0.36 ? ['rock', 0.5 + 2 * s, tint(STONES)] : r < 0.42 ? ['pine', 0.4 + 0.3 * s, 0x9cb8ae] : null;
    }
    // Nothing wild grows on the fields: it would stand in the rows and in the way of the machines.
    case 'shore':
      if (r < 0.1) return ['bush', 0.6 + 0.6 * s, tint(LEAVES)];
      if (r < 0.18) return ['tree', 0.8 + 0.4 * s, tint(LEAVES)];
      return r < 0.24 ? ['rock', 0.5 + 0.8 * s, 0xb9b4aa] : null;
    default:
      return null;
  }
}

/** Huts, signs, benches, cars and walkers along the road up a mountain. */
export function fillClimb(c: Climb, seed: number, i: number, j: number): Item[] {
  const items: Item[] = [];
  const rng = new Rng(hash(seed, i, j, 730));
  const { path } = c;
  const length = lengthOf(path);
  // (s, o): metres along the road and to the right of it. The thing looks at the road, or along it.
  const put = (key: ArchKey, s: number, o: number, tint = 0xffffff, scale = 1, on = false): void => {
    const [x, z, dx, dz] = along(path, clamp(s, 0, length));
    const f = o > 0 ? 1 : -1;
    items.push({ arch: ARCH[key], x: x - dz * o, z: z + dx * o, yaw: on ? atan2(dx * f, dz * f) : atan2(dz * f, -dx * f), sx: scale, sy: scale, sz: scale, tint });
  };
  const coat = (): number => rng.pick(CLOTHES);
  const hut = (s: number, o: number): void => {
    put('cabin', s, o, rng.pick([0xb98a5e, 0xa9744a, 0xc49a6c]));
    const f = Math.sign(o);
    put('log', s + 7.5, o, 0xa9744a);
    put('log', s + 7.5, o + f * 1.1, 0x8d6243);
    put('table', s - 7, o - f * 2, 0xe4574c);
    put('bench', s - 6.5, o - f * 5, 0xb98a5e);
    for (let k = 0; k < 3; k++) put('person', s - 8 + k * 1.3, o - f * (3.5 + rng.range(0, 2)), coat());
  };
  // A car park at the foot, where the road begins.
  for (let k = 0; k < 4; k++) if (rng.chance(0.7)) {
    const [key, tint] = parked(rng, 'trail');
    put(key, 34 + k * 3.4, 6.2, tint);
  }
  put('sign', 28, -4.4);
  put('bin', 31, -4.6);
  hut(length * 0.36, 9.5);
  hut(length * 0.66, -9.5);
  for (let s = 70; s < length - 20; s += rng.range(16, 30)) {
    const side = rng.chance(0.5) ? 1 : -1;
    const roll = rng.next();
    if (Math.abs(s - length * 0.36) < 14 || Math.abs(s - length * 0.66) < 14) continue;
    if (roll < 0.5) {
      // Walkers, often two or three together.
      const n = 1 + rng.int(3);
      for (let k = 0; k < n; k++) put(rng.chance(0.2) ? 'jogger' : 'person', s + k * 1.1, side * (3 + rng.range(0, 0.7)), coat(), 1, true);
    } else if (roll < 0.62) put('sign', s, side * 4.2);
    else if (roll < 0.76) put('bench', s, side * 4.4, 0xb98a5e);
    else if (roll < 0.86) {
      const [key, tint] = parked(rng, 'trail');
      put(key, s, side * 3.9, tint, 1, true);
    } else put('boxes', s, side * 4.2);
  }
  // The view from the top.
  for (let k = 0; k < 4; k++) put('bench', length - 4 * (k >> 1), (k % 2 ? 1 : -1) * 8.6, 0xb98a5e);
  put('statue', length, 12.5, 0xcfc9bb);
  for (let k = 0; k < 5; k++) put('person', length - rng.range(0, 7), (k % 2 ? 1 : -1) * rng.range(7.2, 10.5), coat());
  finish(settleIn(items, 'mountain', seed));
  return items;
}

export interface LineItems {
  items: Item[];
  /** Bus and tram stops: number of the item, side (1 right, -1 left of the line), metres along the line. */
  stops: { item: number; side: number; s: number; tram?: boolean }[];
}

/** A place on the pavement where people wait. */
export interface Shelter {
  side: number;
  s: number;
  tint: number;
  tram?: boolean;
  /** Only a bench, under the open sky. */
  open?: boolean;
  /** A shelter under solar panels, with its own pole and bin. */
  solar?: boolean;
}

/** Metres from the kerb to the middle of a row of cones, on the pavement: cars pull over to the kerb. */
const CONES = 0.3;
/** So many pieces of low kerb before and behind a platform. */
const KERBS = 5;
/** The shelter of an island is not as deep as others. */
const SLAB = 0.65;
/** So many slabs make a platform beside the track. */
const SLABS = 4;

/** Metres from the middle of a tram stop that stay free of the hedges along the track, and their green. */
const STOPPING = 17;
const CLIPPED = 0x4b8a55;
const BALL = 0x5f9048;
/** Metres from the middle of a boulevard to its inner rows of trees and to the cars parked beside its lanes, and between two trunks. */
const AVENUE_IN = 5.9;
const PARKED = 4.5;
const TRUNKS = 11;
/** Of its planes: green, some already turning. */
const PLANES = [0x6b9a48, 0x7fa64a, 0x5f8f45, 0x97a84a] as const;
/** Metres from the middle of a promenade to its row of trees, and to its benches behind the planters. */
const TREES = 9.2;
const SEATS = 5.2;

/** Lamps, bins, trees and parked cars along a line, and what floats beside a shore. */
export function fillLine(l: Line, seed: number, areaOf: (b: Block | null) => Area, halts: readonly Shelter[] = [], planned: (x: number, z: number) => boolean = () => false, doorsteps: readonly Doorstep[] = [], drives: readonly Drive[] = [], bays: readonly Bay[] = [], poles: Poles | null = null, sight: Guide | null = null): LineItems {
  const out: LineItems = { items: [], stops: [] };
  const rng = new Rng(hash(seed, l.id % 4294967296, Math.floor(l.id / 4294967296), 720));
  const { items } = out;
  /** Whoever sits in front of a business. */
  const guests: Item[] = [];
  const spot = (s: number, o: number): [number, number, number, number] => {
    const [x, z, dx, dz] = along(l.pts, s);
    return [x - dz * o, z + dx * o, dx, dz];
  };
  /** The ground under everything placed so far, and a little around it. */
  const taken: Box[] = [];
  const drop = (key: ArchKey, s: number, o: number, fx: number, fz: number, tint = 0xffffff, scale = 1, long = scale): number => {
    const [x, z] = spot(s, o);
    if (l.kind !== 'shore' && planned(x, z)) return -1;
    const arch = ARCH[key];
    const f = hypot(fx, fz) || 1;
    const [ux, uz] = [fz / f, -fx / f];
    const [hw, hd] = [arch.w * 0.5 * long, arch.d * 0.5 * scale];
    for (const t of taken) if (touch(t, x, z, ux, uz, hw, hd)) return -1;
    taken.push({ x, z, ux, uz, hw: hw + 0.1, hd: hd + 0.1 });
    items.push({ arch, x, z, yaw: atan2(fx, fz), sx: long, sy: scale, sz: scale, tint });
    return items.length - 1;
  };
  /** The brown sign, wherever there is room for it: on the right of those it is for, and pointing the way they go. */
  const signpost = (out: number, lo: number, hi: number): void => {
    if (!sight) return;
    const side = sight.to;
    if (areaOf(side > 0 ? l.right : l.left) === 'water') return;
    for (const by of [0, 2.5, -2.5, 5, -5, 8, -8, 12, -12]) {
      const s = sight.s + by;
      if (s < lo || s > hi) continue;
      const [, , dx, dz] = spot(s, 0);
      const [fx, fz] = [-dz * side, dx * side];
      // The camera looks north. On a road that goes there the board would only show its edge, so it is turned by 30 degrees.
      const turn = Math.abs(fz) >= 0.5 ? 0 : fx * fz > 0 ? 0.5 : -0.5;
      const keep = turn === 0 ? 1 : 0.866;
      if (drop('sightsign', s, side * (l.half + out), fx * keep - fz * turn, fz * keep + fx * turn) >= 0) return;
    }
  };
  /** The platform over the path for cycles at a stop, the post at its head, and low kerbs before and behind it. */
  const platform = (side: number, at: number): void => {
    const inner = edge(l);
    const put = (key: ArchKey, s: number, o: number, fx: number, fz: number): void => {
      const [x, z] = spot(s, side * o);
      items.push({ arch: ARCH[key], x, z, yaw: atan2(fx, fz), sx: 1, sy: 1, sz: 1, tint: 0xffffff });
    };
    /** Towards the road, and against the traffic. */
    const road = (s: number): [number, number] => {
      const [, , dx, dz] = spot(s, 0);
      return [dz * side, -dx * side];
    };
    const back = (s: number): [number, number] => {
      const [, , dx, dz] = spot(s, 0);
      return [-dx * side, -dz * side];
    };
    const middle = inner + ARCH.busdeck.d / 2;
    const long = ARCH.busdeck.w;
    for (let k = -2; k < 2; k++) {
      const s = at + (k + 0.5) * long;
      put('busdeck', s, middle, ...road(s));
    }
    // The ramps go down to both ends, the one behind turned round.
    for (const end of [-1, 1]) {
      const s = at + side * end * (long * 2 + ARCH.busramp.w / 2);
      const [fx, fz] = road(s);
      put('busramp', s, middle, -fx * end, -fz * end);
    }
    const head = at - side * (long * 2 + ARCH.busramp.w + 0.3);
    put('buspost', head, inner + 0.2, ...back(head));
    // The kerbs keep the cars out of the path, never across a way into a yard. Some lanes have them all along already.
    for (const end of l.kerbs === side ? [] : [-1, 1]) {
      for (let k = 0; k < KERBS; k++) {
        const s = at + side * end * (RAISED + 1.7 + k * 2.2);
        if (s < a + 1 || s > b - 1 || drives.some((q) => q.side === side && Math.abs(q.s - s) < q.wide / 2 + 1)) continue;
        put('lanekerb', s, inner - 0.14, ...road(s));
      }
    }
  };
  // Nothing stands where vehicles turn into a yard.
  for (const d of drives) {
    const [, , ux, uz] = spot(d.s, 0);
    const [x, z] = opening(d, 0, WALK / 2);
    // At the end of a street it lies across, and the pavement around the circle bends away from it.
    if (atEnd(d)) taken.push({ x, z, ux: -uz, uz: ux, hw: d.wide / 2 + 1, hd: WALK / 2 + 2 });
    else taken.push({ x, z, ux, uz, hw: d.wide / 2 + 1, hd: WALK / 2 + 1 });
  }
  // Nor where a mast of the trams stands on the pavement, see tramway.ts.
  for (const side of [1, -1]) {
    for (const s of poles?.[side > 0 ? 0 : 1] ?? []) {
      const [x, z, ux, uz] = spot(s, side * POLE);
      taken.push({ x, z, ux, uz, hw: ARCH.wirepole.w / 2 + 0.1, hd: ARCH.wirepole.d / 2 + 0.1 });
    }
  }
  // Nor on a way for cycles that crosses the pavement at one of its ends, however slanted.
  if (paved(l)) {
    for (const n of [l.a, l.b]) {
      for (const q of n.lines) {
        if (q.kind !== 'route') continue;
        const far = Math.min((l.half + WALK) * 2 + 2, q.length);
        for (let s = 0; s < far; s += 1) {
          const [x, z, ux, uz] = along(q.pts, q.a === n ? s : q.length - s);
          taken.push({ x, z, ux, uz, hw: 0.6, hd: q.half + 0.2 });
        }
      }
    }
  }
  if (l.kind === 'edge') {
    const a = areaOf(l.right);
    const b = areaOf(l.left);
    if (a !== 'fields' && b !== 'fields' && a !== 'meadow') return out;
    // Hedges and trees between the fields.
    const first = turning(l.a) ? round(l.a) + 2.5 : 5;
    const last = l.length - (turning(l.b) ? round(l.b) + 2.5 : 5);
    // Other lines cross these, or leave from their ends at a narrow angle: the whole ground of a thing has to be clear.
    const clear = (s: number, hw: number, hd: number): boolean => {
      const [x, z, dx, dz] = spot(s, 0);
      for (let u = -1; u <= 1; u += 0.25) for (const v of [-hd, 0, hd]) if (planned(x + dx * u * hw - dz * v, z + dz * u * hw + dx * v)) return false;
      return true;
    };
    const { w, d } = ARCH.hedge;
    for (let s = first; s < last; s += 4.3) {
      const [, , dx, dz] = spot(s, 0);
      if (rng.chance(0.62)) {
        const tint = rng.pick(LEAVES);
        if (clear(s, w / 2, d / 2)) drop('hedge', s, 0, -dz, dx, tint);
        // Half a piece on either side of what is in the way: the row stops close to it and goes on behind.
        else for (const by of [-w / 4, w / 4]) if (clear(s + by, w / 4, d / 2)) drop('hedge', s + by, 0, -dz, dx, tint, 1, 0.5);
      } else if (rng.chance(0.25)) {
        const tint = rng.pick(LEAVES);
        const size = rng.range(0.9, 1.3);
        const r = (ARCH.tree.w * size) / 2;
        if (clear(s, r, r)) drop('tree', s, 0, 0, 1, tint, size);
      }
    }
    return out;
  }
  if (l.kind === 'shore') {
    const wetRight = areaOf(l.right) === 'water';
    const land = areaOf(wetRight ? l.left : l.right);
    const sea = wetRight ? 1 : -1;
    const busy = land === 'harbour';
    // At the mouth of a river the ground falls away, so nothing heavy stands there.
    const rivers = (wetRight ? l.left : l.right)?.ring.filter((r) => r.line.kind === 'river').map((r) => r.line) ?? [];
    const firm = (s: number): boolean => {
      const [x, z] = spot(s, sea * -6.6);
      return rivers.every((r) => away(r.pts, x, z) > r.half + SLOPE + 5);
    };
    for (let s = 8; s < l.length - 8; s += busy ? 11 : 26) {
      const [qx, qz, dx, dz] = spot(s, 0);
      // The port has its own ships and cranes.
      if (busy && planned(qx, qz)) continue;
      if (busy && rng.chance(0.3)) {
        drop('barge', s, sea * 5.4, dx, dz, rng.pick(WALLS.harbour!));
        s += 10;
      } else if (rng.chance(busy ? 0.6 : 0.16)) drop('boat', s, sea * rng.range(4.5, 9), dx, dz, rng.pick(BOATS), rng.range(0.75, 1));
      if (busy && rng.chance(0.3) && firm(s)) drop('crane', s, sea * -6.6, -dz * sea, dx * sea, rng.pick([0xe07f3a, 0xf0b63c, 0x2f7fa8]));
      else if (busy && firm(s)) drop('barrel', s, sea * -1, 0, 1, 0xe0a52e, 0.6);
      // Somebody with a rod, looking out over the water. A natural bank is under water at its edge.
      const [x, z] = spot(s + 4, sea * (docks(land) ? -0.9 : -4.5));
      if (hash01(seed, Math.round(x * 4), Math.round(z * 4), 742) < (busy ? 0.3 : 0.14) && firm(s + 4)) items.push({ arch: ARCH.person, x, z, yaw: atan2(-dz * sea, dx * sea), sx: 1, sy: 1, sz: 1, tint: 0xf0b63c, folk: { act: Act.Fish, role: 'fisher', held: 'rod', day: true } });
    }
    return out;
  }
  if (l.kind === 'route') {
    // Trees and benches, lamps where people live close by, and a post at both ends that tells the way.
    const [a, b] = [reach(l.a) + 2.5, l.length - reach(l.b) - 2.5];
    if (b - a < 12) return out;
    const water = [l.right, l.left].findIndex((q) => q?.ring.some((r) => r.line.kind === 'river')) === 0 ? 1 : -1;
    const homes = [l.right, l.left].some((q) => LIT.has(areaOf(q)));
    for (const [s, way] of [[a, -1], [b, 1]] as const) {
      const [, , dx, dz] = spot(s, 0);
      if (reach(way < 0 ? l.a : l.b) > 0) drop('sign', s, -way * (l.half + 0.8), dx * -way, dz * -way, 0x3a7ca5);
    }
    for (let s = a + 6, k = 0; s < b - 6; s += rng.range(11, 17), k++) {
      const [, , dx, dz] = spot(s, 0);
      if (homes && k % 2 === 0) drop('lamp', s, -water * (l.half + 0.7), dz * -water, dx * water);
      // With the back to those who pass, looking at the water.
      if (k % 6 === 3) {
        drop('bench', s + 3, water * (l.half + 1.5), -dz * water, dx * water, 0xb98a5e);
        drop('bin', s + 5, water * (l.half + 1.3), 0, 1, 0x46597a);
      } else if (rng.chance(0.55)) drop(rng.chance(0.3) ? 'poplar' : 'tree', s + 2, -water * (l.half + rng.range(2.3, 3.2)), 0, 1, rng.pick(LEAVES), rng.range(0.85, 1.25));
    }
    return out;
  }
  if (!ROADS[l.kind]) return out;
  const a = clearance(l, true) + 1;
  const b = l.length - clearance(l, false) - 1;
  // At both ends of a street that belongs to the bicycles a sign says so to whoever drives in.
  if (l.guests && b > a) {
    for (const [side, s, n] of [[1, Math.min(a + 1.5, (a + b) / 2), l.a], [-1, Math.max(b - 1.5, (a + b) / 2), l.b]] as const) {
      if (n.lines.some((q) => q !== l && q.guests)) continue;
      const [, , dx, dz] = spot(s, 0);
      drop('cyclesign', s, side * (l.half + 0.6), -dx * side, -dz * side);
    }
  }
  if (b - a < 8) return out;
  // The road up a mountain has things of its own beside it.
  if (l.climb) return out;
  if (!paved(l)) {
    // Country lanes: trees here and there.
    for (let s = a + 4; s < b - 4; s += rng.range(9, 22)) for (const side of [-1, 1]) if (rng.chance(0.35)) drop(rng.chance(0.4) ? 'poplar' : 'tree', s, side * (l.half + 2.4), 0, 1, rng.pick(LEAVES), rng.range(0.8, 1.2));
    signpost(1.3, a + 2, b - 2);
    return out;
  }
  if (kerbed(l)) {
    // Clipped hedges along the track, three in a row and then a gap. Never where people cross to a stop, where cars turn into a yard, or in a bend.
    const { w, h, d } = ARCH.hedge;
    const promenade = l.profile === 'promenade';
    const off = promenade ? PLANTED : verge(l);
    const open = (s: number, side = 0): boolean => halts.every((q) => Math.abs(q.s - s) > STOPPING || q.side === -side) && drives.every((q) => Math.abs(q.s - s) > q.wide / 2 + w);
    let k = 0;
    const bed = promenade ? planted(l) : { from: a + 5, to: b - 5 };
    for (let s = bed.from + w / 2; s + w / 2 < bed.to; s += w + 0.02) {
      const gap = k++ % 4 === 3;
      if ((gap && !promenade) || (!promenade && !open(s))) continue;
      // Behind the planters of a promenade there is a stop on one side only, and those on the other side go on.
      const sides = [1, -1].filter((side) => !promenade || open(s, side));
      if (gap) {
        // Straight along the street, or two of them would not fit beside each other.
        const [, , ux, uz] = spot(s, 0);
        for (const side of sides) drop('datepalm', s, side * off, ux, uz, 0xffffff);
        continue;
      }
      const [x0, z0] = spot(s - w / 2, 0);
      const [x1, z1] = spot(s + w / 2, 0);
      const [mx, mz, dx, dz] = spot(s, 0);
      if (hypot((x0 + x1) / 2 - mx, (z0 + z1) / 2 - mz) > 0.05) continue;
      for (const side of sides) {
        const [x, z] = spot(s, side * off);
        if (promenade) items.push({ arch: ARCH.bedhedge, x, z, yaw: atan2(-dz, dx), sx: 1, sy: 1, sz: 1, tint: CLIPPED });
        else items.push({ arch: ARCH.hedge, x, z, yaw: atan2(-dz, dx), sx: 1, sy: 0.7 / h, sz: 0.36 / d, tint: CLIPPED });
      }
    }
    // One row of round trees before the shops with slim lamps between them, and benches with their backs to the planters.
    if (promenade) {
      for (const side of [1, -1]) {
        const stand = (key: ArchKey, from: number, every: number, o: number, tint: number): void => {
          for (let s = a + from; s < b - 2; s += every) {
            const [, , dx, dz] = spot(s, 0);
            if (open(s, side)) drop(key, s, side * o, -dz * side, dx * side, tint);
          }
        };
        stand('balltree', 4, 8, TREES, BALL);
        stand('lamp', 8, 24, TREES, 0xffffff);
        stand('bench', 12, 16, SEATS, 0xffffff);
      }
    }
  }
  if (l.profile === 'boulevard') {
    // High plane trees between the road and each track with the cars parked between their trunks. Outside of the tracks
    // planes again in the east, and dark trees that stay green in the west.
    const middle = spot((a + b) / 2, 0);
    // Crowns reach into one another and over the cars, so only what stands on the ground keeps its place.
    const stand = (key: ArchKey, s: number, o: number, fx: number, fz: number, tint: number, scale: number, foot: number): void => {
      const [x, z] = spot(s, o);
      if (planned(x, z)) return;
      items.push({ arch: ARCH[key], x, z, yaw: atan2(fx, fz), sx: scale, sy: scale, sz: scale, tint });
      taken.push({ x, z, ux: 1, uz: 0, hw: foot, hd: foot });
    };
    for (const side of [1, -1]) {
      const west = spot((a + b) / 2, side * 5)[0] < middle[0];
      for (let s = a + 5; s < b - 4; s += TRUNKS) {
        stand('planetree', s, side * AVENUE_IN, rng.range(-1, 1), 1, rng.pick(PLANES), rng.range(0.95, 1.08), 0.6);
        const [, , dx, dz] = spot(s, 0);
        for (const at of [s + 3.4, s + 8.4]) {
          if (at > b - 4 || drives.some((q) => Math.abs(q.s - at) < q.wide / 2 + 2.5) || !rng.chance(0.72)) continue;
          const [key, tint] = parked(rng, 'drive');
          stand(key, at, side * PARKED, dx * side, dz * side, tint, 1, 1);
        }
        const t = s + TRUNKS / 2;
        if (t < b - 3 && halts.every((q) => Math.abs(q.s - t) > STOPPING)) stand(west ? 'darktree' : 'planetree', t, side * (l.half + 1.3), rng.range(-1, 1), 1, west ? 0xffffff : rng.pick(PLANES), rng.range(0.9, 1.05), 0.6);
      }
    }
  }
  // Kerbs all along such a lane, open where cars turn into a yard and where the platform of a stop begins.
  if (l.kerbs) {
    const side = l.kerbs;
    for (let s = a + 1.2; s < b - 1; s += 2.2) {
      if (drives.some((q) => q.side === side && Math.abs(q.s - s) < q.wide / 2 + 1)) continue;
      if (bays.some((q) => q.platform && q.side === side && Math.abs(q.s - s) < RAISED + 1)) continue;
      const [x, z, dx, dz] = spot(s, 0);
      const [kx, kz] = spot(s, side * (edge(l) - 0.14));
      // Where the line bends the path is not where the middle of the road is.
      if (hypot(kx - x, kz - z) > edge(l)) continue;
      items.push({ arch: ARCH.lanekerb, x: kx, z: kz, yaw: atan2(dz * side, -dx * side), sx: 1, sy: 1, sz: 1, tint: 0xffffff });
    }
  }
  for (const side of [1, -1]) {
    const beside = side > 0 ? l.right : l.left;
    const area = areaOf(beside);
    if (area === 'water') continue;
    // The map says what stands there: no seat, table or post box is made up in front of it, and no planter beside a square.
    const known = beside?.given?.things !== undefined;
    const square = known && beside?.given?.houses.length === 0;
    const lively = area === 'downtown' || area === 'oldtown';
    const kerb = side * (l.half + 0.55);
    const wall = side * (l.half + WALK - 0.45);
    // Clear of the railing on a bridge.
    const basket = side * (l.half + WALK - 0.62);
    const any = (): number => rng.range(a + 1, b - 1);
    const face = (s: number, out2: boolean): [number, number] => {
      const [, , dx, dz] = spot(s, 0);
      return out2 ? [dz * side, -dx * side] : [-dz * side, dx * side];
    };
    /**
     * In place of a piece of rubbish in a real city: by the door of a business, else by a bench, else at the kerb or the
     * wall. Another place nearby if that one is taken.
     */
    const tidy = (large: boolean, s: number, k: number): void => {
      const put = ([key, scale, tint]: Small, at: number, o: number): boolean => at > a + 0.5 && at < b - 0.5 && drop(key, at, o, ...face(at, true), tint, scale) >= 0;
      const doors = doorsteps.filter((d) => d.side === side && d.s >= a && d.s <= b);
      for (let t = 0; t < doors.length; t++) {
        const d = doors[(k + t) % doors.length]!;
        const thing = byDoor(TRADES[d.trade]!.key, large);
        // Out on the pavement, where somebody passes, and only then close to the wall.
        for (const o of [wall - side * 1.5, wall - side * 0.8, wall]) for (const u of [0.42, -0.42]) if (put(thing, d.s + u * d.w, o)) return;
      }
      for (const it of items) {
        if (it.arch !== ARCH.bench) continue;
        const [d, at, where] = locate(l.pts, it.x, it.z);
        if (where !== side) continue;
        for (const u of [1.4, -1.4, 2.1, -2.1]) if (put(byBench(large), at + u, side * d)) return;
      }
      for (let t = 0; t < 8; t++) {
        const at = a + ((s - a + t * 1.7) % (b - a));
        if (large && k % 2 === 0 ? put(POST, at, kerb) : put(byWall(large), at, wall - side * (k % 3) * 0.7)) return;
      }
    };
    // The stop comes first, everything else finds a place around it.
    for (const h of halts) {
      if (h.side !== side) continue;
      const b = bays.find((q) => q.side === side && q.island);
      // A real city has its own.
      const [stand, deck] = l.halts ? (['straittramshelter', 'straittramdeck'] as const) : (['tramshelter', 'tramdeck'] as const);
      const shelter = h.open ? 'bench' : h.tram ? stand : h.solar ? 'solarshelter' : 'busstop';
      if (b?.deck) {
        // Beside the track, with its back to the cars. Slabs lie from behind the crossing to the other end.
        const long = ARCH[deck].w;
        for (let k = 0; k < SLABS; k++) {
          const s = h.s + side * (PLATFORM - 0.15 - (k + 0.5) * long);
          const [x, z] = spot(s, (side * (TRACKSIDE + LANESIDE)) / 2);
          const [fx, fz] = face(s, true);
          items.push({ arch: ARCH[deck], x, z, yaw: atan2(fx, fz), sx: 1, sy: 1, sz: 1, tint: 0xffffff });
        }
        const back = (key: ArchKey, u: number, tint?: number): number => drop(key, h.s + side * u, side * (LANESIDE - 0.12 - ARCH[key].d / 2), ...face(h.s + side * u, true), tint);
        const item = back(shelter, 0, h.tint);
        out.stops.push({ item, side, s: h.s, tram: true });
        back('tramsign', 8.8, h.tint);
        back('bench', 4.6);
        back('bin', 6.5, 0x46597a);
        back('lamp', -3.6);
        for (let s = h.s - reachOf(b); s <= h.s + reachOf(b); s += 2) {
          const [x, z, ux, uz] = spot(s, side * (l.half + WALK / 2));
          taken.push({ x, z, ux, uz, hw: 1.1, hd: WALK / 2 });
        }
        continue;
      }
      if (b) {
        // On the island, with its back to the cycle path. The path and the way around it stay free.
        const at = (o: number): number => side * (edge(l) + o);
        const item = drop(shelter, h.s, at(SHELTER), ...face(h.s, true), h.tint);
        const it = items[item];
        if (it) it.sz = SLAB;
        out.stops.push(h.tram ? { item, side, s: h.s, tram: true } : { item, side, s: h.s });
        drop(h.tram ? 'tramsign' : 'stopsign', h.s + side * 5.4, at(SIGN), ...face(h.s, true), h.tint);
        drop('bin', h.s + side * 3.3, at(1.6), 0, 1, 0x46597a);
        drop('lamp', h.s - side * (ISLE + 0.6), at(0.7), ...face(h.s, true));
        for (let s = h.s - ISLE - SWING; s <= h.s + ISLE + SWING; s += 2) {
          const [x, z, ux, uz] = spot(s, side * (l.half + WALK / 2));
          taken.push({ x, z, ux, uz, hw: 1.1, hd: WALK / 2 });
        }
        continue;
      }
      // A real city has a platform beside the track, which goes up and down at its ends.
      const raised = platformOf(l, h.s);
      if (raised) {
        const { from, to, slabs, narrow } = raised;
        const half = (slabs * SLAB_LONG) / 2;
        const put = (key: ArchKey, u: number, o: number, turned = false, sz = 1, tint = 0xffffff): number => {
          const s = h.s + side * u;
          const [x, z] = spot(s, side * o);
          const [fx, fz] = face(s, true);
          return items.push({ arch: ARCH[key], x, z, yaw: atan2(turned ? -fx : fx, turned ? -fz : fz), sx: 1, sy: 1, sz, tint }) - 1;
        };
        const sz = (to - from) / DECK;
        for (let k = 0; k < slabs; k++) put('straittramdeck', half - (k + 0.5) * SLAB_LONG, (from + to) / 2, false, sz);
        // Their local x runs along the street, one way or the other with the side they are on.
        const [, , dx, dz] = spot(h.s, 0);
        const [fx, fz] = face(h.s, true);
        const ahead = Math.sign(fz * dx - fx * dz) * side;
        for (const end of [1, -1]) put('straittramramp', end * (half + RAMP / 2), (from + to) / 2, end !== ahead, sz);
        if (!narrow) {
          const edgeOf = (key: ArchKey): number => to - 0.06 - ARCH[key].d / 2;
          const stands = (key: ArchKey, u: number, tint?: number): number => {
            const k = put(key, u, edgeOf(key), false, 1, tint);
            items[k]!.y = ON;
            return k;
          };
          const item = h.open ? stands('bench', 0) : stands('straittramshelter', 0, h.tint);
          out.stops.push({ item, side, s: h.s, tram: true });
          // In one line, facing the track: with a shelter in its place in the middle.
          // Somebody sits on the first of them and on the last.
          const benches = (h.open ? [-5.2, -2.6, 2.6] : [-6.2, -3.9, 4.2]).map((u) => items[stands('bench', u)]!);
          guests.push(sitter(benches[0]!, 0, CLOTHES[1]), sitter(benches[2]!, 1, CLOTHES[5]));
          if (!h.open) guests.push(sitter(items[item]!, 0, CLOTHES[3]));
          stands('straittramsign', half - 2.2);
          stands('straittramboard', half - 3.8);
          stands('bin', 5.4, 0x46597a);
          // A row of slim white lamps along the platform.
          for (const u of [-half + 0.7, -2.9, 3, half - 0.7]) stands('straittramlamp', u);
          // Behind a platform in a street where one drives, a railing between the ramps.
          if (!l.foot) for (let u = -half + ARCH.railing.w; u <= half - ARCH.railing.w; u += ARCH.railing.w) put('railing', u, to + 0.12, false, 1, 0x4b4e52);
        } else {
          // No room but for the edge: one waits on the pavement, as before.
          const item = drop(h.open ? 'bench' : 'straittramshelter', h.s, wall, ...face(h.s, true), h.tint);
          out.stops.push({ item, side, s: h.s, tram: true });
          drop('straittramsign', h.s + side * 5.4, kerb, ...face(h.s, true));
          drop('straittramboard', h.s + side * 4, kerb, ...face(h.s, true));
          drop('bin', h.s - side * 3.2, basket, 0, 1, 0x46597a);
          for (const u of [-6, 7.5]) drop('straittramlamp', h.s + side * u, kerb, ...face(h.s, true));
        }
        for (let s = h.s - half - RAMP; s <= h.s + half + RAMP; s += 2) {
          const [x, z, ux, uz] = spot(s, side * (from + (narrow ? NARROW : DECK) / 2));
          taken.push({ x, z, ux, uz, hw: 1.1, hd: (to - from) / 2 + 0.2 });
        }
        continue;
      }
      const inside = l.profile === 'promenade';
      let back = inside ? side * SHELTERED : wall;
      // The deep shelter with its panels moves towards the road where a house stands closer than the pavement is wide.
      if (shelter === 'solarshelter') {
        const houses = beside?.given?.houses ?? [];
        // The large buildings of its own stand in the way like any house.
        const landmarks = (beside?.given?.marks ?? []).filter(([key]) => ARCH[key].solid);
        const [, , dx, dz] = spot(h.s, 0);
        const { w, d } = ARCH.solarshelter;
        const inHouse = (o: number): boolean => {
          const [x, z] = spot(h.s, o);
          for (let k = 0; k < houses.length; k += 7) {
            const yaw = (houses[k + 2]! * Math.PI) / 180;
            const house = { x: houses[k]!, z: houses[k + 1]!, ux: cos(yaw), uz: -sin(yaw), hw: houses[k + 3]! / 2, hd: houses[k + 4]! / 2 };
            if (touch(house, x, z, dx, dz, w / 2, d / 2 + 0.15)) return true;
          }
          return landmarks.some(([key, mx, mz, turn, wide]) => {
            const yaw = (turn * Math.PI) / 180;
            const a = ARCH[key];
            return touch({ x: mx, z: mz, ux: cos(yaw), uz: -sin(yaw), hw: (a.w * wide) / 2, hd: (a.d * wide) / 2 }, x, z, dx, dz, w / 2, d / 2 + 0.05);
          });
        };
        while (Math.abs(back) > l.half + 0.9 && inHouse(back)) back -= side * 0.1;
      }
      const item = drop(shelter, h.s, back, ...face(h.s, true), h.tint);
      out.stops.push(h.tram ? { item, side, s: h.s, tram: true } : { item, side, s: h.s });
      // Hands off the pavement in front of it, where people queue and get off.
      const [qx, qz, ux, uz] = spot(h.s, side * (inside ? PLANTED : l.half + 1.1));
      taken.push({ x: qx, z: qz, ux, uz, hw: 3.3, hd: 0.7 });
      drop(h.tram ? 'tramsign' : h.solar ? 'buspole' : 'stopsign', h.s + side * 5.4, inside ? side * PLANTED : kerb, ...face(h.s, true), h.tint);
      drop(h.solar ? 'rimbin' : 'bin', h.s - side * 3.2, inside ? side * SHELTERED : basket, 0, 1, 0x46597a);
      if (bays.some((q) => q.platform && q.side === side && q.s === h.s)) platform(side, h.s);
    }
    // Towards the other carriageway there is no pavement, only the strip with its trees.
    if (l.twin === side) continue;
    // A street for people alone that runs over a square is part of it: the lamps and benches there are those of the square.
    if (l.foot && !doorsteps.some((d) => d.side === side)) continue;
    const urban = area !== 'fields' && area !== 'forest' && area !== 'meadow';
    if (!urban) {
      for (let s = a + 6; s < b - 4; s += rng.range(12, 26)) drop(rng.chance(0.5) ? 'poplar' : 'tree', s, side * (l.half + 1.6), 0, 1, rng.pick(LEAVES), rng.range(0.8, 1.2));
      continue;
    }
    // A promenade has its lamps in the row of its trees.
    for (let s = a + 3 + rng.range(0, 3); l.profile !== 'promenade' && s < b - 2; s += 15) {
      const [fx, fz] = face(s, true);
      drop('lamp', s, kerb, fx, fz);
    }
    // What belongs to the businesses stands in front of their windows. The door stays free.
    for (const d of doorsteps) {
      if (d.side !== side || d.s < a + 1 || d.s > b - 1) continue;
      const { out = [] } = TRADES[d.trade]!;
      const things = d.bare ? [] : out;
      const luck = (salt: number): number => hash01(seed, Math.round(d.s * 8), l.id % 4294967296, 776 + salt);
      const [, , dx, dz] = spot(d.s, 0);
      const [qx, qz] = spot(d.s + d.door * d.w * 0.37, wall);
      taken.push({ x: qx, z: qz, ux: dx, uz: dz, hw: 0.75, hd: 0.7 });
      things.forEach((key, k) => {
        // The parasols keep off the wall behind them, and somebody fits between two chairs.
        const own = key === 'table' ? wall - side * 0.27 : wall;
        const s = d.s - d.door * (d.w * 0.36 - k * Math.max(d.w * 0.24, key === 'table' ? 2.4 : 0));
        const n = drop(key, s, own, ...(key === 'bike' ? [dx, dz] as const : face(s, true)), GOODS[key] ?? TRADES[d.trade]!.a);
        // Somebody has nearly always sat down in front of a cafe.
        if (key !== 'table' || n < 0) return;
        for (const left of [0.78, -0.78]) {
          if (luck(k * 2 + (left > 0 ? 1 : 0)) > 0.3) continue;
          const [x, z] = spot(s + left, own);
          guests.push({ arch: ARCH.person, x, z, yaw: atan2(-dx * Math.sign(left), -dz * Math.sign(left)), sx: 1, sy: 1, sz: 1, tint: 0xf4b942, folk: { act: Act.Sit, day: !TRADES[d.trade]!.late } });
        }
      });
    }
    // Some stops have a small kiosk, with its back to the houses.
    for (const h of halts) {
      if (h.side !== side || hash01(seed, Math.round(h.s), l.id % 4294967296, 779) > 0.45) continue;
      const s = h.s - side * 6.4;
      if (s > a + 1 && s < b - 1) drop(h.tint % 2 ? 'icekiosk' : 'kiosk', s, side * (l.half + WALK - 0.7), ...face(s, true), h.tint, 0.65);
    }
    if (rng.chance(0.75)) drop('hydrant', any(), kerb, 0, 1, 0xd9483b);
    /** Metres along the line where the baskets stand. */
    const bins: number[] = [];
    for (let n = lively ? 2 : 1; n > 0; n--) {
      const s = any();
      if (drop('bin', s, basket, 0, 1, rng.pick([0x3f7d6e, 0x46597a, 0x8a5a44])) >= 0) bins.push(s);
    }
    if (!known && rng.chance(0.4)) {
      const s = any();
      drop('postbox', s, wall, ...face(s, true), 0xe0a52e);
    }
    if (!known && rng.chance(lively ? 0.8 : 0.35)) {
      const s = any();
      drop('bench', s, wall, ...face(s, true));
    }
    if (rng.chance(0.5)) {
      const s = any();
      drop('sign', s, kerb, ...face(s, true), rng.pick([0x2f7fa8, 0xd9574a, 0x4aa38a]));
    }
    if (rng.chance(lively ? 0.7 : 0.2)) {
      const s = any();
      const [, , dx, dz] = spot(s, 0);
      for (let k = 0; k < 2 + rng.int(3) && s + k * 0.8 < b; k++) drop('bike', s + k * 0.8, side * (l.half + 0.9), dx, dz, rng.pick(CLOTHES));
    }
    if (!known && area === 'oldtown' && rng.chance(0.8)) {
      const s = any();
      for (let k = 0; k < 3 && s + k * 3 < b; k++) drop('table', s + k * 3, side * (l.half + WALK - 0.75), 0, 1, rng.pick([0xd9574a, 0xf4d9a0, 0x3f8f86]));
    }
    if (area === 'downtown' && !square) for (let s = a + 9; s < b - 4; s += 14) drop('planter', s, side * (l.half + WALK - 0.65), ...face(s, true), rng.pick(LEAVES));
    if ((area === 'suburbs' || area === 'park' || area === 'village' || area === 'yule') && rng.chance(0.8)) for (let s = a + 6; s < b - 3; s += 12 + rng.range(0, 5)) drop('tree', s, side * (l.half + WALK - 0.25), 0, 1, rng.pick(LEAVES), rng.range(0.75, 1));
    if (rng.chance(0.12) && !laneFor(l, 'cycle') && !l.foot) {
      const s = any();
      for (let k = 0; k < 4 && s + k * 1.3 < b; k++) {
        const n = drop('cone', s + k * 1.3, side * (l.half - 0.6), 0, 1);
        // Behind the kerb: on the asphalt they stand in the way of every van.
        const it = items[n];
        const [x, z] = spot(s + k * 1.3, side * (l.half + CONES));
        if (it) it.to = { x, z };
      }
    }
    const litter = Math.round(((lively ? 7 : 5) * (b - a)) / 34);
    for (let k = 0; k < litter; k++) {
      // The same draws in every city, so that nothing else moves.
      const piece = [rng.pick(['can', 'can', 'boxes', 'bag'] as const), any(), side * rng.range(l.half + 0.55, l.half + WALK - 0.45), rng.range(-1, 1), rng.range(-1, 1), rng.pick([0xd9574a, 0x3a9aa8, 0xf0b63c, 0xffffff])] as const;
      if (drop(...piece) < 0 || !l.free) continue;
      // As many as there would be of the other, no more: taken up again, and something else is put down.
      items.pop();
      taken.pop();
      tidy(piece[0] !== 'can', piece[1], k);
    }
    // On an ordinary street with cars somebody has left a bag beside a basket, now and then.
    const plain = l.free && !l.foot && [l.left, l.right].every((q) => areaOf(q) !== 'water' && areaOf(q) !== 'park' && (!q?.given || (q.given.houses.length > 0 && q.given.marks.length === 0)));
    if (plain && bins.length > 0 && hash01(seed, l.id % 4294967296, side, 790) < RARE) drop('bag', bins[0]! + 0.8, basket, 0, 1, 0x3b4252);
  }
  signpost(0.8, a + 2, b - 2);
  // Last, so that the numbers of the bus stops stay right.
  takeSeats(items, seed, guests);
  items.push(...guests);
  return out;
}

export interface Post {
  /** Traffic light or barrier, and what it belongs to. */
  item: Item;
  arm: number;
}

/** Metres from the middle of the two tracks to the post of the tram's own light, clear of the trams. */
const TRAMPOST = 4.4;

/** Lights or barriers at a junction. */
export function fillNode(j: ReturnType<typeof junction>): Post[] {
  const out: Post[] = [];
  const { node, arms } = j;
  // The avenue where people walk beside the tram: they cross its streets on the zebra in front of the stop lines.
  const avenue = j.signal && arms.some((a) => a.line.free && a.line.profile === 'promenade' && railed(a.line));
  arms.forEach((a, k) => {
    if (a.inner) return;
    if (avenue && !a.line.foot) {
      // A head for people at both ends of that zebra, each looking across the street.
      const s = a.clear - 2.2;
      for (const side of [1, -1]) {
        const o = side * (a.half + 0.6);
        out.push({ arm: k, item: { arch: ARCH.walklight, x: node.x + a.dx * s - a.dz * o, z: node.z + a.dz * s + a.dx * o, yaw: atan2(a.dz * side, -a.dx * side), sx: 1, sy: 1, sz: 1, tint: 0xffffff } });
      }
    }
    // On the pavement to the left of the way out, which is the right hand side for who arrives.
    let o = -(a.half + 0.6);
    // Where a street of a real city cuts a way that only the tram and people on foot use, the tram has a light of its own beside its track.
    if (j.signal && a.line.free && a.line.foot && railed(a.line)) {
      const s = a.clear - 0.8;
      out.push({ arm: k, item: { arch: ARCH.tramlight, x: node.x + a.dx * s + a.dz * TRAMPOST, z: node.z + a.dz * s - a.dx * TRAMPOST, yaw: atan2(a.dx, a.dz), sx: 1, sy: 1, sz: 1, tint: 0xffffff } });
    } else if (j.signal) {
      const s = a.clear - 1.2;
      // Two streets of a real city may still lie side by side where one waits. Then the lamp is on the other side.
      const beside = arms[(k + arms.length - 1) % arms.length]!;
      if (a.line.free && away(beside.line.pts, node.x + a.dx * s - a.dz * o, node.z + a.dz * s + a.dx * o) < beside.half + 0.3) o = -o;
      out.push({ arm: k, item: { arch: ARCH.signal, x: node.x + a.dx * s - a.dz * o, z: node.z + a.dz * s + a.dx * o, yaw: atan2(a.dx, a.dz), sx: 1, sy: 1, sz: 1, tint: 0xffffff } });
    } else if (j.rail && ROADS[a.line.kind]) {
      const s = a.clear - 0.6;
      // The bar points along the local x axis, across the road.
      out.push({ arm: k, item: { arch: ARCH.gate, x: node.x + a.dx * s - a.dz * o, z: node.z + a.dz * s + a.dx * o, yaw: atan2(a.dx, a.dz), sx: 1, sy: 1, sz: 1, tint: 0xffffff } });
    }
  });
  return out;
}
