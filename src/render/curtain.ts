/**
 * Decides which things open up in front of the hole. A building does so only when it really covers a
 * good part of the hole from the camera, or is about to; whatever stands beside or behind the hole
 * stays solid. How the opening looks is the business of the shader, see CUT in materials.ts.
 *
 * Towers that reach up to the camera are left out as a whole. A cut through one would leave half a
 * roof hanging over the street.
 *
 * Rays from the camera to a few places in the hole are followed through a coarse grid of heights of
 * each model. That is exact to about a metre and costs next to nothing.
 */
import { clamp, damp, lerp, smoothstep } from '../core/math';
import type { Terrain } from '../sim/terrain';
import type { Obj } from '../sim/world';
import type { Veil } from './veil';

/** So many things can be open at the same time. The shader looks through the whole list for every corner. */
export const MOST = 12;
/** The share of the hole that has to be covered before anything opens: for a small hole and for a large one, and their radii. */
const START = { small: 0.3, large: 0.45, from: 1.5, to: 8 } as const;
/** Once open, things stay so until less than this part of that share is covered. */
const END = 0.3;
/** What covers less than this share of the hole never opens. */
const SLIVER = 0.1;
/** So many seconds ahead the hole is looked at as well, and an opening stays for so long when it is no longer needed. */
const AHEAD = 0.4;
const HOLD = 0.35;
/** The opening is as small as it can be when less than the first share of the hole is covered, and as large as it gets from the second. It changes this fast. */
const NEED = { from: 0.65, to: 1, speed: 5 } as const;
/** Seconds that it takes to open and to close. */
const OPENS = 0.25;
const CLOSES = 0.4;
/** What comes closer to the camera than the first part of the way to the hole goes, and it is back beyond the second. */
const LOOM = { in: 0.15, out: 0.2 } as const;
/** Whatever is further away than this from where it was in the last picture is something else. */
const LEAP = 4;

/** Places in the hole, in radii: the middle, a ring half way out and one at the rim. */
const SPOTS: readonly (readonly [x: number, z: number])[] = [[0, 0], ...ring(4, 0.5, 0.5), ...ring(8, 0.9, 0)];

function ring(n: number, r: number, off: number): [number, number][] {
  return Array.from({ length: n }, (_, k) => [Math.cos(((k + off) / n) * Math.PI * 2) * r, Math.sin(((k + off) / n) * Math.PI * 2) * r]);
}

const N = 24;

/** The lowest and the highest surface of a model above each cell of its plot. */
export interface Bulk {
  x: number;
  z: number;
  /** Size of a cell. */
  dx: number;
  dz: number;
  top: number;
  lo: Float32Array;
  hi: Float32Array;
}

/** `pos` holds three coordinates per vertex and three vertices per triangle. */
export function bulkOf(pos: ArrayLike<number>): Bulk {
  let [x0, x1, z0, z1, top] = [Infinity, -Infinity, Infinity, -Infinity, 0];
  for (let i = 0; i < pos.length; i += 3) {
    x0 = Math.min(x0, pos[i]!);
    x1 = Math.max(x1, pos[i]!);
    z0 = Math.min(z0, pos[i + 2]!);
    z1 = Math.max(z1, pos[i + 2]!);
    top = Math.max(top, pos[i + 1]!);
  }
  const b: Bulk = { x: x0, z: z0, dx: Math.max((x1 - x0) / N, 1e-3), dz: Math.max((z1 - z0) / N, 1e-3), top, lo: new Float32Array(N * N).fill(Infinity), hi: new Float32Array(N * N).fill(-Infinity) };
  for (let t = 0; t < pos.length; t += 9) {
    const [ax, ay, az] = [pos[t]!, pos[t + 1]!, pos[t + 2]!];
    const [ux, uy, uz] = [pos[t + 3]! - ax, pos[t + 4]! - ay, pos[t + 5]! - az];
    const [vx, vy, vz] = [pos[t + 6]! - ax, pos[t + 7]! - ay, pos[t + 8]! - az];
    // Points on the triangle, less than half a cell apart.
    const n = Math.ceil(2 * Math.max(Math.abs(ux) / b.dx, Math.abs(vx) / b.dx, Math.abs(ux - vx) / b.dx, Math.abs(uz) / b.dz, Math.abs(vz) / b.dz, Math.abs(uz - vz) / b.dz, 0.5));
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n - i; j++) {
        const y = ay + (uy * i + vy * j) / n;
        const c = cell(b, ax + (ux * i + vx * j) / n, az + (uz * i + vz * j) / n);
        b.lo[c] = Math.min(b.lo[c]!, y);
        b.hi[c] = Math.max(b.hi[c]!, y);
      }
    }
  }
  return b;
}

