/** A rectangle beside a road with a frame of its own, for places that are laid out as a whole. */
import type { ArchKey } from '../archetypes';
import { room, type Drive } from './drives';
import type { Item, Lot } from './fill';
import type { Surface } from './ground';
import { ROADS, type Line, type LineKind } from './net';
import { along, away, inside, reversed, type Pts } from './shape';
import { STANDS, type Need, type Stand } from './stands';

/** A convex piece of ground with a colour of its own. */
export interface Pad {
  pts: Pts;
  surface: Surface;
  colour: number;
  /** 0 is the yard itself, 1 lies on it, 2 is paint on top of that. */
  layer: 0 | 1 | 2;
}

/** Parts of the road where the middle of a plot may be, the best first. */
const FEW = [0.5, 0.38, 0.62, 0.26, 0.74] as const;
const MANY = [...FEW, 0.44, 0.56, 0.32, 0.68, 0.2, 0.8] as const;
/** Metres between the places where the ground is looked at. */
const PROBE = 5;

export class Plot {
  private readonly drives: Drive[] = [];
  private readonly stands: Stand[] = [];
  private readonly needs: Need[] = [];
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
    /** The road, whether the plot goes along with it, and metres along the plot's way to its middle. */
    private readonly line: Line,
    private readonly ahead: boolean,
    private readonly from: number,
  ) {}

  /** `a` metres along the road from the middle, `b` metres into the plot. */
  at(a: number, b: number): [number, number] {
    return [this.x + this.ux * a - this.uz * b, this.z + this.uz * a + this.ux * b];
  }

  private yaw(fa: number, fb: number): number {
    return Math.atan2(this.ux * fa - this.uz * fb, this.uz * fa + this.ux * fb);
  }

  /** Puts something down that looks along (fa, fb) in the frame of the plot. Null if there is no room. */
  put(key: ArchKey, a: number, b: number, fa: number, fb: number, tint = 0xffffff, gap = 0.1): Item | null {
    const [x, z] = this.at(a, b);
    if (!this.lot.place(key, x, z, this.ux * fa - this.uz * fb, this.uz * fa + this.ux * fb, tint, 1, 1, 1, gap)) return null;
    return this.lot.out[this.lot.out.length - 1]!;
  }

  /** The same without asking for room: under a roof, or somebody who needs hardly any. */
  under(key: ArchKey, a: number, b: number, fa: number, fb: number, tint = 0xffffff, folk?: Item['folk']): void {
    const [x, z] = this.at(a, b);
    this.lot.put(key, x, z, this.yaw(fa, fb), tint, 1, 1, 1, false);
    if (folk) this.lot.out[this.lot.out.length - 1]!.folk = folk;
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
  }

  pad(a0: number, a1: number, b0: number, b1: number, surface: Surface, colour: number, layer: Pad['layer'] = 0): void {
    this.lot.pads.push({ layer, pts: [...this.at(a0, b0), ...this.at(a1, b0), ...this.at(a1, b1), ...this.at(a0, b1)], surface, colour });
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
    if (this.stands.length > 0) this.lot.yards.push({ block: this.lot.block.id, stands: this.stands, drives: this.drives, needs: this.needs, posts: this.posts, ...ground });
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
      if (open(l, px, pz, dx, dz, wide, deep)) return new Plot(l, px, pz, dx, dz, wide, deep, line, ahead, from);
    }
  }
  return null;
}

/** Metres between a road and the straight line through (x, z), `at` metres along it. */
function strays(pts: Pts, at: number, x: number, z: number, dx: number, dz: number): number {
  const [px, pz] = along(pts, at);
  return Math.abs((pz - z) * dx - (px - x) * dz);
}

function open(l: Lot, x: number, z: number, ux: number, uz: number, w: number, d: number): boolean {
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
  const [cx, cz] = [x - (uz * d) / 2, z + (ux * d) / 2];
  return l.fits(cx, cz, ux, uz, w / 2, d / 2, 0);
}
