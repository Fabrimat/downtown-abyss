/**
 * Looks at the city through the camera without drawing it: rays against the triangles of the
 * models. Measures how much of the hole and of the ground around it can be seen, what stands
 * right in front of the camera, and how calmly the camera moves.
 */
import { Quaternion, Vector3 } from 'three';
import { buildModel } from '../src/render/geometry';
import { bulkOf, Curtain, type Bulk, type Crowd } from '../src/render/curtain';
import type { Veil } from '../src/render/veil';
import { CROWN } from '../src/render/geometry';
import { ARCHETYPES } from '../src/sim/archetypes';
import { Lens, PORT } from '../src/sim/lens';
import { along } from '../src/sim/plan/shape';
import { World, type Obj } from '../src/sim/world';
import { hillTown, linesAround, mountain } from './places';

/** One point of a surface, with everything the shader knows about it. All of it in metres, in the world. */
export interface Spot {
  x: number;
  y: number;
  z: number;
  /** Height above the land right there. */
  high: number;
  veil: Veil;
  /** How far this thing is open, 0 to 1, see curtain.ts. */
  open: number;
  /** How far it is left out altogether. */
  gone: number;
  /** Part of the crown of a tree. */
  crown?: boolean;
}

export interface Scene {
  eye: Vector3;
  hole: { x: number; z: number; r: number };
  /** Height of the land under the hole. */
  lift: number;
  /** How large the opening is, see curtain.ts. */
  need: number;
}

/** Share of the pixels that are left out of this spot, 0 to 1. */
export type Cut = (s: Spot, at: Scene) => number;

interface Shape {
  tris: Float32Array;
  /** Outward normals, not normalised. */
  nor: Float32Array;
  lo: Vector3;
  hi: Vector3;
  mid: Vector3;
  radius: number;
  veil: Veil;
  bulk: Bulk;
  /** For each triangle, whether it belongs to a crown. */
  crown: boolean[];
}

const shapes = new Map<number, Shape>();

function shape(id: number): Shape {
  let s = shapes.get(id);
  if (s) return s;
  const { geometry, veil } = buildModel(ARCHETYPES[id]!.key);
  const tris = Float32Array.from(geometry.getAttribute('position').array);
  const nor = new Float32Array(tris.length / 3);
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let t = 0; t < tris.length; t += 9) {
    a.fromArray(tris, t);
    b.fromArray(tris, t + 3).sub(a);
    c.fromArray(tris, t + 6).sub(a);
    b.cross(c).toArray(nor, t / 3);
  }
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const see = geometry.getAttribute('aSee');
  const crown = Array.from({ length: tris.length / 9 }, (_, k) => see.getW(k * 3) === CROWN);
  s = { tris, nor, crown, lo: min.clone(),hi: max.clone(), mid: min.clone().add(max).multiplyScalar(0.5), radius: min.distanceTo(max) / 2, veil, bulk: bulkOf(tris) };
  shapes.set(id, s);
  return s;
}

interface Thing {
  o: Obj;
  s: Shape;
  at: Vector3;
  turn: Quaternion;
  back: Quaternion;
  scale: Vector3;
  mid: Vector3;
  radius: number;
  /** In its real size. */
  veil: Veil;
}

const from = new Vector3();
const way = new Vector3();
const q = new Vector3();

