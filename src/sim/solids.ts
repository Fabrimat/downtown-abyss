/**
 * Everything that stands still and is in the way, by place: walls, trunks, benches, wrecks. The world writes
 * things down when they come and crosses them out when they go. Whoever walks, falls or appears asks one cell of the
 * grid, which knows everything within `NEAR` metres of any place in it, so asking costs next to nothing.
 */
import { cos, sin } from '../core/exact';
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
  magnolia: [0.4, 0.4],
  ficus: [0.7, 0.7],
  evergreen: [0.6, 0.6],
  clipfig: [0.4, 0.4],
  datepalm: [0.5, 0.5],
  balltree: [0.2, 0.2],
  planetree: [0.12, 0.45],
  darktree: [0.16, 0.45],
  // All of the curtain of roots.
  banyan: [6.4, 6.4],
  greatfig: [1.7, 1.7],
  columnpine: [0.6, 0.6],
  camerapole: [0.15, 0.15],
  triplelamp: [0.2, 0.2],
  stonepine: [0.6, 0.6],
  podocarp: [0.7, 0.7],
  jacaranda: [0.3, 0.3],
  globelamp: [0.2, 0.2],
  appletree: [1.05, 1.05],
  lamp: [0.17, 0.17],
  wirepole: [0.2, 0.2],
  signal: [0.22, 0.22],
  tramlight: [0.2, 0.2],
  walklight: [0.15, 0.15],
  gate: [0.25, 0.25],
  railsignal: [0.25, 0.25],
  table: [0.88, 0.5],
  parasol: [1.1, 1.1],
  bike: [0.85, 0.25],
  house: [4.25, 4.45],
  // The three legs. The rim is above everybody's head.
  ufo: [2.4, 2.4],
};
const LOW = [0.6, 0.45] as const;
/** What restaurants have in front of their wall, flower boxes and counters, in metres beyond the box in the catalogue. */
export const FRONT: Readonly<Partial<Record<ArchKey, number>>> = {
  pizzeria: 0.52,
  bakery: 0.48,
  cafe: 0.44,
  gelateria: 0.35,
  kebabhouse: 0.27,
  sushibar: 0.24,
  noodlebar: 0.44,
  taqueria: 0.42,
  brewery: 0.08,
  cabin: 0.2,
};
/** People walk through these, below them, over them or up onto them. */
const OPEN: ReadonlySet<ArchKey> = new Set<ArchKey>(['garland', 'tramwire', 'stadiumgate', 'finisharch', 'hallcorner', 'zoogate', 'fuelroof', 'bloom', 'flowers', 'wheat', 'corn', 'cabbage', 'sunflower', 'vine', 'pumpkin', 'bush', 'leafpile', 'busstop', 'platform', 'portal', 'jetty', 'pontoon', 'breakwater', 'mole', 'linkspan', 'mallgate', 'woolroof', 'tramshelter', 'straittramshelter', 'tramdeck', 'straittramdeck', 'busdeck', 'busramp', 'lanekerb', 'medianbed', 'solarshelter', 'centraleroof', 'marittimagate']);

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
  const ax = 1 - 2 * (qy * qy + qz * qz);
  const az = 2 * (qx * qz - qw * qy);
  const bx = 2 * (qx * qy - qw * qz);
  const bz = 2 * (qy * qz + qw * qx);
  const cx = 2 * (qx * qz + qw * qy);
  const cz = 1 - 2 * (qx * qx + qy * qy);
  const sw = o.arch.w * o.sx;
  const sh = o.arch.h * o.sy;
  const sd = o.arch.d * o.sz;
  // Along the longest of them.
  const la = Math.hypot(ax, az) * sw;
  const lb = Math.hypot(bx, bz) * sh;
  const lc = Math.hypot(cx, cz) * sd;
  const top = lb >= la && lb >= lc;
  const x = top ? bx : la >= lc ? ax : cx;
  const z = top ? bz : la >= lc ? az : cz;
  const l = Math.hypot(x, z) || 1;
  const fx = x / l;
  const fz = z / l;
  w.fx = fx;
  w.fz = fz;
  w.hd = (Math.abs(ax * fx + az * fz) * sw + Math.abs(bx * fx + bz * fz) * sh + Math.abs(cx * fx + cz * fz) * sd) / 2;
  w.hw = (Math.abs(ax * fz - az * fx) * sw + Math.abs(bx * fz - bz * fx) * sh + Math.abs(cx * fz - cz * fx) * sd) / 2;
  // Its place is the middle of its foot.
  w.x = o.x + (bx * sh) / 2;
  w.z = o.z + (bz * sh) / 2;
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
  const more = ((FRONT[o.arch.key] ?? 0) * o.sz) / 2;
  if (more > 0) {
    w.hd += more;
    w.x += w.fx * more;
    w.z += w.fz * more;
  }
  return w;
}

