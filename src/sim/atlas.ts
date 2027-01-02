/**
 * The city as a surveyor sees it: areas, water, roads, rails and stations of any place, read
 * from the same plan as the streets themselves and without building a chunk.
 */
import { ARCH, type ArchKey } from './archetypes';
import type { Kitchen } from './eateries';
import { Cutter } from './plan/chunk';
import { routeOf } from './plan/buses';
import type { Area, Face } from './plan/face';
import { isFind } from './plan/finds';
import type { Land } from './plan/land';
import type { LineKind } from './plan/net';
import { Plan } from './plan/plan';
import type { Sport } from './plan/stadium';
import { along, area2, centroid, inside, offset, slice, type Pts } from './plan/shape';
import { HALF } from './plan/profile';
import { railed, terminus } from './plan/tracks';
import { CH } from './terrain';

/** Metres between contour lines, and between the places where the height is measured. */
const RISE = 15;
const GRID = 30;
/** Milliseconds of planning before looking whether something can be drawn. */
const SLICE = 2;
/** An area smaller than this has no name on the map, unless it is a rare place. */
const NAMED = 9000;
/** The two platforms of a tram stop are at most this many metres apart along the street. */
const OPPOSITE = 30;
/** Metres around a tile that are painted with it, so that wide lines are not cut off. */
export const MARGIN = 12;

export interface Name {
  x: number;
  z: number;
  area: Area;
  /** Square metres that the name stands for. */
  size: number;
}

/** Everything a map needs to know about one face of the plan. */
export interface Sheet {
  bounds: Face['bounds'];
  areas: { area: Area; pts: Pts }[];
  lines: { kind: LineKind; pts: Pts; half: number }[];
  /** Pieces of contour lines: x0, z0, x1, z1. */
  contours: number[];
  names: Name[];
  stations: [x: number, z: number][];
  /** Restaurants of the food quarters. */
  signs: { x: number; z: number; kitchen: Kitchen; name: number }[];
  /** The bus line of the face, one way after the other, and where its stops are: x and z in turn. */
  bus: { tint: number; ways: Pts[]; stops: number[] } | null;
  /** The tracks of the trams, each in the middle of its street, and their stops. Null where there are none. */
  tram: { ways: Pts[]; stops: Halt[] } | null;
}

/** A tram stop, for both directions if they are opposite each other. Only those of a real city have a name. */
export interface Halt {
  x: number;
  z: number;
  name: string;
}

/** The tiles that cover a view, and how far the survey has to go so that every one of them can be painted. */
export interface Cover {
  level: number;
  /** Chunks along the side of a tile. */
  n: number;
  /** The view, counted in tiles. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Metres from the middle, to the sides and to the north and south. */
  reach: number;
  deep: number;
}

/** `mid` is how many pixels from the top the middle is, `scale` how many pixels a chunk has. */
export function cover(x: number, z: number, w: number, h: number, mid: number, scale: number): Cover {
  const level = Math.min(Math.max(Math.round(Math.log2(scale / 8)), 0), 3);
  const n = 32 >> level;
  const m = n * CH;
  const x0 = (x / CH - w / 2 / scale) / n;
  const z0 = (z / CH - mid / scale) / n;
  const x1 = x0 + w / scale / n;
  const z1 = z0 + h / scale / n;
  // Whole tiles, not just what can be seen of them.
  const reach = Math.max(x - Math.floor(x0) * m, (Math.floor(x1) + 1) * m - x) + MARGIN;
  const deep = Math.max(z - Math.floor(z0) * m, (Math.floor(z1) + 1) * m - z) + MARGIN;
  return { level, n, x0, z0, x1, z1, reach, deep };
}

/** Draws sheets of one city. Has a plan of its own, so that looking around does not disturb the run. */
export class Survey {
  private readonly land: Land;
  private readonly cutter: Cutter;
  private readonly done = new Map<Face, Sheet>();
  private job: { face: Face; run: Generator<undefined, Sheet> } | null = null;

  constructor(readonly seed: number, christmas = false, private readonly plan = new Plan(seed, christmas)) {
    this.land = this.plan.land();
    this.cutter = new Cutter(this.plan, this.land);
  }

  /** Grows when more of the map arrives. What was painted before may lack something then. */
  get parcels(): number {
    return this.plan.parcels;
  }

  /** Has all of the map around a place arrived? */
  here(x: number, z: number, reach: number, deep = reach): boolean {
    return this.plan.here(x - reach, z - deep, x + reach, z + deep);
  }

