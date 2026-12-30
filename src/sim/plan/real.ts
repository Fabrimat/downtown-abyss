/**
 * A real city: a plan that is read from a file instead of being made up. It has one face with all of its blocks, and
 * the parts are the same as anywhere else, so whoever builds, drives or walks does not notice the difference. The file
 * comes from `tools/cities/convert.ts`, see docs/cities.md.
 */
import { atan2, cos, hypot, sin } from '../../core/exact';
import { clamp } from '../../core/math';
import { AFLOAT, ARCH, type ArchKey } from '../archetypes';
import type { Area, Border, Face } from './face';
import type { Berth, Route } from './ferries';
import type { Item } from './fill';
import { Land } from './land';
import { Macro, type Climb, type Flow, type Hub, type Link, type Massif, type Quay, type Site } from './macro';
import { Net, type Block, type Line, type LineKind, type Node } from './net';
import { Plan } from './plan';
import { HALF, laneFor } from './profile';
import { along, away, inside, type Pts } from './shape';

/** What stands in a block of a real city. All sizes in metres. */
export interface Given {
  /** Pieces of buildings, seven numbers each: x, z, direction of the front in degrees, width, depth, floors and which colour. */
  houses: readonly number[];
  /** x and z in turn. */
  trees: readonly number[];
  /** What was put there by hand. */
  marks: readonly Mark[];
}

/** What it is, x, z, direction in degrees, and how much wider and higher than usual. Then the colour. */
export type Mark = [what: ArchKey, x: number, z: number, turn: number, wide: number, high: number, tint: number];

/** The file. */
export interface CityMap {
  /** Whose work it is, and under which licence. */
  notice: string;
  name: string;
  /** Its water is that of rivers between quays, not the sea. */
  calm?: boolean;
  /** West, north, east, south. */
  bounds: [number, number, number, number];
  nodes: number[];
  /** Kind, both nodes and half of the width. Then x and z of every corner in between. */
  lines: [kind: LineKind, a: number, b: number, half: number, ...between: number[]][];
  /** `ring`: numbers of lines from 1 on, below zero if they are seen from their end. */
  blocks: { area: Area; ring: number[]; houses?: number[]; trees?: number[] }[];
  landmarks: Mark[];
  /** The border, with the city on its right. Its pieces from `wet[0]` to before `wet[1]` lie on the water. */
  fence: number[];
  wet: [number, number];
  /** Tenths of a metre above the quays, row after row. */
  land: { x: number; z: number; step: number; wide: number; heights: number[] };
}

/** Number of the only face, and the first one of what is in it. */
const HOME = 32768 * 65536 + 32768;
const FIRST = HOME * 16384;
/** Metres between two barriers, and between two buoys. */
const BARRIER = 7;
const BUOY = 16;
/** The barriers stand so far outside of the line. */
const BEHIND = 0.7;
const RED = 0xd9483b;

/** What the width of a street says about it. Both of the ones for cycles have a lane for them on each side. */
const PROFILES = ['avenue', 'cycle', 'road'] as const;

const NOWHERE: Site = { i: 0, j: 0, x: 0, z: 0, ux: 1, uz: 0, sea: false, pop: 0, kind: 'core' };
const NO_HUB: Hub = { x: 0, z: 0, ux: 1, uz: 0, arms: [false, false, false, false], count: 0, yard: -1, curves: [] };
const STILL: Flow = { down: -1, lake: false };

/** There is no region around a real city: no other towns, no railways from elsewhere and no mountains. */
class Alone extends Macro {
  constructor(seed: number, private readonly bounds: CityMap['bounds'], private readonly inland: boolean) {
    super(seed);
  }

  override nearest(): [number, number] {
    return [0, 0];
  }

  override site(): Site {
    return NOWHERE;
  }

  override box(): readonly [number, number, number, number] {
    return this.bounds;
  }

  override density(): number {
    return 0.6;
  }

  /** Is the water in it the sea? */
  override wet(): number {
    return this.inland ? 0 : 1;
  }

  override flow(): Flow {
    return STILL;
  }

  override hub(): Hub {
    return NO_HUB;
  }

  override massif(): Massif | null {
    return null;
  }

  override climb(): Climb | null {
    return null;
  }

  override quay(): Quay | null {
    return null;
  }

  override jetty(): Quay | null {
    return null;
  }

  override routes(): Route[] {
    return [];
  }

  override berths(): Berth[] {
    return [];
  }

