/**
 * Everything that stands still and is in the way, by place: walls, trunks, benches, wrecks. The world writes
 * things down when they come and crosses them out when they go. Whoever walks, falls or appears asks one cell of the
 * grid, which knows everything within `NEAR` metres of any place in it, so asking costs next to nothing.
 */
import { AFLOAT, type ArchKey, type Archetype } from './archetypes';
import { depth, sunk, type Box } from './boxes';
import type { Obj } from './world';

/** Metres along the side of a cell. */
const CELL = 4;
/** A cell knows everything this close to it. Nobody may look further ahead than that. */
export const NEAR = 1.5;
/** The number of a cell. They repeat after 131 km, and nobody is ever that far from anything that is there. */
const cellOf = (i: number, j: number): number => ((i & 0x7fff) << 15) | (j & 0x7fff);

/** What is in the way at the height of people is often less than the box in the catalogue: half width and half length. */
const FEET: Readonly<Partial<Record<ArchKey, readonly [number, number]>>> = {
  tree: [0.2, 0.2],
  poplar: [0.68, 0.72],
  pine: [1.1, 1.1],
  bigtree: [0.5, 0.45],
  appletree: [1.05, 1.05],
  lamp: [0.17, 0.17],
  signal: [0.22, 0.22],
  gate: [0.25, 0.25],
  railsignal: [0.25, 0.25],
  table: [0.88, 0.5],
  parasol: [1.1, 1.1],
  bike: [0.85, 0.25],
  house: [4.25, 4.45],
};
const LOW = [0.6, 0.45] as const;
/** People walk through these, below them, over them or up onto them. */
const OPEN: ReadonlySet<ArchKey> = new Set<ArchKey>(['garland', 'fuelroof','bloom', 'flowers', 'wheat', 'corn', 'cabbage', 'sunflower', 'vine', 'pumpkin', 'bush', 'leafpile', 'busstop', 'platform', 'portal', 'jetty', 'pontoon', 'mole', 'linkspan']);

/** So low and small that people step over it and cars drive over it. */
export const trifle = (a: Archetype): boolean => a.h < 0.45 && a.w * a.d < 0.4;

/** The ground under something that stands in the way. */
export class Wall implements Box {
  x = 0;
  z = 0;
  fx = 0;
  fz = 1;
  hw = 0;
  hd = 0;
  /** Cells it is written down in. */
  i0 = 0;
  i1 = 0;
  j0 = 0;
  j1 = 0;

  constructor(readonly o: Obj) {}
}

/** Measures what lies on its side: the box around all of it, seen from above. */
function lay(o: Obj, w: Wall): void {
  const { qx, qy, qz, qw } = o;
  // Where its left, its top and its front point to.
  const a = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qz - qw * qy)] as const;
  const b = [2 * (qx * qy - qw * qz), 2 * (qy * qz + qw * qx)] as const;
  const c = [2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy)] as const;
  const [sw, sh, sd] = [o.arch.w * o.sx, o.arch.h * o.sy, o.arch.d * o.sz];
  // Along the longest of them.
  const [la, lb, lc] = [Math.hypot(a[0], a[1]) * sw, Math.hypot(b[0], b[1]) * sh, Math.hypot(c[0], c[1]) * sd];
  const long = lb >= la && lb >= lc ? b : la >= lc ? a : c;
  const l = Math.hypot(long[0], long[1]) || 1;
  w.fx = long[0] / l;
  w.fz = long[1] / l;
  const on = (v: readonly [number, number], s: number): number => Math.abs(v[0] * w.fx + v[1] * w.fz) * s;
  const by = (v: readonly [number, number], s: number): number => Math.abs(v[0] * w.fz - v[1] * w.fx) * s;
  w.hd = (on(a, sw) + on(b, sh) + on(c, sd)) / 2;
  w.hw = (by(a, sw) + by(b, sh) + by(c, sd)) / 2;
  // Its place is the middle of its foot.
  w.x = o.x + (b[0] * sh) / 2;
  w.z = o.z + (b[1] * sh) / 2;
}

const standing = (o: Obj): boolean => 1 - 2 * (o.qx * o.qx + o.qz * o.qz) > 0.8;

/** The ground that something covers, however it stands or lies. */
export function measure(o: Obj, w: Wall): Wall {
  if (!standing(o)) {
    lay(o, w);
    return w;
  }
  const fx = 2 * (o.qx * o.qz + o.qw * o.qy);
  const fz = 1 - 2 * (o.qx * o.qx + o.qy * o.qy);
  const l = Math.hypot(fx, fz) || 1;
  // The crown of a low tree hangs in the faces of people.
  const feet = o.arch.key === 'tree' && o.sy < 1.04 ? LOW : FEET[o.arch.key];
  w.x = o.x;
  w.z = o.z;
  w.fx = fx / l;
  w.fz = fz / l;
  w.hw = (feet ? feet[0] : o.arch.w / 2) * o.sx;
  w.hd = (feet ? feet[1] : o.arch.d / 2) * o.sz;
  return w;
}

const NONE: readonly Wall[] = [];