/** Calls back for every surface that faces the start of the ray, or for every one, with the share of the way there. */
function cast(t: Thing, a: Vector3, b: Vector3, both: boolean, hit: (k: number, crown: boolean) => void): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len2 = dx * dx + dy * dy + dz * dz;
  const k = Math.min(1, Math.max(0, ((t.mid.x - a.x) * dx + (t.mid.y - a.y) * dy + (t.mid.z - a.z) * dz) / len2));
  if (Math.hypot(a.x + dx * k - t.mid.x, a.y + dy * k - t.mid.y, a.z + dz * k - t.mid.z) > t.radius) return;
  from.copy(a).sub(t.at).applyQuaternion(t.back).divide(t.scale);
  way.set(dx, dy, dz).applyQuaternion(t.back).divide(t.scale);
  const { tris, nor, lo, hi } = t.s;
  let k0 = 0;
  let k1 = 1;
  for (const i of ['x', 'y', 'z'] as const) {
    const u = (lo[i] - 0.01 - from[i]) / (way[i] || 1e-9);
    const v = (hi[i] + 0.01 - from[i]) / (way[i] || 1e-9);
    k0 = Math.max(k0, Math.min(u, v));
    k1 = Math.min(k1, Math.max(u, v));
  }
  if (k0 > k1) return;
  for (let i = 0, n = 0; i < tris.length; i += 9, n += 3) {
    const nx = nor[n]!;
    const ny = nor[n + 1]!;
    const nz = nor[n + 2]!;
    const det = nx * way.x + ny * way.y + nz * way.z;
    if (both ? Math.abs(det) < 1e-9 : det > -1e-9) continue;
    const ax = tris[i]!;
    const ay = tris[i + 1]!;
    const az = tris[i + 2]!;
    const m = (nx * (ax - from.x) + ny * (ay - from.y) + nz * (az - from.z)) / det;
    if (m < 0 || m > 1) continue;
    const px = from.x + way.x * m;
    const py = from.y + way.y * m;
    const pz = from.z + way.z * m;
    let inside = true;
    for (let e = 0; e < 3 && inside; e++) {
      const u = i + e * 3;
      const v = i + ((e + 1) % 3) * 3;
      const ex = tris[v]! - tris[u]!;
      const ey = tris[v + 1]! - tris[u + 1]!;
      const ez = tris[v + 2]! - tris[u + 2]!;
      const wx = px - tris[u]!;
      const wy = py - tris[u + 1]!;
      const wz = pz - tris[u + 2]!;
      inside = (ey * wz - ez * wy) * nx + (ez * wx - ex * wz) * ny + (ex * wy - ey * wx) * nz >= -1e-7;
    }
    if (inside) hit(m, t.s.crown[n / 3]!);
  }
}

export interface Walk {
  name: string;
  seed: number;
  /** x, z, x, z, ... */
  pts: number[];
}

export interface Seen {
  walk: string;
  /** Share of the walk with more than half of the hole hidden. The foot of the house right above it does not count. */
  hole: number;
  /** Share of the ground around the hole that is hidden, over the whole walk. */
  ring: number;
  /** Share of the walk with more than half of that ground hidden. */
  lost: number;
  /** Share of the walk with the camera inside of something it can see a part of. */
  inside: number;
  /** The same, seen or not: the walls around the camera may all have been left out. */
  within: number;
  /** Share of the walk with a surface cut open by the near plane. */
  sliced: number;
  /** Share of the walk with a wall in the way: more than a third of the picture is taken by things nearer than half of the way to the hole. */
  walled: number;
  /** Share of the picture where something is cut open, share of the walk with any of that, and the same while nothing covered the hole. */
  opened: number;
  /** Share of the picture behind something that is neither there nor gone. */
  haze: number;
  shown: number;
  idle: number;
  /** Times per minute that the curtain opens a thing again less than two seconds after it was closed. */
  flips: number;
  /** Fastest camera, seen from the hole, in metres per second, and how much of that changes at most in a second. */
  pace: number;
  jolt: number;
  /** Fastest turn up or down, in degrees per second. */
  nod: number;
  steps: number;
  /** Where most is hidden. */
  worst: { x: number; z: number; hidden: number };
}

/** How far around the hole the next bites are, beyond its rim, in metres. */
export const RING = [1.2, 2.8] as const;
const STEP = 2;
const DT = 1 / 60;
const NONE: ReadonlySet<Thing> = new Set();