  override trams(): boolean {
    return false;
  }
}

export class RealPlan extends Plan {
  private readonly home: Face;
  override readonly fence: Fence;
  override readonly canals: boolean;

  constructor(readonly map: CityMap, seed: number, christmas = false) {
    super(seed, christmas, new Alone(seed, map.bounds, map.calm ?? false));
    this.canals = map.calm ?? false;
    const net = new Net(FIRST);
    const nodes: Node[] = [];
    for (let k = 0; k < map.nodes.length; k += 2) nodes.push(net.node(map.nodes[k]!, map.nodes[k + 1]!));
    const lines = map.lines.map(([kind, i, j, half, ...between]) => {
      const [a, b] = [nodes[i]!, nodes[j]!];
      const l = net.line(a, b, [a.x, a.z, ...between, b.x, b.z], kind, half, half >= HALF.avenue ? 2 : 1, false);
      const profile = PROFILES.find((p) => HALF[p] === half);
      if (profile) l.profile = profile;
      if (!laneFor(l, 'cycle')) l.bare = true;
      return l;
    });
    const area = new Map<number, Area>();
    const marks = map.landmarks.slice();
    for (const q of map.blocks) {
      const b = net.block(q.ring.map((n) => ({ line: lines[Math.abs(n) - 1]!, ahead: n > 0 })));
      area.set(b.id, q.area);
      b.given = { houses: q.houses ?? [], trees: q.trees ?? [], marks: marks.filter((m) => inside(b.pts, m[1], m[2])) };
    }
    this.home = { i: 0, j: 0, net, area, room: null, bounds: map.bounds, failed: [] };
    this.fence = new Fence(map.fence, map.wet, marks.filter((m) => AFLOAT.has(m[0])));
  }

  override land(): Land {
    return new RealLand(this);
  }

  override again(): Plan {
    return new RealPlan(this.map, this.seed, this.christmas);
  }

  override face(): Face {
    return this.home;
  }

  override planned(): Face {
    return this.home;
  }

  override cells(x0: number, z0: number, x1: number, z1: number): [i: number, j: number][] {
    return this.around(x0, z0, x1, z1).map((f) => [f.i, f.j]);
  }

  override at(): Face {
    return this.home;
  }

  /** No real city has any offices of the Department yet. */
  override posts(): [i: number, j: number][] {
    return [];
  }

  override around(x0: number, z0: number, x1: number, z1: number): Face[] {
    const [w, n, e, s] = this.map.bounds;
    return w <= x1 && e >= x0 && n <= z1 && s >= z0 ? [this.home] : [];
  }

  override ready(x0: number, z0: number, x1: number, z1: number): Face[] {
    return this.around(x0, z0, x1, z1);
  }

  override prepare(): boolean {
    return true;
  }

  override lines(): Line[] {
    return this.home.net.lines;
  }

  /** No road is shared with another face. */
  override linesAlong(l: Line): readonly Line[] {
    return [l];
  }

  override readonly border = (): Border => ({ link: null as unknown as Link, nodes: [], lines: [] });

  override readonly areaOf = (b: Block | null): Area => (b && this.home.area.get(b.id)) ?? 'fields';

  override get size(): number {
    return 1;
  }
}

/** The end of the city: a line that the rim of the hole does not cross. */
export class Fence {
  /** The parts on land, to be painted on the ground. */
  readonly land: Pts[] = [];
  /** Barriers along those, and buoys on the water. */
  readonly posts: readonly Item[];
  /** Somewhere in the middle of the city. */
  readonly middle: readonly [number, number];
  /** The line with its first corner at the end once more. */
  private readonly closed: Pts;

