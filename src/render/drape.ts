/**
 * Lays the flat drawing of a chunk over the land. Every piece is cut along the
 * triangles of the land, so each piece lies exactly in one of them: layers stay a fixed
 * distance apart, and all of them lie where `Terrain.ground` says.
 *
 * There is one set of work buffers. The caller copies the result out before the next chunk.
 */
import { Color } from 'three';
import { clamp } from '../core/math';
import type { Tile } from '../sim/plan/chunk';
import { SLUSH_LAYER, SNOWED, THAW } from '../sim/plan/ground';
import { CH, NODE, NODES, inYard, onStrip, type Strip, type Terrain } from '../sim/terrain';

/** Right above the block, below all that is laid out on it. */
const THAW_LAYER = 1;
/** The kind of slush comes after those of `SURFACE`. */
export const SLUSH = 10;
/** Steps of the coordinates along and across a piece with a frame, for each metre. */
export const GRAIN = 100;
/**
 * Metres between two layers. This is only what is seen from very near: further away it is far
 * less than the depth buffer can tell apart, and the order comes from `LAYERED` in materials.ts.
 */
export const LAYER = 0.0035;
/** The layer travels in the fourth part of the colour, in steps of this. */
export const TIER = 1 / 32;
/** Numbers of a frame. */
const FRAME = 9;
/** What an index of 16 bits can address. */
const MOST = 65536;
const ROW = NODES + 1;

/** The wall around a yard below the streets. */
const YARD_WALL = 0xb9ab92;

const colour = new Color();

class Drape {
  readonly pos = new Float32Array(MOST * 3);
  /** Three parts and one to spare, which keeps the vertices aligned. */
  readonly nor = new Int16Array(MOST * 4);
  readonly col = new Uint16Array(MOST * 4);
  readonly kind = new Float32Array(MOST);
  /** Metres along a piece and across it, half of its width, and its look, see `frames` of a Painter. */
  readonly look = new Int16Array(MOST * 4);
  readonly index = new Uint16Array(MOST * 3);
  verts = 0;
  count = 0;
  private readonly y = new Float32Array(ROW * ROW);
  private readonly gx = new Float32Array(ROW * ROW);
  private readonly gz = new Float32Array(ROW * ROW);
  private level = true;
  private kindNow = 0;
  private lift = 0;
  private tier = 0;
  /** The piece stays on level 0 where the land goes down into the water. */
  private dry = false;
  /** Yards and strips in this chunk, their corners counted from its corner. A yard is one that is level and has walls all around. */
  private yards: Strip[] = [];
  /** The piece lies on the floor of this one. */
  private floor: Strip | null = null;
  private red = 0;
  private green = 0;
  private blue = 0;
  /** Thickness of the slush at (x, z): ta * x + tb * z + tc. It goes into the red of its colour, which is white all over. */
  private ta = 0;
  private tb = 0;
  private tc = 1;
  /** Where the frame of the piece starts in this list, or -1 when it has none. */
  private frames: readonly number[] = [];
  private frame = -1;
  // Corners of the polygon that is being cut, x and z in turn, and room for the pieces.
  private work = new Float64Array(96);
  private spare = new Float64Array(96);
  private readonly half = new Float64Array(96);
  private readonly whole = new Float64Array(96);

