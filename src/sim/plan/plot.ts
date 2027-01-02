/** A rectangle beside a road with a frame of its own, for places that are laid out as a whole. */
import { atan2, hypot } from '../../core/exact';
import type { ArchKey } from '../archetypes';
import { crowdMost, type Crowd } from './crowds';
import { always, room, type Berth, type Drive } from './drives';
import type { Item, Lot } from './fill';
import { SURFACE, type Surface } from './ground';
import { ROADS, type Block, type Line, type LineKind } from './net';
import { along, away, inside, reversed, type Pts } from './shape';
import { STANDS, type Door, type Need, type Stand } from './stands';

/** A convex piece of ground with a colour of its own. */
export interface Pad {
  pts: Pts;
  surface: Surface;
  colour: number;
  /** 0 is the yard itself, 1 lies on it, 2 is paint on top of that. 3 is paint on a road, level with its markings. 4 and 5 lie above the pavement, below the road. 6 lies above the road and any street for people. */
  layer: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 3 | 4;
}

/** A heap of snow along a line, highest on it and running out to one side: 1 is on the left of the way along it. */
export interface Heap {
  pts: Pts;
  side: 1 | -1;
}

/** Corners of what is round, on a circle of one metre. */
export const ROUND: readonly (readonly [number, number])[] = [[1, 0], [0.924, 0.383], [0.707, 0.707], [0.383, 0.924], [0, 1], [-0.383, 0.924], [-0.707, 0.707], [-0.924, 0.383], [-1, 0], [-0.924, -0.383], [-0.707, -0.707], [-0.383, -0.924], [0, -1], [0.383, -0.924], [0.707, -0.707], [0.924, -0.383]];

/** Parts of the road where the middle of a plot may be, the best first. */
const FEW = [0.5, 0.38, 0.62, 0.26, 0.74] as const;
const MANY = [...FEW, 0.44, 0.56, 0.32, 0.68, 0.2, 0.8] as const;
/** Twelve directions, all around. */
const [HALF, TALL] = [0.5, Math.sqrt(0.75)] as const;
const RING = [[1, 0], [TALL, HALF], [HALF, TALL], [0, 1], [-HALF, TALL], [-TALL, HALF], [-1, 0], [-TALL, -HALF], [-HALF, -TALL], [0, -1], [HALF, -TALL], [TALL, -HALF]] as const;
/** The outline of a round piece of ground. */
export const circle = (x: number, z: number, r: number): Pts => RING.flatMap(([u, v]) => [x + u * r, z + v * r]);
/** Metres between the places where the ground is looked at. */
const PROBE = 5;
const ASPHALT = 0x6a6e79;

export class Plot {
  private readonly drives: Drive[] = [];
  private readonly stands: Stand[] = [];
  private readonly needs: Need[] = [];
  private readonly doors: Door[] = [];
  private readonly posts: Pts = [];

  constructor(
    readonly lot: Lot,
    /** Middle of the side towards the road. */
    private readonly x: number,
    private readonly z: number,
    /** Along the road. */
    private readonly ux: number,
    private readonly uz: number,
    readonly wide: number,
    readonly deep: number,
    /** Metres from here to the edge of the asphalt. */
    readonly verge: number,
    /** The road, whether the plot goes along with it, and metres along the plot's way to its middle. */
    private readonly line: Line,
    private readonly ahead: boolean,
    private readonly from: number,
  ) {}

  /** `a` metres along the road from the middle, `b` metres into the plot. */
  at(a: number, b: number): [number, number] {
    return [this.x + this.ux * a - this.uz * b, this.z + this.uz * a + this.ux * b];
  }

  /** Puts something down that looks along (fa, fb) in the frame of the plot. Null if there is no room. */
  put(key: ArchKey, a: number, b: number, fa: number, fb: number, tint = 0xffffff, scale = 1, gap = 0.1): Item | null {
    const [x, z] = this.at(a, b);
    if (!this.lot.place(key, x, z, this.ux * fa - this.uz * fb, this.uz * fa + this.ux * fb, tint, scale, scale, scale, gap)) return null;
    return this.lot.out[this.lot.out.length - 1]!;
  }

  /** A part of a wall: it stands in the one beside it, so nobody asks for room. */
  join(key: ArchKey, a: number, b: number, fa: number, fb: number, tint = 0xffffff, scale = 1): Item {
    const [x, z] = this.at(a, b);
    this.lot.put(key, x, z, atan2(this.ux * fa - this.uz * fb, this.uz * fa + this.ux * fb), tint, scale);
    return this.lot.out[this.lot.out.length - 1]!;
  }