  /** `pts` is closed: after the last corner comes the first one. The city is on the right hand side. */
  constructor(readonly pts: Pts, wet: readonly [number, number] = [0, 0], private readonly ships: readonly Mark[] = []) {
    const posts: Item[] = [];
    const n = pts.length / 2;
    const corner = (k: number): [number, number] => [pts[(k % n) * 2]!, pts[(k % n) * 2 + 1]!];
    const post = (part: Pts, key: ArchKey, gap: number, by: number, tint: number): void => {
      const length = part.reduce((s, _, k) => (k >= 2 && k % 2 === 0 ? s + hypot(part[k]! - part[k - 2]!, part[k + 1]! - part[k - 1]!) : s), 0);
      for (let s = gap / 2; s < length; s += gap) {
        const [x, z, dx, dz] = along(part, s);
        posts.push({ arch: ARCH[key], x: x + dz * by, z: z - dx * by, yaw: atan2(-dz, dx), sx: 1, sy: 1, sz: 1, tint });
      }
    };
    const part = (from: number, to: number): Pts => Array.from({ length: to - from + 1 }, (_, k) => corner(from + k)).flat();
    if (wet[1] > wet[0]) post(part(wet[0], wet[1]), 'buoy', BUOY, 0, RED);
    const land = part(wet[1], wet[0] + n);
    post(land, 'fence', BARRIER, BEHIND, RED);
    this.land.push(land);
    this.posts = posts;
    const mean = (k: number): number => pts.reduce((s, v, i) => (i % 2 === k ? s + v : s), 0) / n;
    this.middle = [mean(0), mean(1)];
    this.closed = [...pts, pts[0]!, pts[1]!];
  }

  /** Is this place inside, and at least `by` metres from the line? */
  within(x: number, z: number, by: number): boolean {
    return inside(this.pts, x, z) && away(this.closed, x, z) >= by;
  }

  /** Is there open water here, without a ship that has its berth there? */
  clear(x: number, z: number): boolean {
    return this.ships.every(([what, sx, sz, turn]) => {
      const [c, s] = [cos((turn * Math.PI) / 180), sin((turn * Math.PI) / 180)];
      const [dx, dz] = [x - sx, z - sz];
      return Math.abs(dx * c - dz * s) > ARCH[what].w / 2 + 4 || Math.abs(dx * s + dz * c) > ARCH[what].d / 2 + 4;
    });
  }

  /** Keeps a circle inside. What it does towards the line comes to nothing, and it slides along. True if it was held. */
  hold(h: { x: number; z: number; r: number; vx: number; vz: number }): boolean {
    const { pts } = this;
    const n = pts.length;
    let held = false;
    // In a corner two pieces push one after the other.
    for (let turn = 0; turn < 4; turn++) {
      let best = Infinity;
      let qx = 0;
      let qz = 0;
      for (let k = 0; k < n; k += 2) {
        const ax = pts[k]!;
        const az = pts[k + 1]!;
        const dx = pts[(k + 2) % n]! - ax;
        const dz = pts[(k + 3) % n]! - az;
        const t = clamp(((h.x - ax) * dx + (h.z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = hypot(ax + dx * t - h.x, az + dz * t - h.z);
        if (d >= best) continue;
        best = d;
        qx = ax + dx * t;
        qz = az + dz * t;
      }
      const within = inside(pts, h.x, h.z);
      if (within && best >= h.r) break;
      held = true;
      // Away from the line when inside, back over it when not.
      const f = (within ? 1 : -1) / (best || 1);
      const nx = (h.x - qx) * f;
      const nz = (h.z - qz) * f;
      // A little more than needed, or rounding would let it touch again.
      h.x = qx + nx * (h.r + 0.001);
      h.z = qz + nz * (h.r + 0.001);
      const out = h.vx * nx + h.vz * nz;
      if (out < 0) {
        h.vx -= nx * out;
        h.vz -= nz * out;
      }
    }
    return held;
  }
}

/** Land with measured heights. At the water it is like anywhere else. */
class RealLand extends Land {
  constructor(private readonly city: RealPlan) {
    super(city);
  }

  override rise(): number {
    return 0;
  }

  /** Between four measured places. Beyond the last ones it goes on as high as they are. */
  private measured(x: number, z: number): number {
    const { x: x0, z: z0, step, wide, heights } = this.city.map.land;
    const u = clamp((x - x0) / step, 0, wide - 1.001);
    const v = clamp((z - z0) / step, 0, heights.length / wide - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = (a: number, b: number): number => heights[(j + b) * wide + i + a]! / 10;
    const n = at(0, 0) + (at(1, 0) - at(0, 0)) * (u - i);
    return n + (at(0, 1) + (at(1, 1) - at(0, 1)) * (u - i) - n) * (v - j);
  }

  override height(x: number, z: number): number {
    const y = super.height(x, z);
    // Quays and the roads along them are level.
    return y < 0 ? y : this.measured(x, z) * clamp((this.offshore(x, z) - 24) / 40, 0, 1);
  }

  /** The run begins on a square, wherever that is. */
  override firm(x: number, z: number): boolean {
    return this.ground(x, z) >= 0 && this.steepness(x, z) < 0.06;
  }
}