function cell(b: Bulk, x: number, z: number): number {
  return clamp(Math.floor((z - b.z) / b.dz), 0, N - 1) * N + clamp(Math.floor((x - b.x) / b.dx), 0, N - 1);
}

/** Does the line between two points, in the space of the model, go through it? */
export function pierces(b: Bulk, ax: number, ay: number, az: number, ex: number, ey: number, ez: number): boolean {
  const dx = ex - ax;
  const dy = ey - ay;
  const dz = ez - az;
  // The part of the way that lies within the box around the model.
  const x0 = (b.x - ax) / (dx || 1e-9);
  const x1 = (b.x + b.dx * N - ax) / (dx || 1e-9);
  const y0 = -ay / (dy || 1e-9);
  const y1 = (b.top - ay) / (dy || 1e-9);
  const z0 = (b.z - az) / (dz || 1e-9);
  const z1 = (b.z + b.dz * N - az) / (dz || 1e-9);
  const k0 = Math.max(0, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1));
  const k1 = Math.min(1, Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
  if (k0 >= k1) return false;
  const n = Math.max(1, Math.ceil(2 * (k1 - k0) * Math.max(Math.abs(dx) / b.dx, Math.abs(dz) / b.dz)));
  const step = (k1 - k0) / n;
  for (let i = 0; i < n; i++) {
    const k = k0 + step * (i + 0.5);
    const c = cell(b, ax + dx * k, az + dz * k);
    const y = ay + dy * k;
    const half = (Math.abs(dy) * step) / 2;
    if (y - half < b.hi[c]! && y + half > b.lo[c]!) return true;
  }
  return false;
}

/** Everything of one kind that is drawn, whether it stands or drives: people never hide the hole. */
export interface Crowd {
  readonly veil: Veil;
  /** Only asked for when one of them comes between the camera and the hole. */
  readonly bulk: Bulk;
  readonly objs: readonly Obj[];
}

interface Point {
  x: number;
  y: number;
  z: number;
}

/** A building that the hole is in, see rooms.ts: all of it, and what has to go for the inside to be seen. */
export interface Room {
  readonly inside: boolean;
  readonly shell: ReadonlySet<Obj>;
  readonly lifted: ReadonlySet<Obj>;
}

const EMPTY: Room = { inside: false, shell: new Set(), lifted: new Set() };

export interface Pane {
  o: Obj;
  /** 0 closed, 1 open. */
  open: number;
  /** 0 there, 1 left out altogether. */
  gone: number;
  looms: boolean;
  wanted: boolean;
  /** Seconds since it was last needed. */
  idle: number;
  /** Where it was in the last picture. */
  x: number;
  z: number;
}

/** Long and low like a ship. It must not vanish as a whole because one end of it is close to the camera. */
const lies = ({ arch, sx, sy, sz }: Obj): boolean => {
  const long = Math.max(arch.w * sx, arch.d * sz);
  return long > 40 && long > arch.h * sy * 3;
};

export class Curtain {
  /** Everything that is open or on its way there or back. */
  readonly panes: Pane[] = [];
  /** Share of the hole that is covered right now, and in a moment at most. */
  covered = 0;
  soon = 0;
  /** How large the opening has to be, 0 to 1. */
  need = 0;
  private readonly found: { o: Obj; own: number }[] = [];
  private readonly hits = [new Uint8Array(SPOTS.length), new Uint8Array(SPOTS.length)] as const;

