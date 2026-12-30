/**
 * Makes the surroundings of a real city for the map that one opens in the game: what lies beyond the border, in few and
 * simple shapes. Nobody ever plays there.
 *
 *   node tools/cities/around.ts <recipe.json> <osm.json> <terrain.tif> <out.json>
 *
 * The files are of the same kind as those of convert.ts, for a wider area. Of the recipe only `origin`, `name`,
 * `heights` and `surroundings` matter. The city itself is in it as well, so that it still fits when more of it can be played in.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { area2, dist, lengthOf, simplify, type XZ } from './graph.ts';
import { frame, type Thing } from './place.ts';

interface Recipe {
  name: string;
  origin: [number, number];
  heights: string;
  surroundings: {
    /** Two opposite corners. */
    box: [[number, number], [number, number]];
    /** Metres that a number stands for, and along the side of a square in which woods and houses are counted. */
    unit: number;
    cell: number;
    /** Metres between two lines of the same height. 0 for none. */
    rise: number;
  };
}

const [recipeFile, osmFile, terrainFile, outFile] = process.argv.slice(2);
if (!recipeFile || !osmFile || !terrainFile || !outFile) throw new Error('around.ts <recipe.json> <osm.json> <terrain.tif> <out.json>');
const recipe = JSON.parse(readFileSync(recipeFile, 'utf8')) as Recipe;
const osm = JSON.parse(readFileSync(osmFile, 'utf8')) as { elements: Thing[]; osm3s: { timestamp_osm_base: string } };
const { local, line, terrain } = frame(recipe.origin);
const { box, unit, cell, rise } = recipe.surroundings;

const corners = [local(...box[0]), local(...box[1])] as const;
const [w, e] = [Math.min(corners[0][0], corners[1][0]), Math.max(corners[0][0], corners[1][0])];
const [n, s] = [Math.min(corners[0][1], corners[1][1]), Math.max(corners[0][1], corners[1][1])];
const within = ([x, z]: XZ): boolean => x >= w && x <= e && z >= n && z <= s;

/** Where a line leaves the box or comes into it, between a place in it and one outside. */
function brim(a: XZ, b: XZ): XZ {
  let [lo, hi] = [0, 1];
  const at = (t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let k = 0; k < 40; k++) {
    const t = (lo + hi) / 2;
    if (within(at(t))) lo = t;
    else hi = t;
  }
  return at(lo);
}

/** The parts of a line in the box. */
function clip(p: readonly XZ[]): XZ[][] {
  const out: XZ[][] = [];
  let now: XZ[] = [];
  p.forEach((q, k) => {
    const before = p[k - 1];
    if (within(q)) {
      if (now.length === 0 && before) now.push(brim(q, before));
      now.push(q);
    } else if (now.length > 0) {
      now.push(brim(before!, q));
      out.push(now);
      now = [];
    }
  });
  if (now.length > 0) out.push(now);
  return out.filter((q) => q.length > 1);
}

/** Joins lines that go on from one another. */
function join(lines: XZ[][]): XZ[][] {
  const out: XZ[][] = [];
  const left = new Set(lines);
  const starts = new Map<string, XZ[][]>();
  const key = (q: XZ): string => q.map((v) => v.toFixed(1)).join();
  for (const l of lines) starts.set(key(l[0]!), [...(starts.get(key(l[0]!)) ?? []), l]);
  // Those that nothing leads to come first, then what goes in circles.
  const ends = new Set(lines.map((l) => key(l[l.length - 1]!)));
  for (const l of [...lines.filter((q) => !ends.has(key(q[0]!))), ...lines]) {
    if (!left.delete(l)) continue;
    const now = [...l];
    for (;;) {
      const next = starts.get(key(now[now.length - 1]!))?.find((q) => left.has(q));
      if (!next) break;
      left.delete(next);
      now.push(...next.slice(1));
    }
    out.push(now);
  }
  return out;
}