  build(data: Tile, land: Terrain, cx: number, cz: number): void {
    this.verts = this.count = 0;
    this.level = land.level(cx, cz);
    if (this.level) this.y[0] = land.low(cx, cz);
    else {
      for (let j = 0; j < ROW; j++) {
        for (let i = 0; i < ROW; i++) {
          const a = cx * NODES + i;
          const b = cz * NODES + j;
          this.y[j * ROW + i] = land.node(a, b);
          this.gx[j * ROW + i] = (land.node(a + 1, b) - land.node(a - 1, b)) / (2 * NODE);
          this.gz[j * ROW + i] = (land.node(a, b + 1) - land.node(a, b - 1)) / (2 * NODE);
        }
      }
    }
    const own = (pts: readonly number[]): number[] => pts.map((v, k) => v - (k % 2 ? cz : cx) * CH);
    this.yards = [
      ...land.yards.filter((y) => land.touches(y, cx, cz)).map(({ floor, pts }) => ({ floor, gx: 0, gz: 0, walls: -1, pts: own(pts) })),
      ...land.stripsAt(cx, cz).map((s) => ({ ...s, pts: own(s.pts) })),
    ];
    this.floor = null;
    const { polys, walls, drifts } = data;
    this.frames = data.frames;
    let next = 0;
    for (let q = 0; q < polys.length; ) {
      const n = polys[q]!;
      this.paint(polys[q + 1]!, polys[q + 2]!, polys[q + 3]!);
      this.dry = polys[q + 4] === 1;
      this.frame = this.frames[next] === q ? next : -1;
      if (this.frame >= 0) next += FRAME;
      this.piece(polys, q + 5, n);
      q += 5 + n * 2;
    }
    this.frame = -1;
    for (let q = 0; q < drifts.length; ) {
      const thaw = drifts[q]! > THAW;
      const more = thaw ? THAW : drifts[q]! > SNOWED ? SNOWED : 0;
      const n = drifts[q]! - more;
      this.paint(thaw ? THAW_LAYER : SLUSH_LAYER, SLUSH + more, 0xffffff);
      // Grass goes down into the water like the block that it lies on.
      this.dry = !thaw;
      this.ta = drifts[q + 1]!;
      this.tb = drifts[q + 2]!;
      this.tc = drifts[q + 3]!;
      this.piece(drifts, q + 4, n);
      q += 4 + n * 2;
    }
    this.dry = true;
    this.ta = this.tb = 0;
    this.tc = 1;
    for (let q = 0; q < walls.length; q += 6) this.wall(walls[q]!, walls[q + 1]!, walls[q + 2]!, walls[q + 3]!, walls[q + 4]!, walls[q + 5]!);
    for (const y of this.yards) this.enclose(y);
  }

  /** The walls of a yard, from the street down to its floor, or of a terrace, from its floor down to the street, as far as they lie in this chunk. */
  private enclose(yard: Strip): void {
    const { pts, walls } = yard;
    for (let k = 0; k < pts.length; k += 2) {
      if (!(walls & (1 << (k / 2)))) continue;
      const [ax, az, bx, bz] = [pts[k]!, pts[k + 1]!, pts[(k + 2) % pts.length]!, pts[(k + 3) % pts.length]!];
      const [dx, dz] = [bx - ax, bz - az];
      // Wherever it meets an edge of a triangle of the land.
      const cuts = [0, 1];
      for (const [p, d] of [[ax, dx], [az, dz], [ax - az, dx - dz]] as const) {
        if (Math.abs(d) < 1e-6) continue;
        for (let n = Math.ceil(Math.min(p, p + d) / NODE); n * NODE < Math.max(p, p + d); n++) cuts.push((n * NODE - p) / d);
      }
      cuts.sort((a, b) => a - b);
      for (let q = 1; q < cuts.length; q++) {
        const [t, u] = [cuts[q - 1]!, cuts[q]!];
        const [mx, mz] = [ax + (dx * (t + u)) / 2, az + (dz * (t + u)) / 2];
        if (u - t < 1e-6 || mx < 0 || mz < 0 || mx >= CH || mz >= CH) continue;
        const [px, pz, qx, qz] = [ax + dx * t, az + dz * t, ax + dx * u, az + dz * u];
        // What lies beyond it: another strip, or the land. Two strips share one wall, which the first of them draws.
        const far = Math.hypot(dx, dz) * 100;
        const [ox, oz] = [mx + dz / far, mz - dx / far];
        const beyond = this.yards.findIndex((y) => y !== yard && inYard(y, ox, oz));
        if (beyond >= 0 && beyond < this.yards.indexOf(yard)) continue;
        const next = this.yards[beyond];
        const [f, g] = [onStrip(yard, px, pz), onStrip(yard, qx, qz)];
        const [p, r] = next ? [onStrip(next, px, pz), onStrip(next, qx, qz)] : [this.height(px, pz), this.height(qx, qz)];
        // Its face looks into the yard, or away from the terrace. The ground hides what reaches too deep.
        const sides = (f - p) * (g - r) < 0 ? [1, -1] : [f + g > p + r ? 1 : -1];
        for (const side of sides) {
          // Beside a strip it may change from one to the other, and there both end in a point.
          if (side > 0) this.wall(qx, qz, px, pz, Math.min(p, r, f, g), YARD_WALL, Math.max(g, sides.length > 1 ? r : g), Math.max(f, sides.length > 1 ? p : f));
          else this.wall(px, pz, qx, qz, Math.min(p, r, f, g), YARD_WALL, Math.max(p, sides.length > 1 ? f : p), Math.max(r, sides.length > 1 ? g : r));
        }
      }
    }
  }

