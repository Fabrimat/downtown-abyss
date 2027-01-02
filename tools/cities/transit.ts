/**
 * Lays the line of a tram into the streets of a real city. Runs after `convert.ts`, on the files that it has written.
 *
 *   node tools/cities/transit.ts <recipe.json> <tram.json> <city.json> [<corrections.json>]
 *
 * `tram.json` is an answer of the Overpass API with `out body geom`: the relations of the line, one for each direction, with
 * their stops, and the ways with its tracks. The tracks do not become lines of their own. They run in the middle of the
 * streets that lie closest to them, all the way from one end of the map to the other. Sharp corners inside these streets
 * are rounded. Nothing depends on chance.
 *
 * `corrections.json` has what somebody who knows the place says about stops: where one is now, and which have no roof. It wins over the map, also over a newer one.
 * It also says which large stations have a building of the map, see `stations` in parts.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { away, dist, type XZ } from './graph.ts';
import { frame, type Thing } from './place.ts';

/** Metres between the tracks and a street that they may run in, and how much a metre beside it counts. */
const NEAR = 30;
const ASIDE = 8;
/** Metres from the tracks to a junction where the line can begin or end, and to a street beside a square that takes its stop. */
const REACH = 60;
/** Metres of tracks without a street that may be left at the end, and between two pieces of the tracks. */
const GAP = 60;
/** Metres of straight street that a stop needs on each side of its middle, the junction included. */
const ROOM = 22;
/** The same among people on foot, where only other footways join: the tram itself has to fit. */
const AFOOT = 14;
/** Metres from the middle of the rails that trees and things keep free. A tram reaches about 3 m. */
const CLEAR = 3.4;
/** Half of the width from which on a street has room for a strip of the tram, see `HALF.strip` in profile.ts. */
const STRIP = 7;

/** Corners of more degrees than this are rounded for the rails, with this radius in metres if there is room, but never cut by more metres than this. */
const SHARP = 6;
const RADIUS = 25;
const CUT = 3;

type Way = 'own' | 'shared' | 'foot';
interface Sheet {
  tram?: string;
  nodes: number[];
  lines: [kind: string, a: number, b: number, half: number, ...between: number[]][];
  numbers?: { nodes: number[]; lines: number[] };
  foot?: number[];
  /** Trees as x and z in turn, things as four numbers each with x and z in the middle. */
  blocks?: { trees?: number[]; things?: number[] }[];
  rails?: [line: number, way: Way][];
  halts?: [line: number, side: number, s: number, name: string, open?: 1][];
  stations?: [line: number, house: 1 | -1, street: number, s: number, name: string, own?: { wall: number; door: [x: number, z: number] }][];
  sheets?: { list: unknown[] };
}
interface Street {
  n: number;
  a: number;
  b: number;
  pts: XZ[];
  length: number;
  way: Way;
}
/** A stop that was moved: the one of the map with this name is left out, and a new one stands here, in latitude and longitude. */
interface Moved {
  stop: string;
  why: string;
  date: string;
  name: string;
  at: [number, number];
}
interface Relation extends Thing {
  members: { type: string; ref: number; role: string; geometry?: { lat: number; lon: number }[] }[];
}

const [recipeFile, tramFile, cityFile, correctionsFile] = process.argv.slice(2);
if (!recipeFile || !tramFile || !cityFile) throw new Error('usage: transit.ts <recipe.json> <tram.json> <city.json> [<corrections.json>]');
const read = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const { local, line } = frame(read<{ origin: [number, number] }>(recipeFile).origin);
const things = read<{ elements: Thing[] }>(tramFile).elements;

const { stops: moved, open, buildings } = correctionsFile ? read<{ stops: Moved[]; open: { stop: string; shelter?: boolean }[]; buildings: { station: string; wall: number; door: [number, number] }[] }>(correctionsFile) : { stops: [], open: [], buildings: [] };
/** Stops without a shelter. */
// A stop without a roof may be given a light one in its entry, with `shelter`.
const bare = new Set(open.filter((o) => !o.shelter).map((o) => o.stop));
for (const { stop } of [...moved, ...open]) if (!things.some((t) => t.type === 'node' && t.tags?.['name'] === stop)) throw new Error(`the map has no stop ${stop} to correct`);

