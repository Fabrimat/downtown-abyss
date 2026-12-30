/**
 * Lays the bus lines of a timetable into the streets of a real city. Runs after `transit.ts`, on the files that it has written.
 *
 *   node tools/cities/buses.ts <recipe.json> <folder of the timetable> <city.json> <lines.json> <timetable.json>
 *
 * The timetable is a folder in the GTFS form. `lines.json` names the lines that the game has, the most important one first.
 * Of each line and direction the most frequent way on a weekday is taken. It is followed along the streets that are close to
 * it and lead the same way. Where it runs through a street for people on foot, or where the map has no street, it goes
 * round by the next ones, or else it is interrupted. Both are reported. The city gets the streets of each line and the
 * streets with a stop. What comes from the timetable itself goes into a file of its own: the numbers of the lines, how
 * often they run, and the places of the stops.
 * Nothing depends on chance.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { away, dist, type XZ } from './graph.ts';
import { frame } from './place.ts';

/** Metres between two places on the way that are looked at, and from one of them to a street that it may be in. */
const STEP = 14;
const NEAR = 28;
/** So many metres beside the way count as much as one metre of detour, squared. */
const ASIDE = 6;
/** What it costs to be in a street that leads another way, and to turn round. */
const ACROSS = 14;
/** Metres of detour between two places that are still looked at. */
const DETOUR = 90;
/** Metres that a line may go round where it is interrupted. */
const ROUND = 450;
/** Streets that may be left out on each side of a gap. */
const LOOSE = 3;
/** A piece of a line that is shorter than this, in metres, is not worth a bus. */
const SHORT = 420;
/** Metres of street that a stop needs, the junctions included, and how far it may be moved along the way. */
const ROADSIDE = 44;
const MOVE = 70;

interface Sheet {
  nodes: number[];
  lines: [kind: string, a: number, b: number, half: number, ...between: number[]][];
  numbers?: { nodes: number[]; lines: number[] };
  foot?: number[];
  halts?: [line: number, side: number, s: number, name: string][];
  sheets?: { list: unknown[] };
  buses?: [line: number, ...legs: number[]][];
  stops?: [stop: number, line: number, side: number][];
}
interface Street {
  n: number;
  a: number;
  b: number;
  pts: XZ[];
  length: number;
}

const [recipeFile, folder, cityFile, linesFile, outFile] = process.argv.slice(2);
if (!recipeFile || !folder || !cityFile || !linesFile || !outFile) throw new Error('usage: buses.ts <recipe.json> <folder of the timetable> <city.json> <lines.json> <timetable.json>');
const read = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const { local } = frame(read<{ origin: [number, number] }>(recipeFile).origin);
const wanted = read<{ lines: string[] }>(linesFile).lines;

/** One table of the timetable. Some of its fields are in quotes. */
function table(name: string): Record<string, string>[] {
  const split = (row: string): string[] => [...row.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => (m[1]!.startsWith('"') ? m[1]!.slice(1, -1).replaceAll('""', '"') : m[1]!));
  const [head, ...rows] = readFileSync(`${folder}/${name}.txt`, 'utf8').replace(/^\ufeff/, '').split(/\r?\n/).filter((r) => r !== '');
  const keys = split(head!);
  return rows.map((r) => {
    const all = split(r);
    return Object.fromEntries(keys.map((k, n) => [k, all[n] ?? '']));
  });
}