/** Walks a hole of radius `r` along a line and looks at it all the time. */
export function measure(world: World, walk: Walk, r: number, aspect: number, zoom: number, rule: Cut): Seen {
  const lens = new Lens(world.land);
  lens.wish = zoom;
  const speed = 7;
  const total = length(walk.pts);
  const [x0, z0] = along(walk.pts, 0);
  const hole = { x: x0, z: z0, r, vx: 0, vz: 0 };
  lens.cut(hole);
  lens.follow(hole, 0, aspect);
  const out: Seen = { walk: walk.name, hole: 0, ring: 0, lost: 0, inside: 0, within: 0, sliced: 0, walled: 0, opened: 0, haze: 0, shown: 0, idle: 0, flips: 0, pace: 0, jolt: 0, nod: 0, steps: 0, worst: { x: 0, z: 0, hidden: -1 } };
  let things: Thing[] = [];
  let gathered: [number, number] = [Infinity, 0];
  let next = 0;
  let before = [lens.x - hole.x, lens.y, lens.z - hole.z, lens.pitch];
  let pace: number[] | null = null;
  const curtain = new Curtain((o) => world.land.surface(o.x, o.z) + o.y);
  let crowds: Crowd[] = [];
  /** When each thing was last open. */
  const lately = new Map<Obj, number>();
  for (let s = 0; s < total; s += speed * DT) {
    const [x, z, dx, dz] = along(walk.pts, s);
    Object.assign(hole, { x, z, vx: dx * speed, vz: dz * speed });
    lens.follow(hole, DT, aspect);
    const now = [lens.x - x, lens.y, lens.z - z, lens.pitch];
    const v = now.map((n, i) => (n - before[i]!) / DT);
    out.pace = Math.max(out.pace, Math.hypot(v[0]!, v[1]!, v[2]!));
    if (pace) out.jolt = Math.max(out.jolt, Math.hypot(v[0]! - pace[0]!, v[1]! - pace[1]!, v[2]! - pace[2]!) / DT);
    out.nod = Math.max(out.nod, (Math.abs(v[3]!) * 180) / Math.PI);
    before = now;
    pace = v;
    const draw = (): void => curtain.update(crowds, world.land, lens, hole, DT);
    if (crowds.length > 0) draw();
    for (const { o, open, gone } of curtain.panes) {
      const gap = s / speed - (lately.get(o) ?? -9);
      if (gap > 2 * DT && gap < 2) out.flips++;
      if (open + gone > 0) lately.set(o, s / speed);
    }
    if (s < next) continue;
    next += STEP;
    out.steps++;
    if (Math.hypot(x - gathered[0], z - gathered[1]) > 8) {
      things = around(world, x, z, lens.dist * 1.1 + 25);
      gathered = [x, z];
      // Nothing draws them here, and what is not drawn never opens.
      for (const t of things) t.o.slot = 0;
    }
    // What the hole is on top of and can swallow is gone by now.
    things = things.filter((t) => t.o.need > r || Math.hypot(t.o.x - x, t.o.z - z) > r + t.o.reach);
    crowds = [...new Set(things.map((t) => t.s))].map((k) => ({ veil: k.veil, bulk: k.bulk, objs: things.filter((t) => t.s === k).map((t) => t.o) }));
    if (out.steps === 1) draw();
    const lift = world.land.surface(x, z);
    const eye = new Vector3(lens.x, lens.y, lens.z);
    const at: Scene = { eye, hole: { x, z, r }, lift, need: curtain.need };
    /**
     * How much can be seen of a place behind everything on the way from the camera, how far away
     * the first solid thing is, and how much was cut out of whatever is most open.
     */
    const look = (to: Vector3, near = 0, house: ReadonlySet<Thing> = NONE): [light: number, first: number, cut: number] => {
      let light = 1;
      let cut = 0;
      let first = Infinity;
      for (const t of things) {
        cast(t, eye, to, false, (m, crown) => {
          if (m < near || m > 0.9999) return;
          q.copy(eye).lerp(to, m);
          if (house.has(t) && q.y - world.land.surface(q.x, q.z) < PORT.above) return;
          const kept = 1 - rule({ x: q.x, y: q.y, z: q.z, high: q.y - world.land.surface(q.x, q.z), veil: t.veil, open: curtain.at(t.o), gone: curtain.gone(t.o), crown }, at);
          // The screen has the same pattern everywhere, so what is behind another screen does not make it denser.
          light = Math.min(light, 1 - kept);
          cut = Math.max(cut, 1 - kept);
          if (kept > 0.5) first = Math.min(first, m);
        });
      }
      return [light, first, cut];
    };
    const depth = lens.dist * 0.12;
    /** Is there half a wall in front of the first solid thing? */
    const veiled = (to: Vector3): boolean => {
      const hits: [m: number, cut: number][] = [];
      for (const t of things) {
        cast(t, eye, to, false, (m, crown) => {
          if (m < 0.12 || m > 0.9999) return;
          q.copy(eye).lerp(to, m);
          hits.push([m, rule({ x: q.x, y: q.y, z: q.z, high: q.y - world.land.surface(q.x, q.z), veil: t.veil, open: curtain.at(t.o), gone: curtain.gone(t.o), crown }, at)]);
        });
      }
      hits.sort((a, b) => a[0] - b[0]);
      const first = hits.find((h) => h[1] < 0.9);
      return first !== undefined && first[1] > 0.1;
    };
    const target = new Vector3();
    /** Depth in front of the camera, and whether it is in the picture. */
    const half = Math.tan((lens.fov * Math.PI) / 360);
    const inPicture = (p: Vector3): number => {
      const ey = p.y - eye.y;
      const ez = p.z - eye.z;
      const d = -ey * Math.sin(lens.pitch) - ez * Math.cos(lens.pitch);
      const up = ey * Math.cos(lens.pitch) - ez * Math.sin(lens.pitch);
      return Math.abs(up) < d * half && Math.abs(p.x - eye.x) < d * half * aspect ? d : 0;
    };
    const ground = (rad: number, n: number, off = 0, house: ReadonlySet<Thing> = NONE): [seen: number, all: number] => {
      let seen = 0;
      let all = 0;
      for (let k = 0; k < n; k++) {
        const a = ((k + off) / n) * Math.PI * 2;
        const tx = x + Math.cos(a) * rad;
        const tz = z + Math.sin(a) * rad;
        target.set(tx, world.land.surface(tx, tz) + 0.05, tz);
        const d = inPicture(target);
        // Nobody can stand where a building does.
        if (!d || (rad > r && things.some((t) => t.o.arch.solid && covers(t, tx, tz)))) continue;
        all++;
        if (look(target, depth / d, house)[0] > 0.45) seen++;
      }
      return [seen, all];
    };
    // Some of these walks lead right through a house. The foot of its walls is never cut, so it stays in front of the hole below.
    const house = new Set(things.filter((t) => t.o.arch.solid && covers(t, x, z)));
    const [hs, ha] = ground(r * 0.75, 7, 0, house);
    // Land is never cut open: it has to stay below the camera and below its line of sight.
    let land = false;
    for (let k = 0; k < 0.95; k += 0.05) {
      q.copy(eye).lerp(target.set(x, lift, z), k);
      if (world.land.surface(q.x, q.z) > q.y) land = true;
    }
    if (hs < ha / 2 || land) out.hole++;
    const [as, aa] = ground(r + RING[0], 8);
    const [bs, ba] = ground(r + RING[1], 12, 0.5);
    const hidden = aa + ba ? 1 - (as + bs) / (aa + ba) : 0;
    out.ring += hidden;
    if (hidden > 0.5) out.lost++;
    if (hidden > out.worst.hidden) out.worst = { x: Math.round(x), z: Math.round(z), hidden };

    /** Does anything at all stand between the camera and the hole? */
    const covered = (): boolean => {
      let hit = false;
      for (let k = 0; k < 9; k++) {
        const a = (k * Math.PI) / 4;
        const rad = k < 8 ? r * 0.95 : 0;
        target.set(x + Math.cos(a) * rad, lift + 0.1, z + Math.sin(a) * rad);
        for (const t of things) cast(t, eye, target, false, () => void (hit = true));
      }
      return hit;
    };

    // The picture as a whole: 7 by 7 rays.
    let close = 0;
    let sliced = false;
    let nearest = Infinity;
    let any = false;
    for (let i = 0; i < 7; i++) {
      for (let j = 0; j < 7; j++) {
        const u = ((i - 3) / 3.05) * half * aspect;
        const w = ((j - 3) / 3.05) * half;
        // One metre of depth, then as far as the hole.
        target.set(u, w * Math.cos(lens.pitch) - Math.sin(lens.pitch), -w * Math.sin(lens.pitch) - Math.cos(lens.pitch)).multiplyScalar(lens.dist).add(eye);
        const [, wall] = look(target);
        if (wall * lens.dist < depth) sliced = true;
        const [, first, cut] = look(target, 0.12);
        out.opened += cut / 49;
        if (cut > 0.3) any = true;
        if (veiled(target)) out.haze += 1 / 49;
        nearest = Math.min(nearest, first);
        if (first < 0.5) close++;
      }
    }
    if (any) {
      out.shown++;
      if (!covered()) out.idle++;
    }
    if (close > 49 / 3) out.walled++;
    if (sliced || eye.y - world.land.surface(eye.x, eye.z) < depth) out.sliced++;
    if (things.some((t) => holds(t, eye))) {
      out.within++;
      // Only what is really drawn there bothers anybody.
      if (nearest < 0.3) out.inside++;
    }
  }
  for (const k of ['hole', 'ring', 'lost', 'inside', 'within', 'sliced', 'walled', 'opened', 'haze', 'shown', 'idle'] as const) out[k] /= out.steps;
  out.flips /= total / speed / 60;
  return out;
}