const files = [cityFile];
const sheets = [read<Sheet>(cityFile)];
sheets[0]!.sheets?.list.forEach((_, k) => {
  files.push(cityFile.replace(/\.json$/, `_${k}.json`));
  sheets.push(read<Sheet>(files[files.length - 1]!));
});

/** All streets of the city, by their number. */
const streets = new Map<number, Street>();
for (const s of sheets) {
  const at = (k: number): XZ => [s.nodes[k * 2]!, s.nodes[k * 2 + 1]!];
  s.lines.forEach(([kind, a, b, half, ...between], k) => {
    const n = s.numbers?.lines[k] ?? k;
    if (kind !== 'street' || streets.has(n)) return;
    const pts = [at(a)];
    for (let q = 0; q < between.length; q += 2) pts.push([between[q]!, between[q + 1]!]);
    pts.push(at(b));
    const length = pts.reduce((sum, p, q) => (q > 0 ? sum + dist(pts[q - 1]!, p) : 0), 0);
    streets.set(n, { n, a: s.numbers?.nodes[a] ?? a, b: s.numbers?.nodes[b] ?? b, pts, length, way: s.foot?.includes(k) ? 'foot' : half >= STRIP ? 'own' : 'shared' });
  });
}

const routes = things.filter((t): t is Relation => t.type === 'relation' && t.tags?.['route'] === 'tram');
if (routes.length !== 2) throw new Error(`there should be one relation for each direction, and there are ${routes.length}`);
const nodes = new Map(things.filter((t) => t.type === 'node').map((t) => [t.id, t]));
const stopsOf = (r: Relation): Thing[] => r.members.flatMap(({ type, ref, role }) => (type === 'node' && role.startsWith('stop') ? nodes.get(ref) ?? [] : []));
/** One way out of pieces: at every step the piece that lies closest to one of its ends. Stops if there is a gap. */
function joined(pieces: XZ[][]): XZ[] {
  const [way, ...left] = pieces.sort((a, b) => b.length - a.length);
  if (!way) throw new Error('a relation without tracks');
  while (left.length > 0) {
    const ends = left.flatMap((p, k) => [false, true].flatMap((front) => [false, true].map((turned) => {
      const own = turned ? [...p].reverse() : p;
      return { k, front, own, gap: front ? dist(own[own.length - 1]!, way[0]!) : dist(way[way.length - 1]!, own[0]!) };
    }))).sort((a, b) => a.gap - b.gap);
    const { k, front, own, gap } = ends[0]!;
    if (gap > GAP) throw new Error(`a gap of ${Math.round(gap)} m in the tracks at ${(front ? way[0]! : way[way.length - 1]!).map(Math.round).join()}`);
    if (front) way.unshift(...own);
    else way.push(...own);
    left.splice(k, 1);
  }
  return way;
}
/** The tracks of each direction, in the order in which its trams pass the stops. */
const tracks = routes.map((r) => {
  const way = joined(r.members.filter((m) => m.type === 'way' && m.role === '').map((m) => line(m.geometry)));
  const stops = stopsOf(r);
  const [from, to] = [stops[0]!, stops[stops.length - 1]!].map((n) => along(way, local(n.lat!, n.lon!)));
  return from! < to! ? way : [...way].reverse();
});

/** Metres between a street and the closer one of the tracks, on average. */
function beside({ pts }: Street): number {
  let [sum, n] = [0, 0];
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1]!, pts[k]!];
    const steps = Math.max(1, Math.ceil(dist(a, b) / 6));
    for (let q = 0; q <= steps; q++, n++) sum += Math.min(...tracks.map((t) => away(t, a[0] + ((b[0] - a[0]) * q) / steps, a[1] + ((b[1] - a[1]) * q) / steps)));
  }
  return sum / n;
}

/** The streets at each node that the tracks could run in. */
const graph = new Map<number, { street: Street; to: number; cost: number }[]>();
const where = new Map<number, XZ>();
for (const street of streets.values()) {
  const off = beside(street);
  if (off > NEAR) continue;
  const cost = street.length * (0.05 + (off / ASIDE) ** 2);
  for (const [from, to, p] of [[street.a, street.b, street.pts[0]!], [street.b, street.a, street.pts[street.pts.length - 1]!]] as const) {
    graph.set(from, [...(graph.get(from) ?? []), { street, to, cost }]);
    where.set(from, p);
  }
}