  /** What there is at a place, water included. */
  at(x: number, z: number): Area {
    for (const f of this.plan.around(x, z, x, z)) for (const b of f.net.blocks) if (inside(b.pts, x, z)) return f.area.get(b.id) ?? 'fields';
    return 'fields';
  }

  /** Works on everything within `reach` metres for some milliseconds, closest first. True when it is all there. */
  prepare(x: number, z: number, reach: number, budget: number, now: () => number, deep = reach): boolean {
    const end = now() + budget;
    this.cutter.renew();
    const far = Math.max(2600, reach * 1.6, deep * 1.6);
    for (const [f, s] of this.done) {
      const q = s.bounds;
      if (Math.max(q[0] - x, 0, x - q[2], q[1] - z, z - q[3]) > far) this.done.delete(f);
    }
    // What is planned is drawn before more is planned, from the middle outwards.
    let first = true;
    while (first || now() < end) {
      first = false;
      if (!this.job) {
        const face = this.waiting(x, z, reach, deep);
        if (!face) {
          const all = this.plan.prepare(x, z, reach, SLICE, now, deep);
          if (this.waiting(x, z, reach, deep)) continue;
          if (all) return true;
          // The rest of the map is not here yet, and working harder does not bring it.
          if (this.plan.arrived(x - reach, z - deep, x + reach, z + deep) && !this.here(x, z, reach, deep)) return false;
          continue;
        }
        this.job = { face, run: this.draw(face) };
      }
      const step = this.job.run.next();
      if (!step.done) continue;
      this.done.set(this.job.face, step.value);
      this.job = null;
    }
    return false;
  }

  private waiting(x: number, z: number, reach: number, deep: number): Face | null {
    for (let r = 200; ; r *= 2) {
      const a = Math.min(r, reach);
      const b = Math.min(r, deep);
      const near = this.plan.arrived(x - a, z - b, x + a, z + b);
      if (!near) return null;
      const f = near.find((q) => !this.done.has(q));
      if (f) return f;
      if (r >= reach && r >= deep) return null;
    }
  }

  /** The sheets that cover a rectangle, or null if some are not drawn yet. */
  sheets(x0: number, z0: number, x1: number, z1: number): Sheet[] | null {
    const out: Sheet[] = [];
    for (const f of this.plan.arrived(x0, z0, x1, z1) ?? [null]) {
      const s = f && this.done.get(f);
      if (!s) return null;
      out.push(s);
    }
    return out;
  }

  /** The sheets drawn so far that touch a rectangle. */
  *drawn(x0: number, z0: number, x1: number, z1: number): Generator<Sheet> {
    for (const s of this.done.values()) if (s.bounds[0] <= x1 && s.bounds[2] >= x0 && s.bounds[1] <= z1 && s.bounds[3] >= z0) yield s;
  }