  /** A car in a space, if anybody ever parks there: `rank` comes from `ranks()`. */
  car(when: Crowd, rank: number, key: ArchKey, a: number, b: number, look: number, tint: number): boolean {
    const it = rank < crowdMost(when) ? this.put(key, a, b, 0, look, tint, 1, 0.02) : null;
    if (it) it.busy = [when, rank];
    return it !== null;
  }

  /** The same without asking for room: under a roof, or somebody who needs hardly any. */
  under(key: ArchKey, a: number, b: number, fa: number, fb: number, tint = 0xffffff, folk?: Item['folk']): void {
    const [x, z] = this.at(a, b);
    this.lot.put(key, x, z, atan2(this.ux * fa - this.uz * fb, this.uz * fa + this.ux * fb), tint, 1, 1, 1, false);
    if (folk) this.lot.out[this.lot.out.length - 1]!.folk = folk;
  }

  /** Nothing else is put here from now on. `hw` and `hd` are half of its size along the road and away from it. */
  keep(a: number, b: number, hw: number, hd: number): void {
    const [x, z] = this.at(a, b);
    this.lot.hold(x, z, this.ux, this.uz, hw, hd);
  }

  /** A person, who may sit at a table. */
  someone(a: number, b: number, fa: number, fb: number, tint: number, folk: Item['folk']): void {
    this.under('person', a, b, fa, fb, tint, folk);
  }

  /** Somebody up on a thing that was just put down. They fall when it goes. */
  aloft(on: Item | null, y: number, fa: number, fb: number, tint: number, folk: Item['folk']): void {
    if (!on) return;
    this.lot.put('person', on.x, on.z, atan2(this.ux * fa - this.uz * fb, this.uz * fa + this.ux * fb), tint, 1, 1, 1, false);
    Object.assign(this.lot.out[this.lot.out.length - 1]!, { folk, y, on: true });
  }

  /** People who walk round and round (a, b), one behind the other, `r` metres from it. Of twelve places in the ring the first `n` are taken. */
  rounds(a: number, b: number, r: number, n: number, pace: number, tint: number, folk: Item['folk']): void {
    const [x, z] = this.at(a, b);
    for (let k = 0; k < n; k++) {
      const [u, v] = RING[k % 12]!;
      this.under('person', a + u * r, b + v * r, -v, u, tint, folk);
      Object.assign(this.lot.out[this.lot.out.length - 1]!, { roam: r, ring: [x, z, pace] });
    }
  }

  /** One of a crowd, whose place came by chance. Nobody stands there if something or somebody already does. */
  linger(a: number, b: number, fa: number, fb: number, tint: number, folk: Item['folk']): void {
    const [x, z] = this.at(a, b);
    if (this.lot.free(x, z, 0.45) && !this.lot.out.some((it) => it.arch.key === 'person' && hypot(it.x - x, it.z - z) < 0.9)) this.someone(a, b, fa, fb, tint, folk);
  }

  /** Lets vehicles in from the road, `a` metres from the middle. The aisle inside is given in pairs of (a, b). */
  drive(a: number, wide: number, aisle: Pts, way: Drive['way'] = 'both', ground?: Drive['ground']): void {
    const { line, ahead } = this;
    const [lo, hi] = ahead ? [a - wide / 2, a + wide / 2] : [a + wide / 2, a - wide / 2];
    const inner: Pts = [];
    for (let k = 0; k < aisle.length; k += 2) inner.push(...this.at(aisle[k]!, aisle[k + 1]!));
    const d: Drive = { line, side: ahead ? 1 : -1, s: ahead ? this.from + a : line.length - this.from - a, wide, to: [...this.at(lo, 0.2), ...this.at(hi, 0.2)], way, aisle: inner, block: this.lot.block.id, ...(ground && { ground }) };
    this.lot.drives.push(d);
    this.drives.push(d);
    // Where the road bends there is a strip in front of the plot, and no garden may close the way with its hedge.
    const [x, z] = this.at(a, -2);
    this.lot.boxes.push({ x, z, ux: this.ux, uz: this.uz, hw: wide / 2 + 0.6, hd: 2.3 });
  }

  pad(a0: number, a1: number, b0: number, b1: number, surface: Surface, colour: number, layer: Pad['layer'] = 1): void {
    this.lot.pads.push({ layer, pts: [...this.at(a0, b0), ...this.at(a1, b0), ...this.at(a1, b1), ...this.at(a0, b1)], surface, colour });
  }

  /** A round piece of ground. */
  round(a: number, b: number, r: number, surface: Surface, colour: number, layer: Pad['layer'] = 1): void {
    this.lot.pads.push({ layer, pts: ROUND.flatMap(([c, s]) => this.at(a + c * r, b + s * r)), surface, colour });
  }