const NONE: readonly Wall[] = [];

/** The way out of a wall: the direction, and how many metres. */
export interface Exit {
  x: number;
  z: number;
  d: number;
}

export class Solids {
  private readonly cells = new Map<number, Wall[]>();
  private readonly walls = new Map<Obj, Wall>();

  /** Something has come to stand or lie here, or has moved a little. */
  add(o: Obj): void {
    const { arch } = o;
    // Birds on their posts, and cargo in the air. What lies on its side has its foot in the air as well.
    if (OPEN.has(arch.key) || AFLOAT.has(arch.key) || trifle(arch) || (o.y > 1 && standing(o))) return this.remove(o);
    const old = this.walls.get(o);
    const w = measure(o, old ?? new Wall(o));
    const rx = Math.abs(w.fx) * w.hd + Math.abs(w.fz) * w.hw + NEAR;
    const rz = Math.abs(w.fz) * w.hd + Math.abs(w.fx) * w.hw + NEAR;
    const i0 = Math.floor((w.x - rx) / CELL);
    const i1 = Math.floor((w.x + rx) / CELL);
    const j0 = Math.floor((w.z - rz) / CELL);
    const j1 = Math.floor((w.z + rz) / CELL);
    if (old) {
      if (i0 === w.i0 && i1 === w.i1 && j0 === w.j0 && j1 === w.j1) return;
      this.strike(w);
    } else this.walls.set(o, w);
    w.i0 = i0;
    w.i1 = i1;
    w.j0 = j0;
    w.j1 = j1;
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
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
    this.strike(w);
  }

  /** Crosses it out in every cell. */
  private strike(w: Wall): void {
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

  /** The same for whoever plans a way: what an event has brought does not count, or its days would change who goes where. */
  bars(x: number, z: number, r: number): boolean {
    for (const w of this.at(x, z)) if (!w.o.keepsake && sunk(w, x, z, r) > 0) return true;
    return false;
  }

  /** The closest place to (x, z) where a circle has room, no further than `most` metres. `may` can turn places down. */
  free(x: number, z: number, r: number, most: number, may: (x: number, z: number) => boolean = () => true): [number, number] | null {
    if (!this.hit(x, z, r) && may(x, z)) return [x, z];
    for (let d = 0.35; d <= most; d += 0.35) {
      const n = Math.min(24, Math.ceil(d * 9));
      for (let k = 0; k < n; k++) {
        const a = ((k + d) / n) * 6.2832;
        const [px, pz] = [x + cos(a) * d, z + sin(a) * d];
        if (!this.hit(px, pz, r) && may(px, pz)) return [px, pz];
      }
    }
    return null;
  }

  private readonly own = new Wall(null as unknown as Obj);
  private readonly worst: Exit = { x: 0, z: 0, d: 0 };
  private readonly exit: Exit = { x: 0, z: 0, d: 0 };

  /**
   * The deepest wall that something is in, and the way out of it. Only what is not much lighter counts. Null when
   * it is free. The answer is only good until the next question.
   */
  sunk(o: Obj): Readonly<Exit> | null {
    const box = measure(o, this.own);
    const { worst } = this;
    worst.d = 0;
    for (let k = 0; k < (box.hw + box.hd > NEAR ? 5 : 1); k++) {
      const f = k === 0 ? 0 : k & 1 ? box.hd : -box.hd;
      const s = k === 0 ? 0 : k & 2 ? box.hw : -box.hw;
      for (const w of this.at(box.x + box.fx * f + box.fz * s, box.z + box.fz * f - box.fx * s)) {
        if (w.o === o || w.o.need < o.need * 0.6) continue;
        const out = this.out(box, w);
        if (out.d <= 0.03 || out.d <= worst.d) continue;
        worst.x = out.x;
        worst.z = out.z;
        worst.d = out.d;
      }
    }
    return worst.d > 0 ? worst : null;
  }

  /** The way out for something that is inside a wall. Zero metres when it is not. Good until the next question. */
  out(box: Box, w: Box): Readonly<Exit> {
    const { exit } = this;
    exit.x = exit.z = exit.d = 0;
    if (depth(box, w) <= 0) return exit;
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
      exit.x = w.fx * by;
      exit.z = w.fz * by;
      exit.d = front;
    } else {
      const by = s < 0 ? -1 : 1;
      exit.x = w.fz * by;
      exit.z = -w.fx * by;
      exit.d = side;
    }
    return exit;
  }
}