const city = read<Sheet>(cityFile);
const sheets = [city, ...(city.sheets?.list ?? []).map((_, k) => read<Sheet>(cityFile.replace(/\.json$/, `_${k}.json`)))];
/** All streets that cars may use, by their number, and those of them where the tram stops. */
const streets = new Map<number, Street>();
const trams = new Set<number>();
for (const s of sheets) {
  const at = (k: number): XZ => [s.nodes[k * 2]!, s.nodes[k * 2 + 1]!];
  for (const [k] of s.halts ?? []) trams.add(s.numbers?.lines[k] ?? k);
  s.lines.forEach(([kind, a, b, , ...between], k) => {
    const n = s.numbers?.lines[k] ?? k;
    if (kind !== 'street' || streets.has(n) || s.foot?.includes(k)) return;
    const pts = [at(a)];
    for (let q = 0; q < between.length; q += 2) pts.push([between[q]!, between[q + 1]!]);
    pts.push(at(b));
    streets.set(n, { n, a: s.numbers?.nodes[a] ?? a, b: s.numbers?.nodes[b] ?? b, pts, length: pts.reduce((sum, p, q) => (q > 0 ? sum + dist(pts[q - 1]!, p) : 0), 0) });
  });
}
const arms = new Map<number, Street[]>();
for (const s of streets.values()) for (const n of [s.a, s.b]) arms.set(n, [...(arms.get(n) ?? []), s]);
/** Streets by squares, so that not all of them have to be measured for each place. */
const SQUARE = 64;
const squares = new Map<string, Street[]>();
for (const s of streets.values()) {
  const [xs, zs] = [s.pts.map((p) => p[0]), s.pts.map((p) => p[1])];
  const lo = (v: number[]): number => Math.floor((Math.min(...v) - NEAR) / SQUARE);
  const hi = (v: number[]): number => Math.floor((Math.max(...v) + NEAR) / SQUARE);
  for (let i = lo(xs); i <= hi(xs); i++) for (let j = lo(zs); j <= hi(zs); j++) squares.set(`${i} ${j}`, [...(squares.get(`${i} ${j}`) ?? []), s]);
}

/** The closest place on a street: metres from its beginning, metres beside it and its direction there. */
function closest({ pts }: Street, [x, z]: XZ): { s: number; off: number; dx: number; dz: number } {
  let best = { s: 0, off: Infinity, dx: 1, dz: 0 };
  let s = 0;
  for (let k = 1; k < pts.length; k++) {
    const [[ax, az], [bx, bz]] = [pts[k - 1]!, pts[k]!];
    const long = dist(pts[k - 1]!, pts[k]!) || 1;
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / long ** 2));
    const off = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
    if (off < best.off) best = { s: s + long * t, off, dx: (bx - ax) / long, dz: (bz - az) / long };
    s += long;
  }
  return best;
}

/** A place in the traffic: a street, the direction, and metres driven in it. */
interface Spot {
  street: Street;
  dir: number;
  s: number;
  cost: number;
  back: Spot | null;
  /** Streets between the last spot and this one, as numbers of legs. */
  via: number[];
}
const legOf = (s: Street, dir: number): number => (s.n + 1) * dir;

/** The shortest ways from a spot to all streets that begin less than `most` metres further on: metres to their beginning, and the streets before them. */
function reach({ street, dir, s }: Spot, most: number): Map<number, { far: number; via: number[] }> {
  const out = new Map<number, { far: number; via: number[] }>();
  const todo = [{ node: dir > 0 ? street.b : street.a, from: street, far: street.length - s, via: [] as number[] }];
  while (todo.length > 0) {
    todo.sort((p, q) => q.far - p.far);
    const { node, from, far, via } = todo.pop()!;
    if (far > most) continue;
    for (const next of arms.get(node) ?? []) {
      if (next === from) continue;
      const d = next.a === node ? 1 : -1;
      const leg = legOf(next, d);
      if ((out.get(leg)?.far ?? Infinity) <= far) continue;
      out.set(leg, { far, via });
      todo.push({ node: d > 0 ? next.b : next.a, from: next, far: far + next.length, via: [...via, leg] });
    }
  }
  return out;
}

