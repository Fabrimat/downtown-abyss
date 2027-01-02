/**
 * Where people can walk inside a building: a grid over the floor, with everything that stands on it. What has been
 * eaten gives its place free, so a way that was found once stays good for ever.
 */
import type { Floor, Thing } from './layout';
import { THINGS } from './numbers';
import { boxed, type Corner } from './plan';

/** Metres of a cell, and how much room a body needs on every side. */
export const CELL = 0.5;
const BODY = 0.25;

export interface Place {
  x: number;
  z: number;
}

/** The eight ways on from a cell, straight ones first, and for each the number of the one back. */
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const;
const LONG = STEPS.map(([x, z]) => (x && z ? 7 : 5));
/** Never to be walked on: outside, or in a court. */
const NEVER = 200;
/** In a field: the cell it leads to. */
const HERE = 9;

export class Ground {
  readonly nx: number;
  readonly nz: number;
  /** How many things stand on each cell. */
  readonly block: Uint8Array;
  private readonly x0: number;
  private readonly z0: number;
  // What a search needs, made once. A cell counts as seen when it carries the number of this search.
  private readonly seen: Uint32Array;
  private readonly cost: Uint16Array;
  private readonly from: Int8Array;
  private readonly heap: number[] = [];
  private readonly rank: number[] = [];
  private round = 0;

  constructor(floor: Floor, copy?: Ground) {
    this.nx = Math.ceil(floor.w / CELL);
    this.nz = Math.ceil(floor.d / CELL);
    this.x0 = -floor.w / 2;
    this.z0 = -floor.d / 2;
    const n = this.nx * this.nz;
    this.block = copy ? copy.block.slice() : new Uint8Array(n);
    this.seen = new Uint32Array(n);
    this.cost = new Uint16Array(n);
    this.from = new Int8Array(n);
    if (copy) return;
    this.outside(floor);
    for (const t of floor.things) this.put(t, 1);
    this.vault(floor, 1);
  }

