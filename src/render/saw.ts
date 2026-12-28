/** Takes a finished model apart, see joints.ts. Knows nothing of the game, only of corners and planes. */
import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, type TypedArray } from 'three';
import { KIT, type Parts } from './geometry';
import type { Joint } from './joints';

/** All that a corner has, one attribute after the other, with its position first. */
type Corner = readonly number[];

interface Face {
  corners: readonly [Corner, Corner, Corner];
  /** 0 branches, 1 all year round, 2 leaves: they stay in this order, see `Parts`. */
  band: 0 | 1 | 2;
  /** On which side of the cut a new end lies, for its corners are right on it. */
  nudge?: readonly [axis: number, by: number];
}

export interface Piece {
  geometry: BufferGeometry;
  triangles: number;
  /** Its middle and half its size, in metres of the model. */
  mid: readonly [number, number, number];
  half: readonly [number, number, number];
  /** Only there on things that carry one of these kits. Empty when it is always there. */
  kits: readonly number[];
}

const AXES = ['x', 'y', 'z'] as const;
const EPS = 1e-4;
/** So many triangles are looked at in one step. */
const FEW = 60;
/** What it looks like inside. */
const INSIDE = 0.35;

const middle = (f: Face, k: number): number => (f.corners[0][k]! + f.corners[1][k]! + f.corners[2][k]!) / 3 + (f.nudge?.[0] === k ? f.nudge[1] : 0);
const blend = (a: Corner, b: Corner, t: number): Corner => a.map((v, k) => v + (b[k]! - v) * t);

/** The outline around points in a plane, each with its number, against the clock. */
function hull(points: readonly (readonly [u: number, v: number, n: number])[]): number[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: typeof sorted): typeof sorted => {
    const out: typeof sorted = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-6) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())].map((p) => p[2]);
}

interface Outline {
  points: Corner[];
  /** What it covers in the plane of the cut. */
  lo: [number, number];
  hi: [number, number];
}

/** Sorts what was cut into the shapes that it belongs to, so that two posts do not get one lid. */
function outlines(ends: readonly (readonly Corner[])[], u: number, v: number): Corner[][] {
  let found: Outline[] = [];
  for (const points of ends) {
    const [us, vs] = [points.map((p) => p[u]!), points.map((p) => p[v]!)];
    const one: Outline = { points: [...points], lo: [Math.min(...us), Math.min(...vs)], hi: [Math.max(...us), Math.max(...vs)] };
    for (let before = -1; before !== found.length; ) {
      before = found.length;
      found = found.filter((o) => {
        if ([0, 1].some((k) => o.lo[k]! > one.hi[k]! + 1e-3 || o.hi[k]! < one.lo[k]! - 1e-3)) return true;
        one.points.push(...o.points);
        for (const k of [0, 1] as const) [one.lo[k], one.hi[k]] = [Math.min(one.lo[k], o.lo[k]), Math.max(one.hi[k], o.hi[k])];
        return false;
      });
    }
    found.push(one);
  }
  return found.map((o) => o.points).filter((p) => p.length > 2);
}

