/** A rectangle beside a road with a frame of its own, for places that are laid out as a whole. */
import type { ArchKey } from '../archetypes';
import type { Item, Lot } from './fill';
import type { Surface } from './ground';
import { ROADS, type LineKind } from './net';
import { along, away, inside, reversed, type Pts } from './shape';

/** A convex piece of ground with a colour of its own. */
export interface Pad {
  pts: Pts;
  surface: Surface;
  colour: number;
  /** 0 is the yard itself, 1 lies on it, 2 is paint on top of that. */
  layer: 0 | 1 | 2;
}

/** Metres between the places where the ground is looked at. */
const PROBE = 5;

export class Plot {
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

  pad(a0: number, a1: number, b0: number, b1: number, surface: Surface, colour: number, layer: Pad['layer'] = 0): void {
    this.lot.pads.push({ layer, pts: [...this.at(a0, b0), ...this.at(a1, b0), ...this.at(a1, b1), ...this.at(a0, b1)], surface, colour });
  }

  /** Nothing else is built or grows on the plot. Only once everything stands. */
  close(): void {
    const [x, z] = this.at(0, this.deep / 2);
    this.lot.boxes.push({ x, z, ux: this.ux, uz: this.uz, hw: this.wide / 2, hd: this.deep / 2 });
  }
}

/** A plot of this size beside one of the roads of a block, the main roads first, or null if there is none. */
export function plot(l: Lot, wide: number, deep: number, only?: LineKind): Plot | null {
  const sides = l.block.ring.filter((s) => ROADS[s.line.kind] && s.line.length >= wide * 0.8 && (!only || s.line.kind === only));
  sides.sort((a, b) => Number(b.line.kind === 'link') - Number(a.line.kind === 'link') || b.line.length - a.line.length);
  for (const { line, ahead } of sides) {
    const pts = ahead ? line.pts : reversed(line.pts);
    const inset = l.inset(line) + 0.4;
    for (const t of [0.5, 0.38, 0.62, 0.26, 0.74]) {
      const [x, z, dx, dz] = along(pts, line.length * t);
      const [px, pz] = [x - dz * inset, z + dx * inset];
      if (open(l, px, pz, dx, dz, wide, deep)) return new Plot(l, px, pz, dx, dz, wide, deep);
    }
  }
  return null;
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