  private *draw(f: Face): Generator<undefined, Sheet> {
    const out: Sheet = { bounds: f.bounds, areas: [], lines: [], contours: [], names: [], stations: [], signs: [], bus: null, tram: null };
    const sum = new Map<Area, { size: number; x: number; z: number }>();
    let high: [number, number, number, number] | null = null;
    for (const b of f.net.blocks) {
      const area = f.area.get(b.id) ?? 'fields';
      out.areas.push({ area, pts: b.pts });
      const [x, z] = centroid(b.pts);
      const size = Math.abs(area2(b.pts)) / 2;
      const s = sum.get(area) ?? { size: 0, x: 0, z: 0 };
      sum.set(area, { size: s.size + size, x: s.x + x * size, z: s.z + z * size });
      if (area !== 'mountain') continue;
      high ??= [Infinity, Infinity, -Infinity, -Infinity];
      for (let k = 0; k < b.pts.length; k += 2) {
        high = [Math.min(high[0], b.pts[k]!), Math.min(high[1], b.pts[k + 1]!), Math.max(high[2], b.pts[k]!), Math.max(high[3], b.pts[k + 1]!)];
      }
    }
    // A name stands inside the block that is closest to the middle of its area.
    for (const [area, s] of sum) {
      if (s.size < NAMED && !isFind(area)) continue;
      const mx = s.x / s.size;
      const mz = s.z / s.size;
      let best: [number, number] | null = null;
      let d = Infinity;
      for (const b of out.areas) {
        if (b.area !== area) continue;
        const at: [number, number] = inside(b.pts, mx, mz) ? [mx, mz] : centroid(b.pts);
        const e = Math.hypot(at[0] - mx, at[1] - mz);
        if (e < d && inside(b.pts, at[0], at[1])) {
          best = at;
          d = e;
        }
      }
      if (best) out.names.push({ x: best[0], z: best[1], area, size: s.size });
    }
    for (const l of this.plan.lines(f)) {
      if (l.kind !== 'open' && l.kind !== 'shore') out.lines.push({ kind: l.kind, pts: l.pts, half: l.half });
    }
    yield;
    for (const l of f.net.lines) {
      const at = this.cutter.stop(l);
      if (at === null) continue;
      const waits = l.layout?.decks.filter((d) => d.waits) ?? [];
      const [x, z] = along(l.pts, waits.length > 0 ? waits.reduce((s, d) => s + d.s, 0) / waits.length : at);
      out.stations.push([x, z]);
    }
    for (const b of f.net.blocks) {
      if (f.area.get(b.id) !== 'food') continue;
      yield;
      out.signs.push(...this.cutter.signs(b, 'food'));
    }
    const { buses } = this.plan;
    const route = routeOf(this.plan, f);
    if (buses) {
      yield;
      out.bus = { tint: buses.tint, ways: [], stops: [] };
      for (const line of f.net.lines) {
        for (const dir of new Set(buses.on(line).map(({ route: r, leg }) => r.legs[leg]!.dir))) {
          const way = offset(line.pts, dir * line.half * 0.5);
          out.bus.ways.push(way);
          for (const stop of this.cutter.halts(line)) if (stop.side === dir) out.bus.stops.push(...along(way, Math.min(stop.s, line.length - 1)).slice(0, 2));
        }
      }
    }
    if (route) {
      yield;
      out.bus = { tint: route.tint, ways: [], stops: [] };
      for (const [k, { line, dir }] of route.legs.entries()) {
        if (!line) continue;
        // Traffic keeps right, and so do the lines on the map: both directions can be seen.
        // Beside a tram they keep to the edge, or its line would cover them. A narrow street of an old town
        // is not as wide as that line: there they stay as far out as beside any other tram.
        const way = offset(line.pts, dir * (railed(line) ? Math.max(line.half, HALF.tram) : line.half * 0.5));
        out.bus.ways.push(way);
        if (!route.calls.has(k)) continue;
        const stop = this.cutter.halts(line).find((q) => q.side === dir);
        if (stop) out.bus.stops.push(...along(way, Math.min(stop.s, line.length - 1)).slice(0, 2));
      }
    }
    for (const l of this.plan.lines(f)) {
      if (!railed(l)) continue;
      yield;
      out.tram ??= { ways: [], stops: [] };
      const stops = this.cutter.tramStops(l);
      out.tram.ways.push(slice(l.pts, terminus(l, true)?.buffers ?? 0, l.length - (terminus(l, false)?.buffers ?? 0)));
      for (const [k, q] of stops.entries()) {
        // One mark for both platforms.
        const other = stops.findIndex((o) => o.side !== q.side && Math.abs(o.s - q.s) < OPPOSITE);
        if (other >= 0 && other < k) continue;
        const [x, z] = along(l.pts, other < 0 ? q.s : (q.s + stops[other]!.s) / 2);
        out.tram.stops.push({ x, z, name: q.name ?? '' });
      }
    }
    yield;
    if (high) yield* this.contour(high, out.contours);
    return out;
  }

  /** Lines of equal height: every cell of a grid is cut into two triangles, and every triangle by the levels that pass through it. */
  private *contour(box: readonly [number, number, number, number], out: number[]): Generator<undefined, void> {
    const i0 = Math.floor(box[0] / GRID);
    const i1 = Math.ceil(box[2] / GRID);
    let above: number[] = [];
    const cut = (ax: number, az: number, a: number, bx: number, bz: number, b: number, cx: number, cz: number, c: number): void => {
      for (let h = Math.ceil(Math.min(a, b, c) / RISE + 1e-9) * RISE; h < Math.max(a, b, c); h += RISE) {
        if (h <= 0) continue;
        const p: number[] = [];
        const edge = (x0: number, z0: number, u: number, x1: number, z1: number, v: number): void => {
          if (u < h === v < h) return;
          const t = (h - u) / (v - u);
          p.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
        };
        edge(ax, az, a, bx, bz, b);
        edge(bx, bz, b, cx, cz, c);
        edge(cx, cz, c, ax, az, a);
        if (p.length === 4) out.push(...p);
      }
    };
    for (let j = Math.floor(box[1] / GRID); j <= Math.ceil(box[3] / GRID); j++) {
      const row: number[] = [];
      for (let i = i0; i <= i1; i++) {
        row.push(this.land.height(i * GRID, j * GRID));
        if ((i - i0) % 8 === 7) yield;
      }
      for (let k = 0; k + 1 < above.length; k++) {
        const x = (i0 + k) * GRID;
        const z = (j - 1) * GRID;
        cut(x, z, above[k]!, x + GRID, z, above[k + 1]!, x, z + GRID, row[k]!);
        cut(x + GRID, z, above[k + 1]!, x + GRID, z + GRID, row[k + 1]!, x, z + GRID, row[k]!);
      }
      above = row;
    }
  }
}