/** The nodes beside the tracks, in the order in which the first relation passes them. */
const passed = [...where].filter(([, p]) => away(tracks[0]!, ...p) < REACH).map(([n, p]) => ({ n, s: along(tracks[0]!, p) })).sort((a, b) => a.s - b.s || a.n - b.n);
if (passed.length < 2) throw new Error('the tracks pass no street');
const first = passed[0]!.n;

const cost = new Map([[first, 0]]);
const back = new Map<number, { street: Street; from: number }>();
const todo = new Set([first]);
while (todo.size > 0) {
  const at = [...todo].sort((a, b) => cost.get(a)! - cost.get(b)! || a - b)[0]!;
  todo.delete(at);
  for (const { street, to, cost: more } of graph.get(at) ?? []) {
    const c = cost.get(at)! + more;
    if (c >= (cost.get(to) ?? Infinity)) continue;
    cost.set(to, c);
    back.set(to, { street, from: at });
    todo.add(to);
  }
}
/** The last one that can be reached. If the streets go on much further there is a gap, and somebody has to close it. */
const reached = passed.filter(({ n }) => cost.has(n));
const { n: last, s: end } = reached[reached.length - 1]!;
if (passed[passed.length - 1]!.s - end > GAP) throw new Error(`no way for the tram: the streets beside its tracks end at ${where.get(last)!.map(Math.round).join()}`);
/** The streets of the line one after the other, and whether it runs along them or against them. */
const chain: { street: Street; dir: number }[] = [];
for (let at = last; at !== first;) {
  const { street, from } = back.get(at)!;
  chain.unshift({ street, dir: street.b === at ? 1 : -1 });
  at = from;
}

/** Metres along a street to the place on it that is closest. */
function along(pts: readonly XZ[], [x, z]: XZ): number {
  let [s, best, found] = [0, Infinity, 0];
  for (let k = 1; k < pts.length; k++) {
    const [[ax, az], [bx, bz]] = [pts[k - 1]!, pts[k]!];
    const long = dist(pts[k - 1]!, pts[k]!);
    const t = long > 0 ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / long ** 2)) : 0;
    const d = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
    if (d < best) [best, found] = [d, s + long * t];
    s += long;
  }
  return found;
}