/** The land: the coast of the map has it on the left. What leaves the box goes on along its sides. */
function land(): XZ[][] | null {
  const coasts = join(osm.elements.filter((q) => q.tags?.['natural'] === 'coastline' && q.geometry).map((q) => line(q.geometry)));
  const parts = coasts.flatMap(clip);
  if (parts.length === 0) return null;
  const [wide, deep] = [e - w, s - n];
  /** How far along the sides a place is, against the clock from the corner in the south east. */
  const along = ([x, z]: XZ): number => {
    const d = [Math.abs(x - e), Math.abs(z - n), Math.abs(x - w), Math.abs(z - s)];
    const side = d.indexOf(Math.min(...d));
    return side === 0 ? s - z : side === 1 ? deep + e - x : side === 2 ? deep + wide + z - n : deep * 2 + wide + x - w;
  };
  const all = 2 * (wide + deep);
  const edge: [number, XZ][] = [[deep, [e, n]], [deep + wide, [w, n]], [2 * deep + wide, [w, s]], [all, [e, s]]];
  const closed = parts.filter((p) => dist(p[0]!, p[p.length - 1]!) < 1);
  const open = new Set(parts.filter((p) => !closed.includes(p)));
  while (open.size > 0) {
    const [first] = open as Iterable<XZ[]> as [XZ[]];
    const ring: XZ[] = [];
    let now = first;
    for (;;) {
      open.delete(now);
      ring.push(...now);
      const from = along(now[now.length - 1]!);
      const ahead = (at: number): number => (at - from + all) % all;
      const next = [first, ...open].sort((a, b) => ahead(along(a[0]!)) - ahead(along(b[0]!)))[0]!;
      const to = ahead(along(next[0]!));
      ring.push(...edge.filter(([at]) => ahead(at) < to).sort((a, b) => ahead(a[0]) - ahead(b[0])).map(([, q]) => q));
      if (next === first) break;
      now = next;
    }
    closed.push(ring);
  }
  return closed;
}

/** Numbers on a grid over the box, with an empty rim. */
class Field {
  readonly wide = Math.ceil((e - w) / cell) + 3;
  readonly high = Math.ceil((s - n) / cell) + 3;
  readonly v = new Float32Array(this.wide * this.high);

  x(i: number): number {
    return w + (i - 1) * cell;
  }
  z(j: number): number {
    return n + (j - 1) * cell;
  }
  at(i: number, j: number): number {
    return this.v[j * this.wide + i] ?? 0;
  }

  /** Marks what lies in some rings: whatever is in an even number of them is not. */
  fill(rings: XZ[][]): void {
    const all = rings.flatMap((p) => p.map((q, k) => [q, p[(k + 1) % p.length]!] as const));
    if (all.length === 0) return;
    const [top, low] = [Math.min(...all.map(([q]) => q[1])), Math.max(...all.map(([q]) => q[1]))];
    // What is smaller than a square counts at its middle.
    const [mx, mz] = [all.reduce((t, [q]) => t + q[0], 0) / all.length, (top + low) / 2];
    if (within([mx, mz]) && low - top < cell) this.v[Math.round((mz - n) / cell + 1) * this.wide + Math.round((mx - w) / cell + 1)] = 1;
    for (let j = Math.max(1, Math.ceil((top - n) / cell + 1)); j < this.high - 1 && this.z(j) <= low; j++) {
      const z = this.z(j);
      const cuts = all.flatMap(([a, b]) => (a[1] > z !== b[1] > z ? [a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])] : [])).sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.max(1, Math.ceil((cuts[k]! - w) / cell + 1)); i < this.wide - 1 && this.x(i) <= cuts[k + 1]!; i++) this.v[j * this.wide + i] = 1;
    }
  }

  /** Every number becomes the mean of those around it. */
  soften(): this {
    const old = this.v.slice();
    for (let j = 1; j < this.high - 1; j++) for (let i = 1; i < this.wide - 1; i++) {
      let sum = 0;
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) sum += old[(j + q) * this.wide + i + p]! * (p && q ? 1 : p || q ? 2 : 4);
      this.v[j * this.wide + i] = sum / 16;
    }
    return this;
  }

  /** The lines where the field has this value. */
  level(h: number): XZ[][] {
    const pieces: XZ[][] = [];
    const point = (i: number, j: number, p: number, q: number): XZ => {
      const [a, b] = [this.at(i, j), this.at(p, q)];
      const t = (h - a) / (b - a);
      return [this.x(i) + (p - i) * cell * t, this.z(j) + (q - j) * cell * t];
    };
    for (let j = 0; j + 1 < this.high; j++) for (let i = 0; i + 1 < this.wide; i++) {
      const c = [this.at(i, j) >= h, this.at(i + 1, j) >= h, this.at(i + 1, j + 1) >= h, this.at(i, j + 1) >= h];
      const of = c.reduce((t, v, k) => t + (v ? 1 << k : 0), 0);
      if (of === 0 || of === 15) continue;
      // Always from the smaller corner, so that two squares find the same place.
      const side = [(): XZ => point(i, j, i + 1, j), (): XZ => point(i + 1, j, i + 1, j + 1), (): XZ => point(i, j + 1, i + 1, j + 1), (): XZ => point(i, j, i, j + 1)];
      // With what is higher on the right hand side.
      const cuts: Record<number, [number, number][]> = { 1: [[0, 3]], 2: [[1, 0]], 3: [[1, 3]], 4: [[2, 1]], 5: [[0, 3], [2, 1]], 6: [[2, 0]], 7: [[2, 3]], 8: [[3, 2]], 9: [[0, 2]], 10: [[1, 0], [3, 2]], 11: [[1, 2]], 12: [[3, 1]], 13: [[0, 1]], 14: [[3, 0]] };
      for (const [a, b] of cuts[of]!) pieces.push([side[a]!(), side[b]!()]);
    }
    return join(pieces.filter(([a, b]) => dist(a!, b!) > 0.05));
  }
}