  cell(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / CELL);
    const k = Math.floor((z - this.z0) / CELL);
    return i < 0 || k < 0 || i >= this.nx || k >= this.nz ? -1 : k * this.nx + i;
  }

  middle(c: number): Place {
    return { x: this.x0 + ((c % this.nx) + 0.5) * CELL, z: this.z0 + (Math.floor(c / this.nx) + 0.5) * CELL };
  }

  free(x: number, z: number): boolean {
    const c = this.cell(x, z);
    return c >= 0 && this.block[c] === 0;
  }

  /** A thing comes (1) or goes (-1). */
  put(t: Thing, by: 1 | -1): void {
    const { a, b } = THINGS[t.kind];
    const [w, d] = t.turn ? [b, a] : [a, b];
    this.box(t.x - w - BODY, t.z - d - BODY, t.x + w + BODY, t.z + d + BODY, by);
  }

  /** The glass around the closed office. */
  vault({ vault }: Floor, by: 1 | -1): void {
    if (!vault) return;
    const { x0, z0, x1, z1 } = vault;
    this.box(x0 - 0.5, z0, x0 + 0.5, z1, by);
    this.box(x1 - 0.5, z0, x1 + 0.5, z1, by);
    this.box(x0, z1 - 0.5, x1, z1 + 0.5, by);
  }

  /** Calls for every cell whose middle lies within an outline, row by row. */
  fill(outline: readonly Corner[], on: (c: number) => void): void {
    for (let k = 0; k < this.nz; k++) {
      const z = this.z0 + (k + 0.5) * CELL;
      const cuts: number[] = [];
      outline.forEach(([ax, az], i) => {
        const [bx, bz] = outline[(i + 1) % outline.length]!;
        if (az > z !== bz > z) cuts.push(ax + ((bx - ax) * (z - az)) / (bz - az));
      });
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        for (let x = Math.max(0, Math.ceil((cuts[i]! - this.x0) / CELL - 0.5)); x < this.nx && this.x0 + (x + 0.5) * CELL < cuts[i + 1]!; x++) on(k * this.nx + x);
      }
    }
  }

  /** Every cell whose middle lies in a box. */
  private box(x0: number, z0: number, x1: number, z1: number, by: 1 | -1): void {
    const i0 = Math.max(0, Math.ceil((x0 - this.x0) / CELL - 0.5));
    const i1 = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / CELL - 0.5));
    const k0 = Math.max(0, Math.ceil((z0 - this.z0) / CELL - 0.5));
    const k1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / CELL - 0.5));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) this.block[k * this.nx + i]! += by;
  }

  private outside(floor: Floor): void {
    const sides = floor.shell ?? boxed(floor.w, floor.d);
    const rings = sides.map((ring) => ring.map(({ a }) => a));
    const on = new Uint8Array(this.block.length);
    for (const r of rings) this.fill(r, (c) => (on[c]! ^= 1));
    for (let c = 0; c < on.length; c++) if (!on[c]) this.block[c] = NEVER;
    // And a little away from the walls.
    for (const { a, b } of sides.flat()) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let m = 0; m <= long; m += CELL / 2) {
        const [x, z] = [a[0] + ((b[0] - a[0]) * m) / long, a[1] + ((b[1] - a[1]) * m) / long];
        for (const [p, q] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]] as const) {
          const c = this.cell(x + p, z + q);
          if (c >= 0) this.block[c] = NEVER;
        }
      }
    }
  }

  /** The cell a step further, or -1: nobody squeezes past a corner. */
  private next(c: number, s: number): number {
    const [dx, dz] = STEPS[s]!;
    const i = (c % this.nx) + dx;
    const k = Math.floor(c / this.nx) + dz;
    if (i < 0 || k < 0 || i >= this.nx || k >= this.nz) return -1;
    const to = k * this.nx + i;
    if (this.block[to]) return -1;
    return dx && dz && (this.block[c + dx] || this.block[c + dz * this.nx]) ? -1 : to;
  }

  /** The nearest free cell within `most` metres, and only one that `also` allows. */
  near(x: number, z: number, most: number, also?: (c: number) => boolean): number {
    let best = -1;
    let least = most * most;
    const n = Math.ceil(most / CELL);
    for (let k = -n; k <= n; k++) {
      for (let i = -n; i <= n; i++) {
        const c = this.cell(x + i * CELL, z + k * CELL);
        if (c < 0 || this.block[c] || (also && !also(c))) continue;
        const p = this.middle(c);
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < least) {
          least = d;
          best = c;
        }
      }
    }
    return best;
  }

  /** From everywhere to one cell: 0 where there is no way, else one more than the number of the step towards it. */
  field(to: number): Uint8Array {
    const out = new Uint8Array(this.block.length);
    let edge = [to];
    out[to] = HERE;
    while (edge.length) {
      const then: number[] = [];
      for (const c of edge) {
        for (let s = 0; s < 8; s++) {
          const n = this.next(c, s);
          if (n < 0 || out[n]) continue;
          // The steps come in pairs, there and back.
          out[n] = (s ^ 1) + 1;
          then.push(n);
        }
      }
      edge = then;
    }
    return out;
  }

  /** Follows a field for so many cells, or to its end. */
  follow(field: Uint8Array, from: number, most = Infinity): number[] {
    const out: number[] = [];
    for (let c = from; field[c] && out.length < most; ) {
      out.push(c);
      if (field[c] === HERE) break;
      const [dx, dz] = STEPS[field[c]! - 1]!;
      c += dx + dz * this.nx;
    }
    return out;
  }

  /** The shortest way from cell to cell. Null when there is none, or none within `most` metres. */
  find(from: number, to: number, most = Infinity): number[] | null {
    const { seen, cost, from: back, heap, rank, nx } = this;
    if (from < 0 || to < 0 || this.block[to]) return null;
    const round = ++this.round;
    const [tx, tz] = [to % nx, Math.floor(to / nx)];
    const left = (c: number): number => {
      const dx = Math.abs((c % nx) - tx);
      const dz = Math.abs(Math.floor(c / nx) - tz);
      return 5 * Math.max(dx, dz) + 2 * Math.min(dx, dz);
    };
    const limit = (most / CELL) * 5;
    heap.length = rank.length = 0;
    const push = (c: number, r: number): void => {
      let i = heap.length;
      heap.push(c);
      rank.push(r);
      while (i) {
        const up = (i - 1) >> 1;
        if (rank[up]! <= r) break;
        heap[i] = heap[up]!;
        rank[i] = rank[up]!;
        i = up;
      }
      heap[i] = c;
      rank[i] = r;
    };
    const pop = (): number => {
      const top = heap[0]!;
      const c = heap.pop()!;
      const r = rank.pop()!;
      const n = heap.length;
      if (!n) return top;
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= n) break;
        if (k + 1 < n && rank[k + 1]! < rank[k]!) k++;
        if (rank[k]! >= r) break;
        heap[i] = heap[k]!;
        rank[i] = rank[k]!;
        i = k;
      }
      heap[i] = c;
      rank[i] = r;
      return top;
    };
    seen[from] = round;
    cost[from] = 0;
    back[from] = -1;
    push(from, left(from));
    while (heap.length) {
      const c = pop();
      if (c === to) {
        const out = [c];
        for (let p = c; back[p]! >= 0; ) {
          const [dx, dz] = STEPS[back[p]!]!;
          p -= dx + dz * nx;
          out.push(p);
        }
        return out.reverse();
      }
      for (let s = 0; s < 8; s++) {
        const n = this.next(c, s);
        if (n < 0) continue;
        const g = cost[c]! + LONG[s]!;
        if (seen[n] === round && cost[n]! <= g) continue;
        const r = g + left(n);
        if (r > limit || g > 65000) continue;
        seen[n] = round;
        cost[n] = g;
        back[n] = s;
        push(n, r);
      }
    }
    return null;
  }

  /** Can one walk straight from one place to another? */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
    let last = -1;
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      const c = this.cell(ax + (bx - ax) * t, az + (bz - az) * t);
      if (c === last) continue;
      if (c < 0 || this.block[c]) return false;
      // Past a corner it may touch either of the two beside it.
      const dx = (c % this.nx) - (last % this.nx);
      if (last >= 0 && dx && Math.abs(c - last) > 1 && (this.block[last + dx] || this.block[c - dx])) return false;
      last = c;
    }
    return true;
  }

  /** The corners of a way: everything between them is straight. */
  straight(cells: readonly number[]): Place[] {
    if (!cells.length) return [];
    const last = cells.length - 1;
    const out = [this.middle(cells[0]!)];
    for (let i = 0; i < last; ) {
      const a = out.at(-1)!;
      let far = i + 1;
      // Twice as far each time, for as long as it is in sight.
      for (let by = 2; far < last; by *= 2) {
        const k = Math.min(last, i + by);
        const p = this.middle(cells[k]!);
        if (!this.clear(a.x, a.z, p.x, p.z)) break;
        far = k;
      }
      i = far;
      out.push(this.middle(cells[i]!));
    }
    return out;
  }
}

/** Metres along a way. */
export const long = (way: readonly Place[]): number => way.reduce((n, p, i) => (i ? n + Math.hypot(p.x - way[i - 1]!.x, p.z - way[i - 1]!.z) : 0), 0);