export class Solids {
  private readonly cells = new Map<number, Wall[]>();
  private readonly walls = new Map<Obj, Wall>();

  /** Something has come to stand or lie here. */
  add(o: Obj): void {
    if (this.walls.has(o)) this.remove(o);
    const { arch } = o;
    if (OPEN.has(arch.key) || AFLOAT.has(arch.key) || trifle(arch)) return;
    // Birds on their posts, and cargo in the air. What lies on its side has its foot in the air as well.
    if (o.y > 1 && standing(o)) return;
    const w = measure(o, new Wall(o));
    const rx = Math.abs(w.fx) * w.hd + Math.abs(w.fz) * w.hw + NEAR;
    const rz = Math.abs(w.fz) * w.hd + Math.abs(w.fx) * w.hw + NEAR;
    w.i0 = Math.floor((w.x - rx) / CELL);
    w.i1 = Math.floor((w.x + rx) / CELL);
    w.j0 = Math.floor((w.z - rz) / CELL);
    w.j1 = Math.floor((w.z + rz) / CELL);
    this.walls.set(o, w);
    for (let i = w.i0; i <= w.i1; i++) {
      for (let j = w.j0; j <= w.j1; j++) {
        const key = cellOf(i, j);
        const cell = this.cells.get(key);
        if (cell) cell.push(w);
        else this.cells.set(key, [w]);
      }
    }
  }

  /** It is gone, or on its way somewhere else. */
  remove(o: Obj): void {
    const w = this.walls.get(o);
    if (!w) return;
    this.walls.delete(o);
    for (let i = w.i0; i <= w.i1; i++) {
      for (let j = w.j0; j <= w.j1; j++) {
        const key = cellOf(i, j);
        const cell = this.cells.get(key)!;
        if (cell.length === 1) this.cells.delete(key);
        else {
          cell[cell.indexOf(w)] = cell[cell.length - 1]!;
          cell.pop();
        }
      }
    }
  }

  /** The ground under something that stands here. Null for what is in nobody's way. */
  of(o: Obj): Wall | null {
    return this.walls.get(o) ?? null;
  }

  /** Everything within `NEAR` metres of a place, and some more. */
  at(x: number, z: number): readonly Wall[] {
    return this.cells.get(cellOf(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE;
  }

  /** What stands within `r` metres of a place, or null. */
  hit(x: number, z: number, r: number): Wall | null {
    for (const w of this.at(x, z)) if (sunk(w, x, z, r) > 0) return w;
    return null;
  }

  /** The closest place to (x, z) where a circle has room, no further than `most` metres. `may` can turn places down. */
  free(x: number, z: number, r: number, most: number, may: (x: number, z: number) => boolean = () => true): [number, number] | null {
    if (!this.hit(x, z, r) && may(x, z)) return [x, z];
    for (let d = 0.35; d <= most; d += 0.35) {
      const n = Math.min(24, Math.ceil(d * 9));
      for (let k = 0; k < n; k++) {
        const a = ((k + d) / n) * 6.2832;
        const [px, pz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
        if (!this.hit(px, pz, r) && may(px, pz)) return [px, pz];
      }
    }
    return null;
  }

  private readonly own = new Wall(null as unknown as Obj);

  /** The deepest wall that something is in, and the way out of it. Only what is not much lighter counts. Null when it is free. */
  sunk(o: Obj): { x: number; z: number; d: number } | null {
    const box = measure(o, this.own);
    const big = box.hw + box.hd > NEAR;
    let worst: { x: number; z: number; d: number } | null = null;
    for (let k = 0; k < (big ? 5 : 1); k++) {
      const [f, s] = k === 0 ? [0, 0] : [k & 1 ? box.hd : -box.hd, k & 2 ? box.hw : -box.hw];
      for (const w of this.at(box.x + box.fx * f + box.fz * s, box.z + box.fz * f - box.fx * s)) {
        if (w.o === o || w.o.need < o.need * 0.6) continue;
        const out = this.out(box, w);
        if (out.d > 0.03 && (!worst || out.d > worst.d)) worst = out;
      }
    }
    return worst;
  }

  /** The way out for something that is inside a wall: the direction, and how far. Zero when it is not. */
  out(box: Box, w: Wall): { x: number; z: number; d: number } {
    const d = depth(box, w);
    if (d <= 0) return { x: 0, z: 0, d: 0 };
    // Of the four sides of the wall the closest one.
    const dx = box.x - w.x;
    const dz = box.z - w.z;
    const f = dx * w.fx + dz * w.fz;
    const s = dx * w.fz - dz * w.fx;
    const c = Math.abs(box.fx * w.fx + box.fz * w.fz);
    const n = Math.abs(box.fx * w.fz - box.fz * w.fx);
    const front = w.hd + box.hd * c + box.hw * n - Math.abs(f);
    const side = w.hw + box.hd * n + box.hw * c - Math.abs(s);
    if (front < side) {
      const by = f < 0 ? -1 : 1;
      return { x: w.fx * by, z: w.fz * by, d: front };
    }
    const by = s < 0 ? -1 : 1;
    return { x: w.fz * by, z: -w.fx * by, d: side };
  }
}