const tags = (q: Thing): Record<string, string> => q.tags ?? {};
const rings = (q: Thing): XZ[][] => (q.type === 'way' ? [line(q.geometry)] : join((q.members ?? []).filter((m) => m.type === 'way').map((m) => line(m.geometry)))).filter((p) => p.length > 2);
function field(want: (q: Thing) => boolean): Field {
  const f = new Field();
  for (const q of osm.elements) if (q.type !== 'node' && want(q)) f.fill(rings(q));
  return f;
}

const fine = (p: XZ[]): XZ[] => simplify(p, unit * 1.2);
/** Whole numbers: the first corner, then how far it is to each next one. */
function pack(p: readonly XZ[]): number[] {
  const out: number[] = [];
  let [x, z] = [0, 0];
  for (const [u, v] of p) {
    const [a, b] = [Math.round(u / unit), Math.round(v / unit)];
    if (out.length > 0 && a === x && b === z) continue;
    out.push(a - x, b - z);
    [x, z] = [a, b];
  }
  return out;
}
const shapes = (f: Field, least: number): number[][] => f.soften().level(0.5).filter((p) => Math.abs(area2(p)) / 2 > least).map((p) => pack(simplify(p, cell / 5))).filter((p) => p.length > 6);

const BUILT = /^(residential|industrial|commercial|retail)$/;
const CLASS: Record<string, number> = { motorway: 0, trunk: 0, primary: 1, secondary: 1, tertiary: 2 };
const least = (cell * 2) ** 2;
const roads = [0, 1, 2].flatMap((k) => join(osm.elements.filter((q) => q.type === 'way' && CLASS[tags(q)['highway'] ?? ''] === k && tags(q)['area'] !== 'yes').map((q) => line(q.geometry)))
  .flatMap(clip).filter((p) => lengthOf(p) > cell * 1.5).map((p) => [k, ...pack(simplify(p, unit * 2))]));
const rails = join(osm.elements.filter((q) => q.type === 'way' && tags(q)['railway'] === 'rail' && !tags(q)['service'] && tags(q)['tunnel'] !== 'yes').map((q) => line(q.geometry))).flatMap(clip).filter((p) => lengthOf(p) > cell * 3).map((p) => pack(simplify(p, unit * 2)));

const hills: number[][] = [];
if (rise > 0) {
  const height = terrain(terrainFile);
  const f = new Field();
  for (let j = 0; j < f.high; j++) for (let i = 0; i < f.wide; i++) f.v[j * f.wide + i] = height(f.x(i), f.z(j));
  f.soften().soften();
  const top = f.v.reduce((a, b) => Math.max(a, b), 0);
  for (let h = rise; h < top; h += rise) hills.push(...f.level(h).filter((p) => lengthOf(p) > cell * 14).map((p) => pack(simplify(p, cell / 3))));
}

const out = {
  notice: `Contains information from OpenStreetMap (${osm.osm3s.timestamp_osm_base.slice(0, 10)}), © OpenStreetMap contributors, made available under the Open Database License (ODbL) 1.0, openstreetmap.org/copyright. Heights: ${recipe.heights}, modified.`,
  name: recipe.name,
  unit,
  land: land()?.filter((p) => Math.abs(area2(p)) / 2 > least).map((p) => pack(fine(p))) ?? null,
  built: shapes(field((q) => BUILT.test(tags(q)['landuse'] ?? '') || tags(q)['building'] !== undefined), least),
  green: shapes(field((q) => tags(q)['landuse'] === 'forest' || /^(wood|scrub)$/.test(tags(q)['natural'] ?? '') || tags(q)['leisure'] === 'park'), least),
  water: osm.elements.filter((q) => q.type !== 'node' && tags(q)['natural'] === 'water').flatMap(rings).filter((p) => p.some(within) && Math.abs(area2(p)) / 2 > least / 2).map((p) => pack(fine(p))),
  hills,
  roads,
  rails,
};
writeFileSync(outFile, JSON.stringify(out) + '\n');
console.log(Object.entries(out).map(([k, v]) => (Array.isArray(v) ? `${v.length} ${k} (${JSON.stringify(v).length})` : '')).filter(Boolean).join(', '), `box ${[w, n, e, s].map(Math.round).join()}`);