  /** `base` is the height at which a thing is drawn. */
  constructor(private readonly base: (o: Obj) => number) {}

  /** How far this thing is open. */
  at(o: Obj): number {
    return this.panes.find((l) => l.o === o)?.open ?? 0;
  }

  /** How far it is left out altogether. */
  gone(o: Obj): number {
    return this.panes.find((l) => l.o === o)?.gone ?? 0;
  }

  /** Forgets everything. The next update opens at once what has to be open. */
  clear(): void {
    this.panes.length = 0;
    this.fresh = true;
  }

  private fresh = true;

  /** `eye` is where the camera is, in the world. */
  update(crowds: Iterable<Crowd>, land: Pick<Terrain, 'surface'>, eye: Point, hole: { x: number; z: number; r: number; vx: number; vz: number }, dt: number, room: Room = EMPTY): void {
    const { r } = hole;
    // What has been swallowed or left behind is gone, and so is what has come back somewhere else.
    for (let i = this.panes.length - 1; i >= 0; i--) {
      const l = this.panes[i]!;
      if (l.o.slot < 0 || Math.hypot(l.o.x - l.x, l.o.z - l.z) > LEAP) this.panes.splice(i, 1);
      l.x = l.o.x;
      l.z = l.o.z;
    }
    this.gather(crowds, land, eye, hole, room);
    const share = (h: Uint8Array): number => h.reduce((n, v) => n + v, 0) / SPOTS.length;
    this.covered = share(this.hits[0]);
    this.soon = share(this.hits[1]);
    const most = Math.max(this.covered, this.soon);
    const start = lerp(START.small, START.large, smoothstep(START.from, START.to, r));
    const need = smoothstep(NEED.from, NEED.to, most);
    this.need = this.fresh ? need : this.need + (need - this.need) * damp(NEED.speed, dt);
    for (const l of this.panes) l.wanted = l.looms = false;
    for (const { o, own } of this.found) {
      if (own < SLIVER) continue;
      let l = this.panes.find((e) => e.o === o);
      const looms = own > 1;
      if (!looms && most < start * (l && l.open > 0 && l.idle < HOLD ? END : 1)) continue;
      if (!l) {
        if (this.panes.length >= MOST) continue;
        this.panes.push((l = { o, open: 0, gone: 0, looms, wanted: !looms, idle: looms ? HOLD : 0, x: o.x, z: o.z }));
      }
      if (looms) l.looms = true;
      else {
        l.wanted = true;
        l.idle = 0;
      }
    }
    for (let i = this.panes.length - 1; i >= 0; i--) {
      const l = this.panes[i]!;
      if (!l.wanted) l.idle += dt;
      l.open = this.fresh && l.wanted ? 1 : clamp(l.open + (l.idle < HOLD ? dt / OPENS : -dt / CLOSES), 0, 1);
      l.gone = this.fresh && l.looms ? 1 : clamp(l.gone + (l.looms ? dt / OPENS : -dt / CLOSES), 0, 1);
      if (l.open === 0 && l.gone === 0 && l.idle >= HOLD) this.panes.splice(i, 1);
    }
    this.fresh = false;
  }