/** What there is to eat in each district. */
const DISHES = {
  camping: ['powerpost', 'deckchair', 'awning', 'tent', 'motorhome', 'washhouse'],
  power: ['barrel', 'car', 'transformer', 'powerpylon', 'coolingtower', 'turbinehall', 'reactor'],
  wind: ['bloom', 'sheep', 'inverter', 'powerpylon', 'windturbine'],
  solar: ['bloom', 'sheep', 'inverter', 'solarrow'],
  landfill: ['bag', 'barrel', 'pallet', 'compactor', 'refuse', 'trashheap'],
  site: ['bricks', 'pallet', 'sandpile', 'excavator', 'scaffold', 'towercrane', 'shellhouse'],
  hospital: ['person', 'bench', 'tree', 'ambulance', 'hospital'],
  precinct: ['person', 'bench', 'police', 'policestation'],
  firestation: ['barrel', 'grill', 'engine', 'firehouse'],
  prison: ['person', 'weights', 'hoop','watchpost', 'prisonwall', 'cellblock'],
  school: ['person', 'bench', 'swing', 'playtower', 'schoolbus', 'school'],
  sports: ['person', 'floodlight', 'goal', 'scoreboard', 'grandstand'],
  cemetery: ['bloom', 'grave', 'hedge', 'poplar', 'bigtree', 'crypt'],
  airfield: ['gasbottle', 'windsock', 'lightplane', 'controltower', 'fuelroof', 'hangar'],
  walled: ['barrel', 'person', 'pretzelcart', 'bigtree', 'townwall', 'timberhouse', 'chapel'],
  alpine: ['person', 'woodpile', 'cow', 'pine', 'chalet', 'onionchurch'],
  yule: ['person', 'candycane', 'snowman', 'nutcracker', 'giftpile', 'pine', 'gingerhouse'],
  dam: ['spyglass', 'person', 'transformer', 'buttress', 'winchhouse', 'powerhouse', 'damwall'],
  funfair: ['person', 'balloonstand', 'fairstall', 'droptower', 'swingship', 'carousel', 'ferriswheel', 'coaster'],
  launch: ['launchbutton', 'person', 'launchboard', 'radardish', 'fueltank', 'launchtower', 'rocket', 'assemblyhall'],
  mall: ['trolley', 'person', 'clothesrack', 'saleboard', 'car', 'glassroof', 'toyshop', 'mallgate'],
  bureau: ['person', 'planter', 'flagpole', 'guardhut', 'bigstamp', 'hqarchive', 'hqwing', 'hqtower'],
  branch: ['person', 'pallet','guardhut', 'car', 'motorhall', 'helihangar', 'corkworks'],
  stadium: ['matchball', 'person', 'goal', 'stadiummast', 'stadiumgate', 'matchboard', 'stand', 'stadiumwall'],
  zoo: ['flamingo', 'penguin', 'kangaroo', 'lion', 'zebra', 'giraffe', 'elephant', 'zoosign', 'zoofence', 'zoowall', 'zoogate', 'birdhouse'],
  suburbs: ['bin', 'person', 'tree', 'shed', 'car', 'house', 'villa'],
  oldtown: ['person', 'table', 'marketstall', 'car', 'cornershop', 'rowhouse', 'church'],
  park: ['person', 'bench', 'tree', 'swing', 'bigtree', 'fountain', 'gazebo'],
  downtown: ['worker', 'planter', 'taxi', 'foodtruck', 'office', 'tower', 'spire'],
  harbour: ['barrel', 'pallet', 'boat', 'container', 'gantry', 'barge', 'warehouse'],
  beach: ['bin', 'person', 'bush', 'volleynet', 'beachhut', 'lifeguard', 'beachbar'],
  fishing: ['fishbox', 'pots', 'person', 'netrack', 'cradle', 'smokehouse', 'fishhut', 'stilthouse'],
  mountain: ['bloom', 'hiker', 'log', 'rock', 'pine', 'crag'],
  food: ['menuboard', 'table', 'beertable', 'gelateria', 'pizzeria', 'trattoria'],
  village: ['bin', 'person', 'bush', 'tree', 'cottage', 'villageshop', 'church'],
  fields: ['bush', 'hedge', 'tree', 'poplar', 'farmhouse'],
  meadow: ['bloom', 'bush', 'rock', 'tree', 'bigtree'],
  forest: ['bush', 'rock', 'tree', 'pine', 'bigtree'],
  shore: ['rock', 'bush', 'boat', 'tree'],
  water: ['gull', 'buoy', 'rowboat', 'boat', 'sailboat', 'trawler', 'barge', 'ferry', 'freighter'],
  industrial: ['barrel', 'crate', 'truck', 'silo', 'tank', 'factory', 'warehouse'],
} as const satisfies Record<Area, readonly (ArchKey | keyof typeof LOCAL)[]>;

