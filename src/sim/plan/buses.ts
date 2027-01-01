/**
 * Bus lines. Every face with enough town in it has one: a round trip through its quarters, along
 * the wider roads where that is no detour. Neighbours share the roads between them, so two
 * lines often meet at the same stop. Only looks at what belongs to the face, so a line is the same
 * wherever somebody comes from.
 *
 * A real city has the lines of its map instead. Those lead from one end to the other, and often several share a road.
 */
import { hash } from '../../core/rng';
import type { Area, Face } from './face';
import type { Block, Line, Node } from './net';
import type { Plan } from './plan';
import { along } from './shape';
import { clearance } from './streets';
import { tramStops } from './tracks';

/** Metres between two stops of a line, at least. */
const SPACING = 150;
/** A road needs this much length for a stop, and this much of it between the junctions. */
const ROADSIDE = 44;
const ROOM = 27;
/** Half of the quarters a line may visit: how attractive each area is. Christmas counts like any village: its stops stay when it is over. */
const DRAW: Partial<Record<Area, number>> = { downtown: 5, food: 5, oldtown: 4.5, harbour: 4, village: 4, fishing: 4, beach: 3, industrial: 3, suburbs: 3, park: 2, hospital: 5, school: 4.5, sports: 4, precinct: 3, firestation: 3, cemetery: 3, site: 3, walled: 4.5, alpine: 4.5, yule: 4, funfair: 5 };
export const LIVERY = [0xe4574c, 0x2f8f9d, 0xe0a52e, 0x6a5fb0, 0x4a9a5b, 0xd9689a, 0x3a6fb5, 0xc06a34] as const;

/** A stretch of road, driven along the line (1) or against it (-1). */
export interface Leg {
  line: Line;
  dir: number;
}

export interface Route {
  /** What is written on the bus. */
  number: number | string;
  tint: number;
  /** A closed loop, unless it is open: the last leg ends where the first one starts. The roads of a real city are only there around the hole. */
  legs: readonly { readonly line: Line | null; readonly dir: number }[];
  /** Leads from one end to the other. */
  open?: boolean;
  /** How often its buses come, compared with the other ones on the road. */
  often?: number;
  /** Legs with a stop, if the pavement there has room for one. */
  calls: Set<number>;
}

/** A line that is made up. Its roads are always there. */
export interface Loop extends Route {
  legs: readonly Leg[];
}

/** The bus lines that the map of a real city has. */
export interface Lines {
  /** Those on a road, with the number of the leg. */
  on(line: Line): { route: Route; leg: number }[];
  /** Where they stop there: 1 on the right, -1 on the left, and metres from the beginning. */
  stops(line: Line): readonly { side: number; s: number }[];
  /** The colour of the stops. */
  readonly tint: number;
}

/** The leg after this one, or -1 at the end of the line. */
export const after = (r: Route, leg: number): number => (leg + 1 < r.legs.length ? leg + 1 : r.open ? -1 : 0);

const known = new WeakMap<Face, Loop | null>();

/** The bus line of a face, or null where hardly anybody lives. */
export function routeOf(plan: Plan, f: Face): Loop | null {
  if (plan.buses) return null;
  let r = known.get(f);
  if (r === undefined) known.set(f, (r = draw(plan, f)));
  return r;
}

/** Bus lines that use a road, with the number of the leg: at most one per face and direction. */
export function routesOn(plan: Plan, line: Line): { route: Route; leg: number }[] {
  if (plan.buses) return plan.buses.on(line);
  const out: { route: Route; leg: number }[] = [];
  const [x, z] = along(line.pts, line.length / 2);
  for (const f of plan.around(x - 1, z - 1, x + 1, z + 1)) {
    const route = routeOf(plan, f);
    route?.legs.forEach((l, leg) => {
      if (l.line === line) out.push({ route, leg });
    });
  }
  return out;
}

/** Sides of a road with a bus stop: 1 right, -1 left. All faces around both ends have to be there. */
export function stopsOn(plan: Plan, line: Line): { side: number; s: number; tint: number; solar?: boolean }[] {
  if ((line.kind !== 'link' && line.kind !== 'street') || line.foot || line.length < ROADSIDE) return [];
  // Where the tram stops, people take the tram.
  if (tramStops(plan, line).length > 0) return [];
  const out: ReturnType<typeof stopsOn> = [];
  if (plan.buses) {
    const lo = clearance(line, true) + ROOM / 2;
    const hi = line.length - clearance(line, false) - ROOM / 2;
    if (hi >= lo) for (const { side, s } of plan.buses.stops(line)) out.push({ side, s: Math.min(hi, Math.max(lo, s)), tint: plan.buses.tint, solar: true });
    return out.sort((p, q) => q.side - p.side);
  }
  for (const { route, leg } of routesOn(plan, line)) {
    const side = route.legs[leg]!.dir;
    if (!route.calls.has(leg) || out.some((q) => q.side === side)) continue;
    if (DRAW[plan.areaOf(side > 0 ? line.right : line.left)] === undefined) continue;
    const a = clearance(line, true);
    const b = line.length - clearance(line, false);
    // Those on both sides do not stand face to face.
    if (b - a >= ROOM) out.push({ side, s: (a + b) / 2 + side * 4, tint: route.tint });
  }
  return out.sort((p, q) => q.side - p.side);
}