/** A street with its corners rounded: an arc in the place of each, in steps that are too small to be rounded again. */
function rounded(pts: readonly XZ[]): XZ[] {
  const out: XZ[] = [pts[0]!];
  for (let k = 1; k < pts.length - 1; k++) {
    const [p, q, r] = [pts[k - 1]!, pts[k]!, pts[k + 1]!];
    const [d, e] = [dist(p, q), dist(q, r)];
    const [ux, uz, vx, vz] = [(q[0] - p[0]) / d, (q[1] - p[1]) / d, (r[0] - q[0]) / e, (r[1] - q[1]) / e];
    const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
    const half = Math.abs(turn) / 2;
    if (half * 360 <= SHARP * Math.PI) {
      out.push(q);
      continue;
    }
    const long = Math.min(RADIUS * Math.tan(half), (CUT / (1 / Math.cos(half) - 1)) * Math.tan(half), d * 0.48, e * 0.48);
    const radius = long / Math.tan(half);
    const [ax, az] = [q[0] - ux * long, q[1] - uz * long];
    const side = Math.sign(turn);
    const [cx, cz] = [ax - uz * radius * side, az + ux * radius * side];
    const steps = Math.ceil((half * 360) / Math.PI / (SHARP - 1));
    for (let n = 0; n <= steps; n++) {
      const [c, s] = [Math.cos((turn * n) / steps), Math.sin((turn * n) / steps)];
      const [x, z] = [ax - cx, az - cz];
      out.push([cx + x * c - z * s, cz + x * s + z * c].map((w) => Math.round(w * 100) / 100) as XZ);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}
for (const { street } of chain) {
  street.pts = rounded(street.pts);
  street.length = street.pts.reduce((sum, p, q) => (q > 0 ? sum + dist(street.pts[q - 1]!, p) : 0), 0);
}

const room = (street: Street): number => (street.way === 'foot' ? AFOOT : ROOM);
const halts = new Map<number, [side: number, s: number, name: string][]>();
routes.forEach((r, k) => {
  // The first relation runs along the chain and the second one against it.
  const way = k === 0 ? 1 : -1;
  for (const node of stopsOf(r)) {
    const instead = moved.find((m) => m.stop === node.tags?.['name']);
    const at = instead ? local(...instead.at) : local(node.lat!, node.lon!);
    const name = instead?.name ?? node.tags?.['name'] ?? '';
    const close = chain.filter(({ street }) => away(street.pts, ...at) < REACH);
    if (close.length === 0) {
      console.log(`${name} at ${at.map(Math.round).join()} is not on the line of the game`);
      continue;
    }
    // The closest street that is long enough. The stop moves along it until it is clear of the junctions.
    const fits = close.filter(({ street }) => street.length >= room(street) * 2).sort((a, b) => away(a.street.pts, ...at) - away(b.street.pts, ...at) || a.street.n - b.street.n)[0];
    if (!fits) {
      console.warn(`no room for the stop ${name} at ${at.map(Math.round).join()}`);
      continue;
    }
    const { street, dir } = fits;
    const side = way * dir;
    const own = halts.get(street.n) ?? [];
    if (own.some(([q]) => q === side)) console.warn(`${name} would be a second stop on its side of street ${street.n}`);
    else halts.set(street.n, [...own, [side, Math.round(10 * Math.min(street.length - room(street), Math.max(room(street), along(street.pts, at)))) / 10, name]]);
  }
});

for (const { station } of buildings) if (!sheets.some((s) => s.stations?.some(([, , , , name]) => name === station))) console.warn(`the map has no station ${station}, so its building is left out`);

const laid = new Map(chain.map(({ street }) => [street.n, street]));
const clear = (x: number, z: number): boolean => chain.every(({ street }) => away(street.pts, x, z) >= CLEAR);
let felled = 0;
/** What stands in the way of the tram is left out. Each has `size` numbers, x and z at `at`. */
const kept = (list: number[], size: number, at: number): number[] =>
  list.filter((_, i) => {
    const k = i - (i % size) + at;
    const stays = clear(list[k]!, list[k + 1]!);
    if (!stays && i % size === 0) felled++;
    return stays;
  });
sheets[0]!.tram = routes[0]!.tags?.['ref'] ?? '';
sheets.forEach((s, k) => {
  delete s.rails;
  delete s.halts;
  for (const block of s.blocks ?? []) {
    if (block.trees) block.trees = kept(block.trees, 2, 0);
    if (block.things) block.things = kept(block.things, 4, 1);
  }
  s.stations = s.stations?.map(([q, house, street, at, name]) => {
    const own = buildings.find((b) => b.station === name);
    return own ? [q, house, street, at, name, { wall: own.wall, door: own.door }] : [q, house, street, at, name];
  });
  const own = s.lines.flatMap((_, q) => (laid.has(s.numbers?.lines[q] ?? q) ? [q] : []));
  const number = (q: number): number => s.numbers?.lines[q] ?? q;
  if (own.length > 0) {
    s.rails = own.map((q) => [q, laid.get(number(q))!.way]);
    for (const q of own) {
      const [kind, a, b, half] = s.lines[q]!;
      s.lines[q] = [kind, a, b, half, ...laid.get(number(q))!.pts.slice(1, -1).flat()];
    }
    s.halts = own.flatMap((q) => (halts.get(number(q)) ?? []).map(([side, at, name]): NonNullable<Sheet['halts']>[number] => (bare.has(name) ? [q, side, at, name, 1] : [q, side, at, name])));
  }
  writeFileSync(files[k]!, JSON.stringify(s) + '\n');
});
const metres = chain.reduce((sum, { street }) => sum + street.length, 0);
console.log(`${felled} trees and things too close to the rails left out`);
console.log(`from ${where.get(first)!.map(Math.round).join()} to ${where.get(last)!.map(Math.round).join()}`);
console.log(`${chain.length} streets with ${Math.round(metres)} metres of rails and ${[...halts.values()].flat().length} stops`);