  /** Height of the streets at a place in this chunk. */
  private height(x: number, z: number): number {
    if (this.level) return this.y[0]!;
    const i = clamp(Math.floor(x / NODE), 0, NODES - 1);
    const j = clamp(Math.floor(z / NODE), 0, NODES - 1);
    const [u, v, at] = [x / NODE - i, z / NODE - j, j * ROW + i];
    const [a, d] = [this.y[at]!, this.y[at + ROW + 1]!];
    if (u > v) return a + (this.y[at + 1]! - a) * u + (d - this.y[at + 1]!) * v;
    return a + (d - this.y[at + ROW]!) * u + (this.y[at + ROW]! - a) * v;
  }

  /** Lays down the polygon whose n corners start at `from`. */
  private piece(p: readonly number[], from: number, n: number): void {
    const { work } = this;
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let k = 0; k < n * 2; k += 2) {
      const x = p[from + k]!;
      const z = p[from + k + 1]!;
      work[k] = x;
      work[k + 1] = z;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    if (this.yards.length > 0) n = this.sink(n);
    if (n > 2) this.lay(n, x0, z0, x1, z1);
  }

  /** Lays what is in a yard on its floor, and what is beside it around it. Returns how many corners are left in `work`. */
  private sink(n: number, first = 0): number {
    for (let at = first; at < this.yards.length; at++) {
      const yard = this.yards[at]!;
      const { pts } = yard;
      const all = this.work.slice(0, n * 2);
      const beside: Float64Array[] = [];
      for (let k = 0; k < pts.length && n > 2; k += 2) {
        const [ax, az, bx, bz] = [pts[k]!, pts[k + 1]!, pts[(k + 2) % pts.length]!, pts[(k + 3) % pts.length]!];
        const d = Math.hypot(bx - ax, bz - az);
        const [a, b] = [-(bz - az) / d, (bx - ax) / d];
        const c = -a * ax - b * az;
        const rest = this.work.slice(0, n * 2);
        const out = this.cut(n, -a, -b, -c);
        if (out > 2) beside.push(this.work.slice(0, out * 2));
        this.work.set(rest);
        n = this.cut(n, a, b, c);
      }
      if (n < 3) {
        // Nothing of it is in there.
        this.work.set(all);
        n = all.length / 2;
        continue;
      }
      this.floor = yard;
      this.emit(this.work, n, 0, 0, false);
      this.floor = null;
      for (const q of beside) {
        this.work.set(q);
        // The rest may reach into the next one.
        const m = this.sink(q.length / 2, at + 1);
        if (m < 3) continue;
        let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
        for (let k = 0; k < q.length; k += 2) {
          x0 = Math.min(x0, q[k]!);
          x1 = Math.max(x1, q[k]!);
          z0 = Math.min(z0, q[k + 1]!);
          z1 = Math.max(z1, q[k + 1]!);
        }
        this.lay(m, x0, z0, x1, z1);
      }
      return 0;
    }
    return n;
  }

  /** An upright rectangle down to `bottom`, from the level of the quays or from these heights at its two ends. */
  private wall(x0: number, z0: number, x1: number, z1: number, bottom: number, hex: number, top0 = 0, top1 = 0): void {
    if (this.verts + 4 > MOST) throw new Error('chunk has too much ground');
    this.paint(2, 0, hex);
    const d = Math.hypot(x1 - x0, z1 - z0) || 1;
    const nx = (-(z1 - z0) / d) * 32767;
    const nz = ((x1 - x0) / d) * 32767;
    const base = this.verts;
    for (let k = 0; k < 4; k++) {
      const v = this.verts++;
      const far = k === 1 || k === 2;
      this.pos[v * 3] = far ? x1 : x0;
      this.pos[v * 3 + 1] = k < 2 ? this.lift + (far ? top1 : top0) : bottom;
      this.pos[v * 3 + 2] = far ? z1 : z0;
      this.col[v * 4] = this.red;
      this.col[v * 4 + 1] = this.green;
      this.col[v * 4 + 2] = this.blue;
      this.col[v * 4 + 3] = this.tier;
      this.kind[v] = 0;
      this.mark(v, 0, 0);
      this.nor[v * 4] = nx;
      this.nor[v * 4 + 1] = 0;
      this.nor[v * 4 + 2] = nz;
    }
    for (const k of [0, 3, 1, 1, 3, 2]) this.index[this.count++] = base + k;
  }