  /** A round line on the ground, from r0 to r1. */
  ring(a: number, b: number, r0: number, r1: number, surface: Surface, colour: number, layer: Pad['layer'] = 2): void {
    ROUND.forEach(([c, s], k) => {
      const [d, t] = ROUND[(k + 1) % ROUND.length]!;
      this.lot.pads.push({ layer, pts: [...this.at(a + c * r0, b + s * r0), ...this.at(a + c * r1, b + s * r1), ...this.at(a + d * r1, b + t * r1), ...this.at(a + d * r0, b + t * r0)], surface, colour });
    });
  }

  /** A heap of snow along pairs of (a, b). It lies there in every season. */
  heap(pts: Pts, side: Heap['side']): void {
    this.lot.heaps.push({ pts: this.row(pts), side });
  }

  /** A place for one vehicle that drives in along (fa, fb). `through` are the lanes to it and away from it, and at a pump also which one, and where somebody stands who fills up. */
  stand(kind: Stand['kind'], a: number, b: number, fa: number, fb: number, long: number, wide: number, taken: boolean, through?: { into: Pts; out: Pts; pump?: { at: readonly [number, number]; beside: readonly [number, number] } }): void {
    const [x, z] = this.at(a, b);
    // A block may have more than one yard.
    const n = this.lot.yards.reduce((k, y) => k + y.stands.length, this.stands.length);
    const s: Stand = { id: this.lot.block.id * STANDS + n, kind, x, z, fx: this.ux * fa - this.uz * fb, fz: this.uz * fa + this.ux * fb, long, wide, taken };
    if (through) {
      s.into = this.row(through.into);
      s.out = this.row(through.out);
    }
    if (through?.pump) {
      const [px, pz] = this.at(...through.pump.at);
      s.need = { key: 'pump', x: px, z: pz };
      s.beside = this.at(...through.pump.beside);
    }
    this.stands.push(s);
  }

  /** What has to be there for the yard to be of any use, if it is. */
  need(it: Item | null): void {
    if (it) this.needs.push({ key: it.arch.key, x: it.x, z: it.z });
  }

  /** A door for people: (a, b) is in front of it, (fa, fb) leads inside, and after `deep` metres nobody can be seen. */
  door(a: number, b: number, fa: number, fb: number, deep: number): void {
    const [x, z] = this.at(a, b);
    this.doors.push({ x, z, dx: this.ux * fa - this.uz * fb, dz: this.uz * fa + this.ux * fb, deep });
  }

  /** Something thin that stands there and that no list knows. */
  post(a: number, b: number): void {
    this.posts.push(...this.at(a, b));
  }

  private row(pts: Pts): Pts {
    const out: Pts = [];
    for (let k = 0; k < pts.length; k += 2) out.push(...this.at(pts[k]!, pts[k + 1]!));
    return out;
  }

  /** Nothing else is built or grows on the plot. Only once everything stands. */
  close(): void {
    const [x, z] = this.at(0, this.deep / 2);
    const ground = { x, z, ux: this.ux, uz: this.uz, hw: this.wide / 2, hd: this.deep / 2 };
    this.lot.boxes.push(ground);
    if (this.stands.length > 0) this.lot.yards.push({ block: this.lot.block.id, stands: this.stands, drives: this.drives, needs: this.needs, doors: this.doors, posts: this.posts, ...ground });
  }
}

/** Where vehicles come in: metres from the middle of the plot, and how wide. */
export type Way = readonly [a: number, wide: number];

/** A plot of this size beside one of the roads of a block, the main roads first, or null if there is none. Each of `ways` has to have its place at the road, which bends by no more than `bend` metres there. `fit` says which roads will do. */
export function plot(l: Lot, wide: number, deep: number, only?: LineKind, ways: readonly Way[] = [], bend = Infinity, fit: (line: Line) => boolean = () => true): Plot | null {
  const sides = l.block.ring.filter((s) => ROADS[s.line.kind] && fit(s.line) && s.line.length >= wide * 0.8 && (!only || s.line.kind === only));
  sides.sort((a, b) => Number(b.line.kind === 'link') - Number(a.line.kind === 'link') || b.line.length - a.line.length);
  for (const { line, ahead } of sides) {
    const berths = ways.length > 0 ? l.berths(line) : [];
    const side = ahead ? 1 : -1;
    const pts = ahead ? line.pts : reversed(line.pts);
    const inset = l.inset(line) + 0.4;
    for (const t of ways.length > 0 ? MANY : FEW) {
      const from = line.length * t;
      if (!ways.every(([a, w]) => room(line, side, ahead ? from + a : line.length - from - a, w, berths, l.drives))) continue;
      const [x, z, dx, dz] = along(pts, from);
      if (bend < Infinity && [-0.75, -0.5, 0.5, 0.75].some((k) => strays(pts, from + wide * k, x, z, dx, dz) > bend)) continue;
      const [px, pz] = [x - dz * inset, z + dx * inset];
      if (!open(l, px, pz, dx, dz, wide, deep) || !l.fits(px - (dz * deep) / 2, pz + (dx * deep) / 2, dx, dz, wide / 2, deep / 2, 0)) continue;
      return new Plot(l, px, pz, dx, dz, wide, deep, inset - line.half, line, ahead, from);
    }
  }
  return null;
}