function length(p: number[]): number {
  let n = 0;
  for (let k = 2; k < p.length; k += 2) n += Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
  return n;
}

/** Is this place on the ground under the thing? */
function covers(t: Thing, x: number, z: number): boolean {
  q.set(x - t.at.x, 0, z - t.at.z).applyQuaternion(t.back).divide(t.scale);
  const { w, d } = t.o.arch;
  return Math.abs(q.x) < w / 2 && Math.abs(q.z) < d / 2;
}

const UP = new Vector3();
/** Is this point inside of a building: within its walls and under its roof? */
function holds(t: Thing, p: Vector3): boolean {
  if (t.o.arch.cat !== 'buildings' || !covers(t, p.x, p.z) || p.y > t.at.y + t.s.hi.y * t.scale.y || p.y < t.at.y) return false;
  let roof = false;
  cast(t, p, UP.set(p.x, p.y + 99, p.z), true, () => void (roof = true));
  return roof;
}

function around(world: World, x: number, z: number, reach: number): Thing[] {
  world.stream(x, z, reach, Infinity);
  const out: Thing[] = [];
  for (const c of world.chunks.values()) {
    if (World.distance(c.cx, c.cz, x, z) > reach) continue;
    for (const o of c.objs) {
      if (!o || o.arch.cat === 'people' || o.arch.h * o.sy < 0.8 || Math.hypot(o.x - x, o.z - z) > reach + o.reach) continue;
      const s = shape(o.arch.id);
      const at = new Vector3(o.x, world.land.surface(o.x, o.z) + o.y, o.z);
      const turn = new Quaternion(o.qx, o.qy, o.qz, o.qw);
      const scale = new Vector3(o.sx, o.sy, o.sz);
      const wide = Math.max(o.sx, o.sz);
      const veil = { behind: s.veil.behind * wide, over: s.veil.over * wide, porthole: s.veil.porthole * wide };
      out.push({ o, s, veil, at, turn, back: turn.clone().invert(), scale, mid: s.mid.clone().multiply(scale).applyQuaternion(turn).add(at), radius: s.radius * Math.max(o.sx, o.sy, o.sz) });
    }
  }
  return out;
}