  private paint(layer: number, kind: number, hex: number): void {
    this.kindNow = kind;
    this.lift = layer * LAYER;
    this.tier = Math.round(layer * TIER * 65535);
    colour.setHex(hex);
    this.red = colour.r * 65535;
    this.green = colour.g * 65535;
    this.blue = colour.b * 65535;
  }

  /** Lays down the polygon in `work`, which lies inside this rectangle. */
  private lay(n: number, x0: number, z0: number, x1: number, z1: number): void {
    if (this.level) return this.emit(this.work, n, 0, 0, false);
    const i0 = Math.max(0, Math.floor(x0 / NODE + 1e-6));
    const j0 = Math.max(0, Math.floor(z0 / NODE + 1e-6));
    const i1 = Math.min(NODES - 1, Math.ceil(x1 / NODE - 1e-6) - 1);
    const j1 = Math.min(NODES - 1, Math.ceil(z1 / NODE - 1e-6) - 1);
    const whole = this.work.slice(0, n * 2);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        this.work.set(whole);
        let m = n;
        const west = i * NODE;
        const north = j * NODE;
        if (x0 < west) m = this.cut(m, 1, 0, -west);
        if (x1 > west + NODE) m = this.cut(m, -1, 0, west + NODE);
        if (z0 < north) m = this.cut(m, 0, 1, -north);
        if (z1 > north + NODE) m = this.cut(m, 0, -1, north + NODE);
        if (m < 3) continue;
        // Both sides of the diagonal from the north west to the south east.
        this.half.set(this.work);
        const east = this.cut(m, 1, -1, north - west);
        if (east > 2) this.fold(east, i, j, true);
        this.work.set(this.half);
        const south = this.cut(m, -1, 1, west - north);
        if (south > 2) this.fold(south, i, j, false);
      }
    }
    this.work.set(whole);
  }

  /**
   * Adds the polygon in `work`. What stays dry has a crease where the land goes down below level 0. A single
   * flat piece across it would lie askew, lower than layers that it should cover.
   */
  private fold(n: number, i: number, j: number, east: boolean): void {
    const at = j * ROW + i;
    const a = this.y[at]!;
    const d = this.y[at + ROW + 1]!;
    const beside = this.y[east ? at + 1 : at + ROW]!;
    if (!this.dry || Math.min(a, beside, d) >= 0 || Math.max(a, beside, d) <= 0) return this.emit(this.work, n, i, j, east);
    const sx = (east ? beside - a : d - beside) / NODE;
    const sz = (east ? d - beside : beside - a) / NODE;
    const c = a - (sx * i + sz * j) * NODE;
    this.whole.set(this.work);
    const dry = this.cut(n, sx, sz, c);
    if (dry > 2) this.emit(this.work, dry, i, j, east);
    this.work.set(this.whole);
    const wet = this.cut(n, -sx, -sz, -c);
    if (wet > 2) this.emit(this.work, wet, i, j, east);
  }

  /** Keeps the part of the polygon in `work` where a * x + b * z + c >= 0. */
  private cut(n: number, a: number, b: number, c: number): number {
    const from = this.work;
    const to = this.spare;
    let m = 0;
    let px = from[n * 2 - 2]!;
    let pz = from[n * 2 - 1]!;
    let p = a * px + b * pz + c;
    for (let k = 0; k < n; k++) {
      const x = from[k * 2]!;
      const z = from[k * 2 + 1]!;
      const d = a * x + b * z + c;
      if ((d > 1e-9 && p < -1e-9) || (d < -1e-9 && p > 1e-9)) {
        const t = p / (p - d);
        to[m++] = px + (x - px) * t;
        to[m++] = pz + (z - pz) * t;
      }
      if (d >= -1e-9) {
        to[m++] = x;
        to[m++] = z;
      }
      px = x;
      pz = z;
      p = d;
    }
    this.work = to;
    this.spare = from;
    // Something that only touches the line has no area.
    let area = 0;
    for (let k = 2; k + 3 < m; k += 2) area += (to[k]! - to[0]!) * (to[k + 3]! - to[1]!) - (to[k + 2]! - to[0]!) * (to[k + 1]! - to[1]!);
    return Math.abs(area) < 1e-6 ? 0 : m / 2;
  }

  /** Adds a convex polygon that lies in one triangle of square (i, j), or on level land. */
  private emit(p: Float64Array, n: number, i: number, j: number, east: boolean): void {
    if (this.verts + n > MOST || this.count + (n - 2) * 3 > this.index.length) throw new Error('chunk has too much ground');
    const at = j * ROW + i;
    const a = this.y[at]!;
    let sx = 0;
    let sz = 0;
    if (!this.level) {
      const b = this.y[at + 1]!;
      const c = this.y[at + ROW]!;
      const d = this.y[at + ROW + 1]!;
      sx = east ? b - a : d - c;
      sz = east ? d - b : c - a;
    }
    const base = this.verts;
    for (let k = 0; k < n; k++) {
      const x = p[k * 2]!;
      const z = p[k * 2 + 1]!;
      const v = this.verts++;
      const u = x / NODE - i;
      const w = z / NODE - j;
      this.pos[v * 3] = x;
      const y = this.floor ? onStrip(this.floor, x, z) : a + sx * u + sz * w;
      this.pos[v * 3 + 1] = (this.dry && y < 0 && this.floor === null ? 0 : y) + this.lift;
      this.pos[v * 3 + 2] = z;
      this.col[v * 4] = this.red * clamp(this.ta * x + this.tb * z + this.tc, 0, 1);
      this.col[v * 4 + 1] = this.green;
      this.col[v * 4 + 2] = this.blue;
      this.col[v * 4 + 3] = this.tier;
      this.kind[v] = this.kindNow;
      this.mark(v, x, z);
      if (this.floor) {
        const { gx, gz } = this.floor;
        const s = 32767 / Math.sqrt(1 + gx * gx + gz * gz);
        this.nor[v * 4] = -gx * s;
        this.nor[v * 4 + 1] = s;
        this.nor[v * 4 + 2] = -gz * s;
        continue;
      }
      if (this.level) {
        this.nor[v * 4] = this.nor[v * 4 + 2] = 0;
        this.nor[v * 4 + 1] = 32767;
        continue;
      }
      // Slopes change smoothly from node to node, so the triangles do not show.
      const gx = this.blend(this.gx, at, u, w);
      const gz = this.blend(this.gz, at, u, w);
      const s = 32767 / Math.sqrt(1 + gx * gx + gz * gz);
      this.nor[v * 4] = -gx * s;
      this.nor[v * 4 + 1] = s;
      this.nor[v * 4 + 2] = -gz * s;
    }
    for (let k = 2; k < n; k++) {
      this.index[this.count++] = base;
      this.index[this.count++] = base + k - 1;
      this.index[this.count++] = base + k;
    }
  }

  /** Where a corner lies in the frame of its piece. */
  private mark(v: number, x: number, z: number): void {
    const { look, frames: f, frame: k } = this;
    if (k < 0) {
      look[v * 4] = look[v * 4 + 1] = look[v * 4 + 2] = look[v * 4 + 3] = 0;
      return;
    }
    const dx = x - f[k + 1]!;
    const dz = z - f[k + 2]!;
    const ux = f[k + 3]!;
    const uz = f[k + 4]!;
    look[v * 4] = Math.round((f[k + 5]! + dx * ux + dz * uz) * GRAIN);
    look[v * 4 + 1] = Math.round((dz * ux - dx * uz) * f[k + 6]! * GRAIN);
    look[v * 4 + 2] = Math.round(f[k + 7]! * GRAIN);
    look[v * 4 + 3] = f[k + 8]!;
  }

  private blend(of: Float32Array, at: number, u: number, w: number): number {
    const north = of[at]! + (of[at + 1]! - of[at]!) * u;
    const south = of[at + ROW]! + (of[at + ROW + 1]! - of[at + ROW]!) * u;
    return north + (south - north) * w;
  }
}

/** The only one: its result is valid until the next call of `build`. */
export const drape = new Drape();