/** Metres between a road and the straight line through (x, z), `at` metres along it. */
function strays(pts: Pts, at: number, x: number, z: number, dx: number, dz: number): number {
  const [px, pz] = along(pts, at);
  return Math.abs((pz - z) * dx - (px - x) * dz);
}

/** A way in for a yard that is not laid out as a whole: asphalt, `deep` metres long, on which nothing stands. */
export function entrance(l: Lot, wide: number, deep: number): void {
  const p = plot(l, wide + 0.6, deep, undefined, [[0, wide]]);
  if (!p) return;
  p.pad(-wide / 2, wide / 2, 0, deep, SURFACE.asphalt, ASPHALT);
  p.drive(0, wide, [0, 0, 0, deep - 1.5]);
  p.close();
}

/** The ways into a plot, which is as wide as this in the end. */
export type Ways = (wide: number) => readonly Way[];
const ON_FOOT: Ways = () => [];
const FOOT = [0.5, 0.35, 0.65] as const;
/** The same for a place that vehicles come to, which has to look a little longer. */
const WHEELS = [0.5, 0.35, 0.65, 0.42, 0.58, 0.28, 0.72, 0.2, 0.8] as const;

/** Can all of `ways` open onto the road here? */
const opens = (line: Line, ahead: boolean, from: number, ways: readonly Way[], berths: readonly Berth[], drives: readonly Drive[]): boolean =>
  ways.every(([a, w]) => room(line, ahead ? 1 : -1, ahead ? from + a : line.length - from - a, w, berths, drives));

/** The largest plot of the wanted shape along one of the roads of a block, or null if even the smallest does not fit. */
export function largest(l: Lot, wide: number, deep: number, least: number, ways = ON_FOOT): Plot | null {
  let best: Plot | null = null;
  for (const { line, ahead } of l.block.ring) {
    if (!ROADS[line.kind] || line.length < 24) continue;
    const berths = ways === ON_FOOT ? [] : l.berths(line);
    const pts = ahead ? line.pts : reversed(line.pts);
    const inset = l.inset(line) + 0.6;
    for (const t of ways === ON_FOOT ? FOOT : WHEELS) {
      const from = line.length * t;
      const [x, z, dx, dz] = along(pts, from);
      const [px, pz] = [x - dz * inset, z + dx * inset];
      for (let k = 1; k >= least; k -= 0.1) {
        const w = wide * k;
        const d = deep * k;
        if (best && best.wide >= w) break;
        if (!opens(line, ahead, from, ways(w), berths, l.drives) || !open(l, px, pz, dx, dz, w, d)) continue;
        best = new Plot(l, px, pz, dx, dz, w, d, inset - line.half, line, ahead, from);
        break;
      }
    }
  }
  return best;
}

/** Whether a block has room for a plot, for choosing one before anything is built. Where the stops are nobody knows yet. */
export function seat(b: Block, limits: Limits, inset: (l: Line) => number, wide: number, deep: number, least: number, ways = ON_FOOT): boolean {
  return b.ring.some(({ line, ahead }) => {
    if (!ROADS[line.kind] || line.length < 24) return false;
    const pts = ahead ? line.pts : reversed(line.pts);
    return (ways === ON_FOOT ? FOOT : WHEELS).some((t) => {
      const from = line.length * t;
      // The regions around this one may not be there yet, and must not make a difference.
      if (!ways(wide * least).every(([a, w]) => always(line, ahead ? from + a : line.length - from - a, w))) return false;
      const [x, z, dx, dz] = along(pts, from);
      const by = inset(line);
      return open({ block: b, limits }, x - dz * by, z + dx * by, dx, dz, wide * least, deep * least);
    });
  });
}

type Limits = readonly { pts: Pts; keep: number }[];

/** Is the ground there part of the block, and clear of everything around it? */
function open(l: { block: Block; limits: Limits }, x: number, z: number, ux: number, uz: number, w: number, d: number): boolean {
  const n = Math.ceil(w / PROBE);
  const m = Math.ceil(d / PROBE);
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const a = w * (i / n - 0.5);
      const b = (d * j) / m;
      const px = x + ux * a - uz * b;
      const pz = z + uz * a + ux * b;
      if (!inside(l.block.pts, px, pz) || l.limits.some((q) => away(q.pts, px, pz) < q.keep - 0.5)) return false;
    }
  }
  return true;
}