/** Follows a way through the streets. Every piece is a chain of legs. Where there is no street it is interrupted. */
function follow(way: readonly XZ[]): { legs: number[]; from: XZ; to: XZ }[] {
  const places: XZ[] = [];
  for (let k = 1; k < way.length; k++) {
    const n = Math.max(1, Math.round(dist(way[k - 1]!, way[k]!) / STEP));
    for (let q = 0; q < n; q++) places.push([way[k - 1]![0] + ((way[k]![0] - way[k - 1]![0]) * q) / n, way[k - 1]![1] + ((way[k]![1] - way[k - 1]![1]) * q) / n]);
  }
  const out: { legs: number[]; from: XZ; to: XZ }[] = [];
  let now: Spot[] = [];
  let start: XZ = places[0]!;
  const end = (at: XZ): void => {
    const best = now.sort((p, q) => p.cost - q.cost)[0];
    now = [];
    if (!best) return;
    const legs: number[] = [];
    for (let q: Spot | null = best; q; q = q.back) legs.push(legOf(q.street, q.dir), ...[...q.via].reverse());
    legs.reverse();
    out.push({ legs: legs.filter((l, k) => l !== legs[k - 1]), from: start, to: at });
  };
  for (let k = 0; k < places.length; k++) {
    const p = places[k]!;
    const [a, b] = [places[Math.max(0, k - 1)]!, places[Math.min(places.length - 1, k + 1)]!];
    const long = dist(a, b) || 1;
    const near = (squares.get(`${Math.floor(p[0] / SQUARE)} ${Math.floor(p[1] / SQUARE)}`) ?? []).flatMap((street) => {
      const { s, off, dx, dz } = closest(street, p);
      if (off > NEAR) return [];
      const along = (dx * (b[0] - a[0]) + dz * (b[1] - a[1])) / long;
      return [1, -1].map((dir) => ({ street, dir, s: dir > 0 ? s : street.length - s, own: (off / ASIDE) ** 2 + ACROSS * (1 - along * dir) }));
    });
    const step = k > 0 ? dist(places[k - 1]!, p) : 0;
    const ways = now.map((q) => ({ q, to: reach(q, step + DETOUR) }));
    const next = near.flatMap(({ street, dir, s, own }): Spot[] => {
      let best: Spot | null = null;
      for (const { q, to } of ways) {
        // It may swing back a little where the way lies askew beside the street.
        const same = q.street === street && q.dir === dir && s > q.s - 6 ? { far: q.s * -1, via: [] as number[] } : to.get(legOf(street, dir));
        if (!same) continue;
        const cost = q.cost + own + Math.abs(same.far + s - step) * 0.6;
        if (!best || cost < best.cost) best = { street, dir, s: q.street === street && q.dir === dir ? Math.max(s, q.s) : s, cost, back: q, via: same.via };
      }
      return best ? [best] : [];
    });
    if (next.length === 0) {
      end(p);
      start = p;
      now = near.map(({ street, dir, s, own }) => ({ street, dir, s, cost: own, back: null, via: [] }));
    } else now = next;
  }
  end(places[places.length - 1]!);
  return out;
}

/** The shortest way that makes one chain of two. A few streets at the end of the first one and at the beginning of the second one may be left out: they can lead into the gap. */
function bridge(p: readonly number[], q: readonly number[]): { legs: number[]; far: number } | null {
  let best: { legs: number[]; far: number } | null = null;
  for (let i = 0; i <= Math.min(LOOSE, p.length - 1); i++) {
    const head = p.slice(0, p.length - i);
    const last = head[head.length - 1]!;
    const street = streets.get(Math.abs(last) - 1)!;
    const to = reach({ street, dir: Math.sign(last), s: street.length, cost: 0, back: null, via: [] }, ROUND);
    for (let j = 0; j <= Math.min(LOOSE, q.length - 1); j++) {
      const tail = q.slice(j);
      const on = last === tail[0] ? { far: 0, via: [] } : to.get(tail[0]!);
      if (!on) continue;
      const far = on.far + lengthOf(p.slice(p.length - i)) + lengthOf(q.slice(0, j));
      if (!best || far < best.far) best = { legs: [...head, ...on.via, ...tail.slice(last === tail[0] ? 1 : 0)], far };
    }
  }
  return best;
}

const routes = table('routes');
const trips = table('trips');
const weekdays = new Set(table('calendar').filter((c) => c['wednesday'] === '1').map((c) => c['service_id']!));
const shapes = new Map<string, { n: number; p: XZ }[]>();
for (const q of table('shapes')) {
  const id = q['shape_id']!;
  const all = shapes.get(id) ?? [];
  if (all.length === 0) shapes.set(id, all);
  all.push({ n: Number(q['shape_pt_sequence']), p: local(Number(q['shape_pt_lat']), Number(q['shape_pt_lon'])) });
}
const places = new Map(table('stops').map((s) => [s['stop_id']!, { name: s['stop_name']!, at: local(Number(s['stop_lat']), Number(s['stop_lon'])) }]));
const calls = new Map<string, { n: number; stop: string }[]>();
for (const q of table('stop_times')) {
  const all = calls.get(q['trip_id']!) ?? [];
  if (all.length === 0) calls.set(q['trip_id']!, all);
  all.push({ n: Number(q['stop_sequence']), stop: q['stop_id']! });
}