/** What there is in a stadium for another sport. */
const GAMES = {
  football: DISHES.stadium,
  athletics: ['javelin', 'person', 'highbar', 'finisharch', 'stadiummast', 'cauldron', 'stand', 'stadiumwall'],
  baseball: ['baseball', 'person', 'padwall', 'foulpole', 'stadiummast', 'dugout', 'stand', 'stadiumwall'],
  hockey: ['puck', 'person', 'rinkboard', 'hockeygoal', 'icemachine', 'stand', 'hallcorner', 'hallwall'],
  gridiron: ['gridball', 'person', 'goalfork', 'stadiummast', 'matchboard', 'stand', 'stadiumwall'],
  basketball: ['courtball', 'person', 'courthoop', 'stand', 'hallcorner', 'hallwall'],
  tennis: ['tennisball', 'person', 'umpirechair', 'tennisnet', 'stadiummast', 'stand', 'stadiumwall'],
} as const satisfies Record<Sport, readonly ArchKey[]>;

/** The same thing by another name, where people call it that. */
const LOCAL = { hiker: 'person', cottage: 'house', farmhouse: 'house', villageshop: 'cornershop' } as const satisfies Record<string, ArchKey>;

/** Something on the menu of a district. The words for it are in src/lang. */
export type Dish = (typeof DISHES)[Area][number] | (typeof GAMES)[Sport][number];

export const FARE = Object.fromEntries(Object.entries(DISHES).map(([area, list]) => [area, list.map((d): [ArchKey, Dish] => [d in LOCAL ? LOCAL[d as keyof typeof LOCAL] : (d as ArchKey), d])])) as unknown as Record<Area, readonly (readonly [key: ArchKey, dish: Dish])[]>;

export type Grade = 'hard' | 'fair' | 'easy';

export interface Appetite {
  grade: Grade;
  /** The largest things that fit, largest first. */
  fits: Dish[];
  /** The smallest things that do not fit yet, smallest first. */
  tooBig: Dish[];
}

const SORTED = Object.fromEntries(Object.entries(FARE).map(([d, list]) => [d, [...list].sort((a, b) => ARCH[a[0]].need - ARCH[b[0]].need)])) as unknown as typeof FARE;

/** The same for a stadium, by what is played there. */
export const PLAYED = Object.fromEntries(Object.entries(GAMES).map(([sport, list]) => [sport, list.map((d): readonly [ArchKey, Dish] => [d, d]).sort((a, b) => ARCH[a[0]].need - ARCH[b[0]].need)])) as unknown as Record<Sport, (typeof FARE)[Area]>;

/** How well a hole of this radius would eat in a district. In a stadium it depends on what is played there. */
export function appetite(district: Area, radius: number, sport: Sport = 'football', bite = 1): Appetite {
  const list = district === 'stadium' ? PLAYED[sport] : SORTED[district];
  let n = 0;
  while (n < list.length && ARCH[list[n]![0]].need <= radius * bite) n++;
  const share = n / list.length;
  return {
    grade: share < 0.4 ? 'hard' : share < 0.75 ? 'fair' : 'easy',
    fits: list.slice(Math.max(0, n - 3), n).map((f) => f[1]).reverse(),
    tooBig: list.slice(n, n + 2).map((f) => f[1]),
  };
}

const COMPASS = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'] as const;
export type Compass = (typeof COMPASS)[number];

/** The direction of a vector. North is up, which is negative z. */
export function heading(dx: number, dz: number): Compass {
  return COMPASS[(Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) + 8) % 8]!;
}

/** Close enough to a destination to call it reached. */
export const arrival = (radius: number): number => Math.max(14, radius * 1.5 + 10);