/** In one go. */
export function saw(source: BufferGeometry, joints: readonly Joint[]): Piece[] {
  const steps = sawing(source, joints);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** In many small steps, so that it can be spread over several pictures. */
export function* sawing(source: BufferGeometry, joints: readonly Joint[]): Generator<undefined, Piece[]> {
  // Attributes of single things belong to whoever draws many of them.
  const names = Object.keys(source.attributes).filter((n) => !(source.getAttribute(n) instanceof InstancedBufferAttribute));
  names.sort((a, b) => Number(b === 'position') - Number(a === 'position'));
  const attributes = names.map((n) => source.getAttribute(n) as BufferAttribute);
  const at = (name: string): number => attributes.slice(0, names.indexOf(name)).reduce((s, a) => s + a.itemSize, 0);
  const [normal, colour, fx] = [at('normal'), at('color'), at('aFx')];
  const kitOf = (c: Corner): number => Math.floor(c[fx + 1]! / KIT);

  const parts = source.userData as Parts;
  const corner = (i: number): Corner => attributes.flatMap((a) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k)));
  let left: Face[] = [];
  for (let i = 0; i < attributes[0]!.count; i += 3) {
    left.push({ corners: [corner(i), corner(i + 1), corner(i + 2)], band: i < parts.cold ? 0 : i < parts.leaves ? 1 : 2 });
    if (i % (FEW * 3) === 0) yield;
  }

  /** Closes an outline. `up` is the side of the axis from which the lid can be seen. */
  const lid = (points: readonly Corner[], axis: number, up: 1 | -1, shade: number, own: boolean): Face[] => {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const ring = hull(points.map((p, n) => [p[u]!, p[v]!, n] as const)).map((n) => {
      const c = [...points[n]!];
      for (let k = 0; k < 3; k++) c[normal + k] = k === axis ? up : 0;
      for (let k = 0; k < 3; k++) c[colour + k] = (own ? points[0]! : c)[colour + k]! * shade;
      if (!own) c[fx] = 0;
      // No window, no lamp.
      c[fx + 1] = own ? kitOf(c) * KIT : 0;
      return c;
    });
    if (up < 0) ring.reverse();
    return ring.slice(2).map((c, k) => ({ corners: [ring[0]!, ring[k + 1]!, c], band: 1, nudge: [axis, -up * 0.01] }) as const);
  };

  /** Saws through whatever `touches`, and closes the ends on both sides. */
  const split = function* (axis: number, where: number, touches: (f: Face) => boolean): Generator<undefined, void> {
    const ends: Corner[][] = [];
    const out: Face[] = [];
    let n = 0;
    for (const f of left) {
      if (++n % (FEW * 4) === 0) yield;
      const d = f.corners.map((c) => c[axis]! - where);
      if (f.nudge?.[0] === axis || Math.min(...d) > -EPS || Math.max(...d) < EPS || !touches(f)) {
        out.push(f);
        continue;
      }
      // Kits and leaves come and go, and an end must not stay behind in the air.
      const solid = f.band < 2 && kitOf(f.corners[0]) === 0;
      const sides: [Corner[], Corner[]] = [[], []];
      const end: Corner[] = [];
      for (let k = 0; k < 3; k++) {
        const [a, b] = [f.corners[k]!, f.corners[(k + 1) % 3]!];
        const [da, db] = [d[k]!, d[(k + 1) % 3]!];
        if (da >= 0) sides[1].push(a);
        if (da <= 0) sides[0].push(a);
        if (da === 0) end.push(a);
        if (da * db >= 0) continue;
        const c = blend(a, b, da / (da - db));
        sides[0].push(c);
        sides[1].push(c);
        end.push(c);
      }
      if (solid) ends.push(end);
      for (const s of sides) for (let k = 2; k < s.length; k++) out.push({ ...f, corners: [s[0]!, s[k - 1]!, s[k]!] });
    }
    left = out;
    yield;
    for (const o of outlines(ends, (axis + 1) % 3, (axis + 2) % 3)) left.push(...lid(o, axis, 1, INSIDE, false), ...lid(o, axis, -1, INSIDE, false));
  };

  const pieces: Piece[] = [];
  const finish = function* (faces: Face[]): Generator<undefined, void> {
    if (faces.length === 0) return;
    faces.sort((a, b) => a.band - b.band);
    const all = faces.flatMap((f) => f.corners);
    const geometry = new BufferGeometry();
    let offset = 0;
    for (const [k, a] of attributes.entries()) {
      const array = new (a.array.constructor as new (n: number) => TypedArray)(all.length * a.itemSize);
      const copy = new BufferAttribute(array, a.itemSize, a.normalized);
      for (let i = 0; i < all.length; i++) {
        for (let n = 0; n < a.itemSize; n++) copy.setComponent(i, n, all[i]![offset + n]!);
        if (i % (FEW * 15) === FEW * 15 - 1) yield;
      }
      offset += a.itemSize;
      geometry.setAttribute(names[k]!, copy);
      yield;
    }
    const until = (band: number): number => faces.filter((f) => f.band <= band).length * 3;
    const kits = [...new Set(all.map(kitOf))].sort((a, b) => a - b);
    geometry.userData = { cold: until(0), leaves: until(1), kits: kits.some((k) => k > 0) } satisfies Parts;
    // What not all of them carry says nothing about the size, unless there is nothing else.
    const sure = kits[0] === 0 ? all.filter((c) => kitOf(c) === 0) : all;
    const range = [0, 1, 2].map((k) => sure.reduce(([lo, hi], c) => [Math.min(lo, c[k]!), Math.max(hi, c[k]!)] as const, [Infinity, -Infinity] as const));
    const [mid, half] = [range.map(([lo, hi]) => (lo + hi) / 2), range.map(([lo, hi]) => (hi - lo) / 2)];
    pieces.push({ geometry, triangles: faces.length, mid: mid as [number, number, number], half: half as [number, number, number], kits: kits[0] === 0 ? [] : kits });
  };

  for (const j of joints) {
    const bounds = AXES.map((k) => j[k] ?? ([-Infinity, Infinity] as const));
    const inside = (f: Face, k: number): boolean => middle(f, k) >= bounds[k]![0] && middle(f, k) <= bounds[k]![1];
    if (j.cut) {
      // Upright cuts first: a level one then ends where they are.
      const done: number[] = [];
      for (const axis of [2, 0, 1]) {
        const others = [0, 1, 2].filter((k) => k !== axis);
        const touches = (f: Face): boolean =>
          others.every((k) => {
            if (done.includes(k)) return inside(f, k);
            const c = f.corners.map((p) => p[k]!);
            return Math.max(...c) > bounds[k]![0] && Math.min(...c) < bounds[k]![1];
          });
        for (const where of bounds[axis]!) {
          if (!Number.isFinite(where)) continue;
          yield* split(axis, where, touches);
          yield;
        }
        done.push(axis);
      }
    }
    const mine: Face[] = [];
    const others: Face[] = [];
    for (const f of left) (inside(f, 0) && inside(f, 1) && inside(f, 2) && (!j.load || kitOf(f.corners[0]) > 0) ? mine : others).push(f);
    if (mine.length === 0) continue;
    left = others;
    if (j.floor) {
      // One for what is always there, and one for each kit.
      for (const kit of new Set(mine.map((f) => kitOf(f.corners[0])))) {
        const own = mine.filter((f) => f.band < 2 && kitOf(f.corners[0]) === kit).flatMap((f) => f.corners);
        const low = own.reduce((y, c) => Math.min(y, c[1]!), Infinity);
        const foot = own.filter((c) => c[1]! < low + 0.06);
        if (foot.length > 2) mine.push(...lid(foot, 1, -1, 0.6, true));
      }
    }
    yield;
    yield* finish(mine);
    yield;
  }
  yield* finish(left);
  return pieces;
}