const buses: NonNullable<Sheet['buses']> = [];
const stops = new Map<string, { at: XZ; line: number; side: number }>();
/** What comes from the timetable. */
const lines: { number: string; often: number }[] = [];
const lengthOf = (legs: readonly number[]): number => legs.reduce((sum, l) => sum + streets.get(Math.abs(l) - 1)!.length, 0);
const say = (p: XZ): string => p.map(Math.round).join();
const known = (p: XZ): boolean => (squares.get(`${Math.floor(p[0] / SQUARE)} ${Math.floor(p[1] / SQUARE)}`) ?? []).some((s) => away(s.pts, ...p) < NEAR);
for (const number of wanted) {
  const route = routes.find((r) => r['route_short_name'] === number);
  if (!route) throw new Error(`the timetable has no line ${number}`);
  const own = trips.filter((t) => t['route_id'] === route['route_id'] && weekdays.has(t['service_id']!));
  for (const direction of ['0', '1']) {
    const many = new Map<string, typeof own>();
    for (const t of own) if (t['direction_id'] === direction) many.set(t['shape_id']!, [...(many.get(t['shape_id']!) ?? []), t]);
    const [best] = [...many].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
    if (!best) continue;
    const all = [...many.values()].reduce((sum, t) => sum + t.length, 0);
    const way = shapes.get(best[0])!.sort((a, b) => a.n - b.n).map((q) => q.p);
    const pieces = follow(way);
    // Two pieces become one if there is a short way between them. A small one that cannot be reached is left out.
    for (let k = 1; k < pieces.length; k++) {
      const [p, q] = [pieces[k - 1]!, pieces[k]!];
      const on = bridge(p.legs, q.legs);
      if (!on) {
        if (lengthOf(q.legs) >= SHORT || k === pieces.length - 1) continue;
        console.log(`  left out: ${Math.round(lengthOf(q.legs))} m at ${say(q.from)}`);
        pieces.splice(k, 1);
        k--;
        continue;
      }
      console.log(`  from ${say(p.to)} to ${say(q.from)} it goes round by other streets, ${Math.round(on.far)} m`);
      pieces.splice(k - 1, 2, { legs: on.legs, from: p.from, to: q.to });
      k--;
    }
    const kept = pieces.filter(({ legs }) => lengthOf(legs) >= SHORT);
    console.log(`line ${number}, direction ${direction}: ${all} trips, ${kept.map(({ legs, from, to }) => `${Math.round(lengthOf(legs))} m from ${say(from)} to ${say(to)}`).join('; ') || 'nothing'}`);
    // Interrupted in the city, not at the edge of the map.
    for (const { from, legs } of pieces.slice(1)) if (known(from)) console.log(`  interrupted at ${say(from)}${kept.some((q) => q.legs === legs) ? '' : ', and what comes after it is left out'}`);
    if (kept.length > 0) lines.push({ number, often: all });
    for (const { legs } of kept) buses.push([lines.length - 1, ...legs]);
    for (const { stop } of calls.get(best[1][0]!['trip_id']!)!.sort((a, b) => a.n - b.n)) {
      const { name, at } = places.get(stop)!;
      const fits = kept.flatMap(({ legs }) => legs).flatMap((leg) => {
        const street = streets.get(Math.abs(leg) - 1)!;
        const off = away(street.pts, ...at);
        return off < MOVE && street.length >= ROADSIDE && !trams.has(street.n) ? [{ leg, street, off }] : [];
      }).sort((a, b) => a.off - b.off)[0];
      if (!fits) {
        if (kept.some(({ legs }) => legs.some((l) => away(streets.get(Math.abs(l) - 1)!.pts, ...at) < NEAR))) console.log(`  no room for the stop ${name} at ${say(at)}`);
        continue;
      }
      const side = Math.sign(fits.leg);
      const key = `${fits.street.n} ${side}`;
      if (!stops.has(key)) stops.set(key, { at, line: fits.street.n, side });
    }
  }
}
city.buses = buses;
const called = [...stops.values()].sort((a, b) => a.line - b.line || a.side - b.side);
city.stops = called.map(({ line, side }, k) => [k, line, side]);
writeFileSync(cityFile, JSON.stringify(city) + '\n');
writeFileSync(outFile, JSON.stringify({ lines, stops: called.map(({ at }) => at.map((v) => Math.round(v * 10) / 10)) }) + '\n');
console.log(`${buses.length} ways of ${new Set(lines.map((l) => l.number)).size} lines and ${stops.size} stops`);