/** A piece of a line, `off` metres beside it. */
function beside(pts: readonly number[], len: number, off: number): number[] {
  const out: number[] = [];
  const total = length(pts as number[]);
  const start = Math.max(0, (total - len) / 2);
  for (let s = start; s <= Math.min(total, start + len); s += 4) {
    const [x, z, dx, dz] = along(pts as number[], s);
    out.push(x - dz * off, z + dx * off);
  }
  return out;
}

/** Around all four sides of a thing, `gap` metres from its walls. */
function round(o: Obj, gap: number): number[] {
  const yaw = 2 * Math.atan2(o.qy, o.qw);
  const w = (o.arch.w * o.sx) / 2 + gap;
  const d = (o.arch.d * o.sz) / 2 + gap;
  return [[-w, -d], [w, -d], [w, d], [-w, d], [-w, -d]].flatMap(([a, b]) => [o.x + a! * Math.cos(yaw) + b! * Math.sin(yaw), o.z - a! * Math.sin(yaw) + b! * Math.cos(yaw)]);
}

/** Every kind of narrow place in a city, `n` of each. */
export function walks(seed: number, n = 1, len = 60): { world: World; walks: Walk[] } {
  const world = new World(seed);
  const out: Walk[] = [];
  const count: Record<string, number> = {};
  const add = (name: string, pts: number[]): void => {
    if ((count[name] ?? 0) >= n) return;
    count[name] = (count[name] ?? 0) + 1;
    out.push({ name, seed, pts });
  };
  const wanted = (name: string): boolean => (count[name] ?? 0) < n;
  const towns: [string, string][] = [
    ['downtown', 'street between towers'],
    ['oldtown', 'street in the old town'],
    ['suburbs', 'street of houses'],
  ];
  const lines = ['street between towers', 'street in the old town', 'street of houses', 'platform and its roof'];
  for (const l of linesAround(world, 0, 0, 26)) {
    if (!lines.some(wanted)) break;
    if (l.length < len) continue;
    const [x, z, dx, dz] = along(l.pts, l.length / 2);
    if (l.kind === 'street' || l.kind === 'link') {
      const at = world.cutter.areaAt(x - dz * 22, z + dx * 22);
      if (at !== world.cutter.areaAt(x + dz * 22, z - dx * 22)) continue;
      const town = towns.find(([a]) => a === at);
      if (!town || !wanted(town[1])) continue;
      add(town[1], beside(l.pts, len, l.half + 1));
      if (n > 1) add(town[1], beside(l.pts, len, -l.half - 1));
      // Behind the first row, through yards and alleys.
      const yard = at === 'downtown' ? 'yards of downtown' : at === 'oldtown' ? 'yards of the old town' : 'gardens';
      if (wanted(yard)) add(yard, beside(l.pts, len, l.half + 21));
    } else if (l.kind === 'rail' && world.cutter.station(l) && wanted('platform and its roof')) {
      add('platform and its roof', beside(l.pts, len, 6));
    }
  }
  const tall: [string, string][] = [
    ['spire', 'around a skyscraper'],
    ['tower', 'around a tower'],
    ['slab', 'around a slab'],
    ['church', 'around a church'],
    ['terminus', 'around a terminus'],
    ['portal', 'around a tunnel mouth'],
    ['gantry', 'around a crane'],
  ];
  for (let ring = 0; ring < 24 && tall.some(([, name]) => wanted(name)); ring++) {
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const tile = world.cutter.cut(i, j);
        for (const it of tile.items) {
          const kind = tall.find(([k]) => k === it.arch.key);
          if (kind && wanted(kind[1])) add(kind[1], round({ arch: it.arch, x: it.x, z: it.z, sx: it.sx, sz: it.sz, qy: Math.sin(it.yaw / 2), qw: Math.cos(it.yaw / 2) } as Obj, 1.8));
        }
      }
    }
  }
  const { macro } = world.plan;
  for (let i = -5; i <= 5 && wanted('over a bridge'); i++) {
    for (let j = -5; j <= 5; j++) {
      const l = macro.link(i, j, false);
      if (l.river < 0) continue;
      const [x, z] = macro.at(l, l.river);
      // Along the river as well as across it: rails, railings and the banks.
      add('over a bridge', [x! - 25, z!, x! + 25, z!, x!, z! - 25, x!, z! + 25]);
      break;
    }
  }
  const cross = (name: string, { x, z }: { x: number; z: number }): void => add(name, [x - 25, z, x + 25, z, x, z - 25, x, z + 25]);
  // It takes a while to find them, so that only one of the cities has them.
  if (seed === 7) {
    cross('on a mountain', mountain(seed));
    cross('town on a hill', hillTown(seed));
  }
  return { world, walks: out };
}