function draw(plan: Plan, f: Face): Loop | null {
  const lines = plan.lines(f).filter((l) => (l.kind === 'link' || l.kind === 'street') && !l.foot);
  const rails = new Set<Node>();
  for (const l of f.net.lines) {
    if (l.kind !== 'rail') continue;
    rails.add(l.a);
    rails.add(l.b);
  }
  const own = (b: Block | null): Area | undefined => (b ? f.area.get(b.id) : undefined);
  const [cx, cz] = [(f.bounds[0] + f.bounds[2]) / 2, (f.bounds[1] + f.bounds[3]) / 2];
  // The best place in each quarter: lively, not in the very middle, and close to the railway.
  const best: (Line | null)[] = [null, null, null, null];
  const score = [0, 0, 0, 0];
  for (const l of lines) {
    if (l.length < ROADSIDE) continue;
    const pull = Math.max(DRAW[own(l.right) ?? 'fields'] ?? 0, DRAW[own(l.left) ?? 'fields'] ?? 0);
    if (pull === 0) continue;
    const [x, z] = along(l.pts, l.length / 2);
    const quarter = z < cz ? (x > cx ? 0 : 3) : x > cx ? 1 : 2;
    const out = Math.max(Math.abs(x - cx), Math.abs(z - cz)) / 480;
    let v = pull + (hash(plan.seed, l.id % 4294967296, Math.floor(l.id / 4294967296), 811) % 100) / 60 - (out < 0.35 ? 1.5 : 0) + (l.lanes > 1 ? 0.8 : 0);
    if (rails.has(l.a) || rails.has(l.b)) v += 1.5;
    if (v <= score[quarter]!) continue;
    score[quarter] = v;
    best[quarter] = l;
  }
  // Clockwise, which on roads with traffic on the right means few left turns.
  const hubs = best.filter((l): l is Line => l !== null);
  if (hubs.length < 2) return null;

  const at = new Map<Node, Leg[]>();
  for (const l of lines) {
    for (const [n, dir] of [[l.a, 1], [l.b, -1]] as const) {
      const q = at.get(n);
      if (q) q.push({ line: l, dir });
      else at.set(n, [{ line: l, dir }]);
    }
  }
  const used = new Set<Line>();
  let legs: Leg[] | null = null;
  for (const dir of [1, -1]) {
    used.clear();
    const first: Leg = { line: hubs[0]!, dir };
    const way: Leg[] = [first];
    used.add(first.line);
    for (const h of hubs.slice(1)) {
      const part = path(at, way[way.length - 1]!, h, 0, used);
      if (part) for (const l of part) way.push(l);
      for (const l of way) used.add(l.line);
    }
    const back = path(at, way[way.length - 1]!, first.line, dir, used);
    if (!back || way.length + back.length < 6) continue;
    // The first leg is there already.
    for (const l of back.slice(0, -1)) way.push(l);
    if (!legs || lengthOf(way) < lengthOf(legs)) legs = way;
  }
  if (!legs || lengthOf(legs) < 700) return null;

  const calls = new Set<number>();
  const visited = new Set<number>();
  let since = SPACING;
  legs.forEach((l, k) => {
    const mid = since + l.line.length / 2;
    const id = l.line.id * 2 + (l.dir > 0 ? 1 : 0);
    const town = DRAW[own(l.dir > 0 ? l.line.right : l.line.left) ?? (l.line.kind === 'link' ? 'suburbs' : 'fields')] !== undefined;
    if (l.line.length >= ROADSIDE && town && !visited.has(id) && (mid >= SPACING || (hubs.includes(l.line) && mid > SPACING / 2))) {
      calls.add(k);
      visited.add(id);
      since = l.line.length / 2;
    } else since += l.line.length;
  });
  // Neighbours never have the same number.
  const n = f.i * 10 + f.j * 37 + (hash(plan.seed, 812) % 98);
  return { number: 1 + (((n % 98) + 98) % 98), tint: LIVERY[(((f.i * 3 + f.j * 5 + (plan.seed % 8)) % 8) + 8) % 8]!, legs, calls };
}

function lengthOf(legs: readonly Leg[]): number {
  let n = 0;
  for (const l of legs) n += l.line.length;
  return n;
}

/** The best way from the end of a leg to a road, driven either way (0) or only that way. No turning back. */
function path(at: Map<Node, Leg[]>, from: Leg, to: Line, dir: number, used: ReadonlySet<Line>): Leg[] | null {
  interface Step {
    leg: Leg;
    cost: number;
    back: Step | null;
    done: boolean;
  }
  const seen = new Map<number, Step>();
  const open: Step[] = [{ leg: from, cost: 0, back: null, done: false }];
  while (open.length > 0) {
    let k = 0;
    for (let q = 1; q < open.length; q++) if (open[q]!.cost < open[k]!.cost) k = q;
    const s = open[k]!;
    open[k] = open[open.length - 1]!;
    open.pop();
    if (s.done) continue;
    s.done = true;
    if (s.back && s.leg.line === to && (dir === 0 || s.leg.dir === dir)) {
      const out: Leg[] = [];
      for (let q: Step = s; q.back; q = q.back) out.push(q.leg);
      return out.reverse();
    }
    for (const leg of at.get(s.leg.dir > 0 ? s.leg.line.b : s.leg.line.a) ?? []) {
      const l = leg.line;
      if (l === s.leg.line) continue;
      // Wider roads first, not twice the same way, and nothing too short for a bus.
      const cost = s.cost + 12 + l.length * (l.lanes > 1 ? 0.75 : 1) * (used.has(l) ? 1.8 : 1) + (l.length < 26 ? 60 : 0);
      const id = l.id * 2 + (leg.dir > 0 ? 1 : 0);
      const old = seen.get(id);
      if (old && old.cost <= cost) continue;
      if (old) old.done = true;
      const step: Step = { leg, cost, back: s, done: false };
      seen.set(id, step);
      open.push(step);
    }
  }
  return null;
}
