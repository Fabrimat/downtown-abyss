/**
 * Rails as they lie on the ground: none of them ends loose, all of them have sleepers, and two
 * tracks only come together at a switch. More cities with SURVEY=100.
 */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Painter, paintRails } from '../src/sim/plan/ground';
import type { Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { apart, buffer } from '../src/sim/plan/rails';
import { along } from '../src/sim/plan/shape';
import { RAMP, aside, courses, furnish } from '../src/sim/plan/yards';

const SEEDS = [1, 7, 11, 31, 334, 1234, ...Array.from({ length: Number(process.env['SURVEY'] ?? 6) }, (_, k) => 3000 + k)];
const RAIL = 0xd8dbe0;
const SLEEPER = 0x6a5444;
/** Metres in which another rail has to go on, and a buffer stop has to stand. */
const JOINT = 0.3;
const STOP = 1.6;

type Point = [number, number];

/** What is near a place, without looking at everything. */
class Grid<T> {
  private readonly cells = new Map<string, T[]>();
  constructor(private readonly size: number) {}
  add(x: number, z: number, v: T): void {
    const key = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`;
    const cell = this.cells.get(key);
    if (cell) cell.push(v);
    else this.cells.set(key, [v]);
  }
  near(x: number, z: number): T[] {
    const i = Math.floor(x / this.size);
    const j = Math.floor(z / this.size);
    return [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => this.cells.get(`${i + a},${j + b}`) ?? []));
  }
}

/** The painted pieces of a line, each as its corners in world coordinates. */
function painted(plan: Plan, l: Line): { rails: Point[][]; sleepers: Point[][] } {
  const x0 = Math.min(l.a.x, l.b.x) - 600;
  const z0 = Math.min(l.a.z, l.b.z) - 600;
  const g = new Painter(x0, z0, 3000);
  const a = buffer(plan, l, l.a);
  const b = buffer(plan, l, l.b);
  paintRails(g, l, (s) => apart(l, s, a, b));
  const rails: Point[][] = [];
  const sleepers: Point[][] = [];
  const p = g.polys;
  for (let q = 0; q < p.length; q += 5 + p[q]! * 2) {
    const to = p[q + 3] === RAIL ? rails : p[q + 3] === SLEEPER ? sleepers : null;
    to?.push(Array.from({ length: p[q]! }, (_, k) => [p[q + 5 + k * 2]! + x0, p[q + 6 + k * 2]! + z0]));
  }
  return { rails, sleepers };
}

/** The middle line of a rail, from one of its ends to the other. */
function axis(c: Point[]): [Point, Point] {
  const mid = (i: number, j: number): Point => [(c[i]![0] + c[j]![0]) / 2, (c[i]![1] + c[j]![1]) / 2];
  const wide = Math.hypot(c[0]![0] - c[1]![0], c[0]![1] - c[1]![1]);
  const next = Math.hypot(c[1]![0] - c[2]![0], c[1]![1] - c[2]![1]);
  return wide < next ? [mid(0, 1), mid(2, 3)] : [mid(1, 2), mid(3, 0)];
}

function distance([x, z]: Point, [[ax, az], [bx, bz]]: [Point, Point]): number {
  const ux = bx - ax;
  const uz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
  return Math.hypot(ax + ux * t - x, az + uz * t - z);
}

/** Does this place lie on a sleeper, or between two that follow each other? */
function carried([x, z]: Point, c: Point[]): boolean {
  const [ax, az] = c[0]!;
  let long = 0;
  let ux = 0;
  let uz = 0;
  for (const k of [1, 3]) {
    const d = Math.hypot(c[k]![0] - ax, c[k]![1] - az);
    if (d > long) [long, ux, uz] = [d, (c[k]![0] - ax) / d, (c[k]![1] - az) / d];
  }
  const mx = x - (c[0]![0] + c[2]![0]) / 2;
  const mz = z - (c[0]![1] + c[2]![1]) / 2;
  return Math.abs(mx * ux + mz * uz) < long / 2 && Math.abs(mx * uz - mz * ux) < 1;
}

test('no rail ends loose, and sleepers lie under all of them', () => {
  const bad: string[] = [];
  let ends = 0;
  let yards = 0;
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    const faces = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => plan.face(i, j)));
    const lines = new Map<number, Line>();
    for (const f of faces) for (const l of plan.lines(f)) if (l.kind === 'rail') lines.set(l.id, l);
    const rails = new Grid<{ axis: [Point, Point] }>(8);
    const sleepers = new Grid<Point[]>(4);
    const stops: Point[] = [];
    const all: { at: string; axis: [Point, Point] }[] = [];
    const known = new Set([...lines.values()].flatMap((l) => [l.a, l.b]));
    for (const l of lines.values()) {
      const at = `seed ${seed}, ${l.layout ? `station ${l.layout.end}` : 'line'}`;
      if (l.layout) yards++;
      const p = painted(plan, l);
      for (const r of p.rails) {
        const a = axis(r);
        const piece = { axis: a };
        all.push({ at, axis: a });
        const n = Math.max(1, Math.ceil(Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]) / 6));
        for (let k = 0; k <= n; k++) rails.add(a[0][0] + ((a[1][0] - a[0][0]) * k) / n, a[0][1] + ((a[1][1] - a[0][1]) * k) / n, piece);
      }
      for (const s of p.sleepers) sleepers.add((s[0]![0] + s[2]![0]) / 2, (s[0]![1] + s[2]![1]) / 2, s);
      if (l.layout) for (const it of furnish(l, seed)) if (it.arch === ARCH.buffers) stops.push([it.x, it.z]);
    }
    // At the end of a line without a large station the buffers stand on the last metre of it. Where a line leaves the part that is looked at, its next one is missing.
    for (const n of known) if (n.lines.filter((l) => l.kind === 'rail').length === 1 && !n.lines.some((l) => l.layout?.end)) stops.push([n.x, n.z]);
    const outside = [...known].filter((n) => n.lines.some((l) => l.kind === 'rail' && !lines.has(l.id)) || n.lines.every((l) => l.left === null || l.right === null));
    for (const { at, axis: a } of all) {
      const own = (o: { axis: [Point, Point] }): boolean => o.axis === a;
      for (const e of a) {
        if (outside.some((n) => Math.hypot(n.x - e[0], n.z - e[1]) < 5)) continue;
        if (rails.near(...e).some((o) => !own(o) && distance(e, o.axis) < JOINT)) continue;
        ends++;
        if (!stops.some((s) => Math.hypot(s[0] - e[0], s[1] - e[1]) < STOP)) bad.push(`${at}: a loose end at ${e.map((v) => v.toFixed(1)).join()}`);
      }
      const n = Math.ceil(Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]) / 0.5);
      for (let k = 0; k < n; k++) {
        const x = a[0][0] + ((a[1][0] - a[0][0]) * (k + 0.5)) / n;
        const z = a[0][1] + ((a[1][1] - a[0][1]) * (k + 0.5)) / n;
        if (!sleepers.near(x, z).some((s) => carried([x, z], s))) bad.push(`${at}: no sleeper at ${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
  }
  expect(bad.slice(0, 40)).toEqual([]);
  expect(ends).toBeGreaterThan(40);
  expect(yards).toBeGreaterThan(20);
}, 240_000);

test('tracks part and meet at switches only, in smooth curves', () => {
  const bad = new Set<string>();
  const kinds = new Set<string>();
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    for (const [i, j] of [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b] as const))) {
      for (const l of plan.lines(plan.face(i, j))) {
        const y = l.layout;
        if (!y) continue;
        kinds.add(`${y.end} ${y.house}`);
        const at = `seed ${seed}, station ${y.end}`;
        const tracks = courses(l);
        const off = (k: number, s: number): number => aside(l, tracks[k]!.lane, s, tracks[k]!.dir);
        const within = (k: number, s: number): boolean => s >= tracks[k]!.from && s <= tracks[k]!.to;
        for (let s = 0; s < l.length; s += 0.5) {
          // The switches lie at the ends that the trains come in from.
          const left = y.end > 0 ? s : y.end < 0 ? l.length - s : Math.min(s, l.length - s);
          for (const [k, c] of tracks.entries()) {
            if (!within(k, s) || !within(k, s + 0.5)) continue;
            // Nowhere sharper than on the way over all the switches of a terminal, which the trains take.
            const slope = off(k, s + 0.5) - off(k, s);
            if (Math.abs(slope) > 0.5 * 0.38) bad.add(`${at}: a track swings aside too fast`);
            if (within(k, s + 1) && Math.abs(off(k, s + 1) - off(k, s + 0.5) - slope) > 0.25 / 34) bad.add(`${at}: a corner in a track`);
            for (let o = 0; o < k; o++) {
              if (!within(o, s)) continue;
              const gap = Math.abs(off(k, s) - off(o, s));
              if (left > RAMP * (c.lane?.base ? 1.6 : 1) && gap < 4) bad.add(`${at}: two tracks overlap at ${s}`);
              // A siding leaves to one side, and never comes back over the track it left.
              if (c.lane?.base && Math.abs(off(k, s)) < Math.abs(off(o, s)) - 0.001) bad.add(`${at}: a siding crosses the next track`);
            }
          }
        }
        // Whatever begins or ends within the stretch does so on another track, in its direction, or at buffers.
        const stops = furnish(l, seed).filter((it) => it.arch === ARCH.buffers);
        for (const [k, c] of tracks.entries()) {
          for (const s of [c.from, c.to]) {
            if (s === 0 || s === l.length) continue;
            const joins = tracks.some((o, n) => n !== k && s > o.from && s < o.to && Math.abs(off(n, s) - off(k, s)) < 0.01 && Math.abs(off(n, s + 0.5) - off(n, s - 0.5) - off(k, s + 0.5) + off(k, s - 0.5)) < 0.01);
            const [x, z, dx, dz] = along(l.pts, s);
            if (!joins && !stops.some((it) => Math.hypot(it.x - x + dz * off(k, s), it.z - z - dx * off(k, s)) < 1)) bad.add(`${at}: a track that ends in nothing at ${s.toFixed(1)}`);
          }
        }
      }
    }
  }
  expect([...bad].slice(0, 40)).toEqual([]);
  expect(kinds.size).toBe(6);
}, 240_000);