  /** Finds everything between the camera and the hole, and which places in the hole it covers. */
  private gather(crowds: Iterable<Crowd>, land: Pick<Terrain, 'surface'>, eye: Point, hole: { x: number; z: number; r: number; vx: number; vz: number }, indoors: Room): void {
    const { x, z, r } = hole;
    this.found.length = 0;
    for (const h of this.hits) h.fill(0);
    const lift = [land.surface(x, z), land.surface(x + hole.vx * AHEAD, z + hole.vz * AHEAD)] as const;
    const room = r + Math.hypot(hole.vx, hole.vz) * AHEAD;
    const dx = x - eye.x;
    const dz = z - eye.z;
    const len2 = dx * dx + dz * dz || 1;
    const far = Math.hypot(dx, dz, lift[0] - eye.y);
    /** Metres between a place on the ground and the line of sight, seen from above. */
    const off = (px: number, pz: number): number => {
      const k = clamp(((px - eye.x) * dx + (pz - eye.z) * dz) / len2, 0, 1);
      return Math.hypot(eye.x + dx * k - px, eye.z + dz * k - pz);
    };
    for (const c of crowds) {
      const { behind } = c.veil;
      if (behind === 0) continue;
      for (const o of c.objs) {
        if (indoors.inside && indoors.shell.has(o)) continue;
        const near = Math.hypot(o.x - eye.x, o.z - eye.z) < o.reach + far * LOOM.out;
        // What is too small to hide the hole can still reach up to the camera.
        const hides = behind * Math.max(o.sx, o.sz) > r && off(o.x, o.z) <= room + o.reach;
        if (!near && !hides) continue;
        // What tips over is on its way down and stays whole.
        if (Math.abs(o.qx) + Math.abs(o.qz) > 0.05) continue;
        // Of a ship only what is right in front of the camera goes, and the shader does that by itself.
        if (near && !lies(o) && this.away(o, c.bulk, eye) < far * (this.gone(o) > 0 ? LOOM.out : LOOM.in)) {
          this.found.push({ o, own: 2 });
          continue;
        }
        const own = hides ? this.cover(o, c.bulk, eye, hole, lift) : 0;
        if (own > 0) this.found.push({ o, own });
      }
    }
    if (indoors.inside) for (const o of indoors.lifted) this.found.push({ o, own: 2 });
    // When there is not enough room for all, what covers the hole goes before what looms at the camera.
    this.found.sort((a, b) => (b.own % 2) - (a.own % 2));
  }

  /** Metres between the camera and the box around a thing. */
  private away(o: Obj, b: Bulk, eye: Point): number {
    const cos = 1 - 2 * (o.qy * o.qy + o.qz * o.qz);
    const sin = 2 * (o.qx * o.qz + o.qw * o.qy);
    const [ex, ez] = [eye.x - o.x, eye.z - o.z];
    const [x, z] = [(ex * cos - ez * sin) / o.sx, (ex * sin + ez * cos) / o.sz];
    const out = (v: number, lo: number, hi: number): number => Math.max(lo - v, v - hi, 0);
    return Math.hypot(out(x, b.x, b.x + b.dx * N) * o.sx, out((eye.y - this.base(o)) / o.sy, 0, b.top) * o.sy, out(z, b.z, b.z + b.dz * N) * o.sz);
  }

  /** The larger one of the shares of the hole that a thing covers now and in a moment. */
  private cover(o: Obj, b: Bulk, eye: Point, hole: { x: number; z: number; r: number; vx: number; vz: number }, lift: readonly [number, number]): number {
    const cos = 1 - 2 * (o.qy * o.qy + o.qz * o.qz);
    const sin = 2 * (o.qx * o.qz + o.qw * o.qy);
    const y = this.base(o);
    let own = 0;
    for (const t of [0, 1] as const) {
      const mx = hole.vx * AHEAD * t;
      const mz = hole.vz * AHEAD * t;
      const ex = eye.x + mx - o.x;
      const ez = eye.z + mz - o.z;
      const ax = (ex * cos - ez * sin) / o.sx;
      const az = (ex * sin + ez * cos) / o.sz;
      const ay = (eye.y - y) / o.sy;
      let n = 0;
      SPOTS.forEach(([u, v], i) => {
        const px = hole.x + mx + u * hole.r - o.x;
        const pz = hole.z + mz + v * hole.r - o.z;
        if (!pierces(b, ax, ay, az, (px * cos - pz * sin) / o.sx, (lift[t] + 0.1 - y) / o.sy, (px * sin + pz * cos) / o.sz)) return;
        this.hits[t][i] = 1;
        n++;
      });
      own = Math.max(own, n / SPOTS.length);
    }
    return own;
  }
}
